import test from 'node:test';
import assert from 'node:assert/strict';
import {allocate,balances,categoryStats,convertForeignAmounts,cost,demo,detectReceiptCurrency,formatShareCode,generateShareCode,group,memberStats,multiDemo,normalizeShareCode,parseReceipt,receiptCategory,SHARE_ALPHABET,suggestions,validateExpense,uid} from '../js/ledger.js';
test('870 元三人聚餐與結算、撤銷',()=>{
  const g=demo(),[a,b,c]=g.members.map(x=>x.id),e=g.expenses[0];
  validateExpense(e,g.members);
  assert.deepEqual([a,b,c].map(id=>cost(e,id)),[270,330,270]);
  assert.deepEqual(balances(g),{[a]:600,[b]:-330,[c]:-270});
  g.transfers.push({...suggestions(g)[0],id:uid()});
  assert.deepEqual(balances(g),{[a]:270,[b]:0,[c]:-270});
  g.transfers.push(suggestions(g)[0]);assert.deepEqual(suggestions(g),[]);
  g.transfers.pop();assert.equal(suggestions(g)[0].amount,270);
});
test('尾數分配以及負數折扣',()=>{
  for(let total=-110;total<=110;total++)assert.equal(allocate(total,['a','b','c']).reduce((a,s)=>a+s.amount,0),total);
  assert.deepEqual(allocate(100,['a','b','c']).map(s=>s.amount),[34,33,33]);
  assert.deepEqual(allocate(-5,['a','b','c']).map(s=>s.amount),[-2,-2,-1]);
});
test('更換分攤成員與多人輪流墊款',()=>{
  const g=demo(),[a,b,c]=g.members.map(x=>x.id),e=g.expenses[0];
  e.items[4].shares=allocate(60,[a,b,c]);
  assert.deepEqual(balances(g),{[a]:580,[b]:-320,[c]:-260});
  g.expenses.push({...e,payer:b,id:uid(),total:100,items:[{id:uid(),name:'車資',qty:1,amount:100,shares:allocate(100,[a])}]});
  assert.deepEqual(balances(g),{[a]:480,[b]:-220,[c]:-260});
});
test('分攤驗證與差額',()=>{
  const g=demo(),e=g.expenses[0];
  assert.throws(()=>allocate(50,[]));e.total=860;assert.throws(()=>validateExpense(e,g.members),/10/);
  e.total=870;e.items[0].shares[0].amount=210;assert.throws(()=>validateExpense(e,g.members),/合計/);
});
test('OCR 可擷取數量、小計與實付總額',()=>{
  const r=parseReceipt('咖哩飯  220\n炸物拼盤 x2 150\n折扣 -10\n合計 NT$360\n現金 500\n找零 140');
  assert.deepEqual(r,{total:360,items:[{name:'咖哩飯',qty:1,amount:220},{name:'炸物拼盤',qty:2,amount:150},{name:'折扣',qty:1,amount:-10}]});
});
test('新群組與零餘額',()=>{assert.deepEqual(suggestions(group('旅行',['A','B'])),[]);});
test('折扣不能使任何成員的消費變成負數',()=>{
  const g=demo(),e=g.expenses[0],person=g.members[0].id;
  e.items.push({name:'折扣',qty:1,amount:-300,shares:allocate(-300,[person])});e.total-=300;
  assert.throws(()=>validateExpense(e,g.members),/折扣/);
});
test('多筆支出群組示範驗證、日期與不同付款人',()=>{
  const g=multiDemo(),ids=g.members.map(m=>m.id);
  assert.equal(g.name,'宜蘭週末小旅行');
  assert.equal(g.expenses.length,5);
  for(const e of g.expenses)validateExpense(e,g.members);
  assert.equal(g.expenses.reduce((n,e)=>n+e.total,0),7540);
  assert.ok(new Set(g.expenses.map(e=>e.date)).size>=2);
  assert.ok(new Set(g.expenses.map(e=>e.payer)).size>=3);
  assert.deepEqual(balances(g),{[ids[0]]:2860,[ids[1]]:-940,[ids[2]]:-920,[ids[3]]:-1000});
});
test('分類統計與成員墊付分攤統計',()=>{
  const g=multiDemo();
  const cats=categoryStats(g);
  assert.equal(cats.length,4);
  assert.equal(cats[0].category,'住宿');
  assert.equal(cats[0].amount,4800);
  assert.equal(cats.reduce((n,c)=>n+c.amount,0),7540);
  assert.ok(Math.abs(cats.reduce((n,c)=>n+c.ratio,0)-1)<1e-9);
  const members=memberStats(g);
  assert.equal(members.length,4);
  assert.equal(members.reduce((n,m)=>n+m.paid,0),7540);
  assert.equal(members.reduce((n,m)=>n+m.share,0),7540);
  for(const m of members)assert.equal(m.paid-m.share,m.net);
});
test('detectReceiptCurrency 偵測多國幣別標頭與符號',()=>{
  assert.equal(detectReceiptCurrency('幣別 JPY\n拉麵 980\n合計 980'),'JPY');
  assert.equal(detectReceiptCurrency('天然とんこつラーメン ¥980\nお買上計 980円'),'JPY');
  assert.equal(detectReceiptCurrency('김치찌개 12,000원\n합계 ₩12,000'),'KRW');
  assert.equal(detectReceiptCurrency('Burger US$12.50\nTotal $12.50'),'USD');
  assert.equal(detectReceiptCurrency('Croissant €4.50'),'EUR');
  assert.equal(detectReceiptCurrency('咖啡 NT$120'),'TWD');
  assert.equal(detectReceiptCurrency('純品名 100'),null);
});
test('parseReceipt 支援日文與美元小數收據並判斷分類',()=>{
  const jp=parseReceipt('幣別 JPY\n天然豚骨拉麵 (天然とんこつラーメン) ¥980\n替玉 ¥210\nお買上計 ¥1,190\nお預り ¥2,000\nお釣り ¥810');
  assert.deepEqual(jp,{total:1190,items:[{name:'天然豚骨拉麵 (天然とんこつラーメン)',qty:1,amount:980},{name:'替玉',qty:1,amount:210}]});
  assert.equal(receiptCategory('天然とんこつラーメン 980'),'餐飲');

  const us=parseReceipt('Burger US$12.50\nTax $1.25\nTotal $13.75');
  assert.deepEqual(us,{total:13.75,items:[{name:'Burger',qty:1,amount:12.5},{name:'Tax',qty:1,amount:1.25}]});
});
test('convertForeignAmounts 精確換算為整數台幣且總和一致並通過驗證',()=>{
  const g=multiDemo(),ids=g.members.map(m=>m.id);
  const foreigns=[980,210,610,-100];
  const {twdTotal,twdAmounts}=convertForeignAmounts(foreigns,1700,0.215);
  assert.equal(twdTotal,366);
  assert.equal(twdAmounts.reduce((a,b)=>a+b,0),twdTotal);
  assert.ok(twdAmounts[3]<=0);

  const usConv=convertForeignAmounts([12.5,1.25],13.75,32.5);
  assert.equal(usConv.twdTotal,447);
  assert.equal(usConv.twdAmounts.reduce((a,b)=>a+b,0),447);

  const exp={
    id:uid(),title:'福岡拉麵',category:'餐飲',date:'2026-12-10',payer:ids[0],mode:'items',
    currency:'JPY',fxRate:0.215,foreignTotal:1700,total:twdTotal,
    items:twdAmounts.map((amount,i)=>({id:uid(),name:'item'+i,qty:1,amount,foreignAmount:foreigns[i],shares:allocate(amount,ids)}))
  };
  validateExpense(exp,g.members);
});
test('分享代碼產生、格式化與驗證',()=>{
  const code=generateShareCode();
  assert.equal(code.length,8);
  assert.ok([...code].every(ch=>SHARE_ALPHABET.includes(ch)));
  assert.equal(normalizeShareCode('k7m4-p9x2'),'K7M4P9X2');
  assert.equal(formatShareCode('K7M4P9X2'),'K7M4-P9X2');
  assert.throws(()=>normalizeShareCode('abc'),/8 碼/);
  const g=group('共用旅行',['A','B']);
  assert.equal(g.shareCode.length,8);
});
