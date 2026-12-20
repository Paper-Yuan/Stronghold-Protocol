// public/js/ui/duelx/effectText.js — 决斗模拟的效果文案层（M5#12）：把五元组翻成玩家读得懂的短语。
//
// 纯函数、无 DOM、无副作用：详情面板（ui/detailPanel.js 的 DuelEffectsSection）与将来的卡面浮层共用这一份。
// 铁律：界面上**不出现**裸 `duelx.*` 效果 id，也不出现 `JSON.stringify(cost)` —— 这里就是那条边界的唯一实现。

import { t } from '../../../shared/i18n.js';

// 每次渲染时翻译，卡池尚未加载时也不能显示内部字段名。
export function fieldName(field) {
  switch (field) {
    case 'skillfulShip': return t('灵巧');
    case 'preciShip': return t('精准');
    case 'yanShip': return t('炎');
    case 'steadShip': return t('坚守');
    case 'victoriaShip': return t('维多利亚');
    case 'arcaneShip': return t('奥术');
    case 'swiftShip': return t('迅捷');
    case 'sargonShip': return t('萨尔贡');
    case 'siracusaShip': return t('叙拉古');
    case 'raidShip': return t('突袭');
    case 'kjeragShip': return t('谢拉格');
    case 'kazimierzShip': return t('卡西米尔');
    case 'lateranoShip': return t('拉特兰');
    case 'egirShip': return t('阿戈尔');
    case 'iberiaShip': return t('伊比利亚');
    case 'ursusShip': return t('乌萨斯');
    case 'lethaniaShip': return t('莱塔尼亚');
    case 'all': return t('己方全员');
    default: return '';
  }
}

function zoneName(zone) {
  switch (zone) {
    case 'hand': return t('手牌');
    case 'board': return t('场上');
    case 'grave': return t('墓地');
    case 'exile': return t('除外区');
    case 'deck': return t('牌库');
    default: return '';
  }
}

const join = (...parts) => parts.filter(Boolean).join(' · ');
const pct = (value) => Math.round(value * 100) + '%';

function card(filter = {}, type = filter.cardType) {
  if (filter.nativeAlchemist) return t('原生炼金师');
  const field = fieldName(filter.field);
  const name = type === 'chess' || type === 'CHESS' ? t('干员')
    : type === 'SPELL' ? t('通常魔法') : type === 'EQUIP' ? t('装备魔法') : type === 'TRAP' ? t('陷阱') : t('卡牌');
  const tier = filter.maxTier && filter.maxTier < 6 ? t('≤{n}阶', { n: filter.maxTier })
    : filter.minTier ? t('≥{n}阶', { n: filter.minTier }) : '';
  return [field && '【' + field + '】', tier, name, filter.excludeSameName && t('排除同名卡'),
    filter.unused && t('本回合未使用效果')].filter(Boolean).join(' ');
}

function costPhrase(cost, setting = false) {
  if (!cost) return '';
  const bits = [];
  const funds = cost.setFunds ?? cost.funds;
  const discard = cost.setDiscard ?? cost.discard;
  if (funds) bits.push(t('资金 {n}', { n: funds }));
  if (discard) bits.push(join(t('弃牌 {n}', { n: discard }), cost.filter && card(cost.filter)));
  if (cost.sendEquip) bits.push(t('将{zone}装备 {n} 件送墓', { zone: zoneName(cost.sendEquip.from), n: cost.sendEquip.n }));
  if (cost.sacrifice) bits.push(join(t('献祭 {n}', { n: cost.sacrifice }), cost.filter && card(cost.filter, 'chess')));
  if (cost.counter) bits.push((cost.counter.key === 'ammo' ? t('弹药') : t('炎佑指示物')) + ' ' + cost.counter.n);
  if (cost.banishSelf) bits.push(t('除外此卡'));
  if (cost.returnSelfDeckBottom) bits.push(t('此卡返回牌库底'));
  if (cost.detach) bits.push(t('取除 {n} 个共生素材', { n: cost.detach }));
  if (cost.bounce) bits.push(t('弹回 {n} 名干员', { n: 1 }));
  const r = cost.reveal;
  if (r) bits.push(t('展示其他手牌 {n} 张（{card}）', { n: r.n ?? r, card: card(r, r.kind) }));
  const g = cost.graveCost;
  if (g?.action === 'banish') bits.push(t('除外墓地 1 张{card}', { card: card(g) }));
  if (g?.action === 'recycle' || cost.recycle) bits.push(t('墓地 2 张不同名{card}回到牌库', { card: card(g ?? cost.recycle) }));
  const text = join(...bits);
  return text && (setting || cost.setFunds || cost.setDiscard) ? t('设置代价：{cost}', { cost: text }) : text;
}

function lockText(lock) {
  if (!lock) return '';
  const fields = lock.fields.map(fieldName).join('/');
  return join(lock.scope === 'fullRound' ? t('全回合') : t('发动后至回合结束'),
    lock.minTier ? t('≥{n}阶仅可特召【{fields}】干员', { n: lock.minTier, fields })
      : t('仅可特召【{fields}】干员', { fields }));
}

/** 条件摘要（没有条件返回空串）。 */
export function conditionText(cond) {
  if (!cond || typeof cond !== 'object') return '';
  const bits = [];
  if (cond.fieldIs) bits.push(t('自身属于【{field}】', { field: fieldName(cond.fieldIs) }));
  if (cond.fieldAtLeast) bits.push(t('场上【{field}】≥{n}', { field: fieldName(cond.fieldAtLeast.field), n: cond.fieldAtLeast.n }));
  if (cond.boardFieldAtLeast) bits.push(t('场上【{field}】≥{n}', { field: fieldName(cond.boardFieldAtLeast.field), n: cond.boardFieldAtLeast.n }));
  if (cond.tierAtLeast) bits.push(t('阶 ≥{n}', { n: cond.tierAtLeast }));
  if (cond.equipped === true) bits.push(t('需装备'));
  if (cond.graveChessField) bits.push(t('墓地有【{field}】干员', { field: fieldName(cond.graveChessField) }));
  if (cond.counterAtLeast) bits.push(t('{key} ≥{n}', { key: cond.counterAtLeast.key === 'ammo' ? t('弹药') : t('炎层'), n: cond.counterAtLeast.n }));
  if (cond.alchemyAtLeast != null) bits.push(t('炼金 ≥{n}', { n: cond.alchemyAtLeast }));
  const d = cond.distinct;
  if (d) bits.push(t('{zone}不同名{card} ≥{n}', { zone: zoneName(d.zone), card: card(d, d.kind), n: d.n }));
  const a = cond.distinctActivated;
  if (a) bits.push(join(a.zone === 'grave' && t('墓地'), t('本回合已发动效果的不同名【{field}】干员 ≥{n}', { field: fieldName(a.field), n: a.n })));
  if (cond.normalSummonedThisRound) bits.push(t('本回合已通常召唤【{field}】干员', { field: fieldName(cond.normalSummonedThisRound) }));
  const thaw = cond.thawedThisRound;
  if (typeof thaw === 'string') bits.push(t('本回合有【{field}】卡解冻', { field: fieldName(thaw) }));
  else if (thaw) bits.push(join(fieldName(thaw.field), t('本回合解冻且实际冻结至少 {n} 回合', { n: thaw.minActualRounds })));
  if (cond.distinctBoardEquipment) bits.push(t('场上不同名装备数') + ' ≥' + cond.distinctBoardEquipment);
  return join(...bits);
}

function leakText(op) {
  const s = op.scale;
  let damage = op.dmg || 0;
  if (s) {
    const metric = {
      yan: t('炎层'), distinctBoardEquipment: t('场上不同名装备数'),
      distinctExcavatedSargon: t('本回合翻掘的不同名萨尔贡卡数'),
      ammoSpentThisRound: t('本回合耗弹数'), distinctBoardLethania: t('场上不同名莱塔尼亚干员数'),
    }[s.key];
    let bonus = s.per + ' × ' + metric;
    if (s.cap) bonus = t('{bonus}（最多 {n}）', { bonus, n: s.cap });
    damage = damage ? damage + ' + ' + bonus : bonus;
  }
  return join(t('首次即将漏怪时'), damage && t('法术伤害 {n}', { n: damage }),
    op.stunDur && t('眩晕 {n} 秒', { n: op.stunDur }),
    op.minGraveKazimierz && t('若墓地不同名卡西米尔干员 ≥{n}', { n: op.minGraveKazimierz }),
    op.slowPct && t('减速 {pct}，持续 {n} 秒', { pct: pct(op.slowPct), n: op.dur ?? 0 }));
}

function stepText(step) {
  return join(conditionText(step.if ?? step.condition), (step.optional || step.kind === 'optional') && t('可选'),
    actionText(step.op ?? step));
}

function branchText(branch) {
  return join(conditionText(branch.condition), costPhrase(branch.cost),
    actionText(branch.op), lockText(branch.lock));
}

function actionText(op) {
  const f = fieldName(op.field);
  const unit = () => card(op, 'chess');
  switch (op.kind) {
    case 'yanReplace': return t('炎接替：选择同阶或低1阶的不同名炎干员');
    case 'operatorCard':
    case 'normalSpell':
    case 'placeSpell':
    case 'setTrap': return op.text;
    case 'sequence': return op.steps.map(stepText).join(' → ');
    case 'optional':
    case 'if': return stepText(op);
    case 'choose':
      return t('选择一项') + ' ' + op.branches.map((branch, i) =>
        '(' + (i + 1) + ') ' + branchText(branch)).join(' / ');
    case 'search': return op.allMatches ? t('从牌库选 1 张{card}加入手牌', { card: card(op) })
      : t('检索【{field}】{n} 选 {pick}', { field: f, n: op.n ?? 1, pick: op.pick ?? 1 });
    case 'recover':
      return join(op.from === 'exile' ? t('普通除外区') : op.allowExile ? t('墓地或普通除外区') : t('墓地'),
        op.sacrificedFor ? t('为特召【{field}】干员而献祭的干员', { field: fieldName(op.sacrificedFor) }) : card(op),
        op.to === 'bottom' ? t('选 1 张放回牌库底') :
        op.to === 'grave' ? t('选 1 张送墓') : op.to === 'deck' ? t('选 1 张洗回牌库') :
        op.to === 'top' ? t('选 1 张放回牌库顶') : t('选 1 张加入手牌'));
    case 'summonHand':
      return join(t('从手牌特召 1 名{card}', { card: unit() }),
        op.tierRelation === 'bounced' && t('不同名且不高于弹回干员的阶位'),
        op.tierRelation === 'next' && t('阶位恰比献祭干员高 1'),
        op.tierRelation === 'atMostNext' && t('阶位 ≤ 献祭干员阶位 + 1'));
    case 'handBottom': return t('将 1 张手牌放回牌库底，抽 1 张');
    case 'reorderTop': return op.drawFirst ? t('排序后将首张加入手牌，其余放回牌库顶') : t('查看并重排牌库顶 {n} 张', { n: op.n });
    case 'excavate': return join(t('翻掘牌库顶 {n} 张', { n: op.n }), card(op),
      op.to === 'board' ? t('特召 {n} 名', { n: op.pick }) : t('选 {n} 张加入手牌', { n: op.pick }), t('其余放回牌库底'));
    case 'sendDeckToGrave': return t('从牌库选 1 张{card}送墓后洗切', { card: card(op) });
    case 'freezeSelected': return t('从{zone}冻结除外 1 张{card}，持续 {n} 回合',
      { zone: op.from === 'exile' ? t('普通除外区') : zoneName(op.from), card: card(op), n: op.rounds });
    case 'shortenFreeze': return t('缩短冻结时间');
    case 'equipFrom': return join(zoneName(op.from), t('直接装配至适配干员'));
    case 'transferEquip': return t('将 1 件装备转移给另一名适配的{card}', { card: unit() });
    case 'attachMaterial': return t('从{zone}将 1 名{card}作为另一名【{field}】干员的共生素材',
      { zone: zoneName(op.from), card: unit(), field: fieldName(op.hostField) });
    case 'detachMaterial': return t('取除 {n} 个共生素材', { n: op.n ?? 1 });
    case 'replaceHost': return t('接替宿主并继承素材');
    case 'addPersonalCounter': return op.key === 'veteran' ? t('历战指示物 +{n}（上限 {cap}）', { n: op.n, cap: op.cap }) : t('个人指示物 +{n}', { n: op.n ?? 1 });
    case 'discountSummon': return t('本回合下次效果特召【{field}】干员少付 {n} 资金（最低 0）', { field: f, n: op.n });
    case 'snapshotBuff': return join(t('本回合战斗中 1 名{card}', { card: unit() }),
      (op.stat === 'artsPct' ? t('法术伤害') : op.stat === 'defPct' ? t('防御力') : t('攻击力')) + ' +' + pct(op.pct));
    case 'boostZone': return t('指定原生炼金师下个适配区域追加同类区域，持续时间、伤害和治疗均为 {pct}，每人每战限 1 次', { pct: pct(op.copyRatio) });
    case 'exitZone': return t('敌人首次进入出口警戒范围时，在其位置生成半径 1.5 格的地面炼金区域，持续 6 秒，每秒造成 40 法术伤害，地面敌人减速 25%');
    case 'trapLethal': return join(op.hasMaterials ? t('携带共生素材的干员') : unit(), t('首次受到致命伤害时'),
      op.mode === 'negate' ? t('该次伤害无效') : t('该次伤害减半'));
    case 'trapLeak': return leakText(op);
    case 'bounceHand': return op.excludeSelf && op.fields
      ? t('将另一名【{fields}】干员连同装备弹回手牌', { fields: op.fields.map(fieldName).join('/') })
      : t('将 1 名{card}连同装备弹回手牌', { card: unit() });
    case 'revive': return t('从墓地以 {pct} 生命苏生 1 名{card}', { pct: pct(op.hpRatio ?? 0.5), card: unit() });
    case 'buffAtk': return join(t('本回合【{field}】攻击强化', { field: f }), op.pct && '+' + pct(op.pct));
    case 'addAlchemy': return t('添加炼金「{unit}」', { unit: { corrode: t('腐蚀'), amplify: t('增幅'), stasis: t('滞留') }[op.unit] ?? '' });
    case 'draw': return t('抽 {n} 张', { n: op.n ?? 1 });
    case 'summon': return t('召唤衍生物');
    case 'deploySelf': return t('特殊召唤此卡');
    case 'bounceDeck': return t('将干员返回牌库');
    case 'funds': return t('+{n} 资金', { n: op.n ?? 0 });
    case 'buffDef': return join(t('本回合【{field}】防御强化', { field: f }), op.pct && '+' + pct(op.pct));
    case 'buffRange': return t('本回合【{field}】射程 +{n}', { field: f, n: op.n ?? 1 });
    case 'damage': return join(t('对最近的 {n} 名敌人造成 {pct} 攻击力法术伤害', { n: op.n ?? 1, pct: pct(op.pct ?? 1) }),
      (op.dur || op.stunDur) && t('并眩晕 {n} 秒', { n: op.dur ?? op.stunDur }));
    case 'heal': return t('{target}回复 {pct} 最大生命值', { target: op.target === 'self' ? t('自身') : t('己方全员'), pct: pct(op.pct ?? 0.15) });
    case 'stun': return t('使最近的 {n} 名敌人眩晕 {dur} 秒', { n: op.n ?? 1, dur: op.dur ?? 2 });
    case 'slow': return t('使最近的 {n} 名敌人减速 {pct}，持续 {dur} 秒', { n: op.n ?? 1, pct: pct(op.slowPct ?? 0.4), dur: op.dur ?? 3 });
    case 'addCounter': return op.key === 'ammo' ? t('弹药 +{n}', { n: op.n ?? 1 }) : t('炎层 +{n}', { n: op.n ?? 1 });
    case 'freezeCard': return op.scope === 'deckTop' ? t('冻结牌库顶 {n} 张', { n: op.n ?? 1 }) : t('冻结一张手牌');
    case 'mill': return t('堆墓 {n} 张', { n: op.n ?? 1 });
    case 'transmuteAlchemy': return t('炼金转化（≥{n} 枚）', { n: op.minUnits ?? 3 });
    case 'summonDragon': return t('战斗开始时召唤 1 只炎佑');
    case 'grantExtraNormal': return op.allowedFields
      ? t('本回合可追加通常召唤 1 名不高于 {n} 阶的【{fields}】干员', {
        n: op.maxTier, fields: op.allowedFields.map(fieldName).join('/'),
      }) : t('本回合通常召唤 +{n}', { n: op.n ?? 1 });
    case 'extraSummon': return t('本回合通常召唤 +{n}', { n: op.n ?? 1 });
    default: return t('特殊效果');
  }
}

function formatEffect(ef, cardLayout) {
  const op = ef?.op ?? {};
  const branches = op.kind === 'choose' ? op.branches : ef?.branches;
  let title = cardLayout && branches?.length ? t('选择一项') : actionText(op);
  if (ef?.trigger === 'onSelfToGrave') {
    const reason = [ef.condition?.graveReason, op.graveReason].find((r) => r && r !== 'any');
    const args = { effect: title };
    switch (reason) {
      case 'effect': title = t('此卡被效果送入墓地时，{effect}', args); break;
      case 'cost': title = t('此卡作为代价送墓时，{effect}', args); break;
      case 'sacrifice': title = t('此卡被献祭送墓时，{effect}', args); break;
      case 'detach': title = t('此卡作为素材取除送墓时，{effect}', args); break;
      default: title = t('此卡被送入墓地时，{effect}', args);
    }
  }
  const limit = ef?.limit;
  let limitText = '';
  if (limit?.passive) limitText = t('永续');
  else if (limit?.sharedGroup) limitText = t('①②共享每回合 {n} 次', { n: limit.n });
  else if (limit?.scope === 'cardName') limitText = limit.per === 'turn'
    ? t('同名每回合 {n} 次', { n: limit.n }) : t('同名本局 {n} 次', { n: limit.n });
  else if (limit) limitText = limit.per === 'turn' ? t('每回合 {n} 次', { n: limit.n }) : t('本局 {n} 次', { n: limit.n });

  const trap = op.kind === 'setTrap' || ['onLeak', 'onBeforeLeak', 'onBeforeLethalDamage', 'onExitWarning'].includes(ef?.trigger);
  const regions = ef?.regions ?? (trap || op.kind === 'normalSpell' || op.kind === 'placeSpell' || op.kind === 'yanReplace' || ef?.id?.startsWith('duelx.staple_') ? ['hand']
    : ef?.trigger === 'onActivate' ? ['board'] : []);
  const zone = regions.map(zoneName).filter(Boolean).join('/');
  const prefix = zone ? '【' + zone + '】' : '';
  const phase = ef && ef.phase === 'combat' ? t('蓄势') : t('整备');
  const cond = conditionText(ef && ef.condition);
  const timing = {
    onNormalSummon: t('通常召唤成功时'), onSpecialSummon: t('特殊召唤成功时'), onThaw: t('解冻时'),
    onRoundStart: t('整备阶段开始时'),
  }[ef?.trigger];
  if (timing) title = join(timing, title);
  if (op.kind === 'addPersonalCounter' && op.artsPct) {
    title = join(limit?.passive ? '' : title, t('每层法术伤害 +{pct}', { pct: pct(op.artsPct) }));
  } else if (op.kind === 'addPersonalCounter' && limit?.passive) {
    if (op.defPct) title = t('每层历战使防御力 +{pct}', { pct: pct(op.defPct) });
    if (op.hpPct) title = t('每层历战使最大生命值 +{pct}', { pct: pct(op.hpPct) });
  }
  title = (cardLayout ? '' : prefix) + join(title, lockText(ef?.lock));
  const alternatives = ef?.costOptions?.map((c) => costPhrase(c)).join(' / ');
  const costText = join(costPhrase(ef?.cost, trap), alternatives && t('选择一项'), alternatives);
  if (cardLayout) return {
    header: join(zone, phase, limitText),
    requirement: join(cond, costText),
    body: title,
    options: branches?.map(branchText) ?? [],
  };
  return { title, costText, limitText, phase, cond };
}

export function formatDuelEffect(ef) {
  return formatEffect(ef, false);
}

export function duelCardText(ef) {
  return formatEffect(ef, true);
}
