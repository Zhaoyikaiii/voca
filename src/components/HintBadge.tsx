import { platform, Text, View } from "nsh";
import { getPalette } from "../theme";

export const DECK_HINT_KEYS = ["q", "w", "e", "r", "t", "y", "u", "o"] as const;

export function compactKey(keystroke: string): string {
  const isMac = platform.os === "macos";
  const parts = keystroke.toLowerCase().split("+");
  const modMap: Record<string, string> = isMac
    ? { mod: "⌘", alt: "⌥", shift: "⇧", ctrl: "⌃" }
    : { mod: "^", alt: "Alt+", shift: "⇧", ctrl: "^" };
  const keyMap: Record<string, string> = {
    enter: "↵",
    tab: "Tab",
    escape: "Esc",
    backspace: "⌫",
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

interface HintBadgeProps {
  label: string;
  onAccent?: boolean;
}

export function HintBadge(props: HintBadgeProps) {
  const palette = () => getPalette();
  return (
    <View
      testID={`hint-tag-${props.label.toLowerCase().replace(/[^a-z0-9]/g, "")}`}
      style={{
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: props.onAccent ? "#00000033" : palette().kbdBg,
        borderWidth: 1,
        borderColor: props.onAccent ? "#ffffff28" : palette().kbdBorder,
      }}
    >
      <Text
        style={{
          fontSize: 9.5,
          fontWeight: "600",
          color: props.onAccent ? "#ffffffd9" : palette().textMuted,
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}
