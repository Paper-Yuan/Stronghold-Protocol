const SIZES = [
  { w: 1920, h: 1080, s: 0.5 },
  { w: 1334, h: 750, s: 0.62 },
  { w: 792, h: 360, s: 1 },
  { w: 667, h: 375, s: 1 },
];
try {
  const p = JSON.parse(localStorage.getItem('sp.pref.settings') || '{}') || {};
  p.uiSkin = 'p3r';
  localStorage.setItem('sp.pref.settings', JSON.stringify(p));
} catch (e) {}
document.getElementById('grid').innerHTML = SIZES.map(({ w, h, s }) => `
  <div>
    <h2>${w} × ${h}</h2>
    <div class="frame" style="width:${w * s}px;height:${h * s}px" data-w="${w}" data-h="${h}">
      <iframe src="/dev/game-mock.html?phase=PREP&variant=shop&shot=1" style="width:${w}px;height:${h}px;transform:scale(${s})"></iframe>
    </div>
  </div>`).join('');
