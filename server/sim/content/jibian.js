// server/sim/content/jibian.js — 炸惊模拟 惊变 (jibian) card content (我方 99 张).
//
// PORT NOTE (0.3.1-mod.4 → 0.3.3). Semantic port of modref/v2.1/server/sim/content/jibian.js. Only the ZHAJING mode
// ever reaches this module: a card arrives as an EffectRef with the key `jibian:<effectId>` (server/match/choices.js),
// and without this file a 惊变 card is a name, a rarity and a flavour line that changes nothing.
//   * battle side — install(battle) reads every `jibian:` ref of every player and applies the card's battle part.
//     Every hook is gated by the picks themselves, so a non-ZHAJING battle (no refs) installs nothing.
//   * prep side — registerMeta(registry) registers one `jibian:<effectId>` handler per card; `onChoicePick` fires
//     exactly once per pick (ctx.source.kind === 'effect'), so it is the "when this card is picked" hook.
// Unlike a 机变 card a 惊变 card has NO data/effects.json record: its numbers are authored here.
//
// ADAPTATIONS to 0.3.3 (the reference pack's own APIs that no longer exist):
//   * `../damage.js` was split: `periodicDamage` now comes from the public settlement entry `../attack.js`.
//   * `u.redeployLocked` is gone; "无法再部署" is `u.respawnAt = Infinity` (battle/deploy.js _checkRedeploys skips it).
//   * `s.critRate` / `dmg.crit` do not exist (the pack's content/forge.js owned them): 黑闪 (jibian_heishan) stays
//     authored but is inert until the 锻造器 lands — see the card's comment.
//   * `battle.jibianChen3WaveCap` is written but no 0.3.3 kit reads it yet (kits/ops/op-chen3.js owns the cap).
//   * support/index.js lost `hasJibian` (and the isMember 惊变 branches); this module exports `hasJibian` so the
//     battle side can ask without importing the 惊变 registry (see the report: isMember needs engine-core wiring).
// RNG: battle.random is `battle.rng` (server/sim/rng.js createRng); prep side uses `ctx.rng`. No Math.random anywhere.

export { JIBIAN_COUNTER_KEYS, JIBIAN_CASH_ITEMS } from './jibian/cash.js';
export { SKADI_CORRUPTED, jibianGarrisonExtra, jibianOnlyHighRarity, jizhongyidianTarget, registerMeta } from './jibian/cards.js';
export { installJibianBonds } from './jibian/bonds.js';
export { picksOf, hasJibian, doubleAmmoForJibian, heartsteelScale, install } from './jibian/hooks.js';
