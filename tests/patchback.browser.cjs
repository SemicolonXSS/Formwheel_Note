'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900}});await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/?utm_source=chatgpt');await page.locator('#title').fill('테스트 일기');await page.locator('#content').fill('첫 문단\n고정 문단\n셋 문단');await page.locator('#save').click();
  await page.locator('#content').fill('첫 수정\n고정 문단\n셋 수정');await page.locator('#save').click();await page.reload();
  await page.locator('#entries .entry').first().click();await page.locator('#patchback summary').click();
  assert.equal(await page.locator('#patchback-list article').count(),2);assert.equal(await page.locator('.patchback-old').first().textContent(),'첫 문단');
  await page.locator('#patchback-list button').first().click();
  assert.equal(await page.locator('#content').inputValue(),'첫 문단\n고정 문단\n셋 수정');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('formwheel-note-v1'))[0].content),'첫 수정\n고정 문단\n셋 수정');
  await page.locator('#save').click();assert.equal(await page.locator('#content').inputValue(),'첫 문단\n고정 문단\n셋 수정');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);await ctx.close();console.log(width+'px passed');
 }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
