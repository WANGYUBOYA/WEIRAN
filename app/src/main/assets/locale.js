(() => {
  'use strict';
  const names = {'zh-CN':'中文', en:'English', ru:'Русский'};
  const key = 'xingke.locale.v1';
  const rows = window.XingkeLocaleRows;
  const dict = new Map(rows.map(row => [row[0], row]));
  const column = {'zh-CN':0,en:1,ru:2};
  let language = 'zh-CN';
  try { const saved = localStorage.getItem(key); if (Object.hasOwn(names,saved)) language=saved; } catch { /* Storage is optional. */ }
  const t = s => dict.get(s)?.[column[language]] ?? s;
  const either = (en,ru) => language === 'ru' ? ru : en;
  const wxTokens = rows.slice(rows.findIndex(r=>r[0]==='城市天气')).map(r=>r[0]).sort((a,b)=>b.length-a.length);
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const wx = new RegExp(wxTokens.map(escape).join('|'),'g');
  const publicLabels='nav,header h1 span,header button,footer,#page button,#page a,#page label,#page option,#page legend,#page summary,#page h2,#page h3,#page h4,#page th,#page caption,#page p,#page small,.order-name,.weather li,.weather span,.appearance span,.xk-effect-settings span,.launchbar small';
  function localize(s, el, attr) {
    if(language==='zh-CN' || el.closest('[translate="no"]')) return s;
    const text=s.trim(), tag=el.tagName, cell=el.closest('td');
    // Timetable columns 2 and 5 contain arbitrary user strings, even if they equal a dictionary key.
    if(cell && el===cell && !cell.hasAttribute('colspan') && ![0,2,3].includes(cell.cellIndex)) return s;
    if(el.id==='date') return new Date().toLocaleDateString(language,{month:'long',day:'numeric',weekday:'long'});
    if(!attr && !cell && !el.matches(publicLabels) && !el.matches('[data-tab],#page .weather *')) return s;
    // Preview rows embed free-form course names and rooms. Do not run token replacement on these.
    if(!attr && tag==='P' && el.parentElement?.previousElementSibling?.getAttribute('role')==='status') return s;
    if(text && dict.has(text)) return s.replace(text,()=>t(text));
    let m;
    if((m=/^独立学生工具　\/　开发版 (.+)$/.exec(s))) return either('Independent student app · Development build ','Независимое студенческое приложение · Сборка ')+m[1];
    if((m=/^(.+)。本项目由独立贡献者维护，与学校及所列服务平台无隶属关系。$/.exec(s))) return m[1]+either('. Maintained independently; not affiliated with the university or listed services.','. Независимый проект, не связанный с вузом или перечисленными сервисами.');
    if((m=/^已新增 (\d+) 门课程，重复项已跳过。$/.exec(s))) return either(`New classes: ${m[1]}. Duplicates skipped.`,`Добавлено занятий: ${m[1]}. Повторы пропущены.`);
    if((m=/^已删除：(.+)$/.exec(s))) return either('Deleted: ','Удалено: ')+m[1];
    if((m=/^预览：识别到 (\d+) 门课程。$/.exec(s))) return either(`Preview: ${m[1]} classes.`,`Предпросмотр: занятий — ${m[1]}.`);
    if((m=/^预览：(\d+) 条摘要，展开为 (\d+) 个有日期课次；尚未保存。$/.exec(s))) return either(`Preview: ${m[1]} entries, ${m[2]} dated classes. Not saved yet.`,`Предпросмотр: записей — ${m[1]}, занятий с датой — ${m[2]}. Пока не сохранено.`);
    if((m=/^已保存第(\d+)节的时间设置。$/.exec(s))) return either(`Times saved for period ${m[1]}.`,`Время пары ${m[1]} сохранено.`);
    if(el.matches('.order-name,.order-row span') && (m=/^(\d+\. )(.+)$/.exec(text))) return m[1]+t(m[2]);
    if(attr==='aria-label' && (m=/^(取消置顶|置顶|上移|下移)(.+)$/.exec(s))) return t(m[1])+' '+t(m[2]);
    if(attr==='aria-label' && (m=/^删除(.+)$/.exec(s))) return t('删除')+' '+m[1];
    if((m=/^(.+)已移至第 (\d+) 位$/.exec(s))) return either(`${t(m[1])} moved to position ${m[2]}`,`${t(m[1])}: новая позиция — ${m[2]}`);
    if((m=/^显示 (\d+) 项服务$/.exec(s))) return either(`Services shown: ${m[1]}`,`Сервисов: ${m[1]}`);
    if((m=/^第([\d–]+)节$/.exec(s))) return either(`Period ${m[1]}`,`Пара ${m[1]}`);
    if(cell && cell.cellIndex===0 && (m=/^(.*?)(每)?周([一二三四五六日])$/.exec(s))) {
      const day='一二三四五六日'.indexOf(m[3]);
      return m[1].replace(/第(\d+)周/,(_,n)=>either('Week '+n,'Неделя '+n))+(m[2]?either('Weekly · ','Еженедельно · '):'')+either(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][day],['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][day]);
    }
    if((m=/^添加(.+)小部件（(.+)）$/.exec(s))) return either(`Add widget: ${t(m[1])} (${m[2]})`,`Добавить виджет: ${t(m[1])} (${m[2]})`);
    if((m=/^(.*)，可横向滚动$/.exec(s))) return t(m[1])+either(', scroll horizontally',', горизонтальная прокрутка');
    if(el.closest('.weather')) return s.replace(wx,k=>t(k)).replace(/正在查询(.+?)天气…/,(_,c)=>either(`Getting weather for ${c}…`,`Запрос погоды: ${c}…`)).replace(/｜/g,' · ');
    return s;
  }
  // Remember the renderer's source separately for each attribute and text node. Language changes
  // leave focus, selected values, handlers, identity keys and unsubmitted forms intact.
  const originals=new WeakMap();
  function bind(node, name, read, write, el){
    let slots=originals.get(node); if(!slots) originals.set(node,slots=new Map());
    const current=read(), old=slots.get(name), source=old && current===old.display ? old.source : current;
    const display=localize(source,el,name);
    if(display!==current) write(display);
    if(display!==source || old) slots.set(name,{source,display});
  }
  const attrs=['aria-label','placeholder','aria-valuetext'];
  function visit(node){
    if(node.nodeType===3){const el=node.parentElement; if(el && !el.closest('textarea,script,style,svg,[contenteditable],.xk-effect-layer')) bind(node,'',()=>node.data,v=>{node.data=v},el);return;}
    if(node.nodeType!==1 || node.matches('script,style,svg,[contenteditable],.xk-effect-layer'))return;
    for(const a of attrs) if(node.hasAttribute(a)) bind(node,a,()=>node.getAttribute(a),v=>node.setAttribute(a,v),node);
    if(!node.matches('textarea,input')) for(const child of node.childNodes) visit(child);
  }
  function refresh(){document.documentElement.lang=language;document.title=t('未然 · 校园手册');visit(document.body);}
  function set(value){if(!Object.hasOwn(names,value))return false;language=value;try{localStorage.setItem(key,value);}catch{}refresh();return true;}
  function mount(box){
    if(box.querySelector('[data-locale-select]'))return;
    const label=document.createElement('label'),select=document.createElement('select');label.append('界面语言');select.dataset.localeSelect='';
    for(const [value,name] of Object.entries(names)){const opt=document.createElement('option');opt.value=value;opt.lang=value;opt.textContent=name;select.append(opt);}
    select.value=language;select.onchange=()=>set(select.value);label.append(select);box.append(label);visit(label);
  }
  new MutationObserver(records=>{
    if(language==='zh-CN')return;
    for(const r of records){if(r.type==='childList'){for(const n of r.addedNodes) visit(n);}else if(r.type==='characterData') visit(r.target);else {const el=r.target,a=r.attributeName;if(el.hasAttribute(a))bind(el,a,()=>el.getAttribute(a),v=>el.setAttribute(a,v),el);}}
  }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
  window.Locale=Object.freeze({mount,set,t,get:()=>language});refresh();
})();
