/* Original synthetic corpus and executable retrieval model. No network/model calls. */
(function(root){
'use strict';
const seed=42;
function random(s){return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
const rng=random(seed);
const axes=['Power','Insulation','Waterproof','Portability','Lighting','Repair','Charging','Shelter'];
// Raw nonnegative coordinates: eight named teaching dimensions, not SBERT output.
const groups=[
 ['Solar power',[1,0,.1,.25,0,.2,.8,0],[
  ['XJ-42 Solar Inverter Manual','XJ-42 XJ-42 wiring setup fault codes.'],
  ['XJ-42 Replacement Cable','XJ-42 connector cable for solar inverter field maintenance spare accessory wiring guide.'],
  ['XJ-42 Field Overview','General overview of solar power adapters for camp electronics with product compatibility notes and an introduction to charging equipment and installation accessories.'],
  ['Portable Solar Energy Guide','Panel output and inverter selection for off grid electricity.'],
  ['Solar Power Field Kit','Panel inverter adapter for generating electricity outdoors.'],
  ['MPPT Charge Controller','MPPT charge controller regulates solar panel voltage for a battery.']]],
 ['Drink insulation',[0,1,.15,.3,0,0,0,0],[
  ['Vacuum-Insulated 32oz Camp Tumbler','Double wall stainless vessel preserves beverage temperature.'],
  ['Vacuum Flask','Insulated steel bottle retains chilled beverages on hikes.'],
  ['Drink Cold Label Set','Keeps my drink cold printed stickers for decorating a plain cup.'],
  ['Open Camp Mug','Single wall steel cup for hot coffee without insulation.'],
  ['Ice Chest','Insulated storage box preserves food and beverages with ice.'],
  ['Tumbler Replacement Lid','Splash resistant spare cap for an insulated vessel.']]],
 ['Battery packs',[.3,0,.9,.85,0,0,1,0],[
  ['Lightweight Waterproof Battery Pack','Sealed portable charger low mass durable rain protection for hiking.'],
  ['Waterproof Battery Case','Lightweight waterproof battery pack carrying case only no cells included.'],
  ['Pocket Battery Pack','Lightweight USB charger indoor use keep dry not waterproof.'],
  ['Expedition Battery Pack','Waterproof sealed power supply heavy duty large mass.'],
  ['USB Charging Cable','Flexible cable for a battery pack portable charger.'],
  ['AA Battery Holder','Open plastic holder for spare cells no water protection.']]],
 ['Lighting',[.1,0,.3,.5,1,0,.2,0],[
  ['Red Light Headlamp','Hands free lamp with red illumination for preserving night vision.'],
  ['Pocket Lantern','White light rechargeable lamp for camp cooking.'],
  ['Headlamp Strap','Replacement band accessory with no light source.'],
  ['Solar Garden Lamp','Decorative path illumination powered by a solar panel.'],
  ['Emergency Beacon','Flashing safety light signals for help outdoors.'],
  ['Tent String Lights','Warm white lighting around a campsite shelter.']]],
 ['Shelter',[0,0,.8,.45,0,0,0,1],[
  ['Ultralight Rain Tarp','Waterproof lightweight sheet shelters hikers from rain.'],
  ['Canvas Tent','Spacious heavy shelter protects campers in wet weather.'],
  ['Tent Seam Sealer','Waterproof repair liquid for leaking shelter seams.'],
  ['Ground Sheet','Durable waterproof protective layer under tents.'],
  ['Hammock Shelter','Suspended bed with rain canopy and bug mesh.'],
  ['Tent Pole Repair Sleeve','Metal splint for a damaged shelter frame.']]],
 ['Repair',[.1,0,.1,.2,0,1,.1,.1],[
  ['Inverter Fuse Kit','Replacement fuse assortment for solar electronics repair.'],
  ['Field Multimeter','Electrical diagnostic tool measures voltage and resistance.'],
  ['Cable Repair Tape','Insulating adhesive wrap seals damaged wire jackets.'],
  ['Precision Screwdriver','Small driver bits for opening electronics housings.'],
  ['Patch Kit','Adhesive fabric patches for repairing camping gear.'],
  ['Connector Crimp Tool','Hand tool terminates solar power cable contacts.']]],
 ['Cooking',[0,.3,.05,.4,0,.1,0,.1],[
  ['Camp Stove','Compact burner boils water for meals outdoors.'],
  ['Steel Kettle','Metal pot heats water over a stove.'],
  ['Folding Spoon','Portable utensil for trail meals.'],
  ['Food Pouch','Reusable storage bag for snacks on hikes.'],
  ['Fuel Canister','Gas supply for compatible camping burners.'],
  ['Pot Handle','Detachable grip for moving hot cookware.']]],
 ['Navigation',[.05,0,.2,.8,.1,.1,.1,.1],[
  ['Trail Compass','Magnetic navigation instrument for outdoor routes.'],
  ['Waterproof Map Sleeve','Clear case keeps paper maps dry in rain.'],
  ['Route Notebook','Pocket journal for trip plans and observations.'],
  ['Signal Mirror','Reflective plate for emergency daylight signaling.'],
  ['Camp Whistle','Small audible signaling device for hikers.'],
  ['Gear Organizer','Lightweight pouch for sorting small trail accessories.']]]
];
const docs=groups.flatMap(([category,base,items])=>items.map(([title,body])=>({title,body,category,vector:base.map(x=>Math.max(0,x+(rng()-.5)*.14))}))).map((d,i)=>({...d,id:i+1,key:'doc_'+String(i+1).padStart(2,'0')}));
const overrides={1:[.2,0,0,0,0,1,.4,0],2:[.3,0,0,0,0,.8,1,0],3:[1,0,0,0,0,.2,0,0],4:[1,0,0,0,0,0,0,0],5:[1,0,0,0,0,.1,0,0],7:[0,1,0,.1,0,0,0,0],8:[0,1,0,.2,0,0,0,0],9:[0,.1,0,.5,0,.4,0,0],10:[0,.2,0,.8,0,0,0,0]};
Object.entries(overrides).forEach(([i,v])=>docs[+i-1].vector=v);
const queries=[
 {text:'XJ-42',slice:'Exact SKU',v:[1,0,0,0,0,0,0,0],labels:{1:3,2:1,3:1},target:1},
 {text:'something that keeps my drink cold',slice:'Semantic paraphrase',v:[0,1,0,.1,0,0,0,0],labels:{7:3,8:3,11:2,12:1},target:7},
 {text:'MPPT charge controller',slice:'Rare term',v:[.7,0,0,.1,0,.1,1,0],labels:{6:3,4:1,5:1},target:6},
 {text:'lightweight waterproof battery pack',slice:'Ambiguous',v:[.3,0,1,.9,0,0,1,0],labels:{13:3,14:1,15:1,16:2,17:1},target:13},
 {text:'hands free illumination after sunset',slice:'Semantic paraphrase',v:[0,0,.1,.3,1,0,.1,0],labels:{19:3,20:2,23:1,24:1},target:19},
 {text:'tent seam sealer',slice:'Rare term',v:[0,0,.8,0,0,.8,0,1],labels:{27:3,35:1},target:27}
];
const tokenize=s=>(s.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g)||[]);
const postings={};
docs.forEach(d=>{d.tokens=tokenize(d.title+' '+d.body);d.tf={};d.tokens.forEach(t=>d.tf[t]=(d.tf[t]||0)+1);Object.keys(d.tf).forEach(t=>(postings[t]??=[]).push(d.id));});
const avg=docs.reduce((s,d)=>s+d.tokens.length,0)/docs.length;
// Equivalent integer quantization to Lucene SmallFloat intToByte4 -> byte4ToInt.
function normLength(n){if(n<40)return n;const x=n-24,shift=Math.floor(Math.log2(x))-3;return 24+Math.floor(x/2**shift)*2**shift;}
const f=Math.fround;
function termIdf(df,N=48){return f(Math.log(1+(N-df+.5)/(df+.5)));}
function lengthNorm(len,k1,b,avgdl=avg){return f(f(k1)*f(f(1-f(b))+f(f(f(b)*normLength(len))/f(avgdl))));}
function termScore(tf,df,len,k1,b,N=48,avgdl=avg){
 if(!tf)return 0;
 const idf=termIdf(df,N);
 const norm=lengthNorm(len,k1,b,avgdl);
 const inv=f(1/norm);
 return f(idf-f(idf/f(1+f(tf*inv))));
}
function cosine(a,b){const dot=a.reduce((s,x,i)=>s+x*b[i],0);return dot/(Math.hypot(...a)*Math.hypot(...b))||0;}
const sorted=a=>a.sort((a,b)=>b.score-a.score||a.id-b.id);
const memo=new Map();
function retrieve(qi=0,k1=1.2,b=.75){const key=[qi,k1,b].join('/');if(memo.has(key))return memo.get(key);const q=queries[qi],terms=[...new Set(tokenize(q.text))];const sparse=sorted(docs.map(d=>({id:d.id,score:terms.reduce((s,t)=>s+termScore(d.tf[t]||0,(postings[t]||[]).length,d.tokens.length,k1,b),0)}))).filter(d=>d.score>0);const dense=sorted(docs.map(d=>({id:d.id,score:cosine(q.v,d.vector)})));const r={sparse,dense,terms};memo.set(key,r);return r;}
function fuse(r,mode='rrf',c=60,alpha=.5,K=10){
 const lists=[r.sparse.slice(0,K),r.dense.slice(0,K)];const map=new Map();
 lists.forEach((list,j)=>{const lo=list.length?Math.min(...list.map(x=>x.score)):0,hi=list.length?Math.max(...list.map(x=>x.score)):0;
 list.forEach((x,i)=>{if(!map.has(x.id))map.set(x.id,{id:x.id,score:0,ranks:[null,null],parts:[0,0]});const d=map.get(x.id);d.ranks[j]=i+1;const norm=hi===lo?0:(x.score-lo)/(hi-lo);const val=mode==='rrf'?1/(c+i+1):(j===0?alpha:1-alpha)*norm;d.parts[j]=val;d.score+=val;});});return sorted([...map.values()]);
}
const grade=(qi,id)=>queries[qi].labels[id]||0;
const dcg=(ids,qi,n=10)=>ids.slice(0,n).reduce((s,id,i)=>s+(2**grade(qi,id)-1)/Math.log2(i+2),0);
function metrics(ids,qi,K=10){const ideal=docs.map(d=>d.id).sort((a,b)=>grade(qi,b)-grade(qi,a)||a-b);const rel=Object.keys(queries[qi].labels).length;const first=ids.slice(0,10).findIndex(id=>grade(qi,id)>0);return {recall:ids.slice(0,K).filter(id=>grade(qi,id)>0).length/rel,mrr:first<0?0:1/(first+1),ndcg:dcg(ids,qi)/dcg(ideal,qi)};}
// Deliberately imperfect pair scorer: dense + lexical coverage + exact phrase - accessory penalty.
// Independent of relevance labels. This is an illustrative heuristic, NOT a neural cross-encoder.
function pairScore(qi,id){const q=queries[qi],d=docs[id-1],terms=[...new Set(tokenize(q.text))];const coverage=terms.filter(t=>d.tf[t]).length/terms.length;const phrase=(d.title+' '+d.body).toLowerCase().includes(q.text.toLowerCase())?1:0;const accessory=/accessory|case only|stickers|replacement|spare/i.test(d.title+' '+d.body)?1:0;return .55*cosine(q.v,d.vector)+.3*coverage+.35*phrase-.28*accessory;}
function frontier(qi,source='hybrid',K=10){const r=retrieve(qi);const ranks=source==='hybrid'?fuse(r,'rrf',60,.5,48):r[source];const candidates=ranks.slice(0,K).map(d=>d.id);const final=[...candidates].sort((a,b)=>pairScore(qi,b)-pairScore(qi,a)||a-b);const oracle=[...candidates].sort((a,b)=>grade(qi,b)-grade(qi,a)||a-b);return {candidates,final,oracle,recall:metrics(candidates,qi,K).recall,ndcg:metrics(final,qi).ndcg,ceiling:metrics(oracle,qi).ndcg,latency:4+.6*candidates.length};}
root.Hybrid={seed,axes,docs,queries,postings,avg,tokenize,normLength,termIdf,lengthNorm,termScore,cosine,retrieve,fuse,grade,dcg,metrics,pairScore,frontier};
})(typeof window!=='undefined'?window:globalThis);
