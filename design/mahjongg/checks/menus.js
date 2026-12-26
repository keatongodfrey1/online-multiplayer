// every menu, lobby and score card screen at 24 sizes, with 13-letter names: no button may lie on another, or leave the screen
const {open,sleep,URL_,shot}=require('./real.js');const part=+process.argv[2]||0,of=+process.argv[3]||1,SHOW=process.argv[4];
const ALL=['320x568','360x560','360x640','375x553','375x667','390x664','414x896','430x932','568x320','667x375','780x360','844x390','932x430','744x1133','768x1024','820x1180','1024x768','1133x744','1180x620','1180x820','1280x620','1280x760','1440x900','1920x1080'];
(async()=>{const {b,p,errs}=await open([390,664]);await p.route('**/blank',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><meta name=viewport content="width=device-width"><body style="margin:0"><div id=root></div><script type=module>import "/src/style.css"</script>'}));await p.goto(URL_+'/blank');
await p.evaluate(async()=>{const T=await import('/src/games/mahjongg/titleScreen.ts'),L=await import('/src/games/mahjongg/lobbyScreen.ts'),R=await import('/src/games/mahjongg/results.ts');const root=document.getElementById('root');const N='Maximiliane W';
 const room=(o={})=>{const people=o.people||[N];const players=new Map(people.map((n,i)=>['p'+i,{sessionId:'p'+i,nickname:n,seat:i,isBot:!!o.bots&&i>0,isHost:i===(o.guest?1:0),connected:true,emblem:34,level:'easy',wantsRematch:false}]));
  return {state:{players,hostSessionId:o.guest?'p1':'p0',roomCode:'WMWM',loadedSave:o.save||'',config:{cardId:'lantern',hands:16,safetyNet:false,clock:'relaxed',level:'themselves'},seats:people.map((n,i)=>({sessionId:'p'+i,nickname:n,score:i?-1250:3750,wins:i?0:16})),history:JSON.stringify(Array.from({length:o.hands||1},()=>({kind:'WIN',winner:0,handName:'Tea for Three',paid:[3750,-1250,-1250,-1250]}))),endReason:'win:0',rematchSkippable:false},sessionId:'p0',onStateChange:Object.assign(()=>{},{remove(){}}),onMessage:()=>()=>{},send(){}}};
 let close=()=>{};const click=s=>document.querySelector('.mj '+s)?.click();const title=(startAt,then,notice)=>()=>{const f=T.openTitleScreen(root,{nickname:N,startAt,notice,create:()=>new Promise(()=>{}),join:()=>new Promise(()=>{}),quit(){}});then?.();return f};
 const lobby=(o,then)=>()=>{const v=new L.LobbyScreen();v.mount(root,room(o),{mySessionId:'p0',leave(){}});then?.(v);return ()=>v.unmount()};const four=[N,'Bartholomew K','Clementine R.','Wilhelmina M.'];
 const page=k=>v=>{v.page=k;v.paint()};
 window.PAGES={title:title('title'),menu:title('menu'),error:title('menu',null,'You were removed from the game by the host.'),name:title('menu',()=>click('[data-go=rename]')),help:title('menu',()=>click('[data-go=help]')),code:title('menu',()=>click('.pick[data-id=join] .btn')),
  school:title('menu',()=>click('.pick[data-id=learn] .btn')),look:title('menu',()=>click('.pick[data-id=card] .btn')),look2:title('menu',()=>{click('.pick[data-id=card] .btn');click('[data-v=lantern]');document.querySelectorAll('.linebtn')[2].click()}),
  card:lobby({},page('card')),rules:lobby({},page('rules')),length:lobby({},page('length')),alone:lobby({}),four:lobby({people:four}),bots:lobby({people:four,bots:true}),guest:lobby({people:four.slice(0,2),guest:true}),saved:lobby({people:four.slice(0,2),save:'Resuming a saved game (turn 2). Players needed: '+four.join(', ')}),chair:lobby({},()=>click('[data-go=chair]')),bot:lobby({people:four,bots:true},()=>document.querySelectorAll('.mj .place')[1].click()),me:lobby({},()=>click('.s0')),
  cardbots:()=>{const v=new R.ResultsScreen();v.mount(root,room({people:['Ann','Junie','Mae','Otis'],bots:true,hands:16}),{mySessionId:'p0',leave(){}});return ()=>v.unmount()},
  score:()=>{const v=new R.ResultsScreen();v.mount(root,room({people:four,hands:16}),{mySessionId:'p0',leave(){}});return ()=>v.unmount()}};
 window.show=k=>{close();close=PAGES[k]()}});
const pages=await p.evaluate(()=>Object.keys(PAGES));
for(const tag of ALL.filter((_,i)=>i%of===part)){const [w,h]=tag.split('x').map(Number);await p.setViewportSize({width:w,height:h});const out=[];
 for(const k of pages){await p.evaluate(k=>show(k),k);await sleep(330);
  const bad=await p.evaluate(()=>{const sheet=document.querySelector('.mj .sheet');const root=sheet||document.querySelector('.mj');const out=[];const inPaper=e=>e.closest('.paper');
   const seen=[...root.querySelectorAll('button,input,h1,h2,.place,p,label')].filter(e=>e.offsetParent!==null&&getComputedStyle(e).visibility!=='hidden'&&!(e.closest('.pick')&&!e.closest('.pick.now'))&&!inPaper(e)&&e.textContent+e.tagName!=='P');
   const R=e=>{let r=e.getBoundingClientRect();if(/^(H1|H2|P)$/.test(e.tagName)){const g=document.createRange();g.selectNodeContents(e);const q=g.getBoundingClientRect();r={left:Math.max(r.left,q.left),right:Math.min(r.right,q.right),top:Math.max(r.top,q.top),bottom:Math.min(r.bottom,q.bottom)}}return {l:r.left,t:r.top,r:r.right,b:r.bottom}};const name=e=>(e.getAttribute('aria-label')||e.textContent||e.id).trim().replace(/\s+/g,' ').slice(0,22);
   for(const e of seen){const a=R(e);if(a.l<-1||a.t<-1||a.r>innerWidth+1||a.b>innerHeight+1)out.push('OFF '+name(e)+[a.l,a.t,a.r,a.b].map(Math.round))}
   for(let i=0;i<seen.length;i++)for(let j=i+1;j<seen.length;j++){const [x,y]=[seen[i],seen[j]];if(x.contains(y)||y.contains(x))continue;const a=R(x),c=R(y),ox=Math.min(a.r,c.r)-Math.max(a.l,c.l),oy=Math.min(a.b,c.b)-Math.max(a.t,c.t);if(ox>2&&oy>2&&(x.tagName==='BUTTON'||y.tagName==='BUTTON'||y.className.includes?.('place')))out.push(name(x)+' / '+name(y)+' '+Math.round(ox)+'x'+Math.round(oy))}
   for(const e of root.querySelectorAll('.ask,.paperform,.settable,.hello'))if(e.scrollHeight>e.clientHeight+2)out.push('TOO TALL '+e.className+' '+e.scrollHeight+'>'+e.clientHeight);
   for(const e of root.querySelectorAll('.totals .face'))if(e.offsetHeight>60)out.push('HUGE portrait '+e.offsetHeight);
   for(const e of root.querySelectorAll('.btn'))if(e.offsetParent&&e.offsetHeight<36)out.push('SQUASHED '+name(e));
   for(const e of root.querySelectorAll('.paper'))if(e.scrollWidth>e.clientWidth+1)out.push('TOO WIDE paper');
   return out});
  if(SHOW&&SHOW.split(',').includes(k)||bad.length&&SHOW==='bad')await shot(p,`m_${k}_${tag}`);if(bad.length)out.push(k+': '+bad.slice(0,4).join('; '))}
 console.log(tag,out.length?'\n   '+out.join('\n   '):'ok')}
console.log(errs.filter(e=>!/vite|WebSocket/i.test(e)));await b.close()})().catch(e=>{console.log(String(e).slice(0,500));process.exit(1)});
