const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../app/src/main/assets/charts.js'),'utf8');
function element(tag){
  const classes=new Set();
  return {tag,children:[],attrs:{},events:{},dataset:{},classList:{add(...v){v.forEach(x=>classes.add(x));},remove(...v){v.forEach(x=>classes.delete(x));},contains(v){return classes.has(v);}},style:{setProperty(k,v){this[k]=v;}},
    setAttribute(k,v){this.attrs[k]=String(v);},append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;},addEventListener(k,f){this.events[k]=f;},getBoundingClientRect(){return {left:0,width:760};}};
}
const document={createElement:element,createElementNS:(_,tag)=>element(tag)};
const find=(root,match)=>[...(match(root)?[root]:[]),...root.children.flatMap(n=>find(n,match))];
const text=n=>[n.textContent,...n.children.map(text)].filter(Boolean).join(' ');
const reading={timezone:'Asia/Tokyo',hourly:Array.from({length:25},(_,i)=>({time:i===0?'2026-11-25T23:00':`2026-11-26T${String(i-1).padStart(2,'0')}:00`,temp:-3.5+i,code:0})),daily:Array.from({length:7},(_,i)=>({time:`2026-12-0${i+1}`,min:-8,max:2.5,code:71}))};
test('a tap on the graph selects its nearest time column, including after scrolling',()=>{
  const {output,mount}=setup();mount(output,reading,describe);
  const group=output.children[1], svg=find(group,n=>n.tag==='svg')[0];
  svg.getBoundingClientRect=()=>({left:-240,width:532});svg.events.click({clientX:252});
  assert.match(text(find(group,n=>n.attrs.role==='status')[0]),/2026-12-07 · \S* ?小雪/);
});
function setup(){const window={}; vm.runInNewContext(src,{window,document}); return {output:element('div'),mount:window.WeatherCharts.mount};}
const describe=c=>c===0?'晴':'小雪';
test('supplied forecast-local slot selects and horizontally positions both charts on mount',()=>{
  const {output,mount}=setup();const daily=reading.daily.map((d,i)=>({...d,time:`2026-11-${24+i}`}));
  assert.ok(mount(output,{...reading,daily},describe,'2026-11-26T14:00'));
  for(const [group,want] of [[output.children[0],15],[output.children[1],2]]){
    const buttons=find(group,n=>n.tag==='button');assert.equal(buttons[want].attrs['aria-pressed'],'true');
    assert.equal(find(group,n=>n.className==='wx-scroll')[0].scrollLeft,76*want);
    assert.ok(text(find(group,n=>n.attrs.role==='status')[0]).includes(buttons[want].attrs['aria-label']));
  }
});
test('hourly wind and daily maximum have separate wind plots and selectable accessible values',()=>{
  const {output,mount}=setup();const r={...reading,windUnit:'m/s',hourly:reading.hourly.map((h,i)=>({...h,wind:i/2})),daily:reading.daily.map((d,i)=>({...d,windMax:i}))};
  assert.ok(mount(output,r,describe));for(const [group,label] of [[output.children[0],'风速 12 m/s'],[output.children[1],'最高风速 6 m/s']]){
    assert.equal(find(group,n=>n.tag==='svg').length,2);const last=find(group,n=>n.tag==='button').at(-1);last.events.click();assert.ok(last.attrs['aria-label'].includes(label));assert.ok(text(find(group,n=>n.attrs.role==='status')[0]).includes(label));
  }
});
test('incomplete forecast declines enhancement without replacing caller fallback',()=>{
  const {output,mount}=setup(), fallback=element('ul');output.append(fallback);
  assert.equal(mount(output,{...reading,daily:[]},describe),false);assert.deepEqual(output.children,[fallback]);
});
test('selecting the final hourly point updates its accessible detail without changing the daily selection',()=>{
  const {output,mount}=setup();mount(output,reading,describe);
  const groups=output.children, points=n=>find(n,e=>e.tag==='button');
  assert.equal(points(groups[0]).length,25);assert.equal(points(groups[1]).length,7);
  const last=points(groups[0])[24];last.events.click();
  const selected=n=>points(n).filter(e=>e.attrs['aria-pressed']==='true');
  assert.deepEqual(selected(groups[0]),[last]);assert.deepEqual(selected(groups[1]),[points(groups[1])[0]]);
  assert.match(text(find(groups[0],n=>n.attrs.role==='status')[0]),/晴 · 20\.5℃/);
});
test('hourly and weekly forecasts include local times, temperature units and full text alternatives',()=>{
  const {output,mount}=setup();assert.equal(mount(output,reading,describe),true);
  const lists=output.children;assert.equal(lists.length,2);
  assert.equal(find(lists[0],n=>n.className==='wx-point').length,25);assert.equal(find(lists[1],n=>n.className==='wx-point').length,7);
  assert.match(text(output),/Asia\/Tokyo/);assert.match(text(find(lists[0],n=>n.attrs.role==='status')[0]),/晴 · 20\.5℃/);
  assert.match(text(find(lists[1],n=>n.attrs.role==='status')[0]),/2026-12-01.*小雪.*最高 2.5℃ \/ 最低 -8℃/);
});

test('only explicit hourly taps preview the tapped forecast row',()=>{
 const {output,mount}=setup(),seen=[];mount(output,reading,describe,'',r=>seen.push(r));assert.equal(seen.length,0);
 find(output.children[1],n=>n.tag==='button')[2].events.click();assert.equal(seen.length,0);
 find(output.children[0],n=>n.tag==='button')[5].events.click();assert.deepEqual(seen,[reading.hourly[5]]);
 const svg=find(output.children[0],n=>n.tag==='svg')[0];svg.getBoundingClientRect=()=>({left:0,width:240});svg.events.click({clientX:95});assert.equal(seen.at(-1),reading.hourly[9]);
});
