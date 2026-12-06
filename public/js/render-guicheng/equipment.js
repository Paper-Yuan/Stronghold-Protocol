import { tierChip } from '/js/render-guicheng/textures.js';
import { equipmentArt, equipmentModels } from '/art/equipment/models.js';

/** An unequipped item occupies its existing slot. The native skeleton and its atlas are shared by item copies. */
export class EquipmentBody {
  constructor(ctx, root, info) {
    this.store = ctx.assets?.spine;
    this.root = root;
    this.body = null;
    this.widthRatio = 1;
    this.heightRatio = 1;
    this.disposed = false;
    this.badge = new ctx.P.Sprite(tierChip(info.tier, info.golden));
    this.badge.anchor.set(.5);
    root.addChild(this.badge);
    if (!info.golden && info.tier >= 1 && info.tier <= 6) {
      ctx.P.Assets.load(equipmentArt + 'badges/img_chess_level_' + info.tier + '.png').then(texture => {
        if (!this.disposed) this.badge.texture = texture;
      }).catch(() => {});
    }
    const stem = equipmentModels[info.trapId];
    if (!stem || !this.store) return;
    const base = equipmentArt + info.trapId + '/' + stem;
    this.entry = { skel: base + '.skel', atlas: base + '.atlas', textures: [base + '.png'], anims: {} };
    this.load(ctx.P);
  }

  async load(P) {
    const entry = this.entry;
    let body = null;
    try {
      const data = await this.store.acquire(entry, { retry: true });
      if (this.disposed) return;
      body = new P.spine.Spine(data);
      body.autoUpdate = false;
      const clip = data.findAnimation('Default') || data.findAnimation('Idle') || data.animations[0];
      if (clip) body.state.setAnimation(0, clip.name, true);
      body.update(0);
      const b = body.getLocalBounds();
      this.span = Math.max(b.width, b.height);
      if (!(this.span > 0)) throw Error('Empty equipment pose');
      this.widthRatio = b.width / this.span;
      this.heightRatio = b.height / this.span;
      this.centerX = b.x + b.width / 2;
      this.bottom = b.y + b.height;
      this.height = b.height;
      this.root.addChildAt(body, this.root.getChildIndex(this.badge));
      this.body = body;
    } catch {
      body?.destroy({ children: true });
    } finally {
      if (!this.body) {
        this.store.release(entry);
        this.entry = null;
      }
    }
  }

  update(dt, size, lifted) {
    if (this.body) {
      this.body.update(dt);
      this.body.pivot.set(this.centerX, this.bottom - (lifted ? this.height / 2 : 0));
      this.body.scale.set(size / this.span);
    }
    this.badge.visible = !lifted;
    this.badge.scale.set(size * .43 / this.badge.texture.width);
    this.badge.position.set(-size * this.widthRatio * .44, -size * this.heightRatio + size * .04);
  }

  destroy() {
    this.disposed = true;
    if (this.body) {
      this.body.destroy({ children: true });
      this.body = null;
      this.store.release(this.entry);
      this.entry = null;
    }
  }
}
