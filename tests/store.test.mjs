import test from 'node:test';
import assert from 'node:assert/strict';
import {local,cloud} from '../js/store.js';
import {group} from '../js/ledger.js';
test('本機保存、重讀及舊版本衝突',async()=>{
  const memory=new Map();
  globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  const [old]=await local.list();
  const changed=await local.save({...old,name:'新名稱'});
  assert.equal(changed.rev,2);await assert.rejects(local.save(old),/更新/);
  assert.equal((await local.list())[0].name,'新名稱');
  const next=await local.save(group('測試',['A']));assert.equal(next.rev,1);assert.equal((await local.list()).length,2);
});
test('雲端呼叫傳入版本，保留未儲存草稿與衝突訊息',async()=>{
  let row=null;
  const api=cloud({rpc(name,args){
    if(name==='circle_read')return {data:row?[structuredClone(row)]:[],error:null};
    assert.equal(name,'circle_save');
    if((row?.rev??0)!==args.expected_rev)return {error:{message:'version_conflict'}};
    row={...structuredClone(args.book),rev:args.expected_rev+1};return {data:row.rev};
  }});
  const fresh=group('雲端',['A']);const first=await api.save(fresh);assert.equal(fresh.rev,0);
  const [remote]=await api.list();assert.equal(remote.id,first.id);
  await api.save({...remote,name:'另一台裝置修改'});
  await assert.rejects(api.save(first),/已修改帳本/);
  assert.equal((await api.list())[0].name,'另一台裝置修改');
});
test('雲端分享代碼加入、重設與退出帳本 RPC',async()=>{
  const api=cloud({rpc(name,args){
    if(name==='circle_join'){
      if(args.code==='BADCODE1')return {error:{message:'invalid_share_code'}};
      return {data:'group-uuid-123',error:null};
    }
    if(name==='circle_regenerate_code')return {data:'NEWC9988',error:null};
    if(name==='circle_leave')return {error:{message:'owner_cannot_leave'}};
    throw Error('unexpected '+name);
  }});
  assert.equal(await api.join('K7M4P9X2'),'group-uuid-123');
  await assert.rejects(api.join('BADCODE1'),/找不到此分享代碼/);
  assert.equal(await api.regenerateCode('group-uuid-123'),'NEWC9988');
  await assert.rejects(api.leave('group-uuid-123'),/建立者無法退出/);
});
