import { useEffect, useState } from 'react';
import { Network } from '@capacitor/network';
import { isMobileApp, isNative } from './platform';
import { navigateMobile, tapFeedback } from './device';
import { sessionWarning } from './session';
import type { User } from '../types';
const operational = new Set(['SUPER_ADMIN','OPERATOR_STAFF','FLEET_MANAGER','SUPPORT_AGENT']);
const icons: Record<string,string> = {
 search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 6 6',
 tracking:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM9 10a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
 trips:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 0v3m0 3v2m0 3v3',
 tools:'M5 5h4v4H5V5Zm10 0h4v4h-4V5ZM5 15h4v4H5v-4Zm10 0h4v4h-4v-4',
 account:'M8 8a4 4 0 1 0 8 0 4 4 0 0 0-8 0Zm-4 14v-3a8 8 0 0 1 16 0v3',
 operations:'M4 20V10h4v10m4 0V4h4v16m4 0v-7h3v7',
 driver:'M5 19V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14M5 11h14M8 19v3m8-3v3M8 15h1m6 0h1',
};
function Icon({name}:{name:string}) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]||icons.tools}/></svg>; }
export function closeMobileOverlays() { window.dispatchEvent(new Event('busbd:close-overlays')); }
export function MobileHeader({user,language,toggleLanguage}:{user:User|null;language:string;toggleLanguage:()=>void}) {
 return <header className="mobile-header"><button className="mobile-brand" onClick={()=>{closeMobileOverlays();navigateMobile('/')}} aria-label="BusBD home"><span className="brand-mark"><i/><i/><i/></span><span>BusBD <strong>Intelligence</strong></span></button><button className="mobile-language" onClick={toggleLanguage} aria-label="Change language">{language==='EN'?'বাংলা':'EN'}</button><button className="mobile-profile" aria-label={user?'My account':'Sign in'} onClick={()=>{closeMobileOverlays();navigateMobile(user?'/account':'/login')}}><Icon name="account"/></button></header>;
}
export function MobileNavigation({page,user}:{page:string;user:User|null}) {
 const [open,setOpen]=useState(false);
 useEffect(()=>{const close=()=>setOpen(false);const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('busbd:close-overlays',close);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('busbd:close-overlays',close);window.removeEventListener('keydown',escape)}},[]);
 const navigate=(path:string)=>{closeMobileOverlays();tapFeedback();navigateMobile(path)};
 const tools=(event:string,detail?:string)=>{closeMobileOverlays();window.dispatchEvent(new CustomEvent(event,{detail}));tapFeedback()};
 return <><nav className="mobile-navigation" aria-label="Mobile navigation">
 {[{id:'search',label:'Search',path:'/'},{id:'tracking',label:'Track',path:'/tracking'},{id:'trips',label:'My trips',path:user?'/account':'/trips'}].map(item=><button key={item.id} aria-current={page===item.id||(item.id==='trips'&&page==='account')?'page':undefined} onClick={()=>navigate(item.path)}><Icon name={item.id}/><span>{item.label}</span></button>)}
 <button aria-expanded={open} aria-controls="mobile-tools" onClick={()=>{const next=!open;closeMobileOverlays();setOpen(next);tapFeedback()}}><Icon name="tools"/><span>Tools</span></button>
 {user&&(operational.has(user.role)||user.role==='DRIVER')&&<button aria-current={['operations','driver'].includes(page)?'page':undefined} onClick={()=>navigate(user.role==='DRIVER'?'/driver':'/operations')}><Icon name={user.role==='DRIVER'?'driver':'operations'}/><span>{user.role==='DRIVER'?'Drive':'Admin'}</span></button>}
 </nav>{open&&<div className="mobile-sheet-shade" onClick={event=>{if(event.currentTarget===event.target)setOpen(false)}}><section id="mobile-tools" className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Travel tools"><header><div><span className="eyebrow">BusBD companion</span><h2>Travel tools</h2></div><button aria-label="Close travel tools" onClick={()=>setOpen(false)}>×</button></header><div className="mobile-tool-grid">
 <button onClick={()=>tools('busbd:open-assistant')}><b>✦</b><strong>Ask BusBD</strong><span>Get help with your journey</span></button>
 <button onClick={()=>navigate('/support')}><Icon name="account"/><strong>Support</strong><span>Tickets, refunds and trip problems</span></button>
 <button onClick={()=>tools('busbd:open-feature','compare')}><Icon name="search"/><strong>Compare buses</strong><span>Find the right departure</span></button>
 <button onClick={()=>tools('busbd:open-feature','verify')}><Icon name="trips"/><strong>Verify ticket</strong><span>Check a signed ticket token</span></button>
 <button onClick={()=>tools('busbd:open-guard')}><Icon name="tracking"/><strong>Journey guard</strong><span>Share details and save a contact</span></button>
 <button onClick={()=>navigate(user?'/account':'/login')}><Icon name="account"/><strong>My account</strong><span>Profile and booking history</span></button>
 </div><p className="mobile-sheet-note">Bookings and payments in this portfolio demo are simulated. Driver GPS works while the app is open.</p></section></div>}</>;
}
export function MobileConnectionStatus() {
 const [sessionUnavailable,setSessionUnavailable]=useState(false);
 const [online,setOnline]=useState(navigator.onLine),[warning,setWarning]=useState(sessionWarning);
 useEffect(()=>{
  if(!isMobileApp)return;
  const up=()=>setOnline(true),down=()=>setOnline(false),storage=()=>setWarning(sessionWarning());
  const session=(event:Event)=>setSessionUnavailable(Boolean((event as CustomEvent).detail)),expired=()=>setSessionUnavailable(false);
  window.addEventListener('busbd:session-unavailable',session);window.addEventListener('busbd:session-expired',expired);
  window.addEventListener('online',up);window.addEventListener('offline',down);window.addEventListener('busbd:storage-warning',storage);
  let dispose:(()=>void)|undefined;let active=true;
  if(isNative()){
    void Network.getStatus().then(status=>{if(active)setOnline(status.connected)}).catch(()=>undefined);
    void Network.addListener('networkStatusChange',status=>{setOnline(status.connected);window.dispatchEvent(new Event(status.connected?'online':'offline'))}).then(listener=>{if(active)dispose=()=>{void listener.remove()};else void listener.remove()});
  }
  return()=>{active=false;dispose?.();window.removeEventListener('busbd:session-unavailable',session);window.removeEventListener('busbd:session-expired',expired);window.removeEventListener('online',up);window.removeEventListener('offline',down);window.removeEventListener('busbd:storage-warning',storage)};
 },[]);
 if(!isMobileApp||online&&!warning&&!sessionUnavailable)return null;
 return <div className="mobile-connection" role="status"><span>{!online?'You’re offline. Connect to search, book or refresh tracking.':warning||'We couldn’t restore your account. Your sign-in is saved; retry when the service is available.'}</span>{online&&<button onClick={()=>window.location.reload()}>Retry</button>}</div>;
}
