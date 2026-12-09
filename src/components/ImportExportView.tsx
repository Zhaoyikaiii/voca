import { cleanup, Clipboard, Picker, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { localizeDeckName } from "../i18n";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import { DECK_HINT_KEYS, HintBadge } from "./HintBadge";

interface ImportExportViewProps {
  store: VocaStore;
}

export function ImportExportView(props: ImportExportViewProps) {
  const deckNameDirty = signal(false);
  const customDeckName = signal("");
  const format = signal<"markdown" | "csv" | "json">("markdown");
  const rawContent = signal("");
  const statusText = signal<string | null>(null);
  const exportedPreview = signal<{ filename: string; content: string; count: number } | null>(null);

  const palette = () => getPalette();
  const msg = () => props.store.messages().importExport;
  const lang = () => props.store.language();
  const displayedDeckName = () => (deckNameDirty() ? customDeckName() : msg().defaultDeckName);

  async function handlePickFile(): Promise<void> {
    try {
      const picked = await Picker.pickFiles({
        multiple: false,
        filters: [
          {
            name: msg().fileFilterName,
            extensions: ["json", "csv", "tsv", "md", "markdown", "txt", "apkg"],
          },
        ],
      });
      if (!picked || picked.length === 0) {
        return;
      }
      const chosen = picked[0];
      if (!chosen.file || chosen.status === "tooLarge") {
        statusText.set(msg().fileUnreadable);
        return;
      }
      const baseName = chosen.name.replace(/\.[^.]+$/, "") || displayedDeckName();
      const ext = chosen.name.split(".").pop()?.toLowerCase() ?? "";
      if (ext === "apkg") {
        const buf = await chosen.file.arrayBuffer();
        const outcome = props.store.importApkgDeck(baseName, new Uint8Array(buf));
        statusText.set(msg().importedApkg(outcome.deckName, outcome.importedCount));
      } else {
        const text = await chosen.file.text();
        const detected = ext === "json" ? "json" : ext === "csv" || ext === "tsv" ? "csv" : "markdown";
        const outcome = props.store.importTextDeck(baseName, detected, text);
        statusText.set(msg().importedFile(outcome.deckName, outcome.format, outcome.importedCount));
      }
    } catch (err) {
      statusText.set(msg().importFailed(err instanceof Error ? err.message : String(err)));
    }
  }

  function handlePasteImport(): void {
    const content = rawContent().trim();
    if (!content) {
      statusText.set(msg().pasteEmpty);
      return;
    }
    try {
      const targetName = displayedDeckName().trim() || msg().fallbackDeckName;
      const outcome = props.store.importTextDeck(targetName, format(), content);
      statusText.set(msg().pasteSuccess(outcome.deckName, outcome.importedCount, outcome.skippedCount));
      rawContent.set("");
    } catch (err) {
      statusText.set(msg().importFailed(err instanceof Error ? err.message : String(err)));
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
      props.store.showToast(msg().exportToast(payload.filename, payload.wordCount), "success");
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
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: palette().textPrimary }}>
            {msg().title}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            {msg().subtitle}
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
            {msg().pickFileBtn}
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
                  {localizeDeckName(deck.id, deck.name, lang())}
                </Text>
                {props.store.activeDeckId() === deck.id ? (
                  <Text style={{ fontSize: 10, fontWeight: "700", color: palette().accent }}>
                    {msg().activeBadge}
                  </Text>
                ) : null}
              </View>
              <Text style={{ fontSize: 11, color: palette().textMuted }}>
                {msg().deckStats(
                  deck.wordCount,
                  deck.masteredCount,
                  deck.learningCount,
                  deck.dueCount,
                )}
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
                  {msg().practiceBtn}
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
          {msg().pasteTitle}
        </Text>

        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Input
            testID="import-deck-name-input"
            value={displayedDeckName()}
            placeholder={msg().deckNamePlaceholder}
            onChange={(e) => {
              deckNameDirty.set(true);
              customDeckName.set(e.value);
            }}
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
          placeholder={msg().samplePlaceholder}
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text testID="import-status-text" style={{ fontSize: 11, color: palette().emerald, flex: 1 }}>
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
              {msg().importNowBtn}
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
            {msg().exportPreviewTitle(exportedPreview()!.filename, exportedPreview()!.count)}
          </Text>
          <Text style={{ fontSize: 10, color: palette().textMuted, numberOfLines: 4 }}>
            {exportedPreview()!.content}
          </Text>
        </View>
      ) : null}
    </Scroll>
  );
}
