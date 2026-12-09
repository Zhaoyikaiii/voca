//! Voca native Rust core: SQLite WAL persistence, FSRS-5 scheduling,
//! multi-format deck import/export, weakness analytics, and offline audio cache.

mod db;
mod decks;
mod fsrs;
mod importer;
pub mod mcp;
mod models;

use std::path::PathBuf;
use std::sync::Mutex;

use nsh_core::prelude::*;

use crate::db::{extract_clipboard_word, VocabDb};
pub use crate::models::{
    AudioCacheStatus, BigramWeakness, ClipboardCaptureResult, DeckInfo, DeckProgressBar,
    ExportPayload, ExternalSyncNotice, HeatmapDay, ImportOutcome, KeyEventInput, KeyStatSummary,
    ReviewInput, ReviewOutcome, SessionState, StatsDashboard, WordCard, WordEditInput,
    WordSearchHit, WordbookEntry, WpmPoint,
};

/// Registers Voca's native Rust engine and helper utilities for TSX.
#[native_module("voca-native")]
fn native(registry: &mut Registry) {
    registry.module::<VocabUtils>().class::<VocabEngine>();
}

/// Pure Rust helpers for vocabulary text, cloze masking, and combo pitch curves.
#[module]
pub struct VocabUtils;

#[module]
impl VocabUtils {
    /// Extracts a single normalized English word from clipboard text, if present.
    pub fn extract_word(raw_text: String) -> Option<String> {
        extract_clipboard_word(&raw_text)
    }

    /// Replaces occurrences of `target` inside `sentence` with blank slots for cloze mode.
    pub fn mask_cloze(sentence: String, target: String) -> String {
        let trimmed = target.trim();
        if trimmed.is_empty() {
            return sentence;
        }
        let blank = "_".repeat(trimmed.len().max(4));
        let lower_sentence = sentence.to_ascii_lowercase();
        let lower_target = trimmed.to_ascii_lowercase();
        let mut masked = String::with_capacity(sentence.len() + 8);
        let mut cursor = 0usize;
        let mut matched = false;
        while let Some(rel) = lower_sentence[cursor..].find(&lower_target) {
            let start = cursor + rel;
            let end = start + lower_target.len();
            masked.push_str(&sentence[cursor..start]);
            masked.push_str(&blank);
            cursor = end;
            matched = true;
        }
        if !matched {
            return sentence;
        }
        masked.push_str(&sentence[cursor..]);
        masked
    }

    /// Computes the pentatonic pitch playback rate for a given combo count.
    pub fn combo_pitch_rate(combo: u32) -> f64 {
        const STEPS: [f64; 8] = [1.0, 1.059, 1.122, 1.189, 1.26, 1.335, 1.414, 1.498];
        if combo == 0 {
            return 1.0;
        }
        let idx = ((combo - 1) as usize) % STEPS.len();
        STEPS[idx]
    }
}

/// Stateful SQLite + FSRS vocabulary engine owned by Rust.
#[class]
pub struct VocabEngine {
    db: Mutex<VocabDb>,
}

#[class]
impl VocabEngine {
    /// Opens the SQLite vocabulary store at `db_path`, falling back to in-memory when omitted.
    pub fn new(db_path: Option<String>) -> Result<Self, String> {
        let resolved: Option<PathBuf> = match db_path {
            Some(raw) if !raw.trim().is_empty() && raw.trim() != ":memory:" => {
                Some(PathBuf::from(raw.trim()))
            }
            _ => None,
        };
        let store = VocabDb::open(resolved.as_deref())?;
        Ok(Self {
            db: Mutex::new(store),
        })
    }

    /// Returns the persisted session state, daily counters, and due review counts.
    pub fn get_session_state(&self) -> Result<SessionState, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.get_session_state()
    }

    /// Persists the current active deck, mode, word cursor, and combo for restart restoration.
    pub fn save_session_cursor(
        &self,
        deck_id: String,
        mode: String,
        current_word_id: Option<String>,
        combo: u32,
    ) -> Result<(), String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.save_session_cursor(&deck_id, &mode, current_word_id.as_deref(), combo)
    }

    /// Updates the configured daily target word count.
    pub fn set_daily_goal(&self, daily_goal: u32) -> Result<u32, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.set_daily_goal(daily_goal)
    }

    /// Lists all decks with word counts, mastery breakdown, and due card counts.
    pub fn list_decks(&self) -> Result<Vec<DeckInfo>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.list_decks()
    }

    /// Fetches a single word card by identifier.
    pub fn get_word(&self, word_id: String) -> Result<Option<WordCard>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.get_word(&word_id)
    }

    /// Builds the ordered practice queue for the given deck and mode.
    pub fn get_practice_queue(
        &self,
        deck_id: String,
        mode: String,
        limit: u32,
    ) -> Result<Vec<WordCard>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.get_practice_queue(&deck_id, &mode, limit)
    }

    /// Records a completed or skipped word review, updates FSRS scheduling, and persists keystroke telemetry.
    pub fn record_review(&self, input: ReviewInput) -> Result<ReviewOutcome, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.record_review(&input)
    }

    /// Overrides the FSRS rating (1..=4) of the immediately preceding review.
    pub fn override_last_review(
        &self,
        word_id: String,
        rating_code: u32,
    ) -> Result<ReviewOutcome, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.override_last_review(&word_id, rating_code)
    }

    /// Toggles bookmark status on a word and synchronizes it with the personal wordbook.
    pub fn toggle_favorite(&self, word_id: String) -> Result<bool, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.toggle_favorite(&word_id)
    }

    /// Updates a word's spelling, meaning, phonetic, POS, and example sentences.
    pub fn update_word(&self, edit: WordEditInput) -> Result<WordCard, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.update_word(&edit)
    }

    /// Captures a word from clipboard text into the personal wordbook with built-in definition lookup.
    pub fn capture_clipboard_word(&self, raw_text: String) -> Result<ClipboardCaptureResult, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.capture_clipboard_word(&raw_text)
    }

    /// Searches words across all decks by spelling or Chinese meaning.
    pub fn search_words(&self, query: String, limit: u32) -> Result<Vec<WordSearchHit>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.search_words(&query, limit)
    }

    /// Lists chronological wordbook entries (favorites and/or mistakes) with optional search and sort order.
    pub fn list_wordbook(
        &self,
        filter: String,
        sort_order: String,
        query: String,
        limit: u32,
    ) -> Result<Vec<WordbookEntry>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.list_wordbook(&filter, &sort_order, &query, limit)
    }

    /// Returns SQLite data_version and the latest external sync notice (e.g. from voca-mcp).
    pub fn get_external_sync_notice(&self) -> Result<ExternalSyncNotice, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.get_external_sync_notice()
    }

    /// Imports a deck from JSON, CSV, or Markdown text.
    pub fn import_text_deck(
        &self,
        deck_name: String,
        format: String,
        raw_content: String,
    ) -> Result<ImportOutcome, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.import_text_deck(&deck_name, &format, &raw_content)
    }

    /// Imports a deck from an Anki .apkg archive payload.
    pub fn import_apkg_deck(&self, deck_name: String, bytes: Vec<u8>) -> Result<ImportOutcome, String> {
        let mut guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.import_apkg_deck(&deck_name, &bytes)
    }

    /// Exports a deck and its learning progress to JSON or CSV.
    pub fn export_deck(&self, deck_id: String, format: String) -> Result<ExportPayload, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.export_deck(&deck_id, &format)
    }

    /// Aggregates study streaks, heatmap cells, WPM trend, deck mastery, and key/bigram weakness analytics.
    pub fn get_stats_dashboard(&self) -> Result<StatsDashboard, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.get_stats_dashboard()
    }

    /// Generates a targeted 20-word practice drill focused on the user's slowest and most error-prone keys.
    pub fn generate_weakness_drill(&self, count: u32) -> Result<Vec<WordCard>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.generate_weakness_drill(count.clamp(1, 50) as usize)
    }

    /// Returns a `file://` URL if pronunciation audio for `(accent, word)` is cached offline.
    pub fn get_cached_audio(&self, accent: String, word: String) -> Result<Option<String>, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        Ok(guard.get_cached_audio_url(&accent, &word))
    }

    /// Saves downloaded pronunciation bytes into the offline cache with LRU size enforcement.
    pub fn save_cached_audio(
        &self,
        accent: String,
        word: String,
        bytes: Vec<u8>,
        max_cache_mb: u32,
    ) -> Result<String, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.save_cached_audio(&accent, &word, &bytes, max_cache_mb)
    }

    /// Returns local pronunciation cache file count and byte size.
    pub fn audio_cache_status(&self) -> Result<AudioCacheStatus, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        Ok(guard.audio_cache_status())
    }

    /// Clears all cached pronunciation audio files.
    pub fn clear_audio_cache(&self) -> Result<AudioCacheStatus, String> {
        let guard = self.db.lock().map_err(|_| "Database lock poisoned".to_owned())?;
        guard.clear_audio_cache()
    }
}

#[cfg(test)]
mod tests {
    use super::VocabUtils;

    #[test]
    fn mask_cloze_replaces_all_case_insensitive_occurrences() {
        let masked = VocabUtils::mask_cloze(
            "Algorithm design matters when an algorithm scales.".to_owned(),
            "algorithm".to_owned(),
        );
        assert_eq!(masked, "_________ design matters when an _________ scales.");
        assert!(!masked.to_ascii_lowercase().contains("algorithm"));
    }
}
