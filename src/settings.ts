import { platform, setColorScheme, Storage } from "nsh";
import type { AppLanguage, VocaSettings } from "./types";

export const SETTINGS_STORAGE_KEY = "voca.settings.v1";
export const DB_PATH_STORAGE_KEY = "voca.dbPath";

export function defaultGlobalShortcut(): string {
  return platform.os === "macos" ? "mod+shift+k" : "alt+shift+k";
}

export function createDefaultSettings(): VocaSettings {
  return {
    language: "zh",
    theme: "dark",
    pinned: false,
    globalShortcut: defaultGlobalShortcut(),
    soundEnabled: true,
    soundPreset: "red",
    soundVolume: 0.72,
    effectIntensity: "standard",
    mistakePolicy: "lock",
    newWordMicroCycle: false,
    accent: "us",
    autoPlayOnCard: true,
    autoPlayOnComplete: false,
    audioCacheMaxMb: 64,
    remindersEnabled: true,
    reminderIntervalMin: 30,
    quietHoursEnabled: false,
    quietStartHour: 23,
    quietEndHour: 8,
    showPhonetic: true,
    showExample: true,
    autoCheckUpdates: true,
    skippedUpdateTag: null,
  };
}

export async function loadSettings(): Promise<VocaSettings> {
  const defaults = createDefaultSettings();
  try {
    const raw = await Storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<VocaSettings>;
    const language: AppLanguage = parsed.language === "en" ? "en" : "zh";
    const autoPlayOnCard =
      typeof parsed.autoPlayOnCard === "boolean" ? parsed.autoPlayOnCard : defaults.autoPlayOnCard;
    const autoCheckUpdates =
      typeof parsed.autoCheckUpdates === "boolean"
        ? parsed.autoCheckUpdates
        : defaults.autoCheckUpdates;
    const skippedUpdateTag =
      typeof parsed.skippedUpdateTag === "string" && parsed.skippedUpdateTag.trim().length > 0
        ? parsed.skippedUpdateTag.trim()
        : null;
    return {
      ...defaults,
      ...parsed,
      language,
      autoPlayOnCard,
      autoCheckUpdates,
      skippedUpdateTag,
    };
  } catch {
    return defaults;
  }
}

export async function saveSettings(settings: VocaSettings): Promise<void> {
  try {
    await Storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or sandbox errors gracefully.
  }
}

export function applyThemePreference(theme: VocaSettings["theme"]): void {
  try {
    setColorScheme(theme);
  } catch {
    // Ignore if platform rejects runtime theme override.
  }
}

export function isWithinQuietHours(settings: VocaSettings, now = new Date()): boolean {
  if (!settings.quietHoursEnabled) {
    return false;
  }
  const hour = now.getHours();
  const start = settings.quietStartHour;
  const end = settings.quietEndHour;
  if (start === end) {
    return false;
  }
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}
