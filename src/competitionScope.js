// Filtering never grants access. It operates only on records already authorised by the server.
export const matchesScope=(row,scope)=>(!scope||scope==='all')||(scope==='unassigned'?!row.competition_id:row.competition_id===scope);
export const scopedRecords=(rows,scope)=>rows.filter(row=>matchesScope(row,scope));
export const scopeCompetitionId=scope=>scope==='all'||scope==='unassigned'||!scope?'':scope;
export function competitionName(id,competitions){return id?competitions.find(c=>c.id===id)?.title||'Linked tournament':'Standalone records';}

export const preferredTournament=competitions=>competitions.find(c=>!c.archived&&c.title.trim().toLowerCase()==='ncic 2027')?.id||'all';
// Schedule uses the existing restricted itinerary and dated steps. No schema or access-rule changes.
export const AFTER_HOURS_PREFIX='After hours: ';
export const isAfterHours=it=>typeof it?.title==='string'&&it.title.startsWith(AFTER_HOURS_PREFIX);
export const scheduleTitle=title=>AFTER_HOURS_PREFIX+String(title||'').trim().replace(/^After hours:\s*/i,'');
