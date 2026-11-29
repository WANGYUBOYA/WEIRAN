// node tests/timetable.browser.mjs <Edge/Chromium executable>
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=await mkdtemp(path.join(tmpdir(),'xingke-table-'));
try {
  await cp(new URL('../app/src/main/assets/',import.meta.url),path.join(dir,'assets'),{recursive:true});
  const html=`<!doctype html><meta charset="utf-8"><iframe width="360" src="assets/index.html"></iframe><output></output><script>
  const frame=document.querySelector('iframe'), out=document.querySelector('output');
  frame.onload=()=>{try {
    const w=frame.contentWindow,d=w.document;const check=(name,v)=>{if(!v)throw Error(name)};
    d.querySelector('[data-tab=schedule]').click();
    const click=name=>Array.from(d.querySelectorAll('button')).find(b=>b.textContent===name).click();
    click('填入示例');click('保存预览课程');
    function verify() {
      const scroller=d.querySelector('.timetable-scroll'); check('loaded stylesheet',Array.from(d.styleSheets).some(s=>s.href?.endsWith('/timetable.css') && s.cssRules.length));
      check('computed overflow',w.getComputedStyle(scroller).overflowX==='auto');check('table overflows own scroll region',scroller.scrollWidth>scroller.clientWidth);
      scroller.scrollLeft=80;check('scrolls horizontally',scroller.scrollLeft>0);check('no page overflow',d.documentElement.scrollWidth===d.documentElement.clientWidth);
    }
    verify();d.querySelector('[data-tab=agenda]').click();d.querySelector('.timetable-scroll').closest('details').open=true;verify();out.textContent='PASS: both 360px views';
  }catch(e){out.textContent='FAIL: '+e.message}};
  </script>`;
  const file=path.join(dir,'fixture.html'); await writeFile(file,html);
  const output=execFileSync(process.argv[2]||'chromium',['--headless','--disable-gpu','--allow-file-access-from-files','--no-first-run','--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=2000','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000});
  assert.match(output,/<output>PASS: both 360px views<\/output>/,output.match(/<output>.*?<\/output>/)?.[0]);
  console.log('PASS: timetable.css loaded; saved and seven-day tables scroll inside a 360px viewport without page overflow');
} finally {await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:250})}
