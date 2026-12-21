import { $, $$, esc, toast, modal, confirmBox, formData, fmtDate, fmtNum, nowISO } from '../util.js';
import { getCentros, getLocais } from '../services.js';

const ST = { aguardando: 'Aguardando aprovação', aprovado: 'Aprovado', reprovado: 'Reprovado' };

export async function pageAprovacoes(view, app, _r, alive) {
  const centros = await getCentros(app, true);
  const locais = await getLocais(app, null, true);
  const counts = await Promise.all(centros.map((c) => app.db.count(app.invPath('ativos'), { where: [['centroId', '==', c.id]] })));
  if (!alive()) return;
  const cli = app.profile.perfil === 'cliente';
  const n = (s) => centros.filter((c) => (c.aprovStatus || '') === s).length;
  view.innerHTML = `
  <p class="lead">${cli ? 'Confira os ativos de cada centro de custo e aprove ou indique o que precisa ser revisto.' : 'Envie cada centro de custo concluído para o cliente aprovar. A aprovação formaliza a entrega daquela área.'}</p>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Centros de custo</div><div class="kpi-v">${centros.length}</div></div>
    <div class="kpi"><div class="kpi-l">Aguardando aprovação</div><div class="kpi-v">${n('aguardando')}</div></div>
    <div class="kpi ok"><div class="kpi-l">Aprovados</div><div class="kpi-v">${n('aprovado')}</div></div>
    <div class="kpi bad"><div class="kpi-l">Reprovados</div><div class="kpi-v">${n('reprovado')}</div></div>
  </div>
  <div class="table-wrap"><table class="tbl"><thead><tr><th>Centro de custo</th><th class="hide-m">Locais fechados</th><th>Ativos</th><th>Situação</th><th class="hide-m">Observação</th><th></th></tr></thead><tbody>
  ${centros.map((c, i) => {
    const ls = locais.filter((l) => l.centroId === c.id), fech = ls.filter((l) => l.status === 'fechado').length;
    const s = c.aprovStatus || '';
    let acts = `<button class="btn sm" data-a="ver" data-c="${c.id}">Ver ativos</button>`;
    if (cli && s === 'aguardando') acts += `<button class="btn sm primary" data-a="aprovar" data-c="${c.id}">Aprovar</button><button class="btn sm danger" data-a="reprovar" data-c="${c.id}">Reprovar</button>`;
    if (!cli && (s === '' || s === 'reprovado')) acts += `<button class="btn sm primary" data-a="enviar" data-c="${c.id}">Enviar para aprovação</button>`;
    if (!cli && s === 'aguardando') acts += `<button class="btn sm" data-a="registrar" data-c="${c.id}">Registrar aprovação</button><button class="btn sm" data-a="cancelar" data-c="${c.id}">Cancelar envio</button>`;
    if (!cli && s === 'aprovado') acts += `<button class="btn sm" data-a="cancelar" data-c="${c.id}">Reabrir</button>`;
    return `<tr><td><b>${esc(c.nome)}</b>${c.codigo ? `<br><span class="muted">${esc(c.codigo)}</span>` : ''}</td>
      <td class="hide-m">${fech} de ${ls.length}</td><td>${fmtNum(counts[i])}</td>
      <td>${s ? `<span class="badge ap-${s}">${ST[s]}</span>` : '<span class="badge">Em andamento</span>'}
        ${c.aprovEm ? `<br><span class="muted small">${esc(c.aprovPor || '')} · ${fmtDate(c.aprovEm)}</span>` : c.aprovEnviadoEm && s === 'aguardando' ? `<br><span class="muted small">enviado ${fmtDate(c.aprovEnviadoEm)}</span>` : ''}</td>
      <td class="hide-m">${esc(c.aprovObs || '')}</td><td class="acts">${acts}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="empty">Nenhum centro de custo neste inventário.</td></tr>'}</tbody></table></div>`;

  const reload = () => pageAprovacoes(view, app, _r, alive);
  const P = (id) => app.invPath(`centros/${id}`);
  $$('[data-a]', view).forEach((b) => (b.onclick = async () => {
    const c = centros.find((x) => x.id === b.dataset.c);
    const a = b.dataset.a;
    if (a === 'ver') { app.filtroCentro = c.id; return app.go('ativos'); }
    if (a === 'enviar') {
      const abertos = locais.filter((l) => l.centroId === c.id && l.status !== 'fechado').length;
      if (!(await confirmBox('Enviar para aprovação', `${abertos ? `Atenção: ${abertos} local(is) deste centro ainda não foram fechados. ` : ''}Enviar o centro de custo ${c.nome} para o cliente aprovar?`, 'Enviar'))) return;
      await app.db.set(P(c.id), { aprovStatus: 'aguardando', aprovEnviadoEm: nowISO(), aprovEnviadoPor: app.profile.nome, aprovObs: '', aprovPor: '', aprovEm: '' });
      toast('Enviado para aprovação do cliente.'); return reload();
    }
    if (a === 'cancelar') {
      if (!(await confirmBox('Reabrir centro de custo', `Voltar o centro de custo ${c.nome} para "em andamento"?`, 'Confirmar'))) return;
      await app.db.set(P(c.id), { aprovStatus: '', aprovObs: '', aprovPor: '', aprovEm: '' }); return reload();
    }
    if (a === 'aprovar' || a === 'reprovar' || a === 'registrar') {
      const rep = a === 'reprovar', reg = a === 'registrar';
      const ok = await modal(rep ? `Reprovar ${c.nome}` : `Aprovar ${c.nome}`, `<form id="f">
        ${reg ? '<p class="muted">Use quando o cliente aprovou fora do sistema (por e-mail ou termo assinado).</p><label>Aprovado por (nome do responsável do cliente) *<input name="quem"></label>' : ''}
        <label>${rep ? 'O que precisa ser revisto? *' : 'Observação (opcional)'}<textarea name="obs" rows="4"></textarea></label><div class="err" id="e"></div></form>`, {
        actions: [{ label: 'Cancelar', value: null }, { label: rep ? 'Reprovar' : 'Aprovar', cls: rep ? 'danger' : 'primary', onClick: async (w) => {
          const d = formData($('#f', w));
          if (rep && !d.obs) { $('#e', w).textContent = 'Descreva o que precisa ser revisto.'; return false; }
          if (reg && !d.quem) { $('#e', w).textContent = 'Informe quem aprovou.'; return false; }
          await app.db.set(P(c.id), { aprovStatus: rep ? 'reprovado' : 'aprovado', aprovObs: d.obs, aprovPor: reg ? `${d.quem} (registrado por ${app.profile.nome})` : app.profile.nome, aprovEm: nowISO() });
          toast(rep ? 'Centro de custo reprovado. A equipe será orientada a revisar.' : 'Centro de custo aprovado.'); return true;
        } }] });
      if (ok) reload();
    }
  }));
}
