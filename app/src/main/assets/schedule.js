(function () {
  'use strict';
  const KEY = 'hmu-pocket.schedule.v1';
  const DAYS = '一二三四五六日';
  const SAMPLE = '课程,星期,节次,地点\n人体解剖学,周一,1-2,教学楼201\n医学统计学,星期三,第3-4节,实验楼302';
  const slots = /^第?\s*(\d{1,2})(?:\s*[-~～至到—–－]\s*(\d{1,2}))?\s*节?$/;
  const cols = [/^(课程名称|课程名|课程|科目)$/, /^(星期几?|周几|上课星期|礼拜)$/, /^(节次|节数|课节|上课节次)$/, /^(地点|教室|上课地点)$/];

  // One course per physical line; quoted fields may contain delimiters and doubled quotes.
  function fields(line, sep) {
    const out = []; let val = '', quoted = false, closed = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted && c === '"' && line[i + 1] === '"') { val += '"'; i++; }
      else if (quoted && c === '"') { quoted = false; closed = true; }
      else if (!quoted && c === sep) { out.push(val.trim()); val = ''; closed = false; }
      else if (!quoted && c === '"' && !val.trim() && !closed) { quoted = true; }
      else if (!quoted && (c === '"' || (closed && c.trim()))) return null;
      else val += c;
    }
    return quoted ? null : out.concat(val.trim());
  }
  function record(name, day, period, room) {
    if (!name || !day || !period) return null;
    const wd = day.replace(/^(?:星期|周|礼拜)\s*/, '').replace('天', '日');
    const d = /^[1-7]$/.test(wd) ? Number(wd) : wd.length === 1 ? DAYS.indexOf(wd) + 1 : 0;
    const m = slots.exec(period), start = m && +m[1], end = m && +(m[2] || m[1]);
    if (!d || !start || end < start || end > 24) return null;
    return { name, day: d, start, end, room: room || '' };
  }
  function parse(text) {
    const courses = [], errors = []; let schema;
    text.split(/\r\n?|\n/).forEach((raw, idx) => {
      if (!raw.trim()) return;
      const line = raw.replace(/^\uFEFF/, '');
      const sep = ['\t', ',', '，'].find(s => line.includes(s));
      let course;
      if (sep) {
        const f = fields(line, sep);
        if (f) {
          const header = cols.map(rx => f.findIndex(cell => rx.test(cell)));
          if (header.slice(0, 3).every(i => i >= 0)) { schema = header; return; }
          if (schema) course = record(...schema.map(i => f[i]));
          else if (f.length >= 3 && f.length <= 4) course = record(...f) || record(f[2], f[0], f[1], f[3]);
        }
      } else {
        const m = /^(.+?)\s*(?:星期|周|礼拜)\s*([一二三四五六日天1-7])\s*(第?\s*\d{1,2}(?:\s*[-~～至到—–－]\s*\d{1,2})?\s*节?)(?:\s+(.+)|$)/.exec(line.trim());
        if (m) course = record(m[1].trim(), m[2], m[3].trim(), (m[4] || '').trim());
        else {
          const first = /^(周|星期|礼拜)([一二三四五六日天1-7])\s*(第?\s*\d{1,2}(?:\s*[-~～至到—–－]\s*\d{1,2})?\s*节?)\s+(\S+)(?:\s+(.+))?$/.exec(line.trim());
          if (first) course = record(first[4], first[2], first[3].trim(), first[5]);
        }
      }
      if (course) courses.push(course); else errors.push(idx + 1);
    });
    return { courses, errors };
  }
  function valid(c) {
    return c && typeof c.name === 'string' && c.name.trim() && typeof c.room === 'string' &&
      (c.date === undefined ? c.week === undefined : typeof c.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date) && Number.isInteger(c.week) && c.week>0) &&
      [c.day,c.start,c.end].every(Number.isInteger) && c.day >= 1 && c.day <= 7 && c.start >= 1 && c.start <= c.end && c.end <= 24;
  }
  // Strict parser for user-supplied AI output: only a JSON array becomes courses,
  // and every row still has to satisfy valid() before it can be previewed or saved.
  function aiParse(raw) {
    const text = String(raw == null ? '' : raw);
    const start = text.indexOf('['), end = text.lastIndexOf(']');
    if (start < 0 || end <= start) throw Error('未找到 JSON 数组，请让 AI 只输出课程数组。');
    let data;
    try { data = JSON.parse(text.slice(start, end + 1)); } catch { throw Error('JSON 解析失败，请让 AI 重新输出。'); }
    if (!Array.isArray(data) || data.length === 0 || data.length > 400) throw Error('课程条数不合理。');
    return data.map(item => {
      const c = {
        name: String(item && item.name != null ? item.name : '').trim().slice(0, 60),
        day: Number(item && item.day), start: Number(item && item.start), end: Number(item && item.end),
        room: String(item && item.room != null ? item.room : '').trim().slice(0, 60)
      };
      if (item && item.date != null && item.date !== '') {
        c.date = String(item.date);
        const w = Number(item.week);
        if (!Number.isInteger(w) || w < 1) throw Error('有日期的课程需要同时给出教学周。');
        c.week = w;
      }
      if (!valid(c)) throw Error('课程字段不合法：' + JSON.stringify(item).slice(0, 80));
      return c;
    });
  }
  const identity = c => JSON.stringify([c.name,c.day,c.start,c.end,c.room,c.date || '',c.week || 0]);
  // Optional local build overlay. Run before any tab reads the legacy array key.
  // Finish the receipt before allowing edits. If its write fails, the next
  // launch can safely replay the merge without resurrecting a subsequent deletion.
  const RECEIPT = 'xingke.personal-calendar.applied.v1';
  let preloadFailed = false;
  function applyPersonal() {
    const incoming = window.XingkePersonalCalendar;
    if (incoming === undefined) return;
    delete window.XingkePersonalCalendar;
    try {
      const storage = window.localStorage;
      if (storage.getItem(RECEIPT) === '1') return;
      const raw = storage.getItem(KEY), saved = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(saved) || !saved.every(valid) || !Array.isArray(incoming) ||
          !incoming.length || incoming.length > 10000 || !incoming.every(c => valid(c) && c.date)) throw Error('format');
      const seen = new Set(saved.map(identity)), next = saved.slice();
      for (const c of incoming) {
        const id = identity(c); if (!seen.has(id)) { seen.add(id); next.push(c); }
      }
      if (next.length !== saved.length) storage.setItem(KEY, JSON.stringify(next));
      storage.setItem(RECEIPT, '1');
    } catch (_) { preloadFailed = true; }
  }
  // The active list always lives at KEY, including edits made by the personal
  // seed. Only inactive lists live in the catalog. On a switch, stage both
  // lists first; a killed WebView can identify the committed side from KEY.
  const CATALOG = 'xingke.timetables.v1';
  function readCatalog() {
    const store=window.localStorage, raw=store.getItem(CATALOG);
    if(raw===null) return {active:0,tables:[{name:'默认课表'}]};
    const data=JSON.parse(raw), rowsOk=r=>Array.isArray(r)&&r.every(valid);
    if(!data || !Array.isArray(data.tables) || !Number.isInteger(data.active) || !data.tables[data.active] ||
      !data.tables.every((t,i)=>t && typeof t.name==='string' && t.name.trim() && (i===data.active && t.rows===undefined || rowsOk(t.rows)))) throw Error('catalog');
    if(data.target!==undefined) {
      if(!Number.isInteger(data.target)||!data.tables[data.target]||!rowsOk(data.tables[data.active].rows)) throw Error('switch');
      const current=store.getItem(KEY) ?? '[]';
      if(current===JSON.stringify(data.tables[data.target].rows)) data.active=data.target;
      else if(data.created) data.tables.pop();
      delete data.tables[data.active].rows; delete data.target; delete data.created;
      store.setItem(CATALOG,JSON.stringify(data));
    }
    return data;
  }
  try { readCatalog(); applyPersonal(); } catch (_) { preloadFailed=true; }
  function conflicts(courses) {
    const occupied = new Map(), hits = new Set();
    for (const c of courses) for (let i=c.start;i<=c.end;i++) {
      const k=c.day+':'+i; if(!occupied.has(k)) occupied.set(k,new Map());
      const dates=occupied.get(k), date=c.date||'';
      const sets=date?[dates.get(''),dates.get(date)]:Array.from(dates.values());
      for(const set of sets) if(set) for(const other of set) if(other!==identity(c)) { hits.add(other); hits.add(identity(c)); }
      if(!dates.has(date)) dates.set(date,new Set()); dates.get(date).add(identity(c));
    }
    return hits;
  }
  function proposeMove(rows, course, target) {
    if (!Array.isArray(rows) || !rows.every(valid) || !course || !rows.some(c=>identity(c)===identity(course)) || !target ||
        !Number.isInteger(target.day) || target.day < 1 || target.day > 7 ||
        !Number.isInteger(target.start) || !Number.isInteger(target.end) || target.start < 1 ||
        target.end < target.start || target.end > 24 ||
        (target.date !== undefined && (typeof target.date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(target.date))))
      return {ok:false, reason:'目标日期或节次无效。'};
    const current=rows.find(c=>identity(c)===identity(course));
    if(target.date && !Number.isInteger(target.week) && !Number.isInteger(current.week)) return {ok:false, reason:'改到具体日期需要教学周，请先在编辑中填写教学周。'};
    const moved={...current,day:target.day,start:target.start,end:target.end};
    if(target.date) { moved.date=target.date; if(Number.isInteger(target.week)&&target.week>0)moved.week=target.week;else delete moved.week; }
    else { delete moved.date; delete moved.week; }
    const others=rows.filter(c=>identity(c)!==identity(current));
    const conflicts=others.filter(c=>(c.date===moved.date || (!c.date && !moved.date && c.day===moved.day) ||
      (!c.date && moved.date && c.day===moved.day) || (c.date && !moved.date && c.day===moved.day)) && c.start<=moved.end && moved.start<=c.end);
    const before=rows.map(c=>({...c})), after=rows.map(c=>identity(c)===identity(current)?moved:{...c});
    return {ok:true, moved, conflicts, before, after};
  }
  function commitMove(proposal) {
    if(!proposal || !proposal.ok || !Array.isArray(proposal.after) || !proposal.after.every(valid)) return false;
    try { window.localStorage.setItem(KEY,JSON.stringify(proposal.after)); syncWidget(); return true; } catch { return false; }
  }
  function restoreSnapshot(snapshot) {
    if(!Array.isArray(snapshot)||!snapshot.every(valid))return false;
    try { window.localStorage.setItem(KEY,JSON.stringify(snapshot)); syncWidget(); return true; } catch { return false; }
  }
  // Send only clipped, displayable schedule fields; never expose Web storage or a generic native API.
  let widgetPort;
  function syncWidget() {
    if (!widgetPort) return;
    let payload = 'unavailable';
    try {
      const raw = window.localStorage.getItem(KEY), courses = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(courses) || !courses.every(valid)) throw Error('format');
      const clip = s => s.replace(/[\r\n\t]/g, ' ').slice(0, 48);
      const entries=courses.map(c=>({name:clip(c.name),room:clip(c.room),day:c.day,start:c.start,end:c.end,...(c.date?{date:c.date}:{})}));
      let clocks={}; try { clocks=readClocks(); } catch { /* Course rows still work without clock settings. */ }
      const json=JSON.stringify({v:2,courses:entries,clocks}); if(json.length<=524288) payload=json;
    } catch (_) { /* keep the original Web storage untouched */ }
    try { widgetPort.postMessage(payload); } catch (_) { widgetPort = null; }
  }
  if (typeof window.addEventListener === 'function') window.addEventListener('message', event => {
    if (window.location.href !== 'https://appassets.androidplatform.net/assets/index.html' ||
        event.data !== 'xingke.widget.v1' || event.ports.length !== 1 || event.source) return;
    if (widgetPort) widgetPort.close();
    widgetPort = event.ports[0]; syncWidget();
  });
  function addWidgetSettings(box) {
    const note = document.createElement('p');
    note.textContent='添加或移除小部件：长按桌面空白处，进入系统小部件选择器。已添加的小部件继续显示保存的课程；清除应用数据会删除课表和小部件缓存。';
    box.appendChild(note);
  }
  function describe(c) {
    return (c.date ? c.date + ' · 第' + c.week + '周 · ' : '') + '周' + DAYS[c.day - 1] + ' · 第' + c.start + (c.end === c.start ? '' : '–' + c.end) + '节 · ' + (c.room || '地点待定');
  }
  function node(parent, tag, text) {
    const el = document.createElement(tag); if (text) el.textContent = text; parent.appendChild(el); return el;
  }
  const CLOCK_KEY='xingke.period-clock.v1';
  const isTime=s=>typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  const DEFAULT_CLOCKS=Object.freeze({'1':['08:10','08:55'],'2':['09:00','09:45'],'3':['10:05','10:50'],'4':['10:55','11:40'],'5':['13:30','14:15'],'6':['14:20','15:05'],'7':['15:25','16:10'],'8':['16:15','17:00'],'9':['18:00','18:45']});
  function readClocks() {
    const raw=window.localStorage.getItem(CLOCK_KEY); if(raw===null) return {...DEFAULT_CLOCKS};
    const data=JSON.parse(raw);
    if(!data || typeof data!=='object' || Array.isArray(data) || !Object.entries(data).every(([p,t])=>/^(?:[1-9]|1\d|2[0-4])$/.test(p) && (t===null || Array.isArray(t) && t.length===2 && t.every(isTime) && t[0]<t[1]))) throw Error('format');
    const effective={...DEFAULT_CLOCKS};
    for(const [p,t] of Object.entries(data)){if(t===null)delete effective[p];else effective[p]=t;}
    return effective;
  }
  // Native file channel lives at module scope: the host posts the port when the
  // page finishes loading, which can happen before 我的课表 is ever opened.
  let filePort = null, fileHandler = null, pendingPick = false;
  if (typeof window.addEventListener === 'function') window.addEventListener('message', event => {
    if (event.data !== 'xingke.filepick.v1' || !event.ports || event.ports.length !== 1) return;
    filePort = event.ports[0];
    if (pendingPick) { pendingPick = false; try { filePort.postMessage('pick'); } catch (_) { } }
    filePort.onmessage = async messageEvent => {
      if (!fileHandler) return;
      let payload; try { payload = JSON.parse(messageEvent.data); } catch (_) { return; }
      fileHandler(payload);
    };
  });
  window.WeiranFile = message => { if (fileHandler) fileHandler(message); };
  function requestFile() {
    if (filePort) { try { filePort.postMessage('pick'); return true; } catch (_) { filePort = null; } }
    // No port yet: drive the picker through a URL the host intercepts.
    try { window.location.href = 'xingke:import'; return true; } catch (_) { }
    // Ask the host to re-post the channel through the widget bridge, then pick as soon as it lands.
    pendingPick = true;
    try { widgetPort && widgetPort.postMessage('file:port'); } catch (_) { }
    setTimeout(() => { if (pendingPick) { pendingPick = false; } }, 3000);
    return true;
  }
  function mount(element) {
    element.textContent = '';
    function button(parent, label, fn) {
      const b = node(parent, 'button', label); b.type = 'button'; b.addEventListener('click', fn); return b;
    }
    const imp = node(element, 'section'); node(imp, 'h2', '本地导入');
    node(imp, 'p', '每行一门课，按「课程 星期 节次 地点」粘贴；也可直接粘贴表格或 CSV。地点可留空。');
    const input = node(imp, 'textarea'); input.rows = 5; input.placeholder = '例如：生理学 周二 第3-4节 教学楼101'; input.setAttribute('aria-label', '课表文本');
    const aiSec = node(element, 'section'); node(aiSec, 'h2', 'AI 辅助导入（自备服务）');
    node(aiSec, 'p', '把课表文本或导出的 CSV 粘贴进来，交给你自己配置的 AI 整理成课程数组；只有点击解析时才会发送这段文字，结果先预览，确认后才写入本机。');
    const aiFields = node(aiSec, 'div'); aiFields.className = 'timetable-controls';
    const aiEndpoint = labeled(aiFields, '接口地址', 'input'); aiEndpoint.type = 'url'; aiEndpoint.placeholder = 'https://api.openai.com/v1/chat/completions'; aiEndpoint.value = window.localStorage.getItem('weiran.ai.endpoint') || '';
    const aiModel = labeled(aiFields, '模型', 'input'); aiModel.type = 'text'; aiModel.placeholder = 'gpt-4o-mini'; aiModel.value = window.localStorage.getItem('weiran.ai.model') || '';
    const aiKey = labeled(aiFields, 'API Key（仅本次使用，不保存）', 'input'); aiKey.type = 'password'; aiKey.autocomplete = 'off';
    const aiText = node(aiSec, 'textarea'); aiText.rows = 5; aiText.placeholder = '粘贴课表文本或 CSV，例如：课程,星期,节次,地点';
    const aiFileLabel = node(aiSec, 'label', '附加任意文件（文本直接读入，二进制转 Base64）'); const aiFile = node(aiFileLabel, 'input'); aiFile.type = 'file'; aiFile.accept = '';
    aiFile.addEventListener('change', async () => {
      const file = aiFile.files && aiFile.files[0]; aiFile.value = ''; if (!file) return;
      if (file.size > 2 * 1024 * 1024) { aiStatus.textContent = '文件超过 2 MiB，请先拆分。'; return; }
      try {
        const buffer = await file.arrayBuffer();
        const view = new Uint8Array(buffer);
        const binary = view.some(byte => byte === 0);
        const body = binary ? btoa(String.fromCharCode(...view.subarray(0, 512 * 1024)))
                            : new TextDecoder('utf-8', { fatal: false }).decode(view);
        aiText.value = '【文件：' + file.name + ' · ' + view.length + ' 字节' + (binary ? ' · Base64（截断到 512 KiB）' : '') + '】\n' + body;
        aiStatus.textContent = '已附加 ' + file.name + '（' + view.length + ' 字节），确认后点「用 AI 解析」。';
      } catch (error) {
        aiStatus.textContent = '读取文件失败：' + (error && error.message ? error.message : error);
      }
    });
    const aiConsent = node(aiSec, 'label'); const aiConsentBox = node(aiConsent, 'input'); aiConsentBox.type = 'checkbox'; node(aiConsent,'span',' 我同意把上面的文字发送给该 AI 服务');
    const aiStatus = node(aiSec, 'p'); aiStatus.setAttribute('role', 'status');
    button(aiSec, '用 AI 解析', async () => {
      const endpoint = aiEndpoint.value.trim(), model = aiModel.value.trim(), key = aiKey.value.trim();
      if (!/^https:\/\/[^\s]+$/i.test(endpoint)) { aiStatus.textContent = '请填写 https 接口地址。'; return; }
      if (!model) { aiStatus.textContent = '请填写模型名。'; return; }
      if (!aiConsentBox.checked) { aiStatus.textContent = '请先勾选同意发送。'; return; }
      const text = aiText.value.trim();
      if (!text) { aiStatus.textContent = '请先粘贴课表文本。'; return; }
      try { window.localStorage.setItem('weiran.ai.endpoint', endpoint); window.localStorage.setItem('weiran.ai.model', model); } catch { }
      aiStatus.textContent = '正在请求 AI…';
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(endpoint, {
          method: 'POST', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
          body: JSON.stringify({ model, temperature: 0, messages: [
            { role: 'system', content: '你是课表整理助手。只输出 JSON 数组，不要解释。元素字段：name 课程名, day 1-7（周一=1）, start 开始节次, end 结束节次, room 地点, 有具体日期时再加 date（YYYY-MM-DD）和 week（教学周）。不要编造不存在的课。' },
            { role: 'user', content: text } ] })
        });
        clearTimeout(timer);
        if (!response.ok) { aiStatus.textContent = 'AI 服务返回 HTTP ' + response.status + '。'; return; }
        const body = await response.json();
        const raw = body?.choices?.[0]?.message?.content ?? body?.output_text ?? '';
        const courses = aiParse(raw);
        pending = courses; pendingClocks = null; showDraft();
        aiStatus.textContent = 'AI 已解析 ' + courses.length + ' 门课程，请核对下方预览后保存。';
      } catch (error) {
        clearTimeout(timer);
        aiStatus.textContent = error && error.name === 'AbortError' ? '请求超时，请重试。' : '解析失败：' + (error && error.message ? error.message : error);
      }
    });
    let saved = [], pending = [], pendingClocks = null, today = false, locked = false;
    // One visible local-import entry: the host picks bytes when the channel exists,
    // otherwise the same button falls back to the hidden <input type=file>.
    const file = node(imp, 'input'); file.type = 'file'; file.accept = '.xls,application/vnd.ms-excel';
    file.hidden = true; file.setAttribute('aria-hidden', 'true');
    fileHandler = async message => {
      if (message.state === 'error') { status.textContent = '无法读取所选文件：' + (message.reason || '未知原因') + '。可改用粘贴导入或 AI 导入。'; return; }
      if (message.state !== 'ok' || !message.base64) return;
      const raw = atob(message.base64), bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      reset();
      await importBuffer(bytes.buffer, message.name || 'file.xls', message.size || bytes.length, revision);
    };
    const nativePick = button(imp, '选择课表文件（本地导入）', () => {
      requestFile(); status.textContent = '正在打开系统文件选择…';
    });
    const versionTag = node(imp, 'small', '导入组件 v' + (window.CAMPUS?.version || '?'));
    versionTag.className = 'import-version';
    let revision=0;
    function ensureXlsx(){
      if(window.XLSX && typeof window.XLSX.read==='function') return Promise.resolve(window.XLSX);
      return new Promise((resolve,reject)=>{
        const el=document.createElement('script');
        el.src='vendor/xlsx-0.20.3.full.min.js';
        el.onload=()=>resolve(window.XLSX);
        el.onerror=()=>reject(new Error('表格解析库加载失败（vendor/xlsx-0.20.3.full.min.js）'));
        const host=document.head||document.body;
        if(!host){ reject(new Error('环境缺少文档节点')); return; }
        host.appendChild(el);
      });
    }
    async function importBuffer(buffer,name,size,run){
      try {
        input.value=''; if(size>window.CalendarImport.MAX_BYTES) throw Error('文件超过 16 MiB。');
        if(!buffer||!buffer.byteLength) throw Error('读取到的内容为空（'+size+' 字节）');
        const lib=window.XLSX;
        const result=window.CalendarImport.read(buffer,lib); pending=result.courses; pendingClocks=result.clocks||null;
        if (aiText) aiText.value = pending.map(c => [c.name, c.room || '', c.day, c.start, c.end, c.date || '', c.week || ''].join(', ')).join('\n');
        status.textContent='预览：'+result.summaries+' 条摘要，展开为 '+pending.length+' 个有日期课次；尚未保存。';
        showDraft();
      } catch(e) {
        if(run!==revision) return;
        let hint='导入失败：'+(e&&e.message?e.message:'未知原因')+'。';
        try {
          const wb=window.XLSX.read(buffer,{type:'array'});
          const rows=window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
          if(rows&&rows.length&&aiText){
            aiText.value=rows.map(r=>r.map(v=>String(v==null?'':v)).join('\t')).join('\n');
            hint+='已把表格内容放进「AI 辅助导入」文本框，可交给 AI 整理。';
          }
        } catch(_) { hint+='可另存为 .xls 或把表格文本粘贴到下方「AI 辅助导入」。'; }
        status.textContent=hint;
      }
    }
    file.addEventListener('change',async()=>{
      reset(); const run=revision, f=file.files && file.files[0]; file.value=''; if(!f) return;
      let buffer;
      try {
        if(!f.size){ status.textContent='这个文件是空的（0 字节），请重新选择。'; return; }
        buffer = typeof f.arrayBuffer==='function' ? await f.arrayBuffer()
          : await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('读取失败'));r.readAsArrayBuffer(f);});
      } catch(error){ status.textContent='读取文件失败：'+(error&&error.message||error); return; }
      if(run!==revision) return;
      await importBuffer(buffer,f.name,f.size,run);
    });
    button(imp, '填入示例', () => { input.value = SAMPLE; preview(); });
    button(imp, '解析预览', preview);
    const save = button(imp, '保存预览课程', () => {
      if (!pending.length) return;
      const key = identity;
      const seen = new Set(saved.map(key)); const next = saved.slice();
      for (const c of pending) if (!seen.has(key(c))) { seen.add(key(c)); next.push(c); }
      const added = next.length - saved.length;
      if (commit(next)) { const clockError=pendingClocks && Object.keys(pendingClocks).length && !saveClocks({...clocks,...pendingClocks}); input.value = ''; reset(); status.textContent = clockError?'课程已保存，但节次时间写入失败；原有时间保持不变。':'已新增 ' + added + ' 门课程，重复项已跳过。'; }
    });
    save.disabled = true;
    const status = node(imp, 'p'); status.setAttribute('role', 'status');
    const draft = node(imp, 'div');
    const section = node(element, 'section'); node(section, 'h2', '我的课表');
    const manager=node(section,'div'); manager.className='timetable-controls';
    function labeled(parent,title,tag){const el=node(node(parent,'label',title),tag);el.setAttribute('aria-label',title);return el;}
    const selector=labeled(manager,'当前课表','select'), newName=labeled(manager,'新课表名称','input');
    newName.maxLength=80;
    const create=button(manager,'新建空白课表',()=>{
      const name=newName.value.trim();
      if(!name || catalog.tables.some(t=>t.name===name)){managerStatus.textContent='请输入不同的课表名称。';return;}
      switchTable(catalog.tables.length,name);
    });
    const managerStatus=node(section,'p');managerStatus.setAttribute('role','status');
    let catalog;
    function populate(){selector.textContent='';catalog.tables.forEach((t,i)=>{
      const opt=node(selector,'option',t.name);opt.value=String(i);if(i)opt.setAttribute('translate','no');
    });selector.value=String(catalog.active);}
    selector.addEventListener('change',()=>switchTable(Number(selector.value)));
    function switchTable(target,name){
      if(locked || target===catalog.active)return;
      const store=window.localStorage, tables=catalog.tables.slice();tables[catalog.active]={...tables[catalog.active],rows:saved};
      if(name)tables.push({name,rows:[]});
      const rows=tables[target].rows, staged={active:catalog.active,target,tables,created:!!name};
      try {
        store.setItem(CATALOG,JSON.stringify(staged));
        try{store.setItem(KEY,JSON.stringify(rows));}catch(err){store.setItem(CATALOG,JSON.stringify(catalog));throw err;}
      } catch {selector.value=String(catalog.active);managerStatus.textContent='写入失败，课表未切换。';return;}
      tables[target]={name:tables[target].name};catalog={active:target,tables};
      // The staged copy is recoverable. Disallow further edits until finalized.
      try{store.setItem(CATALOG,JSON.stringify(catalog));}catch{locked=true;}
      closeEditor(false);saved=rows;input.value='';newName.value='';today=false;reset();populate();managerStatus.textContent='';
      if(locked){selector.disabled=create.disabled=true;managerStatus.textContent='读取本机课表失败。为保留原有数据，本次仅支持预览。';}
      syncWidget();render();
    }
    let clocks={};
    const settings=node(section,'details'); settings.className='timetable-settings'; node(settings,'summary','设置节次对应时间');
    node(settings,'p','默认：第1节 08:10–08:55，第2节 09:00–09:45，第3节 10:05–10:50，第4节 10:55–11:40，第5节 13:30–14:15，第6节 14:20–15:05，第7节 15:25–16:10，第8节 16:15–17:00，第9节 18:00–18:45。可按自己作息修改；清空起止时间后保存，可移除该节设置。');
    const controls=node(settings,'div'); controls.className='timetable-controls';
    function field(title,tag){const el=node(node(controls,'label',title),tag); el.setAttribute('aria-label',title); return el;}
    const period=field('节次','select');
    for(let i=1;i<=24;i++) node(period,'option','第'+i+'节').value=String(i);
    period.value='1'; const start=field('开始时间','input'), end=field('结束时间','input'); start.type=end.type='time';
    const clockStatus=node(settings,'p'); clockStatus.setAttribute('role','status');
    function saveClocks(next){try{const stored={...next};for(const p of Object.keys(DEFAULT_CLOCKS))if(!Object.hasOwn(next,p))stored[p]=null;window.localStorage.setItem(CLOCK_KEY,JSON.stringify(stored));clocks=next;syncWidget();render();return true;}catch{return false;}}
    function loadPeriod(){const times=clocks[period.value]||['','']; start.value=times[0]; end.value=times[1];}
    period.addEventListener('change',()=>{loadPeriod();clockStatus.textContent='';});
    const clockSave=button(controls,'保存时段',()=>{
      const next={...clocks}, p=period.value, a=start.value, b=end.value;
      if(!a && !b) delete next[p];
      else if(!isTime(a)||!isTime(b)||a>=b){clockStatus.textContent='请输入完整的起止时间，结束时间须晚于开始时间。'; return;}
      else {
        if(Object.entries(next).some(([k,t])=>(+k<+p && t[1]>a)||(+k>+p && t[0]<b))){clockStatus.textContent='与其他节次时间重叠或顺序相反，请核对。';return;}
        next[p]=[a,b];
      }
      if(!saveClocks(next)){clockStatus.textContent='写入失败，时间设置未变更。';return;}
      clockStatus.textContent='已保存第'+p+'节的时间设置。';
    });
    try{clocks=readClocks();loadPeriod();}catch{clockSave.disabled=true; clockStatus.textContent='时间设置读取失败，已保留原数据。';}
    const add=button(section,'添加课程',()=>openEditor(null,add));
    const editor=node(section,'div');let editing,opener;
    function closeEditor(focus){editor.textContent='';editing=undefined;if(focus)opener?.focus?.();opener=null;}
    function openEditor(c,trigger){
      if(locked)return;closeEditor(false);editing=c;opener=trigger;
      node(editor,'h3',c?'编辑课程':'添加课程');
      const form=node(editor,'form'), fields=node(form,'div');fields.className='timetable-controls';
      function entry(label,type,value){const el=labeled(fields,label,'input');el.type=type;el.value=String(value);return el;}
      const title=entry('课程名称','text',c?.name||''), day=labeled(fields,'星期','select');
      [...DAYS].forEach((d,i)=>node(day,'option','周'+d).value=String(i+1));day.value=String(c?.day||1);
      const first=entry('开始节次','number',c?.start||1),last=entry('结束节次','number',c?.end||1);
      first.min=last.min='1';first.max=last.max='24';
      const room=entry('地点','text',c?.room||''), date=entry('上课日期（每周课留空）','date',c?.date||''),week=entry('教学周（有日期时填写）','number',c?.week||'');week.min='1';
      const msg=node(form,'p');msg.setAttribute('role','status');
      function submit(){
        const next={name:title.value.trim(),day:+day.value,start:+first.value,end:+last.value,room:room.value.trim()};
        if(!valid(next)){msg.textContent='请输入课程名和有效节次（1–24）。';return;}
        if(date.value || week.value || date.validity?.badInput || week.validity?.badInput){
          const d=new Date(date.value+'T00:00:00Z');
          if(!/^\d{4}-\d{2}-\d{2}$/.test(date.value)||date.value.startsWith('0000')||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==date.value || (d.getUTCDay()||7)!==next.day || !Number.isSafeInteger(+week.value)||+week.value<1){msg.textContent='请输入有效日期及对应星期、教学周；每周课请留空日期和教学周。';return;}
          next.date=date.value;next.week=+week.value;
        }
        if(saved.some(x=>x!==c && identity(x)===identity(next))){msg.textContent='相同课程已存在。';return;}
        if(commit(c?saved.map(x=>x===c?next:x):saved.concat(next))){closeEditor(false);add.focus?.();status.textContent='已保存课程。';}
        else msg.textContent=status.textContent;
      }
      button(fields,'保存课程',submit);button(fields,'取消编辑',()=>closeEditor(true));
      if(c){const del=button(fields,'删除这门课',()=>{ if(commit(saved.filter(x=>x!==c))){closeEditor(false);status.textContent='已删除：'+c.name;} });del.disabled=locked;}
      form.addEventListener('submit',e=>{e.preventDefault();submit();});
      form.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeEditor(true);}else if(e.key==='Enter' && e.target.tagName==='INPUT'){e.preventDefault();submit();}});
      title.focus?.();
    }
    node(section,'p','在日历上点课程可编辑，点日期查看当天课表；长按可拖动改期。');
    let showTable=false;
    const calendarHost=node(section,'div');
    let refreshCalendar=null;
    function reset() { revision++; pending = []; pendingClocks = null; draft.textContent = ''; status.textContent = ''; save.disabled = true; }
    input.addEventListener('input', reset);
    function preview() {
      reset(); const result = parse(input.value); pending = result.courses;
      status.textContent = (pending.length ? '预览：识别到 ' + pending.length + ' 门课程。' : '未识别到课程，请参考示例检查星期和节次。') +
        (result.errors.length ? ' 第 ' + result.errors.join('、') + ' 行格式有误，将跳过。' : '');
      showDraft();
    }
    function showDraft() {
      const hits=conflicts(saved.concat(pending));
      pending.forEach(c => node(draft, 'p', c.name + ' · ' + describe(c)+(hits.has(identity(c))?' · 时段冲突，请核对':'')));
      save.disabled = !pending.length || locked;
    }
    function commit(next) {
      if (locked) return false;
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); }
      catch (_) { status.textContent = '写入本机存储失败，请检查可用空间再试；课程未变更。'; return false; }
      saved = next; syncWidget(); render(); return true;
    }
    function render() {
      if(refreshCalendar)refreshCalendar(saved,clocks);
      if(calendarHost && section.lastElementChild!==calendarHost) section.appendChild(calendarHost);
    }
    try {
      const raw = window.localStorage.getItem(KEY); const data = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(data) || !data.every(valid)) throw new Error('format'); saved = data;
      catalog=readCatalog();populate();
    } catch (_) { locked = true; node(section, 'p', '读取本机课表失败。为保留原有数据，本次仅支持预览。'); }
    if (preloadFailed) { locked = true; node(section, 'p', '个人课表尚未完成导入。本次仅预览；请检查本机存储后重新打开应用。'); }
    selector.disabled=create.disabled=newName.disabled=add.disabled=locked;
    render();
    if(window.Week?.mount)refreshCalendar=window.Week.mount(calendarHost,{title:'课程日历（点日期看当天，点课程编辑）',initialView:'week',onEdit:c=>{const current=saved.find(x=>identity(x)===identity(c));if(current)openEditor(current,add);}});
  }
  window.Schedule = { mount, addWidgetSettings, readClocks, valid, proposeMove, commitMove, restoreSnapshot, aiParse };
})();
