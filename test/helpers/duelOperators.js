// Historical DUEL card effects for interpreter tests only. Never change the live pool or its registry.
import { compileOperatorEffects } from '../../server/duelx/effects.js';

// Phase D · 炎。主动成长只放置历战，永续条目由建战快照读取。
function yanOperators() {
  const field = 'yanShip';
  const allies = [field, 'victoriaShip'];
  const turn = { per: 'turn', n: 1, scope: 'cardName' };
  const card = (key, ...effects) => ({ key, effects });
  const effect = (slug, op, cost = null, extra = {}) => ({
    slug, trigger: 'onActivate', regions: ['board'], limit: turn, op, cost, ...extra,
  });
  const normal = { trigger: 'onNormalSummon' };
  const special = { trigger: 'onSpecialSummon' };
  const grave = { regions: ['grave'] };
  const gain = (n) => ({ kind: 'addCounter', key: 'yan', n });
  const pay = (n, funds = 0) => ({ counter: { key: 'yan', n }, ...(funds ? { funds } : {}) });
  const search = (filter) => ({ kind: 'search', field, allMatches: true, pick: 1, ...filter });
  const deploy = (n, funds, extra) => effect('deploy', { kind: 'deploySelf' }, pay(n, funds), { regions: ['hand'], ...extra });
  const alternate = (n, from, count) => effect('deploy', { kind: 'deploySelf' }, { funds: 2 }, {
    regions: ['hand'], costOptions: [pay(n), { sendEquip: { from, n: count } }],
  });
  const growth = (n, stat, pct) => {
    const op = { kind: 'addPersonalCounter', key: 'veteran', n: 1, cap: 5 };
    return [
      effect('grow', op, pay(n)),
      effect('veteran', { ...op, [stat]: pct }, null, { limit: { ...turn, passive: true } }),
    ];
  };
  return [
    card('p2:char_306_leizi', effect('charge', gain(2), null, normal)),
    card('p3:char_325_bison', deploy(1)),
    card('p1:char_4119_wanqin',
      effect('search', search({ cardType: 'SPELL' }), null, normal),
      effect('charge', gain(1), { banishSelf: true }, grave)),
    card('p2:char_4122_grabds',
      effect('charge', gain(1), null, { ...grave, trigger: 'onSelfToGrave', condition: { graveReason: 'effect' } }),
      effect('return', { kind: 'deploySelf' }, pay(2), grave)),
    card('p3:char_4078_bdhkgt', effect('search', search({ cardType: 'chess', maxTier: 3 }), pay(2))),
    card('p1:char_243_waaifu', deploy(2)),
    card('p2:char_1033_swire2', effect('notice', search(), pay(2, 1))),
    card('p3:char_308_swire',
      effect('charge', gain(2), { discard: 1, filter: { field } }),
      effect('draw', { kind: 'draw', n: 1 }, pay(3))),
    card('p3:char_4222_taraxa', effect('recycle', { kind: 'sequence', steps: [
      { kind: 'recover', field, cardType: 'SPELL', to: 'bottom' }, gain(2),
    ] }, null, normal)),
    card('p3:char_4082_qiubai', deploy(3, 0, { lock: { scope: 'after', fields: [field], minTier: 4 } })),
    card('p3:char_2026_yu', effect('yanyou', { kind: 'summonDragon', dragonId: 'enemy_9012_acloon', atkScale: 1 },
      pay(4, 2), { limit: { ...turn, per: 'game' } })),
    card('p2:char_136_hsguma', ...growth(2, 'defPct', 0.05)),
    card('p1:char_473_mberry', effect('charge', gain(2), { banishSelf: true }, grave)),
    card('p1:char_017_huang',
      effect('sweep', { kind: 'bounceHand', fields: allies, excludeSelf: true }, { funds: 1 }),
      alternate(3, 'hand', 1)),
    card('p1:char_4121_zuole', deploy(4, 2), effect('charge', gain(1), null, special)),
    card('p2:char_4196_reckpr', effect('reinforce', { kind: 'summonHand', field, maxTier: 3 }, pay(3))),
    card('p1:char_4080_lin', ...growth(3, 'hpPct', 0.05)),
    card('p3:char_322_lmlee', effect('funds', { kind: 'funds', n: 2 }, pay(3))),
    card('p3:char_2025_shu',
      effect('field', gain(1), null, { trigger: 'onRoundStart', condition: { boardFieldAtLeast: { field, n: 2 } } }),
      effect('recover', { kind: 'recover', field }, pay(4))),
    card('p3:char_2015_dusk', deploy(6, 3), ...growth(3, 'artsPct', 0.06)),
    card('p3:char_1040_blaze2', alternate(5, 'board', 2),
      effect('surge', { kind: 'grantExtraNormal', n: 1, allowedFields: allies, maxTier: 3 }, null, special)),
  ];
}

const OPERATOR_SPECS = Object.freeze([
  ...yanOperators(),
  {
    key: 'p3:char_1027_greyy2', effects: [
      // 整备期每回合一次：本字段场上 ≥2 名时 +1 资金
      { slug: 'harvest', trigger: 'onRoundStart', condition: { boardFieldAtLeast: { field: 'skillfulShip', n: 2 } }, op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p2:char_1021_kroos2', effects: [
      { slug: 'scout', trigger: 'onActivate', cost: { funds: 1 }, condition: { fieldAtLeast: { field: 'preciShip', n: 2 } }, op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },

  {
    key: 'p2:char_196_sunbr', effects: [
      // deploySelf：从手牌直接落场，不吃通常召唤额度（M1d-B 的 op 执行器；此处只是数据）
      { slug: 'hold', trigger: 'onActivate', condition: { tierAtLeast: 1 }, op: { kind: 'deploySelf' }, limit: { per: 'game', n: 1 } },
      { slug: 'insurance', trigger: 'onSold', op: { kind: 'funds', n: 2 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1019_siege2', effects: [
      { slug: 'lion', trigger: 'onActivate', cost: { funds: 2 }, condition: { boardFieldAtLeast: { field: 'victoriaShip', n: 1 } }, op: { kind: 'summon', tokenId: 'token_10040_siege2_vlion', n: 1 }, limit: { per: 'game', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1046_sbell2', effects: [
      { slug: 'bells', trigger: 'onActivate', cost: { funds: 2 }, op: { kind: 'draw', n: 2 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1039_thorn2', effects: [
      { slug: 'thorn', trigger: 'onActivate', cost: { funds: 1, discard: 1 }, op: { kind: 'search', field: 'swiftShip', n: 3, pick: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p2:char_1026_gvial2', effects: [
      { slug: 'revive', trigger: 'onActivate', cost: { funds: 3 }, condition: { graveChessField: 'sargonShip' }, op: { kind: 'revive', field: 'sargonShip', hpRatio: 0.5 }, limit: { per: 'game', n: 1 } },
    ],
  },
  {
    key: 'p2:char_102_texas', effects: [
      { slug: 'return', trigger: 'onActivate', condition: { boardFieldAtLeast: { field: 'siracusaShip', n: 1 } }, op: { kind: 'bounceDeck' }, limit: { per: 'turn', n: 1 } },
      { slug: 'bounty', trigger: 'onSold', op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1014_nearl2', effects: [
      { slug: 'sword', trigger: 'onActivate', cost: { funds: 1 }, condition: { boardFieldAtLeast: { field: 'raidShip', n: 1 } }, op: { kind: 'summon', tokenId: 'token_10019_nearl2_sword', n: 1 }, limit: { per: 'game', n: 1 } },
    ],
  },
  {
    key: 'p2:char_172_svrash', effects: [
      { slug: 'tactic', trigger: 'onActivate', cost: { funds: 1 }, condition: { boardFieldAtLeast: { field: 'kjeragShip', n: 1 } }, op: { kind: 'bounceHand', field: 'kjeragShip' }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1036_fang2', effects: [
      { slug: 'charge', trigger: 'onRoundStart', condition: { boardFieldAtLeast: { field: 'kazimierzShip', n: 2 } }, op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p2:char_103_angel', effects: [
      { slug: 'lucky', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_143_ghost', effects: [
      { slug: 'toll', trigger: 'onSold', op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p3:char_1012_skadi2', effects: [
      { slug: 'dedant', trigger: 'onActivate', cost: { funds: 2 }, condition: { boardFieldAtLeast: { field: 'egirShip', n: 1 } }, op: { kind: 'summon', tokenId: 'token_10017_skadi2_dedant', n: 1 }, limit: { per: 'game', n: 1 } },
    ],
  },
  {
    // 荒芜拉普兰德：M2-Core 把她的「击杀叠攻」从战斗侧移出（业主：干员叠层不在战斗中结算），改为整备期调度
    key: 'p3:char_1038_whitw2', effects: [
      { slug: 'redeal', trigger: 'onActivate', cost: { funds: 1 }, condition: { boardFieldAtLeast: { field: 'siracusaShip', n: 1 } }, op: { kind: 'bounceDeck' }, limit: { per: 'turn', n: 1 } },
    ],
  },
  {
    key: 'p2:char_173_slchan', effects: [
      // 崖心：有牌进墓时 +1 资金（onToGrave，每回合 1 次）—— 阿戈尔 / 不屈 那类「进墓触发」的样本
      { slug: 'salvage', trigger: 'onToGrave', op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
    ],
  },

  // 叙拉古 —— 灵活调度：弃 1 抽 1；付 1 换一次额外通常召唤
  { key: 'p3:char_358_lisa', effects: [
    { slug: 'grace', trigger: 'onActivate', cost: { discard: 1 }, op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
    { slug: 'tempo', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'extraSummon', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 谢拉格 —— 跨回合冻结（手牌 / 牌库顶）
  { key: 'p3:char_206_gnosis', effects: [
    { slug: 'insight', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'freezeCard', scope: 'hand', bonus: 'funds' }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p3:char_4013_kjera', effects: [
    { slug: 'preserve', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'freezeCard', scope: 'deckTop', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 拉特兰 —— 子弹（ammo）产出与消耗
  { key: 'p2:char_1032_excu2', effects: [
    { slug: 'round', trigger: 'onRoundStart', op: { kind: 'addCounter', key: 'ammo', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p2:char_213_mostma', effects: [
    { slug: 'volley', trigger: 'onActivate', cost: { counter: { key: 'ammo', n: 2 } }, op: { kind: 'draw', n: 2 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 卡西米尔 —— 堆墓 + 墓地苏生
  { key: 'p3:char_4064_mlynar', effects: [
    { slug: 'burden', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'mill', n: 2 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p3:char_423_blemsh', effects: [
    { slug: 'return', trigger: 'onActivate', cost: { funds: 3 }, condition: { graveChessField: 'kazimierzShip' }, op: { kind: 'revive', field: 'kazimierzShip', hpRatio: 0.5 }, limit: { per: 'game', n: 1 } },
  ] },
  // 伊比利亚 —— 炼金单元叠加与转化
  { key: 'p3:char_4009_irene', effects: [
    { slug: 'temper', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'addAlchemy', unit: 'amplify' }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p3:char_293_thorns', effects: [
    { slug: 'transmute', trigger: 'onActivate', condition: { alchemyAtLeast: 2 }, op: { kind: 'transmuteAlchemy', minUnits: 2 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 阿戈尔 —— 纯进墓触发
  { key: 'p3:char_4145_ulpia', effects: [
    { slug: 'deep', trigger: 'onToGrave', op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p3:char_474_glady', effects: [
    { slug: 'current', trigger: 'onToGrave', op: { kind: 'mill', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 维多利亚 / 萨尔贡 —— 装备与检索两条整备向
  { key: 'p2:char_4039_horn', effects: [
    { slug: 'banner', trigger: 'onRoundStart', condition: { equipped: true }, op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p3:char_4058_pepe', effects: [
    { slug: 'relic', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'search', field: 'sargonShip', n: 3, pick: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 供奉联动（M2 收官）：献祭场上 1 名友方干员
  { key: 'p3:char_1034_jesca2', effects: [
    // 涤火杰西卡：献祭 1 名友方 ⇒ 上级登场（不吃通常召唤额度）
    { slug: 'ascend', trigger: 'onActivate', cost: { sacrifice: 1 }, op: { kind: 'deploySelf' }, limit: { per: 'game', n: 1 } },
  ] },
  { key: 'p3:char_416_zumama', effects: [
    // 森蚺：献祭 1 名友方 ⇒ 抽 2 张
    { slug: 'feast', trigger: 'onActivate', cost: { sacrifice: 1 }, op: { kind: 'draw', n: 2 }, limit: { per: 'turn', n: 1 } },
  ] },
  // ==== 6 小盟约的跨字段润滑 ====
  // 灵巧：检索；精准：抽牌
  { key: 'p2:char_128_plosis', effects: [
    { slug: 'signal', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'search', field: 'skillfulShip', n: 3, pick: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p2:char_1021_kroos2', effects: [
    { slug: 'mark', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'draw', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  // 奥术：跨字段给指示物
  { key: 'p3:char_180_amgoat', effects: [
    { slug: 'spark', trigger: 'onActivate', cost: { funds: 1 }, op: { kind: 'addCounter', key: 'ammo', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },

  // 坚守：有装备时回资金；突袭：卖出即堆墓润滑墓地系
  { key: 'p3:char_202_demkni', effects: [
    { slug: 'bulwark', trigger: 'onRoundStart', condition: { equipped: true }, op: { kind: 'funds', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
  { key: 'p2:char_4087_ines', effects: [
    { slug: 'trail', trigger: 'onSold', op: { kind: 'mill', n: 1 }, limit: { per: 'turn', n: 1 } },
  ] },
]);

const OPERATOR_COMBAT_SPECS = Object.freeze([
  // 缄默德克萨斯：部署时对最近的 3 名敌人造成 120% 攻击的法术伤害并眩晕 1 秒
  { key: 'p2:char_1028_texas2', effects: [
    { slug: 'silence', trigger: 'onDeploy', op: { kind: 'damage', target: 'nearest', n: 3, pct: 1.2, dur: 1 }, limit: { per: 'game', n: 1 } },
  ] },
  // 白面鸮：部署时为全体友方回复 15% 最大生命
  { key: 'p2:char_128_plosis', effects: [
    { slug: 'drone', trigger: 'onDeploy', op: { kind: 'heal', target: 'allies', pct: 0.15 }, limit: { per: 'game', n: 1 } },
  ] },
  // 灰毫：部署时自身攻击力 +45%（本场一次）
  { key: 'p2:char_431_ashlok', effects: [
    { slug: 'ash', trigger: 'onDeploy', op: { kind: 'buffAtk', target: 'self', pct: 0.45 }, limit: { per: 'game', n: 1 } },
  ] },

  // 普罗旺斯：在场时【叙拉古】干员攻击力 +8%（光环，离场即撤）
  { key: 'p2:char_145_prove', effects: [
    { slug: 'aim', trigger: 'aura', op: { kind: 'buffAtk', target: 'field', field: 'siracusaShip', pct: 0.08 }, limit: null },
  ] },
  // 角峰：在场时【谢拉格】干员防御力 +15%
  { key: 'p3:char_199_yak', effects: [
    { slug: 'wall', trigger: 'aura', op: { kind: 'buffDef', target: 'field', field: 'kjeragShip', pct: 0.15 }, limit: null },
  ] },
  // 深巡：在场时【阿戈尔】干员射程 +1
  { key: 'p3:char_4137_udflow', effects: [
    { slug: 'deep', trigger: 'aura', op: { kind: 'buffRange', target: 'field', field: 'egirShip', n: 1 }, limit: null },
  ] },
  // 幽灵鲨：击杀后自回 20% 最大生命，每回合 2 次（一场战斗 = 一回合）
  { key: 'p3:char_143_ghost', effects: [
    { slug: 'feast', trigger: 'onKill', op: { kind: 'heal', target: 'self', pct: 0.2 }, limit: { per: 'turn', n: 2 } },
  ] },
  // 归溟幽灵鲨：被击倒时原地以 1 点生命复活，每场 1 次
  { key: 'p3:char_1023_ghost2', effects: [
    { slug: 'undying', trigger: 'onDown', op: { kind: 'revive', target: 'self', hp: 1 }, limit: { per: 'game', n: 1 } },
  ] },
]);

const prep = compileOperatorEffects(OPERATOR_SPECS, 'prep');
const combat = compileOperatorEffects(OPERATOR_COMBAT_SPECS, 'combat');

export function operatorFixture(chess) {
  const result = Object.fromEntries(Object.entries(chess).map(([id, x]) => [id, { ...x, effects: [] }]));
  for (const id of new Set([...Object.keys(prep), ...Object.keys(combat)])) {
    if (!chess[id]) throw new Error('Missing DUEL fixture operator ' + id);
    const effects = Object.freeze([...(prep[id] ?? []), ...(combat[id] ?? [])]);
    result[id] = Object.freeze({ ...chess[id], effects });
  }
  return Object.freeze(result);
}
