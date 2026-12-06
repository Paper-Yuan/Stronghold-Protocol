// Close information panels on a blank-area tap, without swallowing board input or scroll gestures.
export function installPanelDismiss({target=globalThis.document,root,getState,onClose}) {
  let press=null;
  const inside=e=>e.target?.closest?.('.dpanel,.edrawer,[role="dialog"],button,a,input,textarea,select,[role="button"],[contenteditable="true"]');
  const down=e=>{
    press=null;
    const state=getState();
    if((e.button!=null&&e.button!==0)||(!state.detail&&!state.drawer)||state.drag||state.facing||state.settingsOpen||state.exitOpen||!root()?.contains(e.target)||inside(e))return;
    press={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  const up=e=>{
    const p=press;press=null;
    if(!p||p.id!==e.pointerId||Math.hypot(e.clientX-p.x,e.clientY-p.y)>8||!root()?.contains(e.target)||inside(e))return;
    onClose();
  };
  const cancel=()=>{press=null;};
  target.addEventListener('pointerdown',down,true);target.addEventListener('pointerup',up,true);target.addEventListener('pointercancel',cancel,true);
  return()=>{target.removeEventListener('pointerdown',down,true);target.removeEventListener('pointerup',up,true);target.removeEventListener('pointercancel',cancel,true);};
}
