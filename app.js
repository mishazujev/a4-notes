(() => {
'use strict';
const KEY='a4-notes-v1', W=794, H=1123;
let data, mode='pen', active=null;
const host=document.querySelector('#pages'), status=document.querySelector('#status');
function blank(){return {id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`,strokes:[]};}
try{data=JSON.parse(localStorage.getItem(KEY));if(!data||!Array.isArray(data.pages)||!data.pages.length)throw Error();}catch{data={version:1,pages:[blank()]};}
function save(){try{localStorage.setItem(KEY,JSON.stringify(data));status.textContent='Saved locally';}catch{status.textContent='Storage full: export now';}}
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
document.querySelector('#pen').onclick=()=>select('pen');document.querySelector('#eraser').onclick=()=>select('eraser');document.querySelector('#undo').onclick=()=>{const p=data.pages.at(-1);if(p.strokes.length){p.strokes.pop();save();draw();}};document.querySelector('#add').onclick=()=>{data.pages.push(blank());save();draw();host.lastChild.scrollIntoView({behavior:'smooth'});};document.querySelector('#export').onclick=()=>{const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='a4-notes.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};document.querySelector('#import').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(d.version!==1||!Array.isArray(d.pages)||!d.pages.every(p=>Array.isArray(p.strokes)))throw Error();if(!confirm('Replace current notes with imported file?'))return;data=d;save();draw();}catch{alert('Invalid notes file');}e.target.value='';};save();draw();
})();