import { $, esc, toast, formData } from '../util.js';
import { getInventario, getFaixas } from '../services.js';

const SIZES = [['50x25', '50 × 25 mm'], ['40x25', '40 × 25 mm'], ['60x30', '60 × 30 mm'], ['60x40', '60 × 40 mm'], ['100x50', '100 × 50 mm']];

async function barcodeImg(code, tipo) {
  if (tipo === 'qr') {
    const QR = (await import('qrcode')).default;
    return QR.toDataURL(code, { margin: 0, width: 300, errorCorrectionLevel: 'M' });
  }
  const JsBarcode = (await import('jsbarcode')).default;
  const c = document.createElement('canvas');
  JsBarcode(c, code, { format: 'CODE128', width: 3, height: 90, displayValue: true, fontSize: 30, margin: 0, font: 'Arial', textMargin: 4 });
  return c.toDataURL('image/png');
}

export async function pageEtiquetas(view, app) {
  const inv = await getInventario(app, true);
  const faixas = await getFaixas(app, true);
  view.innerHTML = `
  <div class="grid2">
    <div class="card"><h3>Gerar etiquetas com código de barras</h3>
      <p class="muted">Gera um PDF com uma etiqueta por página, no tamanho do rolo. Imprima na Godex (ou outra impressora térmica) escolhendo o mesmo tamanho de papel no driver e escala 100%.</p>
      <form id="f">
        ${faixas.length || inv.faixaIni ? `<label>Usar uma faixa cadastrada<select id="fx"><option value="">—</option>${inv.faixaIni ? `<option value="${esc(inv.faixaIni)}|${esc(inv.faixaFim)}">Faixa do inventário (${esc(inv.faixaIni)} a ${esc(inv.faixaFim)})</option>` : ''}${faixas.map((f) => `<option value="${esc(f.ini)}|${esc(f.fim)}">${esc(f.nome)} (${esc(f.ini)} a ${esc(f.fim)})</option>`).join('')}</select></label>` : ''}
        <div class="g2"><label>Plaqueta inicial *<input name="ini" inputmode="numeric" placeholder="000001"></label><label>Plaqueta final *<input name="fim" inputmode="numeric" placeholder="000100"></label></div>
        <label>Texto acima do código<input name="texto" value="${esc(app.ctx.clienteNome || 'PATRIMÔNIO')}" maxlength="40"></label>
        <div class="g2"><label>Tamanho da etiqueta<select name="tam">${SIZES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label>Tipo de código<select name="tipo"><option value="c128">Código de barras (Code 128)</option><option value="qr">QR code</option></select></label></div>
        <div class="err" id="e"></div>
        <div class="row-actions left"><button type="button" class="btn" id="prev">Pré-visualizar</button><button type="button" class="btn primary" id="gen">Gerar PDF</button></div>
      </form></div>
    <div class="card"><h3>Pré-visualização</h3><div id="pv" class="muted">Preencha a faixa e clique em Pré-visualizar.</div></div>
  </div>`;
  const fx = $('#fx');
  if (fx) fx.onchange = () => { const [a, b] = fx.value.split('|'); $('[name=ini]').value = a || ''; $('[name=fim]').value = b || ''; };

  const read = () => {
    const d = formData($('#f'));
    const err = $('#e'); err.textContent = '';
    if (!/^\d+$/.test(d.ini) || !/^\d+$/.test(d.fim)) { err.textContent = 'Informe a plaqueta inicial e a final (somente números).'; return null; }
    const a = Number(d.ini), b = Number(d.fim);
    if (b < a) { err.textContent = 'A plaqueta final deve ser maior que a inicial.'; return null; }
    if (b - a + 1 > 3000) { err.textContent = 'Gere no máximo 3.000 etiquetas por arquivo.'; return null; }
    const w = Math.max(d.ini.length, d.fim.length);
    const [lw, lh] = d.tam.split('x').map(Number);
    return { ...d, a, b, w, lw, lh };
  };
  $('#prev').onclick = async () => {
    const d = read(); if (!d) return;
    const code = String(d.a).padStart(d.w, '0');
    const img = await barcodeImg(code, d.tipo);
    const scale = 5;
    $('#pv').innerHTML = `<div class="label-prev" style="width:${d.lw * scale}px;height:${d.lh * scale}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;overflow:hidden">
      <div style="font:700 ${Math.max(9, d.lh * 0.45)}px Arial;color:#000;text-align:center;white-space:nowrap;max-width:96%;overflow:hidden;text-overflow:ellipsis">${esc(d.texto)}</div>
      <img src="${img}" style="max-width:92%;max-height:${d.lh * scale * 0.68}px">${d.tipo === 'qr' ? `<div style="font:700 12px Arial">${code}</div>` : ''}</div>
      <p class="muted small">${d.b - d.a + 1} etiqueta(s): ${code} a ${String(d.b).padStart(d.w, '0')}</p>`;
  };
  $('#gen').onclick = async () => {
    const d = read(); if (!d) return;
    const btn = $('#gen'); btn.disabled = true; btn.textContent = 'Gerando…';
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ unit: 'mm', format: [d.lw, d.lh], orientation: d.lw > d.lh ? 'landscape' : 'portrait' });
      for (let n = d.a; n <= d.b; n++) {
        if (n > d.a) pdf.addPage([d.lw, d.lh], d.lw > d.lh ? 'landscape' : 'portrait');
        const code = String(n).padStart(d.w, '0');
        const img = await barcodeImg(code, d.tipo);
        const m = 2;
        pdf.setFont('helvetica', 'bold'); pdf.setTextColor(0);
        if (d.texto) {
          let fs = Math.min(10, d.lh * 0.32);
          pdf.setFontSize(fs);
          while (fs > 4 && pdf.getTextWidth(d.texto) > d.lw - 2 * m) { fs -= 0.5; pdf.setFontSize(fs); }
          pdf.text(d.texto, d.lw / 2, m + 3, { align: 'center' });
        }
        const top = d.texto ? m + 4.5 : m;
        const availH = d.lh - top - m - (d.tipo === 'qr' ? 4 : 0);
        if (d.tipo === 'qr') {
          const s = Math.min(availH, d.lw - 2 * m);
          pdf.addImage(img, 'PNG', (d.lw - s) / 2, top, s, s);
          pdf.setFontSize(8); pdf.text(code, d.lw / 2, d.lh - m, { align: 'center' });
        } else {
          const iw = d.lw - 2 * m;
          pdf.addImage(img, 'PNG', m, top, iw, availH);
        }
      }
      const blob = pdf.output('blob');
      const { download } = await import('../util.js');
      download(`etiquetas_${String(d.a).padStart(d.w, '0')}_a_${String(d.b).padStart(d.w, '0')}.pdf`, blob);
      toast(`${d.b - d.a + 1} etiquetas geradas.`);
    } catch (e) { console.error(e); toast('Falha ao gerar as etiquetas.', 'err'); }
    btn.disabled = false; btn.textContent = 'Gerar PDF';
  };
}
