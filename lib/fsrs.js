/* Tsumugu FSRS-5 Spaced Repetition Scheduler.
   Clean browser / Service-Worker / Node implementation of the open-source
   FSRS-5 algorithm specification from Open Spaced Repetition
   (https://github.com/open-spaced-repetition/ts-fsrs, MIT License).
   Includes lossless SM-2 -> FSRS-5 migration for legacy Tsumugu cards. */
(function (root) {
  'use strict';
  const LF = (root.LF = root.LF || {});

  const MIN = 60 * 1000;
  const DAY = 24 * 60 * 60 * 1000;

  /* Official FSRS-5 default 19 weights (Open Spaced Repetition, MIT License) */
  const DEFAULT_W = [
    0.40255, 1.18385, 3.173, 15.69105,
    7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925, 1.9395,
    0.11, 0.29605, 2.2698, 0.2315,
    2.9898, 0.51655, 0.6621
  ];
  const DECAY = -0.5;
  const FACTOR = 19 / 81; /* ensures (1 + FACTOR * t / S)^DECAY == 0.9 at t == S */
  const S_MIN = 0.01;
  const S_MAX = 36500;

  const STATE = { NEW: 0, LEARNING: 1, REVIEW: 2, RELEARNING: 3 };
  const RATING = { again: 1, hard: 2, good: 3, easy: 4 };

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function forgettingCurve(elapsedDays, stability) {
    if (!stability || stability <= 0) return 0;
    return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
  }

  function initStability(rating, w) {
    return Math.max(0.1, w[rating - 1]);
  }

  function initDifficulty(rating, w) {
    return clamp(w[4] - Math.exp(w[5] * (rating - 1)) + 1, 1, 10);
  }

  function nextDifficulty(d, rating, w) {
    const delta = -w[6] * (rating - 3);
    const damped = d + delta * ((10 - d) / 9);
    const d0Easy = initDifficulty(4, w);
    return clamp(w[7] * d0Easy + (1 - w[7]) * damped, 1, 10);
  }

  function shortTermStability(s, rating, w) {
    return clamp(s * Math.exp(w[17] * (rating - 3 + w[18])), S_MIN, S_MAX);
  }

  function nextRecallStability(d, s, r, rating, w) {
    const hardPenalty = rating === 2 ? w[15] : 1;
    const easyBonus = rating === 4 ? w[16] : 1;
    const gain = Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp(w[10] * (1 - r)) - 1) * hardPenalty * easyBonus;
    return clamp(s * (1 + gain), S_MIN, S_MAX);
  }

  function nextForgetStability(d, s, r, w) {
    const sNew = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
    /* FSRS-5 short-term upper bound: prevents Again + same-day Relearning Good
       from exceeding pre-lapse stability (matches open-spaced-repetition/ts-fsrs). */
    const sMax = Math.min(s, s / Math.exp(w[17] * w[18]));
    return clamp(Math.min(sNew, sMax), S_MIN, S_MAX);
  }

  function nextInterval(stability, retention, maxInterval) {
    const r = clamp(Number(retention) || 0.9, 0.7, 0.99);
    const raw = (stability / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
    return clamp(Math.round(raw), 1, Math.max(1, Number(maxInterval) || 36500));
  }

  function createEmptyState(now) {
    const t = now || Date.now();
    return {
      version: 5,
      state: STATE.NEW,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      lastReview: 0,
      due: t
    };
  }

  /* Lossless migration from legacy Tsumugu SM-2 card fields -> FSRS-5 state.
     Never resets or drops user reps, lapses, intervalDays, or due date. */
  function migrateCard(card) {
    if (!card) return createEmptyState(Date.now());
    if (card.fsrs && typeof card.fsrs === 'object' && card.fsrs.version === 5) {
      const f = card.fsrs;
      if (!Number.isFinite(f.state) || f.state < 0 || f.state > 3) f.state = STATE.NEW;
      if (!Number.isFinite(f.stability) || f.stability < 0) f.stability = 0;
      if (!Number.isFinite(f.difficulty) || f.difficulty < 0) f.difficulty = 0;
      if (f.difficulty > 0) f.difficulty = Number(clamp(f.difficulty, 1, 10).toFixed(4));
      if (!Number.isFinite(f.reps) || f.reps < 0) f.reps = Number(card.reps) || 0;
      if (!Number.isFinite(f.lapses) || f.lapses < 0) f.lapses = Number(card.lapses) || 0;
      if (!Number.isFinite(f.due) || f.due <= 0) f.due = Number(card.due) || Number(card.created) || Date.now();
      return f;
    }
    const now = Date.now();
    const reps = Number(card.reps) || 0;
    const lapses = Number(card.lapses) || 0;
    const iv = Number(card.intervalDays) || 0;
    const ease = Number(card.ease) || 2.5;
    const due = Number(card.due) || Number(card.created) || now;

    if (reps <= 0 && iv <= 0) {
      card.fsrs = createEmptyState(due);
      return card.fsrs;
    }
    if (iv <= 0) {
      /* Card was previously seen (e.g., graded again/hard in learning) */
      card.fsrs = {
        version: 5,
        state: lapses > 0 ? STATE.RELEARNING : STATE.LEARNING,
        stability: 0.4,
        difficulty: Number(clamp(10 - (ease - 1.3) * 4.2, 1, 10).toFixed(4)),
        elapsedDays: 0,
        scheduledDays: 0,
        reps: reps,
        lapses: lapses,
        lastReview: Math.max(0, due - 10 * MIN),
        due: due
      };
      return card.fsrs;
    }
    /* Mature / review card: at R=0.9, FSRS stability ~= scheduled interval in days */
    const stability = Math.max(0.4, iv);
    const difficulty = clamp(10 - (ease - 1.3) * 4.2, 1, 10);
    const lastReview = Math.max(Number(card.created) || 0, due - iv * DAY);
    card.fsrs = {
      version: 5,
      state: STATE.REVIEW,
      stability: Number(stability.toFixed(4)),
      difficulty: Number(difficulty.toFixed(4)),
      elapsedDays: 0,
      scheduledDays: iv,
      reps: reps,
      lapses: lapses,
      lastReview: lastReview,
      due: due
    };
    return card.fsrs;
  }

  function scheduleOne(stateObj, gradeName, now, opts) {
    const o = opts || {};
    const w = Array.isArray(o.w) && o.w.length === 19 ? o.w : DEFAULT_W;
    const retention = clamp(Number(o.requestRetention) || 0.9, 0.7, 0.99);
    const maxInterval = Math.max(1, Number(o.maximumInterval) || 36500);
    const rating = RATING[gradeName] || 3;
    const t = now || Date.now();
    const cur = Object.assign({}, stateObj);
    const elapsedDays = cur.lastReview > 0 ? Math.max(0, (t - cur.lastReview) / DAY) : 0;

    const next = {
      version: 5,
      state: cur.state,
      stability: cur.stability,
      difficulty: cur.difficulty,
      elapsedDays: Number(elapsedDays.toFixed(4)),
      scheduledDays: 0,
      reps: (cur.reps || 0) + 1,
      lapses: cur.lapses || 0,
      lastReview: t,
      due: t,
      requeue: false
    };

    if (cur.state === STATE.NEW) {
      /* Policy: Again (1m) and Hard (6m) stay in short-term Learning for in-session
         requeue; Good and Easy graduate directly to Review using exact FSRS-5
         S0(rating) and D0(rating). */
      next.stability = Number(initStability(rating, w).toFixed(4));
      next.difficulty = Number(initDifficulty(rating, w).toFixed(4));
      if (rating === 1) {
        next.state = STATE.LEARNING;
        next.scheduledDays = 0;
        next.due = t + 1 * MIN;
        next.requeue = true;
      } else if (rating === 2) {
        next.state = STATE.LEARNING;
        next.scheduledDays = 0;
        next.due = t + 6 * MIN;
        next.requeue = true;
      } else if (rating === 3) {
        const ivGood = nextInterval(next.stability, retention, maxInterval);
        next.state = STATE.REVIEW;
        next.scheduledDays = ivGood;
        next.due = t + ivGood * DAY;
      } else {
        const ivGood = nextInterval(initStability(3, w), retention, maxInterval);
        const ivEasy = Math.min(maxInterval, Math.max(ivGood + 1, nextInterval(next.stability, retention, maxInterval)));
        next.state = STATE.REVIEW;
        next.scheduledDays = ivEasy;
        next.due = t + ivEasy * DAY;
      }
      return next;
    }

    if (cur.state === STATE.LEARNING || cur.state === STATE.RELEARNING) {
      const sPrev = Math.max(S_MIN, cur.stability || initStability(3, w));
      const dPrev = clamp(cur.difficulty || initDifficulty(3, w), 1, 10);
      next.stability = Number(shortTermStability(sPrev, rating, w).toFixed(4));
      next.difficulty = Number(nextDifficulty(dPrev, rating, w).toFixed(4));
      if (rating === 1) {
        next.state = cur.state;
        next.scheduledDays = 0;
        next.due = t + 5 * MIN;
        next.requeue = true;
      } else if (rating === 2) {
        next.state = cur.state;
        next.scheduledDays = 0;
        next.due = t + 10 * MIN;
        next.requeue = true;
      } else if (rating === 3) {
        const ivGood = nextInterval(next.stability, retention, maxInterval);
        next.state = STATE.REVIEW;
        next.scheduledDays = ivGood;
        next.due = t + ivGood * DAY;
      } else {
        const sGood = shortTermStability(sPrev, 3, w);
        const ivGood = nextInterval(sGood, retention, maxInterval);
        const ivEasy = Math.min(maxInterval, Math.max(ivGood + 1, nextInterval(next.stability, retention, maxInterval)));
        next.state = STATE.REVIEW;
        next.scheduledDays = ivEasy;
        next.due = t + ivEasy * DAY;
      }
      return next;
    }

    /* STATE.REVIEW */
    const sPrev = Math.max(S_MIN, cur.stability || 1);
    const dPrev = clamp(cur.difficulty || 5, 1, 10);
    const r = forgettingCurve(elapsedDays, sPrev);
    next.difficulty = Number(nextDifficulty(dPrev, rating, w).toFixed(4));

    if (rating === 1) {
      next.lapses += 1;
      next.state = STATE.RELEARNING;
      next.stability = Number(nextForgetStability(dPrev, sPrev, r, w).toFixed(4));
      next.scheduledDays = 0;
      next.due = t + 10 * MIN;
      next.requeue = true;
      return next;
    }

    /* FSRS-5 REVIEW state always uses nextRecallStability (including same-day reviews
       where R -> 1 smoothly keeps stability near sPrev instead of distorting via shortTermStability). */
    const sHard = nextRecallStability(dPrev, sPrev, r, 2, w);
    const sGood = nextRecallStability(dPrev, sPrev, r, 3, w);
    const sEasy = nextRecallStability(dPrev, sPrev, r, 4, w);

    let ivHard = nextInterval(sHard, retention, maxInterval);
    let ivGood = nextInterval(sGood, retention, maxInterval);
    let ivEasy = nextInterval(sEasy, retention, maxInterval);
    ivHard = Math.min(ivHard, ivGood, maxInterval);
    if (ivGood <= ivHard && sGood > sHard) ivGood = Math.min(maxInterval, ivHard + 1);
    ivGood = Math.min(maxInterval, ivGood);
    ivEasy = Math.min(maxInterval, Math.max(ivEasy, ivGood + 1));

    next.state = STATE.REVIEW;
    if (rating === 2) {
      next.stability = Number(sHard.toFixed(4));
      next.scheduledDays = ivHard;
      next.due = t + ivHard * DAY;
    } else if (rating === 3) {
      next.stability = Number(sGood.toFixed(4));
      next.scheduledDays = ivGood;
      next.due = t + ivGood * DAY;
    } else {
      next.stability = Number(sEasy.toFixed(4));
      next.scheduledDays = ivEasy;
      next.due = t + ivEasy * DAY;
    }
    return next;
  }

  function formatInterval(due, now, scheduledDays) {
    const diffMs = Math.max(0, due - (now || Date.now()));
    if (!scheduledDays || scheduledDays < 1) {
      const mins = Math.max(1, Math.round(diffMs / MIN));
      if (mins < 60) return LF.t('{0} 分钟', mins);
      return LF.t('{0} 小时', Math.round(mins / 60));
    }
    const d = Math.round(scheduledDays);
    if (d < 30) return LF.t('{0} 天', d);
    if (d < 365) return LF.t('{0} 个月', (d / 30).toFixed(1).replace(/\.0$/, ''));
    return LF.t('{0} 年', (d / 365).toFixed(1).replace(/\.0$/, ''));
  }

  function grade(card, gradeName, now, opts) {
    const t = now || Date.now();
    const prevState = migrateCard(card);
    const next = scheduleOne(prevState, gradeName, t, opts);
    card.fsrs = {
      version: 5,
      state: next.state,
      stability: next.stability,
      difficulty: next.difficulty,
      elapsedDays: next.elapsedDays,
      scheduledDays: next.scheduledDays,
      reps: next.reps,
      lapses: next.lapses,
      lastReview: next.lastReview,
      due: next.due
    };
    /* Keep top-level legacy fields synchronized for UI & backwards compatibility */
    card.due = next.due;
    card.intervalDays = next.scheduledDays;
    card.reps = next.reps;
    card.lapses = next.lapses;
    card.lastGrade = gradeName;
    card.lastReview = next.lastReview;
    return { card: card, requeue: !!next.requeue, prevState: prevState, nextState: card.fsrs };
  }

  function previewAll(card, now, opts) {
    const t = now || Date.now();
    const base = migrateCard(card);
    const out = {};
    ['again', 'hard', 'good', 'easy'].forEach((g) => {
      const res = scheduleOne(base, g, t, opts);
      out[g] = {
        due: res.due,
        scheduledDays: res.scheduledDays,
        requeue: !!res.requeue,
        label: formatInterval(res.due, t, res.scheduledDays)
      };
    });
    return out;
  }

  function retrievability(card, now) {
    const st = migrateCard(card);
    if (st.state === STATE.NEW || !st.stability || !st.lastReview) return null;
    const elapsed = Math.max(0, ((now || Date.now()) - st.lastReview) / DAY);
    return forgettingCurve(elapsed, st.stability);
  }

  LF.fsrs = {
    STATE: STATE,
    DEFAULT_W: DEFAULT_W,
    createEmptyState: createEmptyState,
    migrateCard: migrateCard,
    grade: grade,
    previewAll: previewAll,
    retrievability: retrievability,
    formatInterval: formatInterval,
    forgettingCurve: forgettingCurve
  };
})(typeof window !== 'undefined' ? window : globalThis);
