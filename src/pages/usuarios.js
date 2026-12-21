import { $, $$, esc, toast, modal, formData, nowISO, fmtDate } from '../util.js';

const genCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(8));
  return Array.from(r, (x) => abc[x % abc.length]).join('');
};

export async function pageUsuarios(view, app, rest) {
  const tab = rest[0] || 'usuarios';
  view.innerHTML = `<div class="tabs"><a class="tab ${tab === 'usuarios' ? 'on' : ''}" href="#/usuarios/usuarios">Usuários</a><a class="tab ${tab === 'codigos' ? 'on' : ''}" href="#/usuarios/codigos">Códigos de acesso</a></div><div id="tabv"></div>`;
  const v = $('#tabv');
  return tab === 'codigos' ? codigos(v, app) : usuarios(v, app);
}

const PERFIL = { gerente: 'Gestor', tecnico: 'Técnico', cliente: 'Cliente' };

async function usuarios(v, app) {
  const [rows, cls] = await Promise.all([app.db.list('users'), app.db.list('clientes')]);
  rows.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  const cn = (id) => cls.find((c) => c.id === id)?.nome || '';
  v.innerHTML = `<p class="muted">Técnicos e clientes entram com um código de acesso (aba Códigos de acesso). Aqui você altera o perfil ou desativa um acesso.</p>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Nome</th><th class="hide-m">E-mail</th><th>Perfil</th><th>Situação</th><th class="hide-m">Último acesso</th><th></th></tr></thead><tbody>
  ${rows.map((u) => `<tr><td><b>${esc(u.nome)}</b></td><td class="hide-m">${esc(u.email)}</td><td>${PERFIL[u.perfil] || u.perfil}${u.perfil === 'cliente' ? `<br><span class="muted">${esc(cn(u.clienteId))}</span>` : ''}</td>
    <td>${u.ativo === false ? '<span class="badge muted">Inativo</span>' : '<span class="badge st-L">Ativo</span>'}</td><td class="hide-m">${fmtDate(u.ultimoAcesso)}</td>
    <td class="acts">${u.id === app.user.uid ? '<span class="muted">você</span>' : `${u.perfil === 'cliente' ? '' : `<button class="btn sm" data-p="${u.id}">${u.perfil === 'gerente' ? 'Tornar técnico' : 'Tornar gestor'}</button>`}<button class="btn sm ${u.ativo === false ? '' : 'danger'}" data-a="${u.id}">${u.ativo === false ? 'Reativar' : 'Desativar'}</button>`}</td></tr>`).join('')}</tbody></table></div>`;
  $$('[data-p]', v).forEach((b) => (b.onclick = async () => { const u = rows.find((x) => x.id === b.dataset.p); await app.db.set(`users/${u.id}`, { perfil: u.perfil === 'gerente' ? 'tecnico' : 'gerente' }); toast('Perfil alterado.'); usuarios(v, app); }));
  $$('[data-a]', v).forEach((b) => (b.onclick = async () => { const u = rows.find((x) => x.id === b.dataset.a); await app.db.set(`users/${u.id}`, { ativo: u.ativo === false }); toast(u.ativo === false ? 'Acesso reativado.' : 'Acesso desativado.'); usuarios(v, app); }));
}

async function codigos(v, app) {
  const [rows, cls] = await Promise.all([app.db.list('codigos'), app.db.list('clientes')]);
  rows.sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  cls.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  const now = nowISO();
  const sit = (c) => (c.usado ? `<span class="badge muted">Usado por ${esc(c.usadoPorNome || '')}</span>` : c.expiraEm < now ? '<span class="badge st-D">Expirado</span>' : '<span class="badge st-L">Disponível</span>');
  v.innerHTML = `<p class="muted">Cada código libera um único cadastro e expira no prazo escolhido. Envie o código e o endereço do sistema para a pessoa; ela entra em <b>Primeiro acesso</b>. O perfil <b>Cliente</b> só consulta painel, ativos e relatórios do próprio cliente e aprova os centros de custo.</p>
  <div class="row-actions left"><button class="btn primary" id="g">+ Gerar códigos</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Código</th><th>Perfil</th><th class="hide-m">Enviado para</th><th>Situação</th><th class="hide-m">Expira em</th></tr></thead><tbody>
  ${rows.map((c) => `<tr><td><b class="mono">${esc(c.id)}</b></td><td>${PERFIL[c.perfil] || c.perfil}${c.perfil === 'cliente' ? `<br><span class="muted">${esc(cls.find((x) => x.id === c.clienteId)?.nome || '')}</span>` : ''}</td><td class="hide-m">${esc(c.enviadoPara || '')}</td><td>${sit(c)}</td><td class="hide-m">${fmtDate(c.expiraEm)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhum código gerado.</td></tr>'}</tbody></table></div>`;
  $('#g').onclick = async () => {
    const res = await modal('Gerar códigos de acesso', `<form id="f"><div class="g3"><label>Quantidade<input name="qtd" type="number" min="1" max="50" value="1"></label>
      <label>Perfil<select name="perfil" id="pf"><option value="tecnico">Técnico</option><option value="gerente">Gestor</option><option value="cliente">Cliente</option></select></label>
      <label>Validade (dias)<input name="dias" type="number" min="1" max="60" value="7"></label></div>
      <label id="clw" hidden>Cliente *<select name="clienteId">${cls.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Enviado para (opcional)<input name="para" placeholder="Nome ou telefone"></label><div class="err" id="e"></div></form>`, {
      onOpen: (w) => ($('#pf', w).onchange = (e) => ($('#clw', w).hidden = e.target.value !== 'cliente')),
      actions: [{ label: 'Cancelar', value: null }, { label: 'Gerar', cls: 'primary', onClick: async (w) => {
        const f = formData($('#f', w));
        if (f.perfil === 'cliente' && !f.clienteId) { $('#e', w).textContent = 'Cadastre o cliente antes de gerar o código.'; return false; }
        const n = Math.min(50, Math.max(1, +f.qtd || 1));
        const expMs = Date.now() + (Math.max(1, +f.dias || 7)) * 86400000; const exp = new Date(expMs).toISOString();
        const codes = Array.from({ length: n }, genCode);
        await app.db.batch(codes.map((c) => ({ type: 'set', path: `codigos/${c}`, merge: false, data: { perfil: f.perfil, clienteId: f.perfil === 'cliente' ? f.clienteId : null, usado: false, expiraEm: exp, expiraMs: expMs, enviadoPara: f.para, criadoEm: nowISO(), criadoPor: app.user.uid } })));
        return codes;
      } }] });
    if (!res) return;
    const url = location.origin + location.pathname;
    const txt = res.map((c) => `Acesse ${url} , toque em "Primeiro acesso" e use o código ${c}`).join('\n');
    await modal('Códigos gerados', `<p>Envie ao técnico (ex.: pelo WhatsApp):</p><textarea class="mono" rows="${Math.min(10, res.length + 1)}" readonly id="t">${esc(txt)}</textarea>`, {
      actions: [{ label: 'Copiar', cls: 'primary', onClick: async (w) => { try { await navigator.clipboard.writeText($('#t', w).value); toast('Copiado.'); } catch { $('#t', w).select(); } return false; } }, { label: 'Fechar' }] });
    codigos(v, app);
  };
}
