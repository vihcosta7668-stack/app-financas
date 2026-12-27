// Peças de tela: escape, aviso, janela e formulário.
import { num, centavos } from './util.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s) => document.querySelector(s);

let timer;
export function aviso(msg, desfazer) {
  const t = $('#aviso');
  t.innerHTML = `<span>${esc(msg)}</span>${desfazer ? '<button type="button">Desfazer</button>' : ''}`;
  t.classList.add('on');
  if (desfazer) t.querySelector('button').onclick = () => { t.classList.remove('on'); desfazer(); };
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('on'), desfazer ? 9000 : 3500);
}

export function fechar() { $('#janela').innerHTML = ''; document.body.classList.remove('com-janela'); }
export function janela(titulo, html) {
  $('#janela').innerHTML = `<div class="fundo"><div class="folha" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
    <header><h2>${esc(titulo)}</h2><button type="button" class="x" data-fechar aria-label="Fechar">✕</button></header><div class="corpo">${html}</div></div></div>`;
  document.body.classList.add('com-janela');
  const f = $('#janela .fundo');
  f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-fechar]')) fechar(); });
  return f.querySelector('.corpo');
}

export function campo(c) {
  const v = c.valor ?? '';
  const req = c.obrigatorio ? 'required' : '';
  let entrada;
  if (c.tipo === 'escolha') entrada = `<select name="${c.n}">${c.opcoes.map(([k, r]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>`;
  else if (c.tipo === 'marcar') return `<label class="marcar" data-campo="${c.n}"><input type="checkbox" name="${c.n}" ${v ? 'checked' : ''}><span>${esc(c.rotulo)}</span></label>`;
  else if (c.tipo === 'dinheiro') entrada = `<input name="${c.n}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${v === '' ? '' : num(v / 100)}" ${req}>`;
  else entrada = `<input name="${c.n}" type="${c.tipo || 'text'}" value="${esc(v)}" ${req} ${c.extra || ''}>`;
  return `<label class="campo" data-campo="${c.n}"><span>${esc(c.rotulo)}</span>${entrada}</label>`;
}

// Lê o formulário; campos de dinheiro viram centavos. Retorna null se algum valor for inválido.
export function lerForm(form, campos) {
  const out = {};
  for (const c of campos) {
    const el = form.elements[c.n];
    if (c.tipo === 'marcar') { out[c.n] = el.checked; continue; }
    const v = el.value.trim();
    if (c.tipo === 'dinheiro') {
      const n = v ? centavos(v) : (c.obrigatorio ? NaN : 0);
      if (!Number.isFinite(n) || (c.obrigatorio && n <= 0 && !c.zero) || n < 0) { aviso(`Confira o valor em "${c.rotulo}".`); el.focus(); return null; }
      out[c.n] = n;
    } else out[c.n] = v;
  }
  return out;
}

export function formularioEm(alvo, campos, botao, aoEnviar, extra = '') {
  alvo.innerHTML = `<form novalidate>${campos.map(campo).join('')}${extra}<div class="resultado"></div><button class="btn pri" type="submit">${esc(botao)}</button></form>`;
  const form = alvo.querySelector('form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const falta = campos.find((c) => c.obrigatorio && c.tipo !== 'dinheiro' && !form.elements[c.n].value.trim() && !form.elements[c.n].closest('[hidden]'));
    if (falta) { aviso(`Preencha "${falta.rotulo}".`); form.elements[falta.n].focus(); return; }
    const v = lerForm(form, campos);
    if (v) aoEnviar(v, form);
  });
  return form;
}
export const formulario = (titulo, campos, botao, aoEnviar, extra) => formularioEm(janela(titulo, ''), campos, botao, aoEnviar, extra);
