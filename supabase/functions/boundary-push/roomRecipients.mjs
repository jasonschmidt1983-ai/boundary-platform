// Accept only a published stay and explicitly assigned occupants from the authorised RPC.
export function roomRecipients(result,stayId){
 if(result?.editable!==true||!Array.isArray(result.stays)||typeof stayId!=='string')return null;
 const stay=result.stays.find(s=>s.id===stayId&&s.published===true);
 if(!stay||!Array.isArray(stay.rooms))return null;
 const ids=new Set();
 for(const room of stay.rooms){if(!Array.isArray(room.occupants))return null;for(const o of room.occupants){if(typeof o.user_id!=='string'||!o.user_id)return null;ids.add(o.user_id);}}
 return ids;
}
