// A stand-in for the Supabase client while an administrator looks at a member's view.
// It can only hand out what the server returned for that member. It holds no way to write or send:
// anything that is not a known read is refused here and never reaches the network.
export const READ_ONLY='View only. Nothing was saved or sent.';
const refused=()=>({data:null,error:{code:'VIEW_AS_READ_ONLY',message:READ_ONLY}});
const compare=(a,b)=>a===b?0:typeof a==='number'&&typeof b==='number'?a-b:String(a)<String(b)?-1:1;
export function createViewAsClient({view,load,onEnded}){
 let cached=null,cachedAt=0;
 // One refresh of the page asks for about fifteen tables. One server read answers them all.
 async function snapshot(){
  if(!cached||Date.now()-cachedAt>5000){cachedAt=Date.now();cached=load().then(({data,error})=>{
   if(error)throw error;
   if(!data||data.ended){onEnded();throw Error('View-as has ended.');}
   return data;
  });cached.catch(()=>{cached=null;});}
  return cached;
 }
 function table(name){
  let write=false,one=false;const filters=[],sorts=[];
  const q={
   select:()=>q,limit:()=>q,
   eq(k,v){filters.push(r=>r[k]===v);return q;},
   order(k,{ascending=true,nullsFirst=!ascending}={}){sorts.push((a,b)=>{const x=a[k]??null,y=b[k]??null;if(x===null||y===null)return x===y?0:(x===null)===nullsFirst?-1:1;return ascending?compare(x,y):-compare(x,y);});return q;},
   maybeSingle(){one=true;return q;},single(){one=true;return q;},
   then(done,failed){return run().then(done,failed);}
  };
  for(const k of ['insert','update','upsert','delete'])q[k]=()=>{write=true;return q;};
  for(const k of ['in','not','is'])q[k]=()=>q;
  async function run(){
   if(write)return refused();
   try{
    const data=await snapshot();
    if(!Array.isArray(data[name]))return refused();
    const rows=data[name].filter(r=>filters.every(f=>f(r))).sort((a,b)=>{for(const s of sorts){const d=s(a,b);if(d)return d;}return 0;});
    return {data:one?rows[0]||null:rows,error:null};
   }catch(error){return {data:null,error:{message:error?.message||'View-as could not be loaded.'}};}
  }
  return q;
 }
 const session={access_token:'view-as',user:{id:view.user_id,email:''}};
 const channel={on:()=>channel,subscribe:()=>channel};
 const no=async()=>refused();
 return {
  from:table,
  async rpc(name){if(name!=='boundary_room_plans')return refused();try{return {data:(await snapshot())[name],error:null};}catch(error){return {data:null,error};}},
  functions:{invoke:no},
  channel:()=>channel,removeChannel(){},
  auth:{
   onAuthStateChange(cb){cb('INITIAL_SESSION',session);return {data:{subscription:{unsubscribe(){}}}};},
   getSession:async()=>({data:{session},error:null}),
   signOut:async()=>{onEnded();return {error:null};},
   signInWithPassword:no,resetPasswordForEmail:no,verifyOtp:no,updateUser:no,
   mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'},error:null})}
  }
 };
}
