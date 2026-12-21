import { $, $$, esc, toast, docId, nowISO, fmtNum, fmtMoney, download } from '../util.js';
import { icon } from '../icons.js';
import { getCentros, getLocais, listAll, listAllPath, getInventario, clearCache } from '../services.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pick = (row, keys) => { for (const k of Object.keys(row)) if (keys.includes(norm(k))) return row[k]; return ''; };
const toNum = (v) => { if (typeof v === 'number') return v; const s = String(v || '').replace(/[R$\s]/g, ''); if (!s) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isNaN(n) ? null : n; };

// Campos aceitos em cada planilha: [campo, rótulo no modelo, nomes de coluna reconhecidos (normalizados)]
const CAMPOS_BASE = [
  ['numAntigo', 'Nº Patrimônio', ['npatrimonio', 'patrimonio', 'numeropatrimonio', 'numerodopatrimonio', 'numantigo', 'nantigo', 'etiquetaantiga', 'plaquetaantiga', 'codigo', 'numero']],
  ['descricao', 'Descrição', ['descricao', 'descricaosimples', 'descricaodoitem', 'nome', 'nomedoativo', 'item', 'denominacao']],
  ['descricaoCompleta', 'Descrição Completa', ['descricaocompleta', 'detalhe', 'descricaodetalhada', 'complemento']],
  ['centro', 'Centro de Custo', ['centrodecusto', 'centro', 'cc', 'setor']],
  ['local', 'Local', ['local', 'localizacao', 'sala', 'ambiente']],
  ['valor', 'Valor de Aquisição', ['valordeaquisicao', 'valoraquisicao', 'valor', 'valorcontabil', 'custo', 'valororiginal']],
  ['valorResidual', 'Valor Residual', ['valorresidual', 'residual', 'valorliquido', 'saldo']],
  ['dataAquisicao', 'Data de Aquisição', ['datadeaquisicao', 'dataaquisicao', 'aquisicao', 'data']],
  ['conta', 'Conta Contábil', ['contacontabil', 'conta', 'classe', 'classedoativo', 'contacontabilclasse', 'grupo']],
  ['tag', 'TAG', ['tag']],
  ['serie', 'Nº de Série', ['ndeserie', 'nserie', 'numerodeserie', 'serie']],
  ['marca', 'Marca', ['marca', 'fabricante']],
  ['modelo', 'Modelo', ['modelo']],
  ['dimensao', 'Dimensão', ['dimensao', 'dimensoes', 'medidas', 'tamanho', 'dimensaocapacidade']],
  ['capacidade', 'Capacidade', ['capacidade', 'potencia']],
];
// Reinventário por planilha: a chave é a plaqueta colada no inventário anterior
const CAMPOS_REINV = [
  ['plaqueta', 'Plaqueta', ['plaqueta', 'etiqueta', 'plaquetanova', 'nplaqueta']],
  ['patrimonioCliente', 'Nº Patrimônio do Cliente', ['nantigo', 'numantigo', 'etiquetaantiga', 'patrimonio', 'npatrimonio', 'npatrimoniocliente', 'patrimoniodocliente']],
  ['descricao', 'Descrição Simples', ['descricaosimples', 'descricao', 'nome', 'nomedoativo', 'item']],
  ['descricaoCompleta', 'Descrição Completa', ['descricaocompleta', 'detalhe', 'descricaodetalhada']],
  ['marca', 'Marca', ['marca', 'fabricante']],
  ['modelo', 'Modelo', ['modelo']],
  ['serie', 'Nº de Série', ['ndeserie', 'nserie', 'numerodeserie', 'serie']],
  ['tag', 'TAG', ['tag']],
  ['dimensao', 'Dimensão', ['dimensao', 'dimensaocapacidade', 'tamanho', 'medidas']],
  ['conta', 'Conta Contábil', ['contacontabil', 'contacontabilclasse', 'conta', 'classe', 'classedoativo']],
  ['idadeAparente', 'Idade Aparente', ['idadeaparente', 'idade']],
  ['quantidade', 'Quantidade', ['quantidade', 'qtd', 'qtde']],
  ['estadoAnterior', 'Estado de Conservação', ['estadodeconservacao', 'estado', 'estadoconservativo', 'conservacao']],
  ['centro', 'Centro de Custo', ['centrodecusto', 'centro', 'cc']],
  ['local', 'Local', ['local', 'localizacao']],
  ['pavimento', 'Pavimento', ['pavimento', 'andar']],
  ['processo', 'Processo', ['processo', 'area']],
  ['valor', 'Valor Contábil', ['valorcontabil', 'valor', 'valordeaquisicao']],
];
const NUM = new Set(['valor', 'valorResidual']);

const MODELOS = {
  base: { nome: 'modelo_base_cliente.xlsx', cols: CAMPOS_BASE.map((c) => c[1]),
    ex: ['000123', 'ARMARIO DE ACO 2 PORTAS', 'ARMARIO DE ACO CINZA 2 PORTAS COM CHAVE', 'ADMINISTRATIVO', 'SALA 2', 850.5, 320, '15/03/2019', 'MÓVEIS E UTENSÍLIOS', '', '', 'PANDIN', 'AP-200', '90X40X198', ''] },
  reinv: { nome: 'modelo_reinventario.xlsx', cols: CAMPOS_REINV.map((c) => c[1]),
    ex: ['000045', '000123', 'ARMARIO', 'ARMARIO DE ACO CINZA 2 PORTAS', 'PANDIN', 'AP-200', '', '', '90X40X198', 'MÓVEIS E UTENSÍLIOS', 5, 1, 'C', 'ADMINISTRATIVO', 'SALA 2', 'TÉRREO', 'ESCRITÓRIO', 850.5] },
  estrutura: { nome: 'modelo_centros_locais.xlsx', cols: ['Centro de Custo', 'Código do Centro', 'Característica', 'Local', 'Pavimento', 'Processo', 'Responsável'],
    ex: ['ADMINISTRATIVO', '1001', 'ADM', 'SALA 2', 'TÉRREO', 'ESCRITÓRIO', 'MARIA'] },
};

/** Lê as linhas da planilha e põe cada coluna reconhecida no seu campo. */
function mapear(rows, campos) {
  const cols = Object.keys(rows[0] || {});
  const mapa = {}, usadas = new Set();
  for (const [campo, , nomes] of campos) {
    const col = nomes.map((n) => cols.find((c) => norm(c) === n && !usadas.has(c))).find(Boolean);
    if (col) { mapa[campo] = col; usadas.add(col); }
  }
  const val = (r, campo) => {
    const c = mapa[campo]; if (!c) return '';
    let v = r[c];
    if (v instanceof Date) v = v.toLocaleDateString('pt-BR');
    if (NUM.has(campo)) return toNum(v);
    return typeof v === 'number' ? v : String(v ?? '').trim();
  };
  return { mapa, ignoradas: cols.filter((c) => !usadas.has(c)), linha: (r) => Object.fromEntries(campos.map(([k]) => [k, val(r, k)])) };
}

export async function pageImportar(view, app, rest = []) {
  const cen = rest[0] || '';
  const card = (k, t, d, ic) => `<a class="cen-card ${cen === k ? 'on' : ''}" href="#/importar/${k}"><div class="cen-i">${icon(ic, 26)}</div><div><b>${t}</b><p>${d}</p></div></a>`;
  view.innerHTML = `
  <p class="lead">Qual é a situação deste inventário?</p>
  <div class="cen-grid">
    ${card('primeiro', '1º inventário nesta empresa', 'O cliente mandou a base dele (razão contábil) no padrão do sistema. Importamos a base e, junto, os centros de custo e locais.', 'importar')}
    ${card('reinventario', 'Reinventário (2ª vez ou mais)', 'Já inventariamos esta empresa. A base passa a ser o inventário anterior: a plaqueta antiga puxa todos os dados para a ficha.', 'conciliacao')}
  </div>
  <div id="cen"></div>`;
  const box = $('#cen');
  if (cen === 'primeiro') primeiro(box, app);
  else if (cen === 'reinventario') await reinventario(box, app);
}

async function baixarModelo(kind) {
  const XLSX = await import('xlsx');
  const m = MODELOS[kind];
  const ws = XLSX.utils.aoa_to_sheet([m.cols, m.ex]);
  ws['!cols'] = m.cols.map((c) => ({ wch: Math.max(14, c.length + 4) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  download(m.nome, new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));
}

async function lerPlanilha(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
}

/** Mostra como cada coluna da planilha vai entrar no sistema e pede confirmação. */
function previa(out, campos, m, itens, total, onOk) {
  const rot = Object.fromEntries(campos.map(([k, l]) => [k, l]));
  const ex = itens.slice(0, 5);
  const usados = campos.filter(([k]) => m.mapa[k]);
  out.innerHTML = `<div class="card previa"><h4 class="form-sec">Confira antes de gravar</h4>
    <p>${fmtNum(itens.length)} de ${fmtNum(total)} linhas serão importadas. Cada coluna da planilha vai para este campo:</p>
    <div class="map-list">${usados.map(([k]) => `<span class="map-i"><span class="mono">${esc(m.mapa[k])}</span> → <b>${esc(rot[k])}</b></span>`).join('')}</div>
    ${m.ignoradas.length ? `<p class="note warn">Colunas que o sistema não reconheceu e vão ficar de fora: <b>${esc(m.ignoradas.join(', '))}</b>. Se alguma for importante, renomeie a coluna como no modelo e importe de novo.</p>` : ''}
    <div class="table-wrap flat"><table class="tbl compact"><thead><tr>${usados.map(([k]) => `<th>${esc(rot[k])}</th>`).join('')}</tr></thead><tbody>
      ${ex.map((r) => `<tr>${usados.map(([k]) => `<td>${esc(NUM.has(k) && r[k] != null ? fmtMoney(r[k]) : r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="row-actions"><button class="btn" id="pvn">Cancelar</button><button class="btn primary" id="pvok">Confirmar e importar</button></div></div>`;
  $('#pvn', out).onclick = () => (out.innerHTML = '');
  $('#pvok', out).onclick = async () => {
    try { out.innerHTML = '<div class="note">Gravando…</div>'; out.innerHTML = `<div class="note ok">${await onOk(out)}</div>`; toast('Importação concluída.'); }
    catch (err) { console.error(err); out.innerHTML = `<div class="note err">${esc(err.message || 'Falha ao importar.')}</div>`; }
  };
}

// ---------------------------------------------------------------- 1º inventário
function primeiro(box, app) {
  box.innerHTML = `
  <div class="card"><div class="steps-h"><span class="st-n">1</span><div><h3>Baixe o modelo e confira a planilha do cliente</h3>
    <p class="muted">A planilha do cliente precisa ter os títulos de coluna do modelo. O sistema também reconhece nomes comuns (ex.: "Patrimônio", "Valor", "Setor", "Fabricante"). Só o <b>Nº Patrimônio</b> é obrigatório. Quanto mais colunas (TAG, série, marca, modelo, dimensão), mais pares a conciliação encontra.</p>
    <button class="btn" data-m="base">${icon('download', 15)} Baixar modelo da base</button></div></div></div>
  <div class="card"><div class="steps-h"><span class="st-n">2</span><div><h3>Importe a base do cliente</h3>
    <label class="chk"><input type="checkbox" id="mkEst" checked> Criar os centros de custo e locais a partir das colunas "Centro de Custo" e "Local"</label>
    <p class="muted small">Antes de gravar, o sistema mostra em qual campo cada coluna vai entrar. Reimportar atualiza os itens sem perder a conciliação já feita.</p>
    <label class="btn primary">${icon('importar', 15)} Escolher planilha da base<input type="file" accept=".xlsx,.xls,.csv" id="fBase" hidden></label>
    <div id="r-base"></div></div></div></div>
  <details class="card"><summary><b>A estrutura (centros e locais) veio em outra planilha?</b></summary>
    <p class="muted">Cada linha cria ou atualiza um centro de custo e um local dentro dele, com pavimento, processo e responsável.</p>
    <div class="row-actions left"><button class="btn" data-m="estrutura">Baixar modelo</button><label class="btn primary">Importar planilha de estrutura<input type="file" accept=".xlsx,.xls,.csv" id="fEst" hidden></label></div>
    <div id="r-est"></div></details>`;
  $$('[data-m]', box).forEach((b) => (b.onclick = () => baixarModelo(b.dataset.m)));
  $('#fBase').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const out = $('#r-base'); out.innerHTML = '<div class="note">Lendo planilha…</div>';
    try {
      const rows = await lerPlanilha(file);
      const m = mapear(rows, CAMPOS_BASE);
      if (!m.mapa.numAntigo) throw new Error('Não achei a coluna do Nº de Patrimônio. Renomeie a coluna como no modelo ("Nº Patrimônio").');
      const up = (x) => (typeof x === 'string' ? x.toUpperCase() : x);
      const itens = rows.map(m.linha).filter((r) => String(r.numAntigo).trim())
        .map((r) => ({ ...r, numAntigo: docId(String(r.numAntigo)), descricao: up(r.descricao), descricaoCompleta: up(r.descricaoCompleta), conta: up(r.conta), tag: up(r.tag), serie: up(r.serie), marca: up(r.marca), modelo: up(r.modelo), dimensao: up(r.dimensao), capacidade: up(r.capacidade), dataAquisicao: String(r.dataAquisicao || '') }));
      if (!itens.length) throw new Error('Nenhuma linha com nº de patrimônio.');
      previa(out, CAMPOS_BASE, m, itens, rows.length, (o) => gravarBase(app, itens, { estrutura: $('#mkEst').checked }, o));
    } catch (err) { out.innerHTML = `<div class="note err">${esc(err.message)}</div>`; }
  };
  $('#fEst').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const out = $('#r-est'); out.innerHTML = '<div class="note">Lendo planilha…</div>';
    try { out.innerHTML = `<div class="note ok">${await importEstrutura(app, await lerPlanilha(file))}</div>`; toast('Estrutura importada.'); }
    catch (err) { out.innerHTML = `<div class="note err">${esc(err.message)}</div>`; }
  };
}

/** Grava itens na base; opcionalmente cria centros e locais a partir de centro/local. */
async function gravarBase(app, itens, opts, out) {
  const existing = new Set((await listAll(app, 'base', 'numAntigo')).map((b) => b.id));
  const ops = itens.map(({ numAntigo, ...d }) => ({ type: 'set', path: app.invPath(`base/${numAntigo}`), data: existing.has(numAntigo) ? { numAntigo, ...d, importadoEm: nowISO() } : { numAntigo, ...d, encontrado: false, ativoId: null, importadoEm: nowISO() } }));
  let est = '';
  if (opts.estrutura) {
    const linhas = itens.filter((r) => r.centro).map((r) => ({ 'Centro de Custo': r.centro, Local: r.local || '', Pavimento: r.pavimento || '', Processo: r.processo || '' }));
    if (linhas.length) est = ' ' + (await importEstrutura(app, linhas));
  }
  for (let i = 0; i < ops.length; i += 450) {
    out.innerHTML = `<div class="note">Gravando ${fmtNum(Math.min(i + 450, ops.length))} de ${fmtNum(ops.length)}…</div>`;
    await app.db.batch(ops.slice(i, i + 450));
  }
  clearCache();
  const novos = itens.filter((x) => !existing.has(x.numAntigo)).length;
  return `${fmtNum(itens.length)} itens na base (${fmtNum(novos)} novos, ${fmtNum(itens.length - novos)} atualizados).${est}`;
}

// ---------------------------------------------------------------- Reinventário
async function reinventario(box, app) {
  const atual = await getInventario(app);
  const anteriores = (await app.db.list('inventarios')).filter((i) => i.id !== app.ctx.inventarioId && i.clienteId && i.clienteId === atual.clienteId)
    .sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  box.innerHTML = `
  <div class="note inote">${icon('info', 16)}<span>No reinventário, cada ativo do inventário anterior vira um item da base, com <b>todos os campos</b>: descrição simples e completa, marca, modelo, série, TAG, dimensão, conta, idade, quantidade, centro e local. Na coleta, o técnico lê a plaqueta antiga (no campo Plaqueta ou Nº antigo) e a ficha abre preenchida: ele só confere e corrige o que mudou. Se as plaquetas antigas continuam coladas, desligue a trava de plaquetas na Gestão ou entregue lotes com essa numeração.</span></div>
  <div class="grid2">
    <div class="card"><div class="steps-h"><span class="st-n">A</span><div><h3>O inventário anterior está neste sistema</h3>
      <p class="muted">Copia direto, sem planilha.</p>
      <label>Inventário anterior<select id="antSel">${anteriores.length ? anteriores.map((i) => `<option value="${esc(i.id)}">${esc(i.nome)}${i.unidade ? ' · ' + esc(i.unidade) : ''}</option>`).join('') : '<option value="">Nenhum outro inventário deste cliente no sistema</option>'}</select></label>
      <label class="chk"><input type="checkbox" id="antEst" checked> Copiar também centros de custo e locais</label>
      <label class="chk"><input type="checkbox" id="antBx"> Incluir ativos baixados</label>
      <button class="btn primary" id="antGo" ${anteriores.length ? '' : 'disabled'}>Importar do inventário anterior</button>
      <div id="r-ant"></div></div></div></div>
    <div class="card"><div class="steps-h"><span class="st-n">B</span><div><h3>O inventário anterior está em planilha</h3>
      <p class="muted">Feito em outro sistema ou antes deste. Use o modelo ou a "Relação de itens" exportada por este sistema; a coluna <b>Plaqueta</b> é obrigatória. Antes de gravar, o sistema mostra em qual campo cada coluna vai entrar.</p>
      <label class="chk"><input type="checkbox" id="rvEst" checked> Criar os centros de custo e locais a partir da planilha</label>
      <div class="row-actions left"><button class="btn" data-m="reinv">${icon('download', 15)} Baixar modelo</button><label class="btn primary">Escolher planilha<input type="file" accept=".xlsx,.xls,.csv" id="fReinv" hidden></label></div>
      <div id="r-reinv"></div></div></div></div>
  </div>`;
  $$('[data-m]', box).forEach((b) => (b.onclick = () => baixarModelo(b.dataset.m)));
  $('#antGo').onclick = async () => {
    const inv = anteriores.find((i) => i.id === $('#antSel').value); if (!inv) return;
    const out = $('#r-ant'), b = $('#antGo'); b.disabled = true;
    try { out.innerHTML = `<div class="note ok">${await importarAnterior(app, inv, { estrutura: $('#antEst').checked, baixados: $('#antBx').checked }, out)}</div>`; toast('Inventário anterior importado como base.'); }
    catch (err) { console.error(err); out.innerHTML = `<div class="note err">${esc(err.message || 'Falha ao importar.')}</div>`; }
    b.disabled = false;
  };
  $('#fReinv').onchange = async (e) => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const out = $('#r-reinv'); out.innerHTML = '<div class="note">Lendo planilha…</div>';
    try {
      const rows = await lerPlanilha(file);
      const m = mapear(rows, CAMPOS_REINV);
      if (!m.mapa.plaqueta) throw new Error('Não achei a coluna "Plaqueta" (ou "Etiqueta"). Renomeie a coluna como no modelo.');
      const up = (x) => (typeof x === 'string' ? x.toUpperCase() : x);
      const itens = rows.map(m.linha).filter((r) => String(r.plaqueta).trim()).map((r) => {
        const { plaqueta, pavimento, processo, ...d } = r;
        for (const k of ['descricao', 'descricaoCompleta', 'marca', 'modelo', 'serie', 'tag', 'dimensao', 'conta', 'patrimonioCliente', 'estadoAnterior']) d[k] = up(d[k]);
        return { ...d, numAntigo: docId(String(plaqueta)), pavimento: up(pavimento), processo: up(processo), quantidade: Number(d.quantidade) || 1, origem: `planilha do inventário anterior (${file.name})` };
      });
      if (!itens.length) throw new Error('Nenhuma linha com plaqueta.');
      previa(out, CAMPOS_REINV.map((c) => (c[0] === 'plaqueta' ? ['numAntigo', 'Plaqueta (vira Nº antigo)', c[2]] : c)), { ...m, mapa: { ...m.mapa, numAntigo: m.mapa.plaqueta } },
        itens, rows.length, (o) => gravarBase(app, itens.map(({ pavimento, processo, ...d }) => ({ ...d, ...(pavimento ? { pavimento } : {}), ...(processo ? { processo } : {}) })), { estrutura: $('#rvEst').checked }, o));
    } catch (err) { out.innerHTML = `<div class="note err">${esc(err.message)}</div>`; }
  };
}

async function importarAnterior(app, inv, opts, out) {
  out.innerHTML = '<div class="note">Lendo o inventário anterior…</div>';
  const ativos = (await listAllPath(app, `inventarios/${inv.id}/ativos`)).filter((a) => opts.baixados || a.situacao !== 'baixado');
  if (!ativos.length) throw new Error('O inventário escolhido não tem ativos.');
  const ops = [];
  let nEst = 0;
  if (opts.estrutura) {
    const [cs, ls] = await Promise.all([app.db.list(`inventarios/${inv.id}/centros`), app.db.list(`inventarios/${inv.id}/locais`)]);
    const limpo = (x) => { const { id, responsavelUid, responsavelNome, fechadoEm, fechadoPor, aprovStatus, aprovPor, aprovEm, aprovObs, ...d } = x; return { ...d, status: 'aberto', copiadoDe: inv.nome, atualizadoEm: nowISO() }; };
    cs.forEach((c) => ops.push({ type: 'set', path: app.invPath(`centros/${c.id}`), data: limpo(c) }));
    ls.forEach((l) => ops.push({ type: 'set', path: app.invPath(`locais/${l.id}`), data: limpo(l) }));
    nEst = cs.length + ls.length;
  }
  const existing = new Set((await listAll(app, 'base', 'numAntigo')).map((b) => b.id));
  const up = (x) => (x === undefined || x === null ? '' : String(x).toUpperCase());
  for (const a of ativos) {
    const id = docId(a.plaqueta);
    const d = { numAntigo: id, descricao: up(a.nome), descricaoCompleta: up(a.detalhe), centro: a.centroNome || '', local: a.localNome || '',
      valor: a.valorContabil ?? null, valorResidual: a.valorResidual ?? null, conta: up(a.classe), tag: up(a.tag), serie: up(a.serie), marca: up(a.marca), modelo: up(a.modelo),
      dimensao: up(a.dimensao), capacidade: '', idadeAparente: a.idadeAparente ?? '', quantidade: a.quantidade ?? 1, tipoId: a.tipoId || '', atributos: a.atributos || {},
      estadoAnterior: a.estado || '', patrimonioCliente: up(a.numAntigo), situacaoAnterior: a.situacao || '', origem: `inventário anterior: ${inv.nome}`, importadoEm: nowISO() };
    ops.push({ type: 'set', path: app.invPath(`base/${id}`), data: existing.has(id) ? d : { ...d, encontrado: false, ativoId: null } });
  }
  for (let i = 0; i < ops.length; i += 450) {
    out.innerHTML = `<div class="note">Gravando ${fmtNum(Math.min(i + 450, ops.length))} de ${fmtNum(ops.length)}…</div>`;
    await app.db.batch(ops.slice(i, i + 450));
  }
  clearCache();
  return `${fmtNum(ativos.length)} ativos de "${esc(inv.nome)}" entraram na base deste inventário${nEst ? `, e ${fmtNum(nEst)} centros e locais foram copiados` : ''}. Na coleta, a plaqueta antiga puxa todos os dados para a ficha.`;
}

async function importEstrutura(app, rows) {
  const centros = new Map(), locais = new Map();
  const atuais = await getCentros(app, true);
  const N = (x) => String(x || '').trim().toUpperCase();
  const acha = (cod, nome) => atuais.find((c) => (cod && N(c.codigo) === N(cod)) || N(c.nome) === N(nome) || (!cod && N(c.codigo) === N(nome)));
  for (const r of rows) {
    const cn = String(pick(r, ['centrodecusto', 'centro', 'cc']) || '').trim().toUpperCase();
    if (!cn) continue;
    const cod = String(pick(r, ['codigodocentro', 'codigo', 'codcentro']) || '').trim();
    const ex = acha(cod, cn);
    const cid = ex ? ex.id : docId(cod || cn);
    if (!centros.has(cid)) centros.set(cid, ex ? { nome: ex.nome } : { nome: cn, codigo: cod, caracteristica: String(pick(r, ['caracteristica', 'tipo']) || '').trim(), status: 'aberto' });
    const ln = String(pick(r, ['local', 'localizacao']) || '').trim().toUpperCase();
    if (ln) {
      const lid = docId(`${cid}-${ln}`);
      if (!locais.has(lid)) locais.set(lid, { nome: ln, centroId: cid, centroNome: centros.get(cid)?.nome || cn, pavimento: String(pick(r, ['pavimento', 'andar']) || '').trim().toUpperCase(), processo: String(pick(r, ['processo', 'area']) || '').trim().toUpperCase(), responsavel: String(pick(r, ['responsavel']) || '').trim(), status: 'aberto' });
    }
  }
  if (!centros.size) throw new Error('Nenhum centro de custo encontrado. Confira se a planilha segue o modelo.');
  const curC = new Set((await getCentros(app, true)).map((c) => c.id));
  const curL = new Set((await getLocais(app, null, true)).map((l) => l.id));
  const ops = [];
  centros.forEach((d, id) => ops.push({ type: 'set', path: app.invPath(`centros/${id}`), data: curC.has(id) ? { ...d, status: undefined } : d }));
  locais.forEach((d, id) => ops.push({ type: 'set', path: app.invPath(`locais/${id}`), data: curL.has(id) ? { ...d, status: undefined } : d }));
  // não apaga o que já existe com campos vazios da planilha
  for (const o of ops) for (const k in o.data) if (o.data[k] === undefined || (o.data[k] === '' && (curC.has(o.path.split('/').pop()) || curL.has(o.path.split('/').pop())))) delete o.data[k];
  await app.db.batch(ops);
  await getCentros(app, true); await getLocais(app, null, true);
  return `${fmtNum(centros.size)} centros de custo e ${fmtNum(locais.size)} locais importados.`;
}
