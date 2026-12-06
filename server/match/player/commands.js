import { makeCtx } from '../effectsMeta.js';
import { useCommand, useBandSkill, pickCommandDraft } from '../bandCommands.js';
import { OK } from './common.js';

export class PlayerCommands {
  useCommand(effectId, target) {
    const ctx = makeCtx(this.m, this, { kind: 'band', key: 'band:command', bandId: this.bandId }, 'onCommand');
    const r = useCommand(this, effectId, target, ctx);
    if (r.ok) this._bandSkillUsed(target);
    return r;
  }

  /**
   * `g.bandSkill` (协议 2b, handoff/repo-isomerpoi/PROTOCOL-2B.md): the iso shape, adapted onto the same core. The
   * legacy `g.command` above stays (removal needs the Lead's approval once the client switch is done).
   */
  useBandSkill(msg = {}) {
    const ctx = makeCtx(this.m, this, { kind: 'band', key: 'band:command', bandId: this.bandId }, 'onCommand');
    const r = useBandSkill(this, msg, ctx);
    if (!r.ok) return r;
    this._bandSkillUsed(r.target);
    return OK;
  }

  /**
   * `m.bandSkill { playerId, seq, round, effectId, bandId, target }` — one broadcast per accepted use (both intents),
   * `seq` the player's monotone use counter (it survives a strategy swap and a round change). A target-less skill
   * sends `null`, as iso does.
   */
  _bandSkillUsed(target) {
    const c = this.command;
    if (!c) return;
    c.seq = (Number(c.seq) || 0) + 1;
    const payload = target && typeof target === 'object' && Object.keys(target).length ? { ...target } : null;
    if (typeof this.m.broadcast === 'function') {
      this.m.broadcast({ t: 'm.bandSkill', playerId: this.playerId, seq: c.seq, round: this.m.round,
        effectId: c.currentEffectId, bandId: c.bandId, target: payload });
    }
  }

  pickCommand(id, idx) { return pickCommandDraft(this, id, idx); }

  autoPickCommands() {
    let guard = 0;
    while (this.commandDrafts?.length && guard++ < 16) { // loop-cap: 16 queued drafts (each pick shifts one)
      const draft = this.commandDrafts[0];
      if (!this.pickCommand(draft.id, this.m.rngMeta.int(draft.cards.length)).ok) break;
    }
  }
}
