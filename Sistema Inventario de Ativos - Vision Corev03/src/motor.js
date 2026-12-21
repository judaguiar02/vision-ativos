// Motor de conciliação físico × contábil em 8 níveis (roda no navegador do gestor)
import { docId, nowISO } from './util.js';
import { listAll, histOp } from './services.js';

export const NIVEIS = [
  { n: 'N1', nome: 'Patrimônio', desc: 'Nº de patrimônio do cliente igual ao nº antigo (ou à plaqueta) do físico', forte: true },
  { n: 'N2', nome: 'TAG', desc: 'TAGs iguais', forte: true },
  { n: 'N3', nome: 'Nº de série', desc: 'Números de série iguais', forte: true },
  { n: 'N4', nome: 'Descrição + modelo', desc: 'Descrição e modelo iguais' },
  { n: 'N5', nome: 'Descrição + marca', desc: 'Descrição e marca iguais' },
  { n: 'N6', nome: 'Descrição + dimensão', desc: 'Descrição e dimensão iguais' },
  { n: 'N7', nome: 'Descrição + capacidade', desc: 'Descrição e capacidade iguais' },
  { n: 'N8', nome: 'Descrição parecida', desc: '% de palavras em comum (em qualquer ordem) acima do mínimo escolhido' },
];

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const k = (s) => norm(s).replace(/ /g, '');
const STOP = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'COM', 'EM', 'PARA', 'P', 'C', 'S', 'A', 'O']);
const words = (s) => new Set(norm(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w)));

/** Chaves do item contábil (b) e físico (f) por nível. Físico pode ter mais de uma chave. */
function chaves(nivel, opts) {
  const descF = (f) => [f.detalhe, f.nome].filter(Boolean);
  const com = (descs, extra) => (extra ? descs.map((d) => k(d) + '|' + k(extra)) : []);
  switch (nivel) {
    case 'N1': return {
      b: (b) => [k(b.numAntigo)],
      f: (f) => [opts.usarAnterior !== false ? k(f.numAntigo) : '', opts.usarPlaqueta ? k(f.plaqueta) : ''],
    };
    case 'N2': return { b: (b) => [k(b.tag)], f: (f) => [k(f.tag)] };
    case 'N3': return { b: (b) => [k(b.serie)], f: (f) => [k(f.serie)] };
    case 'N4': return { b: (b) => com([b.descricao], b.modelo), f: (f) => com(descF(f), f.modelo) };
    case 'N5': return { b: (b) => com([b.descricao], b.marca), f: (f) => com(descF(f), f.marca) };
    case 'N6': return { b: (b) => com([b.descricao], b.dimensao), f: (f) => com(descF(f), f.dimensao) };
    case 'N7': return { b: (b) => com([b.descricao], b.capacidade), f: (f) => com(descF(f), f.dimensao) };
  }
  return null;
}

/**
 * Executa os níveis sobre as listas pendentes.
 * Devolve { pares: [{ nivel, b, f, score, forte }] } — sem gravar nada.
 */
export function rodarMotor(base, fis, opts = {}) {
  const usadosB = new Set(), usadosF = new Set();
  const pares = [];
  for (const nv of NIVEIS.slice(0, 7)) {
    if (opts.niveis && !opts.niveis.includes(nv.n)) continue;
    const ch = chaves(nv.n, opts);
    const mb = new Map(), mf = new Map();
    for (const b of base) if (!usadosB.has(b.id)) for (const x of new Set(ch.b(b).filter((v) => v && !v.startsWith('|') && !v.endsWith('|')))) mb.set(x, [...(mb.get(x) || []), b]);
    for (const f of fis) if (!usadosF.has(f.plaqueta)) for (const x of new Set(ch.f(f).filter((v) => v && !v.startsWith('|') && !v.endsWith('|')))) mf.set(x, [...(mf.get(x) || []), f]);
    for (const [x, bs] of mb) {
      const fs = mf.get(x);
      if (!fs || bs.length !== 1 || fs.length !== 1) continue; // só pares sem ambiguidade
      const b = bs[0], f = fs[0];
      if (usadosB.has(b.id) || usadosF.has(f.plaqueta)) continue;
      usadosB.add(b.id); usadosF.add(f.plaqueta);
      pares.push({ nivel: nv.n, b, f, score: 100, forte: !!nv.forte });
    }
  }
  // N8: descrição parecida (índice invertido por palavra + escolha gulosa pela maior nota)
  if (!opts.niveis || opts.niveis.includes('N8')) {
    const min = (opts.limiar ?? 70) / 100;
    const restF = fis.filter((f) => !usadosF.has(f.plaqueta)).map((f) => ({ f, w: words(`${f.nome || ''} ${f.detalhe || ''}`) }));
    const idx = new Map();
    restF.forEach((r, i) => r.w.forEach((w) => idx.set(w, [...(idx.get(w) || []), i])));
    const cand = [];
    for (const b of base) {
      if (usadosB.has(b.id)) continue;
      const wb = words(b.descricao);
      if (!wb.size) continue;
      const hits = new Map();
      wb.forEach((w) => (idx.get(w) || []).forEach((i) => hits.set(i, (hits.get(i) || 0) + 1)));
      for (const [i, inter] of hits) {
        const wf = restF[i].w;
        const score = inter / (wb.size + wf.size - inter); // Jaccard
        if (score >= min) cand.push({ b, f: restF[i].f, score });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    for (const c of cand) {
      if (usadosB.has(c.b.id) || usadosF.has(c.f.plaqueta)) continue;
      usadosB.add(c.b.id); usadosF.add(c.f.plaqueta);
      pares.push({ nivel: 'N8', b: c.b, f: c.f, score: Math.round(c.score * 100), forte: false });
    }
  }
  return { pares };
}

/** Carrega o que está pendente dos dois lados. */
export async function carregarPendentes(app) {
  const [base, fis] = await Promise.all([
    listAll(app, 'base', 'numAntigo', [['encontrado', '==', false]]),
    listAll(app, 'ativos', 'plaqueta', [['status', 'in', ['I', 'D']]]),
  ]);
  return { base, fis: fis.filter((f) => (f.situacao || 'ativo') !== 'baixado') };
}

/** Grava um lote de pares conciliados. modo: auto | sugestao | manual */
export async function gravarLote(app, pares, modo) {
  if (!pares.length) return null;
  const loteId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const niveis = [...new Set(pares.map((p) => p.nivel))];
  const ops = [];
  for (const p of pares) {
    const pl = docId(p.f.plaqueta);
    ops.push({ type: 'set', path: app.invPath(`ativos/${pl}`), data: { baseId: p.b.id, status: 'L', valorContabil: p.b.valor ?? null, nivel: p.nivel, loteId, conciliadoManual: modo === 'manual', atualizadoEm: nowISO() } });
    ops.push({ type: 'set', path: app.invPath(`base/${p.b.id}`), data: { encontrado: true, ativoId: pl, loteId, nivel: p.nivel } });
  }
  ops.push({ type: 'set', merge: false, path: app.invPath(`lotes/${loteId}`), data: {
    niveis, modo, qtd: pares.length, pares: pares.map((p) => ({ b: p.b.id, p: docId(p.f.plaqueta), n: p.nivel, s: p.score })),
    criadoEm: nowISO(), por: app.profile.nome, desfeito: false,
  } });
  ops.push(histOp(app, '_LOTE_', 'Conciliação em lote', `${pares.length} pares (${niveis.join(', ')}) · ${modo}`));
  await app.db.batch(ops);
  return loteId;
}

/** Desfaz um lote: só os pares que ainda pertencem a ele. */
export async function desfazerLote(app, lote) {
  const ops = [];
  let n = 0;
  for (const p of lote.pares || []) {
    const a = await app.db.get(app.invPath(`ativos/${p.p}`));
    if (!a || a.loteId !== lote.id) continue;
    n++;
    ops.push({ type: 'set', path: app.invPath(`ativos/${p.p}`), data: { baseId: null, status: a.duvida ? 'D' : 'I', valorContabil: null, nivel: null, loteId: null, atualizadoEm: nowISO() } });
    ops.push({ type: 'set', path: app.invPath(`base/${p.b}`), data: { encontrado: false, ativoId: null, loteId: null, nivel: null } });
  }
  ops.push({ type: 'set', path: app.invPath(`lotes/${lote.id}`), data: { desfeito: true, desfeitoEm: nowISO(), desfeitoPor: app.profile.nome } });
  ops.push(histOp(app, '_LOTE_', 'Lote desfeito', `${n} pares liberados`));
  await app.db.batch(ops);
  return n;
}

export function classeAderencia(p) {
  if (p >= 85) return ['Excelente', '#12A150'];
  if (p >= 60) return ['Boa', '#1F6FB2'];
  if (p >= 40) return ['Mediana', '#E08A00'];
  return ['Baixa', '#D93636'];
}
