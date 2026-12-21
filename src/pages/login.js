import { $, esc, toast, authError, nowISO, formData } from '../util.js';
import { icon } from '../icons.js';

export async function pageLogin(root, app) {
  let boot = null;
  try { boot = await app.db.get('config/bootstrap'); } catch { boot = { offline: true }; }
  // a configuração inicial (criar o primeiro gestor) só aparece pelo endereço com ?configurar
  const configurar = /[?&]configurar\b/.test(location.search) || location.hash.includes('configurar');
  const first = !boot && configurar;
  const semGestor = !boot && !configurar;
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
        <p class="auth-sub">${tab === 'setup' ? 'Crie a conta do primeiro gestor do sistema.' : tab === 'code' ? 'Use o código de acesso enviado pela coordenação.' : 'Acesse com seu nome de usuário (ou e-mail) e senha.'}</p>
        ${app.db.mode === 'demo' && !semGestor ? `<div class="note warn">Modo demonstração: os dados ficam salvos só neste navegador.${first ? ' Por isso este aparelho ainda não tem gestor: crie aqui a conta para testar, ou ligue o sistema ao Firebase para todos compartilharem os mesmos dados.' : ''}</div>` : ''}

        <form id="f" autocomplete="on">
          ${tab !== 'login' ? `<div class="g2"><label>Nome *<input name="primeiroNome" required autocomplete="given-name"></label><label>Sobrenome *<input name="sobrenome" required autocomplete="family-name"></label></div>
          <label>Nome de usuário *<input name="usuario" required autocomplete="username" placeholder="ex.: juliana.aguiar" autocapitalize="none" spellcheck="false"></label>
          <label>E-mail *<input name="email" type="email" required autocomplete="email"></label>
          <label>Telefone<input name="telefone" type="tel" autocomplete="tel" placeholder="(11) 99999-9999"></label>`
          : `<label>Nome de usuário ou e-mail<input name="email" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>`}
          <label>Senha<input name="senha" type="password" required minlength="6" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}"></label>
          ${tab === 'code' ? `<label>Código de acesso<input name="codigo" required placeholder="Recebido da coordenação" style="text-transform:uppercase"></label>` : ''}
          <div class="err" id="err"></div>
          <button class="btn primary block big" type="submit">${tab === 'login' ? 'Entrar' : 'Criar acesso'}</button>
          ${tab === 'login' ? '<button type="button" class="link-btn" id="forgot">Esqueceu sua senha?</button>' : ''}
        </form>
        ${semGestor ? `<div class="note warn">${app.db.mode === 'demo' ? 'Este aparelho ainda não tem usuários (modo demonstração: cada aparelho guarda os próprios dados).' : 'O sistema ainda não foi configurado.'} A coordenação faz a configuração inicial pelo endereço que termina em <b>?configurar</b>.</div>` : ''}
        ${tab === 'login' ? '<p class="auth-help">Não tem acesso? Peça à coordenação da Vision Core: ela cria o seu usuário e envia a senha provisória.</p>' : ''}
        <div class="auth-foot">Inventário de Ativos · Vision Core</div>
      </div></main>
    </div>`;
    root.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tab = b.dataset.t; render(); }));
    $('#f').onsubmit = submit;
    const fg = $('#forgot');
    if (fg) fg.onclick = async () => {
      let email = $('[name=email]').value.trim();
      if (!email) return ($('#err').textContent = 'Digite seu nome de usuário ou e-mail para receber o link de nova senha.');
      try { email = await resolverLogin(app, email); await app.db.resetPassword(email); toast('Se o e-mail estiver cadastrado, você receberá o link de nova senha.'); }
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
      if (tab === 'login') { await app.db.login(await resolverLogin(app, f.email), f.senha); return; }
      const usuario = String(f.usuario || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) throw new Error('Nome de usuário: use de 3 a 40 letras sem acento, números, ponto, hífen ou sublinhado (ex.: juliana.aguiar).');
      if (await app.db.get(`usernames/${usuario}`)) throw new Error('Este nome de usuário já existe. Escolha outro.');
      f.nome = `${f.primeiroNome.trim()} ${f.sobrenome.trim()}`;
      let perfil = 'gerente', code = null, clienteId = null;
      if (tab === 'code') {
        code = f.codigo.toUpperCase().replace(/\s/g, '');
        // aceita a mensagem inteira colada: pega o código de 8 caracteres de dentro dela
        const m8 = f.codigo.toUpperCase().match(/C[OÓ]DIGO\s+([A-Z0-9]{8})\b/) || f.codigo.toUpperCase().match(/\b([A-HJ-NP-Z2-9]{8})\b/);
        if (code.length !== 8 && m8) code = m8[1];
        const c = await app.db.get(`codigos/${code}`);
        if (!c) throw new Error(app.db.mode === 'demo' ? 'Código não encontrado neste aparelho. No modo demonstração cada navegador tem os próprios dados: o código só funciona no mesmo navegador em que foi gerado. Para usar códigos entre computador e celular, o sistema precisa estar ligado ao Firebase.' : 'Código de acesso não encontrado. Confira as letras e números (sem espaços).');
        if (c.usado) throw new Error('Este código já foi utilizado.');
        if ((c.expiraMs && c.expiraMs < Date.now()) || (!c.expiraMs && c.expiraEm && c.expiraEm < nowISO())) throw new Error('Este código expirou. Peça um novo à coordenação.');
        perfil = c.perfil || 'tecnico';
        clienteId = c.clienteId || null;
      }
      const profile = { nome: f.nome, primeiroNome: f.primeiroNome.trim(), sobrenome: f.sobrenome.trim(), usuario, telefone: f.telefone || '', empresa: perfil === 'cliente' ? '' : 'Vision Core',
        email: f.email.toLowerCase(), perfil, ativo: true, codigo: code, clienteId, criadoEm: nowISO() };
      app.pendingProfile = profile;
      const u = await app.db.register(f.email, f.senha);
      const ops = [{ type: 'set', path: `users/${u.uid}`, data: profile, merge: false }, { type: 'set', path: `usernames/${usuario}`, data: { uid: u.uid, email: profile.email }, merge: false }];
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

/** Aceita nome de usuário ou e-mail; devolve o e-mail de login. */
async function resolverLogin(app, v) {
  v = String(v || '').trim();
  if (v.includes('@')) return v;
  const u = await app.db.get(`usernames/${v.toLowerCase()}`);
  if (!u?.email) throw new Error(app.db.mode === 'demo'
    ? `O nome de usuário "${v}" não existe neste aparelho. Tente entrar com o e-mail. Lembre: no modo demonstração cada navegador tem os próprios usuários, e limpar os dados do site apaga todos eles.`
    : `O nome de usuário "${v}" não foi encontrado. Tente entrar com o e-mail.`);
  return u.email;
}

export { esc };
