'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const assets='../app/src/main/assets/', x=require(assets+'vendor/xlsx-0.20.3.full.min'), calendar=require(assets+'calendar');
function rows(){
  // Synthetic only: two months of date markers, with non-contiguous weeks and periods.
  const n=7, base=Date.UTC(2031,8,1), a=[['2031-2032-1学期'],['星期',...Array.from({length:n},(_,i)=>(i+1)+'W')]];
  for(let d=0;d<7;d++){
    a.push(['一二三四五六日'[d],...Array.from({length:n},(_,i)=>{const t=new Date(base+(i*7+d)*86400000);return t.getUTCDate()===1?(t.getUTCMonth()+1)+'月':String(t.getUTCDate())})]);
    if(d===0) a.push(['','演示甲','','演示甲'],['','演示乙']);
  }
  return [...a,['课表摘要：'],['演示甲★第1,3周★星期1★01020305节★A★组别'],['演示乙★第1周★星期1★02节★B★组别']];
}
function file(a){const w=x.utils.book_new();x.utils.book_append_sheet(w,x.utils.aoa_to_sheet(a),'演示');return x.write(w,{type:'buffer',bookType:'biff8'});}
test('BIFF8 日期按周展开，节次不连续时拆分而非虚构节次，冲突两项保留',()=>{
  const {courses:c,summaries}=calendar.read(file(rows()),x); assert.equal(summaries,2);assert.equal(c.length,5);
  assert.deepEqual(c.map(t=>[t.date,t.week,t.start,t.end]),[['2031-09-01',1,1,3],['2031-09-01',1,5,5],['2031-09-15',3,1,3],['2031-09-15',3,5,5],['2031-09-01',1,2,2]]);
});
test('日期或课程互证失败时拒绝整表，不忽略摘要尾部错误',()=>{
  const a=rows();a[2][2]='16';assert.throws(()=>calendar.parseRows(a),/日期/);
  const b=rows();b[3][1]='不同';assert.throws(()=>calendar.parseRows(b),/不一致/);
  const c=rows();c.push(['未知格式']);assert.throws(()=>calendar.parseRows(c),/摘要/);
});
test('只有文件显式提供的节次起止时间才返回 clock 覆盖',()=>{
  const a=rows();a[0].push('第1节 08:00-08:45','第2节：09:00–09:45');
  assert.deepEqual(calendar.read(file(a),x).clocks,{'1':['08:00','08:45'],'2':['09:00','09:45']});
  assert.deepEqual(calendar.read(file(rows()),x).clocks,{});
  const b=rows();b[0].push('第1节 08:00-09:00','第2节 08:50-09:30');assert.throws(()=>calendar.read(file(b),x),/重叠/);
});
test('跳过非 BIFF 工作簿和超限输入',()=>{assert.throws(()=>calendar.read(Buffer.from('xx'),x),/格式/); assert.throws(()=>calendar.read(new Uint8Array(calendar.MAX_BYTES+1),x),/超过/);});
// Optional private acceptance run; never copy or print workbook records.
test('本地指定校历通过实际解析且只输出合计',{skip:!process.env.CALENDAR_XLS},()=>{
 const fs=require('node:fs'), crypto=require('node:crypto'), bytes=()=>fs.readFileSync(process.env.CALENDAR_XLS), hash=b=>crypto.createHash('sha256').update(b).digest('hex'), orig=bytes();
 const r=calendar.read(orig,x), dates=r.courses.map(c=>c.date).sort();assert.equal(hash(bytes()),hash(orig));console.log(JSON.stringify({summaries:r.summaries,occurrences:dates.length,first:dates[0],last:dates.at(-1),unchanged:true}));
});
