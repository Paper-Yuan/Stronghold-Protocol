// DUEL only. Additive percentages captured at end of preparation, never on combat events.
export function duelStrength(tier, round, profession = '') {
  const r = Math.min(15, Math.max(1, round));
  const early = Math.max(0, 5 - r) / 4;
  const late = Math.max(0, r - 4) / 9;
  const terminal = Math.max(0, tier - 3) / 3;
  const bridge = tier <= 3 ? early : 0;
  const growth = late * late;
  // First-wave transition and late-game terminal effects use separate windows.
  // Terminal abilities are static per battle. No kill/skill stacks or inherited counters.
  const finisher = r >= 9 && tier >= 5 ? (tier === 6 ? 1 : 0.6) : 0;
  const frontline = profession === 'TANK' || profession === 'WARRIOR';
  const support = profession === 'MEDIC' || profession === 'SUPPORT';
  const assault = r >= 14 ? (r === 14 ? 5.5 : 12) * terminal : 0;
  const boss = r >= 14 ? (r === 14 ? 1 : 2) * terminal : 0;
  return {
    atkPct: 0.8 * bridge + late + growth * (1 + 3 * terminal) + finisher * (frontline ? 0.5 : 1) + assault,
    hpPct: 0.8 * bridge + late * 1.5 + growth * (1 + terminal) + (frontline ? finisher : 0) + boss * 1.5,
    defPct: 0.4 * bridge + late * 0.8 + growth * 0.5 + (frontline ? finisher * 0.5 : 0) + boss * 0.6,
    aspd: Math.round(early * 15 + late * (20 + 40 * terminal) + finisher * (support ? 40 : 20) + boss * 25),
  };
}
