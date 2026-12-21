// Camada de dados: Firebase (Auth + Firestore com cache offline)
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, sendPasswordResetEmail, updatePassword, inMemoryPersistence, setPersistence
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit, startAfter,
  getDocs, getCountFromServer, getAggregateFromServer, sum, writeBatch, increment, serverTimestamp
} from 'firebase/firestore';

export function createFirebaseStore(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const fs = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });

  const settle = (p) => (navigator.onLine ? p : (p.catch(() => {}), Promise.resolve()));
  const ref = (path) => doc(fs, path);
  const col = (path) => collection(fs, path);
  const toObj = (s) => (s.exists() ? { id: s.id, ...s.data() } : null);
  const fix = (data) => {
    const out = {};
    for (const [k, v] of Object.entries(data)) {
      if (v && v.__inc !== undefined) out[k] = increment(v.__inc);
      else if (v && v.__now) out[k] = serverTimestamp();
      else out[k] = v;
    }
    return out;
  };
  function buildQuery(path, opts = {}) {
    const parts = [];
    for (const [f, op, v] of opts.where || []) parts.push(where(f, op, v));
    if (opts.orderBy) parts.push(orderBy(opts.orderBy, opts.dir || 'asc'));
    if (opts.after !== undefined && opts.after !== null) parts.push(startAfter(opts.after));
    if (opts.limit) parts.push(limit(opts.limit));
    return query(col(path), ...parts);
  }

  return {
    mode: 'firebase',
    onAuth(cb) { return onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email } : null)); },
    login: (email, senha) => signInWithEmailAndPassword(auth, email, senha),
    async register(email, senha) { const c = await createUserWithEmailAndPassword(auth, email, senha); return { uid: c.user.uid, email }; },
    logout: () => signOut(auth),
    resetPassword: (email) => sendPasswordResetEmail(auth, email),
    // o gestor cria a conta de outra pessoa sem perder a própria sessão (instância secundária do Firebase)
    async createUser(email, senha) {
      const sec = initializeApp(config, 'criar-' + Date.now());
      try {
        const sa = getAuth(sec);
        await setPersistence(sa, inMemoryPersistence);
        const c = await createUserWithEmailAndPassword(sa, email, senha);
        await signOut(sa);
        return { uid: c.user.uid, email };
      } finally { await deleteApp(sec); }
    },
    changePassword: (nova) => updatePassword(auth.currentUser, nova),
    adminSetPassword: null, // no Firebase a senha de outra pessoa só é trocada pelo link enviado por e-mail

    async get(path) {
      try { return toObj(await getDoc(ref(path))); }
      catch (e) { if (!navigator.onLine) return null; throw e; }
    },
    // Offline, a escrita vai para a fila local e sincroniza sozinha: não esperar o servidor.
    async set(path, data, merge = true) { await settle(setDoc(ref(path), fix(data), { merge })); },
    async add(path, data) { const r = doc(col(path)); await settle(setDoc(r, fix(data))); return r.id; },
    async del(path) { await settle(deleteDoc(ref(path))); },
    async list(path, opts = {}) {
      const snap = await getDocs(buildQuery(path, opts));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async count(path, opts = {}) {
      try { const s = await getCountFromServer(buildQuery(path, { where: opts.where })); return s.data().count; }
      catch { return (await this.list(path, { where: opts.where })).length; } // offline
    },
    async sum(path, field, opts = {}) {
      try { const s = await getAggregateFromServer(buildQuery(path, { where: opts.where }), { t: sum(field) }); return s.data().t || 0; }
      catch { return (await this.list(path, { where: opts.where })).reduce((a, d) => a + (Number(d[field]) || 0), 0); }
    },
    async batch(ops) {
      // ops: [{type:'set'|'del', path, data, merge}] — dividido em lotes de 450
      for (let i = 0; i < ops.length; i += 450) {
        const b = writeBatch(fs);
        for (const o of ops.slice(i, i + 450)) {
          if (o.type === 'del') b.delete(ref(o.path));
          else b.set(ref(o.path), fix(o.data), { merge: o.merge !== false });
        }
        await settle(b.commit());
      }
    },
  };
}
