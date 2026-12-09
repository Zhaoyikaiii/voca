import { unlink } from "fs/promises";
import { afterAll, expect, open, test } from "nsh/test";

let seq = 0;
const createdDbs: string[] = [];
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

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
  expect(app.texts()).toContain("step-by-step procedure for solving a problem");
  expect(app.texts()).toContain("Today 0 / 20");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("running independently without blocking the caller"));
  expect(app.texts()).toContain("Today 1 / 20");
  expect(app.texts()).toContain("1x Combo");

  await app.type("id:typing-input", "asynchronous");
  await app.waitUntil(() => app.texts().includes("producing the same outcome when repeated"));
  expect(app.texts()).toContain("Today 2 / 20");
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
  expect(first.app.texts()).toContain("step-by-step procedure for solving a problem");

  await first.app.type("id:typing-input", "algorithm");
  await first.app.waitUntil(() =>
    first.app.texts().includes("running independently without blocking the caller"),
  );

  await first.app.keyboard.press("mod+p");
  await first.app.waitUntil(() => first.app.texts().includes("Pinned"));
  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("running independently without blocking the caller");
  expect(second.app.texts()).not.toContain("step-by-step procedure for solving a problem");
  expect(second.app.texts()).toContain("Today 1 / 20");
  expect(second.app.texts()).toContain("1x Combo");
  expect(second.app.texts()).toContain("Pinned");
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
  await app.waitUntil(() => app.texts().includes("running independently without blocking the caller"));
  expect(app.texts()).toContain("Today 1 / 20");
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
  await app.waitUntil(() => app.texts().some((text) => text.includes("Hard")));
});

test("opens Mod+K command palette, switches to cloze mode, and runs 3-step new-word micro-cycle", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("palette") });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "cloze");
  await app.waitUntil(() => app.texts().includes("Cloze · Fill the blank word using sentence context"));
  await app.press("Cloze · Fill the blank word using sentence context");
  await app.waitFor("id:cloze-sentence");
  expect(app.texts().some((text) => text.includes("____"))).toBe(true);
  expect(app.shows("id:cloze-translation")).toBe(false);

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.press("id:micro-cycle-switch");

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "dictation");
  await app.waitUntil(() => app.texts().includes("Dictation · Spell from definition and phonetics"));
  await app.press("Dictation · Spell from definition and phonetics");
  await app.waitFor("id:micro-cycle-badge");
  expect(app.texts()).toContain("1/3 · Copy");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("2/3 · Dictation"));
  expect(app.texts()).toContain("step-by-step procedure for solving a problem");

  await app.type("id:typing-input", "algorithm");
  await app.waitUntil(() => app.texts().includes("running independently without blocking the caller"));
});

test("captures clipboard word and imports custom markdown deck with export", async () => {
  const { app } = await openVoca({
    dbPath: tempDbPath("clip_import"),
    clipboard: "resilient",
  });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  expect(app.texts().some((text) => text.includes("Capture clipboard word: resilient"))).toBe(true);
  await app.press("Capture clipboard word: resilient");
  await app.waitUntil(() => app.texts().includes("1/3 · Copy"));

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
  expect(app.texts().some((text) => text.includes("2 words"))).toBe(true);
});

test("opens stats dashboard with ANSI keyboard heatmap and launches weakness drill", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("stats") });

  await app.type("id:typing-input", "xalgorithm");
  await app.waitUntil(() => app.texts().includes("running independently without blocking the caller"));
  await app.type("id:typing-input", "asynchronous");
  await app.waitUntil(() => app.texts().includes("producing the same outcome when repeated"));

  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");
  expect(app.shows("id:ansi-keyboard-heatmap")).toBe(true);
  expect(app.texts()).toContain("Analytics & Keystroke Review");

  await app.press("id:start-weakness-drill-btn");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("Weakness Drill");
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
  expect(app.texts()).toContain("step-by-step procedure for solving a problem");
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
  await app.waitUntil(() => app.texts().includes("UK"));

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-view");
  await app.press("id:clear-audio-cache-btn");
  await app.waitUntil(() => app.texts().some((text) => text.includes("Offline audio cache: 0 files")));
});

test("edits word inline, bookmarks favorite, and exports JSON backup to clipboard", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("edit_export") });

  await app.press("id:favorite-btn");
  await app.waitUntil(() => app.texts().includes("★ Saved"));

  await app.press("id:edit-word-btn");
  await app.waitFor("id:word-editor-panel");
  await app.clear("id:edit-meaning-en-input");
  await app.type("id:edit-meaning-en-input", "custom algorithm definition");
  await app.press("id:save-word-edit-btn");
  await app.waitUntil(() => app.texts().includes("custom algorithm definition"));

  await app.press("id:nav-decks");
  await app.waitFor("id:decks-view");
  await app.press("id:export-json-programming");
  await app.waitFor("id:export-preview-box");
  const exported = app.clipboard() ?? "";
  expect(exported).toContain("algorithm");
  expect(exported).toContain("custom algorithm definition");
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
  expect(app.texts().some((text) => text.includes("Failed to register"))).toBe(true);
});

test("boots cleanly on Windows without preset voca.dbPath in storage", async () => {
  const app = await open("./App.tsx", {
    platform: "windows",
    width: 680,
    height: 460,
    storage: {},
  });
  await app.waitFor("id:typing-input");
  expect(app.texts().some((text) => text.includes("Failed to initialize"))).toBe(false);
  expect(app.texts()).toContain("step-by-step procedure for solving a problem");
});

test("shows default keycap hints and operates practice and stats controls purely via keyboard", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("direct_hints") });

  expect(app.shows("id:hint-tag-d")).toBe(true);
  expect(app.shows("id:hint-tag-e")).toBe(true);

  await app.keyboard.press("mod+d");
  await app.waitUntil(() => app.texts().includes("★ Saved"));
  expect(app.value("id:typing-input")).toBe("");

  await app.keyboard.press("alt+m");
  await app.waitUntil(() => app.texts().includes("Copy Typing"));

  await app.keyboard.press("mod+e");
  await app.waitFor("id:word-editor-panel");

  await app.keyboard.press("escape");
  await app.waitFor("id:typing-input");

  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");

  expect(app.shows("id:hint-tag-w")).toBe(true);
  await app.keyboard.press("w");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("Weakness Drill");
});

test("defaults to pure English UI with zero CJK characters across primary views", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("default_en") });

  expect(app.texts().some((text) => CJK_RE.test(text))).toBe(false);
  expect(app.texts()).toContain("Programming Core");
  expect(app.texts()).toContain("Dictation");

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
  await first.app.waitUntil(() => first.app.texts().includes("偏好设置"));
  expect(first.app.texts()).toContain("编程高频词");

  await first.app.keyboard.press("escape");
  await first.app.waitFor("id:typing-input");
  expect(first.app.texts()).toContain("算法；计算规则");
  expect(first.app.texts()).toContain("今日 0 / 20");
  expect(first.app.shows("id:example-translation")).toBe(true);

  const persistedStorage = first.app.storage();
  first.app.dispose();

  const second = await openVoca({ dbPath, storage: persistedStorage });
  expect(second.app.texts()).toContain("算法；计算规则");
  expect(second.app.texts()).toContain("今日 0 / 20");
  expect(second.app.texts()).toContain("编程高频词");

  await second.app.keyboard.press("mod+k");
  await second.app.waitFor("id:command-palette");
  await second.app.type("id:command-palette", "language");
  await second.app.waitUntil(() =>
    second.app.texts().includes("切换界面语言（当前：中文 → English）"),
  );
  await second.app.press("切换界面语言（当前：中文 → English）");
  await second.app.waitUntil(() =>
    second.app.texts().includes("step-by-step procedure for solving a problem"),
  );
  expect(second.app.texts()).toContain("Today 0 / 20");
  expect(second.app.shows("id:example-translation")).toBe(false);
});

test("masks target word in example sentences during blind modes and reveals in copy mode", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("anti_spoiler") });

  // Default dictation mode masks target word and hides Chinese translation in EN
  const maskedSentence = app.texts().find((text) => text.includes("The search")) ?? "";
  expect(maskedSentence).toContain("_________");
  expect(maskedSentence.toLowerCase()).not.toContain("algorithm");
  expect(app.shows("id:example-translation")).toBe(false);

  // Copy Typing mode reveals the full example sentence
  await app.keyboard.press("alt+m");
  await app.waitUntil(() => app.texts().includes("Copy Typing"));
  const revealedSentence = app.texts().find((text) => text.includes("The search")) ?? "";
  expect(revealedSentence).toContain("algorithm");
  expect(revealedSentence).not.toContain("_________");

  // Weakness drill (blind) masks target word again
  await app.keyboard.press("mod+2");
  await app.waitFor("id:stats-view");
  await app.keyboard.press("w");
  await app.waitFor("id:typing-input");
  expect(app.texts()).toContain("Weakness Drill");
  const drillSentence = app.texts().find((text) => text.includes("____")) ?? "";
  expect(drillSentence.length).toBeGreaterThan(0);
});

test("displays Command+E shortcut for Edit Word in CommandPalette and opens word editor", async () => {
  const { app } = await openVoca({ dbPath: tempDbPath("palette_edit_shortcut") });

  await app.keyboard.press("mod+k");
  await app.waitFor("id:command-palette");
  await app.type("id:command-palette", "edit");
  await app.waitUntil(() => app.texts().includes("Edit current word"));
  expect(app.shows("id:command-palette >> ⌘E") || app.shows("id:command-palette >> Ctrl+E")).toBe(true);

  await app.press("id:command-palette >> Edit current word");
  await app.waitFor("id:word-editor-panel");
  expect(app.shows("id:edit-meaning-en-input")).toBe(true);
  expect(app.shows("id:edit-meaning-input")).toBe(true);
});
