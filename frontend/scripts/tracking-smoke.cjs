const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname}=require('node:path');
const root=resolve(__dirname,'../dist');
const server=createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  const path=url.pathname.startsWith('/assets/')?url.pathname:'/index.html';
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+'/'))throw Error('Invalid asset');
  const bytes=await readFile(file);
  const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
  res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(bytes);
 }catch {res.statusCode=404;res.end();}
});
(async()=>{
 let browser;
 try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const report=(busId,latitude=23.8103)=>({busId,tripId:'trip-'+busId,latitude,longitude:90.4125,speedKph:52,heading:135,anomalyScore:0,recordedAt:new Date().toISOString(),simulation:true,registrationNumber:'MAP-'+busId,origin:'Dhaka',destination:'Chattogram',nextStop:'Cumilla'});
  let reports=[report('1'),report('2',23.9)], failing=false, requests=0;
  await page.route('https://*.tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')}));
  await page.route('**/api/**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==='/api/tracking/locations'){requests++;return r.fulfill({status:failing?503:200,contentType:'application/json',body:JSON.stringify(failing?{error:'GPS temporarily unavailable'}:reports)});}
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(path.endsWith('/options')?{demoEnabled:true}:path.endsWith('/summary')?{}:[])});
  });
  await page.goto(base+'/tracking');
  await page.getByRole('heading',{name:'Live fleet',exact:true}).waitFor();
  const markers=page.locator('.leaflet-overlay-pane path.leaflet-interactive');
  await markers.nth(1).waitFor();assert.equal(errors.length,0,errors.join('\n'));
  assert.equal(await markers.count(),2);
  const initial=requests;
  await page.waitForFunction(()=>document.querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive').length===2);
  await page.waitForTimeout(5500);assert(requests>initial,'Five-second polling did not run');
  reports=[{...report('1',24),speedKph:75},report('2',24.1),report('3',24.2),{...report('bad'),latitude:null}];
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.locator('.v23-fleet-list > button').filter({hasText:'MAP-3'}).waitFor();
  assert.equal(await markers.count(),3);
  await page.locator('.v23-fleet-list > button').filter({hasText:'MAP-1'}).click();
  await page.getByText('75 km/h',{exact:true}).waitFor();
  reports=[report('2'),report('3')];
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.leaflet-overlay-pane path.leaflet-interactive').length===2);
  assert.match(await page.locator('.v23-fleet-list > button.active').innerText(),/MAP-2/);
  failing=true;await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'GPS temporarily unavailable'}).waitFor();
  assert.equal(await page.locator('.leaflet-container').count(),1);assert.equal(await markers.count(),2);
  failing=false;reports=[];await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await page.getByText('The GPS simulator or driver app has not sent a location yet.').waitFor();assert.equal(await markers.count(),0);
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Back to search',exact:false}).click();await page.waitForURL(base+'/');
  reports=[report('4')];await page.getByRole('button',{name:'Live tracking',exact:true}).click();
  await markers.first().waitFor();assert.equal(await page.locator('.leaflet-container').count(),1);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS: first GPS reports, polling, new/moving/removed buses, invalid coordinates, request failure, empty fleet, mobile layout and return navigation (mocked API).');
 } finally {await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
