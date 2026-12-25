/* Tile set: codes b1-b9 (Bam) c1-c9 (Crak) d1-d9 (Dot) R G O(soap) N E W S F J
   Every tile is one SVG symbol, colored by CSS variables so each look can restyle it. */
const SUIT={b:'Bam',c:'Crak',d:'Dot'};
const NAMES={R:'Red',G:'Green',O:'Soap',N:'North',E:'East',W:'West',S:'South',F:'Flower',J:'Joker'};
const nameOf=t=>NAMES[t]||t[1]+' '+SUIT[t[0]];
const longName=t=>({R:'Red Dragon',G:'Green Dragon',O:'Soap (White Dragon)',N:'North Wind',E:'East Wind',W:'West Wind',S:'South Wind'}[t]||nameOf(t));
const ALL=[...'bcd'].flatMap(s=>[1,2,3,4,5,6,7,8,9].map(n=>s+n)).concat([...'RGONEWSFJ']);
const HAN='一二三四五六七八九';
const mark={ // suit marks: sticks, cracked diamond, ring. Three different shapes, never color alone.
  b:(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})" fill="var(--bam)"><path d="M-7-8q2.500-2 5 0v5.500l1 2.500-1 2.500V8q-2.500 2-5 0V2.500L-8 0l1-2.500zM2-8q2.500-2 5 0v5.500L8 0 7 2.500V8q-2.500 2-5 0V2.500L1 0l1-2.500z"/></g>`,
  c:(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><path d="M0-10 9 0 0 10-9 0z" fill="var(--crak)"/><path d="M1.5-9-2-2.5 2 1.5-1.5 9" fill="none" stroke="var(--face)" stroke-width="2"/></g>`,
  d:(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><circle r="7.4" fill="none" stroke="var(--dot)" stroke-width="3.6"/><circle r="2.3" fill="var(--dot)"/></g>`};
const PIP={1:[[0,0]],2:[[0,-1],[0,1]],3:[[-1,-1],[0,0],[1,1]],4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],
 6:[[-1,-1],[0,-1],[1,-1],[-1,1],[0,1],[1,1]],7:[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]],
 8:[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]],9:[[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1]]};
const han=(s,x,y,z,f)=>`<text x="${x}" y="${y}" font-size="${z}" text-anchor="middle" fill="${f}" style="font-family:'Noto Serif TC',serif;font-weight:900">${s}</text>`;
function art(t){ // drawn round 0,0 in a 48 x 46 box
  const s=t[0],n=+t[1];
  if(s==='d'){ if(n===1)return `<circle r="19" fill="var(--dot)"/><circle r="13.5" fill="var(--face)"/><circle r="9.5" fill="var(--crak)"/><circle r="4" fill="var(--face)"/>`;
    const r=n<4?7.6:n<6?7:6; return PIP[n].map(([x,y],i)=>`<g transform="translate(${x*15.5} ${y*(n<4&&n!==3?12:15)})"><circle r="${r}" fill="var(--dot)"/><circle r="${r*.45}" fill="var(--face)"/></g>`).join('')}
  if(s==='b'&&n>1){ const h=n===2?20:n<4?18:n<7?19:13; const pos=n===3?[[0,-1],[-1,1],[1,1]]:PIP[n];
    return pos.map(([x,y])=>`<g transform="translate(${x*14} ${y*(n>6?15.5:12)})"><path d="M-3 ${-h/2+1.5}q3-2.500 6 0V-2L4 0 3 2V${h/2-1.5}q-3 2.500-6 0V2L-4 0-3-2z" fill="var(--bam)"/></g>`).join('')}
  if(t==='b1')return `<path d="M-20 15C-9 13-6 8-4 1c-3-9 3-17 11-17 6 0 9 4 9 8l6 3-7 2c0 10-7 17-16 18-6 1-13 1-19 0z" fill="var(--bam)"/><path d="M-3 2c4 6 11 7 16 3-3 7-13 9-17 4z" fill="var(--face)" opacity=".75"/><path d="M-20 15c-3-5-3-9-1-13 4 3 8 5 14 5z" fill="var(--crak)"/><circle cx="10" cy="-9" r="2" fill="var(--face)"/><path d="M2 16v6M8 14v8" stroke="var(--crak)" stroke-width="2.4"/>`;
  if(s==='c'&&n)return han(HAN[n-1],0,-1,24,'var(--ink)')+han('萬',0,22,24,'var(--crak)');
  if(t==='R')return han('中',0,16,44,'var(--crak)');
  if(t==='G')return han('發',0,16,42,'var(--bam)');
  if(t==='O')return `<rect x="-18" y="-21" width="36" height="42" rx="4" fill="none" stroke="var(--dot)" stroke-width="4"/><rect x="-11.500" y="-14.500" width="23" height="29" rx="2" fill="none" stroke="var(--dot)" stroke-width="1.8"/>`;
  if('NEWS'.includes(t))return han({N:'北',E:'東',W:'西',S:'南'}[t],0,15,40,'var(--ink)');
  if(t==='F')return `<path d="M0 4C1 13-1 18-3 23" stroke="var(--bam)" stroke-width="3.500" fill="none"/><path d="M-1 18c6-7 12-7 16-5-3 6-9 8-16 5z" fill="var(--bam)"/>${[0,72,144,216,288].map(a=>`<ellipse cx="0" cy="-13" rx="7.600" ry="9" transform="translate(0 -4) rotate(${a})" fill="var(--flower)"/>`).join('')}<circle cy="-4" r="5.500" fill="var(--sun)"/>`;
  return `<path d="M-17 13C-22-3-24-10-19-16c7 1 10 7 12 13C-6-13-3-19 0-22c3 3 6 9 7 19 2-6 5-12 12-13 5 6 3 13-2 29z" fill="var(--joker)"/><path d="M0-22c3 3 6 9 7 19L5 13H-5L-7-3C-6-13-3-19 0-22z" fill="var(--sun)"/><rect x="-18" y="12" width="36" height="8" rx="4" fill="var(--ink)"/><g fill="var(--crak)"><circle cx="-19" cy="-17" r="3.600"/><circle cy="-22" r="3.600"/><circle cx="19" cy="-17" r="3.600"/></g>`;
}
const num=(s,x,y,z,f,a='middle')=>`<text x="${x}" y="${y}" font-size="${z}" text-anchor="${a}" fill="${f}" style="font-family:'Atkinson Hyperlegible',Verdana,sans-serif;font-weight:700">${s}</text>`;
const tint=t=>({b:'var(--bam)',c:'var(--crak)',d:'var(--dot)',R:'var(--crak)',G:'var(--bam)',O:'var(--dot)',F:'var(--flowerink)',J:'var(--joker)'}[t[0]]||'var(--ink)');
const corner=t=>/\d/.test(t)?num(t[1],4,23,25,tint(t),'start')+mark[t[0]](48,14,.82):num(t==='O'?'0':t,4,23,25,tint(t),'start');
const symbols=()=>`<svg width="0" height="0" style="position:absolute" aria-hidden="true">${ALL.map(t=>
 `<symbol id="p-${t}" viewBox="0 0 60 80">${corner(t)}<g transform="translate(30 52)">${art(t)}</g></symbol>`+
 `<symbol id="l-${t}" viewBox="0 0 60 80">${corner(t)}<g transform="translate(30 43) scale(.7)">${art(t)}</g>${num(nameOf(t),30,75,17,'var(--ink)')}</symbol>`+
 `<symbol id="m-${t}" viewBox="0 0 30 40">${/\d/.test(t)?num(t[1],15,22,25,tint(t))+mark[t[0]](15,31,.75):t==='F'||t==='J'||t==='O'?num(t==='O'?'0':t,15,18,19,tint(t))+`<g transform="translate(15 29) scale(.38)">${art(t)}</g>`:num(t,15,21,24,tint(t))+(t==='R'||t==='G'?mark[t==='R'?'c':'b'](15,31,.5):'')}</symbol>`).join('')}</svg>`;
/* kind: p plain, l with a word, m mini */
const tile=(t,kind='p',cls='',attr='')=>`<span class="t ${kind==='m'?'mini':''} ${cls}" role="img" aria-label="${longName(t)}" ${attr}><svg viewBox="${kind==='m'?'0 0 30 40':'0 0 60 80'}" aria-hidden="true"><use href="#${kind}-${t}"/></svg></span>`;
const ORDER=t=>t==='F'?-2:t==='J'?-1:ALL.indexOf(t);
const sortHand=h=>[...h].sort((a,b)=>ORDER(a)-ORDER(b));
