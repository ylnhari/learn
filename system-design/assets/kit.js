/* system-design kit: shared helpers + components for every design page.
   Load order in a page: assets/ds.css, then this file, then the page's own <script>, which ends with SD.finish().
   Components (see _template/index.html for working examples):
     SD.glance(sel, spec)         compact static architecture strip or diagram
     SD.buildup(sel, spec)        staged architecture diagram (+ SD.buildup.at)
     SD.ladder(sel, spec)         Bad / Good / Great ranked cards + live pane (+ SD.ladder.bars)
     SD.story(sel, spec)          real-story panel with linked source & measured numbers
     SD.tryfirst(sel, spec)       local-only scratchpad + collapsible checklist
     SD.levels(sel, spec)         Mid / Senior / Staff breadth-vs-depth split bars
     SD.arch(svgSel, spec)        architecture diagram + step-through request flows
     SD.estimator(boxSel, spec)   back-of-envelope calculator with live sliders, formulas, optional decisions
     SD.fmt.num/bytes/bytes_s/qps/ms  number formatting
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
  bytes_s:v=>SD.fmt.bytes(v)+'/s',
  qps:v=>SD.fmt.num(v)+'/s',
  usd:v=>'$'+(Math.abs(v)>=1000?SD.fmt.num(v):v.toFixed(0)),
  ms:v=>v>=1000?(v/1000).toFixed(1)+' s':(v>=10?Math.round(v):v.toFixed(1))+' ms'};

const _esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const _border=(n,tx,ty)=>{const cx=n.x+n.w/2,cy=n.y+n.h/2,dx=tx-cx,dy=ty-cy;if(!dx&&!dy)return [cx,cy];const s=Math.min(Math.abs((n.w/2+4)/(dx||1e-9)),Math.abs((n.h/2+4)/(dy||1e-9)));return [cx+dx*s,cy+dy*s];};
const _ends=(byId,a,b,prefix)=>{const A=byId[a],B=byId[b];if(!A||!B)throw new Error((prefix||'diagram')+': unknown node '+(A?b:a));const [x1,y1]=_border(A,B.x+B.w/2,B.y+B.h/2),[x2,y2]=_border(B,A.x+A.w/2,A.y+A.h/2);return [x1,y1,x2,y2];};
const _edgePath=(byId,e,prefix)=>{
  if(e.via&&e.via.length){
    const A=byId[e.from],B=byId[e.to];
    if(!A||!B)throw new Error((prefix||'diagram')+': unknown node '+(A?e.to:e.from));
    const [x1,y1]=_border(A,e.via[0][0],e.via[0][1]);
    const last=e.via[e.via.length-1];
    const [x2,y2]=_border(B,last[0],last[1]);
    const pts=[[x1,y1],...e.via,[x2,y2]];
    return {d:pts.map((p,i)=>(i?'L':'M')+p[0]+','+p[1]).join(' '),x1,y1,x2,y2};
  }
  const [x1,y1,x2,y2]=_ends(byId,e.from,e.to,prefix);
  return {d:`M${x1},${y1}L${x2},${y2}`,x1,y1,x2,y2};
};
const _kindKey=k=>SD.KINDS[k]?k:'service';
const _kindLabel=(spec,k)=>(spec&&spec.legend&&Object.prototype.hasOwnProperty.call(spec.legend,k)&&spec.legend[k])||(SD.KINDS[_kindKey(k)][1]);
const _kindSwatchStyle=k=>{
  const key=_kindKey(k);
  if(key==='client')return 'background:color-mix(in srgb,var(--ink) 12%,var(--surface));border-color:var(--muted)';
  if(key==='service')return 'background:color-mix(in srgb,var(--accent) 24%,var(--surface-2));border-color:color-mix(in srgb,var(--accent) 55%,var(--muted))';
  const [f]=SD.KINDS[key];
  return `background:${f}`;
};
function _edgeLabel(parent,x1,y1,x2,y2,label,W,H,col,isNew){
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1;
  const mx=(x1+x2)/2,my=(y1+y2)/2;
  const fs=11,estW=label.length*6.6;
  let tx=mx,ty=my,anchor='middle';
  const style=`font-size:${fs}px;font-weight:${isNew?700:600};fill:${col};paint-order:stroke;stroke:var(--surface);stroke-width:3;stroke-linejoin:round`;
  if(Math.abs(dy)>Math.abs(dx)*1.4){
    const gap=isNew?9:7;
    if(mx+gap+estW<=W-6){tx=mx+gap;anchor='start';}
    else if(mx-gap-estW>=6){tx=mx-gap;anchor='end';}
    else if(estW>W-8){tx=W/2;anchor='middle';}
    else if(W-mx>=mx){tx=Math.max(4,Math.min(mx+gap,W-4-estW));anchor='start';}
    else{tx=Math.min(W-4,Math.max(mx-gap,estW+4));anchor='end';}
    const pull=len>0?Math.min(0.10,Math.max(0,(26-len*0.2)/len)):0;
    ty=y1+dy*(0.5-pull)+3.5;
    if(ty<13)ty=13;
    if(ty>H-6)ty=H-6;
  }else if(Math.abs(dx)>=Math.abs(dy)*1.4){
    const baseLift=isNew?13:8;
    const slopeLift=Math.abs(dy)>0.5?Math.min(14,estW*0.45*Math.abs(dy)/Math.abs(dx)):0;
    const lift=baseLift+slopeLift;
    tx=mx;
    ty=my-lift;
    if(ty<13)ty=my+(isNew?19:15)+slopeLift*0.5;
    if(tx-estW/2<4)tx=estW/2+4;
    if(tx+estW/2>W-4)tx=W-estW/2-4;
  }else{
    let nx=-dy/len,ny=dx/len;
    if(ny>0){nx=-nx;ny=-ny;}
    const off=isNew?12:9;
    const tPos=0.45;
    tx=x1+dx*tPos+nx*off;
    ty=y1+dy*tPos+ny*off+3;
    if(tx-estW/2<4)tx=estW/2+4;
    if(tx+estW/2>W-4)tx=W-estW/2-4;
    if(ty<12)ty=y1+dy*tPos-ny*off+3;
  }
  return T(parent,tx,ty,label,{'text-anchor':anchor,style});
}
let _uid=0;

/* ---------- SD.glance: compact static architecture strip or diagram ----------
spec = {
  nodes:[{id,label,sub?,kind,x?,y?,w?,h?}],
  edges?:[{from,to,label?,dashed?}],
  viewBox?:[w,h],   // only used when nodes carry numeric x and y
  caption?:'one-line caption'
} */
SD.glance=function(sel,spec){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return;
  host.innerHTML='';host.classList.add('sd-glance');
  const nodes=spec.nodes||[],edges=spec.edges||[];
  const positioned=nodes.length>0&&nodes.every(n=>typeof n.x==='number'&&typeof n.y==='number');
  if(positioned){
    const box=document.createElement('div');box.className='svgbox sd-glance-svg';
    const svg=S('svg',{role:'img','aria-label':spec.caption||'Architecture at a glance'},box);
    const maxX=Math.max(...nodes.map(n=>n.x+(n.w||120)+16)),maxY=Math.max(...nodes.map(n=>n.y+(n.h||44)+16));
    const [W,H]=spec.viewBox||[Math.max(480,maxX),Math.max(100,maxY)];
    svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
    const byId={};nodes.forEach(n=>{const c=Object.assign({w:120,h:44},n);byId[c.id]=c;});
    edges.forEach(e=>{const [x1,y1,x2,y2]=_ends(byId,e.from,e.to);
      L(svg,x1,y1,x2,y2,`stroke:var(--muted);stroke-width:1.4;${e.dashed?'stroke-dasharray:4 3;':''}fill:none`).setAttribute('marker-end','url(#sdArr)');
      if(e.label){const mx=(x1+x2)/2,my=(y1+y2)/2;T(svg,mx,my-5,e.label,{'text-anchor':'middle',style:'font-size:11px;font-weight:600;fill:var(--muted);paint-order:stroke;stroke:var(--surface);stroke-width:4'});}});
    Object.values(byId).forEach(n=>{const [fill]=SD.KINDS[n.kind]||SD.KINDS.service;
      R(svg,n.x,n.y,n.w,n.h,`fill:${fill};stroke:var(--line);stroke-width:1.2`,{rx:n.kind==='store'?12:8});
      T(svg,n.x+n.w/2,n.y+(n.sub?n.h/2-4:n.h/2+4),n.label,{'text-anchor':'middle',style:'font-size:12px;font-weight:800;fill:var(--on-fill)'});
      if(n.sub)T(svg,n.x+n.w/2,n.y+n.h/2+13,n.sub,{'text-anchor':'middle',style:'font-size:10.5px;fill:var(--on-fill);opacity:.82'});});
    host.appendChild(box);
  }else{
    const strip=document.createElement('div');strip.className='sd-glance-strip';strip.setAttribute('role','list');
    if(spec.caption)strip.setAttribute('aria-label',spec.caption);
    const edgeBetween=(a,b)=>edges.find(e=>e.from===a&&e.to===b);
    nodes.forEach((n,i)=>{
      const kindKey=SD.KINDS[n.kind]?n.kind:'service';
      const [fill]=SD.KINDS[kindKey];
      const pill=document.createElement('div');pill.className=`sd-glance-node is-${kindKey}`;
      pill.setAttribute('data-no-concept','');
      pill.style.background=fill;
      pill.innerHTML=`<b>${_esc(n.label)}</b>`+(n.sub?`<span>${_esc(n.sub)}</span>`:'');
      if(i>0){
        const prev=nodes[i-1],ed=edgeBetween(prev.id,n.id);
        const step=document.createElement('span');step.className='sd-glance-step';step.setAttribute('role','listitem');
        const arr=document.createElement('span');arr.className='sd-glance-arr'+(ed&&ed.dashed?' dashed':'');
        arr.innerHTML=(ed&&ed.label?`<small>${_esc(ed.label)}</small>`:'')+`<span class="sd-glance-glyph" aria-hidden="true">${ed&&ed.dashed?'⇢':'→'}</span>`;
        step.append(arr,pill);
        strip.appendChild(step);
      }else{
        pill.setAttribute('role','listitem');
        strip.appendChild(pill);
      }
    });
    host.appendChild(strip);
  }
  if(spec.branch){
    const b=spec.branch;
    const bKind=SD.KINDS[b.kind]?b.kind:'queue';
    const [bfill]=SD.KINDS[bKind];
    const br=document.createElement('div');
    br.className='sd-glance-branch';
    br.setAttribute('role','note');
    br.innerHTML=`<span class="sd-glance-arr${b.dashed===false?'':' dashed'}"><small>${_esc(b.edgeLabel||'async')}</small><span class="sd-glance-glyph" aria-hidden="true">${b.dashed===false?'→':'⇢'}</span></span><div class="sd-glance-node is-${bKind}" data-no-concept style="background:${bfill}"><b>${_esc(b.label)}</b>${b.sub?`<span>${_esc(b.sub)}</span>`:''}</div>`;
    host.appendChild(br);
  }
  if(spec.caption){const cap=document.createElement('p');cap.className='sd-glance-cap';cap.innerHTML=glink(spec.caption);host.appendChild(cap);}
};

/* ---------- SD.buildup: one diagram that grows stage by stage ----------
spec = {
  viewBox:[w,h],
  nodes:[{id,label,sub?,x,y,w?,h?,kind}],
  edges:[{id?,from,to,label?,dashed?}],     // edge id defaults to `${from}>${to}`
  stages:[{id,label,note?,adds:[ids]}],     // ids may be node ids or edge ids
  ghost?:true                               // true: later stages faint dashed outline; false: hidden
}
SD.buildup(sel, spec) -> interactive controls + {setStage, getStage}
SD.buildup.at(sel, spec, stageId) -> frozen mount locked to stageId */
function _buildupMount(sel,spec,opts){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return null;
  host.innerHTML='';host.classList.add('sd-bu');
  const [W,H]=spec.viewBox||[760,360];
  const stages=spec.stages||[];if(!stages.length)return null;
  const ghost=spec.ghost!==false;
  const nodes=spec.nodes.map(n=>Object.assign({w:130,h:48},n));
  const byId={};nodes.forEach(n=>{byId[n.id]=n;});
  const edges=(spec.edges||[]).map(e=>Object.assign({id:e.id||(e.from+'>'+e.to)},e));

  // Map each node/edge id to the first stage index that adds it
  const addedAt={};
  stages.forEach((st,si)=>{(st.adds||[]).forEach(id=>{if(addedAt[id]===undefined)addedAt[id]=si;});});
  // Unlisted edges automatically appear at the later stage of their two endpoints
  edges.forEach(e=>{if(addedAt[e.id]===undefined){const a=addedAt[e.from],b=addedAt[e.to];if(a!==undefined&&b!==undefined)addedAt[e.id]=Math.max(a,b);}});

  const locked=opts&&opts.frozen;
  const findIdx=sid=>{if(typeof sid==='number')return Math.max(0,Math.min(stages.length-1,sid));const i=stages.findIndex(s=>s.id===sid);return i>=0?i:0;};
  let idx=locked?findIdx(opts.stageId):findIdx(spec.initial!==undefined?spec.initial:0);

  let ctlBox=null,stageLbl=null,prevBtn=null,nextBtn=null,segBox=null;
  if(!locked){
    ctlBox=document.createElement('div');ctlBox.className='controls sd-bu-ctl';
    segBox=document.createElement('div');segBox.className='seg';segBox.setAttribute('role','group');segBox.setAttribute('aria-label','Diagram stages');
    prevBtn=document.createElement('button');prevBtn.type='button';prevBtn.className='btn solid';prevBtn.textContent='◀ Prev';
    nextBtn=document.createElement('button');nextBtn.type='button';nextBtn.className='btn solid';nextBtn.textContent='Next ▶';
    ctlBox.append(segBox,prevBtn,nextBtn);
    host.appendChild(ctlBox);
  }
  const body=document.createElement('div');body.className='sd-bu-body';
  const svgBox=document.createElement('div');svgBox.className='svgbox';
  const svg=S('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':spec.label||'Staged architecture diagram'},svgBox);
  const mobileBox=document.createElement('div');mobileBox.className='sd-bu-mobile';mobileBox.setAttribute('role','list');mobileBox.setAttribute('aria-label',spec.label||'Active architecture components');
  const meta=document.createElement('div');meta.className='sd-bu-meta';
  const status=document.createElement('div');status.className='sd-bu-head';
  stageLbl=document.createElement('span');stageLbl.className='sd-bu-stage';
  if(!locked){stageLbl.setAttribute('aria-live','polite');stageLbl.setAttribute('aria-atomic','true');}
  status.appendChild(stageLbl);

  const noteEl=document.createElement('div');noteEl.className='note sd-bu-note';noteEl.hidden=true;
  if(!locked){noteEl.setAttribute('aria-live','polite');noteEl.setAttribute('aria-atomic','true');}

  const legend=document.createElement('div');legend.className='sd-bu-legend';
  const usedKinds=[...new Set(nodes.map(n=>n.kind))];
  const legItems=[`<span class="sd-bu-li"><i class="sd-bu-sw is-new"></i>Added this stage</span>`,`<span class="sd-bu-li"><i class="sd-bu-sw is-prev"></i>Earlier stage</span>`];
  if(ghost)legItems.push(`<span class="sd-bu-li"><i class="sd-bu-sw is-ghost"></i>Later stage</span>`);
  usedKinds.forEach(k=>{const l=_kindLabel(spec,k);legItems.push(`<span class="sd-bu-li"><i class="sd-bu-sw" style="${_kindSwatchStyle(k)}"></i>${_esc(l)}</span>`);});
  legend.innerHTML=legItems.join('');
  meta.append(status,noteEl,legend);
  body.append(svgBox,mobileBox,meta);
  host.appendChild(body);

  const stateOf=id=>{const a=addedAt[id];if(a===undefined||a>idx)return 'future';return a===idx?'new':'prev';};

  function render(animate){
    clear(svg);
    const st=stages[idx];
    stageLbl.textContent=`Stage ${idx+1} of ${stages.length} · ${st.label}`;
    if(st.note){noteEl.hidden=false;noteEl.innerHTML=glink(st.note);}else{noteEl.hidden=true;noteEl.innerHTML='';}
    if(!locked){
      [...segBox.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===idx)));
      prevBtn.disabled=idx<=0;nextBtn.disabled=idx>=stages.length-1;
    }
    const edgeLayer=S('g',{},svg),nodeLayer=S('g',{},svg);
    edges.forEach(e=>{
      const s=stateOf(e.id);if(s==='future'&&!ghost)return;
      const ep=_edgePath(byId,e,'buildup');
      const g=S('g',{class:'sd-bu-item'+(animate&&s==='new'?' sd-bu-enter':'')},edgeLayer);
      if(s==='future'){
        P(g,ep.d,'stroke:var(--muted);stroke-width:1.1;stroke-dasharray:4 4;opacity:.25;fill:none');
        return;
      }
      const isNew=s==='new';
      const col=isNew?'var(--accent)':'var(--muted)';
      P(g,ep.d,`stroke:${col};stroke-width:${isNew?2.6:1.4};${e.dashed?'stroke-dasharray:5 4;':''}fill:none`).setAttribute('marker-end',isNew?'url(#sdArrCur)':'url(#sdArr)');
      if(e.label)_edgeLabel(g,ep.x1,ep.y1,ep.x2,ep.y2,e.label,W,H,col,isNew);
    });
    nodes.forEach(n=>{
      const s=stateOf(n.id);if(s==='future'&&!ghost)return;
      const g=S('g',{class:'sd-bu-item'+(animate&&s==='new'?' sd-bu-enter':'')},nodeLayer);
      const rx=n.kind==='store'?14:9;
      if(s==='future'){
        R(g,n.x,n.y,n.w,n.h,'fill:var(--surface-2);stroke:var(--muted);stroke-width:1.1;stroke-dasharray:4 3;opacity:.28',{rx});
        return;
      }
      const [fill]=SD.KINDS[n.kind]||SD.KINDS.service;
      const isNew=s==='new';
      if(isNew)R(g,n.x-4,n.y-4,n.w+8,n.h+8,'fill:none;stroke:var(--accent);stroke-width:1.6;stroke-opacity:.42',{rx:rx+3});
      R(g,n.x,n.y,n.w,n.h,`fill:${fill};stroke:${isNew?'var(--accent)':'var(--line)'};stroke-width:${isNew?2.6:1.2}`,{rx});
      T(g,n.x+n.w/2,n.y+(n.sub?n.h/2-4:n.h/2+5),n.label,{'text-anchor':'middle',style:'font-size:12.5px;font-weight:800;fill:var(--on-fill)'});
      if(n.sub)T(g,n.x+n.w/2,n.y+n.h/2+14,n.sub,{'text-anchor':'middle',style:'font-size:11px;fill:var(--on-fill);opacity:.82'});
    });
    const activeNodes=nodes.filter(n=>stateOf(n.id)!=='future');
    mobileBox.innerHTML=activeNodes.map(n=>`<div class="sd-bu-mnode${stateOf(n.id)==='new'?' is-new':''}" role="listitem"><b>${_esc(n.label)}</b>${n.sub?`<span>${_esc(n.sub)}</span>`:''}</div>`).join('');
  }
  const setStage=target=>{const next=findIdx(target);const changed=next!==idx;idx=next;render(changed&&!RM);};
  if(!locked){
    stages.forEach((st,i)=>{const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=`${i+1}. ${st.label}`;b.setAttribute('aria-pressed',String(i===idx));b.onclick=()=>setStage(i);segBox.appendChild(b);});
    prevBtn.onclick=()=>setStage(idx-1);
    nextBtn.onclick=()=>setStage(idx+1);
  }
  render(false);
  return {setStage,getStage:()=>stages[idx].id};
}
SD.buildup=(sel,spec)=>_buildupMount(sel,spec,{frozen:false});
SD.buildup.at=(sel,spec,stageId)=>_buildupMount(sel,spec,{frozen:true,stageId});

/* ---------- SD.ladder: Bad / Good / Great options + live pane ----------
spec = {
  title?:'string',
  options:[{tier:'bad'|'good'|'great',name,approach,sinks,sinksLabel?,pick?,live?:(paneEl,api)=>void}],
  pick?:'bad'|'good'|'great'
} */
const _LAD_META={
  bad:{label:'BAD',sinksLabel:'What sinks it',icon:'<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'},
  good:{label:'GOOD',sinksLabel:'What sinks it',icon:'<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/></svg>'},
  great:{label:'GREAT',sinksLabel:'Remaining limit',icon:'<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
};
SD.ladder=function(sel,spec){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return;
  host.innerHTML='';host.classList.add('sd-lad');
  if(spec.title){const h=document.createElement('div');h.className='sd-lad-title';h.textContent=spec.title;host.appendChild(h);}
  const grid=document.createElement('div');grid.className='sd-lad-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label',spec.title||'Ranked options');
  const pane=document.createElement('div');pane.className='sd-lad-pane';pane.setAttribute('role','region');pane.setAttribute('aria-live','polite');pane.setAttribute('aria-label','Live option view');
  host.append(grid,pane);
  const opts=spec.options||[];
  const pickedIdx=opts.findIndex(o=>o.pick||(spec.pick&&o.tier===spec.pick));
  let cur=pickedIdx>=0?pickedIdx:0;
  const btns=[];
  function select(i){
    cur=Math.max(0,Math.min(opts.length-1,i));
    btns.forEach((b,bi)=>b.setAttribute('aria-pressed',String(bi===cur)));
    const opt=opts[cur];
    pane.innerHTML='';
    const api={tier:opt.tier,option:opt,bars:cfg=>SD.ladder.bars(pane,cfg)};
    if(typeof opt.live==='function')opt.live(pane,api);
    else pane.innerHTML=`<p class="sd-lad-empty">${glink(opt.approach||'')}</p>`;
  }
  opts.forEach((opt,i)=>{
    const tier=['bad','good','great'].includes(opt.tier)?opt.tier:'good';
    const meta=_LAD_META[tier];
    const isPick=!!(opt.pick||(spec.pick&&opt.tier===spec.pick));
    const b=document.createElement('button');b.type='button';
    b.className=`sd-lad-card is-${tier}${isPick?' is-pick':''}`;
    b.setAttribute('aria-pressed',String(i===cur));
    const sl=opt.sinksLabel||meta.sinksLabel;
    b.innerHTML=`<span class="sd-lad-top"><span class="sd-lad-tier">${meta.icon}<b>${meta.label}</b></span>${isPick?'<span class="sd-lad-pick">Picked</span>':''}</span>`+
      `<span class="sd-lad-name">${_esc(opt.name)}</span>`+
      `<span class="sd-lad-app">${glink(opt.approach||'')}</span>`+
      (opt.sinks?`<span class="sd-lad-sink"><em>${_esc(sl)}:</em> ${glink(opt.sinks)}</span>`:'');
    b.onclick=()=>select(i);
    b.addEventListener('keydown',e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();const n=(i+1)%opts.length;btns[n].focus();select(n);}
      else if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();const n=(i-1+opts.length)%opts.length;btns[n].focus();select(n);}
    });
    btns.push(b);grid.appendChild(b);
  });
  if(opts.length)select(cur);
};
SD.ladder.bars=function(paneEl,cfg){
  const el=typeof paneEl==='string'?$(paneEl):paneEl;if(!el)return;
  const series=cfg.series||[];
  const unit=cfg.unit||'';
  const max=cfg.max!==undefined?cfg.max:Math.max(1,...series.map(s=>Number(s.value)||0));
  const wrap=document.createElement('div');wrap.className='sd-bars';
  if(cfg.label){const lbl=document.createElement('div');lbl.className='sd-bars-lbl';lbl.innerHTML=glink(cfg.label);wrap.appendChild(lbl);}
  series.forEach(s=>{
    const val=Number(s.value)||0;
    const over=cfg.max!==undefined&&val>cfg.max;
    const pct=Math.max(2,Math.min(100,val/(max||1)*100));
    const tone=s.tone||(over?'bad':'accent');
    const itemFmt=s.fmt!==undefined?s.fmt:cfg.fmt;
    const itemUnit=s.unit!==undefined?s.unit:unit;
    const formatter=typeof itemFmt==='function'?itemFmt:(itemFmt&&SD.fmt[itemFmt]?SD.fmt[itemFmt]:SD.fmt.num);
    const valTxt=String(formatter(val,s))+(itemUnit||'');
    const row=document.createElement('div');row.className='sd-bar-row';
    row.innerHTML=`<span class="sd-bar-name">${_esc(s.name)}</span>`+
      `<span class="sd-bar-track"><span class="sd-bar-fill is-${_esc(tone)}${over?' is-over':''}" style="width:${pct.toFixed(1)}%"></span></span>`+
      `<span class="sd-bar-val">${_esc(valTxt)}${over?' <em class="sd-bar-flag">over</em>':''}</span>`+
      (s.note?`<span class="sd-bar-note">${glink(s.note)}</span>`:'');
    wrap.appendChild(row);
  });
  el.appendChild(wrap);
};

/* ---------- SD.story: real-story panel ----------
spec = {
  title:'string',
  source:{label:'string',href:'url'},
  date?:'string',
  numbers:[{v:'string',l:'string'}],
  lesson:'string',
  badge?:'measured'|'illustrative'
} */
SD.story=function(sel,spec){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return;
  host.innerHTML='';
  const isIll=spec.badge==='illustrative';
  const card=document.createElement('article');card.className='sd-story';
  const src=spec.source||{};
  const ext=src.href&&/^https?:\/\//i.test(src.href);
  const srcHtml=src.href?`<a href="${_esc(src.href)}"${ext?' target="_blank" rel="noopener noreferrer"':''}>${_esc(src.label||src.href)}</a>`:_esc(src.label||'');
  card.innerHTML=`<div class="sd-story-head"><span class="sd-story-kicker">Real story</span><span class="sd-story-badge${isIll?' is-ill':''}">${isIll?'Illustrative':'Measured, from the post'}</span></div>`+
    `<h3 class="sd-story-title">${_esc(spec.title||'')}</h3>`+
    ((srcHtml||spec.date)?`<p class="sd-story-src">${srcHtml}${srcHtml&&spec.date?' · ':''}${spec.date?`<span>${_esc(spec.date)}</span>`:''}</p>`:'')+
    (spec.numbers&&spec.numbers.length?`<div class="sd-story-nums">${spec.numbers.map(n=>`<div class="sd-story-num"><b>${_esc(n.v)}</b><span>${glink(n.l||'')}</span></div>`).join('')}</div>`:'')+
    (spec.lesson?`<p class="sd-story-lesson"><b>Lesson:</b> ${glink(spec.lesson)}</p>`:'');
  host.appendChild(card);
};

/* ---------- SD.tryfirst: local-only sketch prompt + collapsible checklist ----------
spec = { prompt:'string', checklist:['string', ...] } */
SD.tryfirst=function(sel,spec){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return;
  host.innerHTML='';
  const id='sd-tf-'+(++_uid);
  const box=document.createElement('div');box.className='sd-tf';
  const items=(spec.checklist||[]).map(c=>`<li>${glink(c)}</li>`).join('');
  box.innerHTML=`<div class="sd-tf-kicker">Try it first: sketch your answer, then scroll</div>`+
    `<p class="sd-tf-prompt">${glink(spec.prompt||'')}</p>`+
    `<label class="sd-tf-label" for="${id}-pad">Your rough sketch (local only)</label>`+
    `<textarea id="${id}-pad" class="sd-tf-pad" rows="3" autocomplete="off" spellcheck="false" placeholder="Boxes, data flow, bottleneck, trade-off…"></textarea>`+
    `<div class="sd-tf-foot"><button type="button" class="btn solid sd-tf-toggle" aria-expanded="false" aria-controls="${id}-list">Reveal checklist</button><span class="sd-tf-priv">Nothing is sent or stored.</span></div>`+
    `<ul id="${id}-list" class="sd-tf-list" hidden>${items}</ul>`;
  const btn=box.querySelector('.sd-tf-toggle'),list=box.querySelector('.sd-tf-list');
  btn.onclick=()=>{const open=btn.getAttribute('aria-expanded')==='true';btn.setAttribute('aria-expanded',String(!open));btn.textContent=open?'Reveal checklist':'Hide checklist';list.hidden=open;};
  host.appendChild(box);
};

/* ---------- SD.levels: breadth vs depth expectations by level ----------
spec = { rows:[{level:'Mid',breadth:80,depth:20,show:'...'}, ...] } */
SD.levels=function(sel,spec){
  const host=typeof sel==='string'?$(sel):sel;if(!host)return;
  host.innerHTML='';host.classList.add('sd-levels');
  const leg=document.createElement('div');leg.className='sd-lvl-leg';
  leg.innerHTML=`<span><i class="sd-lvl-sw is-b"></i>Breadth</span><span><i class="sd-lvl-sw is-d"></i>Depth</span>`;
  host.appendChild(leg);
  (spec.rows||[]).forEach(r=>{
    const b=Math.max(0,Number(r.breadth)||0),d=Math.max(0,Number(r.depth)||0);
    const sum=b+d||100,bp=b/sum*100,dp=d/sum*100;
    const row=document.createElement('div');row.className='sd-lvl-row';
    row.innerHTML=`<div class="sd-lvl-meta"><b>${_esc(r.level)}</b><span class="mono">${Math.round(bp)}% / ${Math.round(dp)}%</span></div>`+
      `<div class="sd-lvl-bar" role="img" aria-label="${_esc(r.level)}: ${Math.round(bp)}% breadth, ${Math.round(dp)}% depth">`+
        `<span class="sd-lvl-seg is-b" style="width:${bp.toFixed(1)}%">${bp>=18?`${Math.round(bp)}%`:''}</span>`+
        `<span class="sd-lvl-seg is-d" style="width:${dp.toFixed(1)}%">${dp>=18?`${Math.round(dp)}%`:''}</span>`+
      `</div>`+
      `<p class="sd-lvl-show">${glink(r.show||'')}</p>`;
    host.appendChild(row);
  });
};

/* ---------- SD.arch: architecture diagram with step-through flows ----------
spec = {
  viewBox:[w,h],
  nodes:[{id,label,sub?,x,y,w?,h?,kind}],   kind: client | edge | service | cache | store | queue | external | worker
  edges:[{from,to,label?,dashed?}],          drawn as straight arrows between box borders
  flows:[{name, steps:[{from,to,label?,note}]}],  each step lights up one hop; label is its short name in the strip
  controls:'#id', note:'#id'                 containers for the flow picker/buttons and the step note
} */
SD.KINDS={client:['var(--surface-2)','client'],edge:['var(--g2)','edge / load balancer'],service:['var(--accent-soft)','service'],worker:['var(--g1)','worker / async'],cache:['var(--g0)','cache'],store:['var(--g3)','database / storage'],queue:['var(--g1)','queue / stream'],external:['var(--idle)','external']};
SD.arch=function(sel,spec){
  const svg=$(sel),[W,H]=spec.viewBox||[760,420];svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.classList.add('sd-arch-svg');
  const byId={};spec.nodes.forEach(n=>{n.w=n.w||130;n.h=n.h||48;byId[n.id]=n;});
  const hasFlows=!!(spec.flows&&spec.flows.length);
  let picked=false; // true once the reader has chosen a flow
  let flow=0,step=hasFlows&&spec.flows[0].steps&&spec.flows[0].steps.length?0:-1,timer=null,raf=0,lastAnimKey=null;
  const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stopAnim=()=>{if(raf){cancelAnimationFrame(raf);raf=0;}};
  const nodeCenter=id=>{const n=byId[id];return n?[n.x+n.w/2,n.y+n.h/2]:[0,0];};
  let stepStrip=null,pvBtn=null,nxBtn=null,plBtn=null;
  function updateControls(){
    if(!hasFlows)return;
    const f=spec.flows[flow],steps=f?f.steps||[]:[];
    if(pvBtn)pvBtn.disabled=step<=0;
    if(nxBtn)nxBtn.disabled=step>=steps.length-1;
    if(stepStrip){
      const key=`${flow}:${steps.length}`;
      if(stepStrip.dataset.key!==key){
        stepStrip.dataset.key=key;
        stepStrip.innerHTML='';
        stepStrip.classList.toggle('has-names',steps.some(s=>s.label));
        steps.forEach((st,i)=>{
          const b=document.createElement('button');
          b.type='button';
          b.className='sd-arch-step';
          b.dataset.step=String(i);
          const num=document.createElement('span');num.className='sd-arch-num';num.textContent=String(i+1);
          b.appendChild(num);
          if(st.label){const nm=document.createElement('span');nm.className='sd-arch-name';nm.textContent=st.label;b.appendChild(nm);}
          const fromN=byId[st.from]?byId[st.from].label:st.from;
          const toN=byId[st.to]?byId[st.to].label:st.to;
          b.title=`Step ${i+1}: ${st.label?st.label+' · ':''}${fromN} → ${toN}`;
          b.setAttribute('aria-label',`Step ${i+1} of ${steps.length}: ${st.label?st.label+', ':''}${fromN} to ${toN}`);
          b.onclick=()=>{stop();if(i!==step){step=i;render(true);}};
          stepStrip.appendChild(b);
        });
      }
      [...stepStrip.children].forEach((b,i)=>{
        const isCur=i===step;
        b.classList.toggle('is-done',step>=0&&i<step);
        b.classList.toggle('is-cur',isCur);
        if(isCur)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
      });
    }
  }
  function render(animate){
    stopAnim();clear(svg);
    const f=hasFlows?spec.flows[flow]:null;
    const steps=f?f.steps||[]:[];
    const cur=step>=0&&steps[step]?steps[step]:null;
    svg.dataset.archFlow=String(flow);
    svg.dataset.archStep=String(step);
    const done=new Set(),visited=new Set();
    if(cur){
      steps.slice(0,Math.max(0,step)).forEach(s=>{done.add(s.from+'>'+s.to);visited.add(s.from);visited.add(s.to);});
    }
    const edgeLayer=S('g',{class:'sd-arch-edges'},svg);
    let curPathEl=null,curEp=null;
    const drawEdge=(a,b,label,dashed,mode,via)=>{
      const ep=_edgePath(byId,{from:a,to:b,via},'arch');
      const dim=cur&&mode==='';
      const col=mode==='cur'?'var(--accent)':mode==='done'?'color-mix(in srgb,var(--accent) 58%,var(--muted))':'var(--muted)';
      const st=`stroke:${col};stroke-width:${mode==='cur'?3:mode==='done'?2:1.3};${dashed?'stroke-dasharray:5 4;':''}${dim?'opacity:.52;':''}fill:none`;
      const pathEl=P(edgeLayer,ep.d,st);
      pathEl.setAttribute('marker-end',mode==='cur'?'url(#sdArrCur)':'url(#sdArr)');
      if(mode==='cur'){curPathEl=pathEl;curEp=ep;}
      if(label){
        const mx=(ep.x1+ep.x2)/2,my=(ep.y1+ep.y2)/2;
        T(edgeLayer,mx,my-6,label,{'text-anchor':'middle',style:`font-size:11px;font-weight:600;fill:${mode==='cur'?'var(--accent)':'var(--muted)'};${dim?'opacity:.68;':''}paint-order:stroke;stroke:var(--surface);stroke-width:4`});
      }
    };
    const drawn=new Set();
    (spec.edges||[]).forEach(e=>{
      const k=e.from+'>'+e.to;drawn.add(k);
      drawEdge(e.from,e.to,e.label,e.dashed,cur&&cur.from===e.from&&cur.to===e.to?'cur':done.has(k)?'done':'',e.via);
    });
    if(cur&&!drawn.has(cur.from+'>'+cur.to))drawEdge(cur.from,cur.to,cur.label,false,'cur');
    const nodeLayer=S('g',{class:'sd-arch-nodes'},svg);
    spec.nodes.forEach(n=>{
      const [fill]=SD.KINDS[n.kind]||SD.KINDS.service;
      let nState='idle';
      if(cur){
        if(n.id===cur.to)nState='active';
        else if(n.id===cur.from)nState='from';
        else if(visited.has(n.id))nState='done';
        else nState='dim';
      }
      const g=S('g',{class:`sd-arch-node is-${nState}`,'data-node-id':n.id,'data-node-state':nState,style:nState==='dim'?'opacity:.72':nState==='done'?'opacity:.86':nState==='from'?'opacity:.95':'opacity:1'},nodeLayer);
      const rx=n.kind==='store'?14:9;
      if(nState==='active'){
        R(g,n.x-5,n.y-5,n.w+10,n.h+10,'fill:none;stroke:var(--accent);stroke-width:2.5;stroke-opacity:.52',{rx:rx+4,class:'sd-arch-halo'});
      }
      const stroke=nState==='active'?'var(--accent)':nState==='from'?'color-mix(in srgb,var(--accent) 65%,var(--line))':'var(--line)';
      const sw=nState==='active'?3:nState==='from'?2:1.2;
      R(g,n.x,n.y,n.w,n.h,`fill:${fill};stroke:${stroke};stroke-width:${sw}`,{rx});
      T(g,n.x+n.w/2,n.y+(n.sub?n.h/2-5:n.h/2+5),n.label,{'text-anchor':'middle',style:'font-size:12.5px;font-weight:800;fill:var(--on-fill)'});
      if(n.sub)T(g,n.x+n.w/2,n.y+n.h/2+15,n.sub,{'text-anchor':'middle',style:'font-size:10.5px;fill:var(--on-fill);opacity:.8'});
    });
    if(cur&&curEp){
      const endX=curEp.x2,endY=curEp.y2;
      const startX=curEp.x1,startY=curEp.y1;
      const animKey=`${flow}:${step}`;
      const shouldAnim=!!animate&&!reduceMotion()&&curPathEl&&typeof curPathEl.getTotalLength==='function'&&animKey!==lastAnimKey;
      lastAnimKey=animKey;
      const initX=shouldAnim?startX:endX,initY=shouldAnim?startY:endY;
      const tok=S('g',{class:'sd-flow-token','data-flow-token':'arch','data-step':String(step),'data-from':cur.from,'data-to':cur.to,'data-x':String(Math.round(endX*10)/10),'data-y':String(Math.round(endY*10)/10),transform:`translate(${initX.toFixed(1)},${initY.toFixed(1)})`,'pointer-events':'none'},svg);
      C(tok,0,0,10,'fill:var(--accent);opacity:.22');
      C(tok,0,0,5.5,'fill:var(--accent);stroke:var(--surface);stroke-width:2');
      if(shouldAnim){
        const totalLen=curPathEl.getTotalLength()||1;
        const dur=520;
        const t0=performance.now();
        const tick=now=>{
          const u=Math.min(1,(now-t0)/dur);
          const e=u<0.5?2*u*u:1-Math.pow(-2*u+2,2)/2;
          const pt=curPathEl.getPointAtLength(totalLen*e);
          tok.setAttribute('transform',`translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
          if(u<1)raf=requestAnimationFrame(tick);else raf=0;
        };
        raf=requestAnimationFrame(tick);
      }
    }else if(hasFlows&&steps[0]){
      const [sx,sy]=nodeCenter(steps[0].from);
      const tok=S('g',{class:'sd-flow-token','data-flow-token':'arch','data-step':'-1','data-x':String(Math.round(sx*10)/10),'data-y':String(Math.round(sy*10)/10),transform:`translate(${sx.toFixed(1)},${sy.toFixed(1)})`,'pointer-events':'none'},svg);
      C(tok,0,0,8,'fill:var(--accent);opacity:.2');
      C(tok,0,0,4.5,'fill:var(--accent);stroke:var(--surface);stroke-width:1.8');
    }
    const used=[...new Set(spec.nodes.map(n=>n.kind))];
    const box=svg.parentElement&&svg.parentElement.classList.contains('svgbox')?svg.parentElement:null;
    if(box){
      let leg=box.querySelector(':scope > .sd-arch-legend');
      if(!leg){leg=document.createElement('div');leg.className='sd-arch-legend';box.appendChild(leg);}
      leg.innerHTML=used.map(k=>`<span class="sd-bu-li"><i class="sd-bu-sw" style="${_kindSwatchStyle(k)}"></i>${_esc(_kindLabel(spec,k))}</span>`).join('');
      svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
    }else{
      const rows=[];let row=[],lx=10;
      used.forEach(k=>{const l=_kindLabel(spec,k),iw=30+l.length*6.6;if(row.length&&lx+iw>W-10){rows.push(row);row=[];lx=10;}row.push({k,l,x:lx});lx+=iw;});
      if(row.length)rows.push(row);
      const legRowH=18;svg.setAttribute('viewBox',`0 0 ${W} ${H+(rows.length-1)*legRowH}`);
      rows.forEach((r,ri)=>{const ry=H-18+ri*legRowH;r.forEach(({k,l,x})=>{const key=_kindKey(k),[fc]=SD.KINDS[key];const swFill=key==='client'?'color-mix(in srgb,var(--ink) 12%,var(--surface))':key==='service'?'color-mix(in srgb,var(--accent) 24%,var(--surface-2))':fc;const swStroke=key==='client'?'var(--muted)':key==='service'?'color-mix(in srgb,var(--accent) 55%,var(--muted))':'var(--line)';R(svg,x,ry,12,12,`fill:${swFill};stroke:${swStroke};stroke-width:1.2`,{rx:3});T(svg,x+16,ry+10,l,{style:'font-size:10.5px;fill:var(--muted)'});});});
    }
    if(spec.note){
      const nb=$(spec.note);
      if(nb){
        nb.classList.add('sd-arch-step-card');
        if(cur){
          const fromLbl=byId[cur.from]?byId[cur.from].label:cur.from;
          const toLbl=byId[cur.to]?byId[cur.to].label:cur.to;
          const metaArr=Array.isArray(cur.meta)?cur.meta:(cur.meta?[cur.meta]:[]);
          const metaHtml=metaArr.length?`<span class="sd-step-meta" data-no-concept>${metaArr.map(m=>`<b>${_esc(m)}</b>`).join('')}</span>`:'';
          nb.innerHTML=`<div class="sd-step-head"><span class="sd-step-num" data-no-concept>Step ${step+1} / ${steps.length}</span><span class="sd-step-hop" data-no-concept>${_esc(fromLbl)} → ${_esc(toLbl)}</span>${metaHtml}</div><div class="sd-step-note">${glink(cur.note)}</div>`;
        }else{
          nb.innerHTML=hasFlows?glink('Pick a flow and press <b>Next</b> or <b>Play</b> to follow one request through the system.'):'';
        }
      }
    }
    updateControls();
    if(box){
      if(animate&&cur&&box.scrollWidth>box.clientWidth+2&&byId[cur.to]){
        const tn=byId[cur.to];
        const scale=svg.getBoundingClientRect().width/(W||1);
        if(scale>0){
          const targetX=(tn.x+tn.w/2)*scale-box.clientWidth/2;
          box.scrollTo({left:Math.max(0,targetX),behavior:reduceMotion()?'auto':'smooth'});
        }
      }else if(!animate){
        // First load starts at the left edge; a later flow switch brings that step's two nodes into view.
        let left=0;
        // Measured from the drawn nodes: the box has its own padding and the svg its own offset.
        const q=st=>svg.querySelector('[data-node-state="'+st+'"]');
        const moved=picked||step>0; // only the untouched first view stays at the left edge
        const a=moved&&cur&&q('from'),b=moved&&cur&&q('active');
        if(a&&b){
          const base=box.getBoundingClientRect().left+box.clientLeft-box.scrollLeft;
          const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
          // Both nodes if they fit; otherwise the node the request is going to.
          const lo=Math.min(ra.left,rb.left)-base,hi=Math.max(ra.right,rb.right)-base,w=box.clientWidth;
          if(hi>w-4)left=Math.max(0,hi-lo<=w?(lo+hi-w)/2:(rb.left<ra.left?rb.left-base-4:rb.right-base-w+4));
        }
        if(box.scrollLeft!==left)box.scrollLeft=left;
      }
    }
  }
  const stop=()=>{if(timer){clearInterval(timer);timer=null;}if(plBtn){plBtn.textContent='Play';plBtn.setAttribute('aria-pressed','false');plBtn.setAttribute('aria-label','Play flow');}};
  if(spec.controls&&hasFlows){
    const box=$(spec.controls);
    box.classList.add('sd-arch-ctl');
    box.innerHTML='<div class="seg" role="group" aria-label="Request flows"></div>'+
      '<div class="sd-arch-playbar" role="group" aria-label="Playback controls" data-no-concept>'+
        '<button class="btn solid sd-arch-back" type="button" aria-label="Previous step">◀ Back</button>'+
        '<button class="btn solid sd-arch-play" type="button" aria-pressed="false" aria-label="Play flow">Play</button>'+
        '<button class="btn solid sd-arch-next" type="button" aria-label="Next step">Next ▶</button>'+
      '</div>'+
      '<div class="sd-arch-steps" role="group" aria-label="Flow steps" data-no-concept></div>';
    const [sg,bar,stepsEl]=box.children;
    [pvBtn,plBtn,nxBtn]=bar.children;
    stepStrip=stepsEl;
    seg(sg,spec.flows.map((f,i)=>({l:f.name,v:i})),0,v=>{stop();picked=true;flow=v;step=spec.flows[v].steps&&spec.flows[v].steps.length?0:-1;lastAnimKey=null;render(false);});
    pvBtn.onclick=()=>{stop();if(step>0){step--;render(true);}};
    nxBtn.onclick=()=>{stop();if(step<spec.flows[flow].steps.length-1){step++;render(true);}};
    plBtn.onclick=()=>{
      if(timer){stop();return;}
      const len=spec.flows[flow].steps.length;
      if(!len)return;
      plBtn.textContent='Pause';plBtn.setAttribute('aria-pressed','true');plBtn.setAttribute('aria-label','Pause flow');
      if(step>=len-1){step=0;render(true);}else{step++;render(true);}
      if(step>=len-1){stop();return;}
      timer=setInterval(()=>{
        if(step>=len-1){stop();return;}
        step++;render(true);
        if(step>=len-1)stop();
      },reduceMotion()?1200:1800);
    };
    box.addEventListener('keydown',e=>{
      if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='SELECT'||e.target.tagName==='TEXTAREA'))return;
      if(e.key==='ArrowLeft'){e.preventDefault();stop();if(step>0){step--;render(true);}}
      else if(e.key==='ArrowRight'){e.preventDefault();stop();if(step<spec.flows[flow].steps.length-1){step++;render(true);}}
    });
  }
  render(false);
  return {
    render:()=>render(false),
    setFlow:i=>{stop();picked=true;flow=i;step=spec.flows[i]&&spec.flows[i].steps.length?0:-1;lastAnimKey=null;render(false);},
    setStep:s=>{stop();const len=hasFlows?spec.flows[flow].steps.length:0;step=Math.max(0,Math.min(len-1,s));render(true);}
  };
};

/* ---------- SD.estimator: back-of-envelope calculator ----------
spec = {
  inputs:[{id,label,min,max,step,value,fmt?}],                   fmt(v) for the shown value
  outputs:[{label, f:(v)=>number, fmt:'num'|'bytes'|'qps'|'ms', formula:'text', warn?:(x,v)=>bool, decision?:(x,v)=>({text,flag})}],
  svg?:'#id'                                                      optional: draws outputs as log-scale bars
} v is an object {inputId:value}. */
SD.estimator=function(sel,spec){const box=$(sel);box.innerHTML='';const ctl=document.createElement('div');ctl.className='controls';box.appendChild(ctl);
  const inputs={};spec.inputs.forEach(inp=>{const l=document.createElement('label');l.className='ctl';l.innerHTML=`${inp.label} <span class="mono"></span><input type="range" min="${inp.min}" max="${inp.max}" step="${inp.step||1}" value="${inp.value}">`;ctl.appendChild(l);inputs[inp.id]=[l.querySelector('input'),l.querySelector('span'),inp];});
  const list=document.createElement('div');list.className='formula';box.appendChild(list);const hasDec=spec.outputs.some(o=>typeof o.decision==='function');const st=document.createElement('div');st.className=hasDec?'stats sd-est-dec-list':'stats';
  const estSvgEl=spec.svg?$(spec.svg):null;
  const estSvgBox=estSvgEl?estSvgEl.closest('.svgbox'):null;
  if(estSvgBox){
    if(!estSvgBox.querySelector('.sd-est-scale-note')){
      const sn=document.createElement('div');
      sn.className='sd-est-scale-note';
      sn.textContent='Log₁₀ of raw magnitude (mixed units — compare orders of magnitude, not bar lengths across rows).';
      estSvgBox.prepend(sn);
    }
    const split=document.createElement('div');split.className='sd-est-split';split.append(st,estSvgBox);box.appendChild(split);
  }
  else{box.appendChild(st);}
  function render(){const v={};for(const k in inputs){const [i,s,d]=inputs[k];v[k]=+i.value;s.textContent=d.fmt?d.fmt(+i.value):SD.fmt.num(+i.value);}
    const res=spec.outputs.map(o=>{const x=o.f(v);const dec=typeof o.decision==='function'?o.decision(x,v):null;return {o,x,dec,txt:(SD.fmt[o.fmt]||SD.fmt.num)(x)};});
    list.innerHTML=res.map(r=>`<div><b>${r.o.label}</b> = ${r.o.formula||''} = <b>${r.txt}</b></div>`).join('');
    if(hasDec){st.innerHTML=res.map(r=>{const w=r.o.warn&&r.o.warn(r.x,v)?'warn':'';const d=r.dec&&r.dec.text?`<span class="sd-dec${r.dec.flag?' warn':''}">${r.dec.flag?'<b aria-hidden="true">!</b><span class="sd-sr">Warning: </span>':''}<span class="sd-dec-text">${glink(r.dec.text)}</span></span>`:'<span class="sd-dec is-empty"></span>';return `<div class="sd-est-row"><div class="stat ${w}"><b>${r.txt}</b><span>${glink(r.o.label)}</span></div>${d}</div>`;}).join('');}
    else{stats(st,res.map(r=>({v:r.txt,l:r.o.label,c:r.o.warn&&r.o.warn(r.x,v)?'warn':''})));}
    if(spec.svg){const svg=$(spec.svg);clear(svg);const W=760,rowH=34,H=res.length*rowH+20;svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
      const lg=res.map(r=>Math.log10(Math.max(1,Math.abs(r.x)))),mx=Math.max(1,...lg);
      res.forEach((r,i)=>{const y=10+i*rowH,w=Math.max(4,lg[i]/mx*420);T(svg,200,y+18,r.o.label,{'text-anchor':'end',style:'font-size:12px;font-weight:700'});R(svg,210,y+4,w,22,`fill:${r.o.warn&&r.o.warn(r.x,v)?'var(--bad)':'var(--accent)'}`,{rx:5});T(svg,216+w,y+20,r.txt,{style:'font-size:12.5px;font-weight:800'});});}}
  Object.values(inputs).forEach(([i])=>i.addEventListener('input',render));render();};

/* ---------- SD.finish: call once at the end of the page script ---------- */
SD.finish=function(){
  const defs=document.createElementNS(NS,'svg');defs.setAttribute('width',0);defs.setAttribute('height',0);defs.style.position='absolute';
  defs.innerHTML='<defs><marker id="sdArr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--muted)"/></marker><marker id="sdArrCur" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--accent)"/></marker><pattern id="hatchBad" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--bad);stroke-width:2"/></pattern></defs>';
  document.body.prepend(defs);
/* Hero: group title/summary and .sd-glance into a two-column block with matched top and bottom edges on wide screens; keep .case-card full width below */
document.querySelectorAll('header.hero, header.top > .top-in').forEach(hdr=>{
  if(hdr.querySelector(':scope > .sd-hero-cols'))return;
  const kids=[...hdr.children];
  const side=kids.filter(el=>el.matches('.sd-glance'));
  if(!side.length)return;
  const caseCards=kids.filter(el=>el.matches('.case-card'));
  const eyebrow=kids.find(el=>el.matches('.eyebrow'))||null;
  const rest=kids.filter(el=>el!==eyebrow&&!side.includes(el)&&!caseCards.includes(el));
  if(!rest.length)return;
  const cols=document.createElement('div');cols.className='sd-hero-cols';
  const mainCol=document.createElement('div');mainCol.className='sd-hero-main';
  const sideCol=document.createElement('div');sideCol.className='sd-hero-side';
  rest.forEach(el=>mainCol.appendChild(el));
  side.forEach(el=>sideCol.appendChild(el));
  cols.append(mainCol,sideCol);
  hdr.appendChild(cols);
  caseCards.forEach(el=>hdr.appendChild(el));
});
/* Group consecutive .mini siblings into a balanced two-column pair on wide screens */
document.querySelectorAll('main section').forEach(sec=>{
  const kids=[...sec.children];
  let run=[];
  const flush=()=>{
    if(run.length>=2){
      const pair=document.createElement('div');
      pair.className='sd-pair';
      run[0].before(pair);
      run.forEach(el=>pair.appendChild(el));
    }
    run=[];
  };
  kids.forEach(ch=>{
    if(ch.classList&&ch.classList.contains('mini'))run.push(ch);
    else flush();
  });
  flush();
});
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
