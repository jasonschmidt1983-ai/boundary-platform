import React,{useEffect,useRef,useState} from 'react';
import {ReadAloud} from './a11y';
import Fold from './Fold.jsx';
import {countOf} from './afterHours.js';
import {newRoomPlan,editRoomPlan,moveRoomMember,validateRoomPlan,roomPlanPayload,roomSpokenText} from './roomAllocations.js';
import {reviewDue} from './sessionPrivacy.js';
import {scopedRecords,scopeCompetitionId,competitionName} from './competitionScope.js';

export default function RoomAllocations({supabase,workspace,role,competitions=[],scope='all',fold}){
 const [data,setData]=useState(null),[draft,setDraft]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[ready,setReady]=useState(false);
 const seq=useRef(0),active=useRef(true),saveLock=useRef(false);
 const admin=role==='admin'&&data?.editable;
 function clear(){++seq.current;setData(null);setDraft(null);setReady(false);setMessage('');try{window.speechSynthesis?.cancel();}catch{}}
 async function load(){
  if(!active.current||!navigator.onLine||document.visibilityState==='hidden')return;
  const n=++seq.current;
  try{
   const {data:result,error}=await supabase.rpc('boundary_room_plans',{p_workspace:workspace});
   if(!active.current||seq.current!==n||document.visibilityState==='hidden')return;
   if(error||!result){setData(null);setDraft(null);setMessage('Accommodation allocations are unavailable. Connect online or ask your administrator.');return;}
   setData(result);setMessage('');
   if(!result.editable)setDraft(null);
  }catch{if(active.current&&seq.current===n){setData(null);setDraft(null);setMessage('Accommodation allocations could not be refreshed.');}}
  finally{if(active.current&&seq.current===n)setReady(true);}
 }
 useEffect(()=>{
  active.current=true;load();
  const hidden=()=>{if(document.visibilityState==='hidden')clear();else load();};
  const timer=setInterval(()=>{if(document.visibilityState==='visible')load();},30000);
  window.addEventListener('offline',clear);window.addEventListener('online',load);document.addEventListener('visibilitychange',hidden);
  return()=>{active.current=false;++seq.current;clearInterval(timer);window.removeEventListener('offline',clear);window.removeEventListener('online',load);document.removeEventListener('visibilitychange',hidden);};
 },[workspace,role]);
 function field(name,value){setDraft(d=>({...d,[name]:value}));}
 function patchRoom(key,patch){setDraft(d=>({...d,rooms:d.rooms.map(r=>r.key===key?{...r,...patch}:r)}));}
 function addRoom(){setDraft(d=>({...d,rooms:[...d.rooms,{key:crypto.randomUUID(),label:'Room '+(Math.max(0,...d.rooms.map(r=>Number(r.label.match(/^Room (\d+)$/)?.[1])||0))+1),hotel_room_number:'',capacity:2,occupants:[]}]}));}
 async function save(e){
  e.preventDefault();if(!admin||!draft||saveLock.current)return;
  const invalid=validateRoomPlan(draft);if(invalid){setMessage(invalid);return;}
  if(draft.published&&!window.confirm('Publish these room assignments to the people sharing each room? Managers and coaches can view all rooms.'))return;
  saveLock.current=true;setBusy(true);setMessage('');
  try{
   const {data:result,error}=await supabase.rpc('boundary_save_room_plan',{p_workspace:workspace,p_stay:draft.id,p_revision:draft.revision,p_plan:roomPlanPayload(draft)});
   if(!active.current)return;
   if(error||!result){setMessage(error?.message||'Save not confirmed. Refresh before retrying.');return;}
   setDraft(null);await load();
  }catch{if(active.current)setMessage('Save not confirmed. Refresh before retrying.');}finally{saveLock.current=false;if(active.current)setBusy(false);}
 }
 async function notifyRoom(stay){
  if(!admin||busy||!stay.published||!stay.rooms.some(r=>r.occupants.length)||!navigator.onLine||!window.confirm('Send a generic update to assigned occupants of this published stay only? No room details are included.'))return;
  setBusy(true);setMessage('');try{const {data:result,error}=await supabase.functions.invoke('boundary-push',{body:{action:'notify',kind:'accommodation',workspace_id:workspace,stay_id:stay.id}});if(active.current)setMessage(error||result?.error||!result?'Accommodation alert not confirmed.':'Accommodation alert sent to '+result.sent+' subscribed devices.');}catch{if(active.current)setMessage('Accommodation alert not confirmed.');}finally{if(active.current)setBusy(false);}
 }
 async function remove(stay){
  if(!admin||saveLock.current||!window.confirm('Remove this accommodation stay and all its room assignments?'))return;
  saveLock.current=true;setBusy(true);
  try{
   const {data:result,error}=await supabase.rpc('boundary_save_room_plan',{p_workspace:workspace,p_stay:stay.id,p_revision:stay.revision,p_plan:null});
   if(!active.current)return;if(error||!result){setMessage('Removal not confirmed. Refresh before retrying.');return;}setDraft(null);await load();
  }catch{if(active.current)setMessage('Removal not confirmed.');}finally{saveLock.current=false;if(active.current)setBusy(false);}
 }
 const names=new Map((data?.members||[]).map(m=>[m.id,m.name]));
 const stays=scopedRecords(data?.stays||[],scope);
 return <Fold {...fold} className="panel room-panel" title={data?.full_access?'Accommodation room allocations':'My accommodation'} summary={message||(!ready?'Checking room access…':stays.length?countOf(stays.length,'stay')+', '+countOf(stays.reduce((n,s)=>n+s.rooms.length,0),'room'):'None yet')}>
 <div className="panel-heading"><div><p>{data?.full_access?'Room plans are private to authorised staff and assigned travellers.':'Only published rooms you are assigned to appear here.'}</p></div><div className="heading-actions"><button type="button" className="secondary-button" onClick={load}>Refresh rooms</button>{admin&&!draft&&<button type="button" className="primary-button" onClick={()=>{setDraft(newRoomPlan(scopeCompetitionId(scope)));setMessage('');}}>Add accommodation</button>}</div></div>
 <p role="status">{message||(!ready?'Checking room access…':'')}</p>
 {data&&stays.length===0&&!draft&&<p>{data.full_access?'No accommodation stays yet.':'No published room allocation is available for you.'}</p>}
 {stays.map(stay=><article className="room-stay" key={stay.id}><div className="panel-heading"><div><h3>{stay.label}</h3><p>{competitionName(stay.competition_id,competitions)}</p><p>Check in {stay.check_in} · Check out {stay.check_out}</p>{data.full_access&&<p>{stay.published?'Published':'Draft (staff only)'}{admin&&stay.review_on?' · Review '+stay.review_on+(reviewDue(stay.review_on)?' (due)':''):''}</p>}</div>{admin&&!draft&&<div className="heading-actions"><button type="button" className="text-button" onClick={()=>{setDraft(editRoomPlan(stay));setMessage('');}}>Edit allocation <span className="visually-hidden">{stay.label}</span></button>{stay.published&&stay.rooms.some(r=>r.occupants.length>0)&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>notifyRoom(stay)}>Notify assigned occupants <span className="visually-hidden">{stay.label}</span></button>}<button type="button" className="text-button danger-text" disabled={busy} onClick={()=>remove(stay)}>Remove <span className="visually-hidden">{stay.label}</span></button></div>}</div>
 <div className="room-grid">{stay.rooms.map(room=><section className="room-card" key={room.id}><h4>{room.label}</h4>{Object.hasOwn(room,'hotel_room_number')&&<p><strong>Hotel room number:</strong> {room.hotel_room_number||'Not yet confirmed'}</p>}{data.full_access&&<p>{room.occupants.length} of {room.capacity} occupied</p>}<ul>{room.occupants.map((o,i)=><li key={i}>{o.name}{o.is_self?' (you)':''}</li>)}</ul>{!room.occupants.length&&<p>Unallocated</p>}<ReadAloud label={'Read '+room.label+' aloud'} getText={()=>roomSpokenText(room)}/></section>)}</div></article>)}
 {admin&&draft&&<form className="form-stack room-editor" onSubmit={save}><h3>{draft.id?'Edit accommodation':'New accommodation'}</h3><p>Keep generic allocation labels separate from actual hotel room numbers. Administrators and managers can see all hotel room numbers. Assigned occupants can see their own number once published. Never enter booking references or door codes. Only assign current Boundary members.</p><label className="field">Tournament or series<select value={draft.competition_id||''} onChange={e=>field('competition_id',e.target.value)}><option value="">Standalone record</option>{competitions.map(c=><option key={c.id} value={c.id}>{c.title}{c.archived?' (archived)':''}</option>)}</select></label><label className="field">Accommodation stay name<input required maxLength={120} value={draft.label} onChange={e=>field('label',e.target.value)}/></label><div className="form-row"><label className="field">Check-in date<input type="date" required value={draft.check_in} onChange={e=>field('check_in',e.target.value)}/></label><label className="field">Check-out date<input type="date" required value={draft.check_out} onChange={e=>field('check_out',e.target.value)}/></label></div><label className="field">Review date (optional)<input type="date" min={draft.check_out||undefined} value={draft.review_on||''} onChange={e=>field('review_on',e.target.value)}/></label>
 <div className="room-grid">{draft.rooms.map(r=><fieldset className="room-card" key={r.key}><legend>{r.label||'Room'}</legend><label className="field">Room label<input required maxLength={80} value={r.label} onChange={e=>patchRoom(r.key,{label:e.target.value})}/></label><label className="field">Hotel room number (shared with assigned occupants on publication)<input maxLength={16} autoComplete="off" placeholder="e.g. 204A" value={r.hotel_room_number||''} onChange={e=>patchRoom(r.key,{hotel_room_number:e.target.value})}/></label><label className="field">Maximum occupants<input type="number" required min={Math.max(1,r.occupants.length)} max={20} step={1} value={r.capacity} onChange={e=>patchRoom(r.key,{capacity:e.target.value===''?'':Number(e.target.value)})}/></label><p>{r.occupants.length} allocated · {Math.max(0,Number(r.capacity)-r.occupants.length)} vacant</p><ul>{r.occupants.map(id=><li key={id}>{names.get(id)||'Account no longer available'}</li>)}</ul><button type="button" className="text-button danger-text" onClick={()=>{if(!r.occupants.length||window.confirm('Remove this room and unassign its occupants?'))setDraft(d=>({...d,rooms:d.rooms.filter(x=>x.key!==r.key)}));}}>Remove room</button></fieldset>)}</div><button type="button" className="secondary-button" disabled={draft.rooms.length>=100} onClick={addRoom}>Add room</button>
 <h4>Assign or move team members</h4><p>{data.members.filter(m=>!draft.rooms.some(r=>r.occupants.includes(m.id))).length} current members unallocated</p><div className="room-assignments">{data.members.map(m=><label className="field" key={m.id}>{m.name}<select value={draft.rooms.find(r=>r.occupants.includes(m.id))?.key||''} onChange={e=>setDraft(d=>moveRoomMember(d,m.id,e.target.value))}><option value="">Unallocated</option>{draft.rooms.map(r=><option key={r.key} value={r.key} disabled={!r.occupants.includes(m.id)&&r.occupants.length>=Number(r.capacity)}>{r.label}{r.hotel_room_number?' · Hotel room '+r.hotel_room_number:''} ({r.occupants.length}/{r.capacity})</option>)}</select></label>)}</div>
 <label className="check-row"><input type="checkbox" checked={draft.published} onChange={e=>field('published',e.target.checked)}/> Publish to assigned travellers (leave unchecked for a staff-only draft)</label>
 <div className="heading-actions"><button className="primary-button" disabled={busy}>{busy?'Saving…':'Save allocation'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setDraft(null);setMessage('');}}>Cancel</button></div><p role="status">{message}</p></form>}
 {admin&&data.audit.length>0&&<details><summary>Room allocation change history</summary><ul>{data.audit.map((a,i)=><li key={i}>{new Date(a.occurred_at).toLocaleString('en-AU')} · {a.action.replaceAll('_',' ')} · {names.get(a.actor_id)||'Administrator or maintenance'} · Stay {a.stay_id.slice(0,8)}</li>)}</ul></details>}
 </Fold>;
}
