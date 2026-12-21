// Utilitários para relatórios em PDF com a identidade da Vision Core
const NAVY = [11, 46, 82], BLUE = [31, 111, 178], SKY = [79, 176, 245], INK = [20, 35, 58], MUTED = [100, 116, 139];

async function dataUrl(src) {
  const b = await fetch(src).then((r) => r.blob());
  return new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
}

/** Cria um documento A4 com capa simples (faixa azul-marinho) e devolve helpers. */
export async function novoPdf({ titulo, subtitulo, orientation = 'portrait' }) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
  const logoB = await dataUrl('img/logo-branco.png'), logo = await dataUrl('img/logo.png');
  const M = 14;
  let y = 0;
  // faixa de título
  pdf.setFillColor(...NAVY); pdf.rect(0, 0, W, 34, 'F');
  pdf.setFillColor(...SKY); pdf.rect(0, 34, 60, 1.2, 'F');
  pdf.addImage(logoB, 'PNG', M, 9, 52, 11.2);
  pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15);
  pdf.text(titulo, W - M, 15, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(198, 212, 230);
  if (subtitulo) pdf.text(subtitulo, W - M, 22, { align: 'right', maxWidth: W - 90 });
  pdf.text(`Emitido em ${new Date().toLocaleString('pt-BR')}`, W - M, 28, { align: 'right' });
  y = 44;
  const header = () => {
    pdf.addImage(logo, 'PNG', M, 8, 36, 7.8);
    pdf.setFontSize(8.5); pdf.setTextColor(...MUTED); pdf.text(titulo, W - M, 13, { align: 'right' });
    pdf.setDrawColor(...NAVY); pdf.setLineWidth(0.4); pdf.line(M, 18, W - M, 18);
    pdf.setDrawColor(...SKY); pdf.setLineWidth(0.8); pdf.line(M, 18, M + 30, 18);
    y = 25;
  };
  const ensure = (h) => { if (y + h > H - 16) { pdf.addPage(); header(); } };
  const api = {
    pdf, W, H, M,
    get y() { return y; }, set y(v) { y = v; },
    ensure,
    h2(t) { ensure(12); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); pdf.setTextColor(...INK); pdf.text(t, M, y + 5); pdf.setFillColor(...BLUE); pdf.rect(M, y + 7, 14, 0.8, 'F'); y += 12; },
    p(t, size = 9.5) { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size); pdf.setTextColor(...INK); const lines = pdf.splitTextToSize(String(t), W - 2 * M); ensure(lines.length * 4.6 + 2); pdf.text(lines, M, y + 4); y += lines.length * 4.6 + 2; },
    kpis(items) { // [[rótulo, valor, cor?]]
      const n = items.length, gap = 4, w = (W - 2 * M - gap * (n - 1)) / n;
      ensure(24);
      items.forEach(([l, v, c], i) => {
        const x = M + i * (w + gap);
        pdf.setFillColor(246, 249, 252); pdf.setDrawColor(226, 232, 240); pdf.roundedRect(x, y, w, 20, 2, 2, 'FD');
        pdf.setFillColor(...(c || BLUE)); pdf.rect(x, y + 3, 1.2, 14, 'F');
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(...MUTED); pdf.text(String(l).toUpperCase(), x + 4, y + 7, { maxWidth: w - 6 });
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.setTextColor(...INK); pdf.text(String(v), x + 4, y + 15.5, { maxWidth: w - 6 });
      });
      y += 25;
    },
    barra(label, pct, cor = BLUE) {
      ensure(10);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...INK); pdf.text(label, M, y + 4);
      const x = M + 62, w = W - 2 * M - 62 - 18;
      pdf.setFillColor(238, 242, 247); pdf.roundedRect(x, y + 1, w, 4, 1.5, 1.5, 'F');
      pdf.setFillColor(...cor); pdf.roundedRect(x, y + 1, Math.max(1, (w * Math.min(100, pct)) / 100), 4, 1.5, 1.5, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.text(`${pct.toLocaleString('pt-BR')}%`, W - M, y + 4.5, { align: 'right' });
      y += 8;
    },
    tabela(cols, rows, { widths, size = 8 } = {}) {
      const tw = W - 2 * M;
      const ws = widths || cols.map(() => tw / cols.length);
      const lh = size * 0.42 + 1.2;
      const head = () => {
        ensure(9);
        pdf.setFillColor(...NAVY); pdf.rect(M, y, tw, 7, 'F');
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(size); pdf.setTextColor(255);
        let x = M; cols.forEach((c, i) => { pdf.text(String(c), x + 1.5, y + 4.8, { maxWidth: ws[i] - 3 }); x += ws[i]; });
        y += 7;
      };
      head();
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size);
      rows.forEach((r, ri) => {
        const cells = r.map((c, i) => pdf.splitTextToSize(String(c ?? '—'), ws[i] - 3));
        const h = Math.max(...cells.map((c) => c.length)) * lh + 2.5;
        if (y + h > H - 16) { pdf.addPage(); header(); head(); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(size); }
        if (ri % 2) { pdf.setFillColor(248, 250, 252); pdf.rect(M, y, tw, h, 'F'); }
        pdf.setTextColor(...INK);
        let x = M; cells.forEach((c, i) => { pdf.text(c, x + 1.5, y + lh + 0.6); x += ws[i]; });
        pdf.setDrawColor(238, 242, 246); pdf.line(M, y + h, M + tw, y + h);
        y += h;
      });
      y += 4;
    },
    salvar(nome) {
      const n = pdf.getNumberOfPages();
      for (let i = 1; i <= n; i++) {
        pdf.setPage(i);
        pdf.setFontSize(7.5); pdf.setTextColor(...MUTED); pdf.setFont('helvetica', 'normal');
        pdf.text('Vision Core — Soluções Integradas em Gestão Operacional', M, H - 7);
        pdf.text(`Página ${i} de ${n}`, W - M, H - 7, { align: 'right' });
      }
      pdf.save(nome);
    },
  };
  return api;
}
