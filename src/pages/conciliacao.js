import { $, $$, esc, errorHtml, toast, modal, confirmBox, fmtMoney, fmtNum, docId, STATUS } from '../util.js';
import { conciliar, desconciliar } from '../services.js';
import { showAtivo } from './ativos.js';

const PAGE = 50;

export async function pageConciliacao(view, app, _r, alive) {
  const P = (s) => app.invPath(s);
  const [L, SF, SC, B] = await Promise.all([
    app.db.count(P('ativos'), { where: [['status', '==', 'L']] }),
    app.db.count(P('ativos'), { where: [['status', 'in', ['I', 'D']]] }),
    app.db.count(P('base'), { where: [['encontrado', '==', false]] }),
    app.db.count(P('base')),
  ]);
  if (!alive()) return;
  const st = { tab: 'sf', cursors: [null], page: 0, rows: [] };
  view.innerHTML = `
  <p class="lead">Vincula os ativos encontrados em campo aos registros contábeis da base do cliente. A conciliação é automática quando o técnico informa o nº antigo; aqui você trata o que sobrou.</p>
  <div class="tabs">
    <button class="tab" data-t="ok">Conciliados <span class="cnt">${fmtNum(L)}</span></button>
    <button class="tab" data-t="sf">Sobra física <span class="cnt">${fmtNum(SF)}</span></button>
    <button class="tab" data-t="sc">Sobra contábil <span class="cnt">${fmtNum(SC)}</span></button>
  </div>
  ${B ? '' : '<div class="note warn">A base do cliente ainda não foi importada. Use a tela Importação.</div>'}
  <div id="desc" class="muted small"></div>
  <div class="table-wrap"><table class="tbl"><thead id="th"></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><button class="btn sm" id="prev">‹ Anterior</button><span id="pinfo"></span><button class="btn sm" id="next">Próxima ›</button></div>`;

  const DESC = {
    ok: 'Ativos físicos vinculados a um registro da base do cliente.',
    sf: 'Ativos encontrados em campo sem registro na base do cliente (incluídos e em dúvida). Use “Conciliar” quando identificar o registro correspondente.',
    sc: 'Registros da base do cliente que não foram encontrados em campo até agora.',
  };

  async function load() {
    try { await loadInner(); } catch (e) { console.error(e); $('#tb').innerHTML = `<tr><td colspan="5" class="empty">${errorHtml(e, app.isGerente())}</td></tr>`; }
  }
  async function loadInner() {
    $$('.tab', view).forEach((t) => t.classList.toggle('on', t.dataset.t === st.tab));
    $('#desc').textContent = DESC[st.tab];
    const after = st.cursors[st.page];
    let rows;
    if (st.tab === 'sc') {
      $('#th').innerHTML = '<tr><th>Nº patrimônio</th><th>Descrição</th><th class="hide-m">Centro / local (cliente)</th><th class="hide-m">Valor</th></tr>';
      rows = await app.db.list(P('base'), { where: [['encontrado', '==', false]], orderBy: 'numAntigo', after, limit: PAGE });
      $('#tb').innerHTML = rows.map((b) => `<tr><td><b>${esc(b.numAntigo)}</b></td><td>${esc(b.descricao)}</td><td class="hide-m">${esc(b.centro || '')} ${b.local ? '/ ' + esc(b.local) : ''}</td><td class="hide-m">${fmtMoney(b.valor)}</td></tr>`).join('');
    } else {
      $('#th').innerHTML = `<tr><th>Plaqueta</th><th>Nome</th><th class="hide-m">Local</th><th>${st.tab === 'ok' ? 'Registro contábil' : 'Status'}</th><th></th></tr>`;
      const where = st.tab === 'ok' ? [['status', '==', 'L']] : [['status', 'in', ['I', 'D']]];
      rows = await app.db.list(P('ativos'), { where, orderBy: 'plaqueta', after, limit: PAGE });
      $('#tb').innerHTML = rows.map((a) => `<tr data-p="${esc(a.plaqueta)}"><td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}</td><td class="hide-m">${esc(a.centroNome || '')} / ${esc(a.localNome || '')}</td>
        <td>${st.tab === 'ok' ? `${esc(a.baseId)}${a.conciliadoManual ? ' <span class="badge info">manual</span>' : ''}` : `<span class="badge st-${a.status}">${STATUS[a.status]}</span>`}</td>
        <td class="acts"><button class="btn sm" data-a="ver">Ver</button>${st.tab === 'ok' ? '<button class="btn sm" data-a="undo">Desfazer</button>' : '<button class="btn sm primary" data-a="link">Conciliar</button>'}</td></tr>`).join('');
    }
    if (!alive()) return;
    if (!rows.length) $('#tb').innerHTML = '<tr><td colspan="5" class="empty">Nada por aqui.</td></tr>';
    st.rows = rows;
    $('#prev').disabled = st.page === 0;
    $('#next').disabled = rows.length < PAGE;
    $('#pinfo').textContent = `Página ${st.page + 1}`;
    $$('[data-a]', view).forEach((b) => (b.onclick = () => act(b.dataset.a, rows.find((r) => r.plaqueta === b.closest('tr').dataset.p))));
  }

  async function act(a, row) {
    if (a === 'ver') return showAtivo(app, row);
    if (a === 'undo') {
      if (!(await confirmBox('Desfazer conciliação', `Desvincular a plaqueta ${row.plaqueta} do registro ${row.baseId}?`, 'Desfazer'))) return;
      await desconciliar(app, row); toast('Conciliação desfeita.'); return pageConciliacao(view, app, _r, alive);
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
      if (ok) pageConciliacao(view, app, _r, alive);
    }
  }
  $$('.tab', view).forEach((t) => (t.onclick = () => { st.tab = t.dataset.t; st.cursors = [null]; st.page = 0; load(); }));
  $('#next').onclick = () => { const f = st.tab === 'sc' ? 'numAntigo' : 'plaqueta'; st.cursors[st.page + 1] = st.rows[st.rows.length - 1][f]; st.page++; load(); };
  $('#prev').onclick = () => { st.page = Math.max(0, st.page - 1); load(); };
  load();
}
