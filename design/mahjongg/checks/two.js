// two people on the real server: create, join by code, start, play, refresh in the middle, one leaves the page and comes back
const {open,sleep,URL_,shot}=require('./real.js');const {step}=require('./game.js');const [A,B]=[process.argv[2]||'1180x820',process.argv[3]||'390x664'].map(s=>s.split('x').map(Number));
const enter=async(p,name)=>{await p.goto(URL_);await p.evaluate(n=>{localStorage.setItem('x','1')},name)};
const toMachine=async p=>{for(let i=0;i<16;i++){const t=await p.evaluate(()=>document.body.innerText);if(/Mah Jongg/i.test(t.slice(0,400)))break;await p.keyboard.press('ArrowRight');await sleep(350)}await p.keyboard.press('Enter');await p.waitForSelector('.mj.front')};
const wish=async(p,id)=>{await p.click('[data-go=in]');for(let i=0;i<5&&!await p.$(`.pick.now[data-id=${id}]`);i++){await p.click('[data-go=next]');await sleep(500)}await p.click('.pick.now .btn')};
(async()=>{const x=await open(A),y=await open(B);const a=x.p,b=y.p;await Promise.all([a.goto(URL_),b.goto(URL_)]);await sleep(1200);await Promise.all([toMachine(a),toMachine(b)]);
await wish(a,'table');await a.fill('#mj-name','Ann');await a.keyboard.press('Enter');for(let i=0;i<3;i++){await a.waitForSelector('.pick.now .btn');await a.click('.pick.now .btn');await sleep(350)}
const code=(await a.textContent('.bigcode')).trim();
await wish(b,'join');await b.fill('#mj-name','Ben');await b.keyboard.press('Enter');await b.waitForSelector('#mj-code');await b.fill('#mj-code',code.toLowerCase());await b.keyboard.press('Enter');await b.waitForSelector('.settable');await sleep(500);await shot(a,'t1a');await shot(b,'t1b');
await a.click('[data-go=start]');await sleep(700);await a.click('[data-go=roll]').catch(()=>{});
const drive=async(p,ms)=>{const t=Date.now();const c={};while(Date.now()-t<ms){const s=await step(p).catch(()=>'err');if(s)c[s]=(c[s]||0)+1;if(s==='over'||s==='score')break;await p.evaluate(()=>document.querySelector('.mj .stage')?.click()).catch(()=>{});await sleep(180)}return c};
console.log('play',JSON.stringify(await Promise.all([drive(a,13000),drive(b,13000)])));
const pic=p=>p.evaluate(()=>({rack:[...document.querySelectorAll('.mj .rack [data-i]')].map(e=>e.ariaLabel.replace(/, (new|spare)/,'')).join(),wall:document.querySelector('.mj .wall')?.ariaLabel,names:[...document.querySelectorAll('.nm')].map(e=>e.innerText.replace(/\n/g,' ')).join('|')}));
await b.reload();await b.waitForSelector('.stage .rack [data-i]',{timeout:15000});await sleep(500);console.log('after refresh',JSON.stringify(await pic(b)),'opening again?',!!await b.$('.opening'));await shot(b,'t2b');
await y.c.setOffline(true).catch(()=>{});await sleep(200);await y.c.setOffline(false);
console.log('play on',JSON.stringify(await Promise.all([drive(a,9000),drive(b,9000)])));
await a.click('[data-go=menu]');await sleep(300);await shot(a,'t3a');await a.click('.sheet [data-go=pause]');await sleep(900);await shot(b,'t3b');await a.click('[data-go=goon]');await sleep(700);console.log('paused gone',!await b.$('.mj [data-r=pause] .sheet'),'saved',await a.evaluate(()=>localStorage.getItem('mahjongg-saves')?.length));
await shot(a,'t4a');await shot(b,'t4b');console.log(JSON.stringify(await pic(a)),JSON.stringify(await pic(b)));console.log('errors',x.errs,y.errs);await x.b.close();await y.b.close()})().catch(e=>{console.log(String(e).slice(0,600));process.exit(1)});
