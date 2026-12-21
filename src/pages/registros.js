// Registros da coordenação: ocorrências do projeto e itens que não serão inventariados
import { $, $$, esc, toast, modal, confirmBox, formData, fmtNum, fmtDate, fmtDay, nowISO, today, compressImage } from '../util.js';
import { getCentros, getLocais, getExcluidos, getInventario } from '../services.js';
import { novoPdf } from '../pdf.js';
import { icon } from '../icons.js';

export const MOTIVOS = ['Bem de terceiro / locado', 'Comodato', 'Bem pessoal de funcionário', 'Fora do escopo contratado', 'Material de consumo / estoque', 'Em manutenção ou fora da unidade', 'Será baixado / descartado', 'Outro'];
const TIPOS_OC = ['Acesso negado / área bloqueada', 'Atraso ou paralisação', 'Falta de material ou etiquetas', 'Divergência com o cliente', 'Mudança de escopo', 'Acidente ou incidente', 'Equipamento ou sistema', 'Outro'];
const IMPACTO = { baixo: ['Baixo', ''], medio: ['Médio', 'warn'], alto: ['Alto', 'st-D'] };
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const localTxt = (x) => [x.centroNome, x.localNome].filter(Boolean).join(' › ') || 'Todo o inventário';

// ======================================================= Ocorrências (por projeto)
export async function ocorrencias(v, app, alive) {
  const base = `projetos/${app.ctx.projetoId}/ocorrencias`;
  const rows = (await app.db.list(base)).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || '').localeCompare(a.criadoEm || ''));
  if (!alive()) return;
  const st = { status: '', busca: '' };
  const abertas = rows.filter((r) => r.status !== 'resolvida').length;
  v.innerHTML = `
  <p class="muted">Registro do que aconteceu no projeto <b>${esc(app.ctx.projetoNome)}</b>: áreas sem acesso, atrasos, mudanças de escopo, divergências. Fica com data, quem informou e como foi resolvido, e vale para todos os inventários do projeto.</p>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Ocorrências</div><div class="kpi-v">${fmtNum(rows.length)}</div><div class="kpi-s">no projeto</div></div>
    <div class="kpi warn"><div class="kpi-l">Em aberto</div><div class="kpi-v">${fmtNum(abertas)}</div><div class="kpi-s">${fmtNum(rows.filter((r) => r.status !== 'resolvida' && r.impacto === 'alto').length)} de impacto alto</div></div>
    <div class="kpi ok"><div class="kpi-l">Resolvidas</div><div class="kpi-v">${fmtNum(rows.length - abertas)}</div><div class="kpi-s">&nbsp;</div></div>
  </div>
  <div class="filters"><input id="ob" placeholder="Buscar ocorrência">
    <select id="os"><option value="">Todas</option><option value="aberta">Em aberto</option><option value="resolvida">Resolvidas</option></select>
    <button class="btn primary sm" id="onew">${icon('plus', 15)} Registrar ocorrência</button>
    <button class="btn sm" id="opdf" ${rows.length ? '' : 'disabled'}>${icon('filetext', 15)} Gerar PDF</button></div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th class="hide-m">Informado por</th><th>Impacto</th><th>Situação</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>`;

  const filtradas = () => rows.filter((r) => (!st.status || (st.status === 'resolvida' ? r.status === 'resolvida' : r.status !== 'resolvida'))
    && (!st.busca || [r.tipo, r.descricao, r.responsavel, r.inventarioNome, r.solucao].join(' ').toUpperCase().includes(st.busca)));
  const render = () => {
    $('#tb').innerHTML = filtradas().map((r) => `<tr data-id="${esc(r.id)}"><td>${fmtDay(r.data)}</td><td>${esc(r.tipo)}</td>
      <td>${esc(r.descricao)}${r.inventarioNome ? `<br><span class="muted small">${esc(r.inventarioNome)}${r.local ? ' · ' + esc(r.local) : ''}</span>` : ''}${r.solucao ? `<br><span class="small"><b>Solução:</b> ${esc(r.solucao)}</span>` : ''}</td>
      <td class="hide-m">${esc(r.responsavel || '—')}<br><span class="muted small">registrado por ${esc(r.registradoPor || '')}</span></td>
      <td><span class="badge ${IMPACTO[r.impacto]?.[1] || ''}">${IMPACTO[r.impacto]?.[0] || '—'}</span></td>
      <td>${r.status === 'resolvida' ? `<span class="badge st-L">Resolvida</span><br><span class="muted small">${fmtDay(r.resolvidaEm?.slice(0, 10))}</span>` : '<span class="badge warn">Em aberto</span>'}</td>
      <td class="acts">${r.status === 'resolvida' ? '' : '<button class="btn sm primary" data-a="res">Resolver</button>'}<button class="icon-btn" data-a="edit" title="Editar">${icon('edit')}</button><button class="icon-btn danger" data-a="del" title="Excluir">${icon('trash')}</button></td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">Nenhuma ocorrência registrada.</td></tr>';
    $$('[data-a]', v).forEach((b) => (b.onclick = () => act(b.dataset.a, rows.find((r) => r.id === b.closest('tr').dataset.id))));
  };
  const reload = () => ocorrencias(v, app, alive);

  async function form(o = {}) {
    const ok = await modal(o.id ? 'Editar ocorrência' : 'Registrar ocorrência', `<form id="of">
      <div class="g2"><label>Data *<input type="date" name="data" value="${esc(o.data || today())}"></label>
        <label>Tipo *<select name="tipo">${TIPOS_OC.map((t) => `<option ${o.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <label>O que aconteceu *<textarea name="descricao" rows="3">${esc(o.descricao || '')}</textarea></label>
      <div class="g2"><label>Quem informou / envolvido<input name="responsavel" value="${esc(o.responsavel || '')}" placeholder="Nome e área"></label>
        <label>Área / local<input name="local" value="${esc(o.local || '')}"></label></div>
      <div class="g2"><label>Impacto<select name="impacto">${Object.entries(IMPACTO).map(([k, [t]]) => `<option value="${k}" ${(o.impacto || 'medio') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Inventário<input name="inventarioNome" value="${esc(o.inventarioNome ?? app.ctx.inventarioNome ?? '')}"></label></div>
      ${o.status === 'resolvida' ? `<label>Solução<textarea name="solucao" rows="2">${esc(o.solucao || '')}</textarea></label>` : ''}
      <div class="err" id="oe"></div></form>`, {
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const d = formData($('#of', w));
        if (!d.descricao?.trim()) { $('#oe', w).textContent = 'Descreva a ocorrência.'; return false; }
        if (o.id) await app.db.set(`${base}/${o.id}`, { ...d, atualizadoEm: nowISO() });
        else await app.db.add(base, { ...d, status: 'aberta', registradoPor: app.profile.nome, registradoUid: app.user.uid, criadoEm: nowISO() });
        toast('Ocorrência salva.'); return true;
      } }] });
    if (ok) reload();
  }
  async function act(a, r) {
    if (a === 'edit') return form(r);
    if (a === 'del') { if (await confirmBox('Excluir ocorrência', 'Excluir este registro? Não dá para desfazer.', 'Excluir', 'danger')) { await app.db.del(`${base}/${r.id}`); reload(); } return; }
    if (a === 'res') {
      const ok = await modal('Resolver ocorrência', `<p>${esc(r.descricao)}</p><label>Como foi resolvida *<textarea id="sol" rows="3"></textarea></label><div class="err" id="se"></div>`, {
        actions: [{ label: 'Cancelar', value: null }, { label: 'Marcar como resolvida', cls: 'primary', onClick: async (w) => {
          const s = $('#sol', w).value.trim(); if (!s) { $('#se', w).textContent = 'Descreva a solução.'; return false; }
          await app.db.set(`${base}/${r.id}`, { status: 'resolvida', solucao: s, resolvidaEm: nowISO(), resolvidaPor: app.profile.nome }); return true;
        } }] });
      if (ok) { toast('Ocorrência resolvida.'); reload(); }
    }
  }
  $('#ob').oninput = (e) => { st.busca = e.target.value.trim().toUpperCase(); render(); };
  $('#os').onchange = (e) => { st.status = e.target.value; render(); };
  $('#onew').onclick = () => form();
  $('#opdf').onclick = async () => {
    const fs = filtradas();
    const doc = await novoPdf({ titulo: 'Relatório de ocorrências', subtitulo: `${app.ctx.clienteNome} · ${app.ctx.projetoNome}` });
    doc.kpis([['Ocorrências', fmtNum(fs.length)], ['Em aberto', fmtNum(fs.filter((r) => r.status !== 'resolvida').length), [224, 138, 0]], ['Resolvidas', fmtNum(fs.filter((r) => r.status === 'resolvida').length), [18, 161, 80]]]);
    doc.h2('Ocorrências registradas');
    doc.tabela(['Data', 'Tipo', 'Descrição', 'Informado por', 'Impacto', 'Situação / solução'],
      fs.map((r) => [fmtDay(r.data), r.tipo, [r.descricao, r.inventarioNome, r.local].filter(Boolean).join(' — '), r.responsavel || '—', IMPACTO[r.impacto]?.[0] || '—', r.status === 'resolvida' ? `Resolvida em ${fmtDay(r.resolvidaEm?.slice(0, 10))}: ${r.solucao || ''}` : 'Em aberto']),
      { widths: [18, 30, 56, 28, 14, 36], size: 7.5 });
    doc.salvar(`ocorrencias-${slug(app.ctx.projetoNome)}.pdf`);
  };
  render();
}

// ======================================================= Itens que não serão inventariados (gestão)
export async function naoInventariar(v, app, alive) {
  const P = (s) => app.invPath(s);
  const [rows, centros, locais] = await Promise.all([getExcluidos(app, true), getCentros(app), getLocais(app, null)]);
  if (!alive()) return;
  const st = { busca: '', resp: '' };
  const resps = [...new Set(rows.map((r) => r.informadoPor).filter(Boolean))].sort();
  v.innerHTML = `
  <p class="muted">Itens que o cliente pediu para <b>não inventariar</b> (bens de terceiros, comodato, fora do escopo…). Os técnicos veem esta lista no celular para não plaquetar esses itens. Gere o PDF para formalizar por e-mail com o responsável que informou.</p>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Itens registrados</div><div class="kpi-v">${fmtNum(rows.length)}</div><div class="kpi-s">${fmtNum(rows.reduce((a, r) => a + (Number(r.quantidade) || 1), 0))} unidades</div></div>
    <div class="kpi"><div class="kpi-l">Responsáveis que informaram</div><div class="kpi-v">${fmtNum(resps.length)}</div><div class="kpi-s">&nbsp;</div></div>
    <div class="kpi warn"><div class="kpi-l">Ainda não formalizados</div><div class="kpi-v">${fmtNum(rows.filter((r) => !r.formalizadoEm).length)}</div><div class="kpi-s">sem PDF gerado</div></div>
  </div>
  <div class="filters"><input id="xb" placeholder="Buscar item">
    <select id="xr"><option value="">Todos os responsáveis</option>${resps.map((r) => `<option>${esc(r)}</option>`).join('')}</select>
    <button class="btn primary sm" id="xnew">${icon('plus', 15)} Registrar item</button>
    <button class="btn sm" id="xpdf" ${rows.length ? '' : 'disabled'}>${icon('filetext', 15)} Gerar PDF para e-mail</button></div>
  <p class="muted small" id="xsel"></p>
  <div class="ex-grid" id="xg"></div>`;

  const filtradas = () => rows.filter((r) => (!st.resp || r.informadoPor === st.resp) && (!st.busca || [r.nome, r.descricao, r.motivo, r.informadoPor, r.centroNome, r.localNome].join(' ').toUpperCase().includes(st.busca)));
  const sel = () => $$('.xs', v).filter((c) => c.checked).map((c) => rows.find((r) => r.id === c.dataset.id));
  const updSel = () => { const n = sel().length; $('#xsel').textContent = n ? `${n} item(ns) marcado(s): o PDF vai só com eles.` : 'Nenhum item marcado: o PDF vai com todos os itens do filtro.'; };
  const render = () => {
    $('#xg').innerHTML = filtradas().map((r) => cardHtml(r, true)).join('') || '<div class="empty">Nenhum item registrado. Use "Registrar item" quando o cliente indicar algo que não deve ser inventariado.</div>';
    $$('.xs', v).forEach((c) => (c.onchange = updSel)); updSel();
    $$('[data-a]', v).forEach((b) => (b.onclick = async () => {
      const r = rows.find((x) => x.id === b.closest('[data-id]').dataset.id);
      if (b.dataset.a === 'edit') return form(r);
      if (b.dataset.a === 'foto') return verFoto(r);
      if (await confirmBox('Excluir item', `Tirar "${r.nome}" da lista de itens não inventariados? Os técnicos deixam de vê-lo.`, 'Excluir', 'danger')) { await app.db.del(P(`excluidos/${r.id}`)); naoInventariar(v, app, alive); }
    }));
  };

  async function form(o = {}) {
    let foto = o.foto || null;
    const ok = await modal(o.id ? 'Editar item não inventariado' : 'Registrar item que não será inventariado', `<form id="xf">
      <div class="ex-form">
        <div class="foto-box"><div class="foto-prev" id="xprev">${foto ? `<img src="${foto}" alt="Foto">` : 'Sem foto'}</div>
          <label class="btn">${icon('camera')} Foto do item *<input type="file" accept="image/*" capture="environment" id="xfin" hidden></label></div>
        <div>
          <label>Nome do item *<input name="nome" value="${esc(o.nome || '')}" style="text-transform:uppercase" placeholder="Ex.: IMPRESSORA MULTIFUNCIONAL"></label>
          <label>Descrição<textarea name="descricao" rows="2" placeholder="Marca, modelo, cor, nº de série, como identificar">${esc(o.descricao || '')}</textarea></label>
          <div class="g2"><label>Quantidade<input name="quantidade" type="number" min="1" value="${esc(o.quantidade || 1)}"></label>
            <label>Motivo *<select name="motivo">${MOTIVOS.map((m) => `<option ${o.motivo === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label></div>
        </div>
      </div>
      <div class="g2"><label>Centro de custo<select name="centroId"><option value="">Todo o inventário</option>${centros.map((c) => `<option value="${esc(c.id)}" ${o.centroId === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
        <label>Local<select name="localId"></select></label></div>
      <label>Observação<input name="obs" value="${esc(o.obs || '')}" placeholder="Ex.: pertence à empresa X, contrato nº…"></label>
      <fieldset><legend>Quem informou (cliente)</legend>
        <div class="g2"><label>Nome do responsável *<input name="informadoPor" list="dl-resp" value="${esc(o.informadoPor || '')}"></label>
          <label>Cargo / área<input name="cargo" value="${esc(o.cargo || '')}"></label></div>
        <datalist id="dl-resp">${resps.map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
        <div class="g2"><label>E-mail<input name="email" type="email" value="${esc(o.email || '')}"></label>
          <label>Data em que informou *<input type="date" name="dataInformada" value="${esc(o.dataInformada || today())}"></label></div>
      </fieldset>
      <div class="err" id="xe"></div></form>`, {
      wide: true,
      actions: [{ label: 'Cancelar', value: null }, { label: 'Salvar', cls: 'primary', onClick: async (w) => {
        const d = formData($('#xf', w));
        const e = $('#xe', w);
        if (!foto) { e.textContent = 'Tire ou anexe a foto do item.'; return false; }
        if (!d.nome?.trim()) { e.textContent = 'Informe o nome do item.'; return false; }
        if (!d.informadoPor?.trim()) { e.textContent = 'Informe quem do cliente pediu para não inventariar.'; return false; }
        const c = centros.find((x) => x.id === d.centroId), l = locais.find((x) => x.id === d.localId);
        const data = { ...d, nome: d.nome.trim().toUpperCase(), quantidade: Math.max(1, Number(d.quantidade) || 1), foto, centroId: c?.id || '', centroNome: c?.nome || '', localId: l?.id || '', localNome: l?.nome || '', atualizadoEm: nowISO() };
        if (o.id) await app.db.set(P(`excluidos/${o.id}`), data);
        else await app.db.add(P('excluidos'), { ...data, registradoPor: app.profile.nome, criadoEm: nowISO() });
        toast('Item registrado. Os técnicos já veem na lista "Não inventariar".'); return true;
      } }],
      onOpen: (w) => {
        const fill = () => { const cid = $('[name=centroId]', w).value; const ls = locais.filter((l) => l.centroId === cid);
          $('[name=localId]', w).innerHTML = `<option value="">${cid ? 'Todo o centro' : '—'}</option>` + ls.map((l) => `<option value="${esc(l.id)}" ${o.localId === l.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('');
          $('[name=localId]', w).disabled = !cid; };
        $('[name=centroId]', w).onchange = fill; fill();
        $('#xfin', w).onchange = async (ev) => { const f = ev.target.files[0]; if (!f) return; foto = await compressImage(f, 900, 0.7); $('#xprev', w).innerHTML = `<img src="${foto}" alt="Foto">`; };
      },
    });
    if (ok) naoInventariar(v, app, alive);
  }

  $('#xb').oninput = (e) => { st.busca = e.target.value.trim().toUpperCase(); render(); };
  $('#xr').onchange = (e) => { st.resp = e.target.value; render(); };
  $('#xnew').onclick = () => form();
  $('#xpdf').onclick = async () => {
    const itens = sel().length ? sel() : filtradas();
    if (!itens.length) return toast('Nenhum item para o PDF.', 'warn');
    const b = $('#xpdf'); b.disabled = true;
    try {
      await pdfNaoInventariados(app, itens);
      const agora = nowISO();
      await Promise.all(itens.filter((r) => !r.formalizadoEm).map((r) => app.db.set(P(`excluidos/${r.id}`), { formalizadoEm: agora, formalizadoPor: app.profile.nome })));
      const emails = [...new Set(itens.map((r) => r.email).filter(Boolean))];
      await modal('PDF gerado', `<p>O arquivo foi baixado. Anexe-o ao e-mail para o responsável do cliente.</p>
        ${emails.length ? `<p class="muted small">E-mail(s) informado(s): <b>${esc(emails.join(', '))}</b></p>` : ''}
        <label>Sugestão de texto para o e-mail<textarea id="mt" rows="7" readonly>${esc(textoEmail(app, itens))}</textarea></label>`, {
        actions: [{ label: 'Copiar texto', onClick: async (w) => { try { await navigator.clipboard.writeText($('#mt', w).value); toast('Texto copiado.'); } catch { $('#mt', w).select(); } return false; } }, { label: 'Fechar', cls: 'primary', value: true }] });
    } finally { b.disabled = false; }
    naoInventariar(v, app, alive);
  };
  render();
}

function textoEmail(app, itens) {
  const nomes = [...new Set(itens.map((r) => r.informadoPor).filter(Boolean))];
  return `Prezado(a) ${nomes.join(', ') || ''},

Conforme alinhado, segue em anexo a relação dos ${itens.length} item(ns) que NÃO serão inventariados no inventário "${app.ctx.inventarioNome}" (${app.ctx.clienteNome}), com foto, descrição, local e motivo de cada um.

Pedimos a gentileza de confirmar a relação respondendo este e-mail. Caso algum item deva ser incluído no inventário, por favor nos avise.

Atenciosamente,
${app.profile.nome}
Vision Core — Soluções Integradas em Gestão Operacional`;
}

export async function pdfNaoInventariados(app, itens) {
  const doc = await novoPdf({ titulo: 'Itens não inventariados', subtitulo: `${app.ctx.clienteNome} · ${app.ctx.inventarioNome}` });
  const { pdf, W, M } = doc;
  const inv = await getInventario(app);
  const resps = [...new Set(itens.map((r) => r.informadoPor + (r.cargo ? ` (${r.cargo})` : '')).filter(Boolean))];
  doc.h2('Termo de registro');
  doc.p(`Registramos que, por informação do(s) responsável(is) do cliente identificado(s) abaixo, os itens relacionados neste documento NÃO serão inventariados no inventário "${app.ctx.inventarioNome}"${inv.unidade ? `, unidade ${inv.unidade}` : ''}, do cliente ${app.ctx.clienteNome}, realizado pela Vision Core. Esses itens não recebem plaqueta e não entram na conciliação com a base contábil.`);
  doc.p(`Informado por: ${resps.join('; ') || '—'}.`);
  doc.kpis([['Itens', fmtNum(itens.length)], ['Unidades', fmtNum(itens.reduce((a, r) => a + (Number(r.quantidade) || 1), 0))], ['Responsáveis', fmtNum(resps.length)]]);
  doc.h2('Resumo');
  doc.tabela(['#', 'Item', 'Local', 'Qtd', 'Motivo', 'Informado por', 'Data'],
    itens.map((r, i) => [i + 1, r.nome, localTxt(r), r.quantidade || 1, r.motivo, r.informadoPor, fmtDay(r.dataInformada)]),
    { widths: [8, 42, 38, 10, 34, 30, 20], size: 7.5 });
  doc.h2('Itens com foto');
  const CH = 58;
  for (const [i, r] of itens.entries()) {
    doc.ensure(CH + 4);
    const y = doc.y;
    pdf.setDrawColor(226, 232, 240); pdf.setFillColor(250, 251, 253); pdf.roundedRect(M, y, W - 2 * M, CH, 2, 2, 'FD');
    // foto ajustada à caixa
    const box = 52;
    if (r.foto) {
      try {
        const p = pdf.getImageProperties(r.foto); const k = Math.min(box / p.width, box / p.height);
        const w = p.width * k, h = p.height * k;
        pdf.addImage(r.foto, 'JPEG', M + 3 + (box - w) / 2, y + 3 + (box - h) / 2, w, h);
      } catch { /* foto inválida */ }
    }
    const x = M + box + 8, tw = W - M - x - 4;
    let yy = y + 8;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(20, 35, 58);
    pdf.text(`${i + 1}. ${r.nome}${Number(r.quantidade) > 1 ? `  (x${r.quantidade})` : ''}`, x, yy, { maxWidth: tw }); yy += 6;
    const linha = (rot, val) => {
      if (!val) return;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); pdf.setTextColor(100, 116, 139); pdf.text(rot.toUpperCase(), x, yy);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(20, 35, 58);
      const ls = pdf.splitTextToSize(String(val), tw - 32).slice(0, 3); pdf.text(ls, x + 32, yy); yy += ls.length * 4.2 + 1.2;
    };
    linha('Descrição', r.descricao); linha('Local', localTxt(r)); linha('Motivo', r.motivo); linha('Observação', r.obs);
    linha('Informado por', [r.informadoPor, r.cargo].filter(Boolean).join(' — ') + (r.email ? ` · ${r.email}` : '')); linha('Data', fmtDay(r.dataInformada));
    linha('Registrado por', `${r.registradoPor || ''} (Vision Core)`);
    doc.y = y + CH + 4;
  }
  doc.ensure(40);
  doc.h2('Ciência');
  doc.p('Declaro estar de acordo com a relação acima de itens que não serão inventariados.');
  const yS = doc.y + 18;
  pdf.setDrawColor(20, 35, 58); pdf.setLineWidth(0.3);
  pdf.line(M, yS, M + 75, yS); pdf.line(W - M - 75, yS, W - M, yS);
  pdf.setFontSize(8.5); pdf.setTextColor(100, 116, 139);
  pdf.text(`Responsável do cliente${resps.length === 1 ? ': ' + resps[0] : ''}`, M, yS + 5, { maxWidth: 75 });
  pdf.text(`Vision Core: ${app.profile.nome}`, W - M - 75, yS + 5, { maxWidth: 75 });
  doc.y = yS + 12;
  doc.salvar(`itens-nao-inventariados-${slug(app.ctx.inventarioNome)}.pdf`);
}

function cardHtml(r, gestor) {
  return `<div class="ex-card" data-id="${esc(r.id)}">
    <button class="ex-foto" data-a="foto" title="Ampliar foto">${r.foto ? `<img src="${r.foto}" alt="${esc(r.nome)}">` : icon('image', 28)}</button>
    <div class="ex-body">
      <div class="ex-t">${gestor ? `<input type="checkbox" class="xs" data-id="${esc(r.id)}" aria-label="Marcar para o PDF">` : ''}<b>${esc(r.nome)}</b>${Number(r.quantidade) > 1 ? ` <span class="badge">× ${r.quantidade}</span>` : ''}</div>
      ${r.descricao ? `<div class="small">${esc(r.descricao)}</div>` : ''}
      <div class="ex-m">${icon('pin', 13)} ${esc(localTxt(r))}</div>
      <div class="ex-m"><span class="badge warn">${esc(r.motivo || '')}</span></div>
      <div class="muted small">Informado por <b>${esc(r.informadoPor || '—')}</b>${r.cargo ? ` (${esc(r.cargo)})` : ''} em ${fmtDay(r.dataInformada)}</div>
      ${gestor ? `<div class="ex-f">${r.formalizadoEm ? `<span class="badge st-L">PDF gerado ${fmtDate(r.formalizadoEm)}</span>` : '<span class="badge">Não formalizado</span>'}
        <span class="acts"><button class="icon-btn" data-a="edit" title="Editar">${icon('edit')}</button><button class="icon-btn danger" data-a="del" title="Excluir">${icon('trash')}</button></span></div>` : ''}
    </div></div>`;
}

function verFoto(r) {
  if (!r.foto) return;
  modal(esc(r.nome), `<img src="${r.foto}" alt="${esc(r.nome)}" style="width:100%;border-radius:10px">${r.descricao ? `<p>${esc(r.descricao)}</p>` : ''}`, { actions: [{ label: 'Fechar', cls: 'primary', value: true }] });
}

// ======================================================= Tela do técnico: o que NÃO inventariar
export async function pageNaoInventariar(view, app, rest, alive) {
  if (app.isGerente()) { location.hash = '#/gestao/naoinv'; return; } // para a coordenação, fica dentro da Gestão
  const [rows, centros] = await Promise.all([getExcluidos(app, true), getCentros(app)]);
  if (!alive()) return;
  const st = { busca: '', centro: rest[0] ? decodeURIComponent(rest[0]) : '' };
  view.innerHTML = `
  <div class="hero sm"><div><h2>${icon('ban', 22)} Itens que não devem ser inventariados</h2>
    <p>O cliente pediu para estes itens <b>não</b> receberem plaqueta. Confira a foto antes de etiquetar. Na dúvida, fale com a coordenação.</p></div></div>
  <div class="filters"><input id="nb" placeholder="Buscar item">
    <select id="nc"><option value="">Todos os locais</option>${centros.map((c) => `<option value="${esc(c.id)}" ${st.centro === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></div>
  <div class="ex-grid" id="ng"></div>`;
  const render = () => {
    const fs = rows.filter((r) => (!st.centro || !r.centroId || r.centroId === st.centro) && (!st.busca || [r.nome, r.descricao, r.localNome, r.centroNome].join(' ').toUpperCase().includes(st.busca)));
    $('#ng').innerHTML = fs.map((r) => cardHtml(r, false)).join('') || `<div class="empty">${rows.length ? 'Nenhum item neste filtro.' : 'Nenhum item foi marcado para não inventariar. Pode etiquetar normalmente.'}</div>`;
    $$('[data-a=foto]', view).forEach((b) => (b.onclick = () => verFoto(rows.find((r) => r.id === b.closest('[data-id]').dataset.id))));
  };
  $('#nb').oninput = (e) => { st.busca = e.target.value.trim().toUpperCase(); render(); };
  $('#nc').onchange = (e) => { st.centro = e.target.value; render(); };
  render();
}
