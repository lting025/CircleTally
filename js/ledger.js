export const uid = () => crypto.randomUUID();
export const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
function dayOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
export const CURRENCIES = Object.freeze({
  TWD: {code:'TWD',symbol:'NT$',name:'新臺幣',decimals:0,defaultRate:1},
  JPY: {code:'JPY',symbol:'¥',name:'日圓',decimals:0,defaultRate:0.215},
  KRW: {code:'KRW',symbol:'₩',name:'韓元',decimals:0,defaultRate:0.024},
  USD: {code:'USD',symbol:'US$',name:'美元',decimals:2,defaultRate:32.5},
  EUR: {code:'EUR',symbol:'€',name:'歐元',decimals:2,defaultRate:35.0},
  HKD: {code:'HKD',symbol:'HK$',name:'港幣',decimals:2,defaultRate:4.18},
  THB: {code:'THB',symbol:'฿',name:'泰銖',decimals:2,defaultRate:0.95},
  GBP: {code:'GBP',symbol:'£',name:'英鎊',decimals:2,defaultRate:41.2},
  SGD: {code:'SGD',symbol:'S$',name:'新加坡幣',decimals:2,defaultRate:24.3},
  AUD: {code:'AUD',symbol:'A$',name:'澳幣',decimals:2,defaultRate:21.0}
});
export const money = value => Number(value).toLocaleString('zh-TW');
export function formatCurrency(amount, code='TWD') {
  const info = CURRENCIES[code];
  const decimals = info?.decimals ?? 2;
  const num = Number(amount);
  const formatted = num.toLocaleString('zh-TW', {
    minimumFractionDigits: decimals > 0 && !Number.isInteger(num) ? 2 : 0,
    maximumFractionDigits: decimals
  });
  return (info?.symbol ?? code) + ' ' + formatted;
}
export function convertForeignAmounts(foreignAmounts, foreignTotal, rate, label='品項') {
  if (!Number.isFinite(rate) || rate <= 0) throw Error('請輸入大於 0 的匯率。');
  if (!Number.isFinite(foreignTotal) || foreignTotal <= 0) throw Error('請填寫大於 0 的原幣實付總額。');
  if (!foreignAmounts.length || foreignAmounts.some(v => !Number.isFinite(v))) {
    throw Error(label==='分攤' ? '請填寫每位分攤成員的原幣金額。' : '請填寫各項原幣金額。');
  }
  const foreignSum = foreignAmounts.reduce((a,b) => a+b, 0);
  if (Math.abs(foreignSum - foreignTotal) >= 0.005) {
    const diff = Math.abs(foreignTotal - foreignSum).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    const dir = foreignTotal > foreignSum ? '還差 ' : '超出 ';
    throw Error(`原幣${label}合計與原幣實付總額相差 ${diff}（${dir}${diff}）。`);
  }
  const twdTotal = Math.max(1, Math.round(foreignTotal * rate));
  const exact = foreignAmounts.map(v => v * rate);
  const rounded = exact.map(v => Math.round(v) || 0);
  let diff = twdTotal - rounded.reduce((a,b) => a+b, 0);
  while (diff !== 0) {
    const step = diff > 0 ? 1 : -1;
    let bestIdx = -1, bestScore = -Infinity;
    for (let i = 0; i < foreignAmounts.length; i++) {
      const next = rounded[i] + step;
      if (foreignAmounts[i] > 0 && next < 0) continue;
      if (foreignAmounts[i] < 0 && next > 0) continue;
      if (foreignAmounts[i] === 0 && next !== 0) continue;
      const score = step > 0 ? (exact[i] - rounded[i]) : (rounded[i] - exact[i]);
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) break;
    rounded[bestIdx] += step;
    diff -= step;
  }
  return { twdTotal, twdAmounts: rounded.map(v => v || 0) };
}
export const SHARE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generateShareCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 8; i++) out += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  return out;
}
export function normalizeShareCode(input) {
  const clean = String(input ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(clean)) throw Error('請輸入 8 碼分享代碼（例如 K7M4-P9X2）。');
  return clean;
}
export function formatShareCode(code) {
  const clean = String(code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length === 8) return clean.slice(0, 4) + '-' + clean.slice(4);
  return clean;
}
export function group(name, names) {
  return {id:uid(),name,rev:0,shareCode:generateShareCode(),members:names.map(name=>({id:uid(),name})),expenses:[],transfers:[]};
}
export function allocate(amount, ids) {
  if (!ids.length) throw Error('請為每個品項選擇分攤成員。');
  const total = Math.abs(amount), base = Math.floor(total / ids.length);
  return ids.map((member,i) => ({member, amount:(Math.sign(amount)*(base + Number(i < total % ids.length))) || 0}));
}
export function validateExpense(e, members) {
  const ids = new Set(members.map(m=>m.id));
  const integer = n => Number.isSafeInteger(n) && Math.abs(n) <= 99999999;
  if (!e.title.trim() || !e.date || !ids.has(e.payer)) throw Error('請填寫支出名稱、日期與付款人。');
  if (e.note != null && (typeof e.note !== 'string' || e.note.length > 1000)) throw Error('備註請保持在 1,000 字以內。');
  if (!integer(e.total) || e.total <= 0) throw Error('實付總額須為 1 至 99,999,999 的整數。');
  if (!e.items.length) throw Error('請至少新增一個品項。');
  let sum = 0;
  const perMember = new Map();
  for (const item of e.items) {
    if (!item.name.trim() || !integer(item.amount) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 9999)
      throw Error('請確認每項名稱、數量及整數小計。');
    if (!item.shares.length || new Set(item.shares.map(s=>s.member)).size !== item.shares.length)
      throw Error('請確認分攤成員。');
    for (const s of item.shares) {
      if (!ids.has(s.member) || !integer(s.amount) || s.amount * item.amount < 0)
        throw Error('請確認每位成員的分攤金額。');
      perMember.set(s.member,(perMember.get(s.member)||0)+s.amount);
    }
    if (item.shares.reduce((a,s)=>a+s.amount,0) !== item.amount) throw Error('自訂分攤合計須等於實付總額。');
    sum += item.amount;
  }
  if (sum !== e.total) throw Error('品項小計與實付總額相差 '+money(Math.abs(e.total-sum))+' 元。');
  if ([...perMember.values()].some(n=>n<0)) throw Error('折扣超過部分成員的消費金額，請調整折扣分攤人。');
}
export const cost = (e,id) => e.items.flatMap(i=>i.shares).reduce((n,s)=>n+(s.member===id?s.amount:0),0);
export function balances(g) {
  const out = Object.fromEntries(g.members.map(m=>[m.id,0]));
  for (const e of g.expenses) {
    out[e.payer] += e.total;
    for (const item of e.items) for (const s of item.shares) out[s.member] -= s.amount;
  }
  for (const t of g.transfers) {out[t.from] += t.amount; out[t.to] -= t.amount;}
  return out;
}
export function suggestions(g) {
  const b=balances(g), result=[];
  const entries = sign => g.members.map(m=>({id:m.id,left:b[m.id]*sign})).filter(m=>m.left>0).sort((a,b)=>b.left-a.left);
  const debtors=entries(-1), creditors=entries(1);
  let i=0,j=0;
  while(i<debtors.length && j<creditors.length) {
    const a=debtors[i],c=creditors[j],amount=Math.min(a.left,c.left);
    result.push({from:a.id,to:c.id,amount});
    a.left-=amount;c.left-=amount;
    if (!a.left) i++;
    if (!c.left) j++;
  }
  return result;
}
export function demo() {
  const g=group('週五聚餐',['小安','小晴','阿哲']), ids=g.members.map(m=>m.id);
  const lines=[['咖哩飯',220,[0]],['義大利麵',250,[1]],['燉飯',190,[2]],['炸物拼盤',150,[0,1,2]],['一壺茶',60,[1,2]]];
  g.expenses.push({id:uid(),title:'週五晚餐',category:'餐飲',date:today(),total:870,payer:ids[0],mode:'items',
    items:lines.map(([name,amount,who])=>({id:uid(),name,qty:1,amount,shares:allocate(amount,who.map(i=>ids[i]))}))});
  return g;
}
export function multiDemo() {
  const g=group('宜蘭週末小旅行',['小安','小晴','阿哲','映萱']), ids=g.members.map(m=>m.id);
  const d0=dayOffset(0), d1=dayOffset(-1);
  const items=(lines)=>lines.map(([name,amount,who])=>({id:uid(),name,qty:1,amount,shares:allocate(amount,who.map(i=>ids[i]))}));
  const equal=(title,category,date,payerIdx,total)=>({
    id:uid(),title,category,date,total,payer:ids[payerIdx],mode:'equal',
    items:[{id:uid(),name:'整筆均分',qty:1,amount:total,shares:allocate(total,ids)}]
  });
  g.expenses.push(
    {id:uid(),title:'羅東夜市小吃',category:'餐飲',date:d0,total:640,payer:ids[2],mode:'items',
      items:items([['三星蔥油餅',160,[0,1,2,3]],['羊肉湯',240,[0,2,3]],['包心粉圓',240,[0,1,2,3]]])},
    equal('回程租車油資與過路費','交通',d0,1,920),
    equal('礁溪溫泉民宿','住宿',d1,0,4800),
    {id:uid(),title:'海景咖啡廳下午茶',category:'餐飲',date:d1,total:780,payer:ids[3],mode:'items',
      items:items([['拿鐵',320,[0,1]],['手沖單品',180,[2]],['巴斯克蛋糕',280,[0,1,2,3]]])},
    equal('蘭陽博物館門票','娛樂',d1,2,400)
  );
  return g;
}
export function categoryStats(g) {
  const total=g.expenses.reduce((n,e)=>n+e.total,0);
  const map=new Map();
  for(const e of g.expenses){
    const cur=map.get(e.category)??{category:e.category,amount:0,count:0};
    cur.amount+=e.total;cur.count+=1;
    map.set(e.category,cur);
  }
  return [...map.values()]
    .map(c=>({...c,ratio:total>0?c.amount/total:0}))
    .sort((a,b)=>b.amount-a.amount||b.count-a.count);
}
export function memberStats(g) {
  const netMap=balances(g);
  return g.members.map(m=>{
    const paid=g.expenses.filter(e=>e.payer===m.id).reduce((n,e)=>n+e.total,0);
    const share=g.expenses.reduce((n,e)=>n+cost(e,m.id),0);
    const transferOut=g.transfers.filter(t=>t.from===m.id).reduce((n,t)=>n+t.amount,0);
    const transferIn=g.transfers.filter(t=>t.to===m.id).reduce((n,t)=>n+t.amount,0);
    return {id:m.id,name:m.name,paid,share,transferOut,transferIn,net:netMap[m.id]};
  });
}
export function detectReceiptCurrency(raw) {
  const text=String(raw??'').normalize('NFKC');
  const header=text.match(/^(?:幣別|CURRENCY)\s*[:：]?\s*([A-Z]{3})\b/im);
  if (header && CURRENCIES[header[1].toUpperCase()]) return header[1].toUpperCase();
  const hints=[
    ['TWD',/NT\s*\$|\bTWD\b|新[臺台]幣/i],
    ['JPY',/[¥￥]|円|\bJPY\b|日[圓幣]/i],
    ['KRW',/[₩]|원|\bKRW\b|韓[元圓]/i],
    ['USD',/US\s*\$|\bUSD\b|美元|美金/i],
    ['EUR',/[€]|\bEUR\b|歐元/i],
    ['HKD',/HK\s*\$|\bHKD\b|港幣/i],
    ['THB',/[฿]|\bTHB\b|泰銖/i],
    ['GBP',/[£]|\bGBP\b|英鎊/i],
    ['SGD',/S\s*\$|\bSGD\b|新加坡幣/i],
    ['AUD',/A\s*\$|\bAUD\b|澳幣/i]
  ];
  return hints.find(([,pattern])=>pattern.test(text))?.[0]??null;
}
const PRICE_LINE_RE = /^(.+?)\s*(?:(?:NT\s*\$|US\s*\$|HK\s*\$|S\s*\$|A\s*\$|TWD|JPY|KRW|USD|EUR|HKD|THB|GBP|SGD|AUD|[¥￥₩€£฿$])\s*)?(-?\d[\d,]*(?:\.\d{1,2})?)\s*(?:元|円|원|TWD|JPY|KRW|USD|EUR|HKD|THB|GBP|SGD|AUD)?$/i;

function validYmd(y, m, d) {
  const dt = new Date(y, m - 1, d);
  if (y < 2000 || y > 2100 || dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

export function parseReceiptMeta(raw) {
  const text = String(raw ?? '').normalize('NFKC');
  let date = null;
  const isoMatch = text.match(/(?:^|\D)(20\d{2})\s*[-/.年]\s*(1[0-2]|0?[1-9])\s*[-/.月]\s*(3[01]|[12]\d|0?[1-9])日?(?=\D|$)/);
  if (isoMatch) date = validYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  if (!date) {
    const rocMatch = text.match(/(?:民國\s*)?(1\d{2})\s*[-/.年]\s*(1[0-2]|0?[1-9])\s*[-/.月]\s*(3[01]|[12]\d|0?[1-9])日?(?=\D|$)/);
    if (rocMatch) date = validYmd(Number(rocMatch[1]) + 1911, Number(rocMatch[2]), Number(rocMatch[3]));
  }
  if (!date) {
    const mdyMatch = text.match(/(?:^|\D)(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\/(20\d{2})(?=\D|$)/);
    if (mdyMatch) date = validYmd(Number(mdyMatch[3]), Number(mdyMatch[1]), Number(mdyMatch[2]));
  }

  const timeMatch = text.match(/(?:^|\D)([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?=\D|$)/);
  const time = timeMatch ? `${String(Number(timeMatch[1])).padStart(2,'0')}:${timeMatch[2]}` : null;

  let title = null;
  for (const input of text.split(/\r?\n/)) {
    const line = input.trim();
    if (!line || /^(?:幣別|CURRENCY|分類|CATEGORY)\b/i.test(line)) continue;
    const cleaned = line.replace(/^[=*#\-_~·•\s]+|[=*#\-_~·•\s]+$/g, '').trim();
    if (!cleaned || cleaned.length < 2 || !/[\p{L}]/u.test(cleaned)) continue;
    if (PRICE_LINE_RE.test(line)) continue;
    const withoutPrefix = cleaned.replace(/^(?:店名|商家|商店|門市|STORE|MERCHANT)\s*[:：]\s*/i, '').trim();
    const withoutDt = withoutPrefix
      .replace(/(?:20\d{2}|1\d{2})\s*[-/.年]\s*(?:1[0-2]|0?[1-9])\s*[-/.月]\s*(?:3[01]|[12]\d|0?[1-9])日?/g, '')
      .replace(/(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/g, '')
      .trim();
    if (!withoutDt || !/[\p{L}]/u.test(withoutDt)) continue;
    if (/發票|電子發票|統一編號|統編|交易明細|銷貨明細|收據|明細|日期|時間|電話|地址|店號|機台|單號|序號|桌號|人數|載具|買受人|賣方|歡迎光臨|謝謝惠顧|\bRECEIPT\b|\bINVOICE\b|\bDATE\b|\bTIME\b|\bTEL\b|\bPHONE\b|\bADDR(?:ESS)?\b|\bTHANK YOU\b|\bWELCOME\b|\bTAX ID\b|\bNO\./i.test(withoutDt)) continue;
    title = withoutDt.slice(0, 80);
    break;
  }
  return { title, date, time };
}

export function parseReceipt(raw) {
  let total=null;
  const items=[];
  for (const input of raw.split(/\r?\n/)) {
    const line=input.normalize('NFKC').trim()
      .replace(/^[-*•·]+\s+/,'')
      .replace(/^\d+[.)、]\s+/,'')
      .replace(/\*\*(.+?)\*\*/g,'$1')
      .replace(/__(.+?)__/g,'$1')
      .trim();
    if (!line || /^(?:幣別|CURRENCY|分類|CATEGORY)\b/i.test(line)) continue;
    const match=line.match(PRICE_LINE_RE);
    if (!match) continue;
    const name=match[1].trim().replace(/[:：\s]+$/,'');
    if(!name || /[.\d]$/.test(name) && !/\s/.test(line)) continue;
    const amount=Number(match[2].replaceAll(',',''));
    if (/^(?:合\s*計|總\s*(?:計|額)|實\s*付|税込合計|お買上計|お会計|ご請求(?:額)?|総計|합계|총액|TOTAL|GRAND TOTAL)$/i.test(name)) {total=amount;continue;}
    if (/發票|統編|日期|時間|找零|現金|信用卡|稅額|小計|單價|數量|電話|載具|^收據|^NT\$|内消費税|お預り|お釣り|釣銭|対象額|軽減税率|거스름돈|현금|카드|^SUBTOTAL|^CASH|^CARD|^CHANGE/i.test(name)) continue;
    const q=name.match(/^(.*?)\s*[×xX*]\s*(\d+)$/);
    if (!amount || Math.abs(amount)>99999999 || !/[\p{L}]/u.test(name)) continue;
    items.push({name:q?q[1].trim():name,qty:q?Number(q[2]):1,amount});
  }
  return {items,total};
}
export function receiptCategory(text, items=[]) {
  const raw=String(text??'').normalize('NFKC');
  const explicit=raw.match(/^(?:分類|CATEGORY)\s*[:：]?\s*(餐飲|交通|住宿|購物|娛樂|其他)\b/im);
  if (explicit) return explicit[1];
  const parsedItems=items.length?items:parseReceipt(raw).items;
  const hints=[
    ['餐飲',/咖哩|義大利麵|燉飯|炸物|一壺茶|紅茶|綠茶|奶茶|茶|咖啡|拿鐵|餐廳|餐飲|飲料|漢堡|拉麵|便當|早餐|午餐|晚餐|宵夜|點心|蛋糕|麵包|甜點|火鍋|燒肉|牛排|沙拉|三明治|壽司|餃子|飯|麵|湯|果汁|啤酒|冰|ラーメン|寿司|焼肉|カフェ|居酒屋|うどん|そば|식당|카페|\b(?:pasta|iced?\s*tea|tea|cake|coffee|latte|cafe|pizza|burger|sandwich|salad|steak|sushi|ramen|noodle|soup|bread|bakery|dessert|juice|milk|beer|wine|lunch|dinner|breakfast|bento|meal|food|drink|ice\s*cream|restaurant)\b/i],
    ['住宿',/旅館|住宿|民宿|飯店|客房|ホテル|\b(?:hotel|hostel|inn|resort|airbnb|stay|lodging)\b/i],
    ['交通',/車資|車票|車程|捷運|計程車|高鐵|停車|油資|加油|過路費|新幹線|電車|鉄道|バス|\b(?:taxi|metro|uber|bus|train|subway|parking|fuel|gas|toll|flight|railway)\b/i],
    ['娛樂',/電影|遊樂|門票|樂園|展覽|博物館|美術館|入場|チケット|\b(?:ticket|museum|cinema|movie|park|aquarium|zoo|concert|admission)\b/i],
    ['購物',/百貨|超市|超商|文具|藥妝|伴手禮|日用品|洗髮|沐浴|薬局|ドラッグ|免税|ドンキ|\b(?:department\s*store|supermarket|grocery|pharmacy|drugstore|souvenir|shampoo|soap|lotion|cosmetic|stationery|store|mart|shop)\b/i]
  ];
  let best=null, bestScore=0, tied=false;
  for (const [cat,pattern] of hints) {
    let score=pattern.test(raw)?1:0;
    for (const item of parsedItems) {
      if (pattern.test(String(item?.name??''))) score+=3;
    }
    if (score>bestScore) {best=cat;bestScore=score;tied=false;}
    else if (score>0 && score===bestScore) tied=true;
  }
  return bestScore>0 && !tied ? best : null;
}

export function normalizeBox(box) {
  if (!box || typeof box !== 'object') return null;
  const x0 = Number(box.x), y0 = Number(box.y), w0 = Number(box.w), h0 = Number(box.h);
  if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(w0) || !Number.isFinite(h0)) return null;
  if (w0 <= 0 || h0 <= 0 || x0 >= 1000 || y0 >= 1000) return null;
  const x = Math.max(0, Math.min(995, Math.round(x0)));
  const y = Math.max(0, Math.min(995, Math.round(y0)));
  const w = Math.max(1, Math.min(1000 - x, Math.round(w0)));
  const h = Math.max(1, Math.min(1000 - y, Math.round(h0)));
  return { x, y, w, h };
}

export function extractTesseractBoxes(ocrLines, imgW, imgH) {
  if (!Array.isArray(ocrLines) || !Number.isFinite(imgW) || !Number.isFinite(imgH) || imgW <= 0 || imgH <= 0) {
    return { itemBoxes: [], totalBox: null };
  }
  const itemBoxes = [];
  let totalBox = null, totalAmount = null;
  for (const line of ocrLines) {
    const bb = line?.bbox;
    if (!bb || !Number.isFinite(bb.x0) || !Number.isFinite(bb.y0) || !Number.isFinite(bb.x1) || !Number.isFinite(bb.y1)) continue;
    const box = normalizeBox({
      x: (bb.x0 / imgW) * 1000,
      y: (bb.y0 / imgH) * 1000,
      w: ((bb.x1 - bb.x0) / imgW) * 1000,
      h: ((bb.y1 - bb.y0) / imgH) * 1000
    });
    if (!box) continue;
    // Some receipts place the currency code between TOTAL and the amount.
    const text=String(line.text ?? '').normalize('NFKC').replace(
      /^(\s*(?:GRAND TOTAL|TOTAL|合\s*計|總\s*(?:計|額)|税込合計|お会計|합계|총액))\s+(?:TWD|JPY|KRW|USD|EUR|HKD|THB|GBP|SGD|AUD)\s+(?=\d)/i,'$1 '
    );
    const parsed = parseReceipt(text);
    if (parsed.items.length) {
      itemBoxes.push({ ...parsed.items[0], box });
    }
    if (parsed.total !== null) {
      totalBox = box;
      totalAmount = parsed.total;
    }
  }
  return { itemBoxes, totalBox, totalAmount };
}

// Match semantic receipt items to actual OCR rows, never solely by array position.
export function matchReceiptBoxes(items, positions) {
  const remaining=[...positions];
  return items.map(item=>{
    const index=remaining.findIndex(p=>p.name===item.name&&p.amount===item.amount&&p.qty===item.qty);
    return index<0?null:remaining.splice(index,1)[0].box;
  });
}

function receiptNameMatches(a,b) {
  const clean=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const aliases=String(a??'').split(/[()（）]/).map(clean).filter(Boolean);
  const name=clean(b);
  return Boolean(name)&&aliases.includes(name);
}

// OCR coordinates are measured in image pixels, independently of the visual model.
// A unique amount on both sides is sufficient; repeated amounts require a unique name match.
export function alignReceiptBoxes(items, total, suggestedTotalBox, ocr) {
  const rows=ocr.itemBoxes;
  const itemBoxes=items.map(item=>{
    const byAmount=rows.filter(row=>row.amount===item.amount);
    const sameAmount=items.filter(other=>other.amount===item.amount);
    const matchedName=byAmount.filter(row=>receiptNameMatches(item.name,row.name));
    const uniqueName=matchedName.length===1&&sameAmount.filter(other=>receiptNameMatches(other.name,matchedName[0].name)).length===1;
    const match=uniqueName?matchedName[0]:byAmount.length===1&&sameAmount.length===1?byAmount[0]:null;
    return {...item,box:match?.box??item.box??null,aligned:Boolean(match)};
  });
  const alignedTotal=total!==null&&ocr.totalAmount===total&&Boolean(ocr.totalBox);
  return {
    itemBoxes,
    totalBox:alignedTotal?ocr.totalBox:suggestedTotalBox,
    alignedCount:itemBoxes.filter(item=>item.aligned).length,
    alignedTotal
  };
}
