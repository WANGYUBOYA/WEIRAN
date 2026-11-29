const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=p=>fs.readFileSync(require.resolve('../app/src/main/assets/'+p),'utf8');

test('terminal theme survives Appearance.apply and is cleared only by a palette choice',()=>{
  const appearance=read('appearance.js');
  const applyBody=appearance.slice(appearance.indexOf('function apply()'),appearance.indexOf('function mount('));
  const updateBody=appearance.slice(appearance.indexOf('function update(delta)'),appearance.indexOf('sync(); apply();'));
  assert.doesNotMatch(applyBody,/removeAttribute\('data-root-theme'\)/,'apply must not cancel the terminal theme');
  assert.match(updateBody,/removeAttribute\('data-root-theme'\)/,'choosing a palette switches the terminal theme off');
  assert.match(appearance,/clearTheme/);
});

test('mounting a terminal theme asks the palette to stand down',()=>{
  let cleared=0;
  const listeners={};
  const document={body:{appendChild(){},},documentElement:{setAttribute(){},removeAttribute(){},getAttribute(){return null;}},createElement(){return {style:{},classList:{add(){},remove(){}},setAttribute(){},addEventListener(){},append(){}};},};
  const window={Locale:{get:()=> 'zh-CN'},localStorage:{getItem:()=>null,setItem(){}},addEventListener(t,f){listeners[t]=f;},Appearance:{clearTheme(){cleared++;}}};
  vm.runInNewContext(read('root-theme.js'),{window,document});
  listeners.message({data:'xingke.root-theme.v1:true'});
  assert.equal(cleared,1,'palette theme switched off when the console theme opens');
});