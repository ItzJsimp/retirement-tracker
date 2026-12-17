// Firebase data layer. Same store interface as demo.js: subscribe, addEntries, setPositions, today.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, onSnapshot, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';

const BATCH_MAX = 500; // Firestore limit on writes per batch

export function connect(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  const entriesCol = collection(db, 'household', 'data', 'entries');
  const positionsCol = collection(db, 'household', 'data', 'positions');

  return {
    onUser: (cb) => onAuthStateChanged(auth, cb),
    // Popup first: redirect sign-in breaks where the browser blocks third-party storage (GitHub Pages is not firebaseapp.com).
    signIn: () => signInWithPopup(auth, new GoogleAuthProvider()),
    signOut: () => signOut(auth),
    // onDenied runs when Firestore refuses a read (the signed-in account is not in config/members).
    store(onDenied) {
      const state = { entries: [], positions: [], plan: null };
      const seen = new Set();
      let subs = [];
      const store = {
        today: new Date().toLocaleDateString('en-CA'),
        subscribe(cb) {
          // Emit only after all three first snapshots, so the UI never flashes empty.
          const push = (name) => { seen.add(name); if (seen.size === 3) cb({ ...state }); };
          const fail = (err) => { if (err.code === 'permission-denied') onDenied(); else console.error(err); };
          subs = [
            onSnapshot(doc(db, 'household', 'plan'), (s) => { if (!s.exists() && s.metadata.fromCache) return; /* cache miss is not 'no plan': wait for the server */ state.plan = s.exists() ? s.data() : null; push('plan'); }, fail),
            onSnapshot(entriesCol, (s) => { state.entries = s.docs.map((d) => ({ key: d.id, ...d.data() })); push('entries'); }, fail),
            onSnapshot(positionsCol, (s) => { state.positions = s.docs.map((d) => d.data()); push('positions'); }, fail),
          ];
          return () => subs.forEach((u) => u());
        },
        async addEntries(list) {
          for (let i = 0; i < list.length; i += BATCH_MAX) {
            const batch = writeBatch(db);
            list.slice(i, i + BATCH_MAX).forEach(({ key, ...rest }) => batch.set(doc(entriesCol, key), rest));
            await batch.commit();
          }
        },
        async setPositions(list) {
          // shortcut: doc id is the symbol, so one symbol held in two accounts would collide. Fine while the CSV covers the Roth only.
          const batch = writeBatch(db);
          const keep = new Set(list.map((p) => p.symbol));
          state.positions.filter((p) => !keep.has(p.symbol)).forEach((p) => batch.delete(doc(positionsCol, p.symbol)));
          list.forEach((p) => batch.set(doc(positionsCol, p.symbol), p));
          await batch.commit();
        },
      };
      return store;
    },
  };
}
