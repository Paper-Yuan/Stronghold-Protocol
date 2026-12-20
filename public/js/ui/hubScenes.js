// Initial lobby art components adapted from isomerpoi/Stronghold-Protocol-Server,
// public/js/ui-themes/20261112-r1/initial/js/ui/{protocolScene,matchFlow}.js (GPL-3.0).
import { useEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { data } from '../data.js';
import { uiUrl } from './assetUrls.js';
import { ProtocolScene as Fallback } from './protocolScene.js';

const MC = '/ui-art-20261112-r1/img/official/hub/mc/';

// ---- the event's scene ---------------------------------------------------------------------------------------------
// Everything below is in the recording's pixels (1280×720). The view box is the official hub's stage there (the SVG's box
// is 22,43.3 743×566.7), so the scene lands 1:1; other layouts scale it whole.
const VIEW = '22 43.3 743 566.7';
/** The modechoice sprites' set per protocol: the bundle's keys run one step below ours (its funny is 标准). */
const SET = { FUNNY: 'funny', NORMAL: 'normal', HARD: 'hard', ABYSS: 'abyss' };
/** Plate colour (lit plates at .55 ≈ the recording's), and the cable's lit colour, per protocol. */
const TINT = { FUNNY: '#f08a22', NORMAL: '#f55a24', HARD: '#f54836', ABYSS: '#d81e14' };
const CABLE = { FUNNY: '#e85003', NORMAL: '#d85202', HARD: '#eb2304', ABYSS: '#c81004' };
const SIZE = {
  funny_chess: [40, 72], chess_01: [68, 84], chess_02: [36, 64], chess_03: [36, 64], cross: [48, 28], id_card: [124, 120],
  desc: [88, 72], desc_text: [204, 84], thorn_2: [52, 92], thorn_3: [116, 92], thorn_4: [88, 52], abyss_thorn_2: [60, 96],
  abyss_thorn_4: [92, 56], abyss_thorn_5: [88, 88],
};
/** A thorn's root and its longest point, in the sprite's pixels (the scene places those two). */
const THORN = {
  thorn_2: [[3, 80], [36, 2]], thorn_3: [[2, 71], [102, 2]], thorn_4: [[12, 49], [84, 1]],
  abyss_thorn_2: [[2, 85], [38, 3]], abyss_thorn_4: [[5, 50], [88, 2]], abyss_thorn_5: [[23, 69], [7, 2]],
};
const FIG = 0.95; // the defenders, enemies and crosses are drawn at 95 %
// one / pair: the lit defenders (funny_chess; <set>_chess_01, two abreast); e2 / e3: the dark enemies (<set>_chess_02 / 03)
const PAIRS_BACK = [[147, 300], [182, 287], [219, 272], [255, 258], [289, 244], [325, 228]].map(([x, y]) => ['pair', x, y]);
const PAIRS_FRONT = [[507, 423], [542, 410], [578, 394], [615, 381], [649, 367], [684, 351]].map(([x, y]) => ['pair', x, y]);
const HARD_SCENE = {
  back: PAIRS_BACK,
  front: [...PAIRS_FRONT, ['e3', 169, 422], ['e3', 197, 431], ['e2', 171, 446], ['e3', 199, 456], ['e2', 229, 445], ['e3', 257, 455],
    ['e3', 652, 239], ['e3', 680, 249], ['e2', 614, 254], ['e3', 644, 267], ['e2', 673, 277]],
  crosses: [[126, 405], [391, 499], [743, 355]],
  // [sprite slot, mirrored, root, point]
  thorns: [['thorn_4', true, [240, 415], [98, 385]], ['thorn_2', true, [243, 421], [160, 438]], ['thorn_2', false, [396, 310], [412, 245]],
    ['thorn_3', false, [652, 378], [730, 310]], ['thorn_4', false, [418, 500], [470, 462]]],
  card: [457, 157], desc: [459, 256], cable: [347.5, -24],
};
const SCENES = {
  FUNNY: {
    back: [[202, 290], [236, 277], [272, 262], [308, 248]].map(([x, y]) => ['one', x, y]),
    front: [[562, 413], [596, 400], [632, 385], [667, 371]].map(([x, y]) => ['one', x, y]),
    crosses: [], thorns: [], card: [435, 157], desc: [439, 256], cable: [330, -24],
  },
  NORMAL: {
    back: PAIRS_BACK,
    front: [...PAIRS_FRONT, ['e2', 183, 442], ['e3', 211, 452], ['e2', 628, 257], ['e3', 656, 267]],
    crosses: [[126, 405], [391, 499]],
    thorns: [],
    // 险境's own pair (the Arkdays pack): already drawn in perspective, so set unrotated at 112.5 % (matched at 5:58)
    flat: [['normal_thorn_left', 82, 370, 163, 87], ['normal_thorn_right', 621, 291, 112, 112]],
    card: [457, 157], desc: [459, 256], cable: [347.5, -24],
  },
  HARD: HARD_SCENE,
  ABYSS: HARD_SCENE, // not in the recording: 绝境's layout in the abyss set
};
/** Where each ship picture sits, 1:1 (x, y, w, h; matched against the recording; 终极's centred on 绝境's). */
const SHIP = { FUNNY: [223, 178, 426, 328], NORMAL: [222, 175, 427, 332], HARD: [222, 175, 427, 332], ABYSS: [219.5, 173, 432, 336] };
/** The plates: lit (behind the defenders) with their corner brackets, and the two dim ones with lighter tiles. */
const LIT = [
  { quad: [[121, 356], [343, 267], [414, 302], [207, 385]], marks: [[[107, 358], [80, 368], [177, 401], [207, 390]], [[337, 263], [364, 253], [413, 280]]] },
  { quad: [[480, 478], [695, 392], [783, 422], [568, 508]], marks: [[[465, 482], [447, 492], [533, 524], [560, 513]], [[700, 387], [723, 377], [798, 417]]] },
];
/** Dim plates as origin + two edges; tiles as [a0, a1, b0, b1] fractions of those edges. */
const DIM = [
  { o: [97, 485], u: [165, 52], v: [135, -47], tiles: [[0.03, 0.45, 0.04, 0.5], [0.55, 0.97, 0.04, 0.5]] },
  { o: [534, 322], u: [88, -50], v: [156, 50], tiles: [[0.45, 0.92, 0.08, 0.62]] },
];
const pts = (list) => list.map((p) => p.map((v) => +v.toFixed(1)).join(',')).join(' ');
const at = ({ o, u, v }, a, b) => [o[0] + a * u[0] + b * v[0], o[1] + a * u[1] + b * v[1]];
/** @param {number[]} bounds Tile edges along the plate's two axes. */
const quad = (p, bounds) => {
  const [a0, a1, b0, b1] = bounds;
  return [at(p, a0, b0), at(p, a1, b0), at(p, a1, b1), at(p, a0, b1)];
};
let uid = 0;

function sprite(set, kind) {
  if (kind === 'one') return 'funny_chess';
  return `${set}_chess_0${kind === 'pair' ? 1 : kind === 'e2' ? 2 : 3}`;
}

function Fig({ set, kind, x, y, i }) {
  const name = sprite(set, kind);
  const [w, h] = SIZE[name === 'funny_chess' ? name : name.slice(set.length + 1)];
  return html`<image class="psm-fig" style=${`--i:${i}`} href=${`${MC}${name}.png`} x=${x} y=${y} width=${w * FIG} height=${h * FIG} />`;
}

function Thorn({ set, slot, flip, root, point, i }) {
  const name = set === 'abyss' ? `abyss_${{ thorn_2: 'thorn_2', thorn_3: 'thorn_5', thorn_4: 'thorn_4' }[slot]}` : `${set}_${slot}`;
  const key = set === 'abyss' ? name : slot;
  const [[bx, by], [tx, ty]] = THORN[key];
  const [w, h] = SIZE[key];
  const sx = (flip ? -1 : 1) * (tx - bx), sy = ty - by;
  const rot = (Math.atan2(point[1] - root[1], point[0] - root[0]) - Math.atan2(sy, sx)) * 180 / Math.PI;
  const s = Math.hypot(point[0] - root[0], point[1] - root[1]) / Math.hypot(sx, sy);
  const t = `translate(${root[0]} ${root[1]}) rotate(${rot.toFixed(2)}) scale(${(flip ? -s : s).toFixed(3)} ${s.toFixed(3)}) translate(${-bx} ${-by})`;
  return html`<g class="psm-thorn" style=${`--i:${i}`}><image href=${`${MC}${name}.png`} width=${w} height=${h} transform=${t} /></g>`;
}

function EventScene({ difficulty, pic, onError }) {
  const set = SET[difficulty] || 'funny';
  const sc = SCENES[difficulty] || SCENES.FUNNY;
  const [id] = useState(() => `psm${++uid}`);
  const tint = TINT[difficulty] || TINT.FUNNY;
  const ship = SHIP[difficulty] || SHIP.FUNNY;
  const [cx, cy] = sc.cable;
  const [kx, ky] = sc.card;
  const front = [...sc.front].sort((a, b) => a[2] - b[2]);
  const cross = `${MC}${set === 'funny' ? 'normal' : set}_cross.png`;
  return html`<svg class="ps ps--event" viewBox=${VIEW} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" style=${`--tint:${tint}`}>
    <defs>
      <mask id=${`${id}c`} maskUnits="userSpaceOnUse" x=${cx} y=${cy} width="108" height="420">
        <image href=${`${MC}com_link_line_white.png`} x=${cx} y=${cy} width="108" height="408" />
        <svg x=${cx} y=${cy + 330} width="108" height="56" viewBox="0 330 108 20" preserveAspectRatio="none"><image href=${`${MC}com_link_line_white.png`} width="108" height="408" /></svg>
      </mask>
      <linearGradient id=${`${id}g`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity="0" /><stop offset=".35" stop-color="#fff" /><stop offset=".75" stop-color="#fff" /><stop offset="1" stop-color="#fff" stop-opacity="0" />
      </linearGradient>
      <mask id=${`${id}p`} maskUnits="userSpaceOnUse" x=${cx - 10} y="-60" width="130" height="520">
        <rect class="psm-pulse" x=${cx - 10} y="-460" width="130" height="420" fill=${`url(#${id}g)`} />
      </mask>
      <mask id=${`${id}t`} maskUnits="userSpaceOnUse" x=${kx + 50} y=${ky + 39} width="68" height="36">
        <image href=${`${MC}img_id_card_text.png`} x=${kx + 50} y=${ky + 39} width="68" height="36" />
      </mask>
    </defs>
    <g class="psm-plates">
      ${DIM.map((p, i) => html`<g key=${`d${i}`} class="psm-dim">
        <polygon points=${pts(quad(p, [0, 1, 0, 1]))} />
        ${p.tiles.map((t, j) => html`<polygon key=${j} class="psm-dim__tile" points=${pts(quad(p, t))} />`)}
      </g>`)}
      ${LIT.map((p, i) => html`<g key=${`l${i}`} class="psm-lit">
        <polygon points=${pts(p.quad)} />
        ${p.marks.map((m, j) => html`<polyline key=${j} class="psm-mark" points=${pts(m)} />`)}
      </g>`)}
    </g>
    <g class="psm-back">${sc.back.map(([k, x, y], i) => html`<${Fig} key=${`b${i}`} set=${set} kind=${k} x=${x} y=${y} i=${i} />`)}</g>
    <image class="psm-ship" href=${pic} x=${ship[0]} y=${ship[1]} width=${ship[2]} height=${ship[3]} onError=${onError} />
    <image class="psm-desc" href=${`${MC}${set}_desc.png`} x=${sc.desc[0]} y=${sc.desc[1]} width="88" height="72" />
    <g class="psm-front">${front.map(([k, x, y], i) => html`<${Fig} key=${`f${i}`} set=${set} kind=${k} x=${x} y=${y} i=${i + sc.back.length} />`)}</g>
    <g class="psm-thorns">${sc.thorns.map(([slot, flip, root, point], i) => html`<${Thorn} key=${i} set=${set} slot=${slot} flip=${flip} root=${root} point=${point} i=${i} />`)}
      ${(sc.flat || []).map(([name, x, y, w, h], i) => html`<g key=${`f${i}`} class="psm-thorn" style=${`--i:${i}`}><image href=${`${MC}${name}.png`} x=${x} y=${y} width=${w * 1.125} height=${h * 1.125} /></g>`)}</g>
    <g class="psm-crosses">${sc.crosses.map(([x, y], i) => html`<image key=${i} href=${cross} x=${x} y=${y} width=${48 * FIG} height=${28 * FIG} />`)}</g>
    <image class="psm-lettering" href=${`${MC}${set}_desc_text.png`} x="584" y="456" width=${204 * FIG} height=${84 * FIG} />
    <g class="psm-cable" style=${`--cable:${CABLE[difficulty] || CABLE.FUNNY}`}>
      <rect class="psm-cable__dim" x=${cx} y=${cy} width="108" height="420" mask=${`url(#${id}c)`} />
      <g mask=${`url(#${id}p)`}><rect class="psm-cable__lit" x=${cx} y=${cy} width="108" height="420" mask=${`url(#${id}c)`} /></g>
    </g>
    <g class="psm-card" style=${`transform-origin:${kx + 62}px ${ky + 100}px`}>
      <image href=${`${MC}${set}_id_card.png`} x=${kx} y=${ky} width="124" height="120" />
      <svg class="psm-ava" x=${kx - 6} y=${ky + 47} width="56.3" height="56.3" viewBox="0 0 64 64"><image href=${`${MC}img_fx_${set}_avatar.png`} width="128" height="128" /></svg>
      <rect x=${kx + 50} y=${ky + 39} width="68" height="36" fill=${tint} mask=${`url(#${id}t)`} />
    </g>
  </svg>`;
}

export function ProtocolScene({ difficulty }) {
  const pic = uiUrl(data.get('assets'), 'modeChoice/' + SET[difficulty] + '_rhodes_island');
  const [bad, setBad] = useState(null);
  return pic && pic !== bad
    ? html`<${EventScene} difficulty=${difficulty} pic=${pic} onError=${() => setBad(pic)} />`
    : html`<${Fallback} difficulty=${difficulty} />`;
}

const AY = '/ui-art-20261112-r1/img/official/hub/ac/ally/';
const ayImg = (f, cls) => html`<img class=${cls} src=${AY + f + '.png'} alt="" draggable="false" />`;
const LAP_MS = 5800;
const BLIP_MS = 1200;
const newBlip = (b) => ({ b, r: 60 + Math.random() * 140 });

export function RadarScene() {
  const root = useRef(null);
  const deg = useRef(null);
  const range = useRef(null);
  const blipEls = useRef([]);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const blips = [newBlip(40), newBlip(160), newBlip(285)];
    let rng = 2600 + Math.floor(Math.random() * 2600), nextJump = 0, nextStep = 0, raf = 0;
    const t0 = performance.now();
    const place = (k) => {
      const node = blipEls.current[k];
      if (!node) return;
      const a = (blips[k].b - 90) * Math.PI / 180;
      node.style.setProperty('--bx', (Math.cos(a) * blips[k].r).toFixed(1));
      node.style.setProperty('--by', (Math.sin(a) * blips[k].r).toFixed(1));
    };
    blips.forEach((_, k) => place(k));
    const frame = (now) => {
      const freeze = el.dataset.freeze;
      const a = freeze != null ? Number(freeze) : still ? 228 : ((now - t0) / LAP_MS * 360) % 360;
      el.style.setProperty('--a', a.toFixed(2) + 'deg');
      el.style.setProperty('--wake', Math.max(0, 0.15 + 0.85 * Math.cos((a - 10) * Math.PI / 180)).toFixed(3));
      blips.forEach((bp, k) => {
        const age = ((a - bp.b + 360) % 360) / 360 * LAP_MS;
        const node = blipEls.current[k];
        if (node) node.style.opacity = age < BLIP_MS ? (1 - age / BLIP_MS).toFixed(3) : '0';
        if (age > LAP_MS * 0.6 && !bp.moved && freeze == null && !still) { blips[k] = { ...newBlip((a + 40 + Math.random() * 250) % 360), moved: true }; place(k); }
        else if (age < BLIP_MS) bp.moved = false;
      });
      if (deg.current) deg.current.textContent = String(Math.round(a) % 360);
      if (now > nextStep && range.current && freeze == null) {
        if (now > nextJump) { rng = 2600 + Math.floor(Math.random() * 2600); nextJump = now + 1000 + Math.random() * 1400; }
        else rng += Math.random() < 0.6 ? 1 : 0;
        range.current.textContent = String(rng);
        nextStep = now + 250;
      }
      if (!still || freeze != null) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return html`<div class="ally-radar" ref=${root} aria-hidden="true">
    ${ayImg('bg_desc_left', 'ally-radar__map')}
    <i class="ally-radar__grid"></i>
    ${ayImg('img_desc_line_01', 'ally-radar__line ally-radar__line--l')}${ayImg('img_desc_line_02', 'ally-radar__brk ally-radar__brk--l')}
    ${ayImg('img_desc_line_02', 'ally-radar__brk ally-radar__brk--r')}${ayImg('img_desc_line_01', 'ally-radar__line ally-radar__line--r')}
    ${ayImg('bg_desc_02', 'ally-radar__tag ally-radar__tag--a')}${ayImg('bg_desc_02', 'ally-radar__tag ally-radar__tag--b')}
    ${ayImg('bg_desc_01', 'ally-radar__level')}${ayImg('img_desc_cross', 'ally-radar__x')}${ayImg('img_desc_text_lower', 'ally-radar__lower')}
    <div class="ally-radar__sweep">
      <i class="ally-radar__wake"></i>
      <i class="ally-radar__fan"></i>
    </div>
    ${[0, 1, 2].map((k) => html`<i key=${k} class="ally-radar__blip" ref=${(n) => { blipEls.current[k] = n; }}><i class="ally-radar__blipgrid"></i>${ayImg('highlight_point', 'ally-radar__blipdot')}</i>`)}
    ${ayImg('img_center_circle', 'ally-radar__ring')}
    <div class="ally-radar__sweep ally-radar__sweep--top"><i class="ally-radar__pointer">${ayImg('img_pointer_desc', 'ally-radar__pdesc')}</i></div>
    <i class="ally-radar__centre"></i>
    <div class="ally-radar__count">${ayImg('img_desc_count_bg', 'ally-radar__countbg')}
      <b class="ally-radar__num ally-radar__num--deg"><span ref=${deg}>228</span>${ayImg('img_desc_degree', 'ally-radar__degree')}</b>
      <b class="ally-radar__num ally-radar__num--range" ref=${range}>5109</b></div>
  </div>`;
}

/** 创建同盟's picture (5:26): create_room_left's fanned curves and their mirror, the plus emblem between the two brackets,
 *  the four diamonds, FORM AN ALLIANCE over it, the STRONGHOLD PROTOCOL / COLLABORATIVE SYSTEM plates under it, the logo plate
 *  in the corner. */
export function CreateArt() {
  return html`<span class="ally-art ally-art--create" aria-hidden="true">
    ${ayImg('room_select_create_logo', 'ally-art__logo')}
    ${ayImg('create_room_left', 'ally-art__curve ally-art__curve--l')}${ayImg('create_room_left', 'ally-art__curve ally-art__curve--r')}
    ${ayImg('room_select_img_startroom', 'ally-art__start')}
    ${['tl', 'tr', 'bl', 'br'].map((k) => html`<img key=${k} class=${`ally-art__dot ally-art__dot--${k}`} src=${AY + 'room_select_dot.png'} alt="" draggable="false" />`)}
    ${ayImg('room_select_create_left_line', 'ally-art__brk ally-art__brk--l')}${ayImg('room_select_create_left_line', 'ally-art__brk ally-art__brk--r')}
    ${ayImg('room_select_create_middleicon', 'ally-art__mid')}
    ${ayImg('room_select_create_text_01__tex', 'ally-art__t1')}${ayImg('room_select_create_text_02__tex', 'ally-art__t2')}
  </span>`;
}

/** 加入同盟's picture (5:26): the grey blocks at either end, five pairs of orange blocks (room_select_join_middle_block every
 *  60 px, each pair in front of the next), room_select_join_middle_block_mask fading their feet into the card, the target
 *  (room_select_join_triangle over room_select_join_blank with four room_select_join_ban) on the crosshair, the logo plate
 *  and the two captions. The crosshair's thin lines are not in the pack: drawn (OUR). */
export function JoinArt() {
  return html`<span class="ally-art ally-art--join" aria-hidden="true">
    <span class="ally-art__blocks">
      ${ayImg('room_select_join_left_block', 'ally-art__blk ally-art__blk--l')}
      ${[0, 1, 2, 3, 4].map((k) => html`<img key=${k} class="ally-art__blk ally-art__blk--m" style=${`--k:${k}`} src=${AY + 'room_select_join_middle_block.png'} alt="" draggable="false" />`)}
      ${ayImg('room_select_join_right_block', 'ally-art__blk ally-art__blk--r')}
      ${ayImg('room_select_join_middle_block_mask', 'ally-art__fade')}
    </span>
    <i class="ally-art__hair ally-art__hair--h"></i><i class="ally-art__hair ally-art__hair--v"></i>
    <i class="ally-art__hair ally-art__hair--t1"></i><i class="ally-art__hair ally-art__hair--t2"></i>
    <i class="ally-art__hair ally-art__hair--s1"></i><i class="ally-art__hair ally-art__hair--s2"></i>
    ${ayImg('room_select_join_logo__tex', 'ally-art__jlogo')}${ayImg('room_select_join_text_01', 'ally-art__jt1')}${ayImg('room_select_join_text_02__tex', 'ally-art__jt2')}
    ${ayImg('room_select_join_triangle', 'ally-art__tri')}
    <span class="ally-art__target">${ayImg('room_select_join_blank', 'ally-art__blank')}
      ${[0, 1, 2, 3].map((k) => html`<img key=${k} class=${`ally-art__ban ally-art__ban--${k}`} src=${AY + 'room_select_join_ban.png'} alt="" draggable="false" />`)}</span>
  </span>`;
}
