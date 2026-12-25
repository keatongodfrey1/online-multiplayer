require('fs').mkdirSync(__dirname+'/shots',{recursive:true});
// helpers: open a table straight from the browser, seeded
const {chromium}=require('playwright');
const URL_=process.env.URL_||'http://localhost:5173';
exports.shot=async(p,n)=>{await p.screenshot({path:`${__dirname}/shots/${n}.png`})};
exports.open=async(size,o={})=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:size[0],height:size[1]},deviceScaleFactor:o.scale||1,hasTouch:size[0]<1100});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});return {b,c,p,errs}};
exports.sleep=ms=>new Promise(r=>setTimeout(r,ms));exports.URL_=URL_;
