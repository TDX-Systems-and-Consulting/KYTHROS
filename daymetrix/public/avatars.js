// DayMetrix Crew avatars: original artwork, owned by DayMetrix.
// Each crew member is a glossy orb with a tilted "day ring" orbiting it (the sun
// rides the ring: DayMetrix = your day, in orbit), a friendly face, and a lane
// badge in the corner that shows what that agent does.
(function (root) {
  const CREW = {
    'life-ceo':         { color: '#7c5cff', glyph: 'M4 17h16M4.5 17L3.5 8l5 4 3.5-6 3.5 6 5-4-1 9' },
    'business-finance': { color: '#f97316', glyph: 'M5 20v-8M12 20V5M19 20v-5M3 20h18' },
    'budget':           { color: '#22c55e', glyph: 'M12 3v18M16 7.5c0-1.9-1.8-3-4-3s-4 1.1-4 3 1.8 2.6 4 3 4 1.1 4 3-1.8 3-4 3-4-1.1-4-3' },
    'credit-coach':     { color: '#06b6d4', glyph: 'M4 16a8 8 0 0 1 16 0M12 16l4-5M3 20h18' },
    'trading-desk':     { color: '#eab308', glyph: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
    'inbox-cleaner':    { color: '#14b8a6', glyph: 'M3 6h18v12H3zM3 7l9 6 9-6' },
    'jtxd-marketing':   { color: '#ec4899', glyph: 'M4 10v4l11 5V5L4 10zM15 9.5h2.5a2.5 2.5 0 0 1 0 5H15M7 14.5l1.5 5' },
    'ink-method':       { color: '#a855f7', glyph: 'M12 3l6.5 8L12 21l-6.5-10zM12 11v5' },
    'bible-study':      { color: '#d9a35b', glyph: 'M5 4h13v16H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11M11.5 7v6M9 9.5h5' },
    'liquor-murders':   { color: '#ef4444', glyph: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L21 21' },
    're-investor':      { color: '#3b82f6', glyph: 'M3 11l9-7 9 7M5.5 9.5V20h13V9.5M10 20v-5.5h4V20' },
    're-license':       { color: '#0ea5e9', glyph: 'M4 5h16v14H4zM7.5 15h9M7.5 11.5h3.5M15 10a1.6 1.6 0 1 0 0 .01' },
    'weight':           { color: '#f43f5e', glyph: 'M3 12h4l2.5-5 4 10 2.5-5H21' },
    'office-manager':   { color: '#84cc16', glyph: 'M9 3.5h6v3H9zM7 5H5v16h14V5h-2M8.5 12h7M8.5 16h7' },
    'crossroads':       { color: '#c08a4a', glyph: 'M12 3v18M12 6h6l2 2.5-2 2.5h-6M12 13H6l-2 2.5L6 18h6' },
  };
  const FALLBACK = { color: '#8b8b98', glyph: 'M12 7v6M12 16.5v.5' };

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
${badge ? `<g><circle cx="94" cy="94" r="17" fill="#141418" stroke="${base}" stroke-width="3.4"/><g transform="translate(85 85) scale(.75)" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="${a.glyph}"/></g></g>` : ''}
</svg>`;
  }

  const CSS = `.dm-av{display:block;overflow:visible}.dm-av .dm-eyes{transform-box:fill-box;transform-origin:center;animation:dmBlink 7s infinite}.dm-av:nth-of-type(3n) .dm-eyes{animation-delay:2.3s}.dm-av.dm-typing .dm-sun{animation:dmPulse 1s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes dmBlink{0%,95%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}@keyframes dmPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.45)}}@media (prefers-reduced-motion:reduce){.dm-av .dm-eyes,.dm-av .dm-sun{animation:none}}`;

  root.dmAvatar = dmAvatar;
  root.DM_CREW = CREW;
  root.DM_AVATAR_CSS = CSS;
  if (typeof module !== 'undefined') module.exports = { dmAvatar, CREW, CSS };
})(typeof window !== 'undefined' ? window : globalThis);
