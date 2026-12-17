export const ID_DOMAIN='circletally.example.com';

export function normalizeLoginIdentifier(raw){
  const s=String(raw??'').trim().toLowerCase();
  if(!s)throw Error('請輸入 Email 或帳號 ID。');
  if(s.includes('@')){
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s))throw Error('請輸入正確的 Email 格式。');
    return {email:s,display:s,isId:false};
  }
  if(!/^[a-z0-9._-]{3,32}$/.test(s))throw Error('帳號 ID 須為 3 至 32 碼英數字或 . _ -。');
  return {email:`${s}@${ID_DOMAIN}`,display:s,isId:true};
}

export function validatePassword(password){
  if(typeof password!=='string'||password.length<6||password.length>72){
    throw Error('密碼須為 6 至 72 個字元。');
  }
  return password;
}

export function displayAccount(user){
  if(user?.user_metadata?.login_id)return user.user_metadata.login_id;
  const email=user?.email??'';
  const suffix='@'+ID_DOMAIN;
  return email.endsWith(suffix)?email.slice(0,-suffix.length):email;
}

export function formatAuthError(err){
  const msg=String(err?.message??err??'');
  if(/Invalid login credentials/i.test(msg))return '帳號或密碼錯誤，請確認後再試。';
  if(/User already registered/i.test(msg))return '此 Email 或帳號 ID 已被註冊，請直接切換到「登入」。';
  if(/Email not confirmed/i.test(msg))return '此帳號尚未完成驗證。請到 Supabase → Authentication → Providers → Email 關閉「Confirm email」後再登入。';
  if(/Password should be at least/i.test(msg))return '密碼至少需要 6 個字元。';
  if(/rate limit/i.test(msg))return '操作過於頻繁，請稍候再試。';
  if(/Failed to fetch|NetworkError|Load failed|fetch failed|ERR_NETWORK|timeout/i.test(msg)){
    return '無法連線到雲端伺服器（可能是網路不穩或 Supabase 服務暫時異常），請稍候幾秒再試。';
  }
  return msg||'登入失敗，請稍後再試。';
}
