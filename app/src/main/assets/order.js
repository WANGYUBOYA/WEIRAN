(() => {
 'use strict';
 const tabs={agenda:'今日',schedule:'我的课表',services:'校园服务',notes:'备忘',settings:'设置'};
 // These source keys are the contract with the launchpad and old saved orders, not rendered text.
 const services={'hmu-academics':'哈尔滨医科大学教务系统','campus-dining':'淘宝闪购校园食堂','rain-classroom':'雨课堂',chaoxing:'超星学习通',zhihuishu:'知到智慧树',idream:'到梦空间','campus-card':'校园一卡通','hmu-account':'哈尔滨医科大学服务号'};
 const groups={tabs,services};
 const legacy=new Map(Object.entries(services).map(([id,name])=>[name,id]));
 const storageKey=key=>'xingke.order.'+key;
 function normalize(base,a){return [...new Set([...(Array.isArray(a)?a:[]),...base])].filter(x=>base.includes(x))}
 function ids(key){
   let saved;try{saved=JSON.parse(localStorage.getItem(storageKey(key)))}catch{}
   if(key==='services'&&Array.isArray(saved))saved=saved.map(id=>legacy.get(id)||id);
   return normalize(Object.keys(groups[key]),saved);
 }
 function get(key){const order=ids(key);return key==='services'?order.map(id=>services[id]):order}
 function apply(){const nav=document.querySelector('nav');for(const id of ids('tabs')){const b=nav.querySelector(`[data-tab="${id}"]`);if(b)nav.append(b)}}
 function add(parent,tag,text){const el=document.createElement(tag);if(text)el.textContent=text;parent.append(el);return el}
 function mount(box){
   const details=add(box,'details');add(details,'summary','调整功能顺序');
   add(details,'p','拖动左侧手柄调整顺序，或使用上移、下移按钮。');
   for(const [key,title] of [['tabs','主导航'],['services','校园服务（置顶项优先）']]){
     add(details,'h3',title);const list=add(details,'div');list.className='order-list';
     const status=add(details,'small');status.setAttribute('role','status');
     function move(from,to,focusStep){
       const a=ids(key),start=a.indexOf(from);if(start<0||to===start||to<0||to>=a.length)return;
       a.splice(start,1);a.splice(to,0,from);
       try{localStorage.setItem(storageKey(key),JSON.stringify(a))}catch{status.textContent='未能保存顺序，请重试';return}
       if(key==='tabs')apply();render();status.textContent=groups[key][from]+'已移至第 '+(to+1)+' 位';
       if(focusStep){const buttons=list.children[to].querySelectorAll('button');(Array.from(buttons).find(b=>!b.disabled&&b.dataset.step===focusStep)||Array.from(buttons).find(b=>!b.disabled))?.focus()}
     }
     function render(){
       list.replaceChildren();const a=ids(key);
       a.forEach((id,i)=>{
         const name=groups[key][id],row=add(list,'div');row.className='order-row';row.dataset.orderId=id;
         const grip=add(row,'span','⠿');grip.className='order-grip';grip.setAttribute('aria-hidden','true');
         add(row,'span',(i+1)+'. '+name).className='order-name';
         for(const [step,s] of [[-1,'上移'],[1,'下移']]){
           const b=add(row,'button',s);b.type='button';b.dataset.step=String(step);b.setAttribute('aria-label',s+name);
           b.disabled=i+step<0||i+step>=a.length;b.onclick=()=>move(id,i+step,b.dataset.step);
         }
       });
     }
     let drag=null;
     function clearMark(){if(drag?.mark){delete drag.mark.dataset.drop;drag.mark=null}}
     function target(e){
       clearMark();const rect=list.getBoundingClientRect();
       if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return -1;
       const others=Array.from(list.children).filter(row=>row!==drag.row);
       const before=others.findIndex(row=>{const r=row.getBoundingClientRect();return e.clientY<r.top+r.height/2});
       const i=before<0?others.length:before;
       if(i!==Array.from(list.children).indexOf(drag.row)){
         drag.mark=others[before<0?others.length-1:i];drag.mark.dataset.drop=before<0?'after':'before';
       }
       return i;
     }
     list.onpointerdown=e=>{
       const grip=e.target.closest('.order-grip');if(!grip||drag||!e.isPrimary||e.button!==0)return;
       list.setPointerCapture(e.pointerId);drag={row:grip.parentElement,pointer:e.pointerId};drag.row.classList.add('order-dragging');e.preventDefault();
     };
     list.onpointermove=e=>{if(drag?.pointer===e.pointerId)target(e)};
     function finish(e,drop){
       if(drag?.pointer!==e.pointerId)return;
       const row=drag.row,to=drop?target(e):-1;clearMark();row.classList.remove('order-dragging');drag=null;
       if(list.hasPointerCapture(e.pointerId))list.releasePointerCapture(e.pointerId);
       if(to>=0)move(row.dataset.orderId,to);
     }
     list.onpointerup=e=>finish(e,true);list.onpointercancel=list.onlostpointercapture=e=>finish(e,false);
     render();const reset=add(details,'button','恢复'+title.split('（')[0]+'默认顺序');reset.type='button';
     reset.onclick=()=>{try{localStorage.removeItem(storageKey(key))}catch{status.textContent='未能恢复顺序，请重试';return}if(key==='tabs')apply();render();status.textContent='已恢复默认顺序'};
   }
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={normalize};else window.FeatureOrder={apply,mount,get};})();
