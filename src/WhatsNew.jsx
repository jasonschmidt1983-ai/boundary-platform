import React from 'react';
import {ReadAloud} from './a11y';
export function ReleaseSummary({release}){
 if(!release)return null;
 const spoken=()=>[release.title,release.summary,...release.items.map(i=>i.title+'. '+i.body)].join(' ');
 return <div className="release-summary"><h3>{release.title}</h3><p>{release.summary}</p><ReadAloud label="Read update aloud" getText={spoken}/><ul>{release.items.map(i=><li key={i.title}><strong>{i.title}</strong><p>{i.body}</p></li>)}</ul></div>;
}
export function ReleaseHistory({releases}){
 return <section className="panel" aria-labelledby="release-history-h"><h2 id="release-history-h">Release history</h2><p>Revisit changes to your version of Boundary whenever you need to.</p>{releases.length?releases.map((release,i)=><details key={release.id} open={i===0?true:undefined}><summary>{release.title}</summary><ReleaseSummary release={release}/></details>):<p>No release notes have been published for this state yet.</p>}</section>;
}
