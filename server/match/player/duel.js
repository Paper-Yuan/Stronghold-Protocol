// server/match/player/duel.js — PlayerState methods: 决斗模拟's deck (M1a), and its 抽牌 / 墓地 / 洗切 (M1b).
//
// Installed on PlayerState.prototype by server/match/PlayerState.js (a method container: never instantiated; `this` is
// the player state).
//
// 牌库顺序约定（全仓唯一，见 server/duelx/deck.js 的文件头）：ps.deck 的 **index 0 是牌库顶**，index length−1 是牌库底；
// 抽牌从 0 取（shift()），牌库顶预览 = slice(0, 5)。这里的方法只读它。
//
// Why the deck is state and not a shop: 决斗模拟 replaces the shop with a deck (GDD 概述). M1a stopped at "a legal deck
// becomes an ordered virtual id list"; M1b is the draw itself (M1-PLAN §3): ROUND_START draws (4 at R1, 1 after), the
// paid 额外抽 draws one more in PREP, an overflow card goes to the 墓地区 at the prep deadline, an exhausted deck is
// refilled from the grave, and a paid 洗切 reshuffles the deck for 1 资金.
//
// 池守恒 (M1-PLAN §0 K1 + GDD §3.8 注): the DECK holds no pool copies and the GRAVE holds none either — drawing GAINS the
// card (acquireChess / acquireItem take the copies, exactly like a buy or a grant) and 送墓 RETURNS them before the
// grave entry is written. So `left + Σheld == cap` (invariants.js:239) holds at every point of a draw.
//
// Every method here is `isDuelRoom`-gated: an official match keeps `ps.deck === null`, `ps.grave === null` and its
// private view byte-identical (it never grows a `duel` key).

import { DuelDeck } from './duel/deck.js';
import { DuelDraw } from './duel/draw.js';
import { DuelSummon } from './duel/summon.js';
import { DuelGrave } from './duel/grave.js';
import { DuelEquipment } from './duel/equipment.js';
import { DuelTraps } from './duel/traps.js';
import { DuelSpells } from './duel/spells.js';

export class PlayerDuel {}

for (const part of [DuelDeck, DuelDraw, DuelSummon, DuelGrave, DuelEquipment, DuelTraps, DuelSpells]) {
  for (const key of Reflect.ownKeys(part.prototype)) {
    if (key === 'constructor') continue;
    if (Object.prototype.hasOwnProperty.call(PlayerDuel.prototype, key)) throw new Error(`PlayerDuel.${String(key)} is defined twice`);
    Object.defineProperty(PlayerDuel.prototype, key, Object.getOwnPropertyDescriptor(part.prototype, key));
  }
}
