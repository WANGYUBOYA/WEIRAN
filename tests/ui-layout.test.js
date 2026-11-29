const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(require.resolve('../app/src/main/assets/'+p),'utf8');

test('page cannot drift sideways and sub-scrollers own their overflow',()=>{
  const css=read('ui.css');
  assert.match(css,/html, body \{max-width:100%; overflow-x:hidden\}/);
  assert.match(css,/#page, main \{min-width:0; max-width:100%\}/);
  assert.match(css,/\.timetable-scroll, \.wx-scroll \{max-width:100%; overflow-x:auto/);
  assert.match(css,/section, \.card, nav, header \{min-width:0\}/);
  assert.match(css,/\.next-head h2 \{overflow-wrap:anywhere\}/);
});

test('wide screens clamp the column and the bottom dock to the same width',()=>{
  const ui=read('ui.css'), dock=read('bottom-nav.css');
  assert.match(ui,/#page \{max-width:680px; margin-inline:auto\}/);
  const dockWidth=/max-width:\s*(\d+)px/.exec(dock);
  assert.ok(dockWidth && Number(dockWidth[1])>=680,'dock never narrower than the content column');
  assert.match(dock,/position:\s*fixed/);
  assert.match(dock,/left:\s*max\(4px, env\(safe-area-inset-left, 0px\)\)/);
  assert.match(dock,/right:\s*max\(4px, env\(safe-area-inset-right, 0px\)\)/);
  assert.match(dock,/grid-template-columns:\s*repeat\(5, minmax\(0, 1fr\)\)/);
});

test('small screens keep cards and week headers inside the viewport',()=>{
  const ui=read('ui.css');
  assert.match(ui,/@media \(max-width:420px\)/);
  assert.match(ui,/#weather-home \{inset-block-start:4px/); // header badge drops below the title
  assert.match(ui,/\.week-course-button \{font-size:\.72rem/);
});