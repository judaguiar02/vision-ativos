// Vision Core · Inventário de Ativos — aplicação principal
import { firebaseConfig } from './config.js';
import { createDemoStore } from './data-demo.js';
import { $, $$, esc, toast, authError, nowISO, docId, errorHtml } from './util.js';
import { pageLogin } from './pages/login.js';
import { pagePainel } from './pages/painel.js';
import { pageContexto } from './pages/contexto.js';
import { pageColeta } from './pages/coleta.js';
import { pageAtivos } from './pages/ativos.js';
import { pageConciliacao } from './pages/conciliacao.js';
import { pageImportar } from './pages/importar.js';
import { pageRelatorios } from './pages/relatorios.js';
import { pageCadastros } from './pages/cadastros.js';
import { pageUsuarios } from './pages/usuarios.js';
import { pageAprovacoes } from './pages/aprovacoes.js';
import { pageEtiquetas } from './pages/etiquetas.js';

const useFirebase = !!(firebaseConfig && firebaseConfig.apiKey);

export const app = {
  db: null,
  user: null,     // conta (uid, email)
  profile: null,  // users/{uid}
  ctx: loadCtx(), // cliente/projeto/inventário escolhidos
  isGerente() { return this.profile?.perfil === 'gerente'; },
  invPath(sub = '') { return `inventarios/${this.ctx.inventarioId}${sub ? '/' + sub : ''}`; },
  setCtx(c) { this.ctx = c; try { localStorage.setItem('vc-ctx', JSON.stringify(c)); } catch {} renderShell(); },
  go(r) { const h = '#/' + r; if (location.hash === h) route(); else location.hash = h; },
};

function loadCtx() { try { return JSON.parse(localStorage.getItem('vc-ctx')) || {}; } catch { return {}; } }

const G = ['gerente'], GT = ['gerente', 'tecnico'], GC = ['gerente', 'cliente'];
const ROUTES = {
  painel: { label: 'Painel', icon: '▦', page: pagePainel, ctx: true },
  coleta: { label: 'Coleta', icon: '⊕', page: pageColeta, ctx: true, roles: GT },
  ativos: { label: 'Base inventariada', icon: '☰', page: pageAtivos, ctx: true },
  aprovacoes: { label: 'Aprovações', icon: '✔', page: pageAprovacoes, ctx: true, roles: GC },
  conciliacao: { label: 'Conciliação', icon: '⇄', page: pageConciliacao, ctx: true, roles: G },
  importar: { label: 'Importação', icon: '⇪', page: pageImportar, ctx: true, roles: G },
  relatorios: { label: 'Relatórios', icon: '⎙', page: pageRelatorios, ctx: true, roles: GC },
  etiquetas: { label: 'Etiquetas', icon: '▥', page: pageEtiquetas, ctx: true, roles: G },
  contexto: { label: 'Selecionar inventário', icon: '◎', page: pageContexto },
  cadastros: { label: 'Cadastros', icon: '⚙', page: pageCadastros, roles: G },
  usuarios: { label: 'Usuários e acessos', icon: '👥', page: pageUsuarios, roles: G },
};
const MENU = [
  ['Inventário', ['painel', 'coleta', 'ativos', 'aprovacoes', 'conciliacao', 'importar', 'relatorios', 'etiquetas']],
  ['Administração', ['contexto', 'cadastros', 'usuarios']],
];
const can = (k) => !ROUTES[k].roles || ROUTES[k].roles.includes(app.profile?.perfil);

function renderShell() {
  const root = $('#app');
  if (!app.user || !app.profile) return;
  const c = app.ctx;
  const items = MENU.map(([sec, keys]) => {
    const vis = keys.filter(can);
    if (!vis.length) return '';
    return `<div class="nav-sec">${sec}</div>` + vis.map((k) => {
      const r = ROUTES[k];
      const off = r.ctx && !c.inventarioId;
      return `<a href="#/${k}" class="nav-item ${off ? 'off' : ''}" data-route="${k}"><span class="ni">${r.icon}</span>${r.label}</a>`;
    }).join('');
  }).join('');
  root.innerHTML = `
  <aside class="sidebar" id="sidebar">
    <div class="brand"><img src="img/logo.png" alt="Vision Core"><div class="brand-sub">Inventário de Ativos</div></div>
    <div class="who"><div class="avatar">${esc((app.profile.nome || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase())}</div>
      <div><div class="who-n">${esc(app.profile.nome)}</div><div class="who-p">${{ gerente: 'Gestor', tecnico: 'Técnico', cliente: 'Cliente' }[app.profile.perfil] || ''}</div></div></div>
    <div class="ctx-box">${c.inventarioId
      ? `<div class="ctx-l">Cliente</div><div class="ctx-v">${esc(c.clienteNome)}</div>
         <div class="ctx-l">Projeto</div><div class="ctx-v">${esc(c.projetoNome)}</div>
         <div class="ctx-l">Inventário</div><div class="ctx-v">${esc(c.inventarioNome)}</div>`
      : '<div class="ctx-v muted">Nenhum inventário selecionado</div>'}
      <a href="#/contexto" class="ctx-change">${c.inventarioId ? 'Trocar' : 'Selecionar'}</a></div>
    <nav>${items}</nav>
    <div class="side-foot">
      <span class="net" id="net"></span>
      <button class="link-btn" id="logout">Sair</button>
    </div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">☰</button>
      <h1 id="pageTitle"></h1>
      <div class="top-ctx">${c.inventarioId ? esc(c.inventarioNome) : ''}</div>
      ${app.db.mode === 'demo' ? '<span class="badge warn" title="Dados salvos só neste navegador">Modo demonstração</span>' : ''}
    </header>
    <section id="view" class="view"></section>
  </div>
  <nav class="bottom-nav">${['painel', app.profile.perfil === 'cliente' ? 'aprovacoes' : 'coleta', 'ativos', 'contexto'].map((k) => `<a href="#/${k}" data-route="${k}"><span>${ROUTES[k].icon}</span>${k === 'contexto' ? 'Inventário' : ROUTES[k].label.split(' ')[0]}</a>`).join('')}</nav>`;
  $('#logout').onclick = () => app.db.logout();
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  updateNet();
  route();
}

function updateNet() {
  const n = $('#net');
  if (n) n.innerHTML = navigator.onLine ? '<i class="dot on"></i>Online' : '<i class="dot off"></i>Offline — dados serão enviados ao reconectar';
}
window.addEventListener('online', () => { updateNet(); toast('Conexão restabelecida. Sincronizando dados.'); });
window.addEventListener('offline', () => { updateNet(); toast('Sem conexão. A coleta continua e será enviada depois.', 'warn'); });

let routeToken = 0;
async function route() {
  if (!app.user || !app.profile) return;
  let [key, ...rest] = (location.hash.replace(/^#\//, '') || '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const home = app.profile.perfil === 'tecnico' ? 'coleta' : 'painel';
  let k = ROUTES[key] ? key : (app.ctx.inventarioId ? home : 'contexto');
  if (!can(k)) k = home;
  if (ROUTES[k].ctx && !app.ctx.inventarioId) k = 'contexto';
  if (k !== key) { rest = []; history.replaceState(null, '', '#/' + k); }
  $$('[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === k));
  $('#sidebar')?.classList.remove('open');
  $('#pageTitle').textContent = ROUTES[k].label;
  const view = $('#view');
  view.innerHTML = '<div class="loading">Carregando…</div>';
  const token = ++routeToken;
  try {
    await ROUTES[k].page(view, app, rest, () => token === routeToken);
  } catch (e) {
    console.error(e);
    if (token === routeToken) view.innerHTML = `<div class="empty">${errorHtml(e, app.isGerente())}</div>`;
  }
}
window.addEventListener('hashchange', route);

async function onUser(u) {
  app.user = u;
  app.profile = null;
  const root = $('#app');
  if (!u) { root.innerHTML = ''; return pageLogin(root, app); }
  root.innerHTML = '<div class="splash"><img src="img/logo.png" alt="Vision Core"><p>Carregando…</p></div>';
  let p = await app.db.get(`users/${u.uid}`);
  if (!p && app.pendingProfile) { // perfil recém-criado ainda em sincronização
    p = app.pendingProfile;
  }
  if (!p) {
    root.innerHTML = `<div class="splash"><img src="img/logo.png" alt=""><p>Sua conta ainda não tem acesso liberado ao sistema.<br>Peça um código de acesso à coordenação.</p><button class="btn" id="out">Sair</button></div>`;
    $('#out').onclick = () => app.db.logout();
    return;
  }
  if (p.ativo === false) {
    root.innerHTML = `<div class="splash"><img src="img/logo.png" alt=""><p>Seu acesso está desativado. Fale com a coordenação.</p><button class="btn" id="out">Sair</button></div>`;
    $('#out').onclick = () => app.db.logout();
    return;
  }
  app.profile = p;
  if (p.perfil === 'cliente' && app.ctx.clienteId && app.ctx.clienteId !== p.clienteId) app.ctx = {};
  app.db.set(`users/${u.uid}`, { ultimoAcesso: nowISO() }).catch(() => {});
  renderShell();
}

async function start() {
  if (useFirebase) {
    const { createFirebaseStore } = await import('./data-firebase.js');
    app.db = createFirebaseStore(firebaseConfig);
  } else {
    app.db = createDemoStore();
  }
  window.__app = app; // depuração
  app.db.onAuth(onUser);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
start();

export { docId };
