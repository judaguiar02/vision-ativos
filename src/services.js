// Regras de negócio compartilhadas entre as telas
import { docId, inc, nowISO, today } from './util.js';

const cache = {};
export function clearCache() { for (const k in cache) delete cache[k]; }

export async function getCentros(app, force = false) {
  const k = 'c:' + app.ctx.inventarioId;
  if (!cache[k] || force) cache[k] = (await app.db.list(app.invPath('centros'))).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  return cache[k];
}
export async function getLocais(app, centroId, force = false) {
  const k = 'l:' + app.ctx.inventarioId;
  if (!cache[k] || force) cache[k] = (await app.db.list(app.invPath('locais'))).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  return centroId ? cache[k].filter((l) => l.centroId === centroId) : cache[k];
}
export async function getInventario(app, force = false) {
  const k = 'i:' + app.ctx.inventarioId;
  if (!cache[k] || force) cache[k] = await app.db.get(app.invPath());
  return cache[k] || {};
}

/** Procura um item da base do cliente pelo número de patrimônio antigo. */
export async function findBase(app, numAntigo) {
  if (!numAntigo) return null;
  return app.db.get(app.invPath(`base/${docId(numAntigo)}`));
}

/**
 * Grava um ativo. `prev` = versão anterior (edição) ou null (inclusão).
 * Devolve o ativo gravado. Lança Error com mensagem amigável em caso de conflito.
 */
export async function saveAtivo(app, data, prev = null, foto = null) {
  const id = docId(data.plaqueta);
  if (!id) throw new Error('Informe a plaqueta.');
  if (!prev || docId(prev.plaqueta) !== id) {
    const exists = await app.db.get(app.invPath(`ativos/${id}`));
    if (exists) throw new Error(`A plaqueta ${id} já está cadastrada (${exists.nome || ''} — ${exists.localNome || ''}).`);
  }
  const ops = [];
  const now = nowISO();
  const a = { ...data, plaqueta: id, atualizadoEm: now, atualizadoPor: app.user.uid };

  // conciliação automática pelo nº antigo
  const oldBaseId = prev?.baseId || null;
  let newBaseId = null;
  if (a.numAntigo) {
    const b = await findBase(app, a.numAntigo);
    if (b && (!b.encontrado || b.ativoId === id || b.ativoId === docId(prev?.plaqueta))) newBaseId = b.id;
  }
  a.baseId = newBaseId;
  a.status = a.duvida ? 'D' : newBaseId ? 'L' : 'I';
  if (oldBaseId && oldBaseId !== newBaseId) ops.push({ type: 'set', path: app.invPath(`base/${oldBaseId}`), data: { encontrado: false, ativoId: null } });
  if (newBaseId) ops.push({ type: 'set', path: app.invPath(`base/${newBaseId}`), data: { encontrado: true, ativoId: id } });

  if (!prev) {
    a.criadoEm = now;
    a.criadoPor = app.user.uid;
    a.criadoPorNome = app.profile.nome;
    a.dia = today();
    ops.push({ type: 'set', path: app.invPath(`stats/u_${app.user.uid}`), data: { tipo: 'usuario', uid: app.user.uid, nome: app.profile.nome, total: inc(1) } });
    ops.push({ type: 'set', path: app.invPath(`stats/d_${a.dia}`), data: { tipo: 'dia', dia: a.dia, total: inc(1) } });
  }
  if (foto) a.temFoto = true;
  // troca de plaqueta na edição: move o documento
  if (prev && docId(prev.plaqueta) !== id) {
    const pid = docId(prev.plaqueta);
    ops.push({ type: 'del', path: app.invPath(`ativos/${pid}`) });
    const oldFoto = !foto && prev.temFoto ? await app.db.get(app.invPath(`fotos/${pid}`)) : null;
    if (oldFoto) ops.push({ type: 'set', path: app.invPath(`fotos/${id}`), data: { data: oldFoto.data }, merge: false });
    if (prev.temFoto) ops.push({ type: 'del', path: app.invPath(`fotos/${pid}`) });
    ops.push({ type: 'set', path: app.invPath(`ativos/${id}`), data: { ...prev, ...a, id: undefined }, merge: false });
  } else {
    ops.push({ type: 'set', path: app.invPath(`ativos/${id}`), data: a, merge: true });
  }
  if (foto) ops.push({ type: 'set', path: app.invPath(`fotos/${id}`), data: { data: foto }, merge: false });
  for (const o of ops) if (o.data) delete o.data.id;
  await app.db.batch(ops);
  return a;
}

export async function deleteAtivo(app, a) {
  const id = docId(a.plaqueta);
  const ops = [{ type: 'del', path: app.invPath(`ativos/${id}`) }];
  if (a.temFoto) ops.push({ type: 'del', path: app.invPath(`fotos/${id}`) });
  if (a.baseId) ops.push({ type: 'set', path: app.invPath(`base/${a.baseId}`), data: { encontrado: false, ativoId: null } });
  if (a.criadoPor) ops.push({ type: 'set', path: app.invPath(`stats/u_${a.criadoPor}`), data: { total: inc(-1) } });
  if (a.dia) ops.push({ type: 'set', path: app.invPath(`stats/d_${a.dia}`), data: { total: inc(-1) } });
  await app.db.batch(ops);
}

/** Concilia manualmente um ativo com um item da base. */
export async function conciliar(app, a, baseId) {
  const b = await app.db.get(app.invPath(`base/${baseId}`));
  if (!b) throw new Error('Item não encontrado na base do cliente.');
  if (b.encontrado && b.ativoId !== docId(a.plaqueta)) throw new Error(`Este item já está conciliado com a plaqueta ${b.ativoId}.`);
  const ops = [];
  if (a.baseId && a.baseId !== baseId) ops.push({ type: 'set', path: app.invPath(`base/${a.baseId}`), data: { encontrado: false, ativoId: null } });
  ops.push({ type: 'set', path: app.invPath(`base/${baseId}`), data: { encontrado: true, ativoId: docId(a.plaqueta) } });
  ops.push({ type: 'set', path: app.invPath(`ativos/${docId(a.plaqueta)}`), data: { baseId, numAntigo: a.numAntigo || b.numAntigo, status: 'L', conciliadoManual: true, atualizadoEm: nowISO() } });
  await app.db.batch(ops);
}
export async function desconciliar(app, a) {
  const ops = [{ type: 'set', path: app.invPath(`ativos/${docId(a.plaqueta)}`), data: { baseId: null, status: 'I', conciliadoManual: false, atualizadoEm: nowISO() } }];
  if (a.baseId) ops.push({ type: 'set', path: app.invPath(`base/${a.baseId}`), data: { encontrado: false, ativoId: null } });
  await app.db.batch(ops);
}

/** Lê todos os documentos de uma subcoleção em páginas (para relatórios). */
export async function listAll(app, sub, field = 'plaqueta', where = []) {
  const out = [];
  let after = null;
  for (;;) {
    const page = await app.db.list(app.invPath(sub), { where, orderBy: field, after, limit: 1000 });
    out.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1][field];
  }
  return out;
}

/** Próxima plaqueta numérica (mantém zeros à esquerda). */
export function nextPlaqueta(p, step = 1) {
  const m = String(p || '').match(/^(.*?)(\d+)$/);
  if (!m) return '';
  const n = String(Number(m[2]) + step).padStart(m[2].length, '0');
  return m[1] + n;
}
