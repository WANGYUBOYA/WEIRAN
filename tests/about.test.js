const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.attrs = {}; this.textContent = ''; this.hidden = false; }
  append(...nodes) { this.children.push(...nodes); }
  after(node) { this.parent?.append(node); }
  setAttribute(key, value) { this.attrs[key] = value; }
  addEventListener(type, fn) { this.events[type] = fn; }
  all(tag) { return [this, ...this.children.flatMap(node => node.all('*'))].filter(node => tag === '*' || node.tag === tag); }
}

test('About identifies configured developer and uses packaged avatar with one GitHub contact easter egg', () => {
  const root = new Element('main');
  const window = { CAMPUS: { author: 'Wang Yu', githubUsername: 'wangyuboya', repository: 'wangyuboya/weiran' }, show() {} };
  const context = { window, document: { createElement: tag => { const node = new Element(tag); node.parent = root; return node; } }, localStorage: { getItem: () => null }, setTimeout, clearTimeout };
  vm.runInNewContext(readFileSync(path.join(__dirname, '../app/src/main/assets/about.js'), 'utf8'), context);
  window.About.mount(root);
  const images = root.all('img');
  assert.equal(images.length, 2);
  assert.equal(images[0].src, 'developer-avatar.png');
  assert.equal(images[1].src, 'sponsor-qr.png');
  assert.match(root.all('*').map(node => node.textContent).join(' '), /为爱发电/);
  assert.match(root.all('*').map(node => node.textContent).join(' '), /Deepseek harness；鹤鹤；清欣/);
  assert.match(root.all('*').map(node => node.textContent).join(' '), /wangyuboya/);
  assert.equal(root.all('a').filter(link => /github\.com\/wangyuboya/.test(link.href)).length, 3);
  assert.equal(root.all('*').filter(node => /作者与开发者|联系开发者/.test(node.textContent)).length >= 2, true);
});
