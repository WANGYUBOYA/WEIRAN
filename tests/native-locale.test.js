// Offline contracts for Android string resources; no build or emulator needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const main = path.join(__dirname, '../app/src/main');
const read = f => fs.readFileSync(path.join(main, f), 'utf8');
function resources(suffix) {
  const items = Array.from(read(`res/values${suffix}/native_ui.xml`).matchAll(/<string name="(\w+)">([^<]+)<\/string>/g), m => [m[1], m[2]]);
  const result = new Map(items);
  assert.equal(result.size, items.length, 'duplicate string key');
  return result;
}
const zh = resources('');
const placeholders = value => (value.match(/%\d+\$(?:\.\d+)?[dfs]/g) || []).sort();
for (const lang of ['en', 'ru']) test(`${lang}: every native label and format argument is translated`, () => {
  const translated = resources('-' + lang);
  assert.deepEqual([...translated.keys()].sort(), [...zh.keys()].sort());
  for (const [key, value] of translated) {
    assert.doesNotMatch(value, /\p{Script=Han}/u, key);
    assert.deepEqual(placeholders(value), placeholders(zh.get(key)), key);
  }
});
test('all widget receiver labels and preview text resolve through Android resources', () => {
  const manifest = read('AndroidManifest.xml');
  const widgets = manifest.match(/<receiver\b[^>]*Widget"[\s\S]*?<\/receiver>/g) || [];
  assert.equal(widgets.length, 5);
  for (const widget of widgets) {
    assert.ok(zh.has(widget.match(/android:label="@string\/(\w+)"/)[1]));
    assert.match(widget, /android.intent.action.LOCALE_CHANGED/);
  }
  for (const name of ['today_widget','today_compact','today_detail','timeline_widget']) {
    for (const [,label] of read(`res/layout/${name}.xml`).matchAll(/android:text="([^"]+)"/g)) {
      assert.ok(zh.has(label.replace(/^@string\//, '')), `${name}: ${label}`);
    }
  }
});
test('native study UI is localized without translating the model instructions or material', () => {
  const src = read('java/org/hmustudent/pocket/StudyAiActivity.java');
  const prompts = src.match(/String\[\] INSTRUCTIONS = \{[\s\S]*?\};/)[0];
  assert.match(prompts, /用中文总结/);
  assert.match(prompts, /中文问答复习卡/);
  assert.match(prompts, /中文复习计划/);
  assert.doesNotMatch(src.replace(prompts, ''), /\p{Script=Han}/u);
  for (const [,key] of src.matchAll(/R\.string\.(\w+)/g)) assert.ok(zh.has(key), key);
});
