import { batch, Clipboard, network, Notifications, platform, signal, Storage } from "nsh";
import {
  VocabEngine,
  VocabUtils,
  type AudioCacheStatus,
  type ClipboardCaptureResult,
  type DeckInfo,
  type ExportPayload,
  type ImportOutcome,
  type KeyEventInput,
  type SessionState,
  type StatsDashboard,
  type WordbookEntry,
  type WordCard,
  type WordEditInput,
  type WordSearchHit,
} from "voca-native";
import {
  applyThemePreference,
  createDefaultSettings,
  DB_PATH_STORAGE_KEY,
  isWithinQuietHours,
  loadSettings,
  saveSettings,
} from "./settings";
import { SoundEngine, type SpeakableWord } from "./sound";
import {
  formatLocalizedRating,
  getLocalizedModeMeta,
  getMessages,
  localizeDeckName,
  resolveWordMeaning,
} from "./i18n";
import {
  type Accent,
  type AppLanguage,
  type AppView,
  type LastReviewSnapshot,
  type NewWordStep,
  type PracticeMode,
  type ToastNotice,
  type VocaSettings,
  type WordbookFilter,
  type WordbookMaskMode,
  type WordbookSort,
} from "./types";
import {
  checkLatestTagUpdate,
  getCurrentAppVersion,
  GITHUB_RELEASES_URL,
  openUpdateUrl,
  type UpdateCheckResult,
  type UpdateInfo,
  type UpdateStatus,
} from "./updater";

export interface QueueEntry {
  card: WordCard;
  step: NewWordStep;
}

export interface CompletionPulse {
  seq: number;
  combo: number;
  isMilestone: boolean;
  perfect: boolean;
  label: string;
  goalReached: boolean;
}

export interface PopPulse {
  index: number;
  seq: number;
}

const MILESTONE_COMBOS = new Set([5, 10, 25, 50, 100]);
const CJK_OR_FULLWIDTH_RE = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;

const EMPTY_SESSION: SessionState = {
  activeDeckId: "cet4",
  activeMode: "dictation",
  currentWordId: null,
  dailyGoal: 20,
  todayCompleted: 0,
  combo: 0,
  bestCombo: 0,
  streakDays: 0,
  avgWpm7d: 0,
  dueCount: 0,
  totalDueCount: 0,
  totalReviews: 0,
  dbPath: ":memory:",
};

const EMPTY_STATS: StatsDashboard = {
  streakDays: 0,
  totalReviews: 0,
  todayCompleted: 0,
  dailyGoal: 20,
  bestCombo: 0,
  avgWpm: 0,
  avgAccuracy: 100,
  heatmap: [],
  wpmTrend: [],
  deckProgress: [],
  keyStats: [],
  weakBigrams: [],
};

const EMPTY_CACHE: AudioCacheStatus = {
  cacheDir: "",
  fileCount: 0,
  totalBytes: 0,
};

export function createVocaStore() {
  let engine: VocabEngine | null = null;
  const soundEngine = new SoundEngine();
  let disposed = false;

  const ready = signal(false);
  const bootError = signal<string | null>(null);
  const activeView = signal<AppView>("practice");
  const paletteOpen = signal(false);
  const editingWord = signal(false);
  const statsPopoutOpen = signal(false);

  const settings = signal<VocaSettings>(createDefaultSettings());
  const session = signal<SessionState>(EMPTY_SESSION);
  const decks = signal<DeckInfo[]>([]);
  const stats = signal<StatsDashboard>(EMPTY_STATS);
  const audioCache = signal<AudioCacheStatus>(EMPTY_CACHE);
  const wordbookEntries = signal<WordbookEntry[]>([]);
  const wordbookFilter = signal<WordbookFilter>("all");
  const wordbookSort = signal<WordbookSort>("desc");
  const wordbookQuery = signal("");
  const wordbookMaskMode = signal<WordbookMaskMode>("meaning");

  const queue = signal<QueueEntry[]>([]);
  const activeDeckId = signal("cet4");
  const activeMode = signal<PracticeMode>("dictation");

  const typed = signal("");
  const inputValue = signal("", { equals: false });
  const mistakeSlots = signal<Record<number, string>>({});
  const mistakeCount = signal(0);
  const hintUsed = signal(false);
  const hintRevealedCount = signal(0);
  const errorFlashIndex = signal<number | null>(null);
  const lastWrongChar = signal<string | null>(null);
  const errorPulse = signal(0);
  const popPulse = signal<PopPulse>({ index: -1, seq: 0 });
  const completionPulse = signal<CompletionPulse>({
    seq: 0,
    combo: 0,
    isMilestone: false,
    perfect: false,
    label: "",
    goalReached: false,
  });
  const cardTransitionSeq = signal(0);

  const composing = signal(false);
  const composingText = signal("");
  const imeWarning = signal(false);

  const lastReview = signal<LastReviewSnapshot | null>(null);
  const clipboardCandidate = signal<string | null>(null);
  const shortcutError = signal<string | null>(null);
  const toast = signal<ToastNotice | null>(null);

  const currentVersion = signal(getCurrentAppVersion());
  const updateStatus = signal<UpdateStatus>("idle");
  const availableUpdate = signal<UpdateInfo | null>(null);
  const updateBannerDismissed = signal(false);
  const updateError = signal<string | null>(null);
  const lastUpdateCheckAt = signal<number | null>(null);
  let updateCheckInFlight: Promise<UpdateCheckResult> | null = null;

  let keyEventsBuffer: KeyEventInput[] = [];
  let wordStartedAt = 0;
  let lastKeyAt = 0;
  let lastRawInput = "";
  let compositionEdit: { raw: string; prefix: string } | null = null;
  let inputSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let toastSeq = 0;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let imeWarningTimer: ReturnType<typeof setTimeout> | null = null;
  let errorFlashTimer: ReturnType<typeof setTimeout> | null = null;
  let lastReviewTimer: ReturnType<typeof setTimeout> | null = null;
  let focusCallback: (() => void) | null = null;
  let viewHintActions: Record<string, () => void> = {};
  let lastExternalDataVersion = -1;
  let lastExternalEventAt = 0;

  const currentEntry = (): QueueEntry | null => {
    const items = queue();
    return items.length > 0 ? items[0] : null;
  };

  const currentCard = (): WordCard | null => currentEntry()?.card ?? null;

  const effectiveStep = (): NewWordStep => currentEntry()?.step ?? "none";

  const language = (): AppLanguage => settings().language;

  const messages = () => getMessages(language());

  const activeDeckInfo = (): DeckInfo | null =>
    decks().find((item) => item.id === activeDeckId()) ?? null;

  const activeDeckName = (): string => {
    const found = activeDeckInfo();
    return localizeDeckName(activeDeckId(), found ? found.name : activeDeckId(), language());
  };

  const shouldPromptUpdate = (): UpdateInfo | null => {
    const info = availableUpdate();
    if (!info || updateBannerDismissed()) {
      return null;
    }
    if (settings().skippedUpdateTag === info.latestTag) {
      return null;
    }
    return info;
  };

  function showToast(message: string, tone: ToastNotice["tone"] = "info", durationMs = 2600): void {
    toastSeq += 1;
    toast.set({ id: toastSeq, message, tone });
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toast.set(null);
    }, durationMs);
  }

  function triggerImeWarning(): void {
    imeWarning.set(true);
    if (imeWarningTimer) {
      clearTimeout(imeWarningTimer);
    }
    imeWarningTimer = setTimeout(() => {
      if (!composing()) {
        imeWarning.set(false);
      }
    }, 3200);
  }

  function scheduleInputReset(rawJustSeen: string, baseline = rawJustSeen): void {
    lastRawInput = baseline;
    inputValue.set(rawJustSeen);
    if (inputSyncTimer) {
      clearTimeout(inputSyncTimer);
    }
    inputSyncTimer = setTimeout(() => {
      inputSyncTimer = null;
      const desired = typed();
      lastRawInput = desired;
      inputValue.set(desired);
    }, 0);
  }

  function resetWordInputState(): void {
    if (inputSyncTimer) {
      clearTimeout(inputSyncTimer);
      inputSyncTimer = null;
    }
    lastRawInput = "";
    compositionEdit = null;
    batch(() => {
      typed.set("");
      inputValue.set("");
      mistakeSlots.set({});
      mistakeCount.set(0);
      hintUsed.set(false);
      hintRevealedCount.set(0);
      errorFlashIndex.set(null);
      lastWrongChar.set(null);
      composing.set(false);
      composingText.set("");
    });
    keyEventsBuffer = [];
    wordStartedAt = 0;
    lastKeyAt = 0;
  }

  function buildEntries(cards: WordCard[], mode: PracticeMode): QueueEntry[] {
    const useCycle = settings().newWordMicroCycle && mode === "dictation";
    return cards.map((card) => ({
      card,
      step: useCycle && card.fsrsState === "new" ? "copy" : "none",
    }));
  }

  function persistCursor(deckId: string, mode: PracticeMode, wordId: string | null, comboVal: number): void {
    if (!engine) {
      return;
    }
    try {
      engine.saveSessionCursor(deckId, mode, wordId, comboVal);
    } catch {
      // Ignore transient cursor write errors.
    }
  }

  function refreshMeta(): void {
    if (!engine) {
      return;
    }
    try {
      const nextSession = engine.getSessionState();
      const nextDecks = engine.listDecks();
      const nextCache = engine.audioCacheStatus();
      batch(() => {
        session.set(nextSession);
        decks.set(nextDecks);
        audioCache.set(nextCache);
      });
    } catch {
      // Keep last known snapshot.
    }
  }

  function refreshStats(): void {
    if (!engine) {
      return;
    }
    try {
      stats.set(engine.getStatsDashboard());
    } catch {
      // Ignore stats error.
    }
  }

  function refreshWordbook(): void {
    if (!engine) {
      return;
    }
    try {
      wordbookEntries.set(
        engine.listWordbook(wordbookFilter(), wordbookSort(), wordbookQuery(), 300),
      );
    } catch {
      // Keep last known snapshot.
    }
  }

  function syncExternalChanges(): boolean {
    if (disposed || !engine) {
      return false;
    }
    try {
      const notice = engine.getExternalSyncNotice();
      const versionChanged =
        lastExternalDataVersion >= 0 && notice.dataVersion !== lastExternalDataVersion;
      const eventChanged = notice.eventAt > 0 && notice.eventAt !== lastExternalEventAt;
      if (!versionChanged && !eventChanged) {
        if (lastExternalDataVersion < 0) {
          lastExternalDataVersion = notice.dataVersion;
          lastExternalEventAt = notice.eventAt;
        }
        return false;
      }

      lastExternalDataVersion = notice.dataVersion;
      lastExternalEventAt = notice.eventAt;

      refreshMeta();
      refreshWordbook();
      if (activeView() === "stats") {
        refreshStats();
      }

      const freshSession = engine.getSessionState();
      const targetDeckId = notice.deckId || freshSession.activeDeckId;
      const targetMode = normalizeMode(notice.mode || freshSession.activeMode);
      const canReloadQueue = typed().length === 0 && !editingWord();

      if (notice.activate && canReloadQueue && targetDeckId) {
        loadQueueFor(targetDeckId, targetMode);
      } else if (canReloadQueue && targetDeckId === activeDeckId() && queue().length === 0) {
        loadQueueFor(activeDeckId(), activeMode());
      }

      if (eventChanged) {
        const displayDeck = localizeDeckName(
          targetDeckId,
          notice.deckName || targetDeckId,
          language(),
        );
        if (notice.kind === "wordbook") {
          showToast(messages().store.mcpWordbookToast(Math.max(1, notice.wordCount)), "success", 3600);
        } else if (notice.kind === "practice_target") {
          showToast(messages().store.mcpTargetSwitchedToast(displayDeck), "info", 3200);
        } else if (notice.kind === "import") {
          showToast(
            messages().store.mcpImportedToast(displayDeck, Math.max(1, notice.wordCount)),
            "success",
            3600,
          );
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  function setWordbookFilter(filter: WordbookFilter): void {
    wordbookFilter.set(filter);
    refreshWordbook();
  }

  function setWordbookSort(sort: WordbookSort): void {
    wordbookSort.set(sort);
    refreshWordbook();
  }

  function toggleWordbookSort(): void {
    setWordbookSort(wordbookSort() === "desc" ? "asc" : "desc");
  }

  function setWordbookQuery(query: string): void {
    wordbookQuery.set(query);
    refreshWordbook();
  }

  function setWordbookMaskMode(mode: WordbookMaskMode): void {
    wordbookMaskMode.set(mode);
  }

  function cycleWordbookMaskMode(): void {
    const order: WordbookMaskMode[] = ["meaning", "spelling", "none"];
    const idx = order.indexOf(wordbookMaskMode());
    wordbookMaskMode.set(order[(idx + 1) % order.length]);
  }

  function maybeAutoPlayCurrentWord(force = false): void {
    if (disposed || !engine || queue().length === 0) {
      return;
    }
    if (force || activeMode() === "listening" || settings().autoPlayOnCard) {
      void speakCurrentWord(undefined, true);
    }
  }

  function loadQueueFor(deckId: string, mode: PracticeMode, announceAudio = false): void {
    if (!engine) {
      return;
    }
    const rawCards = engine.getPracticeQueue(deckId, mode, 60);
    const entries = buildEntries(rawCards, mode);
    batch(() => {
      activeDeckId.set(deckId);
      activeMode.set(mode);
      queue.set(entries);
    });
    resetWordInputState();
    cardTransitionSeq.update((seq) => seq + 1);
    const headId = entries.length > 0 ? entries[0].card.id : null;
    persistCursor(deckId, mode, headId, session().combo);
    refreshMeta();
    maybeAutoPlayCurrentWord(announceAudio);
  }

  function resolveDbPath(storedDbPath: string | null): string | null {
    const trimmed = storedDbPath?.trim();
    if (trimmed) {
      return trimmed;
    }
    const dataDir = process.dataDir?.trim();
    if (!dataDir) {
      return null;
    }
    const sep = platform.os === "windows" ? "\\" : "/";
    const base = dataDir.endsWith("/") || dataDir.endsWith("\\") ? dataDir.slice(0, -1) : dataDir;
    return `${base}${sep}vocab.db`;
  }

  async function bootstrap(): Promise<void> {
    try {
      const [loadedSettings, dbPath] = await Promise.all([
        loadSettings(),
        Storage.getItem(DB_PATH_STORAGE_KEY),
      ]);
      if (disposed) {
        return;
      }
      settings.set(loadedSettings);
      applyThemePreference(loadedSettings.theme);

      engine = new VocabEngine(resolveDbPath(dbPath));
      const restoredSession = engine.getSessionState();
      const restoredDecks = engine.listDecks();
      const restoredStats = engine.getStatsDashboard();
      const restoredCache = engine.audioCacheStatus();

      const restoredMode = normalizeMode(restoredSession.activeMode);
      const restoredDeck = restoredDecks.some((deck) => deck.id === restoredSession.activeDeckId)
        ? restoredSession.activeDeckId
        : restoredDecks[0]?.id ?? "cet4";

      const initialCards = engine.getPracticeQueue(restoredDeck, restoredMode, 60);
      const initialEntries = buildEntries(initialCards, restoredMode);

      batch(() => {
        session.set(restoredSession);
        decks.set(restoredDecks);
        stats.set(restoredStats);
        audioCache.set(restoredCache);
        activeDeckId.set(restoredDeck);
        activeMode.set(restoredMode);
        queue.set(initialEntries);
        ready.set(true);
      });

      if (initialEntries.length > 0) {
        persistCursor(restoredDeck, restoredMode, initialEntries[0].card.id, restoredSession.combo);
      }

      try {
        const initNotice = engine.getExternalSyncNotice();
        lastExternalDataVersion = initNotice.dataVersion;
        lastExternalEventAt = initNotice.eventAt;
      } catch {
        // Ignore sync snapshot init error.
      }

      await soundEngine.preload();
      if (disposed) {
        return;
      }
      maybeAutoPlayCurrentWord();
      if (loadedSettings.autoCheckUpdates) {
        void checkForUpdates(false);
      }
    } catch (err) {
      bootError.set(err instanceof Error ? err.message : String(err));
      ready.set(true);
    }
  }

  function updateSettings(patch: Partial<VocaSettings>): void {
    const prev = settings();
    const next: VocaSettings = { ...prev, ...patch };
    settings.set(next);
    if (patch.theme !== undefined) {
      applyThemePreference(next.theme);
    }
    if (patch.newWordMicroCycle !== undefined && engine) {
      const current = queue();
      if (current.length > 0 && activeMode() === "dictation") {
        const updated = current.map((entry) => ({
          card: entry.card,
          step:
            next.newWordMicroCycle && entry.card.fsrsState === "new"
              ? ("copy" as NewWordStep)
              : ("none" as NewWordStep),
        }));
        queue.set(updated);
      }
    }
    void saveSettings(next);
  }

  function setLanguage(nextLang: AppLanguage): void {
    if (settings().language === nextLang) {
      return;
    }
    updateSettings({ language: nextLang });
    showToast(getMessages(nextLang).store.languageSwitched(nextLang), "info");
  }

  function toggleLanguage(): void {
    setLanguage(settings().language === "en" ? "zh" : "en");
  }

  function toggleAutoPlayOnCard(): void {
    const next = !settings().autoPlayOnCard;
    updateSettings({ autoPlayOnCard: next });
    showToast(
      next ? messages().store.autoPlayOnCardEnabled : messages().store.autoPlayOnCardDisabled,
      "info",
    );
  }

  function setDailyGoal(goal: number): void {
    if (!engine) {
      return;
    }
    const clamped = Math.max(5, Math.min(200, Math.round(goal)));
    engine.setDailyGoal(clamped);
    refreshMeta();
    refreshStats();
    showToast(messages().store.dailyGoalSet(clamped), "success");
  }

  function switchDeck(deckId: string): void {
    if (!engine) {
      return;
    }
    const mode = activeMode() === "weakness" ? "dictation" : activeMode();
    persistCursor(deckId, mode, null, session().combo);
    loadQueueFor(deckId, mode);
    activeView.set("practice");
    const rawName = decks().find((deck) => deck.id === deckId)?.name ?? deckId;
    const deckName = localizeDeckName(deckId, rawName, language());
    showToast(messages().store.deckSwitched(deckName), "info");
    requestTypingFocus();
  }

  function switchMode(mode: PracticeMode): void {
    if (!engine) {
      return;
    }
    loadQueueFor(activeDeckId(), mode, mode === "listening");
    activeView.set("practice");
    showToast(messages().store.modeSwitched(getLocalizedModeMeta(mode, language()).label), "info");
    requestTypingFocus();
  }

  function startReviewAhead(): void {
    if (!engine) {
      return;
    }
    const cards = engine.getPracticeQueue(activeDeckId(), "ahead", 60);
    if (cards.length === 0) {
      return;
    }
    const entries: QueueEntry[] = cards.map((card) => ({ card, step: "none" }));
    batch(() => {
      if (activeMode() === "mistake" || activeMode() === "weakness") {
        activeMode.set("dictation");
      }
      queue.set(entries);
      activeView.set("practice");
    });
    resetWordInputState();
    cardTransitionSeq.update((seq) => seq + 1);
    persistCursor(activeDeckId(), activeMode(), entries[0].card.id, session().combo);
    refreshMeta();
    showToast(messages().store.reviewAheadStarted(cards.length), "info");
    maybeAutoPlayCurrentWord();
    requestTypingFocus();
  }

  function startWeaknessDrill(): void {
    if (!engine) {
      return;
    }
    const cards = engine.generateWeaknessDrill(20);
    if (cards.length === 0) {
      showToast(messages().store.weaknessEmpty, "warning");
      return;
    }
    const entries: QueueEntry[] = cards.map((card) => ({ card, step: "none" }));
    batch(() => {
      activeMode.set("weakness");
      queue.set(entries);
      activeView.set("practice");
    });
    resetWordInputState();
    cardTransitionSeq.update((seq) => seq + 1);
    persistCursor(activeDeckId(), "weakness", entries[0].card.id, session().combo);
    showToast(messages().store.weaknessStarted(cards.length), "success");
    maybeAutoPlayCurrentWord();
    requestTypingFocus();
  }

  function jumpToWord(wordId: string): void {
    if (!engine) {
      return;
    }
    const target = engine.getWord(wordId);
    if (!target) {
      return;
    }
    const remaining = queue().filter((entry) => entry.card.id !== target.id);
    const nextEntries: QueueEntry[] = [{ card: target, step: "none" }, ...remaining];
    batch(() => {
      activeDeckId.set(target.deckId);
      if (activeMode() === "weakness" || activeMode() === "mistake") {
        activeMode.set("dictation");
      }
      queue.set(nextEntries);
      activeView.set("practice");
      paletteOpen.set(false);
    });
    resetWordInputState();
    cardTransitionSeq.update((seq) => seq + 1);
    persistCursor(target.deckId, activeMode(), target.id, session().combo);
    refreshMeta();
    showToast(messages().store.jumpedToWord(target.spelling), "info");
    maybeAutoPlayCurrentWord();
    requestTypingFocus();
  }

  function handleCompositionChange(isComposing: boolean, text: string): void {
    if (isComposing && !composing()) {
      compositionEdit = null;
    }
    composing.set(isComposing);
    composingText.set(text);
    if (isComposing) {
      triggerImeWarning();
    } else if (compositionEdit) {
      scheduleInputReset(compositionEdit.raw, compositionEdit.prefix);
    } else {
      lastRawInput = typed();
      inputValue.set(typed());
    }
  }

  function handleKeyPress(key: string): void {
    if (activeView() !== "practice" || paletteOpen() || editingWord()) {
      return;
    }
    if (key === "Backspace") {
      const current = typed();
      if (current.length > 0) {
        soundEngine.playBackspace(settings());
      }
    }
  }

  function handleInputChange(nextRaw: string): void {
    if (activeView() !== "practice" || paletteOpen() || editingWord()) {
      return;
    }
    if (composing()) {
      // AppKit reports the committed candidate before composition ends.
      compositionEdit = CJK_OR_FULLWIDTH_RE.test(nextRaw) ? { raw: nextRaw, prefix: typed() } : null;
      triggerImeWarning();
      return;
    }
    if (compositionEdit) {
      // Queued keystrokes can still contain the candidate after the field was reset.
      if (nextRaw.startsWith(compositionEdit.raw)) {
        nextRaw = compositionEdit.prefix + nextRaw.slice(compositionEdit.raw.length);
      } else {
        compositionEdit = null;
      }
    }
    const entry = currentEntry();
    if (!entry) {
      inputValue.set("");
      return;
    }

    let currentTyped = typed();

    if (currentTyped.length === 0 && nextRaw.length === 1 && /^[1-4]$/.test(nextRaw) && lastReview()) {
      overrideLastReview(Number(nextRaw));
      scheduleInputReset(nextRaw);
      return;
    }

    if (nextRaw.length < lastRawInput.length) {
      const truncated = nextRaw.slice(0, Math.min(nextRaw.length, currentTyped.length));
      const prevMistakes = mistakeSlots();
      const cleanedMistakes: Record<number, string> = {};
      for (const [idxStr, val] of Object.entries(prevMistakes)) {
        const idx = Number(idxStr);
        if (idx < truncated.length) {
          cleanedMistakes[idx] = val;
        }
      }
      lastRawInput = truncated;
      batch(() => {
        typed.set(truncated);
        inputValue.set(truncated);
        mistakeSlots.set(cleanedMistakes);
        errorFlashIndex.set(null);
      });
      return;
    }

    const added = nextRaw.startsWith(lastRawInput)
      ? nextRaw.slice(lastRawInput.length)
      : nextRaw.startsWith(currentTyped)
      ? nextRaw.slice(currentTyped.length)
      : nextRaw.slice(Math.min(nextRaw.length, currentTyped.length));

    if (!added) {
      if (nextRaw !== currentTyped) {
        scheduleInputReset(nextRaw);
      }
      return;
    }

    if (CJK_OR_FULLWIDTH_RE.test(added)) {
      triggerImeWarning();
      soundEngine.playError(settings());
      scheduleInputReset(nextRaw);
      return;
    }

    const target = entry.card.spelling;
    const currentSettings = settings();
    let currentMistakes = { ...mistakeSlots() };
    let completed = false;

    for (const ch of added) {
      if (ch === "\n" || ch === "\r") {
        continue;
      }
      const pos = currentTyped.length;
      if (pos >= target.length) {
        break;
      }
      const now = Date.now();
      if (wordStartedAt === 0) {
        wordStartedAt = now;
      }
      const latencyMs = lastKeyAt === 0 ? 0 : Math.min(5000, Math.max(1, now - lastKeyAt));
      lastKeyAt = now;

      const expectedChar = target[pos];
      const isMatch = ch.toLowerCase() === expectedChar.toLowerCase();

      keyEventsBuffer.push({
        expectedChar: expectedChar.toLowerCase(),
        actualChar: ch.toLowerCase(),
        latencyMs,
        isCorrect: isMatch,
      });

      if (isMatch) {
        currentTyped += expectedChar;
        delete currentMistakes[pos];
        soundEngine.playKey(currentSettings);
        batch(() => {
          typed.set(currentTyped);
          mistakeSlots.set({ ...currentMistakes });
          imeWarning.set(false);
          errorFlashIndex.set(null);
          lastWrongChar.set(null);
          popPulse.update((prev) => ({ index: pos, seq: prev.seq + 1 }));
        });
        if (currentTyped.length === target.length && Object.keys(currentMistakes).length === 0) {
          completed = true;
          break;
        }
      } else {
        mistakeCount.update((count) => count + 1);
        session.update((prev) => ({ ...prev, combo: 0 }));
        soundEngine.playError(currentSettings);
        if (errorFlashTimer) {
          clearTimeout(errorFlashTimer);
        }
        batch(() => {
          errorFlashIndex.set(pos);
          lastWrongChar.set(ch);
          errorPulse.update((seq) => seq + 1);
        });
        errorFlashTimer = setTimeout(() => {
          errorFlashIndex.set(null);
          lastWrongChar.set(null);
        }, 700);

        if (currentSettings.mistakePolicy === "backspace") {
          currentTyped += ch;
          currentMistakes[pos] = ch;
          batch(() => {
            typed.set(currentTyped);
            mistakeSlots.set({ ...currentMistakes });
          });
        }
      }
    }

    const wasEmptyBefore = lastRawInput === "";
    if (completed) {
      completeCurrentWord();
      if (wasEmptyBefore && nextRaw !== "") {
        scheduleInputReset(nextRaw);
      }
    } else if (nextRaw !== currentTyped) {
      scheduleInputReset(nextRaw);
    } else {
      lastRawInput = currentTyped;
      inputValue.set(currentTyped);
    }
  }

  function completeCurrentWord(): void {
    const entry = currentEntry();
    if (!entry || !engine) {
      return;
    }
    const card = entry.card;
    const currentSettings = settings();
    const prevSession = session();
    const totalMistakes = mistakeCount();
    const usedHint = hintUsed();
    const perfect = totalMistakes === 0 && !usedHint;

    if (entry.step === "copy") {
      const nextCombo = perfect ? prevSession.combo + 1 : 0;
      soundEngine.playComplete(currentSettings, Math.max(1, nextCombo));
      const remaining = queue().slice(1);
      batch(() => {
        queue.set([{ card, step: "dictation" }, ...remaining]);
        session.update((prev) => ({ ...prev, combo: nextCombo }));
        completionPulse.update((prev) => ({
          seq: prev.seq + 1,
          combo: nextCombo,
          isMilestone: false,
          perfect,
          label: messages().store.microCycleStep1Done,
          goalReached: false,
        }));
      });
      resetWordInputState();
      maybeAutoPlayCurrentWord();
      return;
    }

    const durationMs = Math.max(200, wordStartedAt > 0 ? Date.now() - wordStartedAt : 800);
    const wordUnits = Math.max(1, card.spelling.length / 5);
    const wpm = Math.min(260, Math.round((wordUnits / (durationMs / 60000)) * 10) / 10);
    const totalPresses = Math.max(card.spelling.length, keyEventsBuffer.length);
    const correctPresses = keyEventsBuffer.filter((ev) => ev.isCorrect).length;
    const accuracy = Math.round((Math.min(totalPresses, correctPresses) / totalPresses) * 1000) / 10;
    const nextCombo = perfect ? prevSession.combo + 1 : 0;

    const outcome = engine.recordReview({
      wordId: card.id,
      mode: activeMode(),
      mistakeCount: totalMistakes,
      hintUsed: usedHint,
      skipped: false,
      durationMs,
      wpm,
      accuracy,
      comboAtEnd: nextCombo,
      manualRating: null,
      keyEvents: keyEventsBuffer,
    });

    const hitMilestone = nextCombo > 0 && MILESTONE_COMBOS.has(nextCombo);
    const justHitDailyGoal =
      prevSession.todayCompleted < outcome.dailyGoal && outcome.todayCompleted >= outcome.dailyGoal;

    soundEngine.playComplete(currentSettings, Math.max(1, outcome.combo));
    if (hitMilestone || justHitDailyGoal) {
      soundEngine.playMilestone(currentSettings);
    }
    if (currentSettings.autoPlayOnComplete) {
      void soundEngine.speakWord(engine, card, currentSettings.accent, currentSettings);
    }

    let nextQueue = queue()
      .slice(1)
      .filter((item) => item.card.id !== card.id);
    const refreshedCard = engine.getWord(card.id) ?? card;

    if (nextQueue.length === 0) {
      // Clear cursor BEFORE reloading so getPracticeQueue never bounces the
      // just-completed word back to index 0.
      persistCursor(activeDeckId(), activeMode(), null, outcome.combo);
      const reloaded = engine
        .getPracticeQueue(activeDeckId(), activeMode(), 60)
        .filter((item) => item.id !== card.id);
      nextQueue = buildEntries(reloaded, activeMode());
    }

    if (outcome.requeue) {
      const insertAt = Math.min(4, nextQueue.length);
      nextQueue.splice(insertAt, 0, { card: refreshedCard, step: "none" });
    } else if (entry.step === "dictation") {
      const insertAt = Math.min(3, nextQueue.length);
      nextQueue.splice(insertAt, 0, { card: refreshedCard, step: "recheck" });
    }

    const nextHeadId = nextQueue.length > 0 ? nextQueue[0].card.id : null;
    persistCursor(activeDeckId(), activeMode(), nextHeadId, outcome.combo);

    const msg = messages().store;
    const badgeLabel = justHitDailyGoal
      ? msg.badgeGoalReached(outcome.dailyGoal)
      : hitMilestone
      ? msg.badgeMilestone(outcome.combo)
      : entry.step === "recheck"
      ? msg.badgeMicroCycleDone
      : perfect
      ? outcome.combo >= 3
        ? `${outcome.combo}x Perfect`
        : "Perfect"
      : `FSRS · ${formatLocalizedRating(outcome.ratingLabel, language())}`;

    batch(() => {
      queue.set(nextQueue);
      cardTransitionSeq.update((seq) => seq + 1);
      completionPulse.update((prev) => ({
        seq: prev.seq + 1,
        combo: outcome.combo,
        isMilestone: hitMilestone || justHitDailyGoal,
        perfect,
        label: badgeLabel,
        goalReached: justHitDailyGoal,
      }));
      lastReview.set({
        wordId: card.id,
        spelling: card.spelling,
        ratingLabel: outcome.ratingLabel,
        ratingCode: outcome.ratingCode,
        scheduledDays: outcome.scheduledDays,
        wpm,
        accuracy,
      });
    });

    if (lastReviewTimer) {
      clearTimeout(lastReviewTimer);
    }
    lastReviewTimer = setTimeout(() => {
      lastReview.set(null);
    }, 5500);

    resetWordInputState();
    refreshMeta();
    maybeAutoPlayCurrentWord();
  }

  function overrideLastReview(ratingCode: number): void {
    const last = lastReview();
    if (!last || !engine) {
      return;
    }
    try {
      const outcome = engine.overrideLastReview(last.wordId, ratingCode);
      if (!outcome.requeue) {
        queue.update((items) =>
          items.filter((item, idx) => idx === 0 || item.card.id !== last.wordId),
        );
      } else {
        const refreshed = engine.getWord(last.wordId);
        if (refreshed) {
          queue.update((items) => {
            if (items.some((item) => item.card.id === last.wordId)) {
              return items;
            }
            const next = [...items];
            const insertAt = Math.min(4, Math.max(1, next.length));
            next.splice(Math.min(insertAt, next.length), 0, { card: refreshed, step: "none" });
            return next;
          });
        }
      }
      lastReview.set({
        ...last,
        ratingLabel: outcome.ratingLabel,
        ratingCode: outcome.ratingCode,
        scheduledDays: outcome.scheduledDays,
      });
      refreshMeta();
      showToast(
        messages().store.overrideRatingToast(
          last.spelling,
          formatLocalizedRating(outcome.ratingLabel, language()),
        ),
        "info",
      );
    } catch {
      // Ignore invalid override.
    }
  }

  function revealHint(): void {
    const card = currentCard();
    if (!card) {
      return;
    }
    const nextReveal = Math.min(card.spelling.length, Math.max(typed().length + 1, hintRevealedCount() + 1));
    batch(() => {
      hintUsed.set(true);
      hintRevealedCount.set(nextReveal);
      session.update((prev) => ({ ...prev, combo: 0 }));
    });
    showToast(messages().store.hintRevealed(nextReveal), "warning", 1800);
    requestTypingFocus();
  }

  function clearCurrentInput(): void {
    resetWordInputState();
    soundEngine.playBackspace(settings());
    requestTypingFocus();
  }

  function skipCurrentWord(): void {
    const entry = currentEntry();
    if (!entry || !engine) {
      return;
    }
    const card = entry.card;
    const durationMs = Math.max(200, wordStartedAt > 0 ? Date.now() - wordStartedAt : 500);
    engine.recordReview({
      wordId: card.id,
      mode: activeMode(),
      mistakeCount: Math.max(1, mistakeCount()),
      hintUsed: true,
      skipped: true,
      durationMs,
      wpm: 0,
      accuracy: 0,
      comboAtEnd: 0,
      manualRating: 1,
      keyEvents: keyEventsBuffer,
    });

    let nextQueue = queue()
      .slice(1)
      .filter((item) => item.card.id !== card.id);
    const refreshed = engine.getWord(card.id) ?? card;
    const insertAt = Math.min(5, nextQueue.length);
    nextQueue.splice(insertAt, 0, { card: refreshed, step: "none" });
    if (nextQueue.length === 0) {
      nextQueue = [{ card: refreshed, step: "none" }];
    }

    batch(() => {
      queue.set(nextQueue);
      cardTransitionSeq.update((seq) => seq + 1);
    });
    resetWordInputState();
    persistCursor(activeDeckId(), activeMode(), nextQueue[0].card.id, 0);
    refreshMeta();
    showToast(messages().store.wordSkipped(card.spelling), "warning");
    maybeAutoPlayCurrentWord();
    requestTypingFocus();
  }

  function toggleFavoriteCurrent(): void {
    const card = currentCard();
    if (!card || !engine) {
      return;
    }
    const isFav = engine.toggleFavorite(card.id);
    queue.update((items) =>
      items.map((item) =>
        item.card.id === card.id ? { ...item, card: { ...item.card, isFavorite: isFav } } : item,
      ),
    );
    refreshMeta();
    if (activeView() === "wordbook") {
      refreshWordbook();
    }
    showToast(
      isFav ? messages().store.favAdded(card.spelling) : messages().store.favRemoved(card.spelling),
      "success",
    );
  }

  function toggleWordbookFavorite(wordId: string, spelling: string): void {
    if (!engine) {
      return;
    }
    const isFav = engine.toggleFavorite(wordId);
    const lower = spelling.toLowerCase();
    queue.update((items) =>
      items.map((item) =>
        item.card.spelling.toLowerCase() === lower
          ? { ...item, card: { ...item.card, isFavorite: isFav } }
          : item,
      ),
    );
    refreshMeta();
    refreshWordbook();
    showToast(
      isFav ? messages().store.favAdded(spelling) : messages().store.favRemoved(spelling),
      "success",
    );
  }

  async function speakWordEntry(entry: SpeakableWord, accentOverride?: Accent): Promise<void> {
    const activeEngine = engine;
    if (disposed || !activeEngine) {
      return;
    }
    const currentSettings = settings();
    const accent = accentOverride ?? currentSettings.accent;
    const played = await soundEngine.speakWord(activeEngine, entry, accent, currentSettings);
    if (disposed || engine !== activeEngine) {
      return;
    }
    try {
      audioCache.set(activeEngine.audioCacheStatus());
    } catch {
      return;
    }
    if (!played) {
      showToast(messages().store.audioUnavailable(entry.spelling), "warning", 2000);
    }
  }

  function saveWordEdit(edit: WordEditInput): boolean {
    if (!engine) {
      return false;
    }
    try {
      const updated = engine.updateWord(edit);
      queue.update((items) =>
        items.map((item) => (item.card.id === updated.id ? { ...item, card: updated } : item)),
      );
      editingWord.set(false);
      resetWordInputState();
      showToast(messages().store.wordSaved(updated.spelling), "success");
      requestTypingFocus();
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), "error");
      return false;
    }
  }

  async function speakCurrentWord(accentOverride?: Accent, silent = false): Promise<void> {
    const card = currentCard();
    const activeEngine = engine;
    if (disposed || !card || !activeEngine) {
      return;
    }
    const currentSettings = settings();
    const accent = accentOverride ?? currentSettings.accent;
    const played = await soundEngine.speakWord(activeEngine, card, accent, currentSettings);
    if (disposed || engine !== activeEngine) {
      return;
    }
    try {
      audioCache.set(activeEngine.audioCacheStatus());
    } catch {
      return;
    }
    if (!played && !silent) {
      showToast(messages().store.audioUnavailable(card.spelling), "warning", 2000);
    }
    if (network().online) {
      soundEngine.prefetchQueue(
        activeEngine,
        queue()
          .slice(1, 6)
          .map((item) => item.card),
        accent,
        currentSettings.audioCacheMaxMb,
      );
    }
  }

  function toggleAccentAndSpeak(): void {
    const nextAccent: Accent = settings().accent === "us" ? "uk" : "us";
    updateSettings({ accent: nextAccent });
    showToast(
      nextAccent === "us" ? messages().store.accentSwitchedUs : messages().store.accentSwitchedUk,
      "info",
      1500,
    );
    void speakCurrentWord(nextAccent);
  }

  function clearAudioCache(): void {
    if (!engine) {
      return;
    }
    const status = engine.clearAudioCache();
    audioCache.set(status);
    showToast(messages().store.audioCacheCleared, "success");
  }

  async function refreshClipboardCandidate(): Promise<string | null> {
    try {
      const raw = await Clipboard.readText();
      const extracted = VocabUtils.extractWord(raw);
      clipboardCandidate.set(extracted);
      return extracted;
    } catch {
      clipboardCandidate.set(null);
      return null;
    }
  }

  async function captureClipboardWord(rawOverride?: string): Promise<ClipboardCaptureResult | null> {
    if (!engine) {
      return null;
    }
    try {
      const raw = rawOverride ?? (await Clipboard.readText());
      const result = engine.captureClipboardWord(raw);
      const captured = engine.getWord(result.wordId);
      refreshMeta();
      if (captured) {
        const remaining = queue().filter((entry) => entry.card.id !== captured.id);
        const reinforced: QueueEntry[] = [
          { card: captured, step: "copy" },
          ...remaining,
        ];
        batch(() => {
          activeDeckId.set(captured.deckId);
          activeMode.set("dictation");
          queue.set(reinforced);
          activeView.set("practice");
          paletteOpen.set(false);
        });
        resetWordInputState();
        cardTransitionSeq.update((seq) => seq + 1);
        persistCursor(captured.deckId, "dictation", captured.id, session().combo);
        maybeAutoPlayCurrentWord();
      }
      showToast(
        result.matchedBuiltin
          ? messages().store.clipboardCapturedMatched(
              result.spelling,
              resolveWordMeaning(result, language()),
            )
          : messages().store.clipboardCapturedCustom(result.spelling),
        "success",
        3200,
      );
      requestTypingFocus();
      return result;
    } catch (err) {
      showToast(err instanceof Error ? err.message : messages().store.clipboardNoWord, "warning");
      return null;
    }
  }

  function searchAllWords(query: string, limit = 16): WordSearchHit[] {
    if (!engine) {
      return [];
    }
    try {
      return engine.searchWords(query, limit);
    } catch {
      return [];
    }
  }

  function importTextDeck(deckName: string, format: string, rawContent: string): ImportOutcome {
    if (!engine) {
      throw new Error(messages().store.engineNotReady);
    }
    const outcome = engine.importTextDeck(deckName, format, rawContent);
    refreshMeta();
    refreshStats();
    showToast(messages().store.importDone(outcome.deckName, outcome.importedCount), "success", 3200);
    return outcome;
  }

  function importApkgDeck(deckName: string, bytes: Uint8Array): ImportOutcome {
    if (!engine) {
      throw new Error(messages().store.engineNotReady);
    }
    const outcome = engine.importApkgDeck(deckName, bytes);
    refreshMeta();
    refreshStats();
    showToast(
      messages().store.importApkgDone(outcome.deckName, outcome.importedCount),
      "success",
      3200,
    );
    return outcome;
  }

  function exportDeck(deckId: string, format: "json" | "csv"): ExportPayload {
    if (!engine) {
      throw new Error(messages().store.engineNotReady);
    }
    return engine.exportDeck(deckId, format);
  }

  async function sendMicroReviewNotification(force = false): Promise<boolean> {
    const currentSettings = settings();
    const currentSession = session();
    if (!force) {
      if (!currentSettings.remindersEnabled || isWithinQuietHours(currentSettings)) {
        return false;
      }
      if (currentSession.totalDueCount === 0) {
        return false;
      }
    }
    try {
      let perm = await Notifications.permission();
      if (perm === "default") {
        perm = await Notifications.requestPermission();
      }
      if (perm !== "granted") {
        if (force) {
          showToast(messages().store.notifPermissionDenied, "warning");
        }
        return false;
      }
      const due = Math.max(1, currentSession.totalDueCount);
      const ok = await Notifications.show({
        id: "voca-micro-review",
        title: messages().store.notifTitle,
        body: messages().store.notifBody(due),
      });
      if (force && ok) {
        showToast(messages().store.notifSent, "success");
      }
      return ok;
    } catch {
      if (force) {
        showToast(messages().store.notifUnsupported, "warning");
      }
      return false;
    }
  }

  async function notifyUpdateAvailable(info: UpdateInfo): Promise<void> {
    if (disposed || isWithinQuietHours(settings())) {
      return;
    }
    try {
      const perm = await Notifications.permission();
      if (perm !== "granted") {
        return;
      }
      await Notifications.show({
        id: "voca-update-available",
        title: messages().store.updateNotifTitle,
        body: messages().store.updateNotifBody(info.latestTag, info.currentVersion),
      });
    } catch {
      // Ignore notification errors in environments without notification support.
    }
  }

  async function checkForUpdates(manual = false): Promise<UpdateCheckResult> {
    if (updateCheckInFlight) {
      return updateCheckInFlight;
    }
    updateStatus.set("checking");
    updateError.set(null);

    const run = (async (): Promise<UpdateCheckResult> => {
      const result = await checkLatestTagUpdate({ currentVersion: currentVersion() });
      if (disposed) {
        return result;
      }
      lastUpdateCheckAt.set(result.checkedAt);

      if (result.status === "available" && result.latestTag && result.latestVersion) {
        const info: UpdateInfo = {
          currentVersion: result.currentVersion,
          latestTag: result.latestTag,
          latestVersion: result.latestVersion,
          releaseUrl: result.releaseUrl,
          checkedAt: result.checkedAt,
        };
        batch(() => {
          availableUpdate.set(info);
          updateStatus.set("available");
          updateError.set(null);
        });
        if (manual) {
          updateBannerDismissed.set(false);
          if (settings().skippedUpdateTag === info.latestTag) {
            updateSettings({ skippedUpdateTag: null });
          }
          showToast(messages().store.updateAvailableToast(info.latestTag), "success", 3600);
        } else if (settings().skippedUpdateTag !== info.latestTag) {
          updateBannerDismissed.set(false);
          void notifyUpdateAvailable(info);
        }
      } else if (result.status === "up-to-date") {
        batch(() => {
          availableUpdate.set(null);
          updateStatus.set("up-to-date");
          updateError.set(null);
        });
        if (manual) {
          showToast(messages().store.updateUpToDateToast(result.currentVersion), "info");
        }
      } else {
        const reason = result.errorMessage ?? "Network error";
        batch(() => {
          updateStatus.set("error");
          updateError.set(reason);
        });
        if (manual) {
          showToast(messages().store.updateCheckFailedToast(reason), "warning", 3200);
        }
      }
      return result;
    })();

    updateCheckInFlight = run;
    try {
      return await run;
    } finally {
      if (updateCheckInFlight === run) {
        updateCheckInFlight = null;
      }
    }
  }

  async function openUpdateDownload(): Promise<void> {
    const info = availableUpdate();
    const targetUrl = info?.releaseUrl ?? GITHUB_RELEASES_URL;
    const opened = await openUpdateUrl(targetUrl);
    if (opened) {
      showToast(
        messages().store.updateOpeningToast(info?.latestTag ?? "GitHub Releases"),
        "success",
      );
    } else {
      showToast(messages().store.updateOpenFailedToast, "warning");
    }
  }

  function dismissUpdatePrompt(): void {
    updateBannerDismissed.set(true);
  }

  function skipUpdateVersion(tag?: string): void {
    const target = tag ?? availableUpdate()?.latestTag ?? null;
    if (!target) {
      return;
    }
    updateSettings({ skippedUpdateTag: target });
    updateBannerDismissed.set(true);
    showToast(messages().store.updateSkippedToast(target), "info");
  }

  function openView(view: AppView): void {
    if (view === "stats") {
      refreshStats();
    } else if (view === "wordbook") {
      refreshWordbook();
    } else if (view === "decks" || view === "settings") {
      refreshMeta();
    }
    activeView.set(view);
    if (view === "practice") {
      requestTypingFocus();
    }
  }

  function openPalette(): void {
    paletteOpen.set(true);
    void refreshClipboardCandidate();
  }

  function closePalette(): void {
    paletteOpen.set(false);
    if (activeView() === "practice") {
      requestTypingFocus();
    }
  }

  function setViewHintActions(actions: Record<string, () => void>): () => void {
    viewHintActions = actions;
    return () => {
      if (viewHintActions === actions) {
        viewHintActions = {};
      }
    };
  }

  function getViewHintActions(): Record<string, () => void> {
    return viewHintActions;
  }

  function cyclePracticeMode(): void {
    const order: PracticeMode[] = ["dictation", "copy", "listening", "cloze", "mistake"];
    const idx = order.indexOf(activeMode());
    const next = order[(idx + 1) % order.length];
    switchMode(next);
  }

  function registerTypingFocus(fn: (() => void) | null): void {
    focusCallback = fn;
  }

  function requestTypingFocus(): void {
    if (focusCallback) {
      focusCallback();
    }
  }

  function dispose(): void {
    disposed = true;
    if (toastTimer) clearTimeout(toastTimer);
    if (imeWarningTimer) clearTimeout(imeWarningTimer);
    if (errorFlashTimer) clearTimeout(errorFlashTimer);
    if (lastReviewTimer) clearTimeout(lastReviewTimer);
    if (inputSyncTimer) clearTimeout(inputSyncTimer);
    soundEngine.dispose();
    if (engine) {
      engine.dispose();
      engine = null;
    }
  }

  void bootstrap();

  return {
    ready,
    bootError,
    activeView,
    paletteOpen,
    editingWord,
    statsPopoutOpen,
    settings,
    session,
    decks,
    stats,
    audioCache,
    wordbookEntries,
    wordbookFilter,
    wordbookSort,
    wordbookQuery,
    wordbookMaskMode,
    queue,
    activeDeckId,
    activeMode,
    typed,
    inputValue,
    mistakeSlots,
    mistakeCount,
    hintUsed,
    hintRevealedCount,
    errorFlashIndex,
    lastWrongChar,
    errorPulse,
    popPulse,
    completionPulse,
    cardTransitionSeq,
    composing,
    composingText,
    imeWarning,
    lastReview,
    clipboardCandidate,
    shortcutError,
    toast,
    currentVersion,
    updateStatus,
    availableUpdate,
    updateError,
    lastUpdateCheckAt,
    shouldPromptUpdate,
    currentEntry,
    currentCard,
    effectiveStep,
    language,
    messages,
    activeDeckInfo,
    activeDeckName,
    showToast,
    updateSettings,
    setLanguage,
    toggleLanguage,
    toggleAutoPlayOnCard,
    setDailyGoal,
    switchDeck,
    switchMode,
    startReviewAhead,
    startWeaknessDrill,
    jumpToWord,
    handleCompositionChange,
    handleKeyPress,
    handleInputChange,
    overrideLastReview,
    revealHint,
    clearCurrentInput,
    skipCurrentWord,
    toggleFavoriteCurrent,
    toggleWordbookFavorite,
    saveWordEdit,
    speakCurrentWord,
    speakWordEntry,
    toggleAccentAndSpeak,
    clearAudioCache,
    refreshClipboardCandidate,
    captureClipboardWord,
    searchAllWords,
    importTextDeck,
    importApkgDeck,
    exportDeck,
    refreshMeta,
    refreshStats,
    refreshWordbook,
    syncExternalChanges,
    setWordbookFilter,
    setWordbookSort,
    toggleWordbookSort,
    setWordbookQuery,
    setWordbookMaskMode,
    cycleWordbookMaskMode,
    sendMicroReviewNotification,
    checkForUpdates,
    openUpdateDownload,
    dismissUpdatePrompt,
    skipUpdateVersion,
    openView,
    openPalette,
    closePalette,
    setViewHintActions,
    getViewHintActions,
    cyclePracticeMode,
    registerTypingFocus,
    requestTypingFocus,
    dispose,
  };
}

export type VocaStore = ReturnType<typeof createVocaStore>;

function normalizeMode(raw: string): PracticeMode {
  switch (raw) {
    case "listening":
    case "copy":
    case "cloze":
    case "mistake":
    case "weakness":
      return raw;
    default:
      return "dictation";
  }
}

export function formatRatingLabel(label: string, lang: AppLanguage = "zh"): string {
  return formatLocalizedRating(label, lang);
}
