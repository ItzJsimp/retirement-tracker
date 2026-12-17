// Firebase data layer. Same store interface as demo.js: subscribe, addEntries, setPositions, today.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, onSnapshot, writeBatch, getDoc, setDoc,
} from 'https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js';

// Built-in plan: the app never waits on Firestore for it. The household/plan doc overrides it when it arrives.
const DEFAULT_PLAN = { birthMonth: '1979-06', retireAge: 66, goal: 52000, monthly: 230, growth: 0.06, draw: 0.04, mix: { FSKAX: 0.45, FTIHX: 0.15, FXNAX: 0.4 }, funBucketAt: 5000, startMonth: '2026-11', startBalance: 0 };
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
    // Join the household: Firestore rules accept this only when the code matches config/invite.
    join: (uid, code) => setDoc(doc(db, 'members', uid), { code }),
    // onDenied runs when Firestore refuses a read (the signed-in account is not in config/members).
    store(onDenied) {
      const state = { entries: [], positions: [], plan: DEFAULT_PLAN };
      const seen = new Set();
      let subs = [];
      const store = {
        today: new Date().toLocaleDateString('en-CA'),
        subscribe(cb) {
          // Emit only after all three first snapshots, so the UI never flashes empty.
          const push = (name) => { seen.add(name); if (seen.size >= 3) cb({ ...state }); };
          // shortcut: after 6 s show what we have rather than "Loading" forever; later snapshots still update the screen.
          const timer = setTimeout(() => { seen.add('timeout'); seen.add('plan'); seen.add('entries'); seen.add('positions'); push('timeout'); }, 6000);
          const fail = (err) => { if (err.code === 'permission-denied') onDenied(); else console.error(err); };
          subs = [
            onSnapshot(doc(db, 'household', 'plan'), (s) => { state.plan = { ...DEFAULT_PLAN, ...(s.exists() ? s.data() : {}) }; push('plan'); }, fail),
            onSnapshot(entriesCol, (s) => { state.entries = s.docs.map((d) => ({ key: d.id, ...d.data() })); push('entries'); }, fail),
            onSnapshot(positionsCol, (s) => { state.positions = s.docs.map((d) => d.data()); push('positions'); }, fail),
          ];
          return () => { clearTimeout(timer); subs.forEach((u) => u()); };
        },
        setPlan: (p) => setDoc(doc(db, 'household', 'plan'), p, { merge: true }),
        async invite() { return (await getDoc(doc(db, 'config', 'invite'))).data()?.code || null; },
        async makeInvite() {
          // shortcut: 6 characters, no rate limit on guesses; fine for a family. Use longer codes or Cloud Functions if it grows.
          const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
          await setDoc(doc(db, 'config', 'invite'), { code });
          return code;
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
