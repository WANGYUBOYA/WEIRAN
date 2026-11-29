const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../app/src/main/assets/update.js'), 'utf8');
function setup(repo='owner/project') {
  const handlers = {}, values = new Map(); let native;
  const channel = {postMessage(data) { native(data); }, close() {}, onmessage: null};
  const window = {location:{href:'https://appassets.androidplatform.net/assets/index.html'}, CAMPUS:{repository:repo,version:'1.2.3'}, addEventListener(name,fn){handlers[name]=fn;}};
  const module={exports:{}};
  const context={window,localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},setTimeout,clearTimeout,Promise,module};
  vm.runInNewContext(source,context);
  handlers.message({source:null,data:'xingke.update.v1',ports:[channel]});
  native = data => {
    const [id,mode,r] = data.split('|');
    if(mode==='startup') assert.equal(values.get('xingke.update.onStartup'), '1');
    assert.equal(r, repo);
    channel.onmessage({data:`${id}|tag|v1.3.0`});
  };
  return {api:window.XingkeUpdate,values,compare:module.exports.compare};
}
(async()=>{
  let {api,values,compare:cmp}=setup();
  assert.equal(api.enabled(),false);
  assert.equal(cmp('1.2.3','1.2.3'),0);
  assert.equal(cmp('1.2.4','1.2.3'),1);
  assert.equal(cmp('1.2.3-alpha.2','1.2.3-alpha.10'),-1);
  assert.equal(cmp('1.2.3-alpha','1.2.3'),-1);
  assert.equal(cmp('01.2.3','1.2.3'),null);
  assert.equal((await api.startup()).status,'disabled');
  api.setEnabled(true); assert.equal(api.enabled(),true);
  let result=await api.startup(); assert.equal(result.status,'available'); assert.match(result.message,/仅提示/);
  assert.equal((await api.check()).status,'available');
  ({api}=setup('')); assert.equal((await api.check()).status,'no_repo');
  ({api}=setup('bad path')); assert.equal((await api.check()).status,'invalid_repo');
  console.log('update tests passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
