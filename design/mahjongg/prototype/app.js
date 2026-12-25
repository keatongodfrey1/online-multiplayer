{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
$('#sym').innerHTML=symbols();
/* redraws keep the keyboard focus on the same control */
const keep=(root,fn)=>(...a)=>{const w=document.activeElement,k=root.contains(w)&&Object.entries(w.dataset||{}).map(([n,v])=>`[data-${n}="${v}"]`).join('');fn(...a);if(k!==false&&!w.isConnected)((k&&root.querySelector(k))||root.querySelector('button')||root).focus({preventScroll:true})};
let look='porch';
const setLook=id=>{look=id;$$('.tb').forEach(t=>t.dataset.look=id);const L=lookOf(id);
 $('#sc').innerHTML=scene(id,$('#words').checked);
 $('#lookinfo').innerHTML=`<div><h3>${L.name}</h3><p class="when">${L.when}</p><p class="lead">${L.feel}</p><p><b>Best thing:</b> ${L.plus}</p><p><b>Watch out for:</b> ${L.risk}</p></div><div><h4>What the painter would make</h4><ul>${L.make.map(x=>`<li>${x}</li>`).join('')}</ul></div>`;
 $$('#looks button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.l===id))};
$('#looks').innerHTML=LOOKS.map(l=>`<button data-l="${l.id}">${l.name}</button>`).join('');
$('#looks').onclick=e=>{const b=e.target.closest('button');if(b)setLook(b.dataset.l)};
$('#words').onchange=()=>setLook(look);

/* the guided hand */
Play($('#play'),(step,over,direct)=>over(helpSheet(direct?step:TABFOR[step]||'turn',1)));

/* first evening */
const ST=[['0:00','Two doors','“Teach me” or “I know how to play”. Each person picks on their own device.','F J b1'],
['0:30','See a win','A finished hand tips over. Fourteen tiles that match one pattern: that is the whole goal.','b4 b4 b4'],
['1:30','Meet the tiles','Sort a spilled handful into sticks, cracks and rings. The bird and the soap get their own moment.','b1 O d3'],
['4:00','Groups and jokers','Build a pair, a three and a four. Try to put a joker in a pair and see why it hops out.','d7 d7 J'],
['6:00','A little hand','A short real game: any four groups and a pair. No card, no Charleston. You win or come close.','c5 c5 c5'],
['11:00','Read one line','Take one line of the card apart, then build it twice in two different suits.','b3 b4 b5'],
['13:30','The first pass','Keep, Maybe, Go. Pass three tiles right, across and left.','c9 N R'],
['16:00','Your first real hand','A prepared deal, and the game says so. It has a Charleston, a call, a joker swap and mah jongg.','b5 b5 b5'],
['26:00','Look back','Three moments that mattered, each with what you knew at the time. Luck is kept apart from choice.','F F F'],
['28:00','The family table','No clocks, take-backs, a small card of 14 hands, and a coach set for each person.','N E W S'],
['Later','Your own League card','After a few wins, a lesson on what is new. Then a table where everyone brings their own card.','F G R']];
$('#road').innerHTML=ST.map(s=>`<li><time>${s[0]}</time><div class="rowt">${s[3].split(' ').map(t=>tile(t)).join('')}</div><h3>${s[1]}</h3><p>${s[2]}</p></li>`).join('');
const go=d=>$('#road').scrollBy({left:d*$('#road').clientWidth*.8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});$('#rp').onclick=()=>go(-1);$('#rn').onclick=()=>go(1);

/* reading one line */
const LINE=[['3',4,'a'],['4',4,'a'],['5',4,'a'],['F',2,'n']];let rs=0,su=0,ru=3;
const RT=[['One line is one whole hand','It always adds up to 14 tiles. Count them.'],['It is made of groups','Say them out loud: four, four, four, and two flowers.'],['Color means “same suit”, not which suit','Everything in one color must share a suit. Try all three. Two colors on a line mean two different suits, whichever you like. The underline changes with the color, in case colors look alike to you.'],['The numbers can slide','This line works with any three numbers in a row. The numbers keep their steps and move together.'],['Jokers fit groups of three or more','The two flowers must be real tiles. The other groups may use jokers.'],['The end of the line','The note in brackets says what you may change. X means you may call tiles. C means keep the hand hidden until you win. The last number is the points.']];
function read(){const s='bcd'[su];const g=LINE.map(([c,n,k])=>[c==='F'?'F':s+(+c-3+ru),n]);
 $('#line').innerHTML=`<div class="ink ${rs>0?'split':''} s${rs}">${LINE.map(([c,n,k],i)=>`<span class="${k} ${rs===4&&n<3?'nojo':''}"><b>${many(n,()=>c==='F'?'F':(+c-3+ru))}</b>${rs===4?`<small>${n<3?'real tiles only':'jokers fine'}</small>`:''}</span>`).join('')}${rs===5?'<em>(1 suit, any 3 in a row)</em><em>X 25</em>':''}</div><div class="pat">${g.map(([t,n])=>`<span class="gr">${many(n,k=>tile(rs===4&&n>2&&k===2?'J':t))}</span>`).join('')}</div>`;
 $('#rtext').innerHTML=`<h3>${RT[rs][0]}</h3><p>${RT[rs][1]}</p>`;$('#rextra').innerHTML=rs===2?['Bam','Crak','Dot'].map((x,i)=>`<button class="chip" data-su="${i}" aria-pressed="${i===su}">${x}</button>`).join(''):rs===3?[1,2,3,4,5,6,7].map(n=>`<button class="chip" data-ru="${n}" aria-pressed="${n===ru}">${n}, ${n+1}, ${n+2}</button>`).join(''):'';
 $('#rb').disabled=rs===0;$('#rf').textContent=rs===5?'Start over':'Next';$('#rd').innerHTML=RT.map((_,i)=>`<i class="${i===rs?'on':''}"></i>`).join('')}
$('#rf').onclick=()=>{rs=(rs+1)%6;read()};$('#rb').onclick=()=>{rs=Math.max(0,rs-1);read()};
$('#rextra').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.su)su=+b.dataset.su;if(b.dataset.ru)ru=+b.dataset.ru;read()};read=keep($('#rextra'),read);read();

/* the card finder */
const FULL=ALL.flatMap(t=>Array(t==='F'||t==='J'?8:4).fill(t));
const deal=()=>{const d=[...FULL];for(let i=d.length;i--;){const j=Math.random()*(i+1)|0;[d[i],d[j]]=[d[j],d[i]]}return sortHand(d.slice(0,13))};
const SETS={Flowers:'F F F J d1 d3 d3 d3 d5 c5 c5 b7 E',Dragons:'F F R R G O O J N N b6 c2 d8',Mixed:'F J d2 d2 d2 b4 b4 d6 b8 c1 c7 R W'};
let H=sortHand(SETS.Mixed.split(' ')),flt='all',more=false,pins=['leapfrog'],open='leapfrog';
function finder(){const R=rank(H).filter(r=>flt==='all'||(flt==='pins'?pins.includes(r.h.id):flt==='one'?r.h.suits===1:flt==='more'?r.h.suits>1:r.h.tags.includes(flt)));
 $('#fh').innerHTML=H.map(t=>tile(t)).join('');
 $('#fl').innerHTML=R.slice(0,more?99:5).map(({h,f})=>`<li class="${open===h.id?'open':''}"><button class="hd" data-o="${h.id}" aria-expanded="${open===h.id}"><b>${h.name}</b><span class="aw">${f.away} to go${h.g.every(g=>g.n<3)?', no jokers':h.hidden?', hidden':''}</span><span class="bar2"><i style="width:${(14-f.away)/14*100}%"></i></span></button><button class="pin" data-p="${h.id}" aria-pressed="${pins.includes(h.id)}" aria-label="Pin ${h.name}"><svg viewBox="0 0 24 24"><path d="M8 3h8l-1 7 4 4H5l4-4zM12 14v8"/></svg></button>${open===h.id?`<div class="det"><p>${h.say}</p>${inkLine(f)}<div class="pat">${legend(f)}</div><p><b>Still need:</b> ${missing(f)}.</p>${f.jk.some(Boolean)?'<p>Jokers you hold are filling in where they are allowed.</p>':''}<p class="pts">${h.pts} points. ${h.hidden?'Concealed: you may call only the last tile.':'You may call tiles for this hand.'}</p></div>`:''}</li>`).join('')+(R.length>5&&!more?`<li class="none"><button class="chip" id="all">Show all ${R.length}</button></li>`:'')||'<li class="none">No pinned hands yet. Tap a pin to aim for a hand.</li>';
 $$('#ff button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===flt))}
$('#ff').onclick=e=>{const b=e.target.closest('button');if(b){flt=b.dataset.f;finder()}};
$('#fs').onclick=e=>{const b=e.target.closest('button');if(!b)return;H=b.dataset.s==='deal'?deal():sortHand(SETS[b.dataset.s].split(' '));open=rank(H)[0].h.id;finder();fold()};
$('#fl').onclick=e=>{if(e.target.closest('#all')){more=true;return finder()}const p=e.target.closest('.pin'),o=e.target.closest('.hd');if(p){const id=p.dataset.p;pins=pins.includes(id)?pins.filter(x=>x!==id):[...pins,id].slice(-2);finder()}else if(o){open=open===o.dataset.o?'':o.dataset.o;finder()}};finder=keep($('#fl'),finder);finder();

/* the whole card, folded, with help that comes off layer by layer */
const LAY=[['tiles','Real tiles'],['names','Hand names'],['count','How many to go'],['und','Suit underlines']];let lay={tiles:1,names:1,count:1,und:1};
let fold=()=>{$('#lay').innerHTML=LAY.map(([k,n])=>`<button class="chip" data-k="${k}" aria-pressed="${!!lay[k]}">${n}</button>`).join('');
 $('#fold').className=lay.und?'und':'';$('#fold').innerHTML=PANELS.map(p=>`<div class="pan">${p.map(([n,ids])=>`<h4>${n}</h4>${ids.map(id=>{const h=CARD.find(h=>h.id===id),f=best(H,h);return `<div class="ln2">${lay.names||lay.count?`<p class="hn"><b>${lay.names?h.name:''}</b>${lay.count?`<span>${f.away} to go</span>`:''}</p>`:''}<div class="pl"><span class="ink">${variants(h)[0].map(g=>`<span class="${g.slot||'n'}"><b>${g.label.repeat(g.n)}</b></span>`).join('')}</span><span class="vx">${h.hidden?'C':'X'} ${h.pts}</span></div><p class="nt">(${NOTE[id]})</p>${lay.tiles?`<div class="pat">${legend(f)}</div>`:''}</div>`}).join('')}`).join('')}</div>`).join('');
 const n=Object.values(lay).filter(Boolean).length;$('#laysay').textContent=n===4?'All the help is on. Switch it off one piece at a time.':n?`${4-n} of 4 helpers off.`:'Just the plain lines. This is how you read a real card.'};
fold=keep($('#lay'),fold);$('#lay').onclick=e=>{const b=e.target.closest('button');if(b){lay[b.dataset.k]^=1;fold()}};fold();

/* quick help */
const hs=keep($('#hs'),t=>{$('#hs').innerHTML=helpSheet(t);$$('#hm button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===t))});
$('#hm').innerHTML=[['charleston','We’re passing tiles'],['calling','Someone put a tile down'],['turn','It’s my turn'],['jokers','A joker is showing'],['points','Somebody won']].map(x=>`<button class="chip" data-tab="${x[0]}">${x[1]}</button>`).join('');
$('#help').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)hs(b.dataset.tab)});hs('calling');

/* may I call this? */
const Q=[['b6 b6 c2 c3','b6',1,'You hold two 6 Bams, so this makes three.'],['R c4 F d9','R',0,'You would only have two. A pair can be called only when it wins the game.'],['d8 J J N','d8',1,'One real 8 Dot, two jokers and the tile put down: that is a group of four.'],['b2 b2 b2 J','J',0,'A joker that was put down can never be called, not even to win.'],['N E W d4','S',0,'North, East, West and South are four singles. You can call one of them only to win.'],['c7 J F F','c7',1,'7 Crak, joker, 7 Crak. Three is enough, and jokers may help.']];
let q=0,sc=0,dn=0;
function drill(){const [h,l,y,w]=Q[q];$('#dr').innerHTML=`<p class="qn">Question ${q+1} of ${Q.length}</p><div class="dq"><div><small>Someone puts down</small>${tile(l,'l')}</div><div><small>The only tiles you have that could help</small><span class="gr">${h.split(' ').map(t=>tile(t,'l')).join('')}</span></div></div><p class="ask">You are not about to win. May you call it?</p>${dn?`<p class="ans"><b>${dn===1?'Right.':'Not this time.'}</b> ${w}</p><button class="btn go" id="nx">${q===Q.length-1?`${sc} of ${Q.length}. Play again`:'Next one'}</button>`:'<div class="yn"><button class="btn go" data-y="1">Yes, call</button><button class="btn go" data-y="0">No, let it go</button></div>'}`}
$('#dr').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='nx'){if(++q===Q.length){q=0;sc=0}dn=0}else{const ok=+b.dataset.y===Q[q][2];sc+=ok;dn=ok?1:2}drill()};drill=keep($('#dr'),drill);drill();

/* screens */
const SZ=[['iPhone SE',375,667],['iPhone 14',390,664],['iPhone SE, sideways',667,375],['iPhone 14, sideways',844,390],['iPad mini',768,1024],['iPad, sideways',1180,820]];let sz=1,vis='none',real=false;
$('#fr').innerHTML=`<div class="tb" data-look="porch"></div>`;
function frame(){const [n,w,h]=SZ[sz],t=$('#fr .tb'),av=$('#fw').clientWidth,k=real?1:Math.min(1,av/w,820/h);const s=stress();s.labels=$('#lw').checked;if(!$('#lc').checked)s.coach='';
 t.innerHTML=table(s);t.style.cssText=`width:${w}px;height:${h}px;transform:scale(${k});transform-origin:0 0`;$('#fr').style.cssText=`width:${w*k}px;height:${h*k}px;filter:${vis==='none'?'none':`url(#${vis})`}`;
 $('#fw').classList.toggle('real',real);
 const r=[...t.querySelectorAll('.rt')].map(b=>b.getBoundingClientRect().width/k);$('#fi').textContent=`${n}, ${w} by ${h}. Your tiles are ${Math.floor(Math.min(...r))} px wide${k<1?`. Shown at ${Math.round(k*100)}%`:', shown at real size'}.`;
 $$('#fz button').forEach((b,i)=>b.setAttribute('aria-pressed',i===sz));$$('#fv button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===vis))}
$('#fz').innerHTML=SZ.map(([n,w,h],i)=>`<button class="chip" data-i="${i}">${w} x ${h}</button>`).join('');
$('#fz').onclick=e=>{const b=e.target.closest('button');if(b){sz=+b.dataset.i;frame()}};$('#fv').onclick=e=>{const b=e.target.closest('button');if(b){vis=b.dataset.v;frame()}};
$('#lw').onchange=$('#lc').onchange=frame;$('#lr').onchange=e=>{real=e.target.checked;frame()};
const fo=new ResizeObserver(frame);fo.observe($('#fw'));

/* prompts */
$('#pr').innerHTML=PROMPTS.map((p,i)=>`<details><summary>${p.name}: 4 pictures</summary><p>Attach <b>mahjongg_layout_guide.png</b>. Use a new image chat.</p><button class="btn go" data-c="${i}">Copy prompt</button><pre>${p.text}</pre></details>`).join('')+`<details><summary>The zip request, sent on its own afterwards</summary><button class="btn go" data-c="z">Copy prompt</button><pre>${ZIP}</pre></details>`;
$('#pr').onclick=async e=>{const b=e.target.closest('[data-c]');if(!b)return;try{await navigator.clipboard.writeText(b.dataset.c==='z'?ZIP:PROMPTS[b.dataset.c].text);b.textContent='Copied'}catch{b.textContent='Select the text to copy'}};

/* choices */
const CH=[['look','Which looks should we test with real art?',['Lakeside Porch and Candy Shop Plastics','Those two plus Rooftop Radio','Others (write them below)'],'The porch gives the game a place, people and a sky that keeps time. The plastic tiles could sit on its table. Testing both shows whether they belong together.'],
['floor','How should used tiles be shown?',['Sorted, with counts','A loose pile, like a real table','Sorted on phones, choice on iPad'],'Sorted keeps every tile readable on a phone and shows at a glance what is gone.'],
['people','Who plays when seats are empty?',['Characters with names and habits','Plain computer players'],'Three neighbors whose habits match how they play make a wait more fun. One of them is the gentle first opponent.'],
['name','What is the game called?',['Mah Jongg, with its own logo','A made-up name, like the other games'],'Friends will look for the real name, and it teaches them the name of what they learned.'],
['win','With League cards, what if the table can’t agree about a win?',['Everyone accepts it, or the winner takes it back','Most players decide','The host decides'],'That is how a real table works. Nobody is overruled by a vote, and the game goes on if the win is taken back.']];
$('#ch').innerHTML=CH.map(c=>`<fieldset><legend>${c[1]}</legend>${c[2].map((o,i)=>`<label><input type="radio" id="${c[0]}${i}" name="${c[0]}" value="${o}" ${i===0?'checked':''}><span>${o}${i===0?' <em>my pick</em>':''}</span></label>`).join('')}<p>${c[3]}</p></fieldset>`).join('');
$('#zoom').onclick=()=>{const on=$('#help figure').classList.toggle('big3');$('#zoom').textContent=on?'Smaller':'Read it here'};
$('#cp').onclick=async()=>{const t=CH.map(c=>`${c[1]} ${$(`input[name=${c[0]}]:checked`).value}`).join('\n')+($('#more').value?'\nAlso: '+$('#more').value:'');$('#co').textContent=t;$('#co').hidden=false;try{await navigator.clipboard.writeText(t);$('#cp').textContent='Copied. Paste it in our chat'}catch{$('#cp').textContent='Copy the text below'}};
setLook('porch');
document.fonts?.ready.then(frame);
}
