// Camada de dados: modo demonstração (tudo salvo no próprio navegador)
const KEY = 'vc-ativos-demo';

export function createDemoStore() {
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || null; } catch { state = null; }
  if (!state) state = { docs: {}, accounts: {}, session: null };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('demo storage', e); } };
  let authCb = null;
  const emit = () => authCb && authCb(state.session ? { uid: state.session.uid, email: state.session.email } : null);
  const now = () => new Date().toISOString();
  const fix = (old, data) => {
    const out = { ...(old || {}) };
    for (const [k, v] of Object.entries(data)) {
      if (v && v.__inc !== undefined) out[k] = (Number(out[k]) || 0) + v.__inc;
      else if (v && v.__now) out[k] = now();
      else out[k] = v;
    }
    return out;
  };
  const parentOf = (p) => p.split('/').slice(0, -1).join('/');
  const match = (d, [f, op, v]) => {
    const x = d[f];
    if (op === '==') return x === v;
    if (op === '!=') return x !== v;
    if (op === 'in') return v.includes(x);
    if (op === '>=') return x >= v;
    if (op === '<=') return x <= v;
    if (op === '>') return x > v;
    if (op === '<') return x < v;
    return true;
  };
  function rows(path, opts = {}) {
    let r = Object.entries(state.docs)
      .filter(([p]) => parentOf(p) === path)
      .map(([p, d]) => ({ id: p.split('/').pop(), ...d }));
    for (const w of opts.where || []) r = r.filter((d) => match(d, w));
    if (opts.orderBy) {
      const f = opts.orderBy, s = opts.dir === 'desc' ? -1 : 1;
      r.sort((a, b) => (a[f] > b[f] ? s : a[f] < b[f] ? -s : 0));
      if (opts.after !== undefined && opts.after !== null) r = r.filter((d) => (s > 0 ? d[f] > opts.after : d[f] < opts.after));
    }
    if (opts.limit) r = r.slice(0, opts.limit);
    return r;
  }
  const uid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);

  return {
    mode: 'demo',
    onAuth(cb) { authCb = cb; setTimeout(emit, 0); return () => { authCb = null; }; },
    async login(email, senha) {
      const a = state.accounts[email.toLowerCase()];
      if (!a) throw new Error(`Não existe conta com o e-mail ${email} neste aparelho. No modo demonstração cada navegador tem os próprios usuários (e limpar os dados do site apaga todos).`);
      if (a.senha !== senha) throw new Error('Senha incorreta.');
      state.session = { uid: a.uid, email: email.toLowerCase() }; save(); emit();
    },
    async register(email, senha) {
      email = email.toLowerCase();
      if (state.accounts[email]) { const e = new Error('exists'); e.code = 'auth/email-already-in-use'; throw e; }
      if ((senha || '').length < 6) { const e = new Error('weak'); e.code = 'auth/weak-password'; throw e; }
      const id = uid();
      state.accounts[email] = { uid: id, senha };
      state.session = { uid: id, email }; save(); emit();
      return { uid: id, email };
    },
    async logout() { state.session = null; save(); emit(); },
    async createUser(email, senha) {
      email = email.toLowerCase();
      if (state.accounts[email]) { const e = new Error('exists'); e.code = 'auth/email-already-in-use'; throw e; }
      if ((senha || '').length < 6) { const e = new Error('weak'); e.code = 'auth/weak-password'; throw e; }
      const id = uid(); state.accounts[email] = { uid: id, senha }; save();
      return { uid: id, email };
    },
    async changePassword(nova) { const a = state.accounts[state.session?.email]; if (a) { a.senha = nova; save(); } },
    async adminSetPassword(email, nova) { const a = state.accounts[String(email).toLowerCase()]; if (a) { a.senha = nova; save(); } },
    async resetPassword() { /* sem e-mail no modo demonstração */ },

    async get(path) { const d = state.docs[path]; return d ? { id: path.split('/').pop(), ...d } : null; },
    async set(path, data, merge = true) { state.docs[path] = fix(merge ? state.docs[path] : null, data); save(); },
    async add(path, data) { const id = uid(); state.docs[`${path}/${id}`] = fix(null, data); save(); return id; },
    async del(path) {
      delete state.docs[path];
      save();
    },
    async list(path, opts = {}) { return rows(path, opts); },
    async count(path, opts = {}) { return rows(path, { where: opts.where }).length; },
    async sum(path, field, opts = {}) { return rows(path, { where: opts.where }).reduce((a, d) => a + (Number(d[field]) || 0), 0); },
    async batch(ops) {
      for (const o of ops) {
        if (o.type === 'del') delete state.docs[o.path];
        else state.docs[o.path] = fix(o.merge !== false ? state.docs[o.path] : null, o.data);
      }
      save();
    },
    // só no modo demonstração
    _reset() { localStorage.removeItem(KEY); location.reload(); },
  };
}
