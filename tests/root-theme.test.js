const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app/src/main/assets/root-theme.js'),'utf8');
function harness(storage=new Map()){
  const listeners={}, attrs=new Set(), body={children:[],appendChild(node){this.children.push(node);node.parent=this;},removeChild(node){this.children=this.children.filter(x=>x!==node);}};
  const element=tag=>({tag,children:[],attrs:{},classList:{},appendChild(node){this.children.push(node);node.parent=this;},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},append(...nodes){this.children.push(...nodes);},remove(){this.parent?.removeChild(this);},addEventListener(k,fn){this[k]=fn;}});
  const document={body,documentElement:{setAttribute(k,v){attrs.add(k);},getAttribute(k){return attrs.has(k)?'linux':null;},removeAttribute(k){attrs.delete(k);}},createElement:element};
  const window={Locale:{get:()=> 'en'},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},addEventListener(k,fn){listeners[k]=fn;}};
  vm.runInNewContext(source,{window,document});
  return {window,document,body,attrs,storage,dispatch:data=>listeners.message({data})};
}
test('hidden by default; creates an English opt-in panel only for visible marker',()=>{
  const h=harness();
  assert.equal(h.body.children.length,0);
  h.dispatch('unrelated.visible'); assert.equal(h.body.children.length,0);
  h.dispatch('xingke.root-theme.v1:true');
  assert.equal(h.body.children.length,1);
  const panel=h.body.children[0];
  assert.equal(panel.attrs.role,'dialog');
  assert.equal(panel.children[0].textContent,'Hidden theme');
  assert.equal(panel.children[1].attrs['aria-hidden'],'true');
  assert.equal(panel.children[1].attrs.translate,'no');
  assert.equal(panel.children[1].attrs.contenteditable,undefined);
});
test('settings option is absent without visible Root marker and opt-in opens static theme',()=>{
 const h=harness(),box=h.document.createElement('div');
 h.window.RootTheme.mountSettings(box);assert.equal(box.children.length,0);
 h.dispatch('xingke.root-theme.v1:true');h.window.RootTheme.mountSettings(box);assert.equal(box.children[0].textContent,'Linux 终端主题');box.children[0].click();assert.equal(h.body.children.length,1);
});
test('close removes the decoration; hidden marker never recreates it',()=>{
  const h=harness(); h.dispatch('xingke.root-theme.v1:true');
  const panel=h.body.children[0]; panel.children[3].click();
  assert.equal(h.body.children.length,0);
  assert.equal(h.attrs.has('data-root-theme'),true,'closing the notice keeps the chosen theme');
  h.dispatch('xingke.root-theme.v1:false');
  assert.equal(h.body.children.length,0);
  assert.equal(h.attrs.has('data-root-theme'),false);
});
test('CSS keeps command-like decoration inert and noneditable',()=>{
  const css=fs.readFileSync(require.resolve('../app/src/main/assets/root-theme.css'),'utf8');
  assert.match(css,/user-select:\s*none/);
  assert.match(css,/pointer-events:\s*none/);
  assert.doesNotMatch(css,/contenteditable/i);
});

test('hidden theme announces only once; later launches stay quiet',()=>{
  const storage=new Map();
  const first=harness(storage); first.dispatch('xingke.root-theme.v1:true');
  assert.equal(first.body.children.length,1);
  const second=harness(storage); second.dispatch('xingke.root-theme.v1:true');
  assert.equal(second.body.children.length,0);
  assert.equal(storage.get('weiran.root-theme.seen'),'1');
});

test('Windows console theme appears only after the marker and uses a monospace font stack',()=>{
  const h=harness(); h.dispatch('xingke.root-theme.v1:true');
  h.window.RootTheme.mount('windows');
  assert.equal(h.attrs.has('data-root-theme'),true);
  const css=fs.readFileSync(require.resolve('../app/src/main/assets/root-theme.css'),'utf8');
  assert.match(css,/data-root-theme=windows/);
  assert.match(css,/Consolas/);
});
