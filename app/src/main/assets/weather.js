(() => {
  'use strict';
  const page = 'https://appassets.androidplatform.net/assets/index.html';
  const key = 'xingke.weather.city.v1';
  const cities = [['哈尔滨',45.75,126.65],['北京',39.90,116.40],['上海',31.23,121.47],['广州',23.13,113.26],['成都',30.57,104.07],['东京',35.68,139.69],['伦敦',51.51,-0.13]];
  const labels = {0:'晴',1:'大部晴朗',2:'局部多云',3:'阴',45:'雾',48:'雾凇',51:'小毛毛雨',53:'毛毛雨',55:'强毛毛雨',56:'冻毛毛雨',57:'强冻毛毛雨',61:'小雨',63:'中雨',65:'大雨',66:'冻雨',67:'强冻雨',71:'小雪',73:'中雪',75:'大雪',77:'雪粒',80:'小阵雨',81:'阵雨',82:'强阵雨',85:'阵雪',86:'强阵雪',95:'雷暴',96:'雷暴伴冰雹',99:'强雷暴伴冰雹'};
  const presetFor=c=>cities.findIndex(([n,x,y])=>n===c.name && x===c.lat && y===c.lon);
  const expectedZone=c=>{ const i=cities.findIndex(([,x,y])=>x===c.lat && y===c.lon); return i<0?null:i===5?'Asia/Tokyo':i===6?'Europe/London':'Asia/Shanghai'; };
  const zoneId=z=>new Intl.DateTimeFormat('en',{timeZone:z}).resolvedOptions().timeZone;
  function matchesPlace(r,c) {
    if(r.requestLat!==c.lat || r.requestLon!==c.lon || !finite(r.gridLat,90) || !finite(r.gridLon,180)) return false;
    // Model grid points need not equal the query; allow 50 km, including across the date line.
    const rad=Math.PI/180, sq=x=>Math.sin(x/2)**2;
    const a=sq((r.gridLat-c.lat)*rad)+Math.cos(c.lat*rad)*Math.cos(r.gridLat*rad)*sq((r.gridLon-c.lon)*rad);
    if(a>sq(50/6371)) return false;
    try { const z=zoneId(r.timezone), expected=expectedZone(c);return !expected || z===zoneId(expected); } catch (_) { return false; }
  }
  const cacheKey = 'xingke.weather.forecasts.v1', ttl = 15 * 60_000;
  const idle = '选择城市后点击查询。只发送所选坐标，不使用设备定位。';
  const describe = code => labels[code] || '天气代码 ' + code;
  const el = (tag,text) => { const n=document.createElement(tag); if (text != null) n.textContent=text; return n; };
  const finite = (n,max) => Number.isFinite(n) && Math.abs(n)<=max;
  function validCity(c) { return c && typeof c.name==='string' && c.name.trim() && c.name.length<=40 && finite(c.lat,90) && finite(c.lon,180); }
  function saved() {
    try { const c=JSON.parse(window.localStorage.getItem(key)); if(validCity(c) && !cities.some(([n,x,y])=>n===c.name && (x!==c.lat || y!==c.lon))) return {...c,source:c.source==='custom'||presetFor(c)<0?'custom':c.source==='default'?'default':'preset'}; } catch (_) { /* storage optional */ }
    return {name:cities[0][0],lat:cities[0][1],lon:cities[0][2],source:'default'};
  }
  const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/, day=/^\d{4}-\d\d-\d\d$/;
  const temp=n=>Number.isFinite(n) && n>=-100 && n<=70;
  const code=n=>Number.isInteger(n) && n>=0 && n<=99;
  const hour=r=>r && stamp.test(r.time) && temp(r.temp) && code(r.code);
  const validReading=r=>hour(r) && typeof r.timezone==='string' && r.timezone.length>0 && r.timezone.length<=80 &&
    Array.isArray(r.hourly) && r.hourly.length===25 && r.hourly.every(hour) &&
    Array.isArray(r.daily) && r.daily.length===7 && r.daily.every(d=>d && day.test(d.time) && temp(d.min) && temp(d.max) && d.min<=d.max && code(d.code));
  const wind=n=>Number.isFinite(n) && n>=0 && n<=150;
  const hasWind=r=>r.windUnit==='m/s' && wind(r.wind) && r.hourly.every(h=>wind(h.wind)) && r.daily.every(d=>wind(d.windMax));
  // Only complete pre-wind entries qualify for legacy display; never fold corrupt values into zero.
  const legacy=r=>r.windUnit===undefined && r.wind===undefined && r.hourly.every(h=>h.wind===undefined) && r.daily.every(d=>d.windMax===undefined);
  const windText=(label,n)=>label+(wind(n)?` ${n} m/s`:'暂无数据');
  const cityId=c=>JSON.stringify([c.name,c.lat,c.lon]);
  let cache=[];
  try {
    const entries=JSON.parse(window.localStorage.getItem(cacheKey));
    if(Array.isArray(entries)) cache=entries.slice(0,16).filter(e=>e && typeof e.id==='string' && Number.isSafeInteger(e.at) && e.at>0 && Number.isFinite(new Date(e.at).getTime()) && validReading(e.reading) && (hasWind(e.reading) || legacy(e.reading)));
  } catch (_) { /* Invalid or unavailable storage is a cache miss. */ }
  let city=saved(), port, ui, timer, serial=0, pending=0, message='', draft=false, summaryButton;
  function cached() { return cache.find(e=>e.id===cityId(city) && matchesPlace(e.reading,city)); }
  function remember(reading) {
    const id=cityId(city);
    cache=[{id,at:Date.now(),reading},...cache.filter(e=>e.id!==id)].slice(0,16);
    try {window.localStorage.setItem(cacheKey,JSON.stringify(cache));} catch (_) { /* Retain this session's data. */ }
  }
  const strongWind=10.8, hourMs=3600_000;
  const severeCode=c=>[95,96,99].includes(c);
  const marked=r=>{
    const rain=[51,53,55,56,57,61,63,65,66,67,80,81,82].includes(r.code);
    const snow=[71,73,75,77,85,86].includes(r.code);
    const storm=severeCode(r.code), windSpeed=Number.isFinite(r.wind)?r.wind:r.windMax;
    return [rain?'雨':null,snow?'雪':null,storm?'雷暴':null,Number.isFinite(windSpeed)&&windSpeed>=strongWind?'强风':null].filter(Boolean).join('、');
  };
  // Format real instants in the forecast zone. Never parse a provider wall time in the device zone.
  function providerInstant(wall, zone) {
    const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(wall);
    if(!m) return NaN;
    const utc=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
    try {
      const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
      let instant=utc;
      for(let i=0;i<2;i++){
        const p=Object.fromEntries(fmt.formatToParts(instant).map(v=>[v.type,v.value]));
        instant=utc-(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)-instant);
      }
      return instant;
    } catch (_) { return NaN; }
  }
  const displayTime=(wall,zone)=>{const instant=providerInstant(wall,zone);return Number.isFinite(instant)?new Date(instant).toLocaleString(undefined,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):wall.replace('T',' ');};
  const displayClock=(wall,zone)=>{const instant=providerInstant(wall,zone);if(!Number.isFinite(instant))return wall.slice(-5);const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(v=>[v.type,v.value]));const today=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}).formatToParts(Date.now()).map(v=>[v.type,v.value]));return `${p.year}-${p.month}-${p.day}`===`${today.year}-${today.month}-${today.day}`?`${p.hour}:${p.minute}`:`${p.month}-${p.day} ${p.hour}:${p.minute}`;};
  function slotTimes(zone, now) {
    try {
      const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
      const stampAt=t=>{const p=Object.fromEntries(fmt.formatToParts(t).map(v=>[v.type,v.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;};
      const start=now-Number(stampAt(now).slice(-2))*60_000;
      return Array.from({length:7},(_,i)=>stampAt(start+i*hourMs));
    } catch (_) { return []; }
  }
  function precip(c) {
    if([0,1,2,3,45,48].includes(c)) return 'dry';
    if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(c)) return '预计有雨';
    if([71,73,75,77,85,86].includes(c)) return '预计有雪';
    if([68,69,83,84].includes(c)) return '预计雨雪混合';
    return null;
  }
  function forecastSummary(r,times) {
    if(!times.length) return '预报时区不可用';
    const rows=times.slice(0,6).map(t=>{
      const matches=r.hourly.filter(h=>h.time===t);
      if(matches.length>1 || times.indexOf(t)!==times.lastIndexOf(t)) return null;
      return matches[0] || null;
    });
    const now=rows[0], clock=t=>displayClock(t,r.timezone);
    const lines=[`当前时段预报 ${displayClock(times[0],r.timezone)}（设备本地时间；${r.timezone}）：${now?`${describe(now.code)} · ${now.temp} ℃ · ${windText('风速',now.wind)}`:'当前时段无数据'}`];
    if(!rows.some(Boolean)) return lines.concat('无可用的逐小时预报').join('｜');
    lines.push('含当前时段的未来 6 小时');
    function windows(values) {
      for(let i=0;i<values.length;){const begin=i,label=values[i++];while(i<values.length && values[i]===label)i++;
        if(label && label!=='dry')lines.push(`${label} ${clock(times[begin])}–${clock(times[i]||times.at(-1))}`);
      }
    }
    const kinds=rows.map(row=>precip(row?.code)); windows(kinds);
    if(kinds.every(k=>k==='dry')) lines.push('未预报雨雪');
    if(kinds.includes(null)) lines.push('部分时段降水类型未知');
    const winds=rows.map(row=>wind(row?.wind)?row.wind:null);
    windows(winds.map(n=>n!==null && n>=strongWind?'强风时段':null));
    if(winds.includes(null)) lines.push('部分时段风速未知');
    else if(winds.every(n=>n<strongWind)) lines.push('未达强风阈值');
    lines.push(`强风参考阈值 ≥ ${strongWind} m/s（非官方预警）`);
    return lines.join('｜');
  }
  let previousScene;
  const emit=(type,detail)=>window.dispatchEvent?.(new CustomEvent('xk:weather-'+type,{detail}));
  const isDay=reading=>{try{return Number(new Intl.DateTimeFormat('en',{timeZone:reading.timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date()).replace(/\D/g,''))>=6 && Number(new Intl.DateTimeFormat('en',{timeZone:reading.timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date()).replace(/\D/g,''))<19;}catch(_){return undefined;}};
  const weatherIcon = code => code===0 ? '☀️' : code===1 ? '🌤️' : code===2 ? '⛅' : code===3 ? '☁️' :
    [45,48].includes(code) ? '🌫️' : [51,53,55,56,57].includes(code) ? '🌦️' :
    [61,63,65,66,67,80,81,82].includes(code) ? '🌧️' : [71,73,75,77,85,86].includes(code) ? '🌨️' :
    [95,96,99].includes(code) ? '⛈️' : '';
  function render() {
    const entry=!draft && cached(), reading=entry?.reading;
    const now=Date.now(), times=reading?slotTimes(reading.timezone,now):[];
    const expired=entry && (now-entry.at>=ttl || now<entry.at);
    const active=reading && !expired && times[0]?.slice(0,13)===reading.time.slice(0,13);
    const scene=active?{time:reading.time,code:reading.code,isDay:isDay(reading),timezone:reading.timezone,lat:city.lat,lon:city.lon}:null;
    const sceneKey=JSON.stringify(scene);
    if(previousScene!==sceneKey){previousScene=sceneKey;emit('current',scene);}
    if(summaryButton) { const t=window.Locale?.t||((s)=>s), current=reading?.hourly.find(h=>h.time===times[0]), fallback=reading?.hourly.find(h=>h.time===reading.time.slice(0,13)+':00'); summaryButton.textContent=reading ? `${t(city.name)} · ${current?.temp ?? fallback?.temp ?? reading.temp} ℃ · ${weatherIcon(current?.code ?? fallback?.code ?? reading.code)} ${t(describe(current?.code ?? fallback?.code ?? reading.code))}` : `${t(city.name)} · ${t('暂无天气数据')}`; }
    if(!ui) return;
    const place=`${city.source==='default'?'默认预设':city.source==='custom'?'自定义标签（非地名核验）':'所选预设'}：${city.name}｜查询坐标 ${city.lat}, ${city.lon}｜未使用设备定位`;
    const cacheNote=expired?'缓存已过期｜':message || !port?'以下为缓存预报｜':'';
    ui.summary.textContent=reading ? `${cacheNote}${city.name}｜${forecastSummary(reading,times)}` : '';
    ui.summary.hidden=!reading;
    const detail=reading ? `模型网格 ${reading.gridLat}, ${reading.gridLon}｜模型当前值：${reading.temp} ℃ · ${describe(reading.code)} · ${windText('风速',reading.wind)}｜${reading.time.replace('T',' ')}（${reading.timezone} 当地时间）｜上次成功更新：${new Date(entry.at).toLocaleString('zh-CN',{hour12:false})}（设备时间）` : draft ? '' : `${city.name}暂无天气数据。`;
    ui.info.textContent=[draft?'':place,message,detail].filter(Boolean).join(' '); ui.button.disabled=!!pending;
    ui.button.textContent=pending?'查询中…':'查询天气';
    for(const n of ui.inputs) n.disabled=!!pending;
    if(ui.drawn===reading) return;
    ui.drawn=reading; ui.output.replaceChildren(); if(!reading) return;
    const preview=r=>emit('preview',{time:r.time,code:r.code,isDay:isDay(reading),timezone:reading.timezone,lat:city.lat,lon:city.lon});
    if(window.WeatherCharts?.mount(ui.output,reading,describe,times[0],preview)) return;
    ui.output.textContent='天气图表暂不可用。';
    return;
    for(const [title,rows] of [['逐小时预报',reading.hourly],['7 天预报',reading.daily]]) {
      const group=el('details'), list=el('ul');
      for(const r of rows) {
         const item=el('li'),marker=marked(r),label=`${displayTime(r.time,reading.timezone)} · ${describe(r.code)}${marker?' · '+marker:''} · ${r.temp==null?r.min+' 至 '+r.max:r.temp} ℃ · ${r.temp==null?windText('最高风速',r.windMax):windText('风速',r.wind)}`;
         if(r.temp!=null){const b=el('button',label);b.type='button';b.addEventListener('click',()=>preview(r));item.append(b);}
         else item.textContent=label;
         list.append(item);
       }
      group.append(el('summary',title), list); ui.output.append(group);
    }
  }
  // Re-evaluate cache age and the local forecast slot while Today remains open;
  // do not issue a request or reset the user's chart selection on a clock tick.
  window.setInterval?.(()=>{if(!document.hidden) render();},60_000);
  function finish(text) { clearTimeout(timer); pending=0; message=text; render(); }
  function refresh() {
    if(pending) return;
    if(!port) return finish('天气服务未连接，请在未然 Android 应用中重试。');
    const id=pending=++serial;
    message=`正在查询${city.name}天气…`; render();
    timer=setTimeout(()=>{if(pending===id) finish('查询超时，请稍后重试。');},15000);
    try { port.postMessage(JSON.stringify({type:'forecast',id,lat:city.lat,lon:city.lon})); }
    catch (_) { finish('天气服务已断开，请重新打开页面。'); }
  }
  // The bridge is delivered on page load, even if Today is never mounted.
  let wasHidden=!!document.hidden;
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) { wasHidden=true; return; }
    if(wasHidden && port && !draft) refresh();
    wasHidden=false;
  });
  window.addEventListener('message',e=>{
    if(window.location.href!==page || e.source || e.data!=='xingke.weather.v1' || e.ports?.length!==1) return;
    if(port===e.ports[0]) return;
    if(port) { port.close(); clearTimeout(timer); pending=0; }
    const channel=port=e.ports[0];
    port.onmessage=event=>{
      if(channel!==port || !pending) return;
      try {
        const {id,state,reading}=JSON.parse(event.data);
        if(id!==pending) return;
        if(state==='busy') return finish('已有查询正在进行，请稍后重试。');
        if(state!=='ok' || !validReading(reading) || !hasWind(reading)) throw Error();
        if(!matchesPlace(reading,city)) return finish('地点或时区与查询不匹配，已忽略响应。');
        remember(reading); finish('');
      } catch (_) { finish('天气更新失败，请检查网络后重试。'); }
    };
    if(!document.hidden) refresh();
  });
  window.Weather=Object.freeze({ mountHome(button) { summaryButton=button; render(); }, mount(element) {
    if(draft) { draft=false; message=''; }
    const section=el('section'); section.className='card weather';
    const select=el('select'); cities.forEach(([name],i)=>{const o=el('option',name);o.value=String(i);select.append(o);});
    const custom=el('option','自定义名称与坐标'); custom.value='custom'; select.append(custom);
    const selected=cities.findIndex(([n,x,y])=>n===city.name && x===city.lat && y===city.lon); select.value=city.source==='custom'||selected<0?'custom':String(selected);
    const field=(label,input)=>{const l=el('label',label+' ');l.append(input);return l;};
    const coords=el('fieldset'), name=el('input'), lat=el('input'), lon=el('input'); name.maxLength=40; name.value=city.name;
    for(const [n,limit,value] of [[lat,90,city.lat],[lon,180,city.lon]]) {n.type='number';n.step='any';n.min=String(-limit);n.max=String(limit);n.value=String(value);}
    coords.append(el('legend','自定义城市'),field('地点名称',name),field('纬度（−90 至 90）',lat),field('经度（−180 至 180）',lon)); coords.hidden=select.value!=='custom';
    const info=el('p'),button=el('button'),output=el('div'); info.setAttribute('aria-live','polite'); button.type='button';
    select.addEventListener('change',()=>{coords.hidden=select.value!=='custom'; if(!coords.hidden && city.source!=='custom'){name.value='';lat.value='';lon.value='';} draft=true;emit('preview-end',null);finish(idle);});
    for(const input of [name,lat,lon]) input.addEventListener('input',()=>{draft=true;emit('preview-end',null);finish(idle);});
    button.addEventListener('click',e=>{
      if(!e.isTrusted || pending) return;
      let c;
      if(select.value==='custom') c={name:name.value.trim(),lat:lat.value.trim()?Number(lat.value):NaN,lon:lon.value.trim()?Number(lon.value):NaN};
      else {const [name,lat,lon]=cities[Number(select.value)]; c={name,lat,lon};}
      if(!validCity(c)) return finish('请填写地点名称、有效纬度（−90 至 90）及经度（−180 至 180）。');
      if(cities.some(([n,x,y])=>n===c.name && (x!==c.lat || y!==c.lon))) return finish('名称与预设坐标不一致，请修改标签或选用预设地点。');
      c.source=select.value==='custom'?'custom':'preset'; city=c; try {window.localStorage.setItem(key,JSON.stringify(c));} catch (_) { /* optional */ }
      draft=false; refresh();
    });
    const summary=el('p'); summary.setAttribute('aria-live','polite');
    ui={button,output,info,summary,inputs:[select,name,lat,lon]};
    section.append(el('h3','城市天气'),summary,field('预报地点',select),coords,info,button,output);
    element.replaceChildren(section); render();
  }});
})();
