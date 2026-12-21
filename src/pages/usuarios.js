// Gestão de usuários: o gestor cria os acessos · Usuários · Vinculação de cliente
import { $, $$, esc, toast, modal, confirmBox, formData, nowISO, fmtDate, fmtDay } from '../util.js';
import { icon } from '../icons.js';

export const FUNCAO = { tecnico: 'Técnico', gerente: 'Gestor', cliente: 'Cliente' };
const FCLS = { gerente: 'fn-g', tecnico: 'fn-t', cliente: 'fn-c' };
const TABS = [['usuarios', 'Usuários', 'equipe'], ['vinculo', 'Vinculação de cliente', 'pin']];
const expirado = (u) => u.expiraAcessoMs && u.expiraAcessoMs < Date.now();
const statusBadge = (u) => (u.ativo === false ? '<span class="badge st-D">Inativo</span>' : expirado(u) ? '<span class="badge warn">Expirado</span>' : '<span class="badge st-L">Ativo</span>');
const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');

export async function pageUsuarios(view, app, rest) {
  const tab = rest[0] || 'usuarios';
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/usuarios/${k}">${icon(i, 15)}${l}</a>`).join('')}</div><div id="tabv"><div class="loading">Carregando…</div></div>`;
  const v = $('#tabv');
  return ({ vinculo }[tab] || usuarios)(v, app);
}

// ======================================================= Usuários
async function usuarios(v, app) {
  const [rows, cls] = await Promise.all([app.db.list('users'), app.db.list('clientes')]);
  rows.sort(byName); cls.sort(byName);
  const st = { busca: '', funcao: '', status: '', pp: 10, page: 0 };
  v.innerHTML = `
  <div class="filters"><input id="ub" placeholder="Pesquisar usuários…">
    <select id="uf"><option value="">Todas as funções</option>${Object.entries(FUNCAO).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
    <select id="us"><option value="">Todos os status</option><option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="expirado">Acesso expirado</option></select>
    <button class="btn primary" id="novo">${icon('plus', 16)} Criar usuário</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Nome</th><th>Usuário</th><th class="hide-m">Empresa</th><th>Função</th><th>Status</th><th class="hide-m">Expiração de acesso</th><th class="hide-m">Último acesso</th><th>Ações</th></tr></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><span id="pinfo"></span><span class="pp">Por página: <select id="pp"><option>10</option><option>25</option><option>50</option></select></span><button class="btn sm" id="prev">‹</button><button class="btn sm" id="next">›</button></div>`;
  const filtrados = () => rows.filter((u) => (!st.funcao || u.perfil === st.funcao)
    && (!st.status || (st.status === 'inativo' ? u.ativo === false : st.status === 'expirado' ? expirado(u) : u.ativo !== false && !expirado(u)))
    && (!st.busca || [u.nome, u.email, u.usuario, u.empresa].join(' ').toLowerCase().includes(st.busca)));
  const render = () => {
    const fs = filtrados(), pg = fs.slice(st.page * st.pp, st.page * st.pp + st.pp);
    $('#tb').innerHTML = pg.map((u) => `<tr data-id="${esc(u.id)}"><td><b>${esc(u.nome)}</b><br><span class="muted small">${esc(u.email || '')}</span></td>
      <td>${esc(u.usuario || '—')}</td><td class="hide-m">${esc(u.empresa || (u.perfil === 'cliente' ? cls.find((c) => c.id === u.clienteId)?.nome || '' : 'Vision Core'))}</td>
      <td><span class="badge ${FCLS[u.perfil] || ''}">${FUNCAO[u.perfil] || esc(u.perfil)}</span></td><td>${statusBadge(u)}</td>
      <td class="hide-m">${u.expiraAcessoMs ? fmtDay(new Date(u.expiraAcessoMs).toISOString().slice(0, 10)) : 'Ilimitado'}</td><td class="hide-m">${fmtDate(u.ultimoAcesso)}</td>
      <td class="acts"><button class="icon-btn" data-a="edit" title="Editar usuário">${icon('edit')}</button>${u.id === app.user.uid ? '' : `<button class="icon-btn ${u.ativo === false ? '' : 'danger'}" data-a="blq" title="${u.ativo === false ? 'Desbloquear' : 'Bloquear acesso'}">${icon(u.ativo === false ? 'check' : 'ban')}</button>`}</td></tr>`).join('')
      || '<tr><td colspan="8" class="empty">Nenhum usuário encontrado.</td></tr>';
    const pags = Math.max(1, Math.ceil(fs.length / st.pp));
    $('#pinfo').textContent = fs.length ? `${st.page * st.pp + 1}–${Math.min(fs.length, (st.page + 1) * st.pp)} de ${fs.length}` : '0 de 0';
    $('#prev').disabled = st.page === 0; $('#next').disabled = st.page >= pags - 1;
    $$('[data-a]', v).forEach((b) => (b.onclick = async () => {
      const u = rows.find((x) => x.id === b.closest('tr').dataset.id);
      if (b.dataset.a === 'edit') { if (await editar(app, u, cls)) usuarios(v, app); return; }
      const bloquear = u.ativo !== false;
      if (bloquear && !(await confirmBox('Bloquear acesso', `${u.nome} não conseguirá mais entrar no sistema até ser desbloqueado. Os cadastros feitos por ele continuam.`, 'Bloquear', 'danger'))) return;
      await app.db.set(`users/${u.id}`, { ativo: !bloquear, atualizadoEm: nowISO(), atualizadoPor: app.profile.nome });
      toast(bloquear ? 'Acesso bloqueado.' : 'Acesso desbloqueado.'); usuarios(v, app);
    }));
  };
  $('#novo').onclick = async () => { if (await criarUsuario(app, cls, rows)) usuarios(v, app); };
  $('#ub').oninput = (e) => { st.busca = e.target.value.trim().toLowerCase(); st.page = 0; render(); };
  $('#uf').onchange = (e) => { st.funcao = e.target.value; st.page = 0; render(); };
  $('#us').onchange = (e) => { st.status = e.target.value; st.page = 0; render(); };
  $('#pp').onchange = (e) => { st.pp = +e.target.value; st.page = 0; render(); };
  $('#prev').onclick = () => { st.page--; render(); };
  $('#next').onclick = () => { st.page++; render(); };
  render();
}

async function editar(app, u, cls) {
  const eu = u.id === app.user.uid;
  const [nome0, ...resto] = (u.nome || '').split(' ');
  const pn = u.primeiroNome || nome0 || '', sn = u.sobrenome ?? resto.join(' ');
  const exp = u.expiraAcessoMs ? new Date(u.expiraAcessoMs).toISOString().slice(0, 10) : '';
  return modal('Editar usuário', `<form id="ef">
    <h4 class="form-sec">Informações básicas</h4>
    <div class="g2"><label>Nome *<input name="primeiroNome" required value="${esc(pn)}"></label><label>Sobrenome *<input name="sobrenome" required value="${esc(sn)}"></label></div>
    <div class="g2"><label>E-mail<input value="${esc(u.email || '')}" disabled></label><label>Nome de usuário<input value="${esc(u.usuario || '—')}" disabled></label></div>
    <p class="muted small" style="margin-top:-6px">E-mail e nome de usuário são o login da pessoa e não mudam por aqui.</p>
    <div class="g2"><label>Telefone<input name="telefone" type="tel" value="${esc(u.telefone || '')}" placeholder="(11) 99999-9999"></label><label>Empresa<input name="empresa" value="${esc(u.empresa || '')}" placeholder="${u.perfil === 'cliente' ? '' : 'Vision Core'}"></label></div>
    <div class="g2"><label>Função *<select name="perfil" id="ep" ${eu ? 'disabled' : ''}>${Object.entries(FUNCAO).map(([k, l]) => `<option value="${k}" ${u.perfil === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Status *<select name="status" ${eu ? 'disabled' : ''}><option value="ativo" ${u.ativo !== false ? 'selected' : ''}>Ativo</option><option value="inativo" ${u.ativo === false ? 'selected' : ''}>Inativo</option></select></label></div>
    <label id="ecw" ${u.perfil === 'cliente' ? '' : 'hidden'}>Cliente *<select name="clienteId">${cls.map((c) => `<option value="${esc(c.id)}" ${u.clienteId === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    <div class="exp-box"><div class="exp-t">${icon('relogio', 18)} Data de expiração do acesso</div>
      <p class="small">Defina uma data de expiração para o acesso do usuário. Deixe desmarcado para acesso ilimitado.</p>
      <label class="chk"><input type="checkbox" id="ex" ${exp ? 'checked' : ''} ${eu ? 'disabled' : ''}> Definir data de expiração do acesso</label>
      <label id="exw" ${exp ? '' : 'hidden'}>Acesso válido até (inclusive)<input type="date" name="expira" value="${esc(exp)}" ${eu ? 'disabled' : ''}></label></div>
    ${eu ? '<p class="muted small">Você não pode mudar a própria função, status ou expiração.</p>' : `<div class="pw-box"><b>Senha</b><span class="muted small">${app.db.adminSetPassword ? 'Gera uma nova senha provisória; a pessoa cria a própria senha ao entrar.' : 'Envia para o e-mail da pessoa um link para criar uma nova senha.'}</span><button type="button" class="btn sm" id="rpw">${app.db.adminSetPassword ? 'Gerar nova senha provisória' : 'Enviar link de nova senha'}</button></div>`}
    <div class="err" id="ee"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar alterações', cls: 'primary', onClick: async (w) => {
      const f = formData($('#ef', w)), e = $('#ee', w);
      if (!f.primeiroNome?.trim() || !f.sobrenome?.trim()) { e.textContent = 'Informe nome e sobrenome.'; return false; }
      const d = { primeiroNome: f.primeiroNome.trim(), sobrenome: f.sobrenome.trim(), nome: `${f.primeiroNome.trim()} ${f.sobrenome.trim()}`, telefone: f.telefone || '', empresa: f.empresa || '', atualizadoEm: nowISO(), atualizadoPor: app.profile.nome };
      if (!eu) {
        d.perfil = f.perfil; d.ativo = f.status !== 'inativo';
        if (f.perfil === 'cliente') { if (!f.clienteId) { e.textContent = 'Escolha o cliente.'; return false; } d.clienteId = f.clienteId; }
        if ($('#ex', w).checked) {
          if (!f.expira) { e.textContent = 'Escolha a data de expiração.'; return false; }
          d.expiraAcessoMs = new Date(`${f.expira}T23:59:59`).getTime();
        } else d.expiraAcessoMs = null;
      }
      await app.db.set(`users/${u.id}`, d); toast('Usuário atualizado.'); return true;
    } }],
    onOpen: (w) => {
      const rpw = $('#rpw', w);
      if (rpw) rpw.onclick = async () => {
        rpw.disabled = true;
        try {
          if (app.db.adminSetPassword) {
            const nova = senhaProvisoria();
            await app.db.adminSetPassword(u.email, nova); await app.db.set(`users/${u.id}`, { trocarSenha: true });
            await mostrarAcesso(app, { ...u, senha: nova });
          } else { await app.db.resetPassword(u.email); toast(`Link de nova senha enviado para ${u.email}.`); }
        } catch (err) { toast(err.message || 'Não foi possível redefinir a senha.', 'err'); }
        rpw.disabled = false;
      };
      $('#ex', w).onchange = (ev) => ($('#exw', w).hidden = !ev.target.checked);
      $('#ep', w).onchange = (ev) => ($('#ecw', w).hidden = ev.target.value !== 'cliente');
    },
  });
}

// ======================================================= Criar usuário (o gestor cria o acesso)
export const senhaProvisoria = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(r, (x) => abc[x % abc.length]).join('');
};

async function criarUsuario(app, cls, rows) {
  const senha0 = senhaProvisoria();
  const res = await modal('Criar usuário', `<form id="cf">
    <h4 class="form-sec">Informações básicas</h4>
    <div class="g2"><label>Nome *<input name="primeiroNome" required></label><label>Sobrenome *<input name="sobrenome" required></label></div>
    <div class="g2"><label>Nome de usuário *<input name="usuario" required placeholder="ex.: carlos.silva" autocapitalize="none" spellcheck="false"></label><label>E-mail *<input name="email" type="email" required></label></div>
    <div class="g2"><label>Telefone<input name="telefone" type="tel" placeholder="(11) 99999-9999"></label><label>Empresa<input name="empresa" placeholder="Vision Core"></label></div>
    <div class="g2"><label>Função *<select name="perfil" id="cp">${Object.entries(FUNCAO).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label>Senha provisória *<input name="senha" value="${senha0}" minlength="6" autocomplete="off" class="mono"></label></div>
    <label id="ccw" hidden>Cliente *<select name="clienteId">${cls.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('') || '<option value="">Cadastre o cliente primeiro</option>'}</select></label>
    <p class="muted small">A pessoa entra com o nome de usuário e a senha provisória e, no primeiro acesso, o sistema pede para ela criar a própria senha.</p>
    <div class="exp-box"><div class="exp-t">${icon('relogio', 18)} Data de expiração do acesso</div>
      <p class="small">Para freelancers, defina até quando o acesso vale. Deixe desmarcado para acesso ilimitado.</p>
      <label class="chk"><input type="checkbox" id="cex"> Definir data de expiração do acesso</label>
      <label id="cexw" hidden>Acesso válido até (inclusive)<input type="date" name="expira"></label></div>
    <div class="err" id="ce"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Criar usuário', cls: 'primary', onClick: async (w) => {
      const f = formData($('#cf', w)), e = $('#ce', w);
      const usuario = String(f.usuario || '').trim().toLowerCase(), email = String(f.email || '').trim().toLowerCase();
      if (!f.primeiroNome?.trim() || !f.sobrenome?.trim()) { e.textContent = 'Informe nome e sobrenome.'; return false; }
      if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) { e.textContent = 'Nome de usuário: de 3 a 40 letras sem acento, números, ponto, hífen ou sublinhado (ex.: carlos.silva).'; return false; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { e.textContent = 'Informe um e-mail válido.'; return false; }
      if ((f.senha || '').length < 6) { e.textContent = 'A senha provisória precisa ter pelo menos 6 caracteres.'; return false; }
      if (f.perfil === 'cliente' && !f.clienteId) { e.textContent = 'Escolha o cliente.'; return false; }
      if ($('#cex', w).checked && !f.expira) { e.textContent = 'Escolha a data de expiração.'; return false; }
      if (rows.some((u) => (u.usuario || '') === usuario) || (await app.db.get(`usernames/${usuario}`))) { e.textContent = 'Este nome de usuário já existe. Escolha outro.'; return false; }
      try {
        const u = await app.db.createUser(email, f.senha);
        const nome = `${f.primeiroNome.trim()} ${f.sobrenome.trim()}`;
        const perfil = { nome, primeiroNome: f.primeiroNome.trim(), sobrenome: f.sobrenome.trim(), usuario, email, telefone: f.telefone || '',
          empresa: f.empresa || (f.perfil === 'cliente' ? cls.find((c) => c.id === f.clienteId)?.nome || '' : 'Vision Core'), perfil: f.perfil, ativo: true,
          clienteId: f.perfil === 'cliente' ? f.clienteId : null, trocarSenha: true, expiraAcessoMs: $('#cex', w).checked ? new Date(`${f.expira}T23:59:59`).getTime() : null,
          criadoEm: nowISO(), criadoPor: app.user.uid, criadoPorNome: app.profile.nome };
        await app.db.batch([{ type: 'set', path: `users/${u.uid}`, data: perfil, merge: false }, { type: 'set', path: `usernames/${usuario}`, data: { uid: u.uid, email }, merge: false }]);
        return { ...perfil, senha: f.senha };
      } catch (err) {
        e.textContent = err.code?.includes('email-already-in-use') ? 'Este e-mail já tem cadastro no sistema.' : err.code?.includes('weak-password') ? 'Senha fraca: use pelo menos 6 caracteres.' : (err.message || 'Não foi possível criar o usuário.');
        return false;
      }
    } }],
    onOpen: (w) => {
      $('#cp', w).onchange = (ev) => ($('#ccw', w).hidden = ev.target.value !== 'cliente');
      $('#cex', w).onchange = (ev) => ($('#cexw', w).hidden = !ev.target.checked);
    },
  });
  if (!res) return false;
  toast(`Usuário ${res.usuario} criado.`);
  await mostrarAcesso(app, res);
  return true;
}

/** Mensagem pronta com usuário e senha provisória para enviar à pessoa. */
function mostrarAcesso(app, u) {
  const url = location.origin + location.pathname;
  const msg = `Olá, ${u.primeiroNome || u.nome}! Seu acesso ao sistema de inventário da Vision Core:\nEndereço: ${url}\nUsuário: ${u.usuario || u.email}\nSenha provisória: ${u.senha}\nNo primeiro acesso o sistema vai pedir para você criar a sua senha.`;
  return modal('Acesso pronto', `<p>Envie estes dados para <b>${esc(u.nome)}</b> (WhatsApp ou e-mail). A senha provisória só aparece agora.</p>
    <textarea id="t" rows="6" readonly>${esc(msg)}</textarea>
    ${u.email ? `<a class="btn sm" href="mailto:${encodeURIComponent(u.email)}?subject=${encodeURIComponent('Acesso ao sistema de inventário — Vision Core')}&body=${encodeURIComponent(msg)}">${icon('mail', 15)} Abrir e-mail para ${esc(u.email)}</a>` : ''}`, {
    actions: [{ label: 'Copiar mensagem', onClick: async (w) => { try { await navigator.clipboard.writeText($('#t', w).value); toast('Copiado.'); } catch { $('#t', w).select(); } return false; } }, { label: 'Fechar', cls: 'primary', value: true }] });
}

// ======================================================= Vinculação de cliente
async function vinculo(v, app, clienteSel = '') {
  const [users, cls] = await Promise.all([app.db.list('users'), app.db.list('clientes')]);
  users.sort(byName); cls.sort(byName);
  v.innerHTML = `
  <div class="note inote">${icon('info', 16)}<span><b>Usuários do cliente.</b> Selecione um cliente para ver quem está vinculado a ele. Técnicos vinculados só enxergam os projetos e inventários dos clientes aos quais estão vinculados; técnico sem nenhum vínculo enxerga todos. Gestores enxergam tudo.</span></div>
  <div class="card"><h3>Selecionar cliente</h3><select id="vc"><option value="">-- Selecione um cliente --</option>${cls.map((c) => `<option value="${esc(c.id)}" ${c.id === clienteSel ? 'selected' : ''}>${esc(c.nome)}${c.cnpj ? ` (${esc(c.cnpj)})` : ''}</option>`).join('')}</select></div>
  <div id="vl"></div>`;
  const vinc = (u, cid) => (u.perfil === 'cliente' ? u.clienteId === cid : (u.clientes || []).includes(cid));
  const render = (cid) => {
    if (!cid) { $('#vl').innerHTML = ''; return; }
    const lig = users.filter((u) => vinc(u, cid));
    $('#vl').innerHTML = `<div class="card"><div class="sec-h"><h3>Usuários vinculados <span class="cnt">${lig.length}</span></h3><button class="btn primary sm" id="vadd">${icon('plus', 15)} Adicionar usuários</button></div>
      <div class="table-wrap flat"><table class="tbl"><thead><tr><th>Nome de usuário</th><th>Nome</th><th class="hide-m">E-mail</th><th>Função</th><th>Status</th><th>Ações</th></tr></thead><tbody>
      ${lig.map((u) => `<tr data-id="${esc(u.id)}"><td>${esc(u.usuario || '—')}</td><td><b>${esc(u.nome)}</b></td><td class="hide-m">${esc(u.email || '')}</td><td><span class="badge ${FCLS[u.perfil] || ''}">${FUNCAO[u.perfil]}</span></td><td>${statusBadge(u)}</td>
        <td class="acts">${u.perfil === 'cliente' ? '<span class="muted small">usuário do cliente</span>' : `<button class="icon-btn danger" data-rm title="Remover vínculo">${icon('trash')}</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nenhum usuário vinculado a este cliente.</td></tr>'}
      </tbody></table></div></div>`;
    $$('[data-rm]', v).forEach((b) => (b.onclick = async () => {
      const u = users.find((x) => x.id === b.closest('tr').dataset.id);
      if (!(await confirmBox('Remover vínculo', `${u.nome} deixa de ver os projetos e inventários deste cliente${(u.clientes || []).length === 1 ? ' e, sem nenhum vínculo, passa a enxergar todos os clientes' : ''}.`, 'Remover'))) return;
      u.clientes = (u.clientes || []).filter((x) => x !== cid);
      await app.db.set(`users/${u.id}`, { clientes: u.clientes }); toast('Vínculo removido.'); render(cid);
    }));
    $('#vadd').onclick = async () => {
      const livres = users.filter((u) => u.perfil !== 'cliente' && !vinc(u, cid) && u.ativo !== false);
      if (!livres.length) return toast('Todos os usuários da equipe já estão vinculados a este cliente.', 'warn');
      const ok = await modal('Adicionar usuários ao cliente', `<p class="muted">Marque quem vai trabalhar neste cliente.</p><div class="check-list">${livres.map((u) => `<label class="chk"><input type="checkbox" value="${esc(u.id)}"> <b>${esc(u.nome)}</b> <span class="muted small">${FUNCAO[u.perfil]}${u.usuario ? ' · ' + esc(u.usuario) : ''}</span></label>`).join('')}</div>`, {
        actions: [{ label: 'Cancelar', value: null }, { label: 'Vincular', cls: 'primary', onClick: async (w) => {
          const ids = $$('.check-list input:checked', w).map((x) => x.value);
          for (const id of ids) { const u = users.find((x) => x.id === id); u.clientes = [...new Set([...(u.clientes || []), cid])]; await app.db.set(`users/${id}`, { clientes: u.clientes }); }
          return ids.length;
        } }] });
      if (ok) { toast(`${ok} usuário(s) vinculado(s).`); render(cid); }
    };
  };
  $('#vc').onchange = (e) => render(e.target.value);
  render(clienteSel);
}
