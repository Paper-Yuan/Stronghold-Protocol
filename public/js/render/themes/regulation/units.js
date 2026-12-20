import { EquipmentBody } from './equipment.js';
import { UF, ANIM, TREASURE_ART } from '/client-shared/constants.js';
import { SpineActor } from './spine.js';
import { skillAttackMode } from './skillAttack.js';
import { diamondTexture, shadowTexture, fxAtlas, tierChip, statusTexture, itemTexture, hudRings, ringArc, downLabel, HUD_DISC, ELEMENT_RING } from './textures.js';
import { drawCrate, rowDepthKey, ROW_KEY, deviceBoxOf, DEVICE_BOX } from './tiles.js';
import { regulation } from '../regulation.js';
import { UnitView as Unit, ItemView as Item, DeviceView as Device, FORMS as baseForms, loop, clipSet, dollRoles } from '../../units.js';

export * from '../../units.js';

const cherryForms = Object.freeze({
  waste: Object.freeze({ change: null, roles: Object.freeze({ ...dollRoles('Waste', 'Waste'), stun: loop('Waste'), move: null }) }),
});
export const FORMS = Object.freeze({
  ...baseForms,
  char_4217_makoto: Object.freeze({
    doll1: Object.freeze({
      change: 'Doll_Skill_1_SwitchIn', leave: 'Doll_Skill_1_SwitchOut',
      roles: clipSet('Doll_Skill_1_Idle', 'Doll_Skill_1_Idle', 'Doll_Skill_1_Die', 'Doll_Skill_1_Attack'),
    }),
    doll2: Object.freeze({
      change: 'Doll_Skill_2_SwitchIn', leave: 'Doll_Skill_2_SwitchOut',
      roles: clipSet('Doll_Skill_2_Loop', 'Doll_Skill_2_Loop', 'Doll_Skill_2_Die'),
    }),
    doll3p1: Object.freeze({
      change: 'Doll_Skill_3_P1_SwitchIn', leave: 'Doll_Skill_3_P1_SwitchOut',
      roles: clipSet('Doll_Skill_3_P1_Idle', 'Doll_Skill_3_P1_Idle', 'Doll_Skill_2_Die', 'Doll_Skill_3_P1_Attack_A'),
    }),
    doll3p2: Object.freeze({
      change: 'Doll_Skill_3_P1toP2_ChangeEnd', leave: 'Doll_Skill_3_P2_SwitchOut',
      roles: clipSet('Doll_Skill_3_P2_Loop', 'Doll_Skill_3_P2_Loop', 'Doll_Skill_3_P2_Die'),
    }),
  }),
  trap_039_dstnta: Object.freeze({
    grown: Object.freeze({ change: 'Start_02', roles: Object.freeze({ idle: 'Idle_02', deploy: 'Idle_02', die: 'Die_02' }) }),
  }),
  enemy_9024_acsgnt: Object.freeze({
    giant: Object.freeze({ change: 'B_Change', roles: Object.freeze({ idle: 'A_Idle', deploy: 'A_Idle', move: { loop: 'A_Move' }, attack: { loop: 'A_Attack' }, die: 'A_Die' }) }),
    snowy: Object.freeze({ change: 'A_Change', roles: Object.freeze({ idle: 'B_Idle', deploy: 'B_Idle', attack: { loop: 'B_Attack' }, skill: { loop: 'B_Skill' }, die: 'B_Die' }) }),
  }),
  token_10037_mitm_trshrb: cherryForms,
  token_10037_mitm_trshrb_breaker_1: cherryForms,
});

const visuals = Object.freeze({
  theme: regulation, EquipmentBody, treasureArt: TREASURE_ART,
  UF, ANIM, FORMS, SpineActor, skillAttackMode,
  diamondTexture, shadowTexture, fxAtlas, tierChip, statusTexture, itemTexture,
  hudRings, ringArc, downLabel, HUD_DISC, ELEMENT_RING,
  drawCrate, rowDepthKey, ROW_KEY, deviceBoxOf, DEVICE_BOX,
  adjustForm(form, f, actor) {
    // Both Back skeletons include Orpheus' S1 idle but omit its S3/P2 loop.
    if (form === 'doll3p2' && f && actor && !actor.has(f.roles.idle)) {
      return { ...f, roles: { ...f.roles, idle: 'Doll_Skill_1_Idle', deploy: 'Doll_Skill_1_Idle', move: loop('Doll_Skill_1_Idle') } };
    }
    return null;
  },
  beginForm(k, f, late, actor) {
    // Only the actual P2 event starts this two-part change. A reconnect picks up the current pose.
    const begin = 'Doll_Skill_3_P1toP2_ChangeBegin';
    if (k === 'doll3p2' && f && late === 0 && actor.has(begin) && actor.has(f.change)) {
      actor.setForm(f.roles, begin, { clip: f.change, in: actor.dur(begin) + actor.dur(f.change), roles: f.roles });
      return true;
    }
    return false;
  },
});

export class UnitView extends Unit {
  get visuals() { return visuals; }

  _updateImpostor(sc, flip, tint, animDt, interval, held = false) {
    const P = this.P;
    const atlas = this.ctx.impostors || null;
    const contextId = this.ctx.renderer.CONTEXT_UID;
    if (this.imp?.slot?.box.drawFailed) this._failedImpostorContext = this.imp.contextId;
    // A failed offscreen pass must leave the original skeleton drawable.
    if (this._failedImpostorContext != null && this._failedImpostorContext === contextId) {
      if (this.imp) this._leaveImpostor();
      this._drawDirect(sc, flip, tint, animDt, held);
      return;
    }
    if (this._directUntil > (this.ctx.frameNo?.() ?? 0)) {
      this._drawDirect(sc, flip, tint, animDt, held);
      return;
    }
    if (!this.imp) {
      const sprite = new P.Sprite(P.Texture.EMPTY);
      if (this.actor.spine.parent) this.actor.spine.parent.removeChild(this.actor.spine);
      if (atlas) atlas.park(this.actor.spine);
      this.body.addChild(sprite);
      this.imp = { sprite, slot: null, rt: null, sc: 0, acc: 0, phase: (Math.random() * 64) | 0, dirty: true, last: 0, bypass: false };
    }
    const imp = this.imp;
    // a clip too large for the box plays: drawn directly until it is over (then redrawn into the slot)
    if (this._impOver()) {
      this._impBypass(true);
      this._drawDirect(sc, flip, tint, animDt, held);
      return;
    }
    if (imp.bypass) this._impBypass(false);
    imp.acc += animDt;
    const frame = this.ctx.frameNo ? this.ctx.frameNo() : 0;
    // the view's slot in this frame's update order (app.js impostorSlot) spreads the refreshes evenly over the interval;
    // a context without slots keeps the random phase. A unit whose slot keeps moving with the frame (the units before it
    // culled on and off in step) is still refreshed after 2 intervals at the latest.
    const turn = this.ctx.impostorSlot ? this.ctx.impostorSlot() : imp.phase;
    const rescale = Math.abs(sc - imp.sc) > imp.sc * 0.12;
    // a held pose (SpineActor.poseHeld) keeps the image its slot already shows; only its clock moves on
    // A restored WebGL context has fresh, empty render textures even for a held pose.
    if (imp.contextId !== contextId) {
      imp.contextId = contextId;
      imp.dirty = true;
    }
    const base = imp.slot?.page.rt.baseTexture ?? imp.rt?.baseTexture;
    const lastBacking = imp.slot ? imp.slot.box.backing : imp.backing;
    if (lastBacking && base?._glTextures?.[contextId] !== lastBacking) imp.dirty = true;
    const still = held && !imp.dirty && !rescale;
    if (still) { this.actor.clock += imp.acc; imp.acc = 0; }
    const due = !still && (imp.dirty || interval <= 1 || (frame + turn) % interval === 0 || frame - imp.last >= 2 * interval || rescale);
    if (due) {
      this.actor.update(imp.acc);
      imp.acc = 0;
      imp.dirty = false;
      imp.last = frame;
      // the update reached a clip too large for the box (a queued clip began): this frame already draws it directly
      if (this._impOver()) {
        this._impBypass(true);
        this._drawDirect(sc, flip, tint, 0, held, true);
        return;
      }
      if (this._renderImpostor(sc, atlas) === false) {
        // A full atlas is a memory limit. Keep this actor on screen without allocating another framebuffer.
        this._directUntil = this.ctx.frameNo ? frame + 60 + (imp.phase % 16) : 0;
        this._leaveImpostor();
        this._drawDirect(sc, flip, tint, 0, held, true);
        return;
      }
    }
    const k = imp.sc > 0 ? sc / imp.sc : 1;
    imp.sprite.scale.set(k * flip, k);
    imp.sprite.alpha = this.swapT;
    imp.sprite.tint = tint;
  }

  _renderImpostor(sc, atlas) {
    const P = this.P, R = this.ctx.renderer, imp = this.imp;
    const yK = this.modelKY; // the vertical stretch is baked into the impostor (the flip is the sprite's)
    const box = this._impBox();
    const w = Math.max(8, Math.ceil(box.w * sc)), h = Math.max(8, Math.ceil(box.h * sc * yK));
    const sp = this.actor.spine;
    sp.alpha = 1;
    if (this._tint !== 0xffffff) { this._tint = 0xffffff; sp.tint = 0xffffff; }
    const ox = -box.x0 * sc, oy = -box.y0 * sc * yK;
    if (atlas) {
      let slot = imp.slot;
      const clip = !!(this.actor.clipped && this.actor.clipOn);
      if (!slot || w > slot.w || h > slot.h || w < slot.w * 0.6 || h < slot.h * 0.6 || slot.clip !== clip) {
        if (slot) atlas.free(slot);
        slot = imp.slot = atlas.alloc(w, h, { clip });
        if (slot && imp.rt) { imp.rt.destroy(true); imp.rt = null; }
      }
      if (slot) {
        atlas.draw(slot, sp, { a: sc, d: sc * yK, tx: ox, ty: oy });
        if (imp.sprite.texture !== slot.tex) imp.sprite.texture = slot.tex;
        imp.sprite.anchor.set(ox / slot.w, oy / slot.h);
        imp.sc = sc;
        return;
      }
      return false;
    }
    // private render target (renderer without a shared atlas)
    let rt = imp.rt;
    if (!rt || w > rt.width || h > rt.height || w < rt.width * 0.6 || h < rt.height * 0.6) {
      if (rt) rt.destroy(true);
      rt = imp.rt = P.RenderTexture.create({ width: Math.ceil(w / 8) * 8, height: Math.ceil(h / 8) * 8, resolution: R.resolution });
      imp.sprite.texture = rt;
    }
    const parent = sp.parent;
    sp.position.set(0, 0);
    sp.scale.set(1, 1);
    sp.visible = true;
    const m = this._m || (this._m = new P.Matrix());
    m.set(sc, 0, 0, sc * yK, ox, oy);
    try { R.render(sp, { renderTexture: rt, clear: true, transform: m }); } catch { this._failedImpostorContext = imp.contextId; }
    imp.backing = rt.baseTexture?._glTextures?.[this.ctx.renderer.CONTEXT_UID];
    if (parent === atlas?.parked) sp.visible = false;
    imp.sprite.anchor.set(ox / rt.width, oy / rt.height);
    imp.sc = sc;
  }
}

export class ItemView extends Item {
  get visuals() { return visuals; }
}

export class DeviceView extends Device {
  get visuals() { return visuals; }
}
