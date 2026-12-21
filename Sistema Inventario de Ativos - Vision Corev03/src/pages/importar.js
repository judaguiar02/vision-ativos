import { $, esc, toast, docId, nowISO, fmtNum, download } from '../util.js';
import { getCentros, getLocais, listAll } from '../services.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pick = (row, keys) => { for (const k of Object.keys(row)) if (keys.includes(norm(k))) return row[k]; return ''; };
const toNum = (v) => { if (typeof v === 'number') return v; const s = String(v || '').replace(/[R$\s]/g, ''); if (!s) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isNaN(n) ? null : n; };

const MODELOS = {
  base: { nome: 'modelo_base_cliente.xlsx', cols: ['Nº Patrimônio', 'Descrição', 'Centro de Custo', 'Local', 'Valor de Aquisição', 'Valor Residual', 'Data de Aquisição', 'Conta Contábil', 'TAG', 'Nº de Série', 'Marca', 'Modelo', 'Dimensão', 'Capacidade'],
    ex: ['000123', 'ARMARIO DE ACO 2 PORTAS', 'ADMINISTRATIVO', 'SALA 2', 850.5, 320, '15/03/2019', 'MÓVEIS E UTENSÍLIOS', '', '', 'PANDIN', 'AP-200', '90X40X198', ''] },
  estrutura: { nome: 'modelo_centros_locais.xlsx', cols: ['Centro de Custo', 'Código do Centro', 'Característica', 'Local', 'Pavimento', 'Processo', 'Responsável'],
    ex: ['ADMINISTRATIVO', '1001', 'ADM', 'SALA 2', 'TÉRREO', 'ESCRITÓRIO', 'MARIA'] },
};

export async function pageImportar(view, app) {
  view.innerHTML = `
  <div class="grid2">
    <div class="card"><h3>Base do cliente (registro contábil)</h3>
      <p class="muted">Planilha com os ativos que o cliente tem registrados (razão contábil). É usada na busca pelo nº antigo e na conciliação em 8 níveis. Quanto mais colunas preenchidas (TAG, série, marca, modelo, dimensão, capacidade), mais pares o motor encontra. Reimportar atualiza os itens sem perder a conciliação já feita.</p>
      <div class="row-actions left"><button class="btn" data-m="base">Baixar modelo</button><label class="btn primary">Importar planilha<input type="file" accept=".xlsx,.xls,.csv" data-imp="base" hidden></label></div>
      <div id="r-base"></div></div>
    <div class="card"><h3>Centros de custo e locais</h3>
      <p class="muted">Estrutura física do cliente. Cada linha cria (ou atualiza) um centro de custo e um local dentro dele.</p>
      <div class="row-actions left"><button class="btn" data-m="estrutura">Baixar modelo</button><label class="btn primary">Importar planilha<input type="file" accept=".xlsx,.xls,.csv" data-imp="estrutura" hidden></label></div>
      <div id="r-estrutura"></div></div>
  </div>`;
  const loadX = () => import('xlsx');
  view.querySelectorAll('[data-m]').forEach((b) => (b.onclick = async () => {
    const XLSX = await loadX();
    const m = MODELOS[b.dataset.m];
    const ws = XLSX.utils.aoa_to_sheet([m.cols, m.ex]);
    ws['!cols'] = m.cols.map(() => ({ wch: 22 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dados');
    download(m.nome, new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));
  }));
  view.querySelectorAll('[data-imp]').forEach((inp) => (inp.onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const kind = inp.dataset.imp, out = $('#r-' + kind);
    out.innerHTML = '<div class="note">Lendo planilha…</div>';
    try {
      const XLSX = await loadX();
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
      const r = kind === 'base' ? await importBase(app, rows, out) : await importEstrutura(app, rows, out);
      out.innerHTML = `<div class="note ok">${r}</div>`;
      toast('Importação concluída.');
    } catch (err) { console.error(err); out.innerHTML = `<div class="note err">${esc(err.message || 'Falha ao importar.')}</div>`; }
    inp.value = '';
  }));
}

async function importBase(app, rows, out) {
  const items = [];
  let semNum = 0;
  for (const r of rows) {
    const num = String(pick(r, ['npatrimonio', 'patrimonio', 'numeropatrimonio', 'numantigo', 'nantigo', 'plaqueta', 'etiqueta', 'codigo', 'numero']) || '').trim();
    if (!num) { semNum++; continue; }
    let dt = pick(r, ['datadeaquisicao', 'dataaquisicao', 'aquisicao', 'data']);
    if (dt instanceof Date) dt = dt.toLocaleDateString('pt-BR');
    items.push({ id: docId(num), numAntigo: docId(num), descricao: String(pick(r, ['descricao', 'descricaodoitem', 'nome', 'item']) || '').trim().toUpperCase(),
      centro: String(pick(r, ['centrodecusto', 'centro', 'cc']) || '').trim(), local: String(pick(r, ['local', 'localizacao']) || '').trim(),
      valor: toNum(pick(r, ['valordeaquisicao', 'valoraquisicao', 'valor', 'valorcontabil', 'custo', 'valororiginal'])), valorResidual: toNum(pick(r, ['valorresidual', 'residual', 'valorliquido', 'saldo'])),
      dataAquisicao: String(dt || ''), conta: String(pick(r, ['contacontabil', 'conta']) || '').toUpperCase(),
      tag: String(pick(r, ['tag']) || '').trim().toUpperCase(), serie: String(pick(r, ['ndeserie', 'nserie', 'numerodeserie', 'serie']) || '').trim().toUpperCase(),
      marca: String(pick(r, ['marca', 'fabricante']) || '').trim().toUpperCase(), modelo: String(pick(r, ['modelo']) || '').trim().toUpperCase(),
      dimensao: String(pick(r, ['dimensao', 'dimensoes', 'medidas']) || '').trim().toUpperCase(), capacidade: String(pick(r, ['capacidade', 'potencia']) || '').trim().toUpperCase() });
  }
  if (!items.length) throw new Error('Nenhuma linha com nº de patrimônio encontrada. Confira se a planilha segue o modelo.');
  out.innerHTML = `<div class="note">Verificando ${fmtNum(items.length)} itens…</div>`;
  const existing = new Set((await listAll(app, 'base', 'numAntigo')).map((b) => b.id));
  const ops = items.map(({ id, ...d }) => ({ type: 'set', path: app.invPath(`base/${id}`), data: existing.has(id) ? { ...d, importadoEm: nowISO() } : { ...d, encontrado: false, ativoId: null, importadoEm: nowISO() } }));
  for (let i = 0; i < ops.length; i += 450) {
    out.innerHTML = `<div class="note">Gravando ${fmtNum(Math.min(i + 450, ops.length))} de ${fmtNum(ops.length)}…</div>`;
    await app.db.batch(ops.slice(i, i + 450));
  }
  const novos = items.filter((x) => !existing.has(x.id)).length;
  return `${fmtNum(items.length)} itens importados (${fmtNum(novos)} novos, ${fmtNum(items.length - novos)} atualizados)${semNum ? `. ${semNum} linhas sem nº de patrimônio foram ignoradas` : ''}.`;
}

async function importEstrutura(app, rows) {
  const centros = new Map(), locais = new Map();
  for (const r of rows) {
    const cn = String(pick(r, ['centrodecusto', 'centro', 'cc']) || '').trim().toUpperCase();
    if (!cn) continue;
    const cod = String(pick(r, ['codigodocentro', 'codigo', 'codcentro']) || '').trim();
    const cid = docId(cod || cn);
    if (!centros.has(cid)) centros.set(cid, { nome: cn, codigo: cod, caracteristica: String(pick(r, ['caracteristica', 'tipo']) || '').trim(), status: 'aberto' });
    const ln = String(pick(r, ['local', 'localizacao']) || '').trim().toUpperCase();
    if (ln) {
      const lid = docId(`${cid}-${ln}`);
      if (!locais.has(lid)) locais.set(lid, { nome: ln, centroId: cid, centroNome: cn, pavimento: String(pick(r, ['pavimento', 'andar']) || '').trim().toUpperCase(), processo: String(pick(r, ['processo', 'area']) || '').trim().toUpperCase(), responsavel: String(pick(r, ['responsavel']) || '').trim(), status: 'aberto' });
    }
  }
  if (!centros.size) throw new Error('Nenhum centro de custo encontrado. Confira se a planilha segue o modelo.');
  const curC = new Set((await getCentros(app, true)).map((c) => c.id));
  const curL = new Set((await getLocais(app, null, true)).map((l) => l.id));
  const ops = [];
  centros.forEach((d, id) => ops.push({ type: 'set', path: app.invPath(`centros/${id}`), data: curC.has(id) ? { ...d, status: undefined } : d }));
  locais.forEach((d, id) => ops.push({ type: 'set', path: app.invPath(`locais/${id}`), data: curL.has(id) ? { ...d, status: undefined } : d }));
  for (const o of ops) for (const k in o.data) if (o.data[k] === undefined) delete o.data[k];
  await app.db.batch(ops);
  await getCentros(app, true); await getLocais(app, null, true);
  return `${fmtNum(centros.size)} centros de custo e ${fmtNum(locais.size)} locais importados.`;
}
