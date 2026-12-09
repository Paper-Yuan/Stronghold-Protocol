// 规程 closure（「全能的」可露希尔）主题语音（UI 移植 B 阶段）：原版 `acClosureVoice.js` 的本仓版。
//
// 音源：`/ui-art-20261112-r1/audio/theme/ac_s_closur/CN_0xx.wav`（19 条，随美术包一起进来）。
// 走我方 `audio.js` 的语音通道（语音音量、静音、一次只放一条都沿用），只在 closure 主题下由调用方触发。
//
// 事件 → 台词（原版表）：
//   buy       调度干员  CN_012/013 —— 买到干员（槽位转 sold），**不是每次**（BUY_CHANCE）
//   upgrade   升级中心  CN_014/017 —— 调度中心升级成功
//   freeze    冻结      CN_021     —— 冻结商店
//   promo     晋升机会  CN_010/011 —— 商店出现凑成三星的那张
//   countdown 倒计时    CN_018     —— 休整期剩 10 s
//   perfect / imperfect CN_004-007 —— 回合结果
//   bossRound 领袖回合  CN_008     —— 最终攻势开场
// 本仓已接：upgrade / imperfect / perfect / buy / freeze；其余等对应组件接上再说。

import { audio } from '../audio.js';

const DIR = '/ui-art-20261112-r1/audio/theme/ac_s_closur/';

/** event → its lines (one drawn at random). */
export const CLOSURE_VO_MAP = Object.freeze({
  start: ['CN_001', 'CN_002', 'CN_003'],
  perfect: ['CN_004', 'CN_005'],
  imperfect: ['CN_006', 'CN_007'],
  bossRound: ['CN_008'],
  hiddenRound: ['CN_009'],
  promo: ['CN_010', 'CN_011'],
  buy: ['CN_012', 'CN_013'],
  upgrade: ['CN_014', 'CN_017'],
  countdown: ['CN_018'],
  elite: ['CN_019'],
  bond: ['CN_020'],
  freeze: ['CN_021'],
});

/** Share of operator purchases that get a 调度干员 line (the owner: 「不是每次购买都有」). */
export const BUY_CHANCE = 0.4;
/** Events that cut in on a line already on air; the others wait their turn (nothing plays). */
const PREEMPT = new Set(['countdown', 'start', 'perfect', 'imperfect', 'bossRound']);

let last = '';

/**
 * Play one line of `event` if the voice channel can take it.
 * @param {string} event a CLOSURE_VO_MAP key
 * @returns {boolean} whether a line started
 */
export function closureVo(event) {
  const ids = CLOSURE_VO_MAP[event];
  if (!ids) return false;
  try {
    if (!audio.ctx || !audio.voiceGain || audio.volumes.muted || audio.volumes.voice <= 0) return false;
    if (audio.voiceNode && !PREEMPT.has(event)) return false;
    // two lines of a pair: not the same one twice running
    const pool = ids.length > 1 ? ids.filter((id) => id !== last) : ids;
    const id = pool[Math.floor(Math.random() * pool.length)];
    last = id;
    audio._stopVoice?.();
    audio._playVoice(`${DIR}${id}.wav`, ++audio.voiceToken, 1);
    return true;
  } catch (err) {
    console.warn('[closure-vo]', event, err?.message || err);
    return false;
  }
}
