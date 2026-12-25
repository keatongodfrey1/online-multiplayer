/* taps as fast as a finger never could, at real animation speed */
module.exports=async({b,O,U})=>{const Z=['390x664','375x667','844x390','768x1024','1180x820','1280x620'];
 const bot=async([z,kind])=>{const [w,h]=z.split('x').map(Number);const c=await b.newContext({viewport:{width:w,height:h}});const p=await c.newPage();let err=0;p.on('pageerror',e=>{err++;console.log(z,kind,'ERR',e.message)});await p.goto(U,{waitUntil:'load'});await p.waitForFunction(()=>window.TABLE?.s);
 const r=await p.evaluate(async kind=>{const $=s=>document.querySelector(s),T0=performance.now();let idle=0,wins=0,seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
  while(performance.now()-T0<(kind==='tap'?40000:22000)){await new Promise(r=>setTimeout(r,kind==='mash'?25:4));
   if(TABLE.busy&&!TABLE.moving){if(++idle>120)return 'HANG '+TABLE.mode}else idle=0;
   const m=TABLE.mode;const hit=q=>{const e=$(q);if(e){e.dispatchEvent(new MouseEvent('click',{bubbles:true}));return 1}};
   if(kind==='mash'){const all=[...document.querySelectorAll('#stage button,#moments button,#opts button:not([hidden]),#sizes button')];if(rnd()<.6)all[rnd()*all.length|0]?.click();else if(rnd()<.3)hit('#stage [data-a=next],#stage [data-a=rack],#stage [data-a=pass]');continue}
   if(kind==='shift'&&rnd()<.06)document.querySelectorAll(rnd()<.6?'#sizes button':'#opts button:not([hidden])').forEach((e,i,l)=>{if(i===(rnd()*l.length|0))e.click()});
   if(m==='over'){wins++;if(kind==='tap'&&wins>=60){return 'win x'+(window.W=(window.W||0)+1)}if(kind!=='tap'&&wins%25===0){window.W=(window.W||0)+1;hit('#stage [data-a=again]')}continue}
   if(m==='pass'){for(const l of ['8 bam','1 crak','red dragon']){const e=[...document.querySelectorAll('.rack button')].find(x=>x.getAttribute('aria-label')===l&&!x.classList.contains('up'));e?.click()}hit('#stage .btn[data-a=pass]')}
   if(m==='got')hit('#stage [data-a=next]');if(m==='draw')hit('.wall');if(m==='drawn')hit('#stage .btn[data-a=rack]');
   if(m==='discard'){const R=[...document.querySelectorAll('.rack button')],e=R.find(x=>x.getAttribute('aria-label')==='east wind')||R.find(x=>x.getAttribute('aria-label')==='8 dot');if(e&&!e.classList.contains('up'))e.click();hit('#stage .btn[data-a=put]')}
   if(m==='call')hit('#stage .btn[data-a=call]');if(m==='mj')hit('#stage .btn[data-a=mj]')}
  return kind==='tap'?'NO WIN '+TABLE.mode+TABLE.busy:'ok wins '+(window.W||0)},kind);
 // afterwards the table must still work
 await p.evaluate(()=>document.querySelector('[data-m=draw]').click());const ok=await p.waitForFunction(()=>TABLE.mode==='draw'&&!TABLE.busy,null,{timeout:9000}).then(()=>1,()=>0);console.log(z,kind,r,ok?'still works':'STUCK AFTER',err?'errors '+err:'')};
 const k=process.env.K;await Promise.all((k==='tap'?Z.map(z=>[z,'tap']):['1180x820','390x664','768x1024'].flatMap(z=>[[z,'mash'],[z,'shift']])).map(bot))}
