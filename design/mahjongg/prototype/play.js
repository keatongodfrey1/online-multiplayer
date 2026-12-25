/* The guided hand. Order of play is to the right: you, Mae (right), Otis (across), Junie (left). Mae is East. */
const GOAL=`<div class="sheet"><h4>Collect these 14 tiles to win</h4><div class="pat big2">${['b3 b3 b3 b3','b4 b4 b4 b4','b5 b5 b5 b5','F F'].map(g=>`<span class="gr">${g.split(' ').map(t=>tile(t)).join('')}</span>`).join('')}</div><p>This hand is called First Steps: four 3s, four 4s, four 5s and two flowers. You already hold most of it.</p><p>The green sticks are bamboo, so players say “three bam”. Bam is one of three suits.</p><p>First, everyone trades tiles they don’t want.</p><button class="btn go" data-a="close">Deal me in</button></div>`;
const CORE=['F','F','J','b3','b3','b4','b4','b4','b5'];
function Play(root,help){
 let S,hist,level='guide';
 const put=(o)=>Object.assign(S,{sel:[],tag:{},isNew:[],shown:0,why:0,warn:'',tell:''},o);
 const see=(...t)=>t.forEach(x=>S.seen[x]=(S.seen[x]||0)+1);
 const start=()=>{hist=[];S={hand:sortHand([...CORE,'c9','N','d7','R']),mine:[],seen:{},wall:99,opps:[['Mae','right','r'],['Otis','across','a'],['Junie','left','l']].map(([name,where,side])=>({name,where,side,exp:[]}))};put({step:'pass',over:GOAL});draw()};
 const save=()=>hist.push(structuredClone(S));
 const away=()=>{const f=best([...S.hand,...S.mine.flat()],CARD[0]);return f.away};
 const C={ // ask first, then show, then why
  pass:{ask:'Pass three tiles to Mae, on your right. Which ones don’t match or sit near any others?',show:'Keep the flowers, the joker and the Bams. The other four are on their own, so pass any three of them.',why:'Friends match, or sit next to each other in one suit. Six Bams, two flowers and a joker already make most of a hand called First Steps.',tag:t=>CORE.includes(t)?'keep':'go'},
  got:{ask:'Junie passed you three tiles. Did they change your mind?',show:'5 Bam makes a second 5. The other two don’t match anything.',why:'The new tiles came from your left because everyone passed right at the same time.',tag:t=>t==='b5'?'keep':''},
  c6:{ask:'Mae put down a 6 Crak. You may take it, or “call” it, if it finishes three or more of the same tile. Does it?',show:'No. You have no 6 Crak, so let it go.',why:'You may call to finish three or more of the same tile, or to win. Nothing else.'},
  b4:{ask:'Otis put down a 4 Bam. You hold three of them. Do you want it?',show:'Yes. First Steps needs four 4s, and this is the fourth.',why:'A call shows everyone part of your plan. It’s worth it here: there are only four 4 Bams, and this is the last one.',tag:t=>t==='b4'?'keep':''},
  drop:{ask:'You don’t draw after a call, and Junie’s turn is skipped. Which tile helps you least?',show:'6 Dot or East. Neither one is in the hand you are building.',why:'You end each turn with 13 tiles, counting groups you’re showing. First Steps uses only flowers and one suit.',tag:t=>['d6','E'].includes(t)?'go':''},
  draw:{ask:'Your turn. It starts with a tile from the wall: the face-down tiles nobody has yet.',show:'Tap “Draw a tile”, or tap the wall itself.',why:'You hold 13 tiles between turns, counting groups you’re showing. Drawing makes 14. Then you put one down.'},
  swap:{ask:'Mae called a 7 Dot, and now you drew one too. Look at what Mae is showing.',show:'Mae’s 7 Dots include a joker. Tap Mae’s row to trade your real 7 Dot for it.',why:'On your turn, you may trade the real tile for a joker showing on any rack. You can then use the joker yourself.',tag:t=>t==='d7'?'swap':''},
  drop2:{ask:'Two jokers now. Put down the tile that doesn’t belong.',show:'Only one tile is left that isn’t part of First Steps.',why:'After this you need just one more tile: a 3 Bam or a 5 Bam would do it.',tag:t=>['d6','E'].includes(t)?'go':''},
  b5:{ask:'Otis put down a 5 Bam. Count your tiles with this one.',show:'That is all 14: four 3s, four 4s, four 5s and two flowers.',why:'One joker is a 3 Bam, the other a 5 Bam. Jokers can’t be in a pair, so the two flowers are real.',tag:()=>'keep'}};
 const say={pass:'Pick three to pass right',got:'From Junie, on your left',c6:'Mae: “six crak”',b4:'Otis: “four bam”',drop:'Your turn: put one down',draw:'Your turn',swap:'You drew a 7 Dot',drop2:'Your turn: put one down',b5:'Otis: “five bam”'};
 function draw(){
  const c=C[S.step];let text='',acts=[];
  if(c){ if(S.warn){text=S.warn;acts=[['ok','Got it']]}
   else if(level==='guide'){text=(S.tell?S.tell+' ':'')+(S.why?c.why:S.shown?c.show:c.ask);if(!S.shown)acts.push(['show','Show me']);if(!S.why)acts.push(['why','Why?'])}
   else if(level==='hints'){ if(S.shown){text=S.why?c.why:c.show;if(!S.why)acts.push(['why','Why?'])}else{text='';acts=[]} } }
  if(hist.length&&!S.warn)acts.push(['undo','Take back']);
  if(c&&!text&&level==='hints'){text='Need a nudge?';acts.unshift(['show','Hint'])}
  if(c&&!text&&level==='off'&&acts.length)text=S.tell||'Coach is resting.';
  if(S.auto){text='';acts=[]}
  const tip=S.shown&&level!=='off'?'go':'';
  const A=S.auto?[]:{pass:[['pass','Pass '+S.sel.length+' of 3',S.sel.length===3?'go':'dim']],got:[['rest','Next passes','go']],c6:[['call','Call'],['let','Let it go',tip]],b4:[['call','Call',tip],['let','Let it go']],draw:[['draw','Draw a tile','go']],drop:[['put','Put down',S.sel.length?'go':'dim']],swap:[['put','Put down',S.sel.length?'go':'dim']],drop2:[['put','Put down',S.sel.length?'go':'dim']],b5:[['win','Mah jongg!',tip],['let','Let it go']]}[S.step]||[];
  const tag={};if(c?.tag&&S.shown&&level!=='off')S.hand.forEach((t,i)=>{const x=c.tag(t);if(x)tag[i]=x});
  const box=root.querySelector('.tb'),was=document.activeElement,key=box.contains(was)?['a','h','op'].map(k=>was.dataset?.[k]!==undefined?`[data-${k}="${was.dataset[k]}"]`:'').join(''):null;
  box.innerHTML=table({...S,tag,labels:true,aim:`First Steps, ${away()} to go`,level:{guide:'Coach: guide',hints:'Coach: hints',off:'Coach: off'}[level],coach:text,coachActs:acts,say:S.auto||say[S.step]||'',acts:A,live:{c6:'c6',b4:'b4',b5:'b5'}[S.auto?'':S.step]||S.alive,ring:S.step==='swap'&&S.shown&&level!=='off'});
  if(key!==null&&!S.over)(key&&box.querySelector(key)||box.querySelector('.act button')||box.querySelector('.rt')||box.querySelector('.lvl')).focus({preventScroll:true});
  const live=root.querySelector('.sr'),msg=[say[S.step]&&S.step!=='pass'?say[S.step]+'.':'',text].join(' ');if(live.textContent!==msg)live.textContent=msg;
  if(S.over)over(S.over);
 }
 const over=h=>{const o=root.querySelector('.over');o.innerHTML=h;o.classList.add('on');o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.setAttribute('aria-label',o.querySelector('h3,h4')?.textContent||'Quick help');o.tabIndex=-1;root.querySelector('.g>.bar').inert=true;root.querySelectorAll('.g>:not(.over)').forEach(e=>e.inert=true);if(tab!==document.body)o.focus({preventScroll:true})};
 let tab=document.body;root.addEventListener('focusin',e=>{if(!e.target.closest('.over'))tab=e.target});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&root.querySelector('.over.on [data-a=close]'))DO.close()});
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const fly=(els,dx,dy)=>Promise.all(calm?[]:els.filter(Boolean).map((e,i)=>e.animate([{transform:'none'},{transform:`translate(${dx}px,${dy}px) scale(.55)`,opacity:.2}],{duration:420,delay:i*70,easing:'cubic-bezier(.5,0,.7,.4)',fill:'forwards'}).finished));
 /* the others take their turns where you can see them */
 const turns=async list=>{for(const [words,t,wall,who,how] of list){S.auto=words;S.wall=wall;S.opps.forEach((o,i)=>o.turn=i===who);S.alive=how==='live'?t:undefined;if(how==='call'){S.opps[0].exp=[['d7','d7','J']];see('d7','d7','J')}else if(!how){see(t);S.fresh=t}draw();await new Promise(r=>setTimeout(r,window.FAST||950))}S.auto='';S.alive=undefined;S.opps.forEach(o=>o.turn=0)};
 const rackEl=i=>root.querySelector(`[data-h="${i}"]`);
 let busy=false;
 const DO={
  help(){help(S.step,over)},
  aim(){over(aimSheet([...S.hand,...S.mine.flat()]))},
  close(){S.over='';const o=root.querySelector('.over');o.classList.remove('on');o.innerHTML='';root.querySelectorAll('.g>*').forEach(e=>e.inert=false);(tab.isConnected&&tab!==document.body?tab:root.querySelector('.rt')).focus({preventScroll:true})},
  coach(){level={guide:'hints',hints:'off',off:'guide'}[level];S.shown=S.why=0;draw()},
  ok(){S.warn='';draw()},show(){S.shown=1;S.why=0;draw()},why(){S.why=1;draw()},
  undo(){S=hist.pop();S.sel=[];S.warn='';draw()},
  async pass(){ if(S.sel.length!==3){S.warn=`Pick ${3-S.sel.length} more first. Tap the tiles you want to pass.`;return draw()} const t=S.sel.map(i=>S.hand[i]);
   if(t.some(x=>CORE.includes(x))){const x=t.find(x=>CORE.includes(x));S.warn=`Passing ${x==='F'?'a Flower':'the '+nameOf(x)} is allowed, but it takes you further from First Steps. For this practice hand, keep it.`;S.sel=S.sel.filter(i=>!CORE.includes(S.hand[i]));return draw()}
   save();await fly(S.sel.map(rackEl),160,-320);
   const left=S.hand.filter((_,i)=>!S.sel.includes(i)),h=sortHand([...left,'b5','S','W']);put({step:'got',hand:h});S.isNew=['b5','S','W'].map(x=>h.indexOf(x));draw()},
  rest(){save();S.over=`<div class="sheet mid"><h4>Trading tiles is called the Charleston</h4><div class="rol">${[['Right','&#8594;','done'],['Across','&#8593;'],['Left','&#8592;'],['Left','&#8592;'],['Across','&#8593;'],['Right','&#8594;']].map((x,i)=>`<span class="${x[2]||''}" style="--i:${i}"><b>${x[1]}</b>${x[0]}</span>`).join('')}</div><p>The first three passes always happen. The next three happen only if everyone agrees. Last, you and Otis may trade up to three tiles.</p><p>We made those trades for you. You found another 3 Bam. Now you hold:</p><div class="pat">${['F F','J','b3 b3 b3','b4 b4 b4','b5 b5','d6 E'].map(g=>`<span class="gr">${g.split(' ').map(t=>tile(t,'m')).join('')}</span>`).join('')}</div><button class="btn go" data-a="deal">Start playing</button></div>`;
   draw()},
  deal(){put({step:'c6',over:'',hand:sortHand(['F','F','J','b3','b3','b3','b4','b4','b4','b5','b5','d6','E']),wall:99});S.opps[0].turn=1;draw()},
  async call(){ if(S.step==='c6'){S.warn='You can’t call this one. It takes two more tiles to go with it. You have no 6 Craks and only one joker.';return draw()}
   save();await fly([root.querySelector('.live')],0,-60);S.opps[1].turn=0;const h=S.hand.filter(t=>t!=='b4');see('b4','b4','b4','b4');put({step:'drop',hand:h,mine:[['b4','b4','b4','b4']],wall:98});draw()},
  let(){ if(S.step==='c6'){save();see('c6');put({step:'b4',wall:98});S.opps[0].turn=0;S.opps[1].turn=1;return draw()}
   S.warn=S.step==='b5'?'That tile wins the game! Look again. The game waits for you.':'Letting go is allowed, and sometimes wise. Then the chance is gone. For this practice hand, call it.';draw()},
  async put(){ if(!S.sel.length){S.warn='Pick a tile first. Tap the one you want to put down.';return draw()}const i=S.sel[0],t=S.hand[i];
   if(S.step==='swap'){S.warn=t==='d7'?'Wait, that 7 Dot is worth a joker. Look at Mae’s rack.':'Before you put a tile down, look at Mae’s rack. Something there matches your new tile.';return draw()}
   if(!['d6','E'].includes(t)){S.warn=`You need ${t==='J'?'that joker':nameOf(t)} for First Steps. Which tile isn’t in the hand at all?`;return draw()}
   save();await fly([rackEl(i)],0,-260);const h=S.hand.filter((_,k)=>k!==i);see(t);
   if(S.step==='drop'){put({hand:h,fresh:t});
    await turns([['Mae: “three crak”','c3',97,0],['Otis: “seven dot”','d7',96,1,'live'],['Mae: “I want that!”','',96,0,'call'],['Mae: “two dot”','d2',96,0],['Otis: “south”','S',95,1],['Junie: “seven crak”','c7',94,2]]);put({step:'draw'})}
   else{put({hand:h,fresh:t});await turns([['Mae: “north”','N',92,0]]);put({step:'b5',wall:91});S.opps[1].turn=1}draw()},
  draw(){save();put({step:'swap',hand:sortHand([...S.hand,'d7']),wall:93});S.isNew=[S.hand.indexOf('d7')];draw()},
  async swap(){save();await fly([rackEl(S.hand.indexOf('d7'))],0,-380);const h=S.hand.filter(t=>t!=='d7');S.opps[0].exp=[['d7','d7','d7']];S.seen.J--;see('d7');put({step:'drop2',hand:sortHand([...h,'J'])});S.isNew=[S.hand.indexOf('J')];draw()},
  win(){save();S.over=`<div class="win"><div class="rays"></div><h3>Mah Jongg!</h3><div class="wh">${['b3 b3 b3 J','b4 b4 b4 b4','b5 b5 b5 J','F F'].map((g,i)=>`<span class="gr" style="--i:${i}">${g.split(' ').map(t=>tile(t)).join('')}</span>`).join('')}</div><p><b>First Steps, 25 points.</b> Otis put down the winning tile, so Otis pays double: 50. Mae and Junie pay 25 each. You gain 100.</p><h4>The moments that mattered</h4><ul><li>You kept your friends together in the first pass.</li><li>You called the 4 Bam because it finished a group your hand needed.</li><li>You spotted the joker. Without it, that 5 Bam wouldn’t have won.</li></ul><button class="btn go" data-a="again">Play it again</button></div>`;draw()},
  again(){start()}};
 root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||busy)return;busy=true;try{
  if(b.classList.contains('wall')&&S.step!=='draw')return over('<div class="sheet"><h4>Used tiles</h4><p>Every tile has its own place here. Four small dots beside it show how many of that tile everyone can see. Four lit dots means it’s all gone, so don’t wait for it.</p><p>The wall is the face-down tiles nobody has yet. If it runs out, nobody wins.</p><button class="btn go" data-a="close">Back to the table</button></div>');
  if(b.dataset.tab){return help(b.dataset.tab,over,1)}
  if(b.dataset.a)return await DO[b.dataset.a]?.();
  if(b.dataset.op){if(S.step==='swap'&&b.dataset.op==='r')return await DO.swap();const o=S.opps.find(o=>o.side===b.dataset.op);return over(`<div class="sheet"><h4>${o.name} is showing</h4>${o.exp.length?`<div class="big">${o.exp[0].map(t=>tile(t,'l')).join('')}</div>`:'<p>Nothing yet. When a player calls a tile, the group stays here where everyone can see it.</p>'}<button class="btn go" data-a="close">Back to the table</button></div>`)}
  if(b.dataset.h!==undefined){S.warn='';const i=+b.dataset.h,t=S.hand[i];
   if(S.step==='pass'){ if(t==='J'){S.warn='Jokers can never be passed. Lucky you, it’s yours to keep.';return draw()}
    S.sel=S.sel.includes(i)?S.sel.filter(x=>x!==i):[...S.sel,i].slice(-3);draw()}
   else if(['drop','swap','drop2'].includes(S.step)){S.sel=S.sel[0]===i?[]:[i];draw()}}
 }finally{busy=false}});
 start();
}
const inkLine=f=>`<div class="ink sm">${f.groups.map(g=>`<span class="${g.slot||'n'}"><b>${g.label.repeat(g.n)}</b></span>`).join('')}</div>`;
const legend=(f,h)=>f.groups.map((g,i)=>`<span class="gr">${many(g.n,k=>tile(k<f.got[i]?g.t:k<f.got[i]+f.jk[i]?'J':g.t,'m',k<f.got[i]+f.jk[i]?'':'miss'))}</span>`).join('');
const missing=f=>{const m=f.groups.map((g,i)=>[g.n-f.got[i]-f.jk[i],g.t]).filter(x=>x[0]);return m.length?m.map(([n,t])=>`${['','one','two','three','four'][n]} ${nameOf(t)}${n>1?'s':''}`).join(', '):'nothing. You have it!'};
const aimSheet=hand=>{const h=CARD[0],f=best(hand,h);return `<div class="sheet"><h4>${h.name}, ${h.pts} points</h4><p>${h.say}</p>${inkLine(f)}<div class="pat">${legend(f)}</div><p>You still need ${missing(f)}.${f.jk.some(Boolean)?' Jokers fill in where they’re allowed.':''}</p><button class="btn go" data-a="close">Back to the table</button></div>`};
