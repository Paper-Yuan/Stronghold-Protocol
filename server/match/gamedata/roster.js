import { standInRecord } from '../../../shared/standIn.js';

export const own = (map, id) => (map && typeof map === 'object' && typeof id === 'string' && Object.hasOwn(map, id) && map[id] && typeof map[id] === 'object' ? map[id] : null);
export const numOr = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const posIntOr = (v, d) => (Number.isInteger(v) && v > 0 ? v : d);

/** Strip the _a/_b suffix of an item id (the registry key of an item family). */
export const itemKey = (id) => (typeof id === 'string' ? id.replace(/_[ab]$/, '') : '');

export class Roster {
  /** config.titles with the tuning overrides (stat / rule per title id) merged in. */
  get titles() {
    const list = Array.isArray(this.config.titles) ? this.config.titles : [];
    const ov = this.tuning.titles && typeof this.tuning.titles === 'object' ? this.tuning.titles : {};
    return list.map((t) => {
      if (!t || typeof t.id !== 'string' || !Object.hasOwn(ov, t.id) || !ov[t.id] || typeof ov[t.id] !== 'object') return t;
      const o = ov[t.id];
      const out = { ...t };
      if (typeof o.stat === 'string') out.stat = o.stat;
      if (o.rule === 'max' || o.rule === 'min') out.rule = o.rule;
      return out;
    });
  }

  // ---- ids ------------------------------------------------------------------------------------------

  chess(id) { return own(this._chess, id); }
  item(id) { return own(this._items, id); }
  /**
   * The fused (二合一) items: every `canFuse` record's `fuseResult` (规程; empty in the 盟约 periods). The 同盟盟约速查
   * row draws each operator's carried items as bars above its portrait — white for a normal item, yellow for a fused
   * one (the owner, 2026-11-30, reading the official panel) — so MatchViews._boardOps sends only these 0/1 flags.
   * Cached: the table is the version's and never changes.
   * @returns {Set<string>}
   */
  fusedItemIds() {
    if (!this._fusedItems) {
      this._fusedItems = new Set();
      for (const it of Object.values(this._items)) if (it && it.canFuse === true && typeof it.fuseResult === 'string') this._fusedItems.add(it.fuseResult);
    }
    return this._fusedItems;
  }
  // 我方 湮灭专属 mod：a bond switched off by the room's annMods reads as absent (GameData.annMod).
  bond(id) { return this._annModsOff.has(id) ? null : own(this._bonds, id); }
  band(id) { return own(this.raw.bands, id); }
  garrison(id) { return own(this.raw.garrisons, id); }
  effect(id) { return own(this.raw.effects, id); }
  enemy(key) { return own(this.raw.enemies, key); }
  wave(id) { return own(this.raw.waves, id); }
  stage(id) { return own(this.raw.stages, id); }
  boss(id) { return own(this.raw.bosses, id); }
  /**
   * A token record: `data/tokens.json` first, then `data/backups.json` `tokens`. The battle resolves ids exactly this way
   * (`simdata.js rawToken` = `raw.tokens[id] ?? … ?? raw.backups.tokens[id]`), so the prep side must know the same
   * records — the 自选 / 炸惊 summons live in backups.json with their variants keyed by owner form (`charId@status`), and
   * reading only tokens.json made `placeableTokens` miss them: 凯尔希·思衡托 S3's 战术锚点
   * `token_10068_kalts2_mtship` exists nowhere else, so the anchor never reached the hand and 「立刻获得战术锚点」did
   * nothing (owner's ruling 2026-11-01). Every chess that lists such a summon is 炸惊 / 湮灭 content (`zhajing` /
   * `annihilation`, `visible: false`), so no official mode's prep sees a new piece.
   */
  token(id) { return own(this.raw.tokens, id) ?? own(this.raw.backups && typeof this.raw.backups === 'object' ? this.raw.backups.tokens : null, id); }
  get choices() { return this.raw.choices && typeof this.raw.choices === 'object' ? this.raw.choices : {}; }
  get factions() { return this.raw.factions && typeof this.raw.factions === 'object' ? this.raw.factions : {}; }

  /**
   * 超限模拟「词条」（饰品）表（data/relicsOverlimit.json，业主 2026-10-31）。**只在超限局可见**：`overlimit` 关着时
   * 恒为 null，于是普通 / 湮灭 / 炸惊的任何一个读取点都拿不到它（与 `zj` / `ann` / `inf` 覆盖块同一条边界纪律）。
   * 表缺失（旧数据、版本档、离线夹具）同样返回 null —— 调用方必须能空跑，词条三选一只是不出现。
   * @returns {{ weights: Record<string, any>, counts: Record<string, number>, entries: any[] }|null}
   */
  get relicsOverlimit() {
    if (!this.overlimit) return null;
    const t = this.raw.relicsOverlimit;
    if (!t || typeof t !== 'object' || !Array.isArray(t.entries) || !t.entries.length) return null;
    return t;
  }

  /**
   * 超限模拟「负面词条」表（data/relicsOverlimitNegative.json，业主 2026-10-31 第二批，与 36 条饰品词条并列）。
   * 与 `relicsOverlimit` 同一条边界：`overlimit` 关着 ⇒ null（普通 / 湮灭 / 炸惊拿不到），表缺失 / 旧数据也 ⇒ null。
   * @returns {{ group: string, count: number, entries: any[] }|null}
   */
  get relicsOverlimitNegative() {
    if (!this.overlimit) return null;
    const t = this.raw.relicsOverlimitNegative;
    if (!t || typeof t !== 'object' || !Array.isArray(t.entries) || !t.entries.length) return null;
    return t;
  }

  /**
   * The 补位 record of chess `id` (normal or elite; DATA.md §18): shared/standIn.js standInRecord over data/backups.json
   * — the chess's identity (ids, tier, bonds, 特质, price, merge) with its official stand-in's body (stats, range, skills
   * with the backup skill as the default, talents, module, art, `standInFor`). Null for a PRESET / 自选 chess, an unknown
   * id or data without backups.json. Memoized (frozen records).
   * @param {string} id
   * @returns {object|null}
   */
  standIn(id) {
    if (typeof id !== 'string') return null;
    if (this._standIns.has(id)) return this._standIns.get(id);
    const c = this.chess(id);
    const backups = this.raw.backups && typeof this.raw.backups === 'object' ? this.raw.backups : null;
    let rec;
    try { rec = c && backups ? standInRecord(c, backups) : null; } catch { rec = null; }
    if (rec) Object.freeze(rec);
    this._standIns.set(id, rec);
    return rec;
  }

  /** Normal (base) chess id of a chess id (golden → base). */
  baseIdOf(id) {
    const c = this.chess(id);
    if (!c) return typeof id === 'string' ? id.replace(/_b$/, '_a') : null;
    return c.baseId || (c.isGolden ? id.replace(/_b$/, '_a') : id);
  }

  goldenIdOf(id) {
    const c = this.chess(this.baseIdOf(id));
    if (c && c.goldenId && this.chess(c.goldenId)) return c.goldenId;
    const alt = typeof id === 'string' ? id.replace(/_a$/, '_b') : null;
    return alt && this.chess(alt) ? alt : null;
  }

  isGolden(id) { const c = this.chess(id) || this.item(id); return !!(c && c.isGolden); }

  tierOf(id) {
    const c = this.chess(id) || this.item(id);
    return c && Number.isInteger(c.tier) ? c.tier : 1;
  }

  /**
   * 规则5: the 惊变阶段's own rules — `cards` offered, `rarityWeights` (普通 45 / 稀有 25 / 史诗 20 / 传说 10, rolled
   * FIRST, then a random card of that rarity), `rerolls` (how often one offered card may be redrawn) and `pool` (the
   * cards themselves; empty until the data supplies them, and an empty pool makes the phase fall through to the prep).
   * null for every mode that is not ZHAJING (and for a ZHAJING mode without the block).
   */
  jibian() {
    if (!this.zhajing) return null;
    const j = this.mode.jibian;
    if (!j || typeof j !== 'object') return null;
    const weights = [];
    const w = j.rarityWeights && typeof j.rarityWeights === 'object' ? j.rarityWeights : {};
    // 我方惊变五档（隐秘 hidden 是 2026-10-25 加的一档）：权重键与卡面 rarity 都可能是 'hidden'，这里必须放行，
    // 否则抽卡时又回落整池、卡面品质与卡不符。
    for (const r of ['normal', 'rare', 'epic', 'legend', 'hidden']) {
      const v = Math.max(0, numOr(w[r], 0));
      if (v > 0) weights.push([r, v]);
    }
    const pool = Array.isArray(j.pool) ? j.pool.filter((c) => c && typeof c === 'object') : [];
    const base = weights.length ? weights : [['normal', 35], ['rare', 30], ['epic', 20], ['legend', 10], ['hidden', 5]];
    return {
      cards: posIntOr(j.cards, 3),
      rerolls: Math.max(0, Math.trunc(numOr(j.rerolls, 1))),
      rarityWeights: base,
      /**
       * 隐藏规则: a player with NO active core bond draws a 「带核心盟约的传说惊变」 at `noCoreBondLegendWeight` %
       * (default 30) instead of the plain legend share. Only that class of card is affected; every other card keeps
       * the rarityWeights draw (choices.jibianDraftCards).
       */
      noCoreBondLegendWeight: Math.max(0, Math.min(100, Math.round(numOr(j.noCoreBondLegendWeight, 30)))),
      pool,
    };
  }

  /**
   * 炸惊模拟 规则14: the 敌方惊变 drawn automatically at the start of round 1 and 6 — ONE card for the whole room, a
   * match-long global enemy buff. `rarityWeights` are rolled first, then a card of that rarity; an empty pool skips the
   * reveal and the round starts as before. null ⇒ the mode has no 敌方惊变 (every other difficulty, and a ZHAJING mode
   * without the block).
   * @returns {{ round: number, rounds: number[], rarityWeights: Array<[string, number]>, pool: any[], flickerMs: number, resultMs: number } | null}
   */
  enemyJibian() {
    if (!this.zhajing) return null;
    const j = this.mode.enemyJibian;
    if (!j || typeof j !== 'object' || j.enabled === false) return null;
    const weights = [];
    const w = j.rarityWeights && typeof j.rarityWeights === 'object' ? j.rarityWeights : {};
    for (const r of ['normal', 'rare', 'epic', 'legend']) {
      const v = Math.max(0, numOr(w[r], 0));
      if (v > 0) weights.push([r, v]);
    }
    const pool = Array.isArray(j.pool) ? j.pool.filter((c) => c && typeof c === 'object') : [];
    // 「1.6回合抽取敌方惊变」= 第 1 与第 6 回合各出一次（`rounds`）；`round` 保留兼容只写单回合的旧配置。
    const round = Math.max(1, Math.trunc(numOr(j.round, 1)));
    const rounds = Array.isArray(j.rounds)
      ? [...new Set(j.rounds.map((n) => Math.trunc(numOr(n, 0))).filter((n) => n >= 1))].sort((a, b) => a - b)
      : [];
    // 隐秘惊变 (owner 2026-10-24): the extra draw before the Hidden Core — ONE guaranteed 「隐秘」 rarity card from
    // `hidden.pool` PLUS one ordinary pool card, at the prep of `gd.hiddenRound`. A cleaned view like the rest, so a data
    // addition has to be passed through here explicitly or the phase silently sees nothing.
    const hiddenRaw = j.hidden && typeof j.hidden === 'object' ? j.hidden : null;
    const hidden = hiddenRaw ? {
      enabled: hiddenRaw.enabled !== false,
      label: typeof hiddenRaw.label === 'string' && hiddenRaw.label ? hiddenRaw.label : '隐秘惊变', // i18n-ignore: data label
      pool: Array.isArray(hiddenRaw.pool) ? hiddenRaw.pool.filter((c) => c && typeof c === 'object') : [],
      flickerMs: Math.max(0, Math.trunc(numOr(hiddenRaw.flickerMs, numOr(j.flickerMs, 3000)))),
      resultMs: Math.max(0, Math.trunc(numOr(hiddenRaw.resultMs, numOr(j.resultMs, 3000)))),
    } : null;
    return {
      round,
      rounds: rounds.length ? rounds : [round],
      rarityWeights: weights.length ? weights : [['normal', 45], ['rare', 25], ['epic', 20], ['legend', 10]],
      pool,
      flickerMs: Math.max(0, Math.trunc(numOr(j.flickerMs, 3000))),
      resultMs: Math.max(0, Math.trunc(numOr(j.resultMs, 3000))),
      hidden,
    };
  }

  /**
   * 规则6: the equips the 企鹅物流的快递 phase offers — the items carrying a `giveBondId`, i.e. the ones that turn a
   * 变形同构体 wearer into a member of their bond (转职). Repeatable, so the draw is with replacement.
   * @returns {string[]}
   */
  expressPool() {
    const list = this.zhajing ? this.mode.expressPool : null;
    if (!Array.isArray(list)) return [];
    const groups = this.expressGroups();
    // 用户 2026-10-11：维多利亚战锤合并成一格 —— 组标记（"group:xxx"）本身没有 item 记录，要按组放行
    return list.filter((id) => typeof id === 'string' && (this.item(id) || Array.isArray(groups[id])));
  }

  /** 规则6: the 快递池's 「组合格」 — `{ "group:victoriaHammer": [五种战锤 id] }`; one of them is drawn after the slot. */
  expressGroups() {
    const g = this.zhajing ? this.mode.expressGroups : null;
    return g && typeof g === 'object' && !Array.isArray(g) ? g : {};
  }

  /** 规则6: how many equips the 快递 phase offers at once (default 6). */
  expressCards() { return posIntOr(this.zhajing ? this.mode.expressCards : null, 6); }

  /**
   * The record of the SAME operator in this mode's roster (`chess_zj_*` records, `baseId` pointing at themselves).
   *
   * `data/choices.json` pools are written with plain-modern ids (松果池 `pool_char_pinus`, 歌蕾蒂娅池
   * `pool_chess_glady`), and handing out a plain record inside 炸惊 gives a same-named piece whose `baseId` is
   * different — it can never merge into the elite of the zhajing card it sits next to ("三个灰毫放在一起没精锐").
   * Grant through this mapping instead (by charId + golden), which returns the id unchanged when it does not apply:
   * not zhajing, already a roster record, an unknown id, or no roster record for that character.
   * @param {string} id
   * @returns {string}
   */
  chessInRoster(id) {
    const rec = this.chess(id);
    if (!rec || !this.zhajing || rec.zhajing === true || !rec.charId) return id;
    if (!this._zjByChar) {
      const m = new Map();
      for (const [cid, c] of Object.entries(this._chess)) {
        if (!c || c.zhajing !== true || !c.charId) continue;
        m.set(`${c.charId}|${c.isGolden ? 1 : 0}`, cid);
      }
      this._zjByChar = m;
    }
    return this._zjByChar.get(`${rec.charId}|${rec.isGolden ? 1 : 0}`) || id;
  }

  /**
   * The bonds a strategy's mechanic is built around (DESIGN §21.26): bands.json `bondIds`, written at build time by
   * shared/bandBonds.js from the band's own text and blackboards (潘格尼尼 → 拉特兰, 克莱门莎 → 阿戈尔, 玛恩纳 → 卡西米尔 …) —
   * the field the strategy draft's 本局禁用 mark reads too. Known bond ids in data order; [] for an unknown band, one tied to
   * no bond (华法琳, 阿米娅 …) or data without the field. The bot never picks a strategy tied to a bond the mode switches
   * off (bot.js botPickBand).
   * @param {string} bandId
   * @returns {string[]}
   */
  bandBondIds(bandId) {
    if (this._bandBonds.has(bandId)) return this._bandBonds.get(bandId);
    const listed = this.band(bandId)?.bondIds;
    const set = new Set(Array.isArray(listed) ? listed : []);
    const out = Object.freeze(this.bondIds.filter((id) => set.has(id)));
    this._bandBonds.set(bandId, out);
    return out;
  }

  /**
   * Placeable (hand) tokens a chess sends to the hand when placed on the board: [{ tokenId, count }] — its manually
   * deployable summons (tokens.json `placeable`: 医疗探机, 诅咒娃娃, 海嗣, 狼群, 流形, 爬行号·防护单元; user playtest #6)
   * that the chess makes under `loadout` ({ skillIndex } from shared/protocol.js resolveLoadout; absent ⇒ its default
   * skill): the owner variant's `sources` (`bySkill[skillIndex]` for a non-default skill) name a talent or a skill —
   * 赫默 / 巫恋 on S1 make no drone / doll. `count` = the summon's deploy limit (PRTS 卫戍协议/帮助 "根据召唤物部署数量
   * 上限（非初始持有量），发送等量召唤物至手牌区": 凯瑟琳 2 of her 3 devices).
   */
  placeableTokens(chessId, loadout = null) {
    const c = this.chess(chessId);
    if (!c || !Array.isArray(c.tokens)) return [];
    const out = [];
    for (const tid of c.tokens) {
      const t = this.token(tid);
      if (!t || t.kind !== 'summon' || t.placeable !== true) continue;
      const vs = t.variants && typeof t.variants === 'object' ? t.variants : {};
      const v = vs[chessId] ?? vs[String(chessId).replace(/_b$/, '_a')] ?? null;
      if (v) {
        const alt = loadout && Number.isInteger(loadout.skillIndex) && v.bySkill ? v.bySkill[loadout.skillIndex] : null;
        const src = Array.isArray(alt?.sources) ? alt.sources : Array.isArray(v.sources) ? v.sources : [];
        if (!src.includes('talent') && !src.includes('skill')) continue;
      }
      const count = posIntOr(v?.stats?.deployLimit, posIntOr(t.deployLimit, 1));
      out.push({ tokenId: tid, count: Math.min(count, 9) });
    }
    return out;
  }
}
