const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.events={}; this.textContent=''; this.value=''; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children=nodes; }
  setAttribute(key,value) { this[key]=value; }
  addEventListener(event,fn) { this.events[event]=fn; }
  fire(event) { this.events[event]({preventDefault(){}}); }
  all(tag) { return [this,...this.children.flatMap(x=>x.all('*'))].filter(x=>tag==='*'||x.tag===tag); }
  text() { return this.all('*').map(x=>x.textContent).join(' '); }
}
function browser(now,store=new Map(),weather=true) {
  const root=new Element('main'); let card,midnight,lastReminder;
  root.contains=node=>root.all('*').includes(node);
  const window={localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}};
  window.location={href:'https://appassets.androidplatform.net/assets/index.html'};
  const listeners={}; window.addEventListener=(event,fn)=>{(listeners[event] ||= []).push(fn);};
  window.setTimeout=fn=>{midnight=fn;return 1;}; window.clearTimeout=()=>{midnight=null;};
  if(weather) window.Weather={mount(el){card=el;}};
  class Clock extends Date { constructor(...args){super(...(args.length?args:[now.getTime()]));} }
  vm.runInNewContext(readFileSync(path.join(__dirname,'../app/src/main/assets/agenda.js'),'utf8'),{window,document:{createElement:tag=>new Element(tag)},Date:Clock});
  window.Agenda.mount(root);
  const quotePort={postMessage(){},close(){},onmessage:null};
  for(const fn of listeners.message||[]) fn({data:'xingke.quote.v1',ports:[quotePort],source:null});
  return {root,card,advance(value){now=value;midnight();},connect(port){for(const fn of listeners.message||[]) fn({data:'xingke.reminders.v1',ports:[port],source:null});}};
}
test('offline motto is stable within a local day and weather mounts below it',()=>{
  const {root,card}=browser(new Date(2026,2,8,0,1)); const motto=root.all('blockquote')[0].textContent;
  assert.ok(motto.trim()); assert.equal(root.children.length,3); assert.equal(root.children[0].tag,'section');
  const quoteAt=d=>browser(d,new Map(),false).root.all('blockquote')[0].textContent;
  assert.equal(quoteAt(new Date(2026,2,8,23,59)),motto); assert.notEqual(quoteAt(new Date(2026,2,9)),motto);
});
test('midnight updates quote and counts without losing an unfinished form',()=>{
  const app=browser(new Date(2026,9,31,23,55)); add(app.root,'exam','小测','2026-11-01');
  const input=app.root.all('input')[0]; input.value='草稿'; const before=app.root.all('blockquote')[0].textContent;
  app.advance(new Date(2026,10,1,0,0)); assert.equal(app.root.all('input')[0].value,'草稿');
  assert.match(app.root.all('li')[0].text(),/还有 1 天/); assert.ok(app.root.all('blockquote')[0].textContent); assert.equal(app.root.all('blockquote')[0].textContent,before);
});
function add(root,kind,name,date){const form=root.all('form')[0];form.all('select')[0].value=kind;form.all('input').find(x=>x.type==='text').value=name;form.all('input').find(x=>x.type==='date').value=date;form.fire('submit');}
test('exam and holiday dates survive remount, sort by proximity, and delete individually',()=>{
  const store=new Map(),now=new Date(2026,2,8,23,59);let {root}=browser(now,store);
  assert.match(root.text(),/还没有倒数/);add(root,'holiday','春假','2026-03-09');add(root,'exam','上次测验','2026-03-07');add(root,'exam','生理学','2026-03-08');
  root=browser(now,store).root;const rows=root.all('li');assert.equal(rows.length,3);
  assert.match(rows[0].text(),/生理学.*今天/);assert.match(rows[1].text(),/假期.*春假.*还有 1 天/);assert.match(rows[2].text(),/考试.*上次测验.*已过期 1 天/);
  rows[1].all('button')[0].fire('click');assert.doesNotMatch(browser(now,store).root.text(),/春假/);
});
test('a reminder keeps its identity through edits and is removed from native sync on cancellation or delete',()=>{
  const app=browser(new Date(2026,2,8,9,0)),{root}=app,sent=[];app.connect({postMessage:raw=>sent.push(JSON.parse(raw))});
  const form=root.all('form')[0],time=form.all('input').find(x=>x.type==='time'),lead=form.all('select')[1];time.value='09:30';lead.value='15';add(root,'exam','听写','2026-03-09');
  const item=sent.at(-1).rows[0];assert.equal(item.at,new Date(2026,2,9,9,15).getTime());assert.equal(sent.at(-1).ask,true);
  function action(label){root.all('li')[0].all('button').find(x=>x.textContent===label).fire('click');}
  action('修改');time.value='10:30';form.fire('submit');assert.equal(sent.at(-1).rows[0].id,item.id);assert.equal(sent.at(-1).rows[0].at,new Date(2026,2,9,10,15).getTime());
  action('取消提醒');assert.deepEqual(sent.at(-1).rows,[]);assert.equal(root.all('li').length,1);
  action('修改');time.value='12:00';lead.value='0';form.fire('submit');assert.equal(sent.at(-1).rows.length,1);action('删除');assert.deepEqual(sent.at(-1).rows,[]);
});
test('reconnect restores future reminders without asking again or scheduling legacy date-only items',()=>{
  const store=new Map([['xingke.agenda.countdowns.v1',JSON.stringify([{kind:'exam',name:'旧考试',date:'2026-03-10'}])]]);
  const now=new Date(2026,2,8,9,0),a=browser(now,store),form=a.root.all('form')[0];let last;const port=()=>({postMessage:raw=>{last=JSON.parse(raw);}});
  a.connect(port());assert.deepEqual(last.rows,[]);form.all('input').find(x=>x.type==='time').value='08:00';add(a.root,'exam','过期','2026-03-08');
  assert.match(a.root.text(),/提醒时间必须在未来/);assert.equal(a.root.all('li').length,1);add(a.root,'exam','明天','2026-03-09');const scheduled=last.rows;
  const b=browser(now,store);b.connect(port());assert.equal(last.ask,false);assert.deepEqual(last.rows,scheduled);assert.equal(b.root.all('li').length,2);
});
