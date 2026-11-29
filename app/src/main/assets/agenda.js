(() => {
  'use strict';
  const mottos = [
    '把难题折成一页，今天先读懂一行。', '笔记的留白，是给明天的疑问预留的座位。',
    '给自己一节课的时间，只和一个问题相处。', '忙乱时先写下第一步，让纸替你记住其余的路。',
    '答错的地方，是知识刚刚露出线头的地方。', '走慢一点，也能听见新想法敲门。',
    '复习不是回到原点，是带着新问题再走一圈。', '别急着填满书页，先圈住真正好奇的那一句。',
    '把昨天没懂的词写在今天的页首。', '把课间还给窗外，也把清醒留给下一页。',
    '累的时候换一支笔，也可以先停一停。', '今天多问一个为什么，明天就少背一条结论。'
  ];
  function el(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  // UTC is only an ordinal coordinate for civil dates, never the user's time zone.
  function dayNumber(year, month, day) {
    const stamp = new Date(0);
    stamp.setUTCFullYear(year, month - 1, day);
    return stamp.getUTCMonth() === month - 1 && stamp.getUTCDate() === day ? stamp.getTime() / 86400000 : NaN;
  }
  function today() {
    const now = new Date();
    return dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
  const mottoKey = 'weiran.daily-motto.v1';
  const mottoTimeout = 6500;
  const key = 'xingke.agenda.countdowns.v1';
  const kinds = { exam: '考试', holiday: '假期' };
  function parseDay(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const [y, m, d] = value.split('-').map(Number);
    return y > 0 ? dayNumber(y, m, d) : NaN;
  }
  function valid(row) {
    return row && (row.kind === 'exam' || row.kind === 'holiday') && typeof row.name === 'string' &&
      row.name.trim().length > 0 && row.name.length <= 60 && Number.isFinite(parseDay(row.date));
  }
  const leads = new Map([[0,'准时'],[5,'提前 5 分钟'],[15,'提前 15 分钟'],[30,'提前 30 分钟'],[60,'提前 1 小时'],[1440,'提前 1 天']]);
  let port, waitingAsk = false, feedback = () => {};
  function reminder(row) {
    if (!row.id || !/^\d\d:\d\d$/.test(row.time) || !leads.has(row.lead)) return null;
    const date = new Date(row.date + 'T' + row.time + ':00');
    if (date.getHours() !== Number(row.time.slice(0,2)) || date.getMinutes() !== Number(row.time.slice(3))) return null;
    return { id:row.id, title:row.name, at:date.getTime() - row.lead * 60000 };
  }
  function sync(ask = false) {
    waitingAsk = waitingAsk || ask;
    if (!port) return;
    try {
      const records = JSON.parse(window.localStorage.getItem(key) || '[]');
      port.postMessage(JSON.stringify({ rows:records.filter(valid).map(reminder).filter(Boolean), ask:waitingAsk }));
      waitingAsk = false;
    } catch { feedback('提醒尚未同步，请重新打开应用重试。'); }
  }
  window.addEventListener('message', event => {
    if (window.location.href !== 'https://appassets.androidplatform.net/assets/index.html' || event.source || event.data !== 'xingke.reminders.v1' || event.ports.length !== 1) return;
    port?.close(); port = event.ports[0];
    port.onmessage = e => feedback(e.data); sync();
  });
  function countdowns() {
    const panel = el('section'), form = el('form'), list = el('ul'), status = el('p');
    status.setAttribute('role', 'status');
    const kind = el('select'), name = el('input'), date = el('input');
    for (const [value, text] of Object.entries(kinds)) {
      const option = el('option', text); option.value = value; kind.append(option);
    }
    name.type = 'text'; name.maxLength = 60; name.required = true; name.placeholder = '例如：期末生理学';
    date.type = 'date'; date.required = true;
    const time = el('input'), lead = el('select'), nativeStatus = el('p');
    nativeStatus.setAttribute('role','status'); feedback = text => { nativeStatus.textContent = text; };
    time.type = 'time';
    for (const [value,text] of leads) { const option=el('option',text); option.value=String(value); lead.append(option); }
    lead.value='0';
    for (const [text, control] of [['类别', kind], ['名称', name], ['日期', date], ['事件时间（留空不提醒）',time], ['提醒提前量',lead]]) {
      const label = el('label', text); label.append(control); form.append(label);
    }
    const save = el('button','保存倒数'); save.type = 'submit'; form.append(save);
    const empty = el('p','还没有倒数。添加一场考试，或记下期待的假期。');
    const undo=el('button','取消修改'); undo.type='button'; undo.hidden=true; form.append(undo);
    panel.append(el('h2','考试与假期倒数'), form, status, nativeStatus, empty, list);
    const settings=el('div'); panel.append(settings);
    for (const [action,label] of [['notifications','系统通知设置'],['exact','准点提醒设置']]) {
      const button=el('button',label); button.type='button';
      button.addEventListener('click',()=>{ if(port) port.postMessage(JSON.stringify({settings:action})); else feedback('请在安卓应用中调整系统提醒设置。'); }); settings.append(button);
    }
    let rows = [], editing = null;
    function reset() { editing=null; save.textContent='保存倒数'; undo.hidden=true; name.value=''; date.value=''; time.value=''; lead.value='0'; }
    undo.addEventListener('click',reset);
    try {
      const loaded = JSON.parse(window.localStorage.getItem(key) || '[]');
      if (Array.isArray(loaded)) rows = loaded.filter(valid);
    } catch { status.textContent = '未能读取本地倒数。'; }
    function commit(next, ask = false) {
      try { window.localStorage.setItem(key, JSON.stringify(next)); }
      catch { status.textContent = '未能保存，请检查本地存储后重试。'; return false; }
      rows = next; render(); sync(ask); if (ask && !port) feedback('已保存；请在安卓应用中开启系统提醒。'); return true;
    }
    function render() {
      const currentDay = today();
      const dated = rows.map(row => ({ row, days: parseDay(row.date) - currentDay }));
      dated.sort((a,b) => Number(a.days < 0) - Number(b.days < 0) || Math.abs(a.days) - Math.abs(b.days));
      empty.hidden = !!rows.length; list.replaceChildren();
      for (const { row, days } of dated) {
        const item = el('li'), remove = el('button','删除'); remove.type = 'button';
        remove.setAttribute('aria-label', `删除${row.name}`);
        remove.addEventListener('click', () => {
          if (commit(rows.filter(x => x !== row))) { if (editing===row) reset(); status.textContent = `已删除：${row.name}`; }
        });
        const remaining = days === 0 ? '今天' : days > 0 ? `还有 ${days} 天` : `已过期 ${-days} 天`;
        item.append(el('strong', `${kinds[row.kind]} · ${row.name}`), el('span', `　${row.date} · ${remaining}　`), remove);
        const edit=el('button','修改'); edit.type='button';
        edit.addEventListener('click', () => { editing=row; kind.value=row.kind; name.value=row.name; date.value=row.date; time.value=row.time||''; lead.value=String(row.lead||0); undo.hidden=false; save.textContent='保存修改'; name.focus?.(); });
        item.append(edit);
        if (reminder(row)) {
          const cancel=el('button','取消提醒'); cancel.type='button';
          cancel.addEventListener('click', () => { const replacement={...row}; delete replacement.time; delete replacement.lead;
            if (commit(rows.map(x=>x===row?replacement:x))) { if (editing===row) reset(); status.textContent=`已取消提醒：${row.name}`; }
          });
          item.append(el('span',`事件 ${row.time} · ${leads.get(row.lead)}提醒`),cancel);
        }
        list.append(item);
      }
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const row = { kind: kind.value, name: name.value.trim(), date: date.value };
      if (!valid(row)) { status.textContent = '请输入有效名称和日期。'; return; }
      row.id = editing?.id || window.crypto?.randomUUID?.() || 'r-' + new Date().getTime().toString(36) + '-' + Math.random().toString(36).slice(2);
      if (time.value) {
        row.time=time.value; row.lead=Number(lead.value);
        const alarm=reminder(row);
        if (!alarm || alarm.at <= new Date().getTime()) { status.textContent='提醒时间必须在未来，请检查事件时间和提前量。'; return; }
      }
      const next = editing ? rows.map(x=>x===editing?row:x) : [...rows,row];
      if (commit(next,!!row.time)) { reset(); status.textContent = `已保存：${row.name}`; }
    });
    return { panel, render };
  }
  const timers = new WeakMap();
  function mount(root) {
    window.clearTimeout(timers.get(root));
    const daily = el('section'), quote = el('blockquote');
    daily.append(el('h2', '每日格言'), quote);
    const weather = el('div'), counts = countdowns();
    if(typeof root.querySelector==='function' && root.querySelector('.saved-course-calendar')){
      root.prepend(daily);
      root.append(counts.panel, weather);   // countdowns sit at the very bottom of Today
    } else root.replaceChildren(daily, counts.panel, weather);
    function dateKey(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
    function cachedMotto() {
      try {
        const record = JSON.parse(window.localStorage.getItem(mottoKey) || 'null');
        return record && record.date === dateKey() && typeof record.text === 'string' && record.text.trim() ? record.text : null;
      } catch { return null; }
    }
    function localMotto() { return mottos[((today() % mottos.length) + mottos.length) % mottos.length]; }
    function requestMotto() {
      const quotePort = window.__quotePort;
      if (!quotePort || cachedMotto()) return;
      let done = false;
      const timeout = window.setTimeout(() => { done = true; }, mottoTimeout);
      quotePort.onmessage = event => {
        if (done) return;
        done = true; window.clearTimeout(timeout);
        try {
          const value = JSON.parse(event.data).quote;
          if (typeof value !== 'string' || !value.trim() || value.length > 160 || !/[\u3400-\u9fff]/.test(value)) return;
          window.localStorage.setItem(mottoKey, JSON.stringify({date:dateKey(),text:value.trim()}));
          quote.textContent = value.trim();
        } catch { }
      };
      quotePort.postMessage('daily');
    }
    window.addEventListener('message', event => {
      if (window.location.href !== 'https://appassets.androidplatform.net/assets/index.html' || event.source || event.data !== 'xingke.quote.v1' || event.ports.length !== 1) return;
      window.__quotePort?.close(); window.__quotePort = event.ports[0]; requestMotto();
    });
    function refresh(initial = false) {
      if (!root.contains(daily) || (!initial && root.isConnected === false)) return;
      quote.textContent = cachedMotto() || localMotto();
      requestMotto();
      counts.render();
      const now = new Date(), next = new Date(now.getTime());
      next.setHours(24, 0, 0, 0);
      timers.set(root, window.setTimeout(refresh, next - now));
    }
    refresh(true);
    
  }
  window.Agenda = { mount };
})();
