import {providers,preferences,hasKey,requestReceiptDetailed,imageForAI} from './ai.js';
import {openAISettings} from './ai-settings.js';
import {CURRENCIES,uid,today,allocate,convertForeignAmounts,detectReceiptCurrency,extractTesseractBoxes,alignReceiptBoxes,matchReceiptBoxes,formatCurrency,parseReceipt,parseReceiptMeta,receiptCategory,validateExpense,money} from './ledger.js';
import {openReceiptViewer} from './receipt-viewer.js';
import {$,esc,icon,option,modal,error,loadButton} from './ui.js';
import {loadScript} from './store.js';

const categories=['餐飲','交通','住宿','購物','娛樂','其他'];
const currencyList=Object.values(CURRENCIES);
const FX_KEY='circle-split.fx.v1';
function savedRate(code){
  if(code==='TWD')return 1;
  try{
    const map=JSON.parse(localStorage.getItem(FX_KEY)||'{}');
    const v=Number(map?.[code]);
    if(Number.isFinite(v)&&v>0)return v;
  }catch{}
  return CURRENCIES[code]?.defaultRate??1;
}
function saveRate(code,rate){
  if(!code||code==='TWD'||!Number.isFinite(rate)||rate<=0)return;
  try{
    const map=JSON.parse(localStorage.getItem(FX_KEY)||'{}');
    localStorage.setItem(FX_KEY,JSON.stringify({...map,[code]:rate}));
  }catch{}
}

export function editExpense(g,original,save) {
  const ids=g.members.map(m=>m.id);
  const e=original?structuredClone(original):{id:uid(),title:'',date:today(),category:'餐飲',payer:ids[0],mode:'items',currency:'TWD',fxRate:null,foreignTotal:null,note:'',total:'',items:[]};
  let currency=e.currency&&CURRENCIES[e.currency]?e.currency:'TWD';
  let fxRate=currency==='TWD'?1:(Number(e.fxRate)>0?Number(e.fxRate):savedRate(currency));
  const isForeign=()=>currency!=='TWD';
  const curInfo=()=>CURRENCIES[currency]??CURRENCIES.TWD;
  const inputTotal=isForeign()?(e.foreignTotal??''):e.total;

  const blank=()=>({id:uid(),name:'',qty:1,amount:'',who:[...ids]});
  let lines=e.mode==='items'&&e.items.length
    ?e.items.map(i=>({...i,amount:isForeign()?(i.foreignAmount??i.amount):i.amount,who:i.shares.map(s=>s.member)}))
    :[blank()];
  let equal=e.mode==='equal'&&e.items[0]?.shares?.length?e.items[0].shares.map(s=>s.member):[...ids];
  const custom=Object.fromEntries((e.mode==='custom'&&e.items[0]?.shares?e.items[0].shares:[]).map(s=>[s.member,isForeign()?(s.foreignAmount??s.amount):s.amount]));
  const pick=(who)=>g.members.map(m=>`<label class="pick"><input type="checkbox" value="${m.id}" ${who.includes(m.id)?'checked':''}>${esc(m.name)}</label>`).join('');

  modal(original?'編輯支出':'新增支出',`<form id="expense-form">
    <label class="field">支出名稱<input id="etitle" maxlength="100" required placeholder="例如：週五晚餐" value="${esc(e.title)}"></label>
    <div class="fields">
      <label class="field">付款人<select id="epayer">${g.members.map(m=>option(m.id,m.name,e.payer)).join('')}</select></label>
      <label class="field">消費日期<input id="edate" type="date" required value="${esc(e.date)}"></label>
      <label class="field">分類<select id="ecat">${categories.map(x=>option(x,x,e.category)).join('')}</select></label>
      <label class="field">消費幣別<select id="ecurrency">${currencyList.map(c=>option(c.code,`${c.code} ${c.name} (${c.symbol})`,currency)).join('')}</select></label>
      <label class="field"><span id="etotal-label">實付總額（${esc(curInfo().symbol)}）</span><input id="etotal" type="number" min="${curInfo().decimals>0?'0.01':'1'}" max="99999999" step="${curInfo().decimals>0?'0.01':'1'}" required placeholder="0" value="${esc(inputTotal)}"></label>
      <label class="field">分攤方式<select id="emode">${[['items','依品項分攤'],['equal','整筆均分'],['custom','自訂金額']].map(([v,t])=>option(v,t,e.mode)).join('')}</select></label>
    </div>
    <div id="fx-row" class="fx-box" ${isForeign()?'':'hidden'}>
      <label class="field"><span>匯率（<span id="fx-unit">1 ${esc(currency)} = ? TWD</span>）</span><input id="efx" type="number" min="0.0001" max="100000" step="0.0001" value="${esc(fxRate)}"></label>
      <div class="fx-converted"><span>折合新臺幣</span><strong id="fx-twd" class="amt">NT$ 0</strong></div>
    </div>
    <details id="ocr">
      <summary><span>收據辨識（AI／本機 OCR）</span>${icon('chevron-right')}</summary>
      <p id="ocr-hint" class="note"></p>
      <div class="ocr-actions">
        <button type="button" id="editor-ai" class="mini">${icon('sliders',14)}<span>AI 設定</span></button>
      </div>
      <input type="file" id="photo" accept="image/png,image/jpeg,image/webp">
      <div id="preview-wrap" class="ocr-preview-wrap" role="button" tabindex="0" aria-label="點擊放大圖片並以方框核對品項" hidden>
        <img id="preview" class="ocr-img" alt="待辨識的收據">
        <div id="preview-boxes" class="ocr-overlay" aria-hidden="true"></div>
        <span class="ocr-preview-hint">點擊放大圖片並以方框核對品項</span>
      </div>
      <div id="photo-tools" class="ocr-actions" hidden>
        <button type="button" id="inspect-photo" class="mini primary">放大核對品項</button>
        <button type="button" id="rotate-photo" class="mini">旋轉 90°</button>
        <label class="pick"><input type="checkbox" id="enhance-photo">增強對比（熱感紙／反光）</label>
      </div>
      <div class="ocr-actions section-gap">
        <button type="button" id="recognize">辨識圖片</button>
      </div>
      <p id="progress" role="status" class="tool-note"></p>
      <label class="field">辨識文字（可修改或貼上）<textarea id="raw" rows="4" placeholder="一壺茶 60&#10;合計 60"></textarea></label>
      <button type="button" id="apply-ocr">將文字帶入品項</button>
    </details>
    <div id="editor-lines"></div>
    <label class="field section-gap">備註（選填，收據辨識會自動保留原文與時間）<textarea id="enote" rows="2" maxlength="1000" placeholder="例如：用餐時間、發票號碼或收據原文">${esc(e.note||'')}</textarea></label>
    <div id="sums" class="sums" aria-live="polite"></div>
    <div class="actions"><button type="submit" class="primary" id="save-expense">儲存支出</button></div>
  </form>`,{wide:true});

  const form=$('#expense-form'),lineHost=$('#editor-lines');
  const number=v=>v===''?NaN:Number(v);
  // Prevent accidental mouse-wheel or arrow-key +/-1 stepping on money/rate fields while scrolling or navigating.
  form.addEventListener('wheel',ev=>{
    const input=ev.target instanceof Element?ev.target.closest('input[type="number"]'):null;
    if(!input||document.activeElement!==input)return;
    ev.preventDefault();
    input.closest('.dialog-scroll')?.scrollBy({top:ev.deltaY,left:ev.deltaX});
  },{passive:false});
  form.addEventListener('keydown',ev=>{
    if(ev.key!=='ArrowUp'&&ev.key!=='ArrowDown')return;
    const input=ev.target instanceof Element?ev.target.closest('input[type="number"]:not([data-qty])'):null;
    if(!input)return;
    ev.preventDefault();
    input.closest('.dialog-scroll')?.scrollBy({top:ev.key==='ArrowDown'?48:-48});
  });

  function syncCurrencyUI(){
    const info=curInfo(),foreign=isForeign();
    $('#fx-row').hidden=!foreign;
    $('#fx-unit').textContent=`1 ${currency} = ? TWD`;
    $('#etotal-label').textContent=`實付總額（${info.symbol}）`;
    const totalInput=$('#etotal');
    totalInput.step=info.decimals>0?'0.01':'1';
    totalInput.min=info.decimals>0?'0.01':'1';
  }

  function readLines(){
    if(e.mode==='items'){
      for(const [i,box] of [...lineHost.querySelectorAll('[data-line]')].entries()){
        Object.assign(lines[i],{name:box.querySelector('[data-name]').value,qty:box.querySelector('[data-qty]').value,
          amount:box.querySelector('[data-amount]').value,who:[...box.querySelectorAll(':checked')].map(c=>c.value)});
      }
    } else if(e.mode==='equal'){equal=[...lineHost.querySelectorAll(':checked')].map(c=>c.value);}
    else {for(const n of lineHost.querySelectorAll('[data-member]')) custom[n.dataset.member]=n.value;}
  }

  function build(){
    const rawTotal=number($('#etotal').value);
    const rate=isForeign()?number($('#efx').value):1;
    if(!isForeign()){
      if(Number.isFinite(rawTotal)&&!Number.isInteger(rawTotal))throw Error('新臺幣實付總額須為整數。');
      if(e.mode==='items'){
        if(lines.some(l=>String(l.amount??'').trim()!==''&&Number.isFinite(number(l.amount))&&!Number.isInteger(number(l.amount)))){
          throw Error('新臺幣品項金額須為整數。');
        }
        return {
          total:rawTotal,foreignTotal:null,rate:null,
          items:lines.map(l=>({id:l.id,name:l.name.trim(),qty:number(l.qty),amount:number(l.amount),shares:allocate(number(l.amount),l.who)}))
        };
      }
      if(e.mode==='custom'){
        for(const id of ids){
          if(String(custom[id]??'').trim()==='')continue;
          const v=number(custom[id]);
          if(v<0)throw Error('自訂分攤金額不可為負數。');
          if(Number.isFinite(v)&&!Number.isInteger(v))throw Error('新臺幣分攤金額須為整數。');
        }
      }
      const shares=e.mode==='equal'?allocate(rawTotal,equal):ids.filter(id=>Number(custom[id]||0)!==0).map(member=>({member,amount:number(custom[member])}));
      return {
        total:rawTotal,foreignTotal:null,rate:null,
        items:[{id:e.items[0]?.id||uid(),name:e.mode==='equal'?'整筆均分':'自訂分攤',qty:1,amount:rawTotal,shares}]
      };
    }

    if(!Number.isFinite(rate)||rate<=0)throw Error('請輸入大於 0 的匯率。');
    if(!Number.isFinite(rawTotal)||rawTotal<=0)throw Error('請填寫大於 0 的原幣實付總額。');

    if(e.mode==='items'){
      const foreignAmounts=lines.map(l=>number(l.amount));
      const {twdTotal,twdAmounts}=convertForeignAmounts(foreignAmounts,rawTotal,rate);
      return {
        total:twdTotal,foreignTotal:rawTotal,rate,
        items:lines.map((l,i)=>({
          id:l.id,name:l.name.trim(),qty:number(l.qty),
          amount:twdAmounts[i],foreignAmount:foreignAmounts[i],
          shares:allocate(twdAmounts[i],l.who)
        }))
      };
    }

    if(e.mode==='equal'){
      const twdTotal=Math.max(1,Math.round(rawTotal*rate));
      return {
        total:twdTotal,foreignTotal:rawTotal,rate,
        items:[{id:e.items[0]?.id||uid(),name:'整筆均分',qty:1,amount:twdTotal,foreignAmount:rawTotal,shares:allocate(twdTotal,equal)}]
      };
    }

    const activeIds=ids.filter(id=>Number(custom[id]||0)!==0);
    for(const id of activeIds){
      if(number(custom[id])<0)throw Error('自訂分攤金額不可為負數。');
    }
    const memberForeigns=activeIds.map(id=>number(custom[id]));
    const {twdTotal,twdAmounts}=convertForeignAmounts(memberForeigns,rawTotal,rate,'分攤');
    const shares=activeIds.map((member,i)=>({member,amount:twdAmounts[i],foreignAmount:memberForeigns[i]}));
    return {
      total:twdTotal,foreignTotal:rawTotal,rate,
      items:[{id:e.items[0]?.id||uid(),name:'自訂分攤',qty:1,amount:twdTotal,foreignAmount:rawTotal,shares}]
    };
  }

  function update(){
    readLines();
    const sumsEl=$('#sums'),fxTwdEl=$('#fx-twd');
    sumsEl.classList.remove('is-ok','is-diff');
    const rawTotal=number($('#etotal').value),rate=isForeign()?number($('#efx').value):1;
    if(fxTwdEl){
      const est=Number.isFinite(rawTotal)&&rawTotal>0&&Number.isFinite(rate)&&rate>0?Math.max(1,Math.round(rawTotal*rate)):0;
      fxTwdEl.textContent='NT$ '+money(est);
    }

    try{
      const built=build();
      const by=Object.fromEntries(ids.map(id=>[id,0]));
      for(const line of built.items)for(const s of line.shares)by[s.member]+=s.amount;

      if(!isForeign()){
        const sum=built.items.reduce((n,l)=>n+(e.mode==='custom'?l.shares.reduce((a,s)=>a+s.amount,0):l.amount),0);
        const delta=built.total-sum;
        if(Number.isFinite(delta))sumsEl.classList.add(delta===0?'is-ok':'is-diff');
        sumsEl.textContent=(Number.isFinite(delta)?(delta===0?'金額已核對':delta>0?'還差 NT$ '+money(delta):'超出 NT$ '+money(-delta)):'請填寫實付總額及各項金額')+'\n'+g.members.map(m=>m.name+' '+(Number.isFinite(by[m.id])?'NT$ '+money(by[m.id]):'—')).join('　');
      } else {
        sumsEl.classList.add('is-ok');
        sumsEl.textContent=`原幣 ${formatCurrency(built.foreignTotal,currency)} 已核對 · 折合 NT$ ${money(built.total)}\n`+g.members.map(m=>m.name+' NT$ '+money(by[m.id])).join('　');
      }
    }catch(err){
      sumsEl.classList.add('is-diff');
      sumsEl.textContent=err.message;
    }
  }

  function render(){
    syncCurrencyUI();
    const info=curInfo(),step=info.decimals>0?'0.01':'1';
    $('#ocr').hidden=e.mode!=='items';
    if(e.mode==='items'){
      lineHost.innerHTML=`<div class="spread section-gap"><h3>收據品項</h3><div class="btn-group"><button class="mini" type="button" id="everyone">全品項選全員</button><button class="mini" type="button" id="clear-everyone">取消全選</button></div></div>`+
      lines.map((l,i)=>`<div class="groupbox" data-line><div class="item-fields">
      <label class="field">品名<input data-name maxlength="100" required value="${esc(l.name)}"></label>
      <label class="field">數量<input data-qty type="number" min="1" max="9999" required value="${esc(l.qty)}"></label>
      <label class="field">小計（${esc(info.symbol)}）<input data-amount type="number" step="${step}" required value="${esc(l.amount)}"></label>
      <button type="button" data-del="${i}" aria-label="移除此品項" class="mini remove">${icon('x',14)}</button></div>
      <div class="pick-bar"><div class="picks" aria-label="分攤成員">${pick(l.who)}</div><button type="button" class="mini pick-clear" data-clear-line="${i}" ${l.who.length?'':'disabled'}>取消全選</button></div></div>`).join('')+
      `<button type="button" id="add-line">${icon('plus',14)}<span>新增品項</span></button><p class="tool-note">小計填整項金額（已含數量），折扣填負數。外幣會依匯率換算為新臺幣整元分攤。</p>`;
    } else if(e.mode==='equal') lineHost.innerHTML=`<div class="groupbox"><div class="spread"><h3>分攤成員</h3><div class="btn-group"><button class="mini" type="button" id="equal-all">全選</button><button class="mini" type="button" id="equal-clear" ${equal.length?'':'disabled'}>取消全選</button></div></div><div class="picks">${pick(equal)}</div></div>`;
    else lineHost.innerHTML='<div class="fields">'+g.members.map(m=>`<label class="field">${esc(m.name)}應付（${esc(info.symbol)}）<input type="number" min="0" step="${step}" data-member="${m.id}" value="${esc(custom[m.id]??'')}" placeholder="0"></label>`).join('')+'</div>';
    update();
  }

  render();
  $('#emode').onchange=ev=>{readLines();e.mode=ev.target.value;resetApplyConfirm();render();};
  $('#ecurrency').onchange=ev=>{
    readLines();
    currency=ev.target.value;
    fxRate=(original?.currency===currency&&Number(original?.fxRate)>0)?Number(original.fxRate):savedRate(currency);
    $('#efx').value=fxRate;
    render();
  };
  $('#efx').oninput=()=>{
    const r=number($('#efx').value);
    if(currency!=='TWD'&&Number.isFinite(r)&&r>0)saveRate(currency,r);
    update();
  };
  lineHost.onclick=ev=>{
    const b=ev.target.closest('button');if(!b)return;
    readLines();
    if(b.id==='add-line')lines.push(blank());
    else if(b.id==='everyone')lines.forEach(l=>l.who=[...ids]);
    else if(b.id==='clear-everyone')lines.forEach(l=>l.who=[]);
    else if(b.hasAttribute('data-clear-line'))lines[Number(b.dataset.clearLine)].who=[];
    else if(b.id==='equal-all')equal=[...ids];
    else if(b.id==='equal-clear')equal=[];
    else if(b.hasAttribute('data-del')){lines.splice(Number(b.dataset.del),1);if(!lines.length)lines.push(blank());}
    render();
  };
  lineHost.oninput=update;$('#etotal').oninput=update;

  form.onsubmit=async ev=>{
    ev.preventDefault();error('');readLines();
    const b=$('#save-expense');
    try{
      const built=build();
      Object.assign(e,{
        title:$('#etitle').value.trim(),payer:$('#epayer').value,date:$('#edate').value,category:$('#ecat').value,
        mode:$('#emode').value,currency,fxRate:built.rate,foreignTotal:built.foreignTotal,
        note:($('#enote')?.value??'').trim().slice(0,1000),total:built.total,items:built.items
      });
      validateExpense(e,g.members);
      if(currency!=='TWD'&&built.rate>0)saveRate(currency,built.rate);
      loadButton(b,true);await save(e);
    }catch(err){error(err.message);}finally{loadButton(b,false);}
  };

  let url='',worker=null,closed=false,request=null,photoRotate=0,lastBoxes=[],lastTotalBox=null,lastImageSrc='',previewGeneration=0;
  const photo=$('#photo'),raw=$('#raw'),progress=$('#progress'),ocrButton=$('#recognize');
  const previewWrap=$('#preview-wrap'),preview=$('#preview'),previewBoxes=$('#preview-boxes'),photoTools=$('#photo-tools'),inspectBtn=$('#inspect-photo'),rotateBtn=$('#rotate-photo'),enhanceCheck=$('#enhance-photo');
  const settingsButton=$('#editor-ai');
  settingsButton.onclick=openAISettings;
  function renderPreviewBoxes(){
    if(!previewBoxes)return;
    const boxes=lines.map((l,i)=>l.box?{box:l.box,confirmed:Boolean(l.confirmed),idx:i}:null).filter(Boolean);
    previewBoxes.innerHTML=boxes.map(({box,confirmed,idx})=>`<span class="ocr-mini-box ${confirmed?'is-confirmed':''}" style="left:${box.x/10}%;top:${box.y/10}%;width:${box.w/10}%;height:${box.h/10}%;"><span>${idx+1}</span></span>`).join('')
      +(lastTotalBox?`<span class="ocr-mini-box is-total" style="left:${lastTotalBox.x/10}%;top:${lastTotalBox.y/10}%;width:${lastTotalBox.w/10}%;height:${lastTotalBox.h/10}%;"></span>`:'');
    if(inspectBtn)inspectBtn.textContent=boxes.length?`放大核對品項（${boxes.length} 個方框）`:'放大核對品項';
  }
  async function imageDimensions(srcOrFile){
    const tmpUrl=typeof srcOrFile==='string'?srcOrFile:URL.createObjectURL(srcOrFile);
    try{
      const img=new Image();img.src=tmpUrl;await img.decode();
      return {width:img.naturalWidth||img.width,height:img.naturalHeight||img.height};
    }finally{if(typeof srcOrFile!=='string')URL.revokeObjectURL(tmpUrl);}
  }
  // Run a short local OCR pass on exactly the same image supplied to the cloud model.
  // The cloud text remains usable if local OCR is unavailable or takes too long.
  async function calibrateCloudBoxes(data,detailed,signal){
    let localWorker=null,finished=false,timer,abort;
    const scan=async()=>{
      if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
      if(finished)return null;
      const created=await window.Tesseract.createWorker('eng',1,{
        workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
        corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0'
      });
      if(finished){await created.terminate();return null;}
      localWorker=created;
      const [res,dims]=await Promise.all([localWorker.recognize(data),imageDimensions(data)]);
      const ocr=extractTesseractBoxes(res.data?.lines??[],dims.width,dims.height);
      const parsed=parseReceipt(detailed.text);
      const seeds=detailed.itemBoxes.length?detailed.itemBoxes:parsed.items;
      return alignReceiptBoxes(seeds,parsed.total,detailed.totalBox,ocr);
    };
    try{
      const limit=new Promise(resolve=>{
        abort=()=>resolve(null);
        timer=setTimeout(abort,25000);
        signal.addEventListener('abort',abort,{once:true});
        if(signal.aborted)abort();
      });
      return await Promise.race([scan(),limit]);
    }catch{return null;}
    finally{
      finished=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      if(localWorker)localWorker.terminate().catch(()=>{});
    }
  }
  function clearReceiptBoxes(){
    lastBoxes=[];lastTotalBox=null;
    for(const line of lines){delete line.box;delete line.confirmed;}
    renderPreviewBoxes();
  }
  async function refreshPreview(){
    const generation=++previewGeneration;
    const f=photo.files[0];
    previewWrap.hidden=!f;photoTools.hidden=!f;
    if(!f){lastImageSrc='';preview.removeAttribute('src');return;}
    const enhance=Boolean(enhanceCheck?.checked);
    if(!photoRotate&&!enhance){preview.src=url;lastImageSrc=url;return;}
    try{
      const dataUrl=await imageForAI(f,{rotate:photoRotate,enhance});
      if(generation===previewGeneration&&!closed){preview.src=dataUrl;lastImageSrc=dataUrl;}
    }catch{}
  }
  function openInspect(){
    const imgSrc=lastImageSrc||preview.src;
    if(photo.disabled||!imgSrc)return;
    openReceiptViewer({
      imageSrc:imgSrc,
      items:lines,
      totalBox:lastTotalBox,
      currencySymbol:curInfo().symbol,
      decimals:curInfo().decimals,
      onApply:updated=>{
        lines=updated.length?updated.map(u=>({
          id:u.id||uid(),
          name:u.name,
          qty:Math.max(1,Number(u.qty)||1),
          amount:u.amount===''?'':Number(u.amount),
          who:Array.isArray(u.who)&&u.who.length?u.who:[...ids],
          box:u.box||null,
          confirmed:Boolean(u.confirmed)
        })):[blank()];
        const sum=Number(lines.reduce((a,l)=>a+(Number.isFinite(Number(l.amount))?Number(l.amount):0),0).toFixed(2));
        if(!$('#etotal').value&&sum>0)$('#etotal').value=sum;
        render();
        renderPreviewBoxes();
        progress.textContent=`已透過方框核對並更新 ${lines.length} 項品項。`;
      }
    });
  }
  function updateSource(){
    const {active}=preferences();const provider=providers[active];
    $('#ocr-hint').textContent=provider?'按下辨識按鈕會將收據照片送到 '+provider.name+'。'+(hasKey(active)?'':'請先輸入此服務的金鑰。'):'本機 OCR 在瀏覽器處理照片，首次使用會下載繁中與英文模型。';
    ocrButton.textContent=provider?'送到 '+provider.name+' 辨識':'使用本機 OCR 辨識';
  }
  updateSource();
  window.addEventListener('circle-ai-settings',updateSource);
  $('#dialog').addEventListener('close',()=>{closed=true;request?.abort();window.removeEventListener('circle-ai-settings',updateSource);if(url)URL.revokeObjectURL(url);if(worker){worker.terminate();worker=null;}},{once:true});
  photo.onchange=()=>{if(url)URL.revokeObjectURL(url);const f=photo.files[0];photoRotate=0;clearReceiptBoxes();if(f)url=URL.createObjectURL(f);else url='';refreshPreview();};
  rotateBtn.onclick=()=>{photoRotate=(photoRotate+90)%360;clearReceiptBoxes();refreshPreview();};
  enhanceCheck.onchange=refreshPreview;
  inspectBtn.onclick=openInspect;
  previewWrap.onclick=openInspect;
  previewWrap.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();openInspect();}};
  ocrButton.onclick=async()=>{
    const file=photo.files[0];error('');
    if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>12*1024*1024){error('請選擇 12 MB 以下的 JPG、PNG 或 WebP 圖片。');return;}
    const {active,models}=preferences();
    if(active!=='local'&&!hasKey(active)){error('請先設定 '+providers[active].name+' API Key。');return;}
    const imgOpts={rotate:photoRotate,enhance:Boolean(enhanceCheck?.checked)};
    ++previewGeneration;
    loadButton(ocrButton,true);photo.disabled=true;settingsButton.disabled=true;rotateBtn.disabled=true;enhanceCheck.disabled=true;
    if(active!=='local'){
      request=new AbortController();
      const timeout=setTimeout(()=>request.abort(),60000);
      progress.textContent='正在使用 '+providers[active].name+' 辨識…';
      try{
        const data=await imageForAI(file,imgOpts);if(closed)return;
        const detailed=await requestReceiptDetailed(active,models[active],data,request.signal);
        if(closed)return;
        progress.textContent='AI 文字辨識完成，正在以本機 OCR 校正方框…';
        const aligned=await calibrateCloudBoxes(data,detailed,request.signal);
        if(!closed){
          clearReceiptBoxes();
          lastBoxes=aligned?.itemBoxes??detailed.itemBoxes;
          lastTotalBox=aligned?aligned.totalBox:detailed.totalBox;
          preview.src=data;lastImageSrc=data;
          raw.value=detailed.text;
          if(isDraftEmpty())applyOcrText({auto:true});
          else progress.textContent='辨識完成。目前表單已有資料，請核對下方文字後再按「將文字帶入品項」覆蓋。';
          const count=aligned?.alignedCount??0;
          progress.textContent+=' 方框已校正 '+count+'/'+lastBoxes.length+' 項；其餘位置為 AI 預估，請核對原圖。';
        }
      }catch(err){
        if(!closed)progress.textContent=err.name==='AbortError'?'請求逾時。可重新辨識或改用本機 OCR。':err instanceof TypeError?'無法連線到服務。請檢查網路或改用本機 OCR。':err.message;
      }finally{clearTimeout(timeout);request=null;loadButton(ocrButton,false);photo.disabled=false;settingsButton.disabled=false;rotateBtn.disabled=false;enhanceCheck.disabled=false;}
      return;
    }
    progress.textContent='下載或載入辨識模型中…';
    try{
      if(!window.Tesseract)await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
      if(closed)return;
      worker=await window.Tesseract.createWorker('chi_tra+eng',1,{
        workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
        corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0',
        logger:m=>{if(!closed&&m.status==='recognizing text')progress.textContent='辨識中 '+Math.round(m.progress*100)+'%';}
      });
      if(closed)return;
      const ocrInput=(imgOpts.rotate||imgOpts.enhance)?await imageForAI(file,imgOpts):file;
      const [res,dims]=await Promise.all([worker.recognize(ocrInput),imageDimensions(ocrInput)]);if(closed)return;
      const ext=extractTesseractBoxes(res.data?.lines??[],dims.width,dims.height);
      clearReceiptBoxes();
      lastBoxes=ext.itemBoxes;lastTotalBox=ext.totalBox;lastImageSrc=typeof ocrInput==='string'?ocrInput:url;preview.src=lastImageSrc;
      raw.value=res.data.text;
      if(isDraftEmpty())applyOcrText({auto:true});
      else progress.textContent='辨識完成。目前表單已有資料，請核對下方文字後再按「將文字帶入品項」覆蓋。';
    }catch{if(!closed){progress.textContent='辨識未完成。你可以貼上文字，或直接新增品項。';}}
    finally{if(worker){await worker.terminate();worker=null;}loadButton(ocrButton,false);photo.disabled=false;settingsButton.disabled=false;rotateBtn.disabled=false;enhanceCheck.disabled=false;}
  };
  const applyBtn=$('#apply-ocr');
  const resetApplyConfirm=()=>{delete applyBtn.dataset.confirmOverwrite;applyBtn.textContent='將文字帶入品項';};
  raw.addEventListener('input',resetApplyConfirm);
  function isDraftEmpty(){
    readLines();
    return !$('#etitle').value.trim()&&!$('#etotal').value&&!lines.some(l=>l.name.trim()||String(l.amount).trim()!=='');
  }
  function applyOcrText({auto=false}={}){
    error('');
    const detected=detectReceiptCurrency(raw.value);
    const targetCurrency=detected&&CURRENCIES[detected]?detected:currency;
    if(CURRENCIES[targetCurrency].decimals===0 && /\d+\.(?!0+(?:元|円|원|\s|$))\d+\s*(?:元|円|원)?\s*$/m.test(raw.value.normalize('NFKC'))){
      const msg=`辨識文字含小數金額，但 ${targetCurrency} 為整元計價，請核對幣別或金額後再帶入。`;
      if(auto)progress.textContent=msg;else error(msg);
      return false;
    }
    const parsed=parseReceipt(raw.value);
    if(!parsed.items.length){
      if(auto)progress.textContent='辨識完成，但未能解析出含金額的品項。請核對或修改下方文字後再按「將文字帶入品項」。';
      else error('找不到含品名與金額的行。請每行填「品名 金額」，例如「一壺茶 60」。');
      return false;
    }
    readLines();
    if(!auto&&lines.some(l=>l.name||String(l.amount)!=='')&&applyBtn.dataset.confirmOverwrite!=='1'){
      applyBtn.dataset.confirmOverwrite='1';
      applyBtn.textContent='確認覆蓋目前品項';
      progress.textContent='目前草稿已有品項，請再按一次「確認覆蓋目前品項」以帶入辨識結果。';
      return false;
    }
    resetApplyConfirm();
    const meta=parseReceiptMeta(raw.value);
    if(detected&&CURRENCIES[detected]&&detected!==currency){
      currency=detected;
      fxRate=savedRate(currency);
      $('#ecurrency').value=currency;
      $('#efx').value=fxRate;
    }
    const boxes=matchReceiptBoxes(parsed.items,lastBoxes);
    lines=parsed.items.map((item,i)=>({...blank(),...item,box:boxes[i],confirmed:false}));
    const itemsSum=Number(parsed.items.reduce((a,i)=>a+i.amount,0).toFixed(2));
    if(parsed.total!==null)$('#etotal').value=parsed.total;
    else if(itemsSum>0)$('#etotal').value=itemsSum;
    if(meta.title&&(!auto||!$('#etitle').value.trim()))$('#etitle').value=meta.title;
    if(meta.date)$('#edate').value=meta.date;
    const cleanRaw=raw.value.trim().slice(0,1000);
    const noteEl=$('#enote');
    if(noteEl&&cleanRaw&&(!auto||!noteEl.value.trim()))noteEl.value=cleanRaw;
    const suggested=receiptCategory(raw.value,parsed.items);
    if(suggested)$('#ecat').value=suggested;
    const infoParts=[];
    if(detected&&CURRENCIES[detected])infoParts.push(`幣別 ${detected}`);
    if(meta.title)infoParts.push(`店名「${meta.title}」`);
    if(meta.date)infoParts.push(`日期 ${meta.date}`);
    if(meta.time)infoParts.push(`時間 ${meta.time}（已存於備註）`);
    if(parsed.total===null&&itemsSum>0)infoParts.push('總額依品項自動加總');
    const catNote=suggested?`分類「${suggested}」`:'未能自動判斷分類，請手動確認';
    let warn='';
    if(parsed.total!==null&&Math.abs(itemsSum-parsed.total)>=0.005){
      const diffStr=Math.abs(parsed.total-itemsSum).toFixed(2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1');
      warn=` ⚠ 注意：辨識品項合計（${itemsSum}）與收據總額（${parsed.total}）相差 ${diffStr}，可能漏讀外稅、折扣或數字，請核對後儲存。`;
    }
    progress.textContent=(auto?'辨識完成並已自動帶入 ':'已帶入 ')+lines.length+' 項'+(infoParts.length?'（'+infoParts.join(' · ')+'）':'')+' · '+catNote+'。請核對後儲存。'+warn;
    render();
    renderPreviewBoxes();
    return true;
  }
  applyBtn.onclick=()=>applyOcrText({auto:false});
}
