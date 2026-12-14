export const blankScore=()=>({act_runs:'',act_wickets:'',act_overs:'',opponent_runs:'',opponent_wickets:'',opponent_overs:'',score_state:'live',score_result:''});
export function oversToBalls(value){
 const s=String(value??'').trim();
 if(!/^\d{1,3}(?:\.[0-5])?$/.test(s))throw Error('Overs must be a whole number or use .0 to .5 for balls.');
 const [o,b='0']=s.split('.');
 return Number(o)*6+Number(b);
}
export const ballsToOvers=n=>Number.isInteger(n)&&n>=0?Math.floor(n/6)+'.'+(n%6):'';
function integer(value,max,name){
 const s=String(value??'').trim();
 if(!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)>max)throw Error(name+' must be a whole number from 0 to '+max+'.');
 return Number(s);
}
export function scorePayload(form){
 const state=form.score_state;
 if(!['live','final'].includes(state))throw Error('Choose in progress or final.');
 const result=String(form.score_result??'').trim();
 if(result.length>300)throw Error('Result must be 300 characters or fewer.');
 if(state==='final'&&!result)throw Error('Enter the confirmed result, including any adjusted target, tie or no result.');
 if(state==='live'&&result)throw Error('Only enter a result when finalising the match.');
 const out={score_state:state,score_result:result||null};
 let count=0;
 for(const side of ['act','opponent']){
   const values=['runs','wickets','overs'].map(k=>String(form[side+'_'+k]??'').trim());
   if(values.every(v=>!v)){for(const k of ['runs','wickets','balls'])out[side+'_'+k]=null;continue;}
   if(values.some(v=>!v))throw Error('Enter runs, wickets and overs together for each innings, or leave all three blank.');
   out[side+'_runs']=integer(values[0],9999,'Runs');
   out[side+'_wickets']=integer(values[1],10,'Wickets');
   out[side+'_balls']=oversToBalls(values[2]);count++;
 }
 if(!count&&state==='live')throw Error('Enter at least one innings.');
 return out;
}
export function scoreForm(f){
 if(!f||!['live','final'].includes(f.score_state))return blankScore();
 const out={score_state:f.score_state,score_result:f.score_result||''};
 for(const side of ['act','opponent']){
   out[side+'_runs']=String(f[side+'_runs']??'');
   out[side+'_wickets']=String(f[side+'_wickets']??'');
   out[side+'_overs']=ballsToOvers(f[side+'_balls']);
 }
 return out;
}
export function spokenScore(f){
 const parts=[f.match_label||'ACT match',f.score_state==='final'?'Final score':f.score_state==='live'?'Score in progress':'No score recorded'];
 for(const [side,label] of [['act','ACT'],['opponent',f.opponent||'Opposition']]){
   const runs=f[side+'_runs'],w=f[side+'_wickets'],balls=f[side+'_balls'];
   if(runs==null||w==null||balls==null){parts.push(label+' innings not recorded');continue;}
   parts.push(label+', '+runs+' runs for '+w+' wickets, '+Math.floor(balls/6)+' overs and '+(balls%6)+' balls');
 }
 if(f.score_result)parts.push(f.score_result);
 return parts.join('. ')+'.';
}
export function competitionPayload(form){
 const title=String(form.title||'').trim(),location=String(form.location||'').trim();
 if(!title||title.length>120||location.length>200)throw Error('Enter a tournament name (up to 120 characters) and a location of up to 200 characters.');
 if(!['tournament','series','practice','community','other'].includes(form.kind))throw Error('Choose a competition type.');
 const start=form.start_date||null,end=form.end_date||null;
 for(const d of [start,end])if(d&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z'))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d))throw Error('Enter valid dates.');
 if(start&&end&&end<start)throw Error('End date cannot be before start date.');
 return {title,location:location||null,kind:form.kind,start_date:start,end_date:end};
}
export function filterFixtures(fixtures,filter){
 if(filter==='all')return fixtures;
 if(filter==='standalone')return fixtures.filter(f=>!f.competition_id);
 return fixtures.filter(f=>f.competition_id===filter);
}
