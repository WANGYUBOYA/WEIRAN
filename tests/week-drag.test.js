const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

function harness(courses, confirmResult=true){
  class Element{
    constructor(tag){Object.assign(this,{tag,children:[],value:'',text:'',events:{},dataset:{},style:{},attrs:{},parent:null});
      this.classList={add:()=>{},remove:()=>{},toggle:()=>{},contains:()=>false};}
    appendChild(el){el.parent=this;this.children.push(el);return el;}
    append(...els){for(const e of els){if(e)e.parent=this;}this.children.push(...els);}
    prepend(el){el.parent=this;this.children.unshift(el);}
    insertBefore(el,ref){const i=this.children.indexOf(ref);el.parent=this;if(i<0)this.children.push(el);else this.children.splice(i,0,el);}
    remove(){if(this.parent){const i=this.parent.children.indexOf(this);if(i>=0)this.parent.children.splice(i,1);}this.parent=null;}
    set textContent(v){this.text=String(v);this.children=[];}
    get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
    setAttribute(k,v){this.attrs[k]=String(v);this[k]=v;}
    addEventListener(k,f){this.events[k]=f;}
    *all(){yield this;for(const c of this.children)yield* c.all();}
  }
  const storage=new Map([['hmu-pocket.schedule.v1',JSON.stringify(courses)]]);
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))};
  const document={createElement:t=>new Element(t),createTextNode:s=>Object.assign(new Element('#text'),{text:s}),querySelectorAll:()=>[]};
  const window={localStorage,location:{href:''},addEventListener(){},dispatchEvent(){return true;},confirm:()=>confirmResult};
  window.confirm=window.confirm;
  const ctx=vm.createContext({document,window,localStorage,Date:class extends Date{constructor(...a){super(...(a.length?a:[2031,8,7,12]));}}});
  for(const file of ['schedule.js','week.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/src/main/assets',file),'utf8'),ctx);
  const root=new Element('main');
  window.Calendar=null;
  return {root,storage,window,view:()=>{root.textContent='';window.Week.mount(root,{initialView:'week'});}};
}

test('a course block can be dragged to another day cell and is persisted',()=>{
  const course={name:'生理学',room:'A101',day:1,start:1,end:2};
  const h=harness([course]);
  h.view();
  const nodes=[...h.root.all()];
  const weekTable=nodes.find(n=>n.tag==='table'&&[...n.all()].some(c=>c.tag==='caption'&&c.textContent==='本周课程'));
  assert.ok(weekTable,'week grid rendered');
  const weekNodes=[...weekTable.all()];
  const button=weekNodes.find(n=>n.tag==='button'&&/^week-course-button c\d$/.test(n.className));
  assert.ok(button,'week block rendered');
  let payload=null;
  button.events.dragstart({dataTransfer:{setData:(k,v)=>{payload=v;},effectAllowed:''}});
  assert.equal(payload,'0');
  const cell=weekNodes.find(n=>n.dataset&&n.dataset.dropDate==='2031-09-02'&&Number(n.dataset.dropStart)===3);
  assert.ok(cell,'target period cell exists');
  cell.events.drop({preventDefault(){},dataTransfer:{getData:()=>payload}});
  const saved=JSON.parse(h.storage.get('hmu-pocket.schedule.v1'));
  assert.equal(saved[0].day,2);
  assert.equal(saved[0].start,3);
  assert.equal(saved[0].end,4);
});
test('week grid keeps each course on its own weekday with the configured clock bounds',()=>{
  const today={name:'已结束',room:'',day:7,start:1,end:1};
  const monday={name:'系统解剖学',room:'解剖室',day:1,start:1,end:2};
  const h=harness([today,monday]);
  h.storage.set('xingke.period-clock.v1',JSON.stringify({'1':['08:10','08:55'],'2':['09:00','09:45']}));
  h.view();
  const table=[...h.root.all()].find(n=>n.tag==='table');
  assert.ok(table,'week grid rendered');
  const nodes=[...table.all()];
  const rowOf=p=>nodes.find(n=>n.tag==='tr'&&[...n.all()].some(c=>c.tag==='th'&&c.textContent.startsWith('第'+p+'节')));
  assert.match(rowOf(1).textContent,/08:10–08:55/,'period 1 clock row');
  assert.match(rowOf(2).textContent,/09:00–09:45/,'period 2 clock row');
  const cell=(day,p)=>nodes.find(n=>n.tag==='td'&&Number(n.dataset.dropDay)===day&&Number(n.dataset.dropStart)===p);
  assert.match(cell(7,1).textContent,/已结束/,'Sunday course stays on Sunday');
  assert.doesNotMatch(cell(7,1).textContent,/系统解剖学/);
  assert.match(cell(1,1).textContent,/系统解剖学/,'Monday course spans period 1');
  assert.match(cell(1,2).textContent,/系统解剖学/,'Monday course spans period 2');
  assert.match(cell(1,1).textContent,/解剖室/);
});
test('month view marks every day that holds a course',()=>{
  const h=harness([{name:'生理学',room:'A101',day:1,start:1,end:2}]);
  h.view();
  [...h.root.all()].find(n=>n.tag==='button'&&n.textContent==='月').events.click();
  const cells=[...h.root.all()].filter(n=>n.tag==='button'&&typeof n.className==='string'&&n.className.includes('calendar-date'));
  assert.equal(cells.length,42,'month grid renders six weeks');
  const marked=cells.filter(cell=>/1 门课/.test(cell.textContent));
  assert.ok(marked.length>=4,'every Monday of the grid carries the course count');
  assert.ok(marked.every(cell=>new Date(cell.dataset.dropDate+'T12:00:00').getDay()===1),'only Mondays are marked');
  assert.ok(cells.some(cell=>cell.className.includes('selected')),'the fixture day stays selected');
});

test('month view lists the picked day with clock bounds and opens the editor',()=>{
  const course={name:'生理学',room:'A101',day:2,start:1,end:2,date:'2031-09-02',week:1};
  const h=harness([course]);
  h.storage.set('xingke.period-clock.v1',JSON.stringify({'1':['08:10','08:55'],'2':['09:00','09:45']}));
  h.window.Week.mount(h.root,{initialView:'month'});
  const cell=[...h.root.all()].find(n=>n.dataset&&n.dataset.dropDate==='2031-09-02');
  assert.ok(cell,'the date cell is rendered');
  cell.events.click();
  const panel=[...h.root.all()].find(n=>n.className==='calendar-day-detail');
  assert.ok(panel,'picking a date opens its detail');
  assert.match(panel.textContent,/生理学/);
  assert.match(panel.textContent,/08:10–09:45/,'the span runs from the first start to the last end');
  assert.match(panel.textContent,/A101/);
});
