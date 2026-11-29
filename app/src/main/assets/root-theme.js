/* Opt-in decorative easter egg; the host sends only a visibility boolean. */
(() => {
  'use strict';
  const marker = 'xingke.root-theme.v1:';
  const translations = {
    'zh-CN': {title:'隐藏主题', note:'仅为视觉彩蛋，不代表设备已取得 Root。', prompt:'[ user@weiran ~ ]$ theme --preview', close:'关闭', winTitle:'Windows 命令行主题', winPrompt:'C:\\Users\\user> theme --windows'},
    en: {title:'Hidden theme', note:'Visual easter egg only; this does not establish root access.', prompt:'[ user@weiran ~ ]$ theme --preview', close:'Close', winTitle:'Windows console theme', winPrompt:'C:\\Users\\user> theme --windows'},
    ru: {title:'Скрытая тема', note:'Только визуальный эффект; это не подтверждает наличие Root.', prompt:'[ user@weiran ~ ]$ theme --preview', close:'Закрыть', winTitle:'Тема командной строки Windows', winPrompt:'C:\\Users\\user> theme --windows'}
  };
  const EGGS = {
    'zh-CN': ['sudo: 找到了命令 root，但它不爱说话。', '提示：明天可能没有早八（可能）。', '正在检查桌面课表… 完成 0%', 'user@weiran:~$ 今天也要好好上课。'],
    en: ['sudo: root found, but it stays quiet.', 'note: tomorrow probably has no 8am class (probably).'],
    ru: ['sudo: root найден, но молчит.', 'заметка: завтра, возможно, нет пары в 8:00.']
  };
  let panel = null;
  let eggIndex = 0;
  let enabled = false;
  const seenKey = 'weiran.root-theme.seen';
  function alreadySeen() { try { return window.localStorage?.getItem(seenKey) === '1'; } catch { return false; } }
  function markSeen() { try { window.localStorage?.setItem(seenKey, '1'); } catch { } }
  function closeNotice() { if (panel) panel.remove(); panel = null; }
  function remove() { closeNotice(); document.documentElement.removeAttribute('data-root-theme'); }
  function mountSettings(box) {
    if (!enabled) return;
    for (const [label,kind] of [['Linux 终端主题','linux'],['Windows 命令行主题','windows']]) {
      const button=document.createElement('button'); button.type='button'; button.textContent=label;
      button.addEventListener('click',()=>{
        if (document.documentElement.getAttribute('data-root-theme')===kind && !panel) { remove(); return; }
        closeNotice(); mount(kind,true);
      });
      box.appendChild(button);
    }
  }
  function mount(kind='linux',force=false) {
    if (!enabled || panel || !document.body) return;
    const lang = translations[window.Locale?.get?.()] ? window.Locale.get() : 'zh-CN';
    const text = translations[lang];
    const win = kind==='windows';
    const root = document.createElement('section');
    root.className = 'root-theme';
    root.setAttribute('role','dialog');
    root.setAttribute('aria-labelledby','root-theme-title');
    root.lang = lang;
    const heading = document.createElement('h2'); heading.id = 'root-theme-title'; heading.textContent = win ? text.winTitle : text.title;
    const decoration = document.createElement('pre'); decoration.className = 'root-theme__glyph';
    decoration.setAttribute('aria-hidden','true'); decoration.setAttribute('translate','no');
    decoration.textContent = win ? text.winPrompt : text.prompt;
    const note = document.createElement('p'); note.textContent = text.note;
    const close = document.createElement('button'); close.type = 'button'; close.textContent = text.close;
    close.addEventListener('click',closeNotice,{once:true});
    const eggText = EGGS[lang] || EGGS.en;
    const egg = document.createElement('small');
    egg.className = 'root-theme__egg';
    egg.textContent = eggText[0];
    egg.addEventListener('click', () => { eggIndex = (eggIndex + 1) % eggText.length; egg.textContent = eggText[eggIndex]; });
    decoration.addEventListener('click', () => { eggIndex = (eggIndex + 1) % eggText.length; egg.textContent = eggText[eggIndex]; });
    root.append(heading, decoration, note, close, egg);
    document.body.appendChild(root);
    document.documentElement.setAttribute('data-root-theme', win ? 'windows' : 'linux');
    try { window.Appearance?.clearTheme?.(); } catch (_) { }
    panel = root;
  }
  window.addEventListener('message', event => {
    if (typeof event.data !== 'string' || !event.data.startsWith(marker)) return;
    const value = event.data.slice(marker.length);
    if (value !== 'true' && value !== 'false') return;
    enabled = value === 'true';
    if (!enabled) { remove(); return; }
    if (alreadySeen()) return;   // notify at most once; the settings button stays available
    markSeen();
    mount('linux');
  });
  window.RootTheme = Object.freeze({mount,mountSettings});
})();
