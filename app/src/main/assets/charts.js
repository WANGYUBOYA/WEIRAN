(() => {
  'use strict';
  const el = (tag, text, className) => {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (className) n.className = className;
    return n;
  };
  const step = 76, height = 96;
  const data = (node, key, value) => {
    node.setAttribute(`data-${key.replace(/[A-Z]/g, m => '-'+m.toLowerCase())}`, value);
    if (node.dataset) node.dataset[key] = value;
  };
  function plot(rows, keys, wind) {
    const svg = (tag, attrs) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
      return node;
    };
    const values = rows.flatMap(row => keys.map(key => row[key]));
    const min = Math.min(...values), max = Math.max(...values), width = step * rows.length;
    const y = v => max === min ? height/2 : 12 + (max-v)/(max-min)*(height-24);
    const graph = svg('svg', {viewBox:`0 0 ${width} ${height}`, 'aria-hidden':'true', focusable:'false', class:wind?'wx-linechart wx-windchart':'wx-linechart'});
    keys.forEach(key => {
      const points = rows.map((r,i) => [(i+0.5)*step, y(r[key])]);
      const series = svg('g', {class:`wx-series wx-${key}`});
      series.append(svg('polyline',{points:points.map(p=>p.join(',')).join(' ')}));
      if(!wind) points.forEach(([cx,cy]) => series.append(svg('circle',{cx,cy,r:3.5})));
      graph.append(series);
    });
    return graph;
  }
  function localInstant(wall,zone){
    const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(wall);if(!m)throw Error('invalid wall time');
    const utc=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]);
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    let instant=utc;for(let i=0;i<2;i++){const p=Object.fromEntries(fmt.formatToParts(instant).map(v=>[v.type,v.value]));instant=utc-(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)-instant);}return instant;
  }
  const iconOf = code => code===0 ? '☀️' : code===1 ? '🌤️' : code===2 ? '⛅' : code===3 ? '☁️' :
    [45,48].includes(code) ? '🌫️' : [51,53,55,56,57].includes(code) ? '🌦️' :
    [61,63,65,66,67,80,81,82].includes(code) ? '🌧️' : [71,73,75,77,85,86].includes(code) ? '🌨️' :
    [95,96,99].includes(code) ? '⛈️' : '🌡️';
  const markers=r=>{
    const tags=[];
    if([51,53,55,56,57,61,63,65,66,67,80,81,82].includes(r.code))tags.push('雨');
    if([71,73,75,77,85,86].includes(r.code))tags.push('雪');
    if([95,96,99].includes(r.code))tags.push('雷暴');
    const wind=Number.isFinite(r.wind)?r.wind:r.windMax;
    if(Number.isFinite(wind)&&wind>=10.8)tags.push('强风');
    return tags;
  };
  function section(rows, daily, timezone, describe, windUnit, slot, preview) {
    const target=daily?slot.slice(0,10):slot.slice(0,13)+':00';
    const localTarget=slot && !daily?localInstant(slot,timezone):NaN;
    let initial=daily?rows.findIndex(r=>r.time>=target):Number.isFinite(localTarget)?rows.findIndex(r=>localInstant(r.time,timezone)>=localTarget):rows.findIndex(r=>r.time>=target);
    if(initial<0) initial=rows.length-1;
    const title = daily ? '未来 7 天' : '历史 1 小时 + 未来 24 小时';
    const group = el('section', null, 'wx-chart');
    data(group, 'forecast', daily ? 'daily' : 'hourly');
    const windKey=daily?'windMax':'wind', windLabel=daily?'最高风速':'风速';
    const showWind=windUnit==='m/s' && rows.every(r=>Number.isFinite(r[windKey]) && r[windKey]>=0);
    const formatTime=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);if(!m)return value.replace('T',' ');try{const instant=localInstant(value,timezone),p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(v=>[v.type,v.value]));return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;}catch(_){return value.replace('T',' ');}};
    const labels = rows.map(r => `${formatTime(r.time)} · ${iconOf(r.code)} ${describe(r.code)}${markers(r).length?` · ${markers(r).join('、')}`:''} · ${daily ? `最高 ${r.max}℃ / 最低 ${r.min}℃` : `${r.temp}℃`} · ${windLabel}${showWind?` ${r[windKey]} m/s`:'暂无数据'}`);
    data(group, 'forecast', daily ? 'daily' : 'hourly');
    group.append(el('h4', title), el('p', `${timezone} 当地时间 · 气温（°C）`, 'wx-meta'));
    const legend = daily ? '实线：最高温　虚线：最低温' : '实线：逐小时气温';
    group.append(el('p', `${legend}${showWind?`；下图：${windLabel}（m/s，独立刻度）`:``} · 横向滑动，点选查看`, 'wx-meta'));
    const scroll = el('div', null, 'wx-scroll'), track = el('div', null, 'wx-track');
    track.style.width = `${step * rows.length}px`;
    const graph = plot(rows, daily ? ['max','min'] : ['temp']);
    const graphs=[graph];
    if (showWind) graphs.push(plot(rows,[windKey],true));
    track.append(...graphs);
    const axis = el('div', null, 'wx-axis'), detail = el('p', null, 'wx-detail');
    const state = el('span', daily ? '日期预报' : (initial===0?'历史时段':'当前时段'), 'wx-state');
    const detailText = el('span', labels[initial], 'wx-detail-text');
    detail.append(state, detailText);
    detail.setAttribute('role','status');detail.setAttribute('aria-atomic','true');
    const buttons = rows.map((r,i) => {
      const button = el('button', null, 'wx-point'); button.type = 'button';
      button.setAttribute('aria-label', labels[i]);button.setAttribute('aria-pressed',i===initial);
      if (!daily && i===initial && i>0) data(button, 'current', 'true');
      if (!daily && i===0) data(button, 'historical', 'true');
      const tags=markers(r);
      button.append(el('span',iconOf(r.code),'wx-icon'),el('span',daily ? formatTime(r.time).slice(0,10) : formatTime(r.time).slice(-5),'wx-tick'),
        el('span',daily ? `高 ${r.max}℃` : `${r.temp}℃`,'wx-value'));
      if (tags.length) {
        const flag=el('span',tags.join('、'),'wx-marker');
        flag.setAttribute('aria-hidden','true');button.append(flag);
      }
      if (daily) button.append(el('span',`低 ${r.min}℃`,'wx-value'));
      if (showWind) button.append(el('span',`${r[windKey]} m/s`,'wx-value'));
      button.addEventListener('click',()=>select(i));
      return button;
    });
    function select(i) {
      buttons.forEach((b,j)=>{
        b.setAttribute('aria-pressed',j===i);
        if (!daily) data(b, 'selected', j===i ? 'true' : 'false');
      });
      detail.classList.remove('wx-detail-changing');
      void detail.offsetWidth;
      state.textContent = daily ? '日期预报' : (i===0 ? '历史时段' : (i===initial ? '当前时段' : '逐时预览'));
      detailText.textContent = labels[i];
      detail.classList.add('wx-detail-changing');
      if(!daily){ if(i===initial){ try{ if(typeof window!=='undefined'&&typeof Event==='function') window.dispatchEvent(new Event('xk:weather-preview-end')); }catch(_){ } } else preview?.(rows[i]); }
    }
    graphs.forEach(graph=>graph.addEventListener('click', event => {
      const rect = graph.getBoundingClientRect();
      if (!rect.width) return;
      const column = Math.floor((event.clientX - rect.left) * rows.length / rect.width);
      select(Math.max(0,Math.min(rows.length-1,column)));
    }));
    axis.append(...buttons);track.append(axis);scroll.append(track);group.append(scroll,detail);
    return {group,position(){scroll.scrollLeft=Math.max(0,(initial+0.5)*step-(scroll.clientWidth||step)/2);}};
  }
  function mount(output, reading, describe, slot="", preview) {
    try {
      const {hourly, daily, timezone} = reading;
      if (typeof timezone !== 'string' || !timezone || typeof describe !== 'function' ||
          !Array.isArray(hourly) || hourly.length !== 25 || !hourly.every(r => r && Number.isFinite(r.temp) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.time) && Number.isInteger(r.code)) ||
          !Array.isArray(daily) || daily.length !== 7 || !daily.every(r => r && Number.isFinite(r.min) && Number.isFinite(r.max) && r.min <= r.max && /^\d{4}-\d\d-\d\d$/.test(r.time) && Number.isInteger(r.code))) return false;
      const panels=[section(hourly,false,timezone,describe,reading.windUnit,slot,preview),section(daily,true,timezone,describe,reading.windUnit,slot)];
      output.replaceChildren(...panels.map(p=>p.group)); panels.forEach(p=>p.position());
      return true;
    } catch (_) { return false; }
  }
  window.WeatherCharts = Object.freeze({mount});
})();
