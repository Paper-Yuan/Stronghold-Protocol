import { useEffect, useState } from '../../vendor/hooks.module.js';
import { html, Button, Modal } from './components.js';
import { useStore, store, selectRoute } from '../store.js';
import { currentNode } from '../federation.js';
import { APP_VERSION } from '../../../shared/constants.js';
import { toast } from './toasts.js';
import { t } from '../../../shared/i18n.js';

const SEEN='sp-player-notice-seen-v1', listeners=new Set();
let panel='',cached=null,lastFetch=0,memorySeen='';
const emit=()=>{for(const fn of listeners)fn(panel);};
function open(value){panel=value;emit();}
function key(n){return n?`${n.revision}:${n.title}:${n.text}`:'';}
function seen(){try{return localStorage.getItem(SEEN)||memorySeen;}catch{return memorySeen;}}
function mark(n){memorySeen=key(n);try{localStorage.setItem(SEEN,memorySeen);}catch{}}
async function notice(force=false){
  if(!force&&Date.now()-lastFetch<30000)return cached;
  lastFetch=Date.now();
  const r=await fetch('/accounts/player-notice',{credentials:'same-origin',cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(10000)});
  if(!r.ok)throw Error('公告暂时无法加载');
  const d=await r.json();cached=d.notice||null;return cached;
}
export function FeedbackButton(){return html`<${Button} variant="secondary" size="sm" onClick=${()=>open('feedback')} title=${t('反馈游戏问题或建议')}>${t('问题反馈')}<//>`;}
export function NoticeButton(){return html`<${Button} variant="ghost" size="sm" onClick=${async()=>{try{await notice(true);open('notice');}catch(e){toast(e.message,'warn');}}}>${t('公告')}<//>`;}

export function PlayerSupport(){
  const [which,setWhich]=useState(panel),[entry,setEntry]=useState(cached),[text,setText]=useState(''),[contact,setContact]=useState(''),[category,setCategory]=useState('bug'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const route=useStore(selectRoute);
  useEffect(()=>{const fn=v=>{setWhich(v);setEntry(cached);setError('');};listeners.add(fn);return()=>listeners.delete(fn);},[]);
  useEffect(()=>{
    let gone=false;const notBefore=Date.now()+1500;
    const check=async()=>{if(Date.now()<notBefore||document.hidden||document.querySelector('dialog[open]')||!['title','lobby'].includes(selectRoute(store.get()))||panel)return;
      try{const n=await notice();if(!gone&&n&&key(n)!==seen()&&['title','lobby'].includes(selectRoute(store.get()))&&!panel){setEntry(n);open('notice');}}catch{/* A support outage never blocks entering the game. */}};
    const timer=setTimeout(check,1500),observer=new MutationObserver(check);
    observer.observe(document.body,{childList:true});window.addEventListener('focus',check);
    return()=>{gone=true;clearTimeout(timer);observer.disconnect();window.removeEventListener('focus',check);};
  },[route]);
  useEffect(()=>{if(which==='notice'&&entry)mark(entry);},[which,entry]);
  const close=()=>{if(!busy)open('');};
  const submit=async e=>{
    e.preventDefault();if(busy)return;setBusy(true);setError('');
    try{const s=store.get();const r=await fetch('/accounts/feedback',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-SP-Account':'1'},
      body:JSON.stringify({text,contact,category,playerName:s.me?.name||'',node:currentNode(),room:s.room?.code||'',version:APP_VERSION}),signal:globalThis.AbortSignal?.timeout?.(15000)});
      const d=await r.json();if(!r.ok)throw Error(d.error||'提交失败');setText('');setContact('');open('');toast(t('反馈已提交，感谢你的帮助。'),'success');
    }catch(e){setError(e.message||t('网络异常，请稍后再试'));}finally{setBusy(false);}
  };
  const inputStyle={width:'100%',padding:'10px',border:'1px solid #365a50',background:'#101d1a',color:'#d7eee3',borderRadius:'3px',font:'inherit'};
  return html`<${Modal} class="sp-player-support-dialog" open=${which==='notice'} title=${entry?.title||t('服务器公告')} micro="SERVER NOTICE" width="560px" onClose=${close}
    actions=${html`<${Button} onClick=${close}>${t('我知道了')}<//>`}>
    <p style=${{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:'1.9'}}>${entry?.text||t('暂无公告')}</p>
    <p class="muted" style=${{fontSize:'12px'}}>${t('公告有新内容时才会再次自动显示，也可以在大厅左上角主动查看。')}</p>
  <//>
  <${Modal} class="sp-player-support-dialog" open=${which==='feedback'} title=${t('问题反馈')} micro="PLAYER FEEDBACK" width="560px" onClose=${close} closeOnBackdrop=${!busy}>
    <form onSubmit=${submit} style=${{display:'grid',gap:'14px'}}>
      <label>${t('反馈类型')}<select style=${inputStyle} value=${category} onChange=${e=>setCategory(e.currentTarget.value)}><option value="bug">${t('游戏问题')}</option><option value="suggestion">${t('建议')}</option><option value="other">${t('其他')}</option></select></label>
      <label>${t('问题描述')}<textarea style=${{...inputStyle,minHeight:'140px',resize:'vertical'}} required minLength="5" maxLength="1500" value=${text} onInput=${e=>setText(e.currentTarget.value)} placeholder=${t('请描述遇到的问题、发生步骤及大致时间（5～1500 字）')}></textarea></label>
      <label>${t('联系方式（可选）')}<input style=${inputStyle} maxLength="80" value=${contact} onInput=${e=>setContact(e.currentTarget.value)} placeholder=${t('QQ 等，方便管理员联系你')} /></label>
      <p class="muted" style=${{fontSize:'12px',margin:0}}>${t('反馈仅供管理员查看，请勿填写密码或密钥。每分钟可提交一次。')}</p>
      ${error?html`<p role="alert" style=${{color:'#f79b8e'}}>${error}</p>`:null}
      <${Button} type="submit" disabled=${busy}>${busy?t('提交中…'):t('提交反馈')}<//>
    </form>
  <//>`;
}
