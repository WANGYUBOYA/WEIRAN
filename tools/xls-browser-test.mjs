// Node 22+: node tools/xls-browser-test.mjs <chromium-executable> <calendar.xls>
// Only aggregate values leave the page. The original workbook is selected, never copied.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [exe, workbook] = process.argv.slice(2);
const url = new URL('../app/src/main/assets/index.html', import.meta.url).href;
const count = `document.querySelectorAll('#page table button[aria-label^="删除"]').length`;
const status = `document.querySelector('#page [role=status]').textContent`;
let stage = '输入检查';

async function until(probe) {
  const end = Date.now() + 15000;
  do { const value = await probe(); if (value) return value; await delay(100); } while (Date.now() < end);
  throw Error('timeout');
}

async function run() {
  assert.ok(exe && workbook && /\.xls$/i.test(workbook));
  const file = path.resolve(workbook);
  await access(file);
  const profile = await mkdtemp(path.join(tmpdir(), 'xingke-xls-ui-'));
  let result;
  try {
    // Re-launch the executable, not merely the schedule tab, for the final persistence check.
    for (let pass = 0; pass < 2; pass++) {
      stage = pass ? '重开浏览器' : '启动浏览器';
      const child = spawn(exe, ['--headless=new','--disable-gpu','--disable-background-networking',
        '--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
        '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, url], {stdio:'ignore'});
      let closed = false, ws;
      const ended = new Promise(resolve => child.once('close', () => { closed = true; resolve(); }));
      child.on('error', () => {});
      try {
        const page = await until(async () => {
          if (closed) throw Error('browser exited');
          try {
            const port = (await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0].trim();
            const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`, {signal:AbortSignal.timeout(1000)})).json();
            return tabs.find(t => t.type === 'page' && t.url === url);
          } catch { return false; }
        });
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await once(ws,'open',{signal:AbortSignal.timeout(5000)});
        let seq = 0;
        const call = async (method, params = {}) => {
          const id = ++seq;
          const reply = once(ws,'message',{signal:AbortSignal.timeout(10000)});
          ws.send(JSON.stringify({id,method,params}));
          let msg = JSON.parse((await reply)[0].data);
          while (msg.id !== id) msg = JSON.parse((await once(ws,'message',{signal:AbortSignal.timeout(10000)}))[0].data);
          assert.ok(!msg.error && !msg.result?.exceptionDetails);
          return msg.result;
        };
        const evaluate = async expression => (await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
        const schedule = async () => {
          await until(() => evaluate(`document.readyState === 'complete' && !!document.querySelector('[data-tab=agenda][aria-current=page]')`));
          await evaluate(`document.querySelector('[data-tab=schedule]').click()`);
          assert.ok(await evaluate(`!!document.querySelector('#page input[type=file]')`));
        };
        await schedule();
        if (!pass) {
          stage = '文件选择与预览';
          assert.equal(await evaluate(count),0);
          const {root} = await call('DOM.getDocument');
          const {nodeId} = await call('DOM.querySelector',{nodeId:root.nodeId,selector:'#page input[type=file]'});
          await call('DOM.setFileInputFiles',{nodeId,files:[file]});
          const totals = await until(() => evaluate(`(()=>{const m=${status}.match(/预览：(\\d+) 条摘要，展开为 (\\d+) 个有日期课次；尚未保存。/);return m && m.slice(1).map(Number)})()`));
          assert.equal(totals[1],171);
          assert.equal(await evaluate(`document.querySelector('#page [role=status]').nextElementSibling.childElementCount`),171);
          assert.equal(await evaluate(count),0);
          stage = '确认保存';
          await evaluate(`Array.from(document.querySelectorAll('#page button')).find(b=>b.textContent==='保存预览课程' && !b.disabled).click()`);
          assert.match(await evaluate(status),/^已新增 171 门课程/);
          assert.equal(await evaluate(count),171);
          stage = '刷新并进入课表';
          await call('Page.reload',{ignoreCache:true});
          await schedule();
          assert.equal(await evaluate(count),171);
          result = {summaries:totals[0], preview:totals[1], saved:171, refreshed:171};
        } else {
          result.reopened = await evaluate(count);
          assert.equal(result.reopened,171);
        }
        await call('Browser.close');
        await until(() => closed);
      } finally {
        ws?.close();
        if (!closed) { child.kill(); await ended; }
      }
    }
  } finally {
    stage = '清理临时 profile（前一阶段：' + stage + '）';
    // mkdtemp created this exact directory for this run; never delete a supplied path.
    assert.equal(path.dirname(profile),path.resolve(tmpdir()));
    assert.ok(path.basename(profile).startsWith('xingke-xls-ui-'));
    await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:250});
  }
  console.log(JSON.stringify({result:'PASS',...result,temporaryProfileRemoved:true}));
}
run().catch(() => { console.error(JSON.stringify({result:'FAIL',stage})); process.exitCode=1; });
