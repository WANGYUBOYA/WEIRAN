const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = path => fs.readFileSync(require.resolve('../app/src/main/' + path), 'utf8');
const java = name => source('java/org/hmustudent/pocket/' + name + '.java');
function cards() {
  const node = tag => ({tag, children: [], appendChild(item) { this.children.push(item); }});
  const doc = {createElement: node, createDocumentFragment: () => node('fragment')};
  const window = {}, box = Object.assign(node('div'), {ownerDocument: doc});
  vm.runInNewContext(source('assets/services.js'), {window});
  window.Services.mount(box);
  return box.children[0].children.filter(x => x.tag === 'section');
}
test('all seven services present an HTTPS webpage first; optional clients are explicit', () => {
  const entries = cards();
  assert.equal(entries.length, 7);
  const webpages = Object.fromEntries(entries.map(card => {
    const [web, client] = card.children.filter(n => n.tag === 'a');
    assert.equal(new URL(web.href).protocol, 'https:');
    assert.equal(new URL(web.href).hash, '');
    if (client && client.className === 'snapshot-link') assert.equal(client.href, 'xingke:card-snapshot'); else if (client) assert.equal(client.href, web.href + '#client');
    return [card.children[0].textContent, web.href];
  }));
  assert.equal(webpages['校园一卡通'], 'https://ydfw.hrbmu.edu.cn/plat/login');
  assert.equal(webpages['超星学习通'], 'https://www.chaoxing.com/');
  assert.equal(webpages['知到智慧树'], 'https://www.zhihuishu.com/');
  assert.equal(webpages['雨课堂'], 'https://www.yuketang.cn/web');
  assert.equal(entries.filter(card => card.children.some(n => n.className === 'client-link')).length, 5);
});
test('native routing and manifest contract keeps the service browser private', () => {
  const manifest = source('AndroidManifest.xml'), launcher = java('ServiceLauncher');
  const activity = manifest.match(/<activity\b[^>]*ServiceBrowserActivity[^>]*\/>/)[0];
  assert.match(activity, /android:exported="false"/);
  assert.match(activity, /android:process=":services"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(launcher, /new Intent\(activity, ServiceBrowserActivity.class\)/);
  assert.ok(!launcher.includes('Intent.ACTION_VIEW'));
  for (const pkg of launcher.matchAll(/pkg = "([^"]+)"/g)) assert.ok(manifest.includes(`android:name="${pkg[1]}"`));
});
test('remote WebView isolation contract: separate storage, no native or file capabilities', () => {
  const browser = java('ServiceBrowserActivity');
  assert.doesNotMatch(browser, /addJavascriptInterface|WebMessagePort|evaluateJavascript|WebViewAssetLoader|onShowFileChooser|\.proceed\(/);
  for (const token of ['setAllowFileAccess(false)', 'setAllowContentAccess(false)', 'MIXED_CONTENT_NEVER_ALLOW', 'setDomStorageEnabled(true)', 'setAcceptCookie(true)', 'setAcceptThirdPartyCookies(web, false)', 'shouldOverrideUrlLoading', 'shouldInterceptRequest', 'setServiceWorkerClient', 'Intent.createChooser', 'web.goBack()']) assert.ok(browser.includes(token), token);
  assert.ok(browser.indexOf('Build.VERSION.SDK_INT < 28') < browser.indexOf('WebView.setDataDirectorySuffix'));
  assert.ok(browser.indexOf('WebView.setDataDirectorySuffix') < browser.indexOf('new WebView(this)'));
});
