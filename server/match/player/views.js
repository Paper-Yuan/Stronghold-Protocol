// server/match/player/views.js — PlayerState methods: the views — pieceView, effectsView (the effects column: 策略 / 机变 /
// 悬赏 …) and m.private (privateView).
// Installed on PlayerState.prototype by server/match/PlayerState.js (a method container: never instantiated; `this` is
// the player state).

import { itemProgress } from '../itemProgress.js';
import { itemShowTags, garrisonShowTags } from '../showTags.js';
import { PHASE } from '../../../shared/constants.js';
import { boardOrder, pieceDir } from '../board.js';
import { bondList, offBondCounts } from '../bondsMeta.js';
import { bountyText, bountyCard } from '../choices.js';
import { relicDraft, relicPrivateView } from '../relics.js';
import { bandProgressView } from '../bandProgress.js';
import { commandBondOverrides, commandView, commandDraftView, bandSkillView } from '../bandCommands.js';
import { commandDisplayEffects } from '../../../shared/commandDisplay.js';
import { isDuelRoom } from '../../../shared/duelxMode.js';
import { DUEL_RULES } from '../../../shared/duel-rules.js';
import { DECK_TOP_PREVIEW } from '../../duelx/deck.js';
import { JIBIAN_CASH_ITEMS } from '../../sim/content/jibian.js';

export class PlayerViews {
  /**
   * The appearance a summon wears (docs/SKINS.md): the outfit of the operator that owns it. A token record has no
   * charId, so `skinFor` alone cannot resolve it; the owner piece can (hand, temp or board).
   * @param {any} p a board / hand / temp piece
   * @returns {string|null}
   */
  tokenSkin(p) {
    if (!p || p.kind !== 'token' || p.ownerUid == null) return null;
    const owner = this.find(p.ownerUid)?.piece;
    if (!owner || owner.kind !== 'chess') return null;
    // Match battleInput: a 自选 owner wears its pick's outfit; otherwise resolve the effective body, stand-in included.
    const pick = this.diyPickOf(owner.id);
    return this.skinFor(this.gd.chess(owner.id), pick ? pick.charId : null);
  }

  pieceView(p, rc = null) {
    const rec = p.kind === 'item' ? this.gd.item(p.id) : p.kind === 'token' ? this.gd.token(p.id) : this.gd.chess(p.id);
    // 炸惊模拟的两张「可兑现」道具（板藤 / 高卢银行支票，sim/content/jibian.js JIBIAN_CASH_ITEMS）：它们的 items.json
    // price 是 0，真正的卖价是玩家计数器里的金额，由 economy.js 的 sell 兑现。客户端要显示「+N」就得拿到这个数字，
    // 而官方视图不能因此长出一个键 —— 所以只有本局 `gd.zhajing` 且正是这两张之一时才算 cashKey（其它局 / 其它道具：
    // null，见下面的展开）。
    const cashKey = p.kind === 'item' && this.gd && this.gd.zhajing ? JIBIAN_CASH_ITEMS[p.id] : null;
    // 皮肤 (docs/SKINS.md): skinFor resolves the effective body, including stand-ins and 自选 picks, on every surface;
    // a summon wears its owner's outfit (tokenSkin).
    const skinId = p.kind === 'chess' ? this.skinFor(rec) : p.kind === 'token' ? this.tokenSkin(p) : null;
    const v = {
      uid: p.uid,
      ...(p.duelFreeDeploy && isDuelRoom(this.m) ? { duelFreeDeploy: true } : {}),
      kind: p.kind,
      id: p.id,
      golden: !!(rec && rec.isGolden),
      tier: rec && Number.isInteger(rec.tier) ? rec.tier : null,
      items: p.kind === 'chess' ? (p.items || []).map((it) => ({ uid: it.uid, id: it.id, ...this._itemProgressView(it) })) : [],
      ...(p.kind === 'item' ? this._itemProgressView(p) : {}),
      // the live numbers of the record's {showtag_value_N} texts (§37.201, showTags.js) — only 规程 records carry them
      ...(p.kind === 'chess' ? this._garrisonTagsView(p) : {}),
      count: p.kind === 'token' ? (p.count || 1) : 1,
      ownerUid: p.kind === 'token' ? p.ownerUid ?? null : null,
      // 皮肤: the prep board / hand / temp views carry it too, so a piece shows its appearance before it is deployed and
      // the deploy wheel's preview matches the model that will actually fight
      ...(skinId ? { skin: skinId } : {}),
      // Only an effect-resolved price. The table price stays on the chess record, so a default view omits this.
      ...(p.meta && typeof p.meta.sellPrice === 'number' && Number.isFinite(p.meta.sellPrice)
        ? { sellPrice: Math.max(0, Math.trunc(p.meta.sellPrice)) } : {}),
      // 兑现金额：卖掉这张道具时玩家拿到多少资金（economy.js sell 读同一份计数器，兑现后清零）。整数、不小于 0；
      // 0 也发（卡面据此不画出售键），但**只有** cashKey 命中时才发 —— 官方四档 / 湮灭 / 超限 / 决斗的私有视图逐字节不变。
      ...(cashKey ? { cash: Math.max(0, Math.trunc(Number(this.counters[cashKey]) || 0)) } : {}),
    };
    if (rc) { v.row = rc[0]; v.col = rc[1]; v.dir = pieceDir(p); }
    return v;
  }

  bandProgressView() {
    return bandProgressView(this);
  }

  effectsView() {
    const out = [];
    const band = this.bandId ? this.gd.band(this.bandId) : null;
    const legacyBand = () => ({ id: band.effectId || band.bandId, name: band.effectName || band.name, desc: band.desc || '', iconKind: 'band', iconId: band.iconId || band.bandId, ...this.bandProgressView() });
    if (band?.skills?.length) {
      const command = commandView(this);
      // Current command, then the replacement effects the battle uses, then a retained opening passive.
      // A chain that cannot be resolved keeps the single strategy row, so the column does not go blank.
      const rows = command && commandDisplayEffects({
        bands: this.gd.raw.bands,
        originalBandId: this.bandId,
        commandEffectId: command.effectId,
        effectOf: (id) => this.gd.effect(id),
        progress: this.bandProgressView(),
        commandType: command.type,
        bonds: this.gd.raw.bonds,
        bondStates: this.bondsView(),
        effectOverrides: commandBondOverrides(this),
      });
      if (rows?.length) out.push(...rows);
      else out.push(legacyBand());
    } else if (band) {
      out.push(legacyBand());
    }
    for (const e of this.effects) {
      if (e.hidden) continue;
      const v = { id: e.id, name: e.name || e.id, desc: e.desc || '', iconKind: e.iconKind || 'choice', iconId: e.iconId || e.id };
      if (e.counter != null) v.counter = e.counter;
      out.push(v);
    }
    for (const b of this.bounties) {
      // the battles the bounty's enemies still come for (an official multi-round card: every battle, no counter) and
      // the card's official rich text (blue "下场作战" / "两场作战", red "每场"; a multi-round card reads as long as it
      // lasts — choices.js bountyText, MULTI_ROUND_BOUNTY_BATTLES) — user playtest #6 item 4
      const left = b.roundsLeft >= 90 ? null : b.roundsLeft;
      const eff = b.card.effectId ? this.gd.effect(b.card.effectId) : null;
      out.push({
        id: b.id, name: b.card.name || '悬赏', desc: bountyText((eff && eff.descRaw) || b.card.desc || '', b.card), iconKind: 'choice', iconId: b.card.effectId || 'bounty', // i18n-ignore: a data-less card's fallback name
        counter: left, counterText: left == null ? '之后的每场作战' : `还剩 ${left} 场作战`, // i18n-ignore: older clients (ui/effectsList.js builds it from counter)
      });
    }
    return out;
  }

  privateView() {
    // 2026-10-29（业主：单人与多人的卡池数量应该不同、但局内看不出差异）：卡面「剩余 N 张」必须来自**真实份数**。
    // `gd.poolCopies()` 早就是「单人 ×1 / 同盟 ×2」（`coopPoolMultiplier`），但这里的 slot 视图曾经漏掉 `remaining`，
    // 客户端只好退回写死的 {1:30,2:25,…} 表 —— 单人房与同盟房逐字相同就是那个写死表造成的。
    // 象棋槽走 `poolOf`（自选干员路由到该玩家私有库存）；装备槽走 `m.itemPool`（SharedItemPool，其 `left()` 对
    // 无限库存返回 Infinity —— 客户端据此显示「—」，不会编数字）。悬赏槽没有池，不发这个字段。
    const slots = this.shop.slots.map((s) => {
      if (!s) return null;
      const row = { kind: s.kind, id: s.id, price: this.priceOf(s), basePrice: s.basePrice, sold: !!s.sold, frozen: !!s.frozen };
      if (s.kind === 'chess') row.remaining = this.poolOf(s.id).left(s.id);
      else if (s.kind === 'item') row.remaining = this.m.itemPool ? this.m.itemPool.left(s.id) : 0;
      return row;
    });
    const offer = this.offers[0] || null;
    const free = this.shop.freeRefreshes > 0;
    const board = [];
    for (const { r, c, piece } of boardOrder(this.board)) board.push(this.pieceView(piece, [r, c]));
    // a boss round's prep: the partner's board on its half of the boss field (Match.bossMateView, item 51)
    const bossMate = typeof this.m.bossMateView === 'function' ? this.m.bossMateView(this) : null;
    return {
      t: 'm.private',
      playerId: this.playerId,
      ...(Number.isInteger(this.aiTakeoverRound) ? { aiTakeoverRound: this.aiTakeoverRound } : {}),
      seat: this.seat,
      alive: this.alive,
      lp: this.lp,
      funds: this.funds,
      bandId: this.bandId,
      // 协议 2b (handoff/repo-isomerpoi/PROTOCOL-2B.md): `bandSkill` mirrors `command` in iso's shape for the ported
      // 规程 UI; the old view stays until the Lead approves its removal (client switch first).
      ...(this.command ? { command: commandView(this), commandDraft: commandDraftView(this), bandSkill: bandSkillView(this) } : {}),
      ready: this.ready,
      canReady: this.alive && !this.tempBlocksReady && !this.personalChoice && !this.commandDrafts.length && !(this.gd.annihilation && relicDraft(this)) && this.m.phase === PHASE.PREP,
      personalChoice: this.personalChoice ? {
        id: this.personalChoice.id,
        round: this.personalChoice.round,
        sourceItemId: this.personalChoice.sourceItemId,
        cards: this.personalChoice.cards.map((c) => bountyCard(this.gd, c)),
      } : null,
      shop: {
        level: this.shop.level,
        maxLevel: this.gd.maxShopLevel,
        upgradePrice: this.shop.level >= this.gd.maxShopLevel ? 0 : this.shop.upgradePrice,
        refreshPrice: free ? 0 : this.gd.refreshPrice,
        freeRefreshes: this.shop.freeRefreshes,
        frozen: this.shop.frozen,
        refreshSeq: Number(this.shop.refreshSeq) || 0,
        specialRefresh: !!this.shop.specialRefresh,
        // A charge that is waiting for its roll, from either source: 佩佩's armed count (one per 2/4/6 upgrade,
        // specialRefreshCharges), or a garrison's queued bondRefresh. Boolean in the view: the button shows
        // its special state while AT LEAST one charge is pending. A 指挥 refresh does not spend bondRefresh and
        // does not set specialRefresh [ASSUMED], so a queued charge stays armed and the row stays ordinary.
        specialRefreshArmed: (Number(this.shop.specialRefreshCharges) || 0) > 0
          || (Array.isArray(this.shop.bondRefresh) && this.shop.bondRefresh.length > 0),
        layout: { ...(this.shop.layout || this.gd.shopSlots(this.shop.level)) },
        slots,
        // `source` 'merge' = the promotion reward (晋升奖励); any other offer (a strategy, an item, a 特质) carries the
        // `label` the bar shows instead; `queued` = offers waiting behind it (player report #6 after 0.1.0)
        rewardOffer: offer ? { tier: offer.tier, source: offer.source === 'merge' ? 'merge' : 'special', label: offer.label || null, queued: this.offers.length - 1, slots: offer.slots.map((s) => ({ kind: s.kind === 'item' ? 'item' : 'chess', id: s.id, price: s.price, sold: !!s.sold })) } : null,
      },
      hand: this.hand.map((p) => (p ? this.pieceView(p) : null)),
      temp: (this.equipHand ? this.temp.slice(0, this.gd.tempSize) : this.temp).map((p) => (p ? this.pieceView(p) : null)),
      ...(this.equipHand ? { stashCount: this.tempPieces().length } : {}),
      board,
      // 「同盟盟约速查」浮窗（PR #922 批注）：自己的场上干员，供该浮窗使用。刻意按观众裁剪——m.public 是一条面向
      // 所有座位与观战席的广播，放 boardOps 会绕过 g.watch。队友的干员通过屏上的侦察 / 战场视图，或通过 peek
      // （g.peek / m.peek）到达客户端。
      boardOps: typeof this.m._boardOps === 'function' ? this.m._boardOps(this) : [],
      // The stage's 外勤医疗 reserve medic is present during prep, but is not a draggable board piece.
      prepMapChars: this.m.prepMapChars(this),
      deployCap: this.deployCap,
      deployCount: this.deployCount,
      // + the mode-off bonds it has members of (`off: true`, the strip's grey 本局禁用 discs — bondsMeta.offBondCounts)
      bonds: bondList(this.gd, this.bondsView(), { full: true, tempLayers: this.tempLayers, off: offBondCounts(this.gd, this), effectOverrides: commandBondOverrides(this) }),
      effects: this.effectsView(),
      nextEnemies: this.m.nextEnemiesFor(this),
      // DESIGN §16: the effective operator loadout ({ [baseChessId]: { skill, module } }; chess not listed use defaults)
      loadout: this.loadout,
      // 炸惊模拟 · 卡池调整: the play set's own profile ({} when unset) — only a ZHAJING match grows this key
      ...(this.gd.zhajing ? { zjLoadout: this.zjLoadout } : {}),
      // 湮灭模拟 · 卡池调整: the annihilation profile ({} when unset) — only an ANNIHILATION match grows this key
      ...(this.gd.annihilation ? { annLoadout: this.annLoadout } : {}),
      // 炸惊模拟 · 卡池预选: the bonds this player banned from their own pool (`{ zhajing: { core, addon } }`), absent when
      // they banned nothing — and absent entirely outside a ZHAJING match.
      ...(this.gd.zhajing && this.bans ? { bans: this.bans } : {}),
      // 0.2.2: the effective per-operator 潜能 / 练度 ({ [charId]: { potential, cultivate } }; operators not listed: 潜能 6,
      // 精英2 Lv.60) — the client's cards compose the numbers from it (shared/potential.js)
      ops: this.ops,
      // 0.2.0 补位: the base chess ids this player fields as their stand-ins in this match (the not-owned list the seat had
      // at the match start; [] = every operator owned) — the client shows these as their stand-ins (cards, pieces, the
      // detail card, with a small 「替补」 mark)
      standIns: this.standIns,
      // 0.2.0 自选编队: this player's 自选 picks in this match ({ [slotBaseId]: { charId, skillIndex, uniEquipId } } — the seat's
      // when the match started; {} = none) — the client composes the operator's record for its own cards and pieces
      // (shared/diy.js diyRecord); `diyBanned`: the slotted slots out of the shop this match (every bond of the operator
      // switched off)
      diy: this.diy,
      diyBanned: this.diyBanned,
      // 选择自编: omitted on a season without the step, so those private views stay byte-identical.
      // null = not confirmed yet; an array (possibly empty) is the confirmation.
      ...(this.m.gd.diyBringLimits ? { diyBring: this.diyBring != null ? [...this.diyBring] : null } : {}),
      // 最终攻势 / 隐秘核心 prep (community report of 2026-10-06, item 51): `{ playerId, side, units }` — the pair partner's
      // board pieces as UnitInfo on its half of the boss field (mirrored on the right half, as the battle places them);
      // the own prep view draws them beside the own half, read-only. Absent otherwise.
      ...(bossMate ? { bossMate } : {}),
      // 湮灭模拟 · 藏品: the owned list, the open draft (cards / votes / spinner) and the reveal. Gated on the mode block so
      // an official mode's private view keeps exactly the keys it has today.
      ...(this.gd.annihilation ? { relics: relicPrivateView(this) } : {}),
      // 炸惊模拟 · 惊变: the cards this player owns (ids, name, rarity, flavour, bond) and the 重抽 left in an open 惊变
      // draft. Gated on the mode flag, so an official mode's private view keeps exactly the keys it has today.
      ...(this.gd.zhajing ? { jibian: this.jibianView() } : {}),
      // 超限模拟 「词条」（业主 2026-10-31；2026-11-02 改为**每人一份**）：已选走的 id、无限段池子里还剩什么、还有
      // 哪几回合会开三选一 —— 三样都是**他自己**的（player/overlimit.js relicsView）。三选一进行中再带上他自己那一手
      // 候选（`relicDraft`，公开帧 m.public.sp 不带任何卡面，别人看不到）。只在超限局出现（Match.isInfinite），
      // 普通 / 湮灭 / 炸惊的私有视图一个字节都不变。
      ...(this.m && this.m.isInfinite && typeof this.relicsView === 'function'
        ? {
          relicsOverlimit: this.relicsView(),
          ...(this.relicDraft ? { relicDraft: this.relicDraftView() } : {}),
        } : {}),
      // 炸惊模拟 · 锻造器: the grant counters (`count`/`killsPaid`/`elites`/`per`), the accumulated `forged` table and the
      // current `rolled` cards. Only a ZHAJING private view grows the key — everywhere else `this.forge` is null.
      ...(this.gd.zhajing && this.forge ? { forge: this.forgeView() } : {}),
      // 决斗模拟 M1a · 牌库（GDD handoff/ygo-mode/gdd/deck-summon.md §2.5 / M1-PLAN §2「结构表达」）: the 牌库顶 preview
      // (ids only, index 0 = 牌库顶, at most 5), `size` = 剩余张数 (M1b draws shrink it), `total` = 构筑张数 — the two are
      // separate keys on purpose: one number cannot mean both once a draw exists. Private — each ally sees only its own
      // deck (§4.3 contract 4 / PLAN §16.5). Gated on the room, so an official private view never grows this key.
      // `grave` (M1b, §4.3 contract 4: 墓地是私有的): the appended rows plus `counts`, which is DERIVED from the rows
      // by graveCounts() at view time — the stored state holds no second copy of the count (§4.3).
      // M1c 追加三组只读数字：`exile`（苏生体离场去处，§4.4）、`summon`（通常召唤已用/上限，§3.2）、`quota`（额外抽与
      // 洗切的已用/上限，§2.2/§2.5）。它们都由状态派生，不新增真相；官方房仍然一个键都不多。
      ...(isDuelRoom(this.m)
        ? {
          duel: {
            ...this.duelLedgerView(),
            top: this.deckTop(DECK_TOP_PREVIEW),
            size: this.deckSize(),
            total: this.deckTotalSize(),
            grave: this.graveView(),
            exile: this.exileView(),
            canRetire: !this.round?.duelRetired && !this.round?.support?.discard && !this.round?.support?.bottom,
            summon: {
              used: Number.isInteger(this.round && this.round.summons) ? this.round.summons : 0,
              // M2-Archetypes: 本回合额度含 extraSummon 的额外次数，与 placement 的判定同源
              limit: this.effectiveSummonLimit(this.m.round),
            },
            quota: {
              extraDraws: Number.isInteger(this.round && this.round.extraDraws) ? this.round.extraDraws : 0,
              extraDrawLimit: DUEL_RULES.extraDrawPerRound,
              shuffles: Number.isInteger(this.round && this.round.shuffles) ? this.round.shuffles : 0,
              shuffleLimit: DUEL_RULES.shufflePerRound,
            },
            // M1d-B: 这张玩家当前能发动的 onActivate 元组（手牌 + 场上），`usable`/`why` 与服务端同一套只读判定
            effects: this.duelEffectsView(),
            ...this.supportView(),
            ...(this.duelField || this.duelContinuous.length ? {
              supports: [this.duelField, ...this.duelContinuous].filter(Boolean).map((p) => ({
                uid: p.uid, id: p.id, kind: p.kind, field: p === this.duelField, ...(p.duelBanner ? { banner: true } : {}), yan: p.personalCounters?.yan ?? 0,
              })),
            } : {}),
            ...(this.duelTraps.length ? { traps: this.duelTraps.map(({ piece, revealed }) => ({
              uid: piece.uid, id: piece.id, kind: piece.kind, revealed,
            })) } : {}),
            // M2-Core: 整备指示物（炎层 / 子弹 / 本回合炼金槽）与跨回合冻结（手牌 uid + 牌库顶 id）
            counters: this.duelCountersView(),
            frozen: this.duelFrozenView(),
            // M5#13: 本回合被动触发的流水（客户端播报「X 触发：…」）
            log: Array.isArray(this.round && this.round.duelLog) ? this.round.duelLog.map((x) => ({ ...x })) : [],
          },
        }
        : {}),
      stats: {
        dmgDealt: Math.round(this.stats.dmgDealt), kills: this.stats.kills, leaks: this.stats.leaks, gold: this.stats.gold,
        refreshes: this.stats.refreshes, merges: this.stats.merges,
      },
    };
  }

  _itemProgressView(item) {
    const progress = itemProgress(this, item);
    const showTag = itemShowTags(this, item);
    return { ...(progress ? { progress } : {}), ...(showTag ? { showTag } : {}) };
  }

  _garrisonTagsView(piece) {
    const garrisonTags = garrisonShowTags(this, piece);
    return garrisonTags ? { garrisonTags } : {};
  }
}
