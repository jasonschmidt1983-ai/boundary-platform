export const ACTIVITY_TEMPLATES=['Free time','Team dinner','Breakfast','Recovery session','Team meeting','Match debrief','Social activity','Team transport','Rest / quiet time','Kit preparation','Custom activity'];
export function newActivity(date=''){return {key:crypto.randomUUID(),date,start:'',end:'',title:'',location:'',detail:''};}
export const eligibleAttendees=(members,includeAdmin=false)=>(members||[]).filter(m=>m.user_id&&(includeAdmin||m.role!=='admin'));
export function selectedAttendees(members,selected,includeAdmin=false){const allowed=new Set(eligibleAttendees(members,includeAdmin).map(m=>m.user_id));return [...new Set(selected||[])].filter(id=>allowed.has(id));}
const clockPattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function normaliseClock(value){const t=String(value||'').trim();if(clockPattern.test(t))return t;const m=t.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);if(!m)return '';let h=Number(m[1]),min=Number(m[2]||0);if(min>59||(m[3]?(h<1||h>12):(h>23)))return '';if(m[3])h=h%12+(m[3].toLowerCase()==='pm'?12:0);return String(h).padStart(2,'0')+':'+String(min).padStart(2,'0');}
export function activityFromLeg(leg){const [start,end]=String(leg.item_time||'').split(/\s+[-–]\s+/);return {...newActivity(leg.item_date||''),title:leg.title||'',start:normaliseClock(start),end:normaliseClock(end),location:leg.to_location||leg.from_location||'',detail:leg.detail||''};}
export function validateActivities(rows){if(rows.length>50)return 'Add no more than 50 activities at once.';for(let i=0;i<rows.length;i++){const r=rows[i];if(!r.title.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!clockPattern.test(r.start))return 'Activity '+(i+1)+': enter a name, date and start time.';if(r.end&&(!clockPattern.test(r.end)||r.end<=r.start))return 'Activity '+(i+1)+': finish must be later than start on the same day. Split an overnight activity at midnight.';}return '';}
export function activityFields(r){return {title:r.title.trim(),item_date:r.date,item_time:r.start+(r.end?' - '+r.end:''),from_location:null,to_location:r.location.trim()||null,detail:r.detail.trim()||null};}
export function activityRows(rows,workspace,itinerary,offset=0){return rows.map((r,i)=>({...activityFields(r),workspace_id:workspace,itinerary_id:itinerary,sort_order:offset+i}));}
export function activityStart(value){const start=normaliseClock(String(value||'').split(/\s+[-–]\s+/)[0]);if(!start)return 3000;const [h,m]=start.split(':').map(Number);return h*60+m;}
export function displayActivityTime(value){const parts=String(value||'').split(/\s+[-–]\s+/);return parts.map(p=>{const v=normaliseClock(p);if(!v)return p;const [h,m]=v.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+' '+(h<12?'am':'pm');}).join(' to ');}
// Schedules run in the order of their first dated activity, never by name ("MON 11" must not come before "SAT 9"). Undated schedules go last.
export function sortSchedules(schedules,items){
 const first=new Map();
 for(const item of items||[]){if(!item.item_date)continue;const key=item.item_date+' '+String(activityStart(item.item_time)).padStart(4,'0');const current=first.get(item.itinerary_id);if(!current||key<current)first.set(item.itinerary_id,key);}
 return [...(schedules||[])].sort((a,b)=>(first.get(a.id)||'9999').localeCompare(first.get(b.id)||'9999')||String(a.title||'').localeCompare(String(b.title||''),'en-AU',{numeric:true}));
}
// What a closed section says about itself, e.g. "8 days, Sat 9 Jan to Sat 16 Jan".
export const countOf=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
export function daySummary(items){
 const days=[...new Set((items||[]).map(i=>i.item_date).filter(Boolean))].sort();
 if(!days.length)return '';
 const say=d=>new Date(d+'T12:00:00').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short'}).replace(',','');
 return countOf(days.length,'day')+', '+say(days[0])+(days.length>1?' to '+say(days.at(-1)):'');
}
