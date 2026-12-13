import React,{useState,useEffect,useRef} from 'react';
import {auditColumns,auditDescription,auditPerson} from './travelAudit.js';
export default function TravelAudit({supabase,workspace,members,allowed}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const sequence=useRef(0);
 function clear(){++sequence.current;setOpen(false);setRows([]);setBusy(false);setMessage('');}
 useEffect(()=>{if(!allowed)clear();},[allowed]);
 useEffect(()=>{const hide=()=>{if(document.visibilityState==='hidden')clear();};window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hide);return()=>{++sequence.current;window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hide);};},[]);
 async function load(){if(!allowed||!navigator.onLine||document.visibilityState==='hidden')return;const request=++sequence.current;setBusy(true);setMessage('');setRows([]);
 try{
  const {data:assurance,error:ae}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if(ae||assurance?.currentLevel!=='aal2'||assurance?.nextLevel!=='aal2'){if(sequence.current===request)setMessage('Administrator authenticator verification is required to view the audit history.');return;}
  const {data,error}=await supabase.from('travel_audit_log').select(auditColumns).eq('workspace_id',workspace).order('occurred_at',{ascending:false}).order('id',{ascending:false}).limit(100);
  if(sequence.current!==request)return;
  if(error){setMessage('Audit history is unavailable. The staging database may not yet be configured.');return;}
  setRows(data||[]);setMessage(data?.length?'Showing the latest '+data.length+' recorded changes.':'No audit changes are visible.');
 }catch{if(sequence.current===request)setMessage('Audit history could not be refreshed.');}
 finally{if(sequence.current===request)setBusy(false);}
 }
 if(!allowed)return null;
 return <section className="panel" aria-labelledby="travel-audit-h"><div className="panel-heading"><div><h2 id="travel-audit-h">Travel audit history</h2><p>Administrator-only, with authenticator verification. Records who changed travel information and permissions, not the private details themselves.</p></div><button type="button" className="secondary-button" aria-expanded={open} onClick={()=>{if(open)clear();else{setOpen(true);load();}}}>{open?'Close history':'View history'}</button></div>{open&&<><button type="button" className="secondary-button" disabled={busy} onClick={load}>Refresh history</button><p role="status">{busy?'Loading audit history…':message}</p>{rows.length>0&&<ol className="member-list">{rows.map(row=><li key={row.id}><div className="member-info"><strong>{auditDescription(row)}</strong><span>{auditPerson(row.actor_id,members)} · {new Date(row.occurred_at).toLocaleString('en-AU')}</span>{row.itinerary_id&&<small>Itinerary {row.itinerary_id.slice(0,8)}</small>}{row.item_id&&<small>Step {row.item_id.slice(0,8)}</small>}{row.affected_user_id&&<small>Traveller: {auditPerson(row.affected_user_id,members)}</small>}</div></li>)}</ol>}<p className="form-help">This is a change history, not a record of every view or screenshot. No audit records are stored offline.</p></>}</section>;
}
