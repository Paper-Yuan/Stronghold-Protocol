// ui/gameLogic/phases.js — phase families, banners, the round's result box and 战斗结束 sound, countdowns, the round
// start's deploy replay. Re-exported from ../gameLogic.js.

import { PHASE } from '../../../../shared/constants.js';
import { OVERLIMIT_TIME_BONUS_SEC } from '../../../../shared/infiniteMode.js';
import { bossLevelSeconds } from '../matchStatus.js';
import { clamp, int, isObj, roundCfgRow, sortedPlayers } from './shared.js';
import { normalizeSp } from './draft.js';
import { t } from '../../../../shared/i18n.js';


// ---- phases ----------------------------------------------------------------------------------------

const COMBAT_PHASES = new Set([PHASE.COMBAT, PHASE.UNITE, PHASE.FINAL_ASSAULT, PHASE.HIDDEN_CORE]);
// 超限词条三选一（SP_DRAFT）沿用 prep 的画面：战场照常显示，浮层叠在上面
const PREP_PHASES = new Set([PHASE.PREP, PHASE.SP_DRAFT, PHASE.ROUND_START]);

/**
 * Which screen family a phase belongs to.
 * @param {string} phase
 * @returns {'loading'|'briefing'|'draft'|'custom'|'boot'|'prep'|'combat'|'settle'|'result'}
 */
export function phaseMode(phase) {
  if (!phase) return 'loading';
  if (phase === PHASE.INFO_CHECK) return 'briefing';
  if (phase === PHASE.BAND_DRAFT) return 'draft';
  // 规程 · 选择自编 (act3autochess): its own pre-game step between the strategy draft and 协议启动
  // (server/match/match/phases.js enterCustomCheck). The four 盟约 versions never reach this phase.
  if (phase === PHASE.CUSTOM_CHECK) return 'custom';
  if (phase === PHASE.BATTLE_CHECK) return 'boot';
  if (phase === PHASE.RESULT) return 'result';
  if (phase === PHASE.SETTLE) return 'settle';
  if (COMBAT_PHASES.has(phase)) return 'combat';
  if (PREP_PHASES.has(phase)) return 'prep';
  return 'prep';
}

export const isCombatPhase = (phase) => COMBAT_PHASES.has(phase);
/**
 * The HUD's "你已被淘汰 · 可继续观战队友" pill of an eliminated player: outside combat only — in combat and in the SETTLE
 * after it the combat HUD (screens/game.js CombatHud, rendered for mode 'settle' too) already says it, and two
 * elimination banners never show at once.
 * @param {boolean} alive
 * @param {string|null|undefined} phase
 */
export const showDeadPill = (alive, phase) => !alive && !COMBAT_PHASES.has(phase) && phase !== PHASE.SETTLE;
export const isBossPhase = (phase) => phase === PHASE.FINAL_ASSAULT || phase === PHASE.HIDDEN_CORE
  // 业主 2026-10-21：双 Boss 的 2.6 秒预警里血条继续挂在顶部（数字停在 0），
  // 阶段切换后服务端换血池，它自己从 100% 重开 —— 这里不额外画任何东西。
  || phase === PHASE.BOSS_PHASE2_WARN;

/**
 * 顶栏「回合 N」框的读数（ui/hud.js TopBar）：官方在隐秘核心与越过本模式最后一回合时读成 `??`（unknown round）。
 * 超限模拟没有「最后一回合」——R15 隐秘核心与 R16+ 都是真实回合，一律显示数字（业主 2026-11-02：
 * 「超限模式的隐秘回合不该显示？？」）。普通模式（含湮灭的无尽档：lastRound 为 null）逐字节不变。
 * @param {any} pub m.public
 * @returns {string} '??' | 'N' | '--'
 */
export function roundTextOf(pub) {
  const hidden = !pub?.isInfinite
    && (pub?.phase === PHASE.HIDDEN_CORE || (Number.isFinite(pub?.lastRound) && pub.round > pub.lastRound));
  return hidden ? '??' : pub?.round > 0 ? String(pub.round) : '--';
}

/**
 * Banner shown when a phase starts: { title, sub?, tone } or null.
 * @param {string|null|undefined} phase
 * @param {any} pub m.public
 * @param {{ alive?: boolean, spectator?: boolean }} [viewer] the local viewer (screens/game.js): `alive` false for an
 *   eliminated player, `spectator` for a spectator seat — it has no row in m.public, so `pub` cannot tell
 */
/**
 * The family of the round's open SP draft (m.public.sp). `sp.family` is the server's own key (choices.js generateDraft
 * returns it and every card carries it too); the first card's `family` is the fallback, so a frame whose top-level key is
 * missing still reads as what it is — **炸惊模拟's 惊变 draft is an SP draft of family 'jibian'**, and calling it 机变阶段 was
 * a real defect on the real machine (2026-10-28, handoff/shots/zhajing-667x375-jibian.png).
 * @param {any} pub m.public
 * @returns {string|null}
 */
export function draftFamilyOf(pub) {
  const sp = pub && pub.sp;
  if (!sp) return null;
  if (typeof sp.family === 'string' && sp.family) return sp.family;
  const cards = Array.isArray(sp.cards) ? sp.cards : [];
  const card = cards.find((c) => c && typeof c.family === 'string' && c.family);
  return card ? card.family : null;
}

/** Whether the round's open draft is 炸惊模拟's 惊变 (family 'jibian'). */
export const isJibianDraft = (pub) => draftFamilyOf(pub) === 'jibian';

/**
 * Whether the round's open draft is 超限模拟's 「词条」三选一 (family 'overlimit', 业主 2026-10-31). It rides the same
 * SP_DRAFT phase and the same `g.choice` intent as 机变 / 惊变 — only the card face (`.zjov` / `.zjcard`) and the pick's
 * side effect differ, so the client needs one more branch, never a new phase.
 * @param {any} pub m.public
 */
export const isOverlimitRelicDraft = (pub) => draftFamilyOf(pub) === 'overlimit';

/** Whether the round is 超限模拟 (solo_infinite / coop_infinite)'s own Boss 轮 — R20/25/30… (R16 起每 5 回合一次).
 *  The round number says it on its own: `m.public.bossRound` is the ordinary mode's single value (14 / 15) and never
 *  marks the infinite segment, so every "is this a boss round" client decision (banners, prep camera, boss field)
 *  must ask this as well (业主 2026-11-03: 无限轮次的 Boss 轮在准备期也要切到 Boss 场地).
 * @param {any} pub m.public @param {number} [r] round (default: pub.round)
 * @returns {boolean}
 */
export function isInfiniteBossRound(pub, r = pub?.round) {
  const n = Number(r);
  return !!pub?.isInfinite && Number.isInteger(n) && n >= 20 && n % 5 === 0;
}

export function phaseBanner(phase, pub, { alive = true, spectator = false } = {}) {
  const r = int(pub?.round, 0);
  switch (phase) {
    case PHASE.BATTLE_CHECK: return { title: t('协议启动'), micro: 'PROTOCOL START', tone: 'mint', sub: t('模拟即将开始'), duration: 2600 };
    // round income goes to the seats still in only (server/match/match/phases.js startRound; eliminate() zeroes funds
    // and pendingFunds): an eliminated player or a spectator seat reads 观战中, never 资金已到账 (GitHub #236, PR #237)
    case PHASE.ROUND_START: {
      // 超限的 Boss 轮（R20/25/30…）：横幅要说清这是领袖轮，不是普通回合（业主 2026-10-19）
      const infBoss = isInfiniteBossRound(pub, r);
      if (infBoss) return { 
        title: t('第 {r} 回合', { r }), micro: `ROUND ${String(r).padStart(2, '0')} // BOSS`, tone: 'red',
        sub: spectator || alive === false ? t('观战中') : t('敌方领袖即将来袭') 
      };
      return { title: t('第 {r} 回合', { r }), micro: `ROUND ${String(r).padStart(2, '0')}`, tone: 'mint',
        sub: spectator || alive === false ? t('观战中') : t('资金已到账') };
    }
    // 炸惊模拟的惊变阶段也是 SP_DRAFT，但它是**惊变**、不是机变：横幅与胶囊都必须说对（2026-10-28 真机 667×375 截图上
    // 眉题写着 CONTINGENCY / 机变阶段，卡片却是惊变卡）。副标题沿用既有词条「选择一项」，不新增字面量。
    // 超限「词条」同理：它也是 SP_DRAFT，但既不是机变也不是惊变（业主 2026-10-31），眉题与标题都换成词条那套。
    case PHASE.SP_DRAFT: return isJibianDraft(pub)
      ? { title: t('惊变阶段'), micro: 'MUTATION', tone: 'mint', sub: t('选择一项') }
      : isOverlimitRelicDraft(pub)
        // 负面词条三选一（业主 2026-10-31 第二批）也是 family 'overlimit'：眉题换成 NEGATIVE、色调走警示红，
        // 与饰品那一档一眼分开。两条都是技术眉题（不是 i18n 词条），标题仍用既有 msgid `t('词条抉择')`。
        ? (pub?.sp && pub.sp.negative === true
          ? { title: t('词条抉择'), micro: 'NEGATIVE', tone: 'red', sub: t('选择一项') }
          : { title: t('词条抉择'), micro: 'RELIC', tone: 'mint', sub: t('选择一项') })
        : { title: t('机变阶段'), micro: 'CONTINGENCY', tone: 'gold', sub: t('依次选择机变') };
    case PHASE.PREP: {
      // 业主 2026-10-20：超限的 Boss 轮在**休整期**就要提示，让玩家提前调整阵容。
      const infBoss = isInfiniteBossRound(pub, r);
      if (infBoss) return { 
        title: t('休整期'), micro: `ROUND ${String(r).padStart(2, '0')} // BOSS NEXT`, tone: 'red',
        sub: spectator || alive === false ? t('观战中') : t('本回合为领袖轮：打完它开启词条抉择') 
      };
      return { title: t('休整期'), micro: `ROUND ${String(r).padStart(2, '0')} // REST`, tone: 'mint', sub: t('部署干员，准备迎敌') };
    }
    case PHASE.COMBAT: return { title: t('作战开始'), micro: 'COMBAT', tone: 'orange', sub: t('各自行动阶段') };
    case PHASE.UNITE: {
      const names = new Map(sortedPlayers(pub).map((p) => [p.playerId, p.name || t('博士')]));
      const helpers = Array.isArray(pub?.unite?.helpers) ? pub.unite.helpers.map((id) => names.get(id)).filter(Boolean) : [];
      return { title: t('联防阶段'), micro: 'JOINT DEFENSE', tone: 'orange', sub: helpers.length ? t('联防：{names}', { names: helpers }) : t('完美作战的博士迎战突破防线的敌人') };
    }
    case PHASE.FINAL_ASSAULT: return { title: t('最终攻势'), micro: 'FINAL ASSAULT', tone: 'red', sub: t('击败敌方领袖') };
    case PHASE.HIDDEN_CORE: return { title: t('隐秘核心'), micro: 'HIDDEN CORE', tone: 'red', sub: t('被源石侵蚀的假想敌') };
    case PHASE.SETTLE: return null;
    default: return null;
  }
}

// ---- the round's result box and 战斗结束 sound (GitHub #235; PR #112 by @Convey123) ------------------------------------
// The official round result dialog (research 09 §3.1 "Round result dialog"): 「作战结束」 with 「全员无伤！」, or
// 「生命值减少」 and the LP lost — official words only (the owner's review of PR #112, 2026-10-05: the
// remake's own 「联防成功 / 联防失败：还有 N 只突破防线」 line is not in the official dialog). screens/game.js shows it
// (ui/components.js ResultDialog) and plays the matching BATTLEOVER sound when SETTLE starts — the moment is [ASSUMED]:
// the sources do not time the dialog, and a 联防 leaker's number exists only after the 联防. Boss rounds have no SETTLE
// (最终攻势 / 隐秘核心 go to the result screen or the Hidden Core round), so they get neither [ASSUMED].

/** How long a result box (ui/components.js ResultDialog) stays up, ms — inside SETTLE's 3 s (server DELAYS.SETTLE). */
export const RESULT_BOX_MS = 2800;

/**
 * What this round's own battle cost the viewer: `min(cap, leaks)`, exactly what settlement charges outside a 联防.
 * `cost` is what screens/game.js `roundLossRef` kept while the battle ran — `leaks` = counted enemies that got through
 * (the highest the round showed: the settled state reads 0 again and must not wipe it), `cap` = the per-round LP cap.
 * @param {{ leaks?: number, cap?: number } | null | undefined} cost
 * @returns {number|null} null when this round's battle was never seen (not in the round, a reconnect landing on SETTLE)
 */
export function ownRoundLoss(cost) {
  if (!cost) return null;
  const leaks = Number.isFinite(cost.leaks) ? Math.max(0, Math.trunc(cost.leaks)) : null;
  if (leaks == null) return null;
  const cap = Number.isFinite(cost.cap) && cost.cap > 0 ? Math.trunc(cost.cap) : 10; // no cap known → the official 10
  return Math.min(cap, leaks);
}

/**
 * 战斗结束: one of the official `BATTLEOVER_*` sounds (all three in data/assets.json audio.sfx.ui) — `battleOverReduce`
 * when the round cost the viewer LP, `battleOverNoReduce` when a 联防 ran and the viewer was charged nothing,
 * `battleOverNormal` otherwise; null when this round's battle was never seen. The client data names the three but not
 * their triggers: the mapping is [ASSUMED] (PR #112; the owner's review called the three sounds right).
 * The loss is the authority's per-player charge when a 联防 resolved (`uniteLoss`, m.public.uniteResult.losses — a
 * leaker whose enemies the helpers stopped paid 0), else the own battle's (`ownRoundLoss`).
 * @param {{ leaks?: number, cap?: number, unite?: boolean } | null | undefined} cost
 * @param {number|null} [uniteLoss]
 * @returns {'battleOverReduce'|'battleOverNoReduce'|'battleOverNormal'|null}
 */
export function battleOverSfx(cost, uniteLoss = null) {
  if (!cost) return null;
  // `uniteLoss == null` means "no 联防 figure" (Number(null) would read as 0)
  const authority = uniteLoss == null ? NaN : Number(uniteLoss);
  const loss = Number.isFinite(authority) ? Math.max(0, Math.trunc(authority)) : ownRoundLoss(cost);
  if (loss == null) return null;
  if (loss > 0) return 'battleOverReduce';
  return cost.unite ? 'battleOverNoReduce' : 'battleOverNormal';
}

/**
 * The official round result dialog for the viewer's own LP charge `loss`: 「作战结束」 + 「全员无伤！」 (mint) at 0, else
 * 「生命值减少 −N」 (red).
 * @param {number} loss
 * @returns {{ title: string, micro: string, tone: string, sub: string, duration: number }}
 */
export function roundResultBox(loss) {
  const n = Math.max(0, Math.trunc(Number(loss) || 0));
  return n === 0
    ? { title: t('作战结束'), micro: 'BATTLE OVER', tone: 'mint', sub: t('全员无伤！'), duration: RESULT_BOX_MS }
    : { title: t('作战结束'), micro: 'BATTLE OVER', tone: 'red', sub: t('生命值减少 −{n}', { n }), duration: RESULT_BOX_MS };
}

/**
 * The result box of a round whose 联防 resolved: the same official dialog, its number the authority's charge for the
 * viewer (m.public.uniteResult.losses — in a 联防 a leaker pays for the survivors, not for its own battle's leaks, so the
 * client cannot work it out). The official words only, and only when they are true:
 *   生命值减少 −N  the round charged the viewer N (red);
 *   全员无伤！     nothing got through (`through` 0): nobody paid, true for every participant (mint);
 *   title alone   the 联防 leaked but the viewer was not charged (a helper, a spared leaker — 全员无伤！ would claim the
 *                 teammate who paid was unharmed too, and the official dialog has no other line; orange). Also the
 *                 reading of a view without `losses`, which never falls back to the own battle's leaks.
 * A viewer `losses` does not list — a spectator seat, a player eliminated before the round — gets no box, as in a
 * round without 联防, where a viewer without a battle gets none (and no sound) [ASSUMED].
 * @param {{ through?: number, losses?: Record<string, number> } | null | undefined} res m.public.uniteResult
 * @param {string|null|undefined} selfId the viewer's playerId
 * @returns {{ title: string, micro: string, tone: string, sub: string, duration: number } | null} null: no 联防 resolved, or not in the round
 */
export function uniteResultBox(res, selfId) {
  const through = Number(res?.through);
  if (!isObj(res) || !Number.isFinite(through) || through < 0) return null;
  const losses = isObj(res.losses) ? res.losses : null;
  if (losses && (selfId == null || !Object.hasOwn(losses, selfId))) return null;
  const raw = losses ? Number(losses[selfId]) : NaN;
  const loss = Number.isFinite(raw) ? Math.max(0, Math.trunc(raw)) : null;
  if (loss != null && loss > 0) return roundResultBox(loss);
  if (loss != null && through === 0) return roundResultBox(0);
  return { title: t('作战结束'), micro: 'BATTLE OVER', tone: 'orange', sub: '', duration: RESULT_BOX_MS };
}

/**
 * The result box of a round without 联防: the own battle's cost as kept while it ran (`ownRoundLoss`; the live pending
 * value is 0 again by the time SETTLE renders). null without a battle seen this round.
 * @param {{ leaks?: number, cap?: number } | null | undefined} cost
 */
export function battleResultBox(cost) {
  const loss = ownRoundLoss(cost);
  return loss == null ? null : roundResultBox(loss);
}

/**
 * Label of the prep capsule ("休息一下" in the original).
 * `pub` is optional: with it, a 炸惊 惊变 draft says 惊变阶段 instead of the generic 机变阶段 (see draftFamilyOf).
 */
export function prepCapsuleLabel(phase, pub = null) {
  if (phase === PHASE.SP_DRAFT) {
    if (isJibianDraft(pub)) return t('惊变阶段');
    if (isOverlimitRelicDraft(pub)) return t('词条抉择');
    return t('机变阶段');
  }
  if (phase === PHASE.ROUND_START) return t('回合开始');
  if (phase === PHASE.BATTLE_CHECK) return t('协议启动');
  if (phase === PHASE.SETTLE) return t('回合结算');
  return t('休息一下');
}

// ---- the round start's deploy replay (PR #416) ---------------------------------------------------------------

/**
 * The own board's pieces in deployment order — the order the battle deploys them (sim Battle.start; PRTS 卫戍协议/帮助
 * "按从上到下>从左到右的顺序部署。优先部署干员，随后为召唤物"): the operators by column from the left, top to bottom within a
 * column (col asc, row desc, in board coordinates — so the mirrored right half of a boss prep also starts from its own
 * left), then the summons the same way. A placed item (画卷) is not one of them.
 * @param {any[]|null|undefined} board m.private board
 * @returns {number[]} uids
 */
export function deployOrder(board) {
  const rank = (p) => (p.kind === 'chess' ? 0 : 1);
  return (Array.isArray(board) ? board : [])
    .filter((p) => isObj(p) && Number.isInteger(p.uid) && Number.isInteger(p.row) && Number.isInteger(p.col) && (p.kind === 'chess' || p.kind === 'token'))
    .sort((a, b) => rank(a) - rank(b) || a.col - b.col || b.row - a.row || a.uid - b.uid)
    .map((p) => p.uid);
}

/**
 * Whether the round start's replay is due and which pieces play it (PR #416 by @Cromemadnd; the maintainer's confirmation
 * from official play, 2026-10-13: at the start of every round the operators on the board replay their Start clip and
 * landing sound one after another in deployment order). Due once per round, during 回合开始, on the viewer's own board —
 * never a scouted or watched teammate's board, a spectator seat or an eliminated player — while it holds pieces.
 * `replayed` is the round the screen last scheduled: the screen marks a round only once the field view took the sequence
 * (render/app.js replayDeploys found the pieces), so a view or a board not built yet is asked again on the next render of
 * the phase, and a reconnect or a re-render of the same round replays nothing.
 * @param {{ phase?: string|null, round?: number|null, replayed?: number|null, ownBoard?: boolean, board?: any[]|null }} [s]
 * @returns {{ round: number, uids: number[] } | null}
 */
export function roundStartReplay({ phase = null, round = null, replayed = null, ownBoard = false, board = null } = {}) {
  if (phase !== PHASE.ROUND_START || !Number.isInteger(round) || round === replayed || !ownBoard) return null;
  const uids = deployOrder(board);
  return uids.length ? { round, uids } : null;
}

// ---- countdown -------------------------------------------------------------------------------------

/**
 * Countdown display state.
 * @param {number|null|undefined} deadline server epoch ms (0/null = untimed)
 * @param {number} now server-corrected epoch ms
 * @param {number} [total] total seconds of the phase (for the 5-bar gauge)
 * @param {number} [warnAt] seconds at/below which the digits turn orange
 * @returns {{ remain: number|null, warn: boolean, bars: number, text: string, frac: number }}
 */
export function countdownState(deadline, now, total, warnAt = 10) {
  if (!(Number.isFinite(deadline) && deadline > 0) || !Number.isFinite(now)) {
    return { remain: null, warn: false, bars: 0, text: '--', frac: 0 };
  }
  const remain = Math.max(0, Math.ceil((deadline - now) / 1000));
  const t = Number.isFinite(total) && total > 0 ? total : null;
  const frac = t ? clamp(remain / t, 0, 1) : 1;
  const bars = remain === 0 ? 0 : t ? clamp(Math.ceil(frac * 5), 0, 5) : 5;
  return { remain, warn: remain <= warnAt, bars, text: String(Math.min(999, remain)).padStart(2, '0'), frac };
}

/**
 * The seconds of one pre-game enter step (`config.timers.enterSteps[].time`), or null when the data does not name it.
 * @param {any} config data/config.json @param {string} step e.g. 'CUSTOM_CHECK'
 */
function enterStepSeconds(config, step) {
  const steps = Array.isArray(config?.timers?.enterSteps) ? config.timers.enterSteps : [];
  const row = steps.find((s) => s && s.step === step);
  return Number.isFinite(row?.time) ? row.time : null;
}

/**
 * The pre-game steps the step header counts (upstream v0.4.2 `pregameSteps`): the data's `timers.enterSteps` without
 * BATTLE_CHECK (规程 3 — 确认本局信息 / 选择策略 / 选择自编; 盟约 2). The four 盟约 versions' configs name two, so their
 * header reads "1/2" and "2/2" exactly as before.
 * @param {any} config data/config.json
 * @returns {string[]}
 */
export function pregameSteps(config) {
  const steps = config?.timers?.enterSteps;
  if (!Array.isArray(steps) || !steps.length) return ['INFO_CHECK', 'BAND_CHECK'];
  return steps.map((s) => s && s.step).filter((s) => s && s !== 'BATTLE_CHECK');
}

/** How many pre-game steps the header counts (规程 3, 盟约 2). @param {any} config */
export function pregameStepCount(config) {
  return pregameSteps(config).length || 2;
}

/**
 * 1-based index of a pre-game step. BAND_DRAFT is the table's BAND_CHECK.
 * @param {any} config @param {string} step
 */
export function pregameStepIndex(config, step) {
  const key = step === 'BAND_DRAFT' ? 'BAND_CHECK' : step;
  const steps = pregameSteps(config);
  const i = steps.indexOf(key);
  if (i >= 0) return i + 1;
  if (key === 'INFO_CHECK') return 1;
  if (key === 'BAND_CHECK') return 2;
  return steps.length || 2;
}

/**
 * Nominal length (s) of the current timed phase from data/config.json, or null when unknown/untimed.
 * @param {any} pub m.public
 * @param {any} config data/config.json
 * @param {string|null} [myId]
 */
export function phaseTotalSeconds(pub, config, myId = null) {
  if (!isObj(pub)) return null;
  const timers = isObj(config?.timers) ? config.timers : {};
  const row = roundCfgRow(pub, config);
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  switch (pub.phase) {
    case PHASE.INFO_CHECK: return num(timers.infoCheck) ?? 25;
    // one countdown: the current turn's (m.public.draft.turnSeconds = Match.BAND_TURN_SECONDS; user playtest #4 item 4)
    case PHASE.BAND_DRAFT: return num(pub.draft?.turnSeconds) ?? num(timers.bandTurn) ?? 30;
    // 规程 · 选择自编: the enter step's own seconds (config.timers.enterSteps CUSTOM_CHECK `time`, 30 on 规程; the
    // server's gamedata.customCheckSeconds) — null while untimed (solo / a lone human: m.public.diyCheck.untimed)
    case PHASE.CUSTOM_CHECK: return pub.diyCheck?.untimed === true ? null : num(enterStepSeconds(config, 'CUSTOM_CHECK')) ?? 30;
    case PHASE.BATTLE_CHECK: return num(timers.battleCheck) ?? 3;
    case PHASE.SP_DRAFT: {
      const sp = normalizeSp(pub.sp, pub.players);
      const first = !sp || sp.pickedCount === 0;
      return first ? (num(timers.spFirst) ?? 30) : (num(timers.spTurn) ?? 16);
    }
    case PHASE.PREP: return num(row?.prepTime);
    // 超限模拟：服务端的作战时限多了 OVERLIMIT_TIME_BONUS_SEC 秒（shared/infiniteMode.js，叠加点 match/phases.js），
    // 这里的「本阶段总秒数」是倒计时那五格量表的**分母**，不跟着加会让量表在头 15 秒一直满格。常量同一处，别写第二份 15。
    case PHASE.COMBAT:
    case PHASE.UNITE: {
      const limit = num(row?.combatTimeLimit);
      if (limit == null) return limit;
      return pub.isInfinite ? limit + OVERLIMIT_TIME_BONUS_SEC : limit;
    }
    // 最终攻势 / 隐秘核心: m.public.deadline is the level's 120 s countdown (maxPlayTime; the battle goes on past it)
    case PHASE.FINAL_ASSAULT:
    case PHASE.HIDDEN_CORE: return bossLevelSeconds(pub, config);
    default: return null;
  }
}
