'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Week=require('../app/src/main/assets/week');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function loadSchedule(){
  const values=new Map(), window={localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},addEventListener(){},location:{href:''}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../app/src/main/assets/schedule.js'),'utf8'),{window,document:{createElement:()=>({appendChild(){},setAttribute(){},addEventListener(){}})}});
  return window.Schedule;
}
const Schedule=loadSchedule();

test('dated classes override weekly recurrence for that date only',()=>{
  const rows=[{name:'weekly',day:1,start:1,end:2,room:''},{name:'dated',day:1,start:3,end:3,room:'',date:'2032-04-05',week:2}];
  assert.deepEqual(Week.dayCourses(rows,'2032-04-05',1).map(x=>x.name),['weekly','dated']);
  assert.deepEqual(Week.dayCourses(rows,'2032-04-12',1).map(x=>x.name),['weekly']);
});
test('adjacent periods merge only within morning or afternoon boundary',()=>{
  const rows=[1,2,4,5,6,7].map(p=>({name:p<=2?'生理学':'药理学',day:1,start:p,end:p,room:p<=2?'教室A':'教室B'}));
  assert.deepEqual(Week.groupPeriods(rows,4).map(g=>[g.start,g.end,g.items.length,g.morning]),[[1,2,2,true],[4,4,1,true],[5,7,3,false]]);
  assert.deepEqual(Week.groupPeriods(rows,5).map(g=>[g.start,g.end]),[[1,2],[4,5],[6,7]]);
});
test('month grid always includes full Monday-first weeks',()=>{
  const cells=Week.monthCells(2032,3);assert.equal(cells.length,42);assert.equal(new Date(cells[0]+'T12:00:00').getDay(),1);assert.equal(new Date(cells[41]+'T12:00:00').getDay(),0);
});
test('move proposal preserves recurrence/date semantics, shows conflicts, and snapshots undo',()=>{
  const a={name:'A',day:1,start:1,end:2,room:''},b={name:'B',day:2,start:3,end:4,room:''},dated={name:'D',day:3,start:7,end:7,room:'',date:'2032-04-07',week:5},rows=[a,b,dated];
  const proposal=Schedule.proposeMove(rows,a,{date:'2032-04-07',day:3,start:7,end:8,week:5});
  // Cross-realm objects returned through the VM are validated structurally, not by prototype identity.

  assert.equal(proposal.ok,true);assert.equal(proposal.conflicts[0].name,'D');assert.equal(proposal.after[0].date,'2032-04-07');assert.equal(proposal.after[0].week,5);assert.equal(proposal.after[0].day,3);assert.equal(proposal.before[2].name,dated.name);assert.equal(proposal.before[2].date,dated.date);
  const noWeek=Schedule.proposeMove(rows,a,{date:'2032-04-07',day:3,start:7,end:8});assert.equal(noWeek.ok,false);
  const recurring=Schedule.proposeMove(rows,a,{day:4,start:8,end:8});assert.equal(recurring.ok,true);assert.equal(recurring.after[0].date,undefined);assert.equal(recurring.after[0].week,undefined);assert.equal(recurring.after[0].day,4);
});
test('invalid move target is rejected without proposal',()=>{
  const a={name:'A',day:1,start:1,end:2,room:''};assert.equal(Schedule.proposeMove([a],a,{day:8,start:1,end:2}).ok,false);
});
