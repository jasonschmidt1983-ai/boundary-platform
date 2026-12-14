export function newRoomPlan(competition_id=''){
 return {id:null,revision:null,competition_id,label:'',check_in:'',check_out:'',review_on:'',published:false,rooms:[{key:crypto.randomUUID(),label:'Room 1',hotel_room_number:'',capacity:2,occupants:[]}]};
}
export function editRoomPlan(stay){
 return {...stay,rooms:stay.rooms.map(r=>({key:r.id,label:r.label,hotel_room_number:r.hotel_room_number||'',capacity:r.capacity,occupants:r.occupants.map(o=>o.user_id)}))};
}
export function moveRoomMember(plan,member,roomKey){
 return {...plan,rooms:plan.rooms.map(r=>({...r,occupants:[...r.occupants.filter(id=>id!==member),...(r.key===roomKey?[member]:[])]}))};
}
export function validateRoomPlan(p){
 if(!p.label.trim()||!p.check_in||!p.check_out||p.check_out<=p.check_in)return 'Enter a stay name and valid check-in/check-out dates.';
 if(p.review_on&&p.review_on<p.check_out)return 'Review date cannot be before check-out.';
 if(p.published&&!p.rooms.length)return 'Add a room before publishing.';
 const labels=new Set(),people=new Set(),numbers=new Set();
 for(const r of p.rooms){
  const label=r.label.trim().toLowerCase();
  if(!label||labels.has(label))return 'Use a different label for each room.';
  labels.add(label);
  const number=String(r.hotel_room_number??'').trim();
  if(number){if(!/^[A-Za-z0-9][A-Za-z0-9 -]{0,15}$/.test(number)||numbers.has(number.toLowerCase()))return 'Enter a valid, unique hotel room number (up to 16 characters).';numbers.add(number.toLowerCase());}
  if(!Number.isInteger(r.capacity)||r.capacity<1||r.capacity>20||r.occupants.length>r.capacity)return 'Room capacity must be 1 to 20 and cover its occupants.';
  for(const id of r.occupants){if(!id||people.has(id))return 'Each member may be assigned only once.';people.add(id);}
 }
 return '';
}
export function roomPlanPayload(p){return {competition_id:p.competition_id||null,label:p.label.trim(),check_in:p.check_in,check_out:p.check_out,review_on:p.review_on||null,published:!!p.published,rooms:p.rooms.map(r=>({label:r.label.trim(),hotel_room_number:String(r.hotel_room_number??'').trim()||null,capacity:r.capacity,occupants:r.occupants}))};}

// Read only the number authorised and returned by the database; never infer it from a label.
export function roomSpokenText(room){const number=Object.hasOwn(room,'hotel_room_number')?(room.hotel_room_number?' Hotel room number: '+String(room.hotel_room_number).split('').join(' ')+'.':' Hotel room number not yet confirmed.'):'';return room.label+'.'+number+' '+room.occupants.map(o=>o.name+(o.is_self?' (you)':'')).join(', ');}
