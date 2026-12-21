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
import { pageVisao } from './pages/visao.js';
import { pageGestao } from './pages/gestao.js';
import { pageNaoInventariar } from './pages/registros.js';
import { pageProcedimento } from './pages/procedimento.js';
import { icon } from './icons.js';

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
  visao: { label: 'Visão geral', icon: 'visao', page: pageVisao, roles: GC, sub: 'Todos os inventários' },
  painel: { label: 'Painel', icon: 'painel', page: pagePainel, ctx: true },
  gestao: { label: 'Gestão', icon: 'gestao', page: pageGestao, ctx: true, roles: G },
  naoinventariar: { label: 'Não inventariar', icon: 'ban', page: pageNaoInventariar, ctx: true },
  coleta: { label: 'Coleta', icon: 'coleta', page: pageColeta, ctx: true, roles: GT },
  ativos: { label: 'Base inventariada', icon: 'ativos', page: pageAtivos, ctx: true },
  aprovacoes: { label: 'Aprovações', icon: 'aprovacoes', page: pageAprovacoes, ctx: true, roles: GC },
  conciliacao: { label: 'Conciliação', icon: 'conciliacao', page: pageConciliacao, ctx: true, roles: G },
  importar: { label: 'Importação', icon: 'importar', page: pageImportar, ctx: true, roles: G },
  relatorios: { label: 'Relatórios', icon: 'relatorios', page: pageRelatorios, ctx: true, roles: GC },
  etiquetas: { label: 'Etiquetas', icon: 'etiquetas', page: pageEtiquetas, ctx: true, roles: G },
  procedimento: { label: 'Procedimento', icon: 'procedimento', page: pageProcedimento, roles: GT },
  contexto: { label: 'Selecionar inventário', icon: 'contexto', page: pageContexto },
  cadastros: { label: 'Cadastros', icon: 'cadastros', page: pageCadastros, roles: G },
  usuarios: { label: 'Usuários e acessos', icon: 'usuarios', page: pageUsuarios, roles: G },
};
const MENU = [
  ['Geral', ['visao']],
  ['Inventário', ['painel', 'gestao', 'coleta', 'ativos', 'aprovacoes', 'conciliacao', 'importar', 'relatorios', 'etiquetas', 'procedimento']],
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
      return `<a href="#/${k}" class="nav-item ${off ? 'off' : ''}" data-route="${k}">${icon(r.icon)}${r.label}</a>`;
    }).join('');
  }).join('');
  root.innerHTML = `
  <aside class="sidebar" id="sidebar">
    <div class="brand"><img src="img/logo-branco.png" alt="Vision Core"><div class="brand-sub">Gestão de Ativos</div></div>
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
      <button class="link-btn" id="logout">${icon('logout', 15)}Sair</button>
    </div>
  </aside>
  <div class="main">
    <header class="topbar">
      <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">${icon('menu', 22)}</button>
      <div><h1 id="pageTitle"></h1></div>
      <div class="top-ctx">${c.inventarioId ? `<span class="chip-ctx">${icon('building', 14)}${esc(c.clienteNome)} · ${esc(c.inventarioNome)}</span>` : ''}
      ${app.db.mode === 'demo' ? '<span class="badge warn" title="Dados salvos só neste navegador">Demonstração</span>' : ''}</div>
    </header>
    <section id="view" class="view"></section>
  </div>
  <nav class="bottom-nav">${(app.profile.perfil === 'tecnico' ? ['coleta', 'naoinventariar', 'ativos', 'contexto'] : ['painel', app.profile.perfil === 'cliente' ? 'aprovacoes' : 'coleta', 'ativos', 'contexto']).map((k) => `<a href="#/${k}" data-route="${k}">${icon(ROUTES[k].icon, 20)}${k === 'contexto' ? 'Inventário' : k === 'ativos' ? 'Ativos' : k === 'naoinventariar' ? 'Não inventariar' : ROUTES[k].label.split(' ')[0]}</a>`).join('')}</nav>`;
  $('#logout').onclick = () => app.db.logout();
  $('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
  updateNet();
  route();
}

function updateNet() {
  const n = $('#net');
  if (n) n.innerHTML = navigator.onLine ? '<i class="dot on"></i>Online' : '<i class="dot off"></i>Offline';
}
window.addEventListener('online', () => { updateNet(); toast('Conexão restabelecida. Sincronizando dados.'); });
window.addEventListener('offline', () => { updateNet(); toast('Sem conexão. A coleta continua e será enviada depois.', 'warn'); });

let routeToken = 0;
async function route() {
  if (!app.user || !app.profile) return;
  let [key, ...rest] = (location.hash.replace(/^#\//, '') || '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  const home = app.profile.perfil === 'tecnico' ? 'coleta' : 'painel';
  let k = ROUTES[key] ? key : (app.ctx.inventarioId ? home : (app.profile.perfil === 'tecnico' ? 'contexto' : 'visao'));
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
  if (p.expiraAcessoMs && p.expiraAcessoMs < Date.now()) {
    root.innerHTML = `<div class="splash"><img src="img/logo.png" alt=""><p>Seu acesso expirou em ${new Date(p.expiraAcessoMs).toLocaleDateString('pt-BR')}. Fale com a coordenação.</p><button class="btn" id="out">Sair</button></div>`;
    $('#out').onclick = () => app.db.logout();
    return;
  }
  if (p.trocarSenha) return trocarSenha(root, u, p);
  app.profile = p;
  if (p.perfil === 'cliente' && app.ctx.clienteId && app.ctx.clienteId !== p.clienteId) app.ctx = {};
  app.db.set(`users/${u.uid}`, { ultimoAcesso: nowISO() }).catch(() => {});
  renderShell();
}

// primeiro acesso com senha provisória: a pessoa cria a própria senha
function trocarSenha(root, u, p) {
  root.innerHTML = `<div class="auth"><main class="auth-main" style="grid-column:1/-1"><div class="auth-card">
    <img class="auth-logo" src="img/logo.png" alt="Vision Core">
    <div class="auth-title">Crie a sua senha</div>
    <p class="auth-sub">Olá, ${esc(p.primeiroNome || p.nome)}! Você entrou com uma senha provisória. Escolha agora a senha que vai usar daqui em diante.</p>
    <form id="tf"><label>Nova senha<input name="s1" type="password" minlength="6" required autocomplete="new-password"></label>
      <label>Repita a nova senha<input name="s2" type="password" minlength="6" required autocomplete="new-password"></label>
      <div class="err" id="err"></div><button class="btn primary block big" type="submit">Salvar senha e entrar</button>
      <button type="button" class="link-btn" id="out">Sair</button></form></div></main></div>`;
  $('#out').onclick = () => app.db.logout();
  $('#tf').onsubmit = async (ev) => {
    ev.preventDefault();
    const s1 = $('[name=s1]').value, s2 = $('[name=s2]').value, err = $('#err');
    if (s1.length < 6) return (err.textContent = 'A senha precisa ter pelo menos 6 caracteres.');
    if (s1 !== s2) return (err.textContent = 'As duas senhas não são iguais.');
    try {
      await app.db.changePassword(s1);
      await app.db.set(`users/${u.uid}`, { trocarSenha: false, senhaTrocadaEm: nowISO() });
      onUser(u);
    } catch (e) {
      err.textContent = String(e.code || '').includes('requires-recent-login') ? 'Por segurança, saia e entre de novo com a senha provisória para trocar a senha.' : (e.message || 'Não foi possível salvar a senha.');
    }
  };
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
