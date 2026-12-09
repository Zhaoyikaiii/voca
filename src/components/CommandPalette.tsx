import { computed, signal, Text, View } from "nsh";
import { Command, Dialog, type CommandEntry, type CommandGroup, type CommandItem } from "nsh/base";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import { PRACTICE_MODES, type PracticeMode } from "../types";

interface CommandPaletteProps {
  store: VocaStore;
  onTogglePin: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  const query = signal("");

  const items = computed<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const clipWord = props.store.clipboardCandidate();

    if (clipWord) {
      list.push({
        id: "action:clipboard_capture",
        label: `收录剪贴板生词：${clipWord}`,
        keywords: ["clipboard", "capture", "paste", "剪贴板", "生词", clipWord],
        group: "剪贴板速收",
        shortcut: "mod+shift+v",
      });
    } else {
      list.push({
        id: "action:clipboard_capture",
        label: "从剪贴板收录生词",
        keywords: ["clipboard", "capture", "剪贴板", "生词"],
        group: "快捷动作",
        shortcut: "mod+shift+v",
      });
    }

    list.push(
      {
        id: "action:speak",
        label: "重播当前单词发音",
        keywords: ["audio", "pronounce", "speak", "tab", "发音", "朗读"],
        group: "快捷动作",
        shortcut: "tab",
      },
      {
        id: "action:toggle_accent",
        label: `切换英音 / 美音（当前：${props.store.settings().accent === "uk" ? "英音 UK" : "美音 US"}）`,
        keywords: ["accent", "us", "uk", "美音", "英音"],
        group: "快捷动作",
        shortcut: "shift+tab",
      },
      {
        id: "action:hint",
        label: "提示下一字母",
        keywords: ["hint", "reveal", "提示"],
        group: "快捷动作",
        shortcut: "alt+h",
      },
      {
        id: "action:skip",
        label: "跳过当前词并加入重练队列",
        keywords: ["skip", "next", "跳过"],
        group: "快捷动作",
        shortcut: "mod+enter",
      },
      {
        id: "action:favorite",
        label: props.store.currentCard()?.isFavorite ? "从个人生词本移出当前词" : "加入个人生词本",
        keywords: ["favorite", "star", "personal", "生词本", "收藏"],
        group: "快捷动作",
        shortcut: "mod+d",
      },
      {
        id: "action:edit_word",
        label: "编辑当前词条",
        keywords: ["edit", "word", "修改", "编辑"],
        group: "快捷动作",
      },
      {
        id: "action:toggle_pin",
        label: props.store.settings().pinned
          ? "切换为失焦自动收起（Raycast 模式）"
          : "置顶钉住浮窗（专注连续练习）",
        keywords: ["pin", "window", "blur", "置顶", "钉住", "自动收起"],
        group: "快捷动作",
        shortcut: "mod+p",
      },
      {
        id: "action:toggle_micro_cycle",
        label: props.store.settings().newWordMicroCycle
          ? "关闭新词三步微循环"
          : "开启新词三步微循环（跟打 → 默写 → 复检）",
        keywords: ["cycle", "new word", "微循环", "三步"],
        group: "快捷动作",
      },
      {
        id: "action:weakness_drill",
        label: "生成 20 词弱点键位专项训练",
        keywords: ["weakness", "drill", "keys", "弱点", "特训"],
        group: "快捷动作",
      },
      {
        id: "view:stats",
        label: "打开学习统计看板与键位热图",
        keywords: ["stats", "heatmap", "wpm", "analytics", "统计", "热力图"],
        group: "页面导航",
        shortcut: "mod+2",
      },
      {
        id: "view:decks",
        label: "词书导入与备份导出（JSON / CSV / MD / .apkg）",
        keywords: ["import", "export", "anki", "apkg", "csv", "导入", "导出", "词书"],
        group: "页面导航",
        shortcut: "mod+3",
      },
      {
        id: "view:settings",
        label: "偏好设置（快捷键 / 音效 / 动效 / 提醒）",
        keywords: ["settings", "preferences", "sound", "shortcut", "设置", "音效"],
        group: "页面导航",
        shortcut: "mod+,",
      },
    );

    for (const mode of PRACTICE_MODES) {
      list.push({
        id: `mode:${mode.id}`,
        label: `${mode.label} · ${mode.description}`,
        keywords: [mode.id, mode.label, mode.shortLabel, "模式", "mode"],
        group: "切换练习模式",
        checked: props.store.activeMode() === mode.id,
      });
    }

    for (const deck of props.store.decks()) {
      list.push({
        id: `deck:${deck.id}`,
        label: `${deck.name}（${deck.wordCount} 词 · 待复习 ${deck.dueCount}）`,
        keywords: [deck.id, deck.name, deck.source, "词书", "deck"],
        group: "切换词书",
        checked: props.store.activeDeckId() === deck.id,
      });
    }

    const q = query().trim();
    const searchHits = props.store.searchAllWords(q, q ? 16 : 8);
    for (const hit of searchHits) {
      list.push({
        id: `word:${hit.wordId}`,
        label: `${hit.spelling}  —  ${hit.meaningZh}`,
        keywords: [hit.spelling, hit.meaningZh, hit.deckName, hit.pos, "词条", "word"],
        group: "词条检索与直达",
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
      props.store.openView(id.slice(5) as "stats" | "decks" | "settings");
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
        props.store.editingWord.set(true);
        break;
      case "action:toggle_pin":
        props.onTogglePin();
        break;
      case "action:toggle_micro_cycle":
        props.store.updateSettings({
          newWordMicroCycle: !props.store.settings().newWordMicroCycle,
        });
        props.store.showToast(
          props.store.settings().newWordMicroCycle
            ? "已开启新词三步微循环"
            : "已关闭新词三步微循环",
          "info",
        );
        break;
      case "action:weakness_drill":
        props.store.startWeaknessDrill();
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
      accessibilityLabel="Voca 命令面板"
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
        maxHeight: 360,
        alignSelf: "center",
        marginTop: 42,
        borderRadius: 14,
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
        placeholder="输入关键词切换词书、模式、执行动作或直达词条…"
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
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: palette().border,
        }}
        searchStyle={{
          fontSize: 14,
          color: palette().textPrimary,
        }}
        listStyle={{
          maxHeight: 280,
          paddingVertical: 6,
          paddingHorizontal: 6,
        }}
        groupStyle={{
          paddingHorizontal: 10,
          paddingTop: 8,
          paddingBottom: 4,
        }}
        itemClass="rounded-lg px-2.5 py-2 focus:bg-accent/20"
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
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              {entry.checked ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: palette().emerald }}>✓</Text>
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
            <Text style={{ fontSize: 13, color: palette().textMuted }}>未找到匹配的命令或词条</Text>
          </View>
        }
      />
    </Dialog>
  );
}
