import {providers,preferences,hasKey,setPreferences} from './ai.js';
import {esc,icon,option} from './ui.js';

export function openAISettings(){
  const dialog=document.querySelector('#ai-settings'),prefs=preferences(),ids=Object.keys(providers);
  if(dialog.open)return;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="ai-title">AI 辨識設定</h2><button type="button" class="icon-btn" id="ai-close" aria-label="關閉 AI 設定">${icon('x')}</button></div>
  <div class="dialog-scroll">
    <form id="ai-form"><label class="field">收據辨識服務<select name="provider">${option('local','本機 OCR',prefs.active)}${ids.map(id=>option(id,providers[id].name,prefs.active)).join('')}</select></label>
    <p class="note">設定與個人 API Key 會記住在目前瀏覽器本機（不會傳送至 Supabase 或 GitHub）。雲端辨識採結構化 JSON 擷取與高解析度圖片分析（temperature 0），搭配支援圖片的視覺模型（如 Gemini Flash 或 Qwen VL）精準度最高；共用裝置離開前請勾選「清除此金鑰」。</p>
    ${ids.map(id=>`<section class="groupbox"><div class="spread"><h3>${providers[id].name}${hasKey(id)?' <span class="key-badge">已儲存金鑰</span>':''}</h3><a class="mini" target="_blank" rel="noopener noreferrer" href="${providers[id].keys}"><span>取得金鑰</span>${icon('external-link',14)}</a></div>
    <label class="field">API Key<input name="key-${id}" type="password" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="${hasKey(id)?'已儲存金鑰，留白可沿用':'輸入此服務的金鑰'}"></label>
    ${hasKey(id)?`<label class="pick"><input type="checkbox" name="remove-${id}">清除此金鑰</label>`:''}
    <label class="field">視覺模型 ID<input name="model-${id}" maxlength="160" autocomplete="off" spellcheck="false" value="${esc(prefs.models[id])}"></label></section>`).join('')}
    <p class="error" id="ai-error" role="alert"></p><div class="actions"><button type="submit" class="primary">儲存設定</button></div></form>
  </div>`;
  dialog.querySelector('#ai-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{dialog.replaceChildren();},{once:true});
  dialog.querySelector('form').onsubmit=ev=>{
    ev.preventDefault();
    const f=new FormData(ev.target),models={},changed={},removed=new Set();
    for(const id of ids){models[id]=f.get('model-'+id);changed[id]=f.get('key-'+id);if(f.has('remove-'+id))removed.add(id);}
    try{setPreferences(f.get('provider'),models,changed,removed);dialog.close();window.dispatchEvent(new Event('circle-ai-settings'));}
    catch(err){dialog.querySelector('#ai-error').textContent=err.message;}
  };
  dialog.showModal();
  const scroll=dialog.querySelector('.dialog-scroll');
  if(scroll)scroll.scrollTop=0;
}
