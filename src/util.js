// Utilitários gerais
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inc = (n = 1) => ({ __inc: n });
export const nowISO = () => new Date().toISOString();
export const today = (tz) => { try { return new Date().toLocaleDateString('sv-SE', tz ? { timeZone: tz } : undefined); } catch { return new Date().toLocaleDateString('sv-SE'); } }; // AAAA-MM-DD
export const docId = (v) => String(v ?? '').trim().toUpperCase().replace(/[\/\s#?%]+/g, '-').replace(/^\.+$/, '_');
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtDay = (d) => (d ? d.split('-').reverse().join('/') : '—');
export const fmtMoney = (v) => (v === undefined || v === null || v === '' || isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const fmtNum = (v) => Number(v || 0).toLocaleString('pt-BR');
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export const ESTADOS = [
  ['A', 'Novo'], ['B', 'Entre novo e regular'], ['C', 'Regular'], ['D', 'Entre regular e reparos simples'],
  ['E', 'Reparos simples'], ['F', 'Entre reparos simples e importantes'], ['G', 'Reparos importantes'], ['H', 'Sem valor'],
];
export const STATUS = { L: 'Localizado', I: 'Incluído', D: 'Dúvida' };
export const CARACT = ['ADM', 'Fabril/Produção', 'Laboratório', 'Armazém', 'Área Externa'];

export function toast(msg, type = 'ok', ms = 3200) {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), ms);
}

export function modal(title, bodyHtml, { actions = [], wide = false, onOpen } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-x aria-label="Fechar">✕</button></div>
      <div class="modal-body">${bodyHtml}</div>
      <div class="modal-foot">${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-a="${i}">${esc(a.label)}</button>`).join('')}</div>
    </div>`;
    document.body.appendChild(wrap);
    const close = (v) => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', async (e) => {
      if (e.target === wrap || e.target.closest('[data-x]')) return close(null);
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const a = actions[+b.dataset.a];
      if (a.onClick) {
        b.disabled = true;
        try { const r = await a.onClick(wrap); if (r !== false) close(r === undefined ? true : r); }
        finally { b.disabled = false; }
      } else close('value' in a ? a.value : true);
    });
    onOpen && onOpen(wrap, close);
  });
}

export const confirmBox = (title, msg, label = 'Confirmar', cls = 'primary') =>
  modal(title, `<p>${esc(msg)}</p>`, { actions: [{ label: 'Cancelar', value: false }, { label, cls, value: true }] });

export function formData(root) {
  const o = {};
  $$('[name]', root).forEach((el) => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'file') return;
    else o[el.name] = el.value.trim();
  });
  return o;
}

export async function compressImage(file, maxSide = 1024, quality = 0.72) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

export function getPosition(timeout = 8000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
      () => resolve(null), { enableHighAccuracy: true, timeout, maximumAge: 60000 });
  });
}

export function authError(e) {
  const c = e?.code || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Usuário ou senha inválidos.';
  if (c.includes('email-already-in-use')) return 'Este e-mail já tem cadastro. Use a opção Entrar.';
  if (c.includes('weak-password')) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (c.includes('invalid-email')) return 'E-mail inválido.';
  if (c.includes('network')) return 'Sem conexão com a internet.';
  if (c.includes('too-many-requests')) return 'Muitas tentativas. Aguarde alguns minutos.';
  if (c.includes('permission-denied')) return 'Sem permissão para esta ação.';
  return e?.message || 'Erro inesperado.';
}

export function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Mensagem de erro amigável; quando falta um índice no Firestore, mostra o link para criá-lo. */
export function errorHtml(e, gestor) {
  const link = String(e?.message || '').match(/https:\/\/console\.firebase\.google\.com\S+/);
  if (link) return `<b>O banco precisa de um índice para esta consulta (configuração feita uma única vez).</b><br><br>${gestor ? `<a class="btn primary" href="${esc(link[0])}" target="_blank" rel="noopener">Criar índice no Firebase</a><br><br>Na tela do Firebase, clique em <b>Salvar</b>, aguarde alguns minutos e recarregue esta página.` : 'Avise a coordenação.'}`;
  return `<b>Não foi possível carregar.</b><br>${esc(authError(e))}`;
}
