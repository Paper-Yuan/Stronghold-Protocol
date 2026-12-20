// Screen-space gestures share the render camera with both scene projection and picking.
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const pair = points => {
  const [a, b] = [...points.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
};

export class FieldCameraGestures {
  constructor() { this.reset(); }

  reset(keepPointers = false) {
    this.points = keepPointers && this.points ? this.points : new Map();
    this.active = keepPointers && !!this.active;
    this.current = { zoom: 1, x: 0, y: 0 };
    this.target = { ...this.current };
    this.velocity = { zoom: 0, x: 0, y: 0 };
    this.center = { x: 0, y: 0 };
    this.bounds = null;
    this.viewport = null;
  }

  down(id, x, y, panAllowed) {
    this.points.set(id, { x, y, startX: x, startY: y, panAllowed });
    if (this.points.size > 1) {
      this.active = true;
      for (const point of this.points.values()) point.panAllowed = true;
    }
    return this.active;
  }

  zoomAt(zoom, x, y) {
    const next = clamp(zoom, 1, 3);
    const ratio = next / this.target.zoom;
    this.target.x = x - this.center.x - ratio * (x - this.center.x - this.target.x);
    this.target.y = y - this.center.y - ratio * (y - this.center.y - this.target.y);
    this.target.zoom = next;
    this.clampPan(this.target);
  }

  move(id, x, y) {
    const point = this.points.get(id);
    if (!point) return false;
    const before = this.points.size > 1 ? pair(this.points) : null;
    const dx = x - point.x, dy = y - point.y;
    point.x = x; point.y = y;
    if (before) {
      const after = pair(this.points);
      this.target.x += after.x - before.x;
      this.target.y += after.y - before.y;
      if (before.distance > 1) this.zoomAt(this.target.zoom * after.distance / before.distance, after.x, after.y);
    } else if (point.panAllowed) {
      if (!this.active && Math.hypot(x - point.startX, y - point.startY) < 6) return false;
      this.active = true;
      this.target.x += dx; this.target.y += dy;
    }
    this.clampPan(this.target);
    return this.active;
  }

  up(id) {
    const suppressed = this.active;
    this.points.delete(id);
    if (!this.points.size) this.active = false;
    return suppressed;
  }

  clampPan(state) {
    if (!this.bounds || !this.viewport) return;
    const { left, right, top, bottom } = this.bounds;
    const { width, height } = this.viewport;
    const cx = this.center.x, cy = this.center.y, zoom = state.zoom;
    const minX = Math.min(0, width - (cx + (right - cx) * zoom));
    const maxX = Math.max(0, -(cx + (left - cx) * zoom));
    const minY = Math.min(0, height - (cy + (bottom - cy) * zoom));
    const maxY = Math.max(0, -(cy + (top - cy) * zoom));
    state.x = clamp(state.x, minX, maxX);
    // Give a held field a little vertical travel even at the starting zoom.
    const travel = Math.min(64, height * 0.075);
    state.y = clamp(state.y, minY - travel, maxY + travel);
  }

  apply(camera, rect, viewport, dt) {
    this.center = { x: camera.cx, y: camera.cy };
    this.viewport = viewport;
    const corners = [camera.project(rect.c0 - .5, rect.r0 - .5), camera.project(rect.c1 + .5, rect.r0 - .5),
      camera.project(rect.c0 - .5, rect.r1 + .5), camera.project(rect.c1 + .5, rect.r1 + .5)];
    this.bounds = {
      left: Math.min(...corners.map(p => p.x)), right: Math.max(...corners.map(p => p.x)),
      top: Math.min(...corners.map(p => p.y)), bottom: Math.max(...corners.map(p => p.y)),
    };
    this.clampPan(this.target);
    // Exact critically damped spring. Bounds are applied again after smoothing.
    const step = clamp(dt, 0, .1), frequency = 22, decay = Math.exp(-frequency * step);
    for (const key of ['zoom', 'x', 'y']) {
      const offset = this.current[key] - this.target[key];
      const rate = this.velocity[key] + frequency * offset;
      this.current[key] = this.target[key] + (offset + rate * step) * decay;
      this.velocity[key] = (this.velocity[key] - frequency * rate * step) * decay;
    }
    this.current.zoom = clamp(this.current.zoom, 1, 3);
    this.clampPan(this.current);
    camera.scale *= this.current.zoom;
    camera.cx += this.current.x;
    camera.cy += this.current.y;
    camera.update();
  }
}
