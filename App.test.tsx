import { readdir, rmdir, unlink } from "fs/promises";
import { afterAll, expect, open, test } from "nsh/test";

let seq = 0;
const createdTempDirs: string[] = [];
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const DEFAULT_AUDIO_NETWORK = {
  "https://dict.youdao.com/*": {
    status: 200,
    headers: { "content-type": "audio/mpeg" },
    body: "RIFF" + "0".repeat(120),
  },
  "https://api.github.com/repos/Zhaoyikaiii/voca/tags*": {
    status: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify([{ name: "v1.0.0" }]),
  },
};

function tempDbPath(tag: string): string {
  seq += 1;
  const dir = `/tmp/voca_e2e_${tag}_${Date.now()}_${seq}`;
  createdTempDirs.push(dir);
  return `${dir}/vocab.db`;
}

async function removeDirRecursive(dir: string): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const child = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      await removeDirRecursive(child);
    } else {
      await unlink(child);
    }
  }
  await rmdir(dir);
}

afterAll(async () => {
  for (const dir of createdTempDirs) {
    try {
      await removeDirRecursive(dir);
    } catch {
      // Directory may not exist.
    }
  }
});

async function openVoca(options?: {
  platform?: "macos" | "windows" | "linux";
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
    platform: options?.platform ?? "macos",
    width: 680,
    height: 460,
    storage,
    clipboard: options?.clipboard ?? null,
    network: options?.network ?? DEFAULT_AUDIO_NETWORK,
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
  expect(app.texts()).toContain("CET-4 核心词");
  expect(app.texts()).toContain("实现；达到；取得");
  expect(app.texts()).toContain("今日 0 / 20");

  await app.type("id:typing-input", "achieve");
  await app.waitUntil(() => app.texts().includes("相信；认为"));
  expect(app.texts()).toContain("今日 1 / 20");
  expect(app.texts()).toContain("1x Combo");

  await app.type("id:typing-input", "believe");
  await app.waitUntil(() => app.texts().includes("收到；接收"));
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
  expect(first.app.texts()).toContain("实现；达到；取得");

  await first.app.type("id:typing-input", "achieve");
  await first.app.waitUntil(() => first.app.texts().includes("相信；认为"));

  await first.app.keyboard.press("mod+p");
  await first.app.waitUntil(() => first.app.texts().includes("已钉住"));
  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("相信；认为");
  expect(second.app.texts()).not.toContain("实现；达到；取得");
  expect(second.app.texts()).toContain("今日 1 / 20");
  expect(second.app.texts()).toContain("1x Combo");
  expect(second.app.texts()).toContain("已钉住");
});

for (const scenario of ["cancel", "confirm", "confirm then type rapidly"] as const) {
  test(`Chinese IME: ${scenario} preserves the prefix and accepts the next English key`, async () => {
    const { app } = await openVoca({ dbPath: ":memory:" });
    const input = "id:typing-input";
    const letters = () => app.texts().filter(text => /^[a-z]$/.test(text));

    await app.type(input, "ac");
    await app.compose(input, "shixian");
    await app.waitFor("id:ime-warning-capsule");
    expect(letters()).toEqual(["a", "c"]);

    if (scenario === "cancel") {
      await app.compose(input, "");
    } else {
      // AppKit commits the marked candidate when its field editor loses focus.
      await app.compose(input, "实现");
      await app.press("id:word-meaning");
    }

    if (scenario === "confirm then type rapidly") {
      await app.type(input, "hieve");
    } else {
      await app.type(input, "h");
      expect(app.value(input)).toBe("ach");
      await app.keyboard.press("mod+/");
      expect(app.value(input)).toBe("ach");
      expect(letters()).toEqual(["a", "c", "h", "i"]);
      await app.type(input, "ieve");
    }
    await app.waitUntil(() => app.texts().includes("相信；认为"));
    expect(app.texts()).toContain("今日 1 / 20");
    await app.press("id:nav-stats");
    await app.waitFor("id:stats-view");
    expect(app.texts().some(text => text.includes("WPM · 100%"))).toBe(true);
  });
}

test("handles wrong key lock, plays error sound, and supports FSRS rating override", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("error") });

  await app.type("id:typing-input", "z");
  await app.waitFor("id:wrong-key-pill");
  expect(app.value("id:typing-input")).toBe("");

  const errorPlays = app
    .audio()
    .filter((call) => call.command === "play" && call.src.includes("error.wav"));
  expect(errorPlays.length).toBeGreaterThanOrEqual(1);

  await app.type("id:typing-input", "achieve");
  await app.waitFor("id:fsrs-override-bar");
  await app.press("id:fsrs-rate-2");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Hard 困难")));
});

test("opens Mod+K command palette, switches to cloze mode, and runs 3-step new-word micro-cycle", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("palette") });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "cloze");
  await app.waitUntil(() => app.texts().includes("例句填空 · 结合双语例句语境默写挖空词"));
  await app.press("例句填空 · 结合双语例句语境默写挖空词");
  await app.waitFor("id:cloze-sentence");
  expect(app.texts().some((text) => text.includes("____"))).toBe(true);
  expect(app.shows("id:cloze-translation")).toBe(true);

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.press("id:micro-cycle-switch");

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "dictation");
  await app.waitUntil(() => app.texts().includes("看义默写 · 看中文释义与音标盲拼单词"));
  await app.press("看义默写 · 看中文释义与音标盲拼单词");
  await app.waitFor("id:micro-cycle-badge");
  expect(app.texts()).toContain("新词 1/3 · 跟打");

  await app.type("id:typing-input", "achieve");
  await app.waitUntil(() => app.texts().includes("新词 2/3 · 默写"));
  expect(app.texts()).toContain("实现；达到；取得");

  await app.type("id:typing-input", "achieve");
  await app.waitUntil(() => app.texts().includes("相信；认为"));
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
  await app.type("id:import-deck-name-input", "Cloud Native");
  await app.type(
    "id:import-content-input",
    "- kubernetes: container orchestration platform\n- telemetry: observability metrics and traces",
  );
  await app.press("id:submit-paste-import-btn");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Cloud Native")));
  expect(app.texts().some((text) => text.includes("共 2 词"))).toBe(true);
});

test("opens stats dashboard with ANSI keyboard heatmap and launches weakness drill", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("stats") });

  await app.type("id:typing-input", "xachieve");
  await app.waitUntil(() => app.texts().includes("相信；认为"));
  await app.type("id:typing-input", "believe");
  await app.waitUntil(() => app.texts().includes("收到；接收"));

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
  expect(app.texts()).toContain("实现；达到；取得");
});

test("replays pronunciation via Tab, toggles UK/US accent via Shift+Tab, and caches audio", async () => {
  const { app } = await openVoca({
    dbPath: tempDbPath("audio_cache"),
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
  await app.type("id:edit-meaning-input", "自定义四级释义");
  await app.press("id:save-word-edit-btn");
  await app.waitUntil(() => app.texts().includes("自定义四级释义"));

  await app.press("id:nav-decks");
  await app.waitFor("id:decks-view");
  await app.press("id:export-json-cet4");
  await app.waitFor("id:export-preview-box");
  const exported = app.clipboard() ?? "";
  expect(exported).toContain("achieve");
  expect(exported).toContain("自定义四级释义");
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

test("boots cleanly on Windows without preset voca.dbPath in storage", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 680,
    height: 460,
    storage: {},
    network: DEFAULT_AUDIO_NETWORK,
  });
  await app.waitFor("id:typing-input");
  expect(app.texts().some((text) => text.includes("初始化词库失败"))).toBe(false);
  expect(app.texts()).toContain("实现；达到；取得");
});

test("shows default keycap hints and operates practice and stats controls purely via keyboard", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("direct_hints") });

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

  expect(app.shows("id:hint-tag-w")).toBe(true);
  await app.keyboard.press("w");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("弱点特训");
});

test("defaults to Chinese UI and CET-4 deck, and switches cleanly to pure English UI", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("default_zh_cet4") });

  expect(app.texts()).toContain("CET-4 核心词");
  expect(app.texts()).toContain("看义默写");
  expect(app.texts()).toContain("实现；达到；取得");
  expect(app.texts()).toContain("今日 0 / 20");

  await app.keyboard.press("mod+4");
  await app.waitFor("id:settings-view");
  await app.keyboard.press("i");
  await app.waitUntil(() => app.texts().includes("Preferences"));
  await app.keyboard.press("escape");
  await app.waitFor("id:typing-input");

  expect(app.texts().some((text) => CJK_RE.test(text))).toBe(false);
  expect(app.texts()).toContain("CET-4 Core");
  expect(app.texts()).toContain("Dictation");
  expect(app.texts()).toContain("successfully reach a goal through effort");

  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");
  expect(app.texts().some((text) => CJK_RE.test(text))).toBe(false);

  await app.keyboard.press("mod+3");
  await app.waitFor("id:decks-view");
  expect(app.texts().some((text) => CJK_RE.test(text))).toBe(false);
  expect(app.texts()).toContain("Programming Core");
  expect(app.texts()).toContain("CET-4 Core");
});

test("switches language live via Settings and CommandPalette and persists across restart", async () => {
  const dbPath = tempDbPath("i18n_persist");
  const first = await openVoca({ dbPath });

  await first.app.keyboard.press("mod+4");
  await first.app.waitFor("id:settings-view");
  expect(first.app.shows("id:hint-tag-i")).toBe(true);

  await first.app.keyboard.press("i");
  await first.app.waitUntil(() => first.app.texts().includes("Preferences"));
  expect(first.app.texts()).toContain("CET-4 Core");

  await first.app.keyboard.press("escape");
  await first.app.waitFor("id:typing-input");
  expect(first.app.texts()).toContain("successfully reach a goal through effort");
  expect(first.app.texts()).toContain("Today 0 / 20");
  expect(first.app.shows("id:example-translation")).toBe(false);

  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("successfully reach a goal through effort");
  expect(second.app.texts()).toContain("Today 0 / 20");
  expect(second.app.texts()).toContain("CET-4 Core");

  await second.app.keyboard.press("mod+k");
  await second.app.waitFor("id:command-palette");
  await second.app.type("id:command-palette", "language");
  await second.app.waitUntil(() =>
    second.app.texts().includes("Switch Language (Current: English → 中文)"),
  );
  await second.app.press("Switch Language (Current: English → 中文)");
  await second.app.waitUntil(() => second.app.texts().includes("实现；达到；取得"));
  expect(second.app.texts()).toContain("今日 0 / 20");
  expect(second.app.shows("id:example-translation")).toBe(true);
});

test("masks target word in example sentences during blind modes and reveals in copy mode", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("anti_spoiler") });

  // Default dictation mode masks target word and shows Chinese translation in ZH
  const maskedSentence = app.texts().find((text) => text.includes("Consistent daily practice")) ?? "";
  expect(maskedSentence).toContain("_______");
  expect(maskedSentence.toLowerCase()).not.toContain("achieve");
  expect(app.shows("id:example-translation")).toBe(true);

  // Copy Typing mode reveals the full example sentence
  await app.keyboard.press("alt+m");
  await app.waitUntil(() => app.texts().includes("看词跟打"));
  const revealedSentence = app.texts().find((text) => text.includes("Consistent daily practice")) ?? "";
  expect(revealedSentence).toContain("achieve");
  expect(revealedSentence).not.toContain("_______");

  // Weakness drill (blind) masks target word again
  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");
  await app.keyboard.press("w");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("弱点特训");
  const drillSentence = app.texts().find((text) => text.includes("____")) ?? "";
  expect(drillSentence.length).toBeGreaterThan(0);
});

test("displays Command+E shortcut for Edit Word in CommandPalette and opens word editor", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("palette_edit_shortcut") });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "edit");
  await app.waitUntil(() => app.texts().includes("编辑当前词条"));
  expect(app.shows("id:command-palette >> ⌘E") || app.shows("id:command-palette >> Ctrl+E")).toBe(true);

  await app.press("id:command-palette >> 编辑当前词条");
  await app.waitFor("id:word-editor-panel");
  expect(app.shows("id:edit-meaning-en-input")).toBe(true);
  expect(app.shows("id:edit-meaning-input")).toBe(true);
});

test("auto-plays pronunciation by default on startup, word completion, and skip", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("autoplay_default_on") });

  await app.waitUntil(() =>
    app.audio().some((call) => call.command === "open" && call.src.includes("achieve")),
  );

  await app.type("id:typing-input", "achieve");
  await app.waitUntil(() => app.texts().includes("相信；认为"));
  await app.waitUntil(() =>
    app.audio().some((call) => call.command === "open" && call.src.includes("believe")),
  );

  await app.keyboard.press("mod+enter");
  await app.waitUntil(() => app.texts().includes("收到；接收"));
  await app.waitUntil(() =>
    app.audio().some((call) => call.command === "open" && call.src.includes("receive")),
  );
});

test("disabling autoPlayOnCard persists and suppresses auto-play on startup, completion, and skip except listening", async () => {
  const dbPath = tempDbPath("autoplay_disabled");
  const first = await openVoca({ dbPath });

  await first.app.keyboard.press("mod+4");
  await first.app.waitFor("id:settings-view");
  expect(first.app.shows("id:hint-tag-a")).toBe(true);
  await first.app.press("id:auto-play-on-card-switch");
  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("实现；达到；取得");

  await second.app.type("id:typing-input", "achieve");
  await second.app.waitUntil(() => second.app.texts().includes("相信；认为"));

  await second.app.keyboard.press("mod+enter");
  await second.app.waitUntil(() => second.app.texts().includes("收到；接收"));

  const speechCallsBeforeListening = second.app
    .audio()
    .filter((call) => call.command === "open");
  expect(speechCallsBeforeListening.length).toBe(0);

  // Listening mode must still auto-play even when autoPlayOnCard is disabled.
  await second.app.keyboard.press("mod+k");
  await second.app.waitFor("id:command-palette");
  await second.app.type("id:command-palette", "listening");
  await second.app.waitUntil(() => second.app.texts().includes("听音盲打 · 自动朗读发音，隐藏拼写与释义"));
  await second.app.press("听音盲打 · 自动朗读发音，隐藏拼写与释义");
  await second.app.waitUntil(() =>
    second.app.audio().some((call) => call.command === "open" && call.src.includes("receive")),
  );

  // Re-enabling autoPlayOnCard via CommandPalette restores auto-play on skip in dictation mode.
  await second.app.keyboard.press("mod+k");
  await second.app.waitFor("id:command-palette");
  await second.app.type("id:command-palette", "dictation");
  await second.app.waitUntil(() => second.app.texts().includes("看义默写 · 看中文释义与音标盲拼单词"));
  await second.app.press("看义默写 · 看中文释义与音标盲拼单词");

  await second.app.keyboard.press("mod+k");
  await second.app.waitFor("id:command-palette");
  await second.app.type("id:command-palette", "autoplay");
  await second.app.waitUntil(() => second.app.texts().includes("开启题目出现时自动朗读"));
  await second.app.press("开启题目出现时自动朗读");

  await second.app.keyboard.press("mod+enter");
  await second.app.waitUntil(() => second.app.texts().includes("高效的；有条理的"));
  await second.app.waitUntil(() =>
    second.app.audio().some((call) => call.command === "open" && call.src.includes("efficient")),
  );
});

test("checks GitHub tags on startup, prompts user on newer tag, and persists skipped tag", async () => {
  const dbPath = tempDbPath("update_available");
  const updateNetwork = {
    ...DEFAULT_AUDIO_NETWORK,
    "https://api.github.com/repos/Zhaoyikaiii/voca/tags*": {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        { name: "v1.0.0" },
        { name: "v1.2.0-beta.1" },
        { name: "v1.2.0" },
        { name: "v1.1.5" },
      ]),
    },
  };

  const first = await openVoca({ dbPath, network: updateNetwork });
  await first.app.waitFor("id:update-prompt-banner");
  expect(first.app.texts().some((text) => text.includes("v1.2.0"))).toBe(true);
  expect(first.app.shows("id:update-now-btn")).toBe(true);

  await first.app.press("id:update-skip-btn");
  await first.app.waitUntil(() => !first.app.shows("id:update-prompt-banner"));
  const persistedStorage = first.app.storage();
  first.app.dispose();

  // Restart with the same latest tag skipped: banner stays suppressed automatically.
  const second = await openVoca({
    dbPath,
    storage: persistedStorage,
    network: updateNetwork,
  });
  await second.app.keyboard.press("mod+4");
  await second.app.waitFor("id:updates-section");
  expect(second.app.shows("id:update-prompt-banner")).toBe(false);

  // Manual check in Settings explicitly surfaces the update prompt again.
  await second.app.press("id:check-update-btn");
  await second.app.waitFor("id:update-prompt-banner");
  expect(second.app.shows("id:settings-open-update-btn")).toBe(true);
});

test("reports up-to-date status on manual update check when latest tag matches current version", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("update_uptodate") });

  await app.keyboard.press("mod+4");
  await app.waitFor("id:updates-section");
  expect(app.shows("id:update-prompt-banner")).toBe(false);

  await app.press("id:check-update-btn");
  await app.waitFor("id:update-status-text");
  expect(app.texts().some((text) => text.includes("已是最新版本"))).toBe(true);
});

test("renders platform-native shortcut icons on macOS vs Windows", async () => {
  const mac = await openVoca({ platform: "macos", dbPath: tempDbPath("keys_mac") });
  const macTexts = mac.app.texts();
  expect(macTexts).toContain("⌘K");
  expect(macTexts).toContain("⌘1");
  expect(macTexts).toContain("⌘P");
  expect(macTexts).toContain("⌘D");
  expect(macTexts).toContain("⌘E");
  expect(macTexts).toContain("⌘↵");
  expect(macTexts).toContain("⌥D");
  expect(macTexts).toContain("⌥M");
  expect(macTexts).toContain("⌥H");
  mac.app.dispose();

  const win = await openVoca({ platform: "windows", dbPath: tempDbPath("keys_win") });
  const winTexts = win.app.texts();
  expect(winTexts).toContain("Ctrl+K");
  expect(winTexts).toContain("Ctrl+1");
  expect(winTexts).toContain("Ctrl+P");
  expect(winTexts).toContain("Ctrl+D");
  expect(winTexts).toContain("Ctrl+E");
  expect(winTexts).toContain("Ctrl+Enter");
  expect(winTexts).toContain("Alt+D");
  expect(winTexts).toContain("Alt+M");
  expect(winTexts).toContain("Alt+H");
  // Ensure no macOS glyphs or caret notation leak onto Windows UI.
  const macGlyphRe = /[⌘⌥⇧⌃⌫↵^]/;
  for (const text of winTexts) {
    expect(macGlyphRe.test(text)).toBe(false);
  }
  win.app.dispose();
});

test("falls back to GitHub tags Atom feed when REST API is rate-limited", async () => {
  const { app } = await openVoca({
    dbPath: tempDbPath("update_atom_fallback"),
    network: {
      ...DEFAULT_AUDIO_NETWORK,
      "https://api.github.com/repos/Zhaoyikaiii/voca/tags*": {
        status: 403,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "API rate limit exceeded" }),
      },
      "https://github.com/Zhaoyikaiii/voca/tags.atom": {
        status: 200,
        headers: { "content-type": "application/atom+xml" },
        body: `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/1489360979/v1.3.0</id>
    <link rel="alternate" type="text/html" href="https://github.com/Zhaoyikaiii/voca/releases/tag/v1.3.0"/>
    <title>Voca 1.3.0</title>
  </entry>
</feed>`,
      },
    },
  });

  await app.waitFor("id:update-prompt-banner");
  expect(app.texts().some((text) => text.includes("v1.3.0"))).toBe(true);
});

test("does not repeat mastered words back-to-back and shows caught-up panel with review-ahead", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("no_repeat_caught_up") });

  await app.keyboard.press("mod+3");
  await app.waitFor("id:decks-view");
  await app.type("id:import-deck-name-input", "Mini Deck");
  await app.type("id:import-content-input", "- alpha: 第一词\n- beta: 第二词");
  await app.press("id:submit-paste-import-btn");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Mini Deck")));

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "Mini Deck");
  await app.waitUntil(() => app.texts().includes("我的导入词书Mini Deck（2 词 · 待复习 0）"));
  await app.press("我的导入词书Mini Deck（2 词 · 待复习 0）");

  await app.waitUntil(() => app.texts().includes("第一词"));
  await app.type("id:typing-input", "alpha");
  await app.waitUntil(() => app.texts().includes("第二词"));
  await app.type("id:typing-input", "beta");

  // Deck is now caught up: beta must NOT repeat back-to-back.
  await app.waitFor("id:deck-caught-up-panel");
  expect(app.texts()).toContain("本词书当前已全部学完");
  expect(app.shows("id:review-ahead-btn")).toBe(true);

  // Clicking Review Ahead starts from the oldest-reviewed word (alpha), not beta.
  await app.press("id:review-ahead-btn");
  await app.waitUntil(() => app.texts().includes("第一词"));
});

test("opens wordbook chronologically, masks meaning and spelling with click-to-reveal, shows phonetics and plays audio", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("wordbook_flow") });

  // Favorite "achieve" and complete it cleanly, then mistype and complete "believe".
  await app.keyboard.press("mod+d");
  await app.waitUntil(() => app.texts().includes("★ 已收藏"));
  await app.type("id:typing-input", "achieve");
  await app.waitUntil(() => app.texts().includes("相信；认为"));

  await app.type("id:typing-input", "zbelieve");
  await app.waitUntil(() => app.texts().includes("收到；接收"));

  // Open Wordbook via Mod+5.
  await app.keyboard.press("mod+5");
  await app.waitFor("id:wordbook-view");
  expect(app.texts()).toContain("生词本");
  expect(app.texts()).toContain("共 2 词");

  // Both entries appear with visible IPA pronunciation.
  expect(app.shows("id:wordbook-row-believe")).toBe(true);
  expect(app.shows("id:wordbook-row-achieve")).toBe(true);
  expect(app.shows("id:wordbook-phonetic-achieve")).toBe(true);
  expect(app.shows("id:wordbook-phonetic-believe")).toBe(true);

  // Default mask mode hides meanings until individually clicked.
  expect(app.shows("id:wordbook-mask-meaning-achieve")).toBe(true);
  expect(app.shows("id:wordbook-mask-meaning-believe")).toBe(true);
  expect(app.texts()).not.toContain("实现；达到；取得");
  expect(app.texts()).not.toContain("相信；认为");

  // Click to reveal only "achieve"'s meaning; "believe" stays masked.
  await app.press("id:wordbook-mask-meaning-achieve");
  await app.waitUntil(() => app.texts().includes("实现；达到；取得"));
  expect(app.shows("id:wordbook-mask-meaning-believe")).toBe(true);

  // Switch to Mask Spelling mode via shortcut 'm': spelling is masked, meaning & IPA stay visible.
  await app.keyboard.press("m");
  await app.waitFor("id:wordbook-mask-spelling-achieve");
  expect(app.shows("id:wordbook-mask-spelling-believe")).toBe(true);
  expect(app.texts()).toContain("实现；达到；取得");
  expect(app.shows("id:wordbook-phonetic-achieve")).toBe(true);

  // Click masked spelling to reveal "achieve".
  await app.press("id:wordbook-mask-spelling-achieve");
  await app.waitFor("id:wordbook-spelling-achieve");

  // Click pronunciation pill to play audio for "achieve".
  const audioCountBefore = app
    .audio()
    .filter((call) => call.command === "open" && call.src.includes("achieve")).length;
  await app.press("id:wordbook-speak-achieve");
  await app.waitUntil(
    () =>
      app
        .audio()
        .filter((call) => call.command === "open" && call.src.includes("achieve")).length >
      audioCountBefore,
  );

  // Filter tabs: Saved ('w') shows only achieve; Mistakes ('e') shows only believe; All ('q') shows both.
  await app.keyboard.press("w");
  await app.waitUntil(() => !app.shows("id:wordbook-row-believe"));
  expect(app.shows("id:wordbook-row-achieve")).toBe(true);

  await app.keyboard.press("e");
  await app.waitUntil(() => app.shows("id:wordbook-row-believe"));
  expect(app.shows("id:wordbook-row-achieve")).toBe(false);

  await app.keyboard.press("q");
  await app.waitUntil(() => app.shows("id:wordbook-row-achieve"));
  expect(app.shows("id:wordbook-row-believe")).toBe(true);

  // Chronological sort toggle ('s') switches to Oldest-first.
  await app.keyboard.press("s");
  await app.waitUntil(() => app.texts().some((text) => text.includes("最早优先")));

  // Accent toggle ('a') switches phonetics/playback to UK.
  await app.keyboard.press("a");
  await app.waitUntil(() => app.texts().some((text) => text.includes("英音")));

  // Verify pure English UI has no CJK characters in Wordbook view.
  await app.keyboard.press("mod+4");
  await app.waitFor("id:settings-view");
  await app.keyboard.press("i");
  await app.waitUntil(() => app.texts().includes("Preferences"));
  await app.keyboard.press("mod+5");
  await app.waitFor("id:wordbook-view");
  expect(app.texts()).toContain("Wordbook");
  expect(app.texts().some((text) => CJK_RE.test(text))).toBe(false);
});

test("copies MCP server JSON configuration with active db path from Settings", async () => {
  const dbPath = tempDbPath("mcp_settings");
  const { app } = await openVoca({ dbPath });

  await app.keyboard.press("mod+4");
  await app.waitFor("id:mcp-settings-section");
  expect(app.texts()).toContain("Agent MCP 集成");

  await app.press("id:copy-mcp-config-btn");
  await app.waitUntil(() => (app.clipboard() ?? "").includes("voca-mcp"));
  const parsed = JSON.parse(app.clipboard() ?? "{}") as {
    mcpServers?: { voca?: { command?: string; args?: string[] } };
  };
  expect(parsed.mcpServers?.voca?.command).toBe("voca-mcp");
  expect(parsed.mcpServers?.voca?.args).toEqual(["--db", dbPath]);
});
