import { Clipboard, reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button, Input, Switch } from "nsh/base";
import { defaultGlobalShortcut } from "../settings";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import type {
  AppLanguage,
  EffectIntensity,
  MistakePolicy,
  SoundPreset,
  ThemePreference,
} from "../types";
import { compactKey, HintBadge } from "./HintBadge";

interface SettingsViewProps {
  store: VocaStore;
  onApplyGlobalShortcut: (shortcut: string) => Promise<void>;
  onTogglePin: () => void;
}

export function SettingsView(props: SettingsViewProps) {
  const shortcutDraft = signal(props.store.settings().globalShortcut);
  const palette = () => getPalette();
  const cfg = () => props.store.settings();

  async function copyMcpConfig(): Promise<void> {
    const dbPath = props.store.session().dbPath;
    const config = {
      mcpServers: {
        voca: {
          command: "voca-mcp",
          args: dbPath && dbPath !== ":memory:" ? ["--db", dbPath] : [],
        },
      },
    };
    try {
      await Clipboard.writeText(JSON.stringify(config, null, 2));
      props.store.showToast(props.store.messages().store.mcpConfigCopiedToast, "success");
    } catch {
      // Ignore clipboard write errors in restricted environments.
    }
  }
  const msg = () => props.store.messages().settings;

  const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <Scroll
      testID="settings-view"
      style={{ flex: 1 }}
      contentStyle={{ paddingHorizontal: 18, paddingVertical: 12, gap: 12 }}
    >
      <Text style={{ fontSize: 16, fontWeight: "700", color: palette().textPrimary }}>
        {msg().title}
      </Text>

      {/* Window & Global Hotkey */}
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
        <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
          {msg().windowSection}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().languageLabel}</Text>
            <HintBadge label="I" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "en", label: msg().langEn },
              { id: "zh", label: msg().langZh },
            ] as { id: AppLanguage; label: string }[]).map((item) => (
              <Button
                testID={`lang-${item.id}-btn`}
                onPress={() => props.store.setLanguage(item.id)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().language === item.id ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().language === item.id ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: cfg().language === item.id ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 12, color: palette().textSecondary, minWidth: 100 }}>
            {msg().globalShortcutLabel}
          </Text>
          <Input
            testID="global-shortcut-input"
            value={shortcutDraft()}
            onChange={(e) => shortcutDraft.set(e.value)}
            placeholder={msg().globalShortcutPlaceholder(defaultGlobalShortcut())}
            style={{
              flex: 1,
              height: 30,
              paddingHorizontal: 10,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: palette().border,
              backgroundColor: palette().surfaceMuted,
              color: palette().textPrimary,
              fontSize: 12,
            }}
          />
          <HintBadge label={compactKey(shortcutDraft().trim() || defaultGlobalShortcut())} />
          <Button
            testID="apply-shortcut-btn"
            onPress={() => void props.onApplyGlobalShortcut(shortcutDraft().trim())}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 7,
              backgroundColor: palette().accent,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>{msg().applyBtn}</Text>
          </Button>
        </View>

        {props.store.shortcutError() ? (
          <View
            testID="shortcut-error-banner"
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: palette().dangerSoft,
              borderWidth: 1,
              borderColor: palette().danger,
            }}
          >
            <Text style={{ fontSize: 11, color: palette().danger }}>
              {props.store.shortcutError()}
            </Text>
          </View>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().pinTitle}</Text>
              <HintBadge label={compactKey("mod+p")} />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().pinDesc}
            </Text>
          </View>
          <Switch
            testID="pin-window-switch"
            checked={cfg().pinned}
            onChange={() => props.onTogglePin()}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().pinned ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().pinned ? 16 : 0 }],
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().themeLabel}</Text>
            <HintBadge label="T" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "system", label: msg().themeSystem },
              { id: "dark", label: msg().themeDark },
              { id: "light", label: msg().themeLight },
            ] as { id: ThemePreference; label: string }[]).map((item) => (
              <Button
                onPress={() => props.store.updateSettings({ theme: item.id })}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().theme === item.id ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().theme === item.id ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: cfg().theme === item.id ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Button>
            ))}
          </View>
        </View>
      </View>

      {/* Practice & Memory */}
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
        <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
          {msg().practiceSection}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().dailyGoalLabel}</Text>
            <HintBadge label="G" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {[10, 20, 30, 50].map((goal) => (
              <Button
                testID={`daily-goal-${goal}`}
                onPress={() => props.store.setDailyGoal(goal)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    props.store.session().dailyGoal === goal
                      ? palette().surfaceActive
                      : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    props.store.session().dailyGoal === goal
                      ? palette().borderStrong
                      : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color:
                      props.store.session().dailyGoal === goal
                        ? palette().textPrimary
                        : palette().textMuted,
                  }}
                >
                  {msg().goalUnit(goal)}
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().mistakePolicyLabel}</Text>
            <HintBadge label="L" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "lock", label: msg().policyLock },
              { id: "backspace", label: msg().policyBackspace },
            ] as { id: MistakePolicy; label: string }[]).map((item) => (
              <Button
                testID={`mistake-policy-${item.id}`}
                onPress={() => props.store.updateSettings({ mistakePolicy: item.id })}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().mistakePolicy === item.id ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().mistakePolicy === item.id ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color:
                      cfg().mistakePolicy === item.id ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().microCycleTitle}</Text>
              <HintBadge label="C" />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().microCycleDesc}
            </Text>
          </View>
          <Switch
            testID="micro-cycle-switch"
            checked={cfg().newWordMicroCycle}
            onChange={(e) => props.store.updateSettings({ newWordMicroCycle: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().newWordMicroCycle ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().newWordMicroCycle ? 16 : 0 }],
            }}
          />
        </View>
      </View>

      {/* Sound & Visual Feedback */}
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
        <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
          {msg().soundSection}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, color: palette().textPrimary }}>
                {msg().autoPlayOnCardTitle}
              </Text>
              <HintBadge label="A" />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().autoPlayOnCardDesc}
            </Text>
          </View>
          <Switch
            testID="auto-play-on-card-switch"
            checked={cfg().autoPlayOnCard}
            onChange={(e) => props.store.updateSettings({ autoPlayOnCard: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().autoPlayOnCard ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().autoPlayOnCard ? 16 : 0 }],
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 12, color: palette().textPrimary }}>
            {msg().autoPlayOnCompleteTitle}
          </Text>
          <Switch
            testID="auto-play-on-complete-switch"
            checked={cfg().autoPlayOnComplete}
            onChange={(e) => props.store.updateSettings({ autoPlayOnComplete: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().autoPlayOnComplete ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().autoPlayOnComplete ? 16 : 0 }],
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().soundEnabledLabel}</Text>
            <HintBadge label="V" />
          </View>
          <Switch
            testID="sound-enabled-switch"
            checked={cfg().soundEnabled}
            onChange={(e) => props.store.updateSettings({ soundEnabled: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().soundEnabled ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().soundEnabled ? 16 : 0 }],
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().soundPresetLabel}</Text>
            <HintBadge label="B" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "red", label: msg().presetRed },
              { id: "blue", label: msg().presetBlue },
              { id: "wood", label: msg().presetWood },
            ] as { id: SoundPreset; label: string }[]).map((item) => (
              <Button
                onPress={() => props.store.updateSettings({ soundPreset: item.id })}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().soundPreset === item.id ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().soundPreset === item.id ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: cfg().soundPreset === item.id ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>{msg().effectIntensityLabel}</Text>
            {reduceMotion() ? (
              <Text style={{ fontSize: 10, color: palette().amber }}>
                {msg().reduceMotionNote}
              </Text>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "minimal", label: msg().effectMinimal },
              { id: "soft", label: msg().effectSoft },
              { id: "standard", label: msg().effectStandard },
            ] as { id: EffectIntensity; label: string }[]).map((item) => (
              <Button
                onPress={() => props.store.updateSettings({ effectIntensity: item.id })}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().effectIntensity === item.id ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().effectIntensity === item.id ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color:
                      cfg().effectIntensity === item.id ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {item.label}
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 11, color: palette().textMuted, flex: 1 }}>
            {msg().audioCacheStatus(
              props.store.audioCache().fileCount,
              formatBytes(props.store.audioCache().totalBytes),
              cfg().audioCacheMaxMb,
            )}
          </Text>
          <Button
            testID="clear-audio-cache-btn"
            onPress={() => props.store.clearAudioCache()}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 7,
              backgroundColor: palette().surfaceMuted,
            }}
          >
            <Text style={{ fontSize: 11, color: palette().textSecondary }}>{msg().clearCacheBtn}</Text>
            <HintBadge label="X" />
          </Button>
        </View>
      </View>

      {/* Micro-Review Notifications */}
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
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
                {msg().remindersSection}
              </Text>
              <HintBadge label="R" />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().remindersDesc}
            </Text>
          </View>
          <Switch
            testID="reminders-switch"
            checked={cfg().remindersEnabled}
            onChange={(e) => props.store.updateSettings({ remindersEnabled: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().remindersEnabled ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().remindersEnabled ? 16 : 0 }],
            }}
          />
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {[15, 30, 60].map((min) => (
              <Button
                onPress={() => props.store.updateSettings({ reminderIntervalMin: min })}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor:
                    cfg().reminderIntervalMin === min ? palette().surfaceActive : palette().surface,
                  borderWidth: 1,
                  borderColor:
                    cfg().reminderIntervalMin === min ? palette().borderStrong : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    color: cfg().reminderIntervalMin === min ? palette().textPrimary : palette().textMuted,
                  }}
                >
                  {msg().everyMin(min)}
                </Text>
              </Button>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button
              onPress={() =>
                props.store.updateSettings({ quietHoursEnabled: !cfg().quietHoursEnabled })
              }
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: cfg().quietHoursEnabled
                  ? palette().amberSoft
                  : palette().surfaceMuted,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  color: cfg().quietHoursEnabled ? palette().amber : palette().textSecondary,
                }}
              >
                {msg().quietHours(cfg().quietHoursEnabled)}
              </Text>
            </Button>
            <Button
              testID="test-notification-btn"
              onPress={() => void props.store.sendMicroReviewNotification(true)}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: palette().surfaceMuted,
              }}
            >
              <Text style={{ fontSize: 11, color: palette().textSecondary }}>{msg().testNotifBtn}</Text>
            </Button>
          </View>
        </View>

        <Text style={{ fontSize: 10, color: palette().textMuted }}>
          {msg().dbPathLabel(props.store.session().dbPath)}
        </Text>
      </View>

      {/* Agent MCP Integration */}
      <View
        testID="mcp-settings-section"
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
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
              {msg().mcpSection}
            </Text>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().mcpDesc}
            </Text>
          </View>
          <Button
            testID="copy-mcp-config-btn"
            onPress={() => void copyMcpConfig()}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 7,
              backgroundColor: palette().accent,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
              {msg().mcpCopyConfigBtn}
            </Text>
          </Button>
        </View>
        <Text style={{ fontSize: 10, color: palette().textSecondary }}>
          {msg().mcpToolsSummary}
        </Text>
        <Text style={{ fontSize: 10, color: palette().textMuted }}>
          {msg().dbPathLabel(props.store.session().dbPath)}
        </Text>
      </View>

      {/* Software Updates (GitHub Tag Check) */}
      <View
        testID="updates-section"
        style={{
          padding: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: props.store.availableUpdate() ? palette().accent : palette().border,
          backgroundColor: palette().surface,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
              {msg().updatesSection}
            </Text>
            <Text testID="current-version-text" style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().updatesCurrentVersion(props.store.currentVersion())}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {props.store.availableUpdate() ? (
              <Button
                testID="settings-open-update-btn"
                onPress={() => void props.store.openUpdateDownload()}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 7,
                  backgroundColor: palette().accent,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>
                  {msg().updatesOpenBtn(props.store.availableUpdate()!.latestTag)}
                </Text>
              </Button>
            ) : null}
            <Button
              testID="check-update-btn"
              disabled={props.store.updateStatus() === "checking"}
              onPress={() => void props.store.checkForUpdates(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: palette().surfaceMuted,
                borderWidth: 1,
                borderColor: palette().border,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
                {props.store.updateStatus() === "checking"
                  ? msg().updatesCheckingBtn
                  : msg().updatesCheckBtn}
              </Text>
              <HintBadge label="U" />
            </Button>
          </View>
        </View>

        {props.store.updateStatus() === "available" && props.store.availableUpdate() ? (
          <Text testID="update-status-text" style={{ fontSize: 11, fontWeight: "600", color: palette().accent }}>
            {msg().updatesStatusAvailable(props.store.availableUpdate()!.latestTag)}
          </Text>
        ) : props.store.updateStatus() === "up-to-date" ? (
          <Text testID="update-status-text" style={{ fontSize: 11, color: palette().emerald }}>
            {msg().updatesStatusUpToDate(props.store.currentVersion())}
          </Text>
        ) : props.store.updateStatus() === "error" && props.store.updateError() ? (
          <Text testID="update-status-text" style={{ fontSize: 11, color: palette().amber }}>
            {msg().updatesStatusError(props.store.updateError()!)}
          </Text>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1, paddingRight: 8, gap: 2 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>
              {msg().updatesAutoCheckTitle}
            </Text>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              {msg().updatesAutoCheckDesc}
            </Text>
          </View>
          <Switch
            testID="auto-update-switch"
            checked={cfg().autoCheckUpdates}
            onChange={(e) => props.store.updateSettings({ autoCheckUpdates: e.checked })}
            trackStyle={{
              width: 38,
              height: 22,
              borderRadius: 11,
              padding: 2,
              backgroundColor: cfg().autoCheckUpdates ? palette().accent : palette().slotUnderline,
            }}
            thumbStyle={{
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#ffffff",
              transform: [{ translateX: cfg().autoCheckUpdates ? 16 : 0 }],
            }}
          />
        </View>
      </View>
    </Scroll>
  );
}
