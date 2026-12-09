import { reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button, Input, Switch } from "nsh/base";
import type { VocaStore } from "../store";
import { getPalette } from "../theme";
import type { EffectIntensity, MistakePolicy, SoundPreset, ThemePreference } from "../types";
import { HintBadge } from "./HintBadge";

interface SettingsViewProps {
  store: VocaStore;
  onApplyGlobalShortcut: (shortcut: string) => Promise<void>;
  onTogglePin: () => void;
}

export function SettingsView(props: SettingsViewProps) {
  const shortcutDraft = signal(props.store.settings().globalShortcut);
  const palette = () => getPalette();
  const cfg = () => props.store.settings();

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
        偏好设置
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
          浮窗唤起与窗口行为
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 12, color: palette().textSecondary, width: 92 }}>
            全局唤起快捷键
          </Text>
          <Input
            testID="global-shortcut-input"
            value={shortcutDraft()}
            onChange={(e) => shortcutDraft.set(e.value)}
            placeholder="例如 mod+shift+k"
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
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#ffffff" }}>应用</Text>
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>置顶钉住浮窗（Mod+P）</Text>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              关闭时失去焦点自动收起（Raycast 模式），开启后置顶连续练习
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>外观主题</Text>
            <HintBadge label="T" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "system", label: "跟随系统" },
              { id: "dark", label: "深色" },
              { id: "light", label: "浅色" },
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
          练习策略与记忆循环
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>每日目标词数</Text>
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
                  {goal} 词
                </Text>
              </Button>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>错键处理策略</Text>
            <HintBadge label="L" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "lock", label: "即时锁定等待正确键" },
              { id: "backspace", label: "允许退格修正" },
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 12, color: palette().textPrimary }}>新词三步微循环</Text>
              <HintBadge label="C" />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              跟打 1 遍 → 看义默写 1 遍 → 间隔 3 词再次盲打复检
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
          音效、发音缓存与正反馈动效
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>逐键与连击升调音效</Text>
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>按键音预设</Text>
            <HintBadge label="B" />
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "red", label: "静谧红轴" },
              { id: "blue", label: "清脆青轴" },
              { id: "wood", label: "木质敲击" },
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 12, color: palette().textPrimary }}>光效与动效强度</Text>
            {reduceMotion() ? (
              <Text style={{ fontSize: 10, color: palette().amber }}>
                系统已开启「减弱动态效果」，已自动切换为无障碍极简确认
              </Text>
            ) : null}
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {([
              { id: "minimal", label: "极简" },
              { id: "soft", label: "柔和" },
              { id: "standard", label: "标准" },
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

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 12, color: palette().textPrimary }}>切词 / 完成后自动朗读</Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button
              onPress={() => props.store.updateSettings({ autoPlayOnCard: !cfg().autoPlayOnCard })}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: cfg().autoPlayOnCard ? palette().emeraldSoft : palette().surfaceMuted,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  color: cfg().autoPlayOnCard ? palette().emerald : palette().textSecondary,
                }}
              >
                切词自动读：{cfg().autoPlayOnCard ? "开" : "关"}
              </Text>
            </Button>
            <Button
              onPress={() =>
                props.store.updateSettings({ autoPlayOnComplete: !cfg().autoPlayOnComplete })
              }
              style={{
                paddingHorizontal: 9,
                paddingVertical: 5,
                borderRadius: 7,
                backgroundColor: cfg().autoPlayOnComplete
                  ? palette().emeraldSoft
                  : palette().surfaceMuted,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  color: cfg().autoPlayOnComplete ? palette().emerald : palette().textSecondary,
                }}
              >
                完成巩固读：{cfg().autoPlayOnComplete ? "开" : "关"}
              </Text>
            </Button>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>
            离线发音缓存：{props.store.audioCache().fileCount} 个文件（
            {formatBytes(props.store.audioCache().totalBytes)} / 上限 {cfg().audioCacheMaxMb} MB）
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
            <Text style={{ fontSize: 11, color: palette().textSecondary }}>一键清理缓存</Text>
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
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: palette().textPrimary }}>
                碎片化微复习提醒
              </Text>
              <HintBadge label="R" />
            </View>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>
              存在到期 FSRS 词汇时定时推送轻量系统通知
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
                  每 {min} 分钟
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
                专注静默：{cfg().quietHoursEnabled ? "23-8点" : "关"}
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
              <Text style={{ fontSize: 11, color: palette().textSecondary }}>测试通知</Text>
            </Button>
          </View>
        </View>

        <Text style={{ fontSize: 10, color: palette().textMuted }}>
          SQLite 词库路径：{props.store.session().dbPath}
        </Text>
      </View>
    </Scroll>
  );
}
