export const auditLabels=Object.freeze({
 itinerary_created:'Itinerary created',itinerary_updated:'Itinerary updated',itinerary_deleted:'Itinerary removed',
 sharing_scope_changed:'Sharing scope changed',travel_step_added:'Travel step added',travel_step_updated:'Travel step updated',
 travel_step_removed:'Travel step removed',traveller_granted:'Traveller access granted',traveller_revoked:'Traveller access revoked',
 campaign_travel_updated:'Shared tournament information changed'
});
export const auditColumns='id,occurred_at,actor_id,itinerary_id,item_id,affected_user_id,action,sharing_scope';
export function auditPerson(id,members=[]){
 if(!id)return 'System or maintenance';
 const person=members?.find(m=>m.user_id===id);
 return person?.display_name||'Account '+String(id).slice(0,8);
}
export function auditDescription(row){
 return (auditLabels[row.action]||'Travel change')+(row.sharing_scope==='whole_team'?' · Whole team':row.sharing_scope==='restricted'?' · Restricted group':'');
}
