// the fullest table (more than a real game allows) and the win, at many sizes: nothing may overlap or leave the screen
const g=require('./fake.js');const part=+process.argv[2],of=+process.argv[3];
const ALL=['360x560','375x553','375x667','390x664','414x896','430x932','320x568','568x320','667x375','780x360','844x390','932x430','744x1133','768x1024','820x1180','1024x768','1133x744','1180x620','1180x820','1280x620','1280x800','1366x768','1440x900','1920x1080'];
(async()=>{for(const tag of ALL.filter((_,i)=>i%of===part)){const [w,h]=tag.split('x').map(Number);
const {b,p,errs}=await g.fake([w,h],{seed:7,noOpening:true,prefs:{pins:{'first-light':['two-dragons','petals']},told:[]}});
await p.evaluate(PAINTED=>{const e=structuredClone(ENG.get());const T=s=>s.split(' ').map(x=>({b:0,c:9,d:18}[x[0]]!==undefined&&x[1]?{b:0,c:9,d:18}[x[0]]+ +x[1]-1:{N:27,E:28,W:29,S:30,G:31,R:32,O:33,F:34,J:35}[x]));
const R=[['F F J b2 b2 b3 b3 b5 b5 c8 d6 E S O',['b4 b4 b4','c7 c7 J','G G G G','d8 d8 d8']],['c3',['d7 d7 J','c2 c2 c2 c2','N N N','b6 b6 b6']],['d2',['c5 c5 c5 c5','R R R','d1 d1 d1','c9 c9 J']],['b8',['F F F F','b1 b1 b1','d4 d4 d4','W W W']]];
e.seats.forEach((s,i)=>{s.rack=T(R[i][0]);s.exposures=R[i][1].map(x=>({tile:T(x)[0],tiles:T(x),from:1}));s.name=(PAINTED?['Ann','Junie','Mae','Otis']:['Ann','Clementine','Bartholomew','Maximilian'])[i]});
const pool=M.fullSet();e.seats.forEach(s=>[...s.rack,...s.exposures.flatMap(x=>x.tiles)].forEach(t=>pool.splice(pool.indexOf(t),1)));
e.wall=pool.filter((_,i)=>i%9===4);e.discards=pool.filter((_,i)=>i%9!==4).map(tile=>({seat:1,tile,calledBy:-1}));e.phase='TURN';e.turn={seat:0,via:'DRAW',drawn:e.seats[0].rack[0],gotJokers:0,wasComplete:false,tookBack:false};ENG.set(e)},!!process.env.PAINTED);
await g.sleep(900);const bad=await p.evaluate(()=>{const $=s=>[...document.querySelectorAll('.mj '+s)];const B=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};const out=[];
 const box=(n,l)=>l.map(e=>({n,b:B(e)}));const tilesOf=s=>$(s+' .t');
 const parts={rack:tilesOf('.rack'),note:$('.note'),acts:[...$('.acts .btn'),...$('.acts .hint')],mine:tilesOf('.mine'),floor:tilesOf('.floor .ce'),wall:$('.wall > span:last-child'),names:$('.nm'),groups:tilesOf('.seats').concat($('.seat .t:not(.back)')),round:$('.round'),pins:$('.pinned')};
 const k=Object.keys(parts);const flat=k.flatMap(n=>box(n,parts[n]));
 for(const x of flat)if(x.b[0]<-1||x.b[1]<-1||x.b[2]>innerWidth+1||x.b[3]>innerHeight+1)out.push('off '+x.n+' '+x.b.map(Math.round));
 const seen={};for(let i=0;i<flat.length;i++)for(let j=i+1;j<flat.length;j++){const a=flat[i],c=flat[j];if(a.n===c.n&&a.n!=='names')continue;const ox=Math.min(a.b[2],c.b[2])-Math.max(a.b[0],c.b[0]),oy=Math.min(a.b[3],c.b[3])-Math.max(a.b[1],c.b[1]);if(ox>2&&oy>3){const q=a.n+'/'+c.n;if(!seen[q]){seen[q]=1;out.push(q+' '+Math.round(ox)+'x'+Math.round(oy))}}}
 for(const e of $('.btn'))if(e.scrollWidth>e.clientWidth+6)out.push('text '+e.textContent);
 return out});
await g.shot(p,'full_'+tag);
// longest coach lines
const long=await p.evaluate(()=>{const n=document.querySelector('.mj .note');return n?Math.round(n.getBoundingClientRect().height):0});
await p.evaluate(()=>{window.LEVEL='hard';const e=structuredClone(ENG.get());ENG.near(()=>true)});
const real=errs.filter(e=>!/vite|WebSocket/i.test(e));
console.log(tag,bad.length?bad.join('; '):'ok','note',long,real.join(' ').slice(0,200));await b.close()}})().catch(e=>{console.log(String(e).slice(0,500));process.exit(1)});
