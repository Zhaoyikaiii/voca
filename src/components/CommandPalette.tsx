import { computed, signal, Text, View } from "nsh";
import { Command, Dialog, type CommandEntry, type CommandGroup, type CommandItem } from "nsh/base";
import { getLocalizedModes, localizeDeckName, resolveWordMeaning } from "../i18n";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import type { AppView, PracticeMode } from "../types";

interface CommandPaletteProps {
  store: VocaStore;
  onTogglePin: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  const query = signal("");
  const msg = () => props.store.messages().palette;

  const items = computed<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const lang = props.store.language();
    const m = msg();
    const clipWord = props.store.clipboardCandidate();

    if (clipWord) {
      list.push({
        id: "action:clipboard_capture",
        label: m.captureClipboardWord(clipWord),
        keywords: ["clipboard", "capture", "paste", "剪贴板", "生词", clipWord],
        group: m.groupClipboard,
        shortcut: "mod+shift+v",
      });
    } else {
      list.push({
        id: "action:clipboard_capture",
        label: m.captureClipboard,
        keywords: ["clipboard", "capture", "剪贴板", "生词"],
        group: m.groupActions,
        shortcut: "mod+shift+v",
      });
    }

    list.push(
      {
        id: "action:speak",
        label: m.replayAudio,
        keywords: ["audio", "pronounce", "speak", "tab", "发音", "朗读"],
        group: m.groupActions,
        shortcut: "tab",
      },
      {
        id: "action:toggle_accent",
        label: m.toggleAccent(props.store.settings().accent),
        keywords: ["accent", "us", "uk", "美音", "英音"],
        group: m.groupActions,
        shortcut: "shift+tab",
      },
      {
        id: "action:toggle_auto_play_on_card",
        label: props.store.settings().autoPlayOnCard
          ? m.disableAutoPlayOnCard
          : m.enableAutoPlayOnCard,
        keywords: [
          "autoplay",
          "auto play",
          "pronounce",
          "speak",
          "audio",
          "card",
          "word",
          "自动朗读",
          "自动播音",
          "出题",
          "发音",
        ],
        group: m.groupActions,
      },
      {
        id: "action:hint",
        label: m.revealHint,
        keywords: ["hint", "reveal", "提示"],
        group: m.groupActions,
        shortcut: "alt+h",
      },
      {
        id: "action:skip",
        label: m.skipWord,
        keywords: ["skip", "next", "跳过"],
        group: m.groupActions,
        shortcut: "mod+enter",
      },
      {
        id: "action:favorite",
        label: props.store.currentCard()?.isFavorite ? m.removeFavorite : m.addFavorite,
        keywords: ["favorite", "star", "personal", "生词本", "收藏"],
        group: m.groupActions,
        shortcut: "mod+d",
      },
      {
        id: "action:edit_word",
        label: m.editWord,
        keywords: ["edit", "word", "修改", "编辑"],
        group: m.groupActions,
        shortcut: "mod+e",
      },
      {
        id: "action:toggle_pin",
        label: props.store.settings().pinned ? m.unpinWindow : m.pinWindow,
        keywords: ["pin", "window", "blur", "置顶", "钉住", "自动收起"],
        group: m.groupActions,
        shortcut: "mod+p",
      },
      {
        id: "action:toggle_language",
        label: m.toggleLanguage,
        keywords: ["language", "english", "chinese", "en", "zh", "i18n", "语言", "英文", "中文"],
        group: m.groupActions,
      },
      {
        id: "action:toggle_micro_cycle",
        label: props.store.settings().newWordMicroCycle
          ? m.disableMicroCycle
          : m.enableMicroCycle,
        keywords: ["cycle", "new word", "微循环", "三步"],
        group: m.groupActions,
      },
      {
        id: "action:weakness_drill",
        label: m.weaknessDrill,
        keywords: ["weakness", "drill", "keys", "弱点", "特训"],
        group: m.groupActions,
      },
      ...(props.store.availableUpdate()
        ? [
            {
              id: "action:open_update",
              label: m.openUpdate(props.store.availableUpdate()!.latestTag),
              keywords: ["update", "upgrade", "download", "release", "tag", "更新", "升级", "下载"],
              group: m.groupActions,
            },
          ]
        : []),
      {
        id: "action:check_updates",
        label: m.checkUpdates,
        keywords: ["update", "version", "tag", "release", "check", "更新", "版本", "检查更新"],
        group: m.groupActions,
      },
      {
        id: "view:stats",
        label: m.navStats,
        keywords: ["stats", "heatmap", "wpm", "analytics", "统计", "热力图"],
        group: m.groupNavigation,
        shortcut: "mod+2",
      },
      {
        id: "view:decks",
        label: m.navDecks,
        keywords: ["import", "export", "anki", "apkg", "csv", "导入", "导出", "词书"],
        group: m.groupNavigation,
        shortcut: "mod+3",
      },
      {
        id: "view:settings",
        label: m.navSettings,
        keywords: ["settings", "preferences", "language", "sound", "shortcut", "设置", "语言", "音效"],
        group: m.groupNavigation,
        shortcut: "mod+,",
      },
      {
        id: "view:wordbook",
        label: m.navWordbook,
        keywords: [
          "wordbook",
          "notebook",
          "vocab",
          "mistakes",
          "favorites",
          "mask",
          "phonetic",
          "生词本",
          "生题本",
          "错题本",
          "遮挡",
          "读法",
          "音标",
        ],
        group: m.groupNavigation,
        shortcut: "mod+5",
      },
    );

    const localizedModes = getLocalizedModes(lang);
    const altModes = getLocalizedModes(lang === "en" ? "zh" : "en");
    for (let idx = 0; idx < localizedModes.length; idx += 1) {
      const mode = localizedModes[idx];
      const alt = altModes[idx];
      list.push({
        id: `mode:${mode.id}`,
        label: `${mode.label} · ${mode.description}`,
        keywords: [mode.id, mode.label, mode.shortLabel, alt.label, alt.shortLabel, "模式", "mode"],
        group: m.groupModes,
        checked: props.store.activeMode() === mode.id,
      });
    }

    for (const deck of props.store.decks()) {
      const localizedDeck = localizeDeckName(deck.id, deck.name, lang);
      const altDeck = localizeDeckName(deck.id, deck.name, lang === "en" ? "zh" : "en");
      list.push({
        id: `deck:${deck.id}`,
        label: m.deckItem(localizedDeck, deck.wordCount, deck.dueCount),
        keywords: [deck.id, localizedDeck, altDeck, deck.name, deck.source, "词书", "deck"],
        group: m.groupDecks,
        checked: props.store.activeDeckId() === deck.id,
      });
    }

    const q = query().trim();
    const searchHits = props.store.searchAllWords(q, q ? 16 : 8);
    for (const hit of searchHits) {
      const localizedHitDeck = localizeDeckName(hit.deckId, hit.deckName, lang);
      list.push({
        id: `word:${hit.wordId}`,
        label: `${hit.spelling}  —  ${resolveWordMeaning(hit, lang)}`,
        keywords: [
          hit.spelling,
          hit.meaningEn,
          hit.meaningZh,
          localizedHitDeck,
          hit.deckName,
          hit.pos,
          "词条",
          "word",
        ],
        group: m.groupWords,
      });
    }

    return list;
  });

  function handleSelect(id: string): void {
    if (id.startsWith("deck:")) {
      props.store.closePalette();
      props.store.switchDeck(id.slice(5));
      return;
    }
    if (id.startsWith("mode:")) {
      const mode = id.slice(5) as PracticeMode;
      props.store.closePalette();
      if (mode === "weakness") {
        props.store.startWeaknessDrill();
      } else {
        props.store.switchMode(mode);
      }
      return;
    }
    if (id.startsWith("word:")) {
      props.store.jumpToWord(id.slice(5));
      return;
    }
    if (id.startsWith("view:")) {
      props.store.closePalette();
      props.store.openView(id.slice(5) as AppView);
      return;
    }

    props.store.closePalette();
    switch (id) {
      case "action:clipboard_capture":
        void props.store.captureClipboardWord();
        break;
      case "action:speak":
        void props.store.speakCurrentWord();
        break;
      case "action:toggle_accent":
        props.store.toggleAccentAndSpeak();
        break;
      case "action:toggle_auto_play_on_card":
        props.store.toggleAutoPlayOnCard();
        break;
      case "action:hint":
        props.store.revealHint();
        break;
      case "action:skip":
        props.store.skipCurrentWord();
        break;
      case "action:favorite":
        props.store.toggleFavoriteCurrent();
        break;
      case "action:edit_word":
        if (props.store.currentCard()) {
          props.store.openView("practice");
          props.store.editingWord.set(true);
        }
        break;
      case "action:toggle_pin":
        props.onTogglePin();
        break;
      case "action:toggle_language":
        props.store.toggleLanguage();
        break;
      case "action:toggle_micro_cycle":
        props.store.updateSettings({
          newWordMicroCycle: !props.store.settings().newWordMicroCycle,
        });
        props.store.showToast(
          props.store.settings().newWordMicroCycle
            ? props.store.messages().store.microCycleEnabled
            : props.store.messages().store.microCycleDisabled,
          "info",
        );
        break;
      case "action:weakness_drill":
        props.store.startWeaknessDrill();
        break;
      case "action:check_updates":
        void props.store.checkForUpdates(true);
        break;
      case "action:open_update":
        void props.store.openUpdateDownload();
        break;
    }
  }

  const palette = () => getPalette();

  return (
    <Dialog
      testID="command-palette-dialog"
      open={props.store.paletteOpen()}
      animation="fade"
      closeOnEscape
      closeOnBackdropPress
      accessibilityLabel={msg().a11yLabel}
      onOpenChange={(e) => {
        if (!e.open) {
          query.set("");
          props.store.closePalette();
        }
      }}
      backdropStyle={{
        backgroundColor: palette().dialogBackdrop,
      }}
      style={{
        width: 540,
        maxHeight: 368,
        alignSelf: "center",
        marginTop: 40,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: palette().borderStrong,
        backgroundColor: palette().surfaceElevated,
        overflow: "hidden",
      }}
    >
      <Command
        testID="command-palette"
        items={items()}
        query={query()}
        autoFocus
        placeholder={msg().placeholder}
        onQueryChange={(e) => query.set(e.query)}
        onSelect={(e) => {
          query.set("");
          handleSelect(e.id);
        }}
        onCancel={() => {
          query.set("");
          props.store.closePalette();
        }}
        searchBarStyle={{
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: palette().border,
        }}
        searchStyle={{
          fontSize: 14,
          color: palette().textPrimary,
        }}
        listStyle={{
          maxHeight: 284,
          paddingVertical: 6,
          paddingHorizontal: 6,
        }}
        groupStyle={{
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 4,
        }}
        itemClass="rounded-lg px-2.5 py-2 focus:bg-white/10"
        separatorStyle={{
          height: 1,
          marginVertical: 4,
          backgroundColor: palette().border,
        }}
        renderGroup={(group: CommandGroup) => (
          <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textMuted }}>
            {group.heading}
          </Text>
        )}
        renderItem={(entry: CommandEntry) => (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
              {entry.checked ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: palette().accent }}>✓</Text>
              ) : null}
              <Text style={{ fontSize: 13, color: palette().textPrimary, numberOfLines: 1 }}>
                {entry.label}
              </Text>
            </View>
            {entry.shortcutLabel ? (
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
                <Text style={{ fontSize: 10, fontWeight: "600", color: palette().textSecondary }}>
                  {entry.shortcutLabel}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        empty={
          <View style={{ paddingVertical: 28, alignItems: "center" }}>
            <Text style={{ fontSize: 13, color: palette().textMuted }}>{msg().empty}</Text>
          </View>
        }
      />
    </Dialog>
  );
}
