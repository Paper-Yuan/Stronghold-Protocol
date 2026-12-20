import { DUEL_RULES } from '../../../shared/duel-rules.js';
import { matchesLock } from './branches.js';

// Never compare two missing uids. Zone indices are in server order, even in a reversed drawer.
export function activationSource(ef, uid) {
  if (ef.zone === 'grave' || ef.zone === 'exile') {
    return Number.isInteger(ef.zoneIdx) && ef.zoneIdx >= 0 && ef.zoneIdx <= 500
      ? { zone: ef.zone, zoneIdx: ef.zoneIdx } : null;
  }
  return ef.zone == null && ef.zoneIdx == null && Number.isInteger(uid) ? { uid } : null;
}

export function sameSource(ef, piece) {
  if (!ef || !piece) return false;
  if (piece.zone || ef.zone) return !!piece.zone && piece.zone === ef.zone && piece.zoneIdx === ef.zoneIdx
    && !!activationSource(ef);
  return Number.isInteger(piece.uid) && piece.uid === ef.uid;
}

export function zonePiece(priv, zone, zoneIdx) {
  const row = priv?.duel?.[zone]?.entries?.[zoneIdx];
  if (!row || !activationSource({ zone, zoneIdx })) return null;
  const { id, kind, round, reason, revived } = row;
  return { id, kind, round, reason, revived, zone, zoneIdx };
}

export function zoneCurrent(priv, piece) {
  const now = zonePiece(priv, piece.zone, piece.zoneIdx);
  return !!now && now.id === piece.id && now.kind === piece.kind && now.round === piece.round
    && now.reason === piece.reason && now.revived === piece.revived;
}

export function liveEffect(priv, piece, ef) {
  if (!piece || (piece.zone && (!zoneCurrent(priv, piece) || piece.revived))) return null;
  return priv?.duel?.effects?.find((e) => e.id === ef.id && sameSource(e, piece) && e.usable) || null;
}

export function zoneTargets(priv, pool, aim) {
  const { ef, piece } = aim;
  const { op } = ef;
  const duel = priv.duel;
  const freeze = op.kind === 'freezeSelected';
  const zone = freeze || op.from === 'exile' ? 'exile' : 'grave';
  const rows = [...(duel[zone]?.entries || [])];
  // 冰甲②先除外自身，服务器按支付后的普通除外区下标冻结。
  if (freeze && ef.cost?.banishSelf && piece.zone === 'grave') rows.push({ ...piece, projected: true });
  return rows.flatMap((entry, idx) => {
    if (idx > 500 || entry.revived || (piece.zone === zone && piece.zoneIdx === idx)) return [];
    const chess = entry.kind === 'chess';
    const rec = chess ? pool?.chess?.[entry.id] : pool?.items?.[entry.id];
    const bonds = rec?.bonds || [];
    if (op.field && !bonds.includes(op.field)) return [];
    if (op.cardType && op.cardType !== (chess ? 'chess' : rec?.itemType)) return [];
    if (op.maxTier && (rec?.tier ?? entry.tier) > op.maxTier) return [];
    if (op.excludeSameName && entry.id === piece.id) return [];
    if (['revive', 'attachMaterial'].includes(op.kind) && !chess) return [];
    if (op.kind === 'revive') {
      const card = { bonds, tier: rec?.tier ?? entry.tier, source: 'grave' };
      if (duel.duelLocks?.some((lock) => !matchesLock(card, lock))
        || (ef.lock?.scope === 'fullRound' && !matchesLock(card, ef.lock))) return [];
    }
    return [{ ...entry, zone, idx, bonds }];
  });
}

export function boardTargetsForZone(priv, pool, aim) {
  const op = aim.ef.op;
  const field = op.kind === 'attachMaterial' ? op.hostField : op.field;
  return priv.board.filter((p) => {
    if (p.kind !== 'chess' || aim.sacrificeUids.includes(p.uid)) return false;
    const rec = pool?.chess?.[p.id];
    if (field && !rec?.bonds?.includes(field)) return false;
    if (op.fields?.length && !op.fields.some((f) => rec?.bonds?.includes(f))) return false;
    if (op.nativeAlchemist && !['char_4232_hbound', 'char_1039_thorn2'].includes(rec?.charId)) return false;
    if (op.kind !== 'attachMaterial') return true;
    const host = priv.duel.materials?.find((m) => m.hostUid === p.uid);
    return (host?.cards.length || 0) < DUEL_RULES.materialCap
      && (priv.duel.materialAdds || 0) < DUEL_RULES.materialTurnAddCap;
  });
}
