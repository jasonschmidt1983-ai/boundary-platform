// Filtering never grants access. It operates only on records already authorised by the server.
export const matchesScope=(row,scope)=>scope==='all'||(scope==='unassigned'?!row.competition_id:row.competition_id===scope);
export const scopedRecords=(rows,scope)=>rows.filter(row=>matchesScope(row,scope));
export const scopeCompetitionId=scope=>scope==='all'||scope==='unassigned'||!scope?'':scope;
export function competitionName(id,competitions){return id?competitions.find(c=>c.id===id)?.title||'Linked tournament':'Unassigned / existing campaign';}
