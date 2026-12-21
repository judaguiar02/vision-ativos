import { $, $$, esc, errorHtml, toast, modal, confirmBox, fmtDate, fmtMoney, docId, STATUS, ESTADOS } from '../util.js';
import { getCentros, getLocais, deleteAtivo, getHistorico } from '../services.js';
import { openAtivoForm } from '../components/ativoForm.js';

const PAGE = 50;

export async function pageAtivos(view, app, _r, alive) {
  const centros = await getCentros(app);
  const locais = await getLocais(app);
  if (!alive()) return;
  const st = { centro: app.filtroCentro || '', local: '', status: '', busca: '', meus: false, cursors: [null], page: 0, rows: [] };
  app.filtroCentro = null;
  const staff = app.profile.perfil !== 'cliente';

  view.innerHTML = `
  <div class="filters">
    <input id="fb" placeholder="Buscar plaqueta ou nº antigo" style="text-transform:uppercase">
    <select id="fc"><option value="">Todos os centros</option>${centros.map((c) => `<option value="${c.id}" ${c.id === st.centro ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>
    <select id="fl"><option value="">Todos os locais</option></select>
    <select id="fs"><option value="">Todos os status</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    ${staff ? '<label class="chk"><input type="checkbox" id="fm"> Só os meus</label>' : ''}
  </div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Plaqueta</th><th>Nome</th><th class="hide-m">Detalhe</th><th class="hide-m">Nº antigo</th><th class="hide-m">Centro / local</th><th>Est.</th><th>Status</th><th class="hide-m">Coletado por</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><button class="btn sm" id="prev">‹ Anterior</button><span id="pinfo"></span><button class="btn sm" id="next">Próxima ›</button></div>`;

  const fillLocais = () => {
    const ls = st.centro ? locais.filter((l) => l.centroId === st.centro) : [];
    $('#fl').innerHTML = `<option value="">${st.centro ? 'Todos os locais' : 'Escolha um centro'}</option>` + ls.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('');
    $('#fl').disabled = !st.centro;
  };
  fillLocais();

  async function load() {
    try { await loadInner(); } catch (e) { console.error(e); $('#tb').innerHTML = `<tr><td colspan="9" class="empty">${errorHtml(e, app.isGerente())}</td></tr>`; }
  }
  async function loadInner() {
    const tb = $('#tb');
    tb.innerHTML = '<tr><td colspan="9" class="loading">Carregando…</td></tr>';
    let rows;
    if (st.busca) {
      const id = docId(st.busca);
      const [a, byOld] = await Promise.all([
        app.db.get(app.invPath(`ativos/${id}`)),
        app.db.list(app.invPath('ativos'), { where: [['numAntigo', '==', id]], limit: 20 }),
      ]);
      rows = [a, ...byOld].filter(Boolean).filter((x, i, arr) => arr.findIndex((y) => y.plaqueta === x.plaqueta) === i);
    } else {
      const where = [];
      if (st.local) where.push(['localId', '==', st.local]); else if (st.centro) where.push(['centroId', '==', st.centro]);
      if (st.status) where.push(['status', '==', st.status]);
      if (st.meus) where.push(['criadoPor', '==', app.user.uid]);
      rows = await app.db.list(app.invPath('ativos'), { where, orderBy: 'plaqueta', after: st.cursors[st.page], limit: PAGE });
    }
    if (!alive()) return;
    st.rows = rows;
    tb.innerHTML = rows.map((a) => `<tr data-p="${esc(a.plaqueta)}">
      <td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}${a.principal ? ' <span class="badge info">sub</span>' : ''}</td>
      <td class="hide-m">${esc(a.detalhe || '')}</td><td class="hide-m">${esc(a.numAntigo || '—')}</td>
      <td class="hide-m">${esc(a.centroNome || '')}<br><span class="muted">${esc(a.localNome || '')}</span></td>
      <td>${esc(a.estado || '')}</td><td><span class="badge st-${a.status}">${STATUS[a.status] || ''}</span></td>
      <td class="hide-m">${esc(a.criadoPorNome || '')}<br><span class="muted">${fmtDate(a.criadoEm)}</span></td>
      <td class="acts"><button class="icon-btn" data-a="ver" title="Ver">👁</button>${staff ? '<button class="icon-btn" data-a="edit" title="Editar">✎</button>' : ''}${app.isGerente() ? '<button class="icon-btn danger" data-a="del" title="Excluir">🗑</button>' : ''}</td></tr>`).join('')
      || '<tr><td colspan="9" class="empty">Nenhum ativo encontrado.</td></tr>';
    $('#prev').disabled = st.busca || st.page === 0;
    $('#next').disabled = st.busca || rows.length < PAGE;
    $('#pinfo').textContent = st.busca ? `${rows.length} resultado(s)` : `Página ${st.page + 1}`;
    $$('[data-a]', tb).forEach((b) => (b.onclick = () => act(b.dataset.a, st.rows.find((x) => x.plaqueta === b.closest('tr').dataset.p))));
  }

  async function act(a, row) {
    if (a === 'ver') return showAtivo(app, row);
    if (a === 'edit') return openAtivoForm(app, { ativo: row, onSaved: load });
    if (a === 'del') {
      if (!(await confirmBox('Excluir ativo', `Excluir o ativo ${row.plaqueta} (${row.nome})? Esta ação não pode ser desfeita.`, 'Excluir', 'danger'))) return;
      await deleteAtivo(app, row); toast('Ativo excluído.'); load();
    }
  }
  const reset = () => { st.cursors = [null]; st.page = 0; load(); };
  let t;
  $('#fb').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.busca = e.target.value.trim(); reset(); }, 400); };
  $('#fc').onchange = (e) => { st.centro = e.target.value; st.local = ''; fillLocais(); reset(); };
  $('#fl').onchange = (e) => { st.local = e.target.value; reset(); };
  $('#fs').onchange = (e) => { st.status = e.target.value; reset(); };
  if ($('#fm')) $('#fm').onchange = (e) => { st.meus = e.target.checked; reset(); };
  $('#next').onclick = () => { st.cursors[st.page + 1] = st.rows[st.rows.length - 1].plaqueta; st.page++; load(); };
  $('#prev').onclick = () => { st.page = Math.max(0, st.page - 1); load(); };
  load();
}

export async function showAtivo(app, a) {
  const est = ESTADOS.find((e) => e[0] === a.estado);
  const f = (l, v) => `<div class="kv"><span>${l}</span><b>${esc(v || '—')}</b></div>`;
  const attrs = Object.entries(a.atributos || {});
  await modal(`Ativo ${a.plaqueta}`, `
    <div class="det-fotos"><div class="det-foto" id="dfoto">${a.temFoto ? 'Carregando foto…' : 'Sem foto do bem'}</div><div class="det-foto" id="dfoto2">${a.temFoto2 ? 'Carregando foto…' : 'Sem foto da plaqueta'}</div></div>
    <h4>Informações básicas</h4><div class="kvs">
      ${f('Plaqueta', a.plaqueta)}${f('Nº antigo', a.numAntigo)}${f('Nome', a.nome)}${f('Detalhe', a.detalhe)}
      ${f('Marca', a.marca)}${f('Modelo', a.modelo)}${f('Nº de série', a.serie)}${f('TAG', a.tag)}
      ${f('Dimensão / capacidade', a.dimensao)}${f('Classe', a.classe)}${f('Estado', est ? `${est[0]} — ${est[1]}` : a.estado)}${f('Status', STATUS[a.status])}
      ${f('Ativo principal', a.principal || 'Ativo principal')}${f('Observação', a.obs)}</div>
    ${a.tipo || attrs.length ? `<h4>${esc(a.tipo || 'Atributos')}</h4><div class="kvs">${attrs.map(([k, v]) => f(esc(k), v)).join('') || '<span class="muted">Sem atributos</span>'}</div>` : ''}
    <h4>Localização</h4><div class="kvs">${f('Centro de custo', a.centroNome)}${f('Local', a.localNome)}
      ${f('GPS', a.lat ? `${a.lat}, ${a.lng}` : '')}</div>
    <h4>Conciliação</h4><div class="kvs">${f('Registro contábil', a.baseId ? `${a.baseId}${a.conciliadoManual ? ' (manual)' : ''}` : 'Sem vínculo')}${f('Valor contábil', a.valorContabil != null ? fmtMoney(a.valorContabil) : '')}</div>
    <h4>Histórico</h4><div id="dhist" class="hist"><span class="muted">Carregando…</span></div>`,
  { wide: true, actions: [{ label: 'Fechar' }], onOpen: (w) => {
    if (a.temFoto || a.temFoto2) app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`)).then((x) => {
      if (a.temFoto) $('#dfoto', w).innerHTML = x?.data ? `<img src="${x.data}" alt="Foto do bem">` : 'Foto indisponível';
      if (a.temFoto2) $('#dfoto2', w).innerHTML = x?.data2 ? `<img src="${x.data2}" alt="Foto da plaqueta">` : 'Foto indisponível';
    });
    getHistorico(app, a.plaqueta).then((h) => {
      $('#dhist', w).innerHTML = h.length ? h.map((x) => `<div class="hist-i"><div><b>${esc(x.acao)}</b> · ${esc(x.nome)} <span class="muted">${fmtDate(x.em)}</span></div>${x.detalhe ? `<div class="muted small">${esc(x.detalhe)}</div>` : ''}</div>`).join('')
        : `<div class="hist-i"><b>Cadastrou</b> · ${esc(a.criadoPorNome || '')} <span class="muted">${fmtDate(a.criadoEm)}</span></div>`;
    }).catch(() => { $('#dhist', w).innerHTML = '<span class="muted">Histórico indisponível offline.</span>'; });
  } });
}
