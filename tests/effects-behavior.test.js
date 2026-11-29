// Behaviour checks for the weather effects layer: scene gating, cloud variety,
// rain tiers, snow detail, transitions and reduced motion.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../app/src/main/assets/effects.js'),'utf8');
const css=fs.readFileSync(require.resolve('../app/src/main/assets/effects.css'),'utf8');

function element(tag){
  const classes=new Set(), attrs={}, styles={};
  let text='';
  const dataAttr=key=>'data-'+key.replace(/[A-Z]/g,m=>'-'+m.toLowerCase());
  const dataset=new Proxy({},{
    get(_,key){return typeof key==='string'?attrs[dataAttr(key)]:undefined;},
    set(_,key,value){attrs[dataAttr(key)]=String(value);return true;},
    has(_,key){return Object.hasOwn(attrs,dataAttr(key));},
    deleteProperty(_,key){delete attrs[dataAttr(key)];return true;}
  });
  const node={
    tag, className:'', children:[], dataset, parentNode:null, removed:false,
    style:{setProperty(k,v){styles[k]=String(v);},getPropertyValue(k){return styles[k]||'';}},
    classList:{add(...v){v.forEach(x=>classes.add(x));},remove(...v){v.forEach(x=>classes.delete(x));},contains(v){return classes.has(v);},toggle(v,on){const next=on===undefined?!classes.has(v):!!on;if(next)classes.add(v);else classes.delete(v);return next;}},
    setAttribute(k,v){attrs[k]=String(v);},getAttribute(k){return Object.hasOwn(attrs,k)?attrs[k]:null;},
    removeAttribute(k){delete attrs[k];},hasAttribute(k){return Object.hasOwn(attrs,k);},
    toggleAttribute(k,on){const next=on===undefined?!this.hasAttribute(k):!!on;if(next)attrs[k]='';else delete attrs[k];return next;},
    append(...items){for(const item of items){item.parentNode=this;item.removed=false;this.children.push(item);}},
    remove(){if(this.parentNode){const i=this.parentNode.children.indexOf(this);if(i>=0)this.parentNode.children.splice(i,1);}this.parentNode=null;this.removed=true;},
    querySelector(){return null;},querySelectorAll(){return [];},
    get childElementCount(){return this.children.length;},
    get firstElementChild(){return this.children[0]||null;},
    get lastElementChild(){return this.children[this.children.length-1]||null;},
    get isConnected(){return !this.removed;},
    get innerHTML(){return '';},set innerHTML(_){}
  };
  Object.defineProperty(node,'textContent',{get(){return text;},set(value){
    text=String(value);
    if(value===''){node.children.forEach(child=>{child.parentNode=null;});node.children.length=0;}
  }});
  return node;
}
function clock(){
  const queue=[]; let next=1;
  return {
    setTimeout(fn,ms=0){queue.push({id:next,fn,ms});return next++;},
    clearTimeout(id){const i=queue.findIndex(t=>t.id===id);if(i>=0)queue.splice(i,1);},
    run(limit=Infinity){
      for(const t of queue.filter(item=>item.ms<=limit)){const i=queue.indexOf(t);if(i>=0)queue.splice(i,1);t.fn();}
    },
    pending(){return queue.length;}
  };
}
function boot({reduced=false,storage=new Map(),random=()=>0.5}={}){
  const document={
    hidden:false, listeners:{}, body:element('body'), documentElement:Object.assign(element('html'),{lang:'zh-CN'}),
    createElement:element,
    addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  };
  const window={listeners:{},xkPowerSave:undefined,
    addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
    dispatchEvent(event){this.lastEvent=event;return true;}
  };
  const timers=clock();
  const math=Object.create(Math); math.random=random;
  vm.runInNewContext(source,{
    window, document, Math:math, Event:class{constructor(type){this.type=type;}},
    localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,String(v))},
    navigator:{}, matchMedia:media=>({media,matches:reduced,addEventListener(){},addListener(){},removeEventListener(){},removeListener(){}}),
    MutationObserver:class{observe(){}}, setTimeout:timers.setTimeout, clearTimeout:timers.clearTimeout
  });
  const emit=(type,detail)=>{
    const payload=detail&&Object.hasOwn(detail,'detail')?detail.detail:detail;
    (window.listeners[type]||[]).forEach(fn=>fn({type,detail:payload}));
  };
  window.Effects.apply();
  return {document,window,emit,timers};
}
const stored=(extra={})=>new Map([['effects.v1',JSON.stringify({mode:'weather',density:2,speed:2,wind:1,...extra})]]);
const layerOf=doc=>doc.body.children.find(child=>child.className==='xk-effect-layer')||null;
const badgeOf=doc=>doc.body.children.find(child=>child.className==='xk-fx-preview')||null;
const values=(nodes,prop)=>nodes.map(node=>Number.parseFloat(node.style.getPropertyValue(prop)));

test('cloud deck layers vary in size, speed, delay and opacity; overcast adds a low deck',()=>{
  const app=boot({storage:stored()});
  app.emit('weiran:screen',{detail:'weather'});
  app.emit('xk:weather-current',{detail:{code:3,time:'2026-11-26T09:00'}});
  const layer=layerOf(app.document);
  assert.ok(layer,'effect layer mounted on the weather screen');
  assert.equal(layer.dataset.mode,'cloud');
  const bank=layer.children.find(node=>node.className==='xk-cloud-bank');
  assert.ok(bank,'cloud bank mounted');
  const base=bank.children.filter(node=>!node.hasAttribute('data-deck'));
  const deck=bank.children.filter(node=>node.hasAttribute('data-deck'));
  assert.equal(base.length,8);
  assert.equal(deck.length,3,'overcast low deck ships with the bank');
  for(const prop of ['--w','--h','--blur','--op','--pace']){
    const seen=new Set(values(base,prop));
    assert.ok(seen.size>=6,`${prop} varies across layers (${seen.size} distinct)`);
  }
  const delays=new Set(base.map(node=>node.style.getPropertyValue('--delay')));
  assert.ok(delays.size>=6,'negative delays stagger the drift');
  assert.ok(base.every(node=>node.style.getPropertyValue('--delay').startsWith('-')),'delays start mid-animation');
  assert.ok(base.some(node=>node.dataset.depth==='far')&&base.some(node=>node.dataset.depth==='near'));
  assert.equal(layer.hasAttribute('data-overcast'),true,'code 3 is overcast');
  const widths=values(base,'--w');
  assert.ok(Math.max(...widths)/Math.min(...widths)>2,'wide and compact clouds coexist');
});

test('rain tiers change length, density and wind slant',()=>{
  const sample=code=>{
    const app=boot({storage:stored()});
    app.emit('weiran:screen',{detail:'weather'});
    app.emit('xk:weather-current',{detail:{code,time:'2026-11-26T09:00'}});
    const layer=layerOf(app.document);
    return {layer,tier:layer.dataset.rain,len:layer.style.getPropertyValue('--rain-len'),fall:layer.style.getPropertyValue('--rain-fall'),count:layer.childElementCount};
  };
  const light=sample(51),moderate=sample(63),heavy=sample(65),storm=sample(99);
  assert.equal(light.tier,'light');assert.equal(moderate.tier,'moderate');assert.equal(heavy.tier,'heavy');assert.equal(storm.tier,'storm');
  assert.ok([light.len,moderate.len,heavy.len,storm.len].map(parseFloat).every((v,i,a)=>i===0||v>a[i-1]),'streaks lengthen with rain rate');
  assert.ok(light.count<moderate.count&&moderate.count<heavy.count&&heavy.count<storm.count,'density follows the tier');
  assert.equal(light.fall,'1.20s');assert.equal(storm.fall,'0.62s');
  const calm=boot({storage:stored({wind:-2})});
  calm.emit('weiran:screen',{detail:'weather'});
  calm.emit('xk:weather-current',{detail:{code:63,time:'2026-11-26T09:00'}});
  assert.equal(layerOf(calm.document).style.getPropertyValue('--rain-slant'),'10.0deg');
  assert.equal(moderate.layer.style.getPropertyValue('--rain-slant'),'-8.0deg');
  assert.match(css,/@keyframes xk-rain/);
  assert.match(css,/rotate\(var\(--rain-slant/);
});

test('snow keeps per-flake spin, glow and size tiers',()=>{
  const app=boot({storage:stored()});
  app.emit('weiran:screen',{detail:'weather'});
  app.emit('xk:weather-current',{detail:{code:75,time:'2026-11-26T09:00'}});
  const layer=layerOf(app.document);
  assert.equal(layer.dataset.mode,'snow');
  assert.equal(layer.dataset.snow,'heavy');
  const flakes=layer.children;
  assert.ok(flakes.length>=8);
  // effects.js still hands every flake its own spin period and direction; the CSS
  // turns that into motion through the shared fall keyframes below.
  assert.ok(new Set(flakes.map(node=>node.style.getPropertyValue('--spin'))).size>=3,'each flake spins at its own pace');
  assert.ok(new Set(flakes.map(node=>node.style.getPropertyValue('--spin-dir'))).size===2,'spin direction alternates');
  assert.ok(new Set(flakes.map(node=>node.style.getPropertyValue('--pace'))).size>=3,'fall speed follows depth');
  const turns=flakes.map(node=>node.style.getPropertyValue('--turn'));
  assert.ok(turns.some(value=>value.startsWith('-'))&&turns.some(value=>!value.startsWith('-')),'flakes tumble both ways');
  // The snow flake is a six-armed SVG mask so it keeps crisp branches at any size,
  // tinted by currentColor and spun on the pseudo element while the flake falls.
  assert.match(css,/\[data-mode=snow\] i::before \{content:'';position:absolute;inset:0;background:currentColor/);
  assert.match(css,/-webkit-mask:var\(--xk-flake\)/);
  assert.match(css,/animation:xk-snow-spin var\(--spin,9s\) linear infinite var\(--spin-dir,normal\)/);
  assert.match(css,/@keyframes xk-snow-spin \{to \{transform:rotate\(360deg\)\}\}/);
  const sizes=flakes.map(node=>parseFloat(node.style.getPropertyValue('--size')));
  assert.ok(Math.max(...sizes)-Math.min(...sizes)>=6,'small and large flakes mix');
  assert.match(css,/\[data-mode=snow\] i\[data-shape="1"\]::before \{opacity:\.85\}/);
  assert.match(css,/\[data-mode=snow\] i\[data-shape="2"\] \{border-radius:50%/);
  assert.ok(flakes.every(node=>node.style.getPropertyValue('--glow').endsWith('px')),'soft halo per flake');
  assert.match(css,/drop-shadow\(0 0 var\(--glow/);
});

test('leaving the weather screen removes the layer and the preview badge',()=>{
  const app=boot({storage:stored()});
  app.emit('weiran:screen',{detail:'weather'});
  app.emit('xk:weather-current',{detail:{code:61,time:'2026-11-26T09:00'}});
  app.emit('xk:weather-preview',{detail:{code:0,time:'2026-11-26T21:00'}});
  assert.equal(layerOf(app.document).dataset.mode,'rain','old scene fades before the preview enters');
  app.timers.run(600);
  assert.equal(layerOf(app.document).dataset.mode,'night');
  assert.ok(badgeOf(app.document),'preview badge visible on the weather screen');
  app.emit('weiran:screen',{detail:'agenda'});
  assert.equal(layerOf(app.document),null,'no effect layer off the weather screen');
  assert.equal(badgeOf(app.document),null,'preview badge removed with the screen');
  assert.equal(app.timers.pending(),0,'pending scene timers are cleared');
  app.emit('xk:weather-current',{detail:{code:71,time:'2026-11-26T09:00'}});
  assert.equal(layerOf(app.document),null,'late forecasts do not repaint another tab');
  app.emit('xk:weather-preview',{detail:{code:0,time:'2026-11-26T12:00'}});
  assert.equal(badgeOf(app.document),null,'preview cannot open off the weather screen');
});

test('cloud to sun and rain to snow cross-fade through the old scene',()=>{
  const app=boot({storage:stored()});
  app.emit('weiran:screen',{detail:'weather'});
  app.emit('xk:weather-current',{detail:{code:3,time:'2026-11-26T09:00'}});
  const layer=layerOf(app.document);
  app.emit('xk:weather-current',{detail:{code:0,time:'2026-11-26T09:00'}});
  assert.equal(layer.classList.contains('is-changing'),true,'old scene fades out first');
  assert.equal(layer.dataset.mode,'cloud','clouds stay until the fade completes');
  app.timers.run(600);
  assert.equal(layer.dataset.mode,'sunny','sun arrives after the fade');
  assert.equal(layer.children.some(node=>node.className==='xk-cloud-bank'),false,'clouds dissipate');
  assert.equal(layer.classList.contains('is-entering'),true,'new scene fades in');
  const wet=boot({storage:stored()});
  wet.emit('weiran:screen',{detail:'weather'});
  wet.emit('xk:weather-current',{detail:{code:61,time:'2026-11-26T09:00'}});
  const wetLayer=layerOf(wet.document);
  assert.equal(wetLayer.hasAttribute('data-rain'),true);
  wet.emit('xk:weather-current',{detail:{code:71,time:'2026-11-26T09:00'}});
  wet.timers.run(600);
  assert.equal(wetLayer.dataset.mode,'snow');
  assert.equal(wetLayer.hasAttribute('data-rain'),false,'rain metadata does not leak into snow');
  assert.equal(wetLayer.dataset.snow,'light');
  assert.match(css,/\.is-changing \.xk-cloud-bank b/);
  assert.match(css,/xk-scene-in/);
});

test('reduced motion keeps static shapes and skips scene timers',()=>{
  const app=boot({storage:stored(),reduced:true});
  app.emit('weiran:screen',{detail:'weather'});
  app.emit('xk:weather-current',{detail:{code:61,time:'2026-11-26T09:00'}});
  const layer=layerOf(app.document);
  assert.equal(layer.dataset.mode,'rain','scene renders instantly');
  assert.equal(layer.hasAttribute('data-static'),true);
  assert.equal(layer.classList.contains('is-changing'),false);
  assert.equal(layer.classList.contains('is-entering'),false);
  assert.equal(app.timers.pending(),0);
  app.emit('xk:weather-current',{detail:{code:71,time:'2026-11-26T09:00'}});
  assert.equal(layer.dataset.mode,'snow','weather switches without a timed fade');
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/\[data-static\] i \{animation:none!important/);
  assert.match(css,/\.xk-effect-layer\[data-static\] \.xk-cloud-bank b \{animation:none!important/);
});

test('styles carry the selectors the behaviour relies on',()=>{
  assert.match(css,/\.xk-cloud-bank b\[data-deck\] \{display:none\}/);
  assert.match(css,/\.xk-effect-layer\[data-overcast\]/);
  assert.match(css,/\.xk-cloud-bank::after/);
  assert.match(css,/var\(--rain-len/);
  assert.match(css,/var\(--rain-width/);
  assert.match(css,/var\(--rain-fall/);
  assert.match(css,/data-rain=storm\]::before/);
  assert.match(css,/xk-flash/);
  assert.doesNotMatch(css,/xk-rain-fall/);
  assert.match(source,/weiran:screen/);
  assert.match(source,/detail==='weather'/);
  assert.match(source,/'仅天气页显示'/);
  assert.match(source,/rainTiers/);
  assert.match(source,/snowHeavy/);
  assert.match(source,/prefers-reduced-motion: reduce/);
});