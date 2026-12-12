export const COMPETITION_URL = 'https://www.playhq.com/cricket-australia/org/new-south-wales/national-cricket-inclusion-championships-summer-202627/ncic-blind-and-low-vision-mixed/88e25a20';
export const HEADER = 'Date\tTime\tHome\tAway\tVenue\tStatus\tResult\tMatch URL';
const teams = {act:'ACT','australian capital territory':'ACT','blind cricket act':'ACT',nsw:'NSW','new south wales':'NSW',vic:'VIC',victoria:'VIC',qld:'QLD',queensland:'QLD',sa:'SA','south australia':'SA',wa:'WA','western australia':'WA',tas:'TAS',tasmania:'TAS','wa mixed':'WA Mixed'};
export const teamName = value => teams[String(value||'').trim().toLowerCase()] || '';
const clean = s => String(s||'').trim();
export function matchUrl(value) {
  if (!value) return '';
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.hostname !== 'www.playhq.com' || u.port || u.username || u.password || !/^\/cricket-australia\/game\/[a-zA-Z0-9-]+\/?$/.test(u.pathname)) return '';
    return u.origin + u.pathname.replace(/\/$/, '');
  } catch { return ''; }
}
export function parseFixtures(input) {
  const lines = String(input||'').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
  const rows=[], errors=[]; const keys=new Set();
  if (lines[0] !== HEADER) return {rows,errors:['Use the exact tab-separated header shown above.']};
  if (lines.length > 101) return {rows,errors:['Maximum 100 rows per import.']};
  for(let i=1;i<lines.length;i++){
    if(!lines[i].trim()) continue;
    const parts=lines[i].split('\t').map(clean);
    // Spreadsheet copy may omit trailing empty cells.
    while(parts.length<8)parts.push('');
    const [date,time,homeRaw,awayRaw,venue,statusRaw,result,urlRaw]=parts;
    const home=teamName(homeRaw),away=teamName(awayRaw),url=matchUrl(urlRaw);
    const err=msg=>errors.push('Row '+(i+1)+': '+msg);
    if(parts.length!==8||parts.some(v=>v.length>500)){err('Invalid column count or field length.');continue;}
    if(!home||!away||home===away){err('Unrecognised or identical teams.');continue;}
    if(home!=='ACT'&&away!=='ACT')continue;
    if(!/^2027-01-(10|11|12|13|14|15)$/.test(date)){err('Date must be 10–15 January 2027 (YYYY-MM-DD).');continue;}
    if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){err('Use 24-hour HH:MM or leave time blank.');continue;}
    if(urlRaw&&!url){err('Match URL must be a public PlayHQ cricket game link.');continue;}
    const status=clean(statusRaw).toLowerCase()||'scheduled';
    if(!['scheduled','completed','cancelled','time_tbc','venue_tbc'].includes(status)){err('Unknown status.');continue;}
    if(result&&status!=='completed'){err('Only completed matches can have a final result.');continue;}
    const opponent=home==='ACT'?away:home;
    const key=url||[date,time,opponent].join('|');
    if(keys.has(key)){err('Duplicate match in this import.');continue;}
    keys.add(key);
    rows.push({fixture_date:date,start_time:time||null,match_label:home+' v '+away,opponent,venue:venue||null,status:status==='scheduled'&&!time?'time_tbc':status,result,url});
  }
  if(!rows.length&&!errors.length)errors.push('No ACT fixtures found.');
  return {rows,errors};
}
const sourceLine = row => 'PlayHQ match: '+row.url;
const resultLine = row => 'PlayHQ final result (manager verified): '+row.result;
export function classify(row, existing) {
  const sameTeam = f=>teamName(f.opponent)===row.opponent || String(f.match_label||'').split(/\s+v(?:s\.?)?\s+/i).some(s=>teamName(s)===row.opponent);
  const linked = row.url ? existing.filter(f=>String(f.notes||'').split('\n').includes(sourceLine(row))) : [];
  const exact = existing.filter(f=>sameTeam(f)&&f.fixture_date===row.fixture_date&&String(f.start_time||'').slice(0,5)===String(row.start_time||''));
  if(linked.length>1||exact.length>1||(linked.length===1&&exact.length===1&&linked[0].id!==exact[0].id))return {kind:'review'};
  const f=linked[0]||exact[0];
  if(f){
    if(f.fixture_date!==row.fixture_date||String(f.start_time||'').slice(0,5)!==String(row.start_time||'')||!sameTeam(f)||f.status==='cancelled'||(row.venue&&f.venue&&row.venue!==f.venue))return {kind:'review'};
    if(row.result&&!String(f.notes||'').split('\n').includes(resultLine(row)))return {kind:'result',existing:f};
    return {kind:'existing',existing:f};
  }
  if(existing.some(sameTeam))return {kind:'review'};
  return {kind:'new'};
}
export function fixturePayload(row, workspace, order) {
  const {result,url,...fixture}=row;
  return {...fixture,workspace_id:workspace,display_order:order,notes:[url?sourceLine(row):'',result?resultLine(row):''].filter(Boolean).join('\n')||null};
}
export function resultNotes(row, existing) {
  return [existing.notes||'',row.url&&!String(existing.notes||'').split('\n').includes(sourceLine(row))?sourceLine(row):'',resultLine(row)].filter(Boolean).join('\n');
}
