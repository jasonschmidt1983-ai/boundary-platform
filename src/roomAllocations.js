export function newRoomPlan(){
 return {id:null,revision:null,label:'',check_in:'',check_out:'',review_on:'',published:false,rooms:[{key:crypto.randomUUID(),label:'Room 1',capacity:2,occupants:[]}]};
}
export function editRoomPlan(stay){
 return {...stay,rooms:stay.rooms.map(r=>({key:r.id,label:r.label,capacity:r.capacity,occupants:r.occupants.map(o=>o.user_id)}))};
}
export function moveRoomMember(plan,member,roomKey){
 return {...plan,rooms:plan.rooms.map(r=>({...r,occupants:[...r.occupants.filter(id=>id!==member),...(r.key===roomKey?[member]:[])]}))};
}
export function validateRoomPlan(p){
 if(!p.label.trim()||!p.check_in||!p.check_out||p.check_out<=p.check_in)return 'Enter a stay name and valid check-in/check-out dates.';
 if(p.review_on&&p.review_on<p.check_out)return 'Review date cannot be before check-out.';
 if(p.published&&!p.rooms.length)return 'Add a room before publishing.';
 const labels=new Set(),people=new Set();
 for(const r of p.rooms){
  const label=r.label.trim().toLowerCase();
  if(!label||labels.has(label))return 'Use a different label for each room.';
  labels.add(label);
  if(!Number.isInteger(r.capacity)||r.capacity<1||r.capacity>20||r.occupants.length>r.capacity)return 'Room capacity must be 1 to 20 and cover its occupants.';
  for(const id of r.occupants){if(!id||people.has(id))return 'Each member may be assigned only once.';people.add(id);}
 }
 return '';
}
export function roomPlanPayload(p){return {label:p.label.trim(),check_in:p.check_in,check_out:p.check_out,review_on:p.review_on||null,published:!!p.published,rooms:p.rooms.map(r=>({label:r.label.trim(),capacity:r.capacity,occupants:r.occupants}))};}
