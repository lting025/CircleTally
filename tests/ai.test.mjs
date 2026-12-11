import test from 'node:test';
import assert from 'node:assert/strict';
import {providers,preferences,setPreferences,requestReceipt,hasKey,clearKeys,reloadKeys} from '../js/ai.js';

const store=new Map();
globalThis.location={pathname:'/example/'};
globalThis.localStorage={
  getItem:k=>store.get(k)??null,
  setItem:(k,v)=>store.set(k,v),
  removeItem:k=>store.delete(k)
};
const photo='data:image/jpeg;base64,YWJj';
for(const id of Object.keys(providers)){
  test(id+' 使用所選模型、金鑰及影像格式，只回傳待核對文字',async()=>{
    const model=providers[id].model,secret='test-placeholder-'+id;
    setPreferences(id,{[id]:model},{[id]:secret},new Set());
    assert.equal(preferences().active,id);
    assert.equal(JSON.parse(store.get('circle-split.ai.v1')).active,id);
    assert.ok(!store.get('circle-split.ai.v1').includes(secret));
    assert.equal(JSON.parse(store.get('circle-split.ai.keys.v1'))[id],secret);
    const result=await requestReceipt(id,model,photo,undefined,async(url,options)=>{
      const body=JSON.parse(options.body);
      assert.ok(!url.includes(secret)&&!options.body.includes(secret));
      if(id==='google'){
        assert.equal(new URL(url).host,'generativelanguage.googleapis.com');
        assert.equal(options.headers['x-goog-api-key'],secret);
        assert.deepEqual(body.contents[0].parts[1].inlineData,{mimeType:'image/jpeg',data:'YWJj'});
        return Response.json({candidates:[{content:{parts:[{text:'茶 60'}]}}]});
      }
      assert.equal(url,providers[id].endpoint);
      assert.equal(options.headers.Authorization,'Bearer '+secret);
      assert.equal(body.model,model);
      assert.equal(body.messages[0].content[1].image_url.url,photo);
      return Response.json({choices:[{message:{content:'茶 60'}}]});
    });
    assert.equal(result,'茶 60');
  });
}
test('AI 設定與金鑰可跨重新載入保留，並支援單獨或全部清除',async()=>{
  setPreferences('groq',{}, {groq:'test-only',google:'another-test'},new Set());
  reloadKeys();
  assert.equal(hasKey('groq'),true);
  assert.equal(hasKey('google'),true);
  await assert.rejects(requestReceipt('groq','model',photo,undefined,async()=>new Response('private response',{status:429})),/HTTP 429/);
  setPreferences('local',{}, {},new Set(['groq']));
  assert.equal(hasKey('groq'),false);assert.equal(hasKey('google'),true);
  clearKeys();
  assert.equal(hasKey('google'),false);
  assert.equal(store.has('circle-split.ai.keys.v1'),false);
  await assert.rejects(requestReceipt('groq','model',photo),/API Key/);
});
