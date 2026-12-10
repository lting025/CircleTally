import {openAISettings} from './ai-settings.js';
import {clearKeys} from './ai.js';
import {normalizeLoginIdentifier,validatePassword,displayAccount,formatAuthError} from './auth.js';
import {group,uid,today,money,cost,balances,suggestions,categoryStats,memberStats,formatCurrency} from './ledger.js';
import {local,cloud,cloudClient} from './store.js';
import {loadTheme,applyTheme,openThemeSettings} from './theme.js';
import {$,esc,icon,option,modal,error,notify,loadButton} from './ui.js';
import {editExpense} from './editor.js';

let books=[],active='',view='overview',store=local,client=null,user=null,busy=false,epoch=0,sessionId=null,cloudReady=false;
let filter={q:'',cat:'',payer:''};
const categories=['餐飲','交通','住宿','購物','娛樂','其他'];
const cfg=window.CIRCLE_CONFIG??{}, configured=Boolean(cfg.supabaseUrl&&cfg.supabaseKey);
const selectionKey=()=> 'circle-split.current.'+location.pathname+'.'+(user?.id??'demo');
const g=()=>books.find(b=>b.id===active);
const name=(book,id)=>book.members.find(m=>m.id===id)?.name??'未知成員';
const cash=n=>'NT$ '+money(n);
const signedCash=n=>(n>0?'+':n<0?'-':'')+'NT$ '+money(Math.abs(n));
const initial=n=>(n.trim().slice(0,1)||'?');
const close=()=>$('#dialog').close();
const resetFilter=()=>{filter={q:'',cat:'',payer:''};};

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
      if(filter.cat&&e.category!==filter.cat)return false;
      if(filter.payer&&e.payer!==filter.payer)return false;
      if(!q)return true;
      const hay=[e.title,e.category,e.date,name(book,e.payer),...e.items.map(i=>i.name)].join('\n').toLowerCase();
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
  const hasFilter=Boolean(filter.q.trim()||filter.cat||filter.payer);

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
  const statusText=user?(cloudReady?'雲端帳本':'雲端待載入'):'本機示範';
  const statusState=user?(cloudReady?'cloud':'pending'):'local';
  $('#status').textContent=statusText;
  const dot=$('#status-dot');
  if(dot)dot.dataset.state=statusState;
  const mobileStatus=$('#mobile-status');
  if(mobileStatus)mobileStatus.textContent=statusText;
  const accountLabelEl=$('#account .nav-label')??$('#account');
  accountLabelEl.textContent=user?'我的帳號':configured?'登入':'帳號設定';
}

function render(){
  accountLabel();
  const book=g();
  $('#book-list').innerHTML=books.length
    ?books.map(b=>`<button type="button" class="book-item" data-book="${esc(b.id)}" aria-current="${b.id===active?'true':'false'}"><span class="book-name">${esc(b.name)}</span><span class="book-meta">${b.expenses.length} 筆</span></button>`).join('')
    :'<p class="sidebar-empty">尚無群組</p>';

  if(!book){
    $('#screen').innerHTML=`<section class="panel panel-empty"><h1>${user&&!cloudReady?'正在讀取雲端帳本':'建立你的第一個小圈圈'}</h1><p class="empty">${user&&!cloudReady?'若載入失敗，可按左側「重新整理」重試。':'從左側「我的帳本」旁按「＋」建立群組並加入成員，即可記下第一筆支出。'}</p></section>`;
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

  const cStats=categoryStats(book);
  const mStats=memberStats(book);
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
    <p class="panel-foot spread-foot"><span>總支出合計</span><span class="amt">${cash(sum)}</span></p>`:'<p class="empty">尚無支出資料可統計。</p>';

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
      <div class="member-table-foot"><span>合計</span><span class="right amt">${cash(sum)}</span><span class="right amt">${cash(sum)}</span><span class="right amt muted">NT$ 0</span></div>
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

  $('#screen').innerHTML=`<header class="page-head">
      <div class="page-title-wrap">
        <h1>${esc(book.name)}</h1>
        <p class="page-meta">${book.members.length} 位成員 · ${expCount} 筆支出 · 新臺幣</p>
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
          <div class="search-wrap">${icon('search',15)}<input type="search" id="exp-search" placeholder="搜尋支出、品項或付款人" value="${esc(filter.q)}" aria-label="搜尋支出"></div>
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
    </div>`:view==='stats'?`<div class="grid stats-grid">
      <section class="panel">
        <div class="spread">
          <h2>分類花費佔比</h2>
          <span class="ledger-total">共 ${expCount} 筆</span>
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
  const ticket=++epoch;
  try{
    const rows=await store.list();if(ticket!==epoch)return;
    books=rows;const preferred=active||sessionStorage.getItem(selectionKey());
    active=books.some(b=>b.id===preferred)?preferred:(books[0]?.id||'');
    cloudReady=!!user;render();if(!quiet)notify('已重新讀取帳本');
  }catch(err){if(ticket===epoch){render();notify('讀取失敗：'+err.message);}}
}

async function persist(book){
  if(busy)throw Error('上一筆資料儲存中。');
  // Clone before changing. A failed write keeps the last confirmed screen intact.
  busy=true;epoch++;const source=store;
  try{
    const saved=await source.save(book);
    if(source!==store)return;
    books=[saved,...books.filter(b=>b.id!==saved.id)];
    active=saved.id;sessionStorage.setItem(selectionKey(),active);render();close();notify(user?'已儲存到雲端帳本':'已儲存在此瀏覽器');
  }finally{busy=false;}
}

function entryEditor(e) {
  const book=structuredClone(g());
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

function newGroup(){
  if(user&&!cloudReady){notify('請先重新整理，確認雲端帳本載入成功。');return;}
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
  modal('新增成員','<form id="member-form"><label class="field">成員姓名<input id="mname" maxlength="40" required></label><div class="actions"><button type="submit" class="primary">加入群組</button></div></form>');
  handleForm('#member-form',async()=>{
    const n=$('#mname').value.trim();
    if(!n||book.members.some(m=>m.name===n))throw Error('請輸入不同的成員姓名。');
    await persist({...book,members:[...book.members,{id:uid(),name:n}]});
  });
}

function detail(id){
  const book=g(),e=book.expenses.find(x=>x.id===id);
  const foreign=e.currency&&e.currency!=='TWD'&&e.foreignTotal;
  modal(e.title,`<p class="muted">${esc(e.date)} · ${esc(e.category)} · ${esc(name(book,e.payer))}墊付</p><b class="amount">${cash(e.total)}</b>
    ${foreign?`<p class="fx-detail mono">原幣 ${esc(formatCurrency(e.foreignTotal,e.currency))} · 匯率 ${esc(e.fxRate)}</p>`:''}
    <div class="list">${e.items.map(i=>`<div class="entry"><span><span class="entry-title">${esc(i.name)} × ${i.qty}</span><span class="entry-meta">${i.shares.map(s=>esc(name(book,s.member))+' NT$ '+money(s.amount)).join('、')}</span></span><span class="amt-stack"><span class="amt">${cash(i.amount)}</span>${foreign&&i.foreignAmount!=null?`<span class="amt-foreign">${esc(formatCurrency(i.foreignAmount,e.currency))}</span>`:''}</span></div>`).join('')}</div>
    <div class="actions"><button type="button" id="delete-exp" class="danger">刪除支出</button><button type="button" id="edit-exp" class="primary">編輯支出</button></div>`);
  $('#edit-exp').onclick=()=>entryEditor(e);
  $('#delete-exp').onclick=async()=>{if(!confirm('刪除這筆支出並重新計算餘額？已登記的轉帳仍保留。'))return;
    try{await persist({...book,expenses:book.expenses.filter(x=>x.id!==id)});}catch(err){error(err.message);}};
}

function person(id){
  const book=g(),net=balances(book)[id], paid=book.expenses.filter(e=>e.payer===id).reduce((n,e)=>n+e.total,0),
    used=book.expenses.reduce((n,e)=>n+cost(e,id),0);
  const list=book.expenses.filter(e=>e.payer===id||e.items.some(i=>i.shares.some(s=>s.member===id)));
  const transfers=book.transfers.filter(t=>t.from===id||t.to===id);
  modal(name(book,id)+'的明細',`<div class="ledger-summary">
      <div><span>已墊付</span><b>${cash(paid)}</b></div>
      <div><span>應分攤</span><b>${cash(used)}</b></div>
      <div><span>目前${net>=0?'應收':'應付'}</span><b>${cash(Math.abs(net))}</b></div>
    </div>
    <h3 class="detail-section-title">消費明細</h3>
    <div class="list">${list.map(e=>`<div class="entry"><span><span class="entry-title">${esc(e.title)}</span><span class="entry-meta">${e.items.filter(i=>i.shares.some(s=>s.member===id)).map(i=>esc(i.name)+' NT$ '+money(i.shares.find(s=>s.member===id).amount)).join('、')||'僅墊付'}</span></span><span class="amt">${cash(cost(e,id))}</span></div>`).join('')||'<p class="empty">尚無消費。</p>'}</div>
    <h3 class="detail-section-title">轉帳紀錄</h3>
    <div class="list">${transfers.map(t=>`<div class="entry"><span><span class="entry-title">${t.from===id?'轉出給 '+esc(name(book,t.to)):'收到 '+esc(name(book,t.from))+' 的轉帳'}</span><span class="entry-meta mono">${esc(t.date)}</span></span><span class="amt">${cash(t.amount)}</span></div>`).join('')||'<p class="empty">尚無轉帳。</p>'}</div>`);
}

function recordTransfer(t,undo){
  const book=structuredClone(g());
  modal(undo?'撤銷轉帳':'記錄已轉帳',`<form id="transfer-form"><p class="transfer-route">${esc(name(book,t.from))}${icon('arrow-right',14)}${esc(name(book,t.to))}</p><b class="amount">${cash(t.amount)}</b>
    <p class="note">${undo?'撤銷後會重新計算兩人的待收付金額。':'請在實際轉帳完成後登記。'}</p><div class="actions"><button class="primary" type="submit">${undo?'確認撤銷':'確認已轉帳'}</button></div></form>`);
  handleForm('#transfer-form',async()=>await persist({...book,transfers:undo?book.transfers.filter(x=>x.id!==t.id):[{...t,id:uid(),date:today()},...book.transfers]}));
}

function openAccount(){
  setDrawer(false);
  if(user){
    modal('我的帳號',`<p class="note wrap">${esc(displayAccount(user))}</p><p>此帳號可以在其他裝置以同一組 Email／帳號 ID 與密碼讀取自己的雲端帳本。</p><div class="actions"><button type="button" id="logout">登出此裝置</button></div>`);
    $('#logout').onclick=async()=>{try{const {error:e}=await client.auth.signOut({scope:'local'});if(e)throw e;close();}catch(e){error(e.message);}};return;
  }
  if(!configured){modal('本機示範','<p>此帳本保存在目前瀏覽器。若要跨裝置同步，請在 Supabase 執行 supabase/schema.sql、於 Authentication → Providers → Email 關閉「Confirm email」，並填寫 config.js 的 Supabase 網址與公開金鑰。</p>');return;}
  let mode='login';
  modal('登入雲端帳本',`<div class="auth-tabs" role="tablist" aria-label="帳號模式">
      <button type="button" role="tab" data-auth-mode="login" aria-selected="true">登入</button>
      <button type="button" role="tab" data-auth-mode="signup" aria-selected="false">註冊帳號</button>
    </div>
    <p class="note" id="auth-hint">輸入已註冊的 Email 或帳號 ID 與密碼，手機與電腦皆可同步帳本。</p>
    <form id="auth-form">
      <label class="field">Email 或帳號 ID<input type="text" id="auth-id" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="例如：name@gmail.com 或 lting025"></label>
      <label class="field">密碼<input type="password" id="auth-pw" required minlength="6" maxlength="72" autocomplete="current-password" placeholder="至少 6 碼"></label>
      <div class="actions"><button type="submit" class="primary" id="auth-submit">登入雲端帳本</button></div>
    </form>`);

  const tabs=document.querySelector('.auth-tabs');
  tabs.onclick=ev=>{
    const b=ev.target.closest('[data-auth-mode]');if(!b)return;
    mode=b.dataset.authMode;
    for(const btn of tabs.querySelectorAll('[data-auth-mode]'))btn.setAttribute('aria-selected',String(btn===b));
    $('#auth-hint').textContent=mode==='login'
      ?'輸入已註冊的 Email 或帳號 ID 與密碼，手機與電腦皆可同步帳本。'
      :'可使用常用 Email 或自訂帳號 ID（3–32 碼英數字）註冊，不需驗證信。';
    $('#auth-pw').setAttribute('autocomplete',mode==='login'?'current-password':'new-password');
    $('#auth-submit').textContent=mode==='login'?'登入雲端帳本':'建立帳號並登入';
    error('');
  };

  handleForm('#auth-form',async()=>{
    const {email,display}=normalizeLoginIdentifier($('#auth-id').value);
    const password=validatePassword($('#auth-pw').value);
    await ensureClient();
    if(mode==='login'){
      const {error:e}=await client.auth.signInWithPassword({email,password});
      if(e)throw Error(formatAuthError(e));
      close();notify('已登入雲端帳本');
    } else {
      const {data,error:e}=await client.auth.signUp({email,password,options:{data:{login_id:display}}});
      if(e)throw Error(formatAuthError(e));
      if(!data?.session){
        throw Error('帳號已建立，但 Supabase 目前開啟了「Confirm email」。請到 Supabase → Authentication → Providers → Email 關閉「Confirm email」，再切換到「登入」即可使用。');
      }
      close();notify('註冊成功，已登入雲端帳本');
    }
  });
}

let setup;
async function ensureClient(){
  if(client)return client;
  if(!setup)setup=cloudClient(cfg).then(c=>{
    client=c;
    c.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user?.id??null;
      if(sessionId===next)return;
      if(sessionId!==null){clearKeys();if($('#ai-settings').open)$('#ai-settings').close();}
      sessionId=next;
      setTimeout(async()=>{
        if(sessionId!==next)return;
        epoch++;user=session?.user??null;store=user?cloud(c):local;cloudReady=false;books=[];active='';resetFilter();
        if($('#dialog').open)close();render();await reload(true);
      },0);
    });return c;
  }).catch(err=>{setup=null;throw err;});
  return setup;
}

applyTheme(loadTheme());
$('#theme-open').onclick=()=>{setDrawer(false);openThemeSettings();};
$('#ai-open').onclick=()=>{setDrawer(false);openAISettings();};
$('#close').onclick=()=>{if(!busy)close();};
$('#dialog').addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
$('#new-group').onclick=newGroup;
$('#refresh').onclick=()=>{setDrawer(false);reload();};
$('#account').onclick=openAccount;
$('#menu-toggle').onclick=()=>setDrawer(true);
$('#sidebar-close').onclick=()=>setDrawer(false);
$('#sidebar-backdrop').onclick=()=>setDrawer(false);
window.addEventListener('keydown',ev=>{if(ev.key==='Escape')setDrawer(false);});

$('#book-list').onclick=ev=>{
  const b=ev.target.closest('[data-book]');if(!b||busy)return;
  active=b.dataset.book;sessionStorage.setItem(selectionKey(),active);view='overview';resetFilter();setDrawer(false);render();
};

$('#screen').oninput=ev=>{
  if(ev.target.id==='exp-search'){filter.q=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
};

$('#screen').onchange=ev=>{
  if(ev.target.id==='exp-cat'){filter.cat=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
  else if(ev.target.id==='exp-payer'){filter.payer=ev.target.value;const book=g();if(book)renderExpenseRows(book);}
};

$('#screen').onclick=ev=>{
  const b=ev.target.closest('button');if(!b||busy)return;
  if(b.dataset.tab){view=b.dataset.tab;render();}
  else if(b.id==='new-exp')entryEditor(null);
  else if(b.id==='add-member')addMember();
  else if(b.id==='clear-filters'){
    resetFilter();
    const s=$('#exp-search'),c=$('#exp-cat'),p=$('#exp-payer');
    if(s)s.value='';if(c)c.value='';if(p)p.value='';
    const book=g();if(book)renderExpenseRows(book);
  }
  else if(b.dataset.filterCat){
    filter={q:'',cat:b.dataset.filterCat,payer:''};
    view='overview';
    render();
  }
  else if(b.dataset.exp)detail(b.dataset.exp);
  else if(b.dataset.person)person(b.dataset.person);
  else if(b.hasAttribute('data-pay'))recordTransfer(suggestions(g())[Number(b.dataset.pay)],false);
  else if(b.dataset.undo)recordTransfer(g().transfers.find(t=>t.id===b.dataset.undo),true);
};

window.addEventListener('focus',()=>{if(user&&!busy&&!$('#dialog').open)reload(true);});
window.addEventListener('storage',ev=>{if(!user&&!busy&&!$('#dialog').open&&ev.key==='circle-split.demo.v1')reload(true);});
await reload(true);
if(configured)ensureClient().catch(err=>notify('雲端登入元件未載入：'+err.message));
