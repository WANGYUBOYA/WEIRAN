// apply() restores the local scene; mount(box) adds one reusable control panel.
window.Effects = (() => {
  const key = 'effects.v1';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const prefs = {mode:'off', density:2, speed:2, wind:1};
  const modes = ['off','weather','petals','ginkgo','snow','rain','bubbles','confetti','seeds'];
  const cloudModes = ['cloud','fog'];
  const words = {
    weather:['跟随天气','Follow weather','По погоде'], petals:['轻花瓣','Light petals','Лёгкие лепестки'], ginkgo:['银杏叶','Ginkgo leaves','Листья гинкго'],
    rain:['雨丝','Rain','Дождь'], bubbles:['泡泡','Bubbles','Пузырьки'], confetti:['纸屑','Confetti','Конфетти'], leaves:['银杏叶','Ginkgo leaves','Листья гинкго'], seeds:['蒲公英','Dandelion seeds','Семена одуванчика'],
    sunny:['晴空','Sunshine','Солнце'], night:['晴夜','Clear night','Ясная ночь'],
    snow:['飘雪','Snow','Снег'], cloud:['云层','Clouds','Облака'], fog:['薄雾','Mist','Туман'],
    storm:['雷雨','Thunderstorm','Гроза'], wait:['等待有效天气','Waiting for weather','Ожидание погоды'],
    preview:['逐时预览','Hourly preview','Почасовой просмотр'], exit:['退出预览','Exit preview','Закрыть просмотр'],
    saver:['已暂停：省电模式','Paused: power saving','Пауза: энергосбережение']
  };
  const word = k => words[k][({en:1,ru:2})[document.documentElement.lang] || 0];
  function weatherScene(d) {
    if (!d || !Number.isInteger(d.code)) return null;
    const c=d.code, time=typeof d.time==='string' ? d.time.slice(0,16).replace('T',' ') : '';
    const hour=Number(time.slice(11,13));
    const day=d.isDay ?? (!time || hour>=6 && hour<18);
    const mode=c===0||c===1 ? (day?'sunny':'night') : [2,3].includes(c)?'cloud':
      [45,48].includes(c)?'fog':[71,73,75,77,85,86].includes(c)?'snow':
      [95,96,99].includes(c)?'storm':[51,53,55,56,57,61,63,65,66,67,80,81,82].includes(c)?'rain':null;
    return mode ? {mode,time,code:c} : null;
  }
  const scenes = {
    orchard:{mode:'petals',density:3,speed:2,wind:1},
    flurry:{mode:'snow',density:4,speed:2,wind:-1},
    hush:{mode:'snow',density:1,speed:1,wind:0},
    ginkgo:{mode:'ginkgo',density:3,speed:2,wind:1},
    ribbon:{mode:'rain',density:2,speed:2,wind:-1},
    bubbles:{mode:'bubbles',density:2,speed:1,wind:0},
    confetti:{mode:'confetti',density:3,speed:2,wind:0}
  };
  try {
    const saved = JSON.parse(localStorage.getItem(key)) || {};
    if (saved.mode === 'leaves') prefs.mode = 'ginkgo';
    else if (modes.includes(saved.mode)) prefs.mode = saved.mode;
    for (const k of ['density','speed']) if ([1,2,3,4,5].includes(saved[k])) prefs[k] = saved[k];
    if ([-2,-1,0,1,2].includes(saved.wind)) prefs.wind = saved.wind;
  } catch (_) { /* Storage is optional. */ }
  let layer, panel, battery, badge, current, preview, started = false;
  let weatherScreen = false;
  let screenSeen = false; // The screen event only exists in the app shell; keep the WebView smoke page working until it fires.
  let powerSave = window.xkPowerSave === true;
  let sceneTimer = 0, enterTimer = 0, previewTimer = 0;
  const endPreview = () => window.dispatchEvent(new Event('xk:weather-preview-end'));
  // Weather belongs to the weather screen: before the shell reports a screen the
  // scene is allowed (standalone preview), afterwards the latest screen decides.
  const weatherAllowed = () => !screenSeen || weatherScreen;
  const between = (a, b) => a + Math.random() * (b - a);

  // One rain table per WMO band: a drizzle must not look like a downpour.
  const rainTiers = {
    light:    {len:9,  width:1,   fall:1.20, density:1},
    moderate: {len:14, width:1.3, fall:1.00, density:1.4},
    heavy:    {len:20, width:1.6, fall:0.80, density:1.9},
    storm:    {len:27, width:1.9, fall:0.62, density:2.4}
  };
  function rainTier(code) {
    if (code == null) return 'moderate';
    if ([95,96,99].includes(code)) return 'storm';
    if ([65,81,82].includes(code)) return 'heavy';
    if ([63,66,67,80].includes(code)) return 'moderate';
    return 'light'; // 51/53/55/56/57 drizzle, 61 slight rain
  }
  const snowHeavy = code => code != null && [73,75,85,86].includes(code);

  // Each band owns a disjoint size/opacity/speed window, so the deck reads as
  // depth (far, slow, faint, blurry) instead of five identical ellipses.
  const cloudBands = [
    {y:[-6,2],   w:[118,164], h:[24,32], blur:[18,28], op:[.15,.23], pace:[250,330], x:[-42,-24], tilt:[-2,1]},
    {y:[6,15],   w:[86,124],  h:[16,22], blur:[12,18], op:[.23,.33], pace:[180,245], x:[-34,-16], tilt:[-1,2]},
    {y:[15,24],  w:[104,150], h:[20,28], blur:[14,22], op:[.17,.25], pace:[215,285], x:[-44,-20], tilt:[-2,1]},
    {y:[27,37],  w:[50,78],   h:[14,19], blur:[4,8],   op:[.46,.60], pace:[120,172], x:[-22,-8],  tilt:[-1,2]},
    {y:[38,48],  w:[64,96],   h:[15,21], blur:[6,10],  op:[.34,.46], pace:[160,220], x:[-30,-12], tilt:[-2,1]},
    {y:[48,60],  w:[58,88],   h:[14,19], blur:[7,12],  op:[.29,.39], pace:[140,205], x:[-26,-10], tilt:[-3,-1]},
    {y:[60,72],  w:[126,176], h:[22,30], blur:[18,26], op:[.13,.21], pace:[240,320], x:[-46,-24], tilt:[-2,1]},
    {y:[-4,8],   w:[150,196], h:[26,36], blur:[22,32], op:[.11,.17], pace:[280,360], x:[-50,-25], tilt:[-2,1]}
  ];
  // Extra low deck revealed only under an overcast sky: thicker, still airy.
  const overcastBands = [
    {y:[30,42], w:[130,180], h:[22,30], blur:[14,22], op:[.26,.36], pace:[170,225], x:[-48,-26], tilt:[-1,1]},
    {y:[48,60], w:[150,210], h:[26,34], blur:[18,26], op:[.24,.34], pace:[200,260], x:[-56,-30], tilt:[-1,1]},
    {y:[66,78], w:[120,170], h:[20,28], blur:[16,24], op:[.18,.28], pace:[230,300], x:[-44,-22], tilt:[-2,1]}
  ];
  function cloudLayer(band, index, deck) {
    const b = document.createElement('b');
    b.dataset.depth = deck ? 'deck' : [0,1,6,7].includes(index) ? 'far' : [3,4,5].includes(index) ? 'near' : 'mid';
    b.dataset.shape = String(index % 3);
    if (deck) b.dataset.deck = '1';
    // Spread inside each window with an index-derived fraction so neighbouring
    // bands never collapse onto the same silhouette.
    const at = (range, i) => range[0] + (range[1] - range[0]) * ((i * .37 + Math.random() * .31) % 1);
    b.style.setProperty('--x', at(band.x, index).toFixed(1) + 'vw');
    b.style.setProperty('--y', at(band.y, index).toFixed(1) + 'vh');
    b.style.setProperty('--w', at(band.w, index).toFixed(1));
    b.style.setProperty('--h', at(band.h, index).toFixed(1));
    b.style.setProperty('--blur', at(band.blur, index).toFixed(1) + 'px');
    b.style.setProperty('--op', at(band.op, index).toFixed(2));
    b.style.setProperty('--pace', at(band.pace, index).toFixed(0) + 's');
    b.style.setProperty('--delay', (-(40 + index * 31 + between(0, 40))).toFixed(0) + 's');
    b.style.setProperty('--tilt', between(band.tilt[0], band.tilt[1]).toFixed(1) + 'deg');
    b.style.setProperty('--stretch', between(.86, 1.14).toFixed(2));
    // A clipped body inside the blurred wrapper gives the cloud a lumpy
    // silhouette; blurring the wrapper softens every lobe at once.
    b.append(document.createElement('s'));
    return b;
  }
  function cloudBank() {
    const bank = document.createElement('div');
    bank.className = 'xk-cloud-bank';
    bank.setAttribute('aria-hidden', 'true');
    cloudBands.forEach((band, i) => bank.append(cloudLayer(band, i, false)));
    overcastBands.forEach((band, i) => bank.append(cloudLayer(band, i, true)));
    return bank;
  }
  function particleCount(mode, throttle) {
    const base = throttle ? Math.max(4, Math.min(10, prefs.density * 2)) : Math.min(24, prefs.density * 4);
    if (mode === 'rain' || mode === 'storm') {
      const tier = rainTiers[layer.dataset.rain] || rainTiers.moderate;
      return Math.max(4, Math.min(36, Math.round(base * tier.density)));
    }
    if (mode === 'snow') return Math.max(4, Math.min(28, Math.round(base * (layer.dataset.snow === 'heavy' ? 1.5 : 1))));
    return base;
  }
  function buildScene(mode) {
    if (!layer) return;
    layer.textContent = '';
    if (cloudModes.includes(mode)) { layer.append(cloudBank()); return; }
    const count = particleCount(mode);
    for (let i = 0; i < count; i++) layer.append(particle(i, mode));
  }
  function renderBadge() {
    if (!preview || !document.body) { badge?.remove(); badge=null; return; }
    if (!badge) {
      badge=document.createElement('aside'); badge.className='xk-fx-preview';
      const text=document.createElement('span'), exit=document.createElement('button');
      text.setAttribute('role','status'); exit.type='button'; exit.onclick=endPreview;
      badge.append(text,exit); document.body.append(badge);
    }
    badge.firstElementChild.textContent=[word('preview'),preview.time,word(preview.mode)].filter(Boolean).join(' · ');
    badge.lastElementChild.textContent=word('exit');
  }
  window.addEventListener('weiran:screen',e=>{screenSeen=true;weatherScreen = e.detail==='weather'; if(!weatherScreen){preview=null;clearTimeout(previewTimer);previewTimer=0;} renderBadge();render();});
  window.addEventListener('xk:weather-current',e=>{current=weatherScene(e.detail);render()});
  window.addEventListener('xk:weather-preview',e=>{
    if(!weatherAllowed()) return;
    preview=weatherScene(e.detail);clearTimeout(previewTimer);
    if(preview)previewTimer=setTimeout(()=>{preview=null;render();window.dispatchEvent(new Event('xk:weather-preview-end'));},60000);
    renderBadge();render();
  });
  window.addEventListener('xk:weather-preview-end',()=>{clearTimeout(previewTimer);previewTimer=0;preview=null;renderBadge();render()});
  window.addEventListener('xk:power-save',e=>{powerSave=e.detail===true;render()});
  const FLAKE = 'M12 2v20M3.5 7l17 10M3.5 17l17-10M12 6l-2.8-2.8M12 6l2.8-2.8M12 18l-2.8 2.8M12 18l2.8 2.8M6.4 9.6L5 6M6.4 9.6l3.4.3M17.6 14.4L19 18M17.6 14.4l-3.4-.3M6.4 14.4L5 18M6.4 14.4l3.4-.3M17.6 9.6L19 6M17.6 9.6l-3.4.3';
  function flake(size) {
    if (typeof document.createElementNS !== 'function') return null;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', FLAKE);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    return svg;
  }
  function particle(index, mode) {
    const p = document.createElement('i');
    const depth = index % 3;
    p.dataset.shape = String(index % 3);
    p.dataset.depth = String(depth);
    p.style.left = (Math.random()*104-2)+'%';
    p.style.setProperty('--alt',(4+Math.random()*90)+'vh');
    p.style.opacity = (0.3 + depth*0.2).toFixed(2);
    p.style.setProperty('--size',(6 + depth*3 + Math.random()*2)+'px');
    p.style.setProperty('--pace',(1.18+depth*.33+Math.random()*.2).toFixed(2));
    p.style.setProperty('--sway',(5+Math.random()*13)*(index%2?-1:1)+'px');
    p.style.setProperty('--turn',(index%2?-1:1)*(55+Math.random()*115)+'deg');
    // Per-flake rotation and soft halo: identical spins make snow look printed.
    p.style.setProperty('--spin',(5 + (index % 5) * 1.7 + Math.random()*3).toFixed(1)+'s');
    p.style.setProperty('--spin-dir',index%2?'reverse':'normal');
    if (mode === 'snow') { const svg = flake(Number.parseFloat(p.style.getPropertyValue('--size')) * 2.2); if (svg) p.appendChild(svg); }
    p.style.setProperty('--glow',(1.5+depth*2+Math.random()*1.5).toFixed(1)+'px');
    if (mode === 'snow') {
      p.style.setProperty('--size',(4 + depth*3.6 + Math.random()*2).toFixed(1)+'px');
      p.style.opacity = (0.55 + depth*0.18).toFixed(2);
    }
    p.style.animationDelay = -Math.random()*18+'s';
    return p;
  }
  function render() {
    const low = battery && !battery.charging && battery.level <= 0.2;
    const weather=weatherAllowed() ? (preview || (prefs.mode==='weather' && current) || null) : null;
    const mode=weather ? weather.mode : prefs.mode==='weather' ? 'off' : prefs.mode;
    const throttle = low || powerSave || navigator.connection?.saveData;
    const reason = mode==='off' ? (prefs.mode==='weather' ? (weatherAllowed() ? word('wait') : '仅天气页显示') : '效果已关闭') : document.hidden ? '已暂停：页面不可见' : '';
    if (panel) {
      const status = panel.querySelector('[role=status]');
      const text = reason || (throttle ? '省电模式：已降低密度' : '效果播放中');
      if (status.textContent !== text) status.textContent = text;
    }
    if (reason || !document.body) {
      clearTimeout(sceneTimer); sceneTimer=0;
      clearTimeout(enterTimer); enterTimer=0;
      renderBadge();
      layer?.remove(); layer=null;
      return;
    }
    renderBadge();
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'xk-effect-layer';
      layer.setAttribute('aria-hidden','true');
      layer.setAttribute('inert','');
      document.body.append(layer);
    }
    const code = weather && Number.isInteger(weather.code) ? weather.code : null;
    const isRain = mode==='rain' || mode==='storm';
    layer.style.setProperty('--fall-time',(20 / prefs.speed)+'s');
    layer.style.setProperty('--wind',prefs.wind*5+'vw');
    layer.style.setProperty('--rain-fall',((isRain ? rainTiers[rainTier(code)].fall : 1) / Math.max(1, prefs.speed/2)).toFixed(2)+'s');
    layer.style.setProperty('--rain-slant',(-(prefs.wind*6)-2).toFixed(1)+'deg');
    layer.style.setProperty('--rain-shift',(prefs.wind*4)+'vw');
    if (isRain) {
      const tier = rainTiers[rainTier(code)];
      layer.dataset.rain = rainTier(code);
      layer.style.setProperty('--rain-len', tier.len+'px');
      layer.style.setProperty('--rain-width', tier.width+'px');
    } else layer.removeAttribute('data-rain');
    if (mode==='snow') layer.dataset.snow = snowHeavy(code) ? 'heavy' : 'light';
    else layer.removeAttribute('data-snow');
    layer.toggleAttribute('data-overcast', code===3 || code===45 || code===48);
    layer.toggleAttribute('data-static', motion.matches);
    if (layer.dataset.mode !== mode || layer.hasAttribute('data-weather') !== !!weather) {
      const hadScene = !!layer.dataset.mode;
      const swap = () => {
        if (!layer) return;
        layer.classList.remove('is-changing');
        layer.dataset.mode = mode;
        layer.toggleAttribute('data-weather', !!weather);
        buildScene(mode);
        if (motion.matches) { layer.classList.remove('is-entering'); return; }
        layer.classList.add('is-entering');
        clearTimeout(enterTimer);
        enterTimer = setTimeout(() => { if (layer && layer.isConnected) layer.classList.remove('is-entering'); }, 560);
      };
      // Reduced motion swaps instantly; animation users see the old scene fade
      // and disperse before the new one fades in.
      if (hadScene && !motion.matches) { layer.classList.add('is-changing'); clearTimeout(sceneTimer); sceneTimer = setTimeout(swap, 430); }
      else swap();
      return;
    }
    if (!cloudModes.includes(mode)) {
      const count = particleCount(mode, throttle);
      while (layer.childElementCount > count) layer.lastElementChild.remove();
      while (layer.childElementCount < count) layer.append(particle(layer.childElementCount, mode));
    }
  }
  function apply() {
    if (!started) {
      started = true;
      document.addEventListener('visibilitychange',render);
      navigator.connection?.addEventListener?.('change',render);
      new MutationObserver(()=>{
        panel?.querySelectorAll('[data-fx-label]').forEach(o=>o.textContent=word(o.dataset.fxLabel));
        render();
      }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
      if (motion.addEventListener) motion.addEventListener('change',render);
      else motion.addListener(render);
      if (!document.body) document.addEventListener('DOMContentLoaded',render,{once:true});
      if (navigator.getBattery) Promise.resolve().then(()=>navigator.getBattery()).then(manager=>{
        battery = manager;
        for (const event of ['chargingchange','levelchange']) battery.addEventListener(event,render);
        render();
      }).catch(()=>{}); // Battery Status API may be unavailable in WebView.
    }
    render();
  }
  function sync() {
    panel.querySelector('[name=preset]').value = Object.keys(scenes).find(k=>Object.entries(scenes[k]).every(([n,v])=>prefs[n]===v)) || 'custom';
    for (const [k,v] of Object.entries(prefs)) {
      const input = panel.querySelector(`[name=${k}]`);
      input.value = v;
      if (input.type === 'range') {
        const text = k==='wind' ? ['强左风','微左风','无风','微右风','强右风'][v+2] : `${v} / 5`;
        input.nextElementSibling.textContent = text;
        input.setAttribute('aria-valuetext',text);
      }
    }
    render();
  }
  function mount(box) {
    apply();
    if (!panel) {
      panel = document.createElement('fieldset');
      panel.className = 'xk-effect-settings';
      const slider = (k,title,min,max)=>`<label for="xk-fx-${k}">${title}<input id="xk-fx-${k}" name="${k}" type="range" min="${min}" max="${max}"><span aria-hidden="true"></span></label>`;
      panel.innerHTML = `<legend>飘落效果</legend><label>样式<select name="mode"><option value="off">关闭</option><option value="weather">跟随天气</option><option value="petals">轻花瓣</option><option value="ginkgo">银杏叶</option><option value="snow">雪晶</option><option value="rain">雨丝</option><option value="bubbles">泡泡</option><option value="confetti">纸屑</option><option value="seeds">蒲公英</option></select></label><label>场景<select name="preset"><option value="custom" disabled>自定义</option><option value="orchard">春庭花雨</option><option value="flurry">迎风飞雪</option><option value="hush">静夜初雪</option><option value="ginkgo">金叶轻旋</option><option value="ribbon">柔雨丝幕</option><option value="bubbles">清透泡泡</option><option value="confetti">缤纷纸屑</option></select></label>${slider('density','密度',1,5)}${slider('speed','速度',1,5)}${slider('wind','风向',-2,2)}<small role="status"></small>`;
      for (const input of panel.querySelectorAll('input,select')) {
        input.addEventListener(input.type==='range'?'input':'change',()=>{
          if (input.name==='preset') Object.assign(prefs,scenes[input.value]);
          else prefs[input.name] = input.type==='range' ? Number(input.value) : input.value;
          try {localStorage.setItem(key,JSON.stringify(prefs));} catch (_) { /* Session still works. */ }
          sync();
        });
      }
      sync();
    }
    if (panel.parentNode!==box) box.append(panel);
    return panel;
  }
  return {apply,mount};
})();