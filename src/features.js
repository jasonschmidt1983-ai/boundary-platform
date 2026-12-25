const contact='Nothing is wrong with your phone or your account. Contact your team manager if you need to know something today.';
export const FEATURES=[
 {id:'push',label:'Phone alerts',notice:'No alerts are being sent to phones. Check Announcements and Matches for news. '+contact,help:'When off, stops every Boundary phone alert, including availability reminders.'},
 {id:'scores',label:'Live scores',notice:'Scores are not being shown in Boundary. '+contact,help:'When off, hides match scores and results from members.'},
 {id:'travel',label:'Travel and logistics',notice:'Travel plans, rooms and shared logistics are not being shown. '+contact,help:'When off, the server stops sending travel plans, rooms and shared logistics to members.'},
 {id:'announcements',label:'Announcements',notice:'Announcements are not being shown. '+contact,help:'When off, the server stops sending announcements to members.'},
 {id:'availability',label:'Availability',notice:'You cannot give or see availability answers. Answers already given are kept. '+contact,help:'When off, members cannot answer or see answers. Saved answers are kept.'}
];
export const feature=id=>FEATURES.find(f=>f.id===id);
export const isOff=(rows,id)=>rows.some(r=>r.feature===id&&r.enabled===false);
// What to say after an action that normally alerts the team.
export const alertOutcome=(r,sent,failed)=>r?.switched_off?'No phone alert was sent, because '+feature(r.switched_off).label.toLowerCase()+(r.switched_off==='push'?' are':r.switched_off==='announcements'?' are':' is')+' switched off.':r?sent:failed;
