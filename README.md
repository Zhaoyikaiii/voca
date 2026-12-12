# Voca

Practice English vocabulary by typing the word that fits a clue. Bring an Anki deck or start with the built-in CET-4 deck. Voca uses spaced repetition (FSRS) to decide when each word comes back for review.

**Download Voca 1.1.0** · [macOS (Apple Silicon) ZIP](https://github.com/Zhaoyikaiii/voca/releases/download/v1.1.0/Voca-1.1.0-macos-arm64.zip) · [Windows (x64) ZIP](https://github.com/Zhaoyikaiii/voca/releases/download/v1.1.0/Voca-1.1.0-windows-x64.zip) · [Latest release](https://github.com/Zhaoyikaiii/voca/releases/latest)

On macOS, unzip the download and drag `Voca.app` to Applications. On Windows, extract the whole folder and open `Voca.exe` with the `nsh` folder beside it. The interface starts in Chinese. To switch to English, open Settings (设置) and press `I`.

## Try a practice round

![Screenshot walkthrough of deck selection, typing a word from its meaning, and reviewing study statistics](assets/screenshots/practice-tour.gif)

Pick a deck, open Practice, and press `Tab` to hear the word again. In Stats, press `W` to practice the letter pairs that slow you down. [Decks](assets/screenshots/decks.png) · [Practice](assets/screenshots/practice.png) · [Stats](assets/screenshots/stats.png)

<details>
<summary>Command palette, deck management and preferences</summary>

| Command Palette (`⌘K` / `Ctrl+K`) | Study Analytics & Heatmap |
| :---: | :---: |
| ![Voca Command Palette](assets/screenshots/palette.png) | ![Voca Study Analytics](assets/screenshots/stats.png) |

| Decks & Multi-Format Import | Preferences & Global Hotkey |
| :---: | :---: |
| ![Voca Decks Management](assets/screenshots/decks.png) | ![Voca Preferences](assets/screenshots/settings.png) |

</details>

## Architecture

Built with [Native Shell (NSH)](https://nsh.dev/docs/), a TSX interface, and a Rust core backed by SQLite.

- **Native UI Layer (`App.tsx`, `src/`)**: Lightweight frameless HUD popup (`680×460`, min `600×420`), system tray presence, global summon hotkey, full keyboard-first navigation with persistent platform-native keycap hints (`⌘/⌥/⇧/↵/⌫` on macOS; `Ctrl+/Alt+/Shift+/Enter/Bksp` on Windows & Linux), pre-decoded mechanical key audio, automatic word pronunciation on word appear (`autoPlayOnCard` enabled by default and configurable in Settings or Command Palette), and GPU-accelerated (WGSL with Canvas fallback) completion feedback.
- **Rust Core Engine (`ext/voca-native/`)**: Local SQLite (WAL mode) storage with backward-compatible migrations, FSRS-5 spaced-repetition scheduling, 60 built-in bilingual vocabulary entries across 5 decks (`cet4`, `programming`, `cet6`, `ielts_toefl`, `gre`) defaulting fresh databases to **CET-4 (`cet4`)** first while preserving the active deck in existing databases, multi-format import/export (JSON, CSV, Markdown, Anki `.apkg`), offline audio caching, cloze masking, and keystroke latency/bigram weakness analytics.
- **Tag-Based Update Checker (`src/updater.ts`)**: Queries GitHub release tags (`Zhaoyikaiii/voca`) on launch and on demand via Settings (`U`), Command Palette, or System Tray. Performs full semver comparison against the running version and directly prompts the user with an in-app update banner (with **Update Now**, **Skip**, and **Later** actions) plus an optional system notification when a newer tag is published.
- **Bilingual i18n (`src/i18n.ts`)**: Defaults to **Chinese (`zh`)** with real-time switching to **English (`en`)** via Settings (`I`) or Command Palette (`切换界面语言` / `Switch Language`), persisted in `Storage`. Built-in deck titles, mode labels, notifications, and system tray menus localize automatically. Chinese mode displays `meaningZh` (falling back to `meaningEn`) alongside Chinese example translations; English mode displays concise non-spoiling `meaningEn` definitions (falling back to `meaningZh` for custom words) without Chinese translations. Blind practice modes (`dictation`, `listening`, `mistake`, `weakness`) mask the target word in example sentences until completion, while `copy` mode and micro-cycle step 1 reveal the full sentence.

## Directory Structure

```text
App.tsx                        Popup window host, system tray, global shortcut, navigation & footer bar
App.test.tsx                   Headless NSH end-to-end test suite
Makefile                       Cross-platform dev, check, test, build, lint & packaging targets
nsh.json                       NSH app manifest (com.voca.desktop, single-instance, voca-native)
src/
├── i18n.ts                    Typed EN/ZH message catalog, deck localization & meaning resolver
├── store.ts                   Typing state machine, IME guard, 3-step micro-cycle & FSRS overrides
├── sound.ts                   Pre-decoded keystroke/combo audio & offline pronunciation cache
├── settings.ts                Persistent Storage settings, theme preference & quiet hours
├── updater.ts                 GitHub tag semver update checker & browser release opener
├── theme.ts                   Adaptive dark and light semantic palettes
├── types.ts                   Shared TypeScript domain types and practice mode definitions
└── components/
    ├── PracticeStage.tsx      Character slots, spring cursor, anti-spoiler examples & word editor
    ├── FeedbackCanvas.tsx     WGSL radial glow shader (Canvas fallback) & milestone particles
    ├── CommandPalette.tsx     Mod+K virtualized command palette & cross-deck word search
    ├── StatsView.tsx          12-week heatmap, WPM/accuracy trend, deck mastery & ANSI key map
    ├── ImportExportView.tsx   Deck management, JSON/CSV/Markdown/.apkg import & clipboard export
    ├── WordbookView.tsx       Chronological wordbook with masking review, IPA phonetics & audio playback
    ├── SettingsView.tsx       Language, global hotkey conflict check, audio, cache & reminders
    └── HintBadge.tsx          Platform-aware compact keycap badge component
ext/voca-native/               Rust SQLite WAL store, FSRS-5 scheduler, importer & analytics
assets/                        Application icon, tray icon & 7 pre-decoded WAV sound effects
```

## Keyboard Shortcuts

### Global & Window Navigation

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Toggle Popup Window (customizable) | `⌘⇧K` | `Alt+Shift+K` |
| Open Command Palette | `⌘K` (or `⌥D`) | `Ctrl+K` (or `Alt+D`) |
| Toggle Pin / Auto-Hide on Blur | `⌘P` | `Ctrl+P` |
| Switch to Practice / Stats / Decks / Settings / Wordbook | `⌘1` / `⌘2` / `⌘3` / `⌘4` (or `⌘,`) / `⌘5` | `Ctrl+1` / `Ctrl+2` / `Ctrl+3` / `Ctrl+4` (or `Ctrl+,`) / `Ctrl+5` |
| Dismiss Overlay / Back to Practice / Hide Popup | `Esc` | `Esc` |

### Practice Stage

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Replay Pronunciation | `Tab` | `Tab` |
| Toggle US / UK Accent & Speak | `⇧Tab` | `Shift+Tab` |
| Cycle Practice Mode | `⌥M` | `Alt+M` |
| Reveal Next Letter Hint | `⌥H` or `⌘/` | `Alt+H` or `Ctrl+/` |
| Skip & Requeue Word | `⌘↵` | `Ctrl+Enter` |
| Clear Current Input | `⌘⌫` | `Ctrl+Backspace` |
| Save / Remove Personal Favorite | `⌘D` | `Ctrl+D` |
| Edit Current Word Inline (`⌘↵` to save) | `⌘E` | `Ctrl+E` |
| Capture Word from Clipboard | `⌘⇧V` | `Ctrl+Shift+V` |
| Override Previous FSRS Rating (when input empty) | `1` Again · `2` Hard · `3` Good · `4` Easy | `1` Again · `2` Hard · `3` Good · `4` Easy |

### Single-Key View Shortcuts (When No Input Is Focused)

- **Any Non-Typing View**: `1`–`5` switch between Practice, Stats, Decks, Settings, and Wordbook.
- **Wordbook View**: `Q`/`W`/`E` filter All/Saved/Mistakes, `M` cycle Mask mode (Mask Meaning / Mask Spelling / Show All), `R` temporarily Reveal All / Re-mask, `S` toggle Newest/Oldest chronological order, `A` toggle US/UK accent.
- **Stats View**: `O` pop out standalone analytics window, `W` launch 20-word Weakness Drill.
- **Decks View**: `I` import local file, `X` submit pasted deck, `Q`/`W`/`E`/`R`/`T`/`Y`/`U`/`O` open decks 1–8.
- **Settings View**: `I` toggle Language (`ZH`/`EN`), `T` cycle Appearance theme, `G` cycle Daily Goal, `L` toggle Mistake Policy, `C` toggle 3-Step Micro-Cycle, `A` toggle Auto-Play on Word Appear, `V` toggle Keystroke Audio, `B` cycle Sound Preset, `X` clear Audio Cache, `R` toggle Micro-Review Reminders, `U` check for updates.

## Development, Testing & Packaging

Use either `make` targets or direct `nsh` CLI commands:

```sh
# Run desktop app with hot reload
make run                      # nsh run
make dev                      # nsh dev (system native host)

# Type-check TSX and compile-check ext/voca-native
make check                    # nsh check

# Run Rust unit tests and headless NSH E2E tests
make test                     # nsh test
make test-rust                # cargo test --manifest-path ext/voca-native/Cargo.toml

# Build release bundle and package native app
make build                    # nsh build --release
make build-mcp                # Build release voca-mcp stdio MCP server binary
make package                  # nsh package --target macos|windows|linux (auto-detected)
nsh package --target macos    # Produces .nsh/out/Voca.app

# Rust formatting, linting, and cleanup
make fmt                      # cargo fmt --manifest-path ext/voca-native/Cargo.toml
make clippy                   # cargo clippy --manifest-path ext/voca-native/Cargo.toml --all-targets
make clean                    # Remove .nsh output and Rust target artifacts
```

## Agent MCP Integration (`voca-mcp`)

Voca includes a standalone stdio MCP server (`voca-mcp`) sharing the exact same SQLite WAL database (`vocab.db`) with the desktop app. External AI agents (Claude Code, Cursor, Antigravity, Codex, etc.) can inspect your live study status and import new words directly for immediate practice — the running Voca desktop app automatically detects external writes via SQLite `PRAGMA data_version` and refreshes your queue and Wordbook in real time.

### Build & Configure

```sh
make build-mcp
# Binary path: ext/voca-native/target/release/voca-mcp
```

Add to your MCP client config (or click **Copy MCP Config** in Voca Settings):

```json
{
  "mcpServers": {
    "voca": {
      "command": "/absolute/path/to/voca/ext/voca-native/target/release/voca-mcp"
    }
  }
}
```

Pass `--db /path/to/vocab.db` or set `VOCA_DB_PATH` if you use a non-default database location.

### Available MCP Tools & Resources

| Tool / Resource | Description |
| --- | --- |
| `get_study_status` | Current active deck/mode, today's goal progress, due counts, streak, WPM/accuracy, deck mastery, weak bigrams, and upcoming queue |
| `list_decks` | All built-in, personal, and custom decks with mastered/learning/new/due counts |
| `list_words` | Inspect specific words and FSRS progress (`new`/`due`/`learning`/`mastered`/`favorite`) with search |
| `get_wordbook` | Chronological Wordbook (favorites & mistakes) with timestamps, mistake/hint counts, and IPA phonetics |
| `import_words` | Import structured words or Markdown/CSV/JSON into a deck (auto-enriches phonetics/examples, optional `add_to_wordbook` & `activate_for_practice`) |
| `add_to_wordbook` | Add words directly into the chronological Personal Wordbook |
| `set_practice_target` | Switch Voca's active deck and practice mode immediately |
| `voca://status` · `voca://wordbook` | Live JSON MCP resources for attaching study context |
