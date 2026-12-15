
const puppeteer = require('puppeteer-core');
const http = require('http'); const fs = require('fs');
const page = fs.readFileSync('/workspace/fb-landing-v2/index.html','utf8');
let counter = 0; const log = []; let mode = 'new';
const srv = http.createServer((q,s)=>{
  const u = new URL(q.url,'http://x');
  if (u.pathname==='/api/next-line') {
    counter++; log.push(q.method+' src='+u.searchParams.get('src')+' sid='+(u.searchParams.get('sid')?'yes':'no'));
    const id = 'p'+counter;
    const body = mode==='legacy' ? {id:'~'+id} : {line_id:id, url:'https://line.me/ti/p/~'+id};
    const send=()=>{ s.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}); s.end(JSON.stringify(body)); };
    if (mode==='slow') setTimeout(send,3000); else send(); return;
  }
  // never hit the live endpoint in tests: static page = no endpoint, /mock = local mock endpoint
  const LIVE='CLICK_ENDPOINT: "https://cheshi.astrumai.top/go/api/next-line"';
  if (!page.includes(LIVE)) { s.writeHead(500); s.end('endpoint line changed'); return; }
  let html = page.replace(LIVE,'CLICK_ENDPOINT: ""');
  if (u.pathname==='/mock') html = page.replace(LIVE,'CLICK_ENDPOINT: "/api/next-line"');
  s.writeHead(200,{'content-type':'text/html'}); s.end(html);
}).listen(0, async ()=>{
  const base = 'http://localhost:'+srv.address().port;
  const b = await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox']});
  await b.defaultBrowserContext().overridePermissions(base,['clipboard-read','clipboard-write']);
  const UAS = {
    ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 [FBAN/FBIOS;FBAV/470.0.0.40.108;FBBV/600000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/th_TH;FBOP/5]',
    android: 'Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.50.109;]',
  };
  const sleep = ms=>new Promise(r=>setTimeout(r,ms));
  async function np(ua){ const p=await b.newPage(); await p.setUserAgent(ua); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}); p.on('pageerror',e=>console.log('PAGEERR',e.message)); p.on('request',r=>{ if(r.url().includes('cheshi.astrumai.top')) console.log('LIVE_ENDPOINT_HIT',r.url()); }); return p; }
  const out = {};
  // 1. static page (endpoint empty)
  for (const [k,ua] of Object.entries(UAS)) {
    const p = await np(ua); await p.goto(base+'/',{waitUntil:'load'});
    const r = { href: await p.$eval('#go',e=>e.href), hint: await p.$eval('#hint',e=>getComputedStyle(e).display!=='none'), label: await p.$eval('.lbl',e=>e.textContent) };
    await p.click('#cp'); await sleep(300);
    r.cpLabel = await p.$eval('#cp',e=>e.textContent); r.clip = await p.evaluate(()=>navigator.clipboard.readText());
    await p.screenshot({path:'/workspace/fb-landing-v2/screenshot_'+k+'.png'});
    await p.reload(); await p.evaluate(()=>{ Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}); });
    await p.click('#cp'); await sleep(300); r.execCommandFallbackLabel = await p.$eval('#cp',e=>e.textContent);
    out['static_'+k]=r; await p.close();
  }
  async function trap(p){ const hits=[]; await p.setRequestInterception(true); p.on('request',r=>{ const u=r.url(); if(u.startsWith('https://line.me')){hits.push(u+' (counter='+counter+')'); r.abort();} else r.continue(); }); return hits; }
  // 2. iOS mock, src=fb1, new format -> navigates to server url
  { counter=0; log.length=0; mode='new'; const p=await np(UAS.ios); const hits=await trap(p);
    await p.goto(base+'/mock?src=fb1'); await sleep(400); const afterOpen=counter;
    await p.click('#go'); await sleep(800);
    out.mock_ios={counterAfterOpen:afterOpen, counterAfterClick:counter, requests:[...log], navigatedTo:hits}; await p.close(); }
  // 3. Android mock, src=fb2: copy claims -> intent from line_id; then button click must not count again
  { counter=0; log.length=0; mode='new'; const p=await np(UAS.android);
    await p.goto(base+'/mock?src=fb2'); await sleep(400); const afterOpen=counter;
    await p.click('#cp'); await sleep(600);
    const r={counterAfterOpen:afterOpen, counterAfterCopy:counter, shownId:await p.$eval('#lineid',e=>e.textContent), cpLabel:await p.$eval('#cp',e=>e.textContent), clip:await p.evaluate(()=>navigator.clipboard.readText()), href:await p.$eval('#go',e=>e.href)};
    await p.evaluate(()=>document.getElementById('go').addEventListener('click',e=>e.preventDefault()));
    await p.click('#go'); await sleep(500); r.counterAfterButton=counter; r.requests=[...log];
    out.mock_android=r; await p.close(); }
  // 4. no src -> default fb; legacy {"id"} format
  { counter=0; log.length=0; mode='legacy'; const p=await np(UAS.ios); const hits=await trap(p);
    await p.goto(base+'/mock'); await sleep(300); await p.click('#go'); await sleep(800);
    out.mock_legacy_default_src={requests:[...log], navigatedTo:hits}; await p.close(); }
  // 5. slow endpoint (3s) -> fallback @641fvehp at ~1.5s
  { counter=0; log.length=0; mode='slow'; const p=await np(UAS.ios); const hits=await trap(p);
    await p.goto(base+'/mock?src=fb1'); const t0=Date.now(); let tNav=null; p.on('request',r=>{ if(r.url().startsWith('https://line.me')&&!tNav) tNav=Date.now()-t0; });
    await p.click('#go'); await sleep(2200);
    out.mock_timeout={navigatedTo:hits, navAfterMs:tNav}; await p.close(); }
  // 6. above the fold on 375x667 + v3 screenshots
  for (const [k,ua] of Object.entries(UAS)) {
    const p=await b.newPage(); await p.setUserAgent(ua); await p.setViewport({width:375,height:667,deviceScaleFactor:2,isMobile:true,hasTouch:true});
    await p.goto(base+'/?src=fb1',{waitUntil:'load'});
    const r=await p.evaluate(()=>{ const g=document.getElementById('go').getBoundingClientRect(); const i=document.querySelector('.idbox').getBoundingClientRect(); const g2=document.getElementById('go2');
      return {btnTop:Math.round(g.top),btnBottom:Math.round(g.bottom),btnH:Math.round(g.height),idBoxBottom:Math.round(i.bottom),vh:innerHeight,scrollY,btnText:document.getElementById('go').textContent.trim(),go2Text:g2.textContent.trim(),go2SameHref:g2.href===document.getElementById('go').href}; });
    r.aboveFold = r.btnBottom<=r.vh && r.scrollY===0; r.idAboveFold = r.idBoxBottom<=r.vh;
    await p.screenshot({path:'/workspace/fb_check/lp_v3_'+k+'.png'});
    out['fold_'+k]=r; await p.close(); }
  // 7. lower button (go2), Android mock src=fb2: counts once, intent nav
  { counter=0; log.length=0; mode='new'; const p=await np(UAS.android); const navs=[];
    await p.goto(base+'/mock?src=fb2'); await sleep(300); const afterOpen=counter;
    p.on('framenavigated',()=>{}); await p.evaluate(()=>{ window.__nav=[]; });
    await p.evaluate(()=>document.getElementById('go2').scrollIntoView());
    await p.click('#go2'); await sleep(800);
    out.mock_go2={counterAfterOpen:afterOpen, counterAfterClick:counter, requests:[...log], go2Href:await p.$eval('#go2',e=>e.href).catch(()=>'(navigated away)')}; await p.close(); }
  console.log(JSON.stringify(out,null,1));
  await b.close(); srv.close();
});
