// server/match/player/placement.js — PlayerState methods: g.move — placement legality on the deploy field (board.js),
// the summon ranges of 狼群 / 流形 (ownerRange) and the summons an owner's move or re-orientation leaves illegal,
// operator / summon moves onto the board, back to the hand, between hand and temp, swaps and re-orientation in place.
// Installed on PlayerState.prototype by server/match/PlayerState.js (a method container: never instantiated; `this` is
// the player state).

import { hasTraitFor } from '../operatorTraits.js';
import { ERR } from '../../../shared/constants.js';
import { msg, dn } from '../../../shared/i18n.js';
import { tileKey, parseKey, inField, canPlace, placeClass, freeSlot, pieceDir, parseDir, ownerRangeKeys } from '../board.js';
import { attackRangeGrid, loadoutRecord, resolveRecordLoadout } from '../../../shared/loadoutRecord.js';
import { summonPlacementGrid } from '../../../shared/summonPlacement.js';
import { isDuelRoom } from '../../../shared/duelxMode.js';
import { OK, fail, TEMP_SIZE } from './common.js';

/**
 * 伟大封印 (great_seal) 只认结城理: the chess-id prefix sim/content/jibian.js matches on to fire the 处决 and to paint
 * the ban mark (`cid.startsWith('chess_zj_60_5')`, 结城理's own `chess_zj_60_5_a` / `_b`). Kept as one constant so the
 * prep-side gate below can never start refusing another operator.
 */
const GREAT_SEAL_CHESS = 'chess_zj_60_5';

/**
 * 炸惊模拟 卫戍「部署后不占用可部署位置」: does `piece`'s chess carry a 特质 whose `bb.no_deploy_slot > 0`? Drives both
 * the "is the board full for this piece" test (deployBoard) and what `PlayerState.deployCount` counts (basics.js) — a piece
 * with this 特质 neither stops at the cap nor takes a slot from anyone else. Gated on `gd.zhajing` — the 特质 belongs to the
 * 炸惊 roster, so an official mode never relaxes its cap.
 * @param {import('../gamedata.js').GameData} gd
 * @param {{ kind: string, id: string } | null} piece
 * @returns {boolean}
 */
export function noDeploySlot(gd, piece) {
  if (!gd || !gd.zhajing || !piece || piece.kind !== 'chess') return false;
  const rec = gd.chess(piece.id);
  if (!rec || !Array.isArray(rec.garrisonIds)) return false;
  for (const gid of rec.garrisonIds) {
    const g = gd.garrison(gid);
    if (g && g.bb && Number(g.bb.no_deploy_slot) > 0) return true;
  }
  return false;
}

export class PlayerPlacement {
  /**
   * g.move {uid, to, dir?}. Pieces: chess / token between board, hand and temp; items only within the hand. `dir`
   * (UP|RIGHT|DOWN|LEFT, absent ⇒ RIGHT; `to.dir` is read when the top-level one is absent) is the facing of a piece
   * moved onto the board — onto its own tile it re-orients the piece in place.
   */
  move(uid, to, dir) {
    const g = this._gate(); if (g) return g;
    const loc = this.find(uid);
    if (!loc || loc.area === 'equipped') return fail(ERR.BAD_TARGET);
    if (!to || typeof to !== 'object') return fail(ERR.BAD_TARGET);
    const piece = loc.piece;
    if (to.area === 'board') {
      if (piece.kind === 'item') return fail(ERR.BAD_TARGET, 'items are equipped, not placed');
      const d = parseDir(dir !== undefined ? dir : to.dir);
      if (!d) return fail(ERR.BAD_TARGET, 'bad dir');
      return piece.kind === 'token' ? this._moveTokenToBoard(loc, to.row, to.col, d) : this._moveChessToBoard(loc, to.row, to.col, d);
    }
    if (to.area === 'hand') {
      if (this.equipHand && piece.kind === 'item') return fail(ERR.BAD_TILE);
      if (!Number.isInteger(to.idx) || to.idx < 0 || to.idx >= this.hand.length) return fail(ERR.BAD_TARGET);
      return this._moveToHand(loc, to.idx);
    }
    if (this.equipHand && to.area === 'temp') {
      if (piece.kind !== 'item') return fail(ERR.BAD_TILE);
      if (!Number.isInteger(to.idx) || to.idx < 0 || to.idx >= TEMP_SIZE) return fail(ERR.BAD_TARGET);
      const occ = this.temp[to.idx];
      if (occ === piece) return OK;
      const due = occ && this.tempDue(piece);
      this._detach(loc);
      this._putTemp(to.idx, piece);
      if (occ) {
        this._putTemp(loc.idx, occ);
        if (loc.idx >= TEMP_SIZE) this._tempDue.set(occ.uid, due);
      }
      this.recompute();
      return OK;
    }
    return fail(ERR.BAD_TARGET);
  }

  _placementOf(piece) {
    const rec = piece.kind === 'token' ? this.gd.token(piece.id) : this.gd.chess(piece.id);
    // a melee chess whose trait reads 「可以放置于远程位」 may use a 高台, whatever its module (shared/highGround.js); a
    // stand-in is placed by its own record (placeClass)
    return placeClass(this, rec);
  }

  /**
   * 炸惊模拟 惊变「伟大封印」(great_seal) — the 整备期 half of 「你的结城理本回合无法再部署（仅限一次）」
   * (data/jibianBonds.json). The battle side already runs the 处决 (sim/content/jibian.js: 结城理 dying while holding
   * 三月五日 + 总攻击 kills the field's highest-HP enemy) and jibian.js writes the ban behind it —
   * `ps.mem.greatSealBanRound` / `ps.input.greatSealBanRound`, then `piece.greatSealBanRound` on each `chess_zj_60_5*`
   * piece of the player's `ps.board` / `ps.hand` (a BATTLE player carries `units` / `input`, never those two, so that
   * piece loop is a no-op today: only the two player-level shapes are actually written) — while
   * sim/content/jibianBonds.js pushes the dying copy's own respawn out of reach (`u.respawnAt = Infinity`). What was
   * missing is the reader that turns that mark into a refusal here, in the prep.
   *
   * ⚠ The sim's writes never reach this PlayerState today. `battle.players[i].input` IS the PlayerBattleInput this side
   * built (sim/battle/players.js `input: p`) and `PlayerState.battleInput()` returns a brand-new object on every call
   * (player/round.js), which the match keeps only in a local (match/combat.js `_normalOpts`), so a `ps.mem` / `ps.input`
   * written during a battle is stored nowhere on the match side. The one back-flow for battle flags is
   * Match._collectSimErrors (match/combat.js, `battle.duelTrapFires` / `battle.duelImmortalSpent`); `battle.__greatSealBan`
   * is not read there yet. So this helper reads the two shapes a bridge would stamp on THIS side:
   *   · `piece.greatSealBanRound` — the piece-level mark jibian.js paints on a `chess_zj_60_5*` piece;
   *   · `ps.mem.greatSealBanRound` — the player-level mark it writes as `ps.mem` (a match PlayerState has no `mem` bag
   *     yet, hence the defensive guard; it costs nothing until the bridge lands).
   * Either source only refuses a 结城理 (`chess_zj_60_5*`, GREAT_SEAL_CHESS — the same prefix jibian.js matches): a
   * player-level mark is no blanket ban on the rest of the bench.
   * Until that bridge exists NOTHING on this side sets either key, so every official / 炸惊 match reads exactly what it
   * read before: two property lookups that never match, and no rule fires.
   *
   * A mark only ever equals ONE round, so the next prep restores the deploy by itself (no cleanup code).
   * [ASSUMED] 「再部署」 = putting the piece onto the board from OFF it (hand / 临时整备区) — the smallest reading of the
   * card's 「本回合无法再部署」. A board → board move of a 结城理 that already stands there is not refused: that is not a
   * deployment again this prep.
   * @param {any} piece
   * @returns {boolean}
   */
  _greatSealBanned(piece) {
    // 只有结城理: a player-level mark must never become a blanket ban on every chess this player owns.
    if (!piece || piece.kind !== 'chess') return false;
    if (!String(piece.id || '').startsWith(GREAT_SEAL_CHESS)) return false;
    const round = this.m && this.m.round;
    if (!Number.isInteger(round)) return false;
    const own = piece.greatSealBanRound;
    if (own != null && Number(own) === round) return true;
    const mem = this.mem;
    return !!mem && mem.greatSealBanRound != null && Number(mem.greatSealBanRound) === round;
  }

  /**
   * Where piece may stand on (r, c): the deploy map of its position class (board.js canPlace) and, for a summon whose
   * text reads "只能部署在召唤者攻击范围内" (tokens.json `ownerRange`: 伺夜's 狼群, 缪尔赛思's 流形, Mon3tr's 重构体), a tile of
   * its owner's attack range (summonRange); for one marked `ownerRangeOutside` (凯尔希·思衡托's 战术锚点), a tile outside it
   * (summonExcluded). Jessica's shield instead uses the fixed four-adjacent-tile grid (shared/summonPlacement.js).
   * `owner` = the owner's position after the move being checked ({ key, piece, dir }: a summon swapped
   * with its own owner).
   */
  _legal(piece, r, c, owner = null) {
    if (isDuelRoom(this.m) && (this.round?.support?.away?.has(tileKey(r, c)) || this.round?.support?.notes.some((t) => t.row === r && t.col === c) || (this.round?.support?.chorusTile?.row === r && this.round.support.chorusTile.col === c))) return false;
    if (!canPlace(this.deployMap(), this._placementOf(piece), r, c)) return false;
    // “模拟宝藏” (enemy_9038_achest): 并使所在格无法部署, while the mark still stands.
    const round = this.m.round;
    for (const m of this.commandMarks || []) {
      if (m && m.enemyId === 'enemy_9038_achest' && m.row === r && m.col === c && (m.persistent || m.round === round)) return false;
    }
    const k = tileKey(r, c);
    const range = this.summonRange(piece, owner);
    if (range && !range.has(k)) return false;
    const out = this.summonExcluded(piece, owner);
    return !out || !out.has(k);
  }

  /**
   * The 'r,c' keys of the attack range of a range-bound summon's owner (player report #9 after 0.1.0: 伺夜's tactical
   * point could be placed anywhere; PRTS 狼群 特性 "只能部署在召唤者攻击范围内"): the owner's loadout-resolved range grid
   * (shared/loadoutRecord.js attackRangeGrid — what the deploy wheel previews) rotated by its facing around its board
   * tile (board.js ownerRangeKeys). Jessica's shield uses its four-adjacent-tile placement grid, independent of her
   * facing, skill or module. Null when the piece is not range-bound or its owner is not on the board (the other
   * rules refuse such a placement).
   * @param {any} piece
   * @param {{ key: string, piece: any, dir: string } | null} [owner] the owner's position to use instead of its current one
   * @returns {Set<string> | null}
   */
  summonRange(piece, owner = null) {
    if (!piece || piece.kind !== 'token') return null;
    const grid = summonPlacementGrid(piece.id);
    if (!grid && this.gd.token(piece.id)?.ownerRange !== true) return null;
    return this._ownerRangeOf(piece, owner, grid);
  }

  /**
   * The 'r,c' keys an outside-bound summon may NOT stand on — its owner's attack range (tokens `ownerRangeOutside`: PRTS
   * 战术锚点 "仅可以部署在凯尔希·思衡托攻击范围外的远程位"; 0.2.0 WE2) — or null (not outside-bound, or the owner is off the
   * board). Same range as summonRange.
   * @param {any} piece
   * @param {{ key: string, piece: any, dir: string } | null} [owner]
   * @returns {Set<string> | null}
   */
  summonExcluded(piece, owner = null) {
    if (!piece || piece.kind !== 'token' || this.gd.token(piece.id)?.ownerRangeOutside !== true) return null;
    return this._ownerRangeOf(piece, owner);
  }

  /** The owner's attack or fixed placement range of a summon, or null when its owner is off the board. */
  _ownerRangeOf(piece, owner = null, placementGrid = null) {
    let at = owner;
    if (!at) for (const [key, p] of this.board) if (p.uid === piece.ownerUid && p.kind === 'chess') { at = { key, piece: p, dir: pieceDir(p) }; break; }
    const chess = at && this.gd.chess(at.piece.id);
    if (!chess) return null;
    const rec = this.fieldRecord(chess); // 0.2.0 补位: a stand-in's own range (its backup selection)
    const grid = placementGrid || attackRangeGrid(loadoutRecord(rec, resolveRecordLoadout(rec, this.loadoutFor(chess)))) || rec.rangeGrid;
    const [r, c] = parseKey(at.key);
    return ownerRangeKeys(grid, r, c, at.dir);
  }

  /**
   * Summons whose final tile is illegal go back onto their stack — outside the owner's placement range, or on a tile
   * the summon cannot stand on (the deploy check: position class, water, a blocked tile, a chest mark). A summon still
   * on a legal tile stays, preserving its facing and identity (2026-11-12 original-game recording,
   * docs/research/summon-pr-20261117.md; GitHub #984 is the tile-class case, a melee summon swapped onto a ranged tile).
   * [QoL] Shared placement adopts this newer-client behavior across seasons; historical clients were not re-tested.
   * Check after both pieces of a swap reach their final tiles.
   * A range or exclusion miss keeps that toast even when the tile class is also wrong. [ASSUMED] A tile the summon
   * cannot stand on, with the range still satisfied, uses the tile toast below; the wording is this project's, not an
   * official string. The swap itself stays allowed (the same path as an own summon left out of range).
   * A passive lift (`allowTemp`) with no stack
   * joins the expandable temp queue, including past the five visible slots (PRTS 卫戍协议/帮助 §手牌区); it does not
   * wait until the next round. The player's own in-place re-orientation still refuses with `HAND_FULL` when a lifted
   * summon would need a free null slot (`_roomForOutOfRange`). A summon stack that does sit in temp when its prep
   * deadline arrives is still removed and comes back at the next round start (startRound → grantTokensFor,
   * "干员所属召唤物会于下一回合返还"). Returns the number taken off the board; a toast names them.
   */
  _liftOutOfRange() {
    const back = [], gone = [], backOut = [], goneOut = [], backAdjacent = [], goneAdjacent = [];
    const backTile = [], goneTile = [];
    for (const [k, p] of [...this.board]) {
      if (p.kind !== 'token') continue;
      const [r, c] = parseKey(k);
      if (this._legal(p, r, c)) continue;
      const range = this.summonRange(p);
      const out = this.summonExcluded(p);
      const inside = !!(out && out.has(k));
      const rangeBad = inside || !!(range && !range.has(k));
      this.board.delete(k);
      const ok = this._returnToken(p, null, { allowTemp: true });
      let returned;
      if (!rangeBad) returned = ok ? backTile : goneTile;
      else if (inside) returned = ok ? backOut : goneOut;
      else if (summonPlacementGrid(p.id)) returned = ok ? backAdjacent : goneAdjacent;
      else returned = ok ? back : gone;
      returned.push(this.gd.token(p.id)?.name || p.id);
    }
    if (back.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者攻击范围内，已退回整备区', { names: back.map(dn) }));
    if (gone.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者攻击范围内，整备区已满，下回合返还', { names: gone.map(dn) }));
    // an outside-bound summon (战术锚点) its owner's new range now covers
    if (backOut.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者攻击范围外，已退回整备区', { names: backOut.map(dn) }));
    if (goneOut.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者攻击范围外，整备区已满，下回合返还', { names: goneOut.map(dn) }));
    if (backAdjacent.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者相邻四格，已退回整备区', { names: backAdjacent.map(dn) }));
    if (goneAdjacent.length) this.m.toast(this, 'warn', msg('{names}只能部署在召唤者相邻四格，整备区已满，下回合返还', { names: goneAdjacent.map(dn) }));
    if (backTile.length) this.m.toast(this, 'warn', msg('{names}不能部署在该地块，已退回整备区', { names: backTile.map(dn) }));
    if (goneTile.length) this.m.toast(this, 'warn', msg('{names}不能部署在该地块，整备区已满，下回合返还', { names: goneTile.map(dn) }));
    return back.length + gone.length + backOut.length + goneOut.length + backAdjacent.length + goneAdjacent.length
      + backTile.length + goneTile.length;
  }

  /**
   * Whether every range-bound summon of `owner` that the range from (ownerKey, dir) leaves out can go back onto its
   * stack or into a free hand / temp slot (_reorient refuses otherwise: the player's own re-orientation never costs a
   * summon, like withdrawing one into a full hand gives HAND_FULL).
   * Tile class is not re-checked here: an in-place turn does not move the summon, and a summon already on a tile it
   * cannot stand on was lifted by _liftOutOfRange on the recompute that left it there.
   */
  _roomForOutOfRange(owner, ownerKey, dir) {
    const at = { key: ownerKey, piece: owner, dir };
    const stacks = [...this.hand, ...this.temp].filter((p) => p && p.kind === 'token' && p.ownerUid === owner.uid);
    const needSlot = new Set();
    for (const [k, p] of this.board) {
      if (p.kind !== 'token' || p.ownerUid !== owner.uid || stacks.some((s) => s.id === p.id)) continue;
      const range = this.summonRange(p, at);
      const out = this.summonExcluded(p, at);
      if ((range && !range.has(k)) || (out && out.has(k))) needSlot.add(p.id);
    }
    return needSlot.size <= (this.equipHand ? this.hand : [...this.hand, ...this.temp]).filter((p) => p == null).length;
  }

  _moveChessToBoard(loc, r, c, dir = 'RIGHT', { countSummon = true } = {}) {
    const piece = loc.piece;
    // 炸惊模拟 惊变「伟大封印」: 本整备期不能再部署结城理 (_greatSealBanned). Before every other check, so the refusal names
    // the ban (the generic BAD_TILE below would say 「无法部署在该位置」) and so a refusal writes nothing at all.
    if (loc.area !== 'board' && this._greatSealBanned(piece)) return fail(ERR.BAD_TILE, '伟大封印：本整备期不能再部署结城理');
    if (!inField(r, c) || !this._legal(piece, r, c)) return fail(ERR.BAD_TILE);
    const key = tileKey(r, c);
    const occ = this.board.get(key) || null;
    if (occ === piece) return this._reorient(piece, dir);
    if (loc.area === 'board') {
      // board → board: move or swap (the occupant must be legal on the source tile and keeps its own facing); an
      // own summon may swap onto a tile it cannot stand on (outside the owner's final range, or the wrong tile
      // class): recompute returns it to its stack. All other summons stay unless the final layout leaves them illegal.
      if (occ) {
        const [sr, sc] = parseKey(loc.key);
        const ownSummon = occ.kind === 'token' && occ.ownerUid === piece.uid;
        if (!ownSummon && !this._legal(occ, sr, sc)) return fail(ERR.BAD_TILE);
        this.board.set(loc.key, occ);
      } else {
        this.board.delete(loc.key);
      }
      if (isDuelRoom(this.m)) {
        this.round.support.moved.add(piece.uid);
        if (occ) this.round.support.moved.add(occ.uid);
      }
      piece.dir = dir;
      this.board.set(key, piece);
      this.recompute();
      return OK;
    }
    // 决斗模拟 M1c（M1-PLAN §3 / GDD §3.2）: two gates that only a duel room takes, both before any state moves so a
    // refusal writes nothing (失败不记账 E5) —
    //   ① 禁止把手牌拖到已有干员格把对方换回整备区（那等于绕过「禁主动撤退」，A14）；召唤物占位仍按原逻辑退回堆叠。
    //   ② 通常召唤额度：R1 起每回合 1 次（`PlayerDuel.normalSummonLimit` → shared/duel-rules.js），用满即 RATE。
    // 官方房 (isDuelRoom 恒 false) 不进这一支，逐字节不变。
    // 冻结免召（谢拉格跨回合冻结）：被解冻的那张干员本次落场不计通常召唤额度，标记用后即销毁
    const freeDeploy = isDuelRoom(this.m) && piece.duelFreeDeploy === true;
    if (isDuelRoom(this.m)) {
      if (occ && occ.kind === 'chess') return fail(ERR.BAD_TILE, '决斗模拟禁止换下场上干员');
      if (countSummon && !freeDeploy) {
        const used = Number.isInteger(this.round && this.round.summons) ? this.round.summons : 0;
        if (used >= this.normalSummonLimit(this.m.round)) {
          const permit = this.round.extraNormalPermit;
          if (!permit?.remaining) return fail(ERR.RATE, '本回合通常召唤次数已用完');
          if ((permit.maxTier != null && this.gd.tierOf(piece.id) > permit.maxTier)
            || (permit.allowedFields && !permit.allowedFields.some((f) => this._duelBondsOf(piece).includes(f)))) {
            return fail(ERR.BAD_TARGET, '不符合追加通常召唤条件');
          }
        }
      } else if (this.round.noSpecialUids?.has(piece.uid) || !this.duelSpecialAllowed(piece.id, 'hand')) return fail(ERR.BAD_TARGET, '特殊召唤受限');
    }
    // hand/temp → board: a chess swap reuses the source slot, even with a full bench (round53).
    // 炸惊模拟 卫戍「部署后不占用可部署位置」(bb.no_deploy_slot, 虎狼丸 garrison_zj_60_2_c): such a piece does not count
    // against deployCap (basics.js deployCount), so BOTH paths must check the PROJECTED count — a replacement is not free
    // when the piece leaving the board is one that does not count: 「虎狼丸 → 普通干员」 is a net +1 and, unchecked, the
    // player could repeat the swap until the whole field stands full (player report 2026-10-17). Only the placed piece
    // itself may be exempt from the cap; the helper is gated on `gd.zhajing`, so an official mode keeps the strict check.
    {
      const occCounted = !!occ && occ.kind === 'chess' && !noDeploySlot(this.gd, occ);
      const projected = this.deployCount - (occCounted ? 1 : 0);
      if (projected >= this.deployCap && !noDeploySlot(this.gd, piece)) return fail(ERR.BOARD_FULL);
    }
    this._detach(loc);
    // 决斗模拟 M1c: only a summon that actually lands is counted (all the checks above the detach passed: 场地合法 /
    // deployCap 投影 / 召唤额度)。效果铺场走 `countSummon: false`，不消耗通常召唤次数。
    if (isDuelRoom(this.m)) {
      if (!countSummon || freeDeploy) this.recordDuelSpecial(piece.id, 'hand');
      else {
        if (this.round.summons >= this.normalSummonLimit(this.m.round)) this.round.extraNormalPermit.remaining = 0;
        this.round.summons += 1;
        for (const field of this._duelBondsOf(piece)) this.round.normalSummonFieldsThisRound.add(field);
      }
    }
    if (freeDeploy) delete piece.duelFreeDeploy;
    if (occ) {
      this.board.delete(key);
      if (occ.kind === 'chess') {
        this.removeTokensOf(occ.uid);
        this._putBack(loc, occ);
      } else {
        this._returnToken(occ, loc);
      }
    }
    piece.dir = dir;
    this.board.set(key, piece);
    this.grantTokensFor(piece);
    this.recompute();
    if (hasTraitFor(this.gd, this.gd.chess(piece.id)?.charId)) this.m.dispatch(this, 'onTraitDeploy', { piece });
    if (isDuelRoom(this.m) && piece.kind === 'chess') {
      this.triggerDuelEffects(countSummon && !freeDeploy ? 'onNormalSummon' : 'onSpecialSummon', { piece });
    }
    return OK;
  }

  /**
   * In-place re-orientation (g.move onto the piece's own tile with a new direction). An owner's range-bound summons the
   * new range leaves out go back onto their stack (recompute → _liftOutOfRange); HAND_FULL (nothing changes) when one
   * of them would have nowhere to go.
   */
  _reorient(piece, dir) {
    if (pieceDir(piece) === dir) return OK;
    if (piece.kind === 'chess') {
      const loc = this.find(piece.uid);
      if (loc && loc.area === 'board' && !this._roomForOutOfRange(piece, loc.key, dir)) return fail(ERR.HAND_FULL);
    }
    piece.dir = dir;
    this.recompute();
    return OK;
  }

  /** Put a piece into the container slot described by `loc` (hand/temp idx), or anywhere free. */
  _putBack(loc, piece) {
    if (this.equipHand) return !!this.stow(piece, { preferIdx: loc.area === 'hand' ? loc.idx : null });
    if (loc.area === 'hand' && this.hand[loc.idx] == null) { this.hand[loc.idx] = piece; return true; }
    if (loc.area === 'temp' && this.temp[loc.idx] == null) { this._putTemp(loc.idx, piece); return true; }
    return !!this.stow(piece, { allowTemp: true });
  }

  /**
   * A board token goes back to the hand: merge into its owner's stack, else occupy a free slot. `allowTemp: false`
   * (the player's own withdrawal): a summon stack is a card, so with a full hand and no stack to join it is refused
   * like any other card (research 01 A1) instead of overflowing into temp.
   */
  _returnToken(tok, preferLoc = null, { allowTemp = true } = {}) {
    const stack = [...this.hand, ...this.temp].find((p) => p && p.kind === 'token' && p.ownerUid === tok.ownerUid && p.id === tok.id);
    if (stack) { stack.count = (stack.count || 1) + (tok.count || 1); return true; }
    tok.count = tok.count || 1;
    if (preferLoc && preferLoc.area === 'hand' && this.hand[preferLoc.idx] == null) { this.hand[preferLoc.idx] = tok; return true; }
    return !!this.stow(tok, { allowTemp });
  }

  _moveTokenToBoard(loc, r, c, dir = 'RIGHT') {
    const piece = loc.piece;
    if (!inField(r, c)) return fail(ERR.BAD_TILE);
    const key = tileKey(r, c);
    const occ = this.board.get(key) || null;
    // a summon dragged onto its own owner swaps with it: a range-bound one must be inside the owner's range from the
    // tile the owner takes (the summon's, with the owner's facing)
    const ownerAfter = loc.area === 'board' && occ && occ !== piece && occ.uid === piece.ownerUid ? { key: loc.key, piece: occ, dir: pieceDir(occ) } : null;
    if (!this._legal(piece, r, c, ownerAfter)) return fail(ERR.BAD_TILE);
    if (occ === piece) return this._reorient(piece, dir);
    if (loc.area === 'board') {
      // board → board: move or swap. Reconcile the displaced operator's summons against its final tile, preserving
      // those still legal; the dragged summon has already been checked against its owner's final position above.
      if (occ) {
        const [sr, sc] = parseKey(loc.key);
        if (!this._legal(occ, sr, sc)) return fail(ERR.BAD_TILE);
        this.board.set(loc.key, occ);
      } else {
        this.board.delete(loc.key);
      }
      piece.dir = dir;
      this.board.set(key, piece);
      this.recompute();
      return OK;
    }
    if (occ) return fail(ERR.BAD_TILE, 'occupied');
    // owner must be on the board for its summons to be deployable
    const owner = [...this.board.values()].find((p) => p.uid === piece.ownerUid);
    if (!owner) return fail(ERR.BAD_TARGET, 'owner not deployed');
    if ((piece.count || 1) > 1) {
      piece.count -= 1;
      const one = this.newPiece('token', piece.id, { count: 1, ownerUid: piece.ownerUid, dir });
      this.board.set(key, one);
    } else {
      this._detach(loc);
      piece.count = 1;
      piece.dir = dir;
      this.board.set(key, piece);
    }
    this.recompute();
    return OK;
  }

  _moveToHand(loc, idx) {
    const piece = loc.piece;
    const occ = this.hand[idx];
    if (occ === piece) return OK;
    if (piece.kind === 'token') {
      if (loc.area !== 'board') {
        // hand/temp token stack: plain slot move / swap inside the containers
        return this._swapContainers(loc, idx);
      }
      this.board.delete(loc.key);
      if (!this._returnToken(piece, occ == null ? { area: 'hand', idx } : null, { allowTemp: false })) {
        this.board.set(loc.key, piece);
        return fail(ERR.HAND_FULL);
      }
      this.recompute();
      return OK;
    }
    if (loc.area === 'board') {
      // 决斗模拟 M1c（M1-PLAN §3 / GDD §3.1）: 禁主动撤退 —— 场上干员不能整备区拖回手牌。召唤物已在上面单独处理
      // （退回堆叠仍允许），所以这一支只拦干员。官方房不进这一支，撤退路径逐字节不变。
      if (isDuelRoom(this.m)) return fail(ERR.BAD_TARGET, '决斗模拟禁止主动撤下干员');
      // withdraw (撤退): to an empty slot, or swap with a chess occupant (which takes the board tile). The piece's own
      // summon stacks leave the hand with it, so a slot holding one counts as free (a full hand nets zero cards)
      const ownStack = (p) => !!p && p.kind === 'token' && p.ownerUid === piece.uid;
      if (occ == null || ownStack(occ)) {
        this.board.delete(loc.key);
        this.removeTokensOf(piece.uid);
        this.hand[idx] = piece;
      } else if (occ.kind === 'chess') {
        // 炸惊模拟: 把场上的干员拖到整备区、和里面的干员换人 —— 净额不一定为 0。被换下场的虎狼丸不占位
        // (no_deploy_slot)、换上来的普通干员占位，于是每换一次就多占一个名额；配合「虎狼丸不占位可以直接再放上场」，
        // 反复循环就能把整块场地铺满。与上面 hand/temp→board 的替换对称地按 projected 查一次：
        //   projected = 当前占位人数 − 下场者是否计数 + 上场者是否计数。
        // 炸惊模拟 惊变「伟大封印」: the bench-side 结城理 entering the board is the same 再部署 — without this check one
        // drag (场上干员 → 结城理所在的整备区格) would walk straight around the gate in _moveChessToBoard.
        if (this._greatSealBanned(occ)) return fail(ERR.BAD_TILE, '伟大封印：本整备期不能再部署结城理');
        const projected = this.deployCount - (noDeploySlot(this.gd, piece) ? 0 : 1) + (noDeploySlot(this.gd, occ) ? 0 : 1);
        if (projected > this.deployCap) return fail(ERR.BOARD_FULL);
        const [sr, sc] = parseKey(loc.key);
        if (!this._legal(occ, sr, sc)) return fail(ERR.BAD_TILE);
        // the bench card takes the withdrawn piece's tile with that tile's facing
        occ.dir = pieceDir(piece);
        this.board.set(loc.key, occ);
        this.hand[idx] = piece;
        this.removeTokensOf(piece.uid);
        this.grantTokensFor(occ);
      } else {
        let j = freeSlot(this.hand);
        if (j < 0) j = this.hand.findIndex(ownStack);
        if (j < 0) return fail(ERR.HAND_FULL);
        this.board.delete(loc.key);
        this.removeTokensOf(piece.uid);
        this.hand[j] = piece;
      }
      this.recompute();
      return OK;
    }
    return this._swapContainers(loc, idx);
  }

  /** hand/temp → hand slot: move into an empty slot or swap with the occupant. */
  _swapContainers(loc, idx) {
    const piece = loc.piece;
    const occ = this.hand[idx];
    this._detach(loc);
    this.hand[idx] = piece;
    if (occ) {
      if (loc.area === 'hand') this.hand[loc.idx] = occ;
      else this._putTemp(loc.idx, occ);
    }
    this.recompute();
    return OK;
  }
}
