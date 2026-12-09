import {
  cleanup,
  effect,
  ErrorBoundary,
  keymap,
  mount,
  Notifications,
  platform,
  signal,
  Text,
  View,
} from "nsh";
import { Button, Progress } from "nsh/base";
import {
  Application,
  GlobalShortcut,
  isAvailable as desktopAvailable,
  Tray,
  Window,
  type MenuItem,
  type WindowRef,
} from "nsh/desktop";
import trayIcon from "./assets/tray-icon.svg";
import { CommandPalette } from "./src/components/CommandPalette";
import { compactKey, DECK_HINT_KEYS, HintBadge } from "./src/components/HintBadge";
import { ImportExportView } from "./src/components/ImportExportView";
import { PracticeStage } from "./src/components/PracticeStage";
import { SettingsView } from "./src/components/SettingsView";
import { StatsView } from "./src/components/StatsView";
import { WordbookView } from "./src/components/WordbookView";
import { localizeDeckName } from "./src/i18n";
import { createVocaStore, type VocaStore } from "./src/store";
import { getPalette } from "./src/theme";
import type { AppView } from "./src/types";

function safeKeyLabel(keystroke: string): string {
  const formatted = compactKey(keystroke);
  if (formatted) {
    return formatted;
  }
  try {
    return keymap.label(keystroke);
  } catch {
    return keystroke;
  }
}

function safeBindKey(
  keystroke: string,
  handler: () => void,
  options?: { when?: "always" | "notEditing"; overFocused?: boolean | "pointer"; scope?: "app" | "window" },
): () => void {
  try {
    return keymap.bind(keystroke, handler, options);
  } catch {
    return () => {};
  }
}

function safeBindKeys(
  bindings: Record<string, () => void>,
  options?: { when?: "always" | "notEditing"; overFocused?: boolean | "pointer"; scope?: "app" | "window" },
): () => void {
  try {
    return keymap.bind(bindings, options);
  } catch {
    return () => {};
  }
}

function ShortcutPill(props: { keys: string; label: string }) {
  const palette = () => getPalette();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 11, fontWeight: "500", color: palette().textSecondary }}>
        {props.label}
      </Text>
      <View
        style={{
          paddingHorizontal: 6,
          paddingVertical: 2,
          borderRadius: 5,
          backgroundColor: palette().kbdBg,
          borderWidth: 1,
          borderColor: palette().kbdBorder,
        }}
      >
        <Text style={{ fontSize: 10, fontWeight: "600", color: palette().textPrimary }}>
          {props.keys}
        </Text>
      </View>
    </View>
  );
}

function HairlineDivider() {
  const palette = () => getPalette();
  return (
    <View
      style={{
        width: 1,
        height: 12,
        backgroundColor: palette().border,
      }}
    />
  );
}

interface MainContentProps {
  store: VocaStore;
  onTogglePin: () => void;
  onHideWindow: () => void;
  onApplyGlobalShortcut: (shortcut: string) => Promise<void>;
  onOpenStatsPopout: () => void;
}

function MainContent(props: MainContentProps) {
  const palette = () => getPalette();
  const msg = () => props.store.messages();

  const unbindAll = [
    safeBindKey(
      "mod+k",
      () => {
        if (props.store.paletteOpen()) {
          props.store.closePalette();
        } else {
          props.store.openPalette();
        }
      },
      { when: "always" },
    ),
    safeBindKey("mod+p", () => props.onTogglePin(), { when: "always" }),
    safeBindKey("mod+1", () => props.store.openView("practice"), { when: "always" }),
    safeBindKey("mod+2", () => props.store.openView("stats"), { when: "always" }),
    safeBindKey("mod+3", () => props.store.openView("decks"), { when: "always" }),
    safeBindKey("mod+4", () => props.store.openView("settings"), { when: "always" }),
    safeBindKey("mod+5", () => props.store.openView("wordbook"), { when: "always" }),
    safeBindKey("mod+,", () => props.store.openView("settings"), { when: "always" }),
    safeBindKey(
      "alt+d",
      () => {
        if (!props.store.editingWord()) {
          props.store.openPalette();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "alt+m",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.cyclePracticeMode();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "tab",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          void props.store.speakCurrentWord();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "shift+tab",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.toggleAccentAndSpeak();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "alt+h",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.revealHint();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+/",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.revealHint();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+enter",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.skipCurrentWord();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+backspace",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.clearCurrentInput();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+d",
      () => {
        if (props.store.activeView() === "practice" && !props.store.paletteOpen() && !props.store.editingWord()) {
          props.store.toggleFavoriteCurrent();
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+e",
      () => {
        if (
          props.store.activeView() === "practice" &&
          !props.store.paletteOpen() &&
          !props.store.editingWord() &&
          props.store.currentCard()
        ) {
          props.store.editingWord.set(true);
        }
      },
      { when: "always" },
    ),
    safeBindKey(
      "mod+shift+v",
      () => {
        void props.store.captureClipboardWord();
      },
      { when: "always" },
    ),
    safeBindKey(
      "escape",
      () => {
        if (props.store.paletteOpen()) {
          props.store.closePalette();
          return;
        }
        if (props.store.editingWord()) {
          props.store.editingWord.set(false);
          props.store.requestTypingFocus();
          return;
        }
        if (props.store.activeView() !== "practice") {
          props.store.openView("practice");
          return;
        }
        if (!props.store.settings().pinned) {
          props.onHideWindow();
        }
      },
      { when: "always" },
    ),
  ];

  // Direct single-key shortcuts on non-typing views (stats / decks / settings) when no input is focused.
  effect(() => {
    const view = props.store.activeView();
    if (view === "practice" || props.store.paletteOpen() || props.store.editingWord()) {
      return;
    }
    const decks = props.store.decks();

    const bindings: Record<string, () => void> = {
      "1": () => props.store.openView("practice"),
      "2": () => props.store.openView("stats"),
      "3": () => props.store.openView("decks"),
      "4": () => props.store.openView("settings"),
      "5": () => props.store.openView("wordbook"),
    };

    if (view === "stats") {
      bindings.o = () => props.onOpenStatsPopout();
      bindings.w = () => props.store.startWeaknessDrill();
    } else if (view === "decks") {
      decks.slice(0, DECK_HINT_KEYS.length).forEach((deck, idx) => {
        bindings[DECK_HINT_KEYS[idx]] = () => props.store.switchDeck(deck.id);
      });
    } else if (view === "settings") {
      bindings.i = () => props.store.toggleLanguage();
      bindings.t = () => {
        const order = ["dark", "system", "light"] as const;
        const cur = props.store.settings().theme;
        const next = order[(order.indexOf(cur) + 1) % order.length];
        props.store.updateSettings({ theme: next });
      };
      bindings.g = () => {
        const goals = [10, 20, 30, 50];
        const cur = props.store.session().dailyGoal;
        const idx = goals.indexOf(cur);
        props.store.setDailyGoal(goals[(idx + 1) % goals.length]);
      };
      bindings.l = () => {
        const cur = props.store.settings().mistakePolicy;
        props.store.updateSettings({ mistakePolicy: cur === "lock" ? "backspace" : "lock" });
      };
      bindings.c = () => {
        props.store.updateSettings({ newWordMicroCycle: !props.store.settings().newWordMicroCycle });
      };
      bindings.a = () => props.store.toggleAutoPlayOnCard();
      bindings.v = () => {
        props.store.updateSettings({ soundEnabled: !props.store.settings().soundEnabled });
      };
      bindings.b = () => {
        const presets = ["red", "blue", "wood"] as const;
        const cur = props.store.settings().soundPreset;
        const next = presets[(presets.indexOf(cur) + 1) % presets.length];
        props.store.updateSettings({ soundPreset: next });
      };
      bindings.x = () => props.store.clearAudioCache();
      bindings.r = () => {
        props.store.updateSettings({ remindersEnabled: !props.store.settings().remindersEnabled });
      };
      bindings.u = () => {
        void props.store.checkForUpdates(true);
      };
    }

    const extra = props.store.getViewHintActions();
    for (const [k, handler] of Object.entries(extra)) {
      bindings[k.toLowerCase()] = handler;
    }

    const unbindViewKeys = safeBindKeys(bindings, { when: "notEditing" });
    return () => unbindViewKeys();
  });

  cleanup(() => {
    for (const unbind of unbindAll) {
      unbind();
    }
  });

  const progressPct = () => {
    const sess = props.store.session();
    const goal = Math.max(1, sess.dailyGoal);
    return Math.min(100, Math.round((sess.todayCompleted / goal) * 100));
  };

  const navItems = (): { id: AppView; label: string; keystroke: string }[] => [
    { id: "practice", label: msg().nav.practice, keystroke: "mod+1" },
    { id: "stats", label: msg().nav.stats, keystroke: "mod+2" },
    { id: "decks", label: msg().nav.decks, keystroke: "mod+3" },
    { id: "settings", label: msg().nav.settings, keystroke: "mod+4" },
    { id: "wordbook", label: msg().nav.wordbook, keystroke: "mod+5" },
  ];

  const isWindows = platform.os === "windows";

  return (
    <View
      testID="voca-root"
      style={{
        flex: 1,
        backgroundColor: palette().windowBg,
        borderRadius: isWindows ? 0 : 12,
        borderWidth: 1,
        borderColor: palette().borderStrong,
        overflow: "hidden",
      }}
    >
      {/* Raycast-style draggable top command header */}
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: 46,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          backgroundColor: palette().headerBg,
          borderBottomWidth: 1,
          borderBottomColor: palette().border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 }}>
          <View
            style={{
              width: 9,
              height: 9,
              borderRadius: 2.5,
              backgroundColor: palette().accent,
              transform: [{ rotate: "45deg" }],
            }}
          />
          <Text style={{ fontSize: 13, fontWeight: "700", color: palette().textPrimary }}>
            Voca
          </Text>
          <Text style={{ fontSize: 12, color: palette().textMuted }}>/</Text>
          <Button
            testID="deck-switcher-trigger"
            accessibilityLabel={msg().header.deckSwitcherA11y}
            onPress={() => props.store.openPalette()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: palette().surfaceMuted,
              borderWidth: 1,
              borderColor: palette().border,
              flexShrink: 1,
              minWidth: 0,
            }}
          >
            <Text
              testID="active-deck-name"
              style={{
                fontSize: 11,
                fontWeight: "500",
                color: palette().textSecondary,
                maxWidth: 94,
                numberOfLines: 1,
              }}
            >
              {props.store.activeDeckName()}
            </Text>
            <HintBadge label={compactKey("alt+d")} />
          </Button>
        </View>

        {/* Raycast neutral frosted segmented nav */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            padding: 2,
            borderRadius: 8,
            backgroundColor: palette().isDark ? "#00000038" : "#09090b08",
            borderWidth: 1,
            borderColor: palette().border,
          }}
        >
          {navItems().map((tab) => (
            <Button
              testID={`nav-${tab.id}`}
              selected={props.store.activeView() === tab.id}
              onPress={() => props.store.openView(tab.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                paddingHorizontal: 5,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor:
                  props.store.activeView() === tab.id
                    ? palette().surfaceActive
                    : "transparent",
                borderWidth: 1,
                borderColor:
                  props.store.activeView() === tab.id
                    ? palette().border
                    : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: props.store.activeView() === tab.id ? "600" : "500",
                  color:
                    props.store.activeView() === tab.id
                      ? palette().textPrimary
                      : palette().textMuted,
                }}
              >
                {tab.label}
              </Text>
              <HintBadge label={compactKey(tab.keystroke)} />
            </Button>
          ))}
        </View>

        {/* Window quick controls */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Button
            testID="pin-toggle-btn"
            accessibilityLabel={msg().header.pinA11y}
            onPress={() => props.onTogglePin()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: props.store.settings().pinned
                ? palette().amberSoft
                : palette().surfaceMuted,
              borderWidth: 1,
              borderColor: props.store.settings().pinned
                ? palette().amber
                : palette().border,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "500",
                color: props.store.settings().pinned ? palette().amber : palette().textSecondary,
              }}
            >
              {props.store.settings().pinned ? msg().header.pinned : msg().header.autoHide}
            </Text>
            <HintBadge label={compactKey("mod+p")} />
          </Button>

          <Button
            testID="palette-open-btn"
            accessibilityLabel={msg().header.paletteA11y}
            onPress={() => props.store.openPalette()}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: palette().kbdBg,
              borderWidth: 1,
              borderColor: palette().kbdBorder,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "600", color: palette().textPrimary }}>
              {safeKeyLabel("mod+k")}
            </Text>
          </Button>
        </View>
      </View>

      {/* Ultra-thin daily goal hairline */}
      <Progress
        value={progressPct()}
        accessibilityLabel={msg().header.dailyProgressA11y}
        trackStyle={{
          height: 1.5,
          width: "100%",
          backgroundColor: palette().border,
        }}
        indicatorStyle={{
          height: 1.5,
          backgroundColor: progressPct() >= 100 ? palette().emerald : palette().accent,
        }}
      />

      {/* Direct update prompt banner when a newer GitHub tag is detected */}
      {props.store.shouldPromptUpdate() ? (
        <View
          testID="update-prompt-banner"
          style={{
            paddingHorizontal: 14,
            paddingVertical: 7,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            backgroundColor: palette().accentSoft,
            borderBottomWidth: 1,
            borderBottomColor: palette().accent,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: palette().accent,
              }}
            />
            <Text
              testID="update-banner-text"
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: palette().textPrimary,
                numberOfLines: 1,
              }}
            >
              {msg().store.updateBannerText(
                props.store.shouldPromptUpdate()!.latestTag,
                props.store.shouldPromptUpdate()!.currentVersion,
              )}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Button
              testID="update-now-btn"
              onPress={() => void props.store.openUpdateDownload()}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: palette().accent,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
                {msg().store.updateNowBtn}
              </Text>
            </Button>
            <Button
              testID="update-skip-btn"
              onPress={() => props.store.skipUpdateVersion()}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: palette().surfaceMuted,
                borderWidth: 1,
                borderColor: palette().border,
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "500", color: palette().textSecondary }}>
                {msg().store.updateSkipBtn}
              </Text>
            </Button>
            <Button
              testID="update-later-btn"
              onPress={() => props.store.dismissUpdatePrompt()}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: "transparent",
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "500", color: palette().textMuted }}>
                {msg().store.updateLaterBtn}
              </Text>
            </Button>
          </View>
        </View>
      ) : null}

      {/* Main Stage Body */}
      <View style={{ flex: 1 }}>
        {!props.store.ready() ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 13, color: palette().textMuted }}>{msg().app.loading}</Text>
          </View>
        ) : props.store.bootError() ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: palette().danger }}>
              {msg().app.bootError(props.store.bootError()!)}
            </Text>
          </View>
        ) : props.store.activeView() === "practice" ? (
          <PracticeStage store={props.store} />
        ) : props.store.activeView() === "stats" ? (
          <StatsView store={props.store} onOpenPopout={props.onOpenStatsPopout} />
        ) : props.store.activeView() === "decks" ? (
          <ImportExportView store={props.store} />
        ) : props.store.activeView() === "wordbook" ? (
          <WordbookView store={props.store} />
        ) : (
          <SettingsView
            store={props.store}
            onApplyGlobalShortcut={props.onApplyGlobalShortcut}
            onTogglePin={props.onTogglePin}
          />
        )}
      </View>

      {/* Non-blocking floating toast */}
      {props.store.toast() ? (
        <View
          testID="toast-banner"
          style={{
            position: "absolute",
            bottom: 44,
            alignSelf: "center",
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 999,
            backgroundColor: palette().surfaceElevated,
            borderWidth: 1,
            borderColor:
              props.store.toast()!.tone === "error"
                ? palette().danger
                : props.store.toast()!.tone === "warning"
                ? palette().amber
                : props.store.toast()!.tone === "success"
                ? palette().emerald
                : palette().borderStrong,
            pointerEvents: "none",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
            {props.store.toast()!.message}
          </Text>
        </View>
      ) : null}

      {/* Raycast-style Action Bar Footer */}
      <View
        testID="voca-footer"
        style={{
          height: 36,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          backgroundColor: palette().footerBg,
          borderTopWidth: 1,
          borderTopColor: palette().border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: progressPct() >= 100 ? palette().emerald : palette().accent,
              }}
            />
            <Text testID="today-progress-text" style={{ fontSize: 11, fontWeight: "600", color: palette().textSecondary }}>
              {msg().footer.today(
                props.store.session().todayCompleted,
                props.store.session().dailyGoal,
              )}
            </Text>
          </View>
          <HairlineDivider />
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            {msg().footer.due(props.store.session().dueCount)}
          </Text>
          {props.store.session().combo > 0 ? (
            <View
              testID="combo-badge"
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor:
                  props.store.session().combo >= 5 ? palette().amberSoft : palette().emeraldSoft,
                borderWidth: 1,
                borderColor:
                  props.store.session().combo >= 5 ? palette().amber : palette().emerald,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "700",
                  color:
                    props.store.session().combo >= 5 ? palette().amber : palette().emerald,
                }}
              >
                {msg().footer.combo(props.store.session().combo)}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {props.store.activeView() === "practice" ? (
            <>
              <ShortcutPill keys={safeKeyLabel("tab")} label={msg().footer.audio} />
              <HairlineDivider />
              <ShortcutPill keys={safeKeyLabel("alt+h")} label={msg().footer.hint} />
              <HairlineDivider />
              <ShortcutPill keys={safeKeyLabel("mod+enter")} label={msg().footer.skip} />
              <HairlineDivider />
              <ShortcutPill keys={safeKeyLabel("mod+k")} label={msg().footer.actions} />
            </>
          ) : (
            <>
              <ShortcutPill keys={safeKeyLabel("escape")} label={msg().footer.backToPractice} />
              <HairlineDivider />
              <ShortcutPill keys={safeKeyLabel("mod+k")} label={msg().footer.commands} />
            </>
          )}
        </View>
      </View>

      <CommandPalette store={props.store} onTogglePin={props.onTogglePin} />
    </View>
  );
}

function VocaApp() {
  const store = createVocaStore();
  const windowOpen = signal(true);
  let mainWinRef: WindowRef | null = null;
  let registeredShortcut: string | null = null;

  if (desktopAvailable) {
    Application.setQuitMode("explicit");
  }

  const showMainWindow = (targetView?: AppView) => {
    store.syncExternalChanges();
    if (targetView) {
      store.openView(targetView);
    }
    windowOpen.set(true);
    mainWinRef?.show();
    mainWinRef?.focus();
    setTimeout(() => {
      store.requestTypingFocus();
    }, 16);
  };

  const hideMainWindow = () => {
    windowOpen.set(false);
  };

  const toggleMainWindow = () => {
    const state = mainWinRef?.state();
    if (windowOpen() && state?.visible && state?.focused) {
      hideMainWindow();
    } else {
      showMainWindow();
    }
  };

  const togglePin = () => {
    const nextPinned = !store.settings().pinned;
    store.updateSettings({ pinned: nextPinned });
    mainWinRef?.set({
      closeOnBlur: !nextPinned,
      level: nextPinned ? "floating" : "normal",
    });
    store.showToast(
      nextPinned ? store.messages().app.pinEnabledToast : store.messages().app.pinDisabledToast,
      "info",
    );
  };

  const registerGlobalHotkey = async (shortcut: string, explicitUserAction: boolean) => {
    const trimmed = shortcut.trim();
    if (!trimmed) {
      store.shortcutError.set(store.messages().app.shortcutEmpty);
      return;
    }
    if (registeredShortcut && desktopAvailable) {
      try {
        GlobalShortcut.unregister(registeredShortcut);
      } catch {
        // Ignore unregister failures.
      }
      registeredShortcut = null;
    }
    if (!desktopAvailable) {
      store.updateSettings({ globalShortcut: trimmed });
      store.shortcutError.set(null);
      return;
    }
    try {
      const ok = await GlobalShortcut.register(trimmed, () => toggleMainWindow());
      if (ok) {
        registeredShortcut = trimmed;
        store.updateSettings({ globalShortcut: trimmed });
        store.shortcutError.set(null);
        if (explicitUserAction) {
          store.showToast(
            store.messages().app.shortcutUpdated(safeKeyLabel(trimmed)),
            "success",
          );
        }
      } else {
        store.shortcutError.set(store.messages().app.shortcutOccupiedError(trimmed));
        if (explicitUserAction) {
          store.showToast(store.messages().app.shortcutOccupiedToast, "error");
        }
      }
    } catch (err) {
      store.shortcutError.set(
        store.messages().app.shortcutInvalid(
          trimmed,
          err instanceof Error ? err.message : String(err),
        ),
      );
    }
  };

  const openStatsPopout = () => {
    if (!desktopAvailable) {
      store.openView("stats");
      return;
    }
    store.refreshStats();
    try {
      Window.open(
        () => (
          <View style={{ flex: 1, backgroundColor: getPalette().windowBg }}>
            <StatsView store={store} isPopout />
          </View>
        ),
        {
          id: "voca-stats",
          title: store.messages().app.statsPopoutTitle,
          defaultSize: { width: 820, height: 620 },
          defaultPosition: "center",
          restoreBounds: true,
          resizable: true,
        },
      );
    } catch {
      store.openView("stats");
    }
  };

  let hotkeyInitialized = false;
  effect(() => {
    if (!store.ready() || hotkeyInitialized) {
      return;
    }
    hotkeyInitialized = true;
    void registerGlobalHotkey(store.settings().globalShortcut, false);
  });

  // System tray with live progress summary and context menu (F01)
  effect(() => {
    if (!desktopAvailable) {
      return;
    }
    const sess = store.session();
    const deckList = store.decks();
    const remindersOn = store.settings().remindersEnabled;
    const lang = store.language();
    const trayMsg = store.messages().tray;
    const pendingUpdate = store.availableUpdate();
    const goalHit = sess.todayCompleted >= sess.dailyGoal && sess.dailyGoal > 0;

    const deckSubmenu: MenuItem[] = deckList.map((deck) => ({
      label: `${localizeDeckName(deck.id, deck.name, lang)} (${deck.wordCount})`,
      checked: store.activeDeckId() === deck.id,
      onSelect: () => {
        store.switchDeck(deck.id);
        showMainWindow("practice");
      },
    }));

    try {
      Tray.set({
        icon: trayIcon,
        tooltip: trayMsg.tooltip(sess.todayCompleted, sess.dailyGoal, sess.totalDueCount),
        title: [
          {
            text: ` ${sess.todayCompleted}/${sess.dailyGoal}`,
            color: goalHit ? "#34d399" : undefined,
          },
        ],
        onClick: () => toggleMainWindow(),
        menu: [
          {
            label: trayMsg.practiceNow,
            onSelect: () => showMainWindow("practice"),
          },
          {
            label: trayMsg.switchDeck,
            submenu: deckSubmenu,
          },
          {
            label: trayMsg.openStats,
            onSelect: () => showMainWindow("stats"),
          },
          {
            label: trayMsg.openWordbook,
            onSelect: () => showMainWindow("wordbook"),
          },
          {
            label: trayMsg.captureClipboard,
            onSelect: () => {
              showMainWindow("practice");
              void store.captureClipboardWord();
            },
          },
          { type: "separator" },
          {
            label: trayMsg.reminders,
            checked: remindersOn,
            onSelect: () => store.updateSettings({ remindersEnabled: !remindersOn }),
          },
          pendingUpdate
            ? {
                label: trayMsg.updateAvailable(pendingUpdate.latestTag),
                onSelect: () => {
                  showMainWindow("practice");
                  void store.openUpdateDownload();
                },
              }
            : {
                label: trayMsg.checkUpdates,
                onSelect: () => {
                  showMainWindow("settings");
                  void store.checkForUpdates(true);
                },
              },
          { type: "separator" },
          {
            label: trayMsg.quit,
            role: "quit",
            onSelect: () => Application.quit(),
          },
        ],
      });
    } catch {
      // Ignore tray errors in environments without a system tray.
    }
  });

  // Periodic micro-review notification timer (F12)
  effect(() => {
    const cfg = store.settings();
    if (!cfg.remindersEnabled) {
      return;
    }
    const intervalMs = Math.max(1, cfg.reminderIntervalMin) * 60 * 1000;
    const timer = setInterval(() => {
      void store.sendMicroReviewNotification(false);
    }, intervalMs);
    return () => clearInterval(timer);
  });

  // Lightweight live-sync watcher for external MCP database writes (PRAGMA data_version)
  effect(() => {
    if (!store.ready() || !windowOpen()) {
      return;
    }
    const timer = setInterval(() => {
      store.syncExternalChanges();
    }, 2500);
    return () => clearInterval(timer);
  });

  const stopReopen = desktopAvailable
    ? Application.on("reopen", () => showMainWindow())
    : () => {};
  let stopNotif = () => {};
  try {
    stopNotif = Notifications.on("press", () => showMainWindow("practice"));
  } catch {
    // Notifications unavailable.
  }

  cleanup(() => {
    stopReopen();
    stopNotif();
    if (desktopAvailable) {
      try {
        GlobalShortcut.unregisterAll();
        Tray.set(null);
      } catch {
        // Ignore cleanup errors.
      }
    }
    store.dispose();
  });

  return (
    <Window
      id="main"
      title="Voca"
      kind="popup"
      frame="none"
      backdrop="hud"
      transparent
      shadow
      resizable
      movable
      defaultSize={{ width: 680, height: 460 }}
      minSize={{ width: 600, height: 420 }}
      defaultPosition="center"
      restoreBounds
      open={windowOpen()}
      closeOnBlur={!store.settings().pinned}
      closeOnEscape={false}
      level={store.settings().pinned ? "floating" : "normal"}
      ref={(win) => {
        mainWinRef = win;
      }}
      onOpenChange={(e) => {
        windowOpen.set(e.open);
      }}
      onFocusChange={(e) => {
        if (e.focused) {
          store.syncExternalChanges();
          if (store.activeView() === "practice") {
            store.requestTypingFocus();
          }
        }
      }}
    >
      <ErrorBoundary
        fallback={(err, reset) => (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
              gap: 12,
              backgroundColor: getPalette().windowBg,
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: "700", color: getPalette().danger }}>
              {store.messages().app.unexpectedError}
            </Text>
            <Text style={{ fontSize: 12, color: getPalette().textSecondary }}>
              {err instanceof Error ? err.message : String(err)}
            </Text>
            <Button
              onPress={reset}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 8,
                backgroundColor: getPalette().accent,
              }}
            >
              <Text style={{ fontSize: 12, color: "#ffffff" }}>{store.messages().app.reload}</Text>
            </Button>
          </View>
        )}
      >
        <MainContent
          store={store}
          onTogglePin={togglePin}
          onHideWindow={hideMainWindow}
          onApplyGlobalShortcut={(shortcut) => registerGlobalHotkey(shortcut, true)}
          onOpenStatsPopout={openStatsPopout}
        />
      </ErrorBoundary>
    </Window>
  );
}

mount(VocaApp);
