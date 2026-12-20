(() => {
'use strict';
const KEY='a4-notes-v1', PREFIX=KEY+':notebook:', W=794, H=1123;
const $=s=>document.querySelector(s);
let data, notebookId='draft:legacy', mode='pen', active=null;
const host=$('#pages'), status=$('#status');
const uuid=()=>globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`;
function blank(){return {id:uuid(),strokes:[]};}
const pageId=value=>/^[a-f0-9]{32}$/i.test((value||'').replace(/-/g,''))?(value||'').replace(/-/g,'').toLowerCase():null;
const canonical=id=>'https://app.notion.com/p/'+id;
const key=id=>id==='draft:legacy'?KEY:PREFIX+id;
const cleanTitle=(title,fallback)=>String(title||'').trim().slice(0,200)||fallback;
function safeDecode(s){try{return decodeURIComponent(s);}catch{return s;}}
function valid(d){return d?.version===1&&Array.isArray(d.pages)&&d.pages.length>0&&d.pages.every(p=>Array.isArray(p.strokes));}
function read(id){try{const d=JSON.parse(localStorage.getItem(key(id)));return valid(d)?d:null;}catch{return null;}}
function hasInk(d){return d.pages.some(p=>p.strokes.length>0);}
function isBook(id){return !!pageId(id);}
function save(){
  try{localStorage.setItem(key(notebookId),JSON.stringify(data));status.textContent='Saved on this device';return true;}
  catch{status.textContent='Not saved — export your notes';return false;}
}
function route(){
  const m=location.hash.match(/^#book=([a-f0-9-]+)(?:&title=(.*))?$/i);
  if(m&&pageId(m[1]))return {id:pageId(m[1]),title:safeDecode(m[2]||'')};
  const d=location.hash.match(/^#draft=([a-z0-9:-]+)$/i);
  if(d)return {id:'draft:'+d[1].replace(/^draft:/,'')};
  return {id:'draft:legacy'};
}
function linkFor(id,title){
  const u=new URL(location.href);u.search='';u.hash=isBook(id)?'book='+id+'&title='+encodeURIComponent(title||''):'draft='+id.slice(6);return u.href;
}
function renderNotebook(){
  const select=$('#notebook');
  select.replaceChildren();
  const ids=new Set([notebookId]);
  try{if(read('draft:legacy'))ids.add('draft:legacy');for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k.startsWith(PREFIX))ids.add(k.slice(PREFIX.length));}}catch{}
  for(const id of ids){const n=id===notebookId?data:read(id);if(!n)continue;const opt=document.createElement('option');opt.value=id;opt.textContent=n.title||'Unlinked sketch';select.append(opt);}
  select.value=notebookId;
  $('#notebook-title').textContent=data.title;
  $('#notion-link').hidden=!isBook(notebookId);
  $('#notion-link').href=isBook(notebookId)?canonical(notebookId):'#';
  $('#link-input').value='';$('#link-input').placeholder='Paste a Notion book or note page URL';
  $('#attach').textContent=isBook(notebookId)?'Open linked page':'Link sketch';
  $('#copy-link').hidden=!isBook(notebookId);
  document.title=data.title+' · A4 Notes';
}
function openNotebook(id,title='',initial=null,updateURL=true){
  active=null;notebookId=id;
  const existing=read(id);
  data=initial||existing||{version:1,pages:[blank()]};
  data.title=cleanTitle(title, data.title||(isBook(id)?'Notion page '+id.slice(0,8):'Unlinked sketch'));
  if(isBook(id))data.notionPage=canonical(id);else delete data.notionPage;
  save();renderNotebook();draw();
  if(updateURL)history.replaceState(null,'',linkFor(id,data.title));
  window.scrollTo(0,0);
}
function parseNotion(raw){
  const url=new URL(raw.trim());
  if(url.protocol!=='https:'||!/(^|\.)notion\.(so|com|site)$/i.test(url.hostname))throw Error('Use an HTTPS Notion page link.');
  const segment=url.pathname.split('/').filter(Boolean).pop()||'';
  const match=segment.match(/([a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i);
  const id=match&&pageId(match[1]);
  if(!id)throw Error('Copy the link to the individual Notion page, not a view or block.');
  if(url.searchParams.has('v')||['43c9e7589a23803dbffaf3aba84e0106','1b89e7589a23801ea5c9cad1a2255eea'].includes(id))throw Error('Open an individual book or note page and copy its link, rather than the database URL.');
  const slug=safeDecode(segment.slice(0,match.index)).replace(/-+$/,'').replace(/-/g,' ').trim();
  return {id,title:slug};
}
$('#link-form').onsubmit=e=>{
  e.preventDefault();
  try{
    const target=parseNotion($('#link-input').value);
    if(target.id===notebookId){$('#link-input').value='';return;}
    if(!save())throw Error('Export your current notes before switching.');
    const saved=read(target.id);
    let initial=null;
    if(!isBook(notebookId)&&hasInk(data)){
      if(saved&&hasInk(saved)){
        if(confirm('This Notion page already has drawings. Add a copy of the current sketch as extra A4 sheets? (Cancel opens its existing drawings without copying.)'))initial={...saved,pages:[...saved.pages,...JSON.parse(JSON.stringify(data.pages)).map(p=>({...p,id:uuid()}))]};
      }else initial={version:1,pages:JSON.parse(JSON.stringify(data.pages))};
    }
    const proposed=saved?.title||target.title||(!isBook(notebookId)&&data.title!=='Unlinked sketch'?data.title:'');
    const title=proposed||prompt('Enter the book or note title (optional):','')||'';
    openNotebook(target.id,title,initial);
    $('#link-message').textContent=initial?'Sketch copied and linked. Original sketch kept.':'Notion canvas opened.';
  }catch(err){$('#link-message').textContent=err.message||'Invalid Notion link.';}
};
$('#notebook').onchange=e=>{if(save())openNotebook(e.target.value);else renderNotebook();};
$('#new-sketch').onclick=()=>{if(save())openNotebook('draft:'+uuid(),'Unlinked sketch');};
$('#rename').onclick=()=>{const name=prompt('Notebook title:',data.title);if(name?.trim()){data.title=cleanTitle(name,data.title);save();renderNotebook();history.replaceState(null,'',linkFor(notebookId,data.title));}};
$('#copy-link').onclick=async()=>{const url=linkFor(notebookId,data.title);try{await navigator.clipboard.writeText(url);$('#link-message').textContent='Canvas link copied.';}catch{prompt('Copy this canvas link:',url);}};
window.addEventListener('hashchange',()=>{if(save()){const r=route();openNotebook(r.id,r.title,null,false);}});
function paint(canvas,page){const c=canvas.getContext('2d');c.clearRect(0,0,W,H);c.fillStyle='#fff';c.fillRect(0,0,W,H);for(const s of page.strokes){if(!s.points.length)continue;c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.width;c.lineCap='round';c.lineJoin='round';c.beginPath();c.moveTo(s.points[0][0],s.points[0][1]);for(const p of s.points.slice(1))c.lineTo(p[0],p[1]);if(s.points.length===1){c.arc(s.points[0][0],s.points[0][1],s.width/2,0,Math.PI*2);c.fill();}else c.stroke();}}
function draw(){
  host.replaceChildren();
  data.pages.forEach((page,i)=>{
    const wrap=document.createElement('div');wrap.className='sheet';
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;
    canvas.style.touchAction='none';canvas.style.userSelect='none';
    canvas.style.webkitUserSelect='none';canvas.style.webkitTouchCallout='none';
    canvas.style.cursor='crosshair';
    const number=document.createElement('span');number.className='number';
    number.textContent=`${i+1} / ${data.pages.length}`;
    wrap.append(canvas,number);host.append(wrap);paint(canvas,page);
    const point=e=>{
      const r=canvas.getBoundingClientRect();
      return [Math.max(0,Math.min(W,(e.clientX-r.left)*W/r.width)),Math.max(0,Math.min(H,(e.clientY-r.top)*H/r.height))];
    };
    const erase=p=>{
      let nearest=-1,dist=Infinity;
      page.strokes.forEach((s,j)=>s.points.forEach(q=>{
        const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<dist){dist=d;nearest=j;}
      }));
      if(dist<25&&nearest>=0)page.strokes.splice(nearest,1);
    };
    const start=(e,id)=>{
      if(active)return false;
      const p=point(e);
      active={id,page,canvas,mode};
      if(mode==='eraser')erase(p);
      else page.strokes.push({color:'#161616',width:4,points:[p]});
      paint(canvas,page);save();return true;
    };
    const move=(e,id)=>{
      if(!active||active.id!==id||active.canvas!==canvas)return;
      const p=point(e);
      if(active.mode==='eraser')erase(p);
      else {
        const s=page.strokes[page.strokes.length-1];
        if(s)s.points.push(p);
      }
      paint(canvas,page);
    };
    const end=id=>{
      if(active&&active.id===id&&active.canvas===canvas){active=null;save();}
    };
    if(window.PointerEvent){
      canvas.addEventListener('pointerdown',e=>{
        if(e.pointerType==='mouse'&&e.button!==0)return;
        // A wide contact is not necessarily a palm. Accept fingers and pens.
        e.preventDefault();
        if(!start(e,e.pointerId))return;
        try{canvas.setPointerCapture(e.pointerId);}catch{/* Drawing still works without capture. */}
      },{passive:false});
      canvas.addEventListener('pointermove',e=>{
        if(active?.id!==e.pointerId||active.canvas!==canvas)return;
        e.preventDefault();
        const events=e.getCoalescedEvents?.();
        if(events?.length){for(const event of events)move(event,e.pointerId);}
        else move(e,e.pointerId);
      },{passive:false});
      for(const type of ['pointerup','pointercancel','lostpointercapture']){
        canvas.addEventListener(type,e=>end(e.pointerId));
      }
      canvas.addEventListener('pointerleave',e=>{
        if(!canvas.hasPointerCapture?.(e.pointerId))end(e.pointerId);
      });
    }else{
      // Older embedded browsers may expose touch and mouse events only.
      let lastTouch=0;
      canvas.addEventListener('touchstart',e=>{
        e.preventDefault();lastTouch=Date.now();
        const t=e.changedTouches[0];if(t)start(t,t.identifier);
      },{passive:false});
      canvas.addEventListener('touchmove',e=>{
        e.preventDefault();lastTouch=Date.now();
        for(const t of Array.from(e.changedTouches))move(t,t.identifier);
      },{passive:false});
      for(const type of ['touchend','touchcancel'])canvas.addEventListener(type,e=>{
        e.preventDefault();lastTouch=Date.now();
        for(const t of Array.from(e.changedTouches))end(t.identifier);
      },{passive:false});
      canvas.addEventListener('mousedown',e=>{
        if(e.button!==0||Date.now()-lastTouch<800)return;
        e.preventDefault();start(e,'mouse');
      });
      canvas.addEventListener('mousemove',e=>move(e,'mouse'));
      for(const type of ['mouseup','mouseleave'])canvas.addEventListener(type,()=>end('mouse'));
    }
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
  });
}
window.addEventListener('pagehide',save);
window.addEventListener('blur',()=>{if(active){active=null;save();}});
function select(v){mode=v;document.querySelector('#pen').classList.toggle('active',v==='pen');document.querySelector('#eraser').classList.toggle('active',v==='eraser');}
document.querySelector('#pen').onclick=()=>select('pen');document.querySelector('#eraser').onclick=()=>select('eraser');document.querySelector('#undo').onclick=()=>{const p=data.pages.at(-1);if(p.strokes.length){p.strokes.pop();save();draw();}};document.querySelector('#add').onclick=()=>{data.pages.push(blank());save();draw();host.lastChild.scrollIntoView({behavior:'smooth'});};document.querySelector('#export').onclick=()=>{const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=(data.title.replace(/[\\/:*?"<>|]/g,'-')||'a4-notes')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};document.querySelector('#import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(d.version!==1||!Array.isArray(d.pages)||!d.pages.every(p=>Array.isArray(p.strokes)))throw Error();if(!confirm('Replace current notes with imported file?'))return;data={...data,pages:d.pages};save();draw();}catch{alert('Invalid notes file');}e.target.value='';};const initial=route();openNotebook(initial.id,initial.title,null,false);
})();