// node tests/effects.browser.mjs <Chromium/Edge executable>
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
for (const reduced of [false,true]) {
  const profile=mkdtempSync(join(tmpdir(),'xingke-effects-'));
  try {
    const html=execFileSync(process.argv[2]||'chromium',['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--virtual-time-budget=6000','--user-data-dir='+profile,...(reduced?['--force-prefers-reduced-motion']:[]),'--dump-dom',new URL('effects.browser.html',import.meta.url).href],{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','ignore']});
    const result=html.match(/<pre id="result">([^<]*)<\/pre>/)?.[1];
    assert.equal(result,reduced?'PASS reduced motion':'PASS');console.log(result);
  } finally { rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250}); }
}
