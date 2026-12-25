/* A prepared deal, played by the real rules engine. Seats: 0 you, 1 Mae (right, East), 2 Otis (across), 3 Junie (left). */
const T=c=>{const s=c[0];return s==='b'?+c[1]-1:s==='c'?8+ +c[1]:s==='d'?17+ +c[1]:{N:27,E:28,W:29,S:30,G:31,R:32,O:33,F:34,J:35}[s]};
const C=t=>t<9?'b'+(t+1):t<18?'c'+(t-8):t<27?'d'+(t-17):'NEWSGROFJ'[t-27];
const L=s=>s.split(' ').map(T);
const SEATN=['You','Mae','Otis','Junie'],WHERE=['','right','across','left'];
const OPT={cardId:'first-light',hands:4,safetyNet:true};
function prepared({phase,racks,exposures=[[],[],[],[]],discards=[],top=[],turn}){
 const s=MJ.createGame(SEATN,7,OPT);s.east=1;s.phase=phase;s.events=[];
 s.seats.forEach((p,i)=>{p.rack=L(racks[i]);p.exposures=exposures[i];p.passes=[]});s.discards=discards;
 const pool=MJ.fullSet(),take=t=>{const i=pool.indexOf(t);if(i<0)throw Error('too many '+C(t));pool.splice(i,1)};
 s.seats.forEach(p=>{p.rack.forEach(take);p.exposures.forEach(e=>e.tiles.forEach(take))});discards.filter(d=>d.calledBy<0).forEach(d=>take(d.tile));top.forEach(take);
 for(let i=pool.length,r=11;i-->1;){r=(r*48271)%2147483647;const j=r%(i+1);[pool[i],pool[j]]=[pool[j],pool[i]]}
 s.wall=[...pool,...[...top].reverse()];s.turn=turn||{seat:1,via:'DEAL',drawn:-1,exchanged:false};
 s.charleston={step:0,chosen:[null,null,null,null],votes:[null,null,null,null],secondStopped:false};s.window=null;
 MJ.assertInvariants(s);return s}
const START={
 pass:()=>prepared({phase:'CHARLESTON',racks:['F F J b3 b3 c4 c4 d5 d5 b8 c1 N R','b1 b2 b2 c5 c5 c6 d1 d1 d9 E E W G J','b9 b9 c2 c2 c3 d2 d2 d4 S S O F c9','b5 b6 b7 c7 c8 d6 d7 d8 W N O G F']}),
 play:()=>{const ex=(t,n,from)=>({tile:T(t),tiles:L(n),from}),d=(seat,t,by=-1)=>({seat,tile:T(t),calledBy:by});
  return prepared({phase:'TURN',racks:['F F F J b3 b3 b3 c4 c4 d5 d5 E d8','b1 b1 b2 b2 c5 c5 d1 d1 G G','b9 b9 b9 c2 c2 d2 d2 S S c4','b5 b6 b7 c7 c8 d6 d7 W W O F b4 d5 E'],
  exposures:[[],[ex('N','N N N',3)],[ex('R','R R J',1)],[]],
  discards:[d(1,'c9'),d(2,'b8'),d(3,'N',1),d(1,'d9'),d(2,'c1'),d(3,'O'),d(0,'c1'),d(1,'R',2),d(2,'d4'),d(3,'S'),d(0,'W'),d(1,'b8'),d(2,'c9'),d(3,'d9'),d(0,'d3'),d(1,'G'),d(2,'b7')],
  top:L('c4 c6 d3 b6 c7'),turn:{seat:3,via:'DRAW',drawn:T('E'),exchanged:false}})}};
/* what the others do, in order; the engine checks every one */
const OTHERS=[[3,{type:'DISCARD',tile:T('E')}],[1,{type:'DISCARD',tile:T('c6')}],[2,{type:'DISCARD',tile:T('c4')}],[1,{type:'DISCARD',tile:T('b6')}],[2,{type:'DISCARD',tile:T('c7')}],[3,{type:'DISCARD',tile:T('d5')}]];
