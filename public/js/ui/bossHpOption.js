import {useEffect,useState} from '../../vendor/hooks.module.js';
import {html,Button} from './components.js';
import { t } from '../../../shared/i18n.js';
export function BossHpOption({room,host,busy,online,onApply}) {
  const percent=room.bossHpBonusPercent||0;
  const [value,setValue]=useState(String(percent));
  useEffect(()=>setValue(String(percent)),[percent]);
  const parsed=Number(value),valid=value.trim()!==''&&Number.isInteger(parsed)&&parsed>=0&&parsed<=10000;
  const disabled=!host||!!busy||!online||room.inMatch||room.bossHpBonusSupported!==true;
  return html`<div class="rs-opt rs-opt--boss-hp" data-testid="boss-hp-option" style="flex-direction:column;align-items:stretch;gap:8px;padding:6px 0">
    <span style="white-space:normal">${t('Boss 血量增幅')}<small>${t('当前 +{percent}% · +100% 为原血量的 2 倍', { percent })}</small></span>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:nowrap">
      <input aria-label=${t('Boss血量增加百分比')} type="number" min="0" max="10000" step="1" value=${value} disabled=${disabled}
        style="order:0;flex:1;min-width:0;width:100px;height:32px;background:#111b18;color:inherit;border:1px solid #397e6b;padding:4px 8px;font:inherit" onInput=${e=>setValue(e.currentTarget.value)}/><span>%</span>
      <button type="button" class="btn btn--secondary btn--sm" style="flex:none;min-height:32px" disabled=${disabled||!valid||parsed===percent} onClick=${()=>onApply(parsed)}><span class="btn__label">${t('应用')}</span></button>
    </div>
  </div>`;
}
