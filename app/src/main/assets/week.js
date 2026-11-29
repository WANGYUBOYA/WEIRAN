// Calendar view over the existing dated and recurring schedule records.
(() => {
  'use strict';
  const DAY_NAMES='一二三四五六日';
  const DEFAULT_CLOCKS=Object.freeze({'1':['08:10','08:55'],'2':['09:00','09:45'],'3':['10:05','10:50'],'4':['10:55','11:40'],'5':['13:30','14:15'],'6':['14:20','15:05'],'7':['15:25','16:10'],'8':['16:15','17:00'],'9':['18:00','18:45']});
  const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const fromIso=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12);};
  function matches(c,date,day){return c.date ? c.date===date : c.day===day;}
  function dayCourses(courses,date,day){return courses.filter(c=>matches(c,date,day)).sort((a,b)=>a.start-b.start||a.end-b.end);}
  function groupPeriods(courses,morningEnd=4){
    const groups=[];
    for(const c of courses.slice().sort((a,b)=>a.start-b.start||a.end-b.end)){
      const morning=c.start<=morningEnd, prev=groups[groups.length-1];
      if(prev && prev.morning===morning && prev.name===c.name && prev.room===c.room && c.start===prev.end+1){prev.end=c.end;prev.items.push(c);}
      else {if(prev&&c.start<=prev.end)prev.conflict=true;groups.push({start:c.start,end:c.end,morning,name:c.name,room:c.room,conflict:!!groups.some(g=>c.start<=g.end&&g.start<=c.end),items:[c]});}
    }
    return groups;
  }
  const addDays=(date,n)=>{const d=fromIso(date);d.setDate(d.getDate()+n);return iso(d);};
  function monthCells(year,month){const first=new Date(year,month,1,12), start=new Date(year,month,1-((first.getDay()+6)%7),12);return Array.from({length:42},(_,i)=>{const d=new Date(start);d.setDate(start.getDate()+i);return iso(d);});}
  function node(p,t,text){const e=document.createElement(t);if(text!==undefined)e.textContent=text;p.appendChild(e);return e;}
  function matrix(parent,initialRows,initialClocks,options={}){
    if(typeof options==='function')options={onEdit:options};
    let rows=initialRows.slice(), clocks=initialClocks||{}, view=options.initialView||'week', cursor=new Date();cursor.setHours(12,0,0,0);let selected=iso(cursor), undo=null, picked=null;
    const morningKey='xingke.calendar.morning-end.v1';let morningEnd=4;
    try{const n=Number(window.localStorage.getItem(morningKey));if(Number.isInteger(n)&&n>=1&&n<=23)morningEnd=n;}catch{}
    const controls=node(parent,'div');controls.className='timetable-controls calendar-controls';
    const status=node(parent,'p');status.className='calendar-status';status.setAttribute('role','status');
    const canvas=node(parent,'div');canvas.className='calendar-view';
    const back=node(controls,'button','‹');back.type='button';back.setAttribute('aria-label','上一周期');
    const title=node(controls,'strong');
    const forward=node(controls,'button','›');forward.type='button';forward.setAttribute('aria-label','下一周期');
    const monthBtn=node(controls,'button','月');monthBtn.type='button';const weekBtn=node(controls,'button','周');weekBtn.type='button';
    const cut=node(controls,'label','上午结束节次');const cutInput=node(cut,'input');cutInput.type='number';cutInput.min='1';cutInput.max='23';cutInput.value=morningEnd;cutInput.setAttribute('aria-label','上午结束节次');
    cutInput.addEventListener('change',()=>{const n=Number(cutInput.value);if(!Number.isInteger(n)||n<1||n>23){cutInput.value=morningEnd;return;}morningEnd=n;try{window.localStorage.setItem(morningKey,String(n));}catch{}render();});
    function shift(n){if(view==='month'){cursor.setDate(1);cursor.setMonth(cursor.getMonth()+n);}else cursor.setDate(cursor.getDate()+7*n);selected=iso(cursor);render();}
    back.addEventListener('click',()=>shift(-1));forward.addEventListener('click',()=>shift(1));monthBtn.addEventListener('click',()=>{view='month';render();});weekBtn.addEventListener('click',()=>{view='week';render();});
    function confirmMove(course,target){
      const proposal=window.Schedule.proposeMove(rows,course,target);if(!proposal.ok){status.textContent=proposal.reason;return;}
      if(proposal.conflicts.length)status.textContent='时段冲突：'+proposal.conflicts.map(c=>c.name).join('、')+'。确认后仍可保存。';
      const summary=proposal.conflicts.length?'存在时段冲突。':'';
      if(!window.confirm(summary+'将“'+course.name+'”改到 '+(target.date||'每周周'+DAY_NAMES[target.day-1])+' 第'+target.start+'–'+target.end+'节？课表数据只会在确认后写入。'))return;
      if(!window.Schedule.commitMove(proposal)){status.textContent='保存失败，原课表未变更。';return;}
      undo={before:proposal.before,after:proposal.after};status.textContent='已改期。';render();
    }
    function weeklyTable(dates){
      const scroller=node(canvas,'div');scroller.className='timetable-scroll';const t=node(scroller,'table');t.className='timetable calendar-week-table';node(t,'caption','本周课程');const head=node(node(t,'thead'),'tr');const corner=node(head,'th');corner.setAttribute('scope','col');corner.className='week-corner';const mon=node(corner,'span',(cursor.getMonth()+1)+'月');mon.className='week-month';
      for(const date of dates){const d=fromIso(date),th=node(head,'th');th.setAttribute('scope','col');const wd=node(th,'span','周'+DAY_NAMES[(d.getDay()+6)%7]);wd.className='week-head-day';const dd=node(th,'span',date.slice(8));dd.className='week-head-date';th.title=date;}
      const body=node(t,'tbody'),max=Math.max(9,...rows.map(c=>c.end));
      for(let p=1;p<=max;p++){const tr=node(body,'tr');const clock=clocks[String(p)];const rowHead=node(tr,'th');rowHead.setAttribute('scope','row');node(rowHead,'span','第'+p+'节').className='period-no';if(clock)node(rowHead,'span',clock[0]+'–'+clock[1]).className='period-time';
        for(const date of dates){const day=fromIso(date).getDay()||7,td=node(tr,'td');td.dataset.dropDate=date;td.dataset.dropDay=day;td.dataset.dropStart=p;
          td.addEventListener('dragover',e=>{e.preventDefault();td.classList.add('drop-target');});
          td.addEventListener('dragleave',()=>td.classList.remove('drop-target'));
          td.addEventListener('drop',e=>{e.preventDefault();td.classList.remove('drop-target');const idx=Number(e.dataTransfer.getData('text/plain'));const c=rows[idx];if(c)confirmMove(c,c.date?{date,day,start:p,end:Math.min(24,p+c.end-c.start),week:c.week}:{day,start:p,end:Math.min(24,p+c.end-c.start)});});
          for(const c of dayCourses(rows,date,day).filter(c=>p>=c.start&&p<=c.end)){const b=node(td,'button');b.type='button';b.className='week-course-button c'+(Math.abs(hash(c.name))%6+1);b.append(document.createTextNode(c.name));if(c.room){const r=node(b,'small',c.room);r.className='week-course-room';}
            b.draggable=true;b.dataset.course=String(rows.indexOf(c));
            b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',b.dataset.course);e.dataTransfer.effectAllowed='move';});
            let origin=null,hold=null,longPressed=false;b.addEventListener('pointerdown',e=>{origin={x:e.clientX,y:e.clientY};longPressed=false;hold=setTimeout(()=>{longPressed=true;b.classList.add('long-pressing');},450);});
            const clearHold=()=>{clearTimeout(hold);b.classList.remove('long-pressing');};
            b.addEventListener('pointermove',e=>{if(origin&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>10&&!longPressed)clearHold();});
            b.addEventListener('pointerup',e=>{if(!origin)return;const wasLong=longPressed;clearHold();origin=null;if(!wasLong)return;const dest=document.elementFromPoint?.(e.clientX,e.clientY)?.closest?.('[data-drop-date]');if(dest){const period=Number(dest.dataset.dropStart)||c.start;confirmMove(c,{date:dest.dataset.dropDate,day:Number(dest.dataset.dropDay),start:period,end:Math.min(24,period+c.end-c.start)});}});
            b.addEventListener('pointercancel',()=>{origin=null;clearHold();});
            b.addEventListener('click',()=>options.onEdit?.(c));}}}
    }
    function hash(s){let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h;}
    function minutes(hhmm){const [h,m]=hhmm.split(':').map(Number);return h*60+m;}
    function addUndo(){if(!undo)return;const b=node(controls,'button','撤销改期');undoButton=b;b.type='button';b.className='calendar-undo';b.addEventListener('click',()=>{if(!window.confirm('撤销刚才的改期并恢复原课表？'))return;if(!window.Schedule.restoreSnapshot(undo.before)){status.textContent='撤销写入失败，当前课表保持不变。';return;}rows=undo.before;undo=null;status.textContent='已撤销改期。';render();});}
    function dayDetailFor(date){
      const d=fromIso(date),day=d.getDay()||7,items=dayCourses(rows,date,day).sort((a,b)=>a.start-b.start);
      const panel=node(canvas,'section');panel.className='calendar-day-detail';panel.setAttribute('aria-label',date+' 的课程');
      node(panel,'h3',date+' 周'+DAY_NAMES[day-1]+(items.length?' · '+items.length+' 门课':''));
      if(!items.length){node(panel,'p','这天没有课。');return;}
      const list=node(panel,'ul');
      for(const c of items){
        const li=node(list,'li');const b=node(li,'button');b.type='button';b.className='calendar-day-course';
        const cl=clocks[String(c.start)],cl2=clocks[String(c.end)];
        node(b,'strong',c.name);
        node(b,'span',(cl&&cl2?cl[0]+'–'+cl2[1]:'时间未设置')+' · 第'+c.start+(c.end===c.start?'':'–'+c.end)+'节');
        if(c.room)node(b,'small',c.room);
        b.addEventListener('click',()=>options.onEdit?.(c));
      }
    }
    function calendarGrid(){canvas.textContent='';const y=cursor.getFullYear(),m=cursor.getMonth();title.textContent=view==='month'?y+'年'+(m+1)+'月':(function(){const monday=new Date(cursor);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);return iso(monday)+' 周';})();
      const grid=node(canvas,'div');grid.className=view==='month'?'calendar-month':'calendar-week';grid.setAttribute('role','grid');
      let dates=view==='month'?monthCells(y,m):(()=>{const d=new Date(cursor);d.setDate(d.getDate()-(d.getDay()+6)%7);return Array.from({length:7},(_,i)=>{const x=new Date(d);x.setDate(d.getDate()+i);return iso(x);});})();
      if(view==='week'){weeklyTable(dates);addUndo();return;}
      for(const label of DAY_NAMES){const h=node(grid,'div','周'+label);h.className='calendar-weekday';h.setAttribute('role','columnheader');}
      for(const date of dates){const d=fromIso(date),day=d.getDay()||7,cell=node(grid,'button');cell.type='button';cell.className='calendar-date'+(date===selected?' selected':'')+(view==='month'&&d.getMonth()!==m?' outside-month':'');cell.dataset.dropDate=date;cell.dataset.dropDay=day;cell.setAttribute('role','gridcell');const dayLabel=node(cell,'span',String(d.getDate()));dayLabel.className='calendar-date-number';const items=dayCourses(rows,date,day);if(items.length){const badge=node(cell,'small',items.length+' 门课');badge.className='calendar-count';}
        cell.addEventListener('click',()=>{selected=date;picked=date;cursor=fromIso(date);render();});cell.addEventListener('dragover',e=>{e.preventDefault();cell.classList.add('drop-target');});cell.addEventListener('dragleave',()=>cell.classList.remove('drop-target'));cell.addEventListener('drop',e=>{e.preventDefault();cell.classList.remove('drop-target');const c=rows[Number(e.dataTransfer.getData('text/plain'))];if(c)confirmMove(c,c.date?{date,day,start:c.start,end:c.end,week:c.week}:{day,start:c.start,end:c.end});});
      }
      if(picked)dayDetailFor(picked);
      addUndo();
    }
    let undoButton=null;
    function render(){canvas.textContent='';if(undoButton){undoButton.remove();undoButton=null;}monthBtn.setAttribute('aria-pressed',String(view==='month'));weekBtn.setAttribute('aria-pressed',String(view==='week'));calendarGrid();}
    render();const update=(next,times)=>{rows=next.slice();clocks=times||{};render();};update.setView=name=>{view=name==='week'?'week':'month';render();};return update;
  }
  function mount(root,options={}){
  const box=document.createElement('section');box.className='saved-course-calendar';const head=node(box,'div');head.className='calendar-head';node(head,'h2',options.title||'课程日历');const copy=node(head,'button','复制本周课表');copy.type='button';copy.className='calendar-copy';root.prepend(box);let rows=[],clocks={};try{rows=JSON.parse(window.localStorage.getItem('hmu-pocket.schedule.v1')??'[]');if(!Array.isArray(rows)||!rows.every(window.Schedule.valid))throw Error('format');}catch{node(box,'p','读取本机课表失败。');return;}try{clocks=window.Schedule.readClocks();}catch{}
  copy.addEventListener('click',()=>{
    const DAYS=['一','二','三','四','五','六','日'];
    const lines=[];
    for(let d=1;d<=7;d++){const items=rows.filter(c=>!c.date&&c.day===d).sort((a,b)=>a.start-b.start);
      if(!items.length)continue;lines.push('周'+DAYS[d-1]+'：');
      for(const c of items){const cl=clocks[String(c.start)],cl2=clocks[String(c.end)];lines.push('  第'+c.start+(c.end===c.start?'':'–'+c.end)+'节 '+(cl&&cl2?cl[0]+'–'+cl2[1]:'')+' '+c.name+(c.room?' @'+c.room:''));}}
    if(!lines.length){
      const dated=rows.filter(c=>c.date).sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start);
      for(const c of dated){const cl=clocks[String(c.start)],cl2=clocks[String(c.end)];
        lines.push(c.date+' 周'+DAY_NAMES[c.day-1]+' 第'+c.start+(c.end===c.start?'':'–'+c.end)+'节 '+(cl&&cl2?cl[0]+'–'+cl2[1]:'')+' '+c.name+(c.room?' @'+c.room:''));}
    }
    const text=lines.length?lines.join('\n'):'课表为空，先在下方导入课程。';
    const done=()=>{copy.textContent='已复制';setTimeout(()=>copy.textContent='复制本周课表',1600);};
    function manual(){
      const box=document.createElement('dialog');box.className='copy-dialog';
      const title=node(box,'h3','本周课表文本');const area=node(box,'textarea');area.value=text;area.readOnly=true;area.rows=10;
      const row=node(box,'div');row.className='copy-actions';
      const pick=node(row,'button','全选');pick.type='button';pick.addEventListener('click',()=>{area.focus();area.select();});
      const close=node(row,'button','关闭');close.type='button';close.addEventListener('click',()=>box.close());
      document.body.appendChild(box);box.showModal();area.focus();area.select();
    }
    if(navigator.clipboard?.writeText){
      navigator.clipboard.writeText(text).then(done).catch(()=>{fallbackCopy(text,done)||manual();});
    } else if(!fallbackCopy(text,done)) manual();
  });
  function fallbackCopy(text,done){const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.appendChild(area);area.select();let ok=false;try{ok=document.execCommand&&document.execCommand('copy');}catch{ok=false;}area.remove();if(ok)done();return ok;}
  return matrix(box,rows,clocks,options);}
  if(typeof module!=='undefined'&&module.exports)module.exports={upcoming:(courses,first)=>Array.from({length:7},(_,i)=>{const d=fromIso(iso(first));d.setDate(d.getDate()+i);const date=iso(d),day=d.getDay()||7;return{date,day,items:dayCourses(courses,date,day)};}),dayCourses,groupPeriods,monthCells,DEFAULT_CLOCKS};else window.Week={mount,matrix,groupPeriods,dayCourses};
})();
