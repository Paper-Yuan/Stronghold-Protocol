import { useState } from '../../vendor/hooks.module.js';
import { html, Button } from '../ui/components.js';
import { data } from '../data.js';
import { useStore } from '../store.js';
import { diyRecord, diySlot } from '../../../shared/diy.js';
import { actions } from '../ui/gameActions.js';
import { t } from '../../../shared/i18n.js';

export function DiySelectionScreen() {
  const pub = useStore(s => s.match.public);
  const priv = useStore(s => s.match.private);
  const myId = useStore(s => s.me.playerId);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const rosterData = { chess: data.get('chess'), backups: data.get('backups') };
  const assigned = pub.diySelection[myId];
  const waiting = assigned !== null || !priv?.diy;
  const banned = new Set(priv?.diyBanned ?? []);
  const candidates = Object.entries(priv?.diy ?? {}).flatMap(([id, pick]) => {
    const tier = diySlot(id, rosterData)?.tier;
    const record = diyRecord(id, pick, { data: rosterData });
    return tier && record ? [{ id, tier, name: record.name, banned: banned.has(id) }] : [];
  });
  const checked = waiting ? assigned ?? [] : selected;
  const toggle = (id, on) => setSelected(prev => on ? prev.filter(slot => slot !== id) : [...prev, id]);
  const confirm = async () => {
    if (waiting || busy) return;
    setBusy(true);
    try { await actions.diyReady(checked); }
    finally { setBusy(false); }
  };
  return html`<div class="screen brief">
    <main class="brief__main" style="max-width:42rem;margin:auto;padding:1.5rem">
      <h2>${t('选择本局自选干员')}</h2>
      <p>${t('五本、六本各可携带最多 2 名。选中的干员会进入你本局的调度中心。')}</p>
      ${[5, 6].map(tier => {
        const group = candidates.filter(row => row.tier === tier);
        const count = group.filter(row => checked.includes(row.id)).length;
        return html`<fieldset key=${tier} style="margin:1rem 0;padding:.75rem">
          <legend>${t('{tier} 本候选　{count}/2', { tier, count })}</legend>
          ${group.length ? group.map(row => {
            const on = checked.includes(row.id);
            return html`<label key=${row.id} style="display:inline-block;margin:.4rem">
              <input type="checkbox" checked=${on} disabled=${waiting || busy || row.banned || (!on && count >= 2)}
                onChange=${() => toggle(row.id, on)} /> ${row.name}${row.banned ? t('（本局禁用）') : ''}
            </label>`;
          }) : html`<p>${t('没有配置该档候选。')}</p>`}
        </fieldset>`;
      })}
      ${pub.deadline ? html`<p>${t('超时将从每档可用候选中带入前 2 名。')}</p>` : null}
      <${Button} variant="primary" disabled=${waiting || busy} loading=${busy} onClick=${confirm}>
        ${waiting ? t('等待其他玩家') : t('确认编队')}
      <//>
    </main>
  </div>`;
}
