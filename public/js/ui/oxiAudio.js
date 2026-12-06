// ui/oxiAudio20261101.js — Talulah the Fighter (char_4247_oxi) package sounds that the shared audio.js does not know:
// the S3 projectile birth/hit (sim 'fx' arkOperatorFx events) and the S2 hit / S3 overload cues ('nativeSkillSfx').
// Wraps the live AudioManager singleton once (same module URL as every importer → same instance); plays through
// audio._play (SFX channel, mute/volume, unit limiter). Everything else goes to the original handler unchanged.
import { audio } from '../audio.js';

const A = "/talulah-oxi13-5e35e7e382fa/audio/";
const FX_SFX = {
  oxi_skill_03_trail_01: { url: A + 'p_atk_xtlfgbwfb_s.mp3', volume: 0.55, key: 's3birth' },
  oxi_skill_03_hit_01: { url: A + 'p_imp_xtlfgbwfb_s.mp3', volume: 0.6, key: 's3hit' },
};
const CUE_SFX = {
  oxiS2Hit: { url: A + 'p_imp_xtlfgbwfb_h.mp3', volume: 0.7, key: 's2hit' },
  oxiS3Overload: { url: A + 'p_skill_xtlfgbwvl_s.mp3', volume: 0.85, key: 's3over' },
};

function play(s, id) {
  try { audio._play(s.url, { volume: s.volume, limited: true, unitKey: `oxi:${id}:${s.key}` }); } catch { /* silent */ }
}

if (audio && typeof audio.handleBattleEvents === 'function' && !audio.__oxi20261101) {
  audio.__oxi20261101 = true;
  const orig = audio.handleBattleEvents.bind(audio);
  audio.handleBattleEvents = function (ev) {
    if (this.ctx && Array.isArray(ev)) {
      for (const e of ev) {
        if (!Array.isArray(e)) continue;
        if (e[0] === 'nativeSkillSfx') { const s = CUE_SFX[e[2]]; if (s) play(s, e[1]); }
        else if (e[0] === 'fx' && ['oxiWave', 'oxiBlast', 'oxiOverload'].includes(e[1])) {
          const x = e[4] || {};
          const s = e[1] === 'oxiWave' ? FX_SFX.oxi_skill_03_trail_01 : e[1] === 'oxiBlast' ? FX_SFX.oxi_skill_03_hit_01 : CUE_SFX.oxiS3Overload;
          play(s, x.id);
        } else if (e[0] === 'fx' && e[1] === 'arkOperatorFx') {
          const x = e.find((v) => v && typeof v === 'object' && !Array.isArray(v));
          const s = x && !x.action ? FX_SFX[x.nativeKey] : null;
          if (s) play(s, x.id);
        }
      }
    }
    return orig(ev);
  };
}
export const oxiAudio = true;
