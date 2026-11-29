/* Local-only appearance controls for the Android WebView. */
(() => {
  'use strict';
  const key = 'appearance.v1';
  const themes = { system:'跟随系统', pink:'樱粉', green:'松绿', blue:'冰蓝', night:'夜读', custom:'自定义' };
  const styles = { glow:'柔光', gradient:'渐变', plain:'纯色' };
  const defaults = {theme:'system', solid:false, blur:18, background:'glow', accent:'#a03666', start:'#efa9c4', end:'#d7bcea'};
  const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const hex = (s, fallback) => typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s) ? s.toLowerCase() : fallback;
  function normalize(obj) {
    obj = obj || {};
    return { theme:has(themes,obj.theme) ? obj.theme : defaults.theme, solid:obj.solid === true,
      blur:Number.isFinite(obj.blur) ? Math.max(0, Math.min(36, Math.round(obj.blur))) : defaults.blur,
      background:has(styles,obj.background) ? obj.background : defaults.background,
      accent:hex(obj.accent,defaults.accent), start:hex(obj.start,defaults.start), end:hex(obj.end,defaults.end) };
  }
  function load() {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return normalize(JSON.parse(saved));
      return normalize({theme:localStorage.getItem('theme'), solid:localStorage.getItem('solid') === '1'});
    } catch { return {...defaults}; }
  }
  let state = load();
  const channels = s => [1,3,5].map(i => parseInt(s.slice(i,i+2),16));
  const rgb = a => '#' + a.map(n => Math.round(n).toString(16).padStart(2,'0')).join('');
  const tint = s => rgb(channels(s).map(n => 255*.73 + n*.27));
  // Limit luminance of link/focus ink, independently of the decorative swatches.
  function accessibleInk(s) {
    let a = channels(s);
    const linear = v => (v/=255) <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
    while (a.map(linear).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0) > .075) a = a.map(n=>Math.floor(n*.92));
    return rgb(a);
  }
  const systemRoles = ['base','surface','container','ink','muted','accent','on-accent','edge'];
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  let nativeScheme;
  // A one-way message from the host, never a bridge or a transferable port.
  window.addEventListener('message', e => {
    if (typeof e.data !== 'string' || !/^xingke\.palette\.v1:(dark|light)(:#[0-9a-f]{6}){8}$/i.test(e.data)) return;
    const [,scheme,...colors] = e.data.split(':');
    nativeScheme = scheme;
    systemRoles.forEach((role,i) => document.body.style.setProperty('--system-'+role, colors[i]));
    apply();
  });
  if (media?.addEventListener) media.addEventListener('change',apply);
  else media?.addListener(apply);
  function apply() {
    const b = document.body;
    b.dataset.systemScheme = nativeScheme || (media?.matches ? 'dark' : 'light');
    b.dataset.theme = state.theme; b.dataset.background = state.background;
    b.classList.toggle('solid',state.solid);
    b.style.setProperty('--blur',state.blur+'px');
    document.documentElement?.style?.setProperty?.('--blur',state.blur+'px');
    // Android WebView does not always repaint backdrop-filter when only a custom
    // property changes, so paint the value inline on each glass surface too.
    try {
      const filter = state.solid ? 'none' : `blur(${state.blur}px) saturate(125%)`;
      for (const el of document.querySelectorAll('nav,section,.card')) {
        el.style.setProperty('-webkit-backdrop-filter', filter);
        el.style.setProperty('backdrop-filter', filter);
      }
    } catch (_) { /* Non-DOM test harness. */ }
    b.style.setProperty('--user-accent',accessibleInk(state.accent));
    b.style.setProperty('--user-start',tint(state.start)); b.style.setProperty('--user-end',tint(state.end));
  }
  function mount(section) {
    section.querySelector('.appearance')?.remove();
    const add = (p,tag,text) => {const e=document.createElement(tag); if(text) e.textContent=text; p.appendChild(e);return e;};
    const root = add(section,'div'); root.className='appearance';
    const group = add(root,'fieldset'); add(group,'legend','主题配色');
    const buttons = Object.entries(themes).map(([value,name]) => {
      const button = add(group,'button',name); button.type='button'; button.dataset.swatch=value;
      button.onclick=()=>update({theme:value}); return button;
    });
    const custom = add(root,'fieldset'); add(custom,'legend','自定义配色');
    Object.entries({accent:'强调色',start:'渐变起色',end:'渐变终色'}).forEach(([key,name])=>{
      const label=add(custom,'label',name), input=add(label,'input'); input.type='color'; input.value=state[key];
      input.oninput=input.onchange=()=>update({[key]:input.value});
    });
    const bg = add(add(root,'label','背景样式'),'select');
    for(const [k,v] of Object.entries(styles)) add(bg,'option',v).value=k;
    bg.value=state.background; bg.onchange=()=>update({background:bg.value});
    const label=add(root,'label','毛玻璃模糊强度 '), output=add(label,'span'), range=add(label,'input'); range.type='range'; range.min='0'; range.max='36'; range.value=state.blur;
    range.oninput=range.onchange=()=>update({blur:Number(range.value)});
    const status=add(root,'small'); status.setAttribute('role','status');
    function sync() {
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.swatch===state.theme)));
      custom.hidden=state.theme!=='custom'; range.disabled=false; output.textContent=state.blur+' px';
      range.setAttribute('aria-valuetext',state.blur+' 像素');
    }
    function update(delta) {
      state=normalize({...state,...delta});apply();
      if (document.documentElement?.removeAttribute) document.documentElement.removeAttribute('data-root-theme');
      sync();
      try {localStorage.setItem(key,JSON.stringify(state)); status.textContent='已保存到本机';}
      catch {status.textContent='本次已应用，未能保存到本机';}
    }
    sync(); apply();
  }
  function clearTheme(){state=normalize({...state,theme:'system'});apply();try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
  window.Appearance = Object.freeze({apply,mount,clearTheme});
})();
