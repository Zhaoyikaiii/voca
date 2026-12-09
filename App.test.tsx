import { unlink } from "fs/promises";
import { afterAll, expect, open, test } from "nsh/test";

let seq = 0;
const createdDbs: string[] = [];

function tempDbPath(tag: string): string {
  seq += 1;
  const path = `/tmp/voca_e2e_${tag}_${Date.now()}_${seq}.db`;
  createdDbs.push(path);
  return path;
}

afterAll(async () => {
  for (const db of createdDbs) {
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        await unlink(`${db}${suffix}`);
      } catch {
        // File may not exist.
      }
    }
  }
});

async function openVoca(options?: {
  dbPath?: string;
  storage?: Record<string, string>;
  clipboard?: string;
  network?: Record<string, { status?: number; headers?: Record<string, string>; body?: unknown }>;
  modules?: Record<string, Record<string, {} | null | ((...args: any[]) => unknown)>>;
}) {
  const dbPath = options?.dbPath ?? tempDbPath("run");
  const storage: Record<string, string> = {
    ...(options?.storage ?? {}),
    "voca.dbPath": dbPath,
  };
  const app = await open("./App.tsx", {
    platform: "macos",
    width: 680,
    height: 460,
    storage,
    clipboard: options?.clipboard ?? null,
    network: options?.network ?? null,
    modules: options?.modules ?? null,
  });
  await app.waitFor("id:typing-input");
  return { app, dbPath };
}

test("popup window boots, practices words, and scales combo completion audio pitch", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("combo") });

  const winState = app.window("main").state();
  expect(winState).not.toBeNull();
  expect(winState?.visible).toBe(true);
  expect(app.texts()).toContain("算法；计算规则");
  expect(app.texts()).toContain("今日 0 / 20");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("异步的；非同步的"));
  expect(app.texts()).toContain("今日 1 / 20");
  expect(app.texts()).toContain("1x Combo");

  await app.type("id:typing-input", "asynchronous");
  await app.waitUntil(() => app.texts().includes("幂等的；多次执行结果一致的"));
  expect(app.texts()).toContain("今日 2 / 20");
  expect(app.texts()).toContain("2x Combo");

  const completePlays = app
    .audio()
    .filter((call) => call.command === "play" && call.src.includes("complete.wav"));
  expect(completePlays.length).toBeGreaterThanOrEqual(2);
  const firstRate = completePlays[0].rate ?? 1;
  const secondRate = completePlays[1].rate ?? 1;
  expect(secondRate).toBeGreaterThan(firstRate);
});

test("persists progress, cursor, and pin setting across full restart", async () => {
  const dbPath = tempDbPath("restart");

  const first = await openVoca({ dbPath });
  expect(first.app.texts()).toContain("算法；计算规则");

  await first.app.type("id:typing-input", "algorithm");
  await first.app.waitUntil(() => first.app.texts().includes("异步的；非同步的"));

  await first.app.keyboard.press("mod+p");
  await first.app.waitUntil(() => first.app.texts().includes("已钉住"));
  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("异步的；非同步的");
  expect(second.app.texts()).not.toContain("算法；计算规则");
  expect(second.app.texts()).toContain("今日 1 / 20");
  expect(second.app.texts()).toContain("1x Combo");
  expect(second.app.texts()).toContain("已钉住");
});

test("guards against Chinese IME composition without corrupting typed characters", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("ime") });

  await app.type("id:typing-input", "al");
  expect(app.value("id:typing-input")).toBe("al");

  await app.compose("id:typing-input", "suanfa");
  await app.waitFor("id:ime-warning-capsule");
  expect(app.value("id:typing-input")).toBe("al");

  await app.compose("id:typing-input", "");
  await app.type("id:typing-input", "gorithm");
  await app.waitUntil(() => app.texts().includes("异步的；非同步的"));
  expect(app.texts()).toContain("今日 1 / 20");
});

test("handles wrong key lock, plays error sound, and supports FSRS rating override", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("error") });

  await app.type("id:typing-input", "z");
  await app.waitFor("id:wrong-key-pill");
  expect(app.value("id:typing-input")).toBe("");

  const errorPlays = app
    .audio()
    .filter((call) => call.command === "play" && call.src.includes("error.wav"));
  expect(errorPlays.length).toBeGreaterThanOrEqual(1);

  await app.type("id:typing-input", "algorithm");
  await app.waitFor("id:fsrs-override-bar");
  await app.press("id:fsrs-rate-2");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Hard 困难")));
});

test("opens Mod+K command palette, switches to cloze mode, and runs 3-step new-word micro-cycle", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("palette") });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "填空");
  await app.waitUntil(() => app.texts().includes("例句填空 · 结合双语例句语境默写挖空词"));
  await app.press("例句填空 · 结合双语例句语境默写挖空词");
  await app.waitFor("id:cloze-sentence");
  expect(app.texts().some((text) => text.includes("____"))).toBe(true);

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.press("id:micro-cycle-switch");

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "看义默写");
  await app.waitUntil(() => app.texts().includes("看义默写 · 看中文释义与音标盲拼单词"));
  await app.press("看义默写 · 看中文释义与音标盲拼单词");
  await app.waitFor("id:micro-cycle-badge");
  expect(app.texts()).toContain("新词 1/3 · 跟打");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("新词 2/3 · 默写"));
  expect(app.texts()).toContain("算法；计算规则");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("异步的；非同步的"));
});

test("captures clipboard word and imports custom markdown deck with export", async () => {
  const { app } = await openVoca({
    dbPath: tempDbPath("clip_import"),
    clipboard: "resilient",
  });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  expect(app.texts().some((text) => text.includes("收录剪贴板生词：resilient"))).toBe(true);
  await app.press("收录剪贴板生词：resilient");
  await app.waitUntil(() => app.texts().includes("新词 1/3 · 跟打"));

  await app.press("id:nav-decks");
  await app.waitFor("id:decks-view");
  await app.clear("id:import-deck-name-input");
  await app.type("id:import-deck-name-input", "云原生术语");
  await app.type(
    "id:import-content-input",
    "- kubernetes: 容器编排平台\n- telemetry: 可观测遥测数据",
  );
  await app.press("id:submit-paste-import-btn");
  await app.waitUntil(() => app.texts().some((text) => text.includes("云原生术语")));
  expect(app.texts().some((text) => text.includes("共 2 词"))).toBe(true);
});

test("opens stats dashboard with ANSI keyboard heatmap and launches weakness drill", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("stats") });

  await app.type("id:typing-input", "xalgorithm");
  await app.waitUntil(() => app.texts().includes("异步的；非同步的"));
  await app.type("id:typing-input", "asynchronous");
  await app.waitUntil(() => app.texts().includes("幂等的；多次执行结果一致的"));

  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");
  expect(app.shows("id:ansi-keyboard-heatmap")).toBe(true);
  expect(app.texts()).toContain("学习统计与键位复盘");

  await app.press("id:start-weakness-drill-btn");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("弱点特训");
});

test("hides popup on Escape while staying tray-resident and reopens on system reopen", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("tray_reopen") });

  expect(app.window("main").state()?.visible).toBe(true);
  await app.keyboard.press("escape");
  await app.waitUntil(() => app.window("main").state() === null);
  expect(app.quit()).toBe(false);

  await app.reopen();
  await app.waitFor("id:typing-input");
  expect(app.window("main").state()?.visible).toBe(true);
  expect(app.texts()).toContain("算法；计算规则");
});

test("replays pronunciation via Tab, toggles UK/US accent via Shift+Tab, and caches audio", async () => {
  const dummyAudioBody = "RIFF" + "0".repeat(120);
  const { app } = await openVoca({
    dbPath: tempDbPath("audio_cache"),
    network: {
      "https://dict.youdao.com/*": {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
        body: dummyAudioBody,
      },
    },
  });

  await app.keyboard.press("tab");
  await app.waitUntil(() =>
    app.audio().some((call) => call.command === "open" || call.command === "resume"),
  );

  await app.keyboard.press("shift+tab");
  await app.waitUntil(() => app.texts().includes("英音"));

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.press("id:clear-audio-cache-btn");
  await app.waitUntil(() => app.texts().some((text) => text.includes("离线发音缓存：0 个文件")));
});

test("edits word inline, bookmarks favorite, and exports JSON backup to clipboard", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("edit_export") });

  await app.press("id:favorite-btn");
  await app.waitUntil(() => app.texts().includes("★ 已收藏"));

  await app.press("id:edit-word-btn");
  await app.waitFor("id:word-editor-panel");
  await app.clear("id:edit-meaning-input");
  await app.type("id:edit-meaning-input", "核心算法（已自定义）");
  await app.press("id:save-word-edit-btn");
  await app.waitUntil(() => app.texts().includes("核心算法（已自定义）"));

  await app.press("id:nav-decks");
  await app.waitFor("id:decks-view");
  await app.press("id:export-json-programming");
  await app.waitFor("id:export-preview-box");
  const exported = app.clipboard() ?? "";
  expect(exported).toContain("algorithm");
  expect(exported).toContain("核心算法（已自定义）");
});

test("surfaces explicit error in Settings when global shortcut registration is occupied", async () => {
  const { app } = await openVoca({
    dbPath: tempDbPath("hotkey_conflict"),
    modules: {
      "nsh/desktop": {
        "GlobalShortcut.register": () => false,
      },
    },
  });

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.clear("id:global-shortcut-input");
  await app.type("id:global-shortcut-input", "mod+shift+9");
  await app.press("id:apply-shortcut-btn");
  await app.waitFor("id:shortcut-error-banner");
  expect(app.texts().some((text) => text.includes("注册失败"))).toBe(true);
});

// 验证真实首次启动场景：Storage 未预置 voca.dbPath 时，Windows 平台也能正常初始化词库而不触发 reactive runtime panic
test("boots cleanly on Windows without preset voca.dbPath in storage", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 680,
    height: 460,
    storage: {},
  });
  await app.waitFor("id:typing-input");
  expect(app.texts().some((text) => text.includes("初始化词库失败"))).toBe(false);
  expect(app.texts()).toContain("算法；计算规则");
});

// 验证默认常驻键帽 Hint 与零点击全键盘直达：无需切换模式，练习页用组合键、统计页直接按单键即可完成全部操作
test("shows default keycap hints and operates practice and stats controls purely via keyboard", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("direct_hints") });

  // 启动后默认直接展示快捷键 Hint，无需按 Alt+F
  expect(app.shows("id:hint-tag-d")).toBe(true);
  expect(app.shows("id:hint-tag-e")).toBe(true);

  await app.keyboard.press("mod+d");
  await app.waitUntil(() => app.texts().includes("★ 已收藏"));
  expect(app.value("id:typing-input")).toBe("");

  await app.keyboard.press("alt+m");
  await app.waitUntil(() => app.texts().includes("看词跟打"));

  await app.keyboard.press("mod+e");
  await app.waitFor("id:word-editor-panel");

  await app.keyboard.press("escape");
  await app.waitFor("id:typing-input");

  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");

  // 统计页默认显示 W 键帽，直接按 W 即可启动弱点特训
  expect(app.shows("id:hint-tag-w")).toBe(true);
  await app.keyboard.press("w");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("弱点特训");
});
