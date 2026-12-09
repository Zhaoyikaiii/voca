import { cleanup, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import type { WordbookEntry } from "voca-native";
import { localizeDeckName, resolveWordMeaning } from "../i18n";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import type { Accent, WordbookFilter, WordbookMaskMode } from "../types";
import { HintBadge } from "./HintBadge";

interface WordbookViewProps {
  store: VocaStore;
}

interface TimelineGroup {
  dateKey: string;
  entries: WordbookEntry[];
}

function localDateOffsetKey(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function groupByDate(entries: WordbookEntry[]): TimelineGroup[] {
  const groups: TimelineGroup[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.dateKey === entry.dateKey) {
      last.entries.push(entry);
    } else {
      groups.push({ dateKey: entry.dateKey, entries: [entry] });
    }
  }
  return groups;
}

export function WordbookView(props: WordbookViewProps) {
  const revealedIds = signal<Record<string, boolean>>({});
  const revealAllTemp = signal(false);
  const speakingSpelling = signal<string | null>(null);

  const palette = () => getPalette();
  const msg = () => props.store.messages().wordbook;
  const lang = () => props.store.language();
  const entries = () => props.store.wordbookEntries();
  const maskMode = () => props.store.wordbookMaskMode();
  const filter = () => props.store.wordbookFilter();
  const sortOrder = () => props.store.wordbookSort();
  const accent = (): Accent => props.store.settings().accent;

  const todayKey = localDateOffsetKey(0);
  const yesterdayKey = localDateOffsetKey(1);

  function resetReveals(): void {
    revealedIds.set({});
    revealAllTemp.set(false);
  }

  function isRowRevealed(wordId: string): boolean {
    if (maskMode() === "none" || revealAllTemp()) {
      return true;
    }
    return Boolean(revealedIds()[wordId]);
  }

  function toggleRowReveal(wordId: string): void {
    if (maskMode() === "none") {
      return;
    }
    if (revealAllTemp()) {
      revealAllTemp.set(false);
      revealedIds.set({});
      return;
    }
    const prev = revealedIds();
    revealedIds.set({ ...prev, [wordId]: !prev[wordId] });
  }

  function handleChangeMaskMode(next: WordbookMaskMode): void {
    props.store.setWordbookMaskMode(next);
    resetReveals();
  }

  function handleCycleMaskMode(): void {
    props.store.cycleWordbookMaskMode();
    resetReveals();
  }

  function handleToggleRevealAll(): void {
    if (maskMode() === "none") {
      return;
    }
    if (revealAllTemp()) {
      revealAllTemp.set(false);
      revealedIds.set({});
    } else {
      revealAllTemp.set(true);
    }
  }

  function handleToggleAccent(): void {
    const next: Accent = accent() === "us" ? "uk" : "us";
    props.store.updateSettings({ accent: next });
    props.store.showToast(
      next === "us"
        ? props.store.messages().store.accentSwitchedUs
        : props.store.messages().store.accentSwitchedUk,
      "info",
      1400,
    );
  }

  async function handleSpeak(entry: WordbookEntry): Promise<void> {
    speakingSpelling.set(entry.spelling);
    try {
      await props.store.speakWordEntry(entry);
    } finally {
      if (speakingSpelling() === entry.spelling) {
        speakingSpelling.set(null);
      }
    }
  }

  function formatGroupTitle(dateKey: string): string {
    if (dateKey === todayKey) {
      return `${msg().dateToday} · ${dateKey}`;
    }
    if (dateKey === yesterdayKey) {
      return `${msg().dateYesterday} · ${dateKey}`;
    }
    return dateKey;
  }

  function activePhonetic(entry: WordbookEntry): string {
    const preferred = accent() === "uk" ? entry.phoneticUk : entry.phoneticUs;
    const fallback = accent() === "uk" ? entry.phoneticUs : entry.phoneticUk;
    return (preferred || fallback || "").trim();
  }

  cleanup(
    props.store.setViewHintActions({
      q: () => {
        props.store.setWordbookFilter("all");
        resetReveals();
      },
      w: () => {
        props.store.setWordbookFilter("favorites");
        resetReveals();
      },
      e: () => {
        props.store.setWordbookFilter("mistakes");
        resetReveals();
      },
      m: () => handleCycleMaskMode(),
      r: () => handleToggleRevealAll(),
      s: () => props.store.toggleWordbookSort(),
      a: () => handleToggleAccent(),
    }),
  );

  const filterTabs: { id: WordbookFilter; label: () => string; hint: string }[] = [
    { id: "all", label: () => msg().filterAll, hint: "Q" },
    { id: "favorites", label: () => msg().filterFavorites, hint: "W" },
    { id: "mistakes", label: () => msg().filterMistakes, hint: "E" },
  ];

  const maskTabs: { id: WordbookMaskMode; label: () => string }[] = [
    { id: "meaning", label: () => msg().maskMeaning },
    { id: "spelling", label: () => msg().maskSpelling },
    { id: "none", label: () => msg().maskNone },
  ];

  const groups = () => groupByDate(entries());
  const hasAnyFilterOrQuery = () => filter() !== "all" || props.store.wordbookQuery().trim().length > 0;

  return (
    <View testID="wordbook-view" style={{ flex: 1, paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
      {/* Title & top controls */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: palette().textPrimary }}>
            {msg().title}
          </Text>
          <View
            testID="wordbook-count-badge"
            style={{
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 999,
              backgroundColor: palette().accentSoft,
              borderWidth: 1,
              borderColor: palette().accent,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "700", color: palette().accent }}>
              {msg().countSummary(entries().length)}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Button
            testID="wordbook-accent-btn"
            onPress={() => handleToggleAccent()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 7,
              backgroundColor: palette().surfaceMuted,
              borderWidth: 1,
              borderColor: palette().border,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textSecondary }}>
              {accent() === "uk" ? msg().accentUk : msg().accentUs}
            </Text>
            <HintBadge label="A" />
          </Button>

          <Button
            testID="wordbook-sort-btn"
            onPress={() => props.store.toggleWordbookSort()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 7,
              backgroundColor: palette().surfaceMuted,
              borderWidth: 1,
              borderColor: palette().border,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
              {sortOrder() === "desc" ? `↓ ${msg().sortNewest}` : `↑ ${msg().sortOldest}`}
            </Text>
            <HintBadge label="S" />
          </Button>

          <Button
            testID="wordbook-drill-mistakes-btn"
            onPress={() => props.store.switchMode("mistake")}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 7,
              backgroundColor: palette().accent,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
              {msg().startMistakePracticeBtn}
            </Text>
          </Button>
        </View>
      </View>

      {/* Filter + Masking Mode Bar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        {/* Source Filter */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            padding: 2,
            borderRadius: 8,
            backgroundColor: palette().surfaceMuted,
            borderWidth: 1,
            borderColor: palette().border,
          }}
        >
          {filterTabs.map((tab) => {
            const active = () => filter() === tab.id;
            return (
              <Button
                testID={`wordbook-filter-${tab.id}`}
                selected={active()}
                onPress={() => {
                  props.store.setWordbookFilter(tab.id);
                  resetReveals();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: active() ? palette().surfaceActive : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: active() ? "700" : "500",
                    color: active() ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {tab.label()}
                </Text>
                <HintBadge label={tab.hint} />
              </Button>
            );
          })}
        </View>

        {/* Mask Mode Controls */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              padding: 2,
              borderRadius: 8,
              backgroundColor: palette().surfaceMuted,
              borderWidth: 1,
              borderColor: palette().border,
            }}
          >
            {maskTabs.map((tab) => {
              const active = () => maskMode() === tab.id;
              return (
                <Button
                  testID={`wordbook-mask-mode-${tab.id}`}
                  selected={active()}
                  onPress={() => handleChangeMaskMode(tab.id)}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: active() ? palette().accentSoft : "transparent",
                    borderWidth: 1,
                    borderColor: active() ? palette().accent : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: active() ? "700" : "500",
                      color: active() ? palette().accent : palette().textMuted,
                    }}
                  >
                    {tab.label()}
                  </Text>
                </Button>
              );
            })}
          </View>
          <HintBadge label="M" />
        </View>
      </View>

      {/* Search + Reveal All Strip */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View
          style={{
            flex: 1,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: palette().border,
            backgroundColor: palette().surface,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <Input
            testID="wordbook-search-input"
            value={props.store.wordbookQuery()}
            placeholder={msg().searchPlaceholder}
            onChange={(e) => props.store.setWordbookQuery(e.value)}
            style={{ fontSize: 12, color: palette().textPrimary }}
          />
        </View>

        {maskMode() !== "none" ? (
          <Button
            testID="wordbook-reveal-all-btn"
            onPress={() => handleToggleRevealAll()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 9,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: revealAllTemp() ? palette().emeraldSoft : palette().surfaceMuted,
              borderWidth: 1,
              borderColor: revealAllTemp() ? palette().emerald : palette().border,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: revealAllTemp() ? palette().emerald : palette().textPrimary,
              }}
            >
              {revealAllTemp() ? msg().hideAllBtn : msg().revealAllBtn}
            </Text>
            <HintBadge label="R" />
          </Button>
        ) : null}
      </View>

      {/* Subtle helper hint */}
      {entries().length > 0 ? (
        <Text style={{ fontSize: 10, color: palette().textMuted }}>
          {msg().tipMasking}
        </Text>
      ) : null}

      {/* Chronological Timeline List */}
      <Scroll
        testID="wordbook-list"
        style={{ flex: 1 }}
        contentStyle={{ paddingBottom: 14, gap: 10 }}
      >
        {entries().length === 0 ? (
          <View
            testID="wordbook-empty-state"
            style={{
              marginTop: 22,
              padding: 22,
              borderRadius: 12,
              backgroundColor: palette().surface,
              borderWidth: 1,
              borderColor: palette().border,
              alignItems: "center",
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "700", color: palette().textPrimary }}>
              {msg().emptyTitle}
            </Text>
            <Text
              style={{
                fontSize: 12,
                color: palette().textSecondary,
                textAlign: "center",
                maxWidth: 420,
              }}
            >
              {hasAnyFilterOrQuery() ? msg().emptyFiltered : msg().emptyDesc}
            </Text>
            <Button
              testID="wordbook-go-practice-btn"
              onPress={() => props.store.openView("practice")}
              style={{
                marginTop: 4,
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 8,
                backgroundColor: palette().accent,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                {msg().goPracticeBtn}
              </Text>
            </Button>
          </View>
        ) : (
          groups().map((group) => (
            <View
              testID={`wordbook-group-${group.dateKey}`}
              style={{ gap: 6 }}
            >
              {/* Date Group Header */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 4,
                  paddingTop: 2,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: palette().accent,
                    }}
                  />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: palette().textSecondary,
                    }}
                  >
                    {formatGroupTitle(group.dateKey)}
                  </Text>
                </View>
                <Text style={{ fontSize: 10, fontWeight: "600", color: palette().textMuted }}>
                  {msg().groupCount(group.entries.length)}
                </Text>
              </View>

              {/* Group Entries */}
              {group.entries.map((entry) => {
                const revealed = () => isRowRevealed(entry.wordId);
                const spellingMasked = () => maskMode() === "spelling" && !revealed();
                const meaningMasked = () => maskMode() === "meaning" && !revealed();
                const phonetic = () => activePhonetic(entry);
                const isSpeaking = () => speakingSpelling() === entry.spelling;
                const meaningText = () => resolveWordMeaning(entry, lang());
                const deckLabel = () => localizeDeckName(entry.deckId, entry.deckName, lang());

                return (
                  <View
                    testID={`wordbook-row-${entry.spelling}`}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: 10,
                      backgroundColor: palette().surface,
                      borderWidth: 1,
                      borderColor: isSpeaking() ? palette().accent : palette().border,
                      gap: 6,
                    }}
                  >
                    {/* Top Row: Spelling + IPA/Audio + Tags + Actions */}
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          flex: 1,
                          minWidth: 0,
                          flexWrap: "wrap",
                        }}
                      >
                        {/* Spelling or Masked Spelling Button */}
                        {spellingMasked() ? (
                          <Button
                            testID={`wordbook-mask-spelling-${entry.spelling}`}
                            accessibilityLabel={msg().revealRowA11y}
                            onPress={() => toggleRowReveal(entry.wordId)}
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 6,
                              backgroundColor: palette().surfaceActive,
                              borderWidth: 1,
                              borderColor: palette().borderStrong,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: "600",
                                color: palette().textSecondary,
                              }}
                            >
                              {msg().maskedSpellingHint(entry.spelling.length)}
                            </Text>
                          </Button>
                        ) : (
                          <Button
                            testID={`wordbook-spelling-${entry.spelling}`}
                            onPress={() => {
                              if (maskMode() === "spelling") {
                                toggleRowReveal(entry.wordId);
                              } else {
                                void handleSpeak(entry);
                              }
                            }}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 5,
                              paddingVertical: 1,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 14,
                                fontWeight: "700",
                                color: palette().textPrimary,
                              }}
                            >
                              {entry.spelling}
                            </Text>
                            {entry.pos ? (
                              <Text
                                style={{
                                  fontSize: 10,
                                  fontWeight: "600",
                                  color: palette().textMuted,
                                }}
                              >
                                {entry.pos}
                              </Text>
                            ) : null}
                          </Button>
                        )}

                        {/* Pronunciation / IPA pill — always visible so user can read & hear it */}
                        <Button
                          testID={`wordbook-speak-${entry.spelling}`}
                          accessibilityLabel={msg().speakA11y(entry.spelling)}
                          onPress={() => void handleSpeak(entry)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: isSpeaking()
                              ? palette().accentSoft
                              : palette().surfaceMuted,
                            borderWidth: 1,
                            borderColor: isSpeaking() ? palette().accent : palette().border,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "700",
                              color: isSpeaking() ? palette().accent : palette().textSecondary,
                            }}
                          >
                            ♪
                          </Text>
                          <Text
                            testID={`wordbook-phonetic-${entry.spelling}`}
                            style={{
                              fontSize: 11,
                              fontWeight: "500",
                              color: isSpeaking() ? palette().accent : palette().textSecondary,
                            }}
                          >
                            {phonetic()
                              ? `${accent() === "uk" ? msg().accentUk : msg().accentUs} ${phonetic()}`
                              : accent() === "uk"
                              ? msg().accentUk
                              : msg().accentUs}
                          </Text>
                        </Button>
                      </View>

                      {/* Right Badges & Action Controls */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                        {entry.timeLabel ? (
                          <Text style={{ fontSize: 10, color: palette().textMuted }}>
                            {entry.timeLabel}
                          </Text>
                        ) : null}

                        {entry.isMistake ? (
                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 2,
                              borderRadius: 999,
                              backgroundColor: palette().dangerSoft,
                              borderWidth: 1,
                              borderColor: palette().danger,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: "600", color: palette().danger }}>
                              {entry.mistakeCount > 0
                                ? msg().badgeMistake(entry.mistakeCount)
                                : entry.hintCount > 0
                                ? msg().badgeHint(entry.hintCount)
                                : msg().badgeMistake(Math.max(1, entry.lapses))}
                            </Text>
                          </View>
                        ) : null}

                        <Button
                          testID={`wordbook-fav-${entry.spelling}`}
                          accessibilityLabel={
                            entry.isFavorite ? msg().unfavoriteA11y : msg().favoriteA11y
                          }
                          onPress={() =>
                            props.store.toggleWordbookFavorite(entry.wordId, entry.spelling)
                          }
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: entry.isFavorite
                              ? palette().amberSoft
                              : palette().surfaceMuted,
                            borderWidth: 1,
                            borderColor: entry.isFavorite ? palette().amber : palette().border,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "600",
                              color: entry.isFavorite ? palette().amber : palette().textMuted,
                            }}
                          >
                            {entry.isFavorite ? "★" : "☆"}
                          </Text>
                        </Button>

                        <Button
                          testID={`wordbook-practice-${entry.spelling}`}
                          onPress={() => props.store.jumpToWord(entry.wordId)}
                          style={{
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: palette().surfaceMuted,
                            borderWidth: 1,
                            borderColor: palette().border,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "600",
                              color: palette().textPrimary,
                            }}
                          >
                            {msg().practiceBtn}
                          </Text>
                        </Button>
                      </View>
                    </View>

                    {/* Bottom Row: Meaning (or Masked Meaning Curtain) + Deck label */}
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      {meaningMasked() ? (
                        <Button
                          testID={`wordbook-mask-meaning-${entry.spelling}`}
                          accessibilityLabel={msg().revealRowA11y}
                          onPress={() => toggleRowReveal(entry.wordId)}
                          style={{
                            flex: 1,
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            borderRadius: 6,
                            backgroundColor: palette().surfaceActive,
                            borderWidth: 1,
                            borderColor: palette().borderStrong,
                            alignItems: "flex-start",
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: "500",
                              color: palette().textMuted,
                            }}
                          >
                            {`▒▒▒  ${msg().maskedMeaningHint}`}
                          </Text>
                        </Button>
                      ) : (
                        <Button
                          testID={`wordbook-meaning-${entry.spelling}`}
                          onPress={() => {
                            if (maskMode() === "meaning") {
                              toggleRowReveal(entry.wordId);
                            }
                          }}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            alignItems: "flex-start",
                            paddingVertical: 1,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              color: palette().textSecondary,
                              numberOfLines: 2,
                            }}
                          >
                            {meaningText()}
                          </Text>
                        </Button>
                      )}

                      <Text
                        style={{
                          fontSize: 10,
                          color: palette().textMuted,
                          flexShrink: 0,
                        }}
                      >
                        {deckLabel()}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ))
        )}
      </Scroll>
    </View>
  );
}
