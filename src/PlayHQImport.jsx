import React,{useState} from 'react';
import {COMPETITION_URL,HEADER,parseFixtures,classify,fixturePayload,resultNotes} from './playhq.js';
export default function PlayHQImport({supabase,workspace,fixtures,onSaved,demo=false}){
  const [input,setInput]=useState(HEADER+'\n'),[review,setReview]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [selected,setSelected]=useState([]);
  const preview=()=>{const parsed=parseFixtures(input);const rows=parsed.rows.map(row=>({row,...classify(row,fixtures)}));setReview({...parsed,rows});setSelected([]);setMessage('');};
  async function save(){
    if(demo||busy||!review||review.errors.length||!selected.length)return;
    setBusy(true);setMessage('');
    let saved=0;
    try {
      for(const index of selected){
        const candidate=review.rows[index];const row=candidate.row;
        const {data:latest,error:readError}=await supabase.from('tournament_fixtures').select('*').eq('workspace_id',workspace);
        if(readError)throw readError;
        const current=classify(row,latest);
        if(current.kind!==candidate.kind||(current.kind==='result'&&current.existing.id!==candidate.existing.id))throw Error('A fixture changed since preview. Review again.');
        if(current.kind==='new'){
          const {error}=await supabase.from('tournament_fixtures').insert(fixturePayload(row,workspace,latest.reduce((n,f)=>Math.max(n,f.display_order||0),0)+1));if(error)throw error;
        }else if(current.kind==='result'){
          const f=current.existing;
          let q=supabase.from('tournament_fixtures').update({notes:resultNotes(row,f),status:'completed'}).eq('id',f.id).eq('workspace_id',workspace).eq('status',f.status);
          q=f.notes==null?q.is('notes',null):q.eq('notes',f.notes);
          if(f.updated_at)q=q.eq('updated_at',f.updated_at);
          const {data,error}=await q.select('id');if(error)throw error;if(data.length!==1)throw Error('Match changed while saving. Review again.');
        }else throw Error('Fixture needs manual review.');
        saved++;
      }
      setMessage(saved+' match record(s) saved. No team alert was sent.');
    }catch(error){setMessage(saved+' saved before stopping: '+(error.message||'Unable to save.'));}
    finally{setBusy(false);setReview(null);setSelected([]);await onSaved?.();}
  }
  return <section className="panel" aria-labelledby="playhq-heading">
    <h2 id="playhq-heading">PlayHQ import · ACT NCIC 2027</h2>
    <p>Manager-reviewed import from public fixtures or an authorised export. Automatic retrieval is not connected. No PlayHQ login or API key is needed for this manual fallback.</p>
    <p><a href={COMPETITION_URL} target="_blank" rel="noopener noreferrer">Open official PlayHQ competition (new tab)</a></p>
    <p id="playhq-help">Copy or arrange verified match data in a spreadsheet with the eight columns below, then paste the tab-separated rows including the header. Use venue-local 24-hour times and YYYY-MM-DD dates. Leave unknown fields blank. Result is optional final score and outcome text, not a live feed. Other states' matches are ignored.</p>
    <label className="field"><span>Fixture rows</span><textarea rows={6} aria-describedby="playhq-help" value={input} disabled={busy} onChange={e=>{setInput(e.target.value);setReview(null);setSelected([]);}}/></label>
    <button type="button" className="secondary-button" disabled={busy} onClick={preview}>Review import</button>
    {review&&<div aria-live="polite"><h3>Review ACT matches</h3>{review.errors.map((e,i)=><p key={i} role="alert">{e}</p>)}
      {review.rows.map(({row,kind},i)=><div className="panel" key={i}><h4>{row.match_label}</h4><p>{row.fixture_date} · {row.start_time||'Time TBC'} · {row.venue||'Venue TBC'} · {row.status}</p>{row.result&&<p>Final result: {row.result}</p>}<p>{({new:'New match',result:'Existing match: append verified final result without replacing notes',existing:'Already exists: no changes',review:'Possible duplicate or changed fixture: edit existing match manually'})[kind]}</p>
      {['new','result'].includes(kind)&&!demo&&<label className="check-row"><input type="checkbox" disabled={busy||!!review.errors.length} checked={selected.includes(i)} onChange={e=>setSelected(old=>e.target.checked?[...old,i]:old.filter(n=>n!==i))}/> Approve {row.match_label} {row.fixture_date}</label>}</div>)}
      {!demo&&<button type="button" className="primary-button" disabled={busy||!!review.errors.length||!selected.length} onClick={save}>{busy?'Saving…':'Save approved records ('+selected.length+')'}</button>}
    </div>}
    <p role="status">{demo?'Demo only. Nothing can be saved. ':''}{message}</p>
  </section>;
}
