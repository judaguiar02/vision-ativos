import { $, esc, toast, authError, nowISO, formData } from '../util.js';
import { icon } from '../icons.js';

export async function pageLogin(root, app) {
  let boot = null;
  try { boot = await app.db.get('config/bootstrap'); } catch { boot = { offline: true }; }
  const first = !boot;
  let tab = first ? 'setup' : 'login';

  function render() {
    root.innerHTML = `
    <div class="auth">
      <aside class="auth-side">
        <img src="img/logo-branco.png" alt="Vision Core">
        <div class="auth-pitch">
          <h2>Cada ativo <span>no lugar certo</span>, com prova.</h2>
          <p>Inventário patrimonial de ponta a ponta: coleta em campo pelo celular, conciliação com a base contábil e entrega ao cliente.</p>
          <div class="auth-feats">
            <div class="auth-feat">${icon('coleta')}Coleta com foto, plaqueta e GPS, mesmo sem internet</div>
            <div class="auth-feat">${icon('conciliacao')}Conciliação físico × contábil em 8 níveis</div>
            <div class="auth-feat">${icon('aprovacoes')}Aprovação do cliente por centro de custo</div>
          </div>
        </div>
        <div class="auth-copy">Vision Core — Soluções Integradas em Gestão Operacional</div>
      </aside>
      <main class="auth-main"><div class="auth-card">
        <img class="auth-logo" src="img/logo.png" alt="Vision Core">
        <div class="auth-title">${tab === 'setup' ? 'Configuração inicial' : tab === 'code' ? 'Primeiro acesso' : 'Entrar'}</div>
        <p class="auth-sub">${tab === 'setup' ? 'Crie a conta do primeiro gestor do sistema.' : tab === 'code' ? 'Use o código de acesso enviado pela coordenação.' : 'Acesse com seu e-mail e senha.'}</p>
        ${app.db.mode === 'demo' ? '<div class="note warn">Modo demonstração: os dados ficam salvos só neste navegador.</div>' : ''}
        ${first ? '' : `<div class="tabs small">
          <button class="tab ${tab === 'login' ? 'on' : ''}" data-t="login">Entrar</button>
          <button class="tab ${tab === 'code' ? 'on' : ''}" data-t="code">Primeiro acesso</button></div>`}
        <form id="f" autocomplete="on">
          ${tab !== 'login' ? `<label>Nome completo<input name="nome" required autocomplete="name"></label>` : ''}
          <label>E-mail<input name="email" type="email" required autocomplete="username"></label>
          <label>Senha<input name="senha" type="password" required minlength="6" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}"></label>
          ${tab === 'code' ? `<label>Código de acesso<input name="codigo" required placeholder="Recebido da coordenação" style="text-transform:uppercase"></label>` : ''}
          <div class="err" id="err"></div>
          <button class="btn primary block big" type="submit">${tab === 'login' ? 'Entrar' : 'Criar acesso'}</button>
          ${tab === 'login' ? '<button type="button" class="link-btn" id="forgot">Esqueceu sua senha?</button>' : ''}
        </form>
        <div class="auth-foot">Inventário de Ativos · Vision Core</div>
      </div></main>
    </div>`;
    root.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; render(); }));
    $('#f').onsubmit = submit;
    const fg = $('#forgot');
    if (fg) fg.onclick = async () => {
      const email = $('[name=email]').value.trim();
      if (!email) return ($('#err').textContent = 'Digite seu e-mail para receber o link de nova senha.');
      try { await app.db.resetPassword(email); toast('Se o e-mail estiver cadastrado, você receberá o link de nova senha.'); }
      catch (e) { $('#err').textContent = authError(e); }
    };
  }

  async function submit(ev) {
    ev.preventDefault();
    const f = formData($('#f'));
    const btn = $('#f button[type=submit]');
    const err = $('#err');
    err.textContent = '';
    btn.disabled = true;
    try {
      if (tab === 'login') { await app.db.login(f.email, f.senha); return; }
      let perfil = 'gerente', code = null, clienteId = null;
      if (tab === 'code') {
        code = f.codigo.toUpperCase().replace(/\s/g, '');
        const c = await app.db.get(`codigos/${code}`);
        if (!c) throw new Error('Código de acesso não encontrado.');
        if (c.usado) throw new Error('Este código já foi utilizado.');
        if ((c.expiraMs && c.expiraMs < Date.now()) || (!c.expiraMs && c.expiraEm && c.expiraEm < nowISO())) throw new Error('Este código expirou. Peça um novo à coordenação.');
        perfil = c.perfil || 'tecnico';
        clienteId = c.clienteId || null;
      }
      const profile = { nome: f.nome, email: f.email.toLowerCase(), perfil, ativo: true, codigo: code, clienteId, criadoEm: nowISO() };
      app.pendingProfile = profile;
      const u = await app.db.register(f.email, f.senha);
      const ops = [{ type: 'set', path: `users/${u.uid}`, data: profile, merge: false }];
      if (code) ops.push({ type: 'set', path: `codigos/${code}`, data: { usado: true, usadoPor: u.uid, usadoPorNome: f.nome, usadoEm: nowISO() } });
      else ops.push({ type: 'set', path: 'config/bootstrap', data: { uid: u.uid, em: nowISO() }, merge: false });
      await app.db.batch(ops);
      toast(`Bem-vindo(a), ${f.nome.split(' ')[0]}!`);
    } catch (e) {
      err.textContent = authError(e);
      btn.disabled = false;
    }
  }
  render();
}

export { esc };
