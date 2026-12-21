// Formulário de cadastro/edição de ativo (usado na coleta e na base inventariada)
import { $, $$, esc, modal, confirmBox, toast, formData, compressImage, getPosition, ESTADOS, docId } from '../util.js';
import { saveAtivo, findBase, getInventario, nextPlaqueta, checkFaixa, getTipos, getCatalogo, getFaixas, getCentros, getLocais, plaquetaSugerida } from '../services.js';
import { icon } from '../icons.js';
import { scanCode } from './scanner.js';

const CLASSES = ['MÓVEIS E UTENSÍLIOS', 'EQUIPAMENTOS DE INFORMÁTICA', 'MÁQUINAS E EQUIPAMENTOS', 'INSTALAÇÕES', 'VEÍCULOS', 'FERRAMENTAS', 'BENFEITORIAS', 'OUTROS'];

/**
 * Abre o formulário. opts: { centro, local, ativo (edição), principal (sub-item), preset }
 * Resolve com o ativo gravado ou null.
 */
export async function openAtivoForm(app, opts) {
  const inv = await getInventario(app);
  const a = opts.ativo || {};
  const pre = opts.preset || {};
  const v = (k) => esc(a[k] ?? pre[k] ?? '');
  const editing = !!opts.ativo;
  const tipos = await getTipos(app);
  const cat = await getCatalogo(app);
  const loc = opts.local || {};
  let foto = null, foto2 = null; // novas fotos (dataURL): bem e plaqueta
  let pos = a.lat ? { lat: a.lat, lng: a.lng } : null;
  const web = opts.origem === 'web'; // lançado pelo sistema (escritório), não pelo celular em campo
  const fotoObrig = inv.fotoObrigatoria !== false && !(web && app.isGerente());
  const foto2Obrig = !!inv.fotoPlaquetaObrigatoria && !(web && app.isGerente());
  const tecnico = app.profile.perfil === 'tecnico';
  const meusLotes = tecnico ? (await getFaixas(app)).filter((f) => f.uid === app.user.uid) : [];
  if (!editing && !pre.plaqueta && !opts.principal && tecnico) pre.plaqueta = await plaquetaSugerida(app).catch(() => '');
  const demo = app.db.mode === 'demo';

  const body = `
  <form id="af" class="aform" autocomplete="off">
    <div class="af-ctx">${icon('map', 14)} <span>${esc(opts.centro?.nome || a.centroNome || '')}</span> › <b>${esc(loc.nome || a.localNome || '')}</b>${(loc.pavimento || a.pavimento) ? ` · ${esc(loc.pavimento || a.pavimento)}` : ''}${(loc.processo || a.processo) ? ` · ${esc(loc.processo || a.processo)}` : ''}
      ${web ? `<div class="badge info">Lançamento pelo sistema</div>` : ''}${opts.principal ? `<div class="badge info">Sub-item da plaqueta ${esc(opts.principal)}</div>` : ''}</div>
    <fieldset><legend>Identificação</legend>
      <label>Plaqueta (nº novo) *<div class="inrow"><input name="plaqueta" required value="${v('plaqueta')}" inputmode="text" style="text-transform:uppercase"><button type="button" class="btn scan" data-scan="plaqueta" title="Ler código">${icon('coleta')}</button></div></label>
      ${tecnico ? `<div class="lote-info">${icon(inv.faixaBloqueio ? 'lock' : 'hash', 14)} ${meusLotes.length ? `Seus lotes: ${meusLotes.map((f) => `<b>${esc(f.ini)}</b> a <b>${esc(f.fim)}</b>`).join(', ')}` : 'Você ainda não recebeu lote de plaquetas.'}${inv.faixaBloqueio ? ' · só é possível gravar plaquetas dos seus lotes' : ''}</div>` : ''}
      <label>Nº antigo (patrimônio do cliente)<div class="inrow"><input name="numAntigo" value="${v('numAntigo')}" style="text-transform:uppercase"><button type="button" class="btn scan" data-scan="numAntigo" title="Ler código">${icon('coleta')}</button><button type="button" class="btn" id="buscar">Buscar</button></div></label>
      <div id="baseInfo"></div>
      <div class="g2">
        <label>Nº de série<div class="inrow"><input name="serie" value="${v('serie')}"><button type="button" class="btn scan" data-scan="serie" title="Ler código">${icon('coleta')}</button></div></label>
        <label>TAG<input name="tag" value="${v('tag')}"></label>
      </div>
    </fieldset>
    <fieldset><legend>Descrição</legend>
      ${tipos.length ? `<label>Tipo do ativo<select name="tipoId" id="tipoSel"><option value="">— Geral —</option>${tipos.map((t) => `<option value="${t.id}" ${(a.tipoId || pre.tipoId) === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : ''}
      <label>Descrição simples (padronizada) *<input name="nome" required list="dl-nomes" value="${v('nome')}" placeholder="Ex.: ARMÁRIO" style="text-transform:uppercase"></label>
      <datalist id="dl-nomes">${(cat.nomes || []).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>Descrição completa<input name="detalhe" value="${v('detalhe')}" placeholder="Ex.: ARMÁRIO DE AÇO 2 PORTAS 1 GAVETA CINZA"></label>
      <div class="g2">
        <label>Marca<input name="marca" list="dl-marcas" value="${v('marca')}" style="text-transform:uppercase"></label>
        <label>Modelo<input name="modelo" list="dl-modelos" value="${v('modelo')}" style="text-transform:uppercase"></label>
      </div>
      <datalist id="dl-marcas">${Object.keys(cat.marcas || {}).sort().map((m) => `<option value="${esc(m)}">`).join('')}</datalist><datalist id="dl-modelos"></datalist>
      <div class="g2">
        <label>Dimensão / capacidade<input name="dimensao" value="${v('dimensao')}" placeholder="L x P x A (cm) ou capacidade"></label>
        <label>Conta contábil / classe<input name="classe" list="classes" value="${v('classe')}" style="text-transform:uppercase"><datalist id="classes">${[...new Set([...CLASSES, ...(cat.contas || [])])].map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
      </div>
      <div class="g2">
        <label>Idade aparente (anos)<input name="idadeAparente" type="number" min="0" max="99" inputmode="numeric" value="${v('idadeAparente')}"></label>
        <label>Quantidade<input name="quantidade" type="number" min="1" inputmode="numeric" value="${esc(a.quantidade ?? pre.quantidade ?? 1)}"></label>
      </div>
      <label>Estado de conservação *<select name="estado" required><option value="">Selecione…</option>${ESTADOS.map(([k, t]) => `<option value="${k}" ${(a.estado || pre.estado) === k ? 'selected' : ''}>${k} — ${t}</option>`).join('')}</select></label>
 <div id="attrs"></div>
      <label>Observação<input name="obs" value="${v('obs')}"></label>
      <label class="chk"><input type="checkbox" name="duvida" ${a.duvida ? 'checked' : ''}> Marcar como dúvida (precisa de análise)</label>
    </fieldset>
    <fieldset><legend>Fotos e localização</legend>
      <div class="fotos2">
        <div class="foto-box"><div class="foto-prev" id="fprev">${a.temFoto ? 'Carregando…' : 'Sem foto'}</div>
          <label class="btn">${icon('camera')} Foto do bem ${fotoObrig ? '*' : ''}<input type="file" accept="image/*" capture="environment" id="fin" hidden></label></div>
        <div class="foto-box"><div class="foto-prev" id="fprev2">${a.temFoto2 ? 'Carregando…' : 'Sem foto'}</div>
          <label class="btn">${icon('camera')} Foto da plaqueta ${foto2Obrig ? '*' : ''}<input type="file" accept="image/*" capture="environment" id="fin2" hidden></label></div>
      </div>
      ${web ? (fotoObrig ? '' : '<p class="muted small">No lançamento pelo sistema as fotos são opcionais.</p>') : `<div class="gps" id="gps">${pos ? `GPS: ${pos.lat}, ${pos.lng}` : 'Obtendo localização GPS…'}</div>`}
    </fieldset>
    <div class="err" id="aerr"></div>
  </form>`;

  const actions = [{ label: 'Cancelar', value: null }];
  if (!editing) actions.push({ label: 'Salvar e próximo', cls: '', onClick: (w) => submit(w, 'next') });
  actions.push({ label: editing ? 'Salvar alterações' : 'Salvar', cls: 'primary', onClick: (w) => submit(w, 'close') });

  let resultNext = null;
  const res = await modal(editing ? `Editar ativo ${a.plaqueta}` : opts.principal ? 'Novo sub-item' : 'Novo ativo', body, {
    wide: true, actions,
    onOpen: async (w) => {
      $$('[data-scan]', w).forEach((b) => (b.onclick = async () => {
        const code = await scanCode();
        if (code) { const el = $(`[name=${b.dataset.scan}]`, w); el.value = code; if (b.dataset.scan === 'numAntigo') buscar(w); else el.dispatchEvent(new Event('change')); }
      }));
      $('#buscar', w).onclick = () => buscar(w);
      const fillModelos = () => { const m = $('[name=marca]', w).value.trim().toUpperCase(); $('#dl-modelos', w).innerHTML = ((cat.marcas || {})[m] || []).map((x) => `<option value="${esc(x)}">`).join(''); };
      $('[name=marca]', w).addEventListener('input', fillModelos); fillModelos();
      const pick = (inp, prev, set) => ($(inp, w).onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const d = await compressImage(f, demo ? 480 : 1024, demo ? 0.6 : 0.72);
        set(d);
        $(prev, w).innerHTML = `<img src="${d}" alt="Foto">`;
      });
      pick('#fin', '#fprev', (d) => (foto = d));
      pick('#fin2', '#fprev2', (d) => (foto2 = d));
      if (a.temFoto || a.temFoto2) {
        app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`)).then((f) => {
          if (a.temFoto && !foto) $('#fprev', w).innerHTML = f?.data ? `<img src="${f.data}" alt="Foto do bem">` : 'Indisponível offline';
          if (a.temFoto2 && !foto2) $('#fprev2', w).innerHTML = f?.data2 ? `<img src="${f.data2}" alt="Foto da plaqueta">` : 'Indisponível offline';
        }).catch(() => {});
      }
      const renderAttrs = () => {
        const t = tipos.find((x) => x.id === $('#tipoSel', w)?.value);
        const vals = { ...(a.atributos || {}) };
        $$('[data-attr]', w).forEach((i) => (vals[i.dataset.attr] = i.value));
        $('#attrs', w).innerHTML = t && t.campos?.length ? `<div class="attrs-box"><div class="attrs-t">Dados de ${esc(t.nome)}</div><div class="g2">${t.campos.map((c) => `<label>${esc(c.nome)}${c.obrigatorio ? ' *' : ''}<input data-attr="${esc(c.nome)}" data-req="${c.obrigatorio ? 1 : ''}" value="${esc(vals[c.nome] || '')}"></label>`).join('')}</div></div>` : '';
      };
      if ($('#tipoSel', w)) { $('#tipoSel', w).onchange = renderAttrs; renderAttrs(); }
      if (pre.numAntigo && !editing) buscar(w);
      // reinventário: se a plaqueta colada já existe na base (inventário anterior), puxa os dados sozinho
      $('[name=plaqueta]', w).addEventListener('change', async (ev) => {
        const na = $('[name=numAntigo]', w);
        const p = ev.target.value.trim();
        if (editing || na.value.trim() || !p) return;
        const b = await findBase(app, p).catch(() => null);
        // só vale para itens vindos de inventário anterior: no 1º inventário a plaqueta nova pode coincidir com o patrimônio antigo do cliente
        if (b && !b.encontrado && b.origem) { na.value = b.numAntigo; buscar(w); }
      });
      if (!pos && !web) getPosition().then((p) => { pos = p; const g = $('#gps', w); if (g) g.textContent = p ? `GPS: ${p.lat}, ${p.lng}` : 'Localização GPS indisponível (verifique a permissão)'; });
      setTimeout(() => $(editing ? '[name=nome]' : '[name=plaqueta]', w)?.focus(), 50);
    },
  });

  async function buscar(w) {
    const n = $('[name=numAntigo]', w).value.trim();
    const box = $('#baseInfo', w);
    if (!n) { box.innerHTML = '<div class="note">Digite ou leia o nº antigo para buscar na base do cliente.</div>'; return; }
    const b = await findBase(app, n);
    if (!b) { box.innerHTML = '<div class="note warn">Nº antigo não encontrado na base do cliente. O ativo será gravado como <b>Incluído</b> (sobra física).</div>'; return; }
    if (b.encontrado && b.ativoId !== docId(a.plaqueta)) { box.innerHTML = `<div class="note err">Este patrimônio já foi conciliado com a plaqueta <b>${esc(b.ativoId)}</b>. Verifique antes de continuar.</div>`; return; }
    // preenche cada campo vazio da ficha com o dado da base (inventário anterior ou razão contábil)
    const mapa = [['nome', b.descricao, 'descrição simples'], ['detalhe', b.descricaoCompleta, 'descrição completa'], ['marca', b.marca, 'marca'], ['modelo', b.modelo, 'modelo'],
      ['serie', b.serie, 'série'], ['tag', b.tag, 'TAG'], ['dimensao', b.dimensao || b.capacidade, 'dimensão'], ['classe', b.conta, 'conta contábil'],
      ['idadeAparente', b.idadeAparente, 'idade aparente'], ['quantidade', b.quantidade, 'quantidade']];
    const feitos = [];
    for (const [campo, val, rot] of mapa) {
      const el = $(`[name=${campo}]`, w);
      if (!el || val === undefined || val === null || val === '') continue;
      if (el.value && !(campo === 'quantidade' && el.value === '1')) continue;
      el.value = typeof val === 'string' ? val.toUpperCase() : val; feitos.push(rot);
    }
    if (b.tipoId && $('[name=tipoId]', w) && !$('[name=tipoId]', w).value) { const t = $('[name=tipoId]', w); t.value = b.tipoId; t.dispatchEvent(new Event('change')); }
    $('[name=marca]', w)?.dispatchEvent(new Event('input'));
    box.innerHTML = `<div class="note ok">Encontrado na base: <b>${esc(b.descricao || '')}</b>${b.centro ? ` — ${esc(b.centro)}` : ''}${b.local ? ` / ${esc(b.local)}` : ''}${b.origem ? ` <span class="muted">(${esc(b.origem)})</span>` : ''}.
      ${feitos.length ? `<br>Preenchido: ${esc(feitos.join(', '))}.` : ''} Confira com o bem físico e corrija o que mudou.</div>`;
  }

  async function submit(w, mode) {
    const f = formData($('#af', w));
    const err = $('#aerr', w);
    err.textContent = '';
    if (!f.plaqueta) { err.textContent = 'Informe a plaqueta.'; return false; }
    if (!f.nome) { err.textContent = 'Informe o nome do ativo.'; return false; }
    if (!f.estado) { err.textContent = 'Selecione o estado de conservação.'; return false; }
    if (fotoObrig && !foto && !a.temFoto) { err.textContent = 'Tire a foto do bem.'; return false; }
    if (foto2Obrig && !foto2 && !a.temFoto2) { err.textContent = 'Tire a foto da plaqueta.'; return false; }
    const atributos = {};
    let faltou = '';
    $$('[data-attr]', w).forEach((i) => { const v = i.value.trim().toUpperCase(); if (v) atributos[i.dataset.attr] = v; else if (i.dataset.req) faltou = faltou || i.dataset.attr; });
    if (faltou) { err.textContent = `Preencha o campo ${faltou}.`; return false; }
    const pl = docId(f.plaqueta);
    if (!editing || docId(a.plaqueta) !== pl) {
      const { avisos, bloqueio } = await checkFaixa(app, pl);
      if (bloqueio) { err.textContent = bloqueio; toast(bloqueio, 'warn', 6000); err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return false; }
      if (avisos.length && !(await confirmBox('Confira a plaqueta', avisos.join(' ') + ' Gravar mesmo assim?', 'Gravar mesmo assim'))) return false;
    }
    const tipo = tipos.find((t) => t.id === f.tipoId);
    const up = (s) => (s || '').toUpperCase();
    const data = {
      plaqueta: pl, numAntigo: up(f.numAntigo), serie: up(f.serie), tag: up(f.tag), nome: up(f.nome), detalhe: up(f.detalhe),
      marca: up(f.marca), modelo: up(f.modelo), dimensao: up(f.dimensao), classe: up(f.classe), estado: f.estado, obs: f.obs, duvida: !!f.duvida,
      centroId: opts.centro?.id || a.centroId, centroNome: opts.centro?.nome || a.centroNome,
      localId: opts.local?.id || a.localId, localNome: opts.local?.nome || a.localNome,
      principal: opts.principal || a.principal || null,
      tipoId: tipo?.id || null, tipo: tipo?.nome || '', atributos,
      idadeAparente: f.idadeAparente ? Number(f.idadeAparente) : null, quantidade: Math.max(1, Number(f.quantidade) || 1),
      pavimento: loc.pavimento || a.pavimento || '', processo: loc.processo || a.processo || '', situacao: a.situacao || 'ativo',
      lat: pos?.lat ?? null, lng: pos?.lng ?? null,
    };
    if (!editing) data.origem = web ? 'web' : 'app';
    try {
      const saved = await saveAtivo(app, data, editing ? a : null, foto || foto2 ? { data: foto, data2: foto2 } : null);
      toast(`Ativo ${saved.plaqueta} gravado${saved.status === 'L' ? ' e conciliado com a base do cliente' : ''}.`);
      if (mode === 'next') resultNext = { saved, next: { plaqueta: nextPlaqueta(saved.plaqueta), nome: '', estado: '', tipoId: saved.tipoId || '' } };
      return saved;
    } catch (e) { err.textContent = e.message || 'Erro ao gravar.'; return false; }
  }

  if (resultNext && res) {
    // "Salvar e próximo": reabre com a próxima plaqueta sugerida
    setTimeout(() => openAtivoForm(app, { ...opts, ativo: null, preset: { ...resultNext.next, numAntigo: '' } }).then((r) => opts.onSaved && opts.onSaved(r)), 0);
  }
  if (res && opts.onSaved) opts.onSaved(res);
  return res;
}


/**
 * Lançamento pelo sistema (sem estar no local): escolhe centro e local e abre a ficha.
 * preset pode vir de um item da base do cliente (nº antigo, descrição, marca…).
 */
export async function lancarAtivo(app, preset = {}, dica = {}) {
  const centros = await getCentros(app, true);
  const locais = await getLocais(app, null, true);
  if (!centros.length) { toast('Cadastre ao menos um centro de custo e um local antes de lançar ativos.', 'warn'); return null; }
  const norm = (x) => String(x || '').trim().toUpperCase();
  const cIni = centros.find((c) => c.id === dica.centroId) || centros.find((c) => norm(c.nome) === norm(dica.centro) || norm(c.codigo) === norm(dica.centro)) || centros[0];
  let escolha = null;
  const ok = await modal('Lançar ativo pelo sistema', `<form id="lf">
    <p class="muted">Escolha onde o ativo está. A ficha abre em seguida${preset.numAntigo ? ` com os dados do patrimônio <b>${esc(preset.numAntigo)}</b> da base do cliente` : ''}.</p>
    <label>Centro de custo *<select name="c">${centros.map((c) => `<option value="${esc(c.id)}" ${c.id === cIni.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
    <label>Local *<select name="l"></select></label><div class="err" id="le"></div></form>`, {
    actions: [{ label: 'Cancelar', value: null }, { label: 'Continuar', cls: 'primary', onClick: (w) => {
      const c = centros.find((x) => x.id === $('[name=c]', w).value), l = locais.find((x) => x.id === $('[name=l]', w).value);
      if (!c || !l) { $('#le', w).textContent = 'Este centro ainda não tem locais. Cadastre um local primeiro.'; return false; }
      escolha = { centro: c, local: l }; return true;
    } }],
    onOpen: (w) => {
      const fill = () => {
        const cid = $('[name=c]', w).value, ls = locais.filter((l) => l.centroId === cid);
        const lIni = ls.find((l) => l.id === dica.localId) || ls.find((l) => norm(l.nome) === norm(dica.local)) || ls[0];
        $('[name=l]', w).innerHTML = ls.map((l) => `<option value="${esc(l.id)}" ${l === lIni ? 'selected' : ''}>${esc(l.nome)}${l.status === 'fechado' ? ' (fechado)' : ''}</option>`).join('') || '<option value="">— sem locais —</option>';
      };
      $('[name=c]', w).onchange = fill; fill();
    },
  });
  if (!ok || !escolha) return null;
  return openAtivoForm(app, { ...escolha, preset, origem: 'web' });
}
