'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path');
const fs=require('node:fs'), os=require('node:os'), vm=require('node:vm');
const personalize=require('../tools/personalize.cjs'), x=require('../app/src/main/assets/vendor/xlsx-0.20.3.full.min');
test('generator denies repository targets before reading workbook',()=>{
  assert.throws(()=>personalize('missing.xls',path.resolve(__dirname,'../app/src/main/assets')),/outside/);
});
test('external overlay contains only projected courses and never overwrites an existing asset',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'xingke-test-')); t.after(()=>fs.rmSync(tmp,{recursive:true}));
  const dir=path.join(tmp,'overlay'), input=path.join(tmp,'sample.xls'), course='A<script>';
  const rows=[['2031-2032-1学期','omit-me'],['星期','1W','2W'],['一','9月','8'],['',course],['课表摘要：'],[course+'★第1周★星期1★0102节★B★omit-me']];
  const wb=x.utils.book_new(); x.utils.book_append_sheet(wb,x.utils.aoa_to_sheet(rows),'Fixture'); fs.writeFileSync(input,x.write(wb,{type:'buffer',bookType:'biff8'}));
  assert.deepEqual(personalize(input,dir),{summaries:1,occurrences:1,unique:1}); assert.deepEqual(fs.readdirSync(dir),['personal-preload.js']);
  const source=fs.readFileSync(path.join(dir,'personal-preload.js'),'utf8'); assert.doesNotMatch(source,/omit-me|<script>/);
  const ctx={window:{}};vm.runInNewContext(source,ctx);assert.equal(ctx.window.XingkePersonalCalendar[0].name,course);
  assert.throws(()=>personalize(input,dir),{code:'EEXIST'});
});
