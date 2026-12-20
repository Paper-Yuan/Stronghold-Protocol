// 局内皮肤验收台：把真实 dev/game-mock 放进真机尺寸的 iframe 里并排看。
// 站点 CSP 只允许同源脚本，所以这段逻辑必须在外部文件里，不能内联。
const SIZES = [
  { id: '1920x1080', w: 1920, h: 1080, s: .42 },
  { id: '2560x1440', w: 2560, h: 1440, s: .32 },
  { id: '1280x720', w: 1280, h: 720, s: .62 },
  { id: '1125x2436', w: 1125, h: 2436, s: .26 },
  { id: '750x1334', w: 750, h: 1334, s: .4 },
  { id: '844x390', w: 844, h: 390, s: .72 },
];
const params = new URLSearchParams(location.search);
document.getElementById('phase').value = params.get('phase') || 'PREP';
document.getElementById('variant').value = params.get('variant') || 'shop';
const skinBtn = document.getElementById('skin');
const THEME = params.get('skin') || 'crimson-troupe';
const readSkin = () => { try { return (JSON.parse(localStorage.getItem('sp.pref.settings') || '{}').uiSkin) || 'neutral'; } catch { return 'neutral'; } };
const paintSkinBtn = () => { skinBtn.textContent = '皮肤：' + readSkin(); skinBtn.classList.toggle('on', readSkin() !== 'neutral'); };
document.getElementById('skinname').textContent = THEME;
paintSkinBtn();
skinBtn.addEventListener('click', () => {
  let cur = {}; try { cur = JSON.parse(localStorage.getItem('sp.pref.settings') || '{}'); } catch {}
  cur.uiSkin = readSkin() === 'neutral' ? THEME : 'neutral';
  localStorage.setItem('sp.pref.settings', JSON.stringify(cur));
  paintSkinBtn();
  reload();
});
const grid = document.getElementById('grid');
function reload() {
  const phase = document.getElementById('phase').value;
  const variant = document.getElementById('variant').value;
  const url = '/dev/game-mock.html?shot=1&phase=' + phase + '&variant=' + variant;
  grid.innerHTML = SIZES.map((s) => `
    <figure>
      <figcaption><b>${s.id}</b><a href="${url}" target="_blank" rel="noopener">新窗口真实尺寸 ↗</a></figcaption>
      <div class="frame" style="--w:${s.w}px;--h:${s.h}px;--s:${s.s}" ${s.h > s.w ? 'data-tall' : ''}>
        <iframe src="${url}" title="${s.id}" loading="eager" scrolling="no"></iframe>
      </div>
    </figure>`).join('');
}
document.getElementById('reload').addEventListener('click', reload);
document.getElementById('phase').addEventListener('change', reload);
document.getElementById('variant').addEventListener('change', reload);
reload();
