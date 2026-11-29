const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.textContent = ''; this.value = ''; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(type, fn) { this.events[type] = fn; }
  all(tag) { return [this, ...this.children.flatMap(node => node.all('*'))].filter(node => tag === '*' || node.tag === tag); }
}
function launch(date, storage = new Map(), online = true) {
  let midnight;
  const root = new Element('main'); root.isConnected = true; root.contains = node => root.all('*').includes(node);
  const window = {
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    location: { href: 'https://appassets.androidplatform.net/assets/index.html' },
    addEventListener(type, fn) { window[type] = fn; },
    setTimeout(fn) { midnight = fn; return 1; }, clearTimeout() {},
  };
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [date.getTime()])); } }
  vm.runInNewContext(readFileSync(path.join(__dirname, '../app/src/main/assets/agenda.js'), 'utf8'), { window, document: { createElement: tag => new Element(tag) }, Date: Clock });
  window.Agenda.mount(root);
  let sent = null;
  if (online) {
    const port = { postMessage(value) { sent = value; }, close() {}, set onmessage(fn) { this.handler = fn; }, get onmessage() { return this.handler; } };
    window.message({ source: null, data: 'xingke.quote.v1', ports: [port] });
    return { root, sent: () => sent, respond(value) { port.onmessage({ data: JSON.stringify({ quote: value }) }); }, advance(value) { date = value; midnight(); } };
  }
  return { root, advance(value) { date = value; midnight(); } };
}

test('online Chinese motto replaces fallback and is cached for its local date', () => {
  const storage = new Map();
  const app = launch(new Date(2026, 2, 8, 9), storage);
  assert.equal(app.sent(), 'daily');
  app.respond('今天也要认真生活。');
  assert.equal(app.root.all('blockquote')[0].textContent, '今天也要认真生活。');
  assert.deepEqual(JSON.parse(storage.get('weiran.daily-motto.v1')), { date: '2026-03-08', text: '今天也要认真生活。' });
});

test('daily motto uses cached quote offline and falls back to deterministic local motto', () => {
  const storage = new Map();
  const online = launch(new Date(2026, 2, 8, 9), storage);
  online.respond('心有所向，日复一日。');
  const next = launch(new Date(2026, 2, 8, 18), storage, false);
  assert.equal(next.root.all('blockquote')[0].textContent, '心有所向，日复一日。');
  const tomorrow = launch(new Date(2026, 2, 9, 9), storage, false);
  assert.notEqual(tomorrow.root.all('blockquote')[0].textContent, '心有所向，日复一日。');
});
