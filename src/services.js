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
export async function getFaixas(app, force = false) {
  const k = 'f:' + app.ctx.inventarioId;
  if (!cache[k] || force) cache[k] = (await app.db.list(app.invPath('faixas'))).sort((a, b) => Number(a.ini) - Number(b.ini));
  return cache[k];
}
export async function getTipos(app, force = false) {
  if (!cache.tipos || force) cache.tipos = (await app.db.list('modelos')).sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  return cache.tipos;
}

/** Procura um item da base do cliente pelo número de patrimônio antigo. */
export async function findBase(app, numAntigo) {
  if (!numAntigo) return null;
  return app.db.get(app.invPath(`base/${docId(numAntigo)}`));
}

/** Avisos de faixa de plaquetas (do inventário e do técnico). Devolve lista de mensagens. */
export async function checkFaixa(app, plaqueta) {
  const msgs = [];
  if (!/^\d+$/.test(plaqueta)) return msgs;
  const n = Number(plaqueta);
  const inv = await getInventario(app);
  if (inv.faixaIni && inv.faixaFim && (n < Number(inv.faixaIni) || n > Number(inv.faixaFim))) msgs.push(`A plaqueta ${plaqueta} está fora da faixa do inventário (${inv.faixaIni} a ${inv.faixaFim}).`);
  const faixas = await getFaixas(app);
  if (faixas.length) {
    const dona = faixas.find((f) => n >= Number(f.ini) && n <= Number(f.fim));
    const minhas = faixas.filter((f) => f.uid === app.user.uid);
    if (dona && dona.uid !== app.user.uid) msgs.push(`A plaqueta ${plaqueta} pertence à faixa de ${dona.nome} (${dona.ini} a ${dona.fim}).`);
    else if (!dona && minhas.length && app.profile.perfil === 'tecnico') msgs.push(`A plaqueta ${plaqueta} está fora da sua faixa (${minhas.map((f) => `${f.ini} a ${f.fim}`).join(', ')}).`);
  }
  return msgs;
}

const HIST_FIELDS = ['plaqueta', 'numAntigo', 'serie', 'tag', 'nome', 'detalhe', 'marca', 'modelo', 'dimensao', 'classe', 'estado', 'tipo', 'obs', 'duvida', 'centroNome', 'localNome', 'status'];
const LABEL = { plaqueta: 'plaqueta', numAntigo: 'nº antigo', serie: 'série', tag: 'TAG', nome: 'nome', detalhe: 'detalhe', marca: 'marca', modelo: 'modelo', dimensao: 'dimensão', classe: 'classe', estado: 'estado', tipo: 'tipo', obs: 'observação', duvida: 'dúvida', centroNome: 'centro de custo', localNome: 'local', status: 'status' };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function histOp(app, plaqueta, acao, detalhe = '') {
  return { type: 'set', merge: false, path: app.invPath(`historico/${rid()}`), data: { plaqueta, acao, detalhe, uid: app.user.uid, nome: app.profile.nome, em: nowISO() } };
}
function diff(prev, a) {
  const out = [];
  for (const f of HIST_FIELDS) {
    const x = prev?.[f] ?? '', y = a[f] ?? '';
    if (String(x) !== String(y)) out.push(`${LABEL[f]}: "${x === '' ? '—' : x}" → "${y === '' ? '—' : y}"`);
  }
  const pa = JSON.stringify(prev?.atributos || {}), na = JSON.stringify(a.atributos || {});
  if (pa !== na) out.push('atributos do tipo alterados');
  return out.join('; ');
}

/**
 * Grava um ativo. `prev` = versão anterior (edição) ou null (inclusão).
 * `fotos` = { data?: foto do bem, data2?: foto da plaqueta } (dataURLs novas).
 */
export async function saveAtivo(app, data, prev = null, fotos = null) {
  const id = docId(data.plaqueta);
  if (!id) throw new Error('Informe a plaqueta.');
  const pid = prev ? docId(prev.plaqueta) : null;
  if (!prev || pid !== id) {
    const exists = await app.db.get(app.invPath(`ativos/${id}`));
    if (exists) throw new Error(`A plaqueta ${id} já está cadastrada (${exists.nome || ''} — ${exists.localNome || ''}).`);
  }
  const ops = [];
  const now = nowISO();
  const a = { ...data, plaqueta: id, atualizadoEm: now, atualizadoPor: app.user.uid, atualizadoPorNome: app.profile.nome };

  // conciliação automática pelo nº antigo
  const oldBaseId = prev?.baseId || null;
  let newBaseId = null, valor = null;
  if (a.numAntigo) {
    const b = await findBase(app, a.numAntigo);
    if (b && (!b.encontrado || b.ativoId === id || b.ativoId === pid)) { newBaseId = b.id; valor = b.valor ?? null; }
  }
  if (prev?.conciliadoManual && prev.baseId && !newBaseId) { newBaseId = prev.baseId; valor = prev.valorContabil ?? null; }
  a.baseId = newBaseId;
  a.valorContabil = newBaseId ? valor : null;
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
    ops.push(histOp(app, id, 'Cadastrou', a.replicaDe ? `cópia de ${a.replicaDe}` : a.principal ? `sub-item de ${a.principal}` : ''));
  } else {
    const d = diff(prev, a);
    ops.push(histOp(app, id, pid !== id ? 'Trocou a plaqueta' : 'Editou', d || (fotos ? 'foto alterada' : 'sem mudança de dados')));
  }
  if (fotos?.data) a.temFoto = true;
  if (fotos?.data2) a.temFoto2 = true;

  if (prev && pid !== id) { // troca de plaqueta: move o documento e as fotos
    ops.push({ type: 'del', path: app.invPath(`ativos/${pid}`) });
    if (prev.temFoto || prev.temFoto2) {
      const old = await app.db.get(app.invPath(`fotos/${pid}`));
      ops.push({ type: 'set', path: app.invPath(`fotos/${id}`), data: { data: fotos?.data || old?.data || null, data2: fotos?.data2 || old?.data2 || null }, merge: false });
      ops.push({ type: 'del', path: app.invPath(`fotos/${pid}`) });
      fotos = null;
    }
    const full = { ...prev, ...a };
    delete full.id;
    ops.push({ type: 'set', path: app.invPath(`ativos/${id}`), data: full, merge: false });
  } else {
    ops.push({ type: 'set', path: app.invPath(`ativos/${id}`), data: a, merge: true });
  }
  if (fotos && (fotos.data || fotos.data2)) {
    const f = {};
    if (fotos.data) f.data = fotos.data;
    if (fotos.data2) f.data2 = fotos.data2;
    ops.push({ type: 'set', path: app.invPath(`fotos/${id}`), data: f, merge: true });
  }
  for (const o of ops) if (o.data) delete o.data.id;
  await app.db.batch(ops);
  return a;
}

export async function deleteAtivo(app, a) {
  const id = docId(a.plaqueta);
  const ops = [{ type: 'del', path: app.invPath(`ativos/${id}`) }];
  if (a.temFoto || a.temFoto2) ops.push({ type: 'del', path: app.invPath(`fotos/${id}`) });
  if (a.baseId) ops.push({ type: 'set', path: app.invPath(`base/${a.baseId}`), data: { encontrado: false, ativoId: null } });
  if (a.criadoPor) ops.push({ type: 'set', path: app.invPath(`stats/u_${a.criadoPor}`), data: { total: inc(-1) } });
  if (a.dia) ops.push({ type: 'set', path: app.invPath(`stats/d_${a.dia}`), data: { total: inc(-1) } });
  ops.push(histOp(app, id, 'Excluiu', `${a.nome || ''} — ${a.localNome || ''}`));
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
  ops.push({ type: 'set', path: app.invPath(`ativos/${docId(a.plaqueta)}`), data: { baseId, valorContabil: b.valor ?? null, numAntigo: a.numAntigo || b.numAntigo, status: 'L', conciliadoManual: true, atualizadoEm: nowISO() } });
  ops.push(histOp(app, docId(a.plaqueta), 'Conciliou', `com o patrimônio ${baseId} (manual)`));
  await app.db.batch(ops);
}
export async function desconciliar(app, a) {
  const ops = [{ type: 'set', path: app.invPath(`ativos/${docId(a.plaqueta)}`), data: { baseId: null, valorContabil: null, status: 'I', conciliadoManual: false, atualizadoEm: nowISO() } }];
  if (a.baseId) ops.push({ type: 'set', path: app.invPath(`base/${a.baseId}`), data: { encontrado: false, ativoId: null } });
  ops.push(histOp(app, docId(a.plaqueta), 'Desfez conciliação', `patrimônio ${a.baseId || ''}`));
  await app.db.batch(ops);
}

export async function getHistorico(app, plaqueta) {
  return (await app.db.list(app.invPath('historico'), { where: [['plaqueta', '==', docId(plaqueta)]] })).sort((a, b) => (b.em || '').localeCompare(a.em || ''));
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
