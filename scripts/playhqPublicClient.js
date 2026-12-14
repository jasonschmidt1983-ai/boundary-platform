// Server-side only. Never import from src/ or prefix credentials with VITE_.
// Routes must be copied from the approved PUBLIC API documentation by an operator.
const ORIGIN='https://api.playhq.com';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUTE=/^\/v[1-9][0-9]*\/[a-z-]+(?:\/[a-z-]+)*\/\{id\}(?:\/[a-z-]+)*$/;
const SCOPES=['seasons','grades','fixtures','summary'];
export function readConfig(env=process.env){
 const authorised=env.PLAYHQ_APPROVED==='true';
 const key=env.PLAYHQ_CLIENT_KEY||'';
 const orgId=env.PLAYHQ_ORGANISATION_ID||'';
 const gradeId=env.PLAYHQ_NCIC_GRADE_ID||'';
 const scopes=(env.PLAYHQ_APPROVED_SCOPES||'').split(',').map(x=>x.trim()).filter(x=>SCOPES.includes(x));
 const routes={seasons:'/v1/organisations/{id}/seasons',grades:env.PLAYHQ_GRADES_ROUTE||'',fixtures:env.PLAYHQ_FIXTURES_ROUTE||'',summary:env.PLAYHQ_SUMMARY_ROUTE||''};
 return {authorised,key,orgId,gradeId,scopes,routes};
}
export function readiness(config){
 return {approved:config.authorised,keyConfigured:UUID.test(config.key),organisationConfigured:UUID.test(config.orgId),gradeConfigured:UUID.test(config.gradeId),scopes:config.scopes,configuredRoutes:SCOPES.filter(s=>ROUTE.test(config.routes[s]||''))};
}
export function createPublicClient(config,{fetcher=fetch,maxPages=20,maxBytes=2_000_000}={}){
 if(!config.authorised||!UUID.test(config.key))throw Error('PlayHQ access not approved or client key missing.');
 function urlFor(scope,id,cursor){
   if(!SCOPES.includes(scope)||!config.scopes.includes(scope))throw Error('Endpoint scope not approved.');
   if(!UUID.test(id))throw Error('A verified PlayHQ UUID is required; public short links are not API identifiers.');
   const template=config.routes[scope]||'';
   if(!ROUTE.test(template))throw Error('Verified public endpoint route not configured.');
   const u=new URL(template.replace('{id}',id),ORIGIN);
   if(cursor!==undefined){
     if(typeof cursor!=='string'||!cursor||cursor.length>2048)throw Error('Invalid pagination cursor.');
     u.searchParams.set('cursor',cursor);
   }
   return u;
 }
 async function get(scope,id,cursor){
   const url=urlFor(scope,id,cursor);
   let response;
   try{response=await fetcher(url,{method:'GET',redirect:'error',headers:{'x-api-key':config.key,'x-phq-tenant':'ca',Accept:'application/json'},signal:AbortSignal.timeout(15000)});}
   catch{throw Error('PlayHQ request failed; no retry or alternate endpoint attempted.');}
   if(!response.ok)throw Error('PlayHQ HTTP '+response.status+'; request stopped.');
   if(!/application\/(?:[^;]+\+)?json\b/i.test(response.headers.get('content-type')||''))throw Error('Unexpected response type.');
   const length=Number(response.headers.get('content-length')||0);
   if(length>maxBytes||!response.body)throw Error('Response too large or missing.');
   const reader=response.body.getReader();let bytes=0;const chunks=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw Error('Response exceeds configured limit.');}chunks.push(value);}}
   finally{reader.releaseLock();}
   try{return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));}
   catch{throw Error('Invalid JSON response.');}
 }
 async function collection(scope,id,arrayField){
   if(!['seasons','grades','fixtures'].includes(scope)||!(/^[A-Za-z][A-Za-z0-9_]*$/).test(arrayField))throw Error('Verified collection field required.');
   const items=[],seen=new Set();let cursor;
   for(let n=0;n<maxPages;n++){
     const page=await get(scope,id,cursor);
     if(!Array.isArray(page?.[arrayField])||typeof page?.metadata?.hasMore!=='boolean')throw Error('Unverified response schema; no partial import.');
     items.push(...page[arrayField]);
     if(!page.metadata.hasMore)return items;
     cursor=page.metadata.nextCursor;
     if(typeof cursor!=='string'||!cursor||seen.has(cursor))throw Error('Missing or repeated pagination cursor; no partial import.');
     seen.add(cursor);
   }
   throw Error('Page limit reached; no partial import.');
 }
 return {get,collection};
}
