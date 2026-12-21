import { esc, fmtNum, pct, fmtDay, fmtMoney } from '../util.js';
import { getInventario } from '../services.js';

export async function pagePainel(view, app, _r, alive) {
  const db = app.db, P = (s) => app.invPath(s);
  const [vTot, vOk, vNao] = await Promise.all([
    db.sum(P('base'), 'valor'), db.sum(P('base'), 'valor', { where: [['encontrado', '==', true]] }), db.sum(P('base'), 'valor', { where: [['encontrado', '==', false]] }),
  ]);
  const [inv, total, L, I, D, base, sobraC, stats] = await Promise.all([
    getInventario(app, true),
    db.count(P('ativos')), db.count(P('ativos'), { where: [['status', '==', 'L']] }),
    db.count(P('ativos'), { where: [['status', '==', 'I']] }), db.count(P('ativos'), { where: [['status', '==', 'D']] }),
    db.count(P('base')), db.count(P('base'), { where: [['encontrado', '==', false]] }),
    db.list(P('stats')),
  ]);
  if (!alive()) return;
  const users = stats.filter((s) => s.tipo === 'usuario' && s.total > 0).sort((a, b) => b.total - a.total);
  const dias = stats.filter((s) => s.tipo === 'dia' && s.total > 0).sort((a, b) => a.dia.localeCompare(b.dia)).slice(-21);
  const esperado = Number(inv.esperado) || base || 0;
  const maxU = Math.max(1, ...users.map((u) => u.total));
  const maxD = Math.max(1, ...dias.map((d) => d.total));
  const donut = (v, t, color) => {
    const p = t ? v / t : 0, r = 42, c = 2 * Math.PI * r;
    return `<svg viewBox="0 0 100 100" class="donut"><circle cx="50" cy="50" r="${r}" class="d-bg"/><circle cx="50" cy="50" r="${r}" stroke="${color}" stroke-dasharray="${(p * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="50" class="d-v">${fmtNum(v)}</text><text x="50" y="64" class="d-p">${pct(v, t)}%</text></svg>`;
  };

  const hojeN = dias.find((d) => d.dia === new Date().toLocaleDateString('sv-SE', { timeZone: inv.fuso || 'America/Sao_Paulo' }))?.total || 0;
  view.innerHTML = `
  <div class="hero"><div><h2>${esc(app.ctx.inventarioNome)}</h2><p>${esc(app.ctx.clienteNome)}${inv.unidade ? ' · ' + esc(inv.unidade) : ''} · ${{ planejamento: 'Em planejamento', finalizado: 'Finalizado' }[inv.status] || 'Em andamento'}</p></div>
    <div class="hero-n"><b>${fmtNum(hojeN)}</b><span>ativos coletados hoje</span></div></div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Ativos coletados</div><div class="kpi-v">${fmtNum(total)}</div></div>
    <div class="kpi"><div class="kpi-l">Itens na base do cliente</div><div class="kpi-v">${fmtNum(base)}</div></div>
    <div class="kpi ok"><div class="kpi-l">Conciliados</div><div class="kpi-v">${fmtNum(L)}</div></div>
    <div class="kpi"><div class="kpi-l">Taxa de conciliação</div><div class="kpi-v">${pct(L, base)}%</div><div class="kpi-s">conciliados ÷ base do cliente</div></div>
  </div>
  ${vTot ? `<div class="kpis k3">
    <div class="kpi"><div class="kpi-l">Valor contábil da base</div><div class="kpi-v sm">${fmtMoney(vTot)}</div></div>
    <div class="kpi ok"><div class="kpi-l">Valor conciliado</div><div class="kpi-v sm">${fmtMoney(vOk)}</div><div class="kpi-s">${pct(vOk, vTot)}% do valor da base</div></div>
    <div class="kpi bad"><div class="kpi-l">Valor não localizado</div><div class="kpi-v sm">${fmtMoney(vNao)}</div><div class="kpi-s">${pct(vNao, vTot)}% do valor da base</div></div>
  </div>` : ''}
  <div class="grid3">
    <div class="card"><h3>Conciliados</h3><p class="muted">Ativos físicos vinculados ao registro contábil</p>${donut(L, total, '#16a34a')}</div>
    <div class="card"><h3>Sobra física</h3><p class="muted">Ativos encontrados sem registro contábil${D ? ` (inclui ${fmtNum(D)} em dúvida)` : ''}</p>${donut(I + D, total, '#d97706')}</div>
    <div class="card"><h3>Sobra contábil</h3><p class="muted">Registros contábeis sem ativo encontrado</p>${donut(sobraC, base, '#dc2626')}</div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Progresso do inventário</h3>
      ${esperado ? `<p class="muted">${fmtNum(total)} de ${fmtNum(esperado)} ativos esperados${inv.esperado ? '' : ' (base do cliente)'}</p>
        <div class="progress"><div style="width:${Math.min(100, pct(total, esperado))}%"></div></div><div class="progress-l">${pct(total, esperado)}%</div>`
      : '<p class="muted">Informe a quantidade esperada no cadastro do inventário ou importe a base do cliente.</p>'}
      <h3 class="mt">Produtividade por técnico</h3>
      ${users.length ? `<div class="hbars">${users.map((u) => `<div class="hb"><span class="hb-l">${esc(u.nome)}</span><span class="hb-b"><i style="width:${(u.total / maxU) * 100}%"></i></span><span class="hb-v">${fmtNum(u.total)}</span></div>`).join('')}</div>` : '<p class="muted">Nenhuma coleta registrada ainda.</p>'}
    </div>
    <div class="card"><h3>Ativos por dia</h3>
      ${dias.length ? `<div class="vbars">${dias.map((d) => `<div class="vb" title="${fmtDay(d.dia)}: ${d.total}"><span class="vb-v">${d.total}</span><i style="height:${(d.total / maxD) * 100}%"></i><span class="vb-l">${fmtDay(d.dia).slice(0, 5)}</span></div>`).join('')}</div>` : '<p class="muted">Nenhuma atividade registrada ainda.</p>'}
    </div>
  </div>`;
}
