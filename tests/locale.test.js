const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const assets=path.resolve(__dirname,'../app/src/main/assets');
test('every locale entry has two translations and one unique Chinese key',()=>{
 const w={};vm.runInNewContext(fs.readFileSync(path.join(assets,'locale-dict.js'),'utf8'),{window:w});const seen=new Set();for(const row of w.XingkeLocaleRows){assert.equal(row.length,3,row[0]);assert.ok(row.every(v=>v.trim()));assert.ok(!seen.has(row[0]),row[0]);seen.add(row[0]);}assert.ok(seen.size>200);
});
const exe=process.env.CHROMIUM;
test('WebView-like browser switches languages, preserves user data and pins', {skip:!exe && 'Set CHROMIUM to a Chromium-based browser'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xingke-locale-'));try{
  const dst=path.join(dir,'assets');fs.cpSync(assets,dst,{recursive:true});const html=path.join(dst,'index.html');fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace('</body>','<script src="probe.js"></script></body>'));
  fs.writeFileSync(path.join(dst,'probe.js'),`(async()=>{const check=(b,s)=>{if(!b)throw Error(s)},tick=()=>new Promise(r=>setTimeout(r,10)),tab=async k=>{document.querySelector('[data-tab='+k+']').click();await tick()};try{
  await tab('settings');const select=document.querySelector('[data-locale-select]');select.value='en';select.dispatchEvent(new Event('change'));check(document.documentElement.lang==='en' && document.querySelector('[data-tab=schedule]').textContent==='Timetable','english');
  const move=document.querySelector('.order-row button[data-step="1"]');move.click();await tick();check(document.querySelector('nav button').dataset.tab==='schedule','reorder');
  await tab('services');let card=[...document.querySelectorAll('section.card')].find(c=>c.querySelector('h3')?.textContent==='Campus card');check(card,'card');card.querySelector('.pin').click();await tick();check(document.querySelector('section.card')===card && JSON.parse(localStorage.getItem('xingke.pins')).includes('校园一卡通'),'pin');
  await tab('notes');const note=document.querySelector('textarea');note.value='今日';note.dispatchEvent(new Event('input'));Locale.set('ru');check(note.value==='今日' && localStorage.getItem('notes')==='今日','memo');
  localStorage.setItem('hmu-pocket.schedule.v1',JSON.stringify([{name:'校园服务',day:3,start:2,end:3,room:'设置'}]));await tab('schedule');const cells=document.querySelector('.timetable tbody tr').cells;check(cells[1].textContent==='校园服务' && cells[4].textContent==='设置' && cells[5].textContent==='Удалить','course identity');await tab('agenda');check(document.querySelector('.weather h3').textContent==='Погода в городе','weather');
  Locale.set('zh-CN');check(document.querySelector('[data-tab=schedule]').textContent==='我的课表','restore');document.documentElement.dataset.probe='PASS';}catch(e){document.documentElement.dataset.probe='FAIL '+e.message;}})();`);
  const out=spawnSync(exe,['--headless=new','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check',`--user-data-dir=${path.join(dir,'profile')}`,'--virtual-time-budget=2000','--dump-dom',require('node:url').pathToFileURL(html).href],{encoding:'utf8',timeout:30000,maxBuffer:4e6});assert.match(out.stdout||'',/data-probe="PASS"/,out.stdout?.match(/data-probe="[^"]*"/)?.[0]||out.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
});
