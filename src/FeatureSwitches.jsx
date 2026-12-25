import React,{useState} from 'react';
import {FEATURES,feature,isOff} from './features.js';
export function FeatureOff({id,level=2}){
 const f=feature(id),H='h'+level;
 return <section className="panel feature-off"><H>{f.label} {id==='push'||id==='scores'||id==='announcements'?'are':'is'} switched off for now</H><p>{f.notice}</p></section>;
}
export const AdminOffNote=({id})=><p className="offline-banner"><strong>{feature(id).label}: switched off for members.</strong> Only administrators can see this. Turn it back on in Manage access.</p>;
export default function FeatureSwitches({supabase,workspace,switches,onChanged,flash}){
 const [busy,setBusy]=useState('');
 async function change(f,enabled){
  if(busy)return;
  if(!enabled&&!window.confirm('Switch off '+f.label.toLowerCase()+' for all members? You can turn it back on at any time.'))return;
  setBusy(f.id);
  try{
   const {error}=await supabase.rpc('boundary_set_switch',{p_workspace:workspace,p_feature:f.id,p_enabled:enabled});
   if(error)flash('That switch was not changed. Please try again.');
   else{onChanged(f.id,enabled);flash(f.label+(enabled?' switched on.':' switched off.'));}
  }catch{flash('That switch was not confirmed. Refresh before trying again.');}
  finally{setBusy('');}
 }
 return <section className="panel admin-tool" aria-labelledby="switches-h"><div className="panel-heading"><div><h2 id="switches-h">Feature switches</h2><p>Turn a feature off for members if something goes wrong. They see a plain notice, not an error. You keep access, so you can fix it. Open apps catch up within about a minute.</p></div></div>
  <ul className="member-list">{FEATURES.map(f=>{const on=!isOff(switches,f.id);return <li key={f.id}><div className="member-info"><strong id={'sw-'+f.id}>{f.label}</strong><small id={'swd-'+f.id}>{f.help}</small></div>
   <button type="button" role="switch" className={'feature-switch'+(on?' is-on':'')} aria-checked={on} aria-labelledby={'sws-'+f.id+' sw-'+f.id} aria-describedby={'swd-'+f.id} aria-disabled={!!busy} onClick={()=>change(f,!on)}><span className="feature-switch-track" aria-hidden="true"/><span id={'sws-'+f.id}>{on?'On':'Off'}</span></button></li>;})}</ul></section>;
}
