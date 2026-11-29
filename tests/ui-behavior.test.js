const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=f=>fs.readFileSync(require.resolve('../app/src/main/assets/'+f),'utf8');

test('leaving weather tab exits preview; page switches animate',()=>{
  const ui=read('ui.js');
  assert.match(ui,/k!=='weather'/);
  assert.match(ui,/xk:weather-preview-end/);
  assert.match(ui,/page-enter/);
});
test('daily motto is prepended above the calendar on Today',()=>{
  const agenda=read('agenda.js');
  assert.match(agenda,/root\.prepend\(daily\)/);assert.match(agenda,/root\.append\(counts\.panel, weather\)/);
  assert.match(read('ui.js'),/window\.Week\.mount\(page,\{todayTable:true/);
});
test('day detail appears only after picking a date; week view keeps per-period clocks',()=>{
  const week=read('week.js');
  assert.match(week,/dayDetailFor\(picked\)/);
  assert.match(week,/let selected=iso\(cursor\), undo=null, picked=null/);
  assert.match(week,/calendar-week-table/);
  assert.match(week,/period-time/);
  assert.match(week,/week-course-button c/);
  assert.match(week,/calendar-day-detail/);
  assert.match(week,/calendar-day-course/);
  assert.doesNotMatch(week,/today-progress/,'the removed top card took its progress bar with it');
});
test('blur slider always works and there is no conflicting opaque-card switch or background-blur',()=>{
  const a=read('appearance.js'), css=read('ui.css');
  assert.match(a,/update\(\{blur:Number\(range\.value\)\}\)/);
  assert.doesNotMatch(a,/使用不透明卡片/);
  assert.doesNotMatch(a,/bgBlur|背景模糊强度/);
  assert.doesNotMatch(css,/--bg-blur/);
  assert.match(a,/documentElement\?\.style\?\.setProperty\?\.\('--blur'/);
});
test('about page carries the voluntary sponsor QR and the thanks list',()=>{
  const a=read('about.js');
  assert.match(a,/sponsor-qr\.png/);
  assert.match(a,/为爱发电/);
  assert.match(a,/Deepseek harness；鹤鹤；清欣/);
  assert.match(a,/自愿/);
});

test('cloud bank, bubble rise, original rain fall and wind chart styling exist',()=>{
  const e=read('effects.css'), a=read('appearance.js'), c=read('charts.js');
  assert.match(e,/xk-cloud-bank/);
  assert.match(e,/xk-bubble-rise/);
  assert.doesNotMatch(e,/xk-rain-fall/);
  assert.match(a,/backdrop-filter/);
  assert.match(c,/wx-windchart/);
  assert.match(e,/xk-particle-fall/);
});

test('the old today/tomorrow card is gone; AI import, theme exclusivity and snow stay',()=>{
  const w=read('week.js'), sc=read('schedule.js'), a=read('appearance.js'), r=read('root-theme.js'), e=read('effects.css');
  assert.doesNotMatch(w,/明日课表/,'the top day card was removed');
  assert.doesNotMatch(w,/next-nav/);
  assert.doesNotMatch(w,/ontouchend/);
  assert.match(w,/timetable-scroll/);
  assert.match(sc,/aiFile\.type = 'file'/);
  assert.match(sc,/const body = binary \? btoa/);
  assert.match(a,/clearTheme/);
  assert.match(a,/removeAttribute\('data-root-theme'\)/);
  assert.match(r,/Appearance\?\.clearTheme/);
  assert.match(e,/xk-snow-spin/);
});

test('weather changes animate between scenes; leaving weather stops weather rendering',()=>{
  const e=read('effects.css'), j=read('effects.js'), u=read('ui.js');
  assert.match(e,/xk-scene-in/);
  assert.match(j,/is-entering/);
  assert.match(j,/sceneTimer = setTimeout\(swap, 430\)/);
  assert.match(u,/weiran:screen/);
  assert.match(j,/weatherScreen/);
});
