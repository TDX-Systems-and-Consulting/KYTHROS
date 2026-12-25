// pdfkit writes joined letters (fi, ff, fl) in a form many readers misread, so copying or searching a PDF turned
// "first" into "frst". This writes them the standard way. The printed page does not change.
module.exports = function fixCopiedText(doc) {
  const proto = Object.getPrototypeOf(doc._font); if (!proto.toUnicodeCmap || proto.toUnicodeCmap.fixed) return;
  const orig = proto.toUnicodeCmap;
  proto.toUnicodeCmap = function () {
    const d = this.document, ref = d.ref;
    d.ref = (...a) => { const r = ref.apply(d, a), end = r.end; r.end = (s) => end.call(r, typeof s === 'string' ? s.replace(/<([0-9a-f]{4}(?: [0-9a-f]{4})+)>/gi, (m, h) => `<${h.replace(/ /g, '')}>`) : s); return r; };
    try { return orig.call(this); } finally { d.ref = ref; }
  };
  proto.toUnicodeCmap.fixed = true;
};
