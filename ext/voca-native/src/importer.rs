use std::io::{Cursor, Read};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use zip::ZipArchive;

use crate::models::WordCard;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImportedWord {
    pub spelling: String,
    pub meaning_zh: String,
    pub meaning_en: String,
    pub phonetic_us: String,
    pub phonetic_uk: String,
    pub pos: String,
    pub example_en: String,
    pub example_zh: String,
}

#[derive(Debug, Deserialize)]
struct RawJsonWord {
    spelling: Option<String>,
    word: Option<String>,
    term: Option<String>,
    meaning_zh: Option<String>,
    meaning_en: Option<String>,
    meaning: Option<String>,
    definition: Option<String>,
    zh: Option<String>,
    en: Option<String>,
    phonetic_us: Option<String>,
    phonetic: Option<String>,
    phonetic_uk: Option<String>,
    pos: Option<String>,
    example_en: Option<String>,
    example: Option<String>,
    example_zh: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawJsonDeckEnvelope {
    words: Vec<RawJsonWord>,
}

fn clean_spelling(raw: &str) -> Option<String> {
    let trimmed = raw
        .trim()
        .trim_matches(|ch: char| !ch.is_ascii_alphanumeric() && ch != '-' && ch != '\'');
    if trimmed.is_empty() || trimmed.len() > 64 {
        return None;
    }
    if !trimmed.chars().any(|ch| ch.is_ascii_alphabetic()) {
        return None;
    }
    let valid = trimmed
        .chars()
        .all(|ch| ch.is_ascii_alphabetic() || ch == '-' || ch == '\'' || ch == ' ');
    if !valid {
        return None;
    }
    Some(trimmed.to_ascii_lowercase())
}

pub fn strip_html_tags(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut inside_tag = false;
    let mut inside_bracket = false;
    for ch in input.chars() {
        match ch {
            '<' => inside_tag = true,
            '>' => inside_tag = false,
            '[' => inside_bracket = true,
            ']' if inside_bracket => inside_bracket = false,
            _ if !inside_tag && !inside_bracket => output.push(ch),
            _ => {}
        }
    }
    output
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn parse_json_words(raw: &str) -> Result<Vec<ImportedWord>, String> {
    let parsed_list: Vec<RawJsonWord> = if let Ok(list) = serde_json::from_str::<Vec<RawJsonWord>>(raw) {
        list
    } else if let Ok(envelope) = serde_json::from_str::<RawJsonDeckEnvelope>(raw) {
        envelope.words
    } else {
        return Err("Invalid JSON vocabulary format: expected an array of words or { words: [...] }".to_owned());
    };

    let mut words = Vec::new();
    for item in parsed_list {
        let raw_spelling = item.spelling.or(item.word).or(item.term).unwrap_or_default();
        let Some(spelling) = clean_spelling(&raw_spelling) else {
            continue;
        };
        let meaning_en = item
            .meaning_en
            .or(item.en)
            .unwrap_or_default()
            .trim()
            .to_owned();
        let meaning_zh = item
            .meaning_zh
            .or(item.zh)
            .or(item.meaning)
            .or(item.definition)
            .unwrap_or_default()
            .trim()
            .to_owned();
        let phonetic_us = item.phonetic_us.or(item.phonetic).unwrap_or_default().trim().to_owned();
        let phonetic_uk = item
            .phonetic_uk
            .unwrap_or_else(|| phonetic_us.clone())
            .trim()
            .to_owned();
        words.push(ImportedWord {
            spelling,
            meaning_zh,
            meaning_en,
            phonetic_us,
            phonetic_uk,
            pos: item.pos.unwrap_or_default().trim().to_owned(),
            example_en: item.example_en.or(item.example).unwrap_or_default().trim().to_owned(),
            example_zh: item.example_zh.unwrap_or_default().trim().to_owned(),
        });
    }
    Ok(words)
}

fn split_csv_line(line: &str, delimiter: char) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars().peekable();
    let mut in_quotes = false;

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    current.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                current.push(ch);
            }
        } else if ch == '"' {
            in_quotes = true;
        } else if ch == delimiter {
            fields.push(current.trim().to_owned());
            current.clear();
        } else {
            current.push(ch);
        }
    }
    fields.push(current.trim().to_owned());
    fields
}

pub fn parse_csv_words(raw: &str) -> Result<Vec<ImportedWord>, String> {
    let lines: Vec<&str> = raw
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();
    if lines.is_empty() {
        return Ok(Vec::new());
    }
    let delimiter = if lines[0].contains('\t') && !lines[0].contains(',') { '\t' } else { ',' };
    let first_cols = split_csv_line(lines[0], delimiter);
    let lower_first: Vec<String> = first_cols.iter().map(|col| col.to_ascii_lowercase()).collect();
    let has_header = lower_first.iter().any(|col| {
        matches!(
            col.as_str(),
            "word" | "spelling" | "term" | "meaning" | "meaning_zh" | "meaning_en" | "definition"
        )
    });

    let mut spelling_idx = 0usize;
    let mut meaning_zh_idx = Some(1usize);
    let mut meaning_en_idx: Option<usize> = None;
    let mut phonetic_idx = Some(2usize);
    let mut pos_idx = Some(3usize);
    let mut example_en_idx = Some(4usize);
    let mut example_zh_idx = Some(5usize);

    if has_header {
        spelling_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "spelling" | "word" | "term"))
            .unwrap_or(0);
        meaning_en_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "meaning_en" | "en"));
        meaning_zh_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "meaning_zh" | "meaning" | "definition" | "zh"));
        if meaning_zh_idx.is_none() && meaning_en_idx.is_none() {
            meaning_zh_idx = Some(1);
        }
        phonetic_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "phonetic_us" | "phonetic" | "ipa"));
        pos_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "pos" | "part_of_speech"));
        example_en_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "example_en" | "example" | "sentence"));
        example_zh_idx = lower_first
            .iter()
            .position(|col| matches!(col.as_str(), "example_zh" | "translation"));
    }

    let start_row = if has_header { 1 } else { 0 };
    let mut words = Vec::new();
    for line in &lines[start_row..] {
        let cols = split_csv_line(line, delimiter);
        let Some(raw_spelling) = cols.get(spelling_idx) else {
            continue;
        };
        let Some(spelling) = clean_spelling(raw_spelling) else {
            continue;
        };
        let meaning_zh = meaning_zh_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default()
            .trim()
            .to_owned();
        let meaning_en = meaning_en_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default()
            .trim()
            .to_owned();
        let phonetic = phonetic_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default();
        let pos = pos_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default();
        let example_en = example_en_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default();
        let example_zh = example_zh_idx
            .and_then(|idx| cols.get(idx))
            .cloned()
            .unwrap_or_default();

        words.push(ImportedWord {
            spelling,
            meaning_zh,
            meaning_en,
            phonetic_us: phonetic.clone(),
            phonetic_uk: phonetic,
            pos,
            example_en,
            example_zh,
        });
    }
    Ok(words)
}

pub fn parse_markdown_words(raw: &str) -> Result<Vec<ImportedWord>, String> {
    let mut words = Vec::new();
    for raw_line in raw.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if line.starts_with('|') && line.ends_with('|') {
            let cells: Vec<String> = line
                .trim_matches('|')
                .split('|')
                .map(|cell| cell.trim().replace("**", "").replace('`', ""))
                .collect();
            if cells.len() < 2 {
                continue;
            }
            if cells.iter().all(|cell| cell.chars().all(|ch| ch == '-' || ch == ':' || ch == ' ')) {
                continue;
            }
            let first_lower = cells[0].to_ascii_lowercase();
            if matches!(first_lower.as_str(), "word" | "spelling" | "term" | "单词") {
                continue;
            }
            let Some(spelling) = clean_spelling(&cells[0]) else {
                continue;
            };
            let meaning = cells.get(1).cloned().unwrap_or_default();
            let phonetic = cells.get(2).cloned().unwrap_or_default();
            let pos = cells.get(3).cloned().unwrap_or_default();
            let example_en = cells.get(4).cloned().unwrap_or_default();
            words.push(ImportedWord {
                spelling,
                meaning_zh: meaning,
                meaning_en: String::new(),
                phonetic_us: phonetic.clone(),
                phonetic_uk: phonetic,
                pos,
                example_en,
                example_zh: String::new(),
            });
            continue;
        }

        let stripped = line
            .trim_start_matches('-')
            .trim_start_matches('*')
            .trim_start_matches('+')
            .trim();
        let cleaned = stripped.replace("**", "").replace('`', "");
        let separator = cleaned
            .find(" - ")
            .or_else(|| cleaned.find(" — "))
            .or_else(|| cleaned.find(": "))
            .or_else(|| cleaned.find("："));
        let Some(sep_pos) = separator else {
            continue;
        };
        let left = cleaned[..sep_pos].trim();
        let sep_len = if cleaned[sep_pos..].starts_with(" - ") {
            3
        } else if cleaned[sep_pos..].starts_with(" — ") {
            " — ".len()
        } else if cleaned[sep_pos..].starts_with(": ") {
            2
        } else {
            "：".len()
        };
        let right = cleaned[sep_pos + sep_len..].trim();

        let (word_part, phonetic) = if let Some(slash_start) = left.find('/') {
            let word_only = left[..slash_start].trim();
            let ipa = left[slash_start..].trim().trim_matches('(').trim_matches(')');
            (word_only, ipa.to_owned())
        } else {
            (left, String::new())
        };
        let Some(spelling) = clean_spelling(word_part) else {
            continue;
        };
        words.push(ImportedWord {
            spelling,
            meaning_zh: right.to_owned(),
            meaning_en: String::new(),
            phonetic_us: phonetic.clone(),
            phonetic_uk: phonetic,
            pos: String::new(),
            example_en: String::new(),
            example_zh: String::new(),
        });
    }
    Ok(words)
}

pub fn parse_apkg_bytes(bytes: &[u8]) -> Result<Vec<ImportedWord>, String> {
    let reader = Cursor::new(bytes);
    let mut archive = ZipArchive::new(reader).map_err(|err| format!("Failed to open .apkg archive: {err}"))?;

    let mut sqlite_bytes = Vec::new();
    let entry_names = ["collection.anki21", "collection.anki2"];
    let mut found = false;
    for candidate in entry_names {
        if let Ok(mut entry) = archive.by_name(candidate) {
            entry
                .read_to_end(&mut sqlite_bytes)
                .map_err(|err| format!("Failed to read {candidate} from .apkg: {err}"))?;
            found = true;
            break;
        }
    }
    if !found {
        return Err("No Anki collection database found inside .apkg archive".to_owned());
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|dur| dur.as_nanos())
        .unwrap_or(0);
    let temp_path = std::env::temp_dir().join(format!(
        "voca_apkg_{}_{}.sqlite",
        std::process::id(),
        stamp
    ));
    std::fs::write(&temp_path, &sqlite_bytes)
        .map_err(|err| format!("Failed to extract .apkg SQLite database: {err}"))?;

    let parse_result = (|| -> Result<Vec<ImportedWord>, String> {
        let conn = Connection::open(&temp_path)
            .map_err(|err| format!("Failed to open extracted Anki database: {err}"))?;
        let mut stmt = conn
            .prepare("SELECT flds FROM notes")
            .map_err(|err| format!("Failed to query Anki notes table: {err}"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|err| format!("Failed to read Anki note rows: {err}"))?;

        let field_sep = char::from(0x1f);
        let mut words = Vec::new();
        for row in rows {
            let Ok(fields_raw) = row else {
                continue;
            };
            let parts: Vec<String> = fields_raw.split(field_sep).map(strip_html_tags).collect();
            let Some(first) = parts.first() else {
                continue;
            };
            let Some(spelling) = clean_spelling(first) else {
                continue;
            };
            let meaning = parts.get(1).cloned().unwrap_or_default();
            let phonetic = parts.get(2).cloned().unwrap_or_default();
            let example_en = parts.get(3).cloned().unwrap_or_default();
            words.push(ImportedWord {
                spelling,
                meaning_zh: meaning,
                meaning_en: String::new(),
                phonetic_us: phonetic.clone(),
                phonetic_uk: phonetic,
                pos: String::new(),
                example_en,
                example_zh: String::new(),
            });
        }
        Ok(words)
    })();

    let _ = std::fs::remove_file(&temp_path);
    parse_result
}

pub fn export_words_json(deck_name: &str, words: &[WordCard]) -> Result<String, String> {
    #[derive(Serialize)]
    struct ExportEnvelope<'a> {
        deck: &'a str,
        exported_count: usize,
        words: &'a [WordCard],
    }
    serde_json::to_string_pretty(&ExportEnvelope {
        deck: deck_name,
        exported_count: words.len(),
        words,
    })
    .map_err(|err| format!("Failed to serialize export JSON: {err}"))
}

fn escape_csv(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') {
        let mut out = String::with_capacity(value.len() + 2);
        out.push('"');
        for ch in value.chars() {
            if ch == '"' {
                out.push('"');
            }
            out.push(ch);
        }
        out.push('"');
        out
    } else {
        value.to_owned()
    }
}

pub fn export_words_csv(words: &[WordCard]) -> String {
    let mut out = String::from("spelling,meaning_en,meaning_zh,phonetic_us,pos,example_en,example_zh,fsrs_state,reps,lapses\n");
    for word in words {
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{}\n",
            escape_csv(&word.spelling),
            escape_csv(&word.meaning_en),
            escape_csv(&word.meaning_zh),
            escape_csv(&word.phonetic_us),
            escape_csv(&word.pos),
            escape_csv(&word.example_en),
            escape_csv(&word.example_zh),
            escape_csv(&word.fsrs_state),
            word.reps,
            word.lapses
        ));
    }
    out
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    use super::*;

    #[test]
    fn parses_json_csv_and_markdown_formats() {
        let json_words = parse_json_words(
            r#"[{"word":"Resilient","meaning_en":"able to recover quickly","meaning_zh":"有弹性的","phonetic":"/rɪˈzɪljənt/","pos":"adj."}]"#,
        )
        .unwrap();
        assert_eq!(json_words.len(), 1);
        assert_eq!(json_words[0].spelling, "resilient");
        assert_eq!(json_words[0].meaning_en, "able to recover quickly");
        assert_eq!(json_words[0].meaning_zh, "有弹性的");

        let csv_raw = "word,meaning_en,meaning_zh,phonetic,pos,example\n\"cache\",\"fast temporary store\",\"缓存, 高速缓冲\",\"/kæʃ/\",\"n.\",\"Warm the cache.\"\n";
        let csv_words = parse_csv_words(csv_raw).unwrap();
        assert_eq!(csv_words.len(), 1);
        assert_eq!(csv_words[0].spelling, "cache");
        assert_eq!(csv_words[0].meaning_en, "fast temporary store");
        assert_eq!(csv_words[0].meaning_zh, "缓存, 高速缓冲");

        let md_table = parse_markdown_words(
            "| Word | Meaning | Phonetic |\n| --- | --- | --- |\n| **debounce** | 防抖 | /dɪˈbaʊns/ |\n- **throttle** (/ˈθrɒtəl/) - 节流\n",
        )
        .unwrap();
        assert_eq!(md_table.len(), 2);
        assert_eq!(md_table[0].spelling, "debounce");
        assert_eq!(md_table[1].spelling, "throttle");
        assert_eq!(md_table[1].meaning_zh, "节流");
    }

    #[test]
    fn parses_anki_apkg_archive() {
        let temp_db = std::env::temp_dir().join(format!("voca_test_anki_{}.sqlite", std::process::id()));
        let sep = char::from(0x1f);
        {
            let conn = Connection::open(&temp_db).unwrap();
            conn.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT NOT NULL)", [])
                .unwrap();
            let payload = format!("<b>ephemeral</b>[sound:ephemeral.mp3]{sep}短暂的；临时{sep}/ɪˈfɛmərəl/");
            conn.execute("INSERT INTO notes (id, flds) VALUES (1, ?1)", [payload])
                .unwrap();
        }
        let db_bytes = std::fs::read(&temp_db).unwrap();
        let _ = std::fs::remove_file(&temp_db);

        let mut zip_buf = Cursor::new(Vec::new());
        {
            let mut writer = ZipWriter::new(&mut zip_buf);
            writer
                .start_file("collection.anki2", SimpleFileOptions::default())
                .unwrap();
            writer.write_all(&db_bytes).unwrap();
            writer.finish().unwrap();
        }

        let parsed = parse_apkg_bytes(zip_buf.get_ref()).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].spelling, "ephemeral");
        assert_eq!(parsed[0].meaning_zh, "短暂的；临时");
    }
}
