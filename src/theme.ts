import { colorScheme } from "nsh";

export interface Palette {
  isDark: boolean;
  windowBg: string;
  headerBg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  surfaceActive: string;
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
  windowBg: "#0a0a0cc4",
  headerBg: "#07070948",
  surface: "#ffffff08",
  surfaceElevated: "#141417f2",
  surfaceMuted: "#ffffff0d",
  surfaceActive: "#ffffff19",
  border: "#ffffff13",
  borderStrong: "#ffffff24",
  textPrimary: "#f5f5f7",
  textSecondary: "#a1a1aa",
  textMuted: "#6c6c76",
  accent: "#ff6363",
  accentSoft: "#ff636324",
  emerald: "#32d583",
  emeraldSoft: "#32d58320",
  amber: "#f5a623",
  amberSoft: "#f5a62322",
  danger: "#ff5c5c",
  dangerSoft: "#ff5c5c22",
  slotIdle: "#3f3f46",
  slotTyped: "#fafafa",
  slotGhost: "#ffffff30",
  slotUnderline: "#ffffff1f",
  footerBg: "#070709d6",
  kbdBg: "#ffffff11",
  kbdBorder: "#ffffff21",
  dialogBackdrop: "#00000080",
};

const LIGHT_PALETTE: Palette = {
  isDark: false,
  windowBg: "#f5f5f7d6",
  headerBg: "#ffffff52",
  surface: "#ffffff99",
  surfaceElevated: "#fffffff5",
  surfaceMuted: "#09090b0b",
  surfaceActive: "#09090b16",
  border: "#09090b14",
  borderStrong: "#09090b26",
  textPrimary: "#111114",
  textSecondary: "#52525b",
  textMuted: "#71717a",
  accent: "#e5484d",
  accentSoft: "#e5484d1a",
  emerald: "#16a34a",
  emeraldSoft: "#16a34a1a",
  amber: "#d97706",
  amberSoft: "#d977061c",
  danger: "#dc2626",
  dangerSoft: "#dc26261a",
  slotIdle: "#cbd5e1",
  slotTyped: "#09090b",
  slotGhost: "#09090b30",
  slotUnderline: "#09090b22",
  footerBg: "#ededf0dc",
  kbdBg: "#09090b0c",
  kbdBorder: "#09090b1f",
  dialogBackdrop: "#09090b45",
};

export function getPalette(): Palette {
  return colorScheme() === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}
