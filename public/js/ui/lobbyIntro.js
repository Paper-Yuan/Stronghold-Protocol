// Entry animation (owner's request, 2026-10-25; it replaces the CRT / dot-matrix opening of 2026-10-13): every page
// load plays the 卫戍协议：盟约 event's own entry (ui/allianceScene.js) before the title screen shows, with the event's
// sound as the recording has it: the entry cue act1autochess_g_ui_load at 1.686 s, then the lobby music from its very
// start at 2.144 s with the usual 0.8 s fade-in (audio.js) — the music the title screen was playing fades out first.
// Sound needs a user gesture, which a fresh page has not had: until the audio runs, a black 点击进入 card waits for the
// tap that unlocks it (audio.js listens for the same gesture), then the film starts with its sound. Volumes / mute are the settings' (sfx · bgm channels); the
// player's own lobby music (ui/lobbyMusic.js) is left playing. A tap / click / key skips; never over a room or a match;
// phones wait for landscape only (the startup fullscreen prompt is gone, so almost nobody plays fullscreen — waiting for
// it meant no opening on phones); the system's reduced-motion switch does not stop it (often only a performance tweak;
// the tap skips). main.js calls playLobbyIntro once at boot.
import { store, selectRoute } from '../store.js';
import { audio, resolveBgm } from '../audio.js';
import { data } from '../data.js';
import { mountAllianceIntro, preloadSprites, setCycleOrigin, whenResourcesReady, INTRO_AUDIO, INTRO_SPAN } from './allianceScene.js';
import { t } from '../../../shared/i18n.js';

const ENTRY_SFX = '/assets/audio/sfx/customse/act1autochess/act1autochess_g_ui_load.mp3';
// the cue against the music as the recording mixes them (cue ×0.28, music ×0.18 of their files), at the default
// volumes (sfx 0.8 → ×0.576, bgm 0.6 → ×0.198 in audio.js _applyVolumes)
const SFX_GAIN = 0.54;

const CSS = `
.spa-entry{position:fixed;inset:0;z-index:2147483647;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;
  border:0;outline:0;overflow:hidden;background:#000;cursor:pointer;color:#dfe9ea}
.spa-entry::backdrop{background:transparent}
.spa-entry__gate{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;
  font-family:Bender,"Microsoft YaHei","Noto Sans SC",sans-serif;color:#dfe9ea;animation:spa-pulse 1.8s ease-in-out infinite}
.spa-entry__gate b{font:700 22px/1 "Microsoft YaHei","Noto Sans SC",sans-serif;letter-spacing:.4em;padding-left:.4em}
.spa-entry__gate i{font-style:normal;font-size:12px;letter-spacing:.5em;color:#47c9a9}
@keyframes spa-pulse{0%,100%{opacity:.55}50%{opacity:1}}
.spa-entry__skip{position:absolute;right:3%;bottom:3.5%;z-index:2;font:12px/1 "Microsoft YaHei","Noto Sans SC",sans-serif;
  letter-spacing:.2em;color:rgba(220,240,236,.45);pointer-events:none;transition:opacity .3s}`;

const mq = (q) => { try { return !!matchMedia(q).matches; } catch { return false; } };
/** A phone / tablet: a coarse (touch) pointer and no mouse. */
const touchDevice = () => (mq('(pointer: coarse)') || mq('(any-pointer: coarse)')) && !mq('(any-pointer: fine)');
/** Phones play the opening in landscape (in portrait the game shows its rotate hint; a 16:9 film would be a strip). */
function phoneReady() {
  return innerWidth > innerHeight;
}
/** Run `fn` now, or on a phone once phoneReady holds — if `still()` is true by then. */
function whenPhoneReady(still, fn) {
  if (!touchDevice() || phoneReady()) { fn(); return; }
  const EVENTS = [[window, 'resize'], [window, 'orientationchange']];
  let waiting = true;
  const stop = () => { waiting = false; EVENTS.forEach(([t, e]) => t.removeEventListener(e, check)); clearInterval(gone); };
  const check = () => {
    if (!waiting || !phoneReady()) return;
    stop();
    // let the rotation settle (device.js re-fires resize once the viewport has its final size)
    setTimeout(() => { if (still()) fn(); }, 400);
  };
  const gone = setInterval(() => { if (!still()) stop(); }, 1000);
  EVENTS.forEach(([t, e]) => t.addEventListener(e, check));
}

/** Decode the cue (and warm the lobby music) while the pictures load; null when nothing can be heard now. */
async function prepareSound() {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== 'running' || audio.volumes?.muted) return null;
  const track = resolveBgm(data.get('assets'), 'lobby');
  const wait = (p) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(() => r(null), 2500))]);
  const [sfx] = await Promise.all([wait(audio._buffer(ENTRY_SFX)), wait(track?.intro ? audio._buffer(track.intro) : null), wait(track?.intro ? audio._buffer(track.loop) : null)]);
  return { sfx };
}
/**
 * Hold the screen's music for the opening: the playing track fades out and every playBgm meanwhile is only remembered;
 * the release starts the remembered (else the last) track from its top — audio.js's own start, fade-in included.
 * Null when the music is silent or the player's own lobby music plays (nothing to hold).
 */
function holdBgm() {
  if (!audio.ctx || audio.bgmSilent || Object.prototype.hasOwnProperty.call(audio, 'playBgm')) return null;
  try { if (audio.lobbyMusicOverride?.('lobby')) return null; } catch { return null; }
  let asked;
  audio.playBgm = (key) => { asked = key; };
  try { ++audio.bgmToken; audio._fadeOutBgm(null, 0.4); } catch { /* ignore */ }
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    delete audio.playBgm;
    try { audio.playBgm(asked !== undefined ? asked : audio.lastBgmKey ?? 'lobby'); } catch { /* ignore */ }
  };
}

let playing = false;

function run() {
  if (playing) return;
  playing = true;
  if (!document.getElementById('spa-entry-style')) {
    const st = document.createElement('style');
    st.id = 'spa-entry-style';
    st.textContent = CSS;
    document.head.append(st);
  }
  // a modal <dialog>: the top layer, so it also covers the fullscreen prompt (fullscreen-guide.js, a modal dialog too)
  const el = document.createElement('dialog');
  el.className = 'spa-entry';
  el.setAttribute('aria-label', t('卫戍协议：规程'));
  el.innerHTML = `<span class="spa-entry__skip">${t('点击跳过')}</span>`;
  const locked = !(audio.ctx && audio.ctx.state === 'running');
  const skipLabel = el.querySelector('.spa-entry__skip');
  let gate = Promise.resolve();
  if (locked) {
    skipLabel.style.opacity = '0';
    const card = document.createElement('div');
    card.className = 'spa-entry__gate';
    card.innerHTML = `<b>${t('点击进入')}</b><i>TAP TO START</i>`;
    el.append(card);
    gate = new Promise((resolve) => {
      const go = () => {
        removeEventListener('keydown', go, true);
        card.remove(); skipLabel.style.opacity = '';
        // audio.js creates / resumes the context on this same gesture; give it a moment to start running
        const until = performance.now() + 600;
        const wait = () => (audio.ctx?.state === 'running' || performance.now() > until ? resolve() : setTimeout(wait, 30));
        setTimeout(wait, 0);
      };
      el.addEventListener('pointerdown', go, { once: true });
      addEventListener('keydown', go, true);
    });
  }
  document.body.append(el);
  try { el.showModal(); } catch { el.setAttribute('open', ''); }

  let scene = null, raf = 0, release = null, bgmTimer = 0, done = false, src = null;
  const cleanup = () => {
    cancelAnimationFrame(raf);
    try { scene?.destroy(); } catch { /* ignore */ }
    try { el.close(); } catch { /* ignore */ }
    el.remove();
    playing = false;
  };
  const finish = (skipped) => {
    if (done) return;
    done = true;
    clearTimeout(bgmTimer);
    release?.();
    removeEventListener('keydown', onKey, true);
    if (skipped) {
      // a skip: the cue stops with the picture (the music starts now, from its top)
      try { const t = audio.ctx.currentTime; src?.gain.gain.setTargetAtTime(0, t, 0.08); src?.node.stop(t + 0.5); } catch { /* ignore */ }
      el.style.transition = 'opacity .3s ease';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      setTimeout(cleanup, 320);
    } else cleanup();
  };
  const onKey = () => finish(true);
  el.addEventListener('cancel', (e) => { e.preventDefault(); if (!locked) finish(true); }); // Esc skips like any other key
  // skipping is armed once the film runs (the gate's own tap must not skip it)
  const armSkip = () => { el.addEventListener('pointerdown', () => finish(true)); addEventListener('keydown', onKey, true); };

  const fonts = document.fonts?.load
    ? Promise.race([Promise.all(['300 40px Bender', '400 40px Bender'].map((f) => document.fonts.load(f).catch(() => null))), new Promise((r) => setTimeout(r, 1200))])
    : null;
  // the pictures only load once the resources are ready (resource worker); a player without them gets no opening
  const ready = whenResourcesReady(15000);
  const pictures = ready.then((ok) => (ok ? preloadSprites(undefined, 3000) : null));
  gate.then(() => ready).then((ok) => {
    if (!ok) { finish(false); return null; }
    return Promise.all([pictures, fonts, prepareSound()]);
  }).then((res) => {
    if (done || !res) return;
    const sound = res[2];
    armSkip();
    try { scene = mountAllianceIntro(el); } catch (err) { console.warn('[intro] could not start', err); finish(false); return; }
    const { from, fadeAt, to } = INTRO_SPAN;
    const lead = 0.04;
    const t0 = performance.now() + lead * 1000; // video second `from` is on screen at t0
    setCycleOrigin(t0 + (3.12 - from) * 1000); // the backdrop under the opening shows the same moment of the cycle
    if (sound && audio.ctx?.state === 'running') {
      const ctx = audio.ctx;
      if (sound.sfx && audio.sfxGain) {
        try {
          const node = ctx.createBufferSource(), gain = ctx.createGain();
          node.buffer = sound.sfx; gain.gain.value = SFX_GAIN;
          node.connect(gain); gain.connect(audio.sfxGain);
          node.start(ctx.currentTime + lead + (INTRO_AUDIO.sfxAt - from));
          src = { node, gain };
        } catch { /* ignore */ }
      }
      release = holdBgm();
      // audio.js starts a track 50 ms after it is asked for
      if (release) bgmTimer = setTimeout(() => release?.(), Math.max(0, (lead + INTRO_AUDIO.bgmAt - from - 0.05) * 1000));
    }
    const frame = () => {
      if (done) return;
      const T = from + (performance.now() - t0) / 1000;
      if (T >= to) { finish(false); return; }
      if (T < 3.2) scene.grain();
      scene.render(Math.max(from, T));
      const fade = Math.min(1, Math.max(0, (T - fadeAt) / (to - fadeAt)));
      el.style.opacity = (1 - fade).toFixed(3);
      if (fade > 0) { el.style.pointerEvents = 'none'; skipLabel.style.opacity = '0'; }
      raf = requestAnimationFrame(frame);
    };
    scene.render(from);
    raf = requestAnimationFrame(frame);
  });
}

/**
 * Play the opening once per page load, before the title screen (owner's request, 2026-10-25) — also when a reload
 * lands straight in the lobby; never over a room or a match.
 * @param {{ skip?: () => boolean, host?: string }} opts  skip() → true when it must not play (e.g. a restored match)
 */
export function playLobbyIntro(opts = {}) {
  const { skip = () => false } = opts;
  const allowed = () => { const r = selectRoute(store.get()); return r !== 'room' && r !== 'game' && !skip(); };
  if (!allowed()) return;
  whenPhoneReady(allowed, run);
}
