import { $, esc, toast, download, fmtDate, fmtDay, docId, STATUS, ESTADOS } from '../util.js';
import { listAll, getCentros, getLocais, getInventario } from '../services.js';

const REPORTS = [
  { id: 'itens', t: 'Relação de itens', d: 'Todos os ativos coletados no inventário, com dados completos.', f: 'XLSX' },
  { id: 'conc', t: 'Relatório de conciliação', d: 'Conciliados, sobra física e sobra contábil, em abas separadas.', f: 'XLSX' },
  { id: 'ficha', t: 'Ficha do ativo', d: 'Ficha com foto de cada ativo de um centro de custo ou local.', f: 'PDF' },
  { id: 'faixa', t: 'Faixa de etiquetas', d: 'Plaquetas usadas e não usadas dentro da faixa do inventário.', f: 'XLSX' },
  { id: 'prod', t: 'Produtividade', d: 'Ativos coletados por técnico e por dia.', f: 'XLSX' },
];

export async function pageRelatorios(view, app) {
  const centros = await getCentros(app);
  const locais = await getLocais(app);
  view.innerHTML = `<div class="reports">${REPORTS.map((r) => `
    <div class="card rep"><div><h3>${r.t}</h3><p class="muted">${r.d}</p>
      ${r.id === 'ficha' ? `<div class="g2"><select id="rc"><option value="">Centro de custo…</option>${centros.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select><select id="rl"><option value="">Todos os locais</option></select></div>` : ''}</div>
      <div class="rep-f"><span class="badge">${r.f}</span><button class="btn primary" data-r="${r.id}">Gerar</button></div></div>`).join('')}</div>`;
  $('#rc').onchange = (e) => { $('#rl').innerHTML = '<option value="">Todos os locais</option>' + locais.filter((l) => l.centroId === e.target.value).map((l) => `<option value="${l.id}">${esc(l.nome)}</option>`).join(''); };
  view.querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => {
    b.disabled = true; const old = b.textContent; b.textContent = 'Gerando…';
    try { await GEN[b.dataset.r](app); } catch (e) { console.error(e); toast(e.message || 'Falha ao gerar o relatório.', 'err'); }
    b.disabled = false; b.textContent = old;
  }));
}

const slug = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
const fname = (app, s, ext) => `${s}_${slug(app.ctx.inventarioNome)}_${new Date().toLocaleDateString('sv-SE')}.${ext}`;
const estado = (k) => { const e = ESTADOS.find((x) => x[0] === k); return e ? `${e[0]} — ${e[1]}` : k || ''; };
const ativoRow = (a) => ({
  'Plaqueta': a.plaqueta, 'Nº antigo': a.numAntigo || '', 'Nome': a.nome, 'Detalhe': a.detalhe || '', 'Marca': a.marca || '', 'Modelo': a.modelo || '',
  'Nº de série': a.serie || '', 'TAG': a.tag || '', 'Dimensão/capacidade': a.dimensao || '', 'Classe': a.classe || '', 'Estado de conservação': estado(a.estado),
  'Status': STATUS[a.status] || '', 'Tipo': a.tipo || '', 'Atributos': Object.entries(a.atributos || {}).map(([k, v]) => `${k}: ${v}`).join('; '), 'Valor contábil': a.valorContabil ?? '', 'Ativo principal': a.principal || '', 'Centro de custo': a.centroNome || '', 'Local': a.localNome || '',
  'Latitude': a.lat ?? '', 'Longitude': a.lng ?? '', 'Observação': a.obs || '', 'Coletado por': a.criadoPorNome || '', 'Data da coleta': fmtDate(a.criadoEm),
});

async function xlsx(app, name, sheets) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const [title, rows] of sheets) {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Aviso: 'Sem registros' }]);
    const keys = Object.keys(rows[0] || { Aviso: 1 });
    ws['!cols'] = keys.map((k) => ({ wch: Math.min(45, Math.max(k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? '').length + 1))) }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31));
  }
  download(name, new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]));
}

const GEN = {
  async itens(app) {
    const rows = await listAll(app, 'ativos');
    await xlsx(app, fname(app, 'relacao_itens', 'xlsx'), [['Ativos', rows.map(ativoRow)]]);
    toast(`Relação gerada com ${rows.length} ativos.`);
  },
  async conc(app) {
    const [ativos, base] = await Promise.all([listAll(app, 'ativos'), listAll(app, 'base', 'numAntigo')]);
    const bmap = new Map(base.map((b) => [b.id, b]));
    const ok = ativos.filter((a) => a.status === 'L').map((a) => { const b = bmap.get(a.baseId) || {}; return { ...ativoRow(a), 'Nº patrimônio (cliente)': b.numAntigo || a.baseId, 'Descrição contábil': b.descricao || '', 'Valor contábil': b.valor ?? '', 'Conciliação': a.conciliadoManual ? 'Manual' : 'Automática' }; });
    const sf = ativos.filter((a) => a.status !== 'L').map(ativoRow);
    const sc = base.filter((b) => !b.encontrado).map((b) => ({ 'Nº patrimônio': b.numAntigo, 'Descrição': b.descricao, 'Centro de custo (cliente)': b.centro || '', 'Local (cliente)': b.local || '', 'Valor': b.valor ?? '', 'Data de aquisição': b.dataAquisicao || '', 'Conta contábil': b.conta || '' }));
    const resumo = [
      { Indicador: 'Itens na base do cliente', Quantidade: base.length },
      { Indicador: 'Ativos coletados', Quantidade: ativos.length },
      { Indicador: 'Conciliados', Quantidade: ok.length },
      { Indicador: 'Sobra física', Quantidade: sf.length },
      { Indicador: 'Sobra contábil', Quantidade: sc.length },
      { Indicador: 'Taxa de conciliação (%)', Quantidade: base.length ? Math.round((ok.length / base.length) * 1000) / 10 : 0 },
    ];
    await xlsx(app, fname(app, 'conciliacao', 'xlsx'), [['Resumo', resumo], ['Conciliados', ok], ['Sobra física', sf], ['Sobra contábil', sc]]);
  },
  async faixa(app) {
    const inv = await getInventario(app, true);
    const ini = Number(inv.faixaIni), fim = Number(inv.faixaFim);
    if (!ini || !fim || fim < ini) throw new Error('Defina a faixa de plaquetas (início e fim) no cadastro do inventário.');
    if (fim - ini > 200000) throw new Error('Faixa muito grande (máximo de 200 mil plaquetas).');
    const width = String(inv.faixaFim).length;
    const ativos = await listAll(app, 'ativos');
    const map = new Map(ativos.map((a) => [a.plaqueta, a]));
    const rows = [];
    for (let n = ini; n <= fim; n++) {
      const p = String(n).padStart(width, '0');
      const a = map.get(p) || map.get(String(n));
      rows.push({ Plaqueta: p, Situação: a ? 'Utilizada' : 'Não utilizada', Nome: a?.nome || '', 'Centro de custo': a?.centroNome || '', Local: a?.localNome || '', 'Coletado por': a?.criadoPorNome || '' });
    }
    const fora = ativos.filter((a) => /^\d+$/.test(a.plaqueta) && (Number(a.plaqueta) < ini || Number(a.plaqueta) > fim)).map(ativoRow);
    await xlsx(app, fname(app, 'faixa_etiquetas', 'xlsx'), [['Faixa', rows], ['Fora da faixa', fora]]);
  },
  async prod(app) {
    const stats = await app.db.list(app.invPath('stats'));
    const u = stats.filter((s) => s.tipo === 'usuario').sort((a, b) => b.total - a.total).map((s) => ({ Técnico: s.nome, 'Ativos coletados': s.total }));
    const d = stats.filter((s) => s.tipo === 'dia').sort((a, b) => a.dia.localeCompare(b.dia)).map((s) => ({ Dia: fmtDay(s.dia), 'Ativos coletados': s.total }));
    await xlsx(app, fname(app, 'produtividade', 'xlsx'), [['Por técnico', u], ['Por dia', d]]);
  },
  async ficha(app) {
    const cId = $('#rc').value, lId = $('#rl').value;
    if (!cId) throw new Error('Escolha o centro de custo para gerar as fichas.');
    const where = lId ? [['localId', '==', lId]] : [['centroId', '==', cId]];
    const ativos = await listAll(app, 'ativos', 'plaqueta', where);
    if (!ativos.length) throw new Error('Nenhum ativo neste centro de custo/local.');
    if (ativos.length > 400) throw new Error(`São ${ativos.length} ativos. Gere por local (até 400 fichas por arquivo).`);
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const logo = await fetch('img/logo.png').then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }));
    const NAVY = [11, 46, 82];
    const header = () => {
      pdf.addImage(logo, 'PNG', 14, 9, 42, 9);
      pdf.setFontSize(9); pdf.setTextColor(100); pdf.text(`Ficha do ativo · ${app.ctx.clienteNome} · ${app.ctx.inventarioNome}`, 196, 15, { align: 'right' });
      pdf.setDrawColor(...NAVY); pdf.setLineWidth(0.5); pdf.line(14, 21, 196, 21);
    };
    const footer = (i, n) => { pdf.setFontSize(8); pdf.setTextColor(120); pdf.text('Vision Core — Soluções Integradas em Gestão Operacional', 14, 289); pdf.text(`Página ${i} de ${n}`, 196, 289, { align: 'right' }); };
    for (let i = 0; i < ativos.length; i++) {
      const a = ativos[i];
      const top = i % 2 === 0 ? 26 : 156;
      if (i % 2 === 0) { if (i) pdf.addPage(); header(); }
      const fx = a.temFoto || a.temFoto2 ? await app.db.get(app.invPath(`fotos/${docId(a.plaqueta)}`)) : null;
      const foto = fx?.data || null, foto2 = fx?.data2 || null;
      pdf.setDrawColor(200); pdf.setLineWidth(0.2); pdf.roundedRect(14, top, 182, 124, 2, 2);
      pdf.setFillColor(...NAVY); pdf.rect(14, top, 182, 10, 'F');
      pdf.setTextColor(255); pdf.setFontSize(11); pdf.setFont(undefined, 'bold');
      pdf.text(`Plaqueta ${a.plaqueta}  ·  ${a.nome || ''}`.slice(0, 80), 18, top + 6.8);
      pdf.setFont(undefined, 'normal');
      const box = (img, y, h, txt) => {
        if (img) { try { const p = pdf.getImageProperties(img); const s = Math.min(70 / p.width, h / p.height); pdf.addImage(img, 'JPEG', 18 + (70 - p.width * s) / 2, y, p.width * s, p.height * s, undefined, 'FAST'); return; } catch {} }
        pdf.setDrawColor(200); pdf.rect(18, y, 70, h); pdf.setTextColor(150); pdf.setFontSize(8); pdf.text(txt, 53, y + h / 2, { align: 'center' });
      };
      box(foto, top + 13, 60, 'Sem foto do bem');
      box(foto2, top + 76, 34, 'Sem foto da plaqueta');
      const fields = [['Nº antigo', a.numAntigo], ['Detalhe', a.detalhe], ['Marca', a.marca], ['Modelo', a.modelo], ['Nº de série', a.serie], ['TAG', a.tag],
        ['Dimensão', a.dimensao], ['Classe', a.classe], ['Estado', estado(a.estado)], ['Status', STATUS[a.status]], ['Centro de custo', a.centroNome], ['Local', a.localNome],
        ...Object.entries(a.atributos || {}).slice(0, 4).map(([k, v]) => [k, v]),
        ['GPS', a.lat ? `${a.lat}, ${a.lng}` : ''], ['Coletado por', `${a.criadoPorNome || ''} · ${fmtDate(a.criadoEm)}`]];
      let y = top + 17;
      for (const [k, v] of fields) {
        pdf.setFontSize(7.5); pdf.setTextColor(110); pdf.text(k.toUpperCase(), 94, y);
        pdf.setFontSize(9.5); pdf.setTextColor(30); pdf.text(String(v || '—').slice(0, 60), 128, y);
        y += fields.length > 14 ? 5.9 : 7.4;
      }
      if (a.obs) { pdf.setFontSize(8.5); pdf.setTextColor(80); pdf.text(`Obs.: ${a.obs}`.slice(0, 110), 18, top + 118); }
    }
    const n = pdf.getNumberOfPages();
    for (let i = 1; i <= n; i++) { pdf.setPage(i); footer(i, n); }
    pdf.save(fname(app, 'fichas', 'pdf'));
  },
};
