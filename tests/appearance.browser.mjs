// node tests/appearance.browser.mjs <Chromium or Edge executable>; no server or npm packages.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp, writeFile, copyFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=await mkdtemp(path.join(tmpdir(),'xingke-appearance-'));
try {
  for(const f of ['ui.css','appearance.js']) await copyFile(new URL('../app/src/main/assets/'+f,import.meta.url),path.join(dir,f));
  // Reload the same local document to exercise real WebView-style DOM and persistence.
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="ui.css"><nav>杏课</nav><section></section><pre id="result"></pre><script src="appearance.js"></script><script>
  const check=(label,ok)=>{if(!ok)throw Error(label)};
  try {
    const section=document.querySelector('section'), nav=document.querySelector('nav'), body=document.body;
    Appearance.apply();Appearance.mount(section);Appearance.mount(section);
    const $=s=>section.querySelector(s), click=name=>Array.from(section.querySelectorAll('button')).find(b=>b.textContent===name).click();
    const update=(el,v,e)=>{el.value=v;el.dispatchEvent(new Event(e))};
    const phase=location.hash;
    if(phase==='') {
      check('fresh default',body.dataset.theme==='pink' && body.dataset.background==='glow');check('idempotent mount',section.querySelectorAll('.appearance').length===1);
      click('夜读');check('dark native controls',getComputedStyle(body).colorScheme==='dark');click('自定义');
      const colors=section.querySelectorAll('[type=color]'); ['#ffffff','#000000','#00ff00'].forEach((v,i)=>update(colors[i],v,'input'));
      update($('select'),'gradient','change');update($('[type=range]'),'31','input');check('live blur',getComputedStyle(nav).backdropFilter.includes('31px'));
      $('[type=checkbox]').click();check('opaque without blur',getComputedStyle(nav).backdropFilter==='none' && getComputedStyle(nav).backgroundColor.startsWith('rgb('));
      location.hash='reload';location.reload();
    } else if(phase==='#reload') {
      check('persisted custom palette',body.dataset.theme==='custom' && Array.from(section.querySelectorAll('[type=color]')).map(x=>x.value).join() === '#ffffff,#000000,#00ff00');
      check('persisted material',$('[type=checkbox]').checked && $('[type=range]').disabled && $('[type=range]').value==='31');
      check('persisted gradient',getComputedStyle(body).backgroundImage.includes('linear-gradient') && getComputedStyle(body).backgroundImage.includes('rgb(186, 255, 186)'));
      const ink=getComputedStyle($('[aria-pressed=true]')).backgroundColor.match(/\\d+/g).map(Number).map(v=> (v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      check('white text contrast on selected custom accent',1.05/(.05+.2126*ink[0]+.7152*ink[1]+.0722*ink[2])>=4.5);
      $('[type=checkbox]').click();check('restored blur',getComputedStyle(nav).backdropFilter.includes('31px'));update($('select'),'plain','change');check('plain',getComputedStyle(body).backgroundImage==='none');
      localStorage.removeItem('appearance.v1');localStorage.setItem('theme','blue');localStorage.setItem('solid','1');location.hash='legacy';location.reload();
    } else if(phase==='#legacy') {
      check('legacy migration',body.dataset.theme==='blue' && body.classList.contains('solid'));
      localStorage.setItem('appearance.v1','{broken');location.hash='corrupt';location.reload();
    } else {check('recover corrupt preferences',body.dataset.theme==='pink' && !body.classList.contains('solid'));document.querySelector('pre').textContent='PASS';}
  } catch(err){document.querySelector('pre').textContent='FAIL: '+err.message;}
  </script>`;
  const f=path.join(dir,'fixture.html');await writeFile(f,html);
  const output=execFileSync(process.argv[2]||'chromium',['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=8000','--dump-dom',pathToFileURL(f).href],{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','ignore']});
  assert.equal(output.match(/<pre id="result">([^<]*)<\/pre>/)?.[1],'PASS');
  console.log('PASS: local Edge appearance controls, computed materials and contrast, palette and blur reload, legacy migration and corrupt storage');
} finally {await rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:200});}
