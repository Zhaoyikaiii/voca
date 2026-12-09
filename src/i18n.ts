import type { Accent, AppLanguage, ModeMeta, PracticeMode } from "./types";

export interface Messages {
  nav: {
    practice: string;
    stats: string;
    decks: string;
    settings: string;
    wordbook: string;
  };
  header: {
    pinA11y: string;
    pinned: string;
    autoHide: string;
    paletteA11y: string;
    dailyProgressA11y: string;
    deckSwitcherA11y: string;
  };
  footer: {
    today: (completed: number, goal: number) => string;
    due: (count: number) => string;
    combo: (count: number) => string;
    audio: string;
    hint: string;
    skip: string;
    actions: string;
    backToPractice: string;
    commands: string;
  };
  app: {
    loading: string;
    bootError: (message: string) => string;
    unexpectedError: string;
    reload: string;
    statsPopoutTitle: string;
    shortcutEmpty: string;
    shortcutUpdated: (label: string) => string;
    shortcutOccupiedError: (shortcut: string) => string;
    shortcutOccupiedToast: string;
    shortcutInvalid: (shortcut: string, message: string) => string;
    pinEnabledToast: string;
    pinDisabledToast: string;
  };
  tray: {
    tooltip: (completed: number, goal: number, due: number) => string;
    practiceNow: string;
    switchDeck: string;
    openStats: string;
    openWordbook: string;
    captureClipboard: string;
    reminders: string;
    checkUpdates: string;
    updateAvailable: (tag: string) => string;
    quit: string;
  };
  modes: Record<PracticeMode, { label: string; shortLabel: string; description: string }>;
  builtinDecks: Record<string, string>;
  ratings: {
    again: string;
    hard: string;
    good: string;
    easy: string;
  };
  practice: {
    cycleModeA11y: string;
    speakA11y: string;
    favoriteA11y: string;
    editWordA11y: string;
    typingInputA11y: string;
    typingPlaceholder: string;
    accentUs: string;
    accentUk: string;
    favorited: string;
    favorite: string;
    edit: string;
    stepCopy: string;
    stepDictation: string;
    stepRecheck: string;
    fsrsNew: string;
    fsrsLearning: string;
    fsrsReview: string;
    fsrsRelearning: string;
    listeningPrompt: string;
    listeningSub: (length: number, hintKey: string) => string;
    imeWarningWithText: (text: string) => string;
    imeWarning: string;
    wrongKey: (ch: string) => string;
    emptyMistakes: string;
    emptyDeck: string;
    deckCaughtUpTitle: string;
    deckCaughtUpDesc: (wordCount: number) => string;
    reviewAheadBtn: string;
    switchDeckBtn: string;
    backToDictation: string;
    lastReviewPrefix: (spelling: string, rating: string) => string;
    queueStatus: (remaining: number, avgWpm: number) => string;
    hintBtn: string;
    skipBtn: string;
    noDefinition: string;
    editorTitle: string;
    editorCancel: string;
    editorSpelling: string;
    editorPos: string;
    editorPhoneticUs: string;
    editorMeaningEn: string;
    editorMeaningZh: string;
    editorExampleEn: string;
    editorExampleZh: string;
    editorSave: string;
  };
  stats: {
    title: string;
    subtitle: string;
    popoutBtn: string;
    weaknessBtn: string;
    todayGoal: (completed: number, goal: number) => string;
    streakLabel: string;
    streakValue: (days: number) => string;
    reviewsLabel: string;
    reviewsValue: (count: number) => string;
    bestComboLabel: string;
    speedAccuracyLabel: string;
    heatmapTitle: string;
    heatmapHoverHint: string;
    heatmapHoverDetail: (date: string, reviews: number, mastered: number, pct: string) => string;
    heatmapA11y: string;
    heatmapEmpty: string;
    trendTitle: string;
    trendLegend: string;
    trendHoverDetail: (label: string, wpm: number, accuracy: number) => string;
    trendA11y: string;
    trendEmpty: string;
    deckMasteryTitle: string;
    deckMasteryLegend: string;
    deckMasteryHover: (name: string, mastered: number, learning: number, unseen: number) => string;
    deckMasteryA11y: string;
    keyboardTitle: string;
    keyboardLegend: string;
    keyboardKeyErr: (pct: number) => string;
    bigramsTitle: string;
    bigramItem: (bigram: string, errors: number, ms: number) => string;
    bigramSamples: (words: string) => string;
    bigramsEmpty: string;
  };
  importExport: {
    title: string;
    subtitle: string;
    pickFileBtn: string;
    fileFilterName: string;
    defaultDeckName: string;
    fallbackDeckName: string;
    activeBadge: string;
    deckStats: (total: number, mastered: number, learning: number, due: number) => string;
    practiceBtn: string;
    pasteTitle: string;
    deckNamePlaceholder: string;
    samplePlaceholder: string;
    importNowBtn: string;
    fileUnreadable: string;
    importedApkg: (name: string, count: number) => string;
    importedFile: (name: string, format: string, count: number) => string;
    importFailed: (message: string) => string;
    pasteEmpty: string;
    pasteSuccess: (name: string, imported: number, skipped: number) => string;
    exportToast: (filename: string, count: number) => string;
    exportPreviewTitle: (filename: string, count: number) => string;
  };
  settings: {
    title: string;
    windowSection: string;
    languageLabel: string;
    langEn: string;
    langZh: string;
    globalShortcutLabel: string;
    globalShortcutPlaceholder: (example: string) => string;
    applyBtn: string;
    pinTitle: string;
    pinDesc: string;
    themeLabel: string;
    themeSystem: string;
    themeDark: string;
    themeLight: string;
    practiceSection: string;
    dailyGoalLabel: string;
    goalUnit: (goal: number) => string;
    mistakePolicyLabel: string;
    policyLock: string;
    policyBackspace: string;
    microCycleTitle: string;
    microCycleDesc: string;
    soundSection: string;
    soundEnabledLabel: string;
    soundPresetLabel: string;
    presetRed: string;
    presetBlue: string;
    presetWood: string;
    effectIntensityLabel: string;
    reduceMotionNote: string;
    effectMinimal: string;
    effectSoft: string;
    effectStandard: string;
    autoPlayOnCardTitle: string;
    autoPlayOnCardDesc: string;
    autoPlayOnCompleteTitle: string;
    audioCacheStatus: (files: number, size: string, maxMb: number) => string;
    clearCacheBtn: string;
    remindersSection: string;
    remindersDesc: string;
    everyMin: (min: number) => string;
    quietHours: (on: boolean) => string;
    testNotifBtn: string;
    updatesSection: string;
    updatesCurrentVersion: (version: string) => string;
    updatesAutoCheckTitle: string;
    updatesAutoCheckDesc: string;
    updatesCheckBtn: string;
    updatesCheckingBtn: string;
    updatesStatusAvailable: (tag: string) => string;
    updatesStatusUpToDate: (version: string) => string;
    updatesStatusError: (reason: string) => string;
    updatesOpenBtn: (tag: string) => string;
    mcpSection: string;
    mcpDesc: string;
    mcpCopyConfigBtn: string;
    mcpToolsSummary: string;
    dbPathLabel: (path: string) => string;
  };
  palette: {
    a11yLabel: string;
    placeholder: string;
    empty: string;
    groupClipboard: string;
    groupActions: string;
    groupNavigation: string;
    groupModes: string;
    groupDecks: string;
    groupWords: string;
    captureClipboardWord: (word: string) => string;
    captureClipboard: string;
    replayAudio: string;
    toggleAccent: (accent: Accent) => string;
    disableAutoPlayOnCard: string;
    enableAutoPlayOnCard: string;
    revealHint: string;
    skipWord: string;
    removeFavorite: string;
    addFavorite: string;
    editWord: string;
    unpinWindow: string;
    pinWindow: string;
    toggleLanguage: string;
    disableMicroCycle: string;
    enableMicroCycle: string;
    weaknessDrill: string;
    checkUpdates: string;
    openUpdate: (tag: string) => string;
    navStats: string;
    navDecks: string;
    navSettings: string;
    navWordbook: string;
    deckItem: (name: string, total: number, due: number) => string;
  };
  wordbook: {
    title: string;
    subtitle: string;
    countSummary: (count: number) => string;
    searchPlaceholder: string;
    filterAll: string;
    filterFavorites: string;
    filterMistakes: string;
    maskMeaning: string;
    maskSpelling: string;
    maskNone: string;
    sortNewest: string;
    sortOldest: string;
    accentUs: string;
    accentUk: string;
    revealAllBtn: string;
    hideAllBtn: string;
    dateToday: string;
    dateYesterday: string;
    groupCount: (count: number) => string;
    badgeFavorite: string;
    badgeMistake: (count: number) => string;
    badgeHint: (count: number) => string;
    maskedMeaningHint: string;
    maskedSpellingHint: (len: number) => string;
    speakA11y: (spelling: string) => string;
    practiceBtn: string;
    favoriteA11y: string;
    unfavoriteA11y: string;
    revealRowA11y: string;
    tipMasking: string;
    emptyTitle: string;
    emptyDesc: string;
    emptyFiltered: string;
    goPracticeBtn: string;
    startMistakePracticeBtn: string;
  };
  store: {
    dailyGoalSet: (goal: number) => string;
    deckSwitched: (name: string) => string;
    modeSwitched: (name: string) => string;
    weaknessEmpty: string;
    weaknessStarted: (count: number) => string;
    reviewAheadStarted: (count: number) => string;
    jumpedToWord: (spelling: string) => string;
    microCycleStep1Done: string;
    badgeGoalReached: (goal: number) => string;
    badgeMilestone: (combo: number) => string;
    badgeMicroCycleDone: string;
    overrideRatingToast: (spelling: string, rating: string) => string;
    hintRevealed: (count: number) => string;
    wordSkipped: (spelling: string) => string;
    favAdded: (spelling: string) => string;
    favRemoved: (spelling: string) => string;
    wordSaved: (spelling: string) => string;
    audioUnavailable: (spelling: string) => string;
    accentSwitchedUs: string;
    accentSwitchedUk: string;
    audioCacheCleared: string;
    clipboardCapturedMatched: (spelling: string, meaning: string) => string;
    clipboardCapturedCustom: (spelling: string) => string;
    clipboardNoWord: string;
    engineNotReady: string;
    importDone: (name: string, count: number) => string;
    importApkgDone: (name: string, count: number) => string;
    notifPermissionDenied: string;
    notifTitle: string;
    notifBody: (due: number) => string;
    notifSent: string;
    notifUnsupported: string;
    languageSwitched: (lang: AppLanguage) => string;
    autoPlayOnCardEnabled: string;
    autoPlayOnCardDisabled: string;
    microCycleEnabled: string;
    microCycleDisabled: string;
    updateBannerText: (latestTag: string, currentVersion: string) => string;
    updateNowBtn: string;
    updateSkipBtn: string;
    updateLaterBtn: string;
    updateAvailableToast: (tag: string) => string;
    updateUpToDateToast: (version: string) => string;
    updateCheckFailedToast: (reason: string) => string;
    updateOpeningToast: (tag: string) => string;
    updateOpenFailedToast: string;
    updateSkippedToast: (tag: string) => string;
    updateNotifTitle: string;
    updateNotifBody: (latestTag: string, currentVersion: string) => string;
    mcpImportedToast: (deckName: string, count: number) => string;
    mcpWordbookToast: (count: number) => string;
    mcpTargetSwitchedToast: (deckName: string) => string;
    mcpConfigCopiedToast: string;
  };
}

const EN_MESSAGES: Messages = {
  nav: {
    practice: "Practice",
    stats: "Stats",
    decks: "Decks",
    settings: "Settings",
    wordbook: "Words",
  },
  header: {
    pinA11y: "Toggle window pin and auto-hide",
    pinned: "Pinned",
    autoHide: "Auto-hide",
    paletteA11y: "Open command palette",
    dailyProgressA11y: "Today's learning progress",
    deckSwitcherA11y: "Switch vocabulary deck",
  },
  footer: {
    today: (completed, goal) => `Today ${completed} / ${goal}`,
    due: (count) => `Due ${count}`,
    combo: (count) => `${count}x Combo`,
    audio: "Audio",
    hint: "Hint",
    skip: "Skip",
    actions: "Actions",
    backToPractice: "Practice",
    commands: "Commands",
  },
  app: {
    loading: "Loading local vocabulary and progress…",
    bootError: (message) => `Failed to initialize vocabulary store: ${message}`,
    unexpectedError: "Voca encountered an unexpected UI error",
    reload: "Reload",
    statsPopoutTitle: "Voca · Study Analytics",
    shortcutEmpty: "Shortcut cannot be empty (e.g. mod+shift+k)",
    shortcutUpdated: (label) => `Global shortcut updated: ${label}`,
    shortcutOccupiedError: (shortcut) =>
      `Failed to register global shortcut "${shortcut}": it may already be used by the system or another app.`,
    shortcutOccupiedToast: "Shortcut is already in use; try another combination",
    shortcutInvalid: (shortcut, message) => `Invalid shortcut "${shortcut}": ${message}`,
    pinEnabledToast: "Window pinned on top (Focus mode)",
    pinDisabledToast: "Auto-hide on blur enabled (Raycast mode)",
  },
  tray: {
    tooltip: (completed, goal, due) => `Voca · Today ${completed}/${goal} · Due ${due}`,
    practiceNow: "Practice Now",
    switchDeck: "Switch Deck",
    openStats: "Open Analytics",
    openWordbook: "Open Wordbook",
    captureClipboard: "Capture Clipboard Word",
    reminders: "Micro-Review Reminders",
    checkUpdates: "Check for Updates…",
    updateAvailable: (tag) => `Update Available (${tag})…`,
    quit: "Quit Voca",
  },
  modes: {
    dictation: {
      label: "Dictation",
      shortLabel: "Dictation",
      description: "Spell from definition and phonetics",
    },
    listening: {
      label: "Listening",
      shortLabel: "Listen",
      description: "Auto-play audio with spelling and meaning hidden",
    },
    copy: {
      label: "Copy Typing",
      shortLabel: "Copy",
      description: "Ghost spelling hints to build muscle memory",
    },
    cloze: {
      label: "Cloze",
      shortLabel: "Cloze",
      description: "Fill the blank word using sentence context",
    },
    mistake: {
      label: "Mistakes",
      shortLabel: "Mistakes",
      description: "Re-practice recently missed or hinted words",
    },
    weakness: {
      label: "Weakness Drill",
      shortLabel: "Drill",
      description: "Targeted 20-word drill for slow and error-prone keys",
    },
  },
  builtinDecks: {
    programming: "Programming Core",
    cet4: "CET-4 Core",
    cet6: "CET-6 Core",
    ielts_toefl: "IELTS / TOEFL",
    gre: "GRE Advanced",
    personal: "Personal Wordbook",
  },
  ratings: {
    again: "Again",
    hard: "Hard",
    good: "Good",
    easy: "Easy",
  },
  practice: {
    cycleModeA11y: "Switch practice mode",
    speakA11y: "Play word pronunciation",
    favoriteA11y: "Toggle favorite word",
    editWordA11y: "Edit current word",
    typingInputA11y: "Word spelling input",
    typingPlaceholder: "Type English letters to spell…",
    accentUs: "US",
    accentUk: "UK",
    favorited: "★ Saved",
    favorite: "☆ Save",
    edit: "Edit",
    stepCopy: "1/3 · Copy",
    stepDictation: "2/3 · Dictation",
    stepRecheck: "3/3 · Recheck",
    fsrsNew: "New",
    fsrsLearning: "Learning",
    fsrsReview: "Review",
    fsrsRelearning: "Relearning",
    listeningPrompt: "Listening · Press Tab to replay",
    listeningSub: (length, hintKey) => `${length} letters · Press ${hintKey} for hint`,
    imeWarningWithText: (text) => `Non-English IME detected (${text}); switch to English`,
    imeWarning: "Non-English IME detected; switch to English",
    wrongKey: (ch) => `Wrong key: ${ch}`,
    emptyMistakes: "All caught up — no mistakes to review",
    emptyDeck: "No words available in this deck",
    deckCaughtUpTitle: "All caught up in this deck",
    deckCaughtUpDesc: (wordCount) =>
      `All ${wordCount} words are scheduled by FSRS for future review — no premature repeats.`,
    reviewAheadBtn: "Review Ahead",
    switchDeckBtn: "Switch Deck",
    backToDictation: "Back to Dictation",
    lastReviewPrefix: (spelling, rating) => `Last "${spelling}" · ${rating}`,
    queueStatus: (remaining, avgWpm) => `${remaining} in queue · 7d avg ${avgWpm} WPM`,
    hintBtn: "Hint",
    skipBtn: "Skip",
    noDefinition: "No definition yet",
    editorTitle: "Edit Word",
    editorCancel: "Cancel",
    editorSpelling: "Spelling",
    editorPos: "Part of Speech",
    editorPhoneticUs: "US Phonetic",
    editorMeaningEn: "English Definition",
    editorMeaningZh: "Chinese Definition",
    editorExampleEn: "Example Sentence",
    editorExampleZh: "Example Translation (ZH)",
    editorSave: "Save Changes",
  },
  stats: {
    title: "Analytics & Keystroke Review",
    subtitle: "Real-time SQLite review logs and keystroke telemetry",
    popoutBtn: "Pop Out",
    weaknessBtn: "20-Word Drill",
    todayGoal: (completed, goal) => `Today ${completed} / ${goal}`,
    streakLabel: "Streak",
    streakValue: (days) => `${days} ${days === 1 ? "day" : "days"}`,
    reviewsLabel: "Total Reviews",
    reviewsValue: (count) => `${count}`,
    bestComboLabel: "Best Combo",
    speedAccuracyLabel: "Avg Speed / Accuracy",
    heatmapTitle: "12-Week Activity Heatmap",
    heatmapHoverHint: "Hover cells for daily stats",
    heatmapHoverDetail: (date, reviews, mastered, pct) =>
      `${date} · ${reviews} reviews · ${mastered} mastered · ${pct}`,
    heatmapA11y: "Study activity heatmap",
    heatmapEmpty: "No activity data yet",
    trendTitle: "Recent 30-Review WPM & Accuracy",
    trendLegend: "Red: WPM · Green: Accuracy %",
    trendHoverDetail: (label, wpm, accuracy) => `${label} · ${wpm} WPM · ${accuracy}% acc`,
    trendA11y: "WPM and accuracy trend chart",
    trendEmpty: "Complete at least 2 reviews to plot WPM & accuracy",
    deckMasteryTitle: "Deck Mastery Breakdown",
    deckMasteryLegend: "Green: Mastered · Amber: Learning · Gray: New",
    deckMasteryHover: (name, mastered, learning, unseen) =>
      `${name} · ${mastered} mastered / ${learning} learning / ${unseen} new`,
    deckMasteryA11y: "Deck mastery distribution",
    keyboardTitle: "ANSI Keystroke Latency & Error Map",
    keyboardLegend: "Green: Fast · Amber: Slow · Red: Error-prone",
    keyboardKeyErr: (pct) => `${pct}% err`,
    bigramsTitle: "Top 5 Error-Prone / Slow Bigrams",
    bigramItem: (bigram, errors, ms) => `"${bigram}" · ${errors} err / ${ms}ms`,
    bigramSamples: (words) => `Examples: ${words}`,
    bigramsEmpty: "Practice a few more words to detect weak letter pairs",
  },
  importExport: {
    title: "Decks & Import / Export",
    subtitle: "Built-in decks ready offline; import JSON, CSV, Markdown, or Anki .apkg",
    pickFileBtn: "Import File",
    fileFilterName: "Vocabulary Files (JSON / CSV / Markdown / Anki .apkg)",
    defaultDeckName: "My Imported Deck",
    fallbackDeckName: "Custom Deck",
    activeBadge: "Active",
    deckStats: (total, mastered, learning, due) =>
      `${total} words · ${mastered} mastered · ${learning} learning · ${due} due`,
    practiceBtn: "Practice",
    pasteTitle: "Quick Paste Import",
    deckNamePlaceholder: "Enter new deck name",
    samplePlaceholder:
      "Supports JSON arrays, CSV (spelling,meaning_en,meaning_zh,phonetic_us,pos), or Markdown tables/lists:\n- resilient: able to recover quickly\n- latency: delay before response",
    importNowBtn: "Import Now",
    fileUnreadable: "File is too large or unreadable",
    importedApkg: (name, count) => `Imported Anki deck "${name}": +${count} words`,
    importedFile: (name, format, count) => `Imported "${name}" (${format}): +${count} words`,
    importFailed: (message) => `Import failed: ${message}`,
    pasteEmpty: "Paste JSON, CSV, or Markdown vocabulary content first",
    pasteSuccess: (name, imported, skipped) =>
      `Imported "${name}": ${imported} words (${skipped} skipped)`,
    exportToast: (filename, count) => `Exported ${filename} (${count} words) to clipboard`,
    exportPreviewTitle: (filename, count) =>
      `Last export: ${filename} (${count} words, copied to clipboard)`,
  },
  settings: {
    title: "Preferences",
    windowSection: "Window & Appearance",
    languageLabel: "Language",
    langEn: "English",
    langZh: "中文",
    globalShortcutLabel: "Global Shortcut",
    globalShortcutPlaceholder: (example) => `e.g. ${example}`,
    applyBtn: "Apply",
    pinTitle: "Pin Popup Window",
    pinDesc: "Auto-hide on blur when off (Raycast mode); stay floating when on",
    themeLabel: "Appearance",
    themeSystem: "System",
    themeDark: "Dark",
    themeLight: "Light",
    practiceSection: "Practice & Memory",
    dailyGoalLabel: "Daily Word Goal",
    goalUnit: (goal) => `${goal} words`,
    mistakePolicyLabel: "Mistake Policy",
    policyLock: "Lock on Error",
    policyBackspace: "Allow Backspace",
    microCycleTitle: "New-Word 3-Step Micro-Cycle",
    microCycleDesc: "Copy once → Dictate once → Recheck after 3 words",
    soundSection: "Audio, Cache & Effects",
    soundEnabledLabel: "Keystroke & Combo Pitch Audio",
    soundPresetLabel: "Key Sound Preset",
    presetRed: "Silent Red",
    presetBlue: "Clicky Blue",
    presetWood: "Wood Tap",
    effectIntensityLabel: "Visual Effect Intensity",
    reduceMotionNote: "System Reduce Motion is enabled; using minimal accessible feedback",
    effectMinimal: "Minimal",
    effectSoft: "Soft",
    effectStandard: "Standard",
    autoPlayOnCardTitle: "Auto-play on word appear",
    autoPlayOnCardDesc: "Pronounce each word automatically when it appears (Listening always plays)",
    autoPlayOnCompleteTitle: "Auto-play after completion",
    audioCacheStatus: (files, size, maxMb) =>
      `Offline audio cache: ${files} ${files === 1 ? "file" : "files"} (${size} / ${maxMb} MB cap)`,
    clearCacheBtn: "Clear Cache",
    remindersSection: "Micro-Review Reminders",
    remindersDesc: "Send lightweight notifications when FSRS words are due",
    everyMin: (min) => `Every ${min}m`,
    quietHours: (on) => `Quiet: ${on ? "23–08" : "Off"}`,
    testNotifBtn: "Test Alert",
    updatesSection: "Software Updates",
    updatesCurrentVersion: (version) => `Current version: v${version}`,
    updatesAutoCheckTitle: "Auto-check updates on launch",
    updatesAutoCheckDesc: "Check GitHub release tags on startup and prompt when a newer version is available",
    updatesCheckBtn: "Check for Updates",
    updatesCheckingBtn: "Checking…",
    updatesStatusAvailable: (tag) => `New version available: ${tag}`,
    updatesStatusUpToDate: (version) => `Up to date (v${version})`,
    updatesStatusError: (reason) => `Update check failed (${reason})`,
    updatesOpenBtn: (tag) => `Update to ${tag}`,
    mcpSection: "Agent MCP Integration",
    mcpDesc: "Allow external AI agents to inspect study progress and import words directly for practice",
    mcpCopyConfigBtn: "Copy MCP Config",
    mcpToolsSummary:
      "Tools: get_study_status · list_decks · list_words · get_wordbook · import_words · add_to_wordbook · set_practice_target",
    dbPathLabel: (path) => `SQLite database: ${path}`,
  },
  palette: {
    a11yLabel: "Voca Command Palette",
    placeholder: "Search decks, modes, actions, or jump to any word…",
    empty: "No matching commands or words found",
    groupClipboard: "Clipboard Capture",
    groupActions: "Quick Actions",
    groupNavigation: "Navigation",
    groupModes: "Practice Modes",
    groupDecks: "Switch Deck",
    groupWords: "Jump to Word",
    captureClipboardWord: (word) => `Capture clipboard word: ${word}`,
    captureClipboard: "Capture word from clipboard",
    replayAudio: "Replay current word pronunciation",
    toggleAccent: (accent) => `Toggle US / UK accent (Current: ${accent === "uk" ? "UK" : "US"})`,
    disableAutoPlayOnCard: "Disable auto-play on word appear",
    enableAutoPlayOnCard: "Enable auto-play on word appear",
    revealHint: "Reveal next letter hint",
    skipWord: "Skip current word and requeue",
    removeFavorite: "Remove current word from Personal Wordbook",
    addFavorite: "Add current word to Personal Wordbook",
    editWord: "Edit current word",
    unpinWindow: "Switch to auto-hide on blur (Raycast mode)",
    pinWindow: "Pin popup window on top (Focus mode)",
    toggleLanguage: "Switch Language (Current: English → 中文)",
    disableMicroCycle: "Disable 3-step new-word micro-cycle",
    enableMicroCycle: "Enable 3-step new-word micro-cycle (Copy → Dictation → Recheck)",
    weaknessDrill: "Generate 20-word weakness drill",
    checkUpdates: "Check for updates (GitHub tags)",
    openUpdate: (tag) => `Update available: download ${tag}`,
    navStats: "Open Analytics & Keystroke Heatmap",
    navDecks: "Decks & Import / Export (JSON / CSV / MD / .apkg)",
    navSettings: "Preferences (Language / Shortcuts / Audio / Reminders)",
    navWordbook: "Open Wordbook (Timeline, Masking & Pronunciation)",
    deckItem: (name, total, due) => `${name} (${total} words · ${due} due)`,
  },
  wordbook: {
    title: "Wordbook",
    subtitle: "Chronological review of saved & missed words with masking and phonetics",
    countSummary: (count) => `${count} ${count === 1 ? "word" : "words"}`,
    searchPlaceholder: "Filter by spelling, meaning, or IPA…",
    filterAll: "All",
    filterFavorites: "Saved",
    filterMistakes: "Mistakes",
    maskMeaning: "Mask Meaning",
    maskSpelling: "Mask Spelling",
    maskNone: "Show All",
    sortNewest: "Newest",
    sortOldest: "Oldest",
    accentUs: "US",
    accentUk: "UK",
    revealAllBtn: "Reveal All",
    hideAllBtn: "Re-mask",
    dateToday: "Today",
    dateYesterday: "Yesterday",
    groupCount: (count) => `${count}`,
    badgeFavorite: "★ Saved",
    badgeMistake: (count) => `Missed ×${count}`,
    badgeHint: (count) => `Hint ×${count}`,
    maskedMeaningHint: "Click to reveal meaning",
    maskedSpellingHint: (len) => `${"•".repeat(Math.min(10, Math.max(4, len)))} (${len})`,
    speakA11y: (spelling) => `Play pronunciation for ${spelling}`,
    practiceBtn: "Drill",
    favoriteA11y: "Save to wordbook",
    unfavoriteA11y: "Remove from favorites",
    revealRowA11y: "Toggle masked content",
    tipMasking: "Click any masked cell to peek · Click speaker or IPA to hear pronunciation",
    emptyTitle: "Your wordbook is empty",
    emptyDesc: "Favorite words (⌘D), capture from clipboard, or any missed/hinted words during practice will appear here chronologically.",
    emptyFiltered: "No words match the current filter or search query.",
    goPracticeBtn: "Back to Practice",
    startMistakePracticeBtn: "Drill Mistakes",
  },
  store: {
    dailyGoalSet: (goal) => `Daily goal set to ${goal} words`,
    deckSwitched: (name) => `Switched deck: ${name}`,
    modeSwitched: (name) => `Switched mode: ${name}`,
    weaknessEmpty: "No words available for weakness drill",
    weaknessStarted: (count) => `Generated ${count}-word weakness drill`,
    reviewAheadStarted: (count) => `Started review-ahead round (${count} words, oldest first)`,
    jumpedToWord: (spelling) => `Jumped to: ${spelling}`,
    microCycleStep1Done: "1/3 Copy done → Dictation",
    badgeGoalReached: (goal) => `Goal ${goal} Reached!`,
    badgeMilestone: (combo) => `${combo}x Milestone!`,
    badgeMicroCycleDone: "3-Step Mastered ✓",
    overrideRatingToast: (spelling, rating) => `Updated "${spelling}" rating to ${rating}`,
    hintRevealed: (count) =>
      `Revealed first ${count} ${count === 1 ? "letter" : "letters"} (scheduled for review)`,
    wordSkipped: (spelling) => `Skipped "${spelling}", requeued for later`,
    favAdded: (spelling) => `Saved to Personal Wordbook: ${spelling}`,
    favRemoved: (spelling) => `Removed from favorites: ${spelling}`,
    wordSaved: (spelling) => `Saved changes: ${spelling}`,
    audioUnavailable: (spelling) => `Pronunciation unavailable (offline or uncached): ${spelling}`,
    accentSwitchedUs: "Switched to US accent",
    accentSwitchedUk: "Switched to UK accent",
    audioCacheCleared: "Cleared offline pronunciation cache",
    clipboardCapturedMatched: (spelling, meaning) =>
      `Captured "${spelling}" (${meaning}) — starting Copy + Dictation`,
    clipboardCapturedCustom: (spelling) => `Captured "${spelling}" into Personal Wordbook`,
    clipboardNoWord: "No English word detected in clipboard",
    engineNotReady: "Vocabulary engine is not ready yet",
    importDone: (name, count) => `Imported: ${name} (+${count} words)`,
    importApkgDone: (name, count) => `Imported Anki deck: ${name} (+${count} words)`,
    notifPermissionDenied: "Notification permission denied or unavailable",
    notifTitle: "Voca · Micro-Review",
    notifBody: (due) =>
      `${due} due ${due === 1 ? "word" : "words"} ready — press your shortcut for a 1-minute drill.`,
    notifSent: "Sent micro-review notification",
    notifUnsupported: "System notifications are not supported in this environment",
    languageSwitched: (lang) =>
      lang === "en" ? "Language switched to English" : "Language switched to 中文",
    autoPlayOnCardEnabled: "Enabled auto-play on word appear",
    autoPlayOnCardDisabled: "Disabled auto-play on word appear",
    microCycleEnabled: "Enabled 3-step new-word micro-cycle",
    microCycleDisabled: "Disabled 3-step new-word micro-cycle",
    updateBannerText: (latestTag, currentVersion) =>
      `New version ${latestTag} available (current v${currentVersion})`,
    updateNowBtn: "Update Now",
    updateSkipBtn: "Skip",
    updateLaterBtn: "Later",
    updateAvailableToast: (tag) => `New version ${tag} is available!`,
    updateUpToDateToast: (version) => `Voca v${version} is already up to date`,
    updateCheckFailedToast: (reason) => `Update check failed: ${reason}`,
    updateOpeningToast: (tag) => `Opened update page for ${tag}`,
    updateOpenFailedToast: "Unable to open browser for update link",
    updateSkippedToast: (tag) => `Skipped update ${tag}`,
    updateNotifTitle: "Voca · Update Available",
    updateNotifBody: (latestTag, currentVersion) =>
      `New version ${latestTag} is available (current v${currentVersion}). Open Voca to update.`,
    mcpImportedToast: (deckName, count) =>
      `Imported "${deckName}" (+${count} words) via MCP — ready to practice`,
    mcpWordbookToast: (count) => `Added ${count} words to Wordbook via MCP`,
    mcpTargetSwitchedToast: (deckName) => `Switched practice target via MCP: ${deckName}`,
    mcpConfigCopiedToast: "Copied MCP client JSON configuration to clipboard",
  },
};

const ZH_MESSAGES: Messages = {
  nav: {
    practice: "练习",
    stats: "统计",
    decks: "词书",
    settings: "设置",
    wordbook: "生词本",
  },
  header: {
    pinA11y: "切换窗口置顶与失焦收起",
    pinned: "已钉住",
    autoHide: "自动收起",
    paletteA11y: "打开命令面板",
    dailyProgressA11y: "今日学习进度",
    deckSwitcherA11y: "切换词书",
  },
  footer: {
    today: (completed, goal) => `今日 ${completed} / ${goal}`,
    due: (count) => `待复习 ${count}`,
    combo: (count) => `${count}x Combo`,
    audio: "发音",
    hint: "提示",
    skip: "跳过",
    actions: "动作",
    backToPractice: "返回练习",
    commands: "命令面板",
  },
  app: {
    loading: "正在加载本地词库与进度…",
    bootError: (message) => `初始化词库失败：${message}`,
    unexpectedError: "Voca 界面遇到意外错误",
    reload: "重新加载",
    statsPopoutTitle: "Voca · 学习统计看板",
    shortcutEmpty: "快捷键不能为空，请输入例如 mod+shift+k",
    shortcutUpdated: (label) => `全局快捷键已更新：${label}`,
    shortcutOccupiedError: (shortcut) =>
      `全局快捷键「${shortcut}」注册失败：可能已被系统或其他应用占用，请在设置中更换组合键。`,
    shortcutOccupiedToast: "快捷键已被占用，请更换其他组合键",
    shortcutInvalid: (shortcut, message) => `无效快捷键「${shortcut}」：${message}`,
    pinEnabledToast: "已置顶钉住浮窗（专注模式）",
    pinDisabledToast: "已切换为失焦自动收起（Raycast 模式）",
  },
  tray: {
    tooltip: (completed, goal, due) => `Voca · 今日 ${completed}/${goal} 词 · 待复习 ${due}`,
    practiceNow: "立即练习",
    switchDeck: "切换词书",
    openStats: "打开统计看板",
    openWordbook: "打开生词本",
    captureClipboard: "剪贴板速收生词",
    reminders: "微复习提醒",
    checkUpdates: "检查更新…",
    updateAvailable: (tag) => `发现新版本 (${tag}) — 立即更新`,
    quit: "退出 Voca",
  },
  modes: {
    dictation: {
      label: "看义默写",
      shortLabel: "默写",
      description: "看中文释义与音标盲拼单词",
    },
    listening: {
      label: "听音盲打",
      shortLabel: "听写",
      description: "自动朗读发音，隐藏拼写与释义",
    },
    copy: {
      label: "看词跟打",
      shortLabel: "跟打",
      description: "淡色提示目标拼写，建立指法肌肉记忆",
    },
    cloze: {
      label: "例句填空",
      shortLabel: "填空",
      description: "结合双语例句语境默写挖空词",
    },
    mistake: {
      label: "错词回炉",
      shortLabel: "错词",
      description: "高频回炉近期出错或求助过的词条",
    },
    weakness: {
      label: "弱点特训",
      shortLabel: "弱点",
      description: "按慢键与易错组合自动生成 20 词特训",
    },
  },
  builtinDecks: {
    programming: "编程高频词",
    cet4: "CET-4 核心词",
    cet6: "CET-6 核心词",
    ielts_toefl: "IELTS / TOEFL 核心词",
    gre: "GRE 进阶词",
    personal: "个人生词本",
  },
  ratings: {
    again: "Again 重来",
    hard: "Hard 困难",
    good: "Good 良好",
    easy: "Easy 简单",
  },
  practice: {
    cycleModeA11y: "切换练习模式",
    speakA11y: "播放单词发音",
    favoriteA11y: "收藏生词",
    editWordA11y: "编辑词条",
    typingInputA11y: "单词默写输入框",
    typingPlaceholder: "直接键入英文字母开始默写…",
    accentUs: "美音",
    accentUk: "英音",
    favorited: "★ 已收藏",
    favorite: "☆ 收藏",
    edit: "编辑",
    stepCopy: "新词 1/3 · 跟打",
    stepDictation: "新词 2/3 · 默写",
    stepRecheck: "新词 3/3 · 复检",
    fsrsNew: "新词",
    fsrsLearning: "学习中",
    fsrsReview: "稳固复习",
    fsrsRelearning: "重学巩固",
    listeningPrompt: "听音盲打 · 按 Tab 重播发音",
    listeningSub: (length, hintKey) => `共 ${length} 个字母（按 ${hintKey} 获取提示）`,
    imeWarningWithText: (text) => `检测到中文输入法（${text}），请切换英文继续`,
    imeWarning: "检测到中文输入法，请切换英文继续",
    wrongKey: (ch) => `误按键：${ch}`,
    emptyMistakes: "太棒了，当前暂无错词待回炉",
    emptyDeck: "当前词书暂无可练习词条",
    deckCaughtUpTitle: "本词书当前已全部学完",
    deckCaughtUpDesc: (wordCount) =>
      `全部 ${wordCount} 词已按 FSRS 排入后续复习计划，不会重复推送已掌握单词。`,
    reviewAheadBtn: "提前巩固一轮",
    switchDeckBtn: "切换其他词书",
    backToDictation: "返回看义默写",
    lastReviewPrefix: (spelling, rating) => `上词「${spelling}」· ${rating}`,
    queueStatus: (remaining, avgWpm) => `队列剩余 ${remaining} 词 · 7日均速 ${avgWpm} WPM`,
    hintBtn: "提示字母",
    skipBtn: "跳过重练",
    noDefinition: "待补充释义",
    editorTitle: "编辑词条",
    editorCancel: "取消",
    editorSpelling: "拼写",
    editorPos: "词性",
    editorPhoneticUs: "美式音标",
    editorMeaningEn: "英文释义",
    editorMeaningZh: "中文释义",
    editorExampleEn: "英文例句",
    editorExampleZh: "例句翻译",
    editorSave: "保存修改",
  },
  stats: {
    title: "学习统计与键位复盘",
    subtitle: "由 Rust 实时聚合 SQLite 复习流水与毫秒级键位耗时",
    popoutBtn: "独立窗口展开",
    weaknessBtn: "生成 20 词弱点特训",
    todayGoal: (completed, goal) => `今日 ${completed} / ${goal}`,
    streakLabel: "连续打卡",
    streakValue: (days) => `${days} 天`,
    reviewsLabel: "累计默写",
    reviewsValue: (count) => `${count} 次`,
    bestComboLabel: "最高连击",
    speedAccuracyLabel: "近期均速 / 准确率",
    heatmapTitle: "近 12 周学习热力图",
    heatmapHoverHint: "悬停格子查看当日掌握与准确率",
    heatmapHoverDetail: (date, reviews, mastered, pct) =>
      `${date} · ${reviews} 次复习 · 掌握 ${mastered} 词 · ${pct}`,
    heatmapA11y: "学习热力图",
    heatmapEmpty: "暂无热力图数据",
    trendTitle: "近 30 次练习 WPM 与准确率走势",
    trendLegend: "红线 WPM / 绿线 准确率%",
    trendHoverDetail: (label, wpm, accuracy) => `${label} · ${wpm} WPM · 准确率 ${accuracy}%`,
    trendA11y: "WPM 与准确率趋势图",
    trendEmpty: "完成至少 2 次默写后自动绘制 WPM 与准确率曲线",
    deckMasteryTitle: "各词书掌握分布",
    deckMasteryLegend: "绿：掌握 · 琥珀：学习中 · 灰：未学",
    deckMasteryHover: (name, mastered, learning, unseen) =>
      `${name} · 掌握 ${mastered} / 学习中 ${learning} / 未学 ${unseen}`,
    deckMasteryA11y: "词书掌握分布",
    keyboardTitle: "ANSI 键位耗时与易错热图",
    keyboardLegend: "绿：顺畅 · 琥珀：偏慢 · 红：高误按率",
    keyboardKeyErr: (pct) => `${pct}%误`,
    bigramsTitle: "易错 / 慢速双字母组合 Top 5",
    bigramItem: (bigram, errors, ms) => `"${bigram}" · ${errors} 误 / ${ms}ms`,
    bigramSamples: (words) => `例词：${words}`,
    bigramsEmpty: "继续默写几个词条后将自动识别你的易错双字母组合",
  },
  importExport: {
    title: "词书管理与多格式导入导出",
    subtitle: "内置词书开箱即用，支持 JSON / CSV / Markdown / Anki .apkg 毫秒入库",
    pickFileBtn: "选择本地文件导入",
    fileFilterName: "词书文件 (JSON / CSV / Markdown / Anki .apkg)",
    defaultDeckName: "我的导入词书",
    fallbackDeckName: "自定义词书",
    activeBadge: "当前",
    deckStats: (total, mastered, learning, due) =>
      `共 ${total} 词 · 掌握 ${mastered} · 学习中 ${learning} · 待复习 ${due}`,
    practiceBtn: "开始练习",
    pasteTitle: "粘贴词表快速导入",
    deckNamePlaceholder: "输入新词书名称",
    samplePlaceholder:
      "支持 JSON 数组、CSV (spelling,meaning_en,meaning_zh,phonetic_us,pos) 或 Markdown 表格 / 列表：\n- resilient: 有韧性的\n- latency: 延迟",
    importNowBtn: "立即导入入库",
    fileUnreadable: "文件过大或不可读",
    importedApkg: (name, count) => `已导入 Anki 词库「${name}」：+${count} 词`,
    importedFile: (name, format, count) => `已导入「${name}」（${format}）：+${count} 词`,
    importFailed: (message) => `导入失败：${message}`,
    pasteEmpty: "请先粘贴 JSON / CSV / Markdown 词表内容",
    pasteSuccess: (name, imported, skipped) =>
      `导入成功：「${name}」共 ${imported} 词（跳过 ${skipped}）`,
    exportToast: (filename, count) => `已导出 ${filename}（${count} 词）并复制到剪贴板`,
    exportPreviewTitle: (filename, count) =>
      `最近导出：${filename}（${count} 词，已写入剪贴板）`,
  },
  settings: {
    title: "偏好设置",
    windowSection: "浮窗唤起与窗口行为",
    languageLabel: "界面语言",
    langEn: "English",
    langZh: "中文",
    globalShortcutLabel: "全局唤起快捷键",
    globalShortcutPlaceholder: (example) => `例如 ${example}`,
    applyBtn: "应用",
    pinTitle: "置顶钉住浮窗",
    pinDesc: "关闭时失去焦点自动收起（Raycast 模式），开启后置顶连续练习",
    themeLabel: "外观主题",
    themeSystem: "跟随系统",
    themeDark: "深色",
    themeLight: "浅色",
    practiceSection: "练习策略与记忆循环",
    dailyGoalLabel: "每日目标词数",
    goalUnit: (goal) => `${goal} 词`,
    mistakePolicyLabel: "错键处理策略",
    policyLock: "即时锁定等待正确键",
    policyBackspace: "允许退格修正",
    microCycleTitle: "新词三步微循环",
    microCycleDesc: "跟打 1 遍 → 看义默写 1 遍 → 间隔 3 词再次盲打复检",
    soundSection: "音效、发音缓存与正反馈动效",
    soundEnabledLabel: "逐键与连击升调音效",
    soundPresetLabel: "按键音预设",
    presetRed: "静谧红轴",
    presetBlue: "清脆青轴",
    presetWood: "木质敲击",
    effectIntensityLabel: "光效与动效强度",
    reduceMotionNote: "系统已开启「减弱动态效果」，已自动切换为无障碍极简确认",
    effectMinimal: "极简",
    effectSoft: "柔和",
    effectStandard: "标准",
    autoPlayOnCardTitle: "题目出现时自动朗读",
    autoPlayOnCardDesc: "新词或新题出现时自动播放发音（听音盲打始终自动朗读）",
    autoPlayOnCompleteTitle: "完成拼写后巩固朗读",
    audioCacheStatus: (files, size, maxMb) =>
      `离线发音缓存：${files} 个文件（${size} / 上限 ${maxMb} MB）`,
    clearCacheBtn: "一键清理缓存",
    remindersSection: "碎片化微复习提醒",
    remindersDesc: "存在到期 FSRS 词汇时定时推送轻量系统通知",
    everyMin: (min) => `每 ${min} 分钟`,
    quietHours: (on) => `专注静默：${on ? "23-8点" : "关"}`,
    testNotifBtn: "测试通知",
    updatesSection: "版本与自动更新",
    updatesCurrentVersion: (version) => `当前版本：v${version}`,
    updatesAutoCheckTitle: "启动时自动检查更新",
    updatesAutoCheckDesc: "通过 GitHub Tag 检测新版本，有更新时直接提示",
    updatesCheckBtn: "检查更新",
    updatesCheckingBtn: "检查中…",
    updatesStatusAvailable: (tag) => `发现新版本：${tag}`,
    updatesStatusUpToDate: (version) => `已是最新版本（v${version}）`,
    updatesStatusError: (reason) => `检查更新失败（${reason}）`,
    updatesOpenBtn: (tag) => `前往更新 ${tag}`,
    mcpSection: "Agent MCP 集成",
    mcpDesc: "允许外部 AI Agent 查询当前背诵进度与生词本，并直接导入单词到 Voca 开始练习",
    mcpCopyConfigBtn: "复制 MCP 配置",
    mcpToolsSummary:
      "工具：get_study_status · list_decks · list_words · get_wordbook · import_words · add_to_wordbook · set_practice_target",
    dbPathLabel: (path) => `SQLite 词库路径：${path}`,
  },
  palette: {
    a11yLabel: "Voca 命令面板",
    placeholder: "输入关键词切换词书、模式、执行动作或直达词条…",
    empty: "未找到匹配的命令或词条",
    groupClipboard: "剪贴板速收",
    groupActions: "快捷动作",
    groupNavigation: "页面导航",
    groupModes: "切换练习模式",
    groupDecks: "切换词书",
    groupWords: "词条检索与直达",
    captureClipboardWord: (word) => `收录剪贴板生词：${word}`,
    captureClipboard: "从剪贴板收录生词",
    replayAudio: "重播当前单词发音",
    toggleAccent: (accent) =>
      `切换英音 / 美音（当前：${accent === "uk" ? "英音 UK" : "美音 US"}）`,
    disableAutoPlayOnCard: "关闭题目出现时自动朗读",
    enableAutoPlayOnCard: "开启题目出现时自动朗读",
    revealHint: "提示下一字母",
    skipWord: "跳过当前词并加入重练队列",
    removeFavorite: "从个人生词本移出当前词",
    addFavorite: "加入个人生词本",
    editWord: "编辑当前词条",
    unpinWindow: "切换为失焦自动收起（Raycast 模式）",
    pinWindow: "置顶钉住浮窗（专注连续练习）",
    toggleLanguage: "切换界面语言（当前：中文 → English）",
    disableMicroCycle: "关闭新词三步微循环",
    enableMicroCycle: "开启新词三步微循环（跟打 → 默写 → 复检）",
    weaknessDrill: "生成 20 词弱点键位专项训练",
    checkUpdates: "检查更新（通过 GitHub Tag）",
    openUpdate: (tag) => `发现新版本 ${tag} · 立即前往更新`,
    navStats: "打开学习统计看板与键位热图",
    navDecks: "词书导入与备份导出（JSON / CSV / MD / .apkg）",
    navSettings: "偏好设置（语言 / 快捷键 / 音效 / 动效 / 提醒）",
    navWordbook: "打开生词本（按时间线遮挡复习与查看读音）",
    deckItem: (name, total, due) => `${name}（${total} 词 · 待复习 ${due}）`,
  },
  wordbook: {
    title: "生词本",
    subtitle: "按时间顺序汇总收藏生词与练习错词，支持遮挡自测与音标朗读",
    countSummary: (count) => `共 ${count} 词`,
    searchPlaceholder: "搜索拼写、释义或音标…",
    filterAll: "全部",
    filterFavorites: "收藏",
    filterMistakes: "错词",
    maskMeaning: "遮挡释义",
    maskSpelling: "遮挡拼写",
    maskNone: "全部显示",
    sortNewest: "最新优先",
    sortOldest: "最早优先",
    accentUs: "美音",
    accentUk: "英音",
    revealAllBtn: "临时全显",
    hideAllBtn: "恢复遮挡",
    dateToday: "今天",
    dateYesterday: "昨天",
    groupCount: (count) => `${count} 词`,
    badgeFavorite: "★ 收藏",
    badgeMistake: (count) => `错 ${count} 次`,
    badgeHint: (count) => `提示 ${count} 次`,
    maskedMeaningHint: "点击揭晓释义",
    maskedSpellingHint: (len) => `${"•".repeat(Math.min(10, Math.max(4, len)))} (${len}字母)`,
    speakA11y: (spelling) => `播放 ${spelling} 发音`,
    practiceBtn: "练习",
    favoriteA11y: "加入收藏",
    unfavoriteA11y: "取消收藏",
    revealRowA11y: "点击切换该词遮挡状态",
    tipMasking: "点击遮挡区可单独揭晓 · 点击音标/喇叭播放读音",
    emptyTitle: "生词本暂时为空",
    emptyDesc: "练习中按 ⌘D 收藏生词、剪贴板速收单词，或拼写出错/使用提示的词都会自动按时间归档到这里。",
    emptyFiltered: "当前筛选或搜索条件下暂无匹配词条。",
    goPracticeBtn: "去背单词",
    startMistakePracticeBtn: "错词回炉",
  },
  store: {
    dailyGoalSet: (goal) => `每日目标已设为 ${goal} 词`,
    deckSwitched: (name) => `已切换词书：${name}`,
    modeSwitched: (name) => `已切换模式：${name}`,
    weaknessEmpty: "暂无可用于弱点特训的词条",
    weaknessStarted: (count) => `已生成 ${count} 词弱点特训队列`,
    reviewAheadStarted: (count) => `已开启提前复习（共 ${count} 词，按最久未复习排序）`,
    jumpedToWord: (spelling) => `已定位至：${spelling}`,
    microCycleStep1Done: "1/3 跟打完成 → 进入盲拼",
    badgeGoalReached: (goal) => `达成今日目标 ${goal} 词`,
    badgeMilestone: (combo) => `${combo}x 连击里程碑`,
    badgeMicroCycleDone: "新词三步掌握 ✓",
    overrideRatingToast: (spelling, rating) => `已将「${spelling}」FSRS 评分改为 ${rating}`,
    hintRevealed: (count) => `已提示前 ${count} 个字母（本词将安排复习）`,
    wordSkipped: (spelling) => `已跳过「${spelling}」，稍后自动重练`,
    favAdded: (spelling) => `已加入个人生词本：${spelling}`,
    favRemoved: (spelling) => `已移出收藏：${spelling}`,
    wordSaved: (spelling) => `已保存词条修改：${spelling}`,
    audioUnavailable: (spelling) => `发音暂不可用（离线或音频未缓存）：${spelling}`,
    accentSwitchedUs: "已切换美式发音 (US)",
    accentSwitchedUk: "已切换英式发音 (UK)",
    audioCacheCleared: "已清理本地发音缓存",
    clipboardCapturedMatched: (spelling, meaning) =>
      `已收录「${spelling}」（${meaning}），开始 1 遍跟打 + 1 遍默写`,
    clipboardCapturedCustom: (spelling) => `已收录「${spelling}」到个人生词本`,
    clipboardNoWord: "剪贴板中未检测到英文单词",
    engineNotReady: "词库引擎尚未就绪",
    importDone: (name, count) => `导入完成：${name}（+${count} 词）`,
    importApkgDone: (name, count) => `Anki 词库导入完成：${name}（+${count} 词）`,
    notifPermissionDenied: "系统通知权限未开启或当前构建不可用",
    notifTitle: "Voca · 碎片化微复习",
    notifBody: (due) => `有 ${due} 个到期词汇待巩固，按全局快捷键花 1 分钟默写吧`,
    notifSent: "已发送微复习系统通知",
    notifUnsupported: "当前运行环境不支持系统通知",
    languageSwitched: (lang) =>
      lang === "en" ? "界面语言已切换为 English" : "界面语言已切换为中文",
    autoPlayOnCardEnabled: "已开启题目出现时自动朗读",
    autoPlayOnCardDisabled: "已关闭题目出现时自动朗读",
    microCycleEnabled: "已开启新词三步微循环",
    microCycleDisabled: "已关闭新词三步微循环",
    updateBannerText: (latestTag, currentVersion) =>
      `发现新版本 ${latestTag}（当前 v${currentVersion}）`,
    updateNowBtn: "立即更新",
    updateSkipBtn: "跳过此版",
    updateLaterBtn: "稍后",
    updateAvailableToast: (tag) => `发现新版本 ${tag}，可立即更新`,
    updateUpToDateToast: (version) => `当前已是最新版本（v${version}）`,
    updateCheckFailedToast: (reason) => `检查更新失败：${reason}`,
    updateOpeningToast: (tag) => `已在浏览器打开 ${tag} 更新页面`,
    updateOpenFailedToast: "无法打开更新链接，请手动访问 GitHub Releases",
    updateSkippedToast: (tag) => `已跳过版本 ${tag}`,
    updateNotifTitle: "Voca · 发现新版本",
    updateNotifBody: (latestTag, currentVersion) =>
      `检测到新版本 ${latestTag}（当前 v${currentVersion}），点击打开 Voca 进行更新。`,
    mcpImportedToast: (deckName, count) =>
      `已通过 MCP 导入「${deckName}」(+${count} 词)，可直接开始练习`,
    mcpWordbookToast: (count) => `已通过 MCP 收录 ${count} 个生词到生词本`,
    mcpTargetSwitchedToast: (deckName) => `已通过 MCP 切换练习词书：${deckName}`,
    mcpConfigCopiedToast: "已复制 MCP 客户端 JSON 配置到剪贴板",
  },
};

const MESSAGES_MAP: Record<AppLanguage, Messages> = {
  en: EN_MESSAGES,
  zh: ZH_MESSAGES,
};

const MODE_ORDER: PracticeMode[] = [
  "dictation",
  "listening",
  "copy",
  "cloze",
  "mistake",
  "weakness",
];

export function getMessages(lang: AppLanguage): Messages {
  return MESSAGES_MAP[lang] ?? ZH_MESSAGES;
}

export function localizeDeckName(deckId: string, fallbackName: string, lang: AppLanguage): string {
  const map = getMessages(lang).builtinDecks;
  return map[deckId] ?? fallbackName;
}

export function getLocalizedModes(lang: AppLanguage): ModeMeta[] {
  const modeMap = getMessages(lang).modes;
  return MODE_ORDER.map((id) => ({
    id,
    ...modeMap[id],
  }));
}

export function getLocalizedModeMeta(mode: string, lang: AppLanguage): ModeMeta {
  const modes = getLocalizedModes(lang);
  return modes.find((item) => item.id === mode) ?? modes[0];
}

export function formatLocalizedRating(label: string, lang: AppLanguage): string {
  const ratings = getMessages(lang).ratings;
  switch (label) {
    case "again":
      return ratings.again;
    case "hard":
      return ratings.hard;
    case "easy":
      return ratings.easy;
    default:
      return ratings.good;
  }
}

export function resolveWordMeaning(
  word: { meaningEn?: string; meaningZh?: string },
  lang: AppLanguage,
): string {
  const en = word.meaningEn?.trim() ?? "";
  const zh = word.meaningZh?.trim() ?? "";
  const resolved = lang === "en" ? en || zh : zh || en;
  return resolved || getMessages(lang).practice.noDefinition;
}
