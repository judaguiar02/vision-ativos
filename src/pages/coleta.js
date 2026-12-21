import { $, $$, esc, toast, modal, confirmBox, formData, fmtNum, docId, nowISO, STATUS, CARACT } from '../util.js';
import { getCentros, getLocais, deleteAtivo, saveAtivo, nextPlaqueta, getFaixas, getInventario, getExcluidos } from '../services.js';
import { stInv } from './visao.js';
import { icon } from '../icons.js';
import { openAtivoForm } from '../components/ativoForm.js';

const stBadge = (s) => `<span class="badge st-${s}">${STATUS[s] || s}</span>`;
const locBadge = (s) => (s === 'fechado' ? '<span class="badge muted">Fechado</span>' : s === 'andamento' ? '<span class="badge info">Em andamento</span>' : '<span class="badge">Aberto</span>');

export async function pageColeta(view, app, rest, alive) {
  const [cId, lId] = rest;
  if (!cId) return listCentros(view, app, alive);
  const centros = await getCentros(app);
  const centro = centros.find((c) => c.id === cId);
  if (!centro) return app.go('coleta');
  if (!lId) return listLocais(view, app, centro, alive);
  const locais = await getLocais(app, centro.id);
  const local = locais.find((l) => l.id === lId);
  if (!local) return app.go('coleta/' + encodeURIComponent(cId));
  return localView(view, app, centro, local, alive);
}

async function listCentros(view, app, alive) {
  const centros = await getCentros(app, true);
  const locais = await getLocais(app, null, true);
  const minhas = (await getFaixas(app, true)).filter((f) => f.uid === app.user.uid);
  const excl = await getExcluidos(app, true).catch(() => []);
  if (!alive()) return;
  view.innerHTML = `
  <div class="crumbs"><b>Centros de custo</b></div>
  <p class="lead">Escolha o centro de custo onde você vai coletar.</p>
  ${excl.length ? `<a class="note naoinv" href="#/naoinventariar">${icon('ban', 18)} <span><b>${fmtNum(excl.length)} item(ns) não devem ser inventariados</b> neste inventário. Toque para ver as fotos antes de etiquetar.</span></a>` : ''}
  ${minhas.length ? `<p>Seus lotes de plaquetas: ${minhas.map((f) => `<span class="faixa-tag">${esc(f.ini)} a ${esc(f.fim)}</span>`).join(' ')}</p>` : ''}
  ${app.isGerente() ? '<div class="row-actions left"><button class="btn primary" id="novoC">+ Novo centro de custo</button></div>' : ''}
  <div class="tiles">${centros.map((c) => {
    const ls = locais.filter((l) => l.centroId === c.id);
    const fech = ls.filter((l) => l.status === 'fechado').length;
    return `<a class="tile ${c.status === 'fechado' ? 'closed' : ''}" href="#/coleta/${encodeURIComponent(c.id)}"><div class="tile-t">${esc(c.nome)}</div>
      <div class="tile-s">${esc(c.caracteristica || '')}${c.codigo ? ' · ' + esc(c.codigo) : ''}</div>
      <div class="tile-f">${ls.length} locais · ${fech} fechados ${c.status === 'fechado' ? locBadge('fechado') : ''}</div></a>`;
  }).join('') || '<div class="empty">Nenhum centro de custo cadastrado neste inventário.' + (app.isGerente() ? ' Cadastre aqui ou importe pela tela Importação.' : ' Fale com a coordenação.') + '</div>'}</div>`;
  const n = $('#novoC');
  if (n) n.onclick = async () => { if (await centroForm(app)) pageColeta(view, app, [], alive); };
}

export async function centroForm(app, c = {}) {
  return modal(c.id ? 'Editar centro de custo' : 'Novo centro de custo', `<form id="cf">
    <label>Nome *<input name="nome" required value="${esc(c.nome || '')}"></label>
    <div class="g2"><label>Código do cliente<input name="codigo" value="${esc(c.codigo || '')}"></label>
    <label>Característica<select name="caracteristica"><option value="">—</option>${CARACT.map((x) => `<option ${c.caracteristica === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div class="g2"><label>Responsável<input name="responsavel" value="${esc(c.responsavel || '')}"></label>
    <label>Contato do responsável<input name="contato" value="${esc(c.contato || '')}"></label></div>
    <div class="err" id="cerr"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
      const f = formData($('#cf', w));
      if (!f.nome) { $('#cerr', w).textContent = 'Informe o nome.'; return false; }
      const id = c.id || docId(f.codigo || f.nome) || undefined;
      await app.db.set(app.invPath(`centros/${id}`), { ...f, status: c.status || 'aberto', atualizadoEm: nowISO() });
      await getCentros(app, true);
      toast('Centro de custo salvo.');
      return true;
    } }],
  });
}

const tecnicosAtivos = async (app) => (await app.db.list('users')).filter((u) => u.perfil !== 'cliente' && u.ativo !== false).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));

export async function localForm(app, centro, l = {}) {
  const gestor = app.isGerente();
  const tecs = gestor ? await tecnicosAtivos(app) : [];
  return modal(l.id ? 'Editar local' : `Novo local em ${centro.nome}`, `<form id="lf">
    <label>Nome do local *<input name="nome" required value="${esc(l.nome || '')}" placeholder="Ex.: SALA 2, GALPÃO A"></label>
    <div class="g2"><label>Pavimento<input name="pavimento" value="${esc(l.pavimento || '')}" placeholder="Ex.: TÉRREO, 1º ANDAR" style="text-transform:uppercase"></label>
    <label>Processo / área<input name="processo" value="${esc(l.processo || '')}" placeholder="Ex.: PRODUÇÃO, ESCRITÓRIO" style="text-transform:uppercase"></label></div>
    ${gestor ? `<label>Técnico responsável (Vision Core)<select name="responsavelUid"><option value="">Ninguém</option>${tecs.map((u) => `<option value="${esc(u.id)}" ${l.responsavelUid === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>` : ''}
    <div class="g2"><label>Responsável do cliente no local<input name="responsavel" value="${esc(l.responsavel || '')}"></label>
    <label>E-mail<input name="email" type="email" value="${esc(l.email || '')}"></label></div>
    <div class="err" id="lerr"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
      const f = formData($('#lf', w));
      if (!f.nome) { $('#lerr', w).textContent = 'Informe o nome.'; return false; }
      const id = l.id || docId(`${centro.id}-${f.nome}`);
      if (!l.id && (await app.db.get(app.invPath(`locais/${id}`)))) { $('#lerr', w).textContent = 'Já existe um local com esse nome neste centro de custo.'; return false; }
      if (gestor) { const u = tecs.find((x) => x.id === f.responsavelUid); f.responsavelUid = u?.id || ''; f.responsavelNome = u?.nome || ''; }
      if (!l.id) { f.criadoPor = app.profile.nome; f.criadoUid = app.user.uid; }
      f.pavimento = (f.pavimento || '').toUpperCase(); f.processo = (f.processo || '').toUpperCase();
      await app.db.set(app.invPath(`locais/${id}`), { ...f, centroId: centro.id, centroNome: centro.nome, status: l.status || 'aberto', atualizadoEm: nowISO() });
      await getLocais(app, null, true);
      toast('Local salvo.');
      return true;
    } }],
  });
}

async function listLocais(view, app, centro, alive) {
  const locais = await getLocais(app, centro.id, true);
  const counts = await Promise.all(locais.map((l) => app.db.count(app.invPath('ativos'), { where: [['localId', '==', l.id]] })));
  if (!alive()) return;
  view.innerHTML = `
  <div class="crumbs"><a href="#/coleta">Centros de custo</a> › <b>${esc(centro.nome)}</b></div>
  <p class="lead">Escolha o local dentro do centro de custo.</p>
  <div class="row-actions left"><button class="btn primary" id="novoL">${icon('plus', 16)} Novo local</button>${app.isGerente() ? `<button class="btn" id="atrib" ${locais.length ? '' : 'disabled'}>${icon('equipe', 16)} Atribuir locais</button><button class="btn" id="editC">Editar centro</button>` : ''}</div>
  <div class="tiles">${locais.map((l, i) => `<a class="tile ${l.status === 'fechado' ? 'closed' : ''} ${l.responsavelUid === app.user.uid ? 'minha' : ''}" href="#/coleta/${encodeURIComponent(centro.id)}/${encodeURIComponent(l.id)}">
      <div class="tile-t">${esc(l.nome)}</div><div class="tile-s">${esc([l.pavimento, l.processo, l.responsavel].filter(Boolean).join(' · '))}</div>
      ${app.isGerente() ? `<button class="tile-edit" data-el="${esc(l.id)}" title="Editar local">${icon('edit', 15)}</button>` : ''}${l.responsavelNome ? `<div class="resp">${l.responsavelUid === app.user.uid ? 'Sua área' : 'Responsável: ' + esc(l.responsavelNome)}</div>` : ''}<div class="tile-f"><b>${fmtNum(counts[i])}</b> ativos ${locBadge(l.status)}</div></a>`).join('')
    || '<div class="empty">Nenhum local cadastrado neste centro de custo. Use "Novo local" para cadastrar onde você está.</div>'}</div>`;
  const re = () => listLocais(view, app, centro, alive);
  $('#novoL').onclick = async () => { if (await localForm(app, centro)) re(); };
  if (!app.isGerente()) return;
  $('#editC').onclick = async () => { if (await centroForm(app, centro)) app.go('coleta'); };
  $$('[data-el]', view).forEach((b) => (b.onclick = async (e) => { e.preventDefault(); e.stopPropagation(); if (await localForm(app, centro, locais.find((l) => l.id === b.dataset.el))) re(); }));
  $('#atrib').onclick = async () => {
    const tecs = await tecnicosAtivos(app);
    const opts = (sel) => `<option value="">Ninguém</option>${tecs.map((u) => `<option value="${esc(u.id)}" ${sel === u.id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}`;
    const ok = await modal(`Atribuir locais de ${esc(centro.nome)}`, `<p class="muted">Escolha o técnico responsável por cada local. Ele vê o local destacado como "Sua área" na coleta.</p>
      <div class="atrib-all"><span>Todos os locais para</span><select id="aall">${opts('')}</select><button type="button" class="btn sm" id="aok">Aplicar a todos</button></div>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Local</th><th>Ativos</th><th>Técnico responsável</th></tr></thead><tbody>
      ${locais.map((l, i) => `<tr><td><b>${esc(l.nome)}</b>${l.pavimento ? `<br><span class="muted small">${esc(l.pavimento)}</span>` : ''}</td><td>${fmtNum(counts[i])}</td><td><select class="ar" data-id="${esc(l.id)}">${opts(l.responsavelUid)}</select></td></tr>`).join('')}
      </tbody></table></div>`, {
      wide: true,
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        let n = 0;
        for (const s of $$('.ar', w)) {
          const l = locais.find((x) => x.id === s.dataset.id), u = tecs.find((x) => x.id === s.value);
          if ((l.responsavelUid || '') === (u?.id || '')) continue;
          await app.db.set(app.invPath(`locais/${l.id}`), { responsavelUid: u?.id || '', responsavelNome: u?.nome || '' }); n++;
        }
        await getLocais(app, null, true);
        toast(n ? `${n} local(is) atribuído(s).` : 'Nada mudou.'); return true;
      } }],
      onOpen: (w) => ($('#aok', w).onclick = () => $$('.ar', w).forEach((s) => (s.value = $('#aall', w).value))),
    });
    if (ok) re();
  };
}

async function localView(view, app, centro, local, alive) {
  const ativos = (await app.db.list(app.invPath('ativos'), { where: [['localId', '==', local.id]] }))
    .sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  if (!alive()) return;
  const inv = await getInventario(app);
  const exclLocal = (await getExcluidos(app).catch(() => [])).filter((x) => !x.centroId || (x.centroId === centro.id && (!x.localId || x.localId === local.id)));
  const finalizado = stInv(inv) === 'finalizado';
  const fechado = local.status === 'fechado';
  const pode = !finalizado && (!fechado || app.isGerente());
  view.innerHTML = `
  <div class="crumbs"><a href="#/coleta">Centros</a> › <a href="#/coleta/${encodeURIComponent(centro.id)}">${esc(centro.nome)}</a> › <b>${esc(local.nome)}</b></div>
  <div class="local-head">
    <div><div class="lh-t">${esc(local.nome)} ${locBadge(local.status)}</div><div class="muted">${fmtNum(ativos.length)} ativos coletados neste local</div></div>
    <div class="row-actions">
      ${pode ? `<button class="btn primary big" id="novo">${icon('plus', 18)} Novo ativo</button>` : ''}
      ${finalizado ? '' : fechado ? (app.isGerente() ? '<button class="btn" id="reabrir">Reabrir local</button>' : '') : '<button class="btn" id="fechar">Fechar local</button>'}
    </div>
  </div>
  ${exclLocal.length ? `<a class="note naoinv" href="#/naoinventariar/${encodeURIComponent(centro.id)}">${icon('ban', 18)} <span><b>Não inventariar aqui:</b> ${exclLocal.slice(0, 4).map((x) => esc(x.nome)).join(', ')}${exclLocal.length > 4 ? ` e mais ${exclLocal.length - 4}` : ''}. Toque para ver as fotos.</span></a>` : ''}
  ${finalizado ? '<div class="note warn">Este inventário está finalizado: novas coletas e alterações estão bloqueadas.</div>' : fechado && !app.isGerente() ? '<div class="note">Este local foi fechado. Para incluir ou alterar ativos, peça à coordenação para reabrir.</div>' : ''}
  <div class="list">${ativos.map((a) => `
    <div class="li" data-p="${esc(a.plaqueta)}">
      <div class="li-main"><div class="li-t"><b>${esc(a.plaqueta)}</b> · ${esc(a.nome)} ${a.principal ? `<span class="badge info">sub-item de ${esc(a.principal)}</span>` : ''}</div>
        <div class="li-s">${esc([a.detalhe, a.marca, a.modelo].filter(Boolean).join(' · '))}${a.numAntigo ? ` · Nº antigo ${esc(a.numAntigo)}` : ''} · Estado ${esc(a.estado)} ${a.temFoto ? '' : '· <span class="warn-t">sem foto</span>'}</div></div>
      <div class="li-r">${stBadge(a.status)}
        ${pode ? `<button class="btn sm" data-act="edit">Editar</button><button class="btn sm" data-act="sub">Sub-item</button><button class="btn sm" data-act="rep">Replicar</button>` : ''}
        ${app.isGerente() ? '<button class="btn sm danger" data-act="del">Excluir</button>' : ''}</div>
    </div>`).join('') || '<div class="empty">Nenhum ativo coletado neste local ainda.</div>'}</div>`;

  const reload = () => localView(view, app, centro, local, alive);
  const nb = $('#novo');
  if (nb) nb.onclick = () => openAtivoForm(app, { centro, local, onSaved: reload });
  const fb = $('#fechar');
  if (fb) fb.onclick = async () => {
    if (!(await confirmBox('Fechar local', `Deseja fechar o local ${local.nome}? Confira antes se todos os bens foram plaquetados e cadastrados e se os dados foram enviados.`, 'Fechar local'))) return;
    await app.db.set(app.invPath(`locais/${local.id}`), { status: 'fechado', fechadoPor: app.profile.nome, fechadoEm: nowISO() });
    local.status = 'fechado'; await getLocais(app, null, true); toast('Local fechado.'); reload();
  };
  const rb = $('#reabrir');
  if (rb) rb.onclick = async () => { await app.db.set(app.invPath(`locais/${local.id}`), { status: 'andamento' }); local.status = 'andamento'; await getLocais(app, null, true); reload(); };
  if (!fechado && ativos.length && local.status !== 'andamento') { app.db.set(app.invPath(`locais/${local.id}`), { status: 'andamento' }).catch(() => {}); local.status = 'andamento'; }

  $$('[data-act]', view).forEach((b) => (b.onclick = async () => {
    const a = ativos.find((x) => x.plaqueta === b.closest('.li').dataset.p);
    const act = b.dataset.act;
    if (act === 'edit') openAtivoForm(app, { centro, local, ativo: a, onSaved: reload });
    if (act === 'sub') openAtivoForm(app, { centro, local, principal: a.plaqueta, preset: { estado: a.estado }, onSaved: reload });
    if (act === 'del') {
      if (!(await confirmBox('Excluir ativo', `Excluir o ativo ${a.plaqueta} (${a.nome})? Esta ação não pode ser desfeita.`, 'Excluir', 'danger'))) return;
      await deleteAtivo(app, a); toast('Ativo excluído.'); reload();
    }
    if (act === 'rep') replicar(app, a, reload);
  }));
}

async function replicar(app, a, done) {
  const sug = nextPlaqueta(a.plaqueta);
  const r = await modal(`Replicar ativo ${a.plaqueta}`, `<form id="rf">
    <p class="muted">Cria cópias deste ativo (nome, detalhe, marca, modelo, dimensão, tipo, estado e foto do bem) para bens <b>idênticos</b> no mesmo local. Nº antigo e nº de série não são copiados.</p>
    <div class="g2"><label>Quantidade de cópias<input name="qtd" type="number" min="1" max="200" value="1"></label>
    <label>Primeira plaqueta<input name="ini" value="${esc(sug)}" style="text-transform:uppercase"></label></div>
    <p class="muted">As plaquetas seguintes são numeradas em sequência. Confira se correspondem às etiquetas coladas.</p>
    <div class="err" id="rerr"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Replicar', cls: 'primary', onClick: async (w) => {
      const f = formData($('#rf', w));
      const qtd = Math.min(200, Math.max(1, parseInt(f.qtd, 10) || 0));
      if (!f.ini || !/\d+$/.test(f.ini)) { $('#rerr', w).textContent = 'A primeira plaqueta precisa terminar em número.'; return false; }
      const pls = Array.from({ length: qtd }, (_, i) => (i === 0 ? docId(f.ini) : nextPlaqueta(docId(f.ini), i)));
      const exist = (await Promise.all(pls.map((p) => app.db.get(app.invPath(`ativos/${p}`))))).filter(Boolean).map((x) => x.plaqueta);
      if (exist.length) { $('#rerr', w).textContent = `Já cadastradas: ${exist.join(', ')}`; return false; }
      const foto = a.temFoto ? (await app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`)))?.data : null;
      const fotos = foto ? { data: foto } : null;
      const base = { ...a }; for (const k of ['id', 'plaqueta', 'numAntigo', 'serie', 'baseId', 'valorContabil', 'conciliadoManual', 'status', 'criadoEm', 'criadoPor', 'criadoPorNome', 'dia', 'temFoto', 'temFoto2']) delete base[k];
      for (const p of pls) await saveAtivo(app, { ...base, plaqueta: p, numAntigo: '', serie: '', replicaDe: a.plaqueta }, null, fotos);
      toast(`${qtd} cópia(s) criada(s): ${pls[0]} a ${pls[pls.length - 1]}.`);
      return true;
    } }],
  });
  if (r) done();
}
