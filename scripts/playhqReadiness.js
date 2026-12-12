import {readConfig,readiness,createPublicClient} from './playhqPublicClient.js';
const config=readConfig();
console.log(JSON.stringify(readiness(config),null,2));
if(process.argv.includes('--probe-seasons')){
 try{
   const client=createPublicClient(config);
   const data=await client.get('seasons',config.orgId);
   // Only shape metadata; never print participant data, raw responses or credentials.
   console.log(JSON.stringify({reachable:true,topLevelFields:Object.keys(data||{}),collectionFields:Object.keys(data||{}).filter(k=>Array.isArray(data[k])),hasMore:typeof data?.metadata?.hasMore==='boolean'?data.metadata.hasMore:null}));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
