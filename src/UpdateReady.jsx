import React,{useEffect,useState} from 'react';
import {buildName,isNewer} from './updateCheck.js';
const EVERY=10*60*1000;
const running=()=>buildName(document.querySelector('script[type="module"][src]')?.src);
// Says when a newer Boundary is out. It never reloads by itself: someone may be halfway through a form.
export default function UpdateReady(){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{
  let on=true;
  const check=async()=>{
   if(document.visibilityState!=='visible'||!navigator.onLine||!running())return;
   try{const r=await fetch('./index.html?check='+Date.now(),{cache:'no-store'});const live=r.ok&&buildName(await r.text());if(on&&live)setReady(isNewer(running(),live));}catch{/* no signal: try again later */}
  };
  check();const timer=setInterval(check,EVERY);
  document.addEventListener('visibilitychange',check);window.addEventListener('online',check);
  return()=>{on=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('online',check);};
 },[]);
 return <><div className="visually-hidden" role="status">{ready?'A new version of Boundary is ready. The Update now button is at the start of the page.':''}</div>
  {ready&&<section className="update-ready" aria-label="Boundary update"><p><strong>Update ready</strong> <span>Finish anything you are typing first.</span></p><button type="button" className="primary-button" onClick={()=>{setBusy(true);window.location.reload();}}>{busy?'Updating…':'Update now'}</button></section>}</>;
}
