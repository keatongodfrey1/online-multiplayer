// somebody wins while everybody else shows four groups: the winning hand, the words and the button must stay clear of everything
const g=require('./fake.js');const part=+process.argv[2]||0,of=+process.argv[3]||1;
const ALL=['320x568','360x640','375x553','375x667','390x664','430x932','568x320','667x375','844x390','932x430','744x1133','768x1024','820x1180','1024x768','1133x744','1180x620','1180x820','1280x620','1366x768','1440x900','1920x1080'];
(async()=>{const {b,p,errs}=await g.fake([1180,820],{seed:7,noOpening:true,speed:.3});
for(const tag of ALL.filter((_,i)=>i%of===part)){const [w,h]=tag.split('x').map(Number);await p.setViewportSize({width:w,height:h});const out=[];
 for(const winner of [0,1,2,3]){await p.evaluate(([winner,PAINTED])=>{window.BASE??=(()=>{window.LEVEL='hard';ENG.near(x=>x.phase==='HAND_OVER'&&x.result.win,0);return structuredClone(ENG.get())})();const e=structuredClone(BASE);e.events=[];e.result.win.seat=winner;e.result.win.from=(winner+1)%4;e.result.paid=[-25,-25,-25,-25].map((x,i)=>i===winner?100:i===(winner+1)%4?-50:-25);
   e.seats.forEach((s,i)=>{s.name=(PAINTED?['Ann','Junie','Mae','Otis']:['Maximiliane W','Bartholomew K','Clementine R.','Wilhelmina M.'])[i];s.exposures=[3,12,21,33].map(t=>({tile:t,tiles:[t,t,t],from:0}));s.rack=[5]});ENG.set(e)},[winner,!!process.env.PAINTED]);
  await g.sleep(420);await p.evaluate(()=>document.getAnimations().forEach(a=>{try{a.finish()}catch{}}));await g.sleep(120);
  const bad=await p.evaluate(()=>{const $=s=>[...document.querySelectorAll('.mj '+s)].filter(e=>{for(let x=e;x&&x.nodeType===1;x=x.parentElement)if(getComputedStyle(x).opacity==='0'||getComputedStyle(x).display==='none')return false;return true});
   const box=(n,l)=>l.map(e=>{const r=e.getBoundingClientRect();return {n,l:r.left,t:r.top,r:r.right,b:r.bottom}});
   const win=[...box('hand',$('.win .hand .t')),...box('words',$('.win .tale')),...box('button',$('.win .btn')),...box('title',$('.win h1'))],rest=[...box('names',$('.nm')),...box('groups',$('.seats .t')),...box('round',$('.round'))];const seen={},out=[];
   for(const x of win)if(x.l<-1||x.t<-1||x.r>innerWidth+1||x.b>innerHeight+1)seen['off '+x.n]=1;
   for(const a of win)for(const c of rest){const ox=Math.min(a.r,c.r)-Math.max(a.l,c.l),oy=Math.min(a.b,c.b)-Math.max(a.t,c.t);if(ox>2&&oy>2)seen[a.n+'/'+c.n]=Math.round(ox)+'x'+Math.round(oy)}
   for(let i=0;i<win.length;i++)for(let j=i+1;j<win.length;j++){const [a,c]=[win[i],win[j]];if(a.n===c.n)continue;const ox=Math.min(a.r,c.r)-Math.max(a.l,c.l),oy=Math.min(a.b,c.b)-Math.max(a.t,c.t);if(ox>2&&oy>2)seen[a.n+'/'+c.n]=Math.round(ox)+'x'+Math.round(oy)}
   return Object.entries(seen).map(x=>x.join(' '))});if(bad.length)out.push('seat '+winner+': '+bad.join(', '));if(winner===3||bad.length)await g.shot(p,`win${winner}_${tag}`)}
 console.log(tag,out.length?'\n   '+out.join('\n   '):'ok')}
console.log(errs.filter(e=>!/vite|WebSocket/i.test(e)));await b.close()})().catch(e=>{console.log(String(e).slice(0,500));process.exit(1)});
