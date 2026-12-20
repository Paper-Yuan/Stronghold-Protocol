// public/dev/mobile-frame.js — 手机视口外壳的逻辑（临时实机检查用；见 mobile-frame.html）
const q = new URLSearchParams(location.search);
const w = Math.max(320, Math.round(Number(q.get('w')) || 667));
const h = Math.max(240, Math.round(Number(q.get('h')) || 375));
const stage = document.getElementById('stage');
stage.style.width = `${w}px`;
stage.style.height = `${h}px`;
document.getElementById('meta').textContent = `phone viewport ${w}×${h} · touch/coarse emulated`;
const src = await (await fetch('/', { cache: 'no-store' })).text();
const patched = src.replace('<head>', '<head>\n  <script src="/dev/mobile-emulate.js"></script>');
const frame = document.createElement('iframe');
frame.id = 'phone';
frame.setAttribute('allow', 'autoplay; fullscreen; gamepad');
stage.append(frame);
const doc = frame.contentDocument;
doc.open();
doc.write(patched);
doc.close();
globalThis.__PHONE__ = { w, h, frame, win: () => frame.contentWindow };
