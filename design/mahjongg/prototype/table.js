/* One table layout that rearranges itself for every screen, using container queries. */
const groupHTML=(g,i,own)=>`<span class="gr" ${own===undefined?'':`data-ex="${own}"`}>${g.map(t=>tile(t,'m')).join('')}</span>`;
function table(s){
 const row=o=>`<button class="op ${o.side} ${o.turn?'turn':''} ${s.ring&&o.side==='r'?'ring':''}" data-op="${o.side}" aria-label="${o.name}, ${o.where}${o.turn?', playing now':''}. ${o.exp.length?'Showing '+o.exp.map(g=>g.map(longName).join(', ')).join('; '):'Nothing showing'}"><span class="who"><i>${o.name[0]}</i><b>${o.name}</b><small>${o.where}</small></span><span class="exs">${o.exp.length?o.exp.map(groupHTML).join(''):`<em>${o.note||'Nothing showing yet'}</em>`}</span></button>`;
 const cell=t=>{const n=s.seen[t]||0,m=t==='F'||t==='J'?8:4;return `<span class="ce ${n?'':'no'} ${s.fresh===t?'fresh':''}" role="img" aria-label="${longName(t)}, ${n} of ${m} showing">${tile(t,'m','','aria-hidden="true"')}${m===8?`<u>${n}</u>`:`<span class="pp">${many(4,i=>`<i class="${i<n?'on':''}"></i>`)}</span>`}</span>`};
 const rows=[['b1','b2','b3','b4','b5','b6','b7','b8','b9','G'],['c1','c2','c3','c4','c5','c6','c7','c8','c9','R'],['d1','d2','d3','d4','d5','d6','d7','d8','d9','O'],['N','E','W','S','F','J']];
 const k=s.labels?'l':'p';
 return `<div class="g"><div class="bar"><button data-a="help" class="round" aria-label="Quick help">?</button><button data-a="aim" class="aim"><span>${s.aim||''}</span></button><button data-a="coach" class="lvl">${s.level||'Coach: guide'}</button></div>
 <div class="ops">${s.opps.map(row).join('')}</div>
 <div class="floor">${rows.flat().map(cell).join('')}<button class="wall" ${s.acts?.[0]?.[0]==='draw'?'data-a="draw"':'data-op2'} aria-label="${s.wall} tiles left in the wall. About used tiles"><b>${s.wall}</b> left in the wall</button></div>
 <div class="mine"><span class="who"><i>You</i></span><span class="exs">${s.mine.length?s.mine.map(groupHTML).join(''):'<em>Groups you call go here</em>'}</span></div>
 <div class="coach" ${s.coach?'':'hidden'}><i class="pal" aria-hidden="true"></i><div><p>${s.coach||''}</p><div class="cb">${(s.coachActs||[]).map(a=>`<button data-a="${a[0]}">${a[1]}</button>`).join('')}</div></div></div>
 <div class="act">${s.live?`<span class="live">${tile(s.live,k)}</span>`:''}<span class="say">${s.say||''}</span>${(s.acts||[]).map(a=>`<button data-a="${a[0]}" class="btn ${a[2]||''}" ${a[2]==='dim'?'aria-disabled="true"':''}>${a[1]}</button>`).join('')}</div>
 <div class="rack">${s.hand.map((t,i)=>`<button class="rt ${s.sel?.includes(i)?'sel':''} ${s.tag?.[i]||''} ${s.isNew?.includes(i)?'new':''}" data-h="${i}" aria-label="${longName(t)}${s.isNew?.includes(i)?', new':''}${s.tag?.[i]?', '+s.tag[i]:''}" aria-pressed="${!!s.sel?.includes(i)}">${tile(t,k)}</button>`).join('')}</div>
 <div class="over"></div></div>`}
function stress(){ // the fullest table anyone could ask for
 const ex=[[['d7','d7','J'],['c2','c2','c2','c2'],['N','N','N'],['b6','b6','b6']],[['c5','c5','c5','c5'],['R','R','R'],['d1','d1','d1'],['c9','c9','J']],[['F','F','F','F'],['b1','b1','b1'],['d4','d4','d4'],['W','W','W']],[['b4','b4','b4'],['c7','c7','J'],['G','G','G','G'],['d9','d9','d9']]];
 const hand=['F','F','J','b2','b2','b3','b3','b5','b5','c8','d6','E','S','O'],seen={};ALL.forEach(t=>seen[t]=t==='F'||t==='J'?8:4);hand.forEach(t=>seen[t]--);
 ['b8','c1','c3','d2','d5','E','S','O','d8','J','J','F'].forEach(t=>seen[t]--);
 return {hand,mine:ex[3],seen,wall:9,labels:true,aim:'Your pinned hand',opps:[['Mae','right','r'],['Otis','across','a'],['Junie','left','l']].map(([name,where,side],i)=>({name,where,side,exp:ex[i],turn:i===1})),
  coach:'Otis put down a 5 Bam and you hold two. Does it finish a group of three or more?',coachActs:[['x','Why?'],['x','Show me']],live:'b5',say:'Otis: “five bam”',acts:[['x','Call','go'],['x','Let it go']]}}
