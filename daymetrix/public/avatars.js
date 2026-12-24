// DayMetrix Crew avatars: original studio renders, owned by DayMetrix.
// Each agent is shown as the real object of its lane: a leather briefcase for the
// Life CEO, cash for Budget, a Bible with a cross for Bible Study, and so on.
// Images live in /crew/<agent-id>.webp (512x512).
(function (root) {
  const CREW = {
    'life-ceo': 'Executive briefcase', 'business-finance': 'Calculator', 'budget': 'Cash',
    'credit-coach': 'Metal credit card', 'trading-desk': 'Bronze bull', 'inbox-cleaner': 'Sealed envelope',
    'marketing': 'Marketing',
    'jobsmetrix-bot': 'Hard hat on blueprints',
    'jtxd-marketing': 'Megaphone', 'ink-method': 'Fountain pen and ink', 'bible-study': 'Bible with a cross',
    'liquor-murders': 'Detective hat and magnifying glass', 're-investor': 'Architectural house model',
    're-license': 'Graduation cap and diploma', 'weight': 'Dumbbell and fitness band',
    'office-manager': 'Clipboard', 'crossroads': 'Crossroads signpost',
  };

  // AVATARS_V1: the signed-in user's own photos (users/{uid}/avatars), held in memory only.
  // A bot with no photo falls back to its studio render.
  let PHOTOS = {};
  const isPhoto = (d) => typeof d === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d);
  function dmSetPhotos(map) { PHOTOS = {}; Object.keys(map || {}).forEach((k) => { if (isPhoto(map[k])) PHOTOS[k] = map[k]; }); }

  // id: agent id. opts: { size, typing, title }
  function dmAvatar(id, opts) {
    opts = opts || {};
    const size = opts.size || 56;
    const r = Math.round(size * 0.24);
    const alt = opts.title ? String(opts.title).replace(/"/g, '&quot;') : '';
    const photo = Object.prototype.hasOwnProperty.call(PHOTOS, id) ? PHOTOS[id] : '';
    if (!photo && !CREW[id]) {
      return `<span class="dm-av dm-av-x" style="width:${size}px;height:${size}px;border-radius:${r}px;font-size:${Math.round(size * 0.36)}px" ${alt ? `role="img" aria-label="${alt}"` : 'aria-hidden="true"'}>${(opts.title || '?').trim().charAt(0).toUpperCase()}</span>`;
    }
    return `<img class="dm-av${opts.typing ? ' dm-typing' : ''}" src="${photo || `/crew/${id}.webp`}" width="${size}" height="${size}" alt="${alt}" ${alt ? '' : 'aria-hidden="true"'} loading="lazy" decoding="async" style="border-radius:${r}px">`;
  }

  const CSS = `.dm-av{display:block;flex:none;object-fit:cover;background:#1a1a1f;box-shadow:0 0 0 1px rgba(255,255,255,.08),0 6px 18px rgba(0,0,0,.45)}.dm-av-x{display:flex;align-items:center;justify-content:center;color:#d4d4d8;font-weight:700;font-family:inherit}.dm-av.dm-typing{animation:dmGlow 1.2s ease-in-out infinite}@keyframes dmGlow{0%,100%{box-shadow:0 0 0 1px rgba(255,255,255,.08),0 6px 18px rgba(0,0,0,.45)}50%{box-shadow:0 0 0 2px rgba(255,255,255,.35),0 0 18px rgba(255,255,255,.18)}}@media (prefers-reduced-motion:reduce){.dm-av.dm-typing{animation:none}}`;

  root.dmAvatar = dmAvatar;
  root.dmSetPhotos = dmSetPhotos;
  root.dmHasPhoto = (id) => Object.prototype.hasOwnProperty.call(PHOTOS, id);
  root.DM_CREW = CREW;
  root.DM_AVATAR_CSS = CSS;
  if (typeof module !== 'undefined') module.exports = { dmAvatar, dmSetPhotos, CREW, CSS };
})(typeof window !== 'undefined' ? window : globalThis);
