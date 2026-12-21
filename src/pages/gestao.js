// Gestão do inventário (coordenação): áreas, itens pendentes, distribuição de plaquetas e equipe
import { $, $$, esc, toast, modal, confirmBox, formData, fmtNum, fmtMoney, fmtDate, fmtDay, nowISO, today, errorHtml, docId } from '../util.js';
import { getCentros, getLocais, getFaixas, getInventario, clearCache, listAll, nextPlaqueta, proximaLivre } from '../services.js';
import { lancarAtivo } from '../components/ativoForm.js';
import { lancarBase } from './conciliacao.js';
import { showAtivo } from './ativos.js';
import { openAtivoForm } from '../components/ativoForm.js';
import { icon } from '../icons.js';
import { ocorrencias, naoInventariar } from './registros.js';

const TABS = [['andamento', 'Andamento', 'painel'], ['areas', 'Áreas', 'pin'], ['pendentes', 'Itens pendentes', 'listcheck'], ['plaquetas', 'Distribuição de plaquetas', 'hash'], ['naoinv', 'Não inventariar', 'ban'], ['ocorrencias', 'Ocorrências', 'ocorr'], ['equipe', 'Equipe', 'equipe']];
const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');
const SIT = { nao: ['Não iniciada', ''], and: ['Em andamento', 'info'], fech: ['Fechada', 'st-L'] };

export async function pageGestao(view, app, rest, alive) {
  const tab = rest[0] || 'andamento';
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/gestao/${k}">${icon(i, 15)}${l}</a>`).join('')}</div><div id="gv"><div class="loading">Carregando…</div></div>`;
  const v = $('#gv');
  const fn = { andamento, areas, pendentes, plaquetas, equipe, naoinv: naoInventariar, ocorrencias }[tab] || areas;
  try { await fn(v, app, alive); } catch (e) { console.error(e); v.innerHTML = `<div class="note err">${errorHtml(e, true)}</div>`; }
}

async function tecnicos(app) {
  return (await app.db.list('users')).filter((u) => u.perfil !== 'cliente' && u.ativo !== false).sort(byName);
}

// ---------------------------------------------------------------- Andamento (interno: não aparece para o cliente)
async function andamento(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [inv, total, base, stats] = await Promise.all([getInventario(app, true), app.db.count(P('ativos')), app.db.count(P('base')), app.db.list(P('stats'))]);
  if (!alive()) return;
  const hoje = today(inv.fuso);
  const users = stats.filter((s) => s.tipo === 'usuario' && s.total > 0).sort((a, b) => b.total - a.total);
  const todosDias = stats.filter((s) => s.tipo === 'dia' && s.total > 0).sort((a, b) => a.dia.localeCompare(b.dia));
  const dias = todosDias.slice(-21);
  const esperado = Number(inv.esperado) || base || 0;
  const hojeN = todosDias.find((d) => d.dia === hoje)?.total || 0;
  const media = todosDias.length ? total / todosDias.length : 0;
  const falta = Math.max(0, esperado - total);
  const diasRest = media && falta ? Math.ceil(falta / media) : 0;
  const maxU = Math.max(1, ...users.map((u) => u.total)), maxD = Math.max(1, ...dias.map((d) => d.total));
  const p = esperado ? Math.min(100, Math.round((total / esperado) * 100)) : 0;
  v.innerHTML = `
  <p class="muted">Visão interna da equipe. O cliente não vê estes números: no Painel dele aparecem só os resultados do inventário.</p>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Coletados hoje</div><div class="kpi-v">${fmtNum(hojeN)}</div><div class="kpi-s">${fmtDay(hoje)}</div></div>
    <div class="kpi"><div class="kpi-l">Média por dia</div><div class="kpi-v">${fmtNum(Math.round(media))}</div><div class="kpi-s">${fmtNum(todosDias.length)} dia(s) com coleta</div></div>
    <div class="kpi ok"><div class="kpi-l">Progresso</div><div class="kpi-v">${esperado ? p + '%' : '—'}</div><div class="kpi-s">${fmtNum(total)} de ${fmtNum(esperado)} esperados</div></div>
    <div class="kpi warn"><div class="kpi-l">Previsão para terminar</div><div class="kpi-v">${!esperado ? '—' : !falta ? 'Concluído' : diasRest ? `${fmtNum(diasRest)} dia(s)` : '—'}</div><div class="kpi-s">${falta ? `faltam ${fmtNum(falta)} ativos, no ritmo médio` : ''}</div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Progresso do inventário</h3>
      ${esperado ? `<p class="muted">${fmtNum(total)} de ${fmtNum(esperado)} ativos esperados${inv.esperado ? '' : ' (base do cliente)'}</p>
        <div class="progress"><div style="width:${p}%"></div></div><div class="progress-l">${p}%</div>`
      : '<p class="muted">Informe a quantidade esperada no cadastro do inventário ou importe a base do cliente.</p>'}
      <h3 class="mt">Produtividade por técnico</h3>
      ${users.length ? `<div class="hbars">${users.map((u) => `<div class="hb"><span class="hb-l">${esc(u.nome)}</span><span class="hb-b"><i style="width:${(u.total / maxU) * 100}%"></i></span><span class="hb-v">${fmtNum(u.total)}</span></div>`).join('')}</div>` : '<p class="muted">Nenhuma coleta registrada ainda.</p>'}
      <p class="muted small mt">Itens por hora e jornada de cada técnico: Relatórios › Produtividade da equipe.</p>
    </div>
    <div class="card"><h3>Ativos por dia</h3>
      ${dias.length ? `<div class="vbars">${dias.map((d) => `<div class="vb" title="${fmtDay(d.dia)}: ${d.total}"><span class="vb-v">${d.total}</span><i style="height:${(d.total / maxD) * 100}%"></i><span class="vb-l">${fmtDay(d.dia).slice(0, 5)}</span></div>`).join('')}</div>` : '<p class="muted">Nenhuma atividade registrada ainda.</p>'}
    </div>
  </div>`;
}

// ---------------------------------------------------------------- Áreas
async function areas(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [centros, locais, users] = await Promise.all([getCentros(app, true), getLocais(app, null, true), tecnicos(app)]);
  const counts = await Promise.all(locais.map((l) => app.db.count(P('ativos'), { where: [['localId', '==', l.id]] }).catch(() => 0)));
  if (!alive()) return;
  const cNome = Object.fromEntries(centros.map((c) => [c.id, c.nome]));
  const rows = locais.map((l, i) => ({ ...l, qtd: counts[i], sit: l.status === 'fechado' ? 'fech' : (l.status === 'andamento' || counts[i] > 0) ? 'and' : 'nao', centroNome: cNome[l.centroId] || l.centroNome || '' }))
    .sort((a, b) => a.centroNome.localeCompare(b.centroNome) || (a.nome || '').localeCompare(b.nome || ''));
  const n = (s) => rows.filter((r) => r.sit === s).length;
  const semResp = rows.filter((r) => r.sit !== 'fech' && !r.responsavelUid).length;
  const st = { busca: '', centro: '', sit: 'pend', resp: '' };

  v.innerHTML = `
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Áreas (locais)</div><div class="kpi-v">${fmtNum(rows.length)}</div><div class="kpi-s">${fmtNum(centros.length)} centros de custo</div></div>
    <div class="kpi warn"><div class="kpi-l">Não iniciadas</div><div class="kpi-v">${fmtNum(n('nao'))}</div><div class="kpi-s">sem nenhum ativo coletado</div></div>
    <div class="kpi"><div class="kpi-l">Em andamento</div><div class="kpi-v">${fmtNum(n('and'))}</div><div class="kpi-s">${fmtNum(semResp)} pendentes sem responsável</div></div>
    <div class="kpi ok"><div class="kpi-l">Fechadas</div><div class="kpi-v">${fmtNum(n('fech'))}</div><div class="kpi-s">${rows.length ? Math.round((n('fech') / rows.length) * 100) : 0}% concluído</div></div>
  </div>
  <div class="filters">
    <input id="gb" placeholder="Buscar área">
    <select id="gc"><option value="">Todos os centros</option>${centros.map((c) => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join('')}</select>
    <select id="gs"><option value="pend">Pendentes (não fechadas)</option><option value="nao">Não iniciadas</option><option value="and">Em andamento</option><option value="fech">Fechadas</option><option value="">Todas</option></select>
    <select id="gr"><option value="">Qualquer responsável</option><option value="-">Sem responsável</option>${users.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')}</select>
  </div>
  <div class="bulk" id="bulk" hidden><span id="bn"></span><select id="bu"><option value="">Atribuir a…</option><option value="-">Ninguém (tirar responsável)</option>${users.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')}</select><button class="btn sm primary" id="bok">Aplicar</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th><input type="checkbox" id="all" aria-label="Marcar todas"></th><th>Centro de custo</th><th>Área / local</th><th>Responsável</th><th>Ativos</th><th>Situação</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>`;

  const filtradas = () => rows.filter((r) => (!st.busca || (r.nome + ' ' + r.centroNome).toUpperCase().includes(st.busca))
    && (!st.centro || r.centroId === st.centro)
    && (!st.sit || (st.sit === 'pend' ? r.sit !== 'fech' : r.sit === st.sit))
    && (!st.resp || (st.resp === '-' ? !r.responsavelUid : r.responsavelUid === st.resp)));

  const render = () => {
    const fs = filtradas();
    $('#tb').innerHTML = fs.map((r) => `<tr data-id="${esc(r.id)}"><td><input type="checkbox" class="sel"></td><td>${esc(r.centroNome)}</td>
      <td><b>${esc(r.nome)}</b>${r.pavimento || r.processo ? `<br><span class="muted small">${esc([r.pavimento, r.processo].filter(Boolean).join(' · '))}</span>` : ''}</td>
      <td>${r.responsavelNome ? esc(r.responsavelNome) : '<span class="muted">—</span>'}</td><td>${fmtNum(r.qtd)}</td>
      <td><span class="badge ${SIT[r.sit][1]}">${SIT[r.sit][0]}</span>${r.fechadoEm ? `<br><span class="muted small">${esc(r.fechadoPor || '')} · ${fmtDate(r.fechadoEm)}</span>` : ''}</td>
      <td class="acts"><button class="btn sm" data-a="resp" title="Definir responsável">${icon('user', 14)} Responsável</button><button class="btn sm" data-a="lanc" title="Lançar ativo nesta área">${icon('plus', 14)} Lançar</button>
        ${r.sit === 'fech' ? '<button class="btn sm" data-a="reab">Reabrir</button>' : '<button class="btn sm" data-a="fech">Fechar</button>'}<a class="btn sm" href="#/coleta/${encodeURIComponent(r.centroId)}/${encodeURIComponent(r.id)}">Abrir</a></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhuma área neste filtro.</td></tr>';
    $('#all').checked = false; bulk();
    $$('.sel', v).forEach((c) => (c.onchange = bulk));
    $$('[data-a]', v).forEach((b) => (b.onclick = () => act(b.dataset.a, rows.find((r) => r.id === b.closest('tr').dataset.id))));
  };
  const selecionadas = () => $$('.sel', v).filter((c) => c.checked).map((c) => rows.find((r) => r.id === c.closest('tr').dataset.id));
  function bulk() { const s = selecionadas(); $('#bulk').hidden = !s.length; $('#bn').textContent = `${s.length} área(s) marcada(s)`; }
  async function atribuir(lista, uid) {
    const u = users.find((x) => x.id === uid);
    for (const r of lista) {
      const d = { responsavelUid: u?.id || '', responsavelNome: u?.nome || '' };
      await app.db.set(P(`locais/${r.id}`), d); Object.assign(r, d);
    }
    await getLocais(app, null, true);
  }
  async function act(a, r) {
    if (a === 'lanc') { if (await lancarAtivo(app, {}, { centroId: r.centroId, localId: r.id })) areas(v, app, alive); return; }
    if (a === 'fech') {
      if (!(await confirmBox('Fechar área', `Fechar ${r.nome}?${r.qtd ? '' : ' Esta área não tem nenhum ativo coletado.'} Os técnicos não lançam mais nela até ser reaberta.`, 'Fechar'))) return;
      await app.db.set(P(`locais/${r.id}`), { status: 'fechado', fechadoPor: app.profile.nome, fechadoEm: nowISO() });
      Object.assign(r, { status: 'fechado', sit: 'fech', fechadoPor: app.profile.nome, fechadoEm: nowISO() }); await getLocais(app, null, true); toast('Área fechada.'); return render();
    }
    if (a === 'reab') {
      await app.db.set(P(`locais/${r.id}`), { status: 'andamento', fechadoPor: '', fechadoEm: '' });
      Object.assign(r, { status: 'andamento', sit: 'and', fechadoPor: '', fechadoEm: '' }); await getLocais(app, null, true); toast('Área reaberta.'); return render();
    }
    if (a === 'resp') {
      const ok = await modal(`Responsável por ${esc(r.nome)}`, `<label>Técnico responsável<select id="ru"><option value="-">Ninguém</option>${users.map((u) => `<option value="${esc(u.id)}" ${u.id === r.responsavelUid ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>
        <p class="muted small">O técnico vê a área destacada como "sua" na coleta. Outros técnicos continuam podendo lançar nela.</p>`, { actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => { await atribuir([r], $('#ru', w).value); return true; } }] });
      if (ok) { toast('Responsável definido.'); render(); }
    }
  }
  $('#gb').oninput = (e) => { st.busca = e.target.value.trim().toUpperCase(); render(); };
  $('#gc').onchange = (e) => { st.centro = e.target.value; render(); };
  $('#gs').onchange = (e) => { st.sit = e.target.value; render(); };
  $('#gr').onchange = (e) => { st.resp = e.target.value; render(); };
  $('#all').onchange = (e) => { $$('.sel', v).forEach((c) => (c.checked = e.target.checked)); bulk(); };
  $('#bok').onclick = async () => {
    const uid = $('#bu').value; if (!uid) return toast('Escolha o técnico.', 'warn');
    const s = selecionadas(); await atribuir(s, uid); toast(`${s.length} área(s) atualizada(s).`); render();
  };
  render();
}

// ---------------------------------------------------------------- Itens pendentes
async function pendentes(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [base, duvidas] = await Promise.all([
    listAll(app, 'base', 'numAntigo', [['encontrado', '==', false]]),
    app.db.list(P('ativos'), { where: [['status', '==', 'D']], orderBy: 'plaqueta', limit: 500 }),
  ]);
  if (!alive()) return;
  const st = { aba: 'base', busca: '', centro: '', page: 0 };
  const centrosCli = [...new Set(base.map((b) => b.centro || '').filter(Boolean))].sort();
  const valor = base.reduce((a, b) => a + (Number(b.valor) || 0), 0);
  const porCentro = Object.entries(base.reduce((m, b) => { const k = b.centro || '(sem centro)'; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);

  v.innerHTML = `
  <div class="kpis">
    <div class="kpi warn"><div class="kpi-l">Não encontrados</div><div class="kpi-v">${fmtNum(base.length)}</div><div class="kpi-s">itens da base do cliente</div></div>
    <div class="kpi"><div class="kpi-l">Valor não encontrado</div><div class="kpi-v sm">${fmtMoney(valor)}</div><div class="kpi-s">valor de aquisição</div></div>
    <div class="kpi"><div class="kpi-l">Em dúvida</div><div class="kpi-v">${fmtNum(duvidas.length)}</div><div class="kpi-s">ativos para analisar</div></div>
    <div class="kpi"><div class="kpi-l">Área com mais pendências</div><div class="kpi-v sm">${esc(porCentro[0]?.[0] || '—')}</div><div class="kpi-s">${porCentro[0] ? fmtNum(porCentro[0][1]) + ' itens' : ''}</div></div>
  </div>
  <div class="tabs sub"><button class="tab" data-t="base">Não encontrados <span class="cnt">${fmtNum(base.length)}</span></button><button class="tab" data-t="duv">Em dúvida <span class="cnt">${fmtNum(duvidas.length)}</span></button></div>
  <p class="muted small" id="pd"></p>
  <div class="filters" id="pf"><input id="pb" placeholder="Buscar nº, descrição, marca ou série" style="text-transform:uppercase">
    <select id="pc"><option value="">Todas as áreas do cliente</option>${centrosCli.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
  <div class="table-wrap"><table class="tbl"><thead id="th"></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><button class="btn sm" id="prev">‹ Anterior</button><span id="pinfo"></span><button class="btn sm" id="next">Próxima ›</button></div>`;

  const PG = 50;
  const render = () => {
    $$('.tab[data-t]', v).forEach((t) => t.classList.toggle('on', t.dataset.t === st.aba));
    $('#pc').hidden = st.aba !== 'base';
    let fs;
    if (st.aba === 'base') {
      $('#pd').textContent = 'Itens que estão na base do cliente e ainda não apareceram em campo. Se o item foi localizado, use "Lançar" para cadastrá-lo pelo sistema: ele já entra conciliado.';
      fs = base.filter((b) => (!st.centro || b.centro === st.centro) && (!st.busca || [b.numAntigo, b.descricao, b.marca, b.modelo, b.serie, b.tag].join(' ').toUpperCase().includes(st.busca)));
      $('#th').innerHTML = '<tr><th>Nº patrimônio</th><th>Descrição</th><th class="hide-m">Marca / modelo / série</th><th class="hide-m">Centro / local (cliente)</th><th class="hide-m">Valor</th><th></th></tr>';
      const pg = fs.slice(st.page * PG, st.page * PG + PG);
      $('#tb').innerHTML = pg.map((b) => `<tr data-k="${esc(b.numAntigo)}"><td><b>${esc(b.numAntigo)}</b></td><td>${esc(b.descricao)}</td>
        <td class="hide-m">${esc([b.marca, b.modelo].filter(Boolean).join(' · ') || '—')}${b.serie ? `<br><span class="muted small">Série ${esc(b.serie)}</span>` : ''}</td>
        <td class="hide-m">${esc(b.centro || '—')}${b.local ? `<br><span class="muted small">${esc(b.local)}</span>` : ''}</td><td class="hide-m">${fmtMoney(b.valor)}</td>
        <td class="acts"><button class="btn sm primary" data-a="lanc">${icon('plus', 14)} Lançar</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nenhum item pendente neste filtro.</td></tr>';
    } else {
      $('#pd').textContent = 'Ativos coletados marcados como dúvida. Abra, confira e edite para tirar a marcação.';
      fs = duvidas.filter((a) => !st.busca || [a.plaqueta, a.numAntigo, a.nome, a.marca, a.serie].join(' ').toUpperCase().includes(st.busca));
      $('#th').innerHTML = '<tr><th>Plaqueta</th><th>Descrição</th><th class="hide-m">Centro / local</th><th class="hide-m">Coletado por</th><th class="hide-m">Observação</th><th></th></tr>';
      const pg = fs.slice(st.page * PG, st.page * PG + PG);
      $('#tb').innerHTML = pg.map((a) => `<tr data-k="${esc(a.plaqueta)}"><td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}</td><td class="hide-m">${esc(a.centroNome || '')}<br><span class="muted small">${esc(a.localNome || '')}</span></td>
        <td class="hide-m">${esc(a.criadoPorNome || '')}</td><td class="hide-m">${esc(a.obs || '')}</td>
        <td class="acts"><button class="btn sm" data-a="ver">Ver</button><button class="btn sm primary" data-a="edit">Editar</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nenhum ativo em dúvida.</td></tr>';
    }
    const pags = Math.max(1, Math.ceil(fs.length / PG));
    $('#prev').disabled = st.page === 0; $('#next').disabled = st.page >= pags - 1;
    $('#pinfo').textContent = `${fmtNum(fs.length)} itens · página ${st.page + 1} de ${pags}`;
    $$('[data-a]', v).forEach((b) => (b.onclick = async () => {
      const k = b.closest('tr').dataset.k;
      if (b.dataset.a === 'lanc') { if (await lancarBase(app, base.find((x) => x.numAntigo === k))) pendentes(v, app, alive); return; }
      const a = duvidas.find((x) => x.plaqueta === k);
      if (b.dataset.a === 'ver') return showAtivo(app, a, () => pendentes(v, app, alive));
      if (await openAtivoForm(app, { ativo: a })) pendentes(v, app, alive);
    }));
  };
  $$('.tab[data-t]', v).forEach((t) => (t.onclick = () => { st.aba = t.dataset.t; st.page = 0; render(); }));
  $('#pb').oninput = (e) => { st.busca = e.target.value.trim().toUpperCase(); st.page = 0; render(); };
  $('#pc').onchange = (e) => { st.centro = e.target.value; st.page = 0; render(); };
  $('#next').onclick = () => { st.page++; render(); };
  $('#prev').onclick = () => { st.page = Math.max(0, st.page - 1); render(); };
  render();
}

// ---------------------------------------------------------------- Distribuição de plaquetas
async function plaquetas(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [inv, fx, users] = await Promise.all([getInventario(app, true), getFaixas(app, true), tecnicos(app)]);
  const info = await Promise.all(fx.map(async (f) => {
    const [usadas, prox] = await Promise.all([app.db.count(P('ativos'), { where: [['plaqueta', '>=', f.ini], ['plaqueta', '<=', f.fim]] }).catch(() => 0), proximaLivre(app, f)]);
    return { ...f, qtd: Number(f.fim) - Number(f.ini) + 1, usadas, prox };
  }));
  if (!alive()) return;
  const entregues = info.reduce((a, f) => a + f.qtd, 0), usadas = info.reduce((a, f) => a + f.usadas, 0);
  const totalInv = inv.faixaIni && inv.faixaFim ? Number(inv.faixaFim) - Number(inv.faixaIni) + 1 : 0;
  const dig = (inv.faixaIni || fx[0]?.ini || '000001').length;
  const pad = (n) => String(n).padStart(dig, '0');
  const proximoInicio = () => {
    const maxFim = fx.reduce((m, f) => Math.max(m, Number(f.fim)), inv.faixaIni ? Number(inv.faixaIni) - 1 : 0);
    return pad(maxFim + 1);
  };
  const porTec = users.map((u) => ({ u, lotes: info.filter((f) => f.uid === u.id) }));

  v.innerHTML = `
  <div class="card trava ${inv.faixaBloqueio ? 'on' : ''}">
    <div class="trava-i">${icon('lock', 22)}</div>
    <div class="trava-t"><b>Travar plaquetas por técnico</b><div class="muted small">Ligado: cada técnico só consegue gravar plaquetas dos lotes que você entregou a ele, e quem não tem lote não grava. Desligado: o sistema só avisa. Você (coordenação) sempre consegue gravar.</div></div>
    <label class="switch"><input type="checkbox" id="trava" ${inv.faixaBloqueio ? 'checked' : ''}><span></span></label>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Faixa do inventário</div><div class="kpi-v sm">${inv.faixaIni && inv.faixaFim ? `${esc(inv.faixaIni)} a ${esc(inv.faixaFim)}` : 'Não definida'}</div><div class="kpi-s">${totalInv ? fmtNum(totalInv) + ' plaquetas' : 'defina em Cadastros › Inventários'}</div></div>
    <div class="kpi"><div class="kpi-l">Entregues aos técnicos</div><div class="kpi-v">${fmtNum(entregues)}</div><div class="kpi-s">${fmtNum(info.length)} lotes${totalInv ? ` · ${fmtNum(Math.max(0, totalInv - entregues))} ainda com a coordenação` : ''}</div></div>
    <div class="kpi ok"><div class="kpi-l">Usadas</div><div class="kpi-v">${fmtNum(usadas)}</div><div class="kpi-s">${entregues ? Math.round((usadas / entregues) * 100) : 0}% do que foi entregue</div></div>
    <div class="kpi warn"><div class="kpi-l">Saldo nas mãos dos técnicos</div><div class="kpi-v">${fmtNum(Math.max(0, entregues - usadas))}</div><div class="kpi-s">${fmtNum(info.filter((f) => !f.prox).length)} lotes esgotados</div></div>
  </div>
  <div class="row-actions left"><button class="btn primary" id="ent" ${users.length ? '' : 'disabled'}>${icon('plus', 16)} Entregar lote de plaquetas</button></div>
  <div class="lotes-grid">${porTec.filter((t) => t.lotes.length).map(({ u, lotes }) => {
    const q = lotes.reduce((a, f) => a + f.qtd, 0), us = lotes.reduce((a, f) => a + f.usadas, 0);
    return `<div class="card lote-card"><div class="card-h"><h3>${icon('user', 16)} ${esc(u.nome)}</h3><span class="muted small">${fmtNum(us)} de ${fmtNum(q)} usadas</span></div>
      <div class="bar"><span style="width:${q ? Math.min(100, Math.round((us / q) * 100)) : 0}%"></span></div>
      <table class="tbl compact"><thead><tr><th>Lote</th><th>Usadas</th><th>Próxima livre</th><th></th></tr></thead><tbody>
      ${lotes.map((f) => `<tr data-id="${esc(f.id)}"><td class="mono">${esc(f.ini)} a ${esc(f.fim)}<br><span class="muted small">${fmtNum(f.qtd)} ${f.qtd === 1 ? "plaqueta" : "plaquetas"}${f.criadoEm ? ' · ' + fmtDate(f.criadoEm) : ''}</span></td>
        <td>${fmtNum(f.usadas)}</td><td>${f.prox ? `<b class="mono">${esc(f.prox)}</b>` : '<span class="badge warn">Esgotado</span>'}</td>
        <td class="acts"><button class="btn sm" data-a="rec" title="Devolver à coordenação as plaquetas que não foram usadas">Recolher sobra</button><button class="btn sm" data-a="tra">Transferir</button><button class="btn sm danger" data-a="del" title="Remover o lote">${icon('trash', 14)}</button></td></tr>`).join('')}
      </tbody></table></div>`;
  }).join('') || '<div class="empty">Nenhum lote entregue ainda. Use "Entregar lote de plaquetas" para dar a cada técnico a numeração que ele vai usar.</div>'}</div>
  ${porTec.some((t) => !t.lotes.length) ? `<p class="muted small">Sem lote: ${porTec.filter((t) => !t.lotes.length).map((t) => esc(t.u.nome)).join(', ')}.</p>` : ''}`;

  $('#trava').onchange = async (e) => {
    const on = e.target.checked;
    if (on && !info.length && !(await confirmBox('Travar plaquetas', 'Nenhum técnico tem lote ainda. Com a trava ligada, nenhum técnico consegue gravar até receber um lote. Ligar mesmo assim?', 'Ligar'))) { e.target.checked = false; return; }
    await app.db.set(P(''), { faixaBloqueio: on }); clearCache();
    $('.trava', v).classList.toggle('on', on);
    toast(on ? 'Plaquetas travadas: cada técnico só grava os próprios lotes.' : 'Trava desligada: o sistema só avisa.');
  };

  $('#ent').onclick = async () => {
    const ok = await modal('Entregar lote de plaquetas', `<form id="ef">
      <label>Técnico *<select name="uid">${users.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')}</select></label>
      <div class="g3"><label>Quantidade<input name="qtd" type="number" min="1" inputmode="numeric" value="100"></label>
        <label>Plaqueta inicial *<input name="ini" inputmode="numeric" value="${esc(proximoInicio())}"></label>
        <label>Plaqueta final *<input name="fim" inputmode="numeric"></label></div>
      <p class="muted small">O sistema sugere a próxima numeração ainda não entregue. Ajuste a quantidade ou digite o intervalo exato das etiquetas que você entregou.</p>
      <div class="err" id="e"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, { label: 'Entregar', cls: 'primary', onClick: async (w) => {
        const d = formData($('#ef', w));
        const msg = validar(d.ini, d.fim, null);
        if (msg) { $('#e', w).textContent = msg; return false; }
        const u = users.find((x) => x.id === d.uid);
        await app.db.add(P('faixas'), { uid: u.id, nome: u.nome, ini: d.ini, fim: d.fim, criadoEm: nowISO(), entreguePor: app.profile.nome });
        toast(`Lote ${d.ini} a ${d.fim} entregue para ${u.nome}.`); return true;
      } }],
      onOpen: (w) => {
        const calc = () => { const i = $('[name=ini]', w).value, q = Number($('[name=qtd]', w).value) || 0; if (/^\d+$/.test(i) && q > 0) $('[name=fim]', w).value = String(Number(i) + q - 1).padStart(i.length, '0'); };
        $('[name=qtd]', w).oninput = calc; $('[name=ini]', w).oninput = calc;
        $('[name=fim]', w).oninput = () => { const i = Number($('[name=ini]', w).value), f = Number($('[name=fim]', w).value); if (f >= i) $('[name=qtd]', w).value = f - i + 1; };
        calc();
      },
    });
    if (ok) plaquetas(v, app, alive);
  };

  function validar(ini, fim, ignorarId) {
    if (!/^\d+$/.test(ini) || !/^\d+$/.test(fim)) return 'Informe somente números.';
    if (ini.length !== fim.length) return 'As duas plaquetas precisam ter o mesmo número de dígitos (use zeros à esquerda).';
    if (Number(fim) < Number(ini)) return 'A plaqueta final deve ser maior ou igual à inicial.';
    if (inv.faixaIni && inv.faixaFim && (Number(ini) < Number(inv.faixaIni) || Number(fim) > Number(inv.faixaFim))) return `O lote precisa estar dentro da faixa do inventário (${inv.faixaIni} a ${inv.faixaFim}).`;
    const choque = fx.find((f) => f.id !== ignorarId && Number(ini) <= Number(f.fim) && Number(fim) >= Number(f.ini));
    if (choque) return `Esse intervalo já está no lote de ${choque.nome} (${choque.ini} a ${choque.fim}).`;
    return '';
  }

  $$('[data-a]', v).forEach((b) => (b.onclick = async () => {
    const f = info.find((x) => x.id === b.closest('tr').dataset.id);
    if (b.dataset.a === 'del') {
      if (!(await confirmBox('Remover lote', f.usadas ? `Este lote já tem ${f.usadas} plaqueta(s) usada(s). Remover o lote não apaga os ativos, mas as plaquetas deixam de estar vinculadas a ${f.nome}. Remover?` : `Remover o lote ${f.ini} a ${f.fim} de ${f.nome}? As plaquetas voltam para a coordenação.`, 'Remover', 'danger'))) return;
      await app.db.del(P(`faixas/${f.id}`));
    }
    if (b.dataset.a === 'rec') {
      if (!f.prox) return toast('Este lote não tem sobra: todas as plaquetas até o final foram usadas.', 'warn');
      if (f.prox === f.ini) {
        if (!(await confirmBox('Recolher lote', `Nenhuma plaqueta deste lote foi usada. Recolher o lote inteiro (${f.ini} a ${f.fim}) de ${f.nome}?`, 'Recolher'))) return;
        await app.db.del(P(`faixas/${f.id}`));
      } else {
        const ultima = nextPlaqueta(f.prox, -1);
        if (!(await confirmBox('Recolher sobra', `${f.nome} fica com ${f.ini} a ${ultima}. As plaquetas ${f.prox} a ${f.fim} voltam para a coordenação e podem ser entregues a outro técnico.`, 'Recolher'))) return;
        await app.db.set(P(`faixas/${f.id}`), { fim: ultima, recolhidoEm: nowISO(), recolhidoPor: app.profile.nome, fimOriginal: f.fimOriginal || f.fim });
      }
      toast('Sobra recolhida.');
    }
    if (b.dataset.a === 'tra') {
      const outros = users.filter((u) => u.id !== f.uid);
      if (!outros.length) return toast('Não há outro técnico para receber as plaquetas.', 'warn');
      const ini0 = f.prox || f.ini, fim0 = f.prox ? f.fim : f.ini;
      const ok = await modal('Transferir plaquetas', `<form id="tf"><p>Lote de <b>${esc(f.nome)}</b>: <span class="mono">${esc(f.ini)} a ${esc(f.fim)}</span> · ${fmtNum(f.usadas)} usada(s)${f.prox ? ` · próxima livre <span class="mono">${esc(f.prox)}</span>` : ''}.</p>
        <label>Passar para *<select name="uid">${outros.map((u) => `<option value="${esc(u.id)}">${esc(u.nome)}</option>`).join('')}</select></label>
        <div class="chips" id="atalhos">
          <button type="button" class="btn sm" data-r="uma">Uma plaqueta</button>
          ${f.prox ? `<button type="button" class="btn sm" data-r="sobra">Todas as não usadas (${esc(f.prox)} a ${esc(f.fim)})</button>` : ''}
          ${f.usadas ? '' : '<button type="button" class="btn sm" data-r="tudo">O lote inteiro</button>'}
        </div>
        <div class="g2"><label>Da plaqueta *<input name="ini" inputmode="numeric" class="mono" value="${esc(ini0)}"></label>
          <label>Até a plaqueta *<input name="fim" inputmode="numeric" class="mono" value="${esc(fim0)}"></label></div>
        <p class="muted small" id="tprev"></p><div class="err" id="te"></div></form>`, {
        actions: [{ label: 'Cancelar', value: null }, { label: 'Transferir', cls: 'primary', onClick: async (w) => {
          const e = $('#te', w), a = $('[name=ini]', w).value.trim(), z = $('[name=fim]', w).value.trim() || a;
          const u = outros.find((x) => x.id === $('[name=uid]', w).value);
          if (!/^\d+$/.test(a) || !/^\d+$/.test(z)) { e.textContent = 'Informe somente números.'; return false; }
          if (a.length !== f.ini.length || z.length !== f.ini.length) { e.textContent = `Use ${f.ini.length} dígitos, com zeros à esquerda (ex.: ${f.ini}).`; return false; }
          if (Number(z) < Number(a)) { e.textContent = 'A plaqueta final deve ser maior ou igual à inicial.'; return false; }
          if (Number(a) < Number(f.ini) || Number(z) > Number(f.fim)) { e.textContent = `As plaquetas precisam estar dentro do lote (${f.ini} a ${f.fim}).`; return false; }
          const usadas = await app.db.list(P('ativos'), { where: [['plaqueta', '>=', a], ['plaqueta', '<=', z]], orderBy: 'plaqueta', limit: 6 });
          if (usadas.length) { e.textContent = `Já foram usadas: ${usadas.slice(0, 5).map((x) => x.plaqueta).join(', ')}${usadas.length > 5 ? '…' : ''}. Escolha só plaquetas que ainda não foram coladas.`; return false; }
          const antes = Number(a) > Number(f.ini), depois = Number(z) < Number(f.fim);
          const ant = nextPlaqueta(a, -1), dep = nextPlaqueta(z, 1);
          if (!antes && !depois) await app.db.del(P(`faixas/${f.id}`));
          else if (antes) {
            await app.db.set(P(`faixas/${f.id}`), { fim: ant, fimOriginal: f.fimOriginal || f.fim });
            if (depois) await app.db.add(P('faixas'), { uid: f.uid, nome: f.nome, ini: dep, fim: f.fim, criadoEm: f.criadoEm || nowISO(), entreguePor: f.entreguePor || '', origem: 'restante após transferência' });
          } else await app.db.set(P(`faixas/${f.id}`), { ini: dep });
          await app.db.add(P('faixas'), { uid: u.id, nome: u.nome, ini: a, fim: z, criadoEm: nowISO(), entreguePor: app.profile.nome, origem: `transferido de ${f.nome}` });
          toast(a === z ? `Plaqueta ${a} transferida para ${u.nome}.` : `Plaquetas ${a} a ${z} transferidas para ${u.nome}.`); return true;
        } }],
        onOpen: (w) => {
          const ini = $('[name=ini]', w), fim = $('[name=fim]', w);
          const prev = () => {
            const a = ini.value.trim(), z = fim.value.trim();
            if (!/^\d+$/.test(a) || !/^\d+$/.test(z) || Number(z) < Number(a)) { $('#tprev', w).textContent = ''; return; }
            const q = Number(z) - Number(a) + 1, partes = [];
            if (Number(a) > Number(f.ini)) partes.push(`${f.ini} a ${nextPlaqueta(a, -1)}`);
            if (Number(z) < Number(f.fim)) partes.push(`${nextPlaqueta(z, 1)} a ${f.fim}`);
            const u = outros.find((x) => x.id === $('[name=uid]', w).value);
            $('#tprev', w).innerHTML = `${u ? esc(u.nome) : 'O técnico'} recebe <b>${q === 1 ? `a plaqueta ${esc(a)}` : `${fmtNum(q)} plaquetas (${esc(a)} a ${esc(z)})`}</b>. ${esc(f.nome)} ${partes.length ? `fica com ${partes.map(esc).join(' e ')}` : 'fica sem este lote'}.`;
          };
          ini.oninput = () => { if (/^\d+$/.test(ini.value) && (!fim.value || Number(fim.value) < Number(ini.value))) fim.value = ini.value; prev(); };
          fim.oninput = prev; $('[name=uid]', w).onchange = prev;
          $$('[data-r]', w).forEach((x) => (x.onclick = () => {
            const r = x.dataset.r;
            if (r === 'uma') { fim.value = ini.value; ini.focus(); ini.select(); }
            if (r === 'sobra') { ini.value = f.prox; fim.value = f.fim; }
            if (r === 'tudo') { ini.value = f.ini; fim.value = f.fim; }
            prev();
          }));
          prev();
        },
      });
      if (!ok) return;
    }
    plaquetas(v, app, alive);
  }));
}

// ---------------------------------------------------------------- Equipe
async function equipe(v, app, alive) {
  const P = (s) => app.invPath(s);
  const inv = await getInventario(app);
  const hoje = today(inv.fuso);
  const [users, locais, fx, stats] = await Promise.all([tecnicos(app), getLocais(app, null, true), getFaixas(app, true), app.db.list(P('stats'))]);
  const doDia = await Promise.all(users.map((u) => app.db.count(P('ativos'), { where: [['criadoPor', '==', u.id], ['dia', '==', hoje]] }).catch(() => 0)));
  if (!alive()) return;
  const escalados = inv.operadores?.length ? inv.operadores : null;
  const rows = users.map((u, i) => {
    const s = stats.find((x) => x.id === `u_${u.id}`) || {};
    const ar = locais.filter((l) => l.responsavelUid === u.id);
    const lotes = fx.filter((f) => f.uid === u.id);
    return { u, total: s.total || 0, hoje: doDia[i], areas: ar.length, abertas: ar.filter((l) => l.status !== 'fechado').length, lotes, escalado: !escalados || escalados.includes(u.id) };
  }).filter((r) => r.escalado || r.total).sort((a, b) => b.hoje - a.hoje || b.total - a.total);
  v.innerHTML = `<p class="muted">Quem está trabalhando neste inventário, o que cada um coletou e o que está sob a responsabilidade de cada um. ${escalados ? '' : 'Este inventário não tem operadores escalados, então todos os técnicos aparecem.'}</p>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Técnico</th><th>Hoje</th><th>Total no inventário</th><th>Áreas sob responsabilidade</th><th>Lotes de plaquetas</th><th></th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td><b>${esc(r.u.nome)}</b><br><span class="muted small">${r.u.perfil === 'gerente' ? 'Coordenação' : 'Técnico'}${r.escalado ? '' : ' · não escalado'}</span></td>
    <td><b>${fmtNum(r.hoje)}</b></td><td>${fmtNum(r.total)}</td>
    <td>${r.areas ? `${fmtNum(r.areas)} <span class="muted small">(${fmtNum(r.abertas)} pendentes)</span>` : '<span class="muted">—</span>'}</td>
    <td>${r.lotes.length ? r.lotes.map((f) => `<span class="faixa-tag">${esc(f.ini)}–${esc(f.fim)}</span>`).join(' ') : '<span class="badge warn">Sem lote</span>'}</td>
    <td class="acts"><a class="btn sm" href="#/gestao/areas">Áreas</a><a class="btn sm" href="#/gestao/plaquetas">Plaquetas</a></td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nenhum técnico neste inventário.</td></tr>'}
  </tbody></table></div>
  <p class="muted small">Para ver itens por hora e a jornada de cada técnico, abra Relatórios › Produtividade.</p>`;
}
