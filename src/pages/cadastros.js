import { $, $$, esc, toast, modal, confirmBox, formData, nowISO, fmtDay } from '../util.js';
import { getCentros, getLocais, clearCache } from '../services.js';
import { centroForm, localForm } from './coleta.js';

export async function pageCadastros(view, app, rest) {
  const tab = rest[0] || 'clientes';
  const TABS = [['clientes', 'Clientes'], ['projetos', 'Projetos'], ['inventarios', 'Inventários'], ['estrutura', 'Centros e locais']];
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/cadastros/${k}">${l}</a>`).join('')}</div><div id="tabv"></div>`;
  const v = $('#tabv');
  if (tab === 'clientes') return clientes(v, app);
  if (tab === 'projetos') return projetos(v, app);
  if (tab === 'inventarios') return inventarios(v, app);
  return estrutura(v, app);
}

const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');

async function clientes(v, app) {
  const rows = (await app.db.list('clientes')).sort(byName);
  v.innerHTML = `<div class="row-actions left"><button class="btn primary" id="n">+ Novo cliente</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>CNPJ</th><th class="hide-m">Contato</th><th></th></tr></thead><tbody>
  ${rows.map((c) => `<tr><td><b>${esc(c.nome)}</b></td><td>${esc(c.cnpj || '')}</td><td class="hide-m">${esc(c.contato || '')}</td><td class="acts"><button class="btn sm" data-e="${c.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhum cliente cadastrado.</td></tr>'}</tbody></table></div>`;
  const form = async (c = {}) => {
    const ok = await modal(c.id ? 'Editar cliente' : 'Novo cliente', `<form id="f"><label>Razão social / nome *<input name="nome" required value="${esc(c.nome || '')}"></label>
      <div class="g2"><label>CNPJ<input name="cnpj" value="${esc(c.cnpj || '')}"></label><label>Contato<input name="contato" value="${esc(c.contato || '')}"></label></div><div class="err" id="e"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const f = formData($('#f', w)); if (!f.nome) { $('#e', w).textContent = 'Informe o nome.'; return false; }
        if (c.id) await app.db.set(`clientes/${c.id}`, f); else await app.db.add('clientes', { ...f, criadoEm: nowISO() });
        toast('Cliente salvo.'); return true;
      } }] });
    if (ok) clientes(v, app);
  };
  $('#n').onclick = () => form();
  $$('[data-e]', v).forEach((b) => (b.onclick = () => form(rows.find((r) => r.id === b.dataset.e))));
}

async function projetos(v, app) {
  const [cls, rows] = await Promise.all([app.db.list('clientes'), app.db.list('projetos')]);
  cls.sort(byName); rows.sort(byName);
  const cn = (id) => cls.find((c) => c.id === id)?.nome || '—';
  v.innerHTML = `<div class="row-actions left"><button class="btn primary" id="n" ${cls.length ? '' : 'disabled'}>+ Novo projeto</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Projeto</th><th>Cliente</th><th class="hide-m">Descrição</th><th></th></tr></thead><tbody>
  ${rows.map((p) => `<tr><td><b>${esc(p.nome)}</b></td><td>${esc(cn(p.clienteId))}</td><td class="hide-m">${esc(p.descricao || '')}</td><td class="acts"><button class="btn sm" data-e="${p.id}">Editar</button></td></tr>`).join('') || `<tr><td colspan="4" class="empty">${cls.length ? 'Nenhum projeto cadastrado.' : 'Cadastre um cliente primeiro.'}</td></tr>`}</tbody></table></div>`;
  const form = async (p = {}) => {
    const ok = await modal(p.id ? 'Editar projeto' : 'Novo projeto', `<form id="f"><label>Cliente *<select name="clienteId" required>${cls.map((c) => `<option value="${c.id}" ${c.id === p.clienteId ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
      <label>Nome do projeto *<input name="nome" required value="${esc(p.nome || '')}" placeholder="Ex.: Inventário de ativos 2026"></label>
      <label>Descrição<input name="descricao" value="${esc(p.descricao || '')}"></label><div class="err" id="e"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const f = formData($('#f', w)); if (!f.nome) { $('#e', w).textContent = 'Informe o nome.'; return false; }
        if (p.id) await app.db.set(`projetos/${p.id}`, f); else await app.db.add('projetos', { ...f, criadoEm: nowISO() });
        toast('Projeto salvo.'); return true;
      } }] });
    if (ok) projetos(v, app);
  };
  $('#n').onclick = () => form();
  $$('[data-e]', v).forEach((b) => (b.onclick = () => form(rows.find((r) => r.id === b.dataset.e))));
}

async function inventarios(v, app) {
  const [cls, prs, rows] = await Promise.all([app.db.list('clientes'), app.db.list('projetos'), app.db.list('inventarios')]);
  rows.sort(byName);
  const pn = (id) => prs.find((c) => c.id === id);
  const cn = (id) => cls.find((c) => c.id === id)?.nome || '—';
  v.innerHTML = `<div class="row-actions left"><button class="btn primary" id="n" ${prs.length ? '' : 'disabled'}>+ Novo inventário</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Inventário</th><th>Cliente / projeto</th><th class="hide-m">Período</th><th class="hide-m">Faixa de plaquetas</th><th>Situação</th><th></th></tr></thead><tbody>
  ${rows.map((i) => `<tr><td><b>${esc(i.nome)}</b></td><td>${esc(cn(i.clienteId))}<br><span class="muted">${esc(pn(i.projetoId)?.nome || '')}</span></td>
    <td class="hide-m">${fmtDay(i.inicio)} a ${fmtDay(i.fim)}</td><td class="hide-m">${i.faixaIni ? `${esc(i.faixaIni)} a ${esc(i.faixaFim)}` : '—'}</td>
    <td>${i.status === 'encerrado' ? '<span class="badge muted">Encerrado</span>' : '<span class="badge st-L">Aberto</span>'}</td><td class="acts"><button class="btn sm" data-e="${i.id}">Editar</button></td></tr>`).join('') || `<tr><td colspan="6" class="empty">${prs.length ? 'Nenhum inventário cadastrado.' : 'Cadastre um projeto primeiro.'}</td></tr>`}</tbody></table></div>`;
  const form = async (i = {}) => {
    const ok = await modal(i.id ? 'Editar inventário' : 'Novo inventário', `<form id="f">
      <label>Projeto *<select name="projetoId" required>${prs.map((p) => `<option value="${p.id}" ${p.id === i.projetoId ? 'selected' : ''}>${esc(cn(p.clienteId))} — ${esc(p.nome)}</option>`).join('')}</select></label>
      <label>Nome do inventário *<input name="nome" required value="${esc(i.nome || '')}" placeholder="Ex.: Unidade Triunfo — dez/2026"></label>
      <div class="g2"><label>Início<input type="date" name="inicio" value="${esc(i.inicio || '')}"></label><label>Fim previsto<input type="date" name="fim" value="${esc(i.fim || '')}"></label></div>
      <div class="g3"><label>Plaqueta inicial<input name="faixaIni" inputmode="numeric" value="${esc(i.faixaIni || '')}" placeholder="000001"></label><label>Plaqueta final<input name="faixaFim" inputmode="numeric" value="${esc(i.faixaFim || '')}" placeholder="010000"></label>
      <label>Qtde. esperada<input name="esperado" type="number" min="0" value="${esc(i.esperado || '')}"></label></div>
      <div class="g2"><label>Situação<select name="status"><option value="aberto">Aberto</option><option value="encerrado" ${i.status === 'encerrado' ? 'selected' : ''}>Encerrado</option></select></label>
      <label class="chk mt"><input type="checkbox" name="fotoObrigatoria" ${i.fotoObrigatoria === false ? '' : 'checked'}> Foto obrigatória na coleta</label></div>
      <div class="err" id="e"></div></form>`, {
      wide: true,
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const f = formData($('#f', w)); if (!f.nome) { $('#e', w).textContent = 'Informe o nome.'; return false; }
        f.clienteId = pn(f.projetoId)?.clienteId || '';
        f.esperado = f.esperado ? Number(f.esperado) : null;
        if (i.id) await app.db.set(`inventarios/${i.id}`, f); else await app.db.add('inventarios', { ...f, criadoEm: nowISO(), criadoPor: app.user.uid });
        if (i.id === app.ctx.inventarioId) { clearCache(); app.ctx.inventarioNome = f.nome; app.setCtx({ ...app.ctx }); }
        toast('Inventário salvo.'); return true;
      } }] });
    if (ok) inventarios(v, app);
  };
  $('#n').onclick = () => form();
  $$('[data-e]', v).forEach((b) => (b.onclick = () => form(rows.find((r) => r.id === b.dataset.e))));
}

async function estrutura(v, app) {
  if (!app.ctx.inventarioId) { v.innerHTML = '<div class="empty">Selecione um inventário para cadastrar centros de custo e locais.</div>'; return; }
  const centros = await getCentros(app, true), locais = await getLocais(app, null, true);
  v.innerHTML = `<p class="muted">Centros de custo e locais do inventário <b>${esc(app.ctx.inventarioNome)}</b>. Para cadastrar muitos de uma vez, use a tela Importação.</p>
  <div class="row-actions left"><button class="btn primary" id="nc">+ Novo centro de custo</button></div>
  ${centros.map((c) => `<div class="card tight"><div class="cc-head"><div><b>${esc(c.nome)}</b> <span class="muted">${esc([c.codigo, c.caracteristica].filter(Boolean).join(' · '))}</span></div>
    <div class="row-actions"><button class="btn sm" data-ec="${c.id}">Editar</button><button class="btn sm" data-nl="${c.id}">+ Local</button>${c.status === 'fechado' ? `<button class="btn sm" data-oc="${c.id}">Reabrir</button>` : `<button class="btn sm" data-fc="${c.id}">Encerrar</button>`}</div></div>
    <div class="chips">${locais.filter((l) => l.centroId === c.id).map((l) => `<span class="chip ${l.status === 'fechado' ? 'off' : ''}" data-el="${l.id}" title="Editar">${esc(l.nome)}${l.status === 'fechado' ? ' · fechado' : ''}</span>`).join('') || '<span class="muted">Sem locais</span>'}</div></div>`).join('') || '<div class="empty">Nenhum centro de custo cadastrado.</div>'}`;
  const re = () => estrutura(v, app);
  $('#nc').onclick = async () => { if (await centroForm(app)) re(); };
  $$('[data-ec]', v).forEach((b) => (b.onclick = async () => { if (await centroForm(app, centros.find((c) => c.id === b.dataset.ec))) re(); }));
  $$('[data-nl]', v).forEach((b) => (b.onclick = async () => { if (await localForm(app, centros.find((c) => c.id === b.dataset.nl))) re(); }));
  $$('[data-el]', v).forEach((b) => (b.onclick = async () => { const l = locais.find((x) => x.id === b.dataset.el); if (await localForm(app, centros.find((c) => c.id === l.centroId), l)) re(); }));
  $$('[data-fc]', v).forEach((b) => (b.onclick = async () => {
    const c = centros.find((x) => x.id === b.dataset.fc);
    if (!(await confirmBox('Encerrar centro de custo', `Deseja encerrar o centro de custo ${c.nome}? Todos os locais dele serão fechados.`, 'Encerrar'))) return;
    await app.db.batch([{ type: 'set', path: app.invPath(`centros/${c.id}`), data: { status: 'fechado', fechadoEm: nowISO() } },
      ...locais.filter((l) => l.centroId === c.id).map((l) => ({ type: 'set', path: app.invPath(`locais/${l.id}`), data: { status: 'fechado', fechadoEm: nowISO(), fechadoPor: app.profile.nome } }))]);
    toast('Centro de custo encerrado.'); re();
  }));
  $$('[data-oc]', v).forEach((b) => (b.onclick = async () => { await app.db.set(app.invPath(`centros/${b.dataset.oc}`), { status: 'aberto' }); re(); }));
}
