//! Voca Model Context Protocol (MCP) stdio JSON-RPC 2.0 server.
//!
//! Lets external AI agents inspect the user's current Voca memorization status,
//! decks, individual word FSRS progress, and chronological wordbook, and import
//! new vocabulary or switch practice targets directly into Voca's SQLite store.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::db::VocabDb;
use crate::importer::{
    parse_csv_words, parse_json_words, parse_markdown_words, ImportedWord,
};

const APP_BUNDLE_ID: &str = "com.voca.desktop";
const DEFAULT_PROTOCOL_VERSION: &str = "2024-11-05";
const SERVER_NAME: &str = "voca-mcp";
const SERVER_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Resolves Voca's SQLite database path from CLI override, `VOCA_DB_PATH`, or OS app data dir.
pub fn resolve_default_db_path(explicit: Option<&str>) -> PathBuf {
    if let Some(raw) = explicit.map(str::trim).filter(|val| !val.is_empty()) {
        return PathBuf::from(raw);
    }
    if let Ok(env_path) = std::env::var("VOCA_DB_PATH") {
        let trimmed = env_path.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    default_platform_data_dir().join("vocab.db")
}

fn default_platform_data_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join(APP_BUNDLE_ID);
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join(APP_BUNDLE_ID);
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join(APP_BUNDLE_ID);
        }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Ok(xdg) = std::env::var("XDG_DATA_HOME")
            && !xdg.trim().is_empty()
        {
            return PathBuf::from(xdg).join(APP_BUNDLE_ID);
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join(".local")
                .join("share")
                .join(APP_BUNDLE_ID);
        }
    }
    PathBuf::from(".").join(APP_BUNDLE_ID)
}

/// Stateful MCP JSON-RPC handler backed by `VocabDb`.
pub struct McpServer {
    db: VocabDb,
}

impl McpServer {
    /// Opens a Voca SQLite database (or in-memory store when `db_path` is `None`).
    pub fn open(db_path: Option<&Path>) -> Result<Self, String> {
        let db = VocabDb::open(db_path)?;
        Ok(Self { db })
    }

    /// Runs the line-delimited JSON-RPC 2.0 loop over arbitrary reader/writer streams.
    pub fn serve_stdio<R: BufRead, W: Write>(&mut self, reader: R, mut writer: W) -> Result<(), String> {
        for line_res in reader.lines() {
            let line = line_res.map_err(|err| format!("Failed to read stdin: {err}"))?;
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Some(response) = self.handle_line(trimmed) {
                let encoded = serde_json::to_string(&response)
                    .map_err(|err| format!("Failed to serialize MCP response: {err}"))?;
                writeln!(writer, "{encoded}")
                    .map_err(|err| format!("Failed to write stdout: {err}"))?;
                writer
                    .flush()
                    .map_err(|err| format!("Failed to flush stdout: {err}"))?;
            }
        }
        Ok(())
    }

    /// Processes a single JSON-RPC request line and returns an optional JSON-RPC response.
    pub fn handle_line(&mut self, line: &str) -> Option<Value> {
        let req: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(err) => {
                return Some(json_rpc_error(
                    Value::Null,
                    -32700,
                    &format!("Parse error: {err}"),
                ));
            }
        };

        let id = req.get("id").cloned();
        let method = match req.get("method").and_then(|v| v.as_str()) {
            Some(m) => m,
            None => {
                return id.map(|req_id| {
                    json_rpc_error(req_id, -32600, "Invalid Request: missing method")
                });
            }
        };
        let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

        // JSON-RPC notifications have no "id" and must not produce a response.
        if id.is_none() || method.starts_with("notifications/") {
            return None;
        }
        let req_id = id.unwrap_or(Value::Null);

        match method {
            "initialize" => {
                let requested = params
                    .get("protocolVersion")
                    .and_then(|v| v.as_str())
                    .unwrap_or(DEFAULT_PROTOCOL_VERSION);
                let negotiated = match requested {
                    "2025-06-18" | "2025-03-26" | "2024-11-05" => requested,
                    _ => DEFAULT_PROTOCOL_VERSION,
                };
                Some(json_rpc_ok(
                    req_id,
                    json!({
                        "protocolVersion": negotiated,
                        "capabilities": {
                            "tools": {},
                            "resources": {}
                        },
                        "serverInfo": {
                            "name": SERVER_NAME,
                            "version": SERVER_VERSION
                        },
                        "instructions": "Voca is a local spaced-repetition typing vocabulary trainer. Use get_study_status, list_decks, list_words, and get_wordbook to inspect what the user is currently studying, which words are mastered/due/missed, and their chronological wordbook. Use import_words, add_to_wordbook, and set_practice_target to import new vocabulary (with phonetics, definitions, and examples) directly into Voca so the user can immediately practice and memorize them."
                    }),
                ))
            }
            "ping" => Some(json_rpc_ok(req_id, json!({}))),
            "tools/list" => Some(json_rpc_ok(req_id, json!({ "tools": tool_definitions() }))),
            "tools/call" => {
                let name = params
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let args = params
                    .get("arguments")
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                let result = self.dispatch_tool(name, &args);
                Some(json_rpc_ok(req_id, result))
            }
            "resources/list" => Some(json_rpc_ok(
                req_id,
                json!({
                    "resources": [
                        {
                            "uri": "voca://status",
                            "name": "Voca Study Status",
                            "description": "Live JSON snapshot of Voca study progress, daily goal, due counts, decks, and upcoming queue.",
                            "mimeType": "application/json"
                        },
                        {
                            "uri": "voca://wordbook",
                            "name": "Voca Chronological Wordbook",
                            "description": "Recent saved favorites and practiced mistake words ordered chronologically with phonetics and meanings.",
                            "mimeType": "application/json"
                        }
                    ]
                }),
            )),
            "resources/read" => {
                let uri = params.get("uri").and_then(|v| v.as_str()).unwrap_or("");
                match self.read_resource(uri) {
                    Ok(content) => Some(json_rpc_ok(
                        req_id,
                        json!({
                            "contents": [{
                                "uri": uri,
                                "mimeType": "application/json",
                                "text": content
                            }]
                        }),
                    )),
                    Err(err) => Some(json_rpc_error(req_id, -32602, &err)),
                }
            }
            other => Some(json_rpc_error(
                req_id,
                -32601,
                &format!("Method not found: {other}"),
            )),
        }
    }

    fn read_resource(&self, uri: &str) -> Result<String, String> {
        match uri {
            "voca://status" => {
                let snapshot = self.build_study_status()?;
                serde_json::to_string_pretty(&snapshot)
                    .map_err(|err| format!("Failed to serialize status: {err}"))
            }
            "voca://wordbook" => {
                let entries = self.db.list_wordbook("all", "desc", "", 100)?;
                serde_json::to_string_pretty(&json!({
                    "count": entries.len(),
                    "entries": entries
                }))
                .map_err(|err| format!("Failed to serialize wordbook: {err}"))
            }
            _ => Err(format!("Unknown resource URI: {uri}")),
        }
    }

    fn build_study_status(&self) -> Result<Value, String> {
        let session = self.db.get_session_state()?;
        let stats = self.db.get_stats_dashboard()?;
        let decks = self.db.list_decks()?;
        let upcoming = self
            .db
            .get_practice_queue(&session.active_deck_id, &session.active_mode, 10)?;
        let wordbook_recent = self.db.list_wordbook("all", "desc", "", 10)?;
        let total_wordbook = self.db.list_wordbook("all", "desc", "", 500)?.len();

        let upcoming_brief: Vec<Value> = upcoming
            .iter()
            .map(|c| {
                json!({
                    "word_id": c.id,
                    "spelling": c.spelling,
                    "phonetic_us": c.phonetic_us,
                    "meaning_zh": c.meaning_zh,
                    "meaning_en": c.meaning_en,
                    "fsrs_state": c.fsrs_state,
                    "reps": c.reps,
                    "lapses": c.lapses,
                    "is_favorite": c.is_favorite,
                })
            })
            .collect();

        Ok(json!({
            "db_path": session.db_path,
            "active_deck_id": session.active_deck_id,
            "active_mode": session.active_mode,
            "current_word_id": session.current_word_id,
            "today_completed": session.today_completed,
            "daily_goal": session.daily_goal,
            "due_in_active_deck": session.due_count,
            "total_due_all_decks": session.total_due_count,
            "streak_days": session.streak_days,
            "total_reviews": session.total_reviews,
            "combo": session.combo,
            "best_combo": session.best_combo,
            "avg_wpm_7d": session.avg_wpm_7d,
            "avg_accuracy": stats.avg_accuracy,
            "wordbook_count": total_wordbook,
            "decks": decks,
            "weak_bigrams": stats.weak_bigrams,
            "upcoming_queue": upcoming_brief,
            "recent_wordbook": wordbook_recent,
        }))
    }

    fn dispatch_tool(&mut self, name: &str, args: &Value) -> Value {
        let outcome: Result<Value, String> = match name {
            "get_study_status" => self.build_study_status(),
            "list_decks" => self
                .db
                .list_decks()
                .map(|decks| json!({ "count": decks.len(), "decks": decks })),
            "list_words" => {
                let deck_id = args.get("deck_id").and_then(|v| v.as_str());
                let status = args.get("status").and_then(|v| v.as_str()).unwrap_or("all");
                let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
                let limit = args
                    .get("limit")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(50)
                    .clamp(1, 500) as u32;
                self.db
                    .list_deck_words(deck_id, status, query, limit)
                    .map(|words| {
                        json!({
                            "count": words.len(),
                            "deck_id": deck_id.unwrap_or(""),
                            "status": status,
                            "words": words
                        })
                    })
            }
            "get_wordbook" => {
                let filter = args.get("filter").and_then(|v| v.as_str()).unwrap_or("all");
                let sort_order = args
                    .get("sort_order")
                    .and_then(|v| v.as_str())
                    .unwrap_or("desc");
                let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
                let limit = args
                    .get("limit")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(50)
                    .clamp(1, 500) as u32;
                self.db
                    .list_wordbook(filter, sort_order, query, limit)
                    .map(|entries| {
                        json!({
                            "count": entries.len(),
                            "filter": filter,
                            "sort_order": sort_order,
                            "entries": entries
                        })
                    })
            }
            "import_words" => self.handle_import_words(args),
            "add_to_wordbook" => self.handle_add_to_wordbook(args),
            "set_practice_target" => {
                let deck_id = args
                    .get("deck_id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if deck_id.is_empty() {
                    Err("Missing required argument 'deck_id'".to_owned())
                } else {
                    let mode = args.get("mode").and_then(|v| v.as_str());
                    self.db.set_practice_target(deck_id, mode).map(|session| {
                        json!({
                            "ok": true,
                            "session": session
                        })
                    })
                }
            }
            other => Err(format!("Unknown tool: {other}")),
        };

        match outcome {
            Ok(data) => {
                let text = serde_json::to_string_pretty(&data).unwrap_or_else(|_| data.to_string());
                json!({
                    "content": [{ "type": "text", "text": text }],
                    "structuredContent": data,
                    "isError": false
                })
            }
            Err(err) => json!({
                "content": [{ "type": "text", "text": err }],
                "isError": true
            }),
        }
    }

    fn handle_import_words(&mut self, args: &Value) -> Result<Value, String> {
        let deck_name = args
            .get("deck_name")
            .and_then(|v| v.as_str())
            .unwrap_or("MCP Imported")
            .trim();
        let add_to_wordbook = args
            .get("add_to_wordbook")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let activate_for_practice = args
            .get("activate_for_practice")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        let mode = args.get("mode").and_then(|v| v.as_str());

        let (parsed_words, fmt_label) = if let Some(words_val) = args.get("words") {
            let parsed = parse_words_value(words_val)?;
            (parsed, "mcp_json".to_owned())
        } else if let Some(raw_content) = args.get("raw_content").and_then(|v| v.as_str()) {
            let fmt = args
                .get("format")
                .and_then(|v| v.as_str())
                .unwrap_or("markdown")
                .trim()
                .to_ascii_lowercase();
            let parsed = match fmt.as_str() {
                "json" => parse_json_words(raw_content)?,
                "csv" | "tsv" => parse_csv_words(raw_content)?,
                _ => parse_markdown_words(raw_content)?,
            };
            (parsed, format!("mcp_{fmt}"))
        } else {
            return Err("Provide either 'words' (array of word objects) or 'raw_content' (markdown/csv/json text).".to_owned());
        };

        let outcome = self.db.import_structured_words(
            deck_name,
            &fmt_label,
            parsed_words,
            add_to_wordbook,
            activate_for_practice,
            mode,
        )?;
        let session = self.db.get_session_state()?;
        Ok(json!({
            "ok": true,
            "outcome": outcome,
            "activated_for_practice": activate_for_practice,
            "added_to_wordbook": add_to_wordbook,
            "active_deck_id": session.active_deck_id,
            "active_mode": session.active_mode,
        }))
    }

    fn handle_add_to_wordbook(&mut self, args: &Value) -> Result<Value, String> {
        let activate_for_practice = args
            .get("activate_for_practice")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let words_val = args
            .get("words")
            .ok_or_else(|| "Missing required argument 'words'".to_owned())?;
        let parsed = parse_words_value(words_val)?;
        let outcome = self.db.import_structured_words(
            "personal",
            "mcp_wordbook",
            parsed,
            true,
            activate_for_practice,
            None,
        )?;
        Ok(json!({
            "ok": true,
            "outcome": outcome,
            "activated_for_practice": activate_for_practice,
        }))
    }
}

fn parse_words_value(val: &Value) -> Result<Vec<ImportedWord>, String> {
    let arr = val
        .as_array()
        .ok_or_else(|| "'words' must be a JSON array".to_owned())?;
    let mut out = Vec::new();
    for entry in arr {
        if let Some(word_str) = entry.as_str() {
            let cleaned = normalize_spelling(word_str);
            if !cleaned.is_empty() {
                out.push(ImportedWord {
                    spelling: cleaned,
                    meaning_zh: String::new(),
                    meaning_en: String::new(),
                    phonetic_us: String::new(),
                    phonetic_uk: String::new(),
                    pos: String::new(),
                    example_en: String::new(),
                    example_zh: String::new(),
                });
            }
            continue;
        }
        let Some(obj) = entry.as_object() else {
            continue;
        };
        let raw_spelling = obj
            .get("spelling")
            .or_else(|| obj.get("word"))
            .or_else(|| obj.get("term"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let spelling = normalize_spelling(raw_spelling);
        if spelling.is_empty() {
            continue;
        }
        let get_str = |keys: &[&str]| -> String {
            for k in keys {
                if let Some(s) = obj.get(*k).and_then(|v| v.as_str()) {
                    let t = s.trim();
                    if !t.is_empty() {
                        return t.to_owned();
                    }
                }
            }
            String::new()
        };
        let phonetic_us = get_str(&["phonetic_us", "phonetic"]);
        let phonetic_uk = get_str(&["phonetic_uk"]);
        out.push(ImportedWord {
            spelling,
            meaning_zh: get_str(&["meaning_zh", "zh", "meaning"]),
            meaning_en: get_str(&["meaning_en", "en", "definition"]),
            phonetic_uk: if phonetic_uk.is_empty() {
                phonetic_us.clone()
            } else {
                phonetic_uk
            },
            phonetic_us,
            pos: get_str(&["pos"]),
            example_en: get_str(&["example_en", "example"]),
            example_zh: get_str(&["example_zh"]),
        });
    }
    if out.is_empty() {
        return Err("No valid English words found in 'words'".to_owned());
    }
    Ok(out)
}

fn normalize_spelling(raw: &str) -> String {
    let cleaned = raw
        .trim()
        .trim_matches(|ch: char| !ch.is_ascii_alphabetic() && ch != '-' && ch != '\'')
        .to_ascii_lowercase();
    if cleaned.len() >= 2
        && cleaned.len() <= 48
        && cleaned
            .chars()
            .all(|ch| ch.is_ascii_alphabetic() || ch == '-' || ch == '\'' || ch == ' ')
        && cleaned.chars().any(|ch| ch.is_ascii_alphabetic())
    {
        cleaned
    } else {
        String::new()
    }
}

fn json_rpc_ok(id: Value, result: Value) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "result": result
    })
}

fn json_rpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": {
            "code": code,
            "message": message
        }
    })
}

fn tool_definitions() -> Value {
    json!([
        {
            "name": "get_study_status",
            "description": "Get the user's current Voca vocabulary study status: active deck and practice mode, today's completed/goal count, due review counts, streak, WPM & accuracy, deck mastery breakdown, weak letter bigrams, upcoming practice queue, and recent wordbook items.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }
        },
        {
            "name": "list_decks",
            "description": "List all vocabulary decks in Voca with total, mastered, learning, new, and due word counts.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }
        },
        {
            "name": "list_words",
            "description": "Inspect specific words and their concrete FSRS memorization progress (state, reps, lapses, due_at, stability, difficulty, phonetics, definitions, favorite flag). Filter by deck, learning status, or search query.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "deck_id": {
                        "type": "string",
                        "description": "Optional deck ID (e.g. 'cet4', 'personal', 'custom_...'). Omit to search across all decks."
                    },
                    "status": {
                        "type": "string",
                        "enum": ["all", "due", "new", "learning", "mastered", "favorite"],
                        "description": "Filter by memorization status (default: 'all')."
                    },
                    "query": {
                        "type": "string",
                        "description": "Optional substring filter matching spelling, meaning, or IPA phonetic."
                    },
                    "limit": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 500,
                        "description": "Maximum number of words to return (default: 50)."
                    }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "get_wordbook",
            "description": "Get the user's chronological Wordbook combining saved/collected words and practiced mistake/hinted words, with timestamps, mistake/hint counts, phonetics, and meanings.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "filter": {
                        "type": "string",
                        "enum": ["all", "favorites", "mistakes"],
                        "description": "Filter entries by source (default: 'all')."
                    },
                    "sort_order": {
                        "type": "string",
                        "enum": ["desc", "asc"],
                        "description": "Chronological sort order: 'desc' for newest first, 'asc' for oldest first (default: 'desc')."
                    },
                    "query": {
                        "type": "string",
                        "description": "Optional search filter matching spelling, meaning, or IPA."
                    },
                    "limit": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 500,
                        "description": "Maximum entries to return (default: 50)."
                    }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "import_words",
            "description": "Import vocabulary words into Voca so the user can immediately practice and memorize them in the desktop app. Supports structured word objects or raw Markdown/CSV/JSON text, enriches missing phonetics/examples from the built-in dictionary, optionally adds them to the chronological Wordbook, and by default activates the imported deck for immediate practice.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "deck_name": {
                        "type": "string",
                        "description": "Target deck name or existing deck ID (default: 'MCP Imported'). Reuses an existing deck if the ID or name matches."
                    },
                    "words": {
                        "type": "array",
                        "description": "Structured list of words to import (or plain English word strings).",
                        "items": {
                            "type": "object",
                            "properties": {
                                "spelling": { "type": "string", "description": "English word spelling" },
                                "meaning_zh": { "type": "string", "description": "Concise Chinese definition" },
                                "meaning_en": { "type": "string", "description": "Concise non-spoiling English definition" },
                                "phonetic_us": { "type": "string", "description": "US IPA phonetic, e.g. /rɪˈzɪliənt/" },
                                "phonetic_uk": { "type": "string", "description": "UK IPA phonetic" },
                                "pos": { "type": "string", "description": "Part of speech, e.g. n., v., adj." },
                                "example_en": { "type": "string", "description": "English example sentence" },
                                "example_zh": { "type": "string", "description": "Chinese translation of example sentence" }
                            },
                            "required": ["spelling"]
                        }
                    },
                    "raw_content": {
                        "type": "string",
                        "description": "Alternative to 'words': raw vocabulary text in markdown, csv, or json format."
                    },
                    "format": {
                        "type": "string",
                        "enum": ["markdown", "csv", "json"],
                        "description": "Format of 'raw_content' (default: 'markdown')."
                    },
                    "add_to_wordbook": {
                        "type": "boolean",
                        "description": "Also star imported words so they appear in the chronological Wordbook (default: false)."
                    },
                    "activate_for_practice": {
                        "type": "boolean",
                        "description": "Switch Voca's active deck to this deck immediately for live practice (default: true)."
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["dictation", "listening", "copy", "cloze", "mistake", "weakness"],
                        "description": "Optional practice mode to activate along with the deck."
                    }
                },
                "additionalProperties": false
            }
        },
        {
            "name": "add_to_wordbook",
            "description": "Add one or more words directly into Voca's Personal Wordbook (chronological timeline with masking & phonetics). Accepts either plain English word strings or structured word objects.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "words": {
                        "type": "array",
                        "description": "Array of English word strings or structured word objects ({ spelling, meaning_zh?, meaning_en?, phonetic_us?, phonetic_uk?, pos?, example_en?, example_zh? })."
                    },
                    "activate_for_practice": {
                        "type": "boolean",
                        "description": "Also switch Voca's active practice deck to the Personal Wordbook (default: false)."
                    }
                },
                "required": ["words"],
                "additionalProperties": false
            }
        },
        {
            "name": "set_practice_target",
            "description": "Switch Voca's active deck and/or practice mode so the running desktop app immediately loads that study queue.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "deck_id": {
                        "type": "string",
                        "description": "Target deck ID or display name (e.g. 'cet4', 'personal', or a custom imported deck name)."
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["dictation", "listening", "copy", "cloze", "mistake", "weakness"],
                        "description": "Optional practice mode to switch to."
                    }
                },
                "required": ["deck_id"],
                "additionalProperties": false
            }
        }
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_handshake_status_import_wordbook_and_practice_target_flow() {
        let mut server = McpServer::open(None).unwrap();

        // 1) Initialize handshake
        let init_resp = server
            .handle_line(
                r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}"#,
            )
            .unwrap();
        assert_eq!(init_resp["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(init_resp["result"]["serverInfo"]["name"], "voca-mcp");

        // Notification must yield None
        assert!(server
            .handle_line(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#)
            .is_none());

        // 2) List tools
        let tools_resp = server
            .handle_line(r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#)
            .unwrap();
        let tools = tools_resp["result"]["tools"].as_array().unwrap();
        assert!(tools.iter().any(|t| t["name"] == "get_study_status"));
        assert!(tools.iter().any(|t| t["name"] == "import_words"));
        assert!(tools.iter().any(|t| t["name"] == "get_wordbook"));

        // 3) Inspect initial study status
        let status_resp = server
            .handle_line(r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_study_status","arguments":{}}}"#)
            .unwrap();
        assert_eq!(status_resp["result"]["isError"], false);
        assert_eq!(status_resp["result"]["structuredContent"]["active_deck_id"], "cet4");

        // 4) Import structured words and activate for practice + add to wordbook
        let import_resp = server
            .handle_line(
                r#"{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"import_words","arguments":{"deck_name":"Paper Reading","add_to_wordbook":true,"activate_for_practice":true,"mode":"copy","words":[{"spelling":"ephemeral","meaning_zh":"短暂的；转瞬即逝的","meaning_en":"lasting for a very short time","phonetic_us":"/ɪˈfemərəl/","pos":"adj."},{"spelling":"resilient"}]}}}"#,
            )
            .unwrap();
        assert_eq!(import_resp["result"]["isError"], false);
        let sc = &import_resp["result"]["structuredContent"];
        assert_eq!(sc["outcome"]["imported_count"], 2);
        assert_eq!(sc["active_deck_id"], "custom_paper_reading");
        assert_eq!(sc["active_mode"], "copy");

        // 5) list_words verifies builtin enrichment on "resilient" and exact FSRS state
        let words_resp = server
            .handle_line(
                r#"{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"list_words","arguments":{"deck_id":"custom_paper_reading","status":"new"}}}"#,
            )
            .unwrap();
        let words = words_resp["result"]["structuredContent"]["words"]
            .as_array()
            .unwrap();
        assert_eq!(words.len(), 2);
        let resilient = words.iter().find(|w| w["spelling"] == "resilient").unwrap();
        assert!(!resilient["phonetic_us"].as_str().unwrap().is_empty());
        assert!(!resilient["meaning_zh"].as_str().unwrap().is_empty());

        // 6) get_wordbook shows both newly imported words chronologically
        let wb_resp = server
            .handle_line(
                r#"{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"get_wordbook","arguments":{"filter":"favorites"}}}"#,
            )
            .unwrap();
        assert_eq!(wb_resp["result"]["structuredContent"]["count"], 2);

        // 7) External sync notice is recorded for desktop live-sync
        let notice = server.db.get_external_sync_notice().unwrap();
        assert_eq!(notice.kind, "import");
        assert_eq!(notice.deck_id, "custom_paper_reading");
        assert_eq!(notice.mode, "copy");
        assert_eq!(notice.word_count, 2);
        assert!(notice.activate);

        // 8) Resources read works
        let res_resp = server
            .handle_line(
                r#"{"jsonrpc":"2.0","id":7,"method":"resources/read","params":{"uri":"voca://status"}}"#,
            )
            .unwrap();
        assert!(res_resp["result"]["contents"][0]["text"]
            .as_str()
            .unwrap()
            .contains("custom_paper_reading"));
    }

    #[test]
    fn mcp_wal_write_notifies_separate_desktop_connection_for_live_sync() {
        let stamp = crate::db::now_unix_ms();
        let temp_dir = std::env::temp_dir().join(format!(
            "voca_mcp_live_sync_{}_{}",
            std::process::id(),
            stamp
        ));
        let db_file = temp_dir.join("vocab.db");

        // Connection A simulates the running Voca desktop app.
        let desktop_db = VocabDb::open(Some(&db_file)).unwrap();
        let before = desktop_db.get_external_sync_notice().unwrap();

        // Connection B simulates external voca-mcp process writing to the same SQLite WAL db.
        let mut mcp = McpServer::open(Some(&db_file)).unwrap();
        let resp = mcp
            .handle_line(
                r#"{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"import_words","arguments":{"deck_name":"AI Agents","add_to_wordbook":true,"activate_for_practice":true,"raw_content":"- stochastic: 随机的；概率性的\n- heuristic: 启发式的","format":"markdown"}}}"#,
            )
            .unwrap();
        assert_eq!(resp["result"]["isError"], false);

        // Desktop connection observes bumped PRAGMA data_version and the exact sync event!
        let after = desktop_db.get_external_sync_notice().unwrap();
        assert_ne!(after.data_version, before.data_version);
        assert!(after.event_at > before.event_at);
        assert_eq!(after.kind, "import");
        assert_eq!(after.deck_id, "custom_ai_agents");
        assert_eq!(after.word_count, 2);
        assert!(after.activate);

        let queue = desktop_db
            .get_practice_queue("custom_ai_agents", "dictation", 20)
            .unwrap();
        assert_eq!(queue.len(), 2);
        let wb = desktop_db.list_wordbook("favorites", "desc", "", 20).unwrap();
        assert_eq!(wb.len(), 2);

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
