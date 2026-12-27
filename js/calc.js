// Regras do app. Puro (sem DOM). Todos os valores em centavos inteiros.
import { addDias, addMeses, difDias, partes, ymd, diasNoMes, uid, normDesc } from './util.js';

export const ORIGENS = { salario: 'Salário', quinzena: 'Quinzena', extra: 'Uber ou extra', pj: 'Retirada da empresa', venda: 'Venda ou serviço', outro: 'Outro' };

export function dadosNovos(nome = '') {
  return {
    versao: 1,
    perfil: { nome, salario: { valor: 0, dia: null }, adiant: { valor: 0, dia: null }, pouco: 3000, temEmpresa: false },
    empresa: { fantasia: '', razao: '', cnpj: '', abertura: '', telefone: '', email: '' },
    cartoes: [], contas: [], fixos: [], movs: [], fotos: [],
  };
}

const doDia = (ym, dia) => { const [y, m] = ym.split('-').map(Number); return ymd(y, m, Math.min(dia, diasNoMes(y, m))); };
const mesMais = (ym, n) => addMeses(ym + '-01', n).slice(0, 7);

// Próxima data, depois de `hoje`, em que cai o dia `dia` do mês.
export function proximoDia(hoje, dia) {
  if (!dia) return null;
  const este = doDia(hoje.slice(0, 7), dia);
  return este > hoje ? este : doDia(mesMais(hoje.slice(0, 7), 1), dia);
}

// Próximo salário. Se o salário já foi registrado até 7 dias antes da data, vale o do mês seguinte.
export function proximoSalario(d, hoje, area = 'eu') {
  if (area !== 'eu') return fimDoMes(hoje);
  const dia = d.perfil.salario.dia;
  if (!dia) return fimDoMes(hoje);
  let p = proximoDia(hoje, dia);
  const jaCaiu = d.movs.some((m) => m.tipo === 'entrada' && m.origem === 'salario' && difDias(m.data, p) >= 0 && difDias(m.data, p) <= 7);
  if (jaCaiu) p = proximoDia(p, dia);
  return p;
}
function fimDoMes(hoje) { return doDia(mesMais(hoje.slice(0, 7), 1), 1); }

export function proximaEntrada(d, hoje, area = 'eu') {
  const sal = proximoSalario(d, hoje, area);
  const a = d.perfil.adiant;
  const q = area === 'eu' && a.dia && a.valor > 0 ? proximoDia(hoje, a.dia) : null;
  return q && q < sal ? { data: q, tipo: 'quinzena' } : { data: sal, tipo: 'salario' };
}

export function saldos(d, area = 'eu') {
  const s = { banco: 0, especie: 0 };
  for (const m of d.movs) if (m.area === area && m.meio !== 'credito') s[m.meio] += m.valor;
  return { ...s, total: s.banco + s.especie };
}

// Contas em aberto com vencimento até `ate` (inclusive): dívidas, parcelas, faturas e contas fixas.
export function emAberto(d, ate, area = 'eu') {
  const out = d.contas.filter((c) => c.area === area && !c.pago && c.venc <= ate).map((c) => ({ ...c }));
  for (const f of d.fixos) {
    if (f.area !== area) continue;
    for (let ym = f.desde; doDia(ym, f.dia) <= ate; ym = mesMais(ym, 1)) {
      if (f.pagos[ym] || (f.ate && ym > f.ate)) continue;
      out.push({ id: `f:${f.id}:${ym}`, area, desc: f.desc, pessoa: f.pessoa, venc: doDia(ym, f.dia), valor: f.valor, fixo: true, paraQuinzena: !!f.adiadas?.[ym] });
    }
  }
  return ordenar(out);
}

// Por vencimento; no mesmo dia, parcela de empréstimo primeiro e as demais da maior para a menor.
export function ordenar(contas) {
  return contas.sort((a, b) => a.venc.localeCompare(b.venc) || (b.prioridade ? 1 : 0) - (a.prioridade ? 1 : 0) || b.valor - a.valor);
}

// Separa as contas que cabem inteiras no saldo; as demais passam para a quinzena.
export function dividir(contas, saldo) {
  let resta = saldo; const cabem = []; const depois = [];
  for (const c of ordenar([...contas])) {
    if (c.valor <= resta) { cabem.push(c); resta -= c.valor; } else depois.push(c);
  }
  return { cabem, depois, resta };
}

export function porPessoa(contas) {
  const m = new Map();
  for (const c of contas) { const k = c.pessoa || 'Sem nome'; m.set(k, (m.get(k) || 0) + c.valor); }
  return [...m].sort((a, b) => b[1] - a[1]);
}

// Simula o recebimento de um salário (nada é gravado).
export function previaSalario(d, valor, data) {
  const com = { ...d, movs: [...d.movs, { id: 'previa', area: 'eu', tipo: 'entrada', origem: 'salario', meio: 'banco', valor, data }] };
  const ate = addDias(proximoSalario(com, data), -1);
  const contas = emAberto(com, ate);
  const r = dividir(contas, saldos(com).total);
  return { ...r, ate, pessoas: porPessoa(r.cabem) };
}

/** Quanto pode gastar: dinheiro que já tem menos as contas até o próximo salário. */
export function limite(d, hoje, area = 'eu') {
  const salario = proximoSalario(d, hoje, area);
  const entrada = proximaEntrada(d, hoje, area);
  const contas = emAberto(d, addDias(salario, -1), area);
  // O que ficou para a quinzena não sai do dinheiro de agora enquanto não vencer.
  const reservadas = contas.filter((c) => !(c.paraQuinzena && c.venc >= hoje));
  const total = reservadas.reduce((s, c) => s + c.valor, 0);
  const sobra = saldos(d, area).total - total;
  const dias = Math.max(1, difDias(hoje, entrada.data));
  const livre = Math.max(0, sobra);
  return { saldo: saldos(d, area), reservado: total, sobra, livre, porDia: Math.floor(livre / dias), dias, ate: entrada.data, salario };
}

export function resumoMes(d, hoje, area = 'eu') {
  const ym = hoje.slice(0, 7);
  const doMes = d.movs.filter((m) => m.area === area && m.data.startsWith(ym));
  const soma = (l) => l.reduce((s, m) => s + Math.abs(m.valor), 0);
  const fim = doDia(ym, 31);
  const renda = area === 'eu' ? d.perfil.salario.valor + d.perfil.adiant.valor : 0;
  const fixos = d.fixos.filter((f) => f.area === area && (!f.ate || f.ate >= ym)).reduce((s, f) => s + f.valor, 0);
  return {
    entrou: soma(doMes.filter((m) => m.tipo === 'entrada')),
    saiu: soma(doMes.filter((m) => m.tipo === 'gasto' || m.tipo === 'pagamento')),
    falta: emAberto(d, fim, area).reduce((s, c) => s + c.valor, 0),
    renda, fixos,
  };
}

export function avisos(d, hoje, area = 'eu') {
  const out = [];
  const a = d.perfil.adiant;
  const dataQ = area === 'eu' && a.dia ? proximoDia(addDias(hoje, -1), a.dia) : null;
  let cobre = area === 'eu' ? a.valor : 0;
  for (const c of emAberto(d, addDias(proximoSalario(d, hoje, area), -1), area)) {
    if (c.venc < hoje) out.push({ tom: 'ruim', conta: c, texto: 'Atrasada' });
    else if (c.venc === hoje) out.push({ tom: 'ruim', conta: c, texto: 'Vence hoje' });
    else if (c.paraQuinzena) {
      cobre -= c.valor;
      if (!dataQ) out.push({ tom: 'atencao', conta: c, texto: 'Ficou para a quinzena (data não informada)' });
      else if (dataQ > c.venc) out.push({ tom: 'ruim', conta: c, texto: 'A quinzena cai depois do vencimento' });
      else if (cobre < 0) out.push({ tom: 'ruim', conta: c, texto: 'A quinzena não cobre' });
      else out.push({ tom: 'atencao', conta: c, texto: 'Ficou para a quinzena' });
    }
  }
  return out;
}

// Vencimento da fatura em que cai uma compra feita em `data`.
export function vencimentoCartao(cartao, data) {
  const { d } = partes(data);
  let fecha = data.slice(0, 7);
  if (d > cartao.fechamento) fecha = mesMais(fecha, 1);
  return doDia(cartao.vencimento > cartao.fechamento ? fecha : mesMais(fecha, 1), cartao.vencimento);
}

// Divide em parcelas mensais; a última absorve os centavos.
export function parcelar(total, vezes, primeira) {
  const n = Math.max(1, Math.min(60, vezes || 1)); const base = Math.floor(total / n); const dia = partes(primeira).d;
  return Array.from({ length: n }, (_, k) => ({ n: k + 1, total: n, venc: addMeses(primeira, k, dia), valor: k === n - 1 ? total - base * (n - 1) : base }));
}

/** "Posso comprar?" — à vista olha o dinheiro livre; no crédito, cada parcela no mês em que vence. */
export function posso(d, { valor, cartao, vezes }, hoje, area = 'eu') {
  const l = limite(d, hoje, area);
  if (!cartao) {
    const resta = l.sobra - valor;
    return resta >= 0
      ? { ok: true, resta, porDia: Math.floor(resta / l.dias), ate: l.ate }
      : { ok: false, falta: -resta, motivo: `Faltam para isso sem mexer nas contas até ${br(l.salario)}.` };
  }
  const renda = area === 'eu' ? d.perfil.salario.valor + d.perfil.adiant.valor : 0;
  const parcelas = parcelar(valor, vezes, vencimentoCartao(cartao, hoje));
  let agora = l.sobra; let ini = l.salario; let menor = null;
  for (const p of parcelas) {
    if (p.venc < l.salario) {
      agora -= p.valor;
      if (agora < 0) return { ok: false, falta: -agora, motivo: `A parcela de ${br(p.venc)} não cabe no dinheiro de agora.` };
      continue;
    }
    if (!renda) return { ok: false, semRenda: true, motivo: 'Informe sua renda no Perfil para eu avaliar os próximos meses.' };
    const dia = d.perfil.salario.dia || 1;
    while (proximoDia(ini, dia) <= p.venc) ini = proximoDia(ini, dia);
    const fim = addDias(proximoDia(ini, dia), -1);
    const compromissos = emAberto(d, fim, area).filter((c) => c.venc >= ini).reduce((s, c) => s + c.valor, 0);
    const sobra = renda - compromissos - p.valor;
    if (sobra < 0) return { ok: false, falta: -sobra, motivo: `No mês que começa em ${br(ini)} as contas passam da sua renda.` };
    menor = menor == null ? sobra : Math.min(menor, sobra);
  }
  return { ok: true, resta: menor ?? agora, noCartao: true, parcelas };
}
const br = (iso) => iso.split('-').reverse().join('/');

// ---------- o que cada dia pede ----------
export function diasDoMes(d, ym, hoje, area = 'eu') {
  const [y, m] = ym.split('-').map(Number);
  const l = limite(d, hoje, area);
  const contas = emAberto(d, doDia(ym, 31), area);
  return Array.from({ length: diasNoMes(y, m) }, (_, i) => {
    const data = ymd(y, m, i + 1);
    const vencem = contas.filter((c) => c.venc === data);
    const recebe = [];
    if (area === 'eu') {
      if (d.perfil.salario.dia && doDia(ym, d.perfil.salario.dia) === data) recebe.push('Salário');
      if (d.perfil.adiant.dia && doDia(ym, d.perfil.adiant.dia) === data) recebe.push('Quinzena');
    }
    let tipo = null;
    if (recebe.length) tipo = 'salario';
    else if (vencem.length) tipo = 'pagar';
    else if (data >= hoje && data < l.ate) tipo = !l.porDia ? 'nao' : l.porDia < d.perfil.pouco ? 'pouco' : 'livre';
    return { data, tipo, vencem, recebe, porDia: data >= hoje && data < l.ate ? l.porDia : null };
  });
}

// ---------- fatura importada ----------
// Cria as contas da fatura que vence em `venc` e as parcelas que ainda faltam. Reimportar substitui.
export function aplicarFatura(d, cartao, venc, linhas, proximas = []) {
  const doCartao = (c) => c.cartaoId === cartao.id && !c.pago;
  d.contas = d.contas.filter((c) => !(doCartao(c) && (c.venc === venc || (c.venc > venc && c.origem === 'prevista'))));
  const base = { area: cartao.area, cartaoId: cartao.id, pessoa: cartao.nome };
  const jaPago = new Set(d.contas.filter((c) => c.cartaoId === cartao.id && c.pago && c.venc === venc).map((c) => `${normDesc(c.desc)}|${c.valor}`));
  const nova = (x) => d.contas.push({ id: uid('c'), ...base, pago: null, ...x });
  let novas = 0; let futuras = 0;
  for (const l of linhas) {
    if (l.tipo === 'pagamento') continue;
    const valor = Math.round(l.valor * 100);
    if (jaPago.has(`${normDesc(l.desc)}|${valor}`)) continue;
    nova({ desc: l.desc, valor, venc, origem: 'fatura' }); novas++;
  }
  const futura = (desc, valor, v, n, total) => {
    const manual = d.contas.find((c) => doCartao(c) && c.origem === 'compra' && c.venc === v && c.valor === valor);
    if (manual) return;
    nova({ desc, valor, venc: v, origem: 'prevista', parcela: { n, total } }); futuras++;
  };
  const dia = partes(venc).d;
  for (const l of linhas) {
    if (!l.parcela || l.tipo !== 'compra') continue;
    const raiz = l.desc.replace(/\s*-?\s*(parcela\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '');
    for (let n = l.parcela.n + 1; n <= l.parcela.total; n++) futura(`${raiz} (${n}/${l.parcela.total})`, Math.round(l.valor * 100), addMeses(venc, n - l.parcela.n, dia), n, l.parcela.total);
  }
  return { novas, futuras };
}

// ---------- CNPJ (numérico e alfanumérico) ----------
export function cnpjValido(txt) {
  const s = String(txt || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(.)\1+$/.test(s)) return false;
  const dv = (n) => {
    let soma = 0; let peso = 2;
    for (let i = n - 1; i >= 0; i--) { soma += (s.charCodeAt(i) - 48) * peso; peso = peso === 9 ? 2 : peso + 1; }
    return soma % 11 < 2 ? 0 : 11 - (soma % 11);
  };
  return dv(12) === Number(s[12]) && dv(13) === Number(s[13]);
}

// ---------- texto lido de uma nota ou comprovante ----------
export function lerNota(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const valores = (l) => [...l.matchAll(/(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(?!\d)/g)].map((m) => Number(m[1].replace(/\./g, '') + m[2]));
  let valor = null;
  const rotulo = /(valor\s*(total|pago|a pagar)|total\s*(a pagar|r\$)?|valor\s*do\s*pix|^valor)/i;
  linhas.forEach((l, i) => {
    if (!rotulo.test(l) || /sub\s*total|tributo|imposto|itens|desconto|troco/i.test(l)) return;
    const v = valores(l).length ? valores(l) : valores(linhas[i + 1] || '');
    if (v.length) valor = Math.max(valor || 0, ...v);
  });
  if (valor == null) { const t = linhas.flatMap((l) => (/r\$/i.test(l) ? valores(l) : [])); if (t.length === 1) valor = t[0]; }
  const m = String(texto).match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
  const loja = linhas.find((l) => /[A-Za-zÀ-ú]{3}/.test(l) && !/comprovante|cupom|nota fiscal|danfe|documento/i.test(l));
  return { valor, data: m ? `${m[3]}-${m[2]}-${m[1]}` : null, desc: loja ? loja.slice(0, 40) : '' };
}
