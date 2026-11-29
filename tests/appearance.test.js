const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = name => fs.readFileSync(require.resolve('../app/src/main/' + name), 'utf8');
const script = read('assets/appearance.js');
const roles = ['base','surface','container','ink','muted','accent','on-accent','edge'];
const sample = ['#171717','#252525','#404058','#eeeeee','#cccccc','#b3b3ff','#242044','#555566'];
function app(saved={}) {
  const storage = new Map(Object.entries(saved));
  const node = () => ({children:[],dataset:{},classList:{toggle(){}},style:{setProperty(k,v){this[k]=v}},
    appendChild(v){this.children.push(v)},append(){},setAttribute(k,v){this[k]=v},querySelector(){return null}});
  const body=node(), events={}, media={matches:false,addEventListener(k,fn){this[k]=fn}};
  const window={matchMedia:()=>media,addEventListener:(k,fn)=>{events[k]=fn}};
  vm.runInNewContext(script,{window,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},document:{body,createElement:node}});
  window.Appearance.mount(body);
  const buttons=body.children[0].children[0].children.filter(n=>n.dataset.swatch);
  const choose=key=>buttons.find(n=>n.dataset.swatch===key).onclick();
  return {body,media,storage,choose,message:data=>events.message({data})};
}
test('follow system tracks OS scheme, accepts a complete native palette, rejects malformed updates',()=>{
  const {body,media,message}=app();
  assert.equal(body.dataset.theme,'system');
  assert.equal(body.dataset.systemScheme,'light');
  media.matches=true;media.change();assert.equal(body.dataset.systemScheme,'dark');
  message('xingke.palette.v1:light:'+sample.join(':'));
  assert.equal(body.dataset.systemScheme,'light');
  for(let i=0;i<roles.length;i++) assert.equal(body.style['--system-'+roles[i]],sample[i]);
  message('xingke.palette.v1:dark:'+sample.slice(1).join(':')+':url(bad)');
  assert.equal(body.dataset.systemScheme,'light');
});
test('saved and legacy manual choices survive system changes; switching back is persisted',()=>{
  for(const saved of [{theme:'night'},{'appearance.v1':JSON.stringify({theme:'night'})}]) {
    const {body,storage,message,choose}=app(saved);
    message('xingke.palette.v1:light:'+sample.join(':')); assert.equal(body.dataset.theme,'night');
    choose('system');assert.equal(body.dataset.theme,'system');
    assert.equal(app(Object.fromEntries(storage)).body.dataset.theme,'system');
    choose('blue');assert.equal(body.dataset.theme,'blue');
  }
});
test('each system role has an older-device fallback and real v31 tones for both night modes',()=>{
  const palettes=['values','values-night','values-v31','values-night-v31'].map(q=>Object.fromEntries(
    [...read('res/'+q+'/palette.xml').matchAll(/<color name="xk_(\w+)">([^<]+)<\/color>/g)].map(m=>[m[1],m[2]])));
  for(const role of roles.map(n=>n.replace('-','_'))) {
    for(let i=0;i<4;i++)assert.match(palettes[i][role],i<2?/^#[\da-f]{6}$/i:/^@android:color\/system_(accent[12]|neutral[12])_\d+$/);
    assert.notEqual(palettes[2][role],palettes[3][role]);
  }
});
