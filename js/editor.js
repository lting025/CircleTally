import {providers,preferences,hasKey,requestReceipt,imageForAI} from './ai.js';
import {openAISettings} from './ai-settings.js';
import {CURRENCIES,uid,today,allocate,convertForeignAmounts,detectReceiptCurrency,formatCurrency,parseReceipt,receiptCategory,validateExpense,money} from './ledger.js';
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
  const e=original?structuredClone(original):{id:uid(),title:'',date:today(),category:'餐飲',payer:ids[0],mode:'items',currency:'TWD',fxRate:null,foreignTotal:null,total:'',items:[]};
  let currency=e.currency&&CURRENCIES[e.currency]?e.currency:'TWD';
  let fxRate=currency==='TWD'?1:(Number(e.fxRate)>0?Number(e.fxRate):savedRate(currency));
  const isForeign=()=>currency!=='TWD';
  const curInfo=()=>CURRENCIES[currency]??CURRENCIES.TWD;
  const inputTotal=isForeign()?(e.foreignTotal??''):e.total;

  const blank=()=>({id:uid(),name:'',qty:1,amount:'',who:[...ids]});
  let lines=e.mode==='items'&&e.items.length
    ?e.items.map(i=>({...i,amount:isForeign()?(i.foreignAmount??i.amount):i.amount,who:i.shares.map(s=>s.member)}))
    :[blank()];
  let equal=e.mode==='equal'?e.items[0].shares.map(s=>s.member):[...ids];
  const custom=Object.fromEntries((e.mode==='custom'?e.items[0].shares:[]).map(s=>[s.member,isForeign()?(s.foreignAmount??s.amount):s.amount]));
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
      <img id="preview" class="ocr-img" alt="待辨識的收據" hidden>
      <div class="ocr-actions section-gap">
        <button type="button" id="recognize">辨識圖片</button>
      </div>
      <p id="progress" role="status" class="tool-note"></p>
      <label class="field">辨識文字（可修改或貼上）<textarea id="raw" rows="4" placeholder="一壺茶 60&#10;合計 60"></textarea></label>
      <button type="button" id="apply-ocr">將文字帶入品項</button>
    </details>
    <div id="editor-lines"></div>
    <div id="sums" class="sums" aria-live="polite"></div>
    <div class="actions"><button type="submit" class="primary" id="save-expense">儲存支出</button></div>
  </form>`);

  const form=$('#expense-form'),lineHost=$('#editor-lines');
  const number=v=>v===''?NaN:Number(v);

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
      if(e.mode==='items'){
        return {
          total:rawTotal,foreignTotal:null,rate:null,
          items:lines.map(l=>({id:l.id,name:l.name.trim(),qty:number(l.qty),amount:number(l.amount),shares:allocate(number(l.amount),l.who)}))
        };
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
    const memberForeigns=activeIds.map(id=>number(custom[id]));
    const {twdTotal,twdAmounts}=convertForeignAmounts(memberForeigns,rawTotal,rate);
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
  $('#emode').onchange=ev=>{readLines();e.mode=ev.target.value;render();};
  $('#ecurrency').onchange=ev=>{
    readLines();
    currency=ev.target.value;
    fxRate=savedRate(currency);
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
    else if(b.hasAttribute('data-del'))lines.splice(Number(b.dataset.del),1);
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
        currency,fxRate:built.rate,foreignTotal:built.foreignTotal,total:built.total,items:built.items
      });
      validateExpense(e,g.members);
      if(currency!=='TWD'&&built.rate>0)saveRate(currency,built.rate);
      loadButton(b,true);await save(e);
    }catch(err){error(err.message);}finally{loadButton(b,false);}
  };

  let url='',worker=null,closed=false,request=null;
  const photo=$('#photo'),raw=$('#raw'),progress=$('#progress'),ocrButton=$('#recognize');
  const settingsButton=$('#editor-ai');
  settingsButton.onclick=openAISettings;
  function updateSource(){
    const {active}=preferences();const provider=providers[active];
    $('#ocr-hint').textContent=provider?'按下辨識按鈕會將收據照片送到 '+provider.name+'。'+(hasKey(active)?'':'請先輸入此服務的金鑰。'):'本機 OCR 在瀏覽器處理照片，首次使用會下載繁中與英文模型。';
    ocrButton.textContent=provider?'送到 '+provider.name+' 辨識':'使用本機 OCR 辨識';
  }
  updateSource();
  window.addEventListener('circle-ai-settings',updateSource);
  $('#dialog').addEventListener('close',()=>{closed=true;request?.abort();window.removeEventListener('circle-ai-settings',updateSource);if(url)URL.revokeObjectURL(url);if(worker){worker.terminate();worker=null;}},{once:true});
  photo.onchange=()=>{if(url)URL.revokeObjectURL(url);const f=photo.files[0];$('#preview').hidden=!f;
    if(f){url=URL.createObjectURL(f);$('#preview').src=url;}};
  ocrButton.onclick=async()=>{
    const file=photo.files[0];error('');
    if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>12*1024*1024){error('請選擇 12 MB 以下的 JPG、PNG 或 WebP 圖片。');return;}
    const {active,models}=preferences();
    if(active!=='local'&&!hasKey(active)){error('請先設定 '+providers[active].name+' API Key。');return;}
    loadButton(ocrButton,true);photo.disabled=true;settingsButton.disabled=true;
    if(active!=='local'){
      request=new AbortController();
      const timeout=setTimeout(()=>request.abort(),60000);
      progress.textContent='正在使用 '+providers[active].name+' 辨識…';
      try{
        const data=await imageForAI(file);if(closed)return;
        const text=await requestReceipt(active,models[active],data,request.signal);
        if(!closed){raw.value=text;progress.textContent='辨識完成。請逐行核對品項與金額，再帶入草稿。';}
      }catch(err){
        if(!closed)progress.textContent=err.name==='AbortError'?'請求逾時。可重新辨識或改用本機 OCR。':err instanceof TypeError?'無法連線到服務。請檢查網路或改用本機 OCR。':err.message;
      }finally{clearTimeout(timeout);request=null;loadButton(ocrButton,false);photo.disabled=false;settingsButton.disabled=false;}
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
      const res=await worker.recognize(file);if(closed)return;
      raw.value=res.data.text;progress.textContent='辨識完成，請核對文字後帶入品項。';
    }catch{if(!closed){progress.textContent='辨識未完成。你可以貼上文字，或直接新增品項。';}}
    finally{if(worker){await worker.terminate();worker=null;}loadButton(ocrButton,false);photo.disabled=false;settingsButton.disabled=false;}
  };
  $('#apply-ocr').onclick=()=>{
    error('');
    const detected=detectReceiptCurrency(raw.value);
    const targetCurrency=detected&&CURRENCIES[detected]?detected:currency;
    if(CURRENCIES[targetCurrency].decimals===0 && /\d+\.(?!0+(?:元|円|원|\s|$))\d+\s*(?:元|円|원)?\s*$/m.test(raw.value.normalize('NFKC'))){
      error(`辨識文字含小數金額，但 ${targetCurrency} 為整元計價，請核對幣別或金額後再帶入。`);return;
    }
    const parsed=parseReceipt(raw.value);
    if(!parsed.items.length){error('找不到含品名與金額的行。請每行填「品名 金額」，例如「一壺茶 60」。');return;}
    readLines();
    if(lines.some(l=>l.name||String(l.amount)!=='')&&!confirm('以辨識結果取代目前草稿品項？'))return;
    if(detected&&CURRENCIES[detected]&&detected!==currency){
      currency=detected;
      fxRate=savedRate(currency);
      $('#ecurrency').value=currency;
      $('#efx').value=fxRate;
    }
    lines=parsed.items.map(i=>({...blank(),...i}));
    if(parsed.total!==null)$('#etotal').value=parsed.total;
    const suggested=receiptCategory(raw.value);
    if(suggested)$('#ecat').value=suggested;
    const curNote=detected&&CURRENCIES[detected]?`已偵測幣別 ${detected}（${CURRENCIES[detected].name}），`:'';
    progress.textContent=curNote+'已帶入 '+lines.length+' 項。'+(suggested?'建議分類為「'+suggested+'」。':'')+'請核對匯率、金額與分攤成員。';
    render();
  };
}
