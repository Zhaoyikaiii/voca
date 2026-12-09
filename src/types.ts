export type PracticeMode =
  | "dictation"
  | "listening"
  | "copy"
  | "cloze"
  | "mistake"
  | "weakness";

export type AppView = "practice" | "stats" | "decks" | "settings";

export type SoundPreset = "red" | "blue" | "wood";

export type EffectIntensity = "minimal" | "soft" | "standard";

export type MistakePolicy = "lock" | "backspace";

export type Accent = "us" | "uk";

export type ThemePreference = "system" | "dark" | "light";

export type NewWordStep = "none" | "copy" | "dictation" | "recheck";

export interface VocaSettings {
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
    label: "看义默写",
    shortLabel: "默写",
    description: "看中文释义与音标盲拼单词",
  },
  {
    id: "listening",
    label: "听音盲打",
    shortLabel: "听写",
    description: "自动朗读发音，隐藏拼写与释义",
  },
  {
    id: "copy",
    label: "看词跟打",
    shortLabel: "跟打",
    description: "淡色提示目标拼写，建立指法肌肉记忆",
  },
  {
    id: "cloze",
    label: "例句填空",
    shortLabel: "填空",
    description: "结合双语例句语境默写挖空词",
  },
  {
    id: "mistake",
    label: "错词回炉",
    shortLabel: "错词",
    description: "高频回炉近期出错或求助过的词条",
  },
  {
    id: "weakness",
    label: "弱点特训",
    shortLabel: "弱点",
    description: "按慢键与易错组合自动生成 20 词特训",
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
