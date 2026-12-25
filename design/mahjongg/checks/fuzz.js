const g=require('./fake.js');const tag=process.argv[2],o=JSON.parse(process.argv[3]||'{}');const [w,h]=tag.split('x').map(Number);
(async()=>{const {b,p,errs}=await g.fake([w,h],{seed:o.seed||3,speed:o.speed??.25,hands:o.hands||4,official:o.official,card:o.card,noOpening:o.noOpening??false,prefs:o.prefs});
await p.evaluate(o=>{let r=o.seed||3;const rnd=()=>(r=r*16807%2147483647)/2147483647;window.COUNT={};
 window.FZ=setInterval(()=>{const all=[...document.querySelectorAll('.mj button:not(:disabled), .mj [data-go], .mj .choice')].filter(b=>!['leavenow','keepandleave','leave','pause'].includes(b.dataset.go));if(!all.length)return;
  // mostly sensible, sometimes anything
  const pref=all.filter(b=>['pass','needthree','draw','discard','skip','call','mahjongg','again','stop','courtesy','ready','close','callwith','changeto','swap','jokeranyway','mahjonggsure','roll','change','swaps','challenge'].includes(b.dataset.go)||b.dataset.i);
  const list=rnd()<.75&&pref.length?pref:all;const e=list[Math.floor(rnd()*list.length)];COUNT[e.dataset.go||'tile']=(COUNT[e.dataset.go||'tile']||0)+1;e.dispatchEvent(new MouseEvent('click',{bubbles:true}))},o.every||45)},o);
const t0=Date.now();let last='',still=0,k=0;const sizes=[[w,h],[h,w],[1180,820],[390,664],[768,1024],[w,h]];
while(Date.now()-t0<(o.ms||42000)){await g.sleep(700);if(o.resize){const z=sizes[k++%sizes.length];await p.setViewportSize({width:z[0],height:z[1]})}
 const s=await p.evaluate(()=>{const e=ENG.get();return [window.DONE?'DONE':'',e.hand,e.phase,e.wall.length,e.discards.length,e.charleston.step].join()});if(s.startsWith('DONE'))break;if(s===last)still++;else still=0;last=s;if(still>22){console.log(tag,'STUCK',s);break}}
await p.evaluate(()=>clearInterval(FZ));await g.sleep(2500);
const end=await p.evaluate(()=>{const e=ENG.get();const t=V.target?.(),s=V.shown;return {state:[e.hand,e.phase,e.wall.length].join(),same:JSON.stringify(t)===JSON.stringify(s),playing:V.playing,q:V.queue.length,fx:document.querySelector('.mj .fx').children.length,scores:e.history.map(x=>x.kind),hist:e.seats.map(x=>x.score)+'',refused:[...new Set(window.REFUSED||[])],count:JSON.stringify(COUNT)}});
await g.shot(p,'fz_'+tag+(o.official?'o':''));console.log(tag,JSON.stringify(end),errs.filter(e=>!/vite|WebSocket/i.test(e)));await b.close()})().catch(e=>{console.log(tag,String(e).slice(0,500));process.exit(1)});
