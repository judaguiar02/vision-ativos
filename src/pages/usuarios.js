// Gestão de usuários (mesma organização da Allensys): Usuários · Códigos de acesso · Vinculação de cliente
import { $, $$, esc, toast, modal, confirmBox, formData, nowISO, fmtDate, fmtDay } from '../util.js';
import { icon } from '../icons.js';

const genCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(r, (x) => abc[x % abc.length]).join('');
};
export const FUNCAO = { tecnico: 'Técnico', gerente: 'Gestor', cliente: 'Cliente' };
const FCLS = { gerente: 'fn-g', tecnico: 'fn-t', cliente: 'fn-c' };
const TABS = [['usuarios', 'Usuários', 'equipe'], ['codigos', 'Códigos de acesso', 'hash'], ['vinculo', 'Vinculação de cliente', 'pin']];
const expirado = (u) => u.expiraAcessoMs && u.expiraAcessoMs < Date.now();
const statusBadge = (u) => (u.ativo === false ? '<span class="badge st-D">Inativo</span>' : expirado(u) ? '<span class="badge warn">Expirado</span>' : '<span class="badge st-L">Ativo</span>');
const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');

export async function pageUsuarios(view, app, rest) {
  const tab = rest[0] || 'usuarios';
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/usuarios/${k}">${icon(i, 15)}${l}</a>`).join('')}</div><div id="tabv"><div class="loading">Carregando…</div></div>`;
  const v = $('#tabv');
  return ({ codigos, vinculo }[tab] || usuarios)(v, app);
}

// ======================================================= Usuários
async function usuarios(v, app) {
  const [rows, cls] = await Promise.all([app.db.list('users'), app.db.list('clientes')]);
  rows.sort(byName); cls.sort(byName);
  const st = { busca: '', funcao: '', status: '', pp: 10, page: 0 };
  v.innerHTML = `
  <div class="filters"><input id="ub" placeholder="Pesquisar usuários…">
    <select id="uf"><option value="">Todas as funções</option>${Object.entries(FUNCAO).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
    <select id="us"><option value="">Todos os status</option><option value="ativo">Ativo</option><option value="inativo">Inativo</option><option value="expirado">Acesso expirado</option></select></div>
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
    ${eu ? '<p class="muted small">Você não pode mudar a própria função, status ou expiração.</p>' : ''}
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
      $('#ex', w).onchange = (ev) => ($('#exw', w).hidden = !ev.target.checked);
      $('#ep', w).onchange = (ev) => ($('#ecw', w).hidden = ev.target.value !== 'cliente');
    },
  });
}

// ======================================================= Códigos de acesso
async function codigos(v, app) {
  const [rows, cls] = await Promise.all([app.db.list('codigos'), app.db.list('clientes')]);
  rows.sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  cls.sort(byName);
  let todos = false;
  const venc = (c) => (c.expiraMs ? c.expiraMs < Date.now() : c.expiraEm < nowISO());
  const sit = (c) => (c.revogado ? '<span class="badge muted">Revogado</span>' : c.usado ? '<span class="badge muted">Usado</span>' : venc(c) ? '<span class="badge st-D">Expirado</span>' : '<span class="badge st-L">Disponível</span>');
  v.innerHTML = `
  <div class="sec-h"><h3>Códigos de registro</h3><div class="sec-a"><label class="chk"><input type="checkbox" id="tod"> Mostrar usados / expirados</label><button class="btn primary sm" id="massa">${icon('mail', 15)} Convite em massa</button></div></div>
  <div class="note inote">${icon('info', 16)}<span>Os códigos de registro são de uso único e expiram após o período escolhido. A pessoa abre o sistema, toca em <b>Primeiro acesso</b> e cria o próprio nome de usuário e senha com o código.</span></div>
  <div class="card"><h4 class="form-sec">Gerar novo código</h4>
    <div class="gen-row"><span class="muted small">Selecionar função *</span>
      <div class="chips">${Object.entries(FUNCAO).map(([k, l]) => `<button class="chip-btn ${FCLS[k]}" data-f="${k}">${icon(k === 'cliente' ? 'pin' : k === 'gerente' ? 'gestao' : 'user', 15)} ${l}</button>`).join('')}</div>
      <label class="inline">Validade (dias)<input id="dias" type="number" min="1" max="60" value="7"></label>
      <label class="inline grow">Enviado para (opcional)<input id="para" placeholder="Nome, telefone ou e-mail"></label></div></div>
  <div class="card"><div class="sec-h"><h4 class="form-sec">Códigos recentes <span class="cnt" id="cnt"></span></h4></div>
    <div class="table-wrap flat"><table class="tbl"><thead><tr><th>Código</th><th>Função</th><th class="hide-m">Enviado para</th><th>Status</th><th class="hide-m">Criado</th><th class="hide-m">Expira</th><th class="hide-m">Usado por</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`;
  const render = () => {
    const fs = rows.filter((c) => todos || (!c.usado && !c.revogado && !venc(c)));
    $('#cnt').textContent = fs.length;
    $('#tb').innerHTML = fs.map((c) => `<tr data-id="${esc(c.id)}"><td><b class="mono">${esc(c.id)}</b></td><td><span class="badge ${FCLS[c.perfil] || ''}">${FUNCAO[c.perfil] || c.perfil}</span>${c.perfil === 'cliente' ? `<br><span class="muted small">${esc(cls.find((x) => x.id === c.clienteId)?.nome || '')}</span>` : ''}</td>
      <td class="hide-m">${esc(c.enviadoPara || '—')}</td><td>${sit(c)}</td><td class="hide-m">${fmtDate(c.criadoEm)}</td><td class="hide-m">${fmtDate(c.expiraEm)}</td><td class="hide-m">${esc(c.usadoPorNome || '—')}</td>
      <td class="acts">${!c.usado && !c.revogado && !venc(c) ? `<button class="btn sm" data-a="ver">Mensagem</button><button class="icon-btn danger" data-a="rev" title="Revogar código">${icon('trash')}</button>` : ''}</td></tr>`).join('')
      || `<tr><td colspan="8" class="empty">${rows.length ? 'Nenhum código disponível. Marque "Mostrar usados / expirados" para ver o histórico.' : 'Ainda não há códigos de registro.'}</td></tr>`;
    $$('[data-a]', v).forEach((b) => (b.onclick = async () => {
      const c = rows.find((x) => x.id === b.closest('tr').dataset.id);
      if (b.dataset.a === 'ver') return mostrarCodigos(app, [c]);
      if (!(await confirmBox('Revogar código', `O código ${c.id} deixa de funcionar.`, 'Revogar', 'danger'))) return;
      await app.db.del(`codigos/${c.id}`); toast('Código revogado.'); codigos(v, app);
    }));
  };
  $('#tod').onchange = (e) => { todos = e.target.checked; render(); };
  $$('[data-f]', v).forEach((b) => (b.onclick = async () => {
    const perfil = b.dataset.f;
    let clienteId = null;
    if (perfil === 'cliente') {
      if (!cls.length) return toast('Cadastre o cliente antes de gerar o código.', 'warn');
      clienteId = await modal('Código para cliente', `<label>Cliente *<select id="cc">${cls.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></label><p class="muted small">O usuário do cliente só vê o painel, os ativos, os relatórios e as aprovações deste cliente.</p>`,
        { actions: [{ label: 'Cancelar', value: null }, { label: 'Gerar código', cls: 'primary', onClick: (w) => $('#cc', w).value }] });
      if (!clienteId) return;
    }
    const [c] = await criarCodigos(app, perfil, clienteId, +$('#dias').value || 7, [$('#para').value.trim()]);
    $('#para').value = '';
    await mostrarCodigos(app, [c]);
    codigos(v, app);
  }));
  $('#massa').onclick = async () => {
    const res = await modal('Enviar convites em massa por e-mail', `<form id="mf"><p class="muted">Gera um código para cada e-mail.</p>
      <div class="g2"><label>Função *<select name="perfil" id="mp">${Object.entries(FUNCAO).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label>Expiração do código (dias)<input name="dias" type="number" min="1" max="60" value="7"></label></div>
      <label id="mcw" hidden>Cliente *<select name="clienteId">${cls.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Endereços de e-mail *<textarea name="emails" rows="6" placeholder="tecnico1@exemplo.com&#10;tecnico2@exemplo.com"></textarea></label>
      <p class="muted small">Um e-mail por linha ou separados por vírgula. Máximo de 100.</p><div class="err" id="me"></div></form>`, {
      onOpen: (w) => {
        $('#mp', w).onchange = (e) => ($('#mcw', w).hidden = e.target.value !== 'cliente');
        const ta = $('[name=emails]', w), btn = w.querySelector('.modal-foot .primary');
        const cnt = () => { const n = parse(ta.value).length; btn.textContent = `Gerar ${n} convite${n === 1 ? '' : 's'}`; };
        ta.oninput = cnt; cnt();
      },
      actions: [{ label: 'Cancelar', value: null }, { label: 'Gerar convites', cls: 'primary', onClick: async (w) => {
        const f = formData($('#mf', w)), emails = parse(f.emails), e = $('#me', w);
        if (!emails.length) { e.textContent = 'Informe pelo menos um e-mail válido.'; return false; }
        if (emails.length > 100) { e.textContent = 'Máximo de 100 e-mails por vez.'; return false; }
        if (f.perfil === 'cliente' && !f.clienteId) { e.textContent = 'Escolha o cliente.'; return false; }
        return criarCodigos(app, f.perfil, f.perfil === 'cliente' ? f.clienteId : null, +f.dias || 7, emails);
      } }] });
    if (!res) return;
    await mostrarCodigos(app, res);
    codigos(v, app);
  };
  render();
}
const parse = (t) => [...new Set(String(t || '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];

async function criarCodigos(app, perfil, clienteId, dias, destinos) {
  const expMs = Date.now() + Math.max(1, Math.min(60, dias)) * 86400000, exp = new Date(expMs).toISOString();
  const out = destinos.map((para) => ({ id: genCode(), perfil, clienteId, usado: false, expiraEm: exp, expiraMs: expMs, enviadoPara: para || '', criadoEm: nowISO(), criadoPor: app.user.uid, criadoPorNome: app.profile.nome }));
  await app.db.batch(out.map(({ id, ...d }) => ({ type: 'set', path: `codigos/${id}`, merge: false, data: d })));
  return out;
}

function mostrarCodigos(app, lista) {
  const url = location.origin + location.pathname;
  const msg = (c) => `Olá! Seu acesso ao sistema de inventário da Vision Core (${FUNCAO[c.perfil]}):\n1. Abra ${url}\n2. Toque em "Primeiro acesso"\n3. Use o código ${c.id} (válido até ${fmtDate(c.expiraEm)})`;
  const comEmail = lista.filter((c) => c.enviadoPara?.includes('@'));
  return modal(lista.length === 1 ? `Código ${lista[0].id}` : `${lista.length} códigos gerados`, `
    ${lista.length === 1 ? `<p>Envie esta mensagem para a pessoa (WhatsApp, e-mail…):</p><textarea id="t" rows="5" readonly>${esc(msg(lista[0]))}</textarea>`
      : `<p>Os códigos foram gerados. O sistema não dispara e-mails sozinho: use "Abrir e-mail" em cada linha ou copie tudo.</p>
        <div class="table-wrap flat"><table class="tbl compact"><thead><tr><th>Para</th><th>Código</th><th></th></tr></thead><tbody>${lista.map((c) => `<tr><td>${esc(c.enviadoPara || '—')}</td><td class="mono"><b>${esc(c.id)}</b></td><td>${c.enviadoPara?.includes('@') ? `<a class="btn sm" href="mailto:${encodeURIComponent(c.enviadoPara)}?subject=${encodeURIComponent('Acesso ao sistema de inventário — Vision Core')}&body=${encodeURIComponent(msg(c))}">Abrir e-mail</a>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <textarea id="t" hidden>${esc(lista.map((c) => `${c.enviadoPara ? c.enviadoPara + ': ' : ''}${c.id}`).join('\n') + `\n\nAbra ${url}, toque em "Primeiro acesso" e use o seu código.`)}</textarea>`}
    ${lista.length === 1 && comEmail.length ? `<a class="btn sm" href="mailto:${encodeURIComponent(comEmail[0].enviadoPara)}?subject=${encodeURIComponent('Acesso ao sistema de inventário — Vision Core')}&body=${encodeURIComponent(msg(comEmail[0]))}">${icon('mail', 15)} Abrir e-mail para ${esc(comEmail[0].enviadoPara)}</a>` : ''}`, {
    actions: [{ label: lista.length === 1 ? 'Copiar mensagem' : 'Copiar todos', onClick: async (w) => { try { await navigator.clipboard.writeText($('#t', w).value); toast('Copiado.'); } catch { const t = $('#t', w); t.hidden = false; t.select(); } return false; } }, { label: 'Fechar', cls: 'primary', value: true }] });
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
