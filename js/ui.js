export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const option=(value,label,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;

const icons={
  plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',
  'chevron-right':'<path d="m9 18 6-6-6-6"/>',
  'arrow-right':'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  'external-link':'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  sliders:'<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
  search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>'
};

export function icon(name,size=16){
  const path=icons[name]??'';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

let timer;
export function notify(s) {const t=$('#toast');t.textContent=s;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4500);}
export function error(msg) {$('#dialog-error').textContent=msg;}
export function modal(title,html) {
  const d=$('#dialog');$('#dialog-title').textContent=title;$('#dialog-body').innerHTML=html;error('');
  if(!d.open)d.showModal();
  const scroll=d.querySelector('.dialog-scroll');
  if(scroll)scroll.scrollTop=0;
  d.scrollTop=0;
}
export function loadButton(b,on) {b.disabled=on;b.setAttribute('aria-busy',String(on));}
