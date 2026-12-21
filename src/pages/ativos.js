import { $, $$, esc, errorHtml, toast, modal, confirmBox, formData, fmtDate, fmtMoney, fmtNum, docId, STATUS, ESTADOS, download } from '../util.js';
import { getCentros, getLocais, deleteAtivo, getHistorico, restaurarAtivo, excluirDefinitivo, setSituacao, SITUACOES, listAll } from '../services.js';
import { openAtivoForm, lancarAtivo } from '../components/ativoForm.js';
import { icon } from '../icons.js';

const PAGE = 50;
const sitBadge = (s) => (s && s !== 'ativo' ? `<span class="badge si-${s}">${SITUACOES[s]}</span>` : '');

export async function pageAtivos(view, app, rest, alive) {
  const tab = rest[0] || 'lista';
  const gestor = app.isGerente();
  const TABS = [['lista', 'Ativos', 'ativos'], ...(gestor ? [['duplicados', 'Possíveis duplicados', 'copy'], ['contas', 'Resumo por conta', 'coins'], ['lixeira', 'Lixeira', 'trash']] : [])];
  view.innerHTML = `${TABS.length > 1 ? `<div class="tabs">${TABS.map(([k, l, i]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/ativos/${k}">${icon(i, 15)}${l}</a>`).join('')}</div>` : ''}<div id="av"></div>`;
  const v = $('#av');
  if (tab === 'duplicados' && gestor) return duplicados(v, app, alive);
  if (tab === 'contas' && gestor) return contas(v, app, alive);
  if (tab === 'lixeira' && gestor) return lixeira(v, app, alive);
  return lista(v, app, alive);
}

async function lista(view, app, alive) {
  const centros = await getCentros(app);
  const locais = await getLocais(app);
  if (!alive()) return;
  const st = { centro: app.filtroCentro || '', local: '', status: '', situacao: '', busca: '', meus: false, cursors: [null], page: 0, rows: [] };
  app.filtroCentro = null;
  const staff = app.profile.perfil !== 'cliente';
  view.innerHTML = `
  <div class="filters">
    <input id="fb" placeholder="Buscar plaqueta ou nº antigo" style="text-transform:uppercase">
    <select id="fc"><option value="">Todos os centros</option>${centros.map((c) => `<option value="${c.id}" ${c.id === st.centro ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>
    <select id="fl"><option value="">Todos os locais</option></select>
    <select id="fs"><option value="">Conciliação: todos</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <select id="fsi"><option value="">Situação: todas</option>${Object.entries(SITUACOES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    ${staff ? '<label class="chk"><input type="checkbox" id="fm"> Só os meus</label>' : ''}
    ${staff ? `<button class="btn sm primary" id="lancar" title="Cadastrar um ativo pelo sistema, sem estar no local">${icon('plus', 15)} Lançar ativo</button>` : ''}
    ${app.isGerente() ? `<button class="btn sm" id="zip" title="Baixa as fotos dos ativos do filtro atual">${icon('image', 15)} Exportar fotos</button>` : ''}
  </div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Plaqueta</th><th>Descrição</th><th class="hide-m">Marca / modelo</th><th class="hide-m">Nº antigo</th><th class="hide-m">Centro / local</th><th>Est.</th><th>Status</th><th class="hide-m">Coletado por</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>
  <div class="pager"><button class="btn sm" id="prev">‹ Anterior</button><span id="pinfo"></span><button class="btn sm" id="next">Próxima ›</button></div>`;

  const fillLocais = () => {
    const ls = st.centro ? locais.filter((l) => l.centroId === st.centro) : [];
    $('#fl').innerHTML = `<option value="">${st.centro ? 'Todos os locais' : 'Escolha um centro'}</option>` + ls.map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join('');
    $('#fl').disabled = !st.centro;
  };
  fillLocais();
  const whereAtual = () => {
    const where = [];
    if (st.local) where.push(['localId', '==', st.local]); else if (st.centro) where.push(['centroId', '==', st.centro]);
    if (st.status) where.push(['status', '==', st.status]);
    if (st.situacao) where.push(['situacao', '==', st.situacao]);
    if (st.meus) where.push(['criadoPor', '==', app.user.uid]);
    return where;
  };

  async function load() {
    const tb = $('#tb');
    tb.innerHTML = '<tr><td colspan="9" class="loading">Carregando…</td></tr>';
    try {
      let rows;
      if (st.busca) {
        const id = docId(st.busca);
        const [a, byOld] = await Promise.all([app.db.get(app.invPath(`ativos/${id}`)), app.db.list(app.invPath('ativos'), { where: [['numAntigo', '==', id]], limit: 20 })]);
        rows = [a, ...byOld].filter(Boolean).filter((x, i, arr) => arr.findIndex((y) => y.plaqueta === x.plaqueta) === i);
      } else rows = await app.db.list(app.invPath('ativos'), { where: whereAtual(), orderBy: 'plaqueta', after: st.cursors[st.page], limit: PAGE });
      if (!alive()) return;
      st.rows = rows;
      tb.innerHTML = rows.map((a) => `<tr data-p="${esc(a.plaqueta)}">
        <td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}${a.principal ? ' <span class="badge info">sub</span>' : ''}${a.quantidade > 1 ? ` <span class="badge">× ${a.quantidade}</span>` : ''}<br><span class="muted small">${esc(a.detalhe || '')}</span></td>
        <td class="hide-m">${esc([a.marca, a.modelo].filter(Boolean).join(' · ') || '—')}</td><td class="hide-m">${esc(a.numAntigo || '—')}</td>
        <td class="hide-m">${esc(a.centroNome || '')}<br><span class="muted small">${esc(a.localNome || '')}${a.pavimento ? ' · ' + esc(a.pavimento) : ''}</span></td>
        <td>${esc(a.estado || '')}</td><td><span class="badge st-${a.status}">${STATUS[a.status] || ''}</span> ${sitBadge(a.situacao)}</td>
        <td class="hide-m">${esc(a.criadoPorNome || '')}<br><span class="muted small">${fmtDate(a.criadoEm)}</span></td>
        <td class="acts"><button class="icon-btn" data-a="ver" title="Ver">${icon('eye')}</button>${staff ? `<button class="icon-btn" data-a="edit" title="Editar">${icon('edit')}</button>` : ''}${app.isGerente() ? `<button class="icon-btn danger" data-a="del" title="Enviar para a lixeira">${icon('trash')}</button>` : ''}</td></tr>`).join('')
        || '<tr><td colspan="9" class="empty">Nenhum ativo encontrado.</td></tr>';
      $('#prev').disabled = st.busca || st.page === 0;
      $('#next').disabled = st.busca || rows.length < PAGE;
      $('#pinfo').textContent = st.busca ? `${rows.length} resultado(s)` : `Página ${st.page + 1}`;
      $$('[data-a]', tb).forEach((b) => (b.onclick = () => act(b.dataset.a, st.rows.find((x) => x.plaqueta === b.closest('tr').dataset.p))));
    } catch (e) { console.error(e); tb.innerHTML = `<tr><td colspan="9" class="empty">${errorHtml(e, app.isGerente())}</td></tr>`; }
  }
  async function act(a, row) {
    if (a === 'ver') return showAtivo(app, row, load);
    if (a === 'edit') return openAtivoForm(app, { ativo: row, onSaved: load });
    if (a === 'del') {
      if (!(await confirmBox('Enviar para a lixeira', `Enviar o ativo ${row.plaqueta} (${row.nome}) para a lixeira? Ele pode ser restaurado depois.`, 'Enviar para a lixeira', 'danger'))) return;
      await deleteAtivo(app, row); toast('Ativo enviado para a lixeira.'); load();
    }
  }
  const reset = () => { st.cursors = [null]; st.page = 0; load(); };
  let t;
  $('#fb').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.busca = e.target.value.trim(); reset(); }, 400); };
  $('#fc').onchange = (e) => { st.centro = e.target.value; st.local = ''; fillLocais(); reset(); };
  $('#fl').onchange = (e) => { st.local = e.target.value; reset(); };
  $('#fs').onchange = (e) => { st.status = e.target.value; reset(); };
  $('#fsi').onchange = (e) => { st.situacao = e.target.value; reset(); };
  if ($('#fm')) $('#fm').onchange = (e) => { st.meus = e.target.checked; reset(); };
  if ($('#lancar')) $('#lancar').onclick = async () => { if (await lancarAtivo(app, {}, { centroId: st.centro, localId: st.local })) reset(); };
  if ($('#zip')) $('#zip').onclick = () => exportarFotos(app, whereAtual());
  $('#next').onclick = () => { st.cursors[st.page + 1] = st.rows[st.rows.length - 1].plaqueta; st.page++; load(); };
  $('#prev').onclick = () => { st.page = Math.max(0, st.page - 1); load(); };
  load();
}

async function exportarFotos(app, where) {
  const b = $('#zip'); b.disabled = true; const old = b.innerHTML; b.textContent = 'Preparando…';
  try {
    const ativos = (await listAll(app, 'ativos', 'plaqueta', where)).filter((a) => a.temFoto || a.temFoto2);
    if (!ativos.length) throw new Error('Nenhum ativo com foto neste filtro.');
    if (ativos.length > 3000) throw new Error(`São ${ativos.length} ativos com foto. Filtre por centro de custo ou local (até 3.000 por arquivo).`);
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    let n = 0;
    for (const a of ativos) {
      const f = await app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`));
      const pasta = zip.folder(docId(a.centroNome || 'SEM-CENTRO')).folder(docId(a.localNome || 'SEM-LOCAL'));
      if (f?.data) { pasta.file(`${a.plaqueta}_bem.jpg`, f.data.split(',')[1], { base64: true }); n++; }
      if (f?.data2) { pasta.file(`${a.plaqueta}_plaqueta.jpg`, f.data2.split(',')[1], { base64: true }); n++; }
      if (n % 50 === 0) b.textContent = `${n} fotos…`;
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    download(`fotos_${docId(app.ctx.inventarioNome).toLowerCase()}.zip`, blob);
    toast(`${n} fotos exportadas.`);
  } catch (e) { toast(e.message || 'Falha ao exportar fotos.', 'err'); }
  b.disabled = false; b.innerHTML = old;
}

async function duplicados(v, app, alive) {
  const ativos = await listAll(app, 'ativos');
  if (!alive()) return;
  const grupos = [];
  const agrupar = (campo, nome) => {
    const m = new Map();
    for (const a of ativos) { const k = docId(a[campo]); if (k) m.set(k, [...(m.get(k) || []), a]); }
    for (const [k, arr] of m) if (arr.length > 1) grupos.push({ campo: nome, valor: k, arr });
  };
  agrupar('numAntigo', 'Nº antigo'); agrupar('serie', 'Nº de série'); agrupar('tag', 'TAG');
  v.innerHTML = `<p class="muted">Ativos diferentes com o mesmo nº antigo, nº de série ou TAG. Pode ser o mesmo bem coletado duas vezes (por técnicos diferentes ou em locais diferentes). Confira e envie o repetido para a lixeira.</p>
  ${grupos.length ? grupos.map((g) => `<div class="card tight"><div class="cc-head"><div><span class="badge warn">${g.campo}</span> <b class="mono">${esc(g.valor)}</b> · ${g.arr.length} ativos</div></div>
    <div class="table-wrap" style="box-shadow:none;margin-top:8px"><table class="tbl"><tbody>${g.arr.map((a) => `<tr><td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}</td><td class="hide-m">${esc(a.centroNome || '')} / ${esc(a.localNome || '')}</td><td class="hide-m">${esc(a.criadoPorNome || '')} · ${fmtDate(a.criadoEm)}</td><td class="acts"><button class="btn sm" data-ver="${esc(a.plaqueta)}">Ver</button></td></tr>`).join('')}</tbody></table></div></div>`).join('')
    : '<div class="empty">Nenhum possível duplicado encontrado.</div>'}`;
  $$('[data-ver]', v).forEach((b) => (b.onclick = () => showAtivo(app, ativos.find((a) => a.plaqueta === b.dataset.ver), () => duplicados(v, app, alive))));
}

async function contas(v, app, alive) {
  const ativos = await listAll(app, 'ativos');
  if (!alive()) return;
  const m = new Map();
  for (const a of ativos) {
    const k = a.classe || 'SEM CONTA';
    const r = m.get(k) || { qtd: 0, itens: 0, L: 0, valor: 0 };
    r.itens++; r.qtd += Number(a.quantidade) || 1; if (a.status === 'L') r.L++; r.valor += Number(a.valorContabil) || 0;
    m.set(k, r);
  }
  const rows = [...m].sort((a, b) => b[1].itens - a[1].itens);
  const tot = rows.reduce((s, [, r]) => ({ itens: s.itens + r.itens, qtd: s.qtd + r.qtd, L: s.L + r.L, valor: s.valor + r.valor }), { itens: 0, qtd: 0, L: 0, valor: 0 });
  v.innerHTML = `<p class="muted">Ativos coletados agrupados pela conta contábil / classe informada em campo.</p>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Conta contábil / classe</th><th>Registros</th><th>Quantidade</th><th>Conciliados</th><th class="hide-m">Valor contábil conciliado</th></tr></thead><tbody>
  ${rows.map(([k, r]) => `<tr><td><b>${esc(k)}</b></td><td>${fmtNum(r.itens)}</td><td>${fmtNum(r.qtd)}</td><td>${fmtNum(r.L)}</td><td class="hide-m">${fmtMoney(r.valor)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nenhum ativo coletado.</td></tr>'}</tbody>
  ${rows.length ? `<tfoot><tr><td>Total</td><td>${fmtNum(tot.itens)}</td><td>${fmtNum(tot.qtd)}</td><td>${fmtNum(tot.L)}</td><td class="hide-m">${fmtMoney(tot.valor)}</td></tr></tfoot>` : ''}</table></div>`;
}

async function lixeira(v, app, alive) {
  const rows = (await app.db.list(app.invPath('lixeira'))).sort((a, b) => (b.excluidoEm || '').localeCompare(a.excluidoEm || ''));
  if (!alive()) return;
  v.innerHTML = `<p class="muted">Ativos excluídos. Restaurar devolve o ativo à base (e à conciliação, se o patrimônio ainda estiver livre). Excluir definitivamente apaga também as fotos.</p>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Plaqueta</th><th>Descrição</th><th class="hide-m">Local</th><th>Excluído</th><th></th></tr></thead><tbody>
  ${rows.map((a) => `<tr data-p="${esc(a.plaqueta)}"><td><b>${esc(a.plaqueta)}</b></td><td>${esc(a.nome)}</td><td class="hide-m">${esc(a.centroNome || '')} / ${esc(a.localNome || '')}</td><td>${esc(a.excluidoPor || '')}<br><span class="muted small">${fmtDate(a.excluidoEm)}</span></td>
    <td class="acts"><button class="btn sm" data-r>${icon('undo', 14)} Restaurar</button><button class="btn sm danger" data-x>Excluir definitivamente</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">A lixeira está vazia.</td></tr>'}</tbody></table></div>`;
  const get = (b) => rows.find((r) => r.plaqueta === b.closest('tr').dataset.p);
  $$('[data-r]', v).forEach((b) => (b.onclick = async () => {
    try { await restaurarAtivo(app, get(b)); toast('Ativo restaurado.'); lixeira(v, app, alive); } catch (e) { toast(e.message, 'err'); }
  }));
  $$('[data-x]', v).forEach((b) => (b.onclick = async () => {
    const a = get(b);
    if (!(await confirmBox('Excluir definitivamente', `Apagar de vez o ativo ${a.plaqueta} e suas fotos? Esta ação não pode ser desfeita.`, 'Excluir definitivamente', 'danger'))) return;
    await excluirDefinitivo(app, a); toast('Ativo excluído definitivamente.'); lixeira(v, app, alive);
  }));
}

export async function showAtivo(app, a, onChange) {
  const est = ESTADOS.find((e) => e[0] === a.estado);
  const f = (l, v) => `<div class="kv"><span>${l}</span><b>${esc(v === 0 ? '0' : v || '—')}</b></div>`;
  const attrs = Object.entries(a.atributos || {});
  const staff = app.profile.perfil !== 'cliente';
  const mapa = a.lat ? `https://www.google.com/maps?q=${a.lat},${a.lng}` : '';
  const actions = [{ label: 'Fechar' }];
  if (staff) actions.unshift({ label: 'Alterar situação', onClick: async () => { if (await situacaoForm(app, a)) { onChange && onChange(); return true; } return false; } });
  await modal(`Ativo ${a.plaqueta}`, `
    <div class="det-fotos"><div class="det-foto" id="dfoto">${a.temFoto ? 'Carregando foto…' : 'Sem foto do bem'}</div><div class="det-foto" id="dfoto2">${a.temFoto2 ? 'Carregando foto…' : 'Sem foto da plaqueta'}</div></div>
    <h4>Identificação</h4><div class="kvs">
      ${f('Plaqueta', a.plaqueta)}${f('Nº antigo', a.numAntigo)}${f('Nº de série', a.serie)}${f('TAG', a.tag)}
      ${f('Status', `${STATUS[a.status] || ''}${a.situacao && a.situacao !== 'ativo' ? ' · ' + SITUACOES[a.situacao] : ''}`)}${f('Ativo principal', a.principal || 'Ativo principal')}</div>
    <h4>Classificação</h4><div class="kvs">
      ${f('Descrição simples', a.nome)}${f('Descrição completa', a.detalhe)}${f('Marca', a.marca)}${f('Modelo', a.modelo)}
      ${f('Conta contábil / classe', a.classe)}${f('Dimensão / capacidade', a.dimensao)}${f('Estado de conservação', est ? `${est[0]} — ${est[1]}` : a.estado)}${f('Idade aparente', a.idadeAparente != null && a.idadeAparente !== '' ? `${a.idadeAparente} ano(s)` : '')}
      ${f('Quantidade', a.quantidade || 1)}${f('Observação', a.obs)}</div>
    ${a.tipo || attrs.length ? `<h4>${esc(a.tipo || 'Atributos')}</h4><div class="kvs">${attrs.map(([k, val]) => f(esc(k), val)).join('') || '<span class="muted">Sem atributos</span>'}</div>` : ''}
    <h4>Localização</h4><div class="kvs">${f('Centro de custo', a.centroNome)}${f('Local', a.localNome)}${f('Pavimento', a.pavimento)}${f('Processo / área', a.processo)}
      <div class="kv"><span>GPS</span><b>${a.lat ? `${a.lat}, ${a.lng} · <a href="${mapa}" target="_blank" rel="noopener">${icon('map', 14)} Ver no mapa</a>` : '—'}</b></div></div>
    <h4>Conciliação</h4><div class="kvs">${f('Registro contábil', a.baseId ? `${a.baseId}` : 'Sem vínculo')}${f('Nível', a.baseId ? a.nivel || (a.conciliadoManual ? 'MANUAL' : 'N1') : '')}${f('Valor contábil', a.valorContabil != null ? fmtMoney(a.valorContabil) : '')}</div>
    ${a.situacao && a.situacao !== 'ativo' ? `<div class="note">${icon('alert', 15)} <b>${SITUACOES[a.situacao]}</b> por ${esc(a.situacaoPor || '')} em ${fmtDate(a.situacaoEm)}${a.situacaoObs ? ` — ${esc(a.situacaoObs)}` : ''}</div>` : ''}
    <h4>Histórico</h4><div id="dhist" class="hist"><span class="muted">Carregando…</span></div>`,
  { wide: true, actions, onOpen: (w) => {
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

async function situacaoForm(app, a) {
  return modal(`Situação do ativo ${a.plaqueta}`, `<form id="sf"><label>Situação<select name="sit">${Object.entries(SITUACOES).map(([k, l]) => `<option value="${k}" ${(a.situacao || 'ativo') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Observação (destino, motivo da baixa, nº do documento…)<textarea name="obs" rows="3">${esc(a.situacaoObs || '')}</textarea></label></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
      const d = formData($('#sf', w));
      await setSituacao(app, a, d.sit, d.obs); toast('Situação atualizada.'); return true;
    } }],
  });
}
