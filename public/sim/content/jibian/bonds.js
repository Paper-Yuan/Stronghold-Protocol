import { activeBonds } from '../jibianBonds.js';
import { itemsOf, itemKeyOf } from '../support/index.js';

// =====================================================================================================================
// 惊变羁绊（战斗侧）：凑齐固定惊变后生效的战斗侧效果。判定见 ../jibianBonds.js，prep 侧效果在 match/effectsMeta.js。

/** 纯视觉体型：多个效果各写一份乘区（1 = 不变），相加后落到 u.visualScale。 */
const setVisScalePart = (u, key, k) => {
  try {
    if (!u) return;
    const mem = (u.mem = u.mem || {});
    const parts = (mem.visScaleParts = mem.visScaleParts || {});
    parts[key] = Number(k) || 1;
    let v = 1;
    for (const p of Object.values(parts)) v += (Number(p) || 1) - 1;
    // 体型范围 0.325 – 7.99（owner 2026-10-26）
    u.visualScale = Math.max(0.325, Math.min(7.99, Math.round(v * 1000) / 1000));
  } catch { /* 视觉失败不影响对局 */ }
};

const BOND_ATTR = (battle, unit, key, mods) => {
  try { battle.addBuff(unit, { key: `jibianbond:${key}`, mods }); } catch { /* 出错不影响对局 */ }
};

/**
 * 把 17 个羁绊里「战斗侧」的部分装上。
 * ★ 2026-10-21（owner）：战场侧的惊变羁绊**只看自己的卡、只作用于自己的单位**（按玩家分别调用）。
 * @param {any} battle @param {Set<string>} owned 已拥有的惊变 effectId @param {any} playerId
 */
export function installJibianBonds(battle, owned, playerId = null) {
  const mine = (u) => !!u && u.side === 'ally' && (playerId == null || u.ownerId === playerId);
  const allies = () => {
    try {
      const list = battle.allies();
      return playerId == null ? list : list.filter((u) => mine(u));
    } catch { return []; }
  };
  let act = [];
  try { act = activeBonds(owned); } catch { act = []; }
  if (!act.length) return;
  const has = (id) => act.some((a) => a.def.id === id);
  const tierOf = (id) => { const a = act.find((x) => x.def.id === id); return a ? a.tier : 0; };

  // 工匠精神（owner 2026-10-25）：每装备 1 个维式战锤系列武器 → 攻击力 +5%（最终乘算）
  if (has('craftsman')) {
    const HAMMERS = new Set(['chess_item_1_01_e', 'chess_item_2_03_e', 'chess_item_3_09_e', 'chess_item_3_10_e', 'chess_item_4_09_e']);
    const apply = (u) => {
      if (!mine(u)) return;
      let cnt = 0;
      for (const id of itemsOf(u)) if (HAMMERS.has(itemKeyOf(id))) cnt++;
      if (cnt > 0) BOND_ATTR(battle, u, 'craftsman', { atkMul: 1 + 0.05 * cnt });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 钢化你心：我方所有干员生命值 +100%（最终乘算 hpMul ×2）
  if (has('steel_heart')) {
    const apply = (u) => { if (mine(u)) BOND_ATTR(battle, u, 'steel_heart', { hpMul: 2 }); };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 现代最强：技能不需要技力、攻击力 +1000%、攻速 +360、攻击距离 +2
  if (has('modern_strongest')) {
    const apply = (u) => {
      if (!mine(u)) return;
      if (u.skill && !u.skill.noSkill) u.skill.spCostMul = 0;
      // 键名必须是 buffs 的 `aspd` / `rangeExtend`（写成 attackSpeed / range 会被静默忽略）。
      // 优先级 -100：晚于六眼（10）执行，否则六眼的 spCostMul=0.1 会把「不再需要技力」覆盖回去。
      BOND_ATTR(battle, u, 'modern', { atkPct: 10, aspd: 360, rangeExtend: 2 });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: -100 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit), { priority: -100 });
    // 引擎把 0 倍率钳到最低 1 点技力：技能结束时补回这 1 点，下一次技能依旧立刻可用。
    battle.on('skillEnd', (ctx) => {
      const u = ctx && ctx.unit;
      if (!u || !mine(u)) return;
      const sk = u.skill;
      if (!sk || sk.noSkill || sk.kind === 'passive') return;
      if (Number(sk.spCostMul) !== 0) return;
      sk.gainSp(1, 'bond');
    });
  }

  // 重振荣光：卡西米尔干员 攻击力 +100%（二档翻倍）、攻击距离 +1
  const gloryTier = tierOf('glory');
  if (gloryTier > 0) {
    const mul = gloryTier >= 3 ? 2 : 1;
    const apply = (u) => {
      if (!mine(u)) return;
      const bonds = (u.def && u.def.bonds) || [];
      if (!bonds.includes('kazimierzShip')) return;
      BOND_ATTR(battle, u, 'glory', { atkPct: mul, rangeExtend: 1 });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 共感：开战时把所有我方干员的攻击力拉到「场上最高攻击力」那一档
  if (has('empathy')) {
    battle.on('battleStart', () => {
      const list = allies().filter((u) => u && u.alive !== false);
      if (!list.length) return;
      let top = 0;
      for (const u of list) top = Math.max(top, Number(u.s && u.s.atk) || 0);
      if (!(top > 0)) return;
      for (const u of list) {
        const cur = Number(u.s && u.s.atk) || 0;
        if (cur > 0 && top > cur) BOND_ATTR(battle, u, 'empathy', { atkMul: top / cur });
      }
    }, { priority: 30 });
  }

  // 光荣进化：【阿戈尔】干员基础数值 +300%
  if (has('glorious_evo')) {
    const apply = (u) => {
      if (!mine(u)) return;
      const bonds = (u.def && u.def.bonds) || [];
      if (!bonds.includes('egirShip')) return;
      BOND_ATTR(battle, u, 'evo', { hpMul: 4, atkMul: 4, defMul: 4 });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }

  // 伤害转伤害：所有伤害变真实伤害 + 攻击力 +50%
  //   `hit` 钩子在 mitigate 之前、type 在 hit 之后才被读取，所以在这里改 type 才有效；
  //   元素伤害保持元素结算（爆发有自己的通道，强转真伤会绕过元素抗性与爆发逻辑）。
  if (has('dmg2dmg')) {
    const apply = (u) => {
      if (!mine(u)) return;
      BOND_ATTR(battle, u, 'truedmg', { atkPct: 0.5 });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
    battle.on('hit', (ctx) => {
      const dmg = ctx && ctx.dmg;
      const src = (ctx && (ctx.credit ?? ctx.source)) || null;
      const t = ctx && ctx.target;
      if (!dmg || !src || !t || src.side !== 'ally' || t.side !== 'enemy' || !mine(src)) return;
      if (dmg.type === 'element' || dmg.type === 'elemental' || dmg.type === 'true') return;
      dmg.type = 'true';
    });
  }

  // 因为太怕痛就全点防御力了：一档 防御/法抗 +70%；二档 被阻挡的敌人每秒吃 10% 最大生命真伤。
  // ★ tierOf 返回的是**阈值**（tiers [2,3] → 2 或 3），不是档位序号：二档必须判 >= 3。
  const painTier = tierOf('toopainful');
  if (painTier >= 1) {
    const apply = (u) => {
      if (!mine(u)) return;
      BOND_ATTR(battle, u, 'toopainful', { defMul: 1.7, resMul: 1.7 });
    };
    battle.on('battleStart', () => { for (const u of allies()) apply(u); }, { priority: 20 });
    battle.on('deploy', (ctx) => apply(ctx && ctx.unit));
  }
  if (painTier >= 3) {
    let acc = 0;
    battle.on('tick', (c) => {
      acc += Number(c && c.dt) || 0;
      if (acc < 1) return;
      acc -= 1;
      for (const u of allies()) {
        if (!mine(u) || !Array.isArray(u.blocking)) continue;
        for (const e of u.blocking) {
          if (!e || !e.alive || !e.s) continue;
          const hp = Number(e.s.maxHp) || 0;
          if (!(hp > 0)) continue;
          try {
            battle.dealDamage(u, e, battle.makeDamage({ amount: hp * 0.1, type: 'true', canDodge: false, tags: ['jibian', 'toopainful'] }));
          } catch { /* 已死亡等：忽略 */ }
        }
      }
    }, { priority: -20 });
  }

  // 待 engine-core 补：great_seal / true_investor / roguelike_fan / cheat —— 前两个要新引擎能力（复活与资金记账），
  // 后两个的 prep 侧定义在 match/effectsMeta.js（战斗侧无需动作）。伟大封印的**战斗侧**已在 install() 里实现。
}

export { setVisScalePart, BOND_ATTR };
