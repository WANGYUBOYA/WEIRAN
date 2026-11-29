(() => {
  'use strict';
  const key = 'xingke.update.onStartup';
  const messages = {
    disabled: '', no_repo: '当前版本未配置 GitHub 发布仓库，未发起检查。',
    invalid_repo: '仓库格式应为 GitHub 用户名/仓库名，未发起检查。',
    limited: '检查过于频繁，请稍后再试。', github_limited: 'GitHub 限制了这次请求，请稍后再试。',
    not_found: '仓库不存在、不公开，或尚未发布正式版本。', invalid: '版本号或发布信息格式不受支持，未判定更新。',
    timeout: '检查更新超时，请稍后重试。', error: '检查更新失败，请检查网络后重试。',
    unavailable: '应用更新服务未就绪，请在应用内稍后重试。', current: '当前已是最新版本。', ahead: '当前版本高于最新正式发布版。'
  };
  const result = status => ({status, message: messages[status]});
  const digits = /^\d+$/;
  const compareForTests = compare;
  function parse(value) {
    if (typeof value !== 'string' || value.length > 120) return null;
    const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/i.exec(value);
    if (!m || m[0] !== value) return null;
    const pre = m[4] ? m[4].split('.') : [];
    return pre.some(x => /^0\d+$/.test(x)) ? null : {core:m.slice(1,4), pre};
  }
  function compare(a,b) {
    const x=parse(a), y=parse(b); if (!x || !y) return null;
    const lex=(s,t)=>s===t ? 0 : s<t ? -1 : 1;
    const num=(s,t)=>Math.sign(s.length-t.length) || lex(s,t);
    for (let i=0;i<3;i++) {const d=num(x.core[i],y.core[i]); if(d) return d;}
    if (!x.pre.length || !y.pre.length) return Number(!x.pre.length)-Number(!y.pre.length);
    for(let i=0;i<Math.min(x.pre.length,y.pre.length);i++) {
      const s=x.pre[i], t=y.pre[i], sn=digits.test(s), tn=digits.test(t);
      const d=sn && tn ? num(s,t) : sn!==tn ? (sn ? -1 : 1) : lex(s,t); if(d) return d;
    }
    return Math.sign(x.pre.length-y.pre.length);
  }
  let port, pending, sequence=0;
  function finish(value) {
    if (!pending) return;
    const request=pending; pending=null; clearTimeout(request.timer); request.resolve(value);
  }
  function dispatch() {
    if (!pending || !port || pending.sent) return;
    if (pending.mode==='startup' && !enabled()) return finish(result('disabled'));
    pending.sent=true;
    try {port.postMessage([pending.id,pending.mode,pending.repo].join('|'));}
    catch (_) {finish(result('unavailable'));}
  }
  window.addEventListener('message', e => {
    if(window.location.href!=='https://appassets.androidplatform.net/assets/index.html' || e.source || e.data!=='xingke.update.v1' || e.ports?.length!==1) return;
    if(port) {port.close(); if(pending?.sent) finish(result('unavailable'));}
    const channel=port=e.ports[0];
    channel.onmessage = event => {
      if(channel!==port || !pending || typeof event.data!=='string') return;
      const [id,status,...fields]=event.data.split('|'); if(id!==pending.id) return;
      const tag=fields.join('|');
      if(status!=='tag') return finish(result(Object.prototype.hasOwnProperty.call(messages,status) ? status : 'error'));
      const d=compare(tag,pending.version);
      finish(d===1 ? {status:'available', message:`发现新版本 ${tag}（当前 ${pending.version}）。仅提示，不会自动下载或安装。`} : result(d===null?'invalid':d===0?'current':'ahead'));
    };
    dispatch();
  });
  function enabled() {return localStorage.getItem(key)==='1';}
  function checkMode(mode) {
    if(mode==='startup' && !enabled()) return Promise.resolve(result('disabled'));
    const repo=(window.CAMPUS.repository || '').trim();
    if (!repo) return Promise.resolve(result('no_repo'));
    if (!/^[A-Za-z0-9-]{1,39}\/[\w.-]{1,100}$/.test(repo) || /\/\.{1,2}$/.test(repo)) return Promise.resolve(result('invalid_repo'));
    if (!parse(window.CAMPUS.version)) return Promise.resolve(result('invalid'));
    if(pending) return Promise.resolve(result('limited'));
    return new Promise(resolve=>{
      pending={resolve,id:String(++sequence),mode,repo,version:window.CAMPUS.version,sent:false};
      pending.timer=setTimeout(()=>finish(result(pending.sent?'timeout':'unavailable')),15000);
      dispatch();
    });
  }
  window.XingkeUpdate=Object.freeze({enabled, setEnabled(value){localStorage.setItem(key,value===true?'1':'0');}, check:()=>checkMode('manual'),startup:()=>checkMode('startup')});
  if(typeof module==='object'&&module.exports) module.exports={compare:compareForTests};
})();
