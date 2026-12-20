import { matchesLock } from './branches.js';

export function deckOp(ef) {
  const op = ef?.op;
  // Only the first operation can use the pre-activation preview without guessing.
  if (op?.kind === 'sequence' && op.steps[0]?.kind === 'reorderTop') return op.steps[0];
  return ['excavate', 'reorderTop', 'sendDeckToGrave'].includes(op?.kind) ? op : null;
}

export function deckPlan(ef, priv, pool, tiles) {
  const op = deckOp(ef);
  const duel = priv?.duel;
  if (!op || !duel || !pool || !ef.usable || priv.funds < ef.cost?.funds) return null;
  const nested = op !== ef.op;
  const raw = nested ? duel.top?.slice(0, op.n) : ef.candidates;
  const mill = op.kind === 'sendDeckToGrave';
  const sort = op.kind === 'reorderTop';
  const board = op.kind === 'excavate' && op.to === 'board';
  if (!raw?.length || raw.length > 501 || (nested && raw.length !== Math.min(op.n, duel.size))) return null;
  const count = mill ? 1 : sort ? raw.length : Math.min(raw.length, op.pick);
  if (board && (count > 8 || priv.deployCount + count > priv.deployCap)) return null;
  const locks = [...(duel.duelLocks || [])];
  if (ef.lock?.scope === 'fullRound') locks.push(ef.lock);
  function card(id, index, filter, source) {
    const chess = pool.chess[id];
    const rec = chess || pool.items[id];
    const kind = chess ? 'chess' : rec?.itemType;
    const piece = { id, kind, tier: rec?.tier, bonds: rec?.bonds || [], source };
    const legal = !!rec && (!filter.field || piece.bonds.includes(filter.field))
      && (!filter.cardType || filter.cardType === kind) && (!filter.maxTier || rec.tier <= filter.maxTier)
      && (!source || (chess && locks.every((l) => matchesLock(piece, l))));
    const positions = legal && source ? tiles(piece) : [];
    return { id, index, kind, name: rec?.name, tier: rec?.tier, field: rec?.field || piece.bonds[0],
      positions, enabled: !!legal && (!source || positions.length > 0) };
  }
  const cards = raw.map((v, i) => mill ? card(v.id, v.deckIdx, {}) : card(v, i, op, board ? 'deck' : null));
  if (cards.some((c) => !c.name || !Number.isInteger(c.index) || c.index < 0 || c.index > 500)
    || new Set(cards.map((c) => c.index)).size !== cards.length || cards.filter((c) => c.enabled).length < count) return null;
  const payment = ef.cost?.graveCost;
  const need = payment ? payment.n ?? (payment.action === 'recycle' ? 2 : 1) : 0;
  const grave = !need ? [] : (duel.grave?.entries || []).map((p, i) =>
    !p.revived && i <= 500 && card(p.id, i, payment)).filter((c) => c?.enabled);
  if (new Set(grave.map((c) => c.id)).size < need) return null;
  const extra = nested && ef.op.steps.find((s) => s.optional && s.op?.kind === 'summonHand')?.op;
  const hand = !extra ? [] : priv.hand.filter((p) => p?.kind === 'chess' && !p.duelFrozen)
    .map((p) => card(p.id, p.uid, extra, 'hand')).filter((c) => c.enabled);
  return { cards, count, grave, need, hand, extra, sort, mill, board };
}

export function moveOrder(order, from, to) {
  const next = [...order];
  if (from >= 0 && from < order.length && to >= 0 && to < order.length) {
    next.splice(to, 0, ...next.splice(from, 1));
  }
  return next;
}

// Compare visible identities as well as positions. Two equal names can occupy different deck slots.
export function deckSelection(original, live, { picks, graves = [], sourceUid }) {
  if (!live || !original || picks.length !== live.count || new Set(picks).size !== picks.length
    || graves.length !== live.need || original.cards.length !== live.cards.length
    || original.cards.some((c, i) => c.id !== live.cards[i].id || c.index !== live.cards[i].index)) return null;
  function resolve(group, index) {
    const row = live[group].find((c) => c.index === index && c.enabled);
    return row && original[group].some((c) => c.index === index && c.id === row.id) ? row : null;
  }
  const cards = picks.map((i) => resolve('cards', i));
  const costs = graves.map((i) => resolve('grave', i));
  if (cards.includes(null) || costs.includes(null) || new Set(costs.map((c) => c.id)).size !== costs.length) return null;
  const args = live.sort ? { order: [...picks] } : live.mill ? { deckIdx: picks[0] } : { pickIndices: [...picks] };
  if (graves.length) args.graveIdx = graves[0];
  if (graves.length > 1) args.targetZoneIdx = graves[1];
  if (live.extra) args.optional = sourceUid != null;
  if (sourceUid != null) {
    const source = live.extra && resolve('hand', sourceUid);
    if (!source) return null;
    return { args: { ...args, sourceUid }, units: [source] };
  }
  return { args, units: live.board ? cards : [] };
}

// Keep only placements that leave a distinct legal tile for every remaining pick.
export function deckTiles(units, placed) {
  const used = new Set(placed.map(({ row, col }) => row + ',' + col));
  const fits = (first, reserved) => {
    const owners = new Map();
    function place(i, seen) {
      for (const pos of units[i].positions) {
        const key = pos.join(',');
        if (key === reserved || used.has(key) || seen.has(key)) continue;
        seen.add(key);
        if (!owners.has(key) || place(owners.get(key), seen)) {
          owners.set(key, i);
          return true;
        }
      }
      return false;
    }
    for (let i = first; i < units.length; i++) if (!place(i, new Set())) return false;
    return true;
  };
  return (units[placed.length]?.positions || []).filter((pos) => !used.has(pos.join(','))
    && fits(placed.length + 1, pos.join(',')));
}
