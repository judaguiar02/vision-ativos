import { $, $$, esc, fmtNum, fmtDay, today, toast } from '../util.js';
import { clearCache } from '../services.js';
import { icon } from '../icons.js';

export const ST_INV = { planejamento: 'Planejamento', andamento: 'Em andamento', finalizado: 'Finalizado' };
export const stInv = (i) => (i.status === 'encerrado' ? 'finalizado' : i.status === 'aberto' || !i.status ? 'andamento' : i.status);
export const stBadge = (s) => `<span class="badge ${s === 'finalizado' ? 'muted' : s === 'planejamento' ? 'info' : 'st-L'}">${ST_INV[s]}</span>`;

export async function pageVisao(view, app, _r, alive) {
  const cli = app.profile.perfil === 'cliente';
  const w = cli ? { where: [['clienteId', '==', app.profile.clienteId || '-']] } : {};
  const [clientes, projetos, invs] = await Promise.all([
    cli ? app.db.get(`clientes/${app.profile.clienteId}`).then((c) => (c ? [c] : [])) : app.db.list('clientes'),
    app.db.list('projetos', w), app.db.list('inventarios', w),
  ]);
  if (!alive()) return;
  const cmap = new Map(clientes.map((c) => [c.id, c])), pmap = new Map(projetos.map((p) => [p.id, p]));
  const n = (s) => invs.filter((i) => stInv(i) === s).length;
  const st = { q: '', status: '', grupo: true };
  const hoje = today();
  view.innerHTML = `
  <div class="hero"><div><h2>Olá, ${esc((app.profile.nome || '').split(' ')[0])}</h2><p>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} · visão de todos os inventários${cli ? ' do seu cliente' : ''}</p></div>
    <div class="hero-n"><b id="hTot">—</b><span>ativos coletados no total</span></div></div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Inventários</div><div class="kpi-v">${invs.length}</div></div>
    <div class="kpi warn"><div class="kpi-l">Em andamento</div><div class="kpi-v">${n('andamento')}</div></div>
    <div class="kpi"><div class="kpi-l">Em planejamento</div><div class="kpi-v">${n('planejamento')}</div></div>
    <div class="kpi ok"><div class="kpi-l">Finalizados</div><div class="kpi-v">${n('finalizado')}</div></div>
  </div>
  <div class="filters"><input id="q" placeholder="Buscar inventário, cliente ou unidade"><select id="fs"><option value="">Todas as situações</option>${Object.entries(ST_INV).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" id="fg" checked> Agrupar por grupo de cliente</label></div>
  <div id="lst"></div>`;
  const counts = new Map();
  let total = 0;
  async function contar(i) {
    if (counts.has(i.id)) return counts.get(i.id);
    const P = (s) => `inventarios/${i.id}/${s}`;
    const pr = Promise.all([
      app.db.count(P('ativos')), app.db.count(P('ativos'), { where: [['dia', '==', hoje]] }),
      app.db.count(P('ativos'), { where: [['status', '==', 'I']] }), app.db.count(P('ativos'), { where: [['status', '==', 'L']] }),
    ]).then(([t, h, nv, l]) => { total += t; const el = $('#hTot'); if (el) el.textContent = fmtNum(total); return { t, h, nv, l }; }).catch(() => null);
    counts.set(i.id, pr);
    return pr;
  }
  function render() {
    const q = st.q.toLowerCase();
    const rows = invs.filter((i) => (!st.status || stInv(i) === st.status) && (!q || `${i.nome} ${cmap.get(i.clienteId)?.nome || ''} ${i.unidade || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    const grupos = new Map();
    for (const i of rows) { const c = cmap.get(i.clienteId); const g = st.grupo ? (c?.grupo || c?.nome || 'Sem cliente') : 'Todos'; grupos.set(g, [...(grupos.get(g) || []), i]); }
    $('#lst').innerHTML = [...grupos].sort((a, b) => a[0].localeCompare(b[0])).map(([g, is]) => `
      ${st.grupo ? `<h4>${icon('building', 14)} ${esc(g)} <span class="muted">· ${is.length} inventário(s)</span></h4>` : ''}
      <div class="table-wrap" style="margin-bottom:10px"><table class="tbl"><thead><tr><th>Inventário</th><th class="hide-m">Cliente / unidade</th><th>Situação</th><th class="hide-m">Período</th><th>Hoje</th><th class="hide-m">Novos</th><th class="hide-m">Conciliados</th><th>Total</th><th></th></tr></thead><tbody>
      ${is.map((i) => `<tr data-i="${i.id}"><td><b>${esc(i.nome)}</b><br><span class="muted small">${esc(pmap.get(i.projetoId)?.nome || '')}</span></td>
        <td class="hide-m">${esc(cmap.get(i.clienteId)?.nome || '')}${i.unidade ? `<br><span class="muted small">${esc(i.unidade)}</span>` : ''}</td>
        <td>${stBadge(stInv(i))}</td><td class="hide-m">${fmtDay(i.inicio)} → ${fmtDay(i.fim)}</td>
        <td data-c="h">…</td><td class="hide-m" data-c="nv">…</td><td class="hide-m" data-c="l">…</td><td data-c="t"><b>…</b></td>
        <td class="acts"><button class="btn sm" data-open="${i.id}">Abrir ${icon('chev', 14)}</button></td></tr>`).join('')}</tbody></table></div>`).join('') || '<div class="empty">Nenhum inventário encontrado.</div>';
    $$('tr[data-i]', view).forEach(async (tr) => {
      const c = await contar(invs.find((x) => x.id === tr.dataset.i));
      if (!c) return;
      tr.querySelector('[data-c=h]').textContent = fmtNum(c.h); tr.querySelector('[data-c=nv]').textContent = fmtNum(c.nv);
      tr.querySelector('[data-c=l]').textContent = fmtNum(c.l); tr.querySelector('[data-c=t]').innerHTML = `<b>${fmtNum(c.t)}</b>`;
    });
    $$('[data-open]', view).forEach((b) => (b.onclick = () => {
      const i = invs.find((x) => x.id === b.dataset.open);
      const c = cmap.get(i.clienteId), p = pmap.get(i.projetoId);
      clearCache();
      app.setCtx({ clienteId: i.clienteId, clienteNome: c?.nome || '', projetoId: i.projetoId, projetoNome: p?.nome || '', inventarioId: i.id, inventarioNome: i.nome });
      toast(`Inventário ${i.nome} selecionado.`);
      app.go('painel');
    }));
  }
  let t;
  $('#q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value.trim(); render(); }, 250); };
  $('#fs').onchange = (e) => { st.status = e.target.value; render(); };
  $('#fg').onchange = (e) => { st.grupo = e.target.checked; render(); };
  render();
  invs.forEach(contar);
}
