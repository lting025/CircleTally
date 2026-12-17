import {openAISettings} from './ai-settings.js';
import {initAds} from './ads.js';
import {normalizeLoginIdentifier,validatePassword,displayAccount,formatAuthError} from './auth.js';
import {group,uid,today,money,cost,balances,suggestions,categoryStats,memberStats,formatCurrency,formatShareCode,normalizeShareCode} from './ledger.js';
import {local,cloud,cloudClient} from './store.js';
import {loadTheme,applyTheme,openThemeSettings} from './theme.js';
import {$,esc,icon,option,modal,error,notify,loadButton} from './ui.js';
import {editExpense} from './editor.js';

let books=[],active='',view='overview',store=local,client=null,user=null,busy=false,epoch=0,sessionId=null,cloudReady=false;
let filter={q:'',month:'',cat:'',payer:''};
const categories=['餐飲','交通','住宿','購物','娛樂','其他'];
const cfg=window.CIRCLE_CONFIG??{}, configured=Boolean(cfg.supabaseUrl&&cfg.supabaseKey);
const LAST_ID_KEY='circle-split.last-id.v1';
const selectionKey=()=> 'circle-split.current.v1.'+(user?.id??'guest');
const g=()=>books.find(b=>b.id===active);
const name=(book,id)=>book.members.find(m=>m.id===id)?.name??'未知成員';
const cash=n=>(n<0?'-NT$ '+money(-n):'NT$ '+money(n));
const signedCash=n=>(n>0?'+':n<0?'-':'')+'NT$ '+money(Math.abs(n));
const initial=n=>(n.trim().slice(0,1)||'?');
const close=()=>$('#dialog').close();
const resetFilter=()=>{filter={q:'',month:'',cat:'',payer:''};};
const formatMonth=ym=>{const [y,m]=String(ym).split('-');return y&&m?`${y} 年 ${Number(m)} 月`:ym;};

function hasStoredSession(){
  try{return Object.keys(localStorage).some(k=>/^sb-.*-auth-token$/.test(k));}catch{return false;}
}
let authChecked=!configured||!hasStoredSession();

function formatDateHeading(ymd){
  const m=String(ymd??'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return ymd||'未指定日期';
  const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  if(Number.isNaN(d.getTime()))return ymd;
  return `${ymd} · 週${'日一二三四五六'[d.getDay()]}`;
}

function splitLabel(e){
  if(e.mode==='items')return `依品項 · ${e.items.length} 項`;
  return e.mode==='equal'?'整筆均分':'自訂分攤';
}

function filteredExpenses(book){
  const q=filter.q.trim().toLowerCase();
  return [...book.expenses]
    .map((e,idx)=>({e,idx}))
    .sort((a,b)=>b.e.date.localeCompare(a.e.date)||a.idx-b.idx)
    .map(({e})=>e)
    .filter(e=>{
      if(filter.month&&!String(e.date??'').startsWith(filter.month))return false;
      if(filter.cat&&e.category!==filter.cat)return false;
      if(filter.payer&&e.payer!==filter.payer)return false;
      if(!q)return true;
      const hay=[e.title,e.category,e.date,e.note??'',name(book,e.payer),...e.items.map(i=>i.name)].join('\n').toLowerCase();
      return hay.includes(q);
    });
}

function groupByDate(expenses){
  const groups=[];
  for(const e of expenses){
    const last=groups[groups.length-1];
    if(last&&last.date===e.date){last.items.push(e);last.subtotal+=e.total;}
    else groups.push({date:e.date,items:[e],subtotal:e.total});
  }
  return groups;
}

function renderExpenseRows(book){
  const listEl=$('#expense-list'),statusEl=$('#expense-filter-status');
  if(!listEl)return;
  const totalCount=book.expenses.length;
  const filtered=filteredExpenses(book);
  const hasFilter=Boolean(filter.q.trim()||filter.month||filter.cat||filter.payer);

  if(statusEl){
    if(hasFilter&&totalCount>0){
      const filteredSum=filtered.reduce((n,e)=>n+e.total,0);
      statusEl.hidden=false;
      statusEl.innerHTML=`<span>顯示 <span class="mono">${filtered.length} / ${totalCount}</span> 筆 · 篩選合計 <span class="amt">${cash(filteredSum)}</span></span><button type="button" class="link-btn" id="clear-filters">清除篩選</button>`;
    } else {
      statusEl.hidden=true;
      statusEl.replaceChildren();
    }
  }

  if(!totalCount){
    listEl.innerHTML='<p class="empty">尚無支出，從「新增支出」開始。</p>';
    return;
  }
  if(!filtered.length){
    listEl.innerHTML='<p class="empty">沒有符合條件的支出紀錄。</p>';
    return;
  }

  const groups=groupByDate(filtered);
  listEl.innerHTML=groups.map(grp=>`<div class="date-group">
    <div class="date-head">
      <span class="mono">${esc(formatDateHeading(grp.date))}</span>
      <span class="mono">${grp.items.length} 筆 · ${cash(grp.subtotal)}</span>
    </div>
    <div class="list">${grp.items.map(e=>`<button type="button" class="entry" data-exp="${e.id}">
      <span class="entry-main">
        <span class="cat-dot" data-cat="${esc(e.category)}" aria-hidden="true"></span>
        <span class="entry-text">
          <span class="entry-title">${esc(e.title)}</span>
          <span class="entry-meta">${esc(e.category)} · ${esc(name(book,e.payer))}墊付 · ${esc(splitLabel(e))}</span>
        </span>
      </span>
      <span class="entry-right">
        <span class="amt-stack">
          <span class="amt">${cash(e.total)}</span>
          ${e.currency&&e.currency!=='TWD'&&e.foreignTotal?`<span class="amt-foreign">${esc(formatCurrency(e.foreignTotal,e.currency))}</span>`:''}
        </span>
        ${icon('chevron-right')}
      </span>
    </button>`).join('')}</div>
  </div>`).join('');
}

function setDrawer(open){
  const sidebar=$('#sidebar'),backdrop=$('#sidebar-backdrop'),toggle=$('#menu-toggle');
  if(!sidebar||!backdrop||!toggle)return;
  sidebar.classList.toggle('open',open);
  backdrop.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
}

function accountLabel(){
  const statusText=user?(cloudReady?'雲端帳本':'雲端待載入'):(authChecked?'訪客模式':'確認登入中');
  const statusState=user?(cloudReady?'cloud':'pending'):'guest';
  $('#status').textContent=statusText;
  const dot=$('#status-dot');
  if(dot)dot.dataset.state=statusState;
  const mobileStatus=$('#mobile-status');
  if(mobileStatus)mobileStatus.textContent=statusText;
  const accountLabelEl=$('#account .nav-label')??$('#account');
  accountLabelEl.textContent=user?'我的帳號':configured?'登入／註冊':'帳號設定';
}

function guestOnboardingHTML(){
  if(!authChecked){
    return `<section class="panel panel-empty"><h1>正在讀取帳號狀態</h1><p class="empty">請稍候，正在檢查雲端登入資訊。</p></section>`;
  }
  const actions=configured
    ?`<div class="guest-actions">
        <button type="button" class="primary big" id="guest-login">登入帳號</button>
        <button type="button" class="big" id="guest-signup">註冊新帳號</button>
      </div>`
    :`<p class="note">尚未設定 Supabase 連線資訊。請於 <code>config.js</code> 填入公開的 <code>supabaseUrl</code> 與 <code>supabaseKey</code> 後重新整理。</p>`;
  return `<div class="guest-view">
    <section class="guest-hero">
      <p class="guest-eyebrow">
        <svg class="brand-mark" width="20" height="16" viewBox="0 0 24 20" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="7.25" stroke="currentColor" stroke-width="1.75"/>
          <circle cx="15" cy="11" r="7.25" stroke="currentColor" stroke-width="1.75"/>
        </svg>
        <span>小圈圈分帳 · 雲端共享帳本</span>
      </p>
      <h1>聚餐與旅途分帳，登入即可跨裝置同步</h1>
      <p class="guest-sub">專為多人共同消費分帳與轉帳結算設計（非個人收支流水帳）。集中管理多人輪流墊付的支出紀錄、外幣匯率換算與最少筆數的轉帳建議，免收驗證信就能跨裝置同步。</p>
      ${actions}
    </section>

    <section class="guide-steps" aria-label="使用引導步驟">
      <article class="guide-step">
        <span class="step-num">01</span>
        <h2>各自註冊，代碼共用</h2>
        <p>支援 Email 或自訂帳號 ID 註冊登入，朋友輸入帳本頁面顯示的 8 碼分享代碼即可加入同一本帳。</p>
      </article>
      <article class="guide-step">
        <span class="step-num">02</span>
        <h2>多幣別與品項分攤</h2>
        <p>可記錄外幣消費並依匯率換算台幣結算，也能透過 AI 或本機 OCR 辨識多國收據。</p>
      </article>
      <article class="guide-step">
        <span class="step-num">03</span>
        <h2>統計分析與一鍵結算</h2>
        <p>即時呈現分類花費佔比、成員墊付對照與零線雙向收付圖表，轉帳明細一目了然。</p>
      </article>
    </section>

    <section class="guide-features" aria-label="功能亮點">
      <div class="guide-feat"><strong>日期分組與搜尋篩選</strong><span>依日期小計，快速篩選分類與付款人</span></div>
      <div class="guide-feat"><strong>保留外幣原價明細</strong><span>支援日圓、韓元、美元、歐元等 10 種幣別</span></div>
      <div class="guide-feat"><strong>多語收據自動對照</strong><span>支援 Qwen 27B 等視覺模型辨識並翻譯品名</span></div>
      <div class="guide-feat"><strong>個人偏好自動記憶</strong><span>主題色系、AI 金鑰與常用匯率保留於本機</span></div>
    </section>
  </div>`;
}

function render(){
  accountLabel();
  const book=g();
  if(!user){
    $('#book-list').innerHTML='<p class="sidebar-empty">登入帳號即可管理你的群組帳本。</p>';
    $('#screen').innerHTML=guestOnboardingHTML();
    return;
  }

  $('#book-list').innerHTML=books.length
    ?books.map(b=>`<button type="button" class="book-item" data-book="${esc(b.id)}" aria-current="${b.id===active?'true':'false'}"><span class="book-name">${esc(b.name)}</span><span class="book-meta">${b.expenses.length} 筆</span></button>`).join('')
    :'<p class="sidebar-empty">尚無群組</p>';

  if(!book){
    $('#screen').innerHTML=`<section class="panel panel-empty"><h1>${!cloudReady?'正在讀取雲端帳本':'建立或加入共用帳本'}</h1><p class="empty">${!cloudReady?'若載入失敗，可按左側「重新整理」重試。':'你可以建立新的群組帳本，或輸入朋友提供的 8 碼分享代碼一起記帳。'}</p>${cloudReady?`<div class="guest-actions"><button type="button" class="primary" id="empty-join">${icon('key',15)}<span>輸入分享代碼加入</span></button><button type="button" id="empty-new">${icon('plus',15)}<span>建立新群組</span></button></div>`:''}</section>`;
    return;
  }

  const b=balances(book);
  const sum=book.expenses.reduce((v,e)=>v+e.total,0);
  const avg=book.members.length?Math.round(sum/book.members.length):0;
  const sug=suggestions(book);
  const unsettled=sug.reduce((n,t)=>n+t.amount,0);
  const maxAbs=Math.max(...book.members.map(m=>Math.abs(b[m.id])),1);
  const expCount=book.expenses.length;
  const usedCats=[...new Set([...categories,...book.expenses.map(e=>e.category)])];
  const usedMonths=[...new Set(book.expenses.map(e=>String(e.date??'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort((a,b)=>b.localeCompare(a));
  const statsBook=filter.month?{
    ...book,
    expenses:book.expenses.filter(e=>String(e.date??'').startsWith(filter.month)),
    transfers:book.transfers.filter(t=>String(t.date??'').startsWith(filter.month))
  }:book;
  const statsSum=statsBook.expenses.reduce((v,e)=>v+e.total,0);
  const statsExpCount=statsBook.expenses.length;

  const balanceRows=book.members.map(m=>{
    const val=b[m.id];
    const cls=val>0?'is-pos':val<0?'is-neg':'is-zero';
    const role=val>0?'應收':val<0?'應付':'已結清';
    const pct=val===0?0:Math.max(4,Math.min(50,Math.round((Math.abs(val)/maxAbs)*50)));
    return `<button type="button" class="balance-row ${cls}" data-person="${m.id}">
      <span class="balance-person">
        <span class="avatar" aria-hidden="true">${esc(initial(m.name))}</span>
        <span class="balance-name-wrap">
          <span class="balance-name">${esc(m.name)}</span>
          <span class="balance-role">${role}</span>
        </span>
      </span>
      <span class="bar-track" aria-hidden="true"><span class="bar-fill ${cls}" style="--pct:${pct}%"></span></span>
      <span class="balance-amt ${cls}">${signedCash(val)}</span>
    </button>`;
  }).join('');

  const cStats=categoryStats(statsBook);
  const mStats=memberStats(statsBook);
  const maxMemberVal=Math.max(...mStats.flatMap(m=>[m.paid,m.share]),1);

  const catSection=cStats.length?`<div class="cat-stack-bar" aria-hidden="true">${cStats.map(c=>`<span class="cat-stack-seg" data-cat="${esc(c.category)}" style="width:${(c.ratio*100).toFixed(2)}%"></span>`).join('')}</div>
    <div class="cat-stat-list">${cStats.map(c=>{
      const pct=Math.round(c.ratio*100);
      return `<button type="button" class="cat-stat-row" data-filter-cat="${esc(c.category)}">
        <span class="cat-stat-label"><span class="cat-dot" data-cat="${esc(c.category)}" aria-hidden="true"></span><span>${esc(c.category)}</span><span class="mono muted">${c.count} 筆</span></span>
        <span class="cat-bar-track" aria-hidden="true"><span class="cat-bar-fill" data-cat="${esc(c.category)}" style="width:${Math.max(3,pct)}%"></span></span>
        <span class="cat-stat-nums"><span class="amt">${cash(c.amount)}</span><span class="mono muted">${pct}%</span></span>
      </button>`;
    }).join('')}</div>
    <p class="panel-foot spread-foot"><span>${filter.month?esc(formatMonth(filter.month))+' 合計':'總支出合計'}</span><span class="amt">${cash(statsSum)}</span></p>`:'<p class="empty">尚無支出資料可統計。</p>';

  const memberSection=`<div class="twin-legend" aria-hidden="true"><span><i class="legend-swatch is-paid"></i>已墊付</span><span><i class="legend-swatch is-share"></i>應分攤</span></div>
    <div class="member-table">
      <div class="member-table-head"><span>成員</span><span class="right">已墊付</span><span class="right">應分攤</span><span class="right">淨收付</span></div>
      ${mStats.map(m=>{
        const cls=m.net>0?'is-pos':m.net<0?'is-neg':'is-zero';
        const paidPct=m.paid?Math.max(3,Math.round((m.paid/maxMemberVal)*100)):0;
        const sharePct=m.share?Math.max(3,Math.round((m.share/maxMemberVal)*100)):0;
        return `<button type="button" class="member-table-row" data-person="${m.id}">
          <span class="member-cell">
            <span class="member-cell-top"><span class="avatar" aria-hidden="true">${esc(initial(m.name))}</span><span class="balance-name">${esc(m.name)}</span></span>
            <span class="twin-bars" aria-hidden="true">
              <span class="twin-bar-track"><span class="twin-bar-fill is-paid" style="width:${paidPct}%"></span></span>
              <span class="twin-bar-track"><span class="twin-bar-fill is-share" style="width:${sharePct}%"></span></span>
            </span>
          </span>
          <span class="right amt">${cash(m.paid)}</span>
          <span class="right amt muted">${cash(m.share)}</span>
          <span class="right balance-amt ${cls}">${signedCash(m.net)}</span>
        </button>`;
      }).join('')}
      <div class="member-table-foot"><span>合計</span><span class="right amt">${cash(statsSum)}</span><span class="right amt">${cash(statsSum)}</span><span class="right amt muted">NT$ 0</span></div>
    </div>`;

  const settlements=sug.map((t,i)=>`<div class="entry">
    <span>
      <span class="transfer-route">${esc(name(book,t.from))}${icon('arrow-right',14)}${esc(name(book,t.to))}</span>
      <span class="entry-meta amt">${cash(t.amount)}</span>
    </span>
    <button type="button" class="mini" data-pay="${i}">記錄已轉帳</button>
  </div>`).join('');

  const history=book.transfers.map(t=>`<div class="entry">
    <span>
      <span class="transfer-route">${esc(name(book,t.from))}${icon('arrow-right',14)}${esc(name(book,t.to))}</span>
      <span class="entry-meta"><span class="mono">${esc(t.date)}</span> · <span class="amt">${cash(t.amount)}</span></span>
    </span>
    <button type="button" class="mini" data-undo="${t.id}">撤銷</button>
  </div>`).join('');

  const shareCode=formatShareCode(book.shareCode||'');
  const collabCount=book.collaboratorCount??1;
  $('#screen').innerHTML=`<header class="page-head">
      <div class="page-title-wrap">
        <h1>${esc(book.name)}</h1>
        <p class="page-meta">${book.members.length} 位成員 · ${expCount} 筆支出 · 新臺幣${collabCount>1?` · ${collabCount} 個帳號共用`:''}</p>
        ${shareCode?`<div class="share-bar">
          <span class="share-label">分享代碼</span>
          <code class="share-code" id="book-share-code">${esc(shareCode)}</code>
          <button type="button" class="mini share-btn" id="copy-share-code">${icon('copy',14)}<span>複製</span></button>
          <button type="button" class="mini share-btn" id="open-share-modal">${icon('users',14)}<span>共用設定</span></button>
        </div>`:''}
      </div>
      <button type="button" class="primary big" id="new-exp">${icon('plus')}<span>新增支出</span></button>
    </header>

    <section class="stats" aria-label="帳本摘要">
      <div class="stat">
        <span class="stat-label">群組總支出</span>
        <span class="stat-value">${cash(sum)}</span>
        <span class="stat-sub">共 ${expCount} 筆消費</span>
      </div>
      <div class="stat">
        <span class="stat-label">每人平均</span>
        <span class="stat-value">${cash(avg)}</span>
        <span class="stat-sub">${book.members.length} 位成員平均參考</span>
      </div>
      <div class="stat">
        <span class="stat-label">待結清金額</span>
        <span class="stat-value ${unsettled>0?'is-accent':''}">${cash(unsettled)}</span>
        <span class="stat-sub">${sug.length?`需 ${sug.length} 筆轉帳結清`:'目前全部結清'}</span>
      </div>
    </section>

    <nav class="tabs" aria-label="帳本頁面">
      <button type="button" data-tab="overview" class="${view==='overview'?'on':''}" aria-current="${view==='overview'?'page':'false'}">群組總覽</button>
      <button type="button" data-tab="stats" class="${view==='stats'?'on':''}" aria-current="${view==='stats'?'page':'false'}">消費統計</button>
      <button type="button" data-tab="settle" class="${view==='settle'?'on':''}" aria-current="${view==='settle'?'page':'false'}">轉帳結算${sug.length?`<span class="tab-count">${sug.length}</span>`:''}</button>
    </nav>

    ${view==='overview'?`<div class="grid">
      <section class="panel">
        <div class="spread">
          <h2>支出紀錄</h2>
          <span class="ledger-total">合計 ${cash(sum)}</span>
        </div>
        ${expCount?`<div class="filter-bar">
          <div class="search-wrap">${icon('search',15)}<input type="search" id="exp-search" placeholder="搜尋支出、品項、備註或付款人" value="${esc(filter.q)}" aria-label="搜尋支出"></div>
          <select id="exp-month" aria-label="篩選月份">${option('','全部月份',filter.month)}${usedMonths.map(m=>option(m,formatMonth(m),filter.month)).join('')}</select>
          <select id="exp-cat" aria-label="篩選分類">${option('','全部分類',filter.cat)}${usedCats.map(c=>option(c,c,filter.cat)).join('')}</select>
          <select id="exp-payer" aria-label="篩選付款人">${option('','全部付款人',filter.payer)}${book.members.map(m=>option(m.id,m.name,filter.payer)).join('')}</select>
        </div>
        <div id="expense-filter-status" class="filter-status" hidden></div>`:''}
        <div id="expense-list" class="date-groups"></div>
      </section>
      <section class="panel">
        <div class="spread">
          <h2>成員收付</h2>
          <button type="button" class="mini" id="add-member">${icon('plus',14)}<span>成員</span></button>
        </div>
        <div class="balance-list">${balanceRows}</div>
        <p class="panel-foot">零線左側為應付，右側為應收。點選成員查看個人明細。</p>
      </section>
    </div>`:view==='stats'?`${usedMonths.length?`<div class="stats-bar">
        <span class="muted">統計月份</span>
        <select id="stats-month" aria-label="統計月份">${option('','全部月份',filter.month)}${usedMonths.map(m=>option(m,formatMonth(m),filter.month)).join('')}</select>
      </div>`:''}<div class="grid stats-grid">
      <section class="panel">
        <div class="spread">
          <h2>分類花費佔比</h2>
          <span class="ledger-total">共 ${statsExpCount} 筆</span>
        </div>
        ${catSection}
      </section>
      <section class="panel">
        <div class="spread">
          <h2>成員墊付與分攤總覽</h2>
          <span class="ledger-total">${book.members.length} 位成員</span>
        </div>
        ${memberSection}
      </section>
    </div>`:`<div class="grid">
      <section class="panel">
        <div class="spread">
          <h2>建議轉帳</h2>
          <span class="ledger-total">${sug.length} 筆</span>
        </div>
        <div class="list">${settlements||'<p class="empty">目前全部結清。</p>'}</div>
      </section>
      <section class="panel">
        <div class="spread">
          <h2>已登記轉帳</h2>
          <span class="ledger-total">${book.transfers.length} 筆</span>
        </div>
        <div class="list">${history||'<p class="empty">尚無轉帳紀錄。</p>'}</div>
      </section>
    </div>`}`;

  if(view==='overview')renderExpenseRows(book);
}

async function reload(quiet=false){
  if(busy)return;
  if(!user){
    books=[];active='';cloudReady=false;render();
    if(!quiet)notify('請先登入帳號以同步雲端帳本');
    return;
  }
  const ticket=++epoch;
  try{
    const rows=await store.list();if(ticket!==epoch)return;
    let preferred=active;
    try{preferred=preferred||localStorage.getItem(selectionKey());}catch{}
    books=rows;
    active=books.some(b=>b.id===preferred)?preferred:(books[0]?.id||'');
    cloudReady=true;render();if(!quiet)notify('已重新讀取帳本');
  }catch(err){if(ticket===epoch){render();notify('讀取失敗：'+err.message);}}
}

async function persist(book,toastMsg){
  if(busy)throw Error('上一筆資料儲存中。');
  // Clone before changing. A failed write keeps the last confirmed screen intact.
  busy=true;epoch++;const source=store;
  try{
    const saved=await source.save(book);
    if(source!==store)return;
    books=[saved,...books.filter(b=>b.id!==saved.id)];
    active=saved.id;
    try{localStorage.setItem(selectionKey(),active);}catch{}
    render();close();notify(toastMsg||(user?'已儲存到雲端帳本':'已儲存在此瀏覽器'));
  }finally{busy=false;}
}

function entryEditor(e) {
  const book=structuredClone(g());
  if(!book)return;
  editExpense(book,e,async updated=>{
    const next=structuredClone(book);
    const i=next.expenses.findIndex(x=>x.id===updated.id);
    if(i<0)next.expenses.unshift(updated);else next.expenses[i]=updated;
    await persist(next);
  });
}

function handleForm(id,fn){
  $(id).onsubmit=async ev=>{
    ev.preventDefault();error('');const button=ev.submitter??ev.target.querySelector('[type=submit]');
    try{loadButton(button,true);await fn();}catch(err){error(err.message);}finally{loadButton(button,false);}
  };
}

async function copyText(text,msg='已複製分享代碼'){
  try{
    if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);notify(msg);return;}
  }catch{}
  const ta=document.createElement('textarea');
  ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.append(ta);ta.select();
  try{document.execCommand('copy');notify(msg);}catch{notify('請手動複製代碼：'+text);}
  finally{ta.remove();}
}

function joinGroup(){
  if(!user){openAccount('login');notify('請先登入或註冊自己的帳號，再輸入分享代碼加入帳本');return;}
  if(!cloudReady){notify('請先重新整理，確認雲端帳本載入成功。');return;}
  setDrawer(false);
  modal('加入共用帳本',`<p class="note">向帳本建立者取得頁面上的 8 碼分享代碼，輸入後即可與對方同步查看與記帳。</p>
    <form id="join-form">
      <label class="field">分享代碼<input type="text" id="join-code-input" class="mono code-input" maxlength="12" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例如：K7M4-P9X2"></label>
      <div class="actions"><button type="submit" class="primary">加入帳本</button></div>
    </form>`);
  handleForm('#join-form',async()=>{
    const clean=normalizeShareCode($('#join-code-input').value);
    const joinedId=await store.join(clean);
    active=joinedId;
    try{localStorage.setItem(selectionKey(),active);}catch{}
    close();
    await reload(true);
    notify('已加入共用帳本');
  });
}

function openShareModal(){
  const book=g();
  if(!book)return;
  const code=formatShareCode(book.shareCode||'');
  const collabCount=book.collaboratorCount??1;
  const isOwner=book.isOwner!==false;
  modal('共用帳本設定',`<div class="share-hero-box">
      <span class="share-label">此帳本的分享代碼</span>
      <strong class="share-code-lg" id="modal-share-code">${esc(code||'尚未產生')}</strong>
      <div class="guest-actions" style="justify-content:center;margin-top:12px;">
        <button type="button" class="primary mini" id="modal-copy-code">${icon('copy',14)}<span>複製分享代碼</span></button>
      </div>
    </div>
    <p class="note">目前共有 <strong>${collabCount}</strong> 個帳號共用此帳本。朋友註冊並登入自己的帳號後，從左側「我的帳本 → 加入」輸入上方代碼即可共同記帳。</p>
    <div class="actions">
      ${isOwner?'<button type="button" id="delete-book" class="danger">刪除此帳本</button><button type="button" id="regen-share-code">重新產生代碼</button>':'<button type="button" id="leave-shared-book" class="danger">退出此共用帳本</button>'}
    </div>`);

  $('#modal-copy-code').onclick=()=>copyText(code);
  const delBook=$('#delete-book');
  if(delBook){
    delBook.onclick=()=>{
      modal('確認刪除帳本',`<p class="note">刪除後將永久移除「${esc(book.name)}」的所有支出與轉帳紀錄（目前共 ${book.expenses.length} 筆支出；所有共用成員也將無法再存取），此操作無法復原。</p>
        <div class="actions">
          <button type="button" id="cancel-delete-book">返回</button>
          <button type="button" id="confirm-delete-book" class="danger-solid">確認刪除帳本</button>
        </div>`);
      $('#cancel-delete-book').onclick=openShareModal;
      $('#confirm-delete-book').onclick=async()=>{
        const btn=$('#confirm-delete-book');
        error('');
        try{
          loadButton(btn,true);
          await store.remove(book.id);
          books=books.filter(b=>b.id!==book.id);
          active=books[0]?.id||'';
          try{localStorage.setItem(selectionKey(),active);}catch{}
          view='overview';
          resetFilter();
          close();
          render();
          notify('已刪除帳本');
        }catch(err){error(err.message);}finally{loadButton(btn,false);}
      };
    };
  }
  const regen=$('#regen-share-code');
  if(regen){
    regen.onclick=()=>{
      modal('確認重新產生代碼',`<p class="note">確定重新產生新的分享代碼？舊代碼將立即失效（已加入的朋友仍會保留存取權限）。</p>
        <div class="actions">
          <button type="button" id="cancel-regen-code">返回</button>
          <button type="button" id="confirm-regen-code" class="primary">確認重新產生</button>
        </div>`);
      $('#cancel-regen-code').onclick=openShareModal;
      $('#confirm-regen-code').onclick=async()=>{
        const btn=$('#confirm-regen-code');
        error('');
        try{
          loadButton(btn,true);
          const nextCode=await store.regenerateCode(book.id);
          books=books.map(b=>b.id===book.id?{...b,shareCode:nextCode}:b);
          render();
          openShareModal();
          notify('已產生新的分享代碼');
        }catch(err){error(err.message);}finally{loadButton(btn,false);}
      };
    };
  }
  const leave=$('#leave-shared-book');
  if(leave){
    leave.onclick=()=>{
      modal('確認退出共用帳本',`<p class="note">確定退出這個共用帳本？之後需重新輸入分享代碼才能再次加入。</p>
        <div class="actions">
          <button type="button" id="cancel-leave-book">返回</button>
          <button type="button" id="confirm-leave-book" class="danger-solid">確認退出</button>
        </div>`);
      $('#cancel-leave-book').onclick=openShareModal;
      $('#confirm-leave-book').onclick=async()=>{
        const btn=$('#confirm-leave-book');
        error('');
        try{
          loadButton(btn,true);
          await store.leave(book.id);
          books=books.filter(b=>b.id!==book.id);
          active=books[0]?.id||'';
          try{localStorage.setItem(selectionKey(),active);}catch{}
          close();
          render();
          notify('已退出共用帳本');
        }catch(err){error(err.message);}finally{loadButton(btn,false);}
      };
    };
  }
}

function newGroup(){
  if(!user){openAccount('signup');notify('請先登入或註冊帳號以建立帳本');return;}
  if(!cloudReady){notify('請先重新整理，確認雲端帳本載入成功。');return;}
  setDrawer(false);
  modal('建立群組',`<form id="group-form"><label class="field">群組名稱<input id="group-name" maxlength="80" required placeholder="例如：九州旅行"></label>
    <label class="field">成員姓名<textarea id="group-members" required rows="4" placeholder="每行一人，也可以用頓號分隔"></textarea></label>
    <div class="actions"><button type="submit" class="primary">建立帳本</button></div></form>`);
  handleForm('#group-form',async()=>{
    const names=$('#group-members').value.split(/[\n、,，]/).map(x=>x.trim()).filter(Boolean),title=$('#group-name').value.trim();
    if(!title||!names.length||new Set(names).size!==names.length||names.some(n=>n.length>40))throw Error('請輸入群組名稱，並確認成員姓名不重複且在 40 字內。');
    await persist(group(title,names));
  });
}

function addMember(){
  const book=structuredClone(g());
  if(!book)return;
  modal('新增成員','<form id="member-form"><label class="field">成員姓名<input id="mname" maxlength="40" required></label><div class="actions"><button type="submit" class="primary">加入群組</button></div></form>');
  handleForm('#member-form',async()=>{
    const n=$('#mname').value.trim();
    const current=g();
    if(!current)throw Error('找不到目前帳本。');
    if(!n||current.members.some(m=>m.name===n))throw Error('請輸入不同的成員姓名。');
    await persist({...structuredClone(current),members:[...current.members,{id:uid(),name:n}]});
  });
}

function detail(id){
  const book=g(),e=book?.expenses.find(x=>x.id===id);
  if(!book||!e)return;
  const foreign=e.currency&&e.currency!=='TWD'&&e.foreignTotal;
  modal(e.title,`<p class="muted">${esc(e.date)} · ${esc(e.category)} · ${esc(name(book,e.payer))}墊付</p><b class="amount">${cash(e.total)}</b>
    ${foreign?`<p class="fx-detail mono">原幣 ${esc(formatCurrency(e.foreignTotal,e.currency))} · 匯率 ${esc(e.fxRate)}</p>`:''}
    <div class="list">${e.items.map(i=>`<div class="entry"><span><span class="entry-title">${esc(i.name)} × ${i.qty}</span><span class="entry-meta">${i.shares.map(s=>esc(name(book,s.member))+' '+cash(s.amount)).join('、')}</span></span><span class="amt-stack"><span class="amt">${cash(i.amount)}</span>${foreign&&i.foreignAmount!=null?`<span class="amt-foreign">${esc(formatCurrency(i.foreignAmount,e.currency))}</span>`:''}</span></div>`).join('')}</div>
    ${e.note?.trim()?`<details class="expense-note"><summary><span>備註／收據原文</span>${icon('chevron-right')}</summary><pre class="expense-note-text">${esc(e.note)}</pre></details>`:''}
    <div class="actions"><button type="button" id="delete-exp" class="danger">刪除支出</button><button type="button" id="edit-exp" class="primary">編輯支出</button></div>`);
  $('#edit-exp').onclick=()=>entryEditor(e);
  $('#delete-exp').onclick=()=>{
    modal('確認刪除支出',`<p class="muted">${esc(e.date)} · ${esc(e.category)} · ${esc(name(book,e.payer))}墊付</p>
      <p class="transfer-route" style="margin-top:4px;">${esc(e.title)}</p>
      <b class="amount">${cash(e.total)}</b>
      <p class="note">刪除這筆支出後會立即重新計算成員餘額（已登記的轉帳紀錄仍會保留）。確定要刪除嗎？</p>
      <div class="actions">
        <button type="button" id="cancel-delete-exp">返回</button>
        <button type="button" id="confirm-delete-exp" class="danger-solid">確認刪除</button>
      </div>`);
    $('#cancel-delete-exp').onclick=()=>detail(id);
    $('#confirm-delete-exp').onclick=async()=>{
      const btn=$('#confirm-delete-exp');
      error('');
      try{
        loadButton(btn,true);
        const current=g();
        if(!current)throw Error('找不到目前帳本。');
        const next={...structuredClone(current),expenses:current.expenses.filter(x=>x.id!==id)};
        await persist(next,'已刪除支出');
      }catch(err){error(err.message);}finally{loadButton(btn,false);}
    };
  };
}

function person(id){
  const book=g();
  if(!book||!book.members.some(m=>m.id===id))return;
  const net=balances(book)[id], paid=book.expenses.filter(e=>e.payer===id).reduce((n,e)=>n+e.total,0),
    used=book.expenses.reduce((n,e)=>n+cost(e,id),0);
  const list=book.expenses.filter(e=>e.payer===id||e.items.some(i=>i.shares.some(s=>s.member===id)));
  const transfers=book.transfers.filter(t=>t.from===id||t.to===id);
  modal(name(book,id)+'的明細',`<div class="ledger-summary">
      <div><span>已墊付</span><b>${cash(paid)}</b></div>
      <div><span>應分攤</span><b>${cash(used)}</b></div>
      <div><span>${net>0?'目前應收':net<0?'目前應付':'目前已結清'}</span><b>${cash(Math.abs(net))}</b></div>
    </div>
    <h3 class="detail-section-title">消費明細</h3>
    <div class="list">${list.map(e=>`<div class="entry"><span><span class="entry-title">${esc(e.title)}</span><span class="entry-meta">${e.items.filter(i=>i.shares.some(s=>s.member===id)).map(i=>esc(i.name)+' '+cash(i.shares.find(s=>s.member===id).amount)).join('、')||'僅墊付'}</span></span><span class="amt">${cash(cost(e,id))}</span></div>`).join('')||'<p class="empty">尚無消費。</p>'}</div>
    <h3 class="detail-section-title">轉帳紀錄</h3>
    <div class="list">${transfers.map(t=>`<div class="entry"><span><span class="entry-title">${t.from===id?'轉出給 '+esc(name(book,t.to)):'收到 '+esc(name(book,t.from))+' 的轉帳'}</span><span class="entry-meta mono">${esc(t.date)}</span></span><span class="amt">${cash(t.amount)}</span></div>`).join('')||'<p class="empty">尚無轉帳。</p>'}</div>`);
}

function recordTransfer(t,undo){
  const book=structuredClone(g());
  if(!book||!t)return;
  modal(undo?'撤銷轉帳':'記錄已轉帳',`<form id="transfer-form"><p class="transfer-route">${esc(name(book,t.from))}${icon('arrow-right',14)}${esc(name(book,t.to))}</p><b class="amount">${cash(t.amount)}</b>
    <p class="note">${undo?'撤銷後會重新計算兩人的待收付金額。':'請在實際轉帳完成後登記。'}</p><div class="actions"><button class="primary" type="submit">${undo?'確認撤銷':'確認已轉帳'}</button></div></form>`);
  handleForm('#transfer-form',async()=>await persist({...book,transfers:undo?book.transfers.filter(x=>x.id!==t.id):[{...t,id:uid(),date:today()},...book.transfers]}));
}

function openAccount(initialMode='login'){
  setDrawer(false);
  if(user){
    modal('我的帳號',`<p class="note wrap">${esc(displayAccount(user))}</p><p>此帳號可以在其他裝置以同一組 Email／帳號 ID 與密碼讀取自己的雲端帳本。</p><div class="actions"><button type="button" id="logout">登出此裝置</button></div>`);
    $('#logout').onclick=async()=>{
      const btn=$('#logout');
      try{
        loadButton(btn,true);
        try{localStorage.removeItem(LAST_ID_KEY);}catch{}
        const {error:e}=await client.auth.signOut({scope:'local'});
        if(e)throw e;
        if($('#dialog').contains(btn))close();
        notify('已登出帳號');
      }catch(e){error(e.message);}finally{loadButton(btn,false);}
    };return;
  }
  if(!configured){modal('帳號設定','<p>尚未設定 Supabase 連線。請在 Supabase 執行 supabase/schema.sql、於 Authentication → Providers → Email 關閉「Confirm email」，並填寫 config.js 的 Supabase 網址與公開金鑰。</p>');return;}
  let mode=initialMode==='signup'?'signup':'login';
  let lastId='';
  try{lastId=localStorage.getItem(LAST_ID_KEY)||'';}catch{}
  modal('登入雲端帳本',`<div class="auth-tabs" role="tablist" aria-label="帳號模式">
      <button type="button" role="tab" data-auth-mode="login" aria-selected="${mode==='login'?'true':'false'}">登入</button>
      <button type="button" role="tab" data-auth-mode="signup" aria-selected="${mode==='signup'?'true':'false'}">註冊帳號</button>
    </div>
    <p class="note" id="auth-hint"></p>
    <form id="auth-form">
      <label class="field">Email 或帳號 ID<input type="text" id="auth-id" required autocomplete="${mode==='login'?'username':'off'}" autocapitalize="none" spellcheck="false" value="${mode==='login'?esc(lastId):''}" placeholder="例如：name@gmail.com 或 lting025"></label>
      <label class="field">密碼<input type="password" id="auth-pw" required minlength="6" maxlength="72" autocomplete="${mode==='login'?'current-password':'new-password'}" placeholder="至少 6 碼"></label>
      <div class="actions"><button type="submit" class="primary" id="auth-submit"></button></div>
    </form>`);

  const tabs=document.querySelector('.auth-tabs');
  function syncMode(){
    for(const btn of tabs.querySelectorAll('[data-auth-mode]'))btn.setAttribute('aria-selected',String(btn.dataset.authMode===mode));
    $('#auth-hint').textContent=mode==='login'
      ?'輸入已註冊的 Email 或帳號 ID 與密碼，手機與電腦皆可同步帳本。'
      :'可使用常用 Email 或自訂帳號 ID（3–32 碼英數字）註冊，不需驗證信。';
    $('#auth-id').setAttribute('autocomplete',mode==='login'?'username':'off');
    $('#auth-pw').setAttribute('autocomplete',mode==='login'?'current-password':'new-password');
    $('#auth-submit').textContent=mode==='login'?'登入雲端帳本':'建立帳號並登入';
  }
  syncMode();

  tabs.onclick=ev=>{
    const b=ev.target.closest('[data-auth-mode]');if(!b)return;
    const nextMode=b.dataset.authMode;
    if(nextMode===mode)return;
    const idInput=$('#auth-id'),pwInput=$('#auth-pw');
    if(nextMode==='signup'){
      if(idInput.value===lastId)idInput.value='';
      pwInput.value='';
    }else if(nextMode==='login'&&!idInput.value&&lastId){
      idInput.value=lastId;
    }
    mode=nextMode;syncMode();error('');
  };

  handleForm('#auth-form',async()=>{
    const {email,display}=normalizeLoginIdentifier($('#auth-id').value);
    const password=validatePassword($('#auth-pw').value);
    await ensureClient();
    try{
      if(mode==='login'){
        const {error:e}=await client.auth.signInWithPassword({email,password});
        if(e)throw e;
        try{localStorage.setItem(LAST_ID_KEY,display);}catch{}
        close();notify('已登入雲端帳本');
      } else {
        const {data,error:e}=await client.auth.signUp({email,password,options:{data:{login_id:display}}});
        if(e)throw e;
        if(!data?.session){
          throw Error('帳號已建立，但 Supabase 目前開啟了「Confirm email」。請到 Supabase → Authentication → Providers → Email 關閉「Confirm email」，再切換到「登入」即可使用。');
        }
        try{localStorage.setItem(LAST_ID_KEY,display);}catch{}
        close();notify('註冊成功，已登入雲端帳本');
      }
    }catch(err){throw Error(formatAuthError(err));}
  });
}

let setup;
async function ensureClient(){
  if(client)return client;
  if(!setup)setup=cloudClient(cfg).then(async c=>{
    client=c;
    c.auth.onAuthStateChange((event,session)=>{
      authChecked=true;
      if(event==='SIGNED_OUT'){try{localStorage.removeItem(LAST_ID_KEY);}catch{}}
      const next=session?.user?.id??null;
      if(sessionId===next)return;
      sessionId=next;
      setTimeout(async()=>{
        if(sessionId!==next)return;
        epoch++;user=session?.user??null;store=user?cloud(c):local;cloudReady=false;books=[];active='';resetFilter();
        if($('#dialog').open)close();render();await reload(true);
      },0);
    });
    const slowTimer=setTimeout(()=>{
      if(!authChecked){
        authChecked=true;
        render();
        notify('雲端登入回應較慢，請稍候或按左側重新整理重試');
      }
    },6000);
    let session=null;
    try{
      const res=await c.auth.getSession();
      session=res?.data?.session??null;
    }finally{
      clearTimeout(slowTimer);
      authChecked=true;
    }
    const next=session?.user?.id??null;
    if(next&&sessionId!==next){
      sessionId=next;epoch++;user=session.user;store=cloud(c);cloudReady=false;
      await reload(true);
    } else if(!user){
      render();
    }
    return c;
  }).catch(err=>{authChecked=true;setup=null;render();throw err;});
  return setup;
}

applyTheme(loadTheme());
initAds(cfg.adsense);
$('#theme-open').onclick=()=>{setDrawer(false);openThemeSettings();};
$('#ai-open').onclick=()=>{setDrawer(false);openAISettings();};
$('#close').onclick=()=>{if(!busy)close();};
$('#dialog').addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
$('#join-group').onclick=joinGroup;
$('#new-group').onclick=newGroup;
$('#refresh').onclick=()=>{setDrawer(false);reload();};
$('#account').onclick=()=>openAccount('login');
$('#menu-toggle').onclick=()=>setDrawer(true);
$('#sidebar-close').onclick=()=>setDrawer(false);
$('#sidebar-backdrop').onclick=()=>setDrawer(false);
window.addEventListener('keydown',ev=>{if(ev.key==='Escape')setDrawer(false);});

$('#book-list').onclick=ev=>{
  const b=ev.target.closest('[data-book]');if(!b||busy)return;
  active=b.dataset.book;
  try{localStorage.setItem(selectionKey(),active);}catch{}
  view='overview';resetFilter();setDrawer(false);render();
};

$('#screen').oninput=ev=>{
  if(ev.target.id==='exp-search'){filter.q=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
};

$('#screen').onchange=ev=>{
  if(ev.target.id==='exp-month'){filter.month=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
  else if(ev.target.id==='stats-month'){filter.month=ev.target.value;render();}
  else if(ev.target.id==='exp-cat'){filter.cat=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
  else if(ev.target.id==='exp-payer'){filter.payer=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
};

$('#screen').onclick=ev=>{
  const b=ev.target.closest('button');if(!b||busy)return;
  if(b.id==='guest-login')openAccount('login');
  else if(b.id==='guest-signup')openAccount('signup');
  else if(b.id==='empty-join')joinGroup();
  else if(b.id==='empty-new')newGroup();
  else if(b.id==='copy-share-code')copyText(formatShareCode(g()?.shareCode||''));
  else if(b.id==='open-share-modal')openShareModal();
  else if(b.dataset.tab){view=b.dataset.tab;render();}
  else if(b.id==='new-exp')entryEditor(null);
  else if(b.id==='add-member')addMember();
  else if(b.id==='clear-filters'){
    resetFilter();
    const s=$('#exp-search'),m=$('#exp-month'),c=$('#exp-cat'),p=$('#exp-payer');
    if(s)s.value='';if(m)m.value='';if(c)c.value='';if(p)p.value='';
    const book=g();if(book)renderExpenseRows(book);
  }
  else if(b.dataset.filterCat){
    filter={...filter,q:'',cat:b.dataset.filterCat,payer:''};
    view='overview';
    render();
  }
  else if(b.dataset.exp)detail(b.dataset.exp);
  else if(b.dataset.person)person(b.dataset.person);
  else if(b.hasAttribute('data-pay'))recordTransfer(suggestions(g())[Number(b.dataset.pay)],false);
  else if(b.dataset.undo)recordTransfer(g().transfers.find(t=>t.id===b.dataset.undo),true);
};

window.addEventListener('focus',()=>{if(user&&!busy&&!$('#dialog').open)reload(true);});
render();
if(configured)ensureClient().catch(err=>notify('雲端登入元件未載入：'+err.message));
