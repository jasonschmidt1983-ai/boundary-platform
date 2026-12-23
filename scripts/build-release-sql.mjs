// Builds review-only SQL. No network, database connection or production execution.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
export const RELEASE_SQL=[
 'docs/STAGING_MATCH_OPERATIONS.sql',
 'docs/STAGING_ADMIN_PERMISSIONS.sql',
 'docs/STAGING_TRAVEL_AUDIT.sql',
 'docs/STAGING_TRAVEL_RETENTION.sql',
 'docs/STAGING_TRAVEL_SHARING.sql',
 'docs/STAGING_ADMIN_MFA.sql',
 'docs/STAGING_TRIGGER_HARDENING.sql',
 'docs/STAGING_COMPETITION_TRAVEL.sql',
 'docs/STAGING_ROOM_ALLOCATIONS.sql',
 'docs/STAGING_ATOMIC_MATCH_OPERATIONS.sql',
 'docs/STAGING_ITINERARY_DATES.sql'
];
export function buildReleaseSql(read=path=>readFileSync(path,'utf8')){
 const parts=RELEASE_SQL.map(path=>{
  const original=read(path);
  const lines=original.trimEnd().split(/\r?\n/);
  const first=lines.findIndex(l=>l.trim()&&!l.trim().startsWith('--'));
  const begins=first>=0&&/^begin;$/i.test(lines[first].trim());
  const commits=/^commit;$/i.test(lines.at(-1)?.trim()||'');
  if(begins!==commits)throw Error('Unbalanced transaction: '+path);
  if(begins){lines.splice(first,1);lines.pop();}
  if(lines.some(l=>/^\s*(begin|commit|rollback);\s*$/i.test(l)))throw Error('Unexpected transaction boundary: '+path);
  if(lines.some(l=>/^\s*(vacuum\b|create\s+(unique\s+)?index\s+concurrently\b|\\)/i.test(l)))throw Error('Non-transactional command: '+path);
  const digest=createHash('sha256').update(original).digest('hex');
  return '-- Source: '+path+' SHA256 '+digest+'\n'+lines.join('\n');
 });
 return '-- REVIEW ONLY. Run with a single transaction and ON_ERROR_STOP.\n'+parts.join('\n\n')+'\n';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.stdout.write(buildReleaseSql());
