import test from 'node:test';
import assert from 'node:assert/strict';
import {ID_DOMAIN,normalizeLoginIdentifier,validatePassword,displayAccount,formatAuthError} from '../js/auth.js';

test('normalizeLoginIdentifier 支援 Email 與一般帳號 ID',()=>{
  assert.deepEqual(normalizeLoginIdentifier('  User@Example.COM '),{
    email:'user@example.com',display:'user@example.com',isId:false
  });
  assert.deepEqual(normalizeLoginIdentifier(' Lting_025 '),{
    email:`lting_025@${ID_DOMAIN}`,display:'lting_025',isId:true
  });
  assert.throws(()=>normalizeLoginIdentifier(''),/請輸入/);
  assert.throws(()=>normalizeLoginIdentifier('bad@email'),/Email/);
  assert.throws(()=>normalizeLoginIdentifier('ab'),/3 至 32 碼/);
  assert.throws(()=>normalizeLoginIdentifier('中文帳號'),/3 至 32 碼/);
});

test('validatePassword 驗證密碼長度',()=>{
  assert.equal(validatePassword('123456'),'123456');
  assert.throws(()=>validatePassword('12345'),/6 至 72/);
  assert.throws(()=>validatePassword('a'.repeat(73)),/6 至 72/);
});

test('displayAccount 優先顯示乾淨的帳號 ID 或 Email',()=>{
  assert.equal(displayAccount({email:`lting025@${ID_DOMAIN}`,user_metadata:{login_id:'lting025'}}),'lting025');
  assert.equal(displayAccount({email:`alice@${ID_DOMAIN}`}),'alice');
  assert.equal(displayAccount({email:'real@gmail.com'}),'real@gmail.com');
});

test('formatAuthError 轉換常見 Supabase 錯誤訊息',()=>{
  assert.match(formatAuthError({message:'Invalid login credentials'}),/帳號或密碼錯誤/);
  assert.match(formatAuthError({message:'User already registered'}),/已被註冊/);
  assert.match(formatAuthError({message:'Email not confirmed'}),/Confirm email/);
  assert.match(formatAuthError({message:'Password should be at least 6 characters'}),/至少需要 6/);
});
