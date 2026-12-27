import React from 'react';
// A section that opens and closes. The button sits inside the heading, because headings inside
// <summary> are lost to some screen readers and people move around this page by heading.
export default function Fold({id,title,summary,level=2,open,onToggle,className='',children}){
 const Heading='h'+level;
 return <section className={'fold '+className} aria-labelledby={id+'-title'}>
  <Heading className="fold-heading"><button type="button" className="fold-button" aria-expanded={open} aria-controls={id+'-body'} onClick={onToggle}><span className="fold-text"><span className="fold-title" id={id+'-title'}>{title}</span> {summary&&<span className="fold-summary">{summary}</span>}</span><span className="fold-state" aria-hidden="true">{open?'Hide':'Show'}</span></button></Heading>
  <div className="fold-body" id={id+'-body'} hidden={!open}>{children}</div>
 </section>;
}
