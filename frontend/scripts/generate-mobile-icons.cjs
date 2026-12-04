const {Resvg}=require('@resvg/resvg-js');
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');
const svg=fs.readFileSync(path.join(root,'resources/mobile-icon.svg'),'utf8');
const foreground=svg.replace('<rect width="108" height="108" fill="#087f5b"/>','');
function png(content,size,file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,new Resvg(content,{fitTo:{mode:'width',value:size}}).render().asPng());}
for(const [density,size,adaptive] of [['mdpi',48,108],['hdpi',72,162],['xhdpi',96,216],['xxhdpi',144,324],['xxxhdpi',192,432]]){
 const dir=path.join(root,'android/app/src/main/res/mipmap-'+density);
 png(svg,size,path.join(dir,'ic_launcher.png'));
 png(svg.replace('<rect width="108" height="108" fill="#087f5b"/>','<circle cx="54" cy="54" r="54" fill="#087f5b"/>'),size,path.join(dir,'ic_launcher_round.png'));
 png(foreground,adaptive,path.join(dir,'ic_launcher_foreground.png'));
}
png(svg,1024,path.join(root,'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'));
const mark=foreground.match(/<g id="bus-mark">([\s\S]*)<\/g>/)[1];
const splash=`<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="#087f5b"/><g transform="translate(1150,1100) scale(4)">${mark}</g><text x="1366" y="1520" text-anchor="middle" font-family="Arial, sans-serif" font-size="60" font-weight="700" fill="white">BusBD Intelligence</text></svg>`;
const ios=path.join(root,'ios/App/App/Assets.xcassets/Splash.imageset');
png(splash,2732,path.join(ios,'splash-2732x2732.png'));
for(const name of ['splash-2732x2732-1.png','splash-2732x2732-2.png'])fs.rmSync(path.join(ios,name),{force:true});
fs.writeFileSync(path.join(ios,'Contents.json'),JSON.stringify({images:[{idiom:'universal',filename:'splash-2732x2732.png',scale:'1x'}],info:{version:1,author:'xcode'}},null,2)+'\n');
const res=path.join(root,'android/app/src/main/res');
for(const dir of fs.readdirSync(res)){if(dir.startsWith('drawable'))fs.rmSync(path.join(res,dir,'splash.png'),{force:true});}
fs.writeFileSync(path.join(res,'drawable/splash.xml'),'<?xml version="1.0" encoding="utf-8"?>\n<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@color/colorPrimary"/><item android:width="108dp" android:height="108dp" android:gravity="center" android:drawable="@drawable/ic_launcher_foreground"/></layer-list>\n');
const vector='<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108"><path android:fillColor="#FFFFFF" android:pathData="M42,23 L66,23 Q78,23 78,35 L78,67 Q78,79 66,79 L42,79 Q30,79 30,67 L30,35 Q30,23 42,23 M35,76 L43,76 L43,85 L35,85 Z M65,76 L73,76 L73,85 L65,85 Z"/><path android:fillColor="#BEEEDD" android:pathData="M41,30 L67,30 Q72,30 72,35 L72,46 Q72,51 67,51 L41,51 Q36,51 36,46 L36,35 Q36,30 41,30"/><path android:strokeColor="#087F5B" android:strokeWidth="3" android:strokeLineCap="round" android:pathData="M54,31 L54,50 M43,58 L65,58 M39,68 L43,68 M65,68 L69,68"/></vector>\n';
fs.writeFileSync(path.join(res,'drawable-v24/ic_launcher_foreground.xml'),vector);
for(const name of ['ic_launcher.xml','ic_launcher_round.xml'])fs.writeFileSync(path.join(res,'mipmap-anydpi-v26',name),'<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/colorPrimary"/><foreground android:drawable="@drawable/ic_launcher_foreground"/></adaptive-icon>\n');
console.log('Generated BusBD icons and launch screens for Android and iOS.');
