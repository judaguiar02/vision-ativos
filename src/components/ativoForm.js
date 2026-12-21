// Formulário de cadastro/edição de ativo (usado na coleta e na base inventariada)
import { $, $$, esc, modal, confirmBox, toast, formData, compressImage, getPosition, ESTADOS, docId } from '../util.js';
import { saveAtivo, findBase, getInventario, nextPlaqueta } from '../services.js';
import { scanCode } from './scanner.js';

const CLASSES = ['Móveis e utensílios', 'Equipamentos de informática', 'Máquinas e equipamentos', 'Instalações', 'Veículos', 'Ferramentas', 'Outros'];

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
  let foto = null;           // nova foto (dataURL)
  let fotoAtual = null;      // foto existente
  let pos = a.lat ? { lat: a.lat, lng: a.lng } : null;
  const fotoObrig = inv.fotoObrigatoria !== false;
  const demo = app.db.mode === 'demo';

  const body = `
  <form id="af" class="aform" autocomplete="off">
    <div class="af-ctx"><span>${esc(opts.centro?.nome || a.centroNome || '')}</span> › <b>${esc(opts.local?.nome || a.localNome || '')}</b>
      ${opts.principal ? `<div class="badge info">Sub-item da plaqueta ${esc(opts.principal)}</div>` : ''}</div>
    <fieldset><legend>Identificação</legend>
      <label>Plaqueta (nº novo) *<div class="inrow"><input name="plaqueta" required value="${v('plaqueta')}" inputmode="text" style="text-transform:uppercase"><button type="button" class="btn scan" data-scan="plaqueta" title="Ler código">▥</button></div></label>
      <label>Nº antigo (patrimônio do cliente)<div class="inrow"><input name="numAntigo" value="${v('numAntigo')}" style="text-transform:uppercase"><button type="button" class="btn scan" data-scan="numAntigo" title="Ler código">▥</button><button type="button" class="btn" id="buscar">Buscar</button></div></label>
      <div id="baseInfo"></div>
      <div class="g2">
        <label>Nº de série<div class="inrow"><input name="serie" value="${v('serie')}"><button type="button" class="btn scan" data-scan="serie" title="Ler código">▥</button></div></label>
        <label>TAG<input name="tag" value="${v('tag')}"></label>
      </div>
    </fieldset>
    <fieldset><legend>Descrição</legend>
      <label>Nome do ativo *<input name="nome" required value="${v('nome')}" placeholder="Ex.: ARMÁRIO" style="text-transform:uppercase"></label>
      <label>Detalhe<input name="detalhe" value="${v('detalhe')}" placeholder="Ex.: MADEIRA 2 PORTAS 1 GAVETA"></label>
      <div class="g2">
        <label>Marca<input name="marca" value="${v('marca')}"></label>
        <label>Modelo<input name="modelo" value="${v('modelo')}"></label>
      </div>
      <div class="g2">
        <label>Dimensão / capacidade<input name="dimensao" value="${v('dimensao')}" placeholder="L x P x A (cm)"></label>
        <label>Classe do ativo<input name="classe" list="classes" value="${v('classe')}"><datalist id="classes">${CLASSES.map((c) => `<option value="${c}">`).join('')}</datalist></label>
      </div>
      <label>Estado de conservação *<select name="estado" required><option value="">Selecione…</option>${ESTADOS.map(([k, t]) => `<option value="${k}" ${(a.estado || pre.estado) === k ? 'selected' : ''}>${k} — ${t}</option>`).join('')}</select></label>
      <label>Observação<input name="obs" value="${v('obs')}"></label>
      <label class="chk"><input type="checkbox" name="duvida" ${a.duvida ? 'checked' : ''}> Marcar como dúvida (precisa de análise)</label>
    </fieldset>
    <fieldset><legend>Foto ${fotoObrig ? '*' : ''} e localização</legend>
      <div class="foto-box"><div class="foto-prev" id="fprev">${a.temFoto ? 'Carregando foto…' : 'Sem foto'}</div>
        <label class="btn">📷 ${a.temFoto ? 'Trocar foto' : 'Tirar foto'}<input type="file" accept="image/*" capture="environment" id="fin" hidden></label></div>
      <div class="gps" id="gps">${pos ? `GPS: ${pos.lat}, ${pos.lng}` : 'Obtendo localização GPS…'}</div>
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
        if (code) { $(`[name=${b.dataset.scan}]`, w).value = code; if (b.dataset.scan === 'numAntigo') buscar(w); }
      }));
      $('#buscar', w).onclick = () => buscar(w);
      $('#fin', w).onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        foto = await compressImage(f, demo ? 480 : 1024, demo ? 0.6 : 0.72);
        $('#fprev', w).innerHTML = `<img src="${foto}" alt="Foto do ativo">`;
      };
      if (a.temFoto) {
        app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`)).then((f) => {
          fotoAtual = f?.data || null;
          $('#fprev', w).innerHTML = fotoAtual ? `<img src="${fotoAtual}" alt="Foto do ativo">` : 'Foto indisponível offline';
        }).catch(() => {});
      }
      if (!pos) getPosition().then((p) => { pos = p; const g = $('#gps', w); if (g) g.textContent = p ? `GPS: ${p.lat}, ${p.lng}` : 'Localização GPS indisponível (verifique a permissão)'; });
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
    box.innerHTML = `<div class="note ok">Encontrado na base do cliente: <b>${esc(b.descricao || '')}</b>${b.centro ? ` — ${esc(b.centro)}` : ''}${b.local ? ` / ${esc(b.local)}` : ''}. Confira os dados com o bem físico.</div>`;
    const nome = $('[name=nome]', w);
    if (!nome.value && b.descricao) nome.value = b.descricao.toUpperCase();
  }

  async function submit(w, mode) {
    const f = formData($('#af', w));
    const err = $('#aerr', w);
    err.textContent = '';
    if (!f.plaqueta) { err.textContent = 'Informe a plaqueta.'; return false; }
    if (!f.nome) { err.textContent = 'Informe o nome do ativo.'; return false; }
    if (!f.estado) { err.textContent = 'Selecione o estado de conservação.'; return false; }
    if (fotoObrig && !foto && !a.temFoto) { err.textContent = 'Tire a foto do ativo.'; return false; }
    const pl = docId(f.plaqueta);
    if (inv.faixaIni && inv.faixaFim && /^\d+$/.test(pl)) {
      const n = Number(pl);
      if (n < Number(inv.faixaIni) || n > Number(inv.faixaFim)) {
        if (!(await confirmBox('Plaqueta fora da faixa', `A plaqueta ${pl} está fora da faixa do inventário (${inv.faixaIni} a ${inv.faixaFim}). Gravar mesmo assim?`, 'Gravar mesmo assim'))) return false;
      }
    }
    const up = (s) => (s || '').toUpperCase();
    const data = {
      plaqueta: pl, numAntigo: up(f.numAntigo), serie: up(f.serie), tag: up(f.tag), nome: up(f.nome), detalhe: up(f.detalhe),
      marca: up(f.marca), modelo: up(f.modelo), dimensao: up(f.dimensao), classe: f.classe, estado: f.estado, obs: f.obs, duvida: !!f.duvida,
      centroId: opts.centro?.id || a.centroId, centroNome: opts.centro?.nome || a.centroNome,
      localId: opts.local?.id || a.localId, localNome: opts.local?.nome || a.localNome,
      principal: opts.principal || a.principal || null,
      lat: pos?.lat ?? null, lng: pos?.lng ?? null,
    };
    try {
      const saved = await saveAtivo(app, data, editing ? a : null, foto);
      toast(`Ativo ${saved.plaqueta} gravado${saved.status === 'L' ? ' e conciliado com a base do cliente' : ''}.`);
      if (mode === 'next') resultNext = { saved, next: { plaqueta: nextPlaqueta(saved.plaqueta), nome: '', estado: '' } };
      return saved;
    } catch (e) { err.textContent = e.message || 'Erro ao gravar.'; return false; }
  }

  if (resultNext && res) {
    // "Salvar e próximo": reabre com a próxima plaqueta sugerida
    setTimeout(() => openAtivoForm(app, { ...opts, ativo: null, preset: resultNext.next }).then((r) => opts.onSaved && opts.onSaved(r)), 0);
  }
  if (res && opts.onSaved) opts.onSaved(res);
  return res;
}
