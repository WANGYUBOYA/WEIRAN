// Offline importer for the teaching calendar's week grid and its ★-delimited summary.
(function (root) {
  'use strict';
  const DAY = 86400000, weekdays = '一二三四五六日', MAX_BYTES = 16 * 1024 * 1024;
  const text = v => String(v == null ? '' : v).trim();
  const fail = msg => { throw new Error(msg); };
  function parseRows(rows) {
    const h = rows.findIndex(r => r.some(v => text(v) === '星期'));
    const summary = rows.findIndex(r => r.some(v => /^课表摘要[：:]?$/.test(text(v))));
    if (h < 0 || summary <= h) fail('未找到教学校历的周次网格和课表摘要。');
    const term = rows.slice(0,h).flat().map(text).join(' ').match(/(20\d\d)\s*[-－]\s*(20\d\d)\s*[-－]\s*[12]\s*学期/);
    if (!term || +term[2] !== +term[1]+1) fail('学年信息不完整，未推算日期。');
    const dayCol = rows[h].findIndex(v => text(v) === '星期'), weeks = new Map(), dates = [], grid = new Map();
    rows[h].forEach((v,col) => { const m = /^(\d{1,2})W$/i.exec(text(v)); if(m) { if(!+m[1] || weeks.has(+m[1])) fail('周次列有误。'); weeks.set(+m[1],col); } });
    let day = 0;
    const key = (...p) => JSON.stringify(p), clocks={};
    for(const row of rows) for(const cell of row) {
      const v=text(cell), m=/第?\s*(\d{1,2})\s*节\s*[:：]?\s*(\d{1,2}:\d{2})\s*[-~～至到—–－]\s*(\d{1,2}:\d{2})/g;
      let match; while((match=m.exec(v))) {
        const period=+match[1], start=match[2], end=match[3];
        if(period<1||period>24||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||start>=end) fail('节次时间格式有误。');
        if(clocks[period] && (clocks[period][0]!==start||clocks[period][1]!==end)) fail('同一节次出现不同时间。');
        clocks[period]=[start,end];
      }
    }
    for(const [period,times] of Object.entries(clocks)) for(const [other,range] of Object.entries(clocks)) {
      if(+other<+period && range[1]>times[0] || +other>+period && range[0]<times[1]) fail('节次时间重叠或顺序相反。');
    }
    for(let i=h+1; i<summary; i++) {
      const d=text(rows[i][dayCol]);
      if(d) day = d.length === 1 ? weekdays.indexOf(d)+1 : 0;
      if(!day) continue;
      for(const [week,col] of weeks) {
        const v=text(rows[i][col]); if(!v) continue;
        if(d) {
          const m=/^(\d{1,2})(月?)$/.exec(v); if(!m) fail('日期网格含未知日期格式。');
          dates.push({week,day,offset:(week-1)*7+day-1,num:+m[1],month:!!m[2]});
        } else { const k=key(week,day,v); grid.set(k,(grid.get(k)||0)+1); }
      }
    }
    // A month marker denotes the first of that month. Verify *every* printed date,
    // including across New Year. Never derive a semester from the device clock.
    const candidates=[];
    for(let t=Date.UTC(+term[1],0,1);t<Date.UTC(+term[2]+1,0,1);t+=DAY) {
      if(new Date(t).getUTCDay()!==1) continue;
      if(dates.length && dates.every(a=>{const v=new Date(t+a.offset*DAY); return a.month?v.getUTCDate()===1 && v.getUTCMonth()+1===a.num:v.getUTCDate()===a.num;})) candidates.push(t);
    }
    if(candidates.length!==1) fail('日期网格相互矛盾或不足以确定日期；未导入。');
    const known = new Set(dates.map(a=>key(a.week,a.day))), courses=[];
    let summaries=0;
    for(let i=summary+1;i<rows.length;i++) for(const cell of rows[i]) {
      const v=text(cell); if(!v) continue;
      const bad=()=>fail('第 '+(i+1)+' 行摘要格式或日期不匹配；未导入。');
      const [name,ws,ds,ps,room] = v.split('★').map(text);
      const w=/^第([\d,，、-]+)周$/.exec(ws), d=/^星期([1-7])$/.exec(ds), p=/^((?:\d{2})+)节$/.exec(ps);
      if(!name || !w || !d || !p || room===undefined) bad();
      const periods=p[1].match(/../g).map(Number), day=+d[1], runs=[];
      for(const period of periods) { const last=runs[runs.length-1]; if(period<1 || period>24 || last && period<=last.end) bad(); if(last && last.end+1===period) last.end=period; else runs.push({start:period,end:period}); }
      summaries++;
      const seenWeeks=new Set();
      for(const part of w[1].split(/[,，、]/)) {
        const m=/^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part); if(!m) bad();
        const start=+m[1],end=+(m[2]||m[1]); if(start>end) bad();
        for(let week=start;week<=end;week++) {
          if(!known.has(key(week,day)) || seenWeeks.has(week)) bad(); seenWeeks.add(week);
          const k=key(week,day,name); grid.set(k,(grid.get(k)||0)-1);
          const date=new Date(candidates[0]+((week-1)*7+day-1)*DAY).toISOString().slice(0,10);
          for(const run of runs) courses.push({name,room,day,week,date,...run});
          if(courses.length>10000) fail('课次超过上限。');
        }
      }
    }
    if(!courses.length || [...grid.values()].some(n=>n!==0)) fail('课程网格与摘要不一致，请核对原表；未导入。');
    return {courses,summaries,clocks};
  }
  function read(bytes, xlsx) {
    const a=new Uint8Array(bytes); if(!a.length || a.byteLength>MAX_BYTES) fail('文件为空或超过 16 MiB。');
    if(![208,207,17,224,161,177,26,225].every((v,i)=>a[i]===v)) fail('请选择 Excel 97–2003 格式的教学校历 .xls。');
    // The bundled BIFF reader needs no external library, so importing works even
    // if a vendor script never loads in the WebView.
    const biff = (typeof window==='object' ? window.BiffXls : null) || (typeof globalThis==='object' ? globalThis.BiffXls : null);
    if (biff && typeof biff.rows === 'function') {
      let grid;
      try { grid = biff.rows(a); }
      catch (error) { fail('Excel 解析失败：' + (error && error.message ? error.message : '未知原因')); }
      if (!grid || !grid.length) fail('工作表是空的。');
      if (grid.length > 2048 || (grid[0] && grid[0].length > 256)) fail('工作表超过支持范围。');
      return parseRows(grid);
    }
    if (!xlsx || typeof xlsx.read !== 'function') fail('表格解析库未加载，请重新打开应用或重装安装包。');
    let wb; try { wb=xlsx.read(a,{type:'array',cellHTML:false,cellFormula:false,bookVBA:false}); }
    catch (error) { fail('Excel 解析失败：' + (error && error.message ? error.message : '未知原因') + '（文件 ' + a.byteLength + ' 字节）'); }
    if(wb.SheetNames.length!==1) fail('只支持单工作表教学校历。');
    const s=wb.Sheets[wb.SheetNames[0]], range=xlsx.utils.decode_range(s['!ref']||'A1');
    if(range.e.r>2047 || range.e.c>255) fail('工作表超过支持范围。');
    return parseRows(xlsx.utils.sheet_to_json(s,{header:1,blankrows:true,defval:'',range:{s:{r:0,c:0},e:range.e}}));
  }
  const api={parseRows,read,MAX_BYTES}; if(typeof module==='object' && module.exports) module.exports=api; else root.CalendarImport=api;
})(typeof window==='object'?window:globalThis);
