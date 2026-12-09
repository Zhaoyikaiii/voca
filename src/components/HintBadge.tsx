import { platform, Text, View } from "nsh";
import { getPalette } from "../theme";

export const DECK_HINT_KEYS = ["q", "w", "e", "r", "t", "y", "u", "o"] as const;

export function compactKey(keystroke: string): string {
  const isMac = platform.os === "macos";
  const isWindows = platform.os === "windows";
  const parts = keystroke
    .trim()
    .toLowerCase()
    .split("+")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return "";
  }

  if (isMac) {
    const modMap: Record<string, string> = {
      mod: "⌘",
      meta: "⌘",
      cmd: "⌘",
      super: "⌘",
      alt: "⌥",
      option: "⌥",
      shift: "⇧",
      ctrl: "⌃",
      control: "⌃",
    };
    const keyMap: Record<string, string> = {
      enter: "↵",
      return: "↵",
      tab: "Tab",
      escape: "Esc",
      esc: "Esc",
      backspace: "⌫",
      delete: "⌦",
      space: "Space",
      up: "↑",
      down: "↓",
      left: "←",
      right: "→",
    };
    let out = "";
    for (const part of parts) {
      if (modMap[part]) {
        out += modMap[part];
      } else if (keyMap[part]) {
        out += keyMap[part];
      } else {
        out += part.toUpperCase();
      }
    }
    return out;
  }

  const modMap: Record<string, string> = {
    mod: "Ctrl",
    ctrl: "Ctrl",
    control: "Ctrl",
    alt: "Alt",
    option: "Alt",
    shift: "Shift",
    meta: isWindows ? "Win" : "Super",
    super: isWindows ? "Win" : "Super",
    cmd: isWindows ? "Win" : "Super",
  };
  const keyMap: Record<string, string> = {
    enter: "Enter",
    return: "Enter",
    tab: "Tab",
    escape: "Esc",
    esc: "Esc",
    backspace: "Bksp",
    delete: "Del",
    space: "Space",
    up: "Up",
    down: "Down",
    left: "Left",
    right: "Right",
  };

  return parts
    .map((part) => modMap[part] ?? keyMap[part] ?? part.toUpperCase())
    .join("+");
}

interface HintBadgeProps {
  label: string;
  onAccent?: boolean;
}

export function HintBadge(props: HintBadgeProps) {
  const palette = () => getPalette();
  const isCompact = () => props.label.length > 3;
  return (
    <View
      testID={`hint-tag-${props.label.toLowerCase().replace(/[^a-z0-9]/g, "")}`}
      style={{
        paddingHorizontal: isCompact() ? 4 : 5,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: props.onAccent ? "#00000033" : palette().kbdBg,
        borderWidth: 1,
        borderColor: props.onAccent ? "#ffffff28" : palette().kbdBorder,
      }}
    >
      <Text
        style={{
          fontSize: isCompact() ? 9 : 9.5,
          fontWeight: "600",
          color: props.onAccent ? "#ffffffd9" : palette().textMuted,
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}
