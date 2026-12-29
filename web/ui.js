// Small helpers shared by both sides of the call.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list' && !k.startsWith('aria')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(k => k != null && k !== false)); return e;
}
export const post = async (url, body, token) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Something went wrong. Please try again.'); return j;
};
export const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ROOK = '<svg viewBox="-6 10 212 250" aria-hidden="true"><rect x="50" y="232" width="38" height="24" rx="12" fill="#151238"/><rect x="112" y="232" width="38" height="24" rx="12" fill="#151238"/><path d="M48 92H152L168 222Q170 242 150 242H50Q30 242 32 222Z" fill="#FF5232"/><path d="M47 104H153L156 126H44Z" fill="#D93A1C"/><g fill="#FF5232"><rect x="22" y="16" width="44" height="62" rx="11"/><rect x="78" y="16" width="44" height="62" rx="11"/><rect x="134" y="16" width="44" height="62" rx="11"/><rect x="22" y="50" width="156" height="62" rx="16"/></g><circle cx="68" cy="106" r="30" fill="#fff"/><circle cx="132" cy="106" r="30" fill="#fff"/><circle cx="68" cy="106" r="15" fill="#151238"/><circle cx="132" cy="106" r="15" fill="#151238"/><circle cx="74" cy="100" r="5" fill="#fff"/><circle cx="138" cy="100" r="5" fill="#fff"/><circle cx="50" cy="152" r="10" fill="#FF9BD2"/><circle cx="150" cy="152" r="10" fill="#FF9BD2"/><path d="M84 154Q100 172 116 154" fill="none" stroke="#151238" stroke-width="7" stroke-linecap="round"/></svg>';
export const mascot = () => { const d = h('div', { class: 'mascot' }); d.innerHTML = ROOK; return d; };
