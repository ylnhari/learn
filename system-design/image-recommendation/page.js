SD.setGlossary([
  ["Two-Tower","two-tower"],
  ["Cross-Encoder","cross-encoder"],
  ["embedding","embedding"],
  ["embeddings","embedding"],
  ["ViT","vit"],
  ["ANN","ann"],
  ["MIPS","mips"],
  ["HNSW","hnsw"],
  ["IVF-PQ","ivf-pq"],
  ["ScaNN","scann"],
  ["AVQ","scann"],
  ["CLIP","clip"],
  ["contrastive loss","contrastive-loss"],
  ["InfoNCE","infonce"],
  ["hard negatives","hard-negatives"],
  ["sampling bias","sampling-bias"],
  ["cold-start","cold-start"],
  ["feature store","feature-store"],
  ["Feature Store","feature-store"],
  ["training-serving skew","training-serving-skew"],
  ["perceptual hash","phash"],
  ["pHash","phash"],
  ["circuit breaker","circuit-breaker"],
  ["hedged read","hedged-read"],
  ["hedged reads","hedged-read"],
  ["model distillation","distillation"],
  ["distilled","distillation"],
  ["GeoDNS","geodns"],
  ["Parquet","parquet"],
  ["TensorRT","parquet"],
  ["FP16/INT8","parquet"],
  ["Voronoi","voronoi"]
]);

/* ---------- Glance strip right under headline ---------- */
SD.glance('#glance',{
  nodes:[
    {id:'u',label:'Pasted photo',sub:'pixels only',kind:'client'},
    {id:'gw',label:'Gateway',sub:'resize · NSFW',kind:'edge'},
    {id:'qt',label:'Query Tower',sub:'live ViT',kind:'worker'},
    {id:'vdb',label:'HNSW + delta',sub:'20M → 500',kind:'store'},
    {id:'fs',label:'Redis',sub:'MGET hydrate',kind:'cache'},
    {id:'rank',label:'Cross-Encoder',sub:'500 → 50',kind:'worker'},
    {id:'rules',label:'Rules',sub:'50 → 20',kind:'service'}
  ],
  edges:[
    {from:'u',to:'gw',label:'POST'},
    {from:'gw',to:'qt',label:'crop'},
    {from:'qt',to:'vdb',label:'ANN'},
    {from:'vdb',to:'fs',label:'IDs'},
    {from:'fs',to:'rank',label:'features'},
    {from:'rank',to:'rules',label:'score'}
  ],
  caption:'Final shape (~100 ms target): precomputed item vectors narrow 20M items to 500 so the Cross-Encoder only scores the survivors.'
});

/* ---------- Try it first prompt before section 01 ---------- */
SD.tryfirst('#tryfirst',{
  prompt:'A user pastes a raw photo with no text. How would you return personalized, in-stock product recommendations from 20M items in ~100 ms?',
  checklist:[
    'Split retrieval (Two-Tower + ANN, offline item embeddings) from heavy ranking (Cross-Encoder on top 500 only).',
    'Keep Stage 1 user-free so perceptual-hash (pHash) caching works for viral pastes.',
    'Hydrate live price, stock, and user history in one pipelined Redis MGET; over-fetch or bitmap-filter stock so sold-out clusters do not starve row 1.',
    'Collapse near-duplicate seller listings (pHash / high cosine) before returning top 20.',
    'Trip a 45 ms circuit breaker on the Cross-Encoder to fall back to stock-filtered Stage 1 results.'
  ]
});

/* ---------- Section 01: Era Evolution Visual ---------- */
(function(){
  const svg=$('#era-svg'),ctl=$('#era-ctl'),st=$('#era-stats'),nb=$('#era-note');
  const modes=[
    {id:'bm25',l:'1. Keyword / BM25',
      title:'Era 1: Text & Tag Matching (BM25)',verdict:'Fails unlabeled photos',ok:false,
      flow:['Pasted Photo','No Text Tokens','Inverted Index','0 Results'],
      lat:'~10 ms',recall:'0% (unlabeled)',pers:'None',cost:'Low (illustrative)',
      note:'Early search matched typed keywords against manual product tags. A pasted photo has raw pixels and no text query, so keyword matching returns zero results unless tags already exist.'},
    {id:'cf',l:'2. Collaborative Filtering',
      title:'Era 2: User-Item Matrix Factorization',verdict:'Fails cold-start paste',ok:false,
      flow:['Pasted Photo','No Item ID / Clicks','Co-visit Matrix','Cold-Start Miss'],
      lat:'~15 ms',recall:'0% (new image)',pers:'User-only',cost:'Low (illustrative)',
      note:'Collaborative filtering needs click or purchase history ("users who bought X bought Y"). A newly pasted photo is a brand-new input with zero prior interactions.'},
    {id:'cross',l:'3. Single Cross-Encoder',
      title:'Era 3: All-in-One Heavy Model Over Catalog',verdict:'Too slow at scale',ok:false,
      flow:['Pasted Photo','Pair with 20M Items','20M Cross-Passes','Hours (Timeout)'],
      lat:'Hours!',recall:'~99% (illustrative)',pers:'Full cross',cost:'Prohibitive',
      note:'Running one joint neural network over [pasted image + user + candidate] for all 20M items captures every detail, but scanning 20M pairs per request takes hours at ~1K–5K pairs/s/GPU (heavy single-stage) instead of ~100 ms.'},
    {id:'two',l:'4. Two-Stage Funnel (Chosen)',
      title:'Two-Stage Funnel: Two-Tower + Cross-Encoder',verdict:'Fast + personalized',ok:true,
      flow:['Pasted Photo','Stage 1 + Cache (60ms)','Cross-Encoder (35ms)','Stage 3 Rules (5ms)'],
      lat:'~100 ms',recall:'High (top-500)',pers:'Full Stage 2',cost:'Balanced GPU',
      note:'Two-Tower precomputes item vectors offline so live ANN + Redis hydration finish in ~60 ms (section 04). Only the top 500 candidates enter the expensive Cross-Encoder.'}
  ];
  function draw(id){
    const m=modes.find(x=>x.id===id)||modes[3];
    clear(svg);svg.setAttribute('viewBox','0 0 760 288');
    R(svg,12,12,736,264,'fill:var(--surface-2);stroke:var(--line);stroke-width:1',{rx:14});
    T(svg,30,42,m.title,{style:'font-size:14px;font-weight:800'});
    const badgeFill=m.ok?'var(--ok)':'var(--bad)';
    R(svg,544,22,188,28,`fill:${badgeFill}`,{rx:14});
    T(svg,638,41,m.verdict,{'text-anchor':'middle',style:'font-size:11.5px;font-weight:700;fill:var(--on-accent)'});

    R(svg,26,72,140,126,'fill:var(--surface);stroke:var(--accent);stroke-width:1.6;stroke-dasharray:5 3',{rx:12});
    T(svg,96,94,'PASTED IMAGE',{'text-anchor':'middle',style:'font-size:11px;font-weight:700;fill:var(--accent)'});
    P(svg,'M56,150 Q70,120 90,136 Q110,150 136,146 L136,162 L54,162 Z','fill:var(--g0);stroke:var(--ink);stroke-width:1.5');
    L(svg,54,162,136,162,'stroke:var(--ink);stroke-width:2.5');
    T(svg,96,184,'pixels only · no ID',{'text-anchor':'middle',style:'font-size:11px;fill:var(--muted)'});

    const xs=[194,378,562], fills=m.ok?['var(--g1)','var(--g3)','var(--g0)']:['var(--g2)','var(--idle)','var(--g0)'];
    for(let i=0;i<3;i++){
      const x=xs[i],y=92,w=166,h=86;
      const sx=i===0?166:xs[i-1]+166;
      L(svg,sx,135,x-4,135,`stroke:${m.ok?'var(--accent)':'var(--bad)'};stroke-width:2`).setAttribute('marker-end',m.ok?'url(#sdArrCur)':'url(#sdArr)');
      const boxFill=i===2&&!m.ok?'var(--bad)':fills[i];
      R(svg,x,y,w,h,`fill:${boxFill};stroke:var(--line);stroke-width:1.2`,{rx:10});
      const isIdle=!m.ok&&i===1;
      const txtCol=(i===2&&!m.ok)?'var(--on-accent)':isIdle?'var(--ink)':'var(--on-fill)';
      T(svg,x+w/2,y+36,m.flow[i+1],{'text-anchor':'middle',style:`font-size:11.5px;font-weight:800;fill:${txtCol}`});
      const sub=i===0?(m.id==='two'?'prep·ViT·ANN·Redis':'Step 1'):i===1?(m.id==='two'?'500 → 50 cross-score':'Step 2'):(m.id==='two'?'50 → 20 · pHash':'Outcome');
      T(svg,x+w/2,y+57,sub,{'text-anchor':'middle',style:`font-size:11px;fill:${txtCol};opacity:.9`});
    }

    T(svg,26,229,'Latency (schematic):',{style:'font-size:11.5px;font-weight:700;fill:var(--muted)'});
    R(svg,230,214,500,22,'fill:var(--surface);stroke:var(--line)',{rx:6});
    const bw=m.id==='cross'?496:m.id==='two'?226:52;
    const bcol=m.id==='cross'?'var(--bad)':m.id==='two'?'var(--ok)':'var(--muted)';
    R(svg,232,216,bw,18,`fill:${bcol}`,{rx:4});
    if(m.id==='cross'){
      L(svg,558,213,566,237,'stroke:var(--surface);stroke-width:3');
      L(svg,566,213,574,237,'stroke:var(--surface);stroke-width:3');
    }
    L(svg,460,208,460,244,'stroke:var(--ink);stroke-width:1.5;stroke-dasharray:3 2');
    T(svg,460,259,'100 ms target (schematic · illustrative)',{'text-anchor':'middle',style:'font-size:11px;font-weight:600;fill:var(--muted)'});
    T(svg,m.id==='cross'?244:232+bw+8,229,m.lat,{style:`font-size:11.5px;font-weight:800;fill:${m.id==='cross'?'var(--on-accent)':'var(--ink)'}`});

    stats(st,[
      {v:m.lat,l:'Serving latency (illustrative)',c:m.id==='cross'?'warn':m.ok?'good':''},
      {v:m.recall,l:'Visual recall (illustrative)',c:m.ok?'good':'warn'},
      {v:m.pers,l:'Personalization (design)'},
      {v:m.cost,l:'Compute cost (illustrative)'}
    ]);
    nb.innerHTML=glink(m.note);
  }
  seg(ctl,modes.map(m=>({l:m.l,v:m.id})),'two',draw);
  draw('two');
})();

/* ---------- Section 03: Back-of-Envelope Estimator with Decisions ---------- */
const EST_INPUTS=[
  {id:'dau',label:'DAU (daily users)',min:1e6,max:1e8,step:1e6,value:2e7,fmt:SD.fmt.num},
  {id:'qpu',label:'queries / user / day',min:0.1,max:5,step:0.1,value:0.5,fmt:v=>v.toFixed(1)},
  {id:'peak',label:'peak ÷ average',min:1,max:8,step:0.5,value:3,fmt:v=>v.toFixed(1)+'×'},
  {id:'items',label:'catalog items',min:1e6,max:1e8,step:1e6,value:2e7,fmt:SD.fmt.num},
  {id:'dim',label:'embedding dims (fp32)',min:128,max:1024,step:128,value:512,fmt:v=>v+' d'},
  {id:'k',label:'Stage 1 top-K',min:100,max:1000,step:50,value:500,fmt:SD.fmt.num},
  {id:'img',label:'KB / pasted image',min:50,max:2000,step:50,value:400,fmt:v=>v+' KB'},
  {id:'ret',label:'log retention (days)',min:7,max:365,step:1,value:90,fmt:v=>v+' d'},
  {id:'gpu',label:'Stage 2 items/s / GPU (FP16)',min:5000,max:50000,step:5000,value:15000,fmt:SD.fmt.num},
  {id:'util',label:'target ranker GPU util',min:40,max:100,step:5,value:70,fmt:v=>v+'%'}
];
SD.estimator('#est',{svg:'#est-svg',
  inputs:EST_INPUTS,
  outputs:[
    {label:'queries/s (avg)',f:v=>v.dau*v.qpu/86400,fmt:'qps',formula:'DAU × q/user ÷ 86 400',
     decision:x=>({text:x>1000?'Multi-AZ stateless API fleet from day one':'Small stateless API pool covers average load',flag:x>1000})},
    {label:'queries/s (peak)',f:v=>v.dau*v.qpu/86400*v.peak,fmt:'qps',formula:'avg QPS × peak factor',warn:x=>x>10000,
     decision:x=>({text:x>1000?'Add pHash hot-paste cache + autoscale Query Tower':'Single Query Tower pool + pHash cache handles peaks',flag:x>10000})},
    {label:'ingress / s (peak)',f:v=>v.dau*v.qpu/86400*v.peak*v.img*1024,fmt:'bytes_s',formula:'peak QPS × image KB',
     decision:x=>({text:x>500e6?'Resize/compress images at client or CDN edge':'API gateway handles image resize directly',flag:x>500e6})},
    {label:'HNSW RAM (M=32)',f:v=>v.items*(v.dim*4+256),fmt:'bytes',formula:'items × (dims×4 + 32×8)',warn:x=>x>128e9,
     decision:x=>({text:x>128e9?'Shard by predicted category or switch to ScaNN / IVF-PQ':'Fits one memory-optimized node per replica (2–3 HA)',flag:x>128e9})},
    {label:'Redis cache size',f:v=>v.items*512+v.dau*512,fmt:'bytes',formula:'items×512B + DAU×512B',
     decision:x=>({text:x>64e9?'Shard Redis cluster + add 60 s in-process L1 cache':'Single replicated Redis cluster holds hot features',flag:x>64e9})},
    {label:'log storage (ret)',f:v=>v.dau*v.qpu*20*1024*v.ret,fmt:'bytes',formula:'queries/d × 20 KB × retention',
     decision:x=>({text:x>100e12?'Tier older Parquet partitions to cold object storage':'Standard columnar bucket keeps full window warm',flag:x>100e12})},
    {label:'ranker items/s',f:v=>v.dau*v.qpu/86400*v.peak*v.k,fmt:'qps',formula:'peak QPS × Stage 1 top-K',warn:x=>x>5e6,
     decision:x=>({text:x>5e5?'Cap Stage 1 fan-out dynamically (500 → 300) under spikes':'Stage 2 scores full top-K inside 35 ms budget',flag:x>5e6})},
    {label:'ranker GPUs (100% min)',f:v=>Math.ceil((v.dau*v.qpu/86400*v.peak*v.k)/v.gpu),fmt:'num',formula:'ceil(ranker items/s ÷ GPU cap)',warn:x=>x>64,
     decision:x=>({text:x>32?'Distill student ranker + compile FP16/INT8 TensorRT':'FP16 batching meets theoretical GPU floor',flag:x>64})},
    {label:'ranker GPUs (headroom)',f:v=>Math.ceil((v.dau*v.qpu/86400*v.peak*v.k)/(v.gpu*(v.util/100))),fmt:'num',formula:'ceil(items/s ÷ (GPU cap × target util))',warn:x=>x>64,
     decision:x=>({text:x>48?'Spread across AZs with 45 ms breaker + queue shedding':'Provision N+1 across zones before burst margin',flag:x>64})}]
});
document.querySelectorAll('#est input[type=range]').forEach((el,i)=>{el.dataset.id=EST_INPUTS[i].id;});

function readEstValues(){
  const v={};
  document.querySelectorAll('#est input[type=range]').forEach(el=>{v[el.dataset.id]=+el.value;});
  return v;
}
function syncDerived(){
  const v=readEstValues();
  const qps=v.dau*v.qpu/86400, pqps=qps*v.peak;
  const bw=pqps*v.img*1024;
  const hnsw=v.items*(v.dim*4+256), pq=v.items*72, scann=v.items*96;
  const cache=v.items*512+v.dau*512, logs=v.dau*v.qpu*20*1024*v.ret;
  const rank=pqps*v.k, minGpus=Math.ceil(rank/v.gpu);
  const minUtilPct=(rank/(minGpus*v.gpu))*100;
  const targetGpus=Math.ceil(rank/(v.gpu*(v.util/100)));

  // Section 02 live KPI tiles + memory comparison bars
  const kpiBox=$('#req-kpis');
  if(kpiBox){
    kpiBox.innerHTML=[
      {l:'Avg / Peak QPS',v:`${SD.fmt.qps(qps)} / ${SD.fmt.qps(pqps)}`,s:`ingress ${SD.fmt.bytes(bw)}/s`},
      {l:'Catalog vectors',v:SD.fmt.num(v.items),s:`${v.dim}-d float32`},
      {l:'Ranker throughput',v:SD.fmt.qps(rank),s:`${targetGpus} GPUs @ ${v.util}% (min ${minGpus} @ ${minUtilPct.toFixed(0)}%)`},
      {l:'Training logs',v:SD.fmt.bytes(logs),s:`${v.ret} d retention`}
    ].map(x=>`<div class="scale-kpi"><span>${x.l}</span><b>${x.v}</b><small>${x.s}</small></div>`).join('');
  }
  const ramBox=$('#req-ram-bars');
  if(ramBox){
    ramBox.innerHTML='';
    SD.ladder.bars(ramBox,{
      max:Math.max(hnsw,cache,1),
      fmt:'bytes',
      unit:'',
      series:[
        {name:'HNSW RAM (M=32)',value:hnsw,tone:hnsw>128e9?'bad':'accent',note:`${SD.fmt.bytes(hnsw)} · uncompressed FP32 + graph links`},
        {name:'Redis Feature Store',value:cache,tone:'ok',note:`${SD.fmt.bytes(cache)} · items + active users`},
        {name:'IVF-PQ (64 B + ID)',value:pq,tone:'warn',note:`${SD.fmt.bytes(pq)} · ${Math.round(hnsw/pq)}× smaller than HNSW`}
      ]
    });
  }

  // Section 03 live candidate funnel strip
  const fnBox=$('#est-funnel');
  if(fnBox){
    fnBox.innerHTML=[
      {v:SD.fmt.num(v.items),l:'Catalog',s:'offline Item Tower'},
      {v:SD.fmt.num(v.k),l:'Stage 1 · ANN',s:'~15 ms · Two-Tower'},
      {v:'50',l:'Stage 2 · Ranked',s:'~35 ms · Cross-Encoder'},
      {v:'20',l:'Stage 3 · Shown',s:'~5 ms · dedupe + stock'}
    ].map(x=>`<div class="f-step"><b>${x.v}</b><span>${x.l}</span><small>${x.s}</small></div>`).join('');
  }

  // Section 07 compact bytes-per-vector bar chart
  const bpvBox=$('#dd-bpv-bars');
  if(bpvBox){
    const flatB=v.dim*4, hnswB=v.dim*4+256, scannB=96, pqB=72;
    bpvBox.innerHTML='';
    SD.ladder.bars(bpvBox,{
      label:`Memory per vector at ${v.dim}-d (${SD.fmt.num(v.items)} items total)`,
      max:hnswB,
      fmt:val=>val.toLocaleString('en-US')+' B',
      unit:'',
      series:[
        {name:'HNSW (M=32)',value:hnswB,tone:hnsw>128e9?'bad':'ok',note:`Total ${SD.fmt.bytes(hnsw)} · pick below ~100M items`},
        {name:'Flat FP32',value:flatB,tone:'muted',note:`Total ${SD.fmt.bytes(v.items*flatB)} · exact scan, too slow online`},
        {name:'ScaNN (AVQ)',value:scannB,tone:'accent',note:`Total ${SD.fmt.bytes(scann)} · high-recall compression >100M`},
        {name:'IVF-PQ (64B+ID)',value:pqB,tone:'warn',note:`Total ${SD.fmt.bytes(pq)} · ${Math.round(hnswB/pqB)}× smaller than HNSW`}
      ]
    });
  }

  if(window._ddRefresh)window._ddRefresh();
  if(window._scaleRefresh)window._scaleRefresh();
  if(window._ladderRefresh)window._ladderRefresh();
}
$('#est').addEventListener('input',syncDerived);

/* ---------- Section 04: API & 100 ms Latency Waterfall ---------- */
(function(){
  const svg=$('#lat-svg'),ctl=$('#lat-ctl'),st=$('#lat-stats'),nb=$('#lat-note');
  const scenarios=[
    {id:'cold',l:'Cold Pasted Image (100 ms)',total:'100 ms',ok:true,
      bars:[
        {name:'1. Preprocess + NSFW',s:0,d:10,fill:'var(--g2)',desc:'resize · safety check'},
        {name:'2. Query Tower (ViT)',s:10,d:25,fill:'var(--g1)',desc:'live GPU embed'},
        {name:'3. HNSW ANN Search',s:35,d:15,fill:'var(--g3)',desc:'top 500 IDs'},
        {name:'4. Redis Hydration',s:50,d:10,fill:'var(--g0)',desc:'MGET 500 + user'},
        {name:'5. Cross-Encoder',s:60,d:35,fill:'var(--accent)',desc:'500 → 50 scored'},
        {name:'6. Diversity & Stock',s:95,d:5,fill:'var(--ok)',desc:'dedupe → 20'}
      ],
      note:'Standard pasted image: Query Tower (~25 ms) and Cross-Encoder (~35 ms) dominate GPU time, staying right at the ~100 ms budget.'},
    {id:'cache',l:'Viral pHash Hit (56 ms)',total:'56 ms',ok:true,
      bars:[
        {name:'1. Preprocess + pHash',s:0,d:6,fill:'var(--g2)',desc:'hash lookup hit'},
        {name:'2. Query Tower (Skip)',s:6,d:0,fill:'var(--idle)',desc:'cached top-500'},
        {name:'3. ANN (Skipped)',s:6,d:0,fill:'var(--idle)',desc:'reused from Redis'},
        {name:'4. Redis Hydration',s:6,d:10,fill:'var(--g0)',desc:'fresh stock + user'},
        {name:'5. Cross-Encoder',s:16,d:35,fill:'var(--accent)',desc:'user-personalized'},
        {name:'6. Diversity & Stock',s:51,d:5,fill:'var(--ok)',desc:'final top 20'}
      ],
      note:'When a viral meme or catalog crop matches an existing perceptual hash in Redis, Query Tower and ANN drop to 0 ms while Stage 2 still personalizes per user.'},
    {id:'deg',l:'Breaker Open (60 ms)',total:'60 ms',ok:false,
      bars:[
        {name:'1. Preprocess + NSFW',s:0,d:10,fill:'var(--g2)',desc:'resize · safety check'},
        {name:'2. Query Tower (ViT)',s:10,d:25,fill:'var(--g1)',desc:'live GPU embed'},
        {name:'3. HNSW ANN Search',s:35,d:15,fill:'var(--g3)',desc:'top 500 IDs'},
        {name:'4. Redis Hydration',s:50,d:6,fill:'var(--g0)',desc:'stock filter only'},
        {name:'5. Ranker (Open)',s:56,d:0,fill:'var(--bad)',desc:'fail fast (<1 ms)'},
        {name:'6. ANN + Stock Filter',s:56,d:4,fill:'var(--ok)',desc:'dot-product top 20'}
      ],
      note:'Once repeated 45 ms deadlines trip the circuit breaker, shed requests skip Stage 2 immediately (<1 ms) and return stock-filtered Stage 1 matches in ~60 ms.'}
  ];
  function draw(id){
    const sc=scenarios.find(x=>x.id===id)||scenarios[0];
    clear(svg);svg.setAttribute('viewBox','0 0 760 286');
    R(svg,10,10,740,266,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
    const x0=198,wMax=310,scale=wMax/100;
    T(svg,24,28,'ILLUSTRATIVE TARGET BUDGETS',{style:'font-size:11px;font-weight:700;fill:var(--muted)'});
    T(svg,x0-28,46,'STAGE',{'text-anchor':'end',style:'font-size:11px;font-weight:700;fill:var(--muted)'});
    T(svg,540,46,'DURATION · DETAIL',{'text-anchor':'start',style:'font-size:11px;font-weight:700;fill:var(--muted)'});
    [0,25,50,75,100].forEach(ms=>{
      const x=x0+ms*scale;
      L(svg,x,52,x,254,`stroke:${ms===100?'var(--bad)':'var(--line)'};stroke-width:${ms===100?1.8:1};${ms===100?'stroke-dasharray:4 3;':''}`);
      T(svg,x,46,ms+' ms',{'text-anchor':'middle',style:`font-size:11px;font-weight:700;fill:${ms===100?'var(--bad)':'var(--muted)'}`});
    });
    sc.bars.forEach((b,i)=>{
      const y=62+i*32;
      T(svg,x0-12,y+16,b.name,{'text-anchor':'end',style:'font-size:11.5px;font-weight:600'});
      if(b.d>0){
        const bx=x0+b.s*scale,bw=Math.max(8,b.d*scale);
        R(svg,bx,y+3,bw,20,`fill:${b.fill}`,{rx:5});
        T(svg,540,y+17,`${b.d} ms · ${b.desc}`,{style:'font-size:11px;fill:var(--ink)'});
      }else{
        R(svg,x0+b.s*scale,y+7,8,12,`fill:${b.fill}`,{rx:3});
        T(svg,540,y+17,`0 ms · ${b.desc}`,{style:'font-size:11px;fill:var(--muted)'});
      }
    });
    stats(st,[
      {v:sc.total,l:'End-to-end latency (illustrative)',c:sc.ok?'good':'warn'},
      {v:sc.id==='cold'?'100%':sc.id==='cache'?'100% (cached)':'Stage 1 only',l:'Ranking quality (illustrative)'},
      {v:'20 items',l:'Returned to user (spec)'}
    ]);
    nb.innerHTML=glink(sc.note);
  }
  seg(ctl,scenarios.map(s=>({l:s.l,v:s.id})),'cold',draw);
  draw('cold');
})();

/* ---------- Shared Build-Up Architecture Spec (Sections 05, 06, 08) ---------- */
const BUILDUP_SPEC={
  viewBox:[760,348],
  label:'Incremental image recommendation architecture',
  nodes:[
    {id:'u',label:'User Client',sub:'paste / crop',x:16,y:26,w:134,h:52,kind:'client'},
    {id:'gw',label:'API Gateway',sub:'resize · NSFW',x:204,y:26,w:142,h:52,kind:'edge'},
    {id:'rec',label:'Rec Service',sub:'orchestrator',x:400,y:26,w:142,h:52,kind:'service'},
    {id:'qt',label:'Query Tower',sub:'live ViT GPU',x:596,y:26,w:148,h:52,kind:'worker'},

    {id:'ph',label:'pHash Cache',sub:'hot pastes',x:16,y:146,w:134,h:52,kind:'cache'},
    {id:'rank',label:'Cross-Encoder',sub:'500 → 50 GPU',x:204,y:146,w:142,h:52,kind:'worker'},
    {id:'fs',label:'Feature Store',sub:'Redis MGET',x:400,y:146,w:142,h:52,kind:'cache'},
    {id:'vdb',label:'Vector Index',sub:'HNSW + delta',x:596,y:146,w:148,h:52,kind:'store'},

    {id:'log',label:'Feature Log',sub:'Kafka → Parquet',x:204,y:266,w:142,h:52,kind:'queue'},
    {id:'it',label:'Item Tower',sub:'offline + delta',x:400,y:266,w:142,h:52,kind:'worker'},
    {id:'cat',label:'Catalog DB',sub:'images · meta',x:596,y:266,w:148,h:52,kind:'store'}
  ],
  edges:[
    {from:'u',to:'gw',label:'HTTPS'},
    {from:'gw',to:'rec'},
    {from:'rec',to:'qt',label:'embed'},
    {from:'rec',to:'vdb',label:'ANN 500'},
    {from:'cat',to:'it',label:'CDC'},
    {from:'it',to:'vdb',label:'upsert'},
    {from:'rec',to:'fs',label:'MGET'},
    {from:'it',to:'fs',label:'attrs',dashed:true},
    {from:'rec',to:'rank',label:'500 IDs'},
    {from:'gw',to:'ph',label:'pHash',dashed:true},
    {from:'rank',to:'log',label:'log row',dashed:true},
    {from:'rec',to:'log',dashed:true,via:[[373,66],[373,280]]},
    {from:'log',to:'it',label:'retrain',dashed:true}
  ],
  stages:[
    {id:'core',label:'Minimal',
     adds:['u','gw','rec','qt','vdb','u>gw','gw>rec','rec>qt','rec>vdb'],
     note:'Start simple: paste image → resize/safety → Query Tower vector → ANN top-500 lookup.'},
    {id:'fresh',label:'Delta',
     adds:['cat','it','cat>it','it>vdb'],
     note:'Add the offline + streaming Item Tower writing version-tagged vectors into the delta shard.'},
    {id:'personalize',label:'Rank',
     adds:['fs','rank','rec>fs','it>fs','rec>rank'],
     note:'Hydrate price, stock, and user history in one Redis MGET, then cross-score top 500 → 50.'},
    {id:'cache',label:'Cache',
     adds:['ph','log','gw>ph','rank>log','rec>log','log>it'],
     note:'Finish with a pHash cache for viral pastes and serving-time feature logs to eliminate skew.'}
  ]
};

/* ---------- Section 05: Storage & Access-Pattern Map + Build-up Snapshot ---------- */
(function(){
  const svg=$('#data-svg'),ctl=$('#data-ctl'),nb=$('#data-note');
  const views=[
    {id:'all',l:'All 4 Stores',active:['obj','vec','fs','log'],
      note:'Each store matches one access pattern: object storage for pixels, RAM-backed ANN graphs for cosine search, Redis for batched hydration, and Kafka/Parquet logs for skew-free retraining.'},
    {id:'read',l:'Online Read Path',active:['vec','fs'],
      note:'On a pasted query, live serving hits only the Vector Index (top-500 ANN IDs) and Redis Feature Store (one pipelined MGET for prices, stock, and user history).'},
    {id:'write',l:'Offline & Training Path',active:['obj','vec','log'],
      note:'Catalog changes read raw images from Object Storage, embed them via Item Tower into Vector Index, while serving logs flow from Kafka to Parquet to retrain both towers.'}
  ];
  const cards=[
    {id:'obj',x:20,y:24,fill:'var(--g2)',title:'Object Store (S3 / GCS)',key:'PK: img/{item_id}.webp',
      access:'Async Item Tower & CDN thumbnails',schema:'raw_bytes · width · height · phash'},
    {id:'vec',x:392,y:24,fill:'var(--g3)',title:'Vector Index (HNSW + Delta)',key:'ID: item_id · 10× shard: category_id',
      access:'ANN top-500 MIPS / cosine (15 ms)',schema:'float32[512] · stock_bitmap · ver'},
    {id:'fs',x:20,y:184,fill:'var(--g0)',title:'Online Feature Store (Redis)',key:'Keys: item:{id} · user:{id}',
      access:'Pipelined MGET 500 items (10 ms)',schema:'price · stock · ctr_7d · user_hist[20]'},
    {id:'log',x:392,y:184,fill:'var(--g1)',title:'Event Log (Kafka → Parquet)',key:'Key: request_id + item_id + ts',
      access:'Append-only serving snapshot',schema:'logged_features · pos · click · purchase'}
  ];
  function draw(id){
    const vw=views.find(x=>x.id===id)||views[0];
    clear(svg);svg.setAttribute('viewBox','0 0 760 338');
    cards.forEach(c=>{
      const on=vw.active.includes(c.id);
      const op=on?'1':'0.28';
      R(svg,c.x,c.y,348,136,`fill:var(--surface-2);stroke:${on?'var(--accent)':'var(--line)'};stroke-width:${on?2:1};opacity:${op}`,{rx:14});
      R(svg,c.x+14,c.y+14,320,30,`fill:${c.fill};opacity:${op}`,{rx:8});
      T(svg,c.x+26,c.y+34,c.title,{style:`font-size:12.5px;font-weight:800;fill:var(--on-fill);opacity:${op}`});
      T(svg,c.x+18,c.y+66,c.key,{style:`font-size:11.5px;font-weight:700;fill:var(--ink);opacity:${op}`});
      T(svg,c.x+18,c.y+89,c.access,{style:`font-size:11.5px;fill:var(--accent);font-weight:600;opacity:${op}`});
      T(svg,c.x+18,c.y+113,c.schema,{style:`font-size:11px;fill:var(--muted);opacity:${op}`});
    });
    nb.innerHTML=glink(vw.note);
  }
  seg(ctl,views.map(v=>({l:v.l,v:v.id})),'all',draw);
  draw('all');
})();
SD.buildup.at('#buildup-snap-data',BUILDUP_SPEC,'fresh');

/* ---------- Section 06: Interactive Build-up + SD.arch Flow Stepper ---------- */
SD.buildup('#buildup-box',Object.assign({},BUILDUP_SPEC,{initial:'personalize'}));
SD.arch('#arch-svg',{
  viewBox:[760,380],controls:'#arch-ctl',note:'#arch-note',
  nodes:BUILDUP_SPEC.nodes.map(n=>Object.assign({},n)),
  edges:BUILDUP_SPEC.edges.map(e=>({from:e.from,to:e.to,dashed:e.dashed,via:e.via})),
  flows:[
    {name:'Online (~100 ms)',steps:[
      {from:'u',to:'gw',label:'Paste image',meta:['~400 KB image','~100 ms target'],note:'User pastes or crops an image; POST /v1/recommendations/by-image hits the API Gateway.'},
      {from:'gw',to:'ph',label:'pHash probe',meta:['10 ms cold','6 ms pHash hit'],note:'Gateway normalizes pixels, runs a fast NSFW check (&lt;10 ms), and probes the pHash Cache for identical recent pastes.'},
      {from:'gw',to:'rec',label:'Forward',meta:['top-500 IDs'],note:'On a pHash miss (or with cached top-500 IDs on a hit), Gateway forwards the request to Rec Service.'},
      {from:'rec',to:'qt',label:'Embed',meta:['25 ms','512-d fp32'],note:'Query Tower encodes only the pasted pixels + crop box into a 512-d float32 embedding (~25 ms); keeping Stage 1 user-free makes the pHash cache valid.'},
      {from:'rec',to:'vdb',label:'ANN search',meta:['15 ms','20M → 500'],note:'Stage 1: ANN search over HNSW + real-time delta shard pulls top 500 visually similar item IDs (~15 ms).'},
      {from:'rec',to:'fs',label:'Hydrate',meta:['10 ms','MGET 500'],note:'One pipelined Redis MGET fetches live price, stock, rolling CTR, pHash, and user history for those 500 IDs (~10 ms).'},
      {from:'rec',to:'rank',label:'Cross-score',meta:['35 ms','500 → 50'],note:'Stage 2: Cross-Encoder scores [query + user + item] cross-features over the 500 candidates (~35 ms).'},
      {from:'rank',to:'log',label:'Log',meta:['~20 KB/query'],note:'Log serving-time feature snapshots and shown item IDs asynchronously to Kafka → Parquet to prevent training-serving skew.'},
      {from:'gw',to:'u',label:'Return 20',meta:['5 ms rules','50 → 20'],note:'Stage 3 drops out-of-stock and near-duplicate listings, returning the top 20 recommendations via Gateway in ~100 ms.'}
    ]},
    {name:'Catalog & Delta',steps:[
      {from:'cat',to:'it',label:'CDC stream',meta:['CDC stream'],note:'New or updated catalog items stream via change-data-capture into the Item Tower GPU pool.'},
      {from:'it',to:'vdb',label:'Vectors',meta:['512-d','2,304 B/vec'],note:'Item Tower computes version-tagged vectors and writes them into the in-memory delta shard (merged nightly into main HNSW).'},
      {from:'it',to:'fs',label:'Attributes',meta:['512 B/item'],note:'Updated product metadata, perceptual hashes, and initial attributes sync into the Redis Feature Store.'}
    ]},
    {name:'Feedback & Retrain',steps:[
      {from:'u',to:'gw',label:'Click',meta:['202 Accepted'],note:'User clicks or purchases a recommended item; POST /v1/events/feedback fires asynchronously.'},
      {from:'gw',to:'rec',label:'Attach IDs',meta:['request_id + pos'],note:'Event ingester attaches request_id and impression position.'},
      {from:'rec',to:'log',label:'Join',meta:['~1 KB/impr.'],note:'Clicks join with the exact serving-time feature snapshot logged in Kafka → Parquet.'},
      {from:'log',to:'it',label:'Retrain',meta:['90 d window'],note:'Offline trainer updates both towers jointly using InfoNCE contrastive loss, sampling-bias correction, and hard negatives.'}
    ]}
  ]
});

/* ---------- Section 07: SD.ladder + Deep Dive Visual + Real Story ---------- */
(function(){
  function fmtHumanMs(ms){
    if(ms>=3.6e6)return `~${(ms/3.6e6).toFixed(2)} hr (${SD.fmt.num(ms)} ms)`;
    if(ms>=6e4)return `~${(ms/6e4).toFixed(1)} min (${SD.fmt.num(ms)} ms)`;
    if(ms>=1000)return `~${(ms/1000).toFixed(1)} s (${SD.fmt.num(ms)} ms)`;
    return `${SD.fmt.num(ms)} ms`;
  }
  function mountLadder(){
    const est=readEstValues();
    const pairsPerSec=3000; // illustrative heavy single-stage Cross-Encoder GPU pair throughput
    const singleMs=Math.round((est.items/pairsPerSec)*1000);
    SD.ladder('#ladder',{
      title:'Deep-dive options: retrieval + ranking architecture (vs. 100 ms budget, illustrative)',
      options:[
        {tier:'bad',name:'Single Cross-Encoder',
         approach:`Score [query + user + item] jointly across all ${SD.fmt.num(est.items)} items.`,
         sinks:`${fmtHumanMs(singleMs)} even at 3K pairs/s/GPU (heavy single-stage) — misses the 100 ms SLA by orders of magnitude.`,
         live:(pane,api)=>{
           api.bars({
             label:`Online latency vs. 100 ms SLA at ${SD.fmt.num(est.items)} items (illustrative)`,
             max:100,fmt:fmtHumanMs,unit:'',
             series:[
               {name:'Online latency',value:singleMs,tone:'bad',note:'Cross-attention cannot scan the full catalog live.'}
             ]
           });
           api.bars({
             label:'Personalization & constraints (illustrative score / 100)',
             max:100,unit:'%',
             series:[
               {name:'Visual + price fit',value:99,tone:'ok',note:'Highest theoretical accuracy per pair — unusable online.'}
             ]
           });
         }},
        {tier:'good',name:'Two-Tower + ANN only',
         approach:'Return top 20 directly by dot-product similarity from HNSW.',
         sinks:'Blind to user price tier, stock depletion, and near-duplicate seller listings.',
         live:(pane,api)=>{
           api.bars({
             label:'Online latency vs. 100 ms SLA (illustrative)',
             max:100,unit:' ms',
             series:[
               {name:'Online latency',value:60,tone:'ok',note:'Skips the 35 ms Cross-Encoder and 5 ms rules.'}
             ]
           });
           api.bars({
             label:'Personalization & constraints (illustrative score / 100)',
             max:100,unit:'%',
             series:[
               {name:'Price + stock + dedupe',value:30,tone:'warn',note:'Pure dot-product ignores price fit and duplicates.'}
             ]
           });
         }},
        {tier:'great',name:'Two-Tower + Cross-Encoder',
         approach:`Two-Tower ANN pulls top ${est.k}; Cross-Encoder scores ${est.k} → 50; rules → 20.`,
         sinks:'Any item missed by Stage 1 recall can never be recovered by Stage 2.',
         pick:true,
         live:(pane,api)=>{
           api.bars({
             label:'Online latency vs. 100 ms SLA (illustrative)',
             max:100,unit:' ms',
             series:[
               {name:'Online latency',value:100,tone:'ok',note:'60 ms Stage 1 + hydrate, 35 ms Cross-Encoder, 5 ms rules.'}
             ]
           });
           api.bars({
             label:'Personalization & constraints (illustrative score / 100)',
             max:100,unit:'%',
             series:[
               {name:'Price + stock + dedupe',value:94,tone:'accent',note:'Balances millisecond ANN speed with deep user-item precision.'}
             ]
           });
         }}
      ]
    });
  }
  window._ladderRefresh=mountLadder;
  mountLadder();
})();

(function(){
  const svg=$('#dd-svg'),ctl=$('#dd-ctl'),st=$('#dd-stats'),nb=$('#dd-note');
  let mode='space';
  function draw(){
    const est=readEstValues();
    clear(svg);svg.setAttribute('viewBox','0 0 760 370');
    if(mode==='space'){
      R(svg,14,14,344,342,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
      T(svg,30,40,'JOINT TRAINING → SPLIT SERVING',{style:'font-size:12px;font-weight:800;fill:var(--accent)'});
      R(svg,32,62,190,68,'fill:var(--g1);stroke:var(--line)',{rx:10});
      T(svg,127,90,'Query Tower',{'text-anchor':'middle',style:'font-size:12.5px;font-weight:800;fill:var(--on-fill)'});
      T(svg,127,111,'Live pixels only (~25 ms)',{'text-anchor':'middle',style:'font-size:11px;fill:var(--on-fill)'});

      R(svg,32,250,190,68,'fill:var(--g3);stroke:var(--line)',{rx:10});
      T(svg,127,278,'Item Tower',{'text-anchor':'middle',style:'font-size:12.5px;font-weight:800;fill:var(--on-fill)'});
      T(svg,127,299,'Image + meta OFFLINE',{'text-anchor':'middle',style:'font-size:11px;fill:var(--on-fill)'});

      L(svg,127,130,242,182,'stroke:var(--accent);stroke-width:2').setAttribute('marker-end','url(#sdArrCur)');
      L(svg,127,250,242,202,'stroke:var(--ok);stroke-width:2').setAttribute('marker-end','url(#sdArr)');
      R(svg,246,164,94,56,'fill:var(--surface);stroke:var(--accent);stroke-width:1.8',{rx:10});
      T(svg,293,187,'dot(q, v)',{'text-anchor':'middle',style:'font-size:12px;font-weight:800'});
      T(svg,293,207,'InfoNCE',{'text-anchor':'middle',style:'font-size:11px;fill:var(--muted)'});

      T(svg,32,162,'q ∈ R^'+est.dim,{style:'font-size:11px;font-weight:700;fill:var(--accent)'});
      T(svg,32,232,'v ∈ R^'+est.dim,{style:'font-size:11px;font-weight:700;fill:var(--ok)'});
      T(svg,30,340,'No cross-layers → offline item vectors!',{style:'font-size:11px;fill:var(--muted)'});

      R(svg,374,14,372,342,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
      T(svg,392,40,'SHARED L2 UNIT CIRCLE (COSINE / MIPS)',{style:'font-size:12px;font-weight:800;fill:var(--accent)'});
      const cx=558,cy=198,r=112;
      C(svg,cx,cy,r,'fill:var(--surface);stroke:var(--line);stroke-width:1.4;stroke-dasharray:5 4');
      const a1=-0.42,a2=0.26,qa=-0.26;
      P(svg,`M${cx},${cy} L${cx+r*Math.cos(a1)},${cy+r*Math.sin(a1)} A${r},${r} 0 0,1 ${cx+r*Math.cos(a2)},${cy+r*Math.sin(a2)} Z`,'fill:var(--accent-soft);opacity:.7');
      const qx=cx+r*Math.cos(qa),qy=cy+r*Math.sin(qa);
      L(svg,cx,cy,qx,qy,'stroke:var(--accent);stroke-width:2.5');
      C(svg,qx,qy,7,'fill:var(--accent)');
      T(svg,qx-14,qy-12,'★ Query q',{'text-anchor':'end',style:'font-size:11px;font-weight:800;fill:var(--accent)'});

      [-0.08,0.06,0.20].forEach(a=>C(svg,cx+r*Math.cos(a),cy+r*Math.sin(a),5,'fill:var(--ok)'));
      T(svg,cx+r-14,cy+44,'Positives',{'text-anchor':'end',style:'font-size:11px;font-weight:700;fill:var(--ok)'});
      T(svg,cx+r-14,cy+61,'(pulled in)',{'text-anchor':'end',style:'font-size:11px;fill:var(--ok)'});

      const ha=-1.18,hx=cx+r*Math.cos(ha),hy=cy+r*Math.sin(ha);
      C(svg,hx,hy,6,'fill:var(--bad)');
      L(svg,hx,hy,hx-26,hy-8,'stroke:var(--bad);stroke-width:1.6;stroke-dasharray:3 2').setAttribute('marker-end','url(#sdArr)');
      T(svg,hx+8,hy+20,'Hard Negative',{'text-anchor':'middle',style:'font-size:11px;font-weight:700;fill:var(--bad)'});

      const rnd=mulberry32(42);
      for(let i=0;i<11;i++){
        const ang=2.1+rnd()*1.55;
        C(svg,cx+Math.cos(ang)*r,cy+Math.sin(ang)*r,4,'fill:var(--muted);opacity:.75');
      }
      T(svg,cx-14,cy+22,'Easy negatives',{'text-anchor':'end',style:'font-size:11px;fill:var(--muted)'});
      T(svg,cx-14,cy+39,'(unit circle)',{'text-anchor':'end',style:'font-size:11px;fill:var(--muted)'});

      stats(st,[
        {v:est.dim+' d',l:'Shared vector size (computed)'},
        {v:SD.fmt.num(est.items),l:'Precomputed item vectors (computed)'},
        {v:"s − log q(i)",l:'Sampling bias fix (Yi et al.)'}
      ]);
      nb.innerHTML=glink('Training updates both encoders together; production splits them. Hard negatives sharpen the retrieval cone while streaming frequency correction fixes popularity sampling bias.');
    }else if(mode==='funnel'){
      R(svg,14,14,380,342,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
      T(svg,30,40,'MULTI-STAGE RECOMMENDATION FUNNEL',{style:'font-size:12px;font-weight:800;fill:var(--accent)'});
      const stages=[
        {y:60,w:340,fill:'var(--g3)',t:'Catalog Corpus',sub:SD.fmt.num(est.items)+' items in vector index',tc:'var(--on-fill)'},
        {y:134,w:280,fill:'var(--g1)',t:'Stage 1: Two-Tower + ANN (~15 ms)',sub:`Top ${est.k} · high visual recall`,tc:'var(--on-fill)'},
        {y:208,w:220,fill:'var(--accent-soft)',t:'Stage 2: Cross-Encoder (~35 ms)',sub:'Top 50 · user + price + stock',tc:'var(--ink)'},
        {y:282,w:176,fill:'var(--g0)',t:'Stage 3: Rules (~5 ms)',sub:'Top 20 · pHash dedupe',tc:'var(--on-fill)'}
      ];
      stages.forEach((s,i)=>{
        const x=204-s.w/2;
        R(svg,x,s.y,s.w,56,`fill:${s.fill};stroke:var(--line)`,{rx:10});
        T(svg,204,s.y+24,s.t,{'text-anchor':'middle',style:`font-size:11.5px;font-weight:800;fill:${s.tc}`});
        T(svg,204,s.y+43,s.sub,{'text-anchor':'middle',style:`font-size:11px;fill:${s.tc};opacity:.9`});
        if(i<3)L(svg,204,s.y+56,204,stages[i+1].y-2,'stroke:var(--ink);stroke-width:1.6').setAttribute('marker-end','url(#sdArr)');
      });

      R(svg,410,14,336,342,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
      T(svg,428,40,'WHY STAGE 1 ALONE IS NOT ENOUGH',{style:'font-size:12px;font-weight:800;fill:var(--accent)'});
      const rows=[
        {y:64,s1:'Red Shoe · $290 · Out of stock',s2:'Red Shoe · $95 · In stock'},
        {y:136,s1:'Red Shoe · $290 · Dup photo',s2:'Running Shoe · $110 · Brand A'},
        {y:208,s1:'Red Shoe · $290 · Dup photo',s2:'Trail Runner · $105 · Brand B'},
        {y:280,s1:'Red Boot · $420 · Wrong tier',s2:'White Trainer · $88 · Variety'}
      ];
      rows.forEach(r=>{
        R(svg,426,r.y,304,28,'fill:var(--surface);stroke:var(--bad)',{rx:7});
        T(svg,436,r.y+18,'S1: '+r.s1,{style:'font-size:11px;fill:var(--bad);font-weight:600'});
        R(svg,426,r.y+32,304,28,'fill:var(--surface);stroke:var(--ok)',{rx:7});
        T(svg,436,r.y+50,'S2+3: '+r.s2,{style:'font-size:11px;fill:var(--ok);font-weight:700'});
      });

      stats(st,[
        {v:SD.fmt.num(est.items)+' → '+est.k,l:'Stage 1 narrowing (computed)'},
        {v:est.k+' → 20',l:'Stage 2+3 precision (spec)'},
        {v:'~55 ms',l:'ANN + Ranker + Rules (illustrative)'}
      ]);
      nb.innerHTML=glink('Pure visual similarity clusters duplicate seller listings and ignores price or stock. Stage 2 injects user affinity, while Stage 3 enforces diversity and stock (with Stage 1 over-fetching K×1.5 to prevent starvation).');
    }else{
      const flatRam=est.items*est.dim*4;
      const hnswRam=est.items*(est.dim*4+256);
      const pqRam=est.items*72;
      const scannRam=est.items*96;
      const ratio=Math.round(hnswRam/pqRam);
      const idx=[
        {name:'Flat (Exact Scan)',ram:flatRam,lat:950,rec:100,col:'var(--bad)',note:'Too slow for '+SD.fmt.num(est.items)+' items'},
        {name:'HNSW (M=32, Pick <100M)',ram:hnswRam,lat:15,rec:98,col:'var(--ok)',note:'~15 ms budget (main + delta)'},
        {name:'ScaNN (AVQ, >100M)',ram:scannRam,lat:14,rec:96,col:'var(--accent)',note:'~96 B/vec · anisotropic MIPS'},
        {name:'IVF-PQ (64B+ID, Billion+)',ram:pqRam,lat:18,rec:91,col:'var(--g1)',note:ratio+'× smaller RAM footprint'}
      ];
      const maxRam=Math.max(...idx.map(x=>x.ram));
      R(svg,14,14,732,342,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
      T(svg,30,36,`COMPUTED RAM VS. ILLUSTRATIVE RECALL (${SD.fmt.num(est.items)} × ${est.dim}-D)`,{style:'font-size:11.5px;font-weight:800;fill:var(--accent)'});
      T(svg,466,56,'Computed RAM',{style:'font-size:11px;font-weight:700;fill:var(--muted)'});
      T(svg,732,56,'Illustrative range',{'text-anchor':'end',style:'font-size:11px;font-weight:700;fill:var(--muted)'});
      idx.forEach((x,i)=>{
        const y=70+i*69;
        T(svg,30,y+16,x.name,{style:'font-size:12px;font-weight:800'});
        T(svg,30,y+35,x.note,{style:'font-size:11px;fill:var(--muted)'});
        R(svg,246,y+4,210,18,'fill:var(--surface);stroke:var(--line)',{rx:5});
        const rw=Math.max(10,(x.ram/maxRam)*206);
        R(svg,248,y+6,rw,14,`fill:${x.col}`,{rx:3});
        T(svg,466,y+17,SD.fmt.bytes(x.ram),{style:'font-size:11px;font-weight:700'});
        T(svg,732,y+17,`Recall ~${x.rec}% · ~${x.lat} ms`,{'text-anchor':'end',style:'font-size:11px;font-weight:700;fill:var(--ink)'});
      });

      stats(st,[
        {v:SD.fmt.bytes(hnswRam),l:'HNSW RAM (computed)',c:hnswRam>128e9?'warn':'good'},
        {v:SD.fmt.bytes(pqRam),l:'IVF-PQ 64B+ID RAM (computed)'},
        {v:ratio+'×',l:'Compression savings (computed)'}
      ]);
      nb.innerHTML=glink(`At ${SD.fmt.num(est.items)} × ${est.dim}-d, HNSW takes ${SD.fmt.bytes(hnswRam)} of RAM (FAISS formula, section 12). Drag the section 03 catalog slider to 100M to see why ScaNN or IVF-PQ becomes mandatory.`);
    }
  }
  window._ddRefresh=draw;
  seg(ctl,[
    {l:'1. Two-Tower Geometry',v:'space'},
    {l:'2. Two-Stage Funnel',v:'funnel'},
    {l:'3. ANN Index vs RAM',v:'ann'}
  ],'space',v=>{mode=v;draw();});
  draw();
})();

/* Real story: Pinterest KDD 2019 Unified Embedding (verified directly from arXiv:1908.01707 PDF) */
SD.story('#story-pinterest',{
  title:'Unified visual embeddings across Lens, Flashlight, and Shop-the-Look',
  source:{label:'Zhai et al. — Learning a Unified Embedding for Visual Search at Pinterest (KDD 2019)',href:'https://arxiv.org/abs/1908.01707'},
  date:'Aug 2019',
  badge:'measured',
  numbers:[
    {v:'600M+/mo',l:'visual searches across Pinterest products'},
    {v:'+72.1%',l:'Shop-the-Look P@5 (37.3% → 64.2%, human judged)'},
    {v:'+110.1%',l:'Lens P@5 lift vs. specialized embedding'},
    {v:'+46.7%',l:'Lens repin volume lift in A/B test'}
  ],
  lesson:'One unified, binarizable embedding trained across browsing, camera, and shopping beat three specialized models and replaced three separate pipelines with one embedding to maintain and iterate.'
});

/* ---------- Section 08: Scaling & Bottlenecks + Build-up Snapshot ---------- */
(function(){
  const svg=$('#scale-svg'),ctl=$('#scale-ctl'),st=$('#scale-stats'),nb=$('#scale-note');
  let cur='1x';
  const levels=[
    {id:'1x',l:'1× Baseline',mult:1,
      bars:[
        {k:'Query Tower GPU',pct:28,fix:'Single T4/L4 pool · FP16 batching'},
        {k:'HNSW Index RAM',pct:35,fix:'1 unsharded node/replica (2–3 HA)'},
        {k:'Redis Feature Store',pct:22,fix:'Pipelined MGET 500 keys (10 ms)'},
        {k:'Cross-Encoder GPU',pct:32,fix:'Top 500 candidates in 35 ms'}
      ],
      note:'At 1× baseline (section 03), the unsharded HNSW index fits on one memory-optimized node per replica (2–3 replicas for HA and throughput).'},
    {id:'10x',l:'10× Traffic & Catalog',mult:10,
      bars:[
        {k:'Query Tower GPU',pct:86,fix:'Fix: Redis pHash cache + TensorRT'},
        {k:'HNSW Index RAM',pct:92,fix:'Fix: Top-2 category + global shard'},
        {k:'Redis Feature Store',pct:68,fix:'Fix: In-process L1 cache (60s TTL)'},
        {k:'Cross-Encoder GPU',pct:88,fix:'Fix: Dynamic fan-out cap (500 → 300)'}
      ],
      note:'At 10×, HNSW RAM and ranker GPUs saturate first. Shard by predicted category (top-2 predicted shards + small global shard) and deflect viral pastes with pHash caching.'},
    {id:'100x',l:'100× Traffic & Catalog',mult:100,
      bars:[
        {k:'Query Tower GPU',pct:98,fix:'Fix: Edge resize + multi-region GPU'},
        {k:'HNSW Index RAM',pct:100,fix:'Fix: Switch HNSW → ScaNN / IVF-PQ'},
        {k:'Redis Feature Store',pct:90,fix:'Fix: Partition shards + AZ replicas'},
        {k:'Cross-Encoder GPU',pct:99,fix:'Fix: Distilled Stage-2a + heavy 2b'}
      ],
      note:'At 100×, uncompressed HNSW RAM is unsustainable — switching to ScaNN or IVF-PQ plus a distilled two-tier ranker keeps latency near ~100 ms.'}
  ];
  function draw(id){
    cur=id;
    const lv=levels.find(x=>x.id===id)||levels[0];
    const est=readEstValues();
    const pqps=est.dau*est.qpu/86400*est.peak*lv.mult;
    const items=est.items*lv.mult;
    clear(svg);svg.setAttribute('viewBox','0 0 760 296');
    R(svg,10,10,740,276,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
    T(svg,28,36,`STRESS PROFILE AT ${lv.l.toUpperCase()} (${SD.fmt.qps(pqps)} PEAK · ${SD.fmt.num(items)} ITEMS · ILLUSTRATIVE)`,{style:'font-size:11.5px;font-weight:800;fill:var(--accent)'});
    lv.bars.forEach((b,i)=>{
      const y=56+i*52;
      T(svg,28,y+16,b.k,{style:'font-size:12px;font-weight:700'});
      R(svg,188,y+2,160,20,'fill:var(--surface);stroke:var(--line)',{rx:5});
      const col=b.pct>=90?'var(--bad)':b.pct>=65?'var(--g1)':'var(--ok)';
      R(svg,190,y+4,Math.max(8,b.pct*1.56),16,`fill:${col}`,{rx:4});
      T(svg,356,y+17,b.pct+'%',{style:`font-size:11.5px;font-weight:800;fill:${col==='var(--g1)'?'var(--ink)':col}`});
      T(svg,404,y+17,b.fix,{style:'font-size:11px;fill:var(--ink)'});
    });
    T(svg,28,272,'Utilization % illustrative; peak QPS & catalog scale derive from section 03.',{style:'font-size:11px;fill:var(--muted)'});
    stats(st,[
      {v:SD.fmt.qps(pqps),l:'Peak query rate (computed)',c:lv.mult>10?'warn':''},
      {v:SD.fmt.num(items),l:'Catalog vectors (computed)'},
      {v:lv.mult===100?'ScaNN / IVF-PQ':lv.mult===10?'Category-sharded HNSW':'Unsharded HNSW',l:'Recommended index (design)'}
    ]);
    nb.innerHTML=glink(lv.note);
  }
  window._scaleRefresh=()=>draw(cur);
  seg(ctl,levels.map(l=>({l:l.l,v:l.id})),'1x',draw);
  draw('1x');
})();
SD.buildup.at('#buildup-snap-cache',BUILDUP_SPEC,'cache');

/* ---------- Section 09: Failure Modes Simulator + 6 Cards ---------- */
(function(){
  const svg=$('#fail-svg'),ctl=$('#fail-ctl'),st=$('#fail-stats'),nb=$('#fail-note'),cardBox=$('#fail-cards');
  const modes=[
    {id:'ok',l:'Healthy',down:null,
      sees:'Top-20 personalized',lat:'~100 ms',rec:'Normal path',
      note:'All components healthy: Query Tower → HNSW + Delta → Redis → Cross-Encoder → Stage 3 diversity.'},
    {id:'qt',l:'Query Tower Overload',down:'qt',
      sees:'pHash / category top',lat:'~35 ms',rec:'Queue shed (<1 ms)',
      note:'When Query Tower queue depth trips the shedder, requests skip the GPU tower (<1 ms) and serve cached pHash matches or category visual trending.'},
    {id:'vdb',l:'Vector Shard Down',down:'vdb',
      sees:'Partial replica recall',lat:'~115 ms',rec:'Hedged read / replica',
      note:'Every shard replicates N≥2. A dead node trims recall briefly while hedged reads route to surviving replicas and backfill replaces the host.'},
    {id:'rank',l:'Cross-Encoder Timeout',down:'rank',
      sees:'Stage 1 + stock filter',lat:'~60 ms',rec:'45 ms circuit breaker',
      note:'Once repeated 45 ms deadlines trip the circuit breaker, shed requests skip Stage 2 immediately (<1 ms) and return stock-filtered Stage 1 dot-product matches.'},
    {id:'fs',l:'Redis Down',down:'fs',
      sees:'Non-personalized visual',lat:'~95 ms',rec:'In-process L1 cache',
      note:'If Redis fails, L1 in-memory caches serve popular item stock/prices while missing user history degrades gracefully to non-personalized visual rank.'},
    {id:'reg',l:'Whole Region Outage',down:'all',
      sees:'Region 2 active-active',lat:'+35 ms RTT',rec:'GeoDNS (<30 s)',
      note:'Each region holds a complete read replica of the vector index, model weights, and Redis; GeoDNS shifts traffic to Region 2 while Kafka mirrors logs cross-region.'}
  ];
  const nodes=[
    {id:'gw',x:20,y:70,w:110,h:48,lbl:'Gateway'},
    {id:'qt',x:164,y:70,w:116,h:48,lbl:'Query Tower'},
    {id:'vdb',x:314,y:70,w:116,h:48,lbl:'Vector DB'},
    {id:'fs',x:464,y:70,w:110,h:48,lbl:'Redis Store'},
    {id:'rank',x:608,y:70,w:128,h:48,lbl:'Cross-Encoder'},
    {id:'fb',x:240,y:178,w:280,h:48,lbl:'Standby Fallback (on fault)'}
  ];
  function draw(id){
    const m=modes.find(x=>x.id===id)||modes[0];
    clear(svg);svg.setAttribute('viewBox','0 0 760 250');
    R(svg,10,10,740,230,'fill:var(--surface-2);stroke:var(--line)',{rx:14});
    for(let i=0;i<4;i++){
      const a=nodes[i],b=nodes[i+1];
      const bad=m.down==='all'||m.down===b.id;
      L(svg,a.x+a.w,94,b.x-4,94,`stroke:${bad?'var(--bad)':'var(--muted)'};stroke-width:2;${bad?'stroke-dasharray:4 3;':''}`).setAttribute('marker-end','url(#sdArr)');
    }
    if(m.down==='all'){
      P(svg,'M75,118 Q155,190 236,202','fill:none;stroke:var(--ok);stroke-width:2.2;stroke-dasharray:5 4').setAttribute('marker-end','url(#sdArrCur)');
    }else if(m.down){
      const d=nodes.find(n=>n.id===m.down);
      if(d)P(svg,`M${d.x-20},118 Q${d.x+d.w/2},160 380,178`,'fill:none;stroke:var(--accent);stroke-width:2.2;stroke-dasharray:5 4').setAttribute('marker-end','url(#sdArrCur)');
    }else{
      P(svg,'M75,118 Q145,190 236,202','fill:none;stroke:var(--muted);stroke-width:1.3;stroke-dasharray:4 4;opacity:.45').setAttribute('marker-end','url(#sdArr)');
      P(svg,'M672,118 Q605,190 524,202','fill:none;stroke:var(--muted);stroke-width:1.3;stroke-dasharray:4 4;opacity:.45').setAttribute('marker-end','url(#sdArr)');
    }
    nodes.forEach(n=>{
      const isFb=n.id==='fb';
      const isBad=!isFb&&(m.down==='all'||m.down===n.id);
      const isReg2=isFb&&m.down==='all';
      const lbl=isReg2?'Region 2 Replica (GeoDNS)':(isFb&&m.down?'Active Fallback / Bypass':n.lbl);
      const fill=isBad?'url(#hatchBad)':isReg2?'var(--g3)':isFb&&m.down?'var(--accent-soft)':'var(--surface)';
      const stroke=isBad?'var(--bad)':isReg2?'var(--ok)':isFb&&m.down?'var(--accent)':'var(--line)';
      R(svg,n.x,n.y,n.w,n.h,`fill:${fill};stroke:${stroke};stroke-width:${isBad||isFb&&m.down?2:1.2}`,{rx:10});
      if(isBad)R(svg,n.x+8,n.y+11,n.w-16,26,'fill:var(--surface);opacity:.94',{rx:6});
      const txtCol=isBad?'var(--bad)':isReg2?'var(--on-fill)':'var(--ink)';
      T(svg,n.x+n.w/2,n.y+29,lbl,{'text-anchor':'middle',style:`font-size:11.5px;font-weight:800;fill:${txtCol}`});
    });
    stats(st,[
      {v:m.sees,l:m.down?'What user sees (fallback)':'What user sees',c:m.down?'':'good'},
      {v:m.lat,l:'Latency (illustrative)'},
      {v:m.rec,l:'Recovery mechanism (design)'}
    ]);
    nb.innerHTML=glink(m.note);
  }
  seg(ctl,modes.map(m=>({l:m.l,v:m.id})),'ok',draw);
  draw('ok');

  const cards=[
    {id:'qt',title:'Query Tower GPU overload',lat:'~35 ms',
     breaks:'Paste burst fills the ViT batch queue past SLA.',
     sees:'Cached pHash matches or category visual trending.',
     fix:'Queue-depth shedder bypasses GPU in <1 ms.'},
    {id:'vdb',title:'Vector shard node down',lat:'~115 ms',
     breaks:'Host crash or OOM takes one HNSW replica offline.',
     sees:'Full page 1 with brief, minor recall dip.',
     fix:'N≥2 replicas + hedged read to surviving shard.'},
    {id:'rank',title:'Cross-Encoder timeout',lat:'~60 ms',
     breaks:'Ranker stalls past 45 ms deadline or GPU node drops.',
     sees:'Stock-filtered Stage 1 dot-product ordering.',
     fix:'Circuit breaker fails fast (<1 ms) and skips Stage 2.'},
    {id:'fs',title:'Redis Feature Store down',lat:'~95 ms',
     breaks:'Cache partition or primary failover blocks MGET.',
     sees:'Non-personalized visual similarity + hot stock.',
     fix:'In-process L1 cache serves popular item price/stock.'},
    {id:'vdb',title:'Embedding version mismatch',lat:'Zero downtime',
     breaks:'Query Tower v2 accidentally hits an incompatible v1 index.',
     sees:'No silent recall collapse during model rollouts.',
     fix:'Model-version tags, dual-write backfill, atomic shard swap.',noSim:true},
    {id:'reg',title:'Whole region outage',lat:'+35 ms RTT',
     breaks:'Regional power/network loss takes primary DC dark.',
     sees:'Active-active Region 2 serves normal top-20 results.',
     fix:'GeoDNS shifts traffic in <30 s; Kafka mirrors logs.'}
  ];
  if(cardBox){
    cardBox.innerHTML=cards.map(c=>`<article class="fail-card">`+
      `<div class="fail-card-head"><b>${c.title}</b><span class="fail-lat">${c.lat}</span></div>`+
      `<p class="fail-row"><em>Breaks:</em>${c.breaks}</p>`+
      `<p class="fail-row"><em>User sees:</em>${c.sees}</p>`+
      `<p class="fail-row is-fix"><em>Decision:</em>${c.fix}</p>`+
      (c.noSim?'':`<button type="button" class="fail-btn" data-sim="${c.id}">Show in diagram ↑</button>`)+
    `</article>`).join('');
    cardBox.querySelectorAll('.fail-btn').forEach(btn=>{
      btn.onclick=()=>{
        const target=btn.dataset.sim;
        const idx=modes.findIndex(m=>m.id===target);
        if(idx>=0&&ctl.children[idx]){
          [...ctl.children].forEach((b,bi)=>b.setAttribute('aria-pressed',String(bi===idx)));
          draw(target);
          svg.scrollIntoView({behavior:RM?'auto':'smooth',block:'center'});
        }
      };
    });
  }
})();

/* ---------- Section 11: Pacing Timeline + Levels ---------- */
(function(){
  const svg=$('#pace-svg');
  clear(svg);svg.setAttribute('viewBox','0 0 760 116');
  const segs=[
    {t:'0–5m',sub:'Clarify',mins:5,fill:'var(--g2)',tc:'var(--on-fill)'},
    {t:'5–10m',sub:'Scale Math',mins:5,fill:'var(--g1)',tc:'var(--on-fill)'},
    {t:'10–23m',sub:'API · Data · Arch',mins:13,fill:'var(--accent-soft)',tc:'var(--ink)'},
    {t:'23–38m',sub:'Two-Tower + ANN',mins:15,fill:'var(--g3)',tc:'var(--on-fill)'},
    {t:'38–45m',sub:'Scale · Fail',mins:7,fill:'var(--g0)',tc:'var(--on-fill)'}
  ];
  let x=20;
  const pxPerMin=16;
  const ticks=[20];
  segs.forEach(s=>{
    const w=s.mins*pxPerMin;
    R(svg,x,18,w-4,54,`fill:${s.fill};stroke:var(--line)`,{rx:9});
    T(svg,x+(w-4)/2,41,s.t,{'text-anchor':'middle',style:`font-size:11.5px;font-weight:800;fill:${s.tc}`});
    T(svg,x+(w-4)/2,58,s.sub,{'text-anchor':'middle',style:`font-size:11px;fill:${s.tc};opacity:.9`});
    x+=w;
    ticks.push(x);
  });
  const labels=['0m','5m','10m','23m','38m','45m'];
  ticks.forEach((tx,i)=>{
    const anchor=i===0?'start':i===ticks.length-1?'end':'middle';
    T(svg,tx,94,labels[i],{'text-anchor':anchor,style:'font-size:11px;fill:var(--muted)'});
  });
})();

SD.levels('#levels',{
  rows:[
    {level:'Mid',breadth:80,depth:20,show:'Cover the full pasted-image path cleanly: APIs, offline item embeddings, HNSW lookup, Redis hydration, and basic ranker fallback.'},
    {level:'Senior',breadth:60,depth:40,show:'Drive estimator numbers into RAM/GPU decisions, defend Two-Tower + Cross-Encoder split, and handle sampling bias and stock starvation.'},
    {level:'Staff',breadth:40,depth:60,show:'Design versioned dual-write index cutovers, 100× ScaNN/IVF-PQ cost curves, pHash hot-paste caching, skew-free logging, and regional failover.'}
  ]
});

syncDerived();
SD.finish();
