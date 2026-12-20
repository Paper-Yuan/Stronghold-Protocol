import { powi } from '../detmath.js';
// server/sim/battle/economy.js — Battle methods: DP, IN_BATTLE bond layer gains (capped by layerGainRoom) and bounty
// coins.
// Installed on Battle.prototype by server/sim/Battle.js (a method container: never instantiated; `this` is the battle).

import { layerGainRoom } from '../../../shared/constants.js';
// 炸惊模拟 惊变「集中一点」的窗口/目标判定与整备期共用同一个纯函数（`jizhongyidianTarget`，content/jibian.js），
// 战斗侧不另立排序。引自 content 而非复制：那条规则只有一份。
import { jizhongyidianTarget } from '../content/jibian.js';

export class BattleEconomy {
  // Optional source is presentation attribution; the return value and DP arithmetic stay unchanged.
  addDp(playerId, n, source = null) {
    const ps = this.getPlayer(playerId);
    if (!ps || !Number.isFinite(n)) return 0;
    const before = ps.dp;
    ps.dp = Math.max(0, Math.min(this.flags.dpMax, ps.dp + n));
    const reason = source?.def?.subProf;
    if ((n > 0 && ['agent', 'charger', 'pioneer'].includes(reason)) || (n < 0 && reason === 'merchant')) {
      this.resourceNumber(source, 'cost', ps.dp - before, reason);
    }
    return ps.dp;
  }

  /** Settled display-only resource receipt. Live render hosts opt in; headless/golden runs need no extra events. */
  resourceNumber(unit, resource, amount, reason) {
    if (!this.opts.resourceNumbers || !unit?.alive || !unit.deployed || unit.hidden || !Number.isFinite(amount) || amount === 0) return;
    this._ev(['resource', unit.id, resource, amount, reason]);
  }

  /**
   * Record an IN_BATTLE layer gain (no-op when gains are disabled). Returns the layers added: at most the room left
   * under the bond's cap on the live copy — the client's AddBondCount `min(L + n, 999)`; the cap is BOND_LAYER_CAP (999,
   * shared/constants.js) except in a mode that configures its own (`flags.bondLayerCap`, 炸惊模拟 规则1: 9999). The
   * `layerGain` hook (魔王's +1 …) runs first, then the clamp; a bond already at the cap gains 0 (no hook, no event).
   * Without a live copy of the bond (a partial PlayerBattleInput) the battle's own gains count; the match's settle
   * clamps the persistent count the same way.
   */
  addLayers(playerId, bondId, n, reason = '', opts = {}) {
    if (!this.flags.layerGainsEnabled || !(n > 0) || !Number.isFinite(n) || playerId == null) return 0;
    // 炸惊模拟 惊变「集中一点」: 窗口期内这一笔改投到「已激活盟约中层数最高的那个」（`_jizhongyidianTarget`）——
    // 和整备期 player/economy.js 的 addLayers 同一个口径：改投后按已激活处理，上限 / noStack / layerGain 钩子都作用在
    // 目标盟约上。没有这张卡 / 窗口外 ⇒ null，下面每一行与改前逐字节相同。
    const redirect = this._jizhongyidianTarget(playerId);
    if (redirect && redirect !== bondId) bondId = redirect;
    if ((this.data.regulationLayers && this.data.rawBond?.(bondId)?.noStack)) return 0;
    const pp = this._pp(playerId);
    if (!pp) return 0;
    const ps = this.getPlayer(playerId);
    const uncap = this.flags.bondLayerUncapped === true || !!(this.rm && this.rm.rmBonds && this.rm.rmBonds.layerCap === 0);
    // 无限火力 精锐叠层乘区（milestones.eliteLayerMul）：目标盟约成员里每有 1 名精锐（金色）干员，本次叠层 ×1.5
    // （封顶 eliteLayerCap 档；里程碑配置缺失时不生效）。计数=该玩家在场成员中 bond 的金色干员。
    let amount = this.rm ? Math.floor(n) : n;
    if (this.rm && this.rm.rmBonds && this.rm.rmBonds.rmMilestones) {
      const ms = this.rm.rmBonds.rmMilestones;
      const mul = Number(ms.eliteLayerMul) || 0;
      const capT = Number(ms.eliteLayerCap) || 0;
      if (mul > 1 && capT > 0 && ps) {
        let elites = 0;
        const want = Array.isArray(ps.units) ? ps.units : [];
        for (const u of want) {
          if (!u || u.side !== 'ally' || !u.def) continue;
          const bonds = Array.isArray(u.def.bonds) ? u.def.bonds : [];
          if (u.def.isGolden && bonds.includes(bondId)) elites++;
        }
        if (elites > 0) amount = Math.floor(n * powi(mul, Math.min(elites, Math.floor(capT))));
      }
    }
    const live = ps && ps.bonds[bondId] ? (ps.bonds[bondId].layers ?? 0) : (pp.layerGains[bondId] ?? 0);
    // 炸惊模拟 规则1: the mode's own per-bond layer cap (`flags.bondLayerCap`, GameData.bondLayerCap) — NOT the process-wide
    // setBondLayerCap() of shared/constants.js, which would lift a normal room running in the same process to 9999 too
    // (the cross-room pollution this line exists to avoid). Undefined in every other mode ⇒ the branch below is dead and
    // the official 999 cap applies unchanged.
    // ★ The mode cap must bound the ROOM CHECK as well, not only the add: `layerGainRoom(live, Infinity)` reads the global
    // 999, so a bond already at 999 used to short-circuit to 0 and never reach the mode's own 9999 (silent, audit B2
    // 2026-10-29). `modeCap == null` (every other mode) keeps the two original `layerGainRoom` calls byte for byte.
    const modeCap = Number(this.flags && this.flags.bondLayerCap) > 0 ? Number(this.flags.bondLayerCap) : null;
    /** The room left on a bond holding `at` layers: under the mode's cap, or the official 999 of layerGainRoom. */
    const roomAt = (at) => (modeCap == null ? layerGainRoom(at, Infinity) : Math.max(0, modeCap - at));
    /** `n` clamped to that room — `layerGainRoom` when the mode configures no cap. */
    const clampTo = (at, want) => (modeCap == null ? layerGainRoom(at, want) : Math.max(0, Math.min(want, modeCap - at)));
    if (!uncap && !(roomAt(live) > 0)) return 0;
    const source = opts.source ?? null;
    const ctx = { playerId, bondId, n: amount, reason, source, tile: Array.isArray(opts.tile) ? opts.tile : this._sourceTile(source) };
    if (this._hooks.layerGain) { this.emit('layerGain', ctx); if (!(ctx.n > 0) || !Number.isFinite(ctx.n)) return 0; }
    const add = uncap ? Math.max(0, Math.floor(ctx.n)) : clampTo(live, ctx.n);
    if (!(add > 0)) return 0;
    pp.layerGains[bondId] = (pp.layerGains[bondId] ?? 0) + add;
    if (ps && ps.bonds[bondId]) ps.bonds[bondId].layers = (ps.bonds[bondId].layers ?? 0) + add;
    this._ev(['layer', playerId, bondId, add]);
    this.emit('bondLayersChanged', { playerId, bondId, n: add });
    return add;
  }

  /**
   * 炸惊模拟 惊变「集中一点」(jibian_jizhongyidian) 的战斗侧目标：本场这一名玩家的叠层收益改投到「已激活盟约中当前
   * 层数最高的那个」（卡面「接下来的三个回合，你所有的叠层效果都只会给到你已激活盟约中层数最高的盟约」）。
   *
   * 窗口 = 匹配层下发的 `PlayerBattleInput.jizhongyidianUntil`（那个回合末，见 server/match/player/round.js 的
   * battleInput）：`until > this.round` 才算生效 —— 与整备侧 `player/economy.js` 的窗口同一口径，也由同一个纯函数
   * `jizhongyidianTarget` 做「最高的已激活盟约」的选择（并列取盟约表里靠前的那个，不另立排序）。
   * 没有这张卡时那个键根本不出现（官方四档、湮灭 / 超限 / 同盟、以及没抽到这张卡的炸惊局）⇒ 永远 null。
   *
   * 每名玩家每场**只算一次**并缓存：本场第一笔收入时按当时的 `ps.bonds`（开战快照的层数）挑定，之后整场都投给它 ——
   * 「同一场战斗内多次收益都投给它」。改投后的收益只会让这个盟约的层数更高，所以中途重算也不会换人。
   * @param {string} playerId
   * @returns {string|null} 改投目标；null = 不改投
   */
  _jizhongyidianTarget(playerId) {
    const cache = this._zjRedirect || (this._zjRedirect = new Map());
    if (cache.has(playerId)) return cache.get(playerId);
    let top = null;
    const ps = this.getPlayer(playerId);
    const until = Number(ps && ps.input && ps.input.jizhongyidianUntil);
    const round = Number(this.round) || 0;
    if (until > 0 && until > round && ps && ps.bonds && typeof ps.bonds === 'object') {
      // bondId: null —— 「本来就是这个盟约」的判定交给调用方（它自己比较），这里只要最高的那个已激活盟约
      top = jizhongyidianTarget({
        round,
        until,
        bondId: null,
        ids: Object.keys(ps.bonds),
        isActive: (id) => !!(ps.bonds[id] && ps.bonds[id].active),
        layersOf: (id) => Number(ps.bonds[id] && ps.bonds[id].layers) || 0,
      });
    }
    cache.set(playerId, top);
    return top;
  }

  /** Battle-local layers, separate from the permanent live copy and its 999 cap. */
  tempLayers(playerId, bondId) {
    return this._temporaryLayers?.get(playerId)?.get(bondId) || 0;
  }

  /** Detached display snapshot, including boss gains and the frozen unite carry. */
  tempLayersSnapshot() {
    return Object.fromEntries([...(this._temporaryLayers || [])].map(([pid, layers]) => [pid, Object.fromEntries(layers)]));
  }

  /** Effective layers for gameplay; temporary layers never consume permanent cap room. */
  effectiveBondLayers(playerId, bondId) {
    if ((this.data.regulationLayers && this.data.rawBond?.(bondId)?.noStack)) return 0;
    return Math.max(0, Number(this.getPlayer(playerId)?.bonds?.[bondId]?.layers) || 0) + this.tempLayers(playerId, bondId);
  }

  /** Actual positive gain, capped at 10000 temporary layers per bond; no permanent layerGain hook. */
  addTempLayers(playerId, bondId, n) {
    if ((this.data.regulationLayers && this.data.rawBond?.(bondId)?.noStack)) return 0;
    if (this.finished || this.kind === 'unite' || !this.getPlayer(playerId) || typeof bondId !== 'string' || !bondId || !Number.isFinite(n) || n <= 0) return 0;
    return this._changeTempLayers(playerId, bondId, Math.min(1e4 - this.tempLayers(playerId, bondId), Math.floor(n)));
  }

  /** Explicit temporary-layer adjustment; expiring equipment does not revoke earned layers. */
  removeTempLayers(playerId, bondId, n) {
    if (this.finished || this.kind === 'unite' || !Number.isFinite(n) || n <= 0) return 0;
    return -this._changeTempLayers(playerId, bondId, -Math.min(this.tempLayers(playerId, bondId), Math.floor(n)));
  }

  _changeTempLayers(playerId, bondId, n) {
    if (!n) return 0;
    this._temporaryLayers ||= new Map();
    if (!this._temporaryLayers.has(playerId)) this._temporaryLayers.set(playerId, new Map());
    const layers = this._temporaryLayers.get(playerId);
    const total = this.tempLayers(playerId, bondId) + n;
    if (total > 0) layers.set(bondId, total);
    else layers.delete(bondId);
    if (!layers.size) this._temporaryLayers.delete(playerId);
    // Keep normal/boss receipts until next prep. Unite only carries the own battle's frozen ledger.
    const pp = this.kind !== 'unite' ? this._pp(playerId) : null;
    if (pp) {
      if (total > 0) (pp.tempLayerGains ||= {})[bondId] = total;
      else if (pp.tempLayerGains) {
        delete pp.tempLayerGains[bondId];
        if (!Object.keys(pp.tempLayerGains).length) delete pp.tempLayerGains;
      }
    }
    this.emit('bondLayersChanged', { playerId, bondId, n });
    const receipt = { playerId, bondId, n, total };
    if (n > 0) this.emit('tempLayerGain', { ...receipt });
    this.emit('tempLayerChange', receipt);
    return n;
  }

  /**
   * Tile of a gain's source unit ([r, c]): where it stands, or where it stood when it left the field during this very
   * instant (a "被击倒时" gain fires from its `death`). null otherwise (no source, long gone, not a unit).
   */
  _sourceTile(u) {
    if (!u || typeof u !== 'object' || !Number.isFinite(u.x)) return null;
    const here = u.alive && u.deployed && !u.hidden;
    if (!here && !(u.deathAt === this.time && !u.alive)) return null;
    return u.side === 'ally' ? [u.tileR, u.tileC] : [Math.round(u.y), Math.round(u.x)];
  }

  /**
   * The player a kill bounty (`unit.bounty`: a 悬赏 card's enemy, a 鸭爵 swap) pays when its enemy dies: the bounty pays
   * whenever the body dies (the owner's decision, relayed 2026-10-06). An operator or summon of a player of this battle
   * that dealt the blow pays its player ("将其击倒者获得N资金" — a 联防 helper included); any other death — 无来源 damage
   * (terrain, an uncredited tick), its own drain, another enemy, an ownerless unit — pays the card's owner when that
   * player fights here (own field, Final Assault / Hidden Core), else (联防, where the owner is the leaker) the player
   * whose half of the field it fell on: PRTS 卫戍协议：盟约 决策 "该敌人于对应玩家所属区域倒下时，使相应玩家获得额外资金"
   * [ASSUMED for 联防: no source names the payee of a death nobody caused there]. Until 0.2.0 that fallback was the
   * leaker, who has no entry in a 联防 battle, and addCoins dropped the coins (community report of 2026-10-06
   * 「被源石地板烫死的悬赏没给赏金」: in 0.1.x the 联防 field was the round's map, as it is again since 0.2.1, 战场#04's
   * 活性源石 included).
   */
  _bountyPayee(unit, killer = null) {
    if (killer && killer.side === 'ally' && killer.ownerId != null && this._pp(killer.ownerId)) return killer.ownerId;
    const owner = unit.bounty?.ownerPlayerId ?? unit.ownerId;
    if (owner != null && this._pp(owner)) return owner;
    return this._ownerForTile([Math.round(unit.y), Math.round(unit.x)]);
  }

  addCoins(playerId, n) {
    const pp = this._pp(playerId);
    if (!pp || !(n > 0) || !Number.isFinite(n)) return 0;
    pp.coins += n;
    this._ev(['bounty', playerId, n]);
    return n;
  }
}
