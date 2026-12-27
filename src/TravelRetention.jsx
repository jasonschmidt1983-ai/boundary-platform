import React,{useState} from 'react';
import Fold from './Fold.jsx';
import {retentionDate,reviewDue} from './sessionPrivacy.js';
export default function TravelRetention({supabase,workspace,itineraries,onSaved,fold}){
 const [id,setId]=useState(''),[end,setEnd]=useState(''),[days,setDays]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const configured=itineraries.every(it=>Object.hasOwn(it,'review_on'));
 const due=itineraries.filter(it=>reviewDue(it.review_on));
 const selected=itineraries.find(it=>it.id===id);
 const date=retentionDate(end,days);
 async function save(e){
  e.preventDefault();if(busy||!selected||!date||!configured)return;setBusy(true);setMessage('');
  try{const {data:aal,error:ae}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(ae||aal?.currentLevel!=='aal2'||aal?.nextLevel!=='aal2')throw Error('Administrator authenticator verification required.');
   let q=supabase.from('travel_itineraries').update({review_on:date}).eq('workspace_id',workspace).eq('id',id);
   q=selected.review_on?q.eq('review_on',selected.review_on):q.is('review_on',null);
   const {data,error}=await q.select('id');if(error)throw Error('Review date could not be saved. Check staging permissions.');if(data?.length!==1)throw Error('This record has changed. Refresh before retrying.');setMessage('Review date saved. No information deleted.');await onSaved?.();
  }catch(err){setMessage(err.message);}finally{setBusy(false);}
 }
 return <Fold {...fold} className="panel" title="Travel retention review" summary={configured?due.length+' due for review':undefined}><p>Set a review date after travel ends. Boundary flags records for review; it never automatically deletes them.</p>{!configured?<p>Retention requires the staging database upgrade.</p>:<><p>{due.length} due for review · {itineraries.filter(it=>!it.review_on).length} without a review date</p>{itineraries.length>0&&<ul className="member-list">{itineraries.map(it=><li key={it.id}><div className="member-info"><strong>{it.title}</strong><span>{it.review_on?'Review '+it.review_on+(reviewDue(it.review_on)?' · Due':''):'No review date'}</span></div></li>)}</ul>}<form className="form-stack" onSubmit={save}><label className="field">Itinerary<select required value={id} onChange={e=>setId(e.target.value)}><option value="">Choose itinerary</option>{itineraries.map(it=><option key={it.id} value={it.id}>{it.title}</option>)}</select></label><label className="field">Last travel date<input required type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><label className="field">Review after<select required value={days} onChange={e=>setDays(e.target.value)}><option value="">Choose period</option><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option></select></label>{date&&<p>Review date: {date}</p>}<button className="primary-button" disabled={busy||!selected||!date}>{busy?'Saving…':'Save review date'}</button></form><p role="status">{message}</p><p className="form-help">Review any recordkeeping or safeguarding obligations before deleting. Use the existing itinerary deletion control only after reviewing the record.</p></>}</Fold>;
}
