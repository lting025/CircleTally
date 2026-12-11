import {esc} from './ui.js';

export const isValidAdClient=id=>typeof id==='string'&&/^ca-pub-\d{10,20}$/.test(id.trim());

let scriptLoaded=false;

function ensureAdScript(client){
  if(scriptLoaded||document.querySelector('script[data-adsense-client]')||document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'))return;
  scriptLoaded=true;
  const s=document.createElement('script');
  s.async=true;
  s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(client);
  s.crossOrigin='anonymous';
  s.dataset.adsenseClient=client;
  document.head.append(s);
}

function renderSlot(host,client,slot,variant){
  if(!host)return;
  const cleanClient=String(client??'').trim();
  const cleanSlot=String(slot??'').trim();
  if(isValidAdClient(cleanClient)){
    ensureAdScript(cleanClient);
    if(/^\d{6,20}$/.test(cleanSlot)){
      host.hidden=false;
      host.innerHTML=`<span class="ad-label">廣告</span><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(cleanClient)}" data-ad-slot="${esc(cleanSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try{(window.adsbygoogle=window.adsbygoogle||[]).push({});}catch{}
      return;
    }
    host.hidden=true;
    host.replaceChildren();
    return;
  }
  host.hidden=false;
  const title=variant==='sidebar'?'側欄廣告預留位':'底部橫幅廣告預留位';
  const desc=variant==='sidebar'?'於 config.js 填入 adsense.sidebarSlot 啟用':'於 config.js 填入 AdSense 發布商與單元 ID 即可顯示廣告';
  host.innerHTML=`<div class="ad-placeholder"><span class="ad-label">${title}</span><span class="ad-hint">${desc}</span></div>`;
}

export function initAds(config={}){
  renderSlot(document.querySelector('#ad-slot-sidebar'),config?.client,config?.sidebarSlot,'sidebar');
  renderSlot(document.querySelector('#ad-slot-footer'),config?.client,config?.footerSlot,'footer');
}
