// ONE_LOGIN_V1: decides which Jaxed account this browser should be showing.
// The DayMetrix/JobsMetrix sign-in is the one that counts. When it's there, the server opens the
// matching Jaxed account; when it goes away, a Jaxed session that came from it goes too.
// A Jaxed-only Google sign-in (how it worked before) still works for anyone not connected yet.
(function () {
  const FLAG = 'jxLogin'; // the JobsMetrix login this browser's Jaxed session came from
  const get = () => { try { return localStorage.getItem(FLAG) || ''; } catch (_) { return ''; } };
  const set = (v) => { try { v ? localStorage.setItem(FLAG, v) : localStorage.removeItem(FLAG); } catch (_) {} };
  let frame, user, waits = {}, n = 0, started = false;

  function ask(what) { return new Promise((ok) => { const id = ++n; waits[id] = ok; setTimeout(() => { if (waits[id]) { delete waits[id]; ok(null); } }, 10000); frame.contentWindow.postMessage({ ask: what, n: id }, location.origin); }); }

  function make({ auth, call, ui }) {
    let turn = 0, skip = false, shown;
    async function decide() {
      const me = ++turn, stale = () => me !== turn, dm = auth.currentUser, from = get();
      const enter = (u) => { if (stale()) return; if (shown !== u.uid) { shown = u.uid; ui.enter(u); } };
      const leave = async () => { shown = null; set(''); await auth.signOut(); };
      if (!user) { // not signed in to DayMetrix
        if (dm && from) { await leave(); return; } // they signed out there; the change brings us back here
        if (dm) return enter(dm);
        shown = null; return ui.login();
      }
      if (dm && from && from !== user.uid) { await leave(); return; } // someone else is signed in now
      if (dm && (from === user.uid || skip)) return enter(dm);
      if (!dm) ui.wait();
      let r;
      try { const token = await ask('token'); if (!token) throw new Error('Your sign-in ran out. Sign in again.'); r = await call('openJaxed', { token }); }
      catch (e) { if (stale()) return; return dm ? enter(dm) : ui.trouble(e.message, () => decide()); }
      if (stale()) return;
      if (r.notYours) { await leave(); return; } // this Jaxed session belongs to another login
      if (r.state === 'open') {
        set(user.uid);
        if (dm && dm.uid === r.uid) return enter(dm);
        shown = null; await auth.signInWithCustomToken(r.jaxed); return;
      }
      if (r.state === 'connect') return ui.connect({ day: user.email, jaxed: dm && dm.email, yes: connect, later: () => { skip = true; decide(); } });
      return dm ? enter(dm) : ui.off(r.why, user.email);
    }
    async function connect() {
      const token = await ask('token'); if (!token) throw new Error('Your sign-in ran out. Reload and try again.');
      await call('connectJaxed', { token }); set(user.uid); shown = null; await decide();
    }
    return {
      start() {
        if (started) return; started = true;
        frame = document.getElementById('bridge');
        let heard = false;
        window.addEventListener('message', (e) => {
          if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data || !e.data.oneLogin) return;
          if (e.data.n) { const w = waits[e.data.n]; delete waits[e.data.n]; if (w) w(e.data.value); return; }
          if (e.data.error) return ui.problem(e.data.error);
          if ('user' in e.data) { heard = true; user = e.data.user; decide(); }
        });
        frame.src = '/bridge.html';
        auth.onAuthStateChanged(() => { if (heard) decide(); });
        setTimeout(() => { if (!heard) { heard = true; user = null; if (auth.currentUser && !get()) decide(); else ui.trouble('Couldn\'t check your DayMetrix sign-in.', () => location.reload()); } }, 12000);
      },
      day: () => user,
      async signOut() { set(''); shown = null; turn++; await auth.signOut(); if (user) await ask('signout'); else decide(); },
    };
  }
  window.OneLogin = { make };
})();
