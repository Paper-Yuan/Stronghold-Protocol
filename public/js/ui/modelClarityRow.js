import { html, MicroLabel } from './components.js';
import { useStore } from '../store.js';
import { modelClarityStore, setModelClarity } from './modelClarity.js';
import { t } from '../../../shared/i18n.js';
export function ModelClarityRow() {
  const value = useStore(s => s.mode, Object.is, modelClarityStore);
  return html`<div class="set-row" data-testid="model-clarity"><span class="set-row__label">${t('模型清晰度')}<${MicroLabel}>MODEL CLARITY<//></span><div class="set-seg" role="radiogroup" aria-label=${t('模型清晰度')}>
    ${[['auto',t('自动')],['sharp',t('清晰优先')]].map(([id,label])=>html`<button key=${id} type="button" role="radio" aria-checked=${value===id?'true':'false'} class=${value===id?'is-on':''} onClick=${()=>setModelClarity(id)}>${t(label)}</button>`)}</div></div>
    <p class="set-hint">${t('自动：随负载调整清晰度。清晰优先：角色层最高3倍分辨率，不随负载降低；繁忙时精简特效与动画。更耗电、可能发热，仅保存在当前设备。')}</p>`;
}
