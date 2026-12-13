// DayMetrix Crew avatars: original artwork, owned by DayMetrix.
// Each crew member is a glossy orb with a tilted "day ring" orbiting it (the sun
// rides the ring: DayMetrix = your day, in orbit), a friendly face, and a lane
// badge in the corner that shows what that agent does.
(function (root) {
  // hat: drawn over the head; item: held in front (lower right). 120x120 space, orb at (60,60) r37.
  const INK = '#16131f';
  const CREW = {
    'life-ceo': { color: '#7c5cff', hat:
      `<path d="M38 31L40 10l11 11 9-15 9 15 11-11 2 21z" fill="#ffd35c" stroke="#c9961a" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="9" r="3" fill="#ff5d8f"/><circle cx="40" cy="11" r="2.6" fill="#5dd6ff"/><circle cx="80" cy="11" r="2.6" fill="#5dd6ff"/><path d="M39 26h42" stroke="#c9961a" stroke-width="2"/>`,
      item: `<path d="M55.5 84h9l-2.5 4 3.5 11-6 6-6-6 3.5-11z" fill="#1f1a33" stroke="#ffd35c" stroke-width="1.4" stroke-linejoin="round"/>` },
    'business-finance': { color: '#f97316', hat:
      `<path d="M27 40Q60 18 93 40Q60 30 27 40z" fill="#22c55e" fill-opacity=".85" stroke="#15803d" stroke-width="2"/><path d="M33 34Q60 20 87 34" fill="none" stroke="#15803d" stroke-width="3"/>`,
      item: `<rect x="84" y="78" width="26" height="34" rx="4" fill="#2b2b33" stroke="#fff" stroke-width="2"/><rect x="88" y="82" width="18" height="8" rx="1.5" fill="#a3e635"/><g fill="#fff"><circle cx="91" cy="96" r="2"/><circle cx="97" cy="96" r="2"/><circle cx="103" cy="96" r="2"/><circle cx="91" cy="103" r="2"/><circle cx="97" cy="103" r="2"/><circle cx="103" cy="103" r="2" fill="#f97316"/></g>` },
    'budget': { color: '#22c55e', hat: '',
      item: `<g transform="rotate(-16 96 96)"><rect x="78" y="86" width="36" height="20" rx="2.5" fill="#86d39a" stroke="#1f6b34" stroke-width="2"/></g><g transform="rotate(-4 96 98)"><rect x="78" y="90" width="36" height="20" rx="2.5" fill="#5cc07a" stroke="#1f6b34" stroke-width="2"/><circle cx="96" cy="100" r="6.5" fill="#d8f5df" stroke="#1f6b34" stroke-width="1.6"/><path d="M96 95.5v9M98.2 97.4c0-.9-1-1.4-2.2-1.4s-2.2.6-2.2 1.5 1 1.3 2.2 1.5 2.2.6 2.2 1.5-1 1.5-2.2 1.5-2.2-.6-2.2-1.4" fill="none" stroke="#1f6b34" stroke-width="1.4" stroke-linecap="round"/></g>` },
    'credit-coach': { color: '#06b6d4', hat:
      `<path d="M33 33Q35 12 60 12T87 33z" fill="#0e7490"/><path d="M84 31q16 1 22 8q-12 1-24-3z" fill="#155e75"/><circle cx="60" cy="12" r="3" fill="#155e75"/>`,
      item: `<rect x="80" y="82" width="32" height="26" rx="5" fill="#fff" stroke="#155e75" stroke-width="2"/><path d="M86 102a10 10 0 0 1 20 0" fill="none" stroke="#ef4444" stroke-width="3"/><path d="M96 102a10 10 0 0 1 10-10" fill="none" stroke="#22c55e" stroke-width="3"/><path d="M96 102l6-7" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>` },
    'trading-desk': { color: '#eab308', hat:
      `<path d="M27 56Q27 16 60 16T93 56" fill="none" stroke="#2b2b33" stroke-width="5" stroke-linecap="round"/><rect x="20" y="48" width="12" height="18" rx="5" fill="#2b2b33"/><rect x="88" y="48" width="12" height="18" rx="5" fill="#2b2b33"/><path d="M26 64q2 14 18 14" fill="none" stroke="#2b2b33" stroke-width="3" stroke-linecap="round"/><circle cx="45" cy="78" r="3" fill="#2b2b33"/>`,
      item: `<rect x="80" y="80" width="32" height="30" rx="4" fill="#111827" stroke="#fff" stroke-width="2"/><path d="M86 88v14M93 92v12M100 86v10M107 84v12" stroke="#94a3b8" stroke-width="1.4"/><rect x="84.5" y="91" width="3" height="7" fill="#22c55e"/><rect x="91.5" y="95" width="3" height="6" fill="#ef4444"/><rect x="98.5" y="88" width="3" height="6" fill="#22c55e"/><rect x="105.5" y="86" width="3" height="7" fill="#22c55e"/>` },
    'inbox-cleaner': { color: '#14b8a6', hat: '',
      item: `<path d="M110 68L92 100" stroke="#a16207" stroke-width="4.5" stroke-linecap="round"/><path d="M86 96l12 7-8 12-14-9z" fill="#fbbf24" stroke="#a16207" stroke-width="2" stroke-linejoin="round"/><path d="M80 108l3-4M85 111l3-4M90 114l3-4" stroke="#a16207" stroke-width="1.6"/><path d="M104 104l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#fff"/>` },
    'jtxd-marketing': { color: '#ec4899', hat: '',
      item: `<path d="M82 92l24-12v28l-24-10z" fill="#fff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><rect x="76" y="90" width="8" height="10" rx="2" fill="${INK}"/><path d="M84 99l2 10" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M110 86l5-4M111 94h6M110 102l5 4" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/>` },
    'ink-method': { color: '#a855f7', hat: '',
      item: `<g transform="rotate(35 96 96)"><rect x="91" y="70" width="10" height="28" rx="3" fill="#1f1a33"/><rect x="91" y="86" width="10" height="4" fill="#ffd35c"/><path d="M91 98h10l-5 14z" fill="#ffd35c" stroke="#c9961a" stroke-width="1.4"/><path d="M96 101v7" stroke="#1f1a33" stroke-width="1.4"/></g><path d="M84 110c0-4 4-8 4-8s4 4 4 8a4 4 0 0 1-8 0z" fill="#1e1b4b"/>` },
    'bible-study': { color: '#d9a35b', hat: '',
      item: `<rect x="80" y="78" width="30" height="36" rx="3.5" fill="#5b2e1a" stroke="#3a1c0f" stroke-width="2"/><rect x="80" y="78" width="6" height="36" rx="2" fill="#3a1c0f"/><path d="M98 84v22M91 92h14" stroke="#ffd35c" stroke-width="3.4" stroke-linecap="round"/><path d="M108 114v6l-2-2-2 2v-6" fill="#ef4444"/>` },
    'liquor-murders': { color: '#ef4444', hat:
      `<path d="M24 34q36-12 72 0q-8 6-36 6t-36-6z" fill="#3b2f2f"/><path d="M38 32q0-22 22-22t22 22q-22 6-44 0z" fill="#4a3b3b"/><path d="M38.5 27q21.5 6 43 0v5q-21.5 6-43 0z" fill="#b91c1c"/>`,
      item: `<circle cx="92" cy="92" r="11" fill="#bae6fd" fill-opacity=".55" stroke="#2b2b33" stroke-width="4"/><path d="M100 100l11 11" stroke="#2b2b33" stroke-width="6" stroke-linecap="round"/><path d="M87 88a6 6 0 0 1 5-3" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>` },
    're-investor': { color: '#3b82f6', hat:
      `<path d="M30 34Q32 10 60 10T90 34z" fill="#facc15" stroke="#ca8a04" stroke-width="2"/><path d="M24 34h72v5H24z" fill="#facc15" stroke="#ca8a04" stroke-width="2" stroke-linejoin="round"/><path d="M60 10v24M48 13v20M72 13v20" stroke="#ca8a04" stroke-width="2"/>`,
      item: `<path d="M80 96l16-14 16 14v18H80z" fill="#fff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><path d="M77 98l19-17 19 17" fill="none" stroke="#ef4444" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="92" y="102" width="8" height="12" fill="#3b82f6"/>` },
    're-license': { color: '#0ea5e9', hat:
      `<path d="M26 22L60 9l34 13-34 13z" fill="#1e293b" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/><path d="M42 28v9q18 8 36 0v-9" fill="#1e293b"/><path d="M90 23v14" stroke="#ffd35c" stroke-width="2.4"/><circle cx="90" cy="39" r="3.4" fill="#ffd35c"/>`,
      item: `<rect x="78" y="84" width="34" height="24" rx="3.5" fill="#fff" stroke="#0369a1" stroke-width="2"/><circle cx="87" cy="94" r="4.5" fill="#7dd3fc"/><path d="M95 92h12M95 97h9M82 103h25" stroke="#0369a1" stroke-width="2" stroke-linecap="round"/>` },
    'weight': { color: '#f43f5e', hat:
      `<path d="M24 46Q60 26 96 46v8Q60 34 24 54z" fill="#fff"/><path d="M24 50Q60 30 96 50" fill="none" stroke="#f43f5e" stroke-width="2.4"/>`,
      item: `<path d="M84 98h24" stroke="#4b5563" stroke-width="4" stroke-linecap="round"/><rect x="78" y="88" width="7" height="20" rx="2" fill="#2b2b33"/><rect x="107" y="88" width="7" height="20" rx="2" fill="#2b2b33"/><rect x="73" y="91" width="5" height="14" rx="2" fill="#2b2b33"/><rect x="114" y="91" width="5" height="14" rx="2" fill="#2b2b33"/>` },
    'office-manager': { color: '#84cc16', hat: '', face:
      `<g fill="none" stroke="${INK}" stroke-width="2.4"><circle cx="47.5" cy="58" r="10"/><circle cx="72.5" cy="58" r="10"/><path d="M57.5 57q2.5-3 5 0M37.5 56l-9-4M82.5 56l9-4"/></g>`,
      item: `<rect x="80" y="80" width="28" height="34" rx="3" fill="#b45309"/><rect x="84" y="86" width="20" height="25" rx="1.5" fill="#fff"/><rect x="88" y="77" width="12" height="7" rx="2" fill="#94a3b8"/><path d="M87 93h14M87 99h14M87 105h9" stroke="#65a30d" stroke-width="2" stroke-linecap="round"/>` },
    'crossroads': { color: '#c08a4a', hat: '',
      item: `<path d="M96 76v40" stroke="#78350f" stroke-width="4" stroke-linecap="round"/><path d="M96 80h16l4 5-4 5H96z" fill="#fde68a" stroke="#78350f" stroke-width="1.8" stroke-linejoin="round"/><path d="M96 94H80l-4 5 4 5h16z" fill="#fde68a" stroke="#78350f" stroke-width="1.8" stroke-linejoin="round"/>` },
  };
  const FALLBACK = { color: '#8b8b98', hat: '', item: '' };

  function shade(hex, amt) { // amt -1..1: toward black / white
    const n = parseInt(hex.slice(1), 16), t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * p));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  let seq = 0;

  // id: agent id. opts: { size, badge (default size>=36), color (override), typing, title }
  function dmAvatar(id, opts) {
    opts = opts || {};
    const a = CREW[id] || FALLBACK;
    const base = opts.color || a.color;
    const size = opts.size || 56;
    const badge = opts.badge === undefined ? size >= 36 : opts.badge;
    const u = 'dm' + (++seq) + Math.random().toString(36).slice(2, 6);
    const hi = shade(base, 0.45), lo = shade(base, -0.38), ring = shade(base, 0.6);
    const label = opts.title ? `role="img" aria-label="${String(opts.title).replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
    return `<svg class="dm-av${opts.typing ? ' dm-typing' : ''}" width="${size}" height="${size}" viewBox="0 0 120 120" ${label} xmlns="http://www.w3.org/2000/svg">
<defs><radialGradient id="${u}g" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${lo}"/></radialGradient></defs>
<g transform="rotate(-18 60 62)"><path d="M8 62a52 13 0 0 1 104 0" fill="none" stroke="${ring}" stroke-opacity=".55" stroke-width="3.2" stroke-linecap="round"/></g>
<circle cx="60" cy="60" r="37" fill="url(#${u}g)"/>
<ellipse cx="49" cy="40" rx="13" ry="7" fill="#fff" fill-opacity=".22" transform="rotate(-24 49 40)"/>
<g class="dm-eyes"><ellipse cx="47.5" cy="58" rx="5.4" ry="6.6" fill="#16131f"/><ellipse cx="72.5" cy="58" rx="5.4" ry="6.6" fill="#16131f"/><circle cx="49.4" cy="55.4" r="1.9" fill="#fff"/><circle cx="74.4" cy="55.4" r="1.9" fill="#fff"/></g>
<path d="M53 70.5q7 5.5 14 0" fill="none" stroke="#16131f" stroke-width="3.2" stroke-linecap="round"/>
<ellipse cx="40" cy="67" rx="4.6" ry="2.6" fill="#ff8fb1" fill-opacity=".35"/><ellipse cx="80" cy="67" rx="4.6" ry="2.6" fill="#ff8fb1" fill-opacity=".35"/>
<g transform="rotate(-18 60 62)"><path d="M8 62a52 13 0 0 0 104 0" fill="none" stroke="${ring}" stroke-width="3.6" stroke-linecap="round"/><circle class="dm-sun" cx="30.2" cy="72.6" r="5.6" fill="#ffd35c" stroke="#fff6d8" stroke-width="1.6"/></g>
${a.face || ''}${badge ? (a.hat || '') + (a.item || '') : (a.hat || '')}
</svg>`;
  }

  const CSS = `.dm-av{display:block;overflow:visible}.dm-av .dm-eyes{transform-box:fill-box;transform-origin:center;animation:dmBlink 7s infinite}.dm-av:nth-of-type(3n) .dm-eyes{animation-delay:2.3s}.dm-av.dm-typing .dm-sun{animation:dmPulse 1s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes dmBlink{0%,95%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}@keyframes dmPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.45)}}@media (prefers-reduced-motion:reduce){.dm-av .dm-eyes,.dm-av .dm-sun{animation:none}}`;

  root.dmAvatar = dmAvatar;
  root.DM_CREW = CREW;
  root.DM_AVATAR_CSS = CSS;
  if (typeof module !== 'undefined') module.exports = { dmAvatar, CREW, CSS };
})(typeof window !== 'undefined' ? window : globalThis);
