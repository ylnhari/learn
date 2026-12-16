/* system-design kit: shared helpers + components for every design page.
   Load order in a page: assets/ds.css, then this file, then the page's own <script>, which ends with SD.finish().
   Components (see designs/_template/index.html for working examples):
     SD.arch(svgSel, spec)        architecture diagram + step-through request flows
     SD.estimator(boxSel, spec)   back-of-envelope calculator with live sliders and formulas
     SD.fmt.num/bytes/qps/ms      number formatting
   Low-level SVG helpers: S, T, R, L, P, C, clear, seg, stats, mulberry32. */
const NS="http://www.w3.org/2000/svg";
const $=q=>document.querySelector(q);
function S(tag,a,p){const e=document.createElementNS(NS,tag);if(a)for(const k in a)e.setAttribute(k,a[k]);if(p)p.appendChild(e);return e;}
function T(p,x,y,str,a){const t=S('text',Object.assign({x,y},a||{}),p);t.textContent=str;return t;}
function R(p,x,y,w,h,style,extra){return S('rect',Object.assign({x,y,width:Math.max(0,w),height:Math.max(0,h),style},extra||{}),p);}
function clear(e){while(e.firstChild)e.removeChild(e.firstChild);}
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
const G=i=>`var(--g${i})`;
const PAL=i=>`hsl(${(i*47+205)%360} 78% 76%)`;
function seg(box,opts,init,cb){box.innerHTML='';opts.forEach(o=>{const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=o.l;b.setAttribute('aria-pressed',String(o.v===init));b.onclick=()=>{[...box.children].forEach(c=>c.setAttribute('aria-pressed','false'));b.setAttribute('aria-pressed','true');cb(o.v);};box.appendChild(b);});}

let GLT=[];
function secLink(s){return String(s).replace(/(<a\b[\s\S]*?<\/a>)|\b([Ss]ection|Extras) ((?:0\d|1\d|A\d|X\d)(?:\.\d)?)\b/g,(m,a,w,n)=>{if(a)return a;const id=SECID[n];return id?`<a class="xref" href="#${id}">${w} ${n}</a>`:m;});}
const SECID={};document.querySelectorAll('section[id] .sh .n').forEach(n=>{SECID[n.textContent.trim()]=n.closest('section').id;});
function glink(s){return secLink(glink0(s));}
function glink0(s){s=String(s);const used=new Set();return s.split(/(<a\b[\s\S]*?<\/a>|<[^>]+>)/).map(part=>{if(part.startsWith('<'))return part;for(const [t,k] of GLT){if(used.has(k))continue;const esc=t.replace(/[-]/g,'\\-');const re=new RegExp('(^|[^A-Za-z-])('+esc+')(?![A-Za-z])',t===t.toUpperCase()?'':'i');const m=part.match(re);if(m){used.add(k);const i=m.index+m[1].length;part=part.slice(0,i)+'\u0000'+k+'\u0001'+m[2]+'\u0002'+part.slice(i+m[2].length);}}return part.replace(/\u0000([^\u0001]+)\u0001([^\u0002]+)\u0002/g,'<a class="gl" href="#g-$1">$2</a>');}).join('');}
function stats(box,arr){box.innerHTML=arr.map(s=>`<div class="stat ${s.c||''}"><b>${s.v}</b><span>${glink(s.l)}</span></div>`).join('');}
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}
function fmt(n,d){return n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});}


const L=(p,x1,y1,x2,y2,st)=>S('line',{x1,y1,x2,y2,style:st||'stroke:var(--muted);stroke-width:1'},p);
const P=(p,d,st)=>S('path',{d,style:st},p);
const C=(p,cx,cy,r,st)=>S('circle',{cx,cy,r,style:st},p);
const SD={};
SD.setGlossary=arr=>{GLT=arr;};
SD.fmt={
  num:v=>{const a=Math.abs(v);if(a>=1e12)return (v/1e12).toFixed(a>=1e13?0:1)+'T';if(a>=1e9)return (v/1e9).toFixed(a>=1e10?0:1)+'B';if(a>=1e6)return (v/1e6).toFixed(a>=1e7?0:1)+'M';if(a>=1e3)return (v/1e3).toFixed(a>=1e4?0:1)+'K';return a>=10||Number.isInteger(v)?String(Math.round(v)):v.toFixed(1);},
  bytes:v=>{const u=['B','KB','MB','GB','TB','PB','EB'];let i=0;while(Math.abs(v)>=1000&&i<u.length-1){v/=1000;i++;}return (Math.abs(v)>=10?Math.round(v):v.toFixed(1))+' '+u[i];},
  qps:v=>SD.fmt.num(v)+'/s',
  ms:v=>v>=1000?(v/1000).toFixed(1)+' s':(v>=10?Math.round(v):v.toFixed(1))+' ms'};

/* ---------- SD.arch: architecture diagram with step-through flows ----------
spec = {
  viewBox:[w,h],
  nodes:[{id,label,sub?,x,y,w?,h?,kind}],   kind: client | edge | service | cache | store | queue | external | worker
  edges:[{from,to,label?,dashed?}],          drawn as straight arrows between box borders
  flows:[{name, steps:[{from,to,note}]}],    each step lights up one hop; note explains it
  controls:'#id', note:'#id'                 containers for the flow picker/buttons and the step note
} */
SD.KINDS={client:['var(--surface-2)','client'],edge:['var(--g2)','edge / load balancer'],service:['var(--accent-soft)','service'],worker:['var(--g1)','worker / async'],cache:['var(--g0)','cache'],store:['var(--g3)','database / storage'],queue:['var(--g1)','queue / stream'],external:['var(--idle)','external']};
SD.arch=function(sel,spec){
  const svg=$(sel),[W,H]=spec.viewBox||[760,420];svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  const byId={};spec.nodes.forEach(n=>{n.w=n.w||130;n.h=n.h||48;byId[n.id]=n;});
  let flow=0,step=-1,timer=null;
  const border=(n,tx,ty)=>{const cx=n.x+n.w/2,cy=n.y+n.h/2,dx=tx-cx,dy=ty-cy;if(!dx&&!dy)return [cx,cy];const s=Math.min(Math.abs((n.w/2+4)/(dx||1e-9)),Math.abs((n.h/2+4)/(dy||1e-9)));return [cx+dx*s,cy+dy*s];};
  const ends=(a,b)=>{const A=byId[a],B=byId[b];if(!A||!B)throw new Error('arch: unknown node '+(A?b:a));const [x1,y1]=border(A,B.x+B.w/2,B.y+B.h/2),[x2,y2]=border(B,A.x+A.w/2,A.y+A.h/2);return [x1,y1,x2,y2];};
  function render(){clear(svg);const cur=step>=0&&spec.flows&&spec.flows[flow]?spec.flows[flow].steps[step]:null;
    const done=new Set();if(spec.flows&&spec.flows[flow])spec.flows[flow].steps.slice(0,Math.max(0,step)).forEach(s=>done.add(s.from+'>'+s.to));
    const drawEdge=(a,b,label,dashed,mode)=>{const [x1,y1,x2,y2]=ends(a,b);const col=mode==='cur'?'var(--accent)':mode==='done'?'color-mix(in srgb,var(--accent) 55%,var(--muted))':'var(--muted)';
      L(svg,x1,y1,x2,y2,`stroke:${col};stroke-width:${mode==='cur'?3:mode==='done'?2:1.3};${dashed?'stroke-dasharray:5 4;':''}fill:none`).setAttribute('marker-end',mode==='cur'?'url(#sdArrCur)':'url(#sdArr)');
      if(label){const mx=(x1+x2)/2,my=(y1+y2)/2;const t=T(svg,mx,my-6,label,{'text-anchor':'middle',style:`font-size:11px;font-weight:600;fill:${mode==='cur'?'var(--accent)':'var(--muted)'};paint-order:stroke;stroke:var(--surface);stroke-width:4`});}
      if(mode==='cur'&&!RM){const d=S('circle',{r:5,style:'fill:var(--accent)'},svg);S('animateMotion',{dur:'1.1s',repeatCount:'indefinite',path:`M${x1},${y1}L${x2},${y2}`},d);}};
    const drawn=new Set();
    (spec.edges||[]).forEach(e=>{const k=e.from+'>'+e.to;drawn.add(k);drawEdge(e.from,e.to,e.label,e.dashed,cur&&cur.from===e.from&&cur.to===e.to?'cur':done.has(k)?'done':'');});
    if(cur&&!drawn.has(cur.from+'>'+cur.to))drawEdge(cur.from,cur.to,cur.label,false,'cur');
    spec.nodes.forEach(n=>{const [fill]=SD.KINDS[n.kind]||SD.KINDS.service;const on=cur&&(cur.from===n.id||cur.to===n.id);
      R(svg,n.x,n.y,n.w,n.h,`fill:${fill};stroke:${on?'var(--accent)':'var(--line)'};stroke-width:${on?2.5:1.2}`,{rx:n.kind==='store'?14:9});
      T(svg,n.x+n.w/2,n.y+(n.sub?n.h/2-2:n.h/2+5),n.label,{'text-anchor':'middle',style:'font-size:12.5px;font-weight:800;fill:var(--on-fill)'});
      if(n.sub)T(svg,n.x+n.w/2,n.y+n.h/2+13,n.sub,{'text-anchor':'middle',style:'font-size:10.5px;fill:var(--on-fill);opacity:.8'});});
    const used=[...new Set(spec.nodes.map(n=>n.kind))];let lx=10;used.forEach(k=>{const [f,l]=SD.KINDS[k]||SD.KINDS.service;R(svg,lx,H-18,12,12,`fill:${f};stroke:var(--line)`,{rx:3});T(svg,lx+16,H-8,l,{style:'font-size:10.5px;fill:var(--muted)'});lx+=30+l.length*6.6;});
    if(spec.note){const nb=$(spec.note);if(nb)nb.innerHTML=cur?glink(`<b>Step ${step+1} of ${spec.flows[flow].steps.length}:</b> ${cur.note}`):(spec.flows&&spec.flows.length?glink(`Pick a flow and press <b>Next</b> or <b>Play</b> to follow one request through the system.`):'');}}
  if(spec.controls&&spec.flows&&spec.flows.length){const box=$(spec.controls);box.innerHTML='<div class="seg"></div><button class="btn solid" type="button">◀ Prev</button><button class="btn solid" type="button">Next ▶</button><button class="btn solid" type="button">Play</button>';
    const [sg,pv,nx,pl]=box.children;const stop=()=>{if(timer){clearInterval(timer);timer=null;pl.textContent='Play';}};
    seg(sg,spec.flows.map((f,i)=>({l:f.name,v:i})),0,v=>{stop();flow=v;step=-1;render();});
    pv.onclick=()=>{stop();step=Math.max(-1,step-1);render();};nx.onclick=()=>{stop();step=Math.min(spec.flows[flow].steps.length-1,step+1);render();};
    pl.onclick=()=>{if(timer){stop();return;}pl.textContent='Pause';if(step>=spec.flows[flow].steps.length-1)step=-1;timer=setInterval(()=>{step++;render();if(step>=spec.flows[flow].steps.length-1)stop();},1800);};}
  render();return {render,setFlow:i=>{flow=i;step=-1;render();}};
};

/* ---------- SD.estimator: back-of-envelope calculator ----------
spec = {
  inputs:[{id,label,min,max,step,value,fmt?}],                   fmt(v) for the shown value
  outputs:[{label, f:(v)=>number, fmt:'num'|'bytes'|'qps'|'ms', formula:'text', warn?:(x,v)=>bool}],
  svg?:'#id'                                                      optional: draws outputs as log-scale bars
} v is an object {inputId:value}. */
SD.estimator=function(sel,spec){const box=$(sel);box.innerHTML='';const ctl=document.createElement('div');ctl.className='controls';box.appendChild(ctl);
  const inputs={};spec.inputs.forEach(inp=>{const l=document.createElement('label');l.className='ctl';l.innerHTML=`${inp.label} <span class="mono"></span><input type="range" min="${inp.min}" max="${inp.max}" step="${inp.step||1}" value="${inp.value}">`;ctl.appendChild(l);inputs[inp.id]=[l.querySelector('input'),l.querySelector('span'),inp];});
  const list=document.createElement('div');list.className='formula';box.appendChild(list);const st=document.createElement('div');st.className='stats';box.appendChild(st);
  function render(){const v={};for(const k in inputs){const [i,s,d]=inputs[k];v[k]=+i.value;s.textContent=d.fmt?d.fmt(+i.value):SD.fmt.num(+i.value);}
    const res=spec.outputs.map(o=>{const x=o.f(v);return {o,x,txt:(SD.fmt[o.fmt]||SD.fmt.num)(x)};});
    list.innerHTML=res.map(r=>`<div><b>${r.o.label}</b> = ${r.o.formula||''} = <b>${r.txt}</b></div>`).join('');
    stats(st,res.map(r=>({v:r.txt,l:r.o.label,c:r.o.warn&&r.o.warn(r.x,v)?'warn':''})));
    if(spec.svg){const svg=$(spec.svg);clear(svg);const W=760,rowH=34,H=res.length*rowH+20;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
      const lg=res.map(r=>Math.log10(Math.max(1,Math.abs(r.x)))),mx=Math.max(1,...lg);
      res.forEach((r,i)=>{const y=10+i*rowH,w=Math.max(4,lg[i]/mx*420);T(svg,200,y+18,r.o.label,{'text-anchor':'end',style:'font-size:12px;font-weight:700'});R(svg,210,y+4,w,22,`fill:${r.o.warn&&r.o.warn(r.x,v)?'var(--bad)':'var(--accent)'}`,{rx:5});T(svg,216+w,y+20,r.txt,{style:'font-size:12.5px;font-weight:800'});});}}
  Object.values(inputs).forEach(([i])=>i.addEventListener('input',render));render();};

/* ---------- SD.finish: call once at the end of the page script ---------- */
SD.finish=function(){
  const defs=document.createElementNS(NS,'svg');defs.setAttribute('width',0);defs.setAttribute('height',0);defs.style.position='absolute';
  defs.innerHTML='<defs><marker id="sdArr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--muted)"/></marker><marker id="sdArrCur" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--accent)"/></marker><pattern id="hatchBad" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--bad);stroke-width:2"/></pattern></defs>';
  document.body.prepend(defs);
/* layout: split each figure section into a text column and a figure column */
document.querySelectorAll('main section').forEach(sec=>{if(!sec.querySelector(':scope > .fig'))return;
  const t=document.createElement('div'),f=document.createElement('div');t.className='col-text';f.className='col-fig';
  [...sec.children].forEach(ch=>{(ch.classList.contains('fig')?f:t).appendChild(ch);});sec.append(t,f);sec.classList.add('split');});
/* nav highlight */
(function(){const links=[...document.querySelectorAll('nav.rail a')],secs=[...document.querySelectorAll('main section[id]')],rail=document.querySelector('nav.rail');let cur=null,tick=0;
  function upd(){tick=0;const line=innerHeight*0.3;let act=null;for(const s of secs){if(s.getBoundingClientRect().top<=line)act=s;else break;}
    if(secs.length&&secs[0].getBoundingClientRect().top>line)act=null;if(act===cur)return;cur=act;
    links.forEach(l=>l.classList.toggle('on',!!act&&l.getAttribute('href')==='#'+act.id));
    const on=links.find(l=>l.classList.contains('on'));if(on&&rail){const r=on.getBoundingClientRect(),rr=rail.getBoundingClientRect();if(r.top<rr.top+40||r.bottom>rr.bottom-40)rail.scrollTo({top:rail.scrollTop+(r.top-rr.top)-rr.height/2,behavior:RM?'auto':'smooth'});}}
  addEventListener('scroll',()=>{if(!tick)tick=requestAnimationFrame(upd);},{passive:true});addEventListener('resize',upd);
  links.forEach(l=>l.addEventListener('click',()=>{const s=document.querySelector(l.getAttribute('href'));setTimeout(()=>{cur=s;links.forEach(x=>x.classList.toggle('on',x===l));},RM?0:700);}));upd();})();

(function(){
  const skip=el=>el.closest('a,svg,script,style,nav,button,.formula');
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>/([Ss]ection|Extras) (0\d|1\d|A\d|X\d)/.test(n.nodeValue)&&!skip(n.parentElement)?1:2});
  const list=[];while(walk.nextNode())list.push(walk.currentNode);
  list.forEach(n=>{const span=document.createElement('span');span.innerHTML=secLink(n.nodeValue.replace(/&/g,'&amp;').replace(/</g,'&lt;'));n.replaceWith(...span.childNodes);});
  const back=document.createElement('button');back.type='button';back.className='backbtn';back.textContent='← back';back.hidden=true;document.body.appendChild(back);
  let ret=null;
  document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a||a.closest('nav')||e.defaultPrevented)return;ret=window.scrollY;back.hidden=false;},true);
  back.onclick=()=>{if(ret!==null)window.scrollTo({top:ret,behavior:'smooth'});ret=null;back.hidden=true;};
})();

/* contrast guard: after any SVG redraw, re-colour labels that are too faint on what sits behind them */
(function(){
  const rgb=s=>{const m=String(s).match(/rgba?\(([^)]+)\)/);if(!m)return null;const v=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return {r:v[0],g:v[1],b:v[2],a:v.length>3?v[3]:1};};
  const lum=c=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4);};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
  const cr=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const mix=(f,b,a)=>({r:f.r*a+b.r*(1-a),g:f.g*a+b.g*(1-a),b:f.b*a+b.b*(1-a)});
  const probe=document.createElement('span');probe.style.display='none';document.body.appendChild(probe);
  const col=v=>{probe.style.color=`var(${v})`;return rgb(getComputedStyle(probe).color);};
  function bgOf(el){while(el&&el!==document.documentElement){const c=rgb(getComputedStyle(el).backgroundColor);if(c&&c.a>0.5)return c;el=el.parentElement;}return col('--bg');}
  function fix(svg){if(!svg.isConnected)return;const sr=svg.getBoundingClientRect();if(!sr.width)return;
    const ink=col('--ink'),onf=col('--on-fill'),page=bgOf(svg);
    const shapes=[...svg.querySelectorAll('rect,circle,ellipse,polygon,path')];
    const boxes=shapes.map(s=>{const cs=getComputedStyle(s),f=rgb(cs.fill);if(!f||f.a===0)return null;const own=parseFloat((s.getAttribute('style')||'').match(/(?:^|;)\s*opacity\s*:\s*([\d.]+)/)?.[1]??'1');const op=own*(+cs.fillOpacity||1)*f.a;if(op<0.3)return null;const r=s.getBoundingClientRect();if(r.width<4||r.height<4)return null;return {s,r,c:mix(f,page,Math.min(op,1))};});
    svg.querySelectorAll('text').forEach(t=>{if(t.dataset.of===undefined)t.dataset.of=t.style.fill||'';t.style.fill=t.dataset.of;const r=t.getBoundingClientRect();if(!r.width)return;const cx=r.left+r.width/2,cy=r.top+r.height/2;
      let bg=page;for(let i=boxes.length-1;i>=0;i--){const b=boxes[i];if(!b)continue;if(!(b.s.compareDocumentPosition(t)&Node.DOCUMENT_POSITION_FOLLOWING))continue;if(cx>=b.r.left&&cx<=b.r.right&&cy>=b.r.top&&cy<=b.r.bottom){let inside=true;try{const m=b.s.getScreenCTM();if(m&&b.s.isPointInFill){const q=new DOMPoint(cx,cy).matrixTransform(m.inverse());inside=b.s.isPointInFill(q);}}catch(e){}if(inside){bg=b.c;break;}}}
      const tc=rgb(getComputedStyle(t).fill);if(!tc)return;const vb=svg.viewBox&&svg.viewBox.baseVal,sc=vb&&vb.width?sr.width/vb.width:1;const need=parseFloat(getComputedStyle(t).fontSize)*sc<14?4.5:3;if(cr(mix(tc,bg,tc.a),bg)>=need)return;
      const cands=[['var(--ink)',ink],['var(--on-fill)',onf],['#ffffff',{r:255,g:255,b:255}],['#16141f',{r:22,g:20,b:31}]];let best=null,bc=cr(mix(tc,bg,tc.a),bg);for(const [v,c] of cands){const x=cr(c,bg);if(x>bc+0.05){bc=x;best=v;}}if(best)t.style.fill=best;});}
  const pend=new Set();let raf=0;
  const queue=svg=>{pend.add(svg);if(!raf)raf=requestAnimationFrame(()=>{raf=0;const a=[...pend];pend.clear();a.forEach(fix);});};
  document.querySelectorAll('main svg').forEach(svg=>{new MutationObserver(()=>queue(svg)).observe(svg,{childList:true,subtree:true});queue(svg);['animationend','transitionend'].forEach(ev=>svg.addEventListener(ev,()=>queue(svg),true));});
  addEventListener('resize',()=>document.querySelectorAll('main svg').forEach(queue));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>document.querySelectorAll('main svg').forEach(queue));
  new MutationObserver(()=>document.querySelectorAll('main svg').forEach(queue)).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
})();

};
