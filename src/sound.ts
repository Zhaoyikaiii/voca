import { AudioPlayer, Sound } from "nsh";
import { VocabUtils, type VocabEngine, type WordCard } from "voca-native";

export type SpeakableWord = Pick<WordCard, "spelling" | "audioUsUrl" | "audioUkUrl">;
import backspaceWav from "../assets/sounds/backspace.wav";
import blueKeyWav from "../assets/sounds/blue_key.wav";
import completeWav from "../assets/sounds/complete.wav";
import errorWav from "../assets/sounds/error.wav";
import milestoneWav from "../assets/sounds/milestone.wav";
import redKeyWav from "../assets/sounds/red_key.wav";
import woodKeyWav from "../assets/sounds/wood_key.wav";
import type { Accent, SoundPreset, VocaSettings } from "./types";

interface DecodedBank {
  red: Sound | null;
  blue: Sound | null;
  wood: Sound | null;
  backspace: Sound | null;
  error: Sound | null;
  complete: Sound | null;
  milestone: Sound | null;
}

export class SoundEngine {
  private bank: DecodedBank = {
    red: null,
    blue: null,
    wood: null,
    backspace: null,
    error: null,
    complete: null,
    milestone: null,
  };
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;
  private activePlayer: AudioPlayer | null = null;
  private prefetchInFlight = new Set<string>();
  private disposed = false;
  private speakSeq = 0;

  async preload(): Promise<void> {
    if (this.loaded) {
      return;
    }
    if (this.loadingPromise) {
      return this.loadingPromise;
    }
    this.loadingPromise = (async () => {
      const safeLoad = async (src: string): Promise<Sound | null> => {
        try {
          return await Sound.load(src);
        } catch {
          return null;
        }
      };
      const [red, blue, wood, backspace, error, complete, milestone] = await Promise.all([
        safeLoad(redKeyWav),
        safeLoad(blueKeyWav),
        safeLoad(woodKeyWav),
        safeLoad(backspaceWav),
        safeLoad(errorWav),
        safeLoad(completeWav),
        safeLoad(milestoneWav),
      ]);
      this.bank = { red, blue, wood, backspace, error, complete, milestone };
      this.loaded = true;
    })();
    return this.loadingPromise;
  }

  playKey(settings: VocaSettings): void {
    if (!settings.soundEnabled) {
      return;
    }
    const sound = this.pickPreset(settings.soundPreset);
    if (!sound) {
      return;
    }
    const jitter = 0.97 + Math.random() * 0.06;
    try {
      sound.play({ volume: clampVolume(settings.soundVolume), rate: Number(jitter.toFixed(3)) });
    } catch {
      // Ignore audio device errors.
    }
  }

  playBackspace(settings: VocaSettings): void {
    if (!settings.soundEnabled || !this.bank.backspace) {
      return;
    }
    try {
      this.bank.backspace.play({ volume: clampVolume(settings.soundVolume * 0.75), rate: 0.96 });
    } catch {
      // Ignore audio errors.
    }
  }

  playError(settings: VocaSettings): void {
    if (!settings.soundEnabled || !this.bank.error) {
      return;
    }
    try {
      this.bank.error.play({ volume: clampVolume(settings.soundVolume * 0.9), rate: 0.94 });
    } catch {
      // Ignore audio errors.
    }
  }

  playComplete(settings: VocaSettings, combo: number): void {
    if (!settings.soundEnabled || !this.bank.complete) {
      return;
    }
    const rate = VocabUtils.comboPitchRate(Math.max(1, combo));
    try {
      this.bank.complete.play({
        volume: clampVolume(settings.soundVolume * 0.95),
        rate: Math.min(2.0, Math.max(0.5, rate)),
      });
    } catch {
      // Ignore audio errors.
    }
  }

  playMilestone(settings: VocaSettings): void {
    if (!settings.soundEnabled || !this.bank.milestone) {
      return;
    }
    try {
      this.bank.milestone.play({
        volume: clampVolume(Math.min(1, settings.soundVolume * 1.05)),
        rate: 1.0,
      });
    } catch {
      // Ignore audio errors.
    }
  }

  async speakWord(
    engine: VocabEngine,
    card: SpeakableWord,
    accent: Accent,
    settings: VocaSettings,
  ): Promise<boolean> {
    if (this.disposed) {
      return false;
    }
    const seq = ++this.speakSeq;
    const remoteUrl = accent === "uk" ? card.audioUkUrl : card.audioUsUrl;
    let sourceUrl: string | null = null;
    try {
      sourceUrl = engine.getCachedAudio(accent, card.spelling);
    } catch {
      return false;
    }

    if (!sourceUrl && remoteUrl) {
      const fetched = await this.downloadAndCache(engine, accent, card.spelling, remoteUrl, settings.audioCacheMaxMb);
      if (this.disposed || seq !== this.speakSeq) {
        return false;
      }
      sourceUrl = fetched ?? remoteUrl;
    }

    if (!sourceUrl || this.disposed || seq !== this.speakSeq) {
      return false;
    }

    try {
      if (this.activePlayer) {
        this.activePlayer.dispose();
        this.activePlayer = null;
      }
      const player = new AudioPlayer(sourceUrl, {
        volume: clampVolume(Math.max(0.25, settings.soundVolume)),
        rate: 1.0,
      });
      this.activePlayer = player;
      player.on("error", () => {
        if (this.activePlayer === player) {
          this.activePlayer = null;
        }
      });
      await player.play();
      if (this.disposed || seq !== this.speakSeq) {
        if (this.activePlayer === player) {
          this.activePlayer.dispose();
          this.activePlayer = null;
        }
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  prefetchQueue(engine: VocabEngine, cards: WordCard[], accent: Accent, maxCacheMb: number): void {
    if (this.disposed) {
      return;
    }
    const lookahead = cards.slice(0, 5);
    for (const card of lookahead) {
      const key = `${accent}:${card.spelling.toLowerCase()}`;
      if (this.prefetchInFlight.has(key)) {
        continue;
      }
      try {
        if (engine.getCachedAudio(accent, card.spelling)) {
          continue;
        }
      } catch {
        return;
      }
      const remoteUrl = accent === "uk" ? card.audioUkUrl : card.audioUsUrl;
      if (!remoteUrl) {
        continue;
      }
      this.prefetchInFlight.add(key);
      void this.downloadAndCache(engine, accent, card.spelling, remoteUrl, maxCacheMb).finally(() => {
        this.prefetchInFlight.delete(key);
      });
    }
  }

  private async downloadAndCache(
    engine: VocabEngine,
    accent: Accent,
    word: string,
    url: string,
    maxCacheMb: number,
  ): Promise<string | null> {
    if (this.disposed) {
      return null;
    }
    try {
      const response = await fetch(url);
      if (this.disposed || !response.ok) {
        return null;
      }
      const buffer = await response.arrayBuffer();
      if (this.disposed || buffer.byteLength < 64) {
        return null;
      }
      return engine.saveCachedAudio(accent, word, new Uint8Array(buffer), maxCacheMb);
    } catch {
      return null;
    }
  }

  private pickPreset(preset: SoundPreset): Sound | null {
    if (preset === "blue") {
      return this.bank.blue ?? this.bank.red;
    }
    if (preset === "wood") {
      return this.bank.wood ?? this.bank.red;
    }
    return this.bank.red;
  }

  dispose(): void {
    this.disposed = true;
    this.speakSeq += 1;
    if (this.activePlayer) {
      this.activePlayer.dispose();
      this.activePlayer = null;
    }
    for (const sound of Object.values(this.bank)) {
      if (sound) {
        sound.dispose();
      }
    }
  }
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.7;
  }
  return Math.min(1, Math.max(0, value));
}
