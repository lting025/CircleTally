import {$,esc,modal,notify} from './ui.js';

export const DEFAULT_THEME=Object.freeze({primary:'#165a47',secondary:'#f2f2f0'});
export const THEME_PRESETS=Object.freeze([
  {id:'pine',name:'松綠紙感',primary:'#165a47',secondary:'#f2f2f0'},
  {id:'indigo',name:'靛青霧灰',primary:'#1d4ed8',secondary:'#eef2f7'},
  {id:'amber',name:'琥珀奶茶',primary:'#b45309',secondary:'#f5efe6'},
  {id:'rose',name:'莓紅暖白',primary:'#be185d',secondary:'#f7eff2'},
  {id:'slate-dark',name:'深夜石墨',primary:'#2eb886',secondary:'#17191e'}
]);

export const isHexColor=value=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value.trim());

const normalizeHex=(value,fallback)=>isHexColor(value)?value.trim().toLowerCase():fallback;
const hexToRgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const toByte=n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0');
const rgbToHex=(r,g,b)=>'#'+toByte(r)+toByte(g)+toByte(b);

function mixHex(hexA,hexB,weightB){
  const [ar,ag,ab]=hexToRgb(hexA),[br,bg,bb]=hexToRgb(hexB),w=Math.max(0,Math.min(1,weightB));
  return rgbToHex(ar*(1-w)+br*w,ag*(1-w)+bg*w,ab*(1-w)+bb*w);
}

function luminance(hex){
  const lin=hexToRgb(hex).map(v=>{const c=v/255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4;});
  return 0.2126*lin[0]+0.7152*lin[1]+0.0722*lin[2];
}

export function computeThemeTokens(input={}){
  const primary=normalizeHex(input.primary,DEFAULT_THEME.primary);
  const secondary=normalizeHex(input.secondary,DEFAULT_THEME.secondary);
  const [pr,pg,pb]=hexToRgb(primary);
  const pLum=luminance(primary);
  const sLum=luminance(secondary);

  const accentHover=pLum<0.2?mixHex(primary,'#ffffff',0.14):mixHex(primary,'#000000',0.16);
  const accentSoft=`rgba(${pr}, ${pg}, ${pb}, 0.10)`;
  const accentInk=pLum>0.42?'#171717':'#ffffff';

  if(sLum<0.22){
    return {
      '--accent':primary,'--accent-hover':accentHover,'--accent-soft':accentSoft,'--accent-ink':accentInk,
      '--bg':secondary,
      '--sidebar-bg':mixHex(secondary,'#000000',0.22),
      '--card':mixHex(secondary,'#ffffff',0.06),
      '--raised':mixHex(secondary,'#ffffff',0.12),
      '--raised-hover':mixHex(secondary,'#ffffff',0.18),
      '--ink':'#f1f1ef','--ink-2':'#b8b8b3','--muted':'#94948f',
      '--line':'rgba(255, 255, 255, 0.10)','--line-strong':'rgba(255, 255, 255, 0.18)',
      '--pos':'#4cc38a','--pos-bar':'#3db57d','--pos-soft':'rgba(76, 195, 138, 0.14)',
      '--neg':'#f2746d','--neg-bar':'#e55a53','--neg-soft':'rgba(242, 116, 109, 0.14)',
      '--secondary':mixHex(secondary,'#ffffff',0.42),
      '--secondary-bar':mixHex(secondary,'#ffffff',0.48)
    };
  }

  if(sLum>=0.72){
    return {
      '--accent':primary,'--accent-hover':accentHover,'--accent-soft':accentSoft,'--accent-ink':accentInk,
      '--bg':mixHex(secondary,'#ffffff',0.48),
      '--sidebar-bg':secondary,
      '--card':'#ffffff',
      '--raised':mixHex(secondary,'#000000',0.03),
      '--raised-hover':mixHex(secondary,'#000000',0.08),
      '--ink':'#171717','--ink-2':'#525252','--muted':'#6b6b6b',
      '--line':'rgba(23, 23, 23, 0.08)','--line-strong':'rgba(23, 23, 23, 0.14)',
      '--pos':'#15703a','--pos-bar':'#229252','--pos-soft':'rgba(21, 112, 58, 0.09)',
      '--neg':'#b83227','--neg-bar':'#d4483b','--neg-soft':'rgba(184, 50, 39, 0.09)',
      '--secondary':mixHex(secondary,'#171717',0.35),
      '--secondary-bar':mixHex(secondary,'#171717',0.32)
    };
  }

  return {
    '--accent':primary,'--accent-hover':accentHover,'--accent-soft':accentSoft,'--accent-ink':accentInk,
    '--bg':mixHex(secondary,'#ffffff',0.89),
    '--sidebar-bg':mixHex(secondary,'#ffffff',0.78),
    '--card':'#ffffff',
    '--raised':mixHex(secondary,'#ffffff',0.82),
    '--raised-hover':mixHex(secondary,'#ffffff',0.70),
    '--ink':'#171717','--ink-2':'#525252','--muted':'#6b6b6b',
    '--line':'rgba(23, 23, 23, 0.08)','--line-strong':'rgba(23, 23, 23, 0.15)',
    '--pos':'#15703a','--pos-bar':'#229252','--pos-soft':'rgba(21, 112, 58, 0.09)',
    '--neg':'#b83227','--neg-bar':'#d4483b','--neg-soft':'rgba(184, 50, 39, 0.09)',
    '--secondary':secondary,
    '--secondary-bar':secondary
  };
}

const THEME_KEY='circle-split.theme.v1';

export function loadTheme(){
  try{
    const legacyKey='circle-split.theme.v1.'+(globalThis.location?.pathname??'/');
    const parsed=JSON.parse(localStorage.getItem(THEME_KEY)??localStorage.getItem(legacyKey)??'null');
    return {
      primary:normalizeHex(parsed?.primary,DEFAULT_THEME.primary),
      secondary:normalizeHex(parsed?.secondary,DEFAULT_THEME.secondary)
    };
  }catch{
    return {...DEFAULT_THEME};
  }
}

export function saveTheme(theme){
  const clean={
    primary:normalizeHex(theme?.primary,DEFAULT_THEME.primary),
    secondary:normalizeHex(theme?.secondary,DEFAULT_THEME.secondary)
  };
  localStorage.setItem(THEME_KEY,JSON.stringify(clean));
  return clean;
}

export function applyTheme(theme){
  const tokens=computeThemeTokens(theme);
  const root=document.documentElement.style;
  for(const [k,v] of Object.entries(tokens))root.setProperty(k,v);
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',tokens['--bg']);
  return tokens;
}

export function openThemeSettings(){
  const saved=loadTheme();
  let draft={...saved};
  let committed=false;

  modal('主題顏色設定',`<form id="theme-form">
    <p class="note">可選擇預設配色，或自訂主色系與配色系。調整時會即時預覽，按「套用並儲存」即保留在此瀏覽器。</p>
    <h3 class="detail-section-title">快速配色</h3>
    <div class="preset-grid" id="theme-presets">
      ${THEME_PRESETS.map(p=>`<button type="button" class="preset-btn" data-preset="${esc(p.id)}" aria-pressed="${draft.primary===p.primary&&draft.secondary===p.secondary?'true':'false'}">
        <span class="preset-swatches" aria-hidden="true"><span class="swatch" style="background:${esc(p.primary)}"></span><span class="swatch" style="background:${esc(p.secondary)}"></span></span>
        <span>${esc(p.name)}</span>
      </button>`).join('')}
    </div>
    <div class="theme-pickers">
      <label class="field">主色系（按鈕、標誌、焦點）
        <span class="color-input-row">
          <input type="color" id="theme-primary" value="${esc(draft.primary)}" aria-label="選擇主色系">
          <input type="text" id="theme-primary-hex" class="mono" maxlength="7" spellcheck="false" autocomplete="off" pattern="^#[0-9a-fA-F]{6}$" value="${esc(draft.primary)}" aria-label="主色系色碼">
        </span>
      </label>
      <label class="field">配色系（背景、側欄、輔助色）
        <span class="color-input-row">
          <input type="color" id="theme-secondary" value="${esc(draft.secondary)}" aria-label="選擇配色系">
          <input type="text" id="theme-secondary-hex" class="mono" maxlength="7" spellcheck="false" autocomplete="off" pattern="^#[0-9a-fA-F]{6}$" value="${esc(draft.secondary)}" aria-label="配色系色碼">
        </span>
      </label>
    </div>
    <div class="theme-preview">
      <div class="theme-preview-left">
        <span class="theme-preview-title">即時預覽</span>
        <span class="theme-preview-bar"><span class="theme-preview-accent"></span><span class="theme-preview-sec"></span></span>
      </div>
      <span class="theme-preview-btn">主要按鈕</span>
    </div>
    <div class="actions">
      <button type="button" id="theme-reset">恢復預設</button>
      <button type="button" id="theme-cancel">取消</button>
      <button type="submit" class="primary">套用並儲存</button>
    </div>
  </form>`);

  const pColor=$('#theme-primary'),pHex=$('#theme-primary-hex');
  const sColor=$('#theme-secondary'),sHex=$('#theme-secondary-hex');

  function syncUI(){
    pColor.value=draft.primary;pHex.value=draft.primary;
    sColor.value=draft.secondary;sHex.value=draft.secondary;
    for(const btn of document.querySelectorAll('#theme-presets [data-preset]')){
      const preset=THEME_PRESETS.find(p=>p.id===btn.dataset.preset);
      btn.setAttribute('aria-pressed',String(Boolean(preset&&preset.primary===draft.primary&&preset.secondary===draft.secondary)));
    }
    applyTheme(draft);
  }

  pColor.oninput=()=>{draft.primary=pColor.value.toLowerCase();syncUI();};
  sColor.oninput=()=>{draft.secondary=sColor.value.toLowerCase();syncUI();};
  pHex.oninput=()=>{if(isHexColor(pHex.value)){draft.primary=pHex.value.trim().toLowerCase();pColor.value=draft.primary;applyTheme(draft);}};
  sHex.oninput=()=>{if(isHexColor(sHex.value)){draft.secondary=sHex.value.trim().toLowerCase();sColor.value=draft.secondary;applyTheme(draft);}};

  $('#theme-presets').onclick=ev=>{
    const b=ev.target.closest('[data-preset]');if(!b)return;
    const preset=THEME_PRESETS.find(p=>p.id===b.dataset.preset);
    if(preset){draft={primary:preset.primary,secondary:preset.secondary};syncUI();}
  };
  $('#theme-reset').onclick=()=>{draft={...DEFAULT_THEME};syncUI();};
  $('#theme-cancel').onclick=()=>$('#dialog').close();

  $('#theme-form').onsubmit=ev=>{
    ev.preventDefault();
    if(!isHexColor(pHex.value)||!isHexColor(sHex.value)){
      $('#dialog-error').textContent='請輸入有效的六位數 Hex 色碼（例如 #165a47）。';
      return;
    }
    draft=saveTheme({primary:pHex.value,secondary:sHex.value});
    applyTheme(draft);
    committed=true;
    $('#dialog').close();
    notify('已套用主題顏色');
  };

  $('#dialog').addEventListener('close',()=>{
    if(!committed)applyTheme(saved);
  },{once:true});
}
