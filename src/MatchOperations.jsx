import React,{useState} from 'react';
import {ReadAloud} from './a11y';
import {blankScore,scoreForm,scorePayload,ballsToOvers,spokenScore,competitionPayload} from './matchOperations.js';
import {useLiveScore,spokenLive,scoresLink} from './liveScore.js';
const blankCompetition=()=>({title:'',location:'',kind:'tournament',start_date:'',end_date:''});
const kinds={tournament:'Tournament',series:'Interstate series',practice:'Practice series',community:'Community event',other:'Other'};
const Field=({label,children})=><label className="field"><span>{label}</span>{children}</label>;
export function CompetitionDirectory({competitions,fixtures,isManager,supabase,workspace,onSaved,ready,demo=false}){
 const [editing,setEditing]=useState(null),[form,setForm]=useState(blankCompetition),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const begin=c=>{setEditing(c||{});setForm(c?{title:c.title,location:c.location||'',kind:c.kind,start_date:c.start_date||'',end_date:c.end_date||''}:blankCompetition());setMessage('');};
 const field=(k,v)=>setForm(f=>({...f,[k]:v}));
 async function save(e){e.preventDefault();if(busy||!isManager||!ready)return;setBusy(true);setMessage('');
   try{const payload=competitionPayload(form);
     if(demo){setMessage('Demo only. Tournament validated, nothing saved.');return;}
     const q=editing.id?supabase.from('boundary_competitions').update({...payload,revision:editing.revision+1}).eq('id',editing.id).eq('workspace_id',workspace).eq('revision',editing.revision).select('id'):supabase.from('boundary_competitions').insert({...payload,workspace_id:workspace}).select('id');
     const {data,error}=await q;if(error)throw error;if(data.length!==1)throw Error('Record changed. Close and reopen the editor.');
     setEditing(null);setMessage('Tournament saved.');await onSaved?.();
   }catch(err){setMessage(err.message||'Unable to save tournament.');}finally{setBusy(false);}
 }
 async function archive(c){if(busy||!isManager||demo||!ready)return;setBusy(true);setMessage('');try{const {data,error}=await supabase.from('boundary_competitions').update({archived:!c.archived,revision:c.revision+1}).eq('id',c.id).eq('workspace_id',workspace).eq('revision',c.revision).select('id');if(error)throw error;if(data.length!==1)throw Error('Record changed. Refresh and try again.');setMessage(c.archived?'Tournament restored.':'Tournament archived. Matches retained.');await onSaved?.();}catch(err){setMessage(err.message||'Unable to update tournament.');}finally{setBusy(false);}}
 return <section className="panel" aria-labelledby="comp-dir-h"><div className="panel-heading"><div><h2 id="comp-dir-h">Tournaments and series</h2><p>Independent records for competitions, tours, practice series and community events. Standalone matches need no tournament.</p></div>{ready&&isManager&&<button type="button" className="primary-button" disabled={busy} onClick={()=>begin(null)}>New tournament</button>}</div>
 {!ready?<p>Additional tournament management is not configured on this database yet. The existing campaign and travel plan are still available.</p>:<>
 {competitions.length?<ul className="member-list">{competitions.map(c=><li key={c.id}><div className="member-info"><strong>{c.title}{c.archived?' (archived)':''}</strong><span>{kinds[c.kind]||c.kind} · {fixtures.filter(f=>f.competition_id===c.id).length} matches</span><small>{[c.start_date,c.end_date,c.location].filter(Boolean).join(' · ')}</small></div>{isManager&&!demo&&<div className="member-actions"><button type="button" className="text-button" disabled={busy} onClick={()=>begin(c)}>Edit <span className="visually-hidden">{c.title}</span></button><button type="button" className="text-button" disabled={busy} onClick={()=>archive(c)}>{c.archived?'Restore':'Archive'} <span className="visually-hidden">{c.title}</span></button></div>}</li>)}</ul>:<p>No additional tournaments have been created.</p>}
 {editing&&<form className="form-stack" onSubmit={save}><Field label="Tournament name"><input required maxLength={120} value={form.title} onChange={e=>field('title',e.target.value)}/></Field><Field label="Type"><select value={form.kind} onChange={e=>field('kind',e.target.value)}>{Object.entries(kinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field><Field label="Location"><input maxLength={200} value={form.location} onChange={e=>field('location',e.target.value)}/></Field><Field label="Start date"><input type="date" value={form.start_date} onChange={e=>field('start_date',e.target.value)}/></Field><Field label="End date"><input type="date" value={form.end_date} onChange={e=>field('end_date',e.target.value)}/></Field><button className="primary-button" disabled={busy}>{busy?'Saving…':'Save tournament'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>setEditing(null)}>Cancel</button></form>}</>}
 <p role="status">{message}</p></section>;
}
const clock=d=>d.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
const ScoreSide=({name,runs,wickets,balls,empty})=><div className="score-side"><h3>{name}</h3>{empty?<p>{empty}</p>:<><p className="score-number"><span aria-hidden="true">{wickets}/{runs}</span><span className="visually-hidden">{runs} runs for {wickets} wickets</span></p><p>{ballsToOvers(balls)} overs</p></>}</div>;
function LiveScore({live}){
 const {score,checked,failed}=live;
 if(!score)return failed?<p>The PlayHQ score is not available right now. Boundary will keep trying.</p>:null;
 if(!score.started)return <p>PlayHQ has no score for this match yet. Checked {clock(checked)}.</p>;
 return <><div className="score-pair">{score.sides.map(s=><ScoreSide key={s.id} {...s} empty={s.batted?'':score.final?'Did not bat':'Yet to bat'}/>)}</div>{score.result&&<p className="score-outcome"><strong>{score.result}</strong></p>}<p>{failed?'Cannot reach PlayHQ. This score is from ':'From PlayHQ. It can run a few minutes behind. Checked '}{clock(checked)}.</p><ReadAloud label="Read PlayHQ score aloud" getText={()=>spokenLive(score)}/></>;
}
export function MatchScore({fixture,isManager,supabase,workspace,onSaved,demo=false}){
 const ready=Object.hasOwn(fixture,'score_revision');
 const [editing,setEditing]=useState(false),[form,setForm]=useState(()=>scoreForm(fixture)),[revision,setRevision]=useState(fixture.score_revision),[originalStatus,setOriginalStatus]=useState(fixture.status),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const live=useLiveScore(demo?null:fixture),showLive=!!live.score?.started;
 const score=fixture.score_state==='live'||fixture.score_state==='final';
 const field=(k,v)=>setForm(f=>({...f,[k]:v}));
 function begin(){setForm(scoreForm(fixture));setRevision(fixture.score_revision);setOriginalStatus(fixture.status);setEditing(true);setMessage('');}
 async function save(e){e.preventDefault();if(busy||!ready||!isManager)return;setBusy(true);setMessage('');
 try{const fields=scorePayload(form);if(originalStatus==='cancelled'||(originalStatus==='completed'&&fields.score_state==='live'))throw Error('Completed matches can only have final results corrected. Cancelled matches cannot be scored.');
 if(demo){setMessage('Demo only. Score validated; nothing saved.');return;}
 const payload={...fields,score_revision:revision+1,...(fields.score_state==='final'?{status:'completed'}:{})};
 const {data,error}=await supabase.from('tournament_fixtures').update(payload).eq('workspace_id',workspace).eq('id',fixture.id).eq('score_revision',revision).eq('status',originalStatus).select('id');
 if(error)throw error;if(data.length!==1)throw Error('Score or match status has changed. Cancel and reopen the editor.');
 setEditing(false);setMessage('Score published to Boundary.');await onSaved?.();
 }catch(err){setMessage(err.message||'Unable to save score.');}finally{setBusy(false);}
 }
 return <section className="panel boundary-score" aria-label="Match score"><div className="panel-heading"><div><h2>Match score</h2><p>{showLive?(live.score.final?'Final result':'In progress'):score?(fixture.score_state==='final'?'Final result':'In progress')+' · Manually recorded in Boundary':'No score published yet'}</p></div>{ready&&isManager&&fixture.status!=='cancelled'&&!editing&&<button type="button" className="primary-button" onClick={begin}>{score?'Update score':'Enter score'}</button>}</div>
 {!demo&&<><LiveScore live={live}/><p className="visually-hidden" role="status">{showLive?spokenLive(live.score):''}</p></>}
 {showLive&&score&&<h3 className="score-manual">Entered in Boundary{fixture.score_state==='final'?', final result':', in progress'}</h3>}
 {score&&<><div className="score-pair">{[['act','ACT'],['opponent',fixture.opponent||'Opposition']].map(([side,label])=><div className="score-side" key={side}><h3>{label}</h3>{fixture[side+'_runs']!=null?<><p className="score-number" aria-label={fixture[side+'_runs']+' runs for '+fixture[side+'_wickets']+' wickets'}>{fixture[side+'_wickets']}/{fixture[side+'_runs']}</p><p>{ballsToOvers(fixture[side+'_balls'])} overs</p></>:<p>Not recorded</p>}</div>)}</div>{fixture.score_result&&<p className="score-outcome"><strong>{fixture.score_result}</strong></p>}<ReadAloud label="Read score aloud" getText={()=>spokenScore(fixture)}/></>}
 {!demo&&<p><a className="secondary-button score-link" href={scoresLink(live.gameId)} target="_blank" rel="noopener noreferrer">{live.gameId?'Hear this match on the club website':'NCIC scores on the club website'} (new tab)</a></p>}
 {!ready&&isManager&&<p>Structured scoring requires the staging database upgrade. Existing match notes are unchanged.</p>}
 {editing&&<form className="form-stack" onSubmit={save}><p>Enter the innings totals. Overs use cricket notation: 12.4 means twelve overs and four balls. Leave all three fields blank for an unrecorded innings.</p>{[['act','ACT'],['opponent',fixture.opponent||'Opposition']].map(([side,label])=><fieldset key={side} className="score-fields"><legend>{label}</legend>{[['runs','Runs'],['wickets','Wickets'],['overs','Overs']].map(([k,l])=><Field key={k} label={label+' '+l}><input inputMode={k==='overs'?'decimal':'numeric'} value={form[side+'_'+k]} onChange={e=>field(side+'_'+k,e.target.value)}/></Field>)}</fieldset>)}<Field label="Score status"><select value={form.score_state} onChange={e=>{field('score_state',e.target.value);if(e.target.value==='live')field('score_result','');}}><option value="live">In progress</option><option value="final">Final result</option></select></Field>{form.score_state==='final'&&<Field label="Confirmed result"><input required maxLength={300} value={form.score_result} onChange={e=>field('score_result',e.target.value)} placeholder="e.g. ACT won by 26 runs"/></Field>}<button className="primary-button" disabled={busy}>{busy?'Saving…':'Publish score'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></form>}
 <p role="status">{message}</p></section>;
}
