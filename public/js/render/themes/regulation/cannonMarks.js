// Original projectile_cnnon_target_mark keeps trap_cnnon_lockon alive at the landing tile
// (_delayAfterReached = 10000), independently of each shot. Coordinates match startCannon.
export function cannonTargets(stage, units = null) {
  const rows = stage?.rows?.length || 0, cols = stage?.rows?.[0]?.length || 0;
  const sources = units == null ? (stage?.devices || []).filter(d =>
    d.key === 'trap_196_cnnon' && (d.active ?? !d.hidden)).map(d => ({ x: d.pos?.[1], y: d.pos?.[0] }))
    : [...units].filter(u => (u.defId || u.key) === 'trap_196_cnnon' && u.alive !== false && !u.hidden && !u.remove);
  return sources.map(u => ({ x: u.x, y: u.y - 4 })).filter(p =>
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x < cols && p.y >= 0 && p.y < rows);
}

export class CannonMarks {
  constructor(fx, place) { this.fx = fx; this.place = place; this.marks = new Map(); }
  sync(points) {
    const wanted = new Map(points.map(p => [`${p.x}:${p.y}`, p]));
    for (const [key, h] of this.marks) {
      if (!wanted.has(key) || !this.fx.active || h.done || h.cancelled || h.effect?.done) { h.kill(); this.marks.delete(key); }
    }
    const fallback = [];
    for (const [key, p] of wanted) {
      if (!this.marks.has(key) && this.fx.active && this.fx.lib.def('trap_cnnon_lockon')) {
        const handle = this.fx.spawn('trap_cnnon_lockon', this.place(p), { loop: true });
        if (handle) this.marks.set(key, handle);
      }
      if (!this.marks.has(key)) fallback.push(p);
    }
    return fallback;
  }
  clear() { for (const h of this.marks.values()) h.kill(); this.marks.clear(); }
}

// The landing tile stays readable with particle effects disabled or still loading.
export function drawCannonTargets(g, cam, heightAt, points) {
  g.clear();
  for (const p of points) {
    const z = heightAt(p.y, p.x) + 0.03;
    const at = (x, y) => cam.project(p.x + x, p.y + y, z);
    const corners = [[-.46, -.46], [.46, -.46], [.46, .46], [-.46, .46]].map(([x,y]) => at(x,y));
    g.lineStyle(2, 0xffb74b, .95).beginFill(0xff9b32, .13);
    g.drawPolygon(corners.flatMap(q => [q.x, q.y])).endFill();
    for (const [a,b] of [[[-.24,0],[.24,0]],[[0,-.24],[0,.24]]]) {
      const start=at(...a), end=at(...b); g.moveTo(start.x,start.y).lineTo(end.x,end.y);
    }
  }
}
