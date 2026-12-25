import React,{useEffect,useRef,useState} from 'react';
import {feature} from './features.js';
const when=v=>new Date(v).toLocaleString('en-AU',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
const ACTIONS={member_invited:'Invited',member_restored:'Restored access for',role_changed:'Changed the role of',member_removed:'Removed',signin_code_created:'Created a sign-in code for',view_as_started:'Started viewing as',view_as_ended:'Stopped viewing as'};
export function auditText(row,roleLabel){
 if(row.action==='switch_changed'){const [id,state]=String(row.detail).split(' ');return 'Switched '+state+' '+(feature(id)?.label.toLowerCase()||id);}
 return (ACTIONS[row.action]||'Changed')+' '+(row.target_name||'a team member')+(row.action==='role_changed'?', '+String(row.detail).split(' to ').map(roleLabel).join(' to '):row.action==='member_invited'||row.action==='member_restored'?' as '+roleLabel(String(row.detail).slice(3)):'');
}
export const auditOutcome=o=>o==='failed'?'Did not go through':o==='started'?'Not confirmed. Check the member list.':'';
// Loads only when opened, checks the authenticator first, and forgets everything when hidden or offline.
function LogPanel({supabase,workspace,table,id,title,about,empty,noun,render}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const sequence=useRef(0);
 function clear(){++sequence.current;setOpen(false);setRows([]);setBusy(false);setMessage('');}
 useEffect(()=>{const hide=()=>{if(document.visibilityState==='hidden')clear();};window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hide);return()=>{++sequence.current;window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hide);};},[]);
 async function load(){
  const request=++sequence.current,current=()=>sequence.current===request;setBusy(true);setMessage('');
  try{
   const {data:aal,error:ae}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(!current())return;
   if(ae||aal?.currentLevel!=='aal2'){setRows([]);setMessage('Verify with your authenticator to see this.');return;}
   const {data,error}=await supabase.from(table).select('*').eq('workspace_id',workspace).order('occurred_at',{ascending:false}).order('id',{ascending:false}).limit(100);if(!current())return;
   if(error){setRows([]);setMessage(title+' could not be loaded. The database update may not be in place yet.');return;}
   setRows(data||[]);setMessage(data?.length?'Showing the latest '+data.length+' '+noun+(data.length===1?'':'s')+', newest first.':empty);
  }catch{if(current())setMessage(title+' could not be loaded. Please try again.');}
  finally{if(current())setBusy(false);}
 }
 return <section className="panel admin-tool" aria-labelledby={id}><div className="panel-heading"><div><h2 id={id}>{title}</h2><p>{about}</p></div><button type="button" className="secondary-button" aria-expanded={open} onClick={()=>{if(open)clear();else{setOpen(true);load();}}}>{open?'Close':'Open'}<span className="visually-hidden"> {title.toLowerCase()}</span></button></div>
  {open&&<><button type="button" className="text-button" aria-disabled={busy} onClick={()=>!busy&&load()}>Refresh<span className="visually-hidden"> {title.toLowerCase()}</span></button><p role="status">{busy?'Loading…':message}</p>{rows.length>0&&<ol className="member-list">{rows.map(row=>render(row,change=>setRows(rs=>rs.map(r=>r.id===row.id?{...r,...change}:r))))}</ol>}</>}</section>;
}
export default function AdminLogs({supabase,workspace,roleLabel,pageLabel,flash}){
 async function resolve(row,update){
  const resolved=!row.resolved_at;
  try{const {error}=await supabase.rpc('boundary_resolve_error',{p_error:row.id,p_resolved:resolved});if(error)throw error;update({resolved_at:resolved?new Date().toISOString():null});flash(resolved?'Error marked as resolved.':'Error reopened.');}
  catch{flash('That error was not updated. Please try again.');}
 }
 return <>
  <LogPanel supabase={supabase} workspace={workspace} table="client_errors" id="errors-h" title="Error log" noun="error" empty="No errors have been recorded." about="Problems members have run into, recorded automatically. Messages, passwords, codes and travel details are not recorded. Kept for 90 days."
   render={(row,update)=><li key={row.id}><div className="member-info"><strong>{row.message}</strong><span>{row.member_name} on {pageLabel(row.page)}</span><small>{when(row.occurred_at)} · Version {row.app_version} · {row.resolved_at?'Resolved':'Open'}</small></div><div className="member-actions"><button type="button" className="text-button" onClick={()=>resolve(row,update)}>{row.resolved_at?'Reopen':'Mark resolved'}<span className="visually-hidden">: {row.message}, {row.member_name}, {when(row.occurred_at)}</span></button></div></li>}/>
  <LogPanel supabase={supabase} workspace={workspace} table="admin_audit_log" id="audit-h" title="Admin history" noun="action" empty="No administrator actions have been recorded." about="Invitations, role changes, removals, sign-in codes, feature switches and view-as sessions. Entries cannot be edited or deleted here. Kept for 12 months."
   render={row=><li key={row.id}><div className="member-info"><strong>{auditText(row,roleLabel)}</strong><span>By {row.actor_name}</span><small>{when(row.occurred_at)}{row.action==='view_as_ended'&&row.detail?' · '+row.detail:''}{auditOutcome(row.outcome)&&' · '+auditOutcome(row.outcome)}</small></div></li>}/>
 </>;
}
