// Boundary display settings and read-aloud.
// Settings are stored on this device only (localStorage) and applied as classes on <html>,
// so they work on the sign-in screen as well as inside the app.
import React, { useEffect, useRef, useState } from 'react';
import { Square, Volume2, X } from 'lucide-react';

// Accessibility symbol: a person walking with a white cane, white on a blue circle
// (same style as Blind Cricket Australia's site; used instead of the wheelchair).
export function PersonCane({ size = 24, strokeWidth, className = '', ...rest }) {
  return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 48 48" className={'person-cane ' + className} {...rest}>
    <circle cx="24" cy="24" r="23" fill="#1d4ed8" /><circle cx="24" cy="24" r="20.5" fill="none" stroke="#fff" strokeWidth="1.6" />
    <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="21.5" cy="12.2" r="3" fill="#fff" stroke="none" />
      <path d="M21 17 19.4 26.5" strokeWidth="4.2" /><path d="M19.4 26.5 16.6 36.5" strokeWidth="3.6" /><path d="M19.4 26.5l4.6 4.4v5.6" strokeWidth="3.6" />
      <path d="M20.6 19.4l5.2 3.4" strokeWidth="3" /><path d="M25.8 22.8 32.6 37.6" strokeWidth="1.8" />
    </g>
  </svg>;
}

const KEY = 'boundary-display';
const SIZES = [1, 1.12, 1.25, 1.4, 1.6];
export const DEFAULT_PREFS = { size: 0, contrast: 'standard', grayscale: false, lightBg: false, underline: false, readable: false, reduceMotion: false, voice: 'phone' };

export function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULT_PREFS }; }
}
function savePrefs(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable */ } }

export function applyPrefs(p) {
  const html = document.documentElement;
  // Enlarge the page content (not the top bar, menu or this panel, so they always stay reachable).
  html.style.setProperty('--a11y-zoom', String(SIZES[p.size] || 1));
  html.classList.toggle('a11y-big', (SIZES[p.size] || 1) > 1);
  html.classList.toggle('a11y-hc', p.contrast === 'high');
  html.classList.toggle('a11y-negative', p.contrast === 'negative');
  html.classList.toggle('a11y-gray', !!p.grayscale);
  html.classList.toggle('a11y-light', !!p.lightBg);
  html.classList.toggle('a11y-underline', !!p.underline);
  html.classList.toggle('a11y-readable', !!p.readable);
  html.classList.toggle('a11y-reduce-motion', !!p.reduceMotion);
  if (p.readable && !document.getElementById('a11y-font')) {
    const link = document.createElement('link');
    link.id = 'a11y-font'; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&display=swap';
    document.head.appendChild(link);
  }
}

const Toggle = ({ id, label, hint, checked, onChange }) => (
  <label className="a11y-toggle" htmlFor={id}>
    <input id={id} type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
  </label>
);

export function DisplaySettings({ onOpenStatement, compact = false }) {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(loadPrefs);
  const btnRef = useRef(null), panelRef = useRef(null);
  const update = patch => { const next = { ...prefs, ...patch }; setPrefs(next); savePrefs(next); applyPrefs(next); };
  useEffect(() => {
    if (!open) return;
    setTimeout(() => panelRef.current?.querySelector('button, input')?.focus(), 30);
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btnRef.current?.focus(); } };
    const onClick = e => { if (panelRef.current && !panelRef.current.contains(e.target) && !btnRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', onKey, true); document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onClick); };
  }, [open]);
  const pct = Math.round(SIZES[prefs.size] * 100);
  const changed = JSON.stringify(prefs) !== JSON.stringify(DEFAULT_PREFS);
  return <div className="a11y-wrap">
    <button ref={btnRef} type="button" className={'icon-button a11y-button' + (compact ? '' : ' with-label') + (changed ? ' is-changed' : '')}
      aria-expanded={open} aria-controls="a11y-panel" aria-label={compact ? 'Display and accessibility settings' : undefined} onClick={() => setOpen(!open)}>
      <PersonCane size={26} aria-hidden="true" />{!compact && <span>Display</span>}
    </button>
    {open && <section id="a11y-panel" ref={panelRef} className="a11y-panel" role="dialog" aria-labelledby="a11y-title">
      <div className="a11y-head"><h2 id="a11y-title">Display settings</h2>
        <button type="button" className="icon-button" aria-label="Close display settings" onClick={() => { setOpen(false); btnRef.current?.focus(); }}><X size={20} aria-hidden="true" /></button></div>
      <p className="a11y-note">Saved on this device only.</p>
      <div className="a11y-group" role="group" aria-labelledby="a11y-size-label">
        <span id="a11y-size-label" className="a11y-label">Text size</span>
        <div className="a11y-size">
          <button type="button" className="secondary-button" onClick={() => update({ size: Math.max(0, prefs.size - 1) })} disabled={prefs.size === 0}>Decrease text</button>
          <output aria-live="polite">{pct}%</output>
          <button type="button" className="secondary-button" onClick={() => update({ size: Math.min(SIZES.length - 1, prefs.size + 1) })} disabled={prefs.size === SIZES.length - 1}>Increase text</button>
        </div>
      </div>
      <fieldset className="a11y-group"><legend className="a11y-label">Read-aloud voice</legend>
        {[['phone', 'Phone voice only', 'One steady voice for everything'], ['scotty', 'Scotty where possible', 'Scotty reads times, team selection and standard steps; your phone reads the rest']].map(([v, l, h]) =>
          <label key={v} className="a11y-toggle" htmlFor={'a11y-v-' + v}><input id={'a11y-v-' + v} type="radio" name="a11y-voice" checked={prefs.voice === v} onChange={() => update({ voice: v })} /><span><strong>{l}</strong><small>{h}</small></span></label>)}
      </fieldset>
      <fieldset className="a11y-group"><legend className="a11y-label">Contrast</legend>
        {[['standard', 'Standard'], ['high', 'High contrast', 'Black text, strong borders'], ['negative', 'Negative contrast', 'Light text on a dark background']].map(([v, l, h]) =>
          <label key={v} className="a11y-toggle" htmlFor={'a11y-c-' + v}><input id={'a11y-c-' + v} type="radio" name="a11y-contrast" checked={prefs.contrast === v} onChange={() => update({ contrast: v })} /><span><strong>{l}</strong>{h && <small>{h}</small>}</span></label>)}
      </fieldset>
      <div className="a11y-group">
        <Toggle id="a11y-gray" label="Grayscale" hint="Removes colour" checked={prefs.grayscale} onChange={v => update({ grayscale: v })} />
        <Toggle id="a11y-light" label="Light background" hint="Plain white pages" checked={prefs.lightBg} onChange={v => update({ lightBg: v })} />
        <Toggle id="a11y-underline" label="Underline links and buttons" checked={prefs.underline} onChange={v => update({ underline: v })} />
        <Toggle id="a11y-readable" label="Readable font" hint="Atkinson Hyperlegible, designed for low vision" checked={prefs.readable} onChange={v => update({ readable: v })} />
        <Toggle id="a11y-motion" label="Reduce motion" hint="Turns off animation" checked={prefs.reduceMotion} onChange={v => update({ reduceMotion: v })} />
      </div>
      <div className="a11y-foot">
        <button type="button" className="secondary-button" onClick={() => update({ ...DEFAULT_PREFS })} disabled={!changed}>Reset</button>
        {onOpenStatement && <button type="button" className="text-button" onClick={() => { setOpen(false); onOpenStatement(); }}>Accessibility statement and feedback</button>}
      </div>
    </section>}
  </div>;
}

// Read aloud. Fixed phrases (selection status, times, standard run-sheet steps) play Scotty's
// pre-recorded voice. Anything typed by managers (match names, details, announcements) uses the
// phone's own voice. No server or API key is involved; clips are saved on the phone after first use.
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
const CLIP_REMOTE = 'https://hjtpfnodnnssisekyfkz.supabase.co/storage/v1/object/public/voice-clips/scotty/';
const CLIP_LOCAL = (import.meta.env.BASE_URL || './') + 'voice/';
const LOCAL_CLIPS = /^(n\d+|hundred|and)$/;
const clipUrl = k => (LOCAL_CLIPS.test(k) ? CLIP_LOCAL : CLIP_REMOTE) + k + '.mp3';
// Exact sentences Scotty can say (lower case, no full stop).
const PHRASES = {
  'you are selected': 'sel_in', 'you are not selected for this match': 'sel_out',
  'the team for this match has not been published yet': 'sel_pending', 'no match is scheduled yet': 'no_match',
  'now': 'now', 'next': 'next', 'next match': 'next_match', 'game-day plan': 'gd_plan', 'game-day run sheet': 'run_sheet',
  'innings break': 'innings_break', 'after match': 'after_match', 'after the match': 'after_match',
  'manager and support staff arrive': 't_staff', 'player arrival and change rooms': 't_arrival', 'move to team tent': 't_tent',
  'equipment set-up': 't_equip', 'match paperwork': 't_paper', 'warm-up': 't_warm', 'team briefing': 't_brief',
  'final preparations and toss': 't_toss', 'match commences': 't_start', 'team regroup': 't_regroup', 'debrief and pack-up': 't_debrief',
};
export function numberClips(n) {
  n = Math.round(Number(n));
  if (!(n >= 0) || n > 199) return null;
  const out = [];
  if (n >= 100) { out.push('hundred'); n -= 100; if (!n) return out; out.push('and'); }
  if (n <= 20) out.push('n' + n); else { out.push('n' + Math.floor(n / 10) * 10); if (n % 10) out.push('n' + (n % 10)); }
  return out;
}
export function timeClips(t) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?$/i.exec(String(t).trim());
  if (!m) return null;
  const h = +m[1], min = +(m[2] || 0);
  if (h < 1 || h > 12 || min > 59) return null;
  const out = numberClips(h);
  if (min) { if (min < 10) out.push('oh'); out.push(...numberClips(min)); }
  out.push(m[3].toLowerCase() === 'a' ? 'am' : 'pm');
  return out;
}
// Splits text into sentences and decides, for each, Scotty clips or phone voice.
export function planSpeech(text) {
  const parts = [];
  const add = (type, v) => { const last = parts[parts.length - 1]; if (last && last.type === type) { if (type === 'clips') last.keys.push('_pause', ...v); else last.text += ' ' + v; } else parts.push(type === 'clips' ? { type, keys: [...v] } : { type, text: v }); };
  for (const raw of String(text).split(/(?<=[.!?:])\s+/)) {
    const sentence = raw.trim(); if (!sentence) continue;
    const key = sentence.replace(/[.!?:]+$/, '').trim().toLowerCase();
    let keys = PHRASES[key] ? [PHRASES[key]] : timeClips(key);
    const bat = /^you are selected, batting (\d{1,2})$/.exec(key);
    if (bat) keys = ['sel_bat', ...numberClips(bat[1])];
    if (keys) add('clips', keys); else add('speak', sentence);
  }
  return parts;
}
let ctx = null; const buffers = {};
async function loadClip(k) {
  if (buffers[k]) return buffers[k];
  const url = clipUrl(k);
  let res = null, store = null;
  try { store = await caches.open('boundary-voice-v1'); res = await store.match(url); } catch { store = null; }
  if (!res) { res = await fetch(url); if (!res.ok) throw new Error('clip ' + k); try { await store?.put(url, res.clone()); } catch { /* storage full */ } }
  buffers[k] = await ctx.decodeAudioData(await res.arrayBuffer());
  return buffers[k];
}
let primed = null; // the silent warm-up utterance, if one is still queued
function phoneVoice(text, onEnd) {
  if (!canSpeak) { onEnd(); return; }
  let finished = false;
  const finish = () => { if (finished) return; finished = true; clearTimeout(guard); clearTimeout(noStart); onEnd(); };
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  u.voice = voices.find(v => v.lang === 'en-AU') || voices.find(v => v.lang?.startsWith('en')) || null;
  u.lang = u.voice?.lang || 'en-AU'; u.rate = 0.95;
  let started = false;
  u.onstart = () => { started = true; };
  u.onend = u.onerror = finish;
  // Never leave the button stuck: give up if speech does not start, or runs far too long.
  const guard = setTimeout(finish, 4000 + text.length * 120);
  const noStart = setTimeout(() => { if (!started) { window.speechSynthesis.cancel(); finish(); } }, 3500);
  if (primed) { primed = null; window.speechSynthesis.cancel(); setTimeout(() => window.speechSynthesis.speak(u), 60); }
  else window.speechSynthesis.speak(u);
}
let activeStop = null;
export function ReadAloud({ getText, label = 'Read aloud', className = '' }) {
  const [state, setState] = useState('idle'); // idle | playing
  const run = useRef(0);
  const stopRef = useRef(null);
  useEffect(() => () => { if (activeStop === stopRef.current) activeStop?.(); }, []);
  if (!canSpeak && !AC) return null;
  const stop = () => {
    run.current++;
    for (const src of stopRef.sources || []) { try { src.stop(); } catch { /* already stopped */ } }
    if (canSpeak) window.speechSynthesis.cancel();
    if (activeStop === stop) activeStop = null;
    setState('idle');
  };
  stopRef.current = stop;
  const start = () => {
    if (activeStop) activeStop();
    activeStop = stop;
    const id = ++run.current;
    const alive = () => run.current === id;
    setState('playing');
    const text = String(getText() || '').replace(/\s+/g, ' ').trim() || 'Nothing to read yet.';
    const parts = loadPrefs().voice === 'scotty' ? planSpeech(text) : [{ type: 'speak', text }];
    // Everything below up to the first await runs inside the tap, which iPhones require for sound.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older phones */ } // play even when the phone is on silent
    if (AC) {
      if (!ctx) ctx = new AC();
      ctx.resume().catch(() => {});
      try { const b = ctx.createBuffer(1, 1, 22050); const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch { /* ignore */ }
    }
    if (canSpeak) window.speechSynthesis.cancel();
    let first = null;
    if (parts[0]?.type === 'speak') first = new Promise(r => phoneVoice(parts[0].text, r)); // speak straight away, in the tap
    else if (canSpeak && parts.some(p => p.type === 'speak')) { primed = new SpeechSynthesisUtterance(' '); primed.volume = 0; window.speechSynthesis.speak(primed); }
    // Fetch the recordings while the phone voice (if any) is already talking.
    const loading = AC ? Promise.all(parts.filter(p => p.type === 'clips').flatMap(p => p.keys).filter(k => k !== '_pause').map(k => loadClip(k).catch(() => null))) : Promise.resolve();
    (async () => {
      if (first) await first;
      await loading;
      for (const p of parts.slice(first ? 1 : 0)) {
        if (!alive()) return;
        if (p.type === 'clips') {
          const bufs = AC ? p.keys.map(k => k === '_pause' ? 'pause' : buffers[k]) : [];
          if (!bufs.length || bufs.some(b => !b)) { // a recording could not be loaded (e.g. offline first time): phone voice instead
            await new Promise(r => phoneVoice(clipsText(p.keys), r)); continue;
          }
          if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* ignore */ } }
          await new Promise(r => {
            let t = ctx.currentTime + 0.05; const sources = [];
            bufs.forEach((b, i) => { if (b === 'pause') { t += 0.35; return; } const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(t); t += b.duration + (i < bufs.length - 1 ? 0.04 : 0.25); sources.push(src); });
            stopRef.sources = sources;
            sources[sources.length - 1].onended = r;
            setTimeout(r, (t - ctx.currentTime) * 1000 + 600); // safety net
          });
        } else {
          await new Promise(r => phoneVoice(p.text, r));
        }
      }
      if (alive()) stop();
    })();
  };
  const busy = state === 'playing';
  return <button type="button" className={'secondary-button read-aloud ' + className} aria-pressed={busy} onClick={busy ? stop : start}>
    {busy ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />} {busy ? 'Stop reading' : label}
  </button>;
}
// Words for clips, used only if a recording cannot be loaded.
const CLIP_WORDS = Object.fromEntries(Object.entries(PHRASES).map(([w, k]) => [k, w]));
Object.assign(CLIP_WORDS, { sel_bat: 'you are selected, batting', oh: 'oh', am: 'a m', pm: 'p m', hundred: 'one hundred', and: 'and' });
function clipsText(keys) { return keys.filter(k => k !== '_pause').map(k => CLIP_WORDS[k] || (k.startsWith('n') ? k.slice(1) : k)).join(' ') + '.'; }
