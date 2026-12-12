import {HEADER,teamName,matchUrl,parseFixtures} from './playhq.js';

// Import a user-selected calendar export locally; never fetch a subscription URL
// or retain its tokens, attendees, descriptions, or other unrelated personal data.
const unescapeText = s => s.replace(/\\([nN,;\\])/g,(_,c)=> /n/i.test(c)?' ':c).replace(/[\r\n\t]/g,' ').trim();
const zone='Australia/Melbourne';
function start(prop){
  if(!prop)return null;
  const m=prop.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if(!m)return null;
  const [,y,mo,d,h,mi,s,z]=m;
  const date=y+'-'+mo+'-'+d;
  if(!h)return {date,time:''};
  if(+h>23||+mi>59||+s>59)return null;
  if(z){
    const dt=new Date(date+'T'+h+':'+mi+':'+s+'Z');
    if(!Number.isFinite(+dt))return null;
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(dt).map(p=>[p.type,p.value]));
    return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};
  }
  // NCIC is in Ballarat. Reject floating or unfamiliar time zones rather than
  // silently interpreting the phone's local time as the venue time.
  if(!/;TZID="?(Australia\/Melbourne|Australia\/Sydney|Australia\/Canberra|Australia\/ACT|Australia\/Victoria|Australia\/NSW)"?(?:;|$)/i.test(prop.key))return null;
  return {date,time:h+':'+mi};
}
export function calendarToTsv(raw){
  const warnings=[], rows=[], ids=new Set();
  const text=String(raw||'').replace(/^\uFEFF/,'').replace(/\r?\n[ \t]/g,'');
  if(text.length>1_000_000 || !/^BEGIN:VCALENDAR(?:\r?\n|$)/i.test(text))return {tsv:HEADER,warnings:['Choose a valid .ics calendar file under 1 MB.'],count:0};
  let event=null, seen=0;
  for(const line of text.split(/\r?\n/)){
    if(/^BEGIN:VEVENT$/i.test(line)){event={};continue;}
    if(!event)continue;
    if(/^END:VEVENT$/i.test(line)){
      if(++seen>1000){warnings.push('Too many events; export only the ACT competition calendar.');return {tsv:HEADER,warnings,count:0};}
      const e=event;event=null;
      const title=unescapeText(e.SUMMARY?.value||'');
      const teams=title.split(/\s+(?:v|vs\.?|versus)\s+/i).map(teamName);
      if(teams.length!==2||!teams[0]||!teams[1]||teams[0]===teams[1]){
        if(/\bACT\b|Australian Capital Territory/i.test(title))warnings.push('An ACT event title could not be matched to two teams; enter or review it manually.');
        continue;
      }
      if(!teams.includes('ACT'))continue;
      const when=start(e.DTSTART);
      if(!when){warnings.push('Skipped '+teams.join(' v ')+': start time or timezone is missing or unsupported.');continue;}
      if(!/^2027-01-(10|11|12|13|14|15)$/.test(when.date))continue;
      if(e.RRULE||e['RECURRENCE-ID']||e.RDATE||e.EXDATE||e['STATUS']?.value.toUpperCase()==='CANCELLED'||e._duplicate){
        warnings.push('Skipped '+teams.join(' v ')+': recurring, cancelled or ambiguous event; review existing matches manually.');continue;
      }
      const venue=unescapeText(e.LOCATION?.value||'');
      const url=matchUrl(e.URL?.value||'');
      // Calendar UID is only used in-memory for duplicate detection.
      const id=e.UID?.value;
      if(id&&ids.has(id)){warnings.push('Duplicate calendar event; check the original schedule.');continue;}
      if(id)ids.add(id);
      rows.push([when.date,when.time,...teams,venue,'scheduled','',url].join('\t'));
      continue;
    }
    const i=line.indexOf(':');if(i<0)continue;
    const key=line.slice(0,i), name=key.split(';')[0].toUpperCase();
    if(!['SUMMARY','DTSTART','LOCATION','URL','UID','RRULE','RECURRENCE-ID','RDATE','EXDATE','STATUS'].includes(name))continue;
    if(event[name])event._duplicate=true;
    event[name]={key,value:line.slice(i+1)};
  }
  if(event){warnings.push('Calendar file is incomplete.');return {tsv:HEADER,warnings,count:0};}
  if(!rows.length)warnings.push('No supported ACT NCIC 2027 events were found. Check the calendar and use manual entry for anything missing.');
  const tsv=[HEADER,...rows].join('\n');
  const parsed=parseFixtures(tsv);
  if(rows.length&&parsed.errors.length)return {tsv:HEADER,warnings:[...warnings,...parsed.errors],count:0};
  return {tsv,warnings,count:rows.length};
}
