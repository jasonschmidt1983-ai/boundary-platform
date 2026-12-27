// Each build gives the main script a new name, so a different name on the live page means a new version.
export const buildName=text=>String(text||'').match(/assets\/index-[\w-]+\.js/)?.[0]||null;
export const isNewer=(running,live)=>!!running&&!!live&&running!==live;
