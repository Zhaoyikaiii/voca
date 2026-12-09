export type PracticeMode =
  | "dictation"
  | "listening"
  | "copy"
  | "cloze"
  | "mistake"
  | "weakness";

export type AppView = "practice" | "stats" | "decks" | "settings" | "wordbook";

export type WordbookFilter = "all" | "favorites" | "mistakes";

export type WordbookSort = "desc" | "asc";

export type WordbookMaskMode = "meaning" | "spelling" | "none";

export type SoundPreset = "red" | "blue" | "wood";

export type EffectIntensity = "minimal" | "soft" | "standard";

export type MistakePolicy = "lock" | "backspace";

export type Accent = "us" | "uk";

export type ThemePreference = "system" | "dark" | "light";

export type AppLanguage = "en" | "zh";

export type NewWordStep = "none" | "copy" | "dictation" | "recheck";

export interface VocaSettings {
  language: AppLanguage;
  theme: ThemePreference;
  pinned: boolean;
  globalShortcut: string;
  soundEnabled: boolean;
  soundPreset: SoundPreset;
  soundVolume: number;
  effectIntensity: EffectIntensity;
  mistakePolicy: MistakePolicy;
  newWordMicroCycle: boolean;
  accent: Accent;
  autoPlayOnCard: boolean;
  autoPlayOnComplete: boolean;
  audioCacheMaxMb: number;
  remindersEnabled: boolean;
  reminderIntervalMin: number;
  quietHoursEnabled: boolean;
  quietStartHour: number;
  quietEndHour: number;
  showPhonetic: boolean;
  showExample: boolean;
  autoCheckUpdates: boolean;
  skippedUpdateTag: string | null;
}

export interface ModeMeta {
  id: PracticeMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const PRACTICE_MODES: ModeMeta[] = [
  {
    id: "dictation",
    label: "Dictation",
    shortLabel: "Dictation",
    description: "Spell from definition and phonetics",
  },
  {
    id: "listening",
    label: "Listening",
    shortLabel: "Listen",
    description: "Auto-play audio with spelling and meaning hidden",
  },
  {
    id: "copy",
    label: "Copy Typing",
    shortLabel: "Copy",
    description: "Ghost spelling hints to build muscle memory",
  },
  {
    id: "cloze",
    label: "Cloze",
    shortLabel: "Cloze",
    description: "Fill the blank word using sentence context",
  },
  {
    id: "mistake",
    label: "Mistakes",
    shortLabel: "Mistakes",
    description: "Re-practice recently missed or hinted words",
  },
  {
    id: "weakness",
    label: "Weakness Drill",
    shortLabel: "Drill",
    description: "Targeted 20-word drill for slow and error-prone keys",
  },
];

export function getModeMeta(mode: string): ModeMeta {
  return PRACTICE_MODES.find((item) => item.id === mode) ?? PRACTICE_MODES[0];
}

export interface LastReviewSnapshot {
  wordId: string;
  spelling: string;
  ratingLabel: string;
  ratingCode: number;
  scheduledDays: number;
  wpm: number;
  accuracy: number;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: "info" | "success" | "warning" | "error";
}

export const ANSI_KEYBOARD_ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];
