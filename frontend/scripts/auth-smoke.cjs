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
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:950}});const page=await context.newPage();let user;let enabled=true;let failing=false;let registrations=0;
 await page.route('**/api/**',async route=>{
 const path=new URL(route.request().url()).pathname;let body={};let status=200;
 if(path==='/api/auth/options')body={demoEnabled:enabled};
 else if(path.startsWith('/api/auth/demo/')){user={id:'demo',name:path.endsWith('admin')?'Admin Demo':'Passenger Demo',email:'demo@busbd.local',role:path.endsWith('admin')?'SUPER_ADMIN':'PASSENGER'};body={token:'test-token',user};}
 else if(path==='/api/auth/register'){registrations++;user={id:'registered',name:'Test Traveller',email:'test@example.com',role:'PASSENGER'};body={token:'registered-token',user};}
 else if(path==='/api/auth/login'){if(failing){status=400;body={error:'Invalid email or password'}}else {user={id:'normal',name:'Normal Passenger',email:'test@example.com',role:'PASSENGER'};body={token:'normal-token',user};}}
 else if(path==='/api/auth/me')body=user;
 else if(path.endsWith('/bookings')||path.endsWith('/buses')||path.endsWith('/complaints')||path.endsWith('/locations')||path.endsWith('/operators')||path.endsWith('/routes')||path.endsWith('/drivers'))body=[];
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.route('**/actuator/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"status":"UP"}'}));
 await page.goto(base+'/login');await page.getByRole('button',{name:'Demo Passenger'}).waitFor();
 assert.equal(await page.getByRole('dialog').count(),0);
 
 const sign=await page.getByRole('button',{name:'Sign in',exact:true}).boundingBox();const demo=await page.getByRole('button',{name:'Demo Passenger'}).boundingBox();assert(demo.y>sign.y);
 await page.getByRole('button',{name:'Demo Passenger'}).click();await page.waitForURL('**/account');await page.getByRole('heading',{name:'My account',exact:true}).waitFor();
 await page.reload();await page.getByRole('heading',{name:'My account',exact:true}).waitFor();
 await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL('**/login');
 await page.getByRole('button',{name:'Demo Admin'}).click();await page.waitForURL('**/operations');await page.waitForTimeout(700);await page.getByRole('button',{name:'Sign out',exact:true}).click();
 await page.getByRole('link',{name:'Create an account',exact:true}).click();await page.waitForURL('**/register');
 await page.getByLabel('Full name').fill('Test Traveller');await page.getByLabel('Email address').fill('test@example.com');await page.getByLabel('Password',{exact:true}).fill('CorrectPass123!');
 await page.getByRole('button',{name:'Create account',exact:true}).click();await page.waitForURL('**/account');assert.equal(registrations,1);
 await page.getByRole('button',{name:'Sign out',exact:true}).click();failing=true;
 await page.getByLabel('Email address').fill('wrong@example.com');await page.getByLabel('Password',{exact:true}).fill('WrongPass123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('alert').waitFor();
 assert.match(await page.getByRole('alert').innerText(),/Invalid/);
 await page.getByRole('link',{name:'Create an account',exact:true}).click();await page.goBack();await page.waitForURL('**/login');
 await page.setViewportSize({width:390,height:844});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Pause animation'}).click();assert(await page.locator('.auth-motion-paused').count());
 enabled=false;await page.reload();await page.getByRole('heading',{name:'Your journey continues.'}).waitFor();await page.waitForTimeout(200);assert.equal(await page.getByRole('button',{name:'Demo Passenger'}).count(),0);
 console.log('PASS: full-page login, buttons below sign-in, passenger/admin routing, account refresh, logout, registration, errors, browser Back, mobile width, pause animation, demo-disabled visibility (mocked API).');
 await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
