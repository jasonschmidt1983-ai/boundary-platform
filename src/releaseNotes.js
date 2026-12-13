// State-specific, curated user-facing notes. Never include personal data.
export const RELEASES_BY_STATE={
 act:[
  {id:'2026-act-field-and-logistics-v1',major:true,title:'Less navigating. More cricket.',summary:'Boundary is easier to use, both on and off the field.',items:[
   {title:'Simpler navigation',body:'Find cricket activities under On the field and travel and announcements under Off the field.'},
   {title:'One Game day',body:'Switch between the scheduled Now and Next view and your full run sheet. Choose the match or standard plan.'},
   {title:'Logistics',body:'Find your assigned flights, transport and accommodation. Published room allocations show your own room and roommates.'},
   {title:'Matches',body:'Find tournaments, fixtures, results and team selection in one place.'},
   {title:'Enhanced privacy',body:'Personal logistics are restricted to authorised people. Accommodation visibility depends on your role.'},
   {title:'Team selection',body:'Coaches and captains can edit match selections and batting order. The administrator maintains the squad roster.',roles:['admin','coach','captain']},
   {title:'Administration',body:'Manage competitions, role-specific run sheets, restricted travel and room allocations. Optional PlayHQ import is available; automatic retrieval is not connected.',roles:['admin']},
   {title:'Account security',body:'The administrator can set up primary and backup authenticators in Manage access. The getting started guide links to the key setup sections.',roles:['admin']}
  ]}
 ]
};
export function releaseHistory(state,role,releases=RELEASES_BY_STATE){
 return (releases[state]||[]).map(n=>({...n,items:n.items.filter(i=>!i.roles||i.roles.includes(role))})).filter(n=>n.items.length>0);
}
export function releaseKey(workspace,user,version){return 'boundary-release-seen-v1:'+encodeURIComponent(workspace)+':'+encodeURIComponent(user)+':'+encodeURIComponent(version);}
export function hasSeenRelease(storage,workspace,user,version){try{return storage.getItem(releaseKey(workspace,user,version))==='1';}catch{return false;}}
export function markReleaseSeen(storage,workspace,user,version){try{storage.setItem(releaseKey(workspace,user,version),'1');return true;}catch{return false;}}
export function latestMajor(state,role,releases=RELEASES_BY_STATE){return releaseHistory(state,role,releases).find(n=>n.major)||null;}
