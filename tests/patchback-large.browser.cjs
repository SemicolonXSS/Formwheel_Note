'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const server=http.createServer((req,res)=>{
 const file=req.url.split('?')[0]==='/design-refresh.css'?'design-refresh.css':'index.html';
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/html; charset=utf-8');
 res.end(fs.readFileSync(path.join(__dirname,'..',file)));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 let browser;
 try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const old=Array.from({length:1200},(_,i)=>'old '+i),now=Array.from({length:1200},(_,i)=>'new '+i);
  await page.goto(base+'/?utm_source=chatgpt');
  await page.locator('#title').fill('긴 일기');await page.locator('#content').fill(old.join('\n'));await page.locator('#save').click();
  await page.locator('#content').fill(now.join('\n'));await page.locator('#save').click();
  await page.locator('#patchback summary').click();
  const cards=page.locator('#patchback-list article');
  assert.equal(await cards.count(),40,'large diff should render only 40 rows');
  assert.match(await page.locator('#patchback-page-info').textContent(),/1.*40.*1200/);
  assert.equal(await page.locator('#patchback-prev').isDisabled(),true);
  await page.locator('#patchback-next').click();
  assert.equal(await cards.first().locator('button').getAttribute('data-patch'),'40');
  await cards.first().locator('button').click();
  assert.equal((await page.locator('#content').inputValue()).split('\n')[40],'old 40');
  assert.equal((await page.locator('#content').inputValue()).split('\n')[41],'new 41');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('formwheel-note-v1'))[0].content),now.join('\n'));
  await page.locator('#patchback-prev').click();
  assert.equal(await cards.first().locator('button').getAttribute('data-patch'),'0');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);await ctx.close();console.log(width+'px large changes passed');
 }
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
