(() => {
'use strict';
const REPO='mishazujev/a4-notes-data', API='https://api.github.com/repos/'+REPO, W=794,H=1123;
const $=s=>document.querySelector(s),host=$('#pages'),status=$('#status');
const uuid=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
let token='',data=null,notebookId='',mode='pen',active=null,busy=false,dirty=false,revision=0,sha=null,timer=null,writing=null,conflict=false;
const catalog=new Map(), pageId=v=>/^[a-f0-9]{32}$/i.test((v||'').replace(/-/g,''))?(v||'').replace(/-/g,'').toLowerCase():null;
const canonical=id=>'https://app.notion.com/p/'+id;
const cleanTitle=(title,fallback)=>String(title||'').trim().slice(0,200)||fallback;
function safeDecode(s){try{return decodeURIComponent(s);}catch{return s;}}
function valid(d){return d?.version===1&&Array.isArray(d.pages)&&d.pages.length>0&&d.pages.every(p=>Array.isArray(p.strokes));}
function blank(){return {id:uuid(),strokes:[]};}
function hasInk(d){return d.pages.some(p=>p.strokes.length>0);}
function isBook(id){return !!pageId(id);}
function path(id){if(!isBook(id)&&!/^draft:[a-z0-9-]+$/i.test(id))throw Error('Invalid notebook ID');return 'notebooks/'+id.replace(':','-')+'.json';}
function fromPath(name){const id=name.replace(/\.json$/,'');return id.startsWith('draft-')?'draft:'+id.slice(6):pageId(id);}
function enc(s){const bytes=new TextEncoder().encode(s);let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);}
function dec(s){return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));}
async function api(endpoint,options={},allow404=false){
 const r=await fetch(API+endpoint,{...options,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json',...options.headers}});
 if(r.status===404&&allow404)return null;
 if(!r.ok){const e=new Error(r.status===401?'GitHub token is invalid or expired':r.status===403?'GitHub denied access or rate limit reached':r.status===409||r.status===422?'Save conflict: another device may have updated this notebook':'GitHub request failed ('+r.status+')');e.status=r.status;throw e;}return r.json();
}
async function read(id){const f=await api('/contents/'+path(id),{},true);if(!f)return null;let content=f.content;if(!content){const blob=await api('/git/blobs/'+f.sha);content=blob.content;}const value=JSON.parse(dec(content));if(!valid(value))throw Error('Invalid cloud notebook. Existing file preserved.');return {data:value,sha:f.sha};}
async function put(id,value,base){const body={message:'Save notebook '+id,content:enc(JSON.stringify(value)),...(base?{sha:base}:{})};const r=await api('/contents/'+path(id),{method:'PUT',body:JSON.stringify(body)});return r.content.sha;}
function setBusy(on){busy=on;$('#editor').inert=on;$('#pages').inert=on;$('#pages').style.opacity=on?'0.65':'1';}
function changed(){if(!data||!token)return;dirty=true;revision++;status.textContent=conflict?'Conflict — export unsaved notes':'Unsaved — will save to GitHub';clearTimeout(timer);if(!conflict)timer=setTimeout(()=>{if(active){save();return;}flush().catch(showError);},8000);}
const save=changed;
function showError(e){status.textContent=e.message||String(e);}
async function flush(force=false){
 clearTimeout(timer);
 if(!token||!data)throw Error('Connect to GitHub first.');
 if(writing){await writing;if(!dirty&&!force)return;}
 if(conflict)throw Error('Cloud conflict — export your unsaved notes before reloading.');
 if(!dirty&&!force)return;
 const rev=revision,id=notebookId,snapshot=JSON.parse(JSON.stringify(data));snapshot.updatedAt=new Date().toISOString();
 status.textContent='Saving to private GitHub…';
 writing=(async()=>{try{const next=await put(id,snapshot,sha);sha=next;catalog.set(id,snapshot.title);if(revision===rev){dirty=false;data.updatedAt=snapshot.updatedAt;}status.textContent=dirty?'More changes pending':'Saved to GitHub · Notion sync queued';}
 catch(e){if(e.status===409||e.status===422)conflict=true;dirty=true;throw e;}finally{writing=null;}})();
 await writing;
 if(dirty&&!conflict){clearTimeout(timer);timer=setTimeout(()=>flush().catch(showError),8000);}
}
async function refreshList(){
 const list=await api('/contents/notebooks',{},true)||[];
 for(const f of list){if(f.type!=='file'||!f.name.endsWith('.json'))continue;const id=fromPath(f.name);if(!id||catalog.has(id))continue;catalog.set(id,id.startsWith('draft:')?'Sketch '+id.slice(6,14):'Notion page '+id.slice(0,8));}
 const ids=[...catalog.keys()].filter(id=>id!==notebookId);
 for(let i=0;i<ids.length;i+=6)await Promise.all(ids.slice(i,i+6).map(async id=>{try{const v=await read(id);if(v)catalog.set(id,v.data.title||catalog.get(id));}catch{}}));
}
function renderNotebook(){
 const sel=$('#notebook');sel.replaceChildren();
 for(const [id,title] of catalog){const option=document.createElement('option');option.value=id;option.textContent=title;sel.append(option);}
 sel.value=notebookId;$('#notebook-title').textContent=data.title;
 $('#notion-link').hidden=!isBook(notebookId);$('#notion-link').href=isBook(notebookId)?canonical(notebookId):'#';
 $('#link-input').value='';$('#attach').textContent=isBook(notebookId)?'Open linked page':'Link sketch';$('#copy-link').hidden=false;
 $('#link-message').textContent='';$('#sync-page').hidden=true;document.title=data.title+' · A4 Notes';
}
async function openNotebook(id,title='',initial=null,existing=undefined){
 setBusy(true);
 try{
 if(data){await flush();if(dirty)await flush();}
 const remote=existing===undefined?await read(id):existing;
 active=null;notebookId=id;sha=remote?.sha||null;conflict=false;revision=0;dirty=false;
 data=initial||remote?.data||{version:1,pages:[blank()]};
 data.title=cleanTitle(remote?.data.title||title,data.title||(isBook(id)?'Notion page '+id.slice(0,8):'Unlinked sketch'));
 if(isBook(id))data.notionPage=canonical(id);else delete data.notionPage;
 catalog.set(id,data.title);renderNotebook();draw();history.replaceState(null,'',linkFor(id,data.title));window.scrollTo(0,0);
 status.textContent=remote?'Loaded from GitHub':'New cloud notebook';
 if(initial||(!remote&&isBook(id))){changed();await flush();}
 }finally{setBusy(false);}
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

$('#connect-form').onsubmit=async e=>{
 e.preventDefault();if(busy)return;token=$('#token').value.trim();$('#token').value='';$('#connect-button').disabled=true;$('#connect-message').textContent='Connecting…';
 try{const repo=await api('');if(repo.private!==true||repo.full_name!==REPO)throw Error('Storage repository is not private. Connection refused.');
 await refreshList();const r=route();await openNotebook(r.id,r.title);$('#connect-panel').hidden=true;$('#editor').hidden=false;host.hidden=false;$('#connect-message').textContent='';}
 catch(err){token='';data=null;$('#connect-message').textContent=err.message;$('#connect-panel').hidden=false;$('#editor').hidden=true;host.hidden=true;}finally{$('#connect-button').disabled=false;}
};
$('#link-form').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 try{const target=parseNotion($('#link-input').value);if(target.id===notebookId)return;await flush();setBusy(true);const remote=await read(target.id);let initial=null;
 if(!isBook(notebookId)&&hasInk(data)){
 const pages=JSON.parse(JSON.stringify(data.pages)).map(p=>({...p,id:uuid()}));
 if(!remote||!hasInk(remote.data))initial={version:1,pages};
 else if(confirm('This book already has notes. Append a copy of the current sketch as extra A4 sheets?'))initial={...remote.data,pages:[...remote.data.pages,...pages]};
 }
 const title=remote?.data.title||target.title||prompt('Book or note title (optional):','')||'';
 await openNotebook(target.id,title,initial,remote);$('#link-message').textContent=initial?'Linked copy saved. Original sketch kept.':'Opened linked notebook.';
 }catch(err){$('#link-message').textContent=err.message;setBusy(false);}
};
$('#notebook').onchange=async e=>{try{await openNotebook(e.target.value);}catch(err){showError(err);renderNotebook();}};
$('#new-sketch').onclick=async()=>{try{await openNotebook('draft:'+uuid(),'Unlinked sketch');}catch(e){showError(e);}};
$('#rename').onclick=()=>{const name=prompt('Notebook title:',data.title);if(name?.trim()){data.title=cleanTitle(name,data.title);catalog.set(notebookId,data.title);changed();renderNotebook();history.replaceState(null,'',linkFor(notebookId,data.title));}};
$('#copy-link').onclick=async()=>{const url=linkFor(notebookId,data.title);try{await navigator.clipboard.writeText(url);$('#link-message').textContent='Canvas link copied.';}catch{prompt('Copy this canvas link:',url);}};
$('#save-cloud').onclick=async()=>{try{await flush(true);$('#link-message').textContent='GitHub saved. Notion preview updates asynchronously.';}catch(e){showError(e);}};
$('#check-sync').onclick=async()=>{try{const f=await api('/contents/sync-status/'+path(notebookId).split('/').pop(),{},true);if(!f){$('#link-message').textContent='Notion sync pending or integration not configured.';return;}const s=JSON.parse(dec(f.content));$('#link-message').textContent=s.notebookUpdatedAt!==data.updatedAt?'Notion sync pending for latest save.':s.ok?'Notion updated '+s.time:'Notion sync failed: '+s.error;$('#sync-page').hidden=!s.pageId;if(s.pageId)$('#sync-page').href=canonical(s.pageId);}catch(e){showError(e);}};
$('#migrate').onclick=async()=>{
 if(!confirm('Upload old browser drawings to the private GitHub repository, then remove each local copy after successful upload?'))return;
 try{await flush();setBusy(true);const keys=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k==='a4-notes-v1'||k.startsWith('a4-notes-v1:notebook:'))keys.push(k);}
 let count=0;for(const k of keys){const old=JSON.parse(localStorage.getItem(k));if(!valid(old))continue;const id=k==='a4-notes-v1'?'draft:legacy':k.slice('a4-notes-v1:notebook:'.length);let dst=id,remote=await read(id);if(remote&&hasInk(remote.data)&&hasInk(old)){dst='draft:'+uuid();old.title=(old.title||'Sketch')+' (imported backup)';delete old.notionPage;remote=null;}else if(remote&&hasInk(remote.data)&&!hasInk(old)){localStorage.removeItem(k);continue;}
 old.title=old.title||'Imported sketch';await put(dst,old,remote?.sha);localStorage.removeItem(k);catalog.set(dst,old.title);count++;}
 const current=notebookId;data=null;await openNotebook(current);$('#link-message').textContent=count+' old notebook(s) moved to GitHub.';}catch(e){showError(e);}finally{setBusy(false);}
};
window.addEventListener('beforeunload',e=>{if(dirty||writing){e.preventDefault();e.returnValue='';}});
window.addEventListener('hashchange',()=>{if(token){const r=route();openNotebook(r.id,r.title).catch(showError);}});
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
      if(active||busy||!token)return false;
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
function select(v){mode=v;document.querySelector('#pen').classList.toggle('active',v==='pen');document.querySelector('#eraser').classList.toggle('active',v==='eraser');}
document.querySelector('#pen').onclick=()=>select('pen');document.querySelector('#eraser').onclick=()=>select('eraser');document.querySelector('#undo').onclick=()=>{const p=data.pages.at(-1);if(p.strokes.length){p.strokes.pop();save();draw();}};document.querySelector('#add').onclick=()=>{data.pages.push(blank());save();draw();host.lastChild.scrollIntoView({behavior:'smooth'});};document.querySelector('#export').onclick=()=>{const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=(data.title.replace(/[\\/:*?"<>|]/g,'-')||'a4-notes')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};document.querySelector('#import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!valid(d))throw Error();if(!confirm('Replace current notes with imported file?'))return;data={...data,pages:d.pages};save();draw();}catch{alert('Invalid notes file');}e.target.value='';};
})();