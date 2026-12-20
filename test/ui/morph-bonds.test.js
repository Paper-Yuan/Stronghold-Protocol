import { modeTable } from '../helpers/modeTable.js';
import { composeRoomData } from '../../server/modes/index.js';
// 变形同构体 on the client (player report after 0.1.0: "变形同构体配上对应装备能吃到盟约加成，但那个盟约的人口数量没有把
// 转职之后的干员算进去"). The server counts the wearer (bondsMeta.pieceBonds; test/match/morph-bonds.test.js), so the
// strip's "在场 n" was right — but the bond popup's member list (gameLogic bondMembers: "成员 x/y") and the wearer's own
// card (detailPanel BondChips) only read the chess records' bonds, so the converted operator was missing from both.
// Official rule: band 变形者集群 "与特定装备一同装备时装备者将视为特定盟约成员"; the item's talent (character_table
// trap_1073_acarm073) lists the 14 pairings "“维式重锤”系列装备→【维多利亚】盟约 …".

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bondMembers, grantedBonds, pieceBondIds, zjCombosOf } from '../../public/js/ui/gameLogic.js';
import { ownerBoard } from '../../public/js/ui/watchBonds.js';
import { pieceBonds } from '../../server/match/bondsMeta.js';
import { GameData } from '../../server/match/gamedata.js';
import { getData } from '../../server/data.js';
import { GEO } from '../../shared/constants.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (f) => JSON.parse(readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const chess = load('chess.json');
const items = { ...modeTable('annihilation', 'items'), ...modeTable('zhajing', 'items') };
const bonds = { ...modeTable('annihilation', 'bonds'), ...modeTable('zhajing', 'bonds') };
const getChess = (id) => chess[id] || null;
const getItem = (id) => items[id] || null;

const ISO = 'chess_item_6_09_e_a'; // 变形同构体
const ISO_B = 'chess_item_6_09_e_b';
const HAMMER = 'chess_item_1_01_e_a'; // 维式重锤 → 维多利亚
const SHIELD = 'chess_item_1_02_e_a'; // 坚守盾牌 → 坚守
const WEARER = 'chess_char_1_01_a'; // 隐现 (拉特兰 / 迅捷), not 维多利亚
const MASK = 'chess_item_mujica_mask_a'; // 谜の假面 → 颂乐人偶（组合表，单件即生效）
const ARM = 'chess_item_sees_armband_a'; // “S.E.E.S”袖章 → S.E.E.S（组合表，单件即生效）
const VIC = Object.values(chess).filter((c) => c.visible && !c.isGolden && c.bonds.includes('victoriaShip')).map((c) => c.chessId).sort();

let uid = 0;
const itemPiece = (id) => ({ uid: ++uid, id });
const piece = (id, its = [], extra = {}) => ({ uid: ++uid, kind: 'chess', id, golden: !!chess[id]?.isGolden, tier: chess[id]?.tier ?? 1, items: its.map(itemPiece), ...extra });
function privWith({ board = [], hand = [] } = {}) {
  const h = new Array(GEO.HAND_SIZE).fill(null);
  hand.forEach((p, i) => { h[i] = p; });
  return { board, hand: h, temp: new Array(GEO.TEMP_SIZE).fill(null) };
}

describe('变形同构体 — the client rule', () => {
  test('grantedBonds: the other item\'s giveBondId while a 变形同构体 is worn; nothing otherwise', () => {
    assert.deepEqual(grantedBonds([itemPiece(ISO), itemPiece(HAMMER)], getItem), ['victoriaShip']);
    assert.deepEqual(grantedBonds([HAMMER, ISO_B], getItem), ['victoriaShip'], 'item ids, the golden 变形同构体, any order');
    assert.deepEqual(grantedBonds([itemPiece(HAMMER)], getItem), [], 'the bond item alone grants nothing');
    assert.deepEqual(grantedBonds([itemPiece(ISO)], getItem), []);
    assert.deepEqual(grantedBonds([ISO, ISO_B], getItem), [], 'two 变形同构体: no partner bond');
    assert.deepEqual(grantedBonds(null, getItem), []);
    assert.deepEqual(pieceBondIds(chess[WEARER], [ISO, SHIELD], getItem), ['lateranoShip', 'swiftShip', 'steadShip']);
    assert.deepEqual(pieceBondIds(chess[WEARER], [], getItem), ['lateranoShip', 'swiftShip']);
  });

  test('the client rule equals the server\'s (bondsMeta.pieceBonds) for every bond item, normal and golden', () => {
    // Each item is compared in the room it belongs to: the 卡兹戴尔 / 罗德岛 bond items are annOnly (they exist only in
    // 湮灭), and the server's bondOk drops an annOnly bond in an official room. Keeping them in their own room tests the
    // pairing rule instead of the room filter.
    const gds = new Map();
    const gdFor = (mode) => {
      if (!gds.has(mode)) gds.set(mode, new GameData(composeRoomData({ difficulty: mode.split('_').at(-1).toUpperCase() }, getData()), mode));
      return gds.get(mode);
    };
    const grants = Object.values(items).filter((r) => r.giveBondId);
    // The expectation is derived from the data: every bond item family (baseId) ships a normal and a 进阶 copy; the
    // other 变形同构体s (canGiveBond: 谜の假面 / “S.E.E.S”袖章) grant a bond themselves and ship in one form only.
    const bondItems = grants.filter((r) => !r.canGiveBond);
    const families = new Set(bondItems.map((r) => r.baseId || r.id));
    for (const fam of families) {
      const forms = bondItems.filter((r) => (r.baseId || r.id) === fam);
      assert.deepEqual(forms.map((r) => r.isGolden).sort(), [false, true], `${fam}: normal + 进阶`);
    }
    const giveBond = grants.filter((r) => r.canGiveBond);
    assert.ok(giveBond.every((r) => !r.isGolden), 'the canGiveBond 变形同构体s: normal only');
    assert.equal(grants.length, families.size * 2 + giveBond.length, 'each bond item in two forms, plus the give-bond 变形同构体s');
    assert.ok([...families].every((fam) => bonds[bondItems.find((r) => (r.baseId || r.id) === fam).giveBondId]), 'every family names a bond in bonds.json');
    for (const r of grants) {
      const gd = gdFor(r.annOnly ? 'mode_multi_annihilation' : 'mode_multi_hard');
      for (const iso of [ISO, ISO_B]) {
        const p = { id: WEARER, items: [{ id: r.id }, { id: iso }] };
        assert.deepEqual(pieceBondIds(chess[WEARER], p.items, getItem), pieceBonds(gd, p), `${r.id} + ${iso}`);
      }
    }
  });
});

describe('变形同构体 — the bond popup\'s member list', () => {
  test('the wearer on the board is an on-board member of the granted bond (成员 x/y agrees with 在场)', () => {
    const b = bonds.victoriaShip;
    const priv = privWith({ board: [{ ...piece(VIC[0]), row: 9, col: 3 }, { ...piece(VIC[1]), row: 9, col: 4 }, { ...piece(WEARER, [ISO, HAMMER]), row: 9, col: 5 }] });
    const rows = bondMembers(b, priv, [], getChess, getItem);
    const on = rows.filter((r) => r.onBoard).map((r) => r.id).sort();
    assert.deepEqual(on, [VIC[0], VIC[1], WEARER].sort(), 'three in play, like the server\'s count');
    const w = rows.find((r) => r.id === WEARER);
    assert.equal(w.granted, true, 'marked as converted');
    assert.equal(w.owned, true);
    assert.equal(w.name, chess[WEARER].name);
    assert.equal(rows.length, b.visibleMembers.length + 1, 'the converted operator joins the list');
    assert.equal(rows.filter((r) => r.granted).length, 1);
    assert.deepEqual(w.items, [ISO, HAMMER], 'the row carries the wearer\'s item ids (its card shows the pair)');
    assert.ok(rows.filter((r) => !r.granted).every((r) => !('items' in r)), 'plain members carry none');
    // not a member of an unrelated bond, and not with the bond item alone
    assert.equal(bondMembers(bonds.steadShip, priv, [], getChess, getItem).some((r) => r.id === WEARER), false);
    const plain = privWith({ board: [{ ...piece(WEARER, [HAMMER]), row: 9, col: 5 }] });
    assert.equal(bondMembers(b, plain, [], getChess, getItem).some((r) => r.id === WEARER), false);
  });

  test('a wearer on the bench is owned, not in play; copies of one operator are one member (distinct members)', () => {
    const b = bonds.victoriaShip;
    const bench = privWith({ hand: [piece(WEARER, [ISO, HAMMER])] });
    const w = bondMembers(b, bench, [], getChess, getItem).find((r) => r.id === WEARER);
    assert.ok(w && w.granted && w.owned && !w.onBoard, 'bench: owned only (BOARD bonds count the board)');
    const two = privWith({
      board: [{ ...piece(WEARER, [ISO, HAMMER]), row: 9, col: 5 }, { ...piece(chess[WEARER].goldenId, [ISO_B, HAMMER]), row: 9, col: 6 }],
      hand: [piece(WEARER, [ISO, HAMMER])],
    });
    const rows = bondMembers(b, two, [], getChess, getItem).filter((r) => r.id === WEARER);
    assert.equal(rows.length, 1, 'one entry per operator (normal and elite share it)');
    assert.equal(rows[0].onBoard, true);
  });

  test('a teammate\'s operators on the field (ownerBoard) carry their items, so their popup lists the wearer too', () => {
    const field = { units: [
      { kind: 'op', ownerId: 'p2', defId: WEARER, items: [ISO, HAMMER] },
      { kind: 'op', ownerId: 'p2', defId: VIC[0] },
      { kind: 'op', ownerId: 'p1', defId: VIC[1], items: [ISO, SHIELD] },
    ] };
    const board = ownerBoard(field, 'p2');
    const on = bondMembers(bonds.victoriaShip, board, [], getChess, getItem).filter((r) => r.onBoard).map((r) => r.id).sort();
    assert.deepEqual(on, [VIC[0], WEARER].sort());
  });
});

// ---- the components (htm vnodes walked like test/ui/watch-bonds.test.js) -------------------------------------------
// the browser data store reads the real data files from disk
globalThis.fetch = async (url) => {
  const name = String(url).split('/').pop();
  try {
    const body = readFileSync(path.join(ROOT, 'data', name), 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(body) };
  } catch {
    return { ok: false, status: 404, json: async () => ({}) };
  }
};
const { data } = await import('../../public/js/data.js');
await data.loadAll('bonds', 'chess', 'items', 'assets', 'garrisons');
const { BondPopup } = await import('../../public/js/ui/bondStrip.js');
const { BondChips, ChessDetail, resolveDetail } = await import('../../public/js/ui/detailPanel.js');

function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  yield* walk(v.props?.children);
}
const hasClass = (v, c) => typeof v?.props?.class === 'string' && v.props.class.split(/\s+/).includes(c);
const textOf = (v) => {
  if (v == null || typeof v === 'boolean') return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(textOf).join('');
  return textOf(v.props?.children);
};

describe('变形同构体 — what the popup and the card show', () => {
  test('the popup: 在场 3 and 成员 3/11 — the wearer lit, tagged 同构, titled 变形同构体', () => {
    const priv = privWith({ board: [{ ...piece(VIC[0]), row: 9, col: 3 }, { ...piece(VIC[1]), row: 9, col: 4 }, { ...piece(WEARER, [ISO, HAMMER]), row: 9, col: 5 }] });
    const entry = { bondId: 'victoriaShip', count: 3, active: true, tier: 1, layers: 0, thresholds: [3, 6], countsHand: false };
    const v = BondPopup({ bondId: 'victoriaShip', entry, priv, onClose() {} });
    const head = [...walk(v)].filter((x) => x.type === 'h4').map(textOf).find((t) => t.startsWith('成员'));
    assert.equal(head.replace(/\s+/g, ''), `成员3/${bonds.victoriaShip.visibleMembers.length + 1}`);
    assert.match(textOf([...walk(v)].find((x) => hasClass(x, 'bpop__facts'))), /在场\s*3/);
    const iso = [...walk(v)].filter((x) => hasClass(x, 'bpop__member') && hasClass(x, 'is-granted'));
    assert.equal(iso.length, 1);
    assert.ok(hasClass(iso[0], 'is-on'));
    assert.match(iso[0].props.title, /变形同构体/);
    assert.ok([...walk(iso[0])].some((x) => hasClass(x, 'bpop__iso') && textOf(x) === '同构'));
  });

  test('the card\'s bond chips: the granted bond with its count, dashed and tagged; resolveDetail hands a teammate unit\'s items on', () => {
    const ids = pieceBondIds(chess[WEARER], [ISO, HAMMER], getItem);
    const mine = [{ bondId: 'victoriaShip', count: 3, active: true, tier: 1, layers: 0, thresholds: [3, 6] }];
    const v = BondChips({ bondIds: ids, bonds: mine, granted: ['victoriaShip'], onBond() {} });
    const chips = [...walk(v)].filter((x) => hasClass(x, 'dbond'));
    assert.deepEqual(chips.map((x) => x.props['data-bond']), ['lateranoShip', 'swiftShip', 'victoriaShip']);
    const vic = chips[2];
    assert.ok(hasClass(vic, 'is-granted') && hasClass(vic, 'is-active'));
    assert.match(vic.props.title, /维多利亚（变形同构体）：在场 3\/6/);
    assert.ok(!hasClass(chips[0], 'is-granted'));
    const d = resolveDetail({ kind: 'unit', unit: { id: 7, side: 'ally', ownerId: 'p2', defId: WEARER, items: [ISO, HAMMER] } }, new Map());
    assert.deepEqual(d.unitItems, [ISO, HAMMER]);
    assert.equal(resolveDetail({ kind: 'unit', unit: { id: 8, side: 'ally', ownerId: 'p2', defId: WEARER } }, new Map()).unitItems, null);
  });

  test('a 同构 row opens the wearer\'s card with its items: the pair (read-only 装备) and the granted chip', () => {
    const priv = privWith({ board: [{ ...piece(VIC[0]), row: 9, col: 3 }, { ...piece(WEARER, [ISO, HAMMER]), row: 9, col: 5 }] });
    const entry = { bondId: 'victoriaShip', count: 2, active: false, tier: 0, layers: 0, thresholds: [3, 6], countsHand: false };
    const calls = [];
    const v = BondPopup({ bondId: 'victoriaShip', entry, priv, onClose() {}, onMember: (...a) => calls.push(a) });
    const rows = [...walk(v)].filter((x) => hasClass(x, 'bpop__member'));
    rows.find((x) => hasClass(x, 'is-granted')).props.onClick();
    rows.find((x) => !hasClass(x, 'is-granted') && hasClass(x, 'is-on')).props.onClick();
    assert.deepEqual(calls, [[WEARER, [ISO, HAMMER]], [VIC[0], null]]);
    // the screen turns the click into { kind: 'chess', id, owner, items } (screens/game.js) → resolveDetail
    const d = resolveDetail({ kind: 'chess', id: WEARER, owner: 'p1', items: [ISO, HAMMER] }, new Map());
    assert.deepEqual(d.unitItems, [ISO, HAMMER]);
    assert.equal('unitItems' in resolveDetail({ kind: 'chess', id: WEARER, owner: 'p1', items: null }, new Map()), false, 'a plain member card: no items');
    const mine = [{ bondId: 'victoriaShip', count: 2, active: false, tier: 0, layers: 0, thresholds: [3, 6] }];
    const blocks = ChessDetail({ chess: d.chess, piece: null, editable: false, bonds: mine, loadout: null, unitItems: d.unitItems });
    const chips = [...walk(blocks)].find((x) => x.type === BondChips);
    assert.ok(chips.props.bondIds.includes('victoriaShip') && chips.props.granted.includes('victoriaShip'), 'the granted chip');
    const vic = [...walk(BondChips(chips.props))].find((x) => hasClass(x, 'dbond') && x.props['data-bond'] === 'victoriaShip');
    assert.ok(vic && hasClass(vic, 'is-granted'));
    const equip = blocks.find((b) => b?.key === 'equip');
    assert.ok(equip, 'a read-only 装备 section without an own piece');
    assert.deepEqual([...walk(equip)].filter((x) => x.props?.itemId).map((x) => x.props.itemId), [ISO, HAMMER]);
    assert.ok(![...walk(equip)].some((x) => hasClass(x, 'dempty')), 'no "drag to equip" hint on a read-only list');
    // a plain record card (shop, a plain member) keeps no 装备 section and no granted chip
    const bare = ChessDetail({ chess: d.chess, piece: null, editable: false, bonds: mine, loadout: null });
    assert.equal(bare.some((b) => b?.key === 'equip'), false);
    assert.deepEqual([...walk(bare)].find((x) => x.type === BondChips).props.granted, []);
  });
});

// 2026-11-03 (owner: 「转职球不只这一个可以有效吧，从炸惊原包看」): 变形同构体 is not the only 转职 item. 谜の假面 and
// “S.E.E.S”袖章 are `canGiveBond` too and grant their OWN bond while worn alone — through 炸惊's equip-combo table
// (bonds.json `zj.equipCombo`), i.e. the same path the server's bondsMeta.pieceBonds and the battle's support.unitBonds
// read. The client must show them: the card's chips and the bond popup's granted rows.
describe('炸惊 转职球 — 谜の假面 / “S.E.E.S”袖章 单件也生效（组合表）', () => {
  const gds = new Map();
  const gdFor = (mode) => {
    if (!gds.has(mode)) gds.set(mode, new GameData(composeRoomData({ difficulty: mode.split('_').at(-1).toUpperCase() }, getData()), mode));
    return gds.get(mode);
  };
  const COMBOS = zjCombosOf(bonds);

  test('the equip-combo table lists the two self-granting 转职 items (plus the other 炸惊 pairings)', () => {
    const ids = COMBOS.map((c) => c.bondId);
    assert.ok(ids.includes('mujicaShip'), '谜の假面');
    assert.ok(ids.includes('seesShip'), '“S.E.E.S”袖章');
    for (const c of COMBOS) assert.ok(Array.isArray(c.items) && c.items.every((k) => typeof k === 'string' && k));
    assert.deepEqual(zjCombosOf(null), [], 'no bonds.json ⇒ no table');
    assert.deepEqual(zjCombosOf([]), []);
  });

  test('pieceBondIds: worn alone, each grants its own bond — identical to the server', () => {
    const mask = pieceBondIds(chess[WEARER], [MASK], getItem, 'official', COMBOS);
    const arm = pieceBondIds(chess[WEARER], [ARM], getItem, 'official', COMBOS);
    assert.ok(mask.includes('mujicaShip') && !mask.includes('seesShip'), '谜の假面 ⇒ 颂乐人偶');
    assert.ok(arm.includes('seesShip') && !arm.includes('mujicaShip'), '袖章 ⇒ S.E.E.S');
    // without the table the official pairing needs a second item — the one-item case the player reported as dead
    assert.ok(!pieceBondIds(chess[WEARER], [MASK], getItem, 'official').includes('mujicaShip'));
    const gd = gdFor('mode_single_zhajing');
    assert.deepEqual(mask, pieceBonds(gd, { id: WEARER, items: [{ id: MASK }] }, null), 'server parity: 谜の假面');
    assert.deepEqual(arm, pieceBonds(gd, { id: WEARER, items: [{ id: ARM }] }, null), 'server parity: 袖章');
    // 变形同构体 itself has no giveBondId: alone it grants nothing (still true)
    assert.deepEqual(pieceBondIds(chess[WEARER], [ISO], getItem, 'official', COMBOS), chess[WEARER].bonds);
    // …and the official room keeps the two-item pairing (the table is 炸惊-only content)
    assert.ok(!pieceBondIds(chess[WEARER], [MASK], getItem, 'official', null).includes('mujicaShip'));
  });

  test('the card chip and the popup row exist for a lone 谜の假面 wearer', () => {
    const ids = pieceBondIds(chess[WEARER], [MASK], getItem, 'official', COMBOS);
    const chip = [...walk(BondChips({ bondIds: ids, bonds: [], granted: ids.filter((b) => !chess[WEARER].bonds.includes(b)) }))]
      .find((x) => hasClass(x, 'dbond') && x.props['data-bond'] === 'mujicaShip');
    assert.ok(chip, 'the granted 颂乐人偶 chip');
    assert.ok(hasClass(chip, 'is-granted'));
    // the detail card wires the same table into its BondChips (ChessDetail zjCombos)
    const d = resolveDetail({ kind: 'chess', id: WEARER, owner: 'p1', items: [MASK] }, new Map());
    const blocks = ChessDetail({ chess: d.chess, piece: null, editable: false, bonds: [], loadout: null, unitItems: d.unitItems, zjCombos: COMBOS });
    const chips = [...walk(blocks)].find((x) => x.type === BondChips);
    assert.ok(chips.props.bondIds.includes('mujicaShip'), 'ChessDetail passes the table through');
    // popup: 颂乐人偶's member list gains the wearer as a granted (同构) row
    const priv = privWith({ board: [{ ...piece(WEARER, [MASK]), row: 9, col: 3 }] });
    const rows = bondMembers(bonds.mujicaShip, priv, [], getChess, getItem, null, 'official', COMBOS);
    const row = rows.find((r) => r.id === WEARER);
    assert.ok(row && row.granted && row.onBoard, 'the lone mask wearer is a 颂乐人偶 member');
    assert.deepEqual(row.items, [MASK]);
    // without the table the popup does not list them (the pre-fix state)
    assert.equal(bondMembers(bonds.mujicaShip, priv, [], getChess, getItem, null, 'official', null).some((r) => r.id === WEARER), false);
  });
});
