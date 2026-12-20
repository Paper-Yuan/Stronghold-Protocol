// test/content/zj-fix-investor.test.js — 业主 2026-12-19：「炸惊中投资人不生效」的回归锁。
// 卡面（jibian_touziren，传说）：「你触发的每个【获得时】效果改为触发两次」。
// 修复前 investRepeat 只读 investShip 盟约，而这张卡在 jibian.js 里是空 stub ⇒ 抽到卡什么都不改。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { EffectDispatcher } from '../../server/match/effectsMeta.js';

const CARD = { id: 'jibian_touziren', key: 'jibian:jibian_touziren', jibian: true };

function dispatcher({ zhajing = true, thresholds = [2, 3], bb = { count: 2 }, layerMilestones = [] } = {}) {
  const bond = { bb, thresholds, layerMilestones };
  const m = {
    roomCode: 'TEST',
    round: 1,
    log: { error() {}, info() {}, debug() {}, warn() {} },
    gd: { zhajing, bond: (id) => (id === 'investShip' ? bond : null) },
  };
  return new EffectDispatcher(m, null);
}

const psOf = ({ card = false, bond = null } = {}) => ({
  effects: card ? [CARD] : [],
  bonds: bond ? { investShip: bond } : {},
});

test('只有卡（没有盟约）：×2 —— 这就是「投资人不生效」的那条', () => {
  const d = dispatcher();
  assert.equal(d.investRepeat(psOf({ card: true })), 2);
});

test('只有盟约：炸惊 2 名 ×2 / 3 名 ×3，与改前一致', () => {
  const d = dispatcher();
  assert.equal(d.investRepeat(psOf({ bond: { active: true, tier: 1, layers: 0 } })), 2);
  assert.equal(d.investRepeat(psOf({ bond: { active: true, tier: 2, layers: 0 } })), 3);
});

test('卡 + 盟约：取较大的那个（卡 ×2 不会把 3 名档的 ×3 压回去）', () => {
  const d = dispatcher();
  assert.equal(d.investRepeat(psOf({ card: true, bond: { active: true, tier: 1 } })), 2);
  assert.equal(d.investRepeat(psOf({ card: true, bond: { active: true, tier: 2 } })), 3);
});

test('都没有：×1（官方局与没抽到卡时逐字节不变）', () => {
  const d = dispatcher();
  assert.equal(d.investRepeat(psOf({})), 1);
});

test('官方四档：没有卡时仍是「盟约 ×2 / ≥100 层 ×3」的旧口径', () => {
  const d = dispatcher({ zhajing: false, thresholds: [3], layerMilestones: [{ layer: 100 }] });
  assert.equal(d.investRepeat(psOf({ bond: { active: true, layers: 0 } })), 2);
  assert.equal(d.investRepeat(psOf({ bond: { active: true, layers: 120 } })), 3);
  assert.equal(d.investRepeat(psOf({ bond: { active: false, layers: 120 } })), 1);
});

test('卡挂在 ps.effects 上即可，不需要 key 前缀（老快照只带 id 也要认）', () => {
  const d = dispatcher();
  const ps = { effects: [{ id: 'jibian_touziren' }], bonds: {} };
  assert.equal(d.investRepeat(ps), 2);
});

test('真 PlayerState：走 hasJibian（key === jibian:jibian_touziren）', () => {
  const d = dispatcher();
  const ps = {
    effects: [{ key: 'jibian:jibian_touziren', jibian: true }],
    bonds: {},
    hasJibian: (id) => ps.effects.some((e) => e && e.key === `jibian:${id}`),
  };
  assert.equal(d.investRepeat(ps), 2);
});
