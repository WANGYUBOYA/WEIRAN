// Convert copied weekly grid cells to one lesson per line. Never attach clipboard DOM.
(function(){
 const weekdays='一二三四五六日';
 function fromGrid(rows){
   const index=rows.findIndex(row=>row.filter(c=>/^(?:星期|周|礼拜)[一二三四五六日天]$/.test(c.text.trim())).length>=2);
   if(index<0)return null;
   let col=0,days=new Map(); for(const c of rows[index]){let m=c.text.trim().match(/^(?:星期|周|礼拜)([一二三四五六日天])$/); if(m)days.set(col,m[1]==='天'?'日':m[1]); col+=c.cs}
   const active=[],placed=[],periods=[];for(const [i,row] of rows.slice(index+1).entries()){
     let x=0; for(const cell of row){while((active[x]||0)>i)x++;const v=cell.text.trim();for(let k=0;k<cell.cs;k++)active[x+k]=i+cell.rs;
       if(!days.has(x)){const pm=v.match(/^(?:第\s*)?(\d{1,2})(?:\s*[-~至—]\s*(\d{1,2}))?\s*节?$/);if(pm)periods[i]=[+pm[1],+(pm[2]||pm[1])]}else if(v){placed.push({i,d:days.get(x),cell})}x+=cell.cs;
     }
   }
   const lines=[]; for(const {i,d,cell} of placed){let p=periods[i],end=periods[i+cell.rs-1];if(!p||!end||cell.cs!==1)return null;let parts=cell.text.split(/\n+/).map(s=>s.trim()).filter(Boolean);if(!parts.length)continue;lines.push([parts[0],'周'+d,`${p[0]}-${end[1]}`,parts.slice(1).join(' / ')].join('\t'))}return lines.length?lines.join('\n'):null
 }
 function toText(markup){const t=document.createElement('template');t.innerHTML=markup;const table=t.content.querySelector('table');if(!table)return null;let rows=Array.from(table.rows).slice(0,501).map(tr=>Array.from(tr.cells).map(td=>{td.querySelectorAll('br').forEach(br=>br.replaceWith('\n'));td.querySelectorAll('div,p').forEach(el=>el.append('\n'));return {text:td.textContent.trim(),cs:Math.min(64,td.colSpan||1),rs:Math.min(64,td.rowSpan||1)}}));if(rows.length>500)return null;return fromGrid(rows)||rows.map(r=>r.map(c=>c.text.replace(/[\n\t]+/g,' ')).join('\t')).join('\n')}
 if(typeof module==='object'&&module.exports)module.exports={fromGrid};else document.addEventListener('paste',e=>{const n=e.target;if(!n.matches('textarea')||document.querySelector('[aria-current=page]').dataset.tab!=='schedule')return;const h=e.clipboardData?.getData('text/html');if(!h||h.length>1000000)return;const s=toText(h);if(!s)return;e.preventDefault();n.setRangeText(s,n.selectionStart,n.selectionEnd,'end');n.dispatchEvent(new Event('input',{bubbles:true}))});
})();
