const {chromium}=require('playwright');const assert=require('node:assert/strict');const {createServer}=require('node:http');const fs=require('node:fs/promises');const {resolve,extname}=require('node:path');
const root=resolve(__dirname,'../dist');
const server=createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://localhost').pathname;const file=resolve(root,'.'+(pathname.startsWith('/assets/')?pathname:'/index.html'));if(!file.startsWith(root+'/'))throw Error('Path');res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.webp':'image/webp'})[extname(file)]||'application/octet-stream');res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end()}});
(async()=>{let browser;try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},permissions:['geolocation'],geolocation:{latitude:23.8103,longitude:90.4125,accuracy:20}});const page=await context.newPage();page.setDefaultTimeout(15000);
 const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const user={id:'mobile-user',name:'Mobile Passenger',email:'passenger@busbd.local',role:'PASSENGER',emailVerified:true};
 const trip={id:'mobile-trip',busId:'mobile-bus',operator:'Green Line Paribahan',bus:'Smart Coach',registrationNumber:'MOBILE-2088',coachType:'AC',origin:'Dhaka',destination:'Chattogram',stops:['Dhaka','Chattogram'],boardingPoints:['Arambagh'],droppingPoints:['Dampara'],boardingPoint:'Arambagh',droppingPoint:'Dampara',departureTime:new Date(Date.now()+86400000).toISOString(),arrivalTime:new Date(Date.now()+117600000).toISOString(),fare:1600,availableSeats:40,delayRisk:.1,status:'SCHEDULED'};
 const booking={reference:'BBDMOBILE',tripId:trip.id,passengerName:user.name,passengerEmail:user.email,seats:['2A'],totalAmount:1600,status:'CONFIRMED',paymentStatus:'PAID',paymentProvider:'MOCK',refundStatus:'NOT_REQUESTED',boardingPoint:'Arambagh',droppingPoint:'Dampara',origin:'Dhaka',destination:'Chattogram',departureTime:trip.departureTime,arrivalTime:trip.arrivalTime,passengers:[],ticketToken:'BBDT.MOBILE',qrCode:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',createdAt:new Date().toISOString()};
 let booked=false,sessionDown=false,optionsDown=true;
 await page.route('https://*.tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')}));
 await page.route('https://busbd-intelligence.onrender.com/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;calls.push({url:url.href,method:request.method(),authorization:request.headers()['authorization']});
  const reply=(data,status=200)=>route.fulfill({status,headers:{'content-type':'application/json','access-control-allow-origin':base,'access-control-allow-headers':'Authorization, Content-Type, Idempotency-Key','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'},body:JSON.stringify(data)});
  if(request.method()==='OPTIONS')return reply({});
  if(path==='/api/auth/options')return optionsDown?reply({error:'Starting service'},503):reply({demoEnabled:true});
  if(path==='/api/auth/demo/passenger')return reply({token:'mobile-session',user});
  if(path==='/api/auth/me')return sessionDown?reply({error:'Temporarily unavailable'},503):reply(user);
  if(path==='/api/public/trips')return reply([trip]);
  if(path==='/api/public/summary')return reply({buses:3,operators:2,districts:4,verifiedOperators:2});
  if(path==='/api/public/routes')return reply([{id:'route-mobile',origin:'Dhaka',destination:'Chattogram',distanceKm:265,active:true}]);
  if(path==='/api/trips/'+trip.id+'/seats')return reply({tripId:trip.id,coachType:'AC',capacity:40,seats:['2A','2B','2C','2D'].map(number=>({number,status:'AVAILABLE',category:'REGULAR',price:1600}))});
  if(path==='/api/seat-holds')return reply({id:'mobile-hold',tripId:trip.id,seats:['2A'],expiresAt:new Date(Date.now()+300000).toISOString()});
  if(path==='/api/bookings'&&request.method()==='POST'){booked=true;return reply(booking)}
  if(path==='/api/bookings')return reply(booked?[booking]:[]);
  if(path.endsWith('/cancel')){booking.status='CANCELLED';booking.refundStatus='SIMULATED';booking.refundAmount=1440;return reply(booking)}
  if(path==='/api/tracking/locations')return reply([{busId:trip.busId,tripId:trip.id,latitude:23.8103,longitude:90.4125,speedKph:52,heading:135,recordedAt:new Date().toISOString(),registrationNumber:trip.registrationNumber,origin:trip.origin,destination:trip.destination,simulation:true}]);
  if(path==='/api/tracking/trips/'+trip.id)return reply({route:{coordinates:[[23.8103,90.4125],[23.46,91.18],[22.3569,91.7832]],roadMatched:true,source:'OSRM / OpenStreetMap snapshot',stops:[{name:'Dhaka',latitude:23.8103,longitude:90.4125},{name:'Chattogram',latitude:22.3569,longitude:91.7832}]}});
  if(path==='/api/assistant/status')return reply({enabled:true,model:'test-model'});
  if(path==='/api/assistant/chat'){await new Promise(r=>setTimeout(r,1000));return reply({reply:'Here are your verified journey details.',toolsUsed:[],actions:[]})}
  if(path==='/actuator/health')return reply({status:'UP'});
  return reply([]);
 });
 await page.goto(base+'/');await page.getByRole('navigation',{name:'Mobile navigation'}).waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Retry demo access'}).waitFor();optionsDown=false;await page.getByRole('button',{name:'Retry demo access'}).click();await page.getByRole('button',{name:'Demo Passenger'}).click();await page.waitForURL('**/account');
 await page.getByRole('button',{name:'BusBD home',exact:true}).click();await page.getByRole('button',{name:'Search buses',exact:false}).click();await page.getByRole('button',{name:'View seats',exact:true}).first().click();
 const dialog=page.getByRole('dialog',{name:'Book your journey'});await dialog.getByRole('button',{name:'2A',exact:true}).click();await dialog.getByLabel('Passenger 2A name').fill('Mobile Passenger');await dialog.getByRole('button',{name:'Hold selected seats'}).click();await dialog.getByRole('status').filter({hasText:'Seats held for'}).waitFor();await dialog.getByRole('button',{name:'Confirm demo payment and issue ticket'}).click();await dialog.getByRole('heading',{name:'Journey confirmed'}).waitFor();await dialog.getByRole('button',{name:'Close booking'}).click();
 await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:'My trips',exact:true}).click();await page.getByText(booking.reference,{exact:true}).waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByText('CANCELLED',{exact:true}).waitFor();
 await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:'Track',exact:true}).click();await page.locator('.bus-model-vehicle').first().waitFor();await page.locator('.tracking-road-route').waitFor();await page.getByRole('button',{name:'My location',exact:true}).click();await page.locator('.tracking-user-location').waitFor();
 assert(!calls.some(c=>c.url.endsWith('/api/tracking/locations')&&c.method==='POST'));
 const tools=()=>page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:'Tools',exact:true}).click();
 await tools();await page.getByRole('button',{name:'Compare buses',exact:false}).click();await page.getByRole('button',{name:'Smart compare',exact:true}).waitFor();await page.keyboard.press('Escape');
 await tools();await page.getByRole('button',{name:'Journey guard',exact:false}).click();await page.getByRole('tab',{name:'Journey guard',exact:true}).waitFor();await page.keyboard.press('Escape');
 await tools();await page.getByRole('dialog',{name:'Travel tools'}).getByRole('button',{name:'Ask BusBD',exact:false}).click();await page.getByLabel('Your question').fill('Check my journey');await page.getByRole('button',{name:'Send message'}).click();await page.getByRole('button',{name:'Stop',exact:true}).waitFor();
 await page.getByText('Here are your verified journey details.',{exact:true}).waitFor();
 for(const width of [340,390,430,768]){await page.setViewportSize({width,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const panel=await page.getByRole('dialog',{name:'BusBD AI assistant'}).boundingBox();assert(panel.x>=0&&panel.x+panel.width<=width)}
 await page.setViewportSize({width:390,height:480});await page.evaluate(()=>document.documentElement.classList.add('keyboard-open'));
 const keyboardPanel=await page.getByRole('dialog',{name:'BusBD AI assistant'}).boundingBox();assert(keyboardPanel.y>=0&&keyboardPanel.y+keyboardPanel.height<=480,'Assistant overlaps the resized keyboard viewport');assert(!(await page.getByRole('navigation',{name:'Mobile navigation'}).isVisible()));await page.evaluate(()=>document.documentElement.classList.remove('keyboard-open'));
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'/tmp/busbd-mobile-app.png',fullPage:true});await page.getByRole('button',{name:'Close assistant'}).click();
 sessionDown=true;await page.reload();await page.getByRole('status').filter({hasText:'We couldn’t restore your account'}).waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('busbd_token')),'mobile-session','Network failure deleted the saved session');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Demo Passenger'}).click();await page.waitForURL('**/account');assert.equal(await page.locator('.mobile-connection').count(),0,'An old session warning remained after successful sign-in');
 assert(calls.filter(c=>c.url.includes('/api/')).every(c=>new URL(c.url).origin==='https://busbd-intelligence.onrender.com'));
 assert(calls.some(c=>c.authorization==='Bearer mobile-session'));assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS: mobile navigation, backend URL and JWT, demo sign-in, search, seat hold, booking/cancellation, route/location, tools, AI, four widths, keyboard viewport and session retention during outages.');
 }finally{await browser?.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(e);process.exit(1)});
