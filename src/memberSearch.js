const day=v=>new Date(v).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'});
export function searchMembers(members,query,roleLabel){
 const words=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);
 return members.filter(m=>{const text=[m.display_name,m.email,roleLabel(m.role)].join(' ').toLowerCase();return words.every(w=>text.includes(w));});
}
export const searchSummary=(shown,total)=>shown===total?total+(total===1?' person':' people'):shown===0?'No one matches':shown+' of '+total+' people match';
export function memberDates(m){
 const invited=m.invite_sent===false?'Added '+(m.created_at?day(m.created_at):'date not recorded'):m.invited_at?'Invited '+day(m.invited_at):'Invited date not recorded';
 if(!m.last_sign_in_at&&!m.first_signed_in_at)return [invited,'Has not signed in yet'];
 // People already on Boundary when this was first recorded share one rollout date, so it is a "no later than".
 const first=m.first_signed_in_at?(m.first_sign_in_estimated?'First signed in on or before ':'First signed in ')+day(m.first_signed_in_at):'First sign-in date not recorded';
 return [invited,first,...(m.last_sign_in_at?['Last signed in '+day(m.last_sign_in_at)]:[])];
}
