// Public fixture metadata only. Never export notes, team selections or private travel.
const icsText=v=>String(v||'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r\n|\r|\n/g,'\\n');
export function buildIcs(list,teamName){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Boundary//Team Platform//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:'+icsText(teamName+' matches')];
 for(const f of list){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.fixture_date||'')||f.status==='cancelled')continue;
  const date=new Date(f.fixture_date+'T00:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==f.fixture_date)continue;
  const d=f.fixture_date.replace(/-/g,'');
  const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(f.start_time||'').slice(0,5))?String(f.start_time).slice(0,5).replace(':','')+'00':null;
  lines.push('BEGIN:VEVENT','UID:'+icsText(f.id)+'@boundary','DTSTAMP:'+stamp);
  if(time)lines.push('DTSTART:'+d+'T'+time,'DURATION:PT3H');else{date.setUTCDate(date.getUTCDate()+1);lines.push('DTSTART;VALUE=DATE:'+d,'DTEND;VALUE=DATE:'+date.toISOString().slice(0,10).replace(/-/g,''));}
  lines.push('SUMMARY:'+icsText(f.match_label));if(f.venue)lines.push('LOCATION:'+icsText(f.venue));
  lines.push('DESCRIPTION:'+icsText([f.opponent&&('Opponent: '+f.opponent),time?'':'Start time to be confirmed','Open Boundary for team details.'].filter(Boolean).join('\n')));
  if(time)lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsText(f.match_label),'TRIGGER:-PT2H','END:VALARM');lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');return lines.join('\r\n')+'\r\n';
}
