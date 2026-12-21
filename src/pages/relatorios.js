import { $, esc, toast, modal, download, fmtDate, fmtDay, docId, STATUS, ESTADOS } from '../util.js';
import { listAll, getCentros, getLocais, getInventario } from '../services.js';

const REPORTS = [
  { id: 'itens', t: 'Relação de itens', d: 'Todos os ativos coletados no inventário, com dados completos.', f: 'XLSX' },
  { id: 'conc', t: 'Relatório de conciliação', d: 'Conciliados, sobra física e sobra contábil, em abas separadas.', f: 'XLSX' },
  { id: 'ficha', t: 'Ficha do ativo', d: 'Ficha com foto de cada ativo de um centro de custo ou local.', f: 'PDF' },
  { id: 'faixa', t: 'Faixa de etiquetas', d: 'Plaquetas usadas e não usadas dentro da faixa do inventário.', f: 'XLSX' },
  { id: 'prod', t: 'Produtividade da equipe', d: 'Itens por hora de cada técnico pela jornada real em campo (primeiro ao último lançamento do dia, descontando pausas acima de 60 min), e tabela técnico × dia.', f: 'Tela + XLSX' },
];

export async function pageRelatorios(view, app) {
  const centros = await getCentros(app);
  const locais = await getLocais(app);
  const lista = REPORTS.filter((r) => app.profile.perfil !== 'cliente' || !['prod', 'faixa'].includes(r.id)); // o cliente não vê a equipe
  view.innerHTML = `<div class="reports">${lista.map((r) => `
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
  'Plaqueta': a.plaqueta, 'Nº antigo': a.numAntigo || '', 'Descrição simples': a.nome, 'Descrição completa': a.detalhe || '', 'Marca': a.marca || '', 'Modelo': a.modelo || '',
  'Nº de série': a.serie || '', 'TAG': a.tag || '', 'Dimensão/capacidade': a.dimensao || '', 'Conta contábil / classe': a.classe || '', 'Estado de conservação': estado(a.estado), 'Idade aparente': a.idadeAparente ?? '', 'Quantidade': a.quantidade || 1,
  'Status': STATUS[a.status] || '', 'Tipo': a.tipo || '', 'Atributos': Object.entries(a.atributos || {}).map(([k, v]) => `${k}: ${v}`).join('; '), 'Valor contábil': a.valorContabil ?? '', 'Ativo principal': a.principal || '', 'Centro de custo': a.centroNome || '', 'Local': a.localNome || '', 'Pavimento': a.pavimento || '', 'Processo': a.processo || '', 'Situação': ({ transferencia: 'Em transferência', transferido: 'Transferido', baixado: 'Baixado' })[a.situacao] || 'Ativo', 'Nível de conciliação': a.baseId ? a.nivel || '' : '',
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
    const ativos = await listAll(app, 'ativos');
    const inv = await getInventario(app);
    const tz = inv.fuso || 'America/Sao_Paulo';
    const dia = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: tz });
    const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
    const m = new Map(); // usuario|dia -> datas
    for (const a of ativos) { if (!a.criadoEm) continue; const k = `${a.criadoPorNome || '—'}|${dia(a.criadoEm)}`; m.set(k, [...(m.get(k) || []), a.criadoEm]); }
    const linhas = [...m].map(([k, ts]) => {
      const [u, d] = k.split('|'); ts.sort();
      let jorn = 0; for (let i = 1; i < ts.length; i++) { const g = (new Date(ts[i]) - new Date(ts[i - 1])) / 60000; if (g <= 60) jorn += g; }
      return { u, d, n: ts.length, ini: hora(ts[0]), fim: hora(ts[ts.length - 1]), jorn };
    }).sort((a, b) => a.u.localeCompare(b.u) || a.d.localeCompare(b.d));
    const users = [...new Set(linhas.map((l) => l.u))];
    const resumo = users.map((u) => {
      const ls = linhas.filter((l) => l.u === u), validas = ls.filter((l) => l.jorn >= 60);
      const itens = validas.reduce((s, l) => s + l.n, 0), min = validas.reduce((s, l) => s + l.jorn, 0);
      return { u, total: ls.reduce((s, l) => s + l.n, 0), dias: ls.length, ih: min ? itens / (min / 60) : null };
    }).sort((a, b) => b.total - a.total);
    const dias = [...new Set(linhas.map((l) => l.d))].sort();
    const fmtH = (min) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}`;
    const ok = await modal('Produtividade da equipe', `
      <p class="muted small">Itens por hora consideram só os dias com pelo menos 60 minutos de jornada. Horários no fuso do inventário.</p>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Técnico</th><th>Ativos</th><th>Dias</th><th>Itens/hora</th></tr></thead><tbody>
      ${resumo.map((r) => `<tr><td><b>${esc(r.u)}</b></td><td>${r.total}</td><td>${r.dias}</td><td>${r.ih ? r.ih.toFixed(1).replace('.', ',') : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sem coletas.</td></tr>'}</tbody></table></div>
      ${dias.length ? `<h4>Técnico × dia</h4><div class="table-wrap"><table class="tbl"><thead><tr><th>Técnico</th>${dias.map((d) => `<th>${fmtDay(d).slice(0, 5)}</th>`).join('')}<th>Total</th></tr></thead><tbody>
      ${users.map((u) => `<tr><td><b>${esc(u)}</b></td>${dias.map((d) => { const l = linhas.find((x) => x.u === u && x.d === d); return `<td title="${l ? `${l.ini}–${l.fim} · jornada ${fmtH(l.jorn)}` : ''}">${l ? l.n : '—'}</td>`; }).join('')}<td><b>${linhas.filter((l) => l.u === u).reduce((s, l) => s + l.n, 0)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}`,
      { wide: true, actions: [{ label: 'Fechar', value: false }, { label: 'Baixar Excel', cls: 'primary', value: true }] });
    if (!ok) return;
    await xlsx(app, fname(app, 'produtividade', 'xlsx'), [
      ['Resumo', resumo.map((r) => ({ Técnico: r.u, 'Ativos coletados': r.total, 'Dias em campo': r.dias, 'Itens por hora': r.ih ? Math.round(r.ih * 10) / 10 : '' }))],
      ['Por dia', linhas.map((l) => ({ Técnico: l.u, Dia: fmtDay(l.d), Ativos: l.n, 'Primeiro lançamento': l.ini, 'Último lançamento': l.fim, 'Jornada (h)': Math.round((l.jorn / 60) * 100) / 100, 'Itens por hora': l.jorn >= 60 ? Math.round((l.n / (l.jorn / 60)) * 10) / 10 : '' }))],
    ]);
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
