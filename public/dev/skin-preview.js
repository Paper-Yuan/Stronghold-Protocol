// public/dev/skin-preview.js — 双皮肤并排对照 + 实时几何差异检测（CSP 同源脚本）
// 隔离原则：绝不读写用户的 localStorage['sp.pref.settings']，只操作两个预览 iframe 内的 DOM 属性。
const SELECTOR = [
  '.gm', '.gtop', '.gtop__left', '.gtop__center', '.gtop__right',
  '.gtop__iconbtn', '.enemybtn', '.countdown', '.readybtn',
  '.team', '.team__row', '.bstrip', '.bstrip-scroll', '.bslot',
  '.gm__corner', '.gm__gear', '.gm__effects', '.effect',
  '.shopbar', '.shopbar__row', '.shopbar__tools', '.shopbar__remain',
  '.shopbar__cards', '.shopbar__item', '.lvcard', '.scard', '.scard__ice',
  '.funds', '.funds__hex', '.funds__num', '.funds__label', '.funds__collapse',
  '.shopbar-tab', '.shopbar-tab__btn', '.toolbtn',
  '.modal__box', '.modal__head', '.modal__body', '.modal__actions',
  '.dpanel', '.bpop', '.draft', '.draft__main', '.settle',
].join(', ');
const VARIANT_EXPECT = {
  shop: '.shopbar__row .scard',
  frozen: '.scard.is-frozen',
  collapsed: '.shopbar-tab',
  detail: '.dpanel',
  reward: '.shopbar',
  settings: '.modal__box',
  'solo,paused': '.gm',
};
const TOL = 0.5;
const SKIN_TOKEN = '--sk-bone';

const $ = (id) => document.getElementById(id);
const vpSel = $('vp');
const phaseSel = $('phase');
const variantSel = $('variant');
const modeBtn = $('modeBtn');
const boxBtn = $('boxBtn');
const checkBtn = $('checkBtn');
const exportBtn = $('exportBtn');
const leftFrame = $('leftFrame');
const rightFrame = $('rightFrame');
const leftIf = $('left');
const rightIf = $('right');

let classic = false;
let showBoxes = false;
let lastReport = null;
let reloadSeq = 0;
let leftLoadedSeq = 0;
let rightLoadedSeq = 0;
let bothStableSeq = 0;
let settleTimer = null;

function bothFramesLoaded() {
  return reloadSeq > 0 && leftLoadedSeq === reloadSeq && rightLoadedSeq === reloadSeq;
}

function bothFramesReady() {
  return bothFramesLoaded() && bothStableSeq === reloadSeq;
}

function syncButtons() {
  checkBtn.disabled = !bothFramesReady();
  exportBtn.disabled = !bothFramesReady() || !lastReport || lastReport.seq !== reloadSeq;
}

function parseVp() {
  const [w, h] = vpSel.value.split('x').map(Number);
  return { w: w || 1280, h: h || 720 };
}

function applyScale() {
  const { w, h } = parseVp();
  for (const frame of [leftFrame, rightFrame]) {
    frame.style.setProperty('--w', String(w));
    frame.style.setProperty('--h', String(h));
    frame.style.setProperty('--wpx', `${w}px`);
    frame.style.setProperty('--hpx', `${h}px`);
    const s = Math.max(0.1, frame.clientWidth / w);
    frame.style.setProperty('--s', String(s));
  }
}

function applyPreviewAttrs(doc, skin) {
  if (!doc?.body) return;
  const active = skin === 'neutral' ? null : skin;
  for (const link of doc.querySelectorAll('link[data-skin-sheet]')) {
    const off = link.getAttribute('data-skin-sheet') !== active;
    if (link.sheet) link.sheet.disabled = off;
    else link.disabled = off;
  }
  if (!active) doc.body.removeAttribute('data-ui-skin');
  else doc.body.setAttribute('data-ui-skin', active);
  for (const root of doc.querySelectorAll('.gm, .draft, .settle')) {
    if (classic) root.removeAttribute('data-ui');
    else root.setAttribute('data-ui', 'iso');
  }
}

function readSkinToken(doc) {
  if (!doc?.body || !doc.defaultView) return '';
  return doc.defaultView.getComputedStyle(doc.body).getPropertyValue(SKIN_TOKEN).trim();
}

function paintBoxes(doc, on, badSet) {
  if (!doc) return;
  doc.getElementById('sp-box-style')?.remove();
  for (const el of doc.querySelectorAll('[data-sp-bad]')) el.removeAttribute('data-sp-bad');
  if (!on) return;
  const st = doc.createElement('style');
  st.id = 'sp-box-style';
  st.textContent = `${SELECTOR} { outline: 1px dashed rgba(107,226,182,.45) !important; outline-offset: -1px !important; }
    [data-sp-bad="1"] { outline: 2px solid #ff5d5d !important; }`;
  doc.head.appendChild(st);
  if (badSet) {
    const seen = new Map();
    for (const el of doc.querySelectorAll(SELECTOR)) {
      const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
      const base = `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
      const idx = seen.get(base) || 0;
      seen.set(base, idx + 1);
      if (badSet.has(`${base}[${idx}]`)) el.setAttribute('data-sp-bad', '1');
    }
  }
}

function isTargetVisible(doc, selector) {
  const el = doc?.querySelector(selector);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function expectedSelector() {
  if (phaseSel.value === 'BAND_DRAFT') return '.draft';
  if (phaseSel.value === 'FINAL_ASSAULT' || phaseSel.value === 'COMBAT') return '.gm';
  return VARIANT_EXPECT[variantSel.value] || '.gm';
}

function collect(doc) {
  const out = [];
  const seen = new Map();
  for (const el of doc.querySelectorAll(SELECTOR)) {
    const r = el.getBoundingClientRect();
    const cs = doc.defaultView.getComputedStyle(el);
    if (r.width === 0 && r.height === 0 && cs.display === 'none') continue;
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
    const base = `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
    const idx = seen.get(base) || 0;
    seen.set(base, idx + 1);
    out.push({
      key: `${base}[${idx}]`,
      x: r.left, y: r.top, w: r.width, h: r.height,
      overflowX: el.scrollWidth > el.clientWidth + 1,
      vis: cs.visibility,
    });
  }
  return out;
}

function resetReport(msg) {
  lastReport = null;
  $('passN').textContent = '-';
  $('diffN').textContent = '-';
  $('ovfN').textContent = '-';
  $('rows').innerHTML = '';
  $('note').textContent = msg;
  syncButtons();
}

function rectsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x.key !== y.key) return false;
    if (Math.abs(x.x - y.x) > TOL || Math.abs(x.y - y.y) > TOL || Math.abs(x.w - y.w) > TOL || Math.abs(x.h - y.h) > TOL) {
      return false;
    }
  }
  return true;
}

function startSettlePoll(seq) {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  const startedAt = Date.now();
  let prevLeft = null;
  let prevRight = null;
  const tick = () => {
    if (seq !== reloadSeq) return;
    if (!bothFramesLoaded()) { settleTimer = setTimeout(tick, 180); return; }
    const ld = leftIf.contentDocument;
    const rd = rightIf.contentDocument;
    if (!ld || !rd || ld.readyState !== 'complete' || rd.readyState !== 'complete') {
      settleTimer = setTimeout(tick, 180);
      return;
    }
    applyPreviewAttrs(ld, 'neutral');
    applyPreviewAttrs(rd, 'crimson-troupe');
    const expectSel = expectedSelector();
    if (!isTargetVisible(ld, expectSel) || !isTargetVisible(rd, expectSel)) {
      $('note').textContent = `等待目标元素 ${expectSel} 可见...`;
      settleTimer = setTimeout(tick, 180);
      return;
    }
    const curLeft = collect(ld);
    const curRight = collect(rd);
    const lKeys = curLeft.map((n) => n.key).join('|');
    const rKeys = curRight.map((n) => n.key).join('|');
    const leftStable = prevLeft && rectsEqual(prevLeft, curLeft);
    const rightStable = prevRight && rectsEqual(prevRight, curRight);
    const elapsed = Date.now() - startedAt;
    if (leftStable && rightStable && !hasActiveAnimations(ld) && !hasActiveAnimations(rd) && lKeys === rKeys && curLeft.length > 0) {
      bothStableSeq = seq;
      $('note').textContent = `双帧已进入同一稳定态（${curLeft.length} 组件），点击「检测差异」（阈值 ≤ 0.5 CSS px）`;
      syncButtons();
      return;
    }
    prevLeft = curLeft;
    prevRight = curRight;
    if (elapsed > 8000) {
      bothStableSeq = 0;
      $('note').textContent = '等待稳定超时（双帧未进入稳定态），禁止判定通过';
      syncButtons();
      return;
    }
    $('note').textContent = lKeys !== rKeys ? '等待双帧异步状态同步...' : '等待双帧入场动画与布局稳定...';
    settleTimer = setTimeout(tick, 260);
  };
  settleTimer = setTimeout(tick, 320);
}

function reload() {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  reloadSeq += 1;
  leftLoadedSeq = 0;
  rightLoadedSeq = 0;
  bothStableSeq = 0;
  resetReport('加载中...');
  const phase = phaseSel.value;
  const variant = encodeURIComponent(variantSel.value);
  const url = `/dev/game-mock.html?shot=1&phase=${phase}&variant=${variant}&seq=${reloadSeq}`;
  leftIf.src = url;
  rightIf.src = url;
  applyScale();
}

function onFrameLoad(side) {
  const iframe = side === 'left' ? leftIf : rightIf;
  const doc = iframe.contentDocument;
  const href = doc?.location?.href || '';
  const urlSeq = Number(new URL(href, location.origin).searchParams.get('seq') || 0);
  if (urlSeq !== reloadSeq) return;
  if (side === 'left') leftLoadedSeq = urlSeq;
  else rightLoadedSeq = urlSeq;

  applyPreviewAttrs(doc, side === 'left' ? 'neutral' : 'crimson-troupe');
  const root = doc?.querySelector('.gm, .draft, .settle');
  if (side === 'left') {
    $('leftMeta').textContent = root ? `data-ui=${root.getAttribute('data-ui') || 'null'}` : '';
  } else {
    const token = readSkinToken(doc);
    $('rightMeta').textContent = `${root ? `data-ui=${root.getAttribute('data-ui') || 'null'} · ` : ''}data-ui-skin=crimson-troupe · ${SKIN_TOKEN}=${token || 'MISSING'}`;
  }
  paintBoxes(doc, showBoxes, null);
  syncButtons();
  if (bothFramesLoaded()) startSettlePoll(urlSeq);
}

function hasActiveAnimations(doc) {
  if (!doc || typeof doc.getAnimations !== 'function') return false;
  return doc.getAnimations().some((a) => {
    if (a.playState !== 'running') return false;
    const target = a.effect?.target;
    if (!target || typeof target.matches !== 'function') return false;
    return target.matches('.gtop, .shopbar, .shopbar__row, .dpanel, .modal__box, .gm, .draft, .settle');
  });
}

function runCheck() {
  if (!bothFramesReady()) {
    resetReport('未就绪（本轮双帧尚未进入稳定态），禁止判定通过');
    return;
  }
  const ld = leftIf.contentDocument;
  const rd = rightIf.contentDocument;
  if (!ld || !rd || ld.readyState !== 'complete' || rd.readyState !== 'complete') {
    resetReport('未就绪（iframe 文档未完成），禁止判定通过');
    return;
  }
  applyPreviewAttrs(ld, 'neutral');
  applyPreviewAttrs(rd, 'crimson-troupe');
  void ld.body.offsetHeight;
  void rd.body.offsetHeight;

  const expectSel = expectedSelector();
  if (!isTargetVisible(ld, expectSel) || !isTargetVisible(rd, expectSel)) {
    resetReport(`未就绪（目标 ${expectSel} 尚不可见），禁止判定通过`);
    return;
  }
  if (hasActiveAnimations(rd)) {
    resetReport('页面仍在播放入场动画（未稳定），禁止判定通过');
    return;
  }
  const leftToken = readSkinToken(ld);
  const rightToken = readSkinToken(rd);
  if (ld.body.getAttribute('data-ui-skin') === 'crimson-troupe' || leftToken !== '') {
    resetReport(`左帧皮肤污染（${SKIN_TOKEN}=${leftToken}），禁止判定通过`);
    return;
  }
  if (rd.body.getAttribute('data-ui-skin') !== 'crimson-troupe' || !rightToken) {
    resetReport(`右帧皮肤样式未生效（${SKIN_TOKEN}=${rightToken || 'EMPTY'}），禁止判定通过`);
    return;
  }

  // Same-document, same-JS-turn comparison on right iframe so independent iframe timers
  // (e.g. .enemybtn.is-grey -> .is-wide) cannot produce transient missing/extra false positives,
  // while real CSS-induced missing/extra/diff/overflow remain 100% detectable.
  applyPreviewAttrs(rd, 'neutral');
  void rd.body.offsetHeight;
  const base = collect(rd);
  const rdNeutralToken = readSkinToken(rd);
  applyPreviewAttrs(rd, 'crimson-troupe');
  void rd.body.offsetHeight;
  const skin = collect(rd);
  if (rdNeutralToken !== '') {
    resetReport(`默认态存在皮肤变量残留（${SKIN_TOKEN}=${rdNeutralToken}），禁止判定通过`);
    return;
  }
  if (base.length === 0 || skin.length === 0) {
    resetReport('0 组件，禁止判定通过');
    return;
  }

  const bMap = new Map(base.map((n) => [n.key, n]));
  const sMap = new Map(skin.map((n) => [n.key, n]));
  const rows = [];
  const badSet = new Set();
  let pass = 0;
  let diffN = 0;
  let ovfN = 0;

  for (const [k, b] of bMap) {
    const s = sMap.get(k);
    if (!s) {
      diffN++; badSet.add(k);
      rows.push({ key: k, dx: '-', dy: '-', dw: '-', dh: '-', status: 'missing-in-skin' });
      continue;
    }
    const dx = +(s.x - b.x).toFixed(2);
    const dy = +(s.y - b.y).toFixed(2);
    const dw = +(s.w - b.w).toFixed(2);
    const dh = +(s.h - b.h).toFixed(2);
    const ovf = !b.overflowX && s.overflowX;
    const hiddenFlip = b.vis !== 'hidden' && s.vis === 'hidden' && !k.includes('scard__ice');
    const isDiff = Math.abs(dx) > TOL || Math.abs(dy) > TOL || Math.abs(dw) > TOL || Math.abs(dh) > TOL;
    if (isDiff || ovf || hiddenFlip) {
      if (isDiff || hiddenFlip) diffN++;
      if (ovf) ovfN++;
      badSet.add(k);
      const status = [isDiff && 'diff', ovf && 'overflow', hiddenFlip && 'hidden-flip'].filter(Boolean).join('+');
      rows.push({ key: k, dx, dy, dw, dh, status });
    } else {
      pass++;
    }
  }
  for (const k of sMap.keys()) {
    if (!bMap.has(k)) {
      diffN++; badSet.add(k);
      rows.push({ key: k, dx: '-', dy: '-', dw: '-', dh: '-', status: 'extra-in-skin' });
    }
  }

  $('passN').textContent = String(pass);
  $('diffN').textContent = String(diffN);
  $('ovfN').textContent = String(ovfN);
  $('note').textContent = diffN === 0 && ovfN === 0 ? `全部通过（${pass} 组件，≤ 0.5 px，${SKIN_TOKEN}=${rightToken}）` : '存在差异，已在右侧红框标出';
  $('rows').innerHTML = rows.map((r) => `<tr class="is-diff"><td>${r.key}</td><td>${r.dx}</td><td>${r.dy}</td><td>${r.dw}</td><td>${r.dh}</td><td>${r.status}</td></tr>`).join('')
    || '<tr><td colspan="6">0 差异（全部组件误差 ≤ 0.5 CSS px）</td></tr>';
  paintBoxes(rd, showBoxes || badSet.size > 0, badSet);
  lastReport = {
    seq: reloadSeq,
    vp: vpSel.value,
    mode: classic ? 'classic' : 'iso',
    phase: phaseSel.value,
    variant: variantSel.value,
    expectSel,
    leftToken,
    rightToken,
    baseCount: base.length,
    skinCount: skin.length,
    pass,
    diffN,
    ovfN,
    rows,
  };
  syncButtons();
}

modeBtn.addEventListener('click', () => {
  classic = !classic;
  modeBtn.textContent = `壳：${classic ? '经典' : 'ISO'}`;
  modeBtn.classList.toggle('on', classic);
  reload();
});
boxBtn.addEventListener('click', () => {
  showBoxes = !showBoxes;
  boxBtn.classList.toggle('on', showBoxes);
  paintBoxes(leftIf.contentDocument, showBoxes, null);
  paintBoxes(rightIf.contentDocument, showBoxes, null);
});
checkBtn.addEventListener('click', runCheck);
exportBtn.addEventListener('click', () => {
  if (!bothFramesLoaded() || !lastReport || lastReport.seq !== reloadSeq) {
    $('note').textContent = '请等待本轮双帧加载完成并执行检测后再导出';
    syncButtons();
    return;
  }
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `skin-diff-${vpSel.value}-${phaseSel.value}.json`;
  a.click();
});
for (const el of [vpSel, phaseSel, variantSel]) el.addEventListener('change', reload);
leftIf.addEventListener('load', () => onFrameLoad('left'));
rightIf.addEventListener('load', () => onFrameLoad('right'));
window.addEventListener('resize', applyScale);
reload();
