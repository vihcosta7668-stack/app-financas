// Dados inventados. Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calc.js';

const base = () => {
  const d = C.dadosNovos('Teste');
  d.perfil.salario = { valor: 200000, dia: 5 };
  d.perfil.adiant = { valor: 50000, dia: null };
  return d;
};
const conta = (id, venc, valor, x = {}) => ({ id, area: 'eu', desc: id, pessoa: x.pessoa || 'Loja', venc, valor, pago: null, ...x });
const entrada = (valor, data, origem = 'extra') => ({ id: 'm' + data + valor, area: 'eu', tipo: 'entrada', origem, meio: 'banco', valor, data });

test('ordem: vencimento, depois empréstimo, depois maior valor; o que não cabe é pulado', () => {
  const r = C.dividir([conta('a', '2030-01-10', 3000), conta('b', '2030-01-12', 1000), conta('c', '2030-01-12', 9000), conta('d', '2030-01-12', 2000, { prioridade: true })], 6000);
  assert.deepEqual(r.cabem.map((c) => c.id), ['a', 'd', 'b']);
  assert.deepEqual(r.depois.map((c) => c.id), ['c']);
  assert.equal(r.resta, 0);
});

test('limite: reserva contas até o próximo salário e divide pelos dias', () => {
  const d = base(); d.movs.push(entrada(100000, '2030-01-01'));
  d.contas.push(conta('a', '2030-01-04', 40000), conta('depois', '2030-01-20', 90000));
  const l = C.limite(d, '2030-01-01');
  assert.equal(l.livre, 60000); assert.equal(l.porDia, 15000); assert.equal(l.ate, '2030-01-05');
});

test('sem dinheiro, limite zero', () => {
  const d = base(); d.contas.push(conta('a', '2030-01-02', 100));
  assert.equal(C.limite(d, '2030-01-01').livre, 0);
});

test('salário registrado antes do dia já vale para o ciclo seguinte', () => {
  const d = base(); d.movs.push(entrada(200000, '2030-01-04', 'salario'));
  assert.equal(C.proximoSalario(d, '2030-01-04'), '2030-02-05');
});

test('conta fixa gera um vencimento por mês e respeita pagos e encerramento', () => {
  const d = base(); d.fixos.push({ id: 'x', area: 'eu', desc: 'Internet', pessoa: 'Net', valor: 100, dia: 31, desde: '2030-01', pagos: { '2030-01': 'm' }, adiadas: {} });
  assert.deepEqual(C.emAberto(d, '2030-03-31').map((c) => c.venc), ['2030-02-28', '2030-03-31']);
  d.fixos[0].ate = '2030-02';
  assert.equal(C.emAberto(d, '2030-12-31').length, 1);
});

test('cartão: vencimento depois do fechamento e parcelas em centavos', () => {
  assert.equal(C.vencimentoCartao({ fechamento: 10, vencimento: 18 }, '2030-01-10'), '2030-01-18');
  assert.equal(C.vencimentoCartao({ fechamento: 10, vencimento: 18 }, '2030-01-11'), '2030-02-18');
  assert.equal(C.vencimentoCartao({ fechamento: 25, vencimento: 5 }, '2030-01-20'), '2030-02-05');
  const p = C.parcelar(1000, 3, '2030-01-31');
  assert.deepEqual(p.map((x) => x.valor), [333, 333, 334]);
  assert.deepEqual(p.map((x) => x.venc), ['2030-01-31', '2030-02-28', '2030-03-31']);
});

test('posso comprar: à vista e parcelado', () => {
  const d = base(); d.movs.push(entrada(10000, '2030-01-01'));
  assert.equal(C.posso(d, { valor: 10000 }, '2030-01-01').ok, true);
  assert.equal(C.posso(d, { valor: 10001 }, '2030-01-01').ok, false);
  const cartao = { id: 'k', fechamento: 25, vencimento: 10 };
  assert.equal(C.posso(d, { valor: 300000, cartao, vezes: 3 }, '2030-01-01').ok, true);
  d.contas.push(conta('a', '2030-03-10', 200000));
  assert.equal(C.posso(d, { valor: 300000, cartao, vezes: 3 }, '2030-01-01').ok, false);
});

test('fatura importada cria parcelas futuras e reimportar não duplica', () => {
  const d = base(); const cartao = { id: 'k', nome: 'Banco', area: 'eu' };
  const linhas = [{ desc: 'Loja - Parcela 2/4', valor: 50, parcela: { n: 2, total: 4 }, tipo: 'compra' }, { desc: 'Mercado', valor: 10.5, parcela: null, tipo: 'compra' }, { desc: 'Pagamento recebido', valor: -99, tipo: 'pagamento' }];
  C.aplicarFatura(d, cartao, '2030-01-10', linhas);
  C.aplicarFatura(d, cartao, '2030-01-10', linhas);
  assert.deepEqual(d.contas.map((c) => [c.venc, c.valor]), [['2030-01-10', 5000], ['2030-01-10', 1050], ['2030-02-10', 5000], ['2030-03-10', 5000]]);
});

test('CNPJ', () => {
  assert.equal(C.cnpjValido('11.222.333/0001-81'), true);
  assert.equal(C.cnpjValido('11.222.333/0001-80'), false);
  assert.equal(C.cnpjValido('12.ABC.345/01DE-35'), true);
});

test('leitura de nota', () => {
  assert.deepEqual(C.lerNota('MERCADO CENTRAL\nSubtotal R$ 90,00\nVALOR TOTAL R$ 85,50\n03/01/2030'), { valor: 8550, data: '2030-01-03', desc: 'MERCADO CENTRAL' });
  assert.equal(C.lerNota('nada aqui').valor, null);
});
