// A room that lives in the page: the real engine and the real TableView, without a server.
const {open,sleep,URL_,shot}=require('./real.js');exports.sleep=sleep;exports.shot=shot;
exports.fake=async(size,o={})=>{const x=await open(size,o);const {p}=x;await p.route('**/blank',r=>r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><html><head><meta name=viewport content="width=device-width"></head><body style="margin:0"><div id=root></div><script type=module>import "/src/style.css"</script></body></html>'}));
await p.goto(URL_+'/blank');await p.evaluate(async o=>{
 if(o.prefs)localStorage.setItem('mahjongg:prefs',JSON.stringify(o.prefs));
 const S=await import('/@id/@backbone/shared');const M=S.MahjonggEngine;window.M=M;
 const {TableView}=await import('/src/games/mahjongg/TableView.ts');
 const hs={},ls=new Set();const speed=o.speed??1;
 const players=new Map();const names=['Ann','Junie','Mae','Otis'];names.forEach((n,i)=>players.set('p'+i,{sessionId:'p'+i,nickname:n,seat:i,isBot:i>0,connected:true,isHost:i===0,emblem:34,ask:'all'}));
 let e=M.createGame(names,o.seed??7,{cardId:o.card||'first-light',hands:o.hands||4,safetyNet:o.official?false:true});
 let seq=0,n=0;const state={phase:'playing',players,roomCode:'TEST',canSave:true,secretCard:false,hostSessionId:'p0',config:{cardId:e.options.cardId,hands:e.options.hands,safetyNet:e.options.safetyNet,clock:'none',level:'easy'},events:[],pausedBy:'',deadline:0,now:Date.now()};
 const sync=()=>{for(const ev of e.events)state.events.push({seq:++seq,data:JSON.stringify(ev)});state.events=state.events.slice(-40);e.events=[];
  Object.assign(state,{step:e.phase,hand:e.hand,east:e.east,wallCount:e.wall.length,charlestonStep:e.charleston.step,turnSeat:e.turn.seat,turnVia:e.turn.via,gotJokers:e.turn.gotJokers,dice:[...e.dice],windowWaits:e.window?.waits??[],windowFrom:e.window?.from??-1,windowTile:e.window?.tile??-1,result:e.result?JSON.stringify(e.result):'',history:JSON.stringify(e.history),discards:e.discards.map(d=>({...d}))});
  state.seats=e.seats.map((s,i)=>{const v=M.viewOf(e,i);const mine={n:++n,rack:v.rack,passes:v.passes,asked:v.asked,answer:v.answer,calls:e.options.safetyNet?M.callOptions(v):[],win:e.options.safetyNet&&!M.whyNot(v,{type:'MAHJONGG'}),alive:true};return {sessionId:'p'+i,nickname:s.name,computer:i>0,level:'easy',score:s.score,wins:s.wins,count:s.rack.length,dead:s.dead,exposures:s.exposures.map(x=>({...x,tiles:[...x.tiles]})),choosing:v.asked&&!['TURN','CALL'].includes(e.phase),mine:i?'':JSON.stringify(mine)}});
  if(e.phase==='MATCH_OVER')window.DONE=true;ls.forEach(f=>f(state))};
 const room={state,sessionId:'p0',roomId:'TEST',onStateChange:Object.assign(f=>ls.add(f),{remove:f=>ls.delete(f)}),onMessage:(t,f)=>{hs[t]=f;return()=>{delete hs[t]}},send:(t,m)=>{window.SENT=(window.SENT||0)+1;setTimeout(()=>{if(t==='mahjongg/act'){const r=M.act(e,0,m);if(!r.ok){window.REFUSED=(window.REFUSED||[]).concat(m.type+': '+r.reason.text);return hs['mahjongg/refused']?.(r.reason)}e=r.state;sync();plan()}else if(t==='mahjongg/pause'){state.pausedBy=m.on?'p0':'';ls.forEach(f=>f(state));plan()}},o.lag??30)}};
 let timer;const plan=()=>{clearTimeout(timer);if(e.phase==='MATCH_OVER'||state.pausedBy)return;const ph=e.phase;const settle=ph==='CALL'&&M.canSettle(e);const w=M.waitingFor(e).filter(i=>i>0||(window.AUTO&&(ph!=='HAND_OVER'||window.AUTO==='all')));if(!settle&&!w.length)return;timer=setTimeout(()=>{
   if(ph==='CALL'){for(const i of w)e=ok(M.act(e,i,M.botAction(e,i,window.LEVEL||'medium')));if(M.canSettle(e))e=M.settle(e)}else e=ok(M.act(e,w[0],M.botAction(e,w[0],window.LEVEL||'medium')));sync();plan()},(ph==='CALL'?1300:ph==='DRAW'?440:1100)*speed)};
 const ok=r=>{if(!r.ok)throw Error(r.reason.text);return r.state};
 window.ENG={near(pred,back=4){const h=[];let x=e;for(let k=0;k<3000;k++){h.push(x);if(pred(x)){e=h[Math.max(0,h.length-1-back)];sync();plan();return k}if(x.phase==='CALL'&&M.canSettle(x))x=M.settle(x);else{const w=M.waitingFor(x);if(!w.length)return -1;x=ok(M.act(x,w[0],M.botAction(x,w[0],window.LEVEL||'medium')))}x.events=[]}return -2},get:()=>e,set:x=>{e=x;sync();plan()},sync};
 sync();if(o.noOpening)sessionStorage.setItem('mahjongg:opened','TEST:'+JSON.stringify(state.events.slice(0,2).map(x=>JSON.parse(x.data))));
 const root=document.getElementById('root');window.V=new TableView();V.mount(root,room,{mySessionId:'p0',leave(){}});window.ROOM=room;plan();
},o);return x};
