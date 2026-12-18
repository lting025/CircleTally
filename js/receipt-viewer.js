import {normalizeBox} from './ledger.js';
import {esc,icon} from './ui.js';

const ZOOMS=[100,125,150,200,250];

export function openReceiptViewer({imageSrc,items=[],totalBox=null,currencySymbol='NT$',decimals=0,onApply}){
  const dialog=document.querySelector('#receipt-viewer');
  if(!dialog||!imageSrc)return;

  const entries=items.map(it=>({
    id:it.id,
    name:String(it.name??''),
    qty:Math.max(1,Number(it.qty)||1),
    amount:it.amount===''?'':Number(it.amount),
    who:it.who,
    box:normalizeBox(it.box),
    confirmed:Boolean(it.confirmed)
  }));
  let selectedIdx=entries.length?0:-1;
  let zoom=100;
  let drawingIdx=null;
  let draftRect=null;
  const step=decimals>0?'0.01':'1';

  function renderViewer(){
    const confirmedCount=entries.filter(e=>e.confirmed).length;
    const viewportEl=dialog.querySelector('.rv-viewport');
    const scrollTop=viewportEl?.scrollTop??0,scrollLeft=viewportEl?.scrollLeft??0;
    const panelEl=dialog.querySelector('.rv-panel');
    const panelScroll=panelEl?.scrollTop??0;

    dialog.innerHTML=`<div class="dialog-head rv-head">
      <div class="rv-title-wrap">
        <h2 id="rv-title">放大核對收據品項</h2>
        <span class="key-badge" id="rv-progress">已確認 ${confirmedCount} / ${entries.length} 項</span>
      </div>
      <div class="rv-head-actions">
        <div class="rv-zoom" aria-label="縮放收據">
          <button type="button" class="mini" id="rv-zoom-out" aria-label="縮小" ${zoom<=ZOOMS[0]?'disabled':''}>−</button>
          <span class="mono" id="rv-zoom-label">${zoom}%</span>
          <button type="button" class="mini" id="rv-zoom-in" aria-label="放大" ${zoom>=ZOOMS[ZOOMS.length-1]?'disabled':''}>＋</button>
          <button type="button" class="mini" id="rv-zoom-reset">適應</button>
        </div>
        <button type="button" class="icon-btn" id="rv-close" aria-label="關閉核對視窗">${icon('x')}</button>
      </div>
    </div>
    <div class="rv-layout">
      <div class="rv-viewport">
        ${drawingIdx!==null?`<div class="rv-draw-banner">請在收據圖片上按住拖曳框選第 #${drawingIdx+1} 項位置<button type="button" class="mini" id="rv-cancel-draw">取消框選</button></div>`:''}
        <div class="rv-stage ${drawingIdx!==null?'is-drawing':''}" style="width:${zoom}%;">
          <img class="rv-img" src="${esc(imageSrc)}" alt="放大收據圖片" draggable="false">
          <div class="rv-overlay">
            ${entries.map((entry,i)=>entry.box?`<button type="button" class="rv-box ${entry.confirmed?'is-confirmed':'is-pending'} ${i===selectedIdx?'is-active':''}" data-rv-box="${i}" style="left:${entry.box.x/10}%;top:${entry.box.y/10}%;width:${entry.box.w/10}%;height:${entry.box.h/10}%;"><span class="rv-tag">#${i+1}${entry.confirmed?' ✓':''}</span></button>`:'').join('')}
            ${totalBox?`<div class="rv-box is-total" style="left:${totalBox.x/10}%;top:${totalBox.y/10}%;width:${totalBox.w/10}%;height:${totalBox.h/10}%;"><span class="rv-tag">合計</span></div>`:''}
            ${draftRect?`<div class="rv-box is-draft" style="left:${draftRect.x/10}%;top:${draftRect.y/10}%;width:${draftRect.w/10}%;height:${draftRect.h/10}%;"></div>`:''}
          </div>
        </div>
      </div>
      <div class="rv-panel">
        <div class="rv-cards">
          ${entries.length?entries.map((entry,i)=>`<div class="rv-card ${i===selectedIdx?'is-active':''} ${entry.confirmed?'is-confirmed':''}" data-rv-card="${i}">
            <div class="rv-card-head">
              <span class="rv-card-num">#${i+1}</span>
              <span class="rv-status ${entry.confirmed?'is-confirmed':'is-pending'}">${entry.confirmed?'已確認':'待確認'}</span>
              ${!entry.box?'<span class="rv-unboxed">未定位</span>':''}
            </div>
            <div class="rv-card-fields">
              <label class="field">品名<input type="text" data-rv-name="${i}" maxlength="100" value="${esc(entry.name)}"></label>
              <label class="field">數量<input type="number" data-rv-qty="${i}" min="1" max="9999" value="${esc(entry.qty)}"></label>
              <label class="field">小計（${esc(currencySymbol)}）<input type="number" data-rv-amount="${i}" step="${step}" value="${esc(entry.amount)}"></label>
            </div>
            <div class="rv-card-actions">
              <button type="button" class="mini ${entry.confirmed?'primary':''}" data-rv-confirm="${i}">${entry.confirmed?'已確認 ✓':'確認正確'}</button>
              <button type="button" class="mini" data-rv-draw="${i}">${entry.box?'重畫方框':'在圖上框選'}</button>
              <button type="button" class="mini danger" data-rv-del="${i}">移除</button>
            </div>
          </div>`).join(''):'<p class="empty">目前沒有辨識品項。</p>'}
        </div>
        <div class="rv-foot">
          <button type="button" id="rv-confirm-all" ${!entries.length?'disabled':''}>全部確認</button>
          <button type="button" id="rv-apply" class="primary">確認並套用至表單</button>
        </div>
      </div>
    </div>`;

    const nextViewport=dialog.querySelector('.rv-viewport');
    if(nextViewport){nextViewport.scrollTop=scrollTop;nextViewport.scrollLeft=scrollLeft;}
    const nextPanel=dialog.querySelector('.rv-panel');
    if(nextPanel)nextPanel.scrollTop=panelScroll;
    bindEvents();
  }

  function bindEvents(){
    dialog.querySelector('#rv-close').onclick=()=>dialog.close();
    dialog.querySelector('#rv-zoom-out').onclick=()=>{
      const idx=ZOOMS.indexOf(zoom);
      if(idx>0){zoom=ZOOMS[idx-1];renderViewer();}
    };
    dialog.querySelector('#rv-zoom-in').onclick=()=>{
      const idx=ZOOMS.indexOf(zoom);
      if(idx>=0&&idx<ZOOMS.length-1){zoom=ZOOMS[idx+1];renderViewer();}
    };
    dialog.querySelector('#rv-zoom-reset').onclick=()=>{zoom=100;renderViewer();};

    const cancelDraw=dialog.querySelector('#rv-cancel-draw');
    if(cancelDraw)cancelDraw.onclick=()=>{drawingIdx=null;draftRect=null;renderViewer();};

    const stage=dialog.querySelector('.rv-stage');
    if(drawingIdx!==null&&stage){
      let startPt=null;
      const relPoint=ev=>{
        const r=stage.querySelector('.rv-img').getBoundingClientRect();
        const x=Math.max(0,Math.min(1000,((ev.clientX-r.left)/Math.max(1,r.width))*1000));
        const y=Math.max(0,Math.min(1000,((ev.clientY-r.top)/Math.max(1,r.height))*1000));
        return {x,y};
      };
      stage.onpointerdown=ev=>{
        if(ev.button!==0)return;
        ev.preventDefault();
        stage.setPointerCapture?.(ev.pointerId);
        startPt=relPoint(ev);
        draftRect={x:startPt.x,y:startPt.y,w:1,h:1};
      };
      stage.onpointermove=ev=>{
        if(!startPt)return;
        const cur=relPoint(ev);
        draftRect={
          x:Math.min(startPt.x,cur.x),
          y:Math.min(startPt.y,cur.y),
          w:Math.max(12,Math.abs(cur.x-startPt.x)),
          h:Math.max(12,Math.abs(cur.y-startPt.y))
        };
        const overlay=stage.querySelector('.rv-overlay');
        let el=overlay.querySelector('.is-draft');
        if(!el){el=document.createElement('div');el.className='rv-box is-draft';overlay.append(el);}
        el.style.left=draftRect.x/10+'%';
        el.style.top=draftRect.y/10+'%';
        el.style.width=draftRect.w/10+'%';
        el.style.height=draftRect.h/10+'%';
      };
      stage.onpointerup=()=>{
        if(!startPt)return;
        const box=normalizeBox(draftRect);
        startPt=null;draftRect=null;
        if(box&&entries[drawingIdx]){
          entries[drawingIdx].box=box;
          entries[drawingIdx].confirmed=false;
        }
        drawingIdx=null;
        renderViewer();
      };
    }

    for(const boxEl of dialog.querySelectorAll('[data-rv-box]')){
      boxEl.onclick=()=>{
        selectedIdx=Number(boxEl.dataset.rvBox);
        renderViewer();
        dialog.querySelector(`[data-rv-card="${selectedIdx}"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'});
      };
    }

    const panel=dialog.querySelector('.rv-panel');
    panel.oninput=ev=>{
      const t=ev.target;
      if(t.hasAttribute('data-rv-name'))entries[Number(t.dataset.rvName)].name=t.value;
      else if(t.hasAttribute('data-rv-qty'))entries[Number(t.dataset.rvQty)].qty=t.value;
      else if(t.hasAttribute('data-rv-amount'))entries[Number(t.dataset.rvAmount)].amount=t.value;
    };
    panel.onclick=ev=>{
      const card=ev.target.closest('[data-rv-card]');
      const btn=ev.target.closest('button');
      if(!btn){
        if(card&&Number(card.dataset.rvCard)!==selectedIdx){
          selectedIdx=Number(card.dataset.rvCard);
          renderViewer();
          dialog.querySelector(`[data-rv-box="${selectedIdx}"]`)?.scrollIntoView({block:'nearest',behavior:'smooth'});
        }
        return;
      }
      if(btn.hasAttribute('data-rv-confirm')){
        const idx=Number(btn.dataset.rvConfirm);
        entries[idx].confirmed=!entries[idx].confirmed;
        selectedIdx=idx;
        renderViewer();
      }else if(btn.hasAttribute('data-rv-draw')){
        drawingIdx=Number(btn.dataset.rvDraw);
        selectedIdx=drawingIdx;
        renderViewer();
      }else if(btn.hasAttribute('data-rv-del')){
        const idx=Number(btn.dataset.rvDel);
        entries.splice(idx,1);
        if(selectedIdx>=entries.length)selectedIdx=entries.length-1;
        renderViewer();
      }
    };

    dialog.querySelector('#rv-confirm-all').onclick=()=>{
      entries.forEach(e=>{e.confirmed=true;});
      renderViewer();
    };
    dialog.querySelector('#rv-apply').onclick=()=>{
      onApply?.(entries);
      dialog.close();
    };
  }

  dialog.addEventListener('close',()=>{dialog.replaceChildren();},{once:true});
  if(!dialog.open)dialog.showModal();
  renderViewer();
}
