{
const $=s=>document.querySelector(s),stage=$('#stage'),room=$('#room'),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const ORDER=[...'bcd'].flatMap(s=>[1,2,3,4,5,6,7,8,9].map(n=>s+n)).concat([...'NEWSGROFJ']);
const say=t=>MJ.tileName(T(t)),Say=t=>say(t)[0].toUpperCase()+say(t).slice(1);
const tile=(t,o={})=>{const i=ORDER.indexOf(t);return t==='?'?`<span class="t back" ${o.at||''}><i></i></span>`:`<span class="t ${o.k||'m'} ${o.lie?'lie':''} ${o.c||''}" ${o.at||''} role="img" aria-label="${say(t)}"><i></i><b style="background-position:${i%9*12.5}% ${Math.floor(i/9)*100/3}%"></b>${o.rib?`<span class="rib">${o.rib}</span>`:''}</span>`};
/* one layout per kind of screen. Everything is [x, y, w, h] in the frame. */
function plan(W,H){const shape=W>H?(H<560?'low':'wide'):(W>600?'ipad':'tall');const P={shape,W,H};
 const RH=w=>Math.max(15,Math.min(24,w*.34))*.92;
 if(shape==='tall'){const k=W/390,m=8,low=Math.max(0,650-H),w=Math.min(56*k,(W-26-18)/7,Math.max(44,(H-470)/3.05)),rk=(w*1.25+RH(w))*2+9,y=H-rk-7,spare=Math.max(0,H-664),far=Math.max(64,112*k-8+Math.min(8,spare*.2)-low*.8),mw=Math.min(24.5*k,(W-100)/14.3),a=far-mw*1.25+9,st=mw*1.25+12.5+Math.min(9,spare*.05),f0=a+st*3-1,ac=y-53,nh=low?50:58,mh=mw*1.34,fh=Math.max(116,Math.min(200,ac-nh-mh-20-f0)),left=(ac-nh-mh-fh-f0)/3;
  return {...P,bg:'tall',shift:far-112*k,far,w,rows:2,rack:[0,y,W,rk],mw,seats:{2:[W/2,a,'c'],3:[m,a+st,'l'],1:[W-m,a+st*2,'r']},floor:[m,f0,W-m*2,fh],fw:Math.min(24,fh/4/1.42),mine:[m+4,f0+fh+left],note:[m+6,ac-nh-7,W-m*2-12,nh],acts:[m+5,ac,W-m*2-10,44],live:[W/2,f0+fh/2,64],helps:[[10,9],[W-50,9]]}}
 if(shape==='low'){const w=Math.min(60,(W-(W<720?14+19.5:56+26))/(W<720?14.36:14)),rk=w*1.25+RH(w),y=H-rk-9,mw=Math.min(23.5,(W*.49-94)/14.3),st=mw*1.25+11,far=Math.min(66,74*W/844),a=far-mw*1.25+8,half=W*.49,nh=48,ny=y-nh-9;
  return {...P,bg:'low',shift:far-74*W/844,far,w,rows:1,rack:[0,y,W,rk+9],mw,seats:{2:[12,a,'l'],3:[12,a+st,'l'],1:[12,a+st*2,'l']},floor:[half+8,far+6,W-half-18,ny-far-14],fw:Math.min(23,(ny-far-14)/4/1.42),mine:[16,a+st*3+4],note:[17,ny,W*.5,nh],acts:[W*.5+34,ny+2,W*.5-50,44],live:[half+(W-half)/2,far+(ny-far)/2,58],helps:[[W-98,9],[W-48,9]]}}
 if(shape==='ipad'){const w=Math.min(60,(W-70-40)/14),rk=w*1.25+RH(w),y=H-rk-20,mw=40,far=190*W/768,st=mw*1.25+22,a=far-mw*1.25+12,f0=a+st*3+30,nh=70,ny=y-66-nh,my=ny-64,fh=Math.max(150,my-f0-40);
  return {...P,bg:'ipad',shift:0,far,w,rows:1,rack:[0,y,W,rk+10],mw,seats:{2:[W/2,a,'c'],3:[22,a+st,'l'],1:[W-22,a+st*2,'r']},floor:[96,f0,W-192,fh],fw:Math.min(40,fh/4/1.4),mine:[40,my],note:[W/2-290,ny,580,nh],acts:[34,y-60,W-68,44],live:[W/2,f0+fh/2,88],helps:[[18,16],[W-58,16]],
   walls:{2:[W/2,f0-24,W*.60,14],0:[W/2,f0+fh+8,W*.68,17],3:[[84,f0-8],[44,f0+fh+22],20,27],1:[[W-84,f0-8],[W-44,f0+fh+22],20,27]}}}
 const w=Math.min(68,(W-120-40)/14,(H-330)/5),rk=w*1.25+RH(w),y=H-rk-14,mw=Math.min(36,W*.031),far=Math.max(96,Math.min(H*.267,H-(rk+14)-392)),row=y-60,nh=66,ny=row-46-nh,f0=far+44,fh=ny-f0-10,sw=Math.min(30,W*.026);
 const bgH=Math.max((y+24-far)/.478,(H-far)/.612,W/1.777);
 return {...P,bg:'wide',bgH,far,w,rows:1,rack:[0,y,W,rk+10],mw,sw,row,seats:{2:[W/2,far-mw*1.25+12,'c'],3:[26,far+18,'side'],1:[W-26,far+18,'side r']},floor:[W*.27,f0,W*.46,fh],fw:Math.min(40,fh/4/1.4),mine:[44,row-6],mineW:Math.min(42,(W-500)/15),note:[W/2-Math.min(500,W*.43)/2,ny,Math.min(500,W*.43),nh],acts:[W-480,row,440,44],live:[W/2,f0+fh/2,Math.min(92,fh*.58)],helps:[[20,18],[W-60,18]],
  walls:{2:[W/2,far+20,W*.40,13],0:[W/2,ny+nh+10,W*.44,18],3:[[W*.248,far+34],[W*.155,ny+12],17,34],1:[[W*.752,far+34],[W*.845,ny+12],17,34]}}}
let s,P,mode='play',sel=[],drawn=null,racked=true,busy=false,note={},coach='on',floor='sorted',words=true,step=0,quiet=false,size='fit',fresh=[];
const rackTiles=()=>s.seats[0].rack.map(C);
const rorder=t=>t==='F'?-2:t==='J'?-1:ORDER.indexOf(t);
const shown=()=>{const r=rackTiles();if(drawn){r.splice(r.lastIndexOf(drawn),1)}return r.sort((a,b)=>rorder(a)-rorder(b))};
const seen=()=>{const c={};s.discards.filter(d=>d.calledBy<0).forEach(d=>c[C(d.tile)]=(c[C(d.tile)]||0)+1);s.seats.forEach(p=>p.exposures.forEach(e=>e.tiles.forEach(t=>c[C(t)]=(c[C(t)]||0)+1)));return c};
const box=(r,x='')=>`style="left:${r[0]}px;top:${r[1]}px;${r[2]?`width:${r[2]}px;`:''}${r[3]?`height:${r[3]}px;`:''}${x}"`;
const RACKORDER=n=>[...Array(n).keys()];
function seat(i){const p=s.seats[i],[x,y,al]=P.seats[i],on=s.phase==='TURN'?s.turn.seat===i:s.phase==='CALL'&&s.window.from===i;
 const side=al.startsWith('side'),ex=p.exposures.map(e=>e.tiles.map(C));const up=ex.map(g=>g.map(t=>tile(t)).join('')).join('<span class="gap"></span>');
 const back=Array(p.rack.length).fill(tile('?')).join('');const name=`<span class="nm ${on?'on':''}">${p.name}<small>${WHERE[i]}</small></span>`;
 if(side){const r=al.endsWith('r'),n=p.rack.length,bw=22,X=P.W*.215,exH=(P.sw*1.34+9)*2+42,SH=P.row-12-y-exH;
  return `<button class="seat" data-seat="${i}" aria-label="${p.name}, ${WHERE[i]}. ${ex.length?'Showing '+ex.map(g=>g.map(say).join(', ')).join('; '):'Nothing showing'}" style="${r?'right':'left'}:26px;top:${y}px;width:${X}px;height:${P.row-12-y}px;display:block">
  <span class="shelf slant" data-r="${r?1:0}" data-n="${n}" data-h="${SH}" style="--w:${bw}px;--g:.5px;--h:11px;position:absolute;left:0;top:0;width:${n*(bw+.5)+9}px;transform-origin:0 0">${back}</span>
  <span class="under" style="${r?'right':'left'}:0;top:${SH+4}px;align-items:${r?'flex-end':'flex-start'}">${name}<span class="exs" style="--w:${P.sw}px;justify-content:${r?'flex-end':'flex-start'}">${ex.map(g=>`<span class="grp">${g.map(t=>tile(t,{lie:1})).join('')}</span>`).join('')}</span></span></button>`}
 const pos=al==='c'?`left:${x}px;transform:translateX(-50%)`:al==='r'?`right:${P.W-x}px;flex-direction:row-reverse`:`left:${x}px`;
 return `<button class="seat" data-seat="${i}" aria-label="${p.name}, ${WHERE[i]}. ${ex.length?'Showing '+ex.map(g=>g.map(say).join(', ')).join('; '):'Nothing showing'}" style="top:${y}px;${pos}">${name}<span class="shelf" style="--w:${P.mw}px;--g:.6px">${up}${up&&back?'<span class="gap"></span>':''}${back}</span></button>`}
function floorHTML(){const c=seen(),f=P.floor;const live=s.phase==='CALL'?C(s.window.tile):null;if(live)c[live]--;
 const wall=`<button class="wall ${mode==='draw'?'go':''}" data-a="draw" aria-label="${s.wall.length} tiles in the wall">${P.walls?'':`<span class="stack" style="--w:21px">${[0,1,2].map(i=>tile('?',{at:`style="left:${i*12}px;top:${i%2}px"`})).join('')}</span>`}<span>${mode==='draw'?'Tap the wall':`${s.wall.length} in the wall`}</span></button>`;
 if(floor==='loose'&&(P.shape==='wide'||P.shape==='ipad')){const d=s.discards.filter((d,i)=>d.calledBy<0&&!(live&&i===s.discards.length-1)),w=Math.min(P.shape==='wide'?37:40,f[3]/4.6),X=P.shape==='wide'?P.W*.47:f[2],cols=Math.floor((X-20)/(w*1.26)),rowsN=Math.max(4,Math.ceil(d.length/cols)),sp=Math.min(w*1.42,(f[3]-w*1.3)/(rowsN-1));let r=5;const rnd=()=>(r=r*16807%2147483647)/2147483647;const slots=[...Array(cols*rowsN).keys()].map(i=>[i,Math.hypot((i%cols)-cols/2+.5,(Math.floor(i/cols)-rowsN/2+.5)*1.8)+rnd()*2.4]).sort((a,b)=>a[1]-b[1]);
  return `<div class="loose" style="left:${P.W/2-X/2}px;top:${f[1]}px;width:${X}px;height:${f[3]}px;--w:${w}px">${d.map((x,i)=>{const n=slots[i][0];return tile(C(x.tile),{k:'p',lie:1,at:`data-used="${C(x.tile)}" style="left:${10+(n%cols)*w*1.26+rnd()*7}px;top:${Math.floor(n/cols)*sp+rnd()*7}px;transform:rotate(${rnd()*30-15}deg)"`})}).join('')}</div><div class="floor" style="left:${P.shape==='wide'?P.W*.6:P.W-146}px;top:${P.shape==='wide'?P.row+2:P.mine[1]+4}px;width:140px;height:40px;grid-template-columns:repeat(4,1fr)">${wall}</div>`}
 const rows=['b','c','d'].flatMap((x,i)=>[1,2,3,4,5,6,7,8,9].map(n=>x+n).concat('GRO'[i])).concat([...'NEWSFJ']);
 return `<div class="floor" ${box(f,`--w:${P.fw}px;grid-auto-rows:${f[3]/4}px`)}>${rows.map(t=>{const n=c[t]||0;return `<span class="ce" data-cell="${t}" role="img" aria-label="${say(t)}, ${n} used">${n?tile(t,{lie:1})+`<s>${'<i></i>'.repeat(n)}</s>`:`<u>${t[1]||(t==='O'?'0':t)}</u>`}</span>`}).join('')}${wall}</div>`}
/* Four walls of 19 stacks, two high. East's dice say where the wall is broken; tiles come off clockwise from there. */
function wallsHTML(){if(!P.walls||mode==='over')return '';const left=s.wall.length,taken=152-left,sum=s.dice[0]+s.dice[1],h=Array(76).fill(2);for(let k=0;k<taken;k++)h[(sum+(k>>1))%76]--;next=(sum+(taken>>1))%76;
 const at={},put=[];for(let k=0;k<76;k++){const seat=(s.east-Math.floor(k/19)+4)%4,pos=k%19;at[seat]??=[];at[seat][pos]={h:h[k],next:k===next}}
 const poly=(p,f,x='')=>`<path d="M${p.map(q=>q.map(n=>n.toFixed(1)).join(' ')).join('L')}Z" fill="${f}" ${x}/>`,I=['#fbf3e3','#e9dcc3'],K='#cf6a58',TOP='url(#wt)';
 /* across and near you: seen from the front. pos 0 is that player's right hand */
 const flat=seat=>{const [cx,y,wd,sc]=P.walls[seat],u=wd/19,x0=cx-wd/2;let o='';at[seat].forEach((c,pos)=>{if(!c.h)return;const i=seat===0?18-pos:pos,x=x0+i*u,H=c.h*sc*.62,b=y+sc*1.75,t=b-H,d=sc*.52;o+=`<g ${c.next?'class="nx"':''}>`+poly([[x+2,b-2],[x+u+4,b-2],[x+u+7,b+4],[x+5,b+4]],'#5b3a2030')+poly([[x+.6,t],[x+u-.6,t],[x+u-1.200,t-d],[x+1.200,t-d]],TOP,'stroke="#b35444" stroke-width=".5"');for(let l=0;l<c.h;l++){const y1=t+l*sc*.62;o+=poly([[x+.6,y1],[x+u-.6,y1],[x+u-.6,y1+sc*.17],[x+.6,y1+sc*.17]],K)+poly([[x+.6,y1+sc*.17],[x+u-.6,y1+sc*.17],[x+u-.6,y1+sc*.62],[x+.6,y1+sc*.62]],l?I[1]:I[0],'stroke="#c9b58f" stroke-width=".5"')}o+='</g>';if(c.next)put.push([x+u/2,t-d])});return o};
 /* left and right: they run away from you */
 const run=seat=>{const [[fx,fy],[nx,ny],wf,wn]=P.walls[seat],L=seat===3?1:-1,q=wn/wf,g=v=>v/(v+(1-v)*q),pt=v=>{const t=g(v),z=wf+(wn-wf)*t;return [fx+(nx-fx)*t,fy+(ny-fy)*t,z]};let o='';
  for(let i=0;i<19;i++){const pos=seat===3?18-i:i;/* far to near */const c=at[seat][pos];if(!c.h)continue;const A=pt(i/19),B=pt((i+1)/19),H=z=>c.h*z*.36,e=1;const tA=A[1]-H(A[2]),tB=B[1]-H(B[2])-e;const a0=A[0],a1=A[0]+L*A[2],b0=B[0],b1=B[0]+L*B[2];
   o+=`<g ${c.next?'class="nx"':''}>`+poly([[a1,A[1]],[b1,B[1]],[b1+L*B[2]*.28,B[1]+2],[a1+L*A[2]*.28,A[1]+2]],'#5b3a2030');
   for(let l=0;l<c.h;l++){const p=z=>z*.36,y=(P0,l,k)=>P0[1]-H(P0[2])+l*p(P0[2])+k*p(P0[2]);o+=poly([[a1,y(A,l,0)],[b1,y(B,l,0)],[b1,y(B,l,.3)],[a1,y(A,l,.3)]],K)+poly([[a1,y(A,l,.3)],[b1,y(B,l,.3)],[b1,y(B,l,1)],[a1,y(A,l,1)]],I[1],'stroke="#c9b58f" stroke-width=".4"');
    o+=poly([[b0,y(B,l,0)],[b1,y(B,l,0)],[b1,y(B,l,.3)],[b0,y(B,l,.3)]],K)+poly([[b0,y(B,l,.3)],[b1,y(B,l,.3)],[b1,y(B,l,1)],[b0,y(B,l,1)]],I[0],'stroke="#c9b58f" stroke-width=".4"')}
   o+=poly([[a0,tA],[a1,tA],[b1,tB],[b0,tB]],TOP,'stroke="#b35444" stroke-width=".6"')+'</g>';if(c.next)put.push([(b0+b1)/2,(tA+tB)/2])}return o};
 nextAt=put[0]||null;const o=flat(2)+run(3)+run(1)+flat(0);
 return `<svg class="walls ${mode==='draw'?'go':''}" width="${P.W}" height="${P.H}" viewBox="0 0 ${P.W} ${P.H}" aria-hidden="true"><defs><linearGradient id="wt" x2="0" y2="1"><stop stop-color="#ee9a88"/><stop offset="1" stop-color="#dd7a68"/></linearGradient></defs>${o}${mode==='draw'&&nextAt?`<circle data-a="draw" cx="${nextAt[0]}" cy="${nextAt[1]+8}" r="34" fill="#fff" fill-opacity="0"/>`:''}</svg>`}
let next=0,nextAt=null,tip='',tipFor=0;
function advice(){ // the helper's own words, from what you can see
 const v=MJ.viewOf(s,0);return MJ.suggest(v)}
function noteHTML(){if(coach!=='off'&&tip&&!note.ask)return `<p>${tip}</p>`;if(coach==='off'||!note.ask)return '';const t=note.stage===2?note.why:note.stage===1?note.show:note.ask;return `<p>${t}</p><div class="ln">${note.stage===0&&note.show?'<button data-a="show">Show me</button>':''}${note.stage!==2&&note.why?'<button data-a="why">Why?</button>':''}</div>`}
function draw(){const r=stage.getBoundingClientRect();P=plan(stage.clientWidth,stage.clientHeight);stage.classList.toggle('big',!!P.walls);stage.classList.toggle('tight',P.shape==='low'||P.shape==='tall'&&P.H<720);
 const hand=shown(),v=hand.map((t,i)=>{const rib=note.stage===1&&coach==='on'?(!sel.includes(i)&&['pass','discard'].includes(mode)&&note.go?.includes(t)?'spare':''):'';return `<button data-i="${i}" class="${sel.includes(i)?'up':''}" aria-pressed="${sel.includes(i)}" aria-label="${say(t)}">${tile(t,{k:words?'l':'p',rib})}</button>`});
 const cut=P.rows===2?Math.ceil(Math.max(13,hand.length)/2):99,g=P.W<720&&P.shape==='low'?1.5:3;
 const shelf=a=>`<div class="shelf" style="--w:${P.w}px;--g:${g}px;width:${(P.rows===2?7:Math.max(13,hand.length))*(P.w+g)+P.w*.36}px;justify-content:${P.rows===2?'flex-start':'center'}">${a.join('')}</div>`;
 const A={pass:[['pass',`Pass ${sel.length} of 3`,sel.length===3?'main':'']],got:[['next','Go on to the game','main']],draw:[],drawn:[['rack','Rack it','main']],discard:[['put','Put it down',sel.length?'main':'']],call:[['skip','Let it go',''],['wait','Wait','wait'],['call','Call it','']],mj:[['skip','Let it go',''],['wait','Wait','wait'],['mj','Mah jongg','']],full:[['none','Let it go',''],['none','Call it','']]}[mode]||[];
 const hint={pass:'Choose three for Mae',got:'From Junie',draw:'Your turn',drawn:'',discard:'Your turn',call:'',mj:''}[mode]||'';
 const mine=s.seats[0].exposures.map(e=>`<span class="grp">${e.tiles.map(t=>tile(C(t),{lie:1})).join('')}</span>`).join('');
 const live=s.phase==='CALL'&&!quiet?tile(C(s.window.tile),{k:words?'l':'p',lie:1}):'';
 const sheetOpen=stage.querySelector('.sheet');
 stage.innerHTML=`<div class="bg" style="${P.bg==='wide'?`background-image:url(art/terrace_wide.webp);background-size:auto ${P.bgH}px;background-position:50% ${P.far-P.bgH*.3876}px`:`background-image:url(art/terrace_${P.bg}.webp);background-size:100% auto;background-position:0 ${P.shift}px`};background-color:#efe6d7;background-repeat:no-repeat"></div>${mode==='over'?`<div class="dusk ${fresh===true?'':'set'}"></div>`:''}<img class="frond" src="art/fronds.webp" alt="">
 ${P.helps.map((h,i)=>`<button class="round" data-a="${i?'hand':'help'}" aria-label="${i?'The hand you are making':'Quick help'}" ${box(h)}><svg viewBox="0 0 24 24">${i?'<path d="M5 4h9l5 5v11H5zM14 4v5h5M8 13h8M8 16.500h6"/>':'<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.200.7-1.700 1.300-1.700 2.900M12 18.600v.2"/>'}</svg></button>`).join('')}
 ${wallsHTML()}${[2,3,1].map(seat).join('')}${mode==='over'?'':floorHTML()}
 <div class="mine" ${box(P.mine,`--w:${P.mineW||P.mw}px`)}>${mine}</div><div class="note ${noteHTML()?'':'off'}" ${box(P.note)}>${noteHTML()}</div>
 <div class="acts" ${box(P.acts)}><span class="hint">${hint}</span>${A.map(a=>`<button class="btn ${a[2]}" data-a="${a[0]}">${a[1]}</button>`).join('')}</div>
 <div class="rack" ${box(P.rack,`row-gap:${P.rows===2?9:0}px;align-content:start`)}>${shelf(v.slice(0,cut))}${P.rows===2?shelf(v.slice(cut)):''}</div>
 ${live?`<div class="live" style="left:${P.live[0]-P.live[2]/2}px;top:${P.live[1]-P.live[2]*.7}px;--w:${P.live[2]}px">${live}</div>`:''}${drawn?`<div class="drawn" style="left:${P.acts[0]+6}px;top:${P.acts[1]+44-P.w*1.12*1.25-4}px;--w:${P.w*1.12}px"><button data-a="rack" aria-label="Rack the ${say(drawn)}">${tile(drawn,{k:words?'l':'p',lie:1})}</button></div>`:''}<div class="fx"></div>`;
 if(mode==='over'){stage.querySelectorAll('.floor,.loose,.mine,.note,.acts,.rack,.live,.drawn').forEach(e=>e.remove());if(P.shape==='low')stage.querySelectorAll('.seat').forEach(e=>e.remove());stage.querySelector('.fx').insertAdjacentHTML('beforebegin',winHTML());fresh=[]}
 if(sheetOpen)stage.append(sheetOpen);
 slant()}
/* the side racks run away from you, as in the painting */
function slant(){stage.querySelectorAll('.slant').forEach(e=>{const w=e.offsetWidth,h=e.offsetHeight,r=e.dataset.r==='1',W=P.W*.215,H=+e.dataset.h,f=e.dataset.n/13,m=Math.max(.75,Math.min(1,H/215));const near=h*2*m,far=h*1.02*m,X=W*.70,y0=H-near-9*m,y1=0;
 /* fewer tiles make a shorter rack, from the near end */
 const xe=14+(X-14)*f,ye=y0+(y1-y0)*f,he=near+(far-near)*f;let q=[[14,y0],[xe,ye],[xe,ye+he],[14,y0+near]];if(r)q=[[W-xe,ye],[W-14,y0],[W-14,y0+near],[W-xe,ye+he]];
 e.style.transform=`matrix3d(${homog([[0,0],[w,0],[w,h],[0,h]],q)})`})}
function homog(p,q){const M=[];p.forEach(([a,c],i)=>{const [d,e]=q[i];M.push([a,c,1,0,0,0,-d*a,-d*c,d],[0,0,0,a,c,1,-e*a,-e*c,e])});for(let i=0;i<8;i++){let k=i;for(let j=i;j<8;j++)if(Math.abs(M[j][i])>Math.abs(M[k][i]))k=j;[M[i],M[k]]=[M[k],M[i]];for(let j=0;j<8;j++)if(j!==i){const f=M[j][i]/M[i][i];for(let l=i;l<9;l++)M[j][l]-=f*M[i][l]}}const h=M.map((r,i)=>r[8]/r[i]);return [h[0],h[3],0,h[6],h[1],h[4],0,h[7],0,0,1,0,h[2],h[5],0,1].map(x=>+x.toFixed(7))}
/* ---- movement: tiles settle, they never bounce ---- */
const rel=e=>{if(!e)return null;const a=e.getBoundingClientRect(),b=stage.getBoundingClientRect(),k=stage.offsetWidth/b.width;return {x:(a.left-b.left)*k,y:(a.top-b.top)*k,w:a.width*k}};
const spot=(x,y,w)=>({x,y,w});const EASE='cubic-bezier(.33,.02,.18,1)';
/* Every movement and pause belongs to one step (epoch). When a new step begins, the old one is
   told to stop: its awaits end at once by throwing STOP, so nothing can hang or change the new table. */
const STOP=Symbol('stop'),moving=new Set();let epoch=0,rush=false;
function hold(ms,start,finish){const mine=epoch;return new Promise((ok,no)=>{let timer;const end=()=>{if(!moving.delete(end))return;clearTimeout(timer);finish?.();mine===epoch?ok():no(STOP)};moving.add(end);start?.(end);timer=setTimeout(end,ms)})}
const hurry=()=>[...moving].forEach(end=>end());
const pace=()=>window.FAST?.02:rush?0:1;
function fly(html,w,frames,ms,delay=0){const fx=stage.querySelector('.fx');if(!fx)return hold(0);const d=document.createElement('div');d.innerHTML=html;const e=d.firstChild;e.style.setProperty('--w',w+'px');fx.append(e);const k=calm?0:pace();const T0=Math.max(1,ms*k);const a=e.animate(frames,{duration:T0,delay:delay*k,easing:EASE,fill:'both'});return hold(T0+delay*k+30,end=>{a.onfinish=end},()=>{try{a.finish()}catch{}})}
const at=(x,y,k,more='')=>`translate(${x}px,${y}px) scale(${k}) ${more}`;
function glide(t,from,to,{ms=620,delay=0,k,lie=1}={}){if(!from||!to)return hold(0);const r=from.w/to.w;
 return fly(tile(t,{k:k||(words?'l':'p'),lie:t!=='?'&&lie}),to.w,[{transform:at(from.x,from.y,r)},{transform:at((from.x+to.x)/2,(from.y+to.y)/2-Math.min(26,Math.abs(to.x-from.x)*.05+10),(r+1)/2*1.04),offset:.5},{transform:at(to.x,to.y,1)}],ms,delay)}
/* turn a tile over where it lies, or on its way */
async function flip(t,from,to,{ms=520,delay=0,up=false}={}){const m={x:from.x+(to.x-from.x)*.5,y:from.y+(to.y-from.y)*.5,w:(from.w+to.w)/2},A=up?'?':t,B=up?t:'?',o=x=>tile(x,{k:words?'l':'p',lie:0}),edge=(p,w)=>at(p.x+p.w*.48,p.y,p.w/w,'scaleX(.04)');
 const fx=stage.querySelector('.fx'),p=fly(o(A),from.w,[{transform:at(from.x,from.y,1)},{transform:edge(m,from.w)}],ms/2,delay),first=fx?.lastElementChild;await p;first?.remove();return fly(o(B),to.w,[{transform:edge(m,to.w)},{transform:at(to.x,to.y,1)}],ms/2)}
const wait=ms=>hold(Math.max(0,ms*pace()));
const seatSpot=i=>{const e=stage.querySelector(`[data-seat="${i}"] .shelf`),r=rel(e);if(!r)return spot(P.W/2,P.far,P.mw);return spot(r.x+r.w/2-P.mw/2,r.y+(P.seats[i][2].startsWith('side')?P.H*.13:0),P.mw)};
function speak(i,text){stage.querySelector('.words')?.remove();const r=rel(stage.querySelector(`[data-seat="${i}"] .nm`)),e=document.createElement('div');e.className='words';e.textContent=text;stage.append(e);const w=e.offsetWidth;let x=Math.max(10,Math.min(P.W-w-10,r.x+r.w/2-w/2)),y=r.y+42;if(P.shape==='low'){x=r.x+r.w+16;y=r.y-3}e.style.left=x+'px';e.style.top=y+'px';$('#say').textContent=SEATN[i]+': '+text;return ()=>e.remove()}
const act=(p,a)=>{const r=MJ.act(s,p,a);if(!r.ok)throw Error(r.reason.text);s=r.state};
const settle=()=>{while(MJ.canSettle(s))s=MJ.settle(s);MJ.assertInvariants(s)};
/* ---- the moments ---- */
function think(){sel=[];const g=advice();note={stage:0};if(coach==='off'||!g)return;
 if(mode==='pass')note={stage:0,ask:'Which three tiles have no friends in your hand?',show:'These four stand alone. Pass any three of them.',why:'Friends match, or sit side by side in one suit. Your threes, fours and fives already lean toward Petals and Steps.',go:['b8','c1','N','R']};
 if(mode==='discard')note={stage:0,ask:'Which tile helps you least now?',show:`${Say(C(g.action.tile))} can go.`,why:g.why+' Every turn ends with 13 tiles.',go:[C(g.action.tile)]};
 if(mode==='call'){const t=C(s.window.tile);note={stage:0,ask:`Otis put down a ${say(t)}. You hold three. Do you want it?`,show:'Yes. This hand needs four of them, and that is the last one.',why:'Calling shows everyone that group, and it can’t go back. It brings you one tile closer.'}}
 if(mode==='mj')note={stage:0,ask:'Count your tiles with this one.',show:'That is all fourteen.',why:g.why}}
function full(){const L4=(...g)=>g.map(x=>({tile:T(x.split(' ')[0]),tiles:L(x),from:1}));s=START.play();const R=[['F F J b2 b2 b3 b3 b5 b5 c8 d6 E S O',['b4 b4 b4','c7 c7 J','G G G G','d9 d9 d9']],['c3',['d7 d7 J','c2 c2 c2 c2','N N N','b6 b6 b6']],['d2',['c5 c5 c5 c5','R R R','d1 d1 d1','c9 c9 J']],['b8',['F F F F','b1 b1 b1','d4 d4 d4','W W W']]];
 s.seats.forEach((p,i)=>{p.rack=L(R[i][0]);p.exposures=L4(...R[i][1])});const pool=MJ.fullSet();s.seats.forEach(p=>[...p.rack,...p.exposures.flatMap(e=>e.tiles)].forEach(t=>{const k=pool.indexOf(t);if(k<0)throw Error('full '+C(t));pool.splice(k,1)}));s.wall=pool.filter((_,i)=>i%9===4);s.discards=pool.filter((_,i)=>i%9!==4).map(tile=>({seat:1,tile,calledBy:-1}));mode='full';drawn=null;sel=[];note={stage:0,ask:'More tiles than a real game can have, to check that all of it fits.'};mark('full');draw()}
function begin(m){epoch++;hurry();busy=false;queued=null;window.SKIP=0;if(m==='full')return full();drawn=null;sel=[];quiet=false;step=0;s=START[m==='pass'?'pass':'play']();mark(m);
 if(m==='pass'){mode='pass';think();draw()}else{mode='watch';note={};draw();if(m==='draw')run(others);else run(async()=>{window.SKIP=1;await others();await take(1);await rackIt();await putDown('E');if(m!=='call'){await callIt();await putDown('d8')}if(m==='win')await declare();window.SKIP=0;if(mode!=='over')draw()})}}
const mark=m=>document.querySelectorAll('#moments button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
const fast=()=>window.SKIP;
async function run(f){const mine=++epoch;rush=false;hurry();stage.querySelector('.fx')?.replaceChildren();document.querySelectorAll('.words').forEach(e=>e.remove());busy=true;
 try{await f()}catch(e){if(e!==STOP)throw e;return}finally{if(mine===epoch){busy=false;rush=false}}
 if(mine===epoch&&queued){const q=queued;queued=null;if(q.mode===mode)press(q.d)}}
let queued=null;
async function others(){for(;;){
  if(s.phase==='CALL'){for(const q of [1,2,3])if(MJ.waitingFor(s).includes(q))act(q,{type:'SKIP'});if(MJ.waitingFor(s).includes(0)){mode=C(s.window.tile)==='d5'?'mj':'call';mark(mode==='mj'?'win':'call');think();return draw()}settle();if(!fast())await wait(420);continue}
  if(s.phase==='DRAW'&&s.turn.seat===0){mode='draw';mark('draw');note=coach==='on'?{stage:0,ask:'Your turn. It starts with a tile from the wall.'}:{};drawn=null;return draw()}
  if(s.phase==='DRAW'){const w=s.turn.seat,f=nextAt;act(w,{type:'DRAW'});if(!fast()&&P.walls&&f){draw();await glide('?',spot(f[0]-13,f[1]-6,26),seatSpot(w),{ms:460})}continue}
  const [p,a]=OTHERS[step++];const t=C(a.tile);mode='watch';note={};if(!fast()){draw();await wait(tip&&!tipFor++?2600:560);tip=''}act(p,a);
  if(fast()){if(s.phase==='CALL'&&!MJ.waitingFor(s).length)settle();continue}
  quiet=true;draw();const off=speak(p,say(t).replace(/ (wind|dragon)$/,''));const to=spot(P.live[0]-P.live[2]/2,P.live[1]-P.live[2]*.7,P.live[2]);await glide(t,seatSpot(p),to,{ms:700});quiet=false;draw();const keep=speak(p,say(t).replace(/ (wind|dragon)$/,''));await wait(900);off();keep();
  if(!MJ.waitingFor(s).some(q=>q===0)){for(const q of MJ.waitingFor(s))act(q,{type:'SKIP'});await toFloor(t);settle();draw()}}}
let dotsTold=false;
async function toFloor(t){const from=rel(stage.querySelector('.live .t'));stage.querySelector('.live')?.remove();const c=rel(stage.querySelector(`[data-cell="${t}"]`));const to=c?spot(c.x+c.w/2-P.fw/2,c.y+2,P.fw):spot(P.live[0]-20,P.live[1]-10,42);await glide(t,from,to,{ms:560,k:c?'m':'p'});if(c&&!dotsTold&&!fast()&&(seen()[t]||0)>1){dotsTold=true;tip=`${['','','Two','Three','Four'][seen()[t]]||'More'} brass dots: ${['','','two','three','four'][seen()[t]]||'several'} ${say(t)}s are out. Four dots means that tile is gone.`}}
async function take(){const nextFrom=nextAt;act(0,{type:'DRAW'});const t=C(s.turn.drawn);mode='drawn';note={};if(fast()){drawn=t;return}const from=P.walls&&nextFrom?spot(nextFrom[0]-14,nextFrom[1]-6,28):rel(stage.querySelector('.wall .t:last-child'));const w=P.w*1.12,to=spot(P.acts[0]+6,P.acts[1]+44-w*1.25-4,w);
 stage.querySelector('.acts').replaceChildren();await glide('?',from,to,{ms:620,lie:0});drawn=t;draw();const e=stage.querySelector('.drawn .t');if(!calm&&!window.FAST)e.animate([{transform:'perspective(400px) rotateY(88deg)'},{transform:'none'}],{duration:340,easing:'ease-out'});await wait(300);$('#say').textContent='You drew a '+say(t)}
async function rackIt(){const t=drawn;if(!t)return;const from=rel(stage.querySelector('.drawn .t'));drawn=null;mode='discard';think();draw();if(fast())return;const i=shown().lastIndexOf(t),b=stage.querySelector(`[data-i="${i}"]`),to=rel(b.querySelector('.t'));b.style.visibility='hidden';await glide(t,from,to,{ms:520,lie:0});b.style.visibility=''}
async function putDown(t){const from=rel(stage.querySelector(`[data-i="${sel[0]}"] .t`));act(0,{type:'DISCARD',tile:T(t)});mode='watch';note={};sel=[];quiet=true;if(!fast()){draw();const to=spot(P.live[0]-P.live[2]/2,P.live[1]-P.live[2]*.7,P.live[2]);await glide(t,from,to,{ms:640});quiet=false;draw();await wait(480)}quiet=false;for(const q of MJ.waitingFor(s))act(q,{type:'SKIP'});if(!fast())await toFloor(t);settle();if(!fast())draw();await others()}
async function callIt(){const t=C(s.window.tile);if(!fast()){const el=rel(stage.querySelector('.live .t')),idx=shown().map((x,i)=>x===t?i:-1).filter(i=>i>=0),fr=idx.map(i=>rel(stage.querySelector(`[data-i="${i}"] .t`)));const off=wordsMine('I want that');act(0,{type:'CALL',tiles:idx.map(()=>T(t))});settle();mode='discard';think();draw();const g=stage.querySelector('.mine .grp:last-child'),to=[...g.children].map(rel);g.style.visibility='hidden';await Promise.all([el,...fr].map((f,i)=>glide(t,f,to[i],{ms:680,delay:i*90,k:'m'})));g.style.visibility='';stage.querySelector('.fx').replaceChildren();off()}else{act(0,{type:'CALL',tiles:[T(t),T(t),T(t)]});settle();mode='discard';think()}}
function wordsMine(x){$('#say').textContent='You: '+x;return ()=>{}}
async function declare(){act(0,{type:'MAHJONGG'});settle();mode='over';mark('win');note={};fresh=true;draw();$('#say').textContent='Mah jongg! '+s.result.win.points+' points.'}
function winHTML(){const w=s.result.win,paid=s.result.paid,sh=P.shape,tw=sh==='tall'?Math.min(46,(P.W-46)/7.5,(P.H-430)/4.3+20):sh==='low'?Math.min(48,(P.W-60)/16):sh==='ipad'?Math.min(72,(P.W-90)/7.6):Math.min(64,(P.W*.72)/15.5,P.H*.085),top=sh==='low'?58:sh==='wide'?P.far+16:P.seats[1][1]+P.mw*1.25+22;let i=0;
 const petals=Array.from({length:12},(_,k)=>`<i class="petal" style="left:${(k*37+9)%100}%;--s:${9+k*5%8}px;--d:${(9+k*1.7%6).toFixed(1)}s;--l:${(k*1.9%9).toFixed(1)}s;--x:${(k%2?-1:1)*(40+k*13%70)}px"></i>`).join('');
 return `<div class="petals">${petals}</div><div class="win ${fresh===true?'':'still'}" style="--w:${tw}px;--big:${sh==='low'?44:sh==='tall'?P.W*.145:sh==='ipad'?96:Math.min(104,P.H*.12)}px;top:${top}px"><h1>Mah Jongg</h1><svg class="orn" viewBox="0 0 300 16" fill="none" stroke="#b98f45" stroke-width="1.200"><path d="M0 8h122M178 8h122M150 1c6 4 6 10 0 14-6-4-6-10 0-14zM128 8c6-5 12-5 16 0-4 5-10 5-16 0zM172 8c-6-5-12-5-16 0 4 5 10 5 16 0z"/></svg><div class="hand">${w.groups.map(g=>`<span class="grp">${Array.from({length:g.count},(_,k)=>tile(k<g.count-g.jokers?C(g.tile):'J',{k:'p',lie:1,at:`style="--i:${i++}"`})).join('')}</span>`).join('')}</div><div class="card"><b>${MJ.getCard('first-light').hands.find(h=>h.id===w.handId).name}</b>${w.points} points. Junie put down your last tile and pays ${-paid[3]}. Mae and Otis pay ${-paid[1]} each.</div><button class="btn main" data-a="again">Play it again</button></div>`}
function sheet(html){const e=document.createElement('div');e.className='sheet';e.setAttribute('role','dialog');e.innerHTML=`<div>${html}<button class="btn" data-a="close">Back to the table</button></div>`;stage.append(e);e.querySelector('.btn').focus()}
const DO={show(){note.stage=1;redraw()},why(){note.stage=2;redraw()},
 pass(){if(sel.length!==3)return;const t=sel.map(i=>shown()[i]);const why=MJ.whyNot(MJ.viewOf(s,0),{type:'PASS',tiles:t.map(T)});if(why){note={stage:0,ask:why.text};return draw()}
  return run(async()=>{const fr=sel.map(i=>rel(stage.querySelector(`[data-i="${i}"] .t`))),before=shown();for(const i of [1,2,3])act(i,MJ.suggest(MJ.viewOf(s,i)).action);act(0,{type:'PASS',tiles:t.map(T)});sel.forEach(i=>stage.querySelector(`[data-i="${i}"]`).style.visibility='hidden');
   stage.querySelector('.note').classList.add('off');stage.querySelector('.acts').replaceChildren();const S=[1,2,3].map(seatSpot),off=(p,k)=>spot(p.x+(k-1)*p.w*1.05,p.y,p.w),mid=k=>spot(P.W/2+(k-1.5)*P.w*1.04,P.rack[1]-P.w*1.5,P.w);
   const over=[0,1,2].map(k=>spot(fr[k].x,fr[k].y-P.w*.62,fr[k].w));await Promise.all([0,1,2].map(k=>flip(t[k],fr[k],over[k],{ms:460,delay:k*60})));stage.querySelector('.fx').replaceChildren();
   await Promise.all([0,1,2].flatMap(k=>[glide('?',over[k],off(S[0],k),{ms:1150,delay:k*70}),glide('?',off(S[0],k),off(S[1],k),{ms:1150,delay:k*70}),glide('?',off(S[1],k),off(S[2],k),{ms:1150,delay:k*70}),glide('?',off(S[2],k),mid(k),{ms:1250,delay:120+k*70,lie:0})]));
   const got=s.seats[0].passes.at(-1).got.map(C);mode='got';note=coach==='on'?{stage:0,ask:`Junie passed you ${got.map(x=>say(x)).join(', ').replace(/, ([^,]*)$/,' and $1')}. Did they change your mind?`,why:'Everyone passed to the right at the same moment, so yours came from the left.'}:{};draw();const rk=shown();const used=new Set();sel=got.map(x=>{const i=rk.findIndex((y,j)=>y===x&&!used.has(j));used.add(i);return i});draw();const els=sel.map(i=>stage.querySelector(`[data-i="${i}"]`));els.forEach(e=>e.style.visibility='hidden');await Promise.all(got.map((x,k)=>flip(x,mid(k),rel(els[k].querySelector('.t')),{ms:760,delay:k*90,up:true})));els.forEach(e=>e.style.visibility='');stage.querySelector('.fx').replaceChildren()})},
 next(){begin('draw')},draw(){if(mode==='draw')return run(take)},rack(){return run(rackIt)},
 put(){if(!sel.length)return;const t=shown()[sel[0]];if(t!==(s.seats[0].exposures.length?'d8':'E')){note={stage:0,ask:`For this sample, keep the ${say(t)} and let the ${say(s.seats[0].exposures.length?'d8':'E')} go.`};return draw()}return run(()=>putDown(t))},
 call(){return run(callIt)},mj(){return run(declare)},skip(){note={stage:0,ask:mode==='mj'?'That tile completes your hand. Look once more.':'You could let it go. For this sample, call it.'};draw()},
 wait(){const r=MJ.act(s,0,{type:'WAIT'});note={stage:0,ask:r.ok?'You said “wait”, so the table waits for you. Take your time.':r.reason.text};if(r.ok)s=r.state;draw()},
 again(){begin('pass')},close(){stage.querySelector('.sheet')?.remove()},
 hand(){const h=MJ.bestHands(MJ.viewOf(s,0),1)[0];sheet(`<h2>${h.hand.name}</h2><p>${h.hand.tip}</p><div class="grps" style="--w:32px">${h.groups.map(g=>{return `<span class="grp">${Array.from({length:g.count},(_,k)=>tile(k>=g.have-g.jokers&&k<g.have?'J':C(g.tile),{lie:1,c:k<g.have?'':'miss'})).join('')}</span>`}).join('')}</div><p>${h.distance} to go. ${h.hand.points} points.</p>`)},
 help(){const H={pass:['The Charleston','Everyone passes three tiles at once: right, then across, then left. Jokers can never be passed.'],got:['The Charleston','Next comes across, then left. If everyone agrees, you go round once more.'],draw:['Your turn','Take a tile from the wall and rack it. Then put one down and say its name. Play goes to the right.'],call:['Calling','You may take the tile that was just put down if it finishes three or more of the same tile, or your whole hand.'],mj:['Mah jongg','Any tile may be called if it completes your hand, even for a pair.']}[mode]||['Your turn','Put down the tile that helps you least. You end every turn with 13 tiles.'];sheet(`<h2>${H[0]}</h2><p>${H[1]}</p><p class="also"><b>Brass dots</b> beside a used tile show how many of it everyone can see. Four dots means it’s gone.</p>`)}};
const redraw=draw;
stage.addEventListener('click',e=>{const b=e.target.closest('button,[data-a]');if(b)press({...b.dataset})});
function press(d){const open=stage.querySelector('.sheet');if(open){if(d.a==='close')DO.close();return}
 if(d.a==='help'||d.a==='hand')return DO[d.a]();
 if(d.a==='next'||d.a==='again')return DO[d.a]();
 if(busy){/* the table is still moving: finish that movement now, then do what was tapped */if(mode!=='watch'&&(d.a||d.i!==undefined)){queued={d,mode};rush=true;hurry()}return}
 if(d.a)return DO[d.a]?.();
 if(d.i!==undefined&&['pass','discard'].includes(mode)){const i=+d.i,t=shown()[i];if(t===undefined)return;if(mode==='pass'){if(t==='J'){note={...note,stage:0,ask:MJ.whyNot(MJ.viewOf(s,0),{type:'PASS',tiles:[T('J'),T('J'),T('J')]}).text};return draw()}sel=sel.includes(i)?sel.filter(x=>x!==i):[...sel,i].slice(-3)}else sel=sel[0]===i?[]:[i];return lift()}
 if(d.seat){const p=s.seats[+d.seat];sheet(`<h2>${p.name}</h2>${p.exposures.length?`<div class="grps" style="--w:52px">${p.exposures.map(x=>`<span class="grp">${x.tiles.map(t=>tile(C(t),{k:'l',lie:1})).join('')}</span>`).join('')}</div>`:'<p>Nothing showing yet. When a player calls a tile, the group stays on their rack for everyone to see.</p>'}`)}}
document.addEventListener('keydown',e=>{if(e.key==='Escape')DO.close()});
function lift(){stage.querySelectorAll('.rack button').forEach(b=>{const u=sel.includes(+b.dataset.i);b.classList.toggle('up',u);if(u)b.querySelector('.rib')?.remove();b.setAttribute('aria-pressed',u)});const m=stage.querySelector('.acts .btn');if(m){m.classList.toggle('main',mode==='pass'?sel.length===3:!!sel.length);if(mode==='pass')m.textContent=`Pass ${sel.length} of 3`}}
/* ---- the desk around the table ---- */
$('#tab').onclick=()=>{const o=$('#desk').classList.toggle('open');$('#tab').setAttribute('aria-expanded',o)};$('#desk').addEventListener('click',e=>{if(e.target.dataset.m){$('#desk').classList.remove('open');$('#tab').setAttribute('aria-expanded',false)}});
const SZ=[['fit','This screen'],['390x664','390 x 664'],['844x390','844 x 390'],['768x1024','768 x 1024'],['1180x820','1180 x 820']];
$('#moments').innerHTML=[['pass','The pass'],['draw','Draw'],['call','Call'],['win','Win'],['full','Fullest']].map(x=>`<button data-m="${x[0]}">${x[1]}</button>`).join('');
$('#sizes').innerHTML=SZ.map(x=>`<button data-z="${x[0]}" aria-pressed="${x[0]==='fit'}">${x[1]}</button>`).join('');
const opts=()=>$('#opts').innerHTML=`<button data-o="words" aria-pressed="${words}">Words</button><button data-o="coach" aria-pressed="${coach==='on'}">Coach</button><button data-o="floor" aria-pressed="${floor==='loose'}" ${stage.clientWidth<700||stage.clientHeight<560?'hidden':''}>Loose tiles</button>`;
$('#moments').onclick=e=>{const m=e.target.dataset.m;if(m)begin(m)};
$('#opts').onclick=e=>{const o=e.target.dataset.o;if(!o)return;if(o==='words')words=!words;if(o==='floor')floor=floor==='loose'?'sorted':'loose';if(o==='coach'){coach=coach==='on'?'off':'on';if(!busy)think()}opts();again()};
/* let the movement that is running end, then lay the table out again */
function again(){hurry();setTimeout(()=>{if(s)draw()},0)}
function fit(){const rw=room.clientWidth,rh=room.clientHeight;let W=rw,H=rh,k=1;if(size!=='fit'){[W,H]=size.split('x').map(Number);k=Math.min(1,(rw-24)/W,(rh-24)/H)}room.classList.toggle('framed',size!=='fit');stage.style.cssText=`width:${W}px;height:${H}px;${k<1?`zoom:${k}`:''}`;opts();if(s)again()}
$('#sizes').onclick=e=>{const z=e.target.dataset.z;if(!z)return;size=z;document.querySelectorAll('#sizes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.z===z));fit()};
let lastW=0,lastH=0;new ResizeObserver(()=>{if(room.clientWidth!==lastW||room.clientHeight!==lastH){lastW=room.clientWidth;lastH=room.clientHeight;fit()}}).observe(room);
stage.style.cssText=`width:${room.clientWidth}px;height:${room.clientHeight}px`;
document.fonts.ready.then(()=>{fit();begin('pass')});
window.TABLE={get mode(){return mode},get busy(){return busy},get s(){return s},get moving(){return moving.size},get P(){return P}};
}
