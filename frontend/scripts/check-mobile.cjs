const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');const read=f=>fs.readFileSync(path.join(root,f),'utf8');
for(const platform of ['android/app/src/main/assets','ios/App/App']){
 const config=JSON.parse(read(platform+'/capacitor.config.json'));
 assert.equal(config.appId,'com.azizulhakim.busbd');assert.equal(config.appName,'BusBD Intelligence');
 assert(!config.server?.url,'Native apps must bundle their UI, rather than load a remote website');
 assert.equal(config.plugins.CapacitorHttp.enabled,true);assert.equal(config.plugins.Keyboard.resize,'native');assert.equal(config.plugins.SystemBars.insetsHandling,'css');assert.equal(config.loggingBehavior,'none');
 const html=read(platform+'/public/index.html');assert(html.includes('viewport-fit=cover'));
 const bundle=read(platform+'/public'+html.match(/src="(\/assets\/[^\"]+\.js)"/)[1]);
 assert(bundle.includes('https://busbd-intelligence.onrender.com'));
 assert(!/gsk_[A-Za-z0-9]{20,}/.test(bundle),'An AI key must never be bundled');
}
const android=read('android/app/src/main/AndroidManifest.xml');assert(android.includes('ACCESS_FINE_LOCATION'));assert(android.includes('ACCESS_COARSE_LOCATION'));assert(!android.includes('ACCESS_BACKGROUND_LOCATION'));assert(android.includes('android:allowBackup="false"'));assert(android.includes('android:usesCleartextTraffic="false"'));
const ios=read('ios/App/App/Info.plist');assert(ios.includes('NSLocationWhenInUseUsageDescription'));assert(!ios.includes('<string>location</string>'));assert(read('ios/App/App.xcodeproj/project.pbxproj').includes('PrivacyInfo.xcprivacy in Resources'));
console.log('PASS: bundled mobile UI, HTTPS backend, native transport, foreground-only permissions, branding, privacy manifest and no embedded AI keys.');
