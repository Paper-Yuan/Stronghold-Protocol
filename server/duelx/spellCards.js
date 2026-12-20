// server/duelx/spellCards.js — 决斗模拟's 魔法陷阱 roster: the cards a deck may hold besides 干员 and 装备 (GDD
// handoff/ygo-mode/gdd/deck-summon.md §1.1 / §1.4 / §5 — this roster is the "每字段 3–4 种" pool).
//
// WHY CODE, NOT A data/*.json: AGENTS.md "Generated data — never hand-edit data/*.json"; the pool is derived
// (tools/build-duelx.mjs), so the 魔陷 roster is authored here and MERGED INTO data/duelx/items.json by
// server/duelx/merge.js `applyDuelContent`. M1-PLAN §0 K3 is the reason they live in `items.json` at all: an item record
// resolves through `gd.item()`, so a 魔陷 needs no new `kind`, no new zone and no invariant change. There is no separate
// data/duelx/spells.json — DUELX_FILES stays the six files (merge.js).
//
// THE SIX FLAGS ARE LOAD-BEARING (M1-PLAN §2「魔陷记录形态」): `itemType:'SPELL'|'TRAP'`, `mergeable:false`,
// `shopExcluded:true`, `canGiveBond:false`, `requiresBondId:null`, `buffs:[]`. Without them the engine reads a 魔陷 as
// equipment or as a fusable copy: `checkItemMerges` (match/invariants.js:191) merges EQUIP copies, `rollItem`
// (match/pool.js:168 via gd.shopItemsByTier) sells shop items into the shop, and the bot's EQUIP branch tries to hang
// them on a 干员.
//
// Positional ids are part of saved decks. Preserve order and card identity when authoring future effects.
import { NORMAL_SPELLS } from './normalSpells.js';
import { SUPPORT_SPELLS } from './supportSpells.js';
import { DEFENSE_TRAPS } from './defenseTraps.js';
import { FIELD_TABLE } from './fields.js';

const ROSTER = Object.freeze([
  { field: 'skillfulShip', cards: [['search', '征召令'], ['revive', '归队令'], ['bounce', '巧劲'], ['trap', '绊索']] },
  { field: 'preciShip', cards: [['search', '瞄准镜'], ['revive', '拾遗'], ['bounce', '锐目'], ['trap', '迟来的准星']] },
  { field: 'yanShip', cards: [['search', '征召'], ['revive', '还魂'], ['buff', '誓约'], ['trap', '迟到的墙']] },
  { field: 'steadShip', cards: [['search', '修补'], ['revive', '归位'], ['buff', '铁壁'], ['trap', '拒马']] },
  { field: 'victoriaShip', cards: [['search', '军令'], ['revive', '辎重回收'], ['bounce', '阵列'], ['trap', '绊马索']] },
  { field: 'arcaneShip', cards: [['search', '秘典检索'], ['revive', '回响'], ['buff', '灌注'], ['trap', '静滞']] },
  { field: 'swiftShip', cards: [['search', '轻装'], ['revive', '追风'], ['bounce', '疾行'], ['trap', '逆风']] },
  { field: 'sargonShip', cards: [['search', '沙路'], ['revive', '溯源'], ['trap', '流沙'], ['buff', '灼沙']] },
  { field: 'siracusaShip', cards: [['search', '街巷指引'], ['revive', '回席'], ['trap', '暗巷'], ['bounce', '绕后']] },
  { field: 'raidShip', cards: [['search', '突入'], ['revive', '再度集结'], ['trap', '埋伏'], ['buff', '突进']] },
  { field: 'kjeragShip', cards: [['search', '雪径'], ['revive', '归还'], ['trap', '雪崩'], ['buff', '冰甲']] },
  { field: 'kazimierzShip', cards: [['search', '竞技规章'], ['revive', '返场'], ['trap', '骑士的网'], ['buff', '荣光']] },
  { field: 'lateranoShip', cards: [['search', '圣约检索'], ['revive', '重聚'], ['trap', '钟声'], ['buff', '光耀']] },
  { field: 'egirShip', cards: [['search', '深潜'], ['revive', '回游'], ['trap', '暗流'], ['buff', '潮涌']] },
  { field: 'iberiaShip', cards: [['spell', '黄金炼金·制剂研习'], ['spell', '黄金炼金·置换反应'], ['spell', '黄金炼金·双重投制'], ['trap', '黄金炼金·蚀海警戒']] },
  { field: 'ursusShip', cards: [['search', '冻土战线·战时动员'], ['revive', '冻土战线·不屈军魂'], ['bounce', '冻土战线·阵线接替'], ['trap', '冻土战线·最后防线']] },
  { field: 'lethaniaShip', cards: [['search', '高塔乐章·序曲'], ['revive', '高塔乐章·回旋曲'], ['bounce', '高塔乐章·复调'], ['trap', '高塔乐章·终止式']] },
]);

const STAPLE_ROSTER = Object.freeze([
  ['draw', '战术整备'],
  ['revive', '紧急再部署'],
  ['extraSummon', '增援许可'],
  ['bounce', '战略撤离'],
  ['buff', '总攻指令'],
  ['trap', '源石警戒装置'],
  ['trap', '迟滞防线'],
  ['trap', '饱和拦截'],
]);

/** The pool key of a 魔陷 record: `duelx:spell_<field>_<n>` / `duelx:trap_<field>_<n>` (n is 1-based within the field). */
export function spellCardId(clazz, field, n) {
  return `duelx:${clazz}_${field}_${n}`;
}

/**
 * One 魔陷 record in the shape data/duelx/items.json holds (M1-PLAN §2「魔陷记录形态」).
 * @param {string|null} field a bondId of FIELD_TABLE, or null for a staple
 * @param {string} clazz 'spell' | 'trap'
 * @param {string} name the card's display name
 * @param {number} n 1-based index within the field (the id's suffix)
 * @param {string} cardClass the class the record was authored as
 * @returns {Record<string, any>}
 */
function spellCardRecord(field, clazz, name, n, cardClass) {
  const id = field === null ? `duelx:staple_${n}` : spellCardId(clazz, field, n);
  const itemType = clazz === 'trap' ? 'TRAP' : 'SPELL';
  return {
    id,
    baseId: id,
    goldenId: null,
    isGolden: false,
    name,
    // 复用 item 通道（K2/K3）：不新增 kind，gd.item() 就能解析它
    itemType,
    tier: 1,
    price: 0,
    shopSortId: 0,
    // 永不出现在商店 / 装备池：isShopItem (sim/simdata.js:73) 只认 EQUIP，这两条是第二道闸
    hideInShop: true,
    shopExcluded: true,
    shopExcludedBy: null,
    // 不融合、不升级、不挂到干员身上
    mergeable: false,
    upgradeNum: 0,
    upgradeChessId: null,
    duration: -1,
    giveBondId: null,
    givePowerId: null,
    canGiveBond: false,
    requiresBondId: null,
    effectId: null,
    effectName: null,
    desc: '',
    descRaw: '',
    buffs: [],
    params: {},
    category: itemType,
    kind: 'passive',
    family: null,
    implFormula: null,
    note: null,
    rangeGrid: [[0, 0]],
    flavor: '',
    // 决斗模拟自己的字段：卡组的字段归属（L3 读 bonds）、卡种、与空白效果栏
    bonds: field === null ? [] : [field],
    field,
    ...(field === null ? { staple: true } : {}),
    cardClass,
    costText: '',
    effects: [],
    effect: null,
  };
}

/**
 * Every 魔陷 record, keyed by its pool id, in FIELD_TABLE order then the roster order (deterministic: the build writes
 * these bytes).
 * @returns {Record<string, any>}
 */
export function spellTrapRecords() {
  /** @type {Record<string, any>} */
  const out = {};
  for (const field of FIELD_TABLE) {
    const entry = ROSTER.find((r) => r.field === field);
    if (!entry) throw new Error(`spellCards: field ${field} has no 魔陷 roster (FIELD_TABLE and ROSTER disagree)`);
    entry.cards.forEach((/** @type {ReadonlyArray<string>} */ card, /** @type {number} */ i) => {
      const [cardClass, name] = card;
      const trap = cardClass === 'trap';
      const rec = spellCardRecord(field, trap ? 'trap' : 'spell', name, i + 1, cardClass);
      if (Object.hasOwn(out, rec.id)) throw new Error(`spellCards: duplicate id ${rec.id}`);
      out[rec.id] = rec;
    });
  }
  STAPLE_ROSTER.forEach(([cardClass, name], i) => {
    const clazz = cardClass === 'trap' ? 'trap' : 'spell';
    const rec = spellCardRecord(null, clazz, name, i + 1, cardClass);
    out[rec.id] = rec;
  });
  for (const [id, name, desc] of NORMAL_SPELLS) {
    const staple = id.startsWith('duelx:staple_');
    const rec = out[id] ?? spellCardRecord(null, 'spell', name, Number(id.split('_')[1]), 'normalSpell');
    if (rec?.itemType !== 'SPELL') throw new Error('Missing normal spell ' + id);
    const key = staple ? id.slice(6) : id.slice('duelx:spell_'.length);
    const funds = staple ? ([0, 1, 3, 2, 1, 2][Number(key.slice(7))] ?? 0) : key === 'kazimierzShip_2' ? 2 : key === 'lethaniaShip_2' ? 1 : 0;
    const effect = {
      id: 'duelx.normal_' + key, phase: 'prep', trigger: 'onActivate', regions: ['hand'],
      cost: funds ? { funds } : null, condition: null, op: { kind: 'normalSpell', key, text: desc },
      limit: { scope: 'cardName', per: ['staple_2', 'staple_5'].includes(key) ? 'game' : 'turn', n: 1 },
    };
    out[id] = { ...rec, name, desc, descRaw: desc, effect, effects: [effect] };
  }
  const yan = [
    [
      "岁序长街",
      "此卡名的卡1回合仅可发动1张。此卡名的①③效果1回合仅可各使用1次。①：自己以“炎”干员接替特殊召唤成功的情况下可以发动。在此卡上放置1个炎佑指示物。②：只要此卡存在于场地区域，自己场上的“炎”干员的攻击力上升自己场上的卡上放置的炎佑指示物的合计数量×2%。③：战斗阶段开始时，自己场上存在“炎”干员，且自己场上的卡上放置的炎佑指示物合计为3个以上的情况下发动。根据自己场上的卡上放置的炎佑指示物的合计数量，适用以下所有满足条件的效果。●3个以上：此回合，自己的“炎”干员每次攻击命中时，追加相当于其攻击力20%的随机1种元素损伤，场上的敌人元素爆发后的恢复速度上升20%。●6个以上：在自己场上特殊召唤1只“炎佑衍生物”。其攻击力・最大生命值分别上升自己场上的“炎”干员的攻击力・最大生命值合计的30%。●9个以上：以此效果特殊召唤的数量由1只改为2只。以此效果特殊召唤的“炎佑衍生物”的攻击力变为1.5倍，受到的伤害下降90%。"
    ],
    [
      "岁序旧约",
      "此卡名的卡1回合仅可发动1张。此卡名的②效果1回合仅可使用1次。①：作为此卡发动时的效果处理，在此卡上放置2个炎佑指示物。②：自己以“炎”干员为接替素材特殊召唤成功的情况下，以该次特殊召唤的1名干员为对象可以发动。该干员获得15%的护盾。"
    ]
  ];
  const supports = [...yan.map(([name, desc], i) => ['yanShip', i ? 3 : 7, name, desc]), ...SUPPORT_SPELLS];
  for (const [field, n, name, desc] of supports) {
    const i = n !== 7;
    const key = field === 'yanShip' ? (i ? 'yanPact' : 'yanStreet') : field + (i ? '_continuous' : '_field');
    const rec = spellCardRecord(field, 'spell', name, n, i ? 'continuous' : 'field');
    const paid = i && ['victoriaShip', 'sargonShip', 'iberiaShip', 'kjeragShip'].includes(field);
    const effect = {
      id: 'duelx.support_' + key, phase: 'prep', trigger: 'onActivate', regions: ['hand'],
      cost: paid ? { funds: 1 } : null, condition: null, op: { kind: 'placeSpell', key, text: desc },
      limit: { scope: 'cardName', per: 'turn', n: 1 },
    };
    out[rec.id] = { ...rec, spellType: i ? 'CONTINUOUS' : 'FIELD', desc, descRaw: desc, effect, effects: [effect] };
  }
  for (const [id, key, name, continuous, desc] of DEFENSE_TRAPS) {
    const field = id.match(/^duelx:trap_(\w+)_\d+$/)?.[1] ?? null;
    const n = Number(id.split('_').at(-1));
    const rec = spellCardRecord(field, 'trap', name, n, 'trap');
    const cost = { funds: ['delay', 'barrage'].includes(key) ? 1 : 2,
      ...(key === 'barrage' ? { discard: 1 } : {}),
      ...(key === 'yearEnd' ? { counter: { key: 'yan', n: 2 } } : {}),
      ...(key === 'volley' ? { counter: { key: 'ammo', n: 1 } } : {}) };
    const effect = {
      id: 'duelx.defense_' + key, phase: 'combat', trigger: 'onActivate', regions: ['hand'], cost,
      condition: null, op: { kind: 'setTrap', key, continuous, text: desc.split('①：')[1] },
      limit: { scope: 'cardName', per: ['alarm', 'barrage'].includes(key) ? 'game' : 'turn', n: 1 },
    };
    if (id !== rec.id || (out[id] && out[id].itemType !== 'TRAP')) throw new Error('Invalid trap slot ' + id);
    out[id] = { ...rec, desc, descRaw: desc, continuous, effect, effects: [effect] };
  }
  return out;
}

/** The pool ids of every 魔陷 record, sorted (tests / the deck builder's "is this a 魔陷" lookup). */
export const SPELL_TRAP_IDS = Object.freeze(Object.keys(spellTrapRecords()).sort());
