use nsh_core::prelude::JsObject;
use serde::{Deserialize, Serialize};

/// Summary metadata and mastery counts for a vocabulary deck.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct DeckInfo {
    /// Unique deck identifier.
    pub id: String,
    /// Display name of the deck.
    pub name: String,
    /// Origin of the deck (builtin, personal, json, csv, markdown, apkg).
    pub source: String,
    /// Target language code.
    pub language: String,
    /// Total number of words in the deck.
    pub word_count: u32,
    /// Words with stable review intervals.
    pub mastered_count: u32,
    /// Words currently in learning or relearning.
    pub learning_count: u32,
    /// Unseen words.
    pub new_count: u32,
    /// Words currently due for FSRS review.
    pub due_count: u32,
    /// Creation timestamp in Unix milliseconds.
    pub created_at: i64,
}

/// A vocabulary word together with its current FSRS card state.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct WordCard {
    /// Unique word identifier.
    pub id: String,
    /// Parent deck identifier.
    pub deck_id: String,
    /// Target English spelling.
    pub spelling: String,
    /// American English IPA phonetic transcription.
    pub phonetic_us: String,
    /// British English IPA phonetic transcription.
    pub phonetic_uk: String,
    /// Concise Chinese definition.
    pub meaning_zh: String,
    /// Concise English definition.
    pub meaning_en: String,
    /// Part of speech abbreviation (n., v., adj., etc.).
    pub pos: String,
    /// English example sentence containing the target word.
    pub example_en: String,
    /// Chinese translation of the example sentence.
    pub example_zh: String,
    /// Remote US pronunciation audio URL.
    pub audio_us_url: String,
    /// Remote UK pronunciation audio URL.
    pub audio_uk_url: String,
    /// Current FSRS state: new, learning, review, or relearning.
    pub fsrs_state: String,
    /// Total review repetitions completed.
    pub reps: u32,
    /// Number of lapses (forgotten reviews).
    pub lapses: u32,
    /// Next scheduled review timestamp in Unix milliseconds (0 if new).
    pub due_at: i64,
    /// Current FSRS memory stability in days.
    pub stability: f64,
    /// Current FSRS difficulty score (1.0..=10.0).
    pub difficulty: f64,
    /// Whether the word is bookmarked in the personal wordbook.
    pub is_favorite: bool,
}

/// Single keystroke timing and accuracy measurement.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct KeyEventInput {
    /// Expected character at the active slot.
    pub expected_char: String,
    /// Actual character typed by the user.
    pub actual_char: String,
    /// Milliseconds elapsed since the previous keystroke.
    pub latency_ms: u32,
    /// Whether the typed character matched the expected slot.
    pub is_correct: bool,
}

/// Submission payload sent when finishing or skipping a word.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ReviewInput {
    /// Identifier of the practiced word.
    pub word_id: String,
    /// Practice mode used (dictation, listening, copy, cloze, mistake, weakness).
    pub mode: String,
    /// Total mistaken keystrokes during this attempt.
    pub mistake_count: u32,
    /// Whether the user requested a letter hint or revealed the spelling.
    pub hint_used: bool,
    /// Whether the user skipped this word.
    pub skipped: bool,
    /// Total milliseconds spent typing this word.
    pub duration_ms: u32,
    /// Typing speed in words per minute.
    pub wpm: f64,
    /// Character accuracy percentage (0..=100).
    pub accuracy: f64,
    /// Active combo streak after this attempt.
    pub combo_at_end: u32,
    /// Optional manual FSRS rating override (1=Again, 2=Hard, 3=Good, 4=Easy).
    pub manual_rating: Option<u32>,
    /// Individual keystroke records captured during this word.
    pub key_events: Vec<KeyEventInput>,
}

/// Result returned after recording a word review and updating FSRS state.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ReviewOutcome {
    /// Identifier of the reviewed word.
    pub word_id: String,
    /// Applied FSRS rating label: again, hard, good, or easy.
    pub rating_label: String,
    /// Applied FSRS rating code (1..=4).
    pub rating_code: u32,
    /// Next scheduled review timestamp in Unix milliseconds.
    pub next_due_at: i64,
    /// Interval until the next review in days.
    pub scheduled_days: f64,
    /// Updated FSRS card state.
    pub new_state: String,
    /// Words completed today.
    pub today_completed: u32,
    /// Configured daily word goal.
    pub daily_goal: u32,
    /// Consecutive active study days.
    pub streak_days: u32,
    /// Current persisted combo streak.
    pub combo: u32,
    /// All-time best combo streak.
    pub best_combo: u32,
    /// Rolling 7-day average WPM.
    pub avg_wpm: f64,
    /// Whether this word should be re-queued in the current round.
    pub requeue: bool,
}

/// Restorable practice state stored in SQLite across application restarts.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct SessionState {
    /// Currently selected deck identifier.
    pub active_deck_id: String,
    /// Currently selected practice mode.
    pub active_mode: String,
    /// Last active word identifier to resume on restart.
    pub current_word_id: Option<String>,
    /// Target number of completed words per day.
    pub daily_goal: u32,
    /// Words completed today.
    pub today_completed: u32,
    /// Current unbroken perfect combo.
    pub combo: u32,
    /// Historical maximum combo.
    pub best_combo: u32,
    /// Consecutive study days.
    pub streak_days: u32,
    /// Rolling 7-day average WPM.
    pub avg_wpm_7d: f64,
    /// Due review cards in the active deck.
    pub due_count: u32,
    /// Total due review cards across all decks.
    pub total_due_count: u32,
    /// Total lifetime reviews recorded.
    pub total_reviews: u32,
    /// Database file path (or ":memory:").
    pub db_path: String,
}

/// Result of importing a vocabulary file into a deck.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ImportOutcome {
    /// Identifier of the created or updated deck.
    pub deck_id: String,
    /// Display name of the deck.
    pub deck_name: String,
    /// Number of words successfully imported.
    pub imported_count: u32,
    /// Number of duplicate or invalid rows skipped.
    pub skipped_count: u32,
    /// Detected or requested import format.
    pub format: String,
}

/// Serialized export payload for backup or sharing.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ExportPayload {
    /// Suggested output file name.
    pub filename: String,
    /// Exported UTF-8 content (JSON or CSV).
    pub content: String,
    /// Number of exported words.
    pub word_count: u32,
}

/// Search match returned for command palette jump-to-word lookup.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct WordSearchHit {
    /// Word identifier.
    pub word_id: String,
    /// Parent deck identifier.
    pub deck_id: String,
    /// Parent deck name.
    pub deck_name: String,
    /// Word spelling.
    pub spelling: String,
    /// Chinese meaning.
    pub meaning_zh: String,
    /// English meaning.
    pub meaning_en: String,
    /// US phonetic transcription.
    pub phonetic_us: String,
    /// Part of speech.
    pub pos: String,
}

/// Single day bucket in the study activity heatmap.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct HeatmapDay {
    /// ISO date string (YYYY-MM-DD).
    pub date: String,
    /// Column label representing week index.
    pub week: String,
    /// Row label representing weekday (Mon..Sun).
    pub weekday: String,
    /// Total practice actions on this day.
    pub count: u32,
    /// Number of review actions on this day.
    pub review_count: u32,
    /// Distinct words passed cleanly on this day.
    pub mastered_count: u32,
    /// Mean accuracy percentage on this day.
    pub accuracy: f64,
}

/// Point in the recent WPM and accuracy trend chart.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct WpmPoint {
    /// Sequential point index (1-based).
    pub index: u32,
    /// Compact label for the point.
    pub label: String,
    /// Typing speed in WPM.
    pub wpm: f64,
    /// Accuracy percentage (0..=100).
    pub accuracy: f64,
    /// Review timestamp in Unix milliseconds.
    pub reviewed_at: i64,
}

/// Mastery breakdown counts for one deck.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct DeckProgressBar {
    /// Deck identifier.
    pub deck_id: String,
    /// Deck display name.
    pub deck_name: String,
    /// Unseen word count.
    pub new_count: u32,
    /// Learning and relearning word count.
    pub learning_count: u32,
    /// Mastered word count.
    pub mastered_count: u32,
}

/// Aggregated latency and error telemetry for one keyboard key.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct KeyStatSummary {
    /// Lowercase expected letter key.
    pub key: String,
    /// Average inter-key latency in milliseconds.
    pub avg_latency_ms: f64,
    /// Error rate percentage (0..=100).
    pub error_rate: f64,
    /// Total recorded presses for this key.
    pub total_count: u32,
    /// Total mistaken presses for this key.
    pub error_count: u32,
    /// Most frequently mistyped character when this key is expected.
    pub common_mistake: Option<String>,
}

/// Weak two-letter bigram identified from typing mistakes and slow transitions.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct BigramWeakness {
    /// Two-letter sequence (e.g. "ie", "th").
    pub bigram: String,
    /// Number of errors involving this bigram.
    pub error_count: u32,
    /// Average transition latency in milliseconds.
    pub avg_latency_ms: f64,
    /// Up to three sample words containing this bigram.
    pub sample_words: Vec<String>,
}

/// Complete statistics snapshot backing the analytics and weakness views.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct StatsDashboard {
    /// Consecutive days with at least one completed review.
    pub streak_days: u32,
    /// Total lifetime reviews.
    pub total_reviews: u32,
    /// Words completed today.
    pub today_completed: u32,
    /// Daily target word count.
    pub daily_goal: u32,
    /// All-time best combo.
    pub best_combo: u32,
    /// Overall recent average WPM.
    pub avg_wpm: f64,
    /// Overall recent average accuracy percentage.
    pub avg_accuracy: f64,
    /// Daily study heatmap cells.
    pub heatmap: Vec<HeatmapDay>,
    /// Recent WPM and accuracy history (up to 30 reviews).
    pub wpm_trend: Vec<WpmPoint>,
    /// Per-deck mastery distribution.
    pub deck_progress: Vec<DeckProgressBar>,
    /// Per-key speed and accuracy telemetry.
    pub key_stats: Vec<KeyStatSummary>,
    /// Top weak letter bigrams.
    pub weak_bigrams: Vec<BigramWeakness>,
}

/// Local offline pronunciation audio cache status.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct AudioCacheStatus {
    /// Directory storing cached audio files.
    pub cache_dir: String,
    /// Number of cached audio files.
    pub file_count: u32,
    /// Total size of cached audio files in bytes.
    pub total_bytes: u64,
}

/// Result of capturing a word from the system clipboard into the personal wordbook.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ClipboardCaptureResult {
    /// Word identifier in the personal wordbook.
    pub word_id: String,
    /// Target deck identifier (personal).
    pub deck_id: String,
    /// Normalized word spelling.
    pub spelling: String,
    /// Resolved Chinese meaning.
    pub meaning_zh: String,
    /// Resolved English meaning.
    pub meaning_en: String,
    /// Resolved US phonetic.
    pub phonetic_us: String,
    /// Whether the word matched an existing or built-in dictionary entry.
    pub matched_builtin: bool,
    /// Whether the word was already present in the personal wordbook.
    pub already_existed: bool,
}

/// Editable fields for updating an existing word entry.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct WordEditInput {
    /// Identifier of the word to update.
    pub word_id: String,
    /// Updated English spelling.
    pub spelling: String,
    /// Updated Chinese definition.
    pub meaning_zh: String,
    /// Optional updated English definition.
    pub meaning_en: Option<String>,
    /// Updated US phonetic.
    pub phonetic_us: String,
    /// Updated part of speech.
    pub pos: String,
    /// Updated English example sentence.
    pub example_en: String,
    /// Updated Chinese example translation.
    pub example_zh: String,
}

/// Chronological vocabulary notebook entry combining saved favorites and missed words.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct WordbookEntry {
    /// Representative word identifier for jumping to practice or toggling bookmark.
    pub word_id: String,
    /// Parent deck identifier.
    pub deck_id: String,
    /// Parent deck display name.
    pub deck_name: String,
    /// Normalized English word spelling.
    pub spelling: String,
    /// American English IPA phonetic transcription.
    pub phonetic_us: String,
    /// British English IPA phonetic transcription.
    pub phonetic_uk: String,
    /// Concise Chinese definition.
    pub meaning_zh: String,
    /// Concise English definition.
    pub meaning_en: String,
    /// Part of speech abbreviation.
    pub pos: String,
    /// English example sentence.
    pub example_en: String,
    /// Chinese example translation.
    pub example_zh: String,
    /// Remote US pronunciation audio URL.
    pub audio_us_url: String,
    /// Remote UK pronunciation audio URL.
    pub audio_uk_url: String,
    /// Whether the word is bookmarked or captured in the personal wordbook.
    pub is_favorite: bool,
    /// Whether the word has recorded mistakes, hints, or low FSRS ratings.
    pub is_mistake: bool,
    /// Total mistaken keystrokes recorded across reviews.
    pub mistake_count: u32,
    /// Total hint requests recorded across reviews.
    pub hint_count: u32,
    /// Total FSRS lapses recorded.
    pub lapses: u32,
    /// Current FSRS state (new, learning, review, relearning).
    pub fsrs_state: String,
    /// Effective chronological timestamp in Unix milliseconds.
    pub recorded_at: i64,
    /// Local calendar date string (YYYY-MM-DD) for timeline grouping.
    pub date_key: String,
    /// Local clock timestamp string (HH:MM).
    pub time_label: String,
}

/// External database update notice (e.g. written by voca-mcp) for live desktop refresh.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, JsObject)]
pub struct ExternalSyncNotice {
    /// SQLite PRAGMA data_version observed on this connection.
    pub data_version: i64,
    /// Unix millisecond timestamp of the latest external event (0 if none).
    pub event_at: i64,
    /// Event kind: "import", "wordbook", "practice_target", or "".
    pub kind: String,
    /// Affected deck identifier.
    pub deck_id: String,
    /// Affected deck display name.
    pub deck_name: String,
    /// Requested practice mode (empty if unchanged).
    pub mode: String,
    /// Number of imported or added words.
    pub word_count: u32,
    /// Whether the desktop client should switch active practice target immediately.
    pub activate: bool,
}
