/* A table where people use their own League cards. The game never knows those hands: the winner
   sorts and names the points, the others check. The hand shown here is one of ours. */
{
const box=document.getElementById('real'),W=['b5','b5','b5','c5','c5','c5','G','G','G','J','R','R','R','R'];
let cut,pts,st,yes,timers=[];
const reset=()=>{timers.forEach(clearTimeout);timers=[];cut=new Set();pts=25;st='sort';yes=[0,0,0]};
const groups=()=>{const g=[[]];W.forEach((t,i)=>{g.at(-1).push(t);if(cut.has(i))g.push([])});return g};
const issue=g=>{ // all the game can know without the card
 if(g.some(x=>x.includes('J')&&x.length<3))return 'A joker can’t be in a pair or stand alone.';
 if(g.some(x=>new Set(x.filter(t=>t!=='J')).size>1))return 'Tap between tiles to split them into groups, like on your card.';return ''};
function draw(){const g=groups(),bad=issue(g);
 const row=st==='sort'?`<div class="sortrow">${W.map((t,i)=>tile(t)+(i<13?`<button class="cut ${cut.has(i)?'on':''}" data-cut="${i}" aria-pressed="${cut.has(i)}" aria-label="Split after tile ${i+1}, ${nameOf(t)}"></button>`:'')).join('')}</div>`:`<div class="laid">${g.map((x,i)=>`<span class="gr" style="--i:${i}">${x.map(t=>tile(t)).join('')}</span>`).join('')}</div>`;
 const who=['Mae','Otis','Junie'].map((n,i)=>`<li class="${yes[i]===1?'ok':yes[i]===2?'ask':''}"><b>${n}</b><span>${['checking the card…','“That’s on my card.”','“Can we look at the 5s?”'][yes[i]]}</span></li>`).join('');
 box.innerHTML=`<h3>${{sort:'You won. Show them how',check:'Everyone checks their own card',done:'It counts!'}[st]}</h3>${row}`+(st==='sort'?`<p aria-live="polite">${bad||'That looks like a finished hand. What is it worth on your card?'}</p><div class="worth"><button class="btn" data-w="-5" aria-label="5 fewer points">−</button><b>${pts}</b><button class="btn" data-w="5" aria-label="5 more points">+</button><button class="btn go" data-show ${bad?'disabled':''}>Lay it down</button></div>`:`<ul class="who3" aria-live="polite">${who}</ul>`+(st==='check'&&yes[2]===2?'<p>A question isn’t a fight. Talk it over, sort the tiles again, or take the win back.</p><div class="worth"><button class="btn go" data-talk>We talked, Junie agrees</button><button class="btn" data-back>Sort again</button></div>':st==='done'?`<p>Otis put down the winning tile and pays ${pts*2}. Mae and Junie pay ${pts} each. The game does the sums.</p><div class="worth"><button class="btn" data-again>Try again</button></div>`:''))}
box.onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.cut){const i=+d.cut;cut.has(i)?cut.delete(i):cut.add(i);draw();box.querySelector(`[data-cut="${i}"]`).focus()}
 else if(d.w){pts=Math.max(5,Math.min(100,pts+ +d.w));draw();box.querySelector(`[data-w="${d.w}"]`).focus()}
 else if('show' in d){st='check';draw();[1,1,2].forEach((v,i)=>timers.push(setTimeout(()=>{yes[i]=v;draw()},900*(i+1))))}
 else if('talk' in d){yes[2]=1;st='done';draw()}
 else if('back' in d){st='sort';yes=[0,0,0];draw()}else{reset();draw()}};
reset();draw();
}
