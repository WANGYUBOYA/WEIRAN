'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const KEY = 'hmu-pocket.schedule.v1';
// Frozen at the Sunday of the fixture week so the calendar is deterministic.
const NOW = [2031, 8, 7, 12];
function ui(courses) {
  class Element {
    constructor(tag) {
      Object.assign(this,{tag,children:[],value:'',events:{},dataset:{},style:{},attrs:{},parent:null});
      this.className=''; this._text=''; this.disabled=false; this.hidden=false;
      this.classList={add:()=>{},remove:()=>{},toggle:()=>{},contains:()=>false};
    }
    appendChild(el){ if(el.parent) el.remove(); el.parent=this; this.children.push(el); return el; }
    append(...els){ for(const el of els){ if(el) this.appendChild(el); } }
    prepend(el){ if(el.parent) el.remove(); el.parent=this; this.children.unshift(el); return el; }
    after(el){ if(!this.parent)return; const i=this.parent.children.indexOf(this); el.parent=this.parent; this.parent.children.splice(i+1,0,el); }
    insertBefore(el,ref){ const i=this.children.indexOf(ref); if(el.parent) el.remove(); el.parent=this; if(i<0)this.children.push(el); else this.children.splice(i,0,el); }
    remove(){ if(this.parent){const i=this.parent.children.indexOf(this); if(i>=0)this.parent.children.splice(i,1); this.parent=null;} }
    set textContent(s){ this._text=String(s); for(const c of this.children) c.parent=null; this.children=[]; }
    get textContent(){ return this._text+this.children.map(c=>c.textContent).join(''); }
    get lastElementChild(){ return this.children.length?this.children[this.children.length-1]:null; }
    setAttribute(k,v){ this.attrs[k]=String(v); this[k]=v; }
    addEventListener(k,f){ this.events[k]=f; }
    focus(){}
    *all(){yield this; for(const c of this.children)yield* c.all()}
  }
  const storage=new Map([[KEY,JSON.stringify(courses)]]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  const document={createElement:t=>new Element(t),createTextNode:s=>{const n=new Element('#text');n.textContent=s;return n;},querySelectorAll:()=>[]};
  const handlers={}; const window={localStorage,location:{href:'https://appassets.androidplatform.net/assets/index.html'},addEventListener:(name,fn)=>{(handlers[name]??=[]).push(fn)}};
  const FixedDate=class extends Date{constructor(...args){super(...(args.length?args:NOW))}};
  const ctx=vm.createContext({document,window,localStorage,Date:FixedDate});
  for(const file of ['schedule.js','week.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/src/main/assets',file),'utf8'),ctx);
  const root=new Element('main');
  const all=()=>[...root.all()];
  const course=name=>all().find(el=>el.tag==='button'&&typeof el.className==='string'&&el.className.includes('week-course-button')&&el.textContent.startsWith(name));
  return {root,storage,widgets:()=>window.Schedule.addWidgetSettings(root),connect:fn=>(handlers.message||[]).forEach(h=>h({data:'xingke.widget.v1',ports:[{postMessage:fn}]})),mount:()=>window.Schedule.mount(root),week:()=>{root.textContent='';window.Week.mount(root,{initialView:'week'})},find:(tag,prop,val)=>all().find(el=>el.tag===tag&&(!prop||el[prop]===val)),course,open:name=>{const block=course(name);assert.ok(block,'calendar block '+name);block.events.click();return block}};
}
test('named blank timetable switches week and widget together and keeps both lists across remount',()=>{
 const b=ui([course]), messages=[]; b.mount();b.connect(s=>messages.push(JSON.parse(s)));
 const click=s=>b.find('button','textContent',s).events.click();
 b.find('input','aria-label','新课表名称').value='Lab';click('新建空白课表');
 assert.deepEqual(messages.at(-1).courses,[]);b.week();assert.equal(b.course('儿科学'),undefined);
 b.mount();click('填入示例');click('保存预览课程');b.mount();
 const sel=b.find('select','aria-label','当前课表'); assert.equal(sel.children.find(x=>x.value===sel.value).textContent,'Lab');
 const choose=name=>{sel.value=sel.children.find(x=>x.textContent===name).value;sel.events.change()};
 choose('默认课表');assert.deepEqual(messages.at(-1).courses.map(c=>c.name),['儿科学']);
 choose('Lab');assert.deepEqual(messages.at(-1).courses.map(c=>c.name),['人体解剖学','医学统计学']);
});
test('calendar block opens the editor; invalid dates never change saved data; manual additions persist',()=>{
 const b=ui([course]);b.mount();
 const button=s=>b.find('button','textContent',s), input=s=>b.find('input','aria-label',s);
 b.open('儿科学');
 assert.equal(input('课程名称').value,'儿科学');
 assert.equal(input('地点').value,'教室甲');
 assert.equal(input('开始节次').value,'2');
 assert.equal(input('结束节次').value,'2');
 assert.equal(b.find('select','aria-label','星期').value,'7');
 assert.equal(input('上课日期（每周课留空）').value,'2031-09-07');
 input('课程名称').value='Edited';input('上课日期（每周课留空）').value='2031-02-30';button('保存课程').events.click();
 assert.match(b.root.textContent,/请输入有效日期/);assert.equal(JSON.parse(b.storage.get(KEY))[0].name,'儿科学');
 input('上课日期（每周课留空）').value='2031-09-08';button('保存课程').events.click();
 assert.equal(JSON.parse(b.storage.get(KEY))[0].name,'儿科学');
 button('取消编辑').events.click();
 assert.equal(b.find('input','aria-label','课程名称'),undefined);
 b.open('儿科学');input('课程名称').value='Edited';button('保存课程').events.click();
 assert.ok(b.course('Edited'));assert.equal(b.course('儿科学'),undefined);
 button('添加课程').events.click();input('课程名称').value='Weekly';button('保存课程').events.click();
 assert.ok(b.course('Weekly'));
 b.open('Weekly');assert.equal(input('课程名称').value,'Weekly');
});
const course={name:'儿科学',room:'教室甲',day:7,start:2,end:2,date:'2031-09-07',week:1};
test('saved course renders in the week calendar; its editor shows period, location and clock row',()=>{
  const b=ui([course]); b.mount(); const table=b.find('table'); assert.ok(table);
  const text=table.textContent;
  assert.match(text,/本周课程/);assert.match(text,/第2节/);assert.match(text,/09:00–09:45/);
  const block=b.course('儿科学'); assert.ok(block,'course block');
  assert.match(block.textContent,/儿科学/);assert.match(block.textContent,/教室甲/);
  const cell=[...table.all()].find(el=>el.tag==='td'&&el.dataset.dropDate==='2031-09-07'&&Number(el.dataset.dropStart)===2);
  assert.ok(cell,'Sunday period-2 cell');assert.match(cell.textContent,/儿科学/);
  b.open('儿科学');
  assert.equal(b.find('input','aria-label','地点').value,'教室甲');
  assert.equal(b.find('input','aria-label','开始节次').value,'2');
  assert.equal(b.find('input','aria-label','结束节次').value,'2');
  assert.equal(b.find('select','aria-label','星期').value,'7');
});
test('clock editor validates ranges, persists user times and clearing them keeps the course',()=>{
  const b=ui([course]); b.mount();
  function choose(value){const select=b.find('select','aria-label','节次');select.value=value;select.events.change()}
  function input(label,value){b.find('input','aria-label',label).value=value}
  function save(){b.find('button','textContent','保存时段').events.click()}
  choose('9'); input('开始时间','18:45');input('结束时间','18:00');save();assert.match(b.root.textContent,/结束时间须晚于开始时间/);
  input('结束时间','19:10');save();b.mount();const sel=b.find('select','aria-label','节次');sel.value='9';sel.events.change();assert.equal(b.find('input','aria-label','开始时间').value,'18:45');assert.equal(b.find('input','aria-label','结束时间').value,'19:10');
  sel.value='9';sel.events.change();b.find('input','aria-label','开始时间').value='';b.find('input','aria-label','结束时间').value='';b.find('button','textContent','保存时段').events.click();b.mount();const sel2=b.find('select','aria-label','节次');sel2.value='9';sel2.events.change();assert.equal(b.find('input','aria-label','开始时间').value,'');assert.equal(b.find('input','aria-label','结束时间').value,'');assert.ok(b.course('儿科学'),'清空节次时间不删除课程');
});
test('week calendar shows per-period clock bounds and keeps dated rows out of the wrong week',()=>{
 const b=ui([{...course,start:9,end:10},{...course,name:'下周',date:'2031-09-14',start:9,end:10},{...course,date:undefined,week:undefined,name:'每周课',room:'',start:9,end:9}]);b.mount();
 for(const [p,start,end] of [['9','19:01','19:45'],['10','20:02','20:46']]){
  const sel=b.find('select','aria-label','节次');sel.value=p;sel.events.change();
  b.find('input','aria-label','开始时间').value=start;b.find('input','aria-label','结束时间').value=end;b.find('button','textContent','保存时段').events.click();
 }
 b.week();
 const table=b.find('table');assert.ok(table,'week calendar table');
 const text=table.textContent;
 assert.match(text,/儿科学/);assert.match(text,/每周课/);assert.match(text,/教室甲/);
 assert.match(text,/第9节19:01–19:45/);assert.match(text,/第10节20:02–20:46/);
 assert.doesNotMatch(text,/下周/);
 const sunday=[...table.all()].filter(el=>el.tag==='td'&&el.dataset.dropDate==='2031-09-07');
 assert.ok(sunday.some(td=>/儿科学/.test(td.textContent)),'dated course on its Sunday');
 assert.ok(sunday.some(td=>/每周课/.test(td.textContent)),'weekly course on Sunday');
});
test('widget handshake and subsequent clock edits send only configured periods',()=>{
 const b=ui([course]);const messages=[];b.connect(s=>messages.push(JSON.parse(s)));b.mount();assert.deepEqual(messages[0].clocks,{'1':['08:10','08:55'],'2':['09:00','09:45'],'3':['10:05','10:50'],'4':['10:55','11:40'],'5':['13:30','14:15'],'6':['14:20','15:05'],'7':['15:25','16:10'],'8':['16:15','17:00'],'9':['18:00','18:45']});
 const p=b.find('select','aria-label','节次');p.value='9';p.events.change();b.find('input','aria-label','开始时间').value='18:02';b.find('input','aria-label','结束时间').value='18:49';b.find('button','textContent','保存时段').events.click();assert.equal(messages.at(-1).clocks['9'][0],'18:02');assert.equal(messages.at(-1).clocks['9'][1],'18:49');assert.equal(messages.at(-1).v,2);
});
