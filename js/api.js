// Conversa com a planilha (Apps Script) e guarda uma cópia no aparelho.
// Prefixo "af_": o endereço do GitHub Pages é dividido com outros apps da mesma conta.
import { PLANILHA } from './config.js';

const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* aparelho sem espaço */ } };
const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export class Falha extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }

export const url = () => PLANILHA.url || ler('af_url') || '';
export function definirUrl(u) {
  const v = String(u || '').trim();
  if (!URL_OK.test(v)) throw new Error('O endereço começa com https://script.google.com/macros/s/ e termina em /exec.');
  gravar('af_url', v);
}
export const sessao = () => ler('af_sessao');
export const cache = () => ler('af_dados');
export const guardar = (dados, revisao, pendente) => gravar('af_dados', { dados, revisao, pendente });

export async function chamar(fn, args = {}) {
  const s = sessao();
  let resp;
  try {
    // text/plain evita a checagem prévia (CORS), que o Apps Script não responde.
    resp = await fetch(url(), { method: 'POST', cache: 'no-store', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args: s ? { token: s.token, ...args } : args }) });
  } catch { throw new Falha('rede', 'Sem conexão com a planilha.'); }
  let j;
  try { j = await resp.json(); } catch { throw new Falha('erro', 'A planilha não respondeu como esperado. Confira a implantação.'); }
  if (!j.ok) throw new Falha(j.codigo, j.msg);
  return j.r;
}

export async function autenticar(fn, args) {
  localStorage.removeItem('af_sessao');
  const r = await chamar(fn, args);
  gravar('af_sessao', { token: r.token });
  guardar(r.dados, r.revisao, false);
  return r;
}

export async function sair() {
  try { await chamar('sair'); } catch { /* sem internet: o aparelho é limpo mesmo assim */ }
  localStorage.removeItem('af_sessao'); localStorage.removeItem('af_dados');
}
