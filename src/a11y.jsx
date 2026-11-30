// Boundary display settings and read-aloud.
// Settings are stored on this device only (localStorage) and applied as classes on <html>,
// so they work on the sign-in screen as well as inside the app.
import React, { useEffect, useRef, useState } from 'react';
import { Accessibility, Square, Volume2, X } from 'lucide-react';

const KEY = 'boundary-display';
const SIZES = [1, 1.12, 1.25, 1.4, 1.6];
export const DEFAULT_PREFS = { size: 0, contrast: 'standard', grayscale: false, lightBg: false, underline: false, readable: false, reduceMotion: false };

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
      <Accessibility size={20} aria-hidden="true" />{!compact && <span>Display</span>}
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

// Read aloud. Uses Scotty (recorded by the server through ElevenLabs) when available, and the
// phone's own voice when offline or if Scotty is unavailable. One item speaks at a time.
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const SILENT = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAADAAABZwAMjIyMjIyMjJFRUVFRUVFRVhYWFhYWFhYampqampqampqfX19fX19fX2QkJCQkJCQkKKioqKioqKiorW1tbW1tbW1yMjIyMjIyMja2tra2tra2trt7e3t7e3t7f//////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQDNwAAAAAAAAWcHqGxZwAAAAAAAAAAAAAAAAD/80DEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsRbAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80DEpAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsSjAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';
let voiceProvider = null;          // async (text) => url | null, set by the app once signed in
export function setVoiceProvider(fn) { voiceProvider = fn; }
let player = null, activeStop = null;
function phoneVoice(text, onEnd) {
  if (!canSpeak) { onEnd(); return false; }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  u.voice = voices.find(v => v.lang === 'en-AU') || voices.find(v => v.lang?.startsWith('en')) || null;
  u.lang = u.voice?.lang || 'en-AU'; u.rate = 0.95;
  u.onend = u.onerror = onEnd;
  window.speechSynthesis.speak(u);
  return true;
}
export function ReadAloud({ getText, label = 'Read aloud', className = '' }) {
  const [state, setState] = useState('idle'); // idle | loading | playing | tap
  const pending = useRef(null);
  useEffect(() => () => { if (activeStop === stopRef.current) activeStop?.(); }, []);
  const stopRef = useRef(null);
  if (!canSpeak && !voiceProvider) return null;
  const stop = () => { try { player?.pause(); } catch { /* ignore */ } if (canSpeak) window.speechSynthesis.cancel(); pending.current = null; setState('idle'); };
  stopRef.current = stop;
  const done = () => { setState('idle'); if (activeStop === stop) activeStop = null; };
  const playUrl = url => { player.src = url; player.onended = done; player.onerror = done; return player.play().then(() => setState('playing')); };
  const start = async () => {
    if (state === 'tap' && pending.current) { const p = pending.current; pending.current = null; if (p.url) playUrl(p.url).catch(done); else { setState('playing'); phoneVoice(p.text, done); } return; }
    if (activeStop) activeStop();
    activeStop = stop;
    const text = String(getText() || '').replace(/\s+/g, ' ').trim() || 'Nothing to read yet.';
    if (!voiceProvider || !navigator.onLine) { setState('playing'); phoneVoice(text, done); return; }
    // Unlock audio during the tap (iPhones only allow sound that starts from a tap).
    if (!player) player = new Audio();
    player.src = SILENT; player.play().catch(() => {});
    setState('loading');
    let url = null;
    try { url = await voiceProvider(text); } catch { url = null; }
    if (activeStop !== stop) return; // stopped or replaced while loading
    if (url) { playUrl(url).catch(() => { pending.current = { url }; setState('tap'); }); return; }
    setState('playing');
    if (!phoneVoice(text, done)) done();
  };
  const busy = state === 'loading' || state === 'playing';
  return <button type="button" className={'secondary-button read-aloud ' + className} aria-pressed={busy} onClick={busy ? stop : start}>
    {busy ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />} {state === 'loading' ? 'Getting Scotty… (tap to stop)' : state === 'playing' ? 'Stop reading' : state === 'tap' ? 'Tap to play' : label}
  </button>;
}
