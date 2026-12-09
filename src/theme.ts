import { colorScheme } from "nsh";

export interface Palette {
  isDark: boolean;
  windowBg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  emerald: string;
  emeraldSoft: string;
  amber: string;
  amberSoft: string;
  danger: string;
  dangerSoft: string;
  slotIdle: string;
  slotTyped: string;
  slotGhost: string;
  slotUnderline: string;
  footerBg: string;
  kbdBg: string;
  kbdBorder: string;
  dialogBackdrop: string;
}

const DARK_PALETTE: Palette = {
  isDark: true,
  windowBg: "#141519e6",
  surface: "#1b1d23e8",
  surfaceElevated: "#23262ff2",
  surfaceMuted: "#262933",
  border: "#ffffff17",
  borderStrong: "#ffffff2b",
  textPrimary: "#f4f5f8",
  textSecondary: "#b0b5c3",
  textMuted: "#767d8f",
  accent: "#63a4ff",
  accentSoft: "#63a4ff26",
  emerald: "#34d399",
  emeraldSoft: "#34d39926",
  amber: "#fbbf24",
  amberSoft: "#fbbf2426",
  danger: "#f87171",
  dangerSoft: "#f871712b",
  slotIdle: "#4b5263",
  slotTyped: "#f8fafc",
  slotGhost: "#ffffff36",
  slotUnderline: "#ffffff24",
  footerBg: "#101115d9",
  kbdBg: "#ffffff12",
  kbdBorder: "#ffffff21",
  dialogBackdrop: "#00000070",
};

const LIGHT_PALETTE: Palette = {
  isDark: false,
  windowBg: "#f8f9fce8",
  surface: "#ffffffea",
  surfaceElevated: "#fffffffa",
  surfaceMuted: "#eef1f7",
  border: "#0f172a18",
  borderStrong: "#0f172a2e",
  textPrimary: "#111827",
  textSecondary: "#4b5563",
  textMuted: "#7c8596",
  accent: "#2563eb",
  accentSoft: "#2563eb1c",
  emerald: "#059669",
  emeraldSoft: "#0596691e",
  amber: "#d97706",
  amberSoft: "#d977061e",
  danger: "#dc2626",
  dangerSoft: "#dc262620",
  slotIdle: "#cbd5e1",
  slotTyped: "#0f172a",
  slotGhost: "#0f172a30",
  slotUnderline: "#0f172a22",
  footerBg: "#f1f4f9e0",
  kbdBg: "#0f172a0d",
  kbdBorder: "#0f172a1f",
  dialogBackdrop: "#0f172a45",
};

export function getPalette(): Palette {
  return colorScheme() === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}
