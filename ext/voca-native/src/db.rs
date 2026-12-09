use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{Datelike, Duration, Local, TimeZone};
use rusqlite::{params, Connection, OptionalExtension};

use crate::decks::{audio_url, lookup_builtin_word, BUILTIN_DECKS};
use crate::fsrs::{infer_rating, schedule_card, FsrsCard, Rating};
use crate::importer::{
    export_words_csv, export_words_json, parse_apkg_bytes, parse_csv_words, parse_json_words,
    parse_markdown_words, ImportedWord,
};
use crate::models::{
    AudioCacheStatus, BigramWeakness, ClipboardCaptureResult, DeckInfo, DeckProgressBar,
    ExportPayload, ExternalSyncNotice, HeatmapDay, ImportOutcome, KeyStatSummary, ReviewInput,
    ReviewOutcome, SessionState, StatsDashboard, WordCard, WordEditInput, WordSearchHit,
    WordbookEntry, WpmPoint,
};

const MS_PER_DAY: i64 = 86_400_000;
const DEFAULT_DECK_ID: &str = "cet4";
const DEFAULT_MODE: &str = "dictation";
const DEFAULT_DAILY_GOAL: u32 = 20;
const WORD_CARD_COLUMNS: &str =
    "w.id, w.deck_id, w.spelling, w.phonetic_us, w.phonetic_uk, w.meaning_zh, w.meaning_en,
     w.pos, w.example_en, w.example_zh, w.audio_us_url, w.audio_uk_url, w.is_favorite,
     c.state, c.reps, c.lapses, c.due_at, c.stability, c.difficulty";

pub fn now_unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|dur| dur.as_millis() as i64)
        .unwrap_or(0)
}

fn local_date_key(timestamp_ms: i64) -> String {
    Local
        .timestamp_millis_opt(timestamp_ms)
        .single()
        .map(|dt| dt.format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| Local::now().format("%Y-%m-%d").to_string())
}

fn local_time_label(timestamp_ms: i64) -> String {
    Local
        .timestamp_millis_opt(timestamp_ms)
        .single()
        .map(|dt| dt.format("%H:%M").to_string())
        .unwrap_or_default()
}

fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '-' || ch == '_' || ch == ' ') && !out.ends_with('_') {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_owned();
    if trimmed.is_empty() {
        format!("deck_{}", now_unix_ms())
    } else {
        trimmed
    }
}

pub fn extract_clipboard_word(raw: &str) -> Option<String> {
    for token in raw.split_whitespace() {
        let candidate = token
            .trim_matches(|ch: char| !ch.is_ascii_alphabetic() && ch != '-' && ch != '\'')
            .to_ascii_lowercase();
        if candidate.len() >= 2
            && candidate.len() <= 36
            && candidate.chars().all(|ch| ch.is_ascii_alphabetic() || ch == '-' || ch == '\'')
            && candidate.chars().any(|ch| ch.is_ascii_alphabetic())
        {
            return Some(candidate);
        }
    }
    None
}

pub struct VocabDb {
    conn: Connection,
    db_path: String,
    db_dir: Option<PathBuf>,
}

impl VocabDb {
    pub fn open(path: Option<&Path>) -> Result<Self, String> {
        let (conn, db_path, db_dir) = if let Some(target) = path {
            if let Some(parent) = target.parent() {
                if !parent.as_os_str().is_empty() {
                    std::fs::create_dir_all(parent)
                        .map_err(|err| format!("Failed to create database directory: {err}"))?;
                }
            }
            let conn = Connection::open(target)
                .map_err(|err| format!("Failed to open SQLite database {}: {err}", target.display()))?;
            conn.pragma_update(None, "journal_mode", "WAL")
                .map_err(|err| format!("Failed to enable WAL mode: {err}"))?;
            let dir = target.parent().map(Path::to_path_buf);
            (conn, target.display().to_string(), dir)
        } else {
            let conn = Connection::open_in_memory()
                .map_err(|err| format!("Failed to open in-memory SQLite database: {err}"))?;
            (conn, ":memory:".to_owned(), None)
        };

        conn.busy_timeout(std::time::Duration::from_millis(5000))
            .map_err(|err| format!("Failed to configure SQLite busy timeout: {err}"))?;
        conn.pragma_update(None, "foreign_keys", "ON")
            .map_err(|err| format!("Failed to enable foreign keys: {err}"))?;

        let mut instance = Self {
            conn,
            db_path,
            db_dir,
        };
        instance.migrate()?;
        instance.seed_builtin_decks()?;
        Ok(instance)
    }

    fn table_has_column(&self, table: &str, column: &str) -> Result<bool, String> {
        let pragma = format!("PRAGMA table_info({table})");
        let mut stmt = self
            .conn
            .prepare(&pragma)
            .map_err(|err| format!("Failed to inspect table {table}: {err}"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|err| format!("Failed to read table_info for {table}: {err}"))?;
        for row in rows {
            if let Ok(name) = row {
                if name.eq_ignore_ascii_case(column) {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }

    fn migrate(&self) -> Result<(), String> {
        self.conn
            .execute_batch(
                "
                CREATE TABLE IF NOT EXISTS decks (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'builtin',
                    language TEXT NOT NULL DEFAULT 'en',
                    word_count INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS words (
                    id TEXT PRIMARY KEY,
                    deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
                    spelling TEXT NOT NULL,
                    phonetic_us TEXT NOT NULL DEFAULT '',
                    phonetic_uk TEXT NOT NULL DEFAULT '',
                    meaning_zh TEXT NOT NULL DEFAULT '',
                    meaning_en TEXT NOT NULL DEFAULT '',
                    pos TEXT NOT NULL DEFAULT '',
                    example_en TEXT NOT NULL DEFAULT '',
                    example_zh TEXT NOT NULL DEFAULT '',
                    audio_us_url TEXT NOT NULL DEFAULT '',
                    audio_uk_url TEXT NOT NULL DEFAULT '',
                    is_favorite INTEGER NOT NULL DEFAULT 0,
                    favorited_at INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(deck_id, spelling)
                );

                CREATE TABLE IF NOT EXISTS fsrs_cards (
                    word_id TEXT PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
                    state TEXT NOT NULL DEFAULT 'new',
                    stability REAL NOT NULL DEFAULT 0.0,
                    difficulty REAL NOT NULL DEFAULT 0.0,
                    elapsed_days REAL NOT NULL DEFAULT 0.0,
                    scheduled_days REAL NOT NULL DEFAULT 0.0,
                    reps INTEGER NOT NULL DEFAULT 0,
                    lapses INTEGER NOT NULL DEFAULT 0,
                    due_at INTEGER NOT NULL DEFAULT 0,
                    last_review_at INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS review_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    word_id TEXT NOT NULL REFERENCES words(id) ON DELETE CASCADE,
                    mode TEXT NOT NULL,
                    rating INTEGER NOT NULL,
                    wpm REAL NOT NULL,
                    accuracy REAL NOT NULL,
                    mistake_count INTEGER NOT NULL,
                    hint_used INTEGER NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    combo_at_end INTEGER NOT NULL,
                    reviewed_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS key_stats (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    word_id TEXT,
                    expected_char TEXT NOT NULL,
                    actual_char TEXT NOT NULL,
                    latency_ms INTEGER NOT NULL,
                    is_correct INTEGER NOT NULL,
                    recorded_at INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_state (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_words_deck ON words(deck_id);
                CREATE INDEX IF NOT EXISTS idx_fsrs_due ON fsrs_cards(due_at);
                CREATE INDEX IF NOT EXISTS idx_review_logs_time ON review_logs(reviewed_at);
                CREATE INDEX IF NOT EXISTS idx_key_stats_expected ON key_stats(expected_char);
                ",
            )
            .map_err(|err| format!("Failed to run database migrations: {err}"))?;
        if !self.table_has_column("words", "meaning_en")? {
            self.conn
                .execute(
                    "ALTER TABLE words ADD COLUMN meaning_en TEXT NOT NULL DEFAULT ''",
                    [],
                )
                .map_err(|err| format!("Failed to add meaning_en column: {err}"))?;
        }
        if !self.table_has_column("words", "favorited_at")? {
            self.conn
                .execute(
                    "ALTER TABLE words ADD COLUMN favorited_at INTEGER NOT NULL DEFAULT 0",
                    [],
                )
                .map_err(|err| format!("Failed to add favorited_at column: {err}"))?;
        }
        Ok(())
    }

    fn seed_builtin_decks(&mut self) -> Result<(), String> {
        let now = now_unix_ms();
        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin seed transaction: {err}"))?;

        for deck in BUILTIN_DECKS {
            tx.execute(
                "INSERT OR IGNORE INTO decks (id, name, source, language, word_count, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![deck.id, deck.name, deck.source, deck.language, deck.words.len() as i64, now],
            )
            .map_err(|err| format!("Failed to seed deck {}: {err}", deck.id))?;

            for seed in deck.words {
                let word_id = format!("{}:{}", deck.id, seed.spelling.to_ascii_lowercase());
                let us_url = audio_url(seed.spelling, "us");
                let uk_url = audio_url(seed.spelling, "uk");
                tx.execute(
                    "INSERT OR IGNORE INTO words (
                        id, deck_id, spelling, phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos,
                        example_en, example_zh, audio_us_url, audio_uk_url
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![
                        word_id,
                        deck.id,
                        seed.spelling.to_ascii_lowercase(),
                        seed.phonetic_us,
                        seed.phonetic_uk,
                        seed.meaning_zh,
                        seed.meaning_en,
                        seed.pos,
                        seed.example_en,
                        seed.example_zh,
                        us_url,
                        uk_url
                    ],
                )
                .map_err(|err| format!("Failed to seed word {}: {err}", seed.spelling))?;

                tx.execute(
                    "UPDATE words SET meaning_en = ?2 WHERE id = ?1 AND trim(meaning_en) = ''",
                    params![word_id, seed.meaning_en],
                )
                .map_err(|err| format!("Failed to backfill meaning_en for {}: {err}", seed.spelling))?;

                tx.execute(
                    "INSERT OR IGNORE INTO fsrs_cards (word_id) VALUES (?1)",
                    params![word_id],
                )
                .map_err(|err| format!("Failed to seed fsrs card {}: {err}", word_id))?;
            }

            tx.execute(
                "UPDATE decks SET word_count = (SELECT COUNT(*) FROM words WHERE deck_id = ?1) WHERE id = ?1",
                params![deck.id],
            )
            .map_err(|err| format!("Failed to refresh word count: {err}"))?;
        }

        tx.execute(
            "INSERT OR IGNORE INTO app_state (key, value) VALUES ('active_deck_id', ?1)",
            params![DEFAULT_DECK_ID],
        )
        .map_err(|err| format!("Failed to init active_deck_id: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO app_state (key, value) VALUES ('active_mode', ?1)",
            params![DEFAULT_MODE],
        )
        .map_err(|err| format!("Failed to init active_mode: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO app_state (key, value) VALUES ('daily_goal', ?1)",
            params![DEFAULT_DAILY_GOAL.to_string()],
        )
        .map_err(|err| format!("Failed to init daily_goal: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO app_state (key, value) VALUES ('combo', '0')",
            [],
        )
        .map_err(|err| format!("Failed to init combo: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO app_state (key, value) VALUES ('best_combo', '0')",
            [],
        )
        .map_err(|err| format!("Failed to init best_combo: {err}"))?;

        tx.commit()
            .map_err(|err| format!("Failed to commit seed transaction: {err}"))?;
        Ok(())
    }

    fn get_state(&self, key: &str) -> Result<Option<String>, String> {
        self.conn
            .query_row(
                "SELECT value FROM app_state WHERE key = ?1",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|err| format!("Failed to read state {key}: {err}"))
    }

    fn set_state(&self, key: &str, value: &str) -> Result<(), String> {
        self.conn
            .execute(
                "INSERT INTO app_state (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|err| format!("Failed to save state {key}: {err}"))?;
        Ok(())
    }

    fn avg_wpm_last_7_days(&self, now_ms: i64) -> Result<f64, String> {
        let cutoff = now_ms - 7 * MS_PER_DAY;
        let avg: Option<f64> = self
            .conn
            .query_row(
                "SELECT AVG(wpm) FROM review_logs WHERE reviewed_at >= ?1 AND wpm > 0",
                params![cutoff],
                |row| row.get(0),
            )
            .map_err(|err| format!("Failed to calculate average WPM: {err}"))?;
        Ok(avg.unwrap_or(0.0))
    }

    fn today_completed_count(&self, now_ms: i64) -> Result<u32, String> {
        let today_key = local_date_key(now_ms);
        let mut stmt = self
            .conn
            .prepare("SELECT reviewed_at FROM review_logs WHERE reviewed_at >= ?1")
            .map_err(|err| format!("Failed to query today logs: {err}"))?;
        let timestamps = stmt
            .query_map(params![now_ms - 2 * MS_PER_DAY], |row| row.get::<_, i64>(0))
            .map_err(|err| format!("Failed to read today logs: {err}"))?;
        let mut count = 0u32;
        for ts in timestamps {
            if let Ok(val) = ts {
                if local_date_key(val) == today_key {
                    count += 1;
                }
            }
        }
        Ok(count)
    }

    fn streak_days(&self, now_ms: i64) -> Result<u32, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT reviewed_at FROM review_logs ORDER BY reviewed_at DESC")
            .map_err(|err| format!("Failed to query streak logs: {err}"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, i64>(0))
            .map_err(|err| format!("Failed to read streak logs: {err}"))?;
        let mut active_dates = HashSet::new();
        for row in rows {
            if let Ok(ts) = row {
                active_dates.insert(local_date_key(ts));
            }
        }
        if active_dates.is_empty() {
            return Ok(0);
        }
        let mut cursor = Local
            .timestamp_millis_opt(now_ms)
            .single()
            .unwrap_or_else(Local::now)
            .date_naive();
        let today_str = cursor.format("%Y-%m-%d").to_string();
        if !active_dates.contains(&today_str) {
            cursor -= Duration::days(1);
        }
        let mut streak = 0u32;
        loop {
            let key = cursor.format("%Y-%m-%d").to_string();
            if active_dates.contains(&key) {
                streak += 1;
                cursor -= Duration::days(1);
            } else {
                break;
            }
        }
        Ok(streak)
    }

    fn count_due_in_deck(&self, deck_id: &str, now_ms: i64) -> Result<u32, String> {
        let count: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM words w
                 JOIN fsrs_cards c ON c.word_id = w.id
                 WHERE w.deck_id = ?1 AND c.state != 'new' AND c.due_at <= ?2",
                params![deck_id, now_ms],
                |row| row.get(0),
            )
            .map_err(|err| format!("Failed to count due cards: {err}"))?;
        Ok(count as u32)
    }

    fn count_total_due(&self, now_ms: i64) -> Result<u32, String> {
        let count: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM fsrs_cards WHERE state != 'new' AND due_at <= ?1",
                params![now_ms],
                |row| row.get(0),
            )
            .map_err(|err| format!("Failed to count total due cards: {err}"))?;
        Ok(count as u32)
    }

    pub fn get_session_state(&self) -> Result<SessionState, String> {
        let now = now_unix_ms();
        let active_deck_id = self
            .get_state("active_deck_id")?
            .unwrap_or_else(|| DEFAULT_DECK_ID.to_owned());
        let active_mode = self
            .get_state("active_mode")?
            .unwrap_or_else(|| DEFAULT_MODE.to_owned());
        let current_word_id = self.get_state("current_word_id")?.filter(|val| !val.is_empty());
        let daily_goal = self
            .get_state("daily_goal")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(DEFAULT_DAILY_GOAL);
        let combo = self
            .get_state("combo")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(0);
        let best_combo = self
            .get_state("best_combo")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(0);
        let total_reviews: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM review_logs", [], |row| row.get(0))
            .map_err(|err| format!("Failed to count reviews: {err}"))?;

        Ok(SessionState {
            due_count: self.count_due_in_deck(&active_deck_id, now)?,
            total_due_count: self.count_total_due(now)?,
            active_deck_id,
            active_mode,
            current_word_id,
            daily_goal,
            today_completed: self.today_completed_count(now)?,
            combo,
            best_combo,
            streak_days: self.streak_days(now)?,
            avg_wpm_7d: self.avg_wpm_last_7_days(now)?,
            total_reviews: total_reviews as u32,
            db_path: self.db_path.clone(),
        })
    }

    pub fn save_session_cursor(
        &self,
        deck_id: &str,
        mode: &str,
        current_word_id: Option<&str>,
        combo: u32,
    ) -> Result<(), String> {
        self.set_state("active_deck_id", deck_id)?;
        self.set_state("active_mode", mode)?;
        self.set_state("current_word_id", current_word_id.unwrap_or(""))?;
        self.set_state("combo", &combo.to_string())?;
        let best = self
            .get_state("best_combo")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(0);
        if combo > best {
            self.set_state("best_combo", &combo.to_string())?;
        }
        Ok(())
    }

    pub fn set_daily_goal(&self, daily_goal: u32) -> Result<u32, String> {
        let clamped = daily_goal.clamp(5, 300);
        self.set_state("daily_goal", &clamped.to_string())?;
        Ok(clamped)
    }

    pub fn list_decks(&self) -> Result<Vec<DeckInfo>, String> {
        let now = now_unix_ms();
        let mut stmt = self
            .conn
            .prepare(
                "SELECT d.id, d.name, d.source, d.language, d.created_at,
                        COUNT(w.id) AS total_words,
                        SUM(CASE WHEN c.state = 'review' AND c.stability >= 3.0 THEN 1 ELSE 0 END) AS mastered,
                        SUM(CASE WHEN c.state IN ('learning', 'relearning') OR (c.state = 'review' AND c.stability < 3.0) THEN 1 ELSE 0 END) AS learning,
                        SUM(CASE WHEN c.state = 'new' THEN 1 ELSE 0 END) AS unseen,
                        SUM(CASE WHEN c.state != 'new' AND c.due_at <= ?1 THEN 1 ELSE 0 END) AS due_cnt
                 FROM decks d
                 LEFT JOIN words w ON w.deck_id = d.id
                 LEFT JOIN fsrs_cards c ON c.word_id = w.id
                 GROUP BY d.id
                 ORDER BY CASE WHEN d.id = 'cet4' THEN 0 WHEN d.id = 'personal' THEN 99 ELSE 1 END, d.created_at ASC",
            )
            .map_err(|err| format!("Failed to list decks: {err}"))?;

        let rows = stmt
            .query_map(params![now], |row| {
                Ok(DeckInfo {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    source: row.get(2)?,
                    language: row.get(3)?,
                    created_at: row.get(4)?,
                    word_count: row.get::<_, i64>(5)? as u32,
                    mastered_count: row.get::<_, Option<i64>>(6)?.unwrap_or(0) as u32,
                    learning_count: row.get::<_, Option<i64>>(7)?.unwrap_or(0) as u32,
                    new_count: row.get::<_, Option<i64>>(8)?.unwrap_or(0) as u32,
                    due_count: row.get::<_, Option<i64>>(9)?.unwrap_or(0) as u32,
                })
            })
            .map_err(|err| format!("Failed to map decks: {err}"))?;

        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|err| format!("Failed to read deck row: {err}"))?);
        }
        Ok(result)
    }

    fn map_word_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<WordCard> {
        Ok(WordCard {
            id: row.get(0)?,
            deck_id: row.get(1)?,
            spelling: row.get(2)?,
            phonetic_us: row.get(3)?,
            phonetic_uk: row.get(4)?,
            meaning_zh: row.get(5)?,
            meaning_en: row.get(6)?,
            pos: row.get(7)?,
            example_en: row.get(8)?,
            example_zh: row.get(9)?,
            audio_us_url: row.get(10)?,
            audio_uk_url: row.get(11)?,
            is_favorite: row.get::<_, i64>(12)? != 0,
            fsrs_state: row.get(13)?,
            reps: row.get::<_, i64>(14)? as u32,
            lapses: row.get::<_, i64>(15)? as u32,
            due_at: row.get(16)?,
            stability: row.get(17)?,
            difficulty: row.get(18)?,
        })
    }

    pub fn get_word(&self, word_id: &str) -> Result<Option<WordCard>, String> {
        let sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             WHERE w.id = ?1"
        );
        self.conn
            .query_row(
                &sql,
                params![word_id],
                Self::map_word_row,
            )
            .optional()
            .map_err(|err| format!("Failed to load word {word_id}: {err}"))
    }

    pub fn get_practice_queue(&self, deck_id: &str, mode: &str, limit: u32) -> Result<Vec<WordCard>, String> {
        let cap = limit.clamp(1, 200) as usize;
        if mode == "weakness" {
            return self.generate_weakness_drill(cap.min(20));
        }
        if mode == "mistake" {
            return self.get_mistake_queue(deck_id, cap);
        }
        if mode == "ahead" {
            return self.get_review_ahead_queue(deck_id, cap);
        }

        let now = now_unix_ms();
        let saved_word_id = self.get_state("current_word_id")?.filter(|val| !val.is_empty());

        let mut due_cards = Vec::new();
        {
            let sql = format!(
                "SELECT {WORD_CARD_COLUMNS}
                 FROM words w
                 JOIN fsrs_cards c ON c.word_id = w.id
                 WHERE w.deck_id = ?1 AND c.state != 'new' AND c.due_at <= ?2
                 ORDER BY c.due_at ASC, c.last_review_at ASC, w.rowid ASC"
            );
            let mut stmt = self
                .conn
                .prepare(&sql)
                .map_err(|err| format!("Failed to query due queue: {err}"))?;
            let rows = stmt
                .query_map(params![deck_id, now], Self::map_word_row)
                .map_err(|err| format!("Failed to read due queue: {err}"))?;
            for row in rows {
                due_cards.push(row.map_err(|err| format!("Failed to decode due card: {err}"))?);
            }
        }

        let mut new_cards = Vec::new();
        {
            let sql = format!(
                "SELECT {WORD_CARD_COLUMNS}
                 FROM words w
                 JOIN fsrs_cards c ON c.word_id = w.id
                 WHERE w.deck_id = ?1 AND c.state = 'new'
                 ORDER BY w.rowid ASC"
            );
            let mut stmt = self
                .conn
                .prepare(&sql)
                .map_err(|err| format!("Failed to query new queue: {err}"))?;
            let rows = stmt
                .query_map(params![deck_id], Self::map_word_row)
                .map_err(|err| format!("Failed to read new queue: {err}"))?;
            for row in rows {
                new_cards.push(row.map_err(|err| format!("Failed to decode new card: {err}"))?);
            }
        }

        let mut combined = Vec::new();
        let mut seen = HashSet::new();
        let mut due_iter = due_cards.into_iter();
        let mut new_iter = new_cards.into_iter();
        let mut turn = 0usize;
        while combined.len() < cap {
            let next_card = if turn % 3 == 2 {
                new_iter.next().or_else(|| due_iter.next())
            } else {
                due_iter.next().or_else(|| new_iter.next())
            };
            let Some(card) = next_card else {
                break;
            };
            if seen.insert(card.id.clone()) {
                combined.push(card);
                turn += 1;
            }
        }

        // Only restore the saved cursor if that word is still genuinely due or new.
        // Never force an already-mastered future card back to the head of the queue.
        if let Some(target_id) = saved_word_id {
            if let Some(pos) = combined.iter().position(|card| card.id == target_id) {
                let saved_card = combined.remove(pos);
                combined.insert(0, saved_card);
            }
        }

        Ok(combined)
    }

    fn get_review_ahead_queue(&self, deck_id: &str, cap: usize) -> Result<Vec<WordCard>, String> {
        let sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             WHERE w.deck_id = ?1
             ORDER BY c.last_review_at ASC, c.due_at ASC, w.rowid ASC
             LIMIT ?2"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|err| format!("Failed to query review-ahead queue: {err}"))?;
        let rows = stmt
            .query_map(params![deck_id, cap as i64], Self::map_word_row)
            .map_err(|err| format!("Failed to read review-ahead queue: {err}"))?;
        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|err| format!("Failed to decode review-ahead card: {err}"))?);
        }
        Ok(result)
    }

    fn get_mistake_queue(&self, deck_id: &str, cap: usize) -> Result<Vec<WordCard>, String> {
        let sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             LEFT JOIN (
                 SELECT word_id,
                        SUM(mistake_count) AS total_mistakes,
                        SUM(hint_used) AS total_hints,
                        MAX(reviewed_at) AS last_at,
                        MIN(rating) AS worst_rating
                 FROM review_logs
                 GROUP BY word_id
             ) r ON r.word_id = w.id
             WHERE (c.lapses > 0 OR COALESCE(r.total_mistakes, 0) > 0 OR COALESCE(r.total_hints, 0) > 0 OR COALESCE(r.worst_rating, 3) <= 2)
             ORDER BY CASE WHEN w.deck_id = ?1 THEN 0 ELSE 1 END,
                      c.lapses DESC,
                      COALESCE(r.total_mistakes, 0) DESC,
                      COALESCE(r.last_at, 0) DESC
             LIMIT ?2"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|err| format!("Failed to query mistake queue: {err}"))?;

        let rows = stmt
            .query_map(params![deck_id, cap as i64], Self::map_word_row)
            .map_err(|err| format!("Failed to read mistake queue: {err}"))?;
        let mut result = Vec::new();
        for row in rows {
            result.push(row.map_err(|err| format!("Failed to decode mistake card: {err}"))?);
        }
        Ok(result)
    }

    pub fn generate_weakness_drill(&self, count: usize) -> Result<Vec<WordCard>, String> {
        let key_stats = self.compute_key_stats()?;
        let weak_bigrams = self.compute_weak_bigrams()?;

        let mut key_weights: HashMap<char, f64> = HashMap::new();
        for stat in &key_stats {
            if let Some(ch) = stat.key.chars().next() {
                let score = stat.error_rate * 2.5 + (stat.avg_latency_ms / 120.0);
                key_weights.insert(ch.to_ascii_lowercase(), score);
            }
        }
        let mut bigram_weights: HashMap<String, f64> = HashMap::new();
        for item in &weak_bigrams {
            bigram_weights.insert(
                item.bigram.clone(),
                (item.error_count as f64) * 5.0 + item.avg_latency_ms / 100.0,
            );
        }

        let drill_sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id"
        );
        let mut stmt = self
            .conn
            .prepare(&drill_sql)
            .map_err(|err| format!("Failed to query words for weakness drill: {err}"))?;
        let rows = stmt
            .query_map([], Self::map_word_row)
            .map_err(|err| format!("Failed to read words for weakness drill: {err}"))?;

        let mut scored: Vec<(f64, WordCard)> = Vec::new();
        for row in rows {
            let card = row.map_err(|err| format!("Failed to decode card: {err}"))?;
            let lower = card.spelling.to_ascii_lowercase();
            let mut score = (card.lapses as f64) * 3.0;
            for ch in lower.chars() {
                if let Some(weight) = key_weights.get(&ch) {
                    score += *weight;
                }
            }
            let chars: Vec<char> = lower.chars().collect();
            for pair in chars.windows(2) {
                let bigram: String = pair.iter().collect();
                if let Some(weight) = bigram_weights.get(&bigram) {
                    score += *weight;
                }
            }
            if score == 0.0 {
                score = lower.len() as f64 * 0.2;
            }
            scored.push((score, card));
        }

        scored.sort_by(|left, right| {
            right
                .0
                .partial_cmp(&left.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| left.1.spelling.cmp(&right.1.spelling))
        });
        let mut seen_spellings = HashSet::new();
        let mut drill = Vec::new();
        for (_, card) in scored {
            if seen_spellings.insert(card.spelling.clone()) {
                drill.push(card);
                if drill.len() >= count {
                    break;
                }
            }
        }
        Ok(drill)
    }

    fn load_fsrs_card(&self, word_id: &str) -> Result<FsrsCard, String> {
        self.conn
            .query_row(
                "SELECT state, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, due_at, last_review_at
                 FROM fsrs_cards WHERE word_id = ?1",
                params![word_id],
                |row| {
                    Ok(FsrsCard {
                        state: row.get(0)?,
                        stability: row.get(1)?,
                        difficulty: row.get(2)?,
                        elapsed_days: row.get(3)?,
                        scheduled_days: row.get(4)?,
                        reps: row.get::<_, i64>(5)? as u32,
                        lapses: row.get::<_, i64>(6)? as u32,
                        due_at: row.get(7)?,
                        last_review_at: row.get(8)?,
                    })
                },
            )
            .map_err(|err| format!("Failed to load FSRS card {word_id}: {err}"))
    }

    pub fn record_review(&mut self, input: &ReviewInput) -> Result<ReviewOutcome, String> {
        let now = now_unix_ms();
        let word = self
            .get_word(&input.word_id)?
            .ok_or_else(|| format!("Word not found: {}", input.word_id))?;
        let prev_card = self.load_fsrs_card(&input.word_id)?;
        let avg_wpm_7d = self.avg_wpm_last_7_days(now)?;

        let rating = input
            .manual_rating
            .and_then(Rating::from_code)
            .unwrap_or_else(|| {
                infer_rating(
                    input.mistake_count,
                    input.hint_used,
                    input.skipped,
                    input.wpm,
                    input.duration_ms,
                    word.spelling.len(),
                    avg_wpm_7d,
                )
            });

        let next_card = schedule_card(&prev_card, rating, now);
        let prev_card_json = serde_json::to_string(&prev_card)
            .map_err(|err| format!("Failed to serialize previous FSRS snapshot: {err}"))?;
        let best_combo_prev = self
            .get_state("best_combo")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(0);
        let next_best_combo = best_combo_prev.max(input.combo_at_end);

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to start review transaction: {err}"))?;

        tx.execute(
            "UPDATE fsrs_cards
             SET state = ?2, stability = ?3, difficulty = ?4, elapsed_days = ?5,
                 scheduled_days = ?6, reps = ?7, lapses = ?8, due_at = ?9, last_review_at = ?10
             WHERE word_id = ?1",
            params![
                input.word_id,
                next_card.state,
                next_card.stability,
                next_card.difficulty,
                next_card.elapsed_days,
                next_card.scheduled_days,
                next_card.reps as i64,
                next_card.lapses as i64,
                next_card.due_at,
                next_card.last_review_at
            ],
        )
        .map_err(|err| format!("Failed to update FSRS card: {err}"))?;

        tx.execute(
            "INSERT INTO review_logs (
                word_id, mode, rating, wpm, accuracy, mistake_count, hint_used, duration_ms, combo_at_end, reviewed_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                input.word_id,
                input.mode,
                rating.code() as i64,
                input.wpm,
                input.accuracy,
                input.mistake_count as i64,
                if input.hint_used { 1 } else { 0 },
                input.duration_ms as i64,
                input.combo_at_end as i64,
                now
            ],
        )
        .map_err(|err| format!("Failed to insert review log: {err}"))?;
        let review_log_id = tx.last_insert_rowid();

        for key_evt in &input.key_events {
            if key_evt.expected_char.is_empty() {
                continue;
            }
            tx.execute(
                "INSERT INTO key_stats (word_id, expected_char, actual_char, latency_ms, is_correct, recorded_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    input.word_id,
                    key_evt.expected_char.to_ascii_lowercase(),
                    key_evt.actual_char.to_ascii_lowercase(),
                    key_evt.latency_ms.min(10_000) as i64,
                    if key_evt.is_correct { 1 } else { 0 },
                    now
                ],
            )
            .map_err(|err| format!("Failed to insert key stat: {err}"))?;
        }

        for (state_key, state_val) in [
            ("combo", input.combo_at_end.to_string()),
            ("best_combo", next_best_combo.to_string()),
            ("last_review_id", review_log_id.to_string()),
            ("last_review_word_id", input.word_id.clone()),
            ("last_review_now_ms", now.to_string()),
            ("last_prev_card_json", prev_card_json),
        ] {
            tx.execute(
                "INSERT INTO app_state (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![state_key, state_val],
            )
            .map_err(|err| format!("Failed to update app state {state_key}: {err}"))?;
        }

        tx.commit()
            .map_err(|err| format!("Failed to commit review transaction: {err}"))?;

        let daily_goal = self
            .get_state("daily_goal")?
            .and_then(|val| val.parse::<u32>().ok())
            .unwrap_or(DEFAULT_DAILY_GOAL);
        let today_completed = self.today_completed_count(now)?;
        let streak_days = self.streak_days(now)?;
        let refreshed_wpm = self.avg_wpm_last_7_days(now)?;

        Ok(ReviewOutcome {
            word_id: input.word_id.clone(),
            rating_label: rating.as_str().to_owned(),
            rating_code: rating.code(),
            next_due_at: next_card.due_at,
            scheduled_days: next_card.scheduled_days,
            new_state: next_card.state,
            today_completed,
            daily_goal,
            streak_days,
            combo: input.combo_at_end,
            best_combo: next_best_combo,
            avg_wpm: refreshed_wpm,
            requeue: rating == Rating::Again,
        })
    }

    pub fn override_last_review(&mut self, word_id: &str, rating_code: u32) -> Result<ReviewOutcome, String> {
        let rating = Rating::from_code(rating_code)
            .ok_or_else(|| format!("Invalid FSRS rating code {rating_code}: expected 1..=4"))?;
        let last_word_id = self
            .get_state("last_review_word_id")?
            .ok_or_else(|| "No recent review available to override".to_owned())?;
        if last_word_id != word_id {
            return Err("Rating override applies only to the most recently completed word".to_owned());
        }
        let last_log_id = self
            .get_state("last_review_id")?
            .and_then(|val| val.parse::<i64>().ok())
            .ok_or_else(|| "Missing last review log id".to_owned())?;
        let last_now_ms = self
            .get_state("last_review_now_ms")?
            .and_then(|val| val.parse::<i64>().ok())
            .unwrap_or_else(now_unix_ms);
        let prev_json = self
            .get_state("last_prev_card_json")?
            .ok_or_else(|| "Missing previous FSRS card snapshot".to_owned())?;
        let prev_card: FsrsCard = serde_json::from_str(&prev_json)
            .map_err(|err| format!("Failed to parse previous FSRS card snapshot: {err}"))?;

        let next_card = schedule_card(&prev_card, rating, last_now_ms);

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin override transaction: {err}"))?;
        tx.execute(
            "UPDATE fsrs_cards
             SET state = ?2, stability = ?3, difficulty = ?4, elapsed_days = ?5,
                 scheduled_days = ?6, reps = ?7, lapses = ?8, due_at = ?9, last_review_at = ?10
             WHERE word_id = ?1",
            params![
                word_id,
                next_card.state,
                next_card.stability,
                next_card.difficulty,
                next_card.elapsed_days,
                next_card.scheduled_days,
                next_card.reps as i64,
                next_card.lapses as i64,
                next_card.due_at,
                next_card.last_review_at
            ],
        )
        .map_err(|err| format!("Failed to update overridden FSRS card: {err}"))?;
        tx.execute(
            "UPDATE review_logs SET rating = ?2 WHERE id = ?1",
            params![last_log_id, rating.code() as i64],
        )
        .map_err(|err| format!("Failed to update review log rating: {err}"))?;
        tx.commit()
            .map_err(|err| format!("Failed to commit override transaction: {err}"))?;

        let state = self.get_session_state()?;
        Ok(ReviewOutcome {
            word_id: word_id.to_owned(),
            rating_label: rating.as_str().to_owned(),
            rating_code: rating.code(),
            next_due_at: next_card.due_at,
            scheduled_days: next_card.scheduled_days,
            new_state: next_card.state,
            today_completed: state.today_completed,
            daily_goal: state.daily_goal,
            streak_days: state.streak_days,
            combo: state.combo,
            best_combo: state.best_combo,
            avg_wpm: state.avg_wpm_7d,
            requeue: rating == Rating::Again,
        })
    }

    pub fn toggle_favorite(&mut self, word_id: &str) -> Result<bool, String> {
        let word = self
            .get_word(word_id)?
            .ok_or_else(|| format!("Word not found: {word_id}"))?;
        let next_fav = !word.is_favorite;
        let fav_ts = if next_fav { now_unix_ms() } else { 0 };

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin favorite transaction: {err}"))?;
        tx.execute(
            "UPDATE words SET is_favorite = ?2, favorited_at = ?3 WHERE spelling = ?1",
            params![word.spelling, if next_fav { 1 } else { 0 }, fav_ts],
        )
        .map_err(|err| format!("Failed to update favorite flag: {err}"))?;

        let personal_word_id = format!("personal:{}", word.spelling);
        if next_fav {
            tx.execute(
                "INSERT OR IGNORE INTO words (
                    id, deck_id, spelling, phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos,
                    example_en, example_zh, audio_us_url, audio_uk_url, is_favorite, favorited_at
                ) VALUES (?1, 'personal', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12)",
                params![
                    personal_word_id,
                    word.spelling,
                    word.phonetic_us,
                    word.phonetic_uk,
                    word.meaning_zh,
                    word.meaning_en,
                    word.pos,
                    word.example_en,
                    word.example_zh,
                    word.audio_us_url,
                    word.audio_uk_url,
                    fav_ts
                ],
            )
            .map_err(|err| format!("Failed to copy word to personal deck: {err}"))?;
            tx.execute(
                "UPDATE words SET is_favorite = 1, favorited_at = ?2 WHERE id = ?1",
                params![personal_word_id, fav_ts],
            )
            .map_err(|err| format!("Failed to stamp personal word favorite timestamp: {err}"))?;
            tx.execute(
                "INSERT OR IGNORE INTO fsrs_cards (word_id) VALUES (?1)",
                params![personal_word_id],
            )
            .map_err(|err| format!("Failed to create personal FSRS card: {err}"))?;
        } else if word.deck_id != "personal" {
            tx.execute(
                "DELETE FROM words WHERE id = ?1 AND deck_id = 'personal'",
                params![personal_word_id],
            )
            .map_err(|err| format!("Failed to remove unfavorited word from personal deck: {err}"))?;
        }

        tx.execute(
            "UPDATE decks SET word_count = (SELECT COUNT(*) FROM words WHERE deck_id = 'personal') WHERE id = 'personal'",
            [],
        )
        .map_err(|err| format!("Failed to refresh personal deck count: {err}"))?;
        tx.commit()
            .map_err(|err| format!("Failed to commit favorite transaction: {err}"))?;
        Ok(next_fav)
    }

    pub fn update_word(&self, edit: &WordEditInput) -> Result<WordCard, String> {
        let cleaned = edit.spelling.trim().to_ascii_lowercase();
        if cleaned.is_empty() {
            return Err("Word spelling cannot be empty".to_owned());
        }
        let us_url = audio_url(&cleaned, "us");
        let uk_url = audio_url(&cleaned, "uk");
        if let Some(meaning_en) = &edit.meaning_en {
            self.conn
                .execute(
                    "UPDATE words
                     SET spelling = ?2, meaning_zh = ?3, meaning_en = ?4, phonetic_us = ?5, phonetic_uk = ?5,
                         pos = ?6, example_en = ?7, example_zh = ?8, audio_us_url = ?9, audio_uk_url = ?10
                     WHERE id = ?1",
                    params![
                        edit.word_id,
                        cleaned,
                        edit.meaning_zh.trim(),
                        meaning_en.trim(),
                        edit.phonetic_us.trim(),
                        edit.pos.trim(),
                        edit.example_en.trim(),
                        edit.example_zh.trim(),
                        us_url,
                        uk_url
                    ],
                )
                .map_err(|err| format!("Failed to update word: {err}"))?;
        } else {
            self.conn
                .execute(
                    "UPDATE words
                     SET spelling = ?2, meaning_zh = ?3, phonetic_us = ?4, phonetic_uk = ?4,
                         pos = ?5, example_en = ?6, example_zh = ?7, audio_us_url = ?8, audio_uk_url = ?9
                     WHERE id = ?1",
                    params![
                        edit.word_id,
                        cleaned,
                        edit.meaning_zh.trim(),
                        edit.phonetic_us.trim(),
                        edit.pos.trim(),
                        edit.example_en.trim(),
                        edit.example_zh.trim(),
                        us_url,
                        uk_url
                    ],
                )
                .map_err(|err| format!("Failed to update word: {err}"))?;
        }
        self.get_word(&edit.word_id)?
            .ok_or_else(|| format!("Word not found after update: {}", edit.word_id))
    }

    pub fn capture_clipboard_word(&mut self, raw_text: &str) -> Result<ClipboardCaptureResult, String> {
        let spelling = extract_clipboard_word(raw_text)
            .ok_or_else(|| "Clipboard does not contain a valid English word".to_owned())?;

        let personal_word_id = format!("personal:{spelling}");
        let capture_ts = now_unix_ms();
        if let Some(existing) = self.get_word(&personal_word_id)? {
            self.conn
                .execute(
                    "UPDATE words SET is_favorite = 1, favorited_at = ?2 WHERE spelling = ?1",
                    params![existing.spelling, capture_ts],
                )
                .map_err(|err| format!("Failed to refresh captured word timestamp: {err}"))?;
            return Ok(ClipboardCaptureResult {
                word_id: existing.id,
                deck_id: existing.deck_id,
                spelling: existing.spelling,
                meaning_zh: existing.meaning_zh,
                meaning_en: existing.meaning_en,
                phonetic_us: existing.phonetic_us,
                matched_builtin: true,
                already_existed: true,
            });
        }

        let find_sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             WHERE lower(w.spelling) = ?1
             LIMIT 1"
        );
        let existing_anywhere: Option<WordCard> = self
            .conn
            .query_row(
                &find_sql,
                params![spelling],
                Self::map_word_row,
            )
            .optional()
            .map_err(|err| format!("Failed to search existing words: {err}"))?;

        let (phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos, example_en, example_zh, matched_builtin) =
            if let Some(found) = existing_anywhere {
                (
                    found.phonetic_us,
                    found.phonetic_uk,
                    found.meaning_zh,
                    found.meaning_en,
                    found.pos,
                    found.example_en,
                    found.example_zh,
                    true,
                )
            } else if let Some(seed) = lookup_builtin_word(&spelling) {
                (
                    seed.phonetic_us.to_owned(),
                    seed.phonetic_uk.to_owned(),
                    seed.meaning_zh.to_owned(),
                    seed.meaning_en.to_owned(),
                    seed.pos.to_owned(),
                    seed.example_en.to_owned(),
                    seed.example_zh.to_owned(),
                    true,
                )
            } else {
                (
                    String::new(),
                    String::new(),
                    "来自剪贴板的生词（可按 ⌘E 编辑释义）".to_owned(),
                    "Captured from clipboard (press Edit to add definition)".to_owned(),
                    "vocab.".to_owned(),
                    format!("Practice typing {spelling} from your reading notes."),
                    format!("结合阅读笔记强化练习单词 {spelling}。"),
                    false,
                )
            };

        let us_url = audio_url(&spelling, "us");
        let uk_url = audio_url(&spelling, "uk");

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin clipboard capture transaction: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO words (
                id, deck_id, spelling, phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos,
                example_en, example_zh, audio_us_url, audio_uk_url, is_favorite, favorited_at
            ) VALUES (?1, 'personal', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?12)",
            params![
                personal_word_id,
                spelling,
                phonetic_us,
                phonetic_uk,
                meaning_zh,
                meaning_en,
                pos,
                example_en,
                example_zh,
                us_url,
                uk_url,
                capture_ts
            ],
        )
        .map_err(|err| format!("Failed to insert clipboard word: {err}"))?;
        tx.execute(
            "UPDATE words SET is_favorite = 1, favorited_at = ?2 WHERE spelling = ?1",
            params![spelling, capture_ts],
        )
        .map_err(|err| format!("Failed to sync favorite flag for captured word: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO fsrs_cards (word_id) VALUES (?1)",
            params![personal_word_id],
        )
        .map_err(|err| format!("Failed to create clipboard FSRS card: {err}"))?;
        tx.execute(
            "UPDATE decks SET word_count = (SELECT COUNT(*) FROM words WHERE deck_id = 'personal') WHERE id = 'personal'",
            [],
        )
        .map_err(|err| format!("Failed to refresh personal deck count: {err}"))?;
        tx.commit()
            .map_err(|err| format!("Failed to commit clipboard capture transaction: {err}"))?;

        Ok(ClipboardCaptureResult {
            word_id: personal_word_id,
            deck_id: "personal".to_owned(),
            spelling,
            meaning_zh,
            meaning_en,
            phonetic_us,
            matched_builtin,
            already_existed: false,
        })
    }

    pub fn search_words(&self, query: &str, limit: u32) -> Result<Vec<WordSearchHit>, String> {
        let trimmed = query.trim();
        let cap = limit.clamp(1, 200) as i64;
        let pattern = format!("%{trimmed}%");
        let mut stmt = self
            .conn
            .prepare(
                "SELECT w.id, w.deck_id, d.name, w.spelling, w.meaning_zh, w.meaning_en, w.phonetic_us, w.pos
                 FROM words w
                 JOIN decks d ON d.id = w.deck_id
                 WHERE (?1 = '' OR lower(w.spelling) LIKE lower(?2) OR w.meaning_zh LIKE ?2 OR lower(w.meaning_en) LIKE lower(?2))
                 ORDER BY CASE WHEN lower(w.spelling) LIKE lower(?3) THEN 0 ELSE 1 END, w.spelling ASC
                 LIMIT ?4",
            )
            .map_err(|err| format!("Failed to search words: {err}"))?;
        let prefix = format!("{trimmed}%");
        let rows = stmt
            .query_map(params![trimmed, pattern, prefix, cap], |row| {
                Ok(WordSearchHit {
                    word_id: row.get(0)?,
                    deck_id: row.get(1)?,
                    deck_name: row.get(2)?,
                    spelling: row.get(3)?,
                    meaning_zh: row.get(4)?,
                    meaning_en: row.get(5)?,
                    phonetic_us: row.get(6)?,
                    pos: row.get(7)?,
                })
            })
            .map_err(|err| format!("Failed to map word search results: {err}"))?;
        let mut hits = Vec::new();
        for row in rows {
            hits.push(row.map_err(|err| format!("Failed to read word hit: {err}"))?);
        }
        Ok(hits)
    }

    pub fn list_wordbook(
        &self,
        filter: &str,
        sort_order: &str,
        query: &str,
        limit: u32,
    ) -> Result<Vec<WordbookEntry>, String> {
        struct RawRow {
            word_id: String,
            deck_id: String,
            deck_name: String,
            spelling: String,
            phonetic_us: String,
            phonetic_uk: String,
            meaning_zh: String,
            meaning_en: String,
            pos: String,
            example_en: String,
            example_zh: String,
            audio_us_url: String,
            audio_uk_url: String,
            is_favorite: bool,
            favorited_at: i64,
            fsrs_state: String,
            lapses: u32,
            last_review_at: i64,
            total_mistakes: u32,
            total_hints: u32,
            last_mistake_at: i64,
            worst_rating: i64,
            deck_created_at: i64,
        }

        struct MergedItem {
            entry: WordbookEntry,
            fav_at: i64,
            mistake_at: i64,
        }

        let mut stmt = self
            .conn
            .prepare(
                "SELECT w.id, w.deck_id, d.name, w.spelling,
                        w.phonetic_us, w.phonetic_uk, w.meaning_zh, w.meaning_en,
                        w.pos, w.example_en, w.example_zh, w.audio_us_url, w.audio_uk_url,
                        w.is_favorite, w.favorited_at,
                        c.state, c.lapses, c.last_review_at,
                        COALESCE(r.total_mistakes, 0) AS total_mistakes,
                        COALESCE(r.total_hints, 0) AS total_hints,
                        COALESCE(r.last_mistake_at, 0) AS last_mistake_at,
                        COALESCE(r.worst_rating, 3) AS worst_rating,
                        d.created_at
                 FROM words w
                 JOIN decks d ON d.id = w.deck_id
                 JOIN fsrs_cards c ON c.word_id = w.id
                 LEFT JOIN (
                     SELECT word_id,
                            SUM(mistake_count) AS total_mistakes,
                            SUM(hint_used) AS total_hints,
                            MAX(CASE WHEN mistake_count > 0 OR hint_used > 0 OR rating <= 2 THEN reviewed_at ELSE 0 END) AS last_mistake_at,
                            MIN(rating) AS worst_rating
                     FROM review_logs
                     GROUP BY word_id
                 ) r ON r.word_id = w.id
                 WHERE w.is_favorite = 1
                    OR c.lapses > 0
                    OR COALESCE(r.total_mistakes, 0) > 0
                    OR COALESCE(r.total_hints, 0) > 0
                    OR COALESCE(r.worst_rating, 3) <= 2",
            )
            .map_err(|err| format!("Failed to query wordbook: {err}"))?;

        let rows = stmt
            .query_map([], |row| {
                Ok(RawRow {
                    word_id: row.get(0)?,
                    deck_id: row.get(1)?,
                    deck_name: row.get(2)?,
                    spelling: row.get(3)?,
                    phonetic_us: row.get(4)?,
                    phonetic_uk: row.get(5)?,
                    meaning_zh: row.get(6)?,
                    meaning_en: row.get(7)?,
                    pos: row.get(8)?,
                    example_en: row.get(9)?,
                    example_zh: row.get(10)?,
                    audio_us_url: row.get(11)?,
                    audio_uk_url: row.get(12)?,
                    is_favorite: row.get::<_, i64>(13)? != 0,
                    favorited_at: row.get(14)?,
                    fsrs_state: row.get(15)?,
                    lapses: row.get::<_, i64>(16)?.max(0) as u32,
                    last_review_at: row.get(17)?,
                    total_mistakes: row.get::<_, i64>(18)?.max(0) as u32,
                    total_hints: row.get::<_, i64>(19)?.max(0) as u32,
                    last_mistake_at: row.get(20)?,
                    worst_rating: row.get(21)?,
                    deck_created_at: row.get(22)?,
                })
            })
            .map_err(|err| format!("Failed to read wordbook rows: {err}"))?;

        let mut by_spelling: HashMap<String, MergedItem> = HashMap::new();
        for row_res in rows {
            let row = row_res.map_err(|err| format!("Failed to decode wordbook row: {err}"))?;
            let row_is_mistake = row.lapses > 0
                || row.total_mistakes > 0
                || row.total_hints > 0
                || row.worst_rating <= 2;

            let row_fav_at = if row.is_favorite {
                if row.favorited_at > 0 {
                    row.favorited_at
                } else if row.last_review_at > 0 {
                    row.last_review_at
                } else {
                    row.deck_created_at
                }
            } else {
                0
            };

            let row_mistake_at = if row_is_mistake {
                if row.last_mistake_at > 0 {
                    row.last_mistake_at
                } else if row.last_review_at > 0 {
                    row.last_review_at
                } else {
                    row.deck_created_at
                }
            } else {
                0
            };

            let key = row.spelling.to_ascii_lowercase();
            if let Some(existing) = by_spelling.get_mut(&key) {
                existing.entry.is_favorite |= row.is_favorite;
                existing.entry.is_mistake |= row_is_mistake;
                existing.entry.mistake_count = existing
                    .entry
                    .mistake_count
                    .saturating_add(row.total_mistakes);
                existing.entry.hint_count =
                    existing.entry.hint_count.saturating_add(row.total_hints);
                existing.entry.lapses = existing.entry.lapses.saturating_add(row.lapses);
                existing.fav_at = existing.fav_at.max(row_fav_at);
                existing.mistake_at = existing.mistake_at.max(row_mistake_at);

                // Prefer non-personal deck row as representative when both exist.
                if existing.entry.deck_id == "personal" && row.deck_id != "personal" {
                    existing.entry.word_id = row.word_id;
                    existing.entry.deck_id = row.deck_id;
                    existing.entry.deck_name = row.deck_name;
                    existing.entry.fsrs_state = row.fsrs_state;
                }
                if existing.entry.phonetic_us.trim().is_empty() && !row.phonetic_us.trim().is_empty() {
                    existing.entry.phonetic_us = row.phonetic_us;
                }
                if existing.entry.phonetic_uk.trim().is_empty() && !row.phonetic_uk.trim().is_empty() {
                    existing.entry.phonetic_uk = row.phonetic_uk;
                }
                if existing.entry.meaning_zh.trim().is_empty() && !row.meaning_zh.trim().is_empty() {
                    existing.entry.meaning_zh = row.meaning_zh;
                }
                if existing.entry.meaning_en.trim().is_empty() && !row.meaning_en.trim().is_empty() {
                    existing.entry.meaning_en = row.meaning_en;
                }
                if existing.entry.pos.trim().is_empty() && !row.pos.trim().is_empty() {
                    existing.entry.pos = row.pos;
                }
                if existing.entry.example_en.trim().is_empty() && !row.example_en.trim().is_empty() {
                    existing.entry.example_en = row.example_en;
                }
                if existing.entry.example_zh.trim().is_empty() && !row.example_zh.trim().is_empty() {
                    existing.entry.example_zh = row.example_zh;
                }
            } else {
                by_spelling.insert(
                    key,
                    MergedItem {
                        entry: WordbookEntry {
                            word_id: row.word_id,
                            deck_id: row.deck_id,
                            deck_name: row.deck_name,
                            spelling: row.spelling,
                            phonetic_us: row.phonetic_us,
                            phonetic_uk: row.phonetic_uk,
                            meaning_zh: row.meaning_zh,
                            meaning_en: row.meaning_en,
                            pos: row.pos,
                            example_en: row.example_en,
                            example_zh: row.example_zh,
                            audio_us_url: row.audio_us_url,
                            audio_uk_url: row.audio_uk_url,
                            is_favorite: row.is_favorite,
                            is_mistake: row_is_mistake,
                            mistake_count: row.total_mistakes,
                            hint_count: row.total_hints,
                            lapses: row.lapses,
                            fsrs_state: row.fsrs_state,
                            recorded_at: 0,
                            date_key: String::new(),
                            time_label: String::new(),
                        },
                        fav_at: row_fav_at,
                        mistake_at: row_mistake_at,
                    },
                );
            }
        }

        let norm_filter = filter.trim().to_ascii_lowercase();
        let norm_query = query.trim().to_ascii_lowercase();
        let fallback_now = now_unix_ms();

        let mut items: Vec<WordbookEntry> = by_spelling
            .into_values()
            .filter_map(|mut merged| {
                let keep = match norm_filter.as_str() {
                    "favorites" => merged.entry.is_favorite,
                    "mistakes" => merged.entry.is_mistake,
                    _ => merged.entry.is_favorite || merged.entry.is_mistake,
                };
                if !keep {
                    return None;
                }
                let ts = match norm_filter.as_str() {
                    "favorites" => merged.fav_at,
                    "mistakes" => merged.mistake_at,
                    _ => merged.fav_at.max(merged.mistake_at),
                };
                let effective_ts = if ts > 0 { ts } else { fallback_now };
                merged.entry.recorded_at = effective_ts;
                merged.entry.date_key = local_date_key(effective_ts);
                merged.entry.time_label = local_time_label(effective_ts);

                if !norm_query.is_empty() {
                    let matches = merged.entry.spelling.to_ascii_lowercase().contains(&norm_query)
                        || merged.entry.meaning_zh.to_lowercase().contains(&norm_query)
                        || merged.entry.meaning_en.to_ascii_lowercase().contains(&norm_query)
                        || merged.entry.phonetic_us.to_ascii_lowercase().contains(&norm_query)
                        || merged.entry.phonetic_uk.to_ascii_lowercase().contains(&norm_query);
                    if !matches {
                        return None;
                    }
                }
                Some(merged.entry)
            })
            .collect();

        let ascending = sort_order.eq_ignore_ascii_case("asc");
        items.sort_by(|left, right| {
            let ord = if ascending {
                left.recorded_at.cmp(&right.recorded_at)
            } else {
                right.recorded_at.cmp(&left.recorded_at)
            };
            ord.then_with(|| left.spelling.cmp(&right.spelling))
        });

        let cap = limit.clamp(1, 500) as usize;
        if items.len() > cap {
            items.truncate(cap);
        }
        Ok(items)
    }

    fn insert_imported_words(
        &mut self,
        deck_name: &str,
        format: &str,
        words: Vec<ImportedWord>,
    ) -> Result<ImportOutcome, String> {
        let trimmed_name = deck_name.trim();
        let final_name = if trimmed_name.is_empty() {
            "Imported Deck"
        } else {
            trimmed_name
        };
        let deck_id = format!("custom_{}", sanitize_slug(final_name));
        let now = now_unix_ms();

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin import transaction: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO decks (id, name, source, language, word_count, created_at)
             VALUES (?1, ?2, ?3, 'en', 0, ?4)",
            params![deck_id, final_name, format, now],
        )
        .map_err(|err| format!("Failed to create imported deck: {err}"))?;

        let mut imported_count = 0u32;
        let mut skipped_count = 0u32;
        let mut seen = HashSet::new();

        for item in words {
            if !seen.insert(item.spelling.clone()) {
                skipped_count += 1;
                continue;
            }
            let word_id = format!("{deck_id}:{}", item.spelling);
            let us_url = audio_url(&item.spelling, "us");
            let uk_url = audio_url(&item.spelling, "uk");
            let inserted = tx
                .execute(
                    "INSERT OR IGNORE INTO words (
                        id, deck_id, spelling, phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos,
                        example_en, example_zh, audio_us_url, audio_uk_url
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                    params![
                        word_id,
                        deck_id,
                        item.spelling,
                        item.phonetic_us,
                        item.phonetic_uk,
                        item.meaning_zh,
                        item.meaning_en,
                        item.pos,
                        item.example_en,
                        item.example_zh,
                        us_url,
                        uk_url
                    ],
                )
                .map_err(|err| format!("Failed to insert imported word: {err}"))?;
            if inserted > 0 {
                tx.execute(
                    "INSERT OR IGNORE INTO fsrs_cards (word_id) VALUES (?1)",
                    params![word_id],
                )
                .map_err(|err| format!("Failed to initialize FSRS card for import: {err}"))?;
                imported_count += 1;
            } else {
                skipped_count += 1;
            }
        }

        tx.execute(
            "UPDATE decks SET word_count = (SELECT COUNT(*) FROM words WHERE deck_id = ?1) WHERE id = ?1",
            params![deck_id],
        )
        .map_err(|err| format!("Failed to refresh imported deck count: {err}"))?;
        tx.commit()
            .map_err(|err| format!("Failed to commit import transaction: {err}"))?;

        Ok(ImportOutcome {
            deck_id,
            deck_name: final_name.to_owned(),
            imported_count,
            skipped_count,
            format: format.to_owned(),
        })
    }

    pub fn list_deck_words(
        &self,
        deck_id: Option<&str>,
        status_filter: &str,
        query: &str,
        limit: u32,
    ) -> Result<Vec<WordCard>, String> {
        let now = now_unix_ms();
        let trimmed_deck = deck_id.unwrap_or("").trim();
        let norm_status = status_filter.trim().to_ascii_lowercase();
        let norm_query = query.trim().to_ascii_lowercase();
        let cap = limit.clamp(1, 500) as usize;

        let sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             WHERE (?1 = '' OR w.deck_id = ?1)
             ORDER BY
                CASE
                    WHEN c.state != 'new' AND c.due_at <= ?2 THEN 0
                    WHEN c.state IN ('learning', 'relearning') THEN 1
                    WHEN c.state = 'new' THEN 2
                    ELSE 3
                END,
                c.due_at ASC,
                w.rowid ASC"
        );
        let mut stmt = self
            .conn
            .prepare(&sql)
            .map_err(|err| format!("Failed to query deck words: {err}"))?;
        let rows = stmt
            .query_map(params![trimmed_deck, now], Self::map_word_row)
            .map_err(|err| format!("Failed to read deck words: {err}"))?;

        let mut results = Vec::new();
        for row in rows {
            let card = row.map_err(|err| format!("Failed to decode deck word: {err}"))?;
            let status_match = match norm_status.as_str() {
                "due" => card.fsrs_state != "new" && card.due_at <= now,
                "new" => card.fsrs_state == "new",
                "learning" => {
                    card.fsrs_state == "learning"
                        || card.fsrs_state == "relearning"
                        || (card.fsrs_state == "review" && card.stability < 7.0)
                }
                "mastered" => card.fsrs_state == "review" && card.stability >= 7.0,
                "favorite" | "favorites" => card.is_favorite,
                _ => true,
            };
            if !status_match {
                continue;
            }
            if !norm_query.is_empty() {
                let matched = card.spelling.to_ascii_lowercase().contains(&norm_query)
                    || card.meaning_zh.to_lowercase().contains(&norm_query)
                    || card.meaning_en.to_ascii_lowercase().contains(&norm_query)
                    || card.phonetic_us.to_ascii_lowercase().contains(&norm_query)
                    || card.phonetic_uk.to_ascii_lowercase().contains(&norm_query);
                if !matched {
                    continue;
                }
            }
            results.push(card);
            if results.len() >= cap {
                break;
            }
        }
        Ok(results)
    }

    pub fn record_external_sync_event(
        &self,
        kind: &str,
        deck_id: &str,
        deck_name: &str,
        mode: &str,
        word_count: u32,
        activate: bool,
    ) -> Result<(), String> {
        let payload = serde_json::json!({
            "event_at": now_unix_ms(),
            "kind": kind,
            "deck_id": deck_id,
            "deck_name": deck_name,
            "mode": mode,
            "word_count": word_count,
            "activate": activate,
        });
        self.set_state("external_sync_event", &payload.to_string())
    }

    pub fn get_external_sync_notice(&self) -> Result<ExternalSyncNotice, String> {
        let data_version: i64 = self
            .conn
            .query_row("PRAGMA data_version", [], |row| row.get(0))
            .unwrap_or(0);
        let mut notice = ExternalSyncNotice {
            data_version,
            ..Default::default()
        };
        if let Some(raw) = self.get_state("external_sync_event")?
            && let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw)
        {
            notice.event_at = val.get("event_at").and_then(|v| v.as_i64()).unwrap_or(0);
            notice.kind = val
                .get("kind")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_owned();
            notice.deck_id = val
                .get("deck_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_owned();
            notice.deck_name = val
                .get("deck_name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_owned();
            notice.mode = val
                .get("mode")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_owned();
            notice.word_count = val
                .get("word_count")
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as u32;
            notice.activate = val
                .get("activate")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
        }
        Ok(notice)
    }

    fn enrich_imported_word(&self, mut item: ImportedWord) -> ImportedWord {
        if let Some(seed) = lookup_builtin_word(&item.spelling) {
            if item.phonetic_us.trim().is_empty() {
                item.phonetic_us = seed.phonetic_us.to_owned();
            }
            if item.phonetic_uk.trim().is_empty() {
                item.phonetic_uk = seed.phonetic_uk.to_owned();
            }
            if item.meaning_zh.trim().is_empty() {
                item.meaning_zh = seed.meaning_zh.to_owned();
            }
            if item.meaning_en.trim().is_empty() {
                item.meaning_en = seed.meaning_en.to_owned();
            }
            if item.pos.trim().is_empty() {
                item.pos = seed.pos.to_owned();
            }
            if item.example_en.trim().is_empty() {
                item.example_en = seed.example_en.to_owned();
            }
            if item.example_zh.trim().is_empty() {
                item.example_zh = seed.example_zh.to_owned();
            }
        }
        if item.phonetic_uk.trim().is_empty() && !item.phonetic_us.trim().is_empty() {
            item.phonetic_uk = item.phonetic_us.clone();
        }
        item
    }

    fn resolve_existing_deck(&self, deck_ref: &str) -> Result<Option<(String, String)>, String> {
        let trimmed = deck_ref.trim();
        if trimmed.is_empty() {
            return Ok(None);
        }
        self.conn
            .query_row(
                "SELECT id, name FROM decks WHERE id = ?1 OR lower(name) = lower(?1) LIMIT 1",
                params![trimmed],
                |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
            )
            .optional()
            .map_err(|err| format!("Failed to resolve deck {trimmed}: {err}"))
    }

    pub fn import_structured_words(
        &mut self,
        deck_name: &str,
        format: &str,
        words: Vec<ImportedWord>,
        add_to_wordbook: bool,
        activate_for_practice: bool,
        mode: Option<&str>,
    ) -> Result<ImportOutcome, String> {
        if words.is_empty() {
            return Err("No valid English words to import".to_owned());
        }

        let trimmed_name = deck_name.trim();
        let existing = self.resolve_existing_deck(trimmed_name)?;
        let (deck_id, final_name) = if let Some((id, name)) = existing {
            (id, name)
        } else {
            let name = if trimmed_name.is_empty() {
                "MCP Imported Deck".to_owned()
            } else {
                trimmed_name.to_owned()
            };
            (format!("custom_{}", sanitize_slug(&name)), name)
        };

        let enriched: Vec<ImportedWord> = words
            .into_iter()
            .map(|w| self.enrich_imported_word(w))
            .collect();
        let now = now_unix_ms();
        let fav_flag = if add_to_wordbook || deck_id == "personal" { 1 } else { 0 };
        let fav_ts = if fav_flag == 1 { now } else { 0 };

        let tx = self
            .conn
            .transaction()
            .map_err(|err| format!("Failed to begin structured import transaction: {err}"))?;
        tx.execute(
            "INSERT OR IGNORE INTO decks (id, name, source, language, word_count, created_at)
             VALUES (?1, ?2, ?3, 'en', 0, ?4)",
            params![deck_id, final_name, format, now],
        )
        .map_err(|err| format!("Failed to create deck for MCP import: {err}"))?;

        let mut imported_count = 0u32;
        let mut skipped_count = 0u32;
        let mut seen = HashSet::new();

        for item in enriched {
            if !seen.insert(item.spelling.clone()) {
                skipped_count += 1;
                continue;
            }
            let word_id = format!("{deck_id}:{}", item.spelling);
            let us_url = audio_url(&item.spelling, "us");
            let uk_url = audio_url(&item.spelling, "uk");
            let inserted = tx
                .execute(
                    "INSERT OR IGNORE INTO words (
                        id, deck_id, spelling, phonetic_us, phonetic_uk, meaning_zh, meaning_en, pos,
                        example_en, example_zh, audio_us_url, audio_uk_url, is_favorite, favorited_at
                    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                    params![
                        word_id,
                        deck_id,
                        item.spelling,
                        item.phonetic_us,
                        item.phonetic_uk,
                        item.meaning_zh,
                        item.meaning_en,
                        item.pos,
                        item.example_en,
                        item.example_zh,
                        us_url,
                        uk_url,
                        fav_flag,
                        fav_ts
                    ],
                )
                .map_err(|err| format!("Failed to insert MCP word {}: {err}", item.spelling))?;

            if inserted > 0 {
                tx.execute(
                    "INSERT OR IGNORE INTO fsrs_cards (word_id) VALUES (?1)",
                    params![word_id],
                )
                .map_err(|err| format!("Failed to create FSRS card: {err}"))?;
                imported_count += 1;
            } else {
                // Backfill non-empty fields on existing duplicate word if provided, and refresh favorite if requested.
                if fav_flag == 1 {
                    tx.execute(
                        "UPDATE words SET is_favorite = 1, favorited_at = ?2 WHERE spelling = ?1",
                        params![item.spelling, fav_ts],
                    )
                    .map_err(|err| format!("Failed to mark existing word favorite: {err}"))?;
                }
                skipped_count += 1;
            }
        }

        tx.execute(
            "UPDATE decks SET word_count = (SELECT COUNT(*) FROM words WHERE deck_id = ?1) WHERE id = ?1",
            params![deck_id],
        )
        .map_err(|err| format!("Failed to refresh deck word count: {err}"))?;

        let validated_mode = mode
            .map(str::trim)
            .filter(|m| {
                matches!(
                    *m,
                    "dictation" | "listening" | "copy" | "cloze" | "mistake" | "weakness"
                )
            })
            .unwrap_or("");

        if activate_for_practice {
            tx.execute(
                "INSERT INTO app_state (key, value) VALUES ('active_deck_id', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![deck_id],
            )
            .map_err(|err| format!("Failed to activate imported deck: {err}"))?;
            tx.execute(
                "INSERT INTO app_state (key, value) VALUES ('current_word_id', '')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .map_err(|err| format!("Failed to clear cursor for imported deck: {err}"))?;
            if !validated_mode.is_empty() {
                tx.execute(
                    "INSERT INTO app_state (key, value) VALUES ('active_mode', ?1)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    params![validated_mode],
                )
                .map_err(|err| format!("Failed to update active mode: {err}"))?;
            }
        }

        tx.commit()
            .map_err(|err| format!("Failed to commit MCP import transaction: {err}"))?;

        let sync_kind = if deck_id == "personal" { "wordbook" } else { "import" };
        let _ = self.record_external_sync_event(
            sync_kind,
            &deck_id,
            &final_name,
            validated_mode,
            if imported_count > 0 { imported_count } else { skipped_count },
            activate_for_practice,
        );

        Ok(ImportOutcome {
            deck_id,
            deck_name: final_name,
            imported_count,
            skipped_count,
            format: format.to_owned(),
        })
    }

    pub fn set_practice_target(
        &self,
        deck_ref: &str,
        mode: Option<&str>,
    ) -> Result<SessionState, String> {
        let (deck_id, deck_name) = self
            .resolve_existing_deck(deck_ref)?
            .ok_or_else(|| format!("Deck not found: {deck_ref}"))?;

        let validated_mode = match mode.map(str::trim).filter(|m| !m.is_empty()) {
            Some(m)
                if matches!(
                    m,
                    "dictation" | "listening" | "copy" | "cloze" | "mistake" | "weakness"
                ) =>
            {
                m
            }
            Some(other) => {
                return Err(format!(
                    "Invalid practice mode '{other}'. Expected one of: dictation, listening, copy, cloze, mistake, weakness"
                ));
            }
            None => "",
        };

        self.set_state("active_deck_id", &deck_id)?;
        self.set_state("current_word_id", "")?;
        if !validated_mode.is_empty() {
            self.set_state("active_mode", validated_mode)?;
        }
        let _ = self.record_external_sync_event(
            "practice_target",
            &deck_id,
            &deck_name,
            validated_mode,
            0,
            true,
        );
        self.get_session_state()
    }

    pub fn import_text_deck(
        &mut self,
        deck_name: &str,
        format: &str,
        raw_content: &str,
    ) -> Result<ImportOutcome, String> {
        let normalized_format = format.trim().to_ascii_lowercase();
        let detected = if normalized_format == "auto" || normalized_format.is_empty() {
            let trimmed = raw_content.trim_start();
            if trimmed.starts_with('[') || trimmed.starts_with('{') {
                "json"
            } else if trimmed.starts_with('|') || trimmed.starts_with('-') || trimmed.starts_with('*') || trimmed.starts_with('#') {
                "markdown"
            } else {
                "csv"
            }
        } else {
            normalized_format.as_str()
        };

        let words = match detected {
            "json" => parse_json_words(raw_content)?,
            "csv" | "tsv" => parse_csv_words(raw_content)?,
            "md" | "markdown" => parse_markdown_words(raw_content)?,
            other => return Err(format!("Unsupported text import format: {other}")),
        };
        self.insert_imported_words(deck_name, detected, words)
    }

    pub fn import_apkg_deck(&mut self, deck_name: &str, bytes: &[u8]) -> Result<ImportOutcome, String> {
        let words = parse_apkg_bytes(bytes)?;
        self.insert_imported_words(deck_name, "apkg", words)
    }

    pub fn export_deck(&self, deck_id: &str, format: &str) -> Result<ExportPayload, String> {
        let deck_name: String = self
            .conn
            .query_row("SELECT name FROM decks WHERE id = ?1", params![deck_id], |row| row.get(0))
            .map_err(|err| format!("Deck not found ({deck_id}): {err}"))?;

        let export_sql = format!(
            "SELECT {WORD_CARD_COLUMNS}
             FROM words w
             JOIN fsrs_cards c ON c.word_id = w.id
             WHERE w.deck_id = ?1
             ORDER BY w.rowid ASC"
        );
        let mut stmt = self
            .conn
            .prepare(&export_sql)
            .map_err(|err| format!("Failed to query deck words for export: {err}"))?;
        let rows = stmt
            .query_map(params![deck_id], Self::map_word_row)
            .map_err(|err| format!("Failed to read deck words for export: {err}"))?;
        let mut words = Vec::new();
        for row in rows {
            words.push(row.map_err(|err| format!("Failed to decode word for export: {err}"))?);
        }

        let slug = sanitize_slug(deck_id);
        let (filename, content) = if format.eq_ignore_ascii_case("csv") {
            (format!("voca-{slug}.csv"), export_words_csv(&words))
        } else {
            (
                format!("voca-{slug}.json"),
                export_words_json(&deck_name, &words)?,
            )
        };
        Ok(ExportPayload {
            filename,
            content,
            word_count: words.len() as u32,
        })
    }

    fn compute_key_stats(&self) -> Result<Vec<KeyStatSummary>, String> {
        let mut stmt = self
            .conn
            .prepare("SELECT expected_char, actual_char, latency_ms, is_correct FROM key_stats")
            .map_err(|err| format!("Failed to query key stats: {err}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, i64>(3)? != 0,
                ))
            })
            .map_err(|err| format!("Failed to read key stats: {err}"))?;

        struct KeyAccum {
            total: u32,
            errors: u32,
            latency_sum: u64,
            mistakes: HashMap<String, u32>,
        }
        let mut map: HashMap<String, KeyAccum> = HashMap::new();
        for row in rows {
            let Ok((expected, actual, latency, is_correct)) = row else {
                continue;
            };
            let key = expected.to_ascii_lowercase();
            if key.len() != 1 || !key.chars().all(|ch| ch.is_ascii_alphabetic()) {
                continue;
            }
            let entry = map.entry(key).or_insert(KeyAccum {
                total: 0,
                errors: 0,
                latency_sum: 0,
                mistakes: HashMap::new(),
            });
            entry.total += 1;
            entry.latency_sum += latency.max(0) as u64;
            if !is_correct {
                entry.errors += 1;
                if !actual.is_empty() {
                    *entry.mistakes.entry(actual).or_insert(0) += 1;
                }
            }
        }

        let mut summaries: Vec<KeyStatSummary> = map
            .into_iter()
            .map(|(key, acc)| {
                let common_mistake = acc
                    .mistakes
                    .into_iter()
                    .max_by_key(|(_, cnt)| *cnt)
                    .map(|(ch, _)| ch);
                let avg_latency_ms = if acc.total > 0 {
                    acc.latency_sum as f64 / acc.total as f64
                } else {
                    0.0
                };
                let error_rate = if acc.total > 0 {
                    (acc.errors as f64 / acc.total as f64) * 100.0
                } else {
                    0.0
                };
                KeyStatSummary {
                    key,
                    avg_latency_ms: (avg_latency_ms * 10.0).round() / 10.0,
                    error_rate: (error_rate * 10.0).round() / 10.0,
                    total_count: acc.total,
                    error_count: acc.errors,
                    common_mistake,
                }
            })
            .collect();
        summaries.sort_by(|left, right| left.key.cmp(&right.key));
        Ok(summaries)
    }

    fn compute_weak_bigrams(&self) -> Result<Vec<BigramWeakness>, String> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT COALESCE(word_id, ''), expected_char, latency_ms, is_correct
                 FROM key_stats ORDER BY id ASC",
            )
            .map_err(|err| format!("Failed to query bigram telemetry: {err}"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, i64>(3)? != 0,
                ))
            })
            .map_err(|err| format!("Failed to read bigram telemetry: {err}"))?;

        struct BigramAcc {
            errors: u32,
            total: u32,
            latency_sum: u64,
        }
        let mut acc_map: HashMap<String, BigramAcc> = HashMap::new();
        let mut prev_word = String::new();
        let mut prev_char: Option<char> = None;

        for row in rows {
            let Ok((word_id, expected, latency, is_correct)) = row else {
                continue;
            };
            let Some(curr_char) = expected.chars().next().map(|ch| ch.to_ascii_lowercase()) else {
                continue;
            };
            if !curr_char.is_ascii_alphabetic() {
                prev_char = None;
                continue;
            }
            if word_id == prev_word {
                if let Some(prev) = prev_char {
                    let bigram = format!("{prev}{curr_char}");
                    let entry = acc_map.entry(bigram).or_insert(BigramAcc {
                        errors: 0,
                        total: 0,
                        latency_sum: 0,
                    });
                    entry.total += 1;
                    entry.latency_sum += latency.max(0) as u64;
                    if !is_correct {
                        entry.errors += 1;
                    }
                }
            }
            prev_word = word_id;
            prev_char = Some(curr_char);
        }

        let mut all_spellings = Vec::new();
        {
            let mut word_stmt = self
                .conn
                .prepare("SELECT DISTINCT spelling FROM words ORDER BY spelling ASC")
                .map_err(|err| format!("Failed to query spellings for bigrams: {err}"))?;
            let word_rows = word_stmt
                .query_map([], |row| row.get::<_, String>(0))
                .map_err(|err| format!("Failed to read spellings: {err}"))?;
            for item in word_rows {
                if let Ok(spelling) = item {
                    all_spellings.push(spelling);
                }
            }
        }

        let mut ranked: Vec<(f64, BigramWeakness)> = acc_map
            .into_iter()
            .filter(|(_, acc)| acc.errors > 0 || acc.latency_sum / (acc.total.max(1) as u64) >= 240)
            .map(|(bigram, acc)| {
                let avg_latency = acc.latency_sum as f64 / acc.total.max(1) as f64;
                let score = (acc.errors as f64) * 180.0 + avg_latency;
                let sample_words: Vec<String> = all_spellings
                    .iter()
                    .filter(|word| word.contains(&bigram))
                    .take(3)
                    .cloned()
                    .collect();
                (
                    score,
                    BigramWeakness {
                        bigram,
                        error_count: acc.errors,
                        avg_latency_ms: (avg_latency * 10.0).round() / 10.0,
                        sample_words,
                    },
                )
            })
            .collect();

        ranked.sort_by(|left, right| {
            right
                .0
                .partial_cmp(&left.0)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| left.1.bigram.cmp(&right.1.bigram))
        });
        Ok(ranked.into_iter().take(5).map(|(_, item)| item).collect())
    }

    pub fn get_stats_dashboard(&self) -> Result<StatsDashboard, String> {
        let now = now_unix_ms();
        let session = self.get_session_state()?;

        let mut day_buckets: HashMap<String, (u32, HashSet<String>, f64)> = HashMap::new();
        let mut wpm_trend = Vec::new();
        let mut acc_sum = 0.0;
        let mut acc_count = 0u32;

        {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT word_id, rating, wpm, accuracy, reviewed_at
                     FROM review_logs ORDER BY reviewed_at DESC",
                )
                .map_err(|err| format!("Failed to query review history: {err}"))?;
            let rows = stmt
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, f64>(2)?,
                        row.get::<_, f64>(3)?,
                        row.get::<_, i64>(4)?,
                    ))
                })
                .map_err(|err| format!("Failed to read review history: {err}"))?;

            let mut recent_raw = Vec::new();
            for row in rows {
                let Ok((word_id, rating, wpm, accuracy, reviewed_at)) = row else {
                    continue;
                };
                let date_key = local_date_key(reviewed_at);
                let bucket = day_buckets
                    .entry(date_key)
                    .or_insert_with(|| (0, HashSet::new(), 0.0));
                bucket.0 += 1;
                if rating >= 3 {
                    bucket.1.insert(word_id);
                }
                bucket.2 += accuracy;

                acc_sum += accuracy;
                acc_count += 1;
                if recent_raw.len() < 30 {
                    recent_raw.push((wpm, accuracy, reviewed_at));
                }
            }
            recent_raw.reverse();
            for (idx, (wpm, accuracy, reviewed_at)) in recent_raw.into_iter().enumerate() {
                wpm_trend.push(WpmPoint {
                    index: (idx + 1) as u32,
                    label: format!("#{}", idx + 1),
                    wpm: (wpm * 10.0).round() / 10.0,
                    accuracy: (accuracy * 10.0).round() / 10.0,
                    reviewed_at,
                });
            }
        }

        let today = Local
            .timestamp_millis_opt(now)
            .single()
            .unwrap_or_else(Local::now)
            .date_naive();
        let weekday_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        let days_since_monday = today.weekday().num_days_from_monday() as i64;
        let grid_start = today - Duration::days(days_since_monday + 11 * 7);
        let mut heatmap = Vec::with_capacity(84);
        for offset in 0..84i64 {
            let day = grid_start + Duration::days(offset);
            let date_str = day.format("%Y-%m-%d").to_string();
            let week_col = format!("W{:02}", (offset / 7) + 1);
            let weekday_label = weekday_names[(offset % 7) as usize].to_owned();
            let (count, mastered_count, accuracy) = if let Some((cnt, mastered_set, sum_acc)) =
                day_buckets.get(&date_str)
            {
                let mean_acc = if *cnt > 0 { sum_acc / (*cnt as f64) } else { 0.0 };
                (*cnt, mastered_set.len() as u32, (mean_acc * 10.0).round() / 10.0)
            } else {
                (0, 0, 0.0)
            };
            heatmap.push(HeatmapDay {
                date: date_str,
                week: week_col,
                weekday: weekday_label,
                count,
                review_count: count,
                mastered_count,
                accuracy,
            });
        }

        let decks = self.list_decks()?;
        let deck_progress = decks
            .into_iter()
            .filter(|deck| deck.word_count > 0)
            .map(|deck| DeckProgressBar {
                deck_id: deck.id,
                deck_name: deck.name,
                new_count: deck.new_count,
                learning_count: deck.learning_count,
                mastered_count: deck.mastered_count,
            })
            .collect();

        let avg_accuracy = if acc_count > 0 {
            ((acc_sum / acc_count as f64) * 10.0).round() / 10.0
        } else {
            100.0
        };

        Ok(StatsDashboard {
            streak_days: session.streak_days,
            total_reviews: session.total_reviews,
            today_completed: session.today_completed,
            daily_goal: session.daily_goal,
            best_combo: session.best_combo,
            avg_wpm: (session.avg_wpm_7d * 10.0).round() / 10.0,
            avg_accuracy,
            heatmap,
            wpm_trend,
            deck_progress,
            key_stats: self.compute_key_stats()?,
            weak_bigrams: self.compute_weak_bigrams()?,
        })
    }

    fn audio_cache_root(&self) -> PathBuf {
        if let Some(dir) = &self.db_dir {
            dir.join("audio_cache")
        } else {
            std::env::temp_dir().join("voca_audio_cache")
        }
    }

    fn audio_file_path(&self, accent: &str, word: &str) -> PathBuf {
        let safe_accent = if accent.eq_ignore_ascii_case("uk") { "uk" } else { "us" };
        let safe_word = sanitize_slug(word);
        self.audio_cache_root()
            .join(safe_accent)
            .join(format!("{safe_word}.mp3"))
    }

    pub fn get_cached_audio_url(&self, accent: &str, word: &str) -> Option<String> {
        let path = self.audio_file_path(accent, word);
        if path.is_file() {
            Some(format!("file://{}", path.display()))
        } else {
            None
        }
    }

    pub fn save_cached_audio(
        &self,
        accent: &str,
        word: &str,
        bytes: &[u8],
        max_cache_mb: u32,
    ) -> Result<String, String> {
        if bytes.is_empty() {
            return Err("Refused to cache empty audio payload".to_owned());
        }
        let path = self.audio_file_path(accent, word);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|err| format!("Failed to create audio cache directory: {err}"))?;
        }
        std::fs::write(&path, bytes)
            .map_err(|err| format!("Failed to write cached audio file: {err}"))?;
        self.enforce_audio_cache_limit((max_cache_mb.max(5) as u64) * 1024 * 1024)?;
        Ok(format!("file://{}", path.display()))
    }

    fn collect_audio_files(&self) -> Vec<(PathBuf, u64, SystemTime)> {
        let root = self.audio_cache_root();
        let mut files = Vec::new();
        for sub in ["us", "uk"] {
            let dir = root.join(sub);
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file() {
                        let modified = meta.modified().unwrap_or(UNIX_EPOCH);
                        files.push((path, meta.len(), modified));
                    }
                }
            }
        }
        files
    }

    fn enforce_audio_cache_limit(&self, max_bytes: u64) -> Result<(), String> {
        let mut files = self.collect_audio_files();
        let mut total: u64 = files.iter().map(|(_, size, _)| *size).sum();
        if total <= max_bytes {
            return Ok(());
        }
        files.sort_by_key(|(_, _, modified)| *modified);
        for (path, size, _) in files {
            if total <= max_bytes {
                break;
            }
            if std::fs::remove_file(&path).is_ok() {
                total = total.saturating_sub(size);
            }
        }
        Ok(())
    }

    pub fn audio_cache_status(&self) -> AudioCacheStatus {
        let files = self.collect_audio_files();
        let total_bytes: u64 = files.iter().map(|(_, size, _)| *size).sum();
        AudioCacheStatus {
            cache_dir: self.audio_cache_root().display().to_string(),
            file_count: files.len() as u32,
            total_bytes,
        }
    }

    pub fn clear_audio_cache(&self) -> Result<AudioCacheStatus, String> {
        let files = self.collect_audio_files();
        for (path, _, _) in files {
            let _ = std::fs::remove_file(path);
        }
        Ok(self.audio_cache_status())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::KeyEventInput;

    #[test]
    fn persists_progress_and_restores_across_sqlite_restart() {
        let stamp = now_unix_ms();
        let temp_dir = std::env::temp_dir().join(format!("voca_db_restart_{}_{}", std::process::id(), stamp));
        let db_file = temp_dir.join("vocab.db");

        let practiced_word_id: String;
        let next_word_id: String;
        {
            let mut db = VocabDb::open(Some(&db_file)).unwrap();
            let decks = db.list_decks().unwrap();
            assert!(decks.iter().any(|deck| deck.id == "programming" && deck.word_count >= 20));

            let queue = db.get_practice_queue("programming", "dictation", 20).unwrap();
            assert!(queue.len() >= 2);
            practiced_word_id = queue[0].id.clone();
            next_word_id = queue[1].id.clone();

            let review = ReviewInput {
                word_id: practiced_word_id.clone(),
                mode: "dictation".to_owned(),
                mistake_count: 0,
                hint_used: false,
                skipped: false,
                duration_ms: 1400,
                wpm: 72.0,
                accuracy: 100.0,
                combo_at_end: 1,
                manual_rating: None,
                key_events: vec![
                    KeyEventInput { expected_char: "a".into(), actual_char: "a".into(), latency_ms: 110, is_correct: true },
                    KeyEventInput { expected_char: "l".into(), actual_char: "k".into(), latency_ms: 280, is_correct: false },
                ],
            };
            let outcome = db.record_review(&review).unwrap();
            assert_eq!(outcome.rating_label, "easy");
            assert_eq!(outcome.today_completed, 1);
            assert_eq!(outcome.combo, 1);

            db.save_session_cursor("programming", "copy", Some(&next_word_id), 1)
                .unwrap();
            db.set_daily_goal(35).unwrap();
        }

        {
            let db = VocabDb::open(Some(&db_file)).unwrap();
            let state = db.get_session_state().unwrap();
            assert_eq!(state.active_deck_id, "programming");
            assert_eq!(state.active_mode, "copy");
            assert_eq!(state.current_word_id.as_deref(), Some(next_word_id.as_str()));
            assert_eq!(state.daily_goal, 35);
            assert_eq!(state.today_completed, 1);
            assert_eq!(state.combo, 1);
            assert_eq!(state.best_combo, 1);
            assert_eq!(state.total_reviews, 1);

            let resumed_queue = db.get_practice_queue("programming", "copy", 20).unwrap();
            assert_eq!(resumed_queue[0].id, next_word_id);

            let practiced = db.get_word(&practiced_word_id).unwrap().unwrap();
            assert_eq!(practiced.reps, 1);
            assert_eq!(practiced.fsrs_state, "review");

            let stats = db.get_stats_dashboard().unwrap();
            assert_eq!(stats.total_reviews, 1);
            assert_eq!(stats.wpm_trend.len(), 1);
            assert!(!stats.key_stats.is_empty());
        }

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn mistake_loop_override_clipboard_and_weakness_drill() {
        let mut db = VocabDb::open(None).unwrap();
        let queue = db.get_practice_queue("cet4", "dictation", 10).unwrap();
        let first_id = queue[0].id.clone();

        let review = ReviewInput {
            word_id: first_id.clone(),
            mode: "dictation".to_owned(),
            mistake_count: 2,
            hint_used: true,
            skipped: false,
            duration_ms: 4200,
            wpm: 25.0,
            accuracy: 78.0,
            combo_at_end: 0,
            manual_rating: None,
            key_events: vec![
                KeyEventInput { expected_char: "i".into(), actual_char: "i".into(), latency_ms: 140, is_correct: true },
                KeyEventInput { expected_char: "e".into(), actual_char: "i".into(), latency_ms: 360, is_correct: false },
            ],
        };
        let outcome = db.record_review(&review).unwrap();
        assert_eq!(outcome.rating_label, "again");
        assert!(outcome.requeue);

        let mistakes = db.get_practice_queue("cet4", "mistake", 10).unwrap();
        assert!(mistakes.iter().any(|card| card.id == first_id));

        let overridden = db.override_last_review(&first_id, 4).unwrap();
        assert_eq!(overridden.rating_label, "easy");
        assert!(!overridden.requeue);

        let captured = db.capture_clipboard_word("  algorithmic  ").unwrap();
        assert_eq!(captured.deck_id, "personal");
        assert_eq!(captured.spelling, "algorithmic");
        assert!(!captured.already_existed);

        let drill = db.generate_weakness_drill(20).unwrap();
        assert_eq!(drill.len(), 20);
    }

    #[test]
    fn builtin_words_have_non_spoiling_english_meanings_and_legacy_db_migrates() {
        let total_builtin: usize = BUILTIN_DECKS.iter().map(|deck| deck.words.len()).sum();
        assert_eq!(total_builtin, 60);
        for deck in BUILTIN_DECKS {
            for word in deck.words {
                assert!(!word.meaning_en.trim().is_empty(), "missing meaning_en for {}", word.spelling);
                assert!(
                    !word.meaning_en.to_ascii_lowercase().contains(&word.spelling.to_ascii_lowercase()),
                    "meaning_en spoils target word {}: {}",
                    word.spelling,
                    word.meaning_en
                );
            }
        }

        let stamp = now_unix_ms();
        let temp_dir = std::env::temp_dir().join(format!("voca_db_legacy_{}_{}", std::process::id(), stamp));
        std::fs::create_dir_all(&temp_dir).unwrap();
        let db_file = temp_dir.join("legacy.db");
        {
            let conn = Connection::open(&db_file).unwrap();
            conn.execute_batch(
                "
                CREATE TABLE decks (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    source TEXT NOT NULL DEFAULT 'builtin',
                    language TEXT NOT NULL DEFAULT 'en',
                    word_count INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL
                );
                CREATE TABLE words (
                    id TEXT PRIMARY KEY,
                    deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
                    spelling TEXT NOT NULL,
                    phonetic_us TEXT NOT NULL DEFAULT '',
                    phonetic_uk TEXT NOT NULL DEFAULT '',
                    meaning_zh TEXT NOT NULL DEFAULT '',
                    pos TEXT NOT NULL DEFAULT '',
                    example_en TEXT NOT NULL DEFAULT '',
                    example_zh TEXT NOT NULL DEFAULT '',
                    audio_us_url TEXT NOT NULL DEFAULT '',
                    audio_uk_url TEXT NOT NULL DEFAULT '',
                    is_favorite INTEGER NOT NULL DEFAULT 0,
                    favorited_at INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(deck_id, spelling)
                );
                CREATE TABLE fsrs_cards (
                    word_id TEXT PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
                    state TEXT NOT NULL DEFAULT 'new',
                    stability REAL NOT NULL DEFAULT 0.0,
                    difficulty REAL NOT NULL DEFAULT 0.0,
                    elapsed_days REAL NOT NULL DEFAULT 0.0,
                    scheduled_days REAL NOT NULL DEFAULT 0.0,
                    reps INTEGER NOT NULL DEFAULT 0,
                    lapses INTEGER NOT NULL DEFAULT 0,
                    due_at INTEGER NOT NULL DEFAULT 0,
                    last_review_at INTEGER NOT NULL DEFAULT 0
                );
                INSERT INTO decks (id, name, source, language, word_count, created_at)
                VALUES ('programming', '编程高频词', 'builtin', 'en', 1, 1000);
                INSERT INTO words (id, deck_id, spelling, meaning_zh, pos)
                VALUES ('programming:algorithm', 'programming', 'algorithm', '算法；计算规则', 'n.');
                INSERT INTO fsrs_cards (word_id, state, stability, reps)
                VALUES ('programming:algorithm', 'review', 5.5, 3);
                ",
            )
            .unwrap();
        }

        let db = VocabDb::open(Some(&db_file)).unwrap();
        let migrated = db.get_word("programming:algorithm").unwrap().unwrap();
        assert_eq!(migrated.meaning_en, "step-by-step procedure for solving a problem");
        assert_eq!(migrated.reps, 3);
        assert_eq!(migrated.fsrs_state, "review");

        let hits = db.search_words("step-by-step", 10).unwrap();
        assert!(hits.iter().any(|hit| hit.spelling == "algorithm"));

        let csv = db.export_deck("programming", "csv").unwrap();
        assert!(csv.content.starts_with("spelling,meaning_en,meaning_zh,"));
        assert!(csv.content.contains("step-by-step procedure for solving a problem"));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn new_db_defaults_to_cet4_first_while_existing_db_preserves_deck() {
        let stamp = now_unix_ms();
        let temp_dir =
            std::env::temp_dir().join(format!("voca_default_cet4_{}_{}", std::process::id(), stamp));
        let db_file = temp_dir.join("vocab.db");

        {
            let db = VocabDb::open(Some(&db_file)).unwrap();
            let state = db.get_session_state().unwrap();
            assert_eq!(state.active_deck_id, "cet4");

            let decks = db.list_decks().unwrap();
            assert!(!decks.is_empty());
            assert_eq!(decks[0].id, "cet4");

            db.save_session_cursor("programming", "dictation", None, 0)
                .unwrap();
        }

        {
            let reopened = VocabDb::open(Some(&db_file)).unwrap();
            let state = reopened.get_session_state().unwrap();
            assert_eq!(state.active_deck_id, "programming");

            let decks = reopened.list_decks().unwrap();
            assert_eq!(decks[0].id, "cet4");
        }

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn queue_excludes_future_mastered_words_and_never_restores_completed_cursor() {
        let mut db = VocabDb::open(None).unwrap();
        let initial = db.get_practice_queue("gre", "dictation", 60).unwrap();
        assert_eq!(initial.len(), 8);

        // Complete the first 3 words with Easy (due days in the future).
        for card in initial.iter().take(3) {
            let outcome = db
                .record_review(&ReviewInput {
                    word_id: card.id.clone(),
                    mode: "dictation".to_owned(),
                    mistake_count: 0,
                    hint_used: false,
                    skipped: false,
                    duration_ms: 900,
                    wpm: 75.0,
                    accuracy: 100.0,
                    combo_at_end: 1,
                    manual_rating: Some(4),
                    key_events: vec![],
                })
                .unwrap();
            assert!(!outcome.requeue);
        }

        // Even if cursor still points at an already-mastered word, it must NOT bounce back.
        db.save_session_cursor("gre", "dictation", Some(&initial[0].id), 3)
            .unwrap();
        let remaining = db.get_practice_queue("gre", "dictation", 60).unwrap();
        assert_eq!(remaining.len(), 5);
        for done in initial.iter().take(3) {
            assert!(
                !remaining.iter().any(|c| c.id == done.id),
                "already-mastered future card {} should not reappear in active queue",
                done.id
            );
        }

        // Complete the remaining 5 words.
        for card in initial.iter().skip(3) {
            db.record_review(&ReviewInput {
                word_id: card.id.clone(),
                mode: "dictation".to_owned(),
                mistake_count: 0,
                hint_used: false,
                skipped: false,
                duration_ms: 900,
                wpm: 75.0,
                accuracy: 100.0,
                combo_at_end: 2,
                manual_rating: Some(4),
                key_events: vec![],
            })
            .unwrap();
        }
        // Cursor left on last word must not bounce it back into an empty caught-up queue.
        db.save_session_cursor("gre", "dictation", Some(&initial[7].id), 8)
            .unwrap();
        let caught_up = db.get_practice_queue("gre", "dictation", 60).unwrap();
        assert!(caught_up.is_empty());

        // Explicit review-ahead returns all 8 words ordered oldest-reviewed first.
        let ahead = db.get_practice_queue("gre", "ahead", 60).unwrap();
        assert_eq!(ahead.len(), 8);
        assert_eq!(ahead[0].id, initial[0].id);
        assert_eq!(ahead[7].id, initial[7].id);
    }

    #[test]
    fn wordbook_merges_favorites_and_mistakes_chronologically_with_filters_and_dedup() {
        let mut db = VocabDb::open(None).unwrap();
        assert!(db.list_wordbook("all", "desc", "", 100).unwrap().is_empty());

        // 1) Favorite "achieve" -> copied into personal deck too, must still deduplicate to 1 row.
        assert!(db.toggle_favorite("cet4:achieve").unwrap());
        let after_fav = db.list_wordbook("all", "desc", "", 100).unwrap();
        assert_eq!(after_fav.len(), 1);
        assert_eq!(after_fav[0].spelling, "achieve");
        assert!(after_fav[0].is_favorite);
        assert!(!after_fav[0].is_mistake);
        assert!(!after_fav[0].phonetic_us.is_empty());
        assert_eq!(after_fav[0].date_key.len(), 10);

        // Stamp "achieve" slightly earlier so chronological sort ordering is deterministic.
        let earlier = after_fav[0].recorded_at - 120_000;
        db.conn
            .execute(
                "UPDATE words SET favorited_at = ?1 WHERE spelling = 'achieve'",
                params![earlier],
            )
            .unwrap();

        // 2) Record a mistake on "believe".
        db.record_review(&ReviewInput {
            word_id: "cet4:believe".to_owned(),
            mode: "dictation".to_owned(),
            mistake_count: 2,
            hint_used: false,
            skipped: false,
            duration_ms: 1400,
            wpm: 45.0,
            accuracy: 78.0,
            combo_at_end: 0,
            manual_rating: None,
            key_events: vec![],
        })
        .unwrap();

        // Newest-first puts "believe" before "achieve"; oldest-first reverses them.
        let desc = db.list_wordbook("all", "desc", "", 100).unwrap();
        assert_eq!(desc.len(), 2);
        assert_eq!(desc[0].spelling, "believe");
        assert!(desc[0].is_mistake);
        assert!(!desc[0].is_favorite);
        assert_eq!(desc[0].mistake_count, 2);
        assert_eq!(desc[1].spelling, "achieve");

        let asc = db.list_wordbook("all", "asc", "", 100).unwrap();
        assert_eq!(asc.len(), 2);
        assert_eq!(asc[0].spelling, "achieve");
        assert_eq!(asc[1].spelling, "believe");

        // Filters isolate favorites vs mistakes cleanly.
        let favs = db.list_wordbook("favorites", "desc", "", 100).unwrap();
        assert_eq!(favs.len(), 1);
        assert_eq!(favs[0].spelling, "achieve");

        let mistakes = db.list_wordbook("mistakes", "desc", "", 100).unwrap();
        assert_eq!(mistakes.len(), 1);
        assert_eq!(mistakes[0].spelling, "believe");

        // Favoriting "believe" merges both flags onto a single deduplicated row.
        assert!(db.toggle_favorite("cet4:believe").unwrap());
        let merged = db.list_wordbook("all", "desc", "", 100).unwrap();
        assert_eq!(merged.len(), 2);
        let believe_entry = merged.iter().find(|e| e.spelling == "believe").unwrap();
        assert!(believe_entry.is_favorite);
        assert!(believe_entry.is_mistake);
        assert_eq!(believe_entry.mistake_count, 2);

        // Search works by spelling, Chinese meaning, and IPA phonetic.
        let by_zh = db.list_wordbook("all", "desc", "相信", 100).unwrap();
        assert_eq!(by_zh.len(), 1);
        assert_eq!(by_zh[0].spelling, "believe");

        let by_ipa = db.list_wordbook("all", "desc", "tʃiːv", 100).unwrap();
        assert_eq!(by_ipa.len(), 1);
        assert_eq!(by_ipa[0].spelling, "achieve");
    }
}
