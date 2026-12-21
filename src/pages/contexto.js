import { $, esc, toast } from '../util.js';
import { clearCache } from '../services.js';
import { ST_INV, stInv } from './visao.js';

export async function pageContexto(view, app) {
  const cli = app.profile.perfil === 'cliente';
  const w = cli ? { where: [['clienteId', '==', app.profile.clienteId || '-']] } : {};
  const [clientes, projetos, inventarios] = await Promise.all([
    cli ? app.db.get(`clientes/${app.profile.clienteId}`).then((c) => (c ? [c] : []))
      : app.db.list('clientes').then((cs) => (app.profile.perfil === 'tecnico' && (app.profile.clientes || []).length ? cs.filter((c) => app.profile.clientes.includes(c.id)) : cs)),
    app.db.list('projetos', w), app.db.list('inventarios', w),
  ]);
  const byName = (a, b) => (a.nome || '').localeCompare(b.nome || '');
  clientes.sort(byName); projetos.sort(byName); inventarios.sort(byName);
  const tec = app.profile.perfil === 'tecnico';
  const invs = !tec ? inventarios : inventarios.filter((i) => stInv(i) !== 'finalizado' && (!(i.operadores || []).length || i.operadores.includes(app.user.uid)));
  const sel = { c: app.ctx.clienteId || (cli ? app.profile.clienteId : ''), p: app.ctx.projetoId || '', i: app.ctx.inventarioId || '' };

  function render() {
    const ps = projetos.filter((p) => p.clienteId === sel.c);
    const is = invs.filter((i) => i.projetoId === sel.p);
    if (!ps.find((p) => p.id === sel.p)) sel.p = '';
    if (!is.find((i) => i.id === sel.i)) sel.i = '';
    view.innerHTML = `
    <div class="ctx-page">
      <p class="lead">Escolha o cliente, o projeto e o inventário em que você vai trabalhar.</p>
      ${!clientes.length ? `<div class="empty">Nenhum cliente cadastrado.${app.isGerente() ? ' <a href="#/cadastros">Cadastre clientes, projetos e inventários</a>.' : ' Fale com a coordenação.'}</div>` : ''}
      <div class="step ${sel.c ? 'done' : 'on'}"><div class="step-n">1</div><div class="step-b"><label>Cliente
        <select id="sc"><option value="">Escolha um cliente…</option>${clientes.map((c) => `<option value="${c.id}" ${c.id === sel.c ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label></div></div>
      <div class="step ${sel.p ? 'done' : sel.c ? 'on' : ''}"><div class="step-n">2</div><div class="step-b"><label>Projeto
        <select id="sp" ${sel.c ? '' : 'disabled'}><option value="">${sel.c ? 'Escolha um projeto…' : 'Selecione um cliente primeiro'}</option>${ps.map((p) => `<option value="${p.id}" ${p.id === sel.p ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label></div></div>
      <div class="step ${sel.i ? 'done' : sel.p ? 'on' : ''}"><div class="step-n">3</div><div class="step-b"><label>Inventário
        <select id="si" ${sel.p ? '' : 'disabled'}><option value="">${sel.p ? 'Escolha um inventário…' : 'Selecione um projeto primeiro'}</option>${is.map((i) => `<option value="${i.id}" ${i.id === sel.i ? 'selected' : ''}>${esc(i.nome)}${i.unidade ? ' · ' + esc(i.unidade) : ''} (${ST_INV[stInv(i)]})</option>`).join('')}</select></label></div></div>
      <div class="row-actions"><button class="btn" id="reset">Limpar seleção</button><button class="btn primary" id="ok" ${sel.i ? '' : 'disabled'}>Confirmar seleção</button></div>
    </div>`;
    $('#sc').onchange = (e) => { sel.c = e.target.value; sel.p = ''; sel.i = ''; render(); };
    $('#sp').onchange = (e) => { sel.p = e.target.value; sel.i = ''; render(); };
    $('#si').onchange = (e) => { sel.i = e.target.value; render(); };
    $('#reset').onclick = () => { sel.c = sel.p = sel.i = ''; app.setCtx({}); };
    $('#ok').onclick = () => {
      const c = clientes.find((x) => x.id === sel.c), p = projetos.find((x) => x.id === sel.p), i = invs.find((x) => x.id === sel.i);
      clearCache();
      app.setCtx({ clienteId: c.id, clienteNome: c.nome, projetoId: p.id, projetoNome: p.nome, inventarioId: i.id, inventarioNome: i.nome });
      toast('Inventário selecionado.');
      app.go(app.profile.perfil === 'tecnico' ? 'coleta' : 'painel');
    };
  }
  render();
}
