const {open,sleep,URL_,shot}=require('./real.js');
exports.sleep=sleep;exports.shot=shot;
exports.start=async(size,o={})=>{const x=await open(size,o);const {p}=x;
await p.goto(URL_);await sleep(300);
await p.evaluate(async([o])=>{if(o.prefs)localStorage.setItem('mahjongg:prefs',JSON.stringify(o.prefs));
 const {GameClient}=await import('/src/framework/GameClient.ts');const s=await import('/src/framework/session.ts');
 const r=await new GameClient().create('mahjongg','Ann');s.saveNickname('Ann');await new Promise(z=>setTimeout(z,300));
 r.send('mahjongg/config',o.config||{});await new Promise(z=>setTimeout(z,200));},[o]);
await p.reload();await p.waitForSelector('[data-go=start]',{timeout:15000});await p.click('[data-go=start]');await p.waitForSelector('.stage');return x};
// one step of a simple player: answer whatever is asked. Returns what it did.
exports.step=async(p)=>p.evaluate(()=>{const $=s=>document.querySelector('.mj '+s);
 const go=n=>{const b=$(`.acts [data-go=${n}]`);if(b){b.click();return n}};
 if($('.opening [data-go=roll]')){$('.opening [data-go=roll]').click();return 'roll'}
 if($('.over [data-go=ready]')||$('.win [data-go=ready]'))return 'over';
 if($('.scorecard'))return 'score';
 if($('.sheet .choice')){$('.sheet .choice').click();return 'group'}if($('.sheet [data-go=blindsure],.sheet [data-go=goalanyway],.sheet [data-go=jokeranyway]')){$('.sheet [data-go=blindsure],.sheet [data-go=goalanyway],.sheet [data-go=jokeranyway]').click();return 'sure'}
 const rack=[...document.querySelectorAll('.mj .rack [data-i]')];
 if($('.acts [data-go=pass],.acts [data-go=needthree],.acts [data-go=askblind]')){if(!rack.some(b=>b.classList.contains('up'))){const ok=rack.filter(b=>!b.ariaLabel.startsWith('joker'));ok.slice(-3).forEach(b=>b.click())}return go('pass')}
 return go('mahjongg')||go('call')||go('skip')||go('again')||go('courtesy')||go('draw')||(()=>{if($('.acts [data-go=discard]')){const ok=rack.filter(b=>!b.ariaLabel.startsWith('joker'));ok[Math.floor(Math.random()*ok.length)].click();return go('discard')}})()||''});
