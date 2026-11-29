'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const assets = path.resolve(__dirname, '../app/src/main/assets');
const SCHEDULE_KEY = 'hmu-pocket.schedule.v1';
// 2031-09-07 is the Sunday of the fixture week; the clock is frozen so the
// calendar week view is deterministic.
const NOW = [2031, 8, 7, 12];

// Minimal DOM covering what schedule.js and week.js touch when mounted, shared
// browser storage, and the two assets loaded into one context so the calendar
// UI (the only remaining saved-course surface) is actually exercised.
function browser({storage = new Map(), preload, failKey} = {}) {
  class Element {
    constructor(tag) {
      this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; this.style = {}; this.attrs = {};
      this.parent = null; this.className = ''; this.value = ''; this._text = ''; this.disabled = false; this.hidden = false;
      this.classList = {add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false};
    }
    appendChild(child) { if (child.parent) child.remove(); child.parent = this; this.children.push(child); return child; }
    append(...nodes) { for (const node of nodes) if (node) this.appendChild(node); }
    prepend(child) { if (child.parent) child.remove(); child.parent = this; this.children.unshift(child); return child; }
    insertBefore(child, ref) {
      const i = this.children.indexOf(ref); if (child.parent) child.remove();
      child.parent = this; if (i < 0) this.children.push(child); else this.children.splice(i, 0, child);
    }
    remove() { if (!this.parent) return; const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.parent = null; }
    set textContent(text) { this._text = String(text); for (const child of this.children) child.parent = null; this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    get lastElementChild() { return this.children.length ? this.children[this.children.length - 1] : null; }
    setAttribute(name, value) { this.attrs[name] = String(value); this[name] = value; }
    addEventListener(name, fn) { this.events[name] = fn; }
    focus() {}
    *all() { yield this; for (const child of this.children) yield* child.all(); }
  }
  const document = {
    createElement: tag => new Element(tag),
    createTextNode: text => { const node = new Element('#text'); node.textContent = text; return node; },
    querySelectorAll: () => [],
  };
  const window = {XLSX:{read(){}},
    XingkePersonalCalendar: preload,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => { if (key === failKey) throw Error('full'); storage.set(key, value); },
    },
  };
  const FixedDate = class extends Date { constructor(...args) { super(...(args.length ? args : NOW)); } };
  const ctx = vm.createContext({window, document, Date: FixedDate});
  for (const file of ['schedule.js', 'week.js']) vm.runInContext(fs.readFileSync(path.join(assets, file), 'utf8'), ctx);

  const root = new Element('main');
  const all = () => [...root.all()];
  const mount = () => window.Schedule.mount(root);
  const find = (tag, prop, value) => all().find(el => el.tag === tag && (!prop || el[prop] === value));
  const button = name => all().find(el => el.tag === 'button' && el.textContent === name);
  const click = name => { const b = button(name); assert.ok(b, name); if (!b.disabled) b.events.click(); };
  const paste = text => { const input = all().find(el => el.tag === 'textarea'); input.value = text; input.events.input(); };
  // Calendar course blocks are the only saved-course surface left after the
  // "已保存课程" table was removed.
  const course = name => all().find(el => el.tag === 'button' && typeof el.className === 'string' &&
    el.className.includes('week-course-button') && el.textContent.startsWith(name));
  const open = name => { const block = course(name); assert.ok(block, 'calendar block ' + name); block.events.click(); return block; };
  const deleteCourse = name => { open(name); click('删除这门课'); };
  mount();
  return {root, mount, all, find, button, click, paste, course, open, deleteCourse, window, storage};
}

test('文件预览不写入；冲突保留，不把不同日期当每周课',async()=>{
  const b=browser(), a={name:'合成甲',room:'A',day:7,start:1,end:2,date:'2031-09-07',week:1};
  const rows=[a,{...a,name:'合成乙',start:2,end:3},{...a,date:'2031-09-14',week:2}];
  b.window.CalendarImport={MAX_BYTES:100,read:()=>({courses:rows,summaries:2})};
  const file=[...b.root.all()].find(n=>n.type==='file'); file.files=[{size:3,arrayBuffer:async()=>new ArrayBuffer(3)}];
  await file.events.change();
  assert.match(b.root.textContent,/尚未保存/);
  assert.equal(b.button('删除这门课'),undefined,'删除只存在于编辑器，不再有表格行删除按钮');
  assert.equal(b.window.localStorage.getItem(SCHEDULE_KEY),null,'预览不写入本机');
  assert.equal((b.root.textContent.match(/时段冲突/g)||[]).length,2);
  b.click('保存预览课程');await file.events.change();b.click('保存预览课程');assert.match(b.root.textContent,/已新增 0/);
  b.mount();
  // Two grid rows (第1–2节) for the one date that belongs to the shown week;
  // the 09-14 row is a different date and stays out of this week.
  const sameName=[...b.root.all()].filter(el=>el.tag==='button'&&String(el.className).includes('week-course-button')&&el.textContent.startsWith('合成甲'));
  assert.equal(sameName.length,2,'只有本周日期的课渲染在当周');
  assert.ok(b.course('合成乙'));
});

test('示例可预览；修改文本会使旧预览失效', () => {
  const b = browser(); b.click('填入示例'); assert.match(b.root.textContent, /识别到 2 门/);
  b.paste('坏行'); assert.equal(b.button('保存预览课程').disabled, true); b.click('解析预览');
  assert.match(b.root.textContent, /未识别到课程/);
});

test('CSV 双引号、逗号及星期日：课程块按星期落位', () => {
  const b = browser(); b.paste('课程,星期,节次,地点\r\n"内科,进阶",星期天,3,"楼A,""203"""\r\n外科,周五,4,楼B');
  b.click('解析预览'); b.click('保存预览课程');
  const internal = b.course('内科,进阶'); assert.ok(internal, '内科 block');
  assert.match(internal.textContent, /楼A,"203"/);
  assert.match(b.course('外科').textContent, /楼B/);
  const table = b.find('table'); assert.ok(table);
  assert.match(table.textContent, /第3节/);
  assert.match(table.textContent, /第4节/);
});

test('TSV 表头重排、重复行去重、错误按源行号提示', () => {
  const b = browser(); b.paste('教室\t节次\t课程名\t周几\nA\t第2至4节\t英语\t3\n\nA\t2-4\t英语\t三\nX\t4-2\t无效课\t周日');
  b.click('解析预览'); assert.match(b.root.textContent, /第 5 行格式有误/);
  b.click('保存预览课程'); assert.match(b.root.textContent,/已新增 1 门/);
  const block = b.course('英语'); assert.ok(block);
  assert.equal(block.textContent,'英语A');
  const table = b.find('table'); assert.ok(table);
  assert.match(table.textContent, /第2节09:00–09:45/);
  assert.match(table.textContent, /第4节10:55–11:40/);
  b.open('英语');
  assert.equal(b.find('input','aria-label','开始节次').value,'2');
  assert.equal(b.find('input','aria-label','结束节次').value,'4');
  assert.equal(b.find('input','aria-label','地点').value,'A');
});

test('按星期开头的粘贴文本也能识别', () => {
  const b = browser(); b.paste('周四 第5-6节 病理学 实验楼 202'); b.click('解析预览');
  assert.match(b.root.textContent, /病理学 · 周四 · 第5–6节 · 实验楼 202/);
});

test('存储写入失败时保留预览并允许重试', () => {
  const b = browser(); b.click('填入示例'); const set = b.window.localStorage.setItem;
  b.window.localStorage.setItem = () => { throw Error('full'); }; b.click('保存预览课程');
  assert.match(b.root.textContent, /写入本机存储失败/); assert.equal(b.course('人体解剖学'), undefined);
  assert.equal(b.button('保存预览课程').disabled, false, '预览仍在，可重试');
  b.window.localStorage.setItem = set; b.click('保存预览课程'); b.mount(); assert.ok(b.course('人体解剖学'));
});

test('预览不自动保存，确认后重开仍有课，编辑器删除后不再出现', () => {
  const b = browser(); b.paste('病理学 周一 第1-2节 科教楼301'); b.click('解析预览');
  assert.match(b.root.textContent, /科教楼301/); b.mount(); assert.equal(b.course('病理学'), undefined);
  b.paste('病理学 周一 第1-2节 科教楼301'); b.click('解析预览'); b.click('保存预览课程'); b.mount();
  assert.match(b.course('病理学').textContent, /科教楼301/); b.deleteCourse('病理学'); b.mount(); assert.equal(b.course('病理学'), undefined);
});
const key = SCHEDULE_KEY, receipt = 'xingke.personal-calendar.applied.v1';
const a = {name:'Synthetic A',room:'Room',day:1,start:1,end:2,date:'2031-09-01',week:1};
test('personal preload merges without overwriting, never resurrects after deletion and full reload', () => {
  const existing={...a,name:'User entry'}, storage=new Map([[key,JSON.stringify([a,existing])]]);
  const preload=[a,a,{...a,name:'Synthetic B'}], b=browser({storage,preload});
  assert.deepEqual(JSON.parse(storage.get(key)),[a,existing,preload[2]]);
  b.deleteCourse('Synthetic A'); b.mount(); assert.equal(b.course('Synthetic A'),undefined);
  browser({storage,preload}); assert.deepEqual(JSON.parse(storage.get(key)),[existing,preload[2]]);
});
test('corrupt storage or invalid seed is left untouched without marking imported', () => {
  for(const [raw,preload] of [['bad',[a]],['[]',[{}]]]) {
    const storage=new Map([[key,raw]]);browser({storage,preload});assert.equal(storage.get(key),raw);assert.equal(storage.has(receipt),false);
  }
});
test('a failed switch preserves the active legacy list and allows retry; personal seed follows active timetable on restart',()=>{
  const storage=new Map([[key,JSON.stringify([a])]]), b=browser({storage});
  const get=(ui,label)=>[...ui.root.all()].find(el=>el['aria-label']===label);
  get(b,'新课表名称').value='Spring';const write=b.window.localStorage.setItem;
  b.window.localStorage.setItem=(k,v)=>{if(k===key)throw Error('quota');write(k,v)};
  b.click('新建空白课表');assert.match(b.root.textContent,/课表未切换/);assert.deepEqual(JSON.parse(storage.get(key)),[a]);
  b.window.localStorage.setItem=write;b.click('新建空白课表');assert.deepEqual(JSON.parse(storage.get(key)),[]);
  const seed={...a,name:'Seed'};const loaded=browser({storage,preload:[seed]});assert.deepEqual(JSON.parse(storage.get(key)),[seed]);
  const sel=get(loaded,'当前课表');sel.value=sel.children.find(x=>x.textContent==='默认课表').value;sel.events.change();assert.deepEqual(JSON.parse(storage.get(key)),[a]);
});
test('partial storage write locks editing until safe retry; public bootstrap writes nothing', () => {
  const storage=new Map(); browser({storage});assert.equal(storage.size,0);
  browser({storage,preload:[a],failKey:key});assert.equal(storage.size,0);
  const b=browser({storage,preload:[a],failKey:receipt}); b.open('Synthetic A');
  assert.equal(b.button('删除这门课'),undefined,'预导入未完成时编辑被锁定');
  assert.deepEqual(JSON.parse(storage.get(key)),[a]);
  const retry=browser({storage,preload:[a]});assert.equal(storage.get(receipt),'1'); retry.deleteCourse('Synthetic A');
  browser({storage,preload:[a]});assert.deepEqual(JSON.parse(storage.get(key)),[]);
});

test('AI output is only imported when it is a valid course array', () => {
  const b = browser();
  const parse = b.window.Schedule.aiParse;
  const rows = parse('```json\n[{"name":"内科","day":2,"start":1,"end":2,"room":"A101"}]\n```');
  assert.equal(JSON.stringify(rows.map(r => [r.name, r.day, r.start, r.end, r.room])), JSON.stringify([['内科', 2, 1, 2, 'A101']]));
  assert.throws(() => parse('没有数组'), /JSON/);
  assert.throws(() => parse('[{"name":"","day":2,"start":1,"end":2,"room":""}]'), /不合法/);
  assert.throws(() => parse('[{"name":"A","day":8,"start":1,"end":2,"room":""}]'), /不合法/);
  assert.throws(() => parse('[{"name":"A","day":2,"start":1,"end":2,"room":"","date":"2026-09-01"}]'), /教学周/);
});
