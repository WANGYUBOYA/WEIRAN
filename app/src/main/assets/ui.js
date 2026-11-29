'use strict';
const page=document.querySelector('#page'), store=localStorage, cfg=window.CAMPUS;
function element(tag,text,parent=page){const n=document.createElement(tag);if(text!==null)n.textContent=text;parent.appendChild(n);return n}
function act(text,fn,parent){const n=element('button',text,parent);n.onclick=fn;return n}
const tabs={agenda:'今日',schedule:'我的课表',services:'校园服务',notes:'备忘',settings:'设置'};
function startup(){const value=store.getItem('xingke.startTab');return Object.hasOwn(tabs,value)?value:'agenda'}
function settings(){const box=element('section',null);const upd=element('label','启动时检查更新',box),uc=element('input',null,upd);uc.type='checkbox';uc.checked=window.XingkeUpdate.enabled();uc.onchange=()=>window.XingkeUpdate.setEnabled(uc.checked);const ub=act('立即检查更新',async()=>{ub.disabled=true;us.textContent='检查中…';const r=await window.XingkeUpdate.check();us.textContent=r.message;ub.disabled=false},box),us=element('p','默认关闭；仅检查 GitHub 公开正式版，不自动下载或安装。当前版本 v'+(window.CAMPUS?.version||'?')+'。',box);window.XingkeUpdate.startup().then(r=>{if(r.status==='available')us.textContent=r.message}).catch(()=>{});const label=element('label','打开未然时显示',box),select=element('select',null,label);select.id='startupTab';Object.entries(tabs).forEach(([k,v])=>{element('option',v,select).value=k});select.value=startup();select.onchange=()=>store.setItem('xingke.startTab',select.value);window.Locale.mount(box);window.FeatureOrder.mount(box);window.Appearance.mount(box);window.Effects.mount(box);window.RootTheme?.mountSettings?.(box);element('p','更新通道：GitHub Releases 正式版（固定地址，不再支持自定义）。新版本只提示，由你到发布页手动下载。',box);if(/^[\w-]+\/[\w.-]+$/.test(cfg.repository)){const gh=element('a','查看 GitHub Releases',box);gh.href='https://github.com/'+cfg.repository+'/releases'}element('p','课表和备忘只保存在本机；清除应用数据会一并删除。更新由你在发布页手动选择。',box);window.Schedule.addWidgetSettings(box);element('a','设备诊断 · WebView / 桌面 / Root 线索',box).href='xingke:device';const about=act('关于未然',()=>show('about'),box);about.id='openAbout'}
function study(parent){const s=element('section',null,parent);element('h2','AI 研习室',s);element('p','将你选定的文字整理为复习卡、摘要或学习计划；自行选择服务商。',s);const a=element('a','打开 AI 研习室',s);a.href='xingke:study'}
function notes(){study(page);const box=element('section',null);element('h2','随手备忘',box);const ta=element('textarea',null,box);ta.setAttribute('aria-label','校园备忘');ta.placeholder='例如：实验课前带好白大褂';ta.value=store.getItem('notes')||'';ta.maxLength=20000;const status=element('small','仅本机保存',box);ta.oninput=()=>{try{store.setItem('notes',ta.value);status.textContent='已保存到本机'}catch{status.textContent='保存失败，请复制备份'}}}
let currentTab='agenda';
function show(k,dir){currentTab=k;window.dispatchEvent(new CustomEvent('weiran:screen',{detail:k}));if(k!=='weather'){window.dispatchEvent(new Event('xk:weather-preview-end'));}page.replaceChildren();for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-current',b.dataset.tab===k?'page':'false');if(k==='about')window.About.mount(page);else if(k==='agenda'){window.Week.mount(page,{todayTable:true,initialView:'week',title:'课程日历'});window.Agenda.mount(page);}else if(k==='weather')window.Weather.mount(page);else if(k==='settings')settings();else if(k==='notes')notes();else (k==='schedule'?window.Schedule:window.Services).mount(page);page.classList.remove('page-enter','page-in-left','page-in-right');void page.offsetWidth;page.classList.add(dir==='right'?'page-in-right':'page-in-left');window.Appearance?.apply?.();window.scrollTo(0,0)}
document.querySelector('#weather-home').onclick=()=>show('weather');window.Weather.mountHome(document.querySelector('#weather-home'));try{document.querySelector('#build-tag').textContent='HMU　/　STUDENT POCKET　·　v'+window.CAMPUS.version;}catch(_){}
document.querySelector('#date').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>show(b.dataset.tab));window.FeatureOrder.apply();window.Appearance.apply();window.Effects.apply();show(location.hash==='#schedule'?'schedule':startup());

// Pinch zoom off: single-finger page only.
(() => {
  document.addEventListener('gesturestart', event => event.preventDefault(), {passive: false});
  document.addEventListener('gesturechange', event => event.preventDefault(), {passive: false});
  document.addEventListener('touchmove', event => { if (event.touches.length > 1) event.preventDefault(); }, {passive: false});
})();

// Small toast used by easter eggs; it never blocks the page.
(() => {
  let timer = 0, node = null;
  function toast(text) {
    if (!document.body) return;
    if (!node) { node = document.createElement('div'); node.className = 'xk-toast'; node.setAttribute('role', 'status'); document.body.appendChild(node); }
    node.textContent = text;
    node.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => node.classList.remove('show'), 2600);
  }
  const eggs = [
    '试试连点五下标题：这条提示本身就说明彩蛋还在。',
    '设置里藏着命令行主题，需要一点运气才能遇见。',
    '长按课块能拖到别的日子，试试看。',
    '天气页的那朵云，会跟着风力飘。',
    '把雪花效果切到雪天，再看一眼夜空。',
    '导入校历后，我的课表会自己排成日历。',
    '小组件里今天没课，会自动翻到明天。',
    '连点这里五次的人，一般都不太需要提示。'
  ];

  let taps = 0, eggIndex = 0;
  const title = document.querySelector('header h1');
  if (title) title.addEventListener('click', () => {
    if (++taps < 5) return;
    taps = 0;
    toast(eggs[eggIndex = (eggIndex + 1) % eggs.length]);
  });
  window.XingkeToast = toast;
})();
