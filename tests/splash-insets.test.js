// Offline contracts. The actual OS-rendered splash and IME also need the device matrix.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../app/src/main', name), 'utf8');
const java = name => read(`java/org/hmustudent/pocket/${name}.java`);
const activities = [...read('AndroidManifest.xml').matchAll(/<activity\s[^>]+/g)].map(m => m[0]);

test('only launcher uses starting theme and keeps it through first content setup', () => {
  assert.equal(activities.filter(a => a.includes('@style/XingkeLaunch')).length, 1);
  assert.match(activities.find(a => a.includes('@style/XingkeLaunch')), /\.MainActivity"/);
  const main = java('MainActivity');
  assert.match(main, /super\.onCreate\(state\);/);
  assert.doesNotMatch(main, /setTheme\(R\.style\.XingkeMain\)/);
  assert.ok(main.indexOf('super.onCreate(state);') < main.indexOf('ScreenInsets.setContentView(this, web);'));
  assert.match(main, /getSplashScreen\(\)\.setOnExitAnimationListener/);
});
test('API 31 uses native splash; legacy window and both palettes resolve separately', () => {
  const modern = read('res/values-v31/launch.xml'), legacy = read('res/values/launch.xml');
  assert.match(modern, /android:windowSplashScreenAnimatedIcon">@drawable\/launch_icon</);
  assert.match(modern, /android:windowSplashScreenBackground">@color\/launch_surface</);
  assert.match(legacy, /android:windowBackground">@drawable\/launch_window</);
  assert.doesNotMatch(legacy, /windowSplashScreen/);
  assert.match(read('res/drawable/launch_window.xml'), /android:gravity="center"/);
  const surface = s => s.match(/<color name="launch_surface">(#[0-9A-F]{6})</i)[1];
  assert.notEqual(surface(legacy), surface(read('res/values-night/launch.xml')));
});
test('all registered activities delegate content installation to one inset owner', () => {
  for (const tag of activities) {
    const name = tag.match(/android:name="([^"]+)"/)[1].split('.').pop();
    assert.match(java(name), /ScreenInsets\.setContentView\(this,/, name);
  }
});
test('modern wrapper handles all four edges once, including keyboard and cutout; old decor fits itself', () => {
  const src = java('ScreenInsets');
  assert.match(src, /SDK_INT < 30\)\s*\{\s*activity\.setContentView\(content\);[^}]*return;/);
  assert.match(src, /setDecorFitsSystemWindows\(false\)/);
  assert.match(src, /insets.getInsets\(WindowInsets.Type.systemBars\(\)\s*\| WindowInsets.Type.displayCutout\(\) \| WindowInsets.Type.ime\(\)\)/);
  assert.match(src, /v.setPadding\(safe.left, safe.top, safe.right, safe.bottom\);\s*return WindowInsets.CONSUMED/);
  assert.match(src, /frame.addView\(content\)/);
  assert.doesNotMatch(src, /getPadding\w+\(\)\s*\+/);
});
