/* The First Light Card: our own original learning card, from the rules work (shared/src/games/mahjongg/engine/cards.ts).
   Group notation: COUNT:TILE. 2a = 2 in suit a, n+1b = next number in suit b, Da = dragon of suit a, V = any one wind. */
const SUITS=['b','c','d'],MATCH={b:'G',c:'R',d:'O'};
const CARD=[
['first-steps','First Steps','4:na 4:n+1a 4:n+2a 2:F',25,'Three numbers in a row, four of each, all in one suit. Add two flowers.'],
['petals','Petals and Steps','4:F 3:na 4:n+1b 3:n+2c',25,'Three numbers in a row, each in a different suit, with four flowers.'],
['handoff','The Handoff','4:na 3:n+1a 3:n+1b 4:n+2b',25,'Start in one suit, then hand over to another at the middle number.'],
['triplets','Triplets','4:na 4:nb 3:nc 3:F',25,'The same number in all three suits, with three flowers.'],
['two-dragons','Two Dragons','3:na 3:nb 4:Da 4:Db',30,'One number in two suits, each with the dragon of its own suit.'],
['leapfrog','Leapfrog','2:F 3:2a 3:4b 3:6a 3:8b',25,'2, 4, 6, 8, hopping between two suits.'],
['even-pair','Even Neighbors','4:2a 4:4a 3:6b 3:8b',25,'2 and 4 in one suit, 6 and 8 in another.'],
['odd-ends','Odd Ends','3:1a 3:3a 2:5c 3:7b 3:9b',30,'Low odds in one suit, high odds in another, and a pair of 5s in the third.'],
['odd-trio','Odd Trio','4:1a 3:5b 4:9c 3:F',25,'1, 5 and 9, one suit each, with three flowers.'],
['tea-for-three','Tea for Three','3:3a 4:6b 3:9c 4:F',25,'3, 6 and 9, each in its own suit, with four flowers.'],
['crosswind','Crosswind','4:E 4:W 3:na 3:nb',30,'East and West, with one number in two suits.'],
['dragon-garden','Dragon Garden','4:F 4:Da 3:Db 3:Dc',30,'All three dragons, with four flowers.'],
['quiet-steps','Quiet Steps','3:na 3:n+1a 4:n+2a 4:Da',40,'Three numbers in a row and their dragon, all in one suit.',1],
['seven-pairs','Seven Pairs','2:na 2:n+1a 2:n+2a 2:nb 2:n+1b 2:n+2b 2:F',60,'Only pairs, so jokers can’t help.',1]
].map(([id,name,line,pts,say,hidden])=>{const g=line.split(' ').map(x=>{const [n,r]=x.split(':');let m;
 if(m=/^(?:n(?:\+(\d))?|(\d))([abc])$/.exec(r))return {n:+n,num:m[2]?+m[2]:null,plus:+(m[1]||0),s:m[3]};
 if(m=/^D([abc])$/.exec(r))return {n:+n,dragon:1,s:m[1]};return {n:+n,t:r}});
 const slots=new Set(g.map(x=>x.s).filter(Boolean)),run=g.some(x=>x.num===null);
 return {id,name,pts,say,hidden:!!hidden,g,run,suits:slots.size,top:Math.max(0,...g.map(x=>x.plus||0)),tags:[g.some(x=>x.t==='F')&&'flowers',g.some(x=>x.dragon||'EW'.includes(x.t||'-'))&&'honors',!hidden&&'open']}});
/* the card as it is held: ordinary section names, plain lines, a short note */
const PANELS=[[['2468',['leapfrog','even-pair']],['13579',['odd-ends','odd-trio']],['369',['tea-for-three']]],[['Consecutive run',['first-steps','petals','handoff','quiet-steps']],['Like numbers',['triplets','two-dragons']]],[['Winds and dragons',['crosswind','dragon-garden']],['Singles and pairs',['seven-pairs']]]];
const NOTE={leapfrog:'2 suits','even-pair':'2 suits','odd-ends':'3 suits','odd-trio':'3 suits','tea-for-three':'3 suits','first-steps':'1 suit, any 3 in a row',petals:'3 suits, any 3 in a row',handoff:'2 suits, any 3 in a row','quiet-steps':'1 suit, any 3 in a row, own dragon',triplets:'3 suits, any one number','two-dragons':'2 suits, any one number, own dragons',crosswind:'2 suits, any one number','dragon-garden':'all 3 dragons','seven-pairs':'2 suits, same 3 in a row'};
const ORDERS=[['b','c','d'],['b','d','c'],['c','b','d'],['c','d','b'],['d','b','c'],['d','c','b']];
function variants(h){const out=[];for(const o of ORDERS)for(const st of h.run?Array.from({length:9-h.top},(_,i)=>i+1):[0]){const s=k=>o['abc'.indexOf(k)];
  out.push(h.g.map(x=>({n:x.n,t:x.t||(x.dragon?MATCH[s(x.s)]:s(x.s)+(x.num??st+x.plus)),slot:x.s,label:x.t||(x.dragon?'D':String(x.num??st+x.plus))})))}return out}
/* pairs and singles take real tiles first; jokers only fill groups of 3 or more */
function fit(hand,groups){const c={};hand.forEach(t=>c[t]=(c[t]||0)+1);let j=c.J||0;const got=groups.map(()=>0),jk=groups.map(()=>0);
  groups.map((g,i)=>i).sort((a,b)=>groups[a].n-groups[b].n).forEach(i=>{const g=groups[i];const k=Math.min(g.n,c[g.t]||0);got[i]=k;c[g.t]=(c[g.t]||0)-k});
  groups.forEach((g,i)=>{if(g.n>=3){const k=Math.min(j,g.n-got[i]);jk[i]=k;j-=k}});
  return {away:groups.reduce((s,g,i)=>s+g.n-got[i]-jk[i],0),got,jk,groups}}
const best=(hand,h)=>variants(h).map(v=>fit(hand,v)).sort((a,b)=>a.away-b.away||b.got.reduce((x,y)=>x+y)-a.got.reduce((x,y)=>x+y))[0];
const rank=hand=>CARD.map(h=>({h,f:best(hand,h)})).sort((a,b)=>hard(a)-hard(b));
/* a tile away is not the whole story: hands that can't call or can't use jokers are harder, so they rank lower */
const hard=({h,f})=>f.away+(h.g.every(g=>g.n<3)?2:h.hidden?1:0);
if(typeof module!=='undefined')module.exports={CARD,variants,fit,best,rank};
