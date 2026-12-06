import { appearanceFor, effectKey } from '/js/render-guicheng/vfx/skinEffects.js';
import { planFor, planKeys } from '/js/render-guicheng/vfx/skills.js';

/** Prepare the equipped skill's casts, strikes and projectiles before the first combat event. */
export function openingEffects(index, lineup, lookup, keyForInfo) {
  const keys = new Set();
  for (const info of lineup) {
    const { plan, unitKey } = planFor(index, { info, rec: lookup(info), unitKey: keyForInfo?.(info) });
    if (!plan) continue;
    const appearance = appearanceFor(index, info, unitKey);
    const add = k => { if (k) keys.add(effectKey(appearance, k)); };
    for (const k of planKeys(plan)) add(k);
    const mode = index.units[unitKey]?.modes?.[plan.mode];
    const projectiles = new Set([...plan.projectiles, ...plan.attacks.map(a => a.projectile)]);
    function attack(a) {
      if (!a) return;
      for (const rows of [a.cast, a.hit, a.castTarget, a.inputTarget]) {
        for (const row of rows || []) {
          for (const k of row.effects || []) add(k);
          for (const k of row.slots || []) add(k);
          add(row.hookEffectAfterFirstAttack);
        }
      }
      projectiles.add(a.projectileKey);
      for (const k of a.extraProjectileKeys || []) projectiles.add(k);
      for (const sub of a.abilities || []) attack(sub);
    }
    attack(mode?.attack);
    for (const p of projectiles) {
      for (const k of index.projectiles?.[p]?.effects || []) add(k);
    }
  }
  return [...keys];
}
