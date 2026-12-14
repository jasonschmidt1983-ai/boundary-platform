import React,{useEffect,useRef,useState} from 'react';
import {eligibleAttendees,selectedAttendees} from './afterHours.js';
export default function AttendeePicker({members,selected=[],onChange,includeAdmin=false,disabled=false,roleLabel=r=>r}){
 const [search,setSearch]=useState('');const allRef=useRef(null);
 const eligible=eligibleAttendees(members,includeAdmin).sort((a,b)=>String(a.display_name||a.email||'').localeCompare(String(b.display_name||b.email||''),'en-AU'));
 const ids=selectedAttendees(eligible,selected,true),chosen=new Set(ids),all=eligible.length>0&&ids.length===eligible.length;
 useEffect(()=>{if(allRef.current)allRef.current.indeterminate=ids.length>0&&!all;},[ids.length,all]);
 const matches=eligible.filter(m=>[m.display_name,m.email,roleLabel(m.role)].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase().trim())));
 if(members===null)return <p role="status">Loading team members…</p>;
 if(!eligible.length)return <p>No eligible team members have accounts yet.</p>;
 return <div className="attendee-picker"><div className="attendee-toolbar"><label className="attendee-all"><input ref={allRef} type="checkbox" checked={all} disabled={disabled} onChange={e=>onChange(e.target.checked?eligible.map(m=>m.user_id):[])}/> <strong>Select all</strong></label><span role="status">{ids.length} of {eligible.length} selected</span><button className="text-button" type="button" disabled={disabled||!ids.length} onClick={()=>onChange([])}>Clear selection</button></div><label className="field"><span>Find a team member</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name or role" disabled={disabled}/></label><div className="attendee-grid">{matches.map(m=><label className="attendee-option" key={m.user_id}><input type="checkbox" checked={chosen.has(m.user_id)} disabled={disabled} onChange={e=>onChange(e.target.checked?[...ids,m.user_id]:ids.filter(id=>id!==m.user_id))}/><span><strong>{m.display_name||m.email||'Team member'}</strong><small>{roleLabel(m.role)}</small></span></label>)}</div>{!matches.length&&<p>No matching team members.</p>}<p className="form-help">Select all applies to current eligible members, not future members or just the search results.</p></div>;
}
