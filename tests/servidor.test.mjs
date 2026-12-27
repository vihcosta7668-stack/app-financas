import test from 'node:test';
import assert from 'node:assert/strict';
import { planilhaFalsa } from './gas-falso.mjs';

const g = planilhaFalsa();
const chamar = (fn, args) => JSON.parse(g.chamar(JSON.stringify({ fn, args })));
const dados = (nome, extra = '') => ({ perfil: { nome }, extra });

test('cadastro exige convite; cada pessoa tem sua linha e só lê a sua', () => {
  assert.equal(chamar('cadastrar', { convite: 'errado', login: 'ana', senha: '123456', dados: dados('Ana') }).ok, false);
  const a = chamar('cadastrar', { convite: g.convite(), login: 'Ana', senha: '123456', dados: dados('Ana') }).r;
  const b = chamar('cadastrar', { convite: g.convite(), login: 'bia', senha: 'abcdef', dados: dados('Bia') }).r;
  assert.equal(chamar('cadastrar', { convite: g.convite(), login: 'ana', senha: '123456', dados: dados('x') }).ok, false);
  assert.equal(g.linhas.length, 3);
  assert.equal(chamar('carregar', { token: a.token }).r.dados.perfil.nome, 'Ana');
  assert.equal(chamar('carregar', { token: b.token }).r.dados.perfil.nome, 'Bia');
  assert.equal(chamar('carregar', { token: 'ana:' + b.token.split(':')[1] }).codigo, 'auth');
  assert.ok(!JSON.stringify(g.linhas).includes('123456'));
});

test('dados grandes são divididos, encolhem sem sobra e conflito é recusado', () => {
  const t = chamar('entrar', { login: 'ana', senha: '123456' }).r.token;
  const grande = '=' + 'x'.repeat(1300000);
  assert.equal(chamar('salvar', { token: t, revisao: 1, dados: dados('Ana', grande) }).r, 2);
  assert.equal(chamar('carregar', { token: t }).r.dados.extra, grande);
  assert.equal(chamar('salvar', { token: t, revisao: 1, dados: dados('Ana') }).codigo, 'conflito');
  chamar('salvar', { token: t, revisao: 2, dados: dados('Ana') });
  assert.equal(chamar('carregar', { token: t }).r.dados.extra, '');
});

test('foto só abre para quem enviou; sessão encerrada não vale; senha errada bloqueia', () => {
  const a = chamar('entrar', { login: 'ana', senha: '123456' }).r.token;
  const b = chamar('entrar', { login: 'bia', senha: 'abcdef' }).r.token;
  const id = chamar('foto_enviar', { token: a, tipo: 'image/jpeg', base64: 'AAAA' }).r;
  assert.equal(chamar('foto_ver', { token: a, id }).r.base64, 'AAAA');
  assert.equal(chamar('foto_ver', { token: b, id }).ok, false);
  assert.equal(chamar('foto_texto', { token: a, id }).codigo, 'semocr');
  chamar('sair', { token: a });
  assert.equal(chamar('carregar', { token: a }).codigo, 'auth');
  for (let i = 0; i < 5; i++) chamar('entrar', { login: 'bia', senha: 'errada' });
  assert.match(chamar('entrar', { login: 'bia', senha: 'abcdef' }).msg, /Muitas tentativas/);
});
