use serde::{Deserialize, Serialize};

const MS_PER_DAY: f64 = 86_400_000.0;
const REQUEST_RETENTION: f64 = 0.9;
const MAX_INTERVAL_DAYS: f64 = 3650.0;
const FSRS_DECAY: f64 = -0.5;
const FSRS_FACTOR: f64 = 19.0 / 81.0;

/// Standard FSRS-5 default parameter weights.
const WEIGHTS: [f64; 19] = [
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
    1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Rating {
    Again = 1,
    Hard = 2,
    Good = 3,
    Easy = 4,
}

impl Rating {
    pub fn from_code(code: u32) -> Option<Self> {
        match code {
            1 => Some(Self::Again),
            2 => Some(Self::Hard),
            3 => Some(Self::Good),
            4 => Some(Self::Easy),
            _ => None,
        }
    }

    pub fn code(self) -> u32 {
        self as u32
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Again => "again",
            Self::Hard => "hard",
            Self::Good => "good",
            Self::Easy => "easy",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FsrsCard {
    pub state: String,
    pub stability: f64,
    pub difficulty: f64,
    pub elapsed_days: f64,
    pub scheduled_days: f64,
    pub reps: u32,
    pub lapses: u32,
    pub due_at: i64,
    pub last_review_at: i64,
}

impl Default for FsrsCard {
    fn default() -> Self {
        Self {
            state: "new".to_owned(),
            stability: 0.0,
            difficulty: 0.0,
            elapsed_days: 0.0,
            scheduled_days: 0.0,
            reps: 0,
            lapses: 0,
            due_at: 0,
            last_review_at: 0,
        }
    }
}

pub fn infer_rating(
    mistake_count: u32,
    hint_used: bool,
    skipped: bool,
    wpm: f64,
    duration_ms: u32,
    word_len: usize,
    avg_wpm_7d: f64,
) -> Rating {
    if hint_used || skipped {
        return Rating::Again;
    }
    let baseline_wpm = if avg_wpm_7d > 5.0 { avg_wpm_7d } else { 36.0 };
    let expected_ms = ((word_len.max(3) as f64) / 5.0) * (60_000.0 / baseline_wpm);
    let slow_threshold_ms = (expected_ms * 2.2).max(4500.0);

    if mistake_count == 0 && wpm >= baseline_wpm && (duration_ms as f64) <= slow_threshold_ms {
        return Rating::Easy;
    }
    if mistake_count <= 1 && (duration_ms as f64) <= slow_threshold_ms {
        return Rating::Good;
    }
    Rating::Hard
}

fn clamp_difficulty(val: f64) -> f64 {
    val.clamp(1.0, 10.0)
}

fn initial_stability(rating: Rating) -> f64 {
    WEIGHTS[(rating.code() - 1) as usize].max(0.1)
}

fn initial_difficulty(rating: Rating) -> f64 {
    let grade = rating.code() as f64;
    clamp_difficulty(WEIGHTS[4] - (WEIGHTS[5] * (grade - 1.0)).exp() + 1.0)
}

fn retrievability(elapsed_days: f64, stability: f64) -> f64 {
    if stability <= 0.0 {
        return 0.0;
    }
    (1.0 + FSRS_FACTOR * elapsed_days.max(0.0) / stability).powf(FSRS_DECAY)
}

fn next_interval(stability: f64) -> f64 {
    let raw = stability / FSRS_FACTOR * (REQUEST_RETENTION.powf(1.0 / FSRS_DECAY) - 1.0);
    raw.clamp(0.01, MAX_INTERVAL_DAYS)
}

fn next_difficulty(current: f64, rating: Rating) -> f64 {
    let delta = -WEIGHTS[6] * ((rating.code() as f64) - 3.0);
    let damped = current + delta * ((10.0 - current) / 9.0);
    let mean_reverted = WEIGHTS[7] * initial_difficulty(Rating::Easy) + (1.0 - WEIGHTS[7]) * damped;
    clamp_difficulty(mean_reverted)
}

fn next_recall_stability(difficulty: f64, stability: f64, retriev: f64, rating: Rating) -> f64 {
    let hard_penalty = if rating == Rating::Hard { WEIGHTS[15] } else { 1.0 };
    let easy_bonus = if rating == Rating::Easy { WEIGHTS[16] } else { 1.0 };
    let growth = WEIGHTS[8].exp()
        * (11.0 - difficulty)
        * stability.powf(-WEIGHTS[9])
        * ((WEIGHTS[10] * (1.0 - retriev)).exp() - 1.0)
        * hard_penalty
        * easy_bonus;
    (stability * (1.0 + growth)).max(0.1)
}

fn next_forget_stability(difficulty: f64, stability: f64, retriev: f64) -> f64 {
    let updated = WEIGHTS[11]
        * difficulty.powf(-WEIGHTS[12])
        * ((stability + 1.0).powf(WEIGHTS[13]) - 1.0)
        * (WEIGHTS[14] * (1.0 - retriev)).exp();
    updated.min(stability.max(0.1)).max(0.1)
}

pub fn schedule_card(card: &FsrsCard, rating: Rating, now_ms: i64) -> FsrsCard {
    let elapsed_days = if card.last_review_at > 0 && now_ms > card.last_review_at {
        (now_ms - card.last_review_at) as f64 / MS_PER_DAY
    } else {
        0.0
    };

    let mut next = card.clone();
    next.elapsed_days = elapsed_days;
    next.reps += 1;
    next.last_review_at = now_ms;

    if card.state == "new" || card.reps == 0 {
        next.difficulty = initial_difficulty(rating);
        next.stability = initial_stability(rating);
        match rating {
            Rating::Again => {
                next.state = "learning".to_owned();
                next.lapses += 1;
                next.scheduled_days = 1.0 / (24.0 * 60.0); // 1 minute
            }
            Rating::Hard => {
                next.state = "learning".to_owned();
                next.scheduled_days = 10.0 / (24.0 * 60.0); // 10 minutes
            }
            Rating::Good => {
                next.state = "review".to_owned();
                next.scheduled_days = next_interval(next.stability).max(1.0);
            }
            Rating::Easy => {
                next.state = "review".to_owned();
                next.scheduled_days = next_interval(next.stability).max(3.0);
            }
        }
    } else {
        let retriev = retrievability(elapsed_days, card.stability.max(0.1));
        next.difficulty = next_difficulty(card.difficulty.max(1.0), rating);
        match rating {
            Rating::Again => {
                next.state = "relearning".to_owned();
                next.lapses += 1;
                next.stability = next_forget_stability(next.difficulty, card.stability.max(0.1), retriev);
                next.scheduled_days = 5.0 / (24.0 * 60.0); // 5 minutes
            }
            Rating::Hard => {
                next.state = "review".to_owned();
                next.stability = next_recall_stability(next.difficulty, card.stability.max(0.1), retriev, rating);
                next.scheduled_days = next_interval(next.stability).max(0.5);
            }
            Rating::Good => {
                next.state = "review".to_owned();
                next.stability = next_recall_stability(next.difficulty, card.stability.max(0.1), retriev, rating);
                next.scheduled_days = next_interval(next.stability).max(1.0);
            }
            Rating::Easy => {
                next.state = "review".to_owned();
                next.stability = next_recall_stability(next.difficulty, card.stability.max(0.1), retriev, rating);
                next.scheduled_days = next_interval(next.stability).max(2.0);
            }
        }
    }

    next.due_at = now_ms + (next.scheduled_days * MS_PER_DAY).round() as i64;
    next
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn infer_rating_table_driven() {
        struct Case {
            mistakes: u32,
            hint: bool,
            skipped: bool,
            wpm: f64,
            duration_ms: u32,
            word_len: usize,
            avg_wpm: f64,
            expected: Rating,
        }
        let cases = [
            Case { mistakes: 0, hint: false, skipped: false, wpm: 68.0, duration_ms: 1400, word_len: 8, avg_wpm: 50.0, expected: Rating::Easy },
            Case { mistakes: 0, hint: false, skipped: false, wpm: 42.0, duration_ms: 2100, word_len: 8, avg_wpm: 55.0, expected: Rating::Good },
            Case { mistakes: 1, hint: false, skipped: false, wpm: 48.0, duration_ms: 2200, word_len: 8, avg_wpm: 50.0, expected: Rating::Good },
            Case { mistakes: 2, hint: false, skipped: false, wpm: 45.0, duration_ms: 2500, word_len: 8, avg_wpm: 50.0, expected: Rating::Hard },
            Case { mistakes: 0, hint: false, skipped: false, wpm: 12.0, duration_ms: 12000, word_len: 6, avg_wpm: 50.0, expected: Rating::Hard },
            Case { mistakes: 0, hint: true, skipped: false, wpm: 65.0, duration_ms: 1500, word_len: 8, avg_wpm: 50.0, expected: Rating::Again },
            Case { mistakes: 0, hint: false, skipped: true, wpm: 0.0, duration_ms: 500, word_len: 8, avg_wpm: 50.0, expected: Rating::Again },
        ];
        for case in cases {
            let actual = infer_rating(
                case.mistakes,
                case.hint,
                case.skipped,
                case.wpm,
                case.duration_ms,
                case.word_len,
                case.avg_wpm,
            );
            assert_eq!(actual, case.expected);
        }
    }

    #[test]
    fn schedule_new_and_review_progression() {
        let now = 1_750_000_000_000_i64;
        let fresh = FsrsCard::default();

        let again = schedule_card(&fresh, Rating::Again, now);
        assert_eq!(again.state, "learning");
        assert_eq!(again.lapses, 1);
        assert!(again.scheduled_days < 0.01);

        let good = schedule_card(&fresh, Rating::Good, now);
        assert_eq!(good.state, "review");
        assert!(good.scheduled_days >= 1.0);

        let easy = schedule_card(&fresh, Rating::Easy, now);
        assert!(easy.scheduled_days > good.scheduled_days);

        let later = now + (good.scheduled_days * MS_PER_DAY) as i64;
        let second = schedule_card(&good, Rating::Good, later);
        assert!(second.stability > good.stability);
        assert!(second.scheduled_days > good.scheduled_days);

        let lapsed = schedule_card(&second, Rating::Again, later + MS_PER_DAY as i64);
        assert_eq!(lapsed.state, "relearning");
        assert_eq!(lapsed.lapses, 1);
        assert!(lapsed.stability <= second.stability);
    }
}
