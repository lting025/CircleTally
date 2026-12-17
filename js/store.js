import {multiDemo} from './ledger.js';
const KEY='circle-split.demo.v1';
function isUntouchedLegacyDemo(rows){
  return Array.isArray(rows)&&rows.length===1&&rows[0]?.rev===1&&rows[0]?.name==='週五聚餐'
    &&rows[0]?.expenses?.length===1&&rows[0]?.expenses[0]?.total===870&&!(rows[0]?.transfers?.length);
}
export function loadScript(src) {
  return new Promise((ok,fail)=>{
    const s=document.createElement('script');
    s.src=src;s.onload=ok;s.onerror=()=>{s.remove();fail(Error('外部元件載入失敗，請確認網路後重試。'));};
    document.head.append(s);
  });
}
export const local = {
  async list() {
    const raw=localStorage.getItem(KEY);
    if(raw!==null){
      const parsed=JSON.parse(raw);
      if(!isUntouchedLegacyDemo(parsed)) return parsed;
    }
    const g=multiDemo();g.rev=1;localStorage.setItem(KEY,JSON.stringify([g]));return [g];
  },
  async save(g) {
    const write=async()=>{
      const all=await this.list(),i=all.findIndex(x=>x.id===g.id);
      if((all[i]?.rev??0)!==g.rev) throw Error('帳本已在其他頁面更新。請關閉編輯並重新整理。');
      const next={...g,rev:g.rev+1};
      if(i<0) all.unshift(next);else all[i]=next;
      localStorage.setItem(KEY,JSON.stringify(all));return next;
    };
    return navigator.locks ? navigator.locks.request(KEY,write) : write();
  },
  async remove(gid) {
    const write=async()=>{
      const all=await this.list();
      localStorage.setItem(KEY,JSON.stringify(all.filter(x=>x.id!==gid)));
    };
    return navigator.locks ? navigator.locks.request(KEY,write) : write();
  }
};
export async function cloudClient(config) {
  if (!window.supabase) await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js');
  return window.supabase.createClient(config.supabaseUrl,config.supabaseKey);
}
export function cloud(client) {
  return {
    async list() {
      const {data,error}=await client.rpc('circle_read');
      if(error) throw Error(error.message);
      return data??[];
    },
    async save(g) {
      const {data,error}=await client.rpc('circle_save',{book:g,expected_rev:g.rev});
      if(error) throw Error(error.message.includes('version_conflict')?'另一位成員已修改帳本。請關閉編輯，按「重新整理」後再修改。':error.message);
      return {...g,rev:data};
    },
    async join(code) {
      const {data,error}=await client.rpc('circle_join',{code});
      if(error) throw Error(error.message.includes('invalid_share_code')?'找不到此分享代碼，請確認代碼是否輸入正確。':error.message);
      return data;
    },
    async regenerateCode(gid) {
      const {data,error}=await client.rpc('circle_regenerate_code',{target_gid:gid});
      if(error) throw Error(error.message.includes('not_owner')?'只有帳本建立者可以重新產生分享代碼。':error.message);
      return data;
    },
    async leave(gid) {
      const {error}=await client.rpc('circle_leave',{target_gid:gid});
      if(error) throw Error(error.message.includes('owner_cannot_leave')?'建立者無法退出自己建立的帳本。':error.message);
    },
    async remove(gid) {
      const {error}=await client.rpc('circle_delete',{target_gid:gid});
      if(error){
        if(error.message.includes('not_owner')) throw Error('只有帳本建立者可以刪除帳本。');
        if(/PGRST202|could not find the function|circle_delete/i.test(error.message)) throw Error('雲端資料庫尚未升級刪除帳本函式，請於 Supabase SQL Editor 執行最新 supabase/schema.sql。');
        throw Error(error.message);
      }
    }
  };
}
