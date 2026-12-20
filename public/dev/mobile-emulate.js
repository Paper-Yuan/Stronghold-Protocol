// public/dev/mobile-emulate.js — 手机环境补丁（临时实机检查用）
//
// 目的：在桌面 Chrome 里把游戏放进一个 667×375 之类的**手机视口**里跑，并让 `ui/device.js` 的特性检测
// 读成「触摸 + 粗指针」。桌面 Chrome 的 matchMedia 不是脚本能改的，所以在应用脚本之前注入这一份：
// `matchMedia('(pointer: coarse)')` 之类一律 true、`fine/hover` 一律 false，`navigator.maxTouchPoints` 与
// `'ontouchstart' in window` 也补上。其它查询（prefers-reduced-motion 等）照旧走浏览器自己的实现。
(function installMobileEmulation() {
  const COURSE = ['any-pointer: coarse', 'pointer: coarse'];
  const FINE = ['any-pointer: fine', 'pointer: fine', 'any-hover: hover', 'hover: hover'];
  const orig = typeof window.matchMedia === 'function' ? window.matchMedia.bind(window) : null;
  const fake = (q, matches) => ({
    matches, media: String(q), onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    dispatchEvent() { return false; },
  });
  window.matchMedia = function matchMedia(q) {
    const s = String(q || '').toLowerCase();
    if (COURSE.some((x) => s.includes(x))) return fake(q, true);
    if (FINE.some((x) => s.includes(x))) return fake(q, false);
    return orig ? orig(q) : fake(q, false);
  };
  try { Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 }); } catch { /* ignore */ }
  try { Object.defineProperty(window, 'ontouchstart', { configurable: true, get: () => null }); } catch { /* ignore */ }
  try {
    Object.defineProperty(window, 'orientation', { configurable: true, get: () => 90 });
  } catch { /* ignore */ }
})();
