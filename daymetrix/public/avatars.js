// DayMetrix Crew avatars: original artwork, owned by DayMetrix.
// Each crew member IS the thing it handles: Budget is a dollar bill, Bible Study is a
// Bible with a cross, the Life CEO is a crowned briefcase, and so on. All share one
// friendly face so they read as one crew. Drawn in a 120x120 space on a dark tile.
(function (root) {
  const INK = '#16131f';

  function shade(hex, amt) { // amt -1..1: toward black / white
    const n = parseInt(hex.slice(1), 16), t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * p));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  // The shared face. x,y = center between the eyes. s = scale. light = white features (for dark surfaces).
  function face(x, y, s, light) {
    s = (s || 1) * 1.2;
    const f = light ? '#ffffff' : INK, hl = light ? INK : '#ffffff';
    const ex = 9 * s, rx = 4.4 * s, ry = 5.4 * s;
    return `<g class="dm-eyes"><ellipse cx="${x - ex}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"/><ellipse cx="${x + ex}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"/><circle cx="${x - ex + 1.5 * s}" cy="${y - 2 * s}" r="${1.6 * s}" fill="${hl}"/><circle cx="${x + ex + 1.5 * s}" cy="${y - 2 * s}" r="${1.6 * s}" fill="${hl}"/></g>`
      + `<path d="M${x - 5.5 * s} ${y + 9 * s}q${5.5 * s} ${4.6 * s} ${11 * s} 0" fill="none" stroke="${f}" stroke-width="${2.8 * s}" stroke-linecap="round"/>`
      + `<ellipse cx="${x - 15 * s}" cy="${y + 7 * s}" rx="${3.6 * s}" ry="${2.1 * s}" fill="#ff7aa2" fill-opacity=".45"/><ellipse cx="${x + 15 * s}" cy="${y + 7 * s}" rx="${3.6 * s}" ry="${2.1 * s}" fill="#ff7aa2" fill-opacity=".45"/>`;
  }
  const crown = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 22L2 4l9 8 7-12 7 12 9-8 2 18z" fill="#ffd35c" stroke="#b8860b" stroke-width="2" stroke-linejoin="round"/><circle cx="18" cy="1" r="2.6" fill="#ff5d8f"/><path d="M1 18h34" stroke="#b8860b" stroke-width="1.8"/></g>`;

  const CREW = {
    'life-ceo': { color: '#7c5cff', label: 'briefcase with a crown', draw: () =>
      `<path d="M46 40v-7a5 5 0 0 1 5-5h18a5 5 0 0 1 5 5v7" fill="none" stroke="#3b2a99" stroke-width="6"/>
       <rect x="16" y="40" width="88" height="60" rx="12" fill="#7c5cff" stroke="#3b2a99" stroke-width="3"/>
       <path d="M16 64h88" stroke="#3b2a99" stroke-width="2.5" stroke-opacity=".5"/>
       <rect x="54" y="58" width="12" height="10" rx="2.5" fill="#ffd35c" stroke="#b8860b" stroke-width="1.6"/>
       ${face(60, 80, 0.95)}${crown(42, 7, 1)}` },
    'business-finance': { color: '#f97316', label: 'calculator', draw: () =>
      `<rect x="30" y="14" width="60" height="94" rx="12" fill="#f97316" stroke="#9a3412" stroke-width="3"/>
       <rect x="38" y="22" width="44" height="32" rx="6" fill="#d9f99d" stroke="#9a3412" stroke-width="2"/>
       ${face(60, 35, 0.9)}
       <g fill="#fff7ed">${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${40 + c * 14}" y="${62 + r * 13}" width="10" height="9" rx="2.5"/>`).join('')).join('')}</g>
       <rect x="68" y="88" width="10" height="9" rx="2.5" fill="#22c55e"/>` },
    'budget': { color: '#22c55e', label: 'dollar bill', draw: () =>
      `<g transform="rotate(-9 60 60)"><rect x="14" y="30" width="92" height="56" rx="7" fill="#3f9e5a" stroke="#1f6b34" stroke-width="3"/></g>
       <rect x="14" y="36" width="92" height="56" rx="7" fill="#7fd696" stroke="#1f6b34" stroke-width="3"/>
       <rect x="21" y="43" width="78" height="42" rx="5" fill="none" stroke="#1f6b34" stroke-width="1.6" stroke-opacity=".55"/>
       <circle cx="29" cy="51" r="6" fill="#bff0cb" stroke="#1f6b34" stroke-width="1.4"/><circle cx="91" cy="77" r="6" fill="#bff0cb" stroke="#1f6b34" stroke-width="1.4"/>
       <path d="M29 47.5v7M91 73.5v7" stroke="#1f6b34" stroke-width="1.6" stroke-linecap="round"/>
       ${face(60, 61, 1)}` },
    'credit-coach': { color: '#06b6d4', label: 'credit card', draw: () =>
      `<rect x="12" y="28" width="96" height="62" rx="10" fill="#06b6d4" stroke="#0e7490" stroke-width="3"/>
       <rect x="12" y="38" width="96" height="10" fill="#0e7490" fill-opacity=".55"/>
       <rect x="22" y="56" width="18" height="14" rx="3" fill="#ffd35c" stroke="#b8860b" stroke-width="1.5"/>
       ${face(72, 63, 0.95)}
       <path d="M22 81h8M34 81h8M46 81h8" stroke="#ecfeff" stroke-width="3" stroke-linecap="round"/>
       <path d="M94 24l8-8m0 0h-7m7 0v7" stroke="#22c55e" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` },
    'trading-desk': { color: '#eab308', label: 'trading screen', draw: () =>
      `<path d="M52 92h16l4 14H48z" fill="#4b5563"/><rect x="38" y="104" width="44" height="6" rx="3" fill="#4b5563"/>
       <rect x="12" y="18" width="96" height="74" rx="10" fill="#1f2937" stroke="#eab308" stroke-width="4"/>
       <path d="M22 80l16-12 12 6 18-18 12 6 16-16" fill="none" stroke="#eab308" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".75"/>
       ${face(60, 44, 1, true)}` },
    'inbox-cleaner': { color: '#14b8a6', label: 'envelope', draw: () =>
      `<path d="M14 44L60 12l46 32z" fill="#99f6e4" stroke="#0f766e" stroke-width="3" stroke-linejoin="round"/>
       <rect x="14" y="44" width="92" height="58" rx="8" fill="#ccfbf1" stroke="#0f766e" stroke-width="3"/>
       <path d="M14 98l34-28M106 98L72 70" stroke="#0f766e" stroke-width="2" stroke-opacity=".5"/>
       ${face(60, 66, 1)}
       <path d="M98 14l2.6 5.4L106 22l-5.4 2.6L98 30l-2.6-5.4L90 22l5.4-2.6z" fill="#fff"/>` },
    'jtxd-marketing': { color: '#ec4899', label: 'megaphone', draw: () =>
      `<path d="M26 48L82 22v76L26 72z" fill="#ec4899" stroke="#9d174d" stroke-width="3" stroke-linejoin="round"/>
       <ellipse cx="82" cy="60" rx="9" ry="38" fill="#f9a8d4" stroke="#9d174d" stroke-width="3"/>
       <rect x="14" y="48" width="14" height="24" rx="4" fill="#9d174d"/>
       <path d="M40 74l6 22" stroke="#9d174d" stroke-width="6" stroke-linecap="round"/>
       ${face(54, 56, 0.85)}
       <path d="M98 40l10-6M100 60h12M98 80l10 6" stroke="#fde047" stroke-width="3.4" stroke-linecap="round"/>` },
    'ink-method': { color: '#a855f7', label: 'ink bottle with a quill', draw: () =>
      `<path d="M68 36C74 20 88 8 104 6c-4 14-16 26-32 32z" fill="#fff" stroke="#6b21a8" stroke-width="2"/><path d="M70 38L98 12" stroke="#6b21a8" stroke-width="1.6"/>
       <rect x="44" y="28" width="32" height="16" rx="4" fill="#7e22ce" stroke="#4c1d95" stroke-width="2.5"/>
       <rect x="24" y="42" width="72" height="64" rx="18" fill="#c4b5fd" stroke="#4c1d95" stroke-width="3"/>
       <path d="M26 80h68v8a16 16 0 0 1-16 16H42a16 16 0 0 1-16-16z" fill="#4c1d95"/>
       ${face(60, 62, 1)}` },
    'bible-study': { color: '#d9a35b', label: 'Bible with a cross', draw: () =>
      `<rect x="26" y="14" width="68" height="94" rx="7" fill="#6b3a1e" stroke="#3a1c0f" stroke-width="3"/>
       <rect x="88" y="18" width="7" height="86" rx="2" fill="#f5ecd7"/>
       <rect x="26" y="14" width="11" height="94" rx="4" fill="#4a2512"/>
       <path d="M64 22v28M53 32h22" stroke="#ffd35c" stroke-width="6" stroke-linecap="round"/>
       <rect x="43" y="58" width="42" height="36" rx="10" fill="#f5ecd7"/>
       ${face(64, 72, 0.85)}
       <path d="M80 106v12l-4-4-4 4v-12" fill="#ef4444"/>` },
    'liquor-murders': { color: '#ef4444', label: 'detective magnifying glass', draw: () =>
      `<path d="M74 74l28 28" stroke="#7c2d12" stroke-width="13" stroke-linecap="round"/>
       <circle cx="52" cy="56" r="34" fill="#bae6fd" stroke="#374151" stroke-width="8"/>
       <path d="M34 44a20 20 0 0 1 14-10" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>
       ${face(52, 60, 0.95)}
       <path d="M24 26q28-10 56 0q-6 5-28 5t-28-5z" fill="#3b2f2f"/><path d="M34 24q0-16 18-16t18 16q-18 5-36 0z" fill="#4a3b3b"/><path d="M34.5 20q17.5 5 35 0v4q-17.5 5-35 0z" fill="#ef4444"/>` },
    're-investor': { color: '#3b82f6', label: 'house', draw: () =>
      `<rect x="78" y="18" width="11" height="22" fill="#7f1d1d"/>
       <rect x="24" y="54" width="72" height="54" rx="4" fill="#3b82f6" stroke="#1e3a8a" stroke-width="3"/>
       <path d="M14 58L60 18l46 40" fill="#ef4444" stroke="#7f1d1d" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
       <rect x="52" y="86" width="16" height="22" rx="2" fill="#1e3a8a"/><circle cx="64" cy="97" r="1.6" fill="#ffd35c"/>
       ${face(60, 68, 0.9, true)}` },
    're-license': { color: '#0ea5e9', label: 'diploma with a graduation cap', draw: () =>
      `<rect x="16" y="46" width="88" height="50" rx="4" fill="#f8fafc" stroke="#0369a1" stroke-width="3"/>
       <ellipse cx="16" cy="71" rx="7" ry="25" fill="#e0f2fe" stroke="#0369a1" stroke-width="3"/><ellipse cx="104" cy="71" rx="7" ry="25" fill="#e0f2fe" stroke="#0369a1" stroke-width="3"/>
       ${face(56, 68, 0.9)}
       <path d="M88 92l-5 18 7-5 4 7 2-18" fill="#ef4444"/><circle cx="91" cy="90" r="8" fill="#ef4444" stroke="#991b1b" stroke-width="2"/>
       <path d="M30 26L60 14l30 12-30 12z" fill="#1e293b" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/><path d="M44 32v8q16 7 32 0v-8" fill="#1e293b"/>
       <path d="M86 27v14" stroke="#ffd35c" stroke-width="2.4"/><circle cx="86" cy="43" r="3.4" fill="#ffd35c"/>` },
    'weight': { color: '#f43f5e', label: 'heart in a sweatband', draw: () =>
      `<path d="M60 106C36 88 14 72 14 46a24 24 0 0 1 46-10 24 24 0 0 1 46 10c0 26-22 42-46 60z" fill="#f43f5e" stroke="#9f1239" stroke-width="3" stroke-linejoin="round"/>
       <path d="M17 36q43-18 86 0v10q-43-18-86 0z" fill="#fff"/><path d="M17 41q43-18 86 0" fill="none" stroke="#f43f5e" stroke-width="2.4"/>
       ${face(60, 64, 1)}` },
    'office-manager': { color: '#84cc16', label: 'clipboard', draw: () =>
      `<rect x="24" y="16" width="72" height="94" rx="9" fill="#a16207" stroke="#713f12" stroke-width="3"/>
       <rect x="32" y="28" width="56" height="74" rx="4" fill="#fff"/>
       <rect x="44" y="10" width="32" height="14" rx="5" fill="#84cc16" stroke="#3f6212" stroke-width="2.5"/>
       ${face(60, 50, 0.9)}
       <path d="M40 78l3 3 5-6M40 92l3 3 5-6" stroke="#65a30d" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="M54 79h26M54 93h20" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/>` },
    'crossroads': { color: '#c08a4a', label: 'signpost', draw: () =>
      `<rect x="55" y="14" width="10" height="96" rx="3" fill="#78350f"/><rect x="40" y="104" width="40" height="8" rx="3" fill="#78350f"/>
       <path d="M58 22h40l9 11-9 11H58z" fill="#e7b778" stroke="#78350f" stroke-width="2.5" stroke-linejoin="round"/>
       <path d="M64 33h28" stroke="#78350f" stroke-width="2.6" stroke-linecap="round" stroke-opacity=".6"/>
       <path d="M62 52H18l-9 15 9 15h44z" fill="#c08a4a" stroke="#78350f" stroke-width="2.5" stroke-linejoin="round"/>
       ${face(38, 64, 0.85)}` },
  };
  const FALLBACK = { color: '#8b8b98', label: 'crew member', draw: () => `<rect x="20" y="20" width="80" height="80" rx="24" fill="#8b8b98"/>${face(60, 58, 1)}` };

  // id: agent id. opts: { size, typing, title, tile (default true) }
  function dmAvatar(id, opts) {
    opts = opts || {};
    const a = CREW[id] || FALLBACK;
    const size = opts.size || 56;
    const tile = opts.tile !== false;
    const label = opts.title ? `role="img" aria-label="${String(opts.title).replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
    return `<svg class="dm-av${opts.typing ? ' dm-typing' : ''}" width="${size}" height="${size}" viewBox="0 0 120 120" ${label} xmlns="http://www.w3.org/2000/svg">`
      + (tile ? `<rect x="2" y="2" width="116" height="116" rx="34" fill="${shade(a.color, -0.74)}" stroke="${a.color}" stroke-opacity=".45" stroke-width="2.5"/>` : '')
      + `<g class="dm-wrap" transform="translate(60 60) scale(${tile ? 0.8 : 1}) translate(-60 -60)"><g class="dm-char">${a.draw()}</g></g></svg>`;
  }

  const CSS = `.dm-av{display:block;overflow:visible}.dm-av .dm-eyes{transform-box:fill-box;transform-origin:center;animation:dmBlink 7s infinite}.dm-av:nth-of-type(3n) .dm-eyes{animation-delay:2.3s}.dm-av.dm-typing .dm-char{animation:dmBob .9s ease-in-out infinite}@keyframes dmBlink{0%,95%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}@keyframes dmBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}@media (prefers-reduced-motion:reduce){.dm-av .dm-eyes,.dm-av .dm-char{animation:none}}`;

  root.dmAvatar = dmAvatar;
  root.DM_CREW = CREW;
  root.DM_AVATAR_CSS = CSS;
  if (typeof module !== 'undefined') module.exports = { dmAvatar, CREW, CSS };
})(typeof window !== 'undefined' ? window : globalThis);
