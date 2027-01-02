import React,{useEffect,useRef,useState} from 'react';
import {DisplaySettings} from './a11y';
import {IDLE_MS,ACTIVITY_KEY,LOCK_KEY,idleExpired,saveLockHandoff} from './sessionPrivacy.js';
const get=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const put=(k,v)=>{try{localStorage.setItem(k,String(v));}catch{}};
const del=k=>{try{localStorage.removeItem(k);}catch{}};
export default function SessionGuard({supabase,children}){
 const preview=new URLSearchParams(window.location.search).get('preview')==='1';
 const [ready,setReady]=useState(preview||!supabase),[locked,setLocked]=useState(false),[warning,setWarning]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const active=useRef(false),last=useRef(0),lockRef=useRef(false),signout=useRef(null),epoch=useRef(0),warningRef=useRef(false),lockHeading=useRef(null);
 function lock(){
  if(lockRef.current)return;lockRef.current=true;active.current=false;put(LOCK_KEY,'1');warningRef.current=false;setWarning(false);setLocked(true);setPassword('');setMessage('');
  try{window.speechSynthesis?.cancel();}catch{}
  // No service-role calls or network-dependent UI unlock. A failed offline
  // sign-out leaves the local screen locked until a new password sign-in.
  signout.current=supabase.auth.signOut({scope:'local'}).catch(()=>null);
 }
 function staySignedIn(){if(!active.current||lockRef.current)return;if(idleExpired(last.current)){lock();return;}last.current=Date.now();put(ACTIVITY_KEY,last.current);warningRef.current=false;setWarning(false);}
 function check(){if(!active.current||lockRef.current)return;if(idleExpired(last.current)){lock();return;}if(Date.now()-last.current>=IDLE_MS-60000&&!warningRef.current){warningRef.current=true;setWarning(true);}}
 useEffect(()=>{if(locked)lockHeading.current?.focus();},[locked]);
 useEffect(()=>{
  if(preview||!supabase)return;
  let alive=true;
  const observe=(event,session)=>{
   if(!alive||lockRef.current)return;
   if(!session){active.current=false;warningRef.current=false;setWarning(false);if(event==='SIGNED_OUT'){del(ACTIVITY_KEY);}return;}
   if(!active.current){
    active.current=true;last.current=Number(get(ACTIVITY_KEY))||Date.now();
    if(get(LOCK_KEY)==='1'||idleExpired(last.current)){// defer auth API outside auth callback
     queueMicrotask(()=>{if(alive)lock();});return;
    }
    put(ACTIVITY_KEY,last.current);
   }
  };
  const {data:{subscription}}=supabase.auth.onAuthStateChange(observe);
  supabase.auth.getSession().then(({data,error})=>{if(!alive)return;if(get(LOCK_KEY)==='1'){lock();}else if(error){setMessage('Unable to check your session.');}else{observe('INITIAL_SESSION',data.session);check();}setReady(true);}).catch(()=>{if(alive){if(get(LOCK_KEY)==='1')lock();setReady(true);}});
  const activity=e=>{if(!e.isTrusted||!active.current||lockRef.current||document.visibilityState==='hidden')return;if(idleExpired(last.current)){lock();return;}staySignedIn();};
  const visibility=()=>{if(document.visibilityState==='visible')check();};
  const storage=e=>{if(e.key===LOCK_KEY&&e.newValue==='1'&&!lockRef.current){lock();return;}if(e.key===ACTIVITY_KEY&&active.current&&!lockRef.current){const t=Number(e.newValue);if(Number.isFinite(t)&&t>last.current&&t<=Date.now()){last.current=t;warningRef.current=false;setWarning(false);}}};
  for(const e of ['pointerdown','keydown','touchstart','wheel','click','input'])window.addEventListener(e,activity,{passive:true});
  window.addEventListener('storage',storage);window.addEventListener('focus',check);document.addEventListener('visibilitychange',visibility);
  const timer=setInterval(check,1000);
  return()=>{alive=false;subscription.unsubscribe();clearInterval(timer);for(const e of ['pointerdown','keydown','touchstart','wheel','click','input'])window.removeEventListener(e,activity);window.removeEventListener('storage',storage);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',visibility);};
 },[supabase,preview]);
 async function unlock(e){
  e.preventDefault();if(busy)return;setBusy(true);setMessage('');
  try{await signout.current;const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error||!data?.session)throw Error('Sign-in failed');last.current=Date.now();put(ACTIVITY_KEY,last.current);del(LOCK_KEY);active.current=true;lockRef.current=false;setPassword('');epoch.current++;setLocked(false);}
  catch{setPassword('');setMessage('Could not sign in. Check your details and internet connection. Contact your administrator if you need account recovery.');}finally{setBusy(false);}
 }
 async function forgot(){
  if(busy)return;const em=email.trim();if(!em){setMessage('Enter your email address first, then choose Forgot password.');return;}
  setBusy(true);setMessage('');
  try{
   await signedOut();
   const {error}=await supabase.auth.resetPasswordForEmail(em,{redirectTo:window.location.origin+window.location.pathname});if(error)throw error;
   leaveLock(em,true);
  }catch{setMessage('Could not send a reset email. Check your email address and internet connection, then try again.');}finally{setBusy(false);}
 }
 // For a code the administrator sent by text or WhatsApp. Nothing is sent from here.
 async function haveCode(){
  if(busy)return;setBusy(true);setMessage('');
  try{await signedOut();leaveLock(email.trim(),false);}
  catch{setMessage('Could not open the code screen. Close Boundary, open it again and try once more.');}finally{setBusy(false);}
 }
 // Never leave the lock screen unless this device is truly signed out.
 async function signedOut(){await signout.current;const {data}=await supabase.auth.getSession();if(data?.session)throw Error('still signed in');}
 function leaveLock(em,sent){saveLockHandoff(sessionStorage,em,sent);del(LOCK_KEY);del(ACTIVITY_KEY);lockRef.current=false;active.current=false;setPassword('');epoch.current++;setLocked(false);}
 if(!ready)return <main className="auth-screen"><section className="auth-card"><h1>Checking secure session</h1><p role="status">Checking your sign-in…</p></section></main>;
 if(locked)return <main className="auth-screen"><div className="auth-tools"><DisplaySettings/></div><form className="auth-card" onSubmit={unlock}><h1 ref={lockHeading} tabIndex={-1}>Boundary is locked</h1><p>For your team's privacy, the app locks after 15 minutes without activity. Sign in again to continue. Administrator verification may also be required.</p><label className="field">Email address<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>{message&&<p role="alert">{message}</p>}<button className="primary-button full" disabled={busy}>{busy?'Signing in…':'Sign in again'}</button><button type="button" className="text-button forgot-link" onClick={forgot} disabled={busy}>Forgot password?</button><button type="button" className="text-button forgot-link" onClick={haveCode} disabled={busy}>I have a sign-in code</button><p className="form-help">An internet connection is required. Unsaved changes are not retained.</p></form></main>;
 return <React.Fragment key={epoch.current}>{warning&&<section className="idle-warning" aria-label="Session timeout warning"><p role="alert">Boundary will lock within one minute unless you continue using it.</p><button type="button" className="primary-button" onClick={staySignedIn}>Stay signed in</button></section>}{children}</React.Fragment>;
}
