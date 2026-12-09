import { cleanup, Clipboard, Picker, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import { DECK_HINT_KEYS, HintBadge } from "./HintBadge";

interface ImportExportViewProps {
  store: VocaStore;
}

const SAMPLE_PLACEHOLDER =
  "支持 JSON 数组、CSV (spelling,meaning_zh,phonetic_us,pos) 或 Markdown 表格 / 列表：\n- resilient: 有韧性的\n- latency: 延迟";

export function ImportExportView(props: ImportExportViewProps) {
  const deckName = signal("我的导入词书");
  const format = signal<"markdown" | "csv" | "json">("markdown");
  const rawContent = signal("");
  const statusText = signal<string | null>(null);
  const exportedPreview = signal<{ filename: string; content: string; count: number } | null>(null);

  const palette = () => getPalette();

  async function handlePickFile(): Promise<void> {
    try {
      const picked = await Picker.pickFiles({
        multiple: false,
        filters: [
          {
            name: "词书文件 (JSON / CSV / Markdown / Anki .apkg)",
            extensions: ["json", "csv", "tsv", "md", "markdown", "txt", "apkg"],
          },
        ],
      });
      if (!picked || picked.length === 0) {
        return;
      }
      const chosen = picked[0];
      if (!chosen.file || chosen.status === "tooLarge") {
        statusText.set("文件过大或不可读");
        return;
      }
      const baseName = chosen.name.replace(/\.[^.]+$/, "") || deckName();
      const ext = chosen.name.split(".").pop()?.toLowerCase() ?? "";
      if (ext === "apkg") {
        const buf = await chosen.file.arrayBuffer();
        const outcome = props.store.importApkgDeck(baseName, new Uint8Array(buf));
        statusText.set(`已导入 Anki 词库「${outcome.deckName}」：+${outcome.importedCount} 词`);
      } else {
        const text = await chosen.file.text();
        const detected = ext === "json" ? "json" : ext === "csv" || ext === "tsv" ? "csv" : "markdown";
        const outcome = props.store.importTextDeck(baseName, detected, text);
        statusText.set(`已导入「${outcome.deckName}」（${outcome.format}）：+${outcome.importedCount} 词`);
      }
    } catch (err) {
      statusText.set(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function handlePasteImport(): void {
    const content = rawContent().trim();
    if (!content) {
      statusText.set("请先粘贴 JSON / CSV / Markdown 词表内容");
      return;
    }
    try {
      const outcome = props.store.importTextDeck(deckName().trim() || "自定义词书", format(), content);
      statusText.set(`导入成功：「${outcome.deckName}」共 ${outcome.importedCount} 词（跳过 ${outcome.skippedCount}）`);
      rawContent.set("");
    } catch (err) {
      statusText.set(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleExport(deckId: string, exportFormat: "json" | "csv"): Promise<void> {
    try {
      const payload = props.store.exportDeck(deckId, exportFormat);
      exportedPreview.set({
        filename: payload.filename,
        content: payload.content,
        count: payload.wordCount,
      });
      await Clipboard.writeText(payload.content);
      props.store.showToast(`已导出 ${payload.filename}（${payload.wordCount} 词）并复制到剪贴板`, "success");
    } catch (err) {
      props.store.showToast(err instanceof Error ? err.message : String(err), "error");
    }
  }

  cleanup(
    props.store.setViewHintActions({
      i: () => void handlePickFile(),
      x: () => handlePasteImport(),
    }),
  );

  return (
    <Scroll
      testID="decks-view"
      style={{ flex: 1 }}
      contentStyle={{ paddingHorizontal: 18, paddingVertical: 12, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: palette().textPrimary }}>
            词书管理与多格式导入导出
          </Text>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            内置词书开箱即用，支持 JSON / CSV / Markdown / Anki .apkg 毫秒入库
          </Text>
        </View>
        <Button
          testID="pick-deck-file-btn"
          onPress={() => void handlePickFile()}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: palette().accent,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
            选择本地文件导入
          </Text>
          <HintBadge label="I" onAccent />
        </Button>
      </View>

      {/* Deck list */}
      <View style={{ gap: 8 }}>
        {props.store.decks().map((deck, idx) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 10,
              borderWidth: 1,
              borderColor:
                props.store.activeDeckId() === deck.id ? palette().borderStrong : palette().border,
              backgroundColor:
                props.store.activeDeckId() === deck.id ? palette().surfaceMuted : palette().surface,
              gap: 10,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
                  {deck.name}
                </Text>
                {props.store.activeDeckId() === deck.id ? (
                  <Text style={{ fontSize: 10, fontWeight: "700", color: palette().accent }}>
                    当前
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontSize: 11, color: palette().textMuted }}>
                共 {deck.wordCount} 词 · 掌握 {deck.masteredCount} · 学习中 {deck.learningCount} · 待复习 {deck.dueCount}
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button
                onPress={() => props.store.switchDeck(deck.id)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor: palette().surfaceActive,
                  borderWidth: 1,
                  borderColor: palette().borderStrong,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
                  开始练习
                </Text>
                {idx < DECK_HINT_KEYS.length ? (
                  <HintBadge label={DECK_HINT_KEYS[idx].toUpperCase()} />
                ) : null}
              </Button>
              <Button
                testID={`export-json-${deck.id}`}
                onPress={() => void handleExport(deck.id, "json")}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>JSON</Text>
              </Button>
              <Button
                testID={`export-csv-${deck.id}`}
                onPress={() => void handleExport(deck.id, "csv")}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>CSV</Text>
              </Button>
            </View>
          </View>
        ))}
      </View>

      {/* Paste importer */}
      <View
        style={{
          padding: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: palette().border,
          backgroundColor: palette().surface,
          gap: 8,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
          粘贴词表快速导入
        </Text>

        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Input
            testID="import-deck-name-input"
            value={deckName()}
            placeholder="输入新词书名称"
            onChange={(e) => deckName.set(e.value)}
            style={{
              flex: 1,
              height: 32,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: palette().border,
              backgroundColor: palette().surfaceMuted,
              color: palette().textPrimary,
              fontSize: 12,
            }}
          />
          {(["markdown", "csv", "json"] as const).map((fmt) => (
            <Button
              testID={`import-fmt-${fmt}`}
              onPress={() => format.set(fmt)}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 6,
                borderRadius: 7,
                backgroundColor:
                  format() === fmt ? palette().surfaceActive : palette().surface,
                borderWidth: 1,
                borderColor:
                  format() === fmt ? palette().borderStrong : palette().border,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: format() === fmt ? palette().textPrimary : palette().textMuted,
                }}
              >
                {fmt.toUpperCase()}
              </Text>
            </Button>
          ))}
        </View>

        <Input
          testID="import-content-input"
          multiline
          value={rawContent()}
          placeholder={SAMPLE_PLACEHOLDER}
          onChange={(e) => rawContent.set(e.value)}
          style={{
            height: 82,
            padding: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: palette().border,
            backgroundColor: palette().surfaceMuted,
            color: palette().textPrimary,
            fontSize: 12,
          }}
        />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text testID="import-status-text" style={{ fontSize: 11, color: palette().emerald }}>
            {statusText() ?? ""}
          </Text>
          <Button
            testID="submit-paste-import-btn"
            onPress={() => handlePasteImport()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 7,
              backgroundColor: palette().accent,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
              立即导入入库
            </Text>
            <HintBadge label="X" onAccent />
          </Button>
        </View>
      </View>

      {exportedPreview() ? (
        <View
          testID="export-preview-box"
          style={{
            padding: 10,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: palette().border,
            backgroundColor: palette().surfaceMuted,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
            最近导出：{exportedPreview()!.filename}（{exportedPreview()!.count} 词，已写入剪贴板）
          </Text>
          <Text style={{ fontSize: 10, color: palette().textMuted, numberOfLines: 4 }}>
            {exportedPreview()!.content}
          </Text>
        </View>
      ) : null}
    </Scroll>
  );
}
