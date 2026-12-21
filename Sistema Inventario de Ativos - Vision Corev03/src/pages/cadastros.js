import { $, $$, esc, toast, modal, confirmBox, formData, nowISO, fmtDay } from '../util.js';
import { getCentros, getLocais, clearCache, getFaixas, getTipos } from '../services.js';
import { centroForm, localForm } from './coleta.js';
import { ST_INV, stInv, stBadge } from './visao.js';

export async function pageCadastros(view, app, rest) {
  const tab = rest[0] || 'clientes';
  const TABS = [['clientes', 'Clientes'], ['projetos', 'Projetos'], ['inventarios', 'Inventários'], ['estrutura', 'Centros e locais'], ['faixas', 'Faixas de plaquetas'], ['tipos', 'Tipos de ativo']];
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/cadastros/${k}">${l}</a>`).join('')}</div><div id="tabv"></div>`;
  const v = $('#tabv');
  if (tab === 'clientes') return clientes(v, app);
  if (tab === 'projetos') return projetos(v, app);
  if (tab === 'inventarios') return inventarios(v, app);
  if (tab === 'faixas') return faixas(v, app);
  if (tab === 'tipos') return tipos(v, app);
  return estrutura(v, app);
}

const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');

async function clientes(v, app) {
  const rows = (await app.db.list('clientes')).sort(byName);
  v.innerHTML = `<div class="row-actions left"><button class="btn primary" id="n">+ Novo cliente</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>CNPJ</th><th class="hide-m">Grupo</th><th class="hide-m">Contato</th><th></th></tr></thead><tbody>
  ${rows.map((c) => `<tr><td><b>${esc(c.nome)}</b></td><td>${esc(c.cnpj || '')}</td><td class="hide-m">${esc(c.grupo || '')}</td><td class="hide-m">${esc(c.contato || '')}</td><td class="acts"><button class="btn sm" data-e="${c.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhum cliente cadastrado.</td></tr>'}</tbody></table></div>`;
  const form = async (c = {}) => {
    const ok = await modal(c.id ? 'Editar cliente' : 'Novo cliente', `<form id="f"><label>Razão social / nome *<input name="nome" required value="${esc(c.nome || '')}"></label>
      <div class="g2"><label>CNPJ<input name="cnpj" value="${esc(c.cnpj || '')}"></label><label>Contato<input name="contato" value="${esc(c.contato || '')}"></label></div>
      <label>Grupo de clientes<input name="grupo" list="dl-grupos" value="${esc(c.grupo || '')}" placeholder="Ex.: rede ou grupo econômico com vários CNPJs"></label>
      <datalist id="dl-grupos">${[...new Set(rows.map((r) => r.grupo).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join('')}</datalist><div class="err" id="e"></div></form>`, {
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
  const [cls, prs, rows, users] = await Promise.all([app.db.list('clientes'), app.db.list('projetos'), app.db.list('inventarios'), app.db.list('users')]);
  rows.sort(byName);
  const tecs = users.filter((u) => u.perfil !== 'cliente' && u.ativo !== false).sort(byName);
  const pn = (id) => prs.find((c) => c.id === id);
  const cn = (id) => cls.find((c) => c.id === id)?.nome || '—';
  v.innerHTML = `<div class="row-actions left"><button class="btn primary" id="n" ${prs.length ? '' : 'disabled'}>+ Novo inventário</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Inventário</th><th>Cliente / projeto</th><th class="hide-m">Período</th><th class="hide-m">Operadores</th><th>Situação</th><th></th></tr></thead><tbody>
  ${rows.map((i) => `<tr><td><b>${esc(i.nome)}</b></td><td>${esc(cn(i.clienteId))}<br><span class="muted">${esc(pn(i.projetoId)?.nome || '')}</span></td>
    <td class="hide-m">${fmtDay(i.inicio)} a ${fmtDay(i.fim)}</td><td class="hide-m">${(i.operadores || []).length ? `${i.operadores.length} escalado(s)` : '<span class="muted">todos os técnicos</span>'}</td>
    <td>${stBadge(stInv(i))}</td><td class="acts"><button class="btn sm" data-e="${i.id}">Editar</button></td></tr>`).join('') || `<tr><td colspan="6" class="empty">${prs.length ? 'Nenhum inventário cadastrado.' : 'Cadastre um projeto primeiro.'}</td></tr>`}</tbody></table></div>`;
  const form = async (i = {}) => {
    const ok = await modal(i.id ? 'Editar inventário' : 'Novo inventário', `<form id="f">
      <label>Projeto *<select name="projetoId" required>${prs.map((p) => `<option value="${p.id}" ${p.id === i.projetoId ? 'selected' : ''}>${esc(cn(p.clienteId))} — ${esc(p.nome)}</option>`).join('')}</select></label>
      <label>Nome do inventário *<input name="nome" required value="${esc(i.nome || '')}" placeholder="Ex.: Unidade Triunfo — dez/2026"></label>
      <div class="g2"><label>Filial / unidade<input name="unidade" value="${esc(i.unidade || '')}" placeholder="Ex.: Matriz, Filial Curitiba"></label><label>Endereço<input name="endereco" value="${esc(i.endereco || '')}"></label></div>
      <div class="g2"><label>Início<input type="date" name="inicio" value="${esc(i.inicio || '')}"></label><label>Fim previsto<input type="date" name="fim" value="${esc(i.fim || '')}"></label></div>
      <div class="g3"><label>Plaqueta inicial<input name="faixaIni" inputmode="numeric" value="${esc(i.faixaIni || '')}" placeholder="000001"></label><label>Plaqueta final<input name="faixaFim" inputmode="numeric" value="${esc(i.faixaFim || '')}" placeholder="010000"></label>
      <label>Qtde. esperada<input name="esperado" type="number" min="0" value="${esc(i.esperado || '')}"></label></div>
      <div class="g2"><label>Situação<select name="status">${Object.entries(ST_INV).map(([k, l]) => `<option value="${k}" ${stInv(i.id ? i : { status: 'planejamento' }) === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Fuso horário<select name="fuso">${[['America/Sao_Paulo', 'Brasília (UTC−3) — SP, RJ, MG, Sul, GO, DF, BA, NE'], ['America/Manaus', 'Manaus (UTC−4) — AM, MT, MS, RO, RR'], ['America/Rio_Branco', 'Rio Branco (UTC−5) — AC'], ['America/Noronha', 'Fernando de Noronha (UTC−2)']].map(([z, l]) => `<option value="${z}" ${(i.fuso || 'America/Sao_Paulo') === z ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p class="muted small">Finalizado bloqueia novas coletas. O fuso define em que dia cai cada lançamento nos resumos.</p>
      <label>Operadores em campo <span class="muted">(sem nenhum marcado, todos os técnicos veem este inventário)</span></label>
      <div class="chips" style="margin:-4px 0 14px">${tecs.map((u) => `<label class="chk chip" style="margin:0"><input type="checkbox" class="op" value="${u.id}" ${(i.operadores || []).includes(u.id) ? 'checked' : ''}> ${esc(u.nome)}</label>`).join('') || '<span class="muted">Nenhum técnico cadastrado ainda.</span>'}</div>
      <label>Orientações para a equipe<textarea name="obs" rows="3" placeholder="Aparecem na tela Procedimento">${esc(i.obs || '')}</textarea></label>
      <div class="g2">
      <div><label class="chk mt"><input type="checkbox" name="fotoObrigatoria" ${i.fotoObrigatoria === false ? '' : 'checked'}> Foto do bem obrigatória</label>
      <label class="chk"><input type="checkbox" name="fotoPlaquetaObrigatoria" ${i.fotoPlaquetaObrigatoria ? 'checked' : ''}> Foto da plaqueta obrigatória</label></div></div>
      <div class="err" id="e"></div></form>`, {
      wide: true,
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const f = formData($('#f', w)); if (!f.nome) { $('#e', w).textContent = 'Informe o nome.'; return false; }
        f.clienteId = pn(f.projetoId)?.clienteId || '';
        f.esperado = f.esperado ? Number(f.esperado) : null;
        f.operadores = $$('.op', w).filter((c) => c.checked).map((c) => c.value);
        if (i.id) await app.db.set(`inventarios/${i.id}`, f); else await app.db.add('inventarios', { ...f, criadoEm: nowISO(), criadoPor: app.user.uid });
        if (i.id && i.id === app.ctx.inventarioId) { clearCache(); app.ctx.inventarioNome = f.nome; app.setCtx({ ...app.ctx }); }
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

async function faixas(v, app) {
  if (!app.ctx.inventarioId) { v.innerHTML = '<div class="empty">Selecione um inventário para distribuir as faixas de plaquetas.</div>'; return; }
  const [fx, users] = await Promise.all([getFaixas(app, true), app.db.list('users')]);
  const tecs = users.filter((u) => u.perfil !== 'cliente' && u.ativo !== false).sort(byName);
  const P = (s) => app.invPath(s);
  const usos = await Promise.all(fx.map((f) => app.db.count(P('ativos'), { where: [['plaqueta', '>=', f.ini], ['plaqueta', '<=', f.fim]] }).catch(() => null)));
  v.innerHTML = `<p class="muted">Distribua a numeração das plaquetas entre os técnicos do inventário <b>${esc(app.ctx.inventarioNome)}</b>. Na coleta, o sistema avisa quando alguém usa uma plaqueta fora da própria faixa ou da faixa de outro técnico.</p>
  <div class="row-actions left"><button class="btn primary" id="n" ${tecs.length ? '' : 'disabled'}>+ Nova faixa</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Técnico</th><th>Plaqueta inicial</th><th>Plaqueta final</th><th>Quantidade</th><th>Usadas</th><th></th></tr></thead><tbody>
  ${fx.map((f, i) => { const q = Number(f.fim) - Number(f.ini) + 1; return `<tr><td><b>${esc(f.nome)}</b></td><td class="mono">${esc(f.ini)}</td><td class="mono">${esc(f.fim)}</td><td>${q}</td><td>${usos[i] ?? '—'}${usos[i] != null ? ` <span class="muted">(${Math.round((usos[i] / q) * 100)}%)</span>` : ''}</td><td class="acts"><button class="btn sm danger" data-d="${f.id}">Remover</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Nenhuma faixa distribuída.</td></tr>'}</tbody></table></div>`;
  $('#n').onclick = async () => {
    const ok = await modal('Nova faixa de plaquetas', `<form id="f"><label>Técnico *<select name="uid">${tecs.map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('')}</select></label>
      <div class="g2"><label>Plaqueta inicial *<input name="ini" inputmode="numeric" placeholder="000001"></label><label>Plaqueta final *<input name="fim" inputmode="numeric" placeholder="000500"></label></div>
      <p class="muted small">Use o mesmo número de dígitos das etiquetas, com zeros à esquerda (ex.: 000001).</p><div class="err" id="e"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const d = formData($('#f', w));
        if (!/^\d+$/.test(d.ini) || !/^\d+$/.test(d.fim)) { $('#e', w).textContent = 'Informe somente números.'; return false; }
        if (d.ini.length !== d.fim.length) { $('#e', w).textContent = 'As duas plaquetas precisam ter o mesmo número de dígitos.'; return false; }
        if (Number(d.fim) < Number(d.ini)) { $('#e', w).textContent = 'A plaqueta final deve ser maior que a inicial.'; return false; }
        const inv = await app.db.get(P(''));
        if (inv?.faixaIni && inv?.faixaFim && (Number(d.ini) < Number(inv.faixaIni) || Number(d.fim) > Number(inv.faixaFim))) { $('#e', w).textContent = `A faixa precisa estar dentro da faixa do inventário (${inv.faixaIni} a ${inv.faixaFim}).`; return false; }
        const choque = fx.find((f) => Number(d.ini) <= Number(f.fim) && Number(d.fim) >= Number(f.ini));
        if (choque) { $('#e', w).textContent = `Essa faixa se sobrepõe à de ${choque.nome} (${choque.ini} a ${choque.fim}).`; return false; }
        const u = tecs.find((x) => x.id === d.uid);
        await app.db.add(P('faixas'), { uid: u.id, nome: u.nome, ini: d.ini, fim: d.fim, criadoEm: nowISO() });
        toast('Faixa salva.'); return true;
      } }] });
    if (ok) faixas(v, app);
  };
  $$('[data-d]', v).forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox('Remover faixa', 'Remover esta faixa? Os ativos já cadastrados não mudam.', 'Remover', 'danger'))) return;
    await app.db.del(P(`faixas/${b.dataset.d}`)); faixas(v, app);
  }));
}

const TIPOS_PADRAO = [
  { nome: 'Equipamentos de informática', campos: [{ nome: 'Processador' }, { nome: 'Memória' }, { nome: 'Armazenamento' }, { nome: 'Hostname' }, { nome: 'Sistema operacional' }] },
  { nome: 'Veículos', campos: [{ nome: 'Placa', obrigatorio: true }, { nome: 'Chassi', obrigatorio: true }, { nome: 'Renavam' }, { nome: 'Ano/modelo' }, { nome: 'Cor' }] },
  { nome: 'Máquinas e equipamentos', campos: [{ nome: 'Potência' }, { nome: 'Tensão' }, { nome: 'Ano de fabricação' }, { nome: 'Fabricante' }] },
  { nome: 'Móveis e utensílios', campos: [{ nome: 'Material' }, { nome: 'Cor' }] },
  { nome: 'Ar-condicionado', campos: [{ nome: 'Capacidade (BTUs)' }, { nome: 'Tensão' }, { nome: 'Tipo (split, janela…)' }] },
];

async function tipos(v, app) {
  const rows = await getTipos(app, true);
  v.innerHTML = `<p class="muted">Cada tipo de ativo pode ter campos próprios, que aparecem no formulário de coleta quando o técnico escolhe o tipo (ex.: placa e chassi para veículos). Os tipos valem para todos os inventários.</p>
  <div class="row-actions left"><button class="btn primary" id="n">+ Novo tipo</button>${rows.length ? '' : '<button class="btn" id="pad">Criar tipos sugeridos</button>'}</div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Tipo</th><th>Campos</th><th></th></tr></thead><tbody>
  ${rows.map((t) => `<tr><td><b>${esc(t.nome)}</b></td><td>${(t.campos || []).map((c) => `${esc(c.nome)}${c.obrigatorio ? ' *' : ''}`).join(', ') || '—'}</td><td class="acts"><button class="btn sm" data-e="${t.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="3" class="empty">Nenhum tipo cadastrado.</td></tr>'}</tbody></table></div>
  <p class="muted small">* campo obrigatório na coleta.</p>`;
  const form = async (t = {}) => {
    const linhas = (t.campos || []).map((c) => c.nome + (c.obrigatorio ? ' *' : '')).join('\n');
    const ok = await modal(t.id ? 'Editar tipo de ativo' : 'Novo tipo de ativo', `<form id="f"><label>Nome do tipo *<input name="nome" value="${esc(t.nome || '')}" placeholder="Ex.: Veículos"></label>
      <label>Campos (um por linha; termine com * para obrigatório)<textarea name="campos" rows="7" placeholder="Placa *&#10;Chassi *&#10;Renavam">${esc(linhas)}</textarea></label><div class="err" id="e"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, ...(t.id ? [{ label: 'Excluir', cls: 'danger', onClick: async () => { await app.db.del(`modelos/${t.id}`); toast('Tipo excluído.'); return true; } }] : []),
        { label: 'Salvar', cls: 'primary', onClick: async (w) => {
          const d = formData($('#f', w));
          if (!d.nome) { $('#e', w).textContent = 'Informe o nome do tipo.'; return false; }
          const campos = d.campos.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ nome: l.replace(/\s*\*$/, '').trim(), obrigatorio: /\*$/.test(l) }));
          if (t.id) await app.db.set(`modelos/${t.id}`, { nome: d.nome, campos }, false); else await app.db.add('modelos', { nome: d.nome, campos });
          toast('Tipo salvo.'); return true;
        } }] });
    if (ok) tipos(v, app);
  };
  $('#n').onclick = () => form();
  if ($('#pad')) $('#pad').onclick = async () => { await app.db.batch(TIPOS_PADRAO.map((t, i) => ({ type: 'set', merge: false, path: `modelos/padrao${i + 1}`, data: t }))); toast('Tipos sugeridos criados.'); tipos(v, app); };
  $$('[data-e]', v).forEach((b) => (b.onclick = () => form(rows.find((r) => r.id === b.dataset.e))));
}
