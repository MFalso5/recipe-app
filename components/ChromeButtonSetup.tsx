'use client'
import { useEffect, useRef, useState } from 'react'

// Builds the "Save to Recipe Collector" bookmark button for desktop Chrome.
// The import key is typed here and built into the button in this browser only —
// it is never sent to or stored on the server by this page.

function buildBookmarklet(apiUrl: string, key: string): string {
  const code = `(function(){
var K=${JSON.stringify(key)},A=${JSON.stringify(apiUrl)},u=location.href,h=document.documentElement.outerHTML;
var b=document.createElement('div');
b.textContent='Sending to Recipe Collector… (up to a minute)';
b.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;background:#1f2937;color:#fff;padding:12px 16px;border-radius:10px;font:14px -apple-system,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:360px';
document.body.appendChild(b);
function done(m){b.textContent=m;setTimeout(function(){b.remove()},7000)}
fetch(A,{method:'POST',headers:{'Content-Type':'application/json','X-Import-Key':K},body:JSON.stringify({url:u,html:h})})
.then(function(r){return r.json()}).then(function(d){done(d.message||'Done')})
.catch(function(){
b.remove();
var f=document.createElement('form');f.method='POST';f.action=A;f.target='_blank';f.enctype='multipart/form-data';f.style.display='none';
[['key',K],['url',u],['html',h]].forEach(function(p){var t=document.createElement('textarea');t.name=p[0];t.value=p[1];f.appendChild(t)});
document.body.appendChild(f);f.submit();
});
})();`
  return 'javascript:' + encodeURIComponent(code.replace(/\n/g, ''))
}

export default function ChromeButtonSetup() {
  const [key, setKey] = useState('')
  const linkRef = useRef<HTMLAnchorElement>(null)

  useEffect(function() {
    if (!linkRef.current) return
    if (key.trim()) {
      linkRef.current.setAttribute('href', buildBookmarklet(window.location.origin + '/api/share-import', key.trim()))
    } else {
      linkRef.current.removeAttribute('href')
    }
  }, [key])

  const ready = key.trim().length > 0

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 16, padding: '24px', marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>Desktop Chrome Button</h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.6 }}>
        A bookmark button that sends the recipe page you are looking at to your library — works on sites that block normal URL import.
        Your import key is built into the button in this browser only.
      </p>
      <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>1. Paste your import key</label>
      <input className="input" type="password" autoComplete="off" placeholder="Import key"
        value={key} onChange={function(e) { setKey(e.target.value) }} style={{ marginBottom: 16 }} />
      <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>2. Drag this button to your bookmarks bar</label>
      <a ref={linkRef}
        onClick={function(e) { e.preventDefault() }}
        style={{
          display: 'inline-block', padding: '10px 16px', borderRadius: 10, fontSize: 14, fontWeight: 600, textDecoration: 'none',
          background: ready ? 'var(--accent)' : 'var(--tag)', color: ready ? '#fff' : 'var(--muted)',
          cursor: ready ? 'grab' : 'not-allowed', userSelect: 'none'
        }}>
        📥 Save to Recipe Collector
      </a>
      <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 12, lineHeight: 1.6 }}>
        Show the bookmarks bar with Cmd+Shift+B. Then, on any recipe page, click the button. A small box in the corner says when it&rsquo;s saved; the recipe waits for you on Batch Import.
      </p>
    </div>
  )
}
