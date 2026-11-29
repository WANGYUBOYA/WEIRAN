const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../app/src/main/assets/weather.js'),'utf8');
const page='https://appassets.androidplatform.net/assets/index.html';
const raw=require('./weather-live-harbin.json');
const first=raw.hourly.time.findIndex(t=>t===raw.current.time.slice(0,13)+':00')-1;
const reading={requestLat:45.75,requestLon:126.65,gridLat:raw.latitude,gridLon:raw.longitude,time:raw.current.time,temp:raw.current.temperature_2m,code:raw.current.weather_code,wind:raw.current.wind_speed_10m,windUnit:raw.current_units.wind_speed_10m,timezone:raw.timezone,
 hourly:raw.hourly.time.slice(first,first+25).map((time,j)=>({time,wind:raw.hourly.wind_speed_10m[first+j],temp:raw.hourly.temperature_2m[first+j],code:raw.hourly.weather_code[first+j]})),
 daily:raw.daily.time.map((time,j)=>({time,windMax:raw.daily.wind_speed_10m_max[j],min:raw.daily.temperature_2m_min[j],max:raw.daily.temperature_2m_max[j],code:raw.daily.weather_code[j]}))};
function mount({href=page,storage=new Map(),autoMount=true,hidden=false,charts,now=Date.UTC(2026,8,1)}={}) {
 let handler,visibility,timeout; const events=[];
 const h={chartReading:null,chartSlot:null,preview:null};
 charts=charts||{mount(output,reading,describe,slot,preview){h.chartReading=reading;h.chartSlot=slot;h.preview=preview;output.replaceChildren(node('hourly'),node('daily'));return true;}};
 const node=tag=>({tag,children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},setAttribute(){},addEventListener(type,fn){this[type]=fn;}});
 const document={hidden,createElement:node,addEventListener(type,fn){if(type==='visibilitychange')visibility=fn;}};
 const window={WeatherCharts:charts,location:{href},dispatchEvent:e=>events.push(e),addEventListener(_,cb){handler=cb;},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
 vm.runInNewContext(src,{window,document,CustomEvent:class {constructor(type,{detail}){Object.assign(this,{type,detail});}},Date:class extends Date{static now(){return now;}},setTimeout(fn){timeout=fn;return 1;},clearTimeout(){timeout=null;}});
 const box=node(),sent=[];
 const port={postMessage:s=>sent.push(JSON.parse(s)),close(){}};
 const home={textContent:''}; Object.assign(h,{home,sent,events,showHome(){window.Weather.mountHome(home);},show(){window.Weather.mount(box);const [,summary,label,coords,info,button,output]=box.children[0].children;
   const select=label.children[0],[name,lat,lon]=coords.children.slice(1).map(l=>l.children[0]);Object.assign(h,{summary,select,name,lat,lon,info,button,output});},
   change(value){h.select.value=value;h.select.change();},connect:(source=null)=>handler({data:'xingke.weather.v1',source,ports:[port]}),click:(isTrusted=true)=>h.button.click({isTrusted}),
   reply:(r,id=sent.at(-1).id)=>port.onmessage({data:JSON.stringify({...r,id})}),expire:()=>timeout(),hidden(value){document.hidden=value;visibility();}});
 if(autoMount)h.show();return h;
}
test('opens off Today: connect sends once, mount/rerender/duplicate clicks do not resend; foreground refreshes',()=>{
 const h=mount({autoMount:false});h.connect();h.connect();h.show();h.show();h.click();h.hidden(false);
 assert.deepEqual(h.sent,[{type:'forecast',id:1,lat:45.75,lon:126.65}]);assert.equal(h.button.disabled,true);assert.equal(h.output.children.length,0);
 h.reply({state:'ok',reading});h.click(false);h.hidden(true);h.hidden(false);h.hidden(false);assert.equal(h.sent.length,2);
 const g=mount({hidden:true});g.connect();assert.equal(g.sent.length,0);g.hidden(false);assert.equal(g.sent.length,1);
});
test('remote pages and messages from frames receive no capability',()=>{
 for(const [href,source] of [['https://example.org/',null],[page,{}]]){const h=mount({href});h.connect(source);h.click();assert.deepEqual(h.sent,[]);assert.match(h.info.textContent,/未连接/);}
});
test('persistent home summary follows the verified forecast and localizes through the active locale',()=>{
  const h=mount({autoMount:false,now:Date.parse(reading.time+':00+08:00')});h.showHome();assert.match(h.home.textContent,/哈尔滨.*暂无天气数据/);h.connect();h.reply({state:'ok',reading});
  assert.match(h.home.textContent,/哈尔滨 · -?\d+(?:\.\d+)? ℃ · /);
});
test('live fixture: 24 hourly and seven daily values and both timestamps',()=>{
 const h=mount();h.connect();h.reply({state:'ok',reading});assert.match(h.info.textContent,/哈尔滨/);assert.match(h.info.textContent,/Asia\/Shanghai/);assert.ok(h.info.textContent.includes(reading.time.replace('T',' ')));assert.match(h.info.textContent,/上次成功更新/);assert.equal(h.button.disabled,false);
 const [hours,days]=h.output.children;assert.equal(h.chartReading.hourly.length,25);assert.equal(h.chartReading.daily.length,7);assert.equal(hours.tag,'hourly');assert.equal(days.tag,'daily');assert.equal(h.chartReading.hourly[24].time,reading.hourly[24].time);assert.equal(h.chartReading.daily[6].max,reading.daily[6].max);
});
test('restart still refreshes fresh cache; expired or offline preserves exact successful data and timestamp',()=>{
 const storage=new Map(), now=Date.UTC(2026,3,1),h=mount({storage,now});h.connect();h.reply({state:'ok',reading});const before=[...storage],stamp=h.info.textContent.split('上次成功更新：')[1];
 for(const elapsed of [1000,15*60_000]){const g=mount({storage,now:now+elapsed});assert.equal(g.output.children.length,2);assert.equal(g.summary.textContent.includes('已过期'),elapsed>=15*60_000);g.connect();assert.equal(g.sent.length,1);g.reply({state:'error'});assert.match(g.info.textContent,/更新失败/);assert.ok(g.info.textContent.endsWith(stamp));assert.deepEqual([...storage],before);}
});
test('custom coordinates are validated; cache isolated by label and coordinates across restart',()=>{
 const storage=new Map(),h=mount({storage});h.connect();h.reply({state:'ok',reading});h.change('custom');h.name.value='我的地点';h.lat.value='';h.click();h.lat.value='91';h.click();assert.equal(h.sent.length,1);
 h.lat.value='0';h.lon.value='-0.12';h.click();assert.deepEqual(h.sent.at(-1),{type:'forecast',id:2,lat:0,lon:-0.12});assert.equal(h.output.children.length,0);h.reply({state:'error'});assert.match(h.info.textContent,/我的地点暂无天气数据/);
 const g=mount({storage,autoMount:false});g.connect();assert.deepEqual(g.sent,[{type:'forecast',id:1,lat:0,lon:-0.12}]);g.show();assert.equal(g.select.value,'custom');assert.equal(g.name.value,'我的地点');assert.equal(g.output.children.length,0);
 g.reply({state:'error'});g.change('0');g.click();g.reply({state:'error'});assert.match(g.info.textContent,/哈尔滨/);assert.equal(g.output.children.length,2);
});
test('timeout, outdated replies, invalid forecast, busy and offline permit explicit retry',()=>{
 const h=mount();h.connect();h.expire();assert.match(h.info.textContent,/超时/);h.change('1');h.click();h.reply({state:'ok',reading},1);assert.equal(h.button.disabled,true);assert.equal(h.output.children.length,0);
 for(const [result,mark] of [[{state:'ok',reading:{...reading,hourly:[]}},/失败/],[{state:'busy'},/稍后/],[{state:'error'},/失败/]]){h.reply(result);assert.match(h.info.textContent,mark);assert.match(h.info.textContent,/暂无天气数据/);assert.equal(h.button.disabled,false);h.click();}
});
test('charts receive selected forecast once; offline failure retains mounted chart',()=>{
 let calls=0;const charts={mount(output,r,describe){calls++;assert.equal(r.time,reading.time);assert.equal(describe(0),'晴');output.replaceChildren('chart');return true;}};
 const h=mount({charts});h.connect();h.reply({state:'ok',reading});h.click();h.reply({state:'error'});assert.equal(calls,1);assert.deepEqual(h.output.children,['chart']);
});

test('forecast-zone summary uses current slot, groups precipitation across midnight, and includes wind threshold equality',()=>{
  const now=Date.parse('2026-11-25T14:42Z'); // 22:42 in Shanghai, irrespective of host TZ.
  const r={...reading,code:0,wind:10.79,hourly:reading.hourly.map((v,i)=>({...v,code:[0,61,61,71,68,0][i]??0,wind:i===2?10.8:0}))};
  let selected;const h=mount({now,charts:{mount(o,r,d,s){selected=s;return true;}}}); h.connect();h.reply({state:'ok',reading:r});
  assert.equal(selected,'2026-11-25T22:00');const s=h.summary.textContent;
  for(const term of ['当前时段预报 22:00（设备本地时间；Asia/Shanghai）','预计有雨 22:00–11-26 00:00','预计有雪 11-26 00:00–11-26 01:00','预计雨雪混合 11-26 01:00–11-26 02:00','强风时段 23:00–11-26 00:00','≥ 10.8 m/s（非官方预警）']) assert.ok(s.includes(term),s);
});
test('historical observation does not masquerade as now; unknown weather and gaps do not imply dry or calm',()=>{
  const now=Date.parse('2026-11-26T13:22Z'); // 21:22 in Shanghai: final row only
  const h=mount({now});h.connect();h.reply({state:'ok',reading:{...reading,hourly:reading.hourly.map(r=>({...r,code:95,wind:0}))}});
  assert.match(h.summary.textContent,/21:00.*雷暴/);assert.match(h.summary.textContent,/部分时段降水类型未知/);assert.match(h.summary.textContent,/部分时段风速未知/);assert.doesNotMatch(h.summary.textContent,/未预报雨雪|未达强风阈值/);
  const late=mount({now:now+3600_000});late.connect();late.reply({state:'ok',reading});assert.match(late.summary.textContent,/当前时段无数据.*无可用的逐小时预报/);
  const unknown=mount({now});unknown.connect();unknown.reply({state:'ok',reading:{...reading,timezone:'not/a/zone'}});assert.match(unknown.info.textContent,/时区与查询不匹配/);
});
test('public forecast shows current wind, first hourly wind and daily maximum in m/s',()=>{
  const h=mount();h.connect();h.reply({state:'ok',reading});
  assert.match(h.info.textContent,/风速 3\.32 m\/s/);
  const [hours,days]=h.output.children;
  assert.equal(hours.tag,'hourly');assert.equal(days.tag,'daily');assert.equal(h.chartReading.hourly[0].wind,reading.hourly[0].wind);assert.equal(h.chartReading.daily[0].windMax,reading.daily[0].windMax);
});
test('coordinate-verified temperature-only cache survives offline without fabricated wind; refresh upgrades it',()=>{
  const legacy=JSON.parse(JSON.stringify(reading,(key,value)=>['wind','windMax','windUnit'].includes(key)?undefined:value));
  const storage=new Map([['xingke.weather.forecasts.v1',JSON.stringify([{id:JSON.stringify(['哈尔滨',45.75,126.65]),at:12345,reading:legacy}])]]);
  const h=mount({storage});h.connect();h.reply({state:'error'});assert.match(h.info.textContent,/风速暂无数据/);assert.equal(h.output.children.length,2);
  h.click();h.reply({state:'ok',reading:{...reading,windUnit:'km/h'}});assert.match(h.info.textContent,/更新失败/);assert.match(h.info.textContent,/风速暂无数据/);
  h.click();h.reply({state:'ok',reading:{...reading,wind:0}});assert.match(h.info.textContent,/风速 0 m\/s/);
});
test('mismatched response coordinates and zone never become selected-place weather',()=>{
 for(const patch of [{requestLon:139.69},{gridLat:35.7,gridLon:139.69},{timezone:'Asia/Tokyo'}]){
 const h=mount();h.connect();h.reply({state:'ok',reading:{...reading,...patch}});assert.equal(h.output.children.length,0);}
});
test('model current and same-hour forecast keep different values',()=>{
 const h=mount({now:Date.parse('2026-11-25T14:42Z')});h.connect();h.reply({state:'ok',reading:{...reading,temp:17,hourly:reading.hourly.map(r=>({...r,temp:-7}))}});
 assert.match(h.summary.textContent,/-7 ℃/);assert.match(h.info.textContent,/模型当前值.*17 ℃/);
});

test('scene events distinguish forecast preview from current; location edit clears preview and current',()=>{
 const h=mount({now:Date.parse('2026-11-25T14:42Z')});h.connect();h.reply({state:'ok',reading:{...reading,code:71}});
 assert.equal(h.events.at(-1).type,'xk:weather-current');assert.equal(h.events.at(-1).detail.code,71);
 h.preview(reading.hourly[1]);assert.equal(h.events.at(-1).type,'xk:weather-preview');assert.equal(h.events.at(-1).detail.time,reading.hourly[1].time);
 h.change('custom');assert.equal(h.events.at(-2).type,'xk:weather-preview-end');assert.equal(h.events.at(-1).detail,null);
 assert.equal(h.name.value,'');assert.equal(h.lat.value,'');h.name.value='北京';h.lat.value='45.75';h.lon.value='126.65';h.click();assert.equal(h.sent.length,1);assert.match(h.info.textContent,/名称与预设坐标不一致/);
});
test('old coordinate-less cache cannot be relabeled as a verified forecast',()=>{
 const r={...reading};delete r.requestLat;delete r.gridLon;
 const storage=new Map([['xingke.weather.forecasts.v1',JSON.stringify([{id:JSON.stringify(['哈尔滨',45.75,126.65]),at:12345,reading:r}])]]);
 const h=mount({storage});assert.equal(h.output.children.length,0);assert.match(h.info.textContent,/默认预设：哈尔滨.*未使用设备定位/);
});
