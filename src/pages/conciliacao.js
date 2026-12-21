import { $, $$, esc, toast, modal, confirmBox, fmtMoney, fmtNum, fmtDate, docId, pct, STATUS, errorHtml, download } from '../util.js';
import { conciliar, desconciliar, listAll } from '../services.js';
import { NIVEIS, rodarMotor, carregarPendentes, gravarLote, desfazerLote, classeAderencia } from '../motor.js';
import { novoPdf } from '../pdf.js';
import { showAtivo } from './ativos.js';
import { lancarAtivo } from '../components/ativoForm.js';
import { icon } from '../icons.js';

const PAGE = 50;
const TABS = [['motor', 'Conciliação automática', 'conciliacao'], ['pend', 'Pendências', 'alert'], ['lotes', 'Lotes', 'layers'], ['aderencia', 'Aderência', 'gauge'], ['export', 'Exportações', 'download']];

export async function pageConciliacao(view, app, rest, alive) {
  const tab = rest[0] || 'motor';
  view.innerHTML = `<div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/conciliacao/${k}">${icon(i, 15)}${l}</a>`).join('')}</div><div id="cv"></div>`;
  const v = $('#cv');
  const fn = { motor, pend: pendencias, lotes, aderencia, export: exportar }[tab] || motor;
  return fn(v, app, alive);
}

// ---------- Indicadores comuns ----------
async function indicadores(app) {
  const db = app.db, P = (s) => app.invPath(s);
  const [base, ok, fis, fisOk, vTot, vOk, rTot, rOk] = await Promise.all([
    db.count(P('base')), db.count(P('base'), { where: [['encontrado', '==', true]] }),
    db.count(P('ativos')), db.count(P('ativos'), { where: [['status', '==', 'L']] }),
    db.sum(P('base'), 'valor'), db.sum(P('base'), 'valor', { where: [['encontrado', '==', true]] }),
    db.sum(P('base'), 'valorResidual'), db.sum(P('base'), 'valorResidual', { where: [['encontrado', '==', true]] }),
  ]);
  return { base, ok, fis, fisOk, vTot, vOk, rTot, rOk, pQtd: pct(ok, base), pVal: pct(vOk, vTot), pRes: pct(rOk, rTot), pFis: pct(fisOk, fis) };
}

// ---------- Motor ----------
async function motor(v, app, alive) {
  const ind = await indicadores(app);
  if (!alive()) return;
  let ultimo = null;
  v.innerHTML = `
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Itens contábeis</div><div class="kpi-v">${fmtNum(ind.base)}</div><div class="kpi-s">${fmtNum(ind.ok)} conciliados</div></div>
    <div class="kpi"><div class="kpi-l">Itens físicos</div><div class="kpi-v">${fmtNum(ind.fis)}</div><div class="kpi-s">${fmtNum(ind.fisOk)} conciliados</div></div>
    <div class="kpi ok"><div class="kpi-l">Conciliação (quantidade)</div><div class="kpi-v">${ind.pQtd}%</div><div class="kpi-s">sobre a base contábil</div></div>
    <div class="kpi warn"><div class="kpi-l">Pendentes</div><div class="kpi-v">${fmtNum(ind.base - ind.ok)}</div><div class="kpi-s">contábeis · ${fmtNum(ind.fis - ind.fisOk)} físicos</div></div>
  </div>
  ${ind.base ? '' : '<div class="note warn">Importe a base do cliente (tela Importação) antes de rodar a conciliação.</div>'}
  <div class="grid2">
    <div class="card"><div class="card-h"><h3>Níveis de comparação</h3></div>
      <p class="muted small">O motor compara em ordem. N1 a N3 podem confirmar sozinhos; N4 a N8 viram <b>sugestões</b> para você revisar. Só entram pares sem ambiguidade (um contábil para um físico).</p>
      ${NIVEIS.map((n) => `<div class="nivel"><span class="nivel-n ${n.forte ? '' : 'sug'}">${n.n}</span><div><b>${n.nome}</b><div class="muted small">${n.desc}</div></div><input type="checkbox" class="nv" value="${n.n}" checked aria-label="${n.nome}"></div>`).join('')}
    </div>
    <div class="card"><div class="card-h"><h3>Opções</h3></div>
      <label>Semelhança mínima no N8<select id="lim"><option value="50">50%</option><option value="60">60%</option><option value="70" selected>70%</option><option value="80">80%</option><option value="90">90%</option><option value="100">100%</option></select></label>
      <label class="chk"><input type="checkbox" id="auto" checked> Confirmar automaticamente N1 a N3 (o resto vira sugestão)</label>
      <label class="chk"><input type="checkbox" id="ant" checked> Usar o nº antigo do físico no N1</label>
      <label class="chk"><input type="checkbox" id="pla"> Comparar também a plaqueta nova com o patrimônio (quando o cliente reaproveita a numeração)</label>
      <div class="row-actions left"><button class="btn primary big" id="run" ${ind.base ? '' : 'disabled'}>${icon('refresh', 16)} Rodar conciliação</button></div>
      <div id="res"></div>
    </div>
  </div>
  <div id="sug"></div>`;

  $('#run').onclick = async () => {
    const b = $('#run'); b.disabled = true; b.innerHTML = 'Comparando…';
    try {
      const { base, fis } = await carregarPendentes(app);
      const opts = { niveis: $$('.nv', v).filter((x) => x.checked).map((x) => x.value), limiar: Number($('#lim').value), usarAnterior: $('#ant').checked, usarPlaqueta: $('#pla').checked };
      const { pares } = rodarMotor(base, fis, opts);
      const autoOn = $('#auto').checked;
      const autos = autoOn ? pares.filter((p) => p.forte) : [];
      const sugs = pares.filter((p) => !autos.includes(p));
      ultimo = { autos, sugs };
      const porNivel = (arr) => NIVEIS.map((n) => [n.n, arr.filter((p) => p.nivel === n.n).length]).filter(([, c]) => c);
      $('#res').innerHTML = `<div class="note ${pares.length ? 'ok' : ''}">Comparados ${fmtNum(base.length)} contábeis × ${fmtNum(fis.length)} físicos pendentes.<br>
        <b>${fmtNum(autos.length)}</b> pares para confirmar automaticamente ${porNivel(autos).map(([n, c]) => `<span class="badge nv">${n}: ${c}</span>`).join(' ')}<br>
        <b>${fmtNum(sugs.length)}</b> sugestões para revisar ${porNivel(sugs).map(([n, c]) => `<span class="badge nv">${n}: ${c}</span>`).join(' ')}</div>
        ${autos.length ? `<button class="btn primary" id="okAuto">${icon('check', 16)} Confirmar ${fmtNum(autos.length)} pares automáticos</button>` : ''}`;
      if ($('#okAuto')) $('#okAuto').onclick = async () => {
        await gravarLote(app, autos, 'auto'); toast(`${autos.length} ativos conciliados em lote.`);
        ultimo.autos = []; $('#okAuto').remove();
      };
      renderSug();
    } catch (e) { console.error(e); $('#res').innerHTML = `<div class="note err">${errorHtml(e, true)}</div>`; }
    b.disabled = false; b.innerHTML = `${icon('refresh', 16)} Rodar conciliação`;
  };

  function renderSug() {
    const s = ultimo?.sugs || [];
    $('#sug').innerHTML = s.length ? `<div class="card mt"><div class="card-h"><h3>Sugestões para revisar (${fmtNum(s.length)})</h3>
      <div class="row-actions"><button class="btn sm" id="all">Marcar todas</button><button class="btn sm" id="none">Desmarcar</button><button class="btn primary" id="apr">${icon('check', 15)} Aprovar marcadas</button></div></div>
      <div class="table-wrap"><table class="tbl"><thead><tr><th></th><th>Nível</th><th>Contábil (patrimônio · descrição)</th><th>Físico (plaqueta · descrição)</th><th>Semelhança</th></tr></thead><tbody>
      ${s.slice(0, 500).map((p, i) => `<tr><td><input type="checkbox" class="sg" data-i="${i}" ${p.score >= 85 ? 'checked' : ''}></td><td><span class="badge nv">${p.nivel}</span></td>
        <td><b>${esc(p.b.numAntigo)}</b><br><span class="small">${esc(p.b.descricao)}</span>${p.b.marca || p.b.modelo ? `<br><span class="muted small">${esc([p.b.marca, p.b.modelo].filter(Boolean).join(' · '))}</span>` : ''}</td>
        <td><b>${esc(p.f.plaqueta)}</b><br><span class="small">${esc(p.f.nome)}${p.f.detalhe ? ' — ' + esc(p.f.detalhe) : ''}</span>${p.f.marca || p.f.modelo ? `<br><span class="muted small">${esc([p.f.marca, p.f.modelo].filter(Boolean).join(' · '))}</span>` : ''}</td>
        <td>${p.score}%</td></tr>`).join('')}</tbody></table></div>
      ${s.length > 500 ? '<p class="muted small">Mostrando as 500 primeiras. Aprove estas e rode de novo para ver as demais.</p>' : ''}</div>` : '';
    if (!s.length) return;
    $('#all').onclick = () => $$('.sg', v).forEach((c) => (c.checked = true));
    $('#none').onclick = () => $$('.sg', v).forEach((c) => (c.checked = false));
    $('#apr').onclick = async () => {
      const sel = $$('.sg', v).filter((c) => c.checked).map((c) => s[+c.dataset.i]);
      if (!sel.length) return toast('Marque ao menos uma sugestão.', 'warn');
      await gravarLote(app, sel, 'sugestao');
      toast(`${sel.length} sugestões aprovadas e conciliadas.`);
      ultimo.sugs = s.filter((p) => !sel.includes(p)); renderSug();
    };
  }
}

// ---------- Pendências (lista e conciliação manual) ----------
async function pendencias(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [L, SF, SC] = await Promise.all([
    app.db.count(P('ativos'), { where: [['status', '==', 'L']] }),
    app.db.count(P('ativos'), { where: [['status', 'in', ['I', 'D']]] }),
    app.db.count(P('base'), { where: [['encontrado', '==', false]] }),
  ]);
  if (!alive()) return;
  const st = { tab: 'sf', cursors: [null], page: 0, rows: [] };
  v.innerHTML = `
  <div class="tabs">
    <button class="tab" data-t="ok">Conciliados <span class="cnt">${fmtNum(L)}</span></button>
    <button class="tab" data-t="sf">Sobra física <span class="cnt">${fmtNum(SF)}</span></button>
    <button class="tab" data-t="sc">Sobra contábil <span class="cnt">${fmtNum(SC)}</span></button>
  </div>
  <p id="desc" class="muted small"></p>
  <div class="filters"><input id="un" placeholder="Desconciliar por plaqueta: digite a plaqueta e tecle Enter" style="text-transform:uppercase"></div>
  <div class="table-wrap"><table class="tbl"><thead id="th"></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><button class="btn sm" id="prev">‹ Anterior</button><span id="pinfo"></span><button class="btn sm" id="next">Próxima ›</button></div>`;
  const DESC = { ok: 'Ativos físicos vinculados a um registro da base do cliente.', sf: 'Encontrados em campo sem registro contábil (incluídos e em dúvida). Use "Conciliar" quando identificar o registro.', sc: 'Registros contábeis ainda não encontrados em campo.' };

  async function load() {
    try {
      $$('.tab[data-t]', v).forEach((t) => t.classList.toggle('on', t.dataset.t === st.tab));
      $('#desc').textContent = DESC[st.tab];
      const after = st.cursors[st.page];
      let rows;
      if (st.tab === 'sc') {
        $('#th').innerHTML = '<tr><th>Nº patrimônio</th><th>Descrição</th><th class="hide-m">Centro / local (cliente)</th><th class="hide-m">Valor</th><th></th></tr>';
        rows = await app.db.list(P('base'), { where: [['encontrado', '==', false]], orderBy: 'numAntigo', after, limit: PAGE });
        $('#tb').innerHTML = rows.map((b) => `<tr><td><b>${esc(b.numAntigo)}</b></td><td>${esc(b.descricao)}</td><td class="hide-m">${esc(b.centro || '')} ${b.local ? '/ ' + esc(b.local) : ''}</td><td class="hide-m">${fmtMoney(b.valor)}</td><td class="acts"><button class="btn sm primary" data-lb="${esc(b.numAntigo)}">${icon('plus', 14)} Lançar</button></td></tr>`).join('');
        $$('[data-lb]', v).forEach((x) => (x.onclick = async () => { if (await lancarBase(app, rows.find((r) => r.numAntigo === x.dataset.lb))) pendencias(v, app, alive); }));
      } else {
        $('#th').innerHTML = `<tr><th>Plaqueta</th><th>Descrição</th><th class="hide-m">Local</th><th>${st.tab === 'ok' ? 'Registro contábil' : 'Status'}</th><th></th></tr>`;
        const where = st.tab === 'ok' ? [['status', '==', 'L']] : [['status', 'in', ['I', 'D']]];
        rows = await app.db.list(P('ativos'), { where, orderBy: 'plaqueta', after, limit: PAGE });
        $('#tb').innerHTML = rows.map((a) => `<tr data-p="${esc(a.plaqueta)}"><td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}</td><td class="hide-m">${esc(a.centroNome || '')} / ${esc(a.localNome || '')}</td>
          <td>${st.tab === 'ok' ? `${esc(a.baseId)} <span class="badge nv">${esc(a.nivel || (a.conciliadoManual ? 'MANUAL' : 'N1'))}</span>` : `<span class="badge st-${a.status}">${STATUS[a.status]}</span>`}</td>
          <td class="acts"><button class="btn sm" data-a="ver">Ver</button>${st.tab === 'ok' ? '<button class="btn sm" data-a="undo">Desfazer</button>' : '<button class="btn sm primary" data-a="link">Conciliar</button>'}</td></tr>`).join('');
      }
      if (!alive()) return;
      if (!rows.length) $('#tb').innerHTML = '<tr><td colspan="5" class="empty">Nada por aqui.</td></tr>';
      st.rows = rows;
      $('#prev').disabled = st.page === 0; $('#next').disabled = rows.length < PAGE; $('#pinfo').textContent = `Página ${st.page + 1}`;
      $$('[data-a]', v).forEach((b) => (b.onclick = () => act(b.dataset.a, rows.find((r) => r.plaqueta === b.closest('tr').dataset.p))));
    } catch (e) { console.error(e); $('#tb').innerHTML = `<tr><td colspan="5" class="empty">${errorHtml(e, true)}</td></tr>`; }
  }
  async function act(a, row) {
    if (a === 'ver') return showAtivo(app, row);
    if (a === 'undo') {
      if (!(await confirmBox('Desfazer conciliação', `Desvincular a plaqueta ${row.plaqueta} do registro ${row.baseId}?`, 'Desfazer'))) return;
      await desconciliar(app, row); toast('Conciliação desfeita.'); return pendencias(v, app, alive);
    }
    if (a === 'link') {
      const ok = await modal(`Conciliar plaqueta ${row.plaqueta}`, `<p><b>${esc(row.nome)}</b> — ${esc(row.detalhe || '')}</p>
        <label>Nº de patrimônio da base do cliente<div class="inrow"><input id="nb" style="text-transform:uppercase"><button class="btn" id="bb" type="button">Buscar</button></div></label><div id="bi"></div>`, {
        actions: [{ label: 'Cancelar', value: null }, { label: 'Conciliar', cls: 'primary', onClick: async (w) => {
          const id = docId($('#nb', w).value);
          if (!id) { $('#bi', w).innerHTML = '<div class="note err">Informe o nº de patrimônio.</div>'; return false; }
          try { await conciliar(app, row, id); toast('Ativo conciliado.'); return true; }
          catch (e) { $('#bi', w).innerHTML = `<div class="note err">${esc(e.message)}</div>`; return false; }
        } }],
        onOpen: (w) => ($('#bb', w).onclick = async () => {
          const b = await app.db.get(P(`base/${docId($('#nb', w).value)}`));
          $('#bi', w).innerHTML = b ? `<div class="note ${b.encontrado ? 'err' : 'ok'}">${esc(b.descricao)} ${b.centro ? '— ' + esc(b.centro) : ''} ${fmtMoney(b.valor)}${b.encontrado ? `<br>Já conciliado com a plaqueta ${esc(b.ativoId)}.` : ''}</div>` : '<div class="note err">Não encontrado na base do cliente.</div>';
        }),
      });
      if (ok) pendencias(v, app, alive);
    }
  }
  $('#un').onkeydown = async (e) => {
    if (e.key !== 'Enter') return;
    const id = docId(e.target.value); if (!id) return;
    const a = await app.db.get(P(`ativos/${id}`));
    if (!a || a.status !== 'L') return toast('Plaqueta não encontrada entre os conciliados.', 'warn');
    if (!(await confirmBox('Desconciliar', `Retirar a plaqueta ${id} da conciliação com o registro ${a.baseId}?`, 'Desconciliar'))) return;
    await desconciliar(app, a); toast('Plaqueta desconciliada.'); pendencias(v, app, alive);
  };
  $$('.tab[data-t]', v).forEach((t) => (t.onclick = () => { st.tab = t.dataset.t; st.cursors = [null]; st.page = 0; load(); }));
  $('#next').onclick = () => { const f = st.tab === 'sc' ? 'numAntigo' : 'plaqueta'; st.cursors[st.page + 1] = st.rows[st.rows.length - 1][f]; st.page++; load(); };
  $('#prev').onclick = () => { st.page = Math.max(0, st.page - 1); load(); };
  load();
}

// ---------- Lotes ----------
async function lotes(v, app, alive) {
  const rows = (await app.db.list(app.invPath('lotes'))).sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  if (!alive()) return;
  const MODO = { auto: 'Automático', sugestao: 'Sugestão aprovada', manual: 'Manual' };
  v.innerHTML = `<p class="muted">Cada execução confirmada vira um lote. Desfazer um lote devolve os pares para as pendências (só os que ainda estão nele).</p>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Níveis</th><th>Modo</th><th>Pares</th><th class="hide-m">Por</th><th>Situação</th><th></th></tr></thead><tbody>
  ${rows.map((l) => `<tr><td>${fmtDate(l.criadoEm)}</td><td>${(l.niveis || []).map((n) => `<span class="badge nv">${n}</span>`).join(' ')}</td><td>${MODO[l.modo] || l.modo}</td><td>${fmtNum(l.qtd)}</td><td class="hide-m">${esc(l.por)}</td>
    <td>${l.desfeito ? `<span class="badge muted">Desfeito ${fmtDate(l.desfeitoEm)}</span>` : '<span class="badge st-L">Ativo</span>'}</td>
    <td class="acts">${l.desfeito ? '' : `<button class="btn sm danger" data-u="${l.id}">${icon('undo', 14)} Desfazer</button>`}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nenhum lote ainda. Rode a conciliação automática.</td></tr>'}</tbody></table></div>`;
  $$('[data-u]', v).forEach((b) => (b.onclick = async () => {
    const l = rows.find((x) => x.id === b.dataset.u);
    if (!(await confirmBox('Desfazer lote', `Desfazer o lote com ${l.qtd} pares? Eles voltam para as pendências.`, 'Desfazer', 'danger'))) return;
    const n = await desfazerLote(app, l); toast(`${n} pares liberados.`); lotes(v, app, alive);
  }));
}

// ---------- Aderência ----------
async function aderencia(v, app, alive) {
  const ind = await indicadores(app);
  const niveis = await Promise.all([...NIVEIS.map((n) => n.n), 'MANUAL'].map(async (n) => [n, await app.db.count(app.invPath('ativos'), { where: [['nivel', '==', n]] })]));
  if (!alive()) return;
  const [cl, cor] = classeAderencia(ind.pQtd);
  const bar = (l, p, sub) => `<div class="hb"><span class="hb-l">${l}</span><span class="hb-b"><i style="width:${Math.min(100, p)}%"></i></span><span class="hb-v">${p}%</span></div>${sub ? `<div class="muted small" style="margin:-4px 0 6px 148px">${sub}</div>` : ''}`;
  v.innerHTML = `
  <div class="grid2">
    <div class="card"><h3>Aderência da base física × contábil</h3>
      <div class="gauge mt"><div class="gauge-n" style="color:${cor}">${ind.pQtd}%</div><div><div class="gauge-t" style="color:${cor}">${cl}</div><div class="muted small">${fmtNum(ind.ok)} de ${fmtNum(ind.base)} itens contábeis conciliados</div></div></div>
      <div class="scale"><i style="background:#D93636"></i><i style="background:#E08A00"></i><i style="background:#1F6FB2"></i><i style="background:#12A150"></i></div>
      <div class="scale-l"><span>0–40% Baixa</span><span>40–60% Mediana</span><span>60–85% Boa</span><span>85–100% Excelente</span></div>
    </div>
    <div class="card"><h3>Indicadores</h3><div class="hbars">
      ${bar('Por quantidade', ind.pQtd)}
      ${bar('Por valor de aquisição', ind.pVal, ind.vTot ? `${fmtMoney(ind.vOk)} de ${fmtMoney(ind.vTot)}` : 'sem valores na base')}
      ${bar('Por valor residual', ind.pRes, ind.rTot ? `${fmtMoney(ind.rOk)} de ${fmtMoney(ind.rTot)}` : 'sem valor residual na base')}
      ${bar('Físico conciliado', ind.pFis, `${fmtNum(ind.fisOk)} de ${fmtNum(ind.fis)} ativos coletados`)}
    </div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Conciliações por nível</h3><div class="table-wrap" style="box-shadow:none"><table class="tbl"><thead><tr><th>Nível</th><th>Critério</th><th>Ativos</th></tr></thead><tbody>
      ${niveis.filter(([, c]) => c).map(([n, c]) => `<tr><td><span class="badge nv">${n}</span></td><td>${n === 'MANUAL' ? 'Conciliação manual' : NIVEIS.find((x) => x.n === n).nome}</td><td>${fmtNum(c)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Sem conciliações.</td></tr>'}</tbody></table></div></div>
    <div class="card"><h3>Resumo financeiro (base contábil)</h3><div class="table-wrap" style="box-shadow:none"><table class="tbl"><thead><tr><th></th><th>Qtd.</th><th>Valor aquisição</th><th>Valor residual</th></tr></thead><tbody>
      <tr><td>Conciliado</td><td>${fmtNum(ind.ok)}</td><td>${fmtMoney(ind.vOk)}</td><td>${fmtMoney(ind.rOk)}</td></tr>
      <tr><td>Pendente / sobra</td><td>${fmtNum(ind.base - ind.ok)}</td><td>${fmtMoney(ind.vTot - ind.vOk)}</td><td>${fmtMoney(ind.rTot - ind.rOk)}</td></tr></tbody>
      <tfoot><tr><td>Total</td><td>${fmtNum(ind.base)}</td><td>${fmtMoney(ind.vTot)}</td><td>${fmtMoney(ind.rTot)}</td></tr></tfoot></table></div></div>
  </div>`;
}

// ---------- Exportações ----------
async function exportar(v, app) {
  const ITENS = [
    ['x-base', 'Base conciliada completa', 'Excel', 'Todos os itens contábeis e físicos com o par encontrado'],
    ['x-pend', 'Pendências e sobras', 'Excel', 'Sobra contábil e sobra física em abas'],
    ['x-log', 'Log de conciliação', 'Excel', 'Lotes, níveis, modo e responsável'],
    ['p-exec', 'Resumo executivo', 'PDF', 'Uma página com aderência, valores e números principais'],
    ['p-full', 'Relatório completo para o cliente', 'PDF', 'Resumo, níveis, pendências e sobras'],
  ];
  v.innerHTML = `<div class="reports">${ITENS.map(([id, t, f, d]) => `<div class="card rep"><div><h3>${t}</h3><p class="muted">${d}</p></div><div class="rep-f"><span class="badge">${f}</span><button class="btn primary" data-x="${id}">${icon('download', 15)} Gerar</button></div></div>`).join('')}</div>`;
  $$('[data-x]', v).forEach((b) => (b.onclick = async () => {
    b.disabled = true; const t = b.innerHTML; b.textContent = 'Gerando…';
    try { await GER[b.dataset.x](app); } catch (e) { console.error(e); toast(e.message || 'Falha ao gerar.', 'err'); }
    b.disabled = false; b.innerHTML = t;
  }));
}

const slug = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
const nome = (app, s, ext) => `${s}_${slug(app.ctx.inventarioNome)}_${new Date().toLocaleDateString('sv-SE')}.${ext}`;
async function xlsx(name, sheets) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const [t, rows] of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Aviso: 'Sem registros' }]);
    const keys = Object.keys(rows[0] || { Aviso: 1 });
    ws['!cols'] = keys.map((k) => ({ wch: Math.min(45, Math.max(k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? '').length + 1))) }));
    XLSX.utils.book_append_sheet(wb, ws, t.slice(0, 31));
  }
  download(name, new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));
}
async function dados(app) {
  const [base, fis, lts] = await Promise.all([listAll(app, 'base', 'numAntigo'), listAll(app, 'ativos'), app.db.list(app.invPath('lotes'))]);
  return { base, fis, lts, fmap: new Map(fis.map((f) => [f.plaqueta, f])) };
}
const GER = {
  async 'x-base'(app) {
    const { base, fis, fmap } = await dados(app);
    const rows = base.map((b) => { const f = b.ativoId ? fmap.get(b.ativoId) : null; return { 'Nº patrimônio': b.numAntigo, 'Descrição contábil': b.descricao, 'Valor aquisição': b.valor ?? '', 'Valor residual': b.valorResidual ?? '', 'Conta': b.conta || '', 'Situação': b.encontrado ? 'Conciliado' : 'Sobra contábil', 'Nível': b.nivel || '', 'Plaqueta': f?.plaqueta || '', 'Descrição física': f ? `${f.nome}${f.detalhe ? ' — ' + f.detalhe : ''}` : '', 'Local físico': f ? `${f.centroNome || ''} / ${f.localNome || ''}` : '', 'Estado': f?.estado || '' }; });
    fis.filter((f) => !f.baseId).forEach((f) => rows.push({ 'Nº patrimônio': '', 'Descrição contábil': '', 'Valor aquisição': '', 'Valor residual': '', 'Conta': '', 'Situação': 'Sobra física', 'Nível': '', 'Plaqueta': f.plaqueta, 'Descrição física': `${f.nome}${f.detalhe ? ' — ' + f.detalhe : ''}`, 'Local físico': `${f.centroNome || ''} / ${f.localNome || ''}`, 'Estado': f.estado || '' }));
    await xlsx(nome(app, 'base_conciliada', 'xlsx'), [['Base conciliada', rows]]);
  },
  async 'x-pend'(app) {
    const { base, fis } = await dados(app);
    await xlsx(nome(app, 'pendencias', 'xlsx'), [
      ['Sobra contábil', base.filter((b) => !b.encontrado).map((b) => ({ 'Nº patrimônio': b.numAntigo, 'Descrição': b.descricao, 'Centro (cliente)': b.centro || '', 'Local (cliente)': b.local || '', 'Valor aquisição': b.valor ?? '', 'Valor residual': b.valorResidual ?? '' }))],
      ['Sobra física', fis.filter((f) => !f.baseId).map((f) => ({ 'Plaqueta': f.plaqueta, 'Nº antigo': f.numAntigo || '', 'Descrição': f.nome, 'Descrição completa': f.detalhe || '', 'Marca': f.marca || '', 'Modelo': f.modelo || '', 'Centro de custo': f.centroNome || '', 'Local': f.localNome || '', 'Status': STATUS[f.status] || '' }))],
    ]);
  },
  async 'x-log'(app) {
    const { lts } = await dados(app);
    await xlsx(nome(app, 'log_conciliacao', 'xlsx'), [['Lotes', lts.sort((a, b) => (a.criadoEm || '').localeCompare(b.criadoEm || '')).map((l) => ({ 'Data': fmtDate(l.criadoEm), 'Níveis': (l.niveis || []).join(', '), 'Modo': l.modo, 'Pares': l.qtd, 'Por': l.por, 'Situação': l.desfeito ? `Desfeito em ${fmtDate(l.desfeitoEm)} por ${l.desfeitoPor || ''}` : 'Ativo' }))],
      ['Pares', lts.flatMap((l) => (l.pares || []).map((p) => ({ 'Lote': l.id, 'Nível': p.n, 'Patrimônio': p.b, 'Plaqueta': p.p, 'Semelhança %': p.s, 'Lote desfeito': l.desfeito ? 'Sim' : 'Não' })))]]);
  },
  async 'p-exec'(app) { await relatorioPdf(app, false); },
  async 'p-full'(app) { await relatorioPdf(app, true); },
};

async function relatorioPdf(app, completo) {
  const ind = await indicadores(app);
  const doc = await novoPdf({ titulo: completo ? 'Relatório de conciliação patrimonial' : 'Resumo executivo da conciliação', subtitulo: `${app.ctx.clienteNome} · ${app.ctx.inventarioNome}` });
  const [cl] = classeAderencia(ind.pQtd);
  doc.kpis([['Itens contábeis', fmtNum(ind.base)], ['Itens físicos', fmtNum(ind.fis)], ['Conciliados', fmtNum(ind.ok), [18, 161, 80]], ['Aderência', `${ind.pQtd}% · ${cl}`, [11, 46, 82]]]);
  doc.h2('Aderência');
  doc.barra('Por quantidade', ind.pQtd);
  if (ind.vTot) doc.barra('Por valor de aquisição', ind.pVal);
  if (ind.rTot) doc.barra('Por valor residual', ind.pRes);
  doc.barra('Físico conciliado', ind.pFis, [79, 176, 245]);
  doc.h2('Resumo financeiro');
  doc.tabela(['', 'Quantidade', 'Valor de aquisição', 'Valor residual'], [
    ['Conciliado', fmtNum(ind.ok), fmtMoney(ind.vOk), fmtMoney(ind.rOk)],
    ['Pendente / sobra contábil', fmtNum(ind.base - ind.ok), fmtMoney(ind.vTot - ind.vOk), fmtMoney(ind.rTot - ind.rOk)],
    ['Total da base', fmtNum(ind.base), fmtMoney(ind.vTot), fmtMoney(ind.rTot)],
  ], { widths: [60, 30, 46, 46] });
  doc.p(`Sobra física (encontrado em campo sem registro contábil): ${fmtNum(ind.fis - ind.fisOk)} ativos.`);
  if (completo) {
    const { base, fis } = await dados(app);
    const porNivel = [...NIVEIS.map((n) => n.n), 'MANUAL'].map((n) => [n, fis.filter((f) => f.status === 'L' && (f.nivel || (f.conciliadoManual ? 'MANUAL' : 'N1')) === n).length]).filter(([, c]) => c);
    doc.h2('Conciliações por nível');
    doc.tabela(['Nível', 'Critério', 'Ativos'], porNivel.map(([n, c]) => [n, n === 'MANUAL' ? 'Conciliação manual' : NIVEIS.find((x) => x.n === n).nome, fmtNum(c)]), { widths: [24, 118, 40] });
    const sc = base.filter((b) => !b.encontrado);
    doc.h2(`Sobra contábil (${fmtNum(sc.length)})`);
    doc.tabela(['Patrimônio', 'Descrição', 'Centro / local (cliente)', 'Valor'], sc.slice(0, 2000).map((b) => [b.numAntigo, b.descricao, [b.centro, b.local].filter(Boolean).join(' / '), fmtMoney(b.valor)]), { widths: [28, 82, 44, 28], size: 7.5 });
    const sf = fis.filter((f) => !f.baseId);
    doc.h2(`Sobra física (${fmtNum(sf.length)})`);
    doc.tabela(['Plaqueta', 'Descrição', 'Centro / local', 'Estado'], sf.slice(0, 2000).map((f) => [f.plaqueta, `${f.nome}${f.detalhe ? ' — ' + f.detalhe : ''}`, `${f.centroNome || ''} / ${f.localNome || ''}`, f.estado || '']), { widths: [26, 90, 50, 16], size: 7.5 });
    if (sc.length > 2000 || sf.length > 2000) doc.p('Listas limitadas a 2.000 linhas no PDF. A relação completa está no Excel "Pendências e sobras".', 8.5);
  }
  doc.salvar(nome(app, completo ? 'relatorio_conciliacao' : 'resumo_executivo', 'pdf'));
}

/** Abre a ficha de lançamento já preenchida com os dados de um item da base do cliente. */
export function lancarBase(app, b) {
  if (!b) return null;
  const up = (x) => String(x || '').toUpperCase();
  return lancarAtivo(app, { numAntigo: b.numAntigo, nome: up(b.descricao), serie: up(b.serie), tag: up(b.tag), marca: up(b.marca), modelo: up(b.modelo), dimensao: up(b.dimensao || b.capacidade), classe: up(b.conta) }, { centro: b.centro, local: b.local });
}
