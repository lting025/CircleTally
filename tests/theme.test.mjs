import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_THEME,THEME_PRESETS,isHexColor,computeThemeTokens} from '../js/theme.js';

test('isHexColor 驗證六位數 hex 色碼',()=>{
  assert.equal(isHexColor('#165a47'),true);
  assert.equal(isHexColor(' #AABBCC '),true);
  assert.equal(isHexColor('#fff'),false);
  assert.equal(isHexColor('165a47'),false);
  assert.equal(isHexColor(''),false);
});

test('預設主題與亮黃主色自動調整按鈕文字對比',()=>{
  const def=computeThemeTokens(DEFAULT_THEME);
  assert.equal(def['--accent'],'#165a47');
  assert.equal(def['--accent-ink'],'#ffffff');
  assert.equal(def['--ink'],'#171717');

  const bright=computeThemeTokens({primary:'#fde047',secondary:'#f2f2f0'});
  assert.equal(bright['--accent'],'#fde047');
  assert.equal(bright['--accent-ink'],'#171717');
});

test('深色配色自動切換亮色文字與深色表面',()=>{
  const dark=computeThemeTokens({primary:'#2eb886',secondary:'#17191e'});
  assert.equal(dark['--bg'],'#17191e');
  assert.equal(dark['--ink'],'#f1f1ef');
  assert.equal(dark['--pos'],'#4cc38a');
  assert.equal(dark['--neg'],'#f2746d');
});

test('無效色碼安全退回預設主題並驗證所有預設組',()=>{
  const fallback=computeThemeTokens({primary:'bad',secondary:'nope'});
  assert.deepEqual(fallback,computeThemeTokens(DEFAULT_THEME));
  for(const p of THEME_PRESETS){
    assert.equal(isHexColor(p.primary),true);
    assert.equal(isHexColor(p.secondary),true);
  }
});
