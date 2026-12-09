import { Canvas, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Area, Bar, Cell, Grid, Line, Plot, PlotAxis } from "nsh/base/plot";
import type { KeyStatSummary } from "voca-native";
import { localizeDeckName } from "../i18n";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import { ANSI_KEYBOARD_ROWS } from "../types";
import { HintBadge } from "./HintBadge";

interface StatsViewProps {
  store: VocaStore;
  isPopout?: boolean;
  onOpenPopout?: () => void;
}

function formatPct(value: number): string {
  return `${Math.round(value)}%`;
}

export function StatsView(props: StatsViewProps) {
  const hoveredHeatIdx = signal<number | null>(null);
  const hoveredWpmIdx = signal<number | null>(null);
  const hoveredDeckIdx = signal<number | null>(null);

  const palette = () => getPalette();
  const data = () => props.store.stats();
  const msg = () => props.store.messages().stats;
  const lang = () => props.store.language();

  const heatmapMax = () => {
    const items = data().heatmap;
    let peak = 4;
    for (const day of items) {
      if (day.count > peak) peak = day.count;
    }
    return peak;
  };

  const keyStatMap = () => {
    const map = new Map<string, KeyStatSummary>();
    for (const item of data().keyStats) {
      map.set(item.key.toLowerCase(), item);
    }
    return map;
  };

  const hoveredHeatDay = () => {
    const idx = hoveredHeatIdx();
    if (idx === null) return null;
    return data().heatmap[idx] ?? null;
  };

  const hoveredWpmPoint = () => {
    const idx = hoveredWpmIdx();
    if (idx === null) return null;
    return data().wpmTrend[idx] ?? null;
  };

  return (
    <Scroll
      testID="stats-view"
      style={{ flex: 1 }}
      contentStyle={{ paddingHorizontal: 18, paddingVertical: 12, gap: 12 }}
    >
      {/* Header & actions */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: palette().textPrimary }}>
            {msg().title}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            {msg().subtitle}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {!props.isPopout && props.onOpenPopout ? (
            <Button
              testID="open-stats-popout-btn"
              onPress={() => props.onOpenPopout?.()}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 7,
                backgroundColor: palette().surfaceMuted,
                borderWidth: 1,
                borderColor: palette().border,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textSecondary }}>
                {msg().popoutBtn}
              </Text>
              <HintBadge label="O" />
            </Button>
          ) : null}
          <Button
            testID="start-weakness-drill-btn"
            onPress={() => props.store.startWeaknessDrill()}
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
              {msg().weaknessBtn}
            </Text>
            <HintBadge label="W" onAccent />
          </Button>
        </View>
      </View>

      {/* Top summary row + Canvas goal ring */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View
          style={{
            width: 118,
            padding: 10,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: palette().border,
            backgroundColor: palette().surface,
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <Canvas
            style={{ width: 64, height: 64 }}
            draw={(cx, size) => {
              const current = data().todayCompleted;
              const goal = Math.max(1, data().dailyGoal);
              const ratio = Math.min(1, current / goal);
              const center = size.width / 2;
              const radius = 25;
              cx.clearRect(0, 0, size.width, size.height);
              cx.lineWidth = 6;
              cx.strokeStyle = palette().isDark ? "#ffffff1f" : "#0f172a18";
              cx.beginPath();
              cx.arc(center, center, radius, 0, Math.PI * 2);
              cx.stroke();

              cx.strokeStyle = ratio >= 1 ? palette().amber : palette().emerald;
              cx.lineCap = "round";
              cx.beginPath();
              cx.arc(center, center, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
              cx.stroke();

              cx.fillStyle = palette().textPrimary;
              cx.font = "700 13px sans-serif";
              cx.textAlign = "center";
              cx.textBaseline = "middle";
              cx.fillText(`${Math.round(ratio * 100)}%`, center, center);
            }}
          />
          <Text style={{ fontSize: 11, color: palette().textSecondary }}>
            {msg().todayGoal(data().todayCompleted, data().dailyGoal)}
          </Text>
        </View>

        <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[
            { label: msg().streakLabel, value: msg().streakValue(data().streakDays), color: palette().emerald },
            { label: msg().reviewsLabel, value: msg().reviewsValue(data().totalReviews), color: palette().accent },
            { label: msg().bestComboLabel, value: `${data().bestCombo}x`, color: palette().amber },
            {
              label: msg().speedAccuracyLabel,
              value: `${Math.round(data().avgWpm)} WPM · ${formatPct(data().avgAccuracy)}`,
              color: palette().textPrimary,
            },
          ].map((card) => (
            <View
              style={{
                flex: 1,
                minWidth: 180,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                justifyContent: "space-between",
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 11, color: palette().textMuted }}>{card.label}</Text>
              <Text style={{ fontSize: 15, fontWeight: "700", color: card.color }}>
                {card.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Study Activity Heatmap (Plot + Cell) */}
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
            {msg().heatmapTitle}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textSecondary, flexShrink: 1, textAlign: "right" }}>
            {hoveredHeatDay()
              ? msg().heatmapHoverDetail(
                  hoveredHeatDay()!.date,
                  hoveredHeatDay()!.reviewCount,
                  hoveredHeatDay()!.masteredCount,
                  formatPct(hoveredHeatDay()!.accuracy),
                )
              : msg().heatmapHoverHint}
          </Text>
        </View>
        {data().heatmap.length > 0 ? (
          <Plot
            data={data().heatmap}
            xScale={{ type: "band", paddingInner: 0.16, paddingOuter: 0.05 }}
            yScale={{ type: "band", paddingInner: 0.16, paddingOuter: 0.05 }}
            colorScale={{
              type: "sequential",
              domain: [0, heatmapMax()],
              range: palette().isDark
                ? ["#1c1c21", "#3b1d24", "#7a2732", "#c83e46", "#ff6363"]
                : ["#e4e4e7", "#fecdd3", "#fda4af", "#fb7185", "#e5484d"],
            }}
            accessibilityLabel={msg().heatmapA11y}
            onHoverChange={(e) => hoveredHeatIdx.set(e.index)}
            style={{ height: 116, marginLeft: 30, marginBottom: 18 }}
          >
            <Cell
              x="week"
              y="weekday"
              value="count"
              cornerRadii={3}
              hoverCellStyle={{ borderWidth: 1.5, borderColor: palette().textPrimary, borderRadius: 4 }}
            />
            <PlotAxis
              placement="left"
              labelStyle={{ fontSize: 10, color: palette().textMuted, paddingRight: 6 }}
            />
            <PlotAxis
              placement="bottom"
              ticks={6}
              labelStyle={{ fontSize: 10, color: palette().textMuted, paddingTop: 4 }}
            />
          </Plot>
        ) : (
          <Text style={{ fontSize: 12, color: palette().textMuted }}>{msg().heatmapEmpty}</Text>
        )}
      </View>

      {/* WPM & Accuracy Dual Trend (Plot + Area + Line) */}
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
            {msg().trendTitle}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textSecondary, flexShrink: 1, textAlign: "right" }}>
            {hoveredWpmPoint()
              ? msg().trendHoverDetail(
                  hoveredWpmPoint()!.label,
                  hoveredWpmPoint()!.wpm,
                  hoveredWpmPoint()!.accuracy,
                )
              : msg().trendLegend}
          </Text>
        </View>
        {data().wpmTrend.length >= 2 ? (
          <Plot
            data={data().wpmTrend}
            yScale={{ type: "linear", domain: [0, Math.max(80, ...data().wpmTrend.map((p) => p.wpm + 12))] }}
            y2Scale={{ type: "linear", domain: [0, 100] }}
            accessibilityLabel={msg().trendA11y}
            onHoverChange={(e) => hoveredWpmIdx.set(e.index)}
            style={{ height: 120, marginLeft: 30, marginRight: 30, marginBottom: 16 }}
          >
            <Grid ticks={4} style={{ stroke: palette().border }} />
            <Area
              y1="wpm"
              style={{ fill: palette().accentSoft, stroke: palette().accent, strokeWidth: 2 }}
            />
            <Line
              y="accuracy"
              scale="y2"
              style={{ stroke: palette().emerald, strokeWidth: 2 }}
            />
            <PlotAxis
              placement="left"
              ticks={4}
              labelStyle={{ fontSize: 10, color: palette().textMuted, paddingRight: 4 }}
            />
            <PlotAxis
              placement="right"
              scale="y2"
              ticks={4}
              format={(val) => `${Math.round(val)}%`}
              labelStyle={{ fontSize: 10, color: palette().emerald, paddingLeft: 4 }}
            />
          </Plot>
        ) : (
          <Text style={{ fontSize: 12, color: palette().textMuted }}>
            {msg().trendEmpty}
          </Text>
        )}
      </View>

      {/* Deck Mastery Distribution (Plot + Stacked Bar) */}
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
            {msg().deckMasteryTitle}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textSecondary, flexShrink: 1, textAlign: "right" }}>
            {hoveredDeckIdx() !== null && data().deckProgress[hoveredDeckIdx()!]
              ? msg().deckMasteryHover(
                  localizeDeckName(
                    data().deckProgress[hoveredDeckIdx()!].deckId,
                    data().deckProgress[hoveredDeckIdx()!].deckName,
                    lang(),
                  ),
                  data().deckProgress[hoveredDeckIdx()!].masteredCount,
                  data().deckProgress[hoveredDeckIdx()!].learningCount,
                  data().deckProgress[hoveredDeckIdx()!].newCount,
                )
              : msg().deckMasteryLegend}
          </Text>
        </View>
        {data().deckProgress.length > 0 ? (
          <Plot
            data={data().deckProgress}
            xScale={{ type: "band", paddingInner: 0.28, paddingOuter: 0.1 }}
            accessibilityLabel={msg().deckMasteryA11y}
            onHoverChange={(e) => hoveredDeckIdx.set(e.index)}
            style={{ height: 110, marginLeft: 28, marginBottom: 20 }}
          >
            <Bar value="masteredCount" stack="words" cornerRadii={2} style={{ fill: palette().emerald }} />
            <Bar value="learningCount" stack="words" cornerRadii={2} style={{ fill: palette().amber }} />
            <Bar value="newCount" stack="words" cornerRadii={2} style={{ fill: palette().slotIdle }} />
            <PlotAxis
              placement="left"
              ticks={3}
              labelStyle={{ fontSize: 10, color: palette().textMuted, paddingRight: 4 }}
            />
            <PlotAxis
              placement="bottom"
              format={(_, idx) => {
                const row = data().deckProgress[idx];
                return row ? localizeDeckName(row.deckId, row.deckName, lang()).slice(0, 10) : "";
              }}
              labelStyle={{ fontSize: 10, color: palette().textMuted, paddingTop: 4 }}
            />
          </Plot>
        ) : null}
      </View>

      {/* ANSI Keyboard Latency & Error Heatmap (Canvas) + Top 5 Weak Bigrams */}
      <View
        style={{
          padding: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: palette().border,
          backgroundColor: palette().surface,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
            {msg().keyboardTitle}
          </Text>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            {msg().keyboardLegend}
          </Text>
        </View>

        <Canvas
          testID="ansi-keyboard-heatmap"
          style={{ height: 124, width: "100%" }}
          draw={(cx, size) => {
            const statsMap = keyStatMap();
            cx.clearRect(0, 0, size.width, size.height);
            const gap = 6;
            const maxCols = 10;
            const keyW = Math.min(54, (size.width - gap * (maxCols + 1)) / maxCols);
            const keyH = 34;
            const startY = 6;

            ANSI_KEYBOARD_ROWS.forEach((row, rowIdx) => {
              const rowWidth = row.length * keyW + (row.length - 1) * gap;
              const startX = (size.width - rowWidth) / 2;
              const y = startY + rowIdx * (keyH + gap);
              row.forEach((key, colIdx) => {
                const x = startX + colIdx * (keyW + gap);
                const stat = statsMap.get(key);
                let fill = palette().isDark ? "#1c1c21" : "#e4e4e7";
                let textCol = palette().textSecondary;
                if (stat && stat.totalCount > 0) {
                  if (stat.errorRate >= 15) {
                    fill = "#ff5c5ccc";
                    textCol = "#ffffff";
                  } else if (stat.errorRate >= 5 || stat.avgLatencyMs >= 260) {
                    fill = "#f5a623cc";
                    textCol = "#ffffff";
                  } else {
                    fill = "#32d583a8";
                    textCol = "#ffffff";
                  }
                }
                cx.fillStyle = fill;
                cx.fillRect(x, y, keyW, keyH);
                cx.strokeStyle = palette().border;
                cx.lineWidth = 1;
                cx.strokeRect(x, y, keyW, keyH);

                cx.fillStyle = textCol;
                cx.font = "700 12px sans-serif";
                cx.textAlign = "center";
                cx.textBaseline = "middle";
                cx.fillText(key.toUpperCase(), x + keyW / 2, y + (stat ? 12 : keyH / 2));

                if (stat && stat.totalCount > 0) {
                  cx.font = "500 9px sans-serif";
                  const sub =
                    stat.errorRate > 0
                      ? msg().keyboardKeyErr(Math.round(stat.errorRate))
                      : `${Math.round(stat.avgLatencyMs)}ms`;
                  cx.fillText(sub, x + keyW / 2, y + 25);
                }
              });
            });
          }}
        />

        {/* Top 5 weak bigrams */}
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: palette().textSecondary }}>
            {msg().bigramsTitle}
          </Text>
          {data().weakBigrams.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {data().weakBigrams.map((item) => (
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    backgroundColor: palette().surfaceMuted,
                    borderWidth: 1,
                    borderColor: palette().border,
                    gap: 2,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: palette().danger }}>
                    {msg().bigramItem(item.bigram, item.errorCount, Math.round(item.avgLatencyMs))}
                  </Text>
                  {item.sampleWords.length > 0 ? (
                    <Text style={{ fontSize: 10, color: palette().textMuted }}>
                      {msg().bigramSamples(item.sampleWords.join(", "))}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().bigramsEmpty}
            </Text>
          )}
        </View>
      </View>
    </Scroll>
  );
}
