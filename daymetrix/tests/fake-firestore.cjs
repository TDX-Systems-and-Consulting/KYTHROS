// A small in-memory Firestore for testing the bot server without the network.
const INC = Symbol('inc'), TS = Symbol('ts'), DEL = Symbol('del');
const FieldValue = { increment: (n) => ({ [INC]: n }), serverTimestamp: () => ({ [TS]: 1 }), delete: () => ({ [DEL]: 1 }), arrayRemove: () => [] };
let clock = 1, ids = 1;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(TS in v) && !(INC in v) && !(DEL in v);
function apply(cur, val, merge) {
  const out = merge ? { ...cur } : {};
  for (const [k, v] of Object.entries(val)) {
    if (v && typeof v === 'object' && INC in v) out[k] = (Number((cur || {})[k]) || 0) + v[INC];
    else if (v && typeof v === 'object' && TS in v) out[k] = clock++;
    else if (v && typeof v === 'object' && DEL in v) delete out[k];
    else if (isObj(v)) out[k] = apply(merge ? (cur || {})[k] || {} : {}, v, merge);
    else out[k] = v;
  }
  return out;
}
function make() {
  const store = new Map();
  const snap = (path) => ({ id: path.split('/').pop(), ref: doc(path), exists: store.has(path), data: () => (store.has(path) ? structuredClone(store.get(path)) : undefined) });
  const doc = (path) => ({
    id: path.split('/').pop(), path, get: async () => snap(path), collection: (c) => col(`${path}/${c}`),
    set: async (v, o) => { store.set(path, apply(store.get(path) || {}, v, !!(o && o.merge))); },
    update: async (v) => { if (!store.has(path)) throw new Error('no doc ' + path); store.set(path, { ...store.get(path), ...apply(store.get(path), v, false) }); },
    create: async (v) => { if (store.has(path)) throw Object.assign(new Error('6 ALREADY_EXISTS: already exists'), { code: 6 }); store.set(path, apply({}, v, false)); },
    delete: async () => { store.delete(path); },
  });
  const query = (path, f = [], ord = null, lim = 1e9) => ({
    where: (k, op, v) => query(path, [...f, [k, op, v]], ord, lim), orderBy: (k, dir) => query(path, f, [k, dir], lim), limit: (n) => query(path, f, ord, n),
    get: async () => {
      let rows = [...store.keys()].filter((p) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/')).map(snap);
      rows = rows.filter((r) => f.every(([k, op, v]) => (op === '==' ? r.data()[k] === v : op === 'in' ? v.includes(r.data()[k]) : op === 'array-contains' ? (r.data()[k] || []).includes(v) : r.data()[k] <= v)));
      if (ord) rows.sort((a, b) => ((a.data()[ord[0]] || 0) - (b.data()[ord[0]] || 0)) * (ord[1] === 'desc' ? -1 : 1));
      rows = rows.slice(0, lim); return { docs: rows, size: rows.length, empty: !rows.length, forEach: (f) => rows.forEach(f) };
    },
  });
  const col = (path) => ({ ...query(path), doc: (id) => doc(`${path}/${id || 'auto' + ids++}`), add: async (v) => { const d = doc(`${path}/auto${ids++}`); await d.set(v); return d; } });
  const db = { doc, collection: col, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, v, o) => r.set(v, o), update: (r, v) => r.update(v) }), store };
  return db;
}
module.exports = { make, FieldValue };
