import { ANNIHILATION_DIFFICULTY, EROSION_ENDLESS } from '../../../shared/annihilation-constants.js';
import { isDuelMode } from '../../../shared/duel-constants.js';
import { numOr, posIntOr } from './roster.js';
import { DEFAULTS } from './economy.js';

export const AVATAR_WIN_STREAK = Object.freeze([3, 5]);
export const AVATAR_BOSS_DAMAGE = Object.freeze([0.2, 0.5, 0.8]);
/** An ascending list of positive numbers, else the fallback. @param {any} v @param {readonly number[]} d */
const thresholdsOr = (v, d) => (Array.isArray(v) && v.length && v.every((x, i) => typeof x === 'number' && x > 0 && (i === 0 || x > v[i - 1])) ? v : d);

/** Game seconds per real second of a battle (forced 2×): combat limits in data are real seconds (combatTimeLimit). */
export const COMBAT_TIME_SCALE = 2;

/**
 * The boss / hidden-core queue. Every tier up to 蚀流 5 keeps the pairs the mode's own schedule knows (report §2.6); 无尽
 * turns the tail into "30回合后每经过3个回合出boss、隐秘核心": one Final Assault every ENDLESS_BOSS_EVERY rounds, its Hidden
 * Core right behind it (R33/34, R36/37 …). The run itself is unbounded — the table is materialised ENDLESS_PAIR_HORIZON
 * rounds ahead and the pairs past it are derived arithmetically (nextBossRound / pairOfRound).
 */
const ENDLESS_BOSS_EVERY = 3;
const ENDLESS_PAIR_HORIZON = 600;
/** 蚀流 5's four chapters (14/15, 19/20, 24/25, 29/30) — also the base 无尽湮灭 extends. */
const ENDLESS_BASE_PAIRS = Object.freeze([[14, 15], [19, 20], [24, 25], [29, 30]]);
/** 蚀流 3–4 add the 90-round chapter's first pair (R14/15) to the 19/20 one. */
const EROSION_3_PAIRS = Object.freeze([[14, 15], [19, 20]]);

/**
 * 无尽湮灭's 决策 (SP / 机变) cadence: up to R29 the mode's own rule stands (a 决策 after every even round, drafted on the
 * odd round after it), after it one opens every ENDLESS_DECISION_EVERY rounds — R33, R37, R41 …
 */

const ENDLESS_DECISION_UNTIL = 29;
const ENDLESS_DECISION_EVERY = 4;

export class Rounds {
  // ---- mode -----------------------------------------------------------------------------------------

  get isSolo() {
    if (typeof this.isSoloOverride === 'boolean') return this.isSoloOverride;
    return this.mode.type === 'SINGLE' || /^mode_single_/.test(this.modeId || '');
  }
  get difficulty() { return this.mode.difficulty || (this.modeId ? String(this.modeId).split('_').pop().toUpperCase() : 'NORMAL'); }

  /** The mode's 特殊阶段 kind table (`config.modes[ZHAJING].spPhaseKinds`: round → 'jibian' | 'express' | 'bountyHigh'). */
  spPhaseKinds() {
    const m = this.mode.spPhaseKinds;
    return this.zhajing && m && typeof m === 'object' && !Array.isArray(m) ? m : null;
  }

  /**
   * 炸惊模拟 规则5/6: which special phase a 机变 round runs — 'jibian' (惊变阶段: three 惊变 cards, pick one) or
   * 'express' (企鹅物流的快递, which replaces 悬赏决策) or 'bountyHigh'. null ⇒ the ordinary weighted draw over
   * choices.json's families (and null for every mode that is not ZHAJING).
   * @param {number} round
   * @returns {string | null}
   */
  spPhaseKind(round) {
    const map = this.spPhaseKinds();
    if (!map) return null;
    const v = map[String(round)];
    return typeof v === 'string' && v ? v : null;
  }

  /**
   * The 蚀流 6 · 无尽湮灭 flag: the run has no last round, no toxic fog, no banned bonds and no weight on the random rolls.
   */
  get endless() { return this.mode.difficulty === ANNIHILATION_DIFFICULTY && this.erosion >= EROSION_ENDLESS; }

  /**
   * 蚀流 6 · 无尽湮灭 has no mode-imposed last round — the run ends only when every player is eliminated (the match's own
   * check). 蚀流 5 plays the extended 30-round table; every tier below it keeps the mode's own 19.
   */
  get lastRound() {
    if (this.endless) return null;
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY && this.erosion >= 5) return 30;
    if (Number.isInteger(this.mode.lastRound) && this.mode.lastRound > 0) return this.mode.lastRound;
    return this.modeId === 'mode_single_funny' ? 9 : 14;
  }
  /**
   * The Final Assault round. 蚀流 5 moves it to R29 (R30, the run's last hidden core, follows it); 无尽湮灭 has no single
   * one to announce, so the view publishes the first chapter's — the per-round answer is bossRoundFor(r).
   */
  get bossRound() {
    if (this.endless) return ENDLESS_BASE_PAIRS[0][0];
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY && this.erosion >= 5) return 29;
    return Number.isInteger(this.mode.bossRound) && this.mode.bossRound > 0 ? this.mode.bossRound : this.lastRound;
  }
  /** The Hidden Core round (R30 at 蚀流 5; the first chapter's at 无尽湮灭 — the per-round answer is hiddenRoundFor(r)). */
  get hiddenRound() {
    if (this.endless) return ENDLESS_BASE_PAIRS[0][1];
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY && this.erosion >= 5) return 30;
    return Number.isInteger(this.mode.hiddenRound) && this.mode.hiddenRound > 0 ? this.mode.hiddenRound : null;
  }
  get maxShopLevel() { return posIntOr(this.mode.maxShopLevel, DEFAULTS.maxShopLevel); }

  /**
   * The boss / hidden-core queue of the run: each pair is one Final Assault followed by its Hidden Core. The match and the
   * public view walk it instead of comparing the single bossRound/hiddenRound, which is why 蚀流 3+ can have several
   * chapters: e1–2 one pair, e3–4 two, e5 four, 无尽湮灭 the four then one every 3 rounds (report §2.6).
   * A mode that is not ANNIHILATION keeps the one pair its bossRound/hiddenRound fields describe.
   * @returns {Array<[number, number]>}
   */
  bossHiddenPairs() {
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY) {
      if (this.endless) return this._endlessPairs();
      if (this.erosion >= 5) return ENDLESS_BASE_PAIRS.map((p) => p.slice());
      if (this.erosion >= 3) return EROSION_3_PAIRS.map((p) => p.slice());
      return this.bossRound && this.hiddenRound ? [[this.bossRound, this.hiddenRound]] : [[19, 20]];
    }
    return this.bossRound && this.hiddenRound ? [[this.bossRound, this.hiddenRound]] : [];
  }
  /**
   * 无尽湮灭's queue (memoised): 蚀流 5's four pairs, then one pair every ENDLESS_BOSS_EVERY rounds from the first round
   * after R30 — R30 is that tier's last hidden core, so the next Final Assault is R33 (Hidden Core R34), then R36/37 …
   * up to ENDLESS_PAIR_HORIZON. isLastHidden never calls the horizon the end and nextBossRound derives the next pair
   * arithmetically once the table runs out.
   * @returns {Array<[number, number]>}
   */
  _endlessPairs() {
    if (this._pairs) return this._pairs;
    const out = ENDLESS_BASE_PAIRS.map((p) => p.slice());
    const lastHidden = ENDLESS_BASE_PAIRS[ENDLESS_BASE_PAIRS.length - 1][1];
    for (let boss = lastHidden + ENDLESS_BOSS_EVERY; boss <= ENDLESS_PAIR_HORIZON; boss += ENDLESS_BOSS_EVERY) out.push([boss, boss + 1]);
    this._pairs = out;
    return out;
  }
  /** Memoised on the endless path: roundCfg / the public view ask these per round and the endless table is 194 pairs. */
  bossRounds() {
    if (this.endless) return (this._bossRounds ||= this._endlessPairs().map((p) => p[0]));
    // FUNNY has a final assault but no hidden core to pair it with.
    if (this.bossRound && !this.hiddenRound) return [this.bossRound];
    return this.bossHiddenPairs().map((p) => p[0]);
  }
  hiddenRounds() {
    if (this.endless) return (this._hiddenRounds ||= this._endlessPairs().map((p) => p[1]));
    return this.bossHiddenPairs().map((p) => p[1]).filter((n) => Number.isInteger(n));
  }
  isBossRound(r) { return this.bossRounds().includes(Number(r)); }
  isHiddenRound(r) { return this.hiddenRounds().includes(Number(r)); }
  /** The Hidden Core behind Final Assault `bossRound` (null when that round opens no chapter). */
  hiddenAfter(bossRound) { const p = this.bossHiddenPairs().find((x) => x[0] === Number(bossRound)); return p ? p[1] : null; }
  /** The Final Assault after Hidden Core `hiddenRound` (null on the run's last chapter). */
  nextBossRound(hiddenRound) {
    const pairs = this.bossHiddenPairs();
    const i = pairs.findIndex((p) => p[1] === Number(hiddenRound));
    if (i >= 0 && pairs[i + 1]) return pairs[i + 1][0];
    // 无尽湮灭: past the materialised table the cadence continues arithmetically (hidden h → the boss of the next pair)
    if (this.endless && i >= 0) return Number(hiddenRound) - 1 + ENDLESS_BOSS_EVERY;
    return null;
  }
  /** Whether Hidden Core `r` closes the run. 无尽湮灭: never — a hidden core always leads on to the next boss. */
  isLastHidden(r) {
    if (this.endless) return false;
    const h = this.hiddenRounds();
    return h.length > 0 && Number(r) === h[h.length - 1];
  }
  /** The chapter round `r` belongs to ({ boss, hidden }): its own pair, else the next one still to come. */
  pairOfRound(r) {
    const n = Number(r) || 0;
    const pairs = this.bossHiddenPairs();
    for (const [boss, hidden] of pairs) {
      if (n === boss || n === hidden) return { boss, hidden };
      if (n < boss) return { boss, hidden };
    }
    const last = pairs[pairs.length - 1];
    if (!last) return null;
    // 无尽湮灭: the next pair after the table's last one, by the same cadence. Below it the queue simply has no round
    // after its last pair (the run ends at lastRound), so the last chapter is the answer.
    return this.endless ? { boss: last[0] + ENDLESS_BOSS_EVERY, hidden: last[1] + ENDLESS_BOSS_EVERY } : { boss: last[0], hidden: last[1] };
  }
  /** The Final Assault that closes the chapter round `r` is in (the public view's per-round bossRound). */
  bossRoundFor(r) { const p = this.pairOfRound(r); return p ? p.boss : this.bossRound; }
  /** The Hidden Core round of that chapter (the public view's per-round hiddenRound). */
  hiddenRoundFor(r) { const p = this.pairOfRound(r); return p ? p.hidden : this.hiddenRound; }

  /**
   * Every leader template the mode knows: its Final Assault leaders (rounds.19) and its Hidden Core ones (rounds.20)
   * merged into one map. 无尽湮灭 draws its leader from the whole pool, so every boss id has to resolve on every boss and
   * hidden-core round (waves.js buildBossWave falls back to the map's first entry otherwise).
   * @param {Record<string, any>} rounds
   * @returns {Record<string, any>}
   */
  _allBossTemplates(rounds) {
    const a = rounds && rounds['19'] && rounds['19'].bossTemplates && typeof rounds['19'].bossTemplates === 'object' ? rounds['19'].bossTemplates : {};
    const b = rounds && rounds['20'] && rounds['20'].bossTemplates && typeof rounds['20'].bossTemplates === 'object' ? rounds['20'].bossTemplates : {};
    return { ...a, ...b };
  }

  /**
   * The round level's config. The mode's data only carries R1–R20, so 湮灭模拟 repeats its chapters: every Final Assault
   * replays the R19 level and every Hidden Core the R20 one (carrying that chapter's own isBoss/isHidden marks), and the
   * normal rounds past R20 cycle the R14–R18 level set with combat / level time pinned to 115 s — that cycle is what
   * 无尽湮灭 runs on forever. A mode that is not ANNIHILATION gets its own row (or null) exactly as before.
   */
  roundCfg(r) {
    const rounds = this.mode.rounds;
    const base = rounds && typeof rounds === 'object' && rounds[String(r)] && typeof rounds[String(r)] === 'object' ? rounds[String(r)] : null;
    if (this.mode.difficulty !== ANNIHILATION_DIFFICULTY || !rounds || typeof rounds !== 'object') return base;
    const bossCfg = rounds['19'];
    const hiddenCfg = rounds['20'];
    if (this.isBossRound(r)) {
      if (this.endless && bossCfg) return { ...bossCfg, bossTemplates: this._allBossTemplates(rounds), isBoss: true, isHidden: false };
      if (Number(r) === 19) return bossCfg || base;
      if (bossCfg) return { ...bossCfg, isBoss: true, isHidden: false };
    }
    if (this.isHiddenRound(r)) {
      if (this.endless && hiddenCfg) return { ...hiddenCfg, bossTemplates: this._allBossTemplates(rounds), isBoss: true, isHidden: true };
      if (Number(r) === 20) return hiddenCfg || base;
      if (hiddenCfg) return { ...hiddenCfg, isBoss: true, isHidden: true };
    }
    // normal rounds from R21 on cycle the R14–R18 level set (蚀流 5 and the endless tail)
    if (this.erosion >= 5 && Number(r) >= 21) {
      const pick = rounds[String(14 + ((Number(r) - 21) % 5))] || rounds['16'];
      if (!pick || typeof pick !== 'object') return base;
      return { ...pick, bossTemplates: null, isBoss: false, isHidden: false, combatTimeLimit: 115, levelMaxPlayTime: 115, isSpPrepare: false };
    }
    return base;
  }

  /**
   * Whether round `r` opens a 决策 (the SP / 机变 draft) — the one question the match asks (phases.js through spRounds,
   * the public view's spRound flag, the test commands). 湮灭模拟 drafts after every even round, so the draft opens on the
   * odd round after it; a Hidden Core never has one (there is no prep board to draft for) while a Final Assault keeps it.
   * 无尽湮灭 keeps that cadence up to R29 and then opens one every ENDLESS_DECISION_EVERY rounds.
   * @param {number} r
   * @returns {boolean}
   */
  isSpRound(r) {
    if (isDuelMode(this.modeId)) return false;
    const n = Number(r) || 0;
    if (this.mode.difficulty !== ANNIHILATION_DIFFICULTY) {
      return (Array.isArray(this.mode.spRounds) ? this.mode.spRounds : []).includes(n);
    }
    if (n < 3 || n % 2 !== 1) return false;
    if (this.endless) {
      if (n <= ENDLESS_DECISION_UNTIL) return true;
      return n > ENDLESS_DECISION_UNTIL + 1 && (n - ENDLESS_DECISION_UNTIL) % ENDLESS_DECISION_EVERY === 0;
    }
    if (this.isHiddenRound(n)) return false;
    return n < (this.hiddenRound || this.lastRound + 1);
  }

  /**
   * The 决策 rounds the mode knows. A mode that is not ANNIHILATION reads its own data list; 湮灭模拟 derives them, and the
   * list is bounded — 无尽湮灭's cadence never ends, so the live answer is isSpRound (this is for previews and tests).
   * @returns {number[]}
   */
  spRounds() {
    // DUEL borrows the wave schedule only. Card choices still resolve inside prep.
    if (isDuelMode(this.modeId)) return [];
    if (this.mode.difficulty === ANNIHILATION_DIFFICULTY) {
      if (this.endless) {
        const out = [];
        for (let r = 3; r <= ENDLESS_DECISION_UNTIL; r += 2) out.push(r);
        for (let r = ENDLESS_DECISION_UNTIL + ENDLESS_DECISION_EVERY; r <= ENDLESS_PAIR_HORIZON; r += ENDLESS_DECISION_EVERY) out.push(r);
        return out;
      }
      const end = this.hiddenRound || this.lastRound + 1;
      const out = [];
      for (let r = 3; r < end; r += 2) out.push(r);
      return out;
    }
    const listed = Array.isArray(this.mode.spRounds) ? this.mode.spRounds.filter((n) => Number.isInteger(n)) : [];
    // 炸惊模拟: `spPhaseKinds` 本身就是回合表。data 只写 kind 表而漏写 `spRounds` 时，特殊阶段永远不进门
    // （phases.js 用 `spRounds().includes(round)` 判断入口）—— 这是「静默失效」的典型，所以这里从 kind 表派生。
    if (!listed.length) {
      const kinds = this.spPhaseKinds();
      if (kinds) return Object.keys(kinds).map(Number).filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
    }
    return listed;
  }

  /** Real-second prep timer for round r (null = untimed). */
  prepTime(r) {
    const rc = this.roundCfg(r);
    if (!rc) return this.isSolo ? null : 90;
    const v = rc.prepTime;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
  }

  /** The round level's `maxPlayTime` (config rounds[r].combatTimeLimit) as data gives it — REAL seconds. */
  combatTimeLimitReal(r) {
    const rc = this.roundCfg(r);
    const v = rc ? rc.combatTimeLimit : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
    const m = this.mode.combatTimeLimit && this.mode.combatTimeLimit[String(r)];
    return typeof m === 'number' && Number.isFinite(m) && m > 0 ? m : 60;
  }

  /**
   * Combat time limit of round r in GAME seconds (what the Battle and 联防 use): maxPlayTime × the forced battle speed
   * (config.combatTimeScale, default COMBAT_TIME_SCALE 2). `maxPlayTime` counts real seconds of the 2× battle: read
   * as game seconds, the rounds' own spawn schedules would not fit (R2 spawns its last flyer at 43 s of a 45 s limit,
   * R3 at 62 s of 55 s — enemies that can never be killed, or never spawn), while × 2 every limit is ≈ the last spawn +
   * one flyer crossing (R2 43 + 44 ≈ 90, R3 62 + 44 ≈ 110, R5 38 + 67 ≈ 110). docs/BALANCE.md §2.1.
   */
  combatTimeLimit(r) {
    return this.combatTimeLimitReal(r) * this.combatTimeScale;
  }

  /** Game seconds per real second of a battle (config.combatTimeScale, default COMBAT_TIME_SCALE 2). */
  get combatTimeScale() {
    const k = numOr(this.config.combatTimeScale, COMBAT_TIME_SCALE);
    return k > 0 ? k : COMBAT_TIME_SCALE;
  }

  /**
   * The boss round level's `maxPlayTime` (config rounds[r].levelMaxPlayTime, 120) in REAL seconds — the countdown of
   * the Final Assault / Hidden Core. It is not a hard stop there ("计时结束后战斗仍然会继续", research 01 §10); null
   * when the data has none.
   */
  bossLevelTime(r) {
    const rc = this.roundCfg(r);
    const v = rc ? rc.levelMaxPlayTime : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
    // 业主 2026-10-20：超限的 Boss 轮（R20/25/30…）在 config 里没有自己的回合行，
    // 沿用 R14 最终攻势的 120 秒，并按档位每往后一档 +10 秒（R20=120、R25=130、R30=140…）。
    // 这条分支以前是死代码（F1：gd.overlimit 从未置位）→ bossRounds 拿到 null → deadline=0，
    // 超限 Boss 轮顶栏没有倒计时，而 150 真实秒后 LP 照扣。现在由 Match 传 overlimit 点亮。
    if (this.overlimit) {
      // 只给**真正的无限 Boss 轮**（R16 起每 5 回合；R20/25/30…）合成时钟，规则与
      // infiniteWaves.isInfiniteBossRound 一致。R16–R19 这类普通轮必须是 null（它们有自己的战斗时限，
      // 读这里会凭空多出一个「Boss 关倒计时」）。
      const rr = Math.round(Number(r) || 0);
      if (!(rr >= 16 && rr % 5 === 0)) return null;
      const base = this.bossLevelTimeBase();
      if (!(base > 0)) return null;
      const step = Math.max(0, Math.floor((rr - 20) / 5));
      return base + step * 10;
    }
    return null;
  }

  /** 超限 Boss 轮的基准时限：取最终攻势那一关的 levelMaxPlayTime（config rounds[bossRound]）。 */
  bossLevelTimeBase() {
    const rc = this.roundCfg(this.bossRound || 14);
    const v = rc ? rc.levelMaxPlayTime : undefined;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 120;
  }

  timer(key) {
    const t = this.config.timers && this.config.timers[key];
    return typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : DEFAULTS.timers[key] ?? 10;
  }

  get lpCapPerRound() { return posIntOr(this.config.lpCapPerRound, DEFAULTS.lpCapPerRound); }
  /**
   * The avatar's 完美连胜 levels (§37.148): the streak lengths — rounds in a row without an LP loss — where level 1 and 2
   * start. 规程's constData playerAvatarWinStreakThresholds ([3, 5]); a version without it takes 规程's values (the owner
   * asked for the badge in every version).
   */
  get winStreakThresholds() { return thresholdsOr(this.config.constants?.playerAvatarWinStreakThresholds, AVATAR_WIN_STREAK); }
  /**
   * The avatar's 领袖伤害 levels (§37.148): the player's share of the round's leader pool where levels 1–3 start. 规程's
   * constData playerAvatarBossDamageThresholds ([0.2, 0.5, 0.8], the BOSS_HIT tickers' steps); other versions likewise.
   */
  get bossDamageThresholds() { return thresholdsOr(this.config.constants?.playerAvatarBossDamageThresholds, AVATAR_BOSS_DAMAGE); }
  /**
   * Boss overtime (`bossTurnHpReduceTime` 150 / 1 LP per second): a server turn timer of turnInfoDataDict like
   * prepPhaseTime, so REAL seconds on the same clock as the boss level's 120 s maxPlayTime (combat limits are real
   * seconds, docs/BALANCE.md §2.1) — the level countdown runs out first, the battle continues, and the merged team LP
   * drains 1 per real second from the 150 s mark (research 01 §10, 06 §11.7). Read as game seconds the drain would
   * start at 75 real s (45 s before the countdown ends) at 2 LP per real second.
   */
  get bossOvertimeAfterReal() { return Math.max(0, numOr(this.config.bossOvertimeAfter, DEFAULTS.bossOvertimeAfter)); }
  /** Team LP drained per REAL second of overtime. */
  get bossOvertimeDrainReal() { return Math.max(0, numOr(this.config.bossOvertimeDrainPerSec, DEFAULTS.bossOvertimeDrainPerSec)); }
  /** Overtime start in GAME seconds of a boss field clock (150 real s × the forced 2× = 300). */
  get bossOvertimeAfter() { return this.bossOvertimeAfterReal * this.combatTimeScale; }
  /** Team LP drained per GAME second of overtime (1 per real second = 0.5 per game second). */
  get bossOvertimeDrain() { return this.bossOvertimeDrainReal / this.combatTimeScale; }
  /**
   * Team LP the overtime drain has taken when a boss field clock reads `gt` game seconds: bossOvertimeDrainReal per
   * whole REAL second past bossOvertimeAfterReal (the first point at 151 real s).
   */
  bossOvertimeDue(gt, afterReal = this.bossOvertimeAfterReal) {
    const over = (Number(gt) || 0) / this.combatTimeScale - afterReal;
    return over >= 1 ? Math.floor(over) * this.bossOvertimeDrainReal : 0;
  }

  get hiddenCore() {
    const h = this.config.hiddenCore && typeof this.config.hiddenCore === 'object' ? this.config.hiddenCore : {};
    return {
      single: numOr(h.single, DEFAULTS.hiddenCore.single),
      multi: numOr(h.multi, DEFAULTS.hiddenCore.multi),
      minTeamLpExclusive: numOr(h.minTeamLpExclusive, DEFAULTS.hiddenCore.minTeamLpExclusive),
      difficulties: Array.isArray(h.difficulties) ? h.difficulties : DEFAULTS.hiddenCore.difficulties,
    };
  }
}
