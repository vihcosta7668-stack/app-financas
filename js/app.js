import * as api from './api.js';
import * as C from './calc.js';
import { esc, aviso, janela, fechar, formulario, formularioEm } from './ui.js';
import { fmt, hojeSP, dataBR, diaMes, uid, addMeses, partes, num } from './util.js';
import { parseNubankCSV, parsePDFFatura, parseXlsxFatura, lerPaginasPDF } from './parsers.js';

const S = { d: null, revisao: null, view: 'hoje', mes: null, pagas: false, sync: 'ok' };
const app = document.getElementById('app');
const hoje = () => hojeSP();
const area = () => (S.view === 'empresa' ? 'pj' : 'eu');
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const TIPOS = { nao: 'Não gastar', pouco: 'Gastar pouco', pagar: 'Pagar', salario: 'Salário', livre: 'Livre' };

const ICONES = {
  hoje: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  contas: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zm3 5h8M8 12h8',
  calendario: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  empresa: 'M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M3 21h18',
  mais: 'M5 12h.01M12 12h.01M19 12h.01',
  novo: 'M12 5v14M5 12h14',
};
const icone = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONES[n]}"/></svg>`;

// ======================= gravação =======================
let salvando = false; let denovo = false;
async function salvar() {
  api.guardar(S.d, S.revisao, true);
  if (salvando) { denovo = true; return; }
  salvando = true; marcarSync('salvando');
  try {
    do {
      denovo = false;
      S.revisao = await api.chamar('salvar', { dados: S.d, revisao: S.revisao });
      api.guardar(S.d, S.revisao, denovo);
    } while (denovo);
    marcarSync('ok');
  } catch (e) {
    if (e.codigo === 'conflito') await resolverConflito().catch(() => marcarSync('pendente'));
    else if (e.codigo === 'auth') { await api.sair(); telaEntrada('Entre de novo.'); }
    else marcarSync('pendente');
  } finally { salvando = false; }
}
async function resolverConflito() {
  const r = await api.chamar('carregar');
  if (confirm('Os dados mudaram em outro aparelho.\n\nOK: manter o que está neste aparelho.\nCancelar: usar o que está na planilha.')) {
    S.revisao = await api.chamar('salvar', { dados: S.d, revisao: r.revisao });
  } else { S.d = r.dados; S.revisao = r.revisao; render(); }
  api.guardar(S.d, S.revisao, false); marcarSync('ok');
}
function marcarSync(s) {
  S.sync = s;
  const el = document.getElementById('sync');
  if (el) el.textContent = { ok: '', salvando: 'Salvando…', pendente: 'Sem conexão — guardado neste aparelho' }[s];
}

// Toda alteração passa aqui: guarda o estado anterior para o "Desfazer".
function mudar(msg, fn) {
  const antes = JSON.stringify(S.d);
  fn(S.d);
  S.anterior = antes;
  fechar(); render(); salvar();
  aviso(msg, () => desfazer());
}
function desfazer() {
  if (!S.anterior) return;
  S.d = JSON.parse(S.anterior); S.anterior = null;
  render(); salvar(); aviso('Desfeito.');
}
const novoMov = (d, m) => { const mov = { id: uid('m'), area: area(), data: hoje(), ...m }; d.movs.push(mov); return mov; };

// ======================= entrada =======================
function telaEntrada(erro = '', criar = false) {
  S.d = null;
  const campos = [
    ...(api.url() ? [] : [{ n: 'url', rotulo: 'Endereço da planilha', obrigatorio: true, extra: 'placeholder="https://script.google.com/…/exec"' }]),
    ...(criar ? [{ n: 'nome', rotulo: 'Como quer ser chamado', obrigatorio: true }] : []),
    { n: 'login', rotulo: 'Usuário', obrigatorio: true, extra: 'autocapitalize="none" autocomplete="username"' },
    { n: 'senha', rotulo: 'Senha', tipo: 'password', obrigatorio: true, extra: `autocomplete="${criar ? 'new' : 'current'}-password"` },
    ...(criar ? [{ n: 'convite', rotulo: 'Código de convite', obrigatorio: true, extra: 'autocapitalize="characters"' }] : []),
  ];
  app.innerHTML = `<main class="entrada"><img src="icons/icon.svg" alt="" width="64" height="64"><h1>${criar ? 'Criar cadastro' : 'Finanças'}</h1>
    ${erro ? `<p class="faixa ruim">${esc(erro)}</p>` : ''}<div class="alvo"></div>
    <button class="btn texto" id="alternar">${criar ? 'Já tenho cadastro' : 'Criar cadastro'}</button></main>`;
  formularioEm(app.querySelector('.alvo'), campos, criar ? 'Criar' : 'Entrar', async (v, form) => {
    const b = form.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Aguarde…';
    try {
      if (v.url) api.definirUrl(v.url);
      const r = await api.autenticar(criar ? 'cadastrar' : 'entrar', { login: v.login, senha: v.senha, convite: v.convite, dados: criar ? C.dadosNovos(v.nome) : undefined });
      S.d = r.dados; S.revisao = r.revisao; S.view = 'hoje'; render();
      if (criar) editarPerfil(true);
    } catch (e) { telaEntrada(e.message, criar); }
  });
  document.getElementById('alternar').onclick = () => telaEntrada('', !criar);
}

// ======================= telas =======================
function render() {
  const nav = [['hoje', 'Hoje'], ['contas', 'Contas'], ['calendario', 'Calendário'], ...(S.d.perfil.temEmpresa ? [['empresa', 'Empresa']] : []), ['mais', 'Mais']];
  const tela = { hoje: vHoje, contas: vContas, calendario: vCalendario, empresa: vEmpresa, mais: vMais }[S.view];
  app.innerHTML = `<div class="casca">
    <nav>${nav.map(([v, r]) => `<button type="button" data-ir="${v}" class="${S.view === v ? 'on' : ''}">${icone(v)}<span>${r}</span></button>`).join('')}</nav>
    <main><p id="sync" class="sync"></p>${tela()}</main>
    <button type="button" class="fab" data-act="novo" aria-label="Registrar">${icone('novo')}</button></div>`;
  marcarSync(S.sync);
}

const linhaAviso = (a) => `<li class="item ${a.tom}"><div><b>${esc(a.conta.desc)}</b><small>${a.texto} · ${diaMes(a.conta.venc)}</small></div><strong>${fmt(a.conta.valor)}</strong></li>`;
const pendentes = () => S.d.fotos.filter((f) => !f.feito && f.area === area());

function cartaoPrincipal(l) {
  if (l.livre > 0) return `<section class="heroi bom"><p>Você pode gastar</p><p class="grande">${fmt(l.livre)}</p><p>até ${diaMes(l.ate)} · cerca de <b>${fmt(l.porDia)}</b> por dia</p></section>`;
  return `<section class="heroi ruim"><p class="grande">Não gaste nada até ${diaMes(l.ate)}</p>${l.sobra < 0 ? `<p>Faltam ${fmt(-l.sobra)} para as contas até ${diaMes(l.salario)}.</p>` : ''}</section>`;
}

function proximoPagamento(a) {
  const ate = addMeses(hoje(), 3);
  const c = grupos(C.emAberto(S.d, ate, a))[0];
  if (!c) return '<section class="bloco"><h3>Próximo pagamento</h3><p class="vazio">Nada em aberto.</p></section>';
  return `<section class="bloco"><h3>Próximo pagamento</h3><p class="medio">${fmt(c.valor)}</p><p>${esc(c.titulo)}${c.pessoa && c.pessoa !== c.titulo ? ` · ${esc(c.pessoa)}` : ''} · ${dataBR(c.venc)}</p>
    <button type="button" class="btn pri" data-act="pagar" data-id="${c.ids.join(',')}">Paguei</button></section>`;
}

function vHoje() {
  const l = C.limite(S.d, hoje());
  const av = C.avisos(S.d, hoje());
  const m = C.resumoMes(S.d, hoje());
  const fotos = pendentes();
  return `<h1>Olá, ${esc(S.d.perfil.nome)}</h1>
    ${cartaoPrincipal(l)}
    <div class="acoes"><button type="button" data-act="gastei">Gastei</button><button type="button" data-act="recebi">Recebi</button><button type="button" data-act="comprar">Posso comprar?</button><button type="button" data-act="foto">Foto da nota</button></div>
    <div class="grade">
      ${proximoPagamento('eu')}
      <section class="bloco"><h3>Seu dinheiro</h3><p class="medio">${fmt(l.saldo.total)}</p><p>Banco ${fmt(l.saldo.banco)} · Espécie ${fmt(l.saldo.especie)}</p><button type="button" class="btn" data-act="saldo">Corrigir saldo</button></section>
      <section class="bloco"><h3>${MESES[partes(hoje()).m - 1]}</h3><dl><dt>Entrou</dt><dd>${fmt(m.entrou)}</dd><dt>Saiu</dt><dd>${fmt(m.saiu)}</dd><dt>Falta pagar</dt><dd>${fmt(m.falta)}</dd>${m.renda ? `<dt>Sobra prevista por mês<small>renda menos contas fixas</small></dt><dd>${fmt(m.renda - m.fixos)}</dd>` : ''}</dl></section>
    </div>
    ${av.length ? `<h3>Atenção</h3><ul class="lista">${av.slice(0, 5).map(linhaAviso).join('')}</ul>` : ''}
    ${fotos.length ? `<h3>Fotos para preencher depois (${fotos.length})</h3><ul class="lista">${fotos.map(linhaFoto).join('')}</ul>` : ''}`;
}
const linhaFoto = (f) => `<li class="item"><div><b>Foto de ${dataBR(f.data)}</b></div><button type="button" class="btn sm" data-act="preencher" data-id="${f.id}">Preencher</button></li>`;

// Junta os lançamentos do cartão em uma linha por fatura.
function grupos(contas) {
  const out = []; const faturas = new Map();
  for (const c of contas) {
    if (!c.cartaoId) { out.push({ ...c, titulo: c.desc, ids: [c.id] }); continue; }
    const k = `${c.cartaoId}|${c.venc}`;
    let g = faturas.get(k);
    if (!g) { const nome = S.d.cartoes.find((x) => x.id === c.cartaoId)?.nome || 'Cartão'; g = { ...c, id: k, titulo: `Fatura ${nome}`, pessoa: nome, valor: 0, ids: [], itens: [] }; faturas.set(k, g); out.push(g); }
    g.valor += c.valor; g.ids.push(c.id); g.itens.push(c);
  }
  return out;
}

function listaContas(a) {
  const abertas = grupos(C.emAberto(S.d, addMeses(hoje(), 2), a));
  const depois = S.d.contas.filter((c) => c.area === a && !c.pago && c.venc > addMeses(hoje(), 2));
  const todas = [...abertas, ...grupos(C.ordenar([...depois]))];
  const pagas = S.d.movs.filter((m) => m.area === a && m.tipo === 'pagamento').sort((x, y) => y.data.localeCompare(x.data));
  const totais = C.porPessoa([...C.emAberto(S.d, hoje().slice(0, 8) + '31', a), ...S.d.contas.filter((c) => c.area === a && !c.pago && c.venc > hoje().slice(0, 8) + '31')]);
  return `<div class="linha-acoes"><button type="button" class="btn" data-act="divida">Nova dívida</button><button type="button" class="btn" data-act="fixa">Conta fixa</button><button type="button" class="btn" data-act="fatura">Importar fatura</button></div>
    ${totais.length ? `<h3>Falta para cada um</h3><div class="grade mini">${totais.map(([p, v]) => `<section class="bloco"><h3>${esc(p)}</h3><p class="medio">${fmt(v)}</p></section>`).join('')}</div>` : ''}
    <ul class="lista">${todas.map((c) => `<li class="item ${c.venc < hoje() ? 'ruim' : ''}"><div><b>${esc(c.titulo)}</b><small>${dataBR(c.venc)}${c.parcela ? ` · parcela ${c.parcela.n} de ${c.parcela.total}` : ''}${c.pessoa && c.pessoa !== c.titulo ? ` · ${esc(c.pessoa)}` : ''}${c.fixo ? ' · fixa' : ''}</small></div>
      <strong>${fmt(c.valor)}</strong><span class="bts"><button type="button" class="btn sm pri" data-act="pagar" data-id="${c.ids.join(',')}">Paguei</button>${c.fixo ? '' : `<button type="button" class="btn sm" data-act="ver-conta" data-id="${c.ids.join(',')}" aria-label="Detalhes">Ver</button>`}</span></li>`).join('') || '<li class="vazio">Nada em aberto.</li>'}</ul>
    ${pagas.length ? `<button type="button" class="btn texto" data-act="ver-pagas">${S.pagas ? 'Esconder pagas' : `Mostrar pagas (${pagas.length})`}</button>${S.pagas ? `<ul class="lista">${pagas.map((m) => `<li class="item feito"><div><b>${esc(m.desc)}</b><small>paga em ${dataBR(m.data)}</small></div><strong>${fmt(-m.valor)}</strong></li>`).join('')}</ul>` : ''}` : ''}`;
}
const vContas = () => `<h1>Contas</h1>${listaContas('eu')}`;

function vCalendario() {
  const ym = S.mes || hoje().slice(0, 7);
  const dias = C.diasDoMes(S.d, ym, hoje());
  const { y, m } = partes(ym + '-01');
  const vazios = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return `<h1>Calendário</h1><div class="mes"><button type="button" class="btn" data-act="mes" data-id="-1" aria-label="Mês anterior">‹</button><h2>${MESES[m - 1]} ${y}</h2><button type="button" class="btn" data-act="mes" data-id="1" aria-label="Próximo mês">›</button></div>
    <div class="cal">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(vazios)}
    ${dias.map((d) => `<button type="button" class="dia ${d.tipo || ''} ${d.data === hoje() ? 'hoje' : ''}" data-act="dia" data-id="${d.data}"><b>${partes(d.data).d}</b><small>${d.tipo ? TIPOS[d.tipo] : ''}</small></button>`).join('')}</div>
    <p class="legenda">${Object.entries(TIPOS).map(([k, v]) => `<span class="${k}">${v}</span>`).join('')}</p>`;
}

function vEmpresa() {
  const e = S.d.empresa; const l = C.limite(S.d, hoje(), 'pj'); const m = C.resumoMes(S.d, hoje(), 'pj');
  const fotos = pendentes();
  return `<h1>${esc(e.fantasia || 'Minha empresa')}</h1>
    <section class="heroi ${l.sobra < 0 ? 'ruim' : 'bom'}"><p>Caixa da empresa</p><p class="grande">${fmt(l.saldo.total)}</p><p>${l.sobra < 0 ? `Faltam ${fmt(-l.sobra)} para os custos deste mês.` : `${fmt(l.sobra)} livre depois dos custos deste mês.`}</p></section>
    <div class="acoes"><button type="button" data-act="recebi">Entrou</button><button type="button" data-act="gastei">Gastei</button><button type="button" data-act="retirada">Tirar para mim</button><button type="button" data-act="foto">Foto da nota</button></div>
    <div class="grade">
      <section class="bloco"><h3>${MESES[partes(hoje()).m - 1]}</h3><dl><dt>Entrou</dt><dd>${fmt(m.entrou)}</dd><dt>Saiu</dt><dd>${fmt(m.saiu)}</dd><dt>Falta pagar</dt><dd>${fmt(m.falta)}</dd><dt>Custo fixo por mês</dt><dd>${fmt(m.fixos)}</dd></dl></section>
      <section class="bloco"><h3>Dados</h3><p>${esc(e.razao || 'Razão social não informada')}</p><p>${e.cnpj ? `CNPJ ${esc(e.cnpj)}` : 'CNPJ não informado'}</p><button type="button" class="btn" data-act="dados-empresa">Editar</button><button type="button" class="btn" data-act="saldo">Corrigir saldo</button></section>
    </div>
    ${fotos.length ? `<h3>Fotos para preencher depois</h3><ul class="lista">${fotos.map(linhaFoto).join('')}</ul>` : ''}
    <h3>Custos e contas</h3>${listaContas('pj')}
    <h3>Lançamentos</h3>${extrato('pj')}`;
}

function extrato(a) {
  const l = S.d.movs.filter((m) => m.area === a).slice().reverse().sort((x, y) => y.data.localeCompare(x.data));
  return `<ul class="lista">${l.slice(0, 40).map((m) => `<li class="item"><div><b>${esc(m.desc)}</b><small>${dataBR(m.data)} · ${{ banco: 'banco', especie: 'espécie', credito: 'crédito' }[m.meio]}${m.origem ? ` · ${C.ORIGENS[m.origem]}` : ''}</small></div>
    <strong class="${m.valor > 0 ? 'mais' : ''}">${m.valor > 0 ? '+' : '−'} ${fmt(Math.abs(m.valor || m.total))}</strong>
    <span class="bts">${m.fotoId ? `<button type="button" class="btn sm" data-act="ver-foto" data-id="${m.fotoId}">Foto</button>` : ''}<button type="button" class="btn sm" data-act="apagar" data-id="${m.id}">Apagar</button></span></li>`).join('') || '<li class="vazio">Nada lançado ainda.</li>'}</ul>`;
}

function vMais() {
  const cartoes = S.d.cartoes;
  return `<h1>Mais</h1>
    <div class="linha-acoes"><button type="button" class="btn" data-act="perfil">Perfil e renda</button><button type="button" class="btn" data-act="cartao">Novo cartão</button><button type="button" class="btn" data-act="desfazer" ${S.anterior ? '' : 'disabled'}>Desfazer</button><button type="button" class="btn" data-act="sair">Sair</button></div>
    ${cartoes.length ? `<h3>Cartões</h3><ul class="lista">${cartoes.map((c) => `<li class="item"><div><b>${esc(c.nome)}</b><small>fecha dia ${c.fechamento} · vence dia ${c.vencimento}${c.area === 'pj' ? ' · empresa' : ''}</small></div><button type="button" class="btn sm" data-act="cartao" data-id="${c.id}">Editar</button></li>`).join('')}</ul>` : ''}
    ${S.d.fixos.length ? `<h3>Contas fixas</h3><ul class="lista">${S.d.fixos.filter((f) => !f.ate).map((f) => `<li class="item"><div><b>${esc(f.desc)}</b><small>todo dia ${f.dia}${f.area === 'pj' ? ' · empresa' : ''}</small></div><strong>${fmt(f.valor)}</strong><button type="button" class="btn sm" data-act="encerrar" data-id="${f.id}">Encerrar</button></li>`).join('')}</ul>` : ''}
    <h3>Lançamentos</h3>${extrato('eu')}`;
}

// ======================= formulários =======================
const cartoesDa = (a) => S.d.cartoes.filter((c) => c.area === a);
const meios = (a, credito = true) => [['banco', 'Pix ou débito'], ['especie', 'Dinheiro'], ...(credito ? cartoesDa(a).map((c) => [c.id, `Crédito ${c.nome}`]) : [])];

function gastei(preset = {}, foto = null) {
  const a = foto?.area || area();
  const f = formulario('Gastei', [
    { n: 'valor', rotulo: 'Quanto', tipo: 'dinheiro', obrigatorio: true, valor: preset.valor ?? '' },
    { n: 'desc', rotulo: 'Com o quê', obrigatorio: true, valor: preset.desc || '' },
    { n: 'meio', rotulo: 'Como pagou', tipo: 'escolha', opcoes: meios(a) },
    { n: 'vezes', rotulo: 'Parcelas (crédito)', tipo: 'number', valor: 1, extra: 'min="1" max="60" inputmode="numeric"' },
    { n: 'data', rotulo: 'Quando', tipo: 'date', obrigatorio: true, valor: preset.data || hoje() },
  ], 'Registrar', (v) => {
    const cartao = S.d.cartoes.find((c) => c.id === v.meio);
    mudar('Gasto registrado.', (d) => {
      const mov = novoMov(d, { area: a, tipo: 'gasto', desc: v.desc, data: v.data, meio: cartao ? 'credito' : v.meio, valor: cartao ? 0 : -v.valor, total: v.valor, fotoId: foto?.id });
      if (cartao) for (const p of C.parcelar(v.valor, Number(v.vezes), C.vencimentoCartao(cartao, v.data))) {
        d.contas.push({ id: uid('c'), area: a, desc: v.desc, pessoa: cartao.nome, cartaoId: cartao.id, venc: p.venc, valor: p.valor, parcela: p.total > 1 ? { n: p.n, total: p.total } : null, origem: 'compra', mov: mov.id, pago: null });
      }
      if (foto) d.fotos.find((x) => x.id === foto.id).feito = true;
    });
  });
  const ajustar = () => { f.querySelector('[data-campo=vezes]').hidden = ['banco', 'especie'].includes(f.elements.meio.value); };
  f.elements.meio.addEventListener('change', ajustar); ajustar();
  return f;
}

function recebi() {
  const a = area();
  const origens = a === 'pj' ? ['venda', 'outro'] : ['salario', 'quinzena', 'extra', 'outro'];
  const f = formulario(a === 'pj' ? 'Entrou na empresa' : 'Recebi', [
    { n: 'origem', rotulo: 'De onde', tipo: 'escolha', opcoes: origens.map((k) => [k, C.ORIGENS[k]]) },
    { n: 'valor', rotulo: 'Valor que caiu', tipo: 'dinheiro', obrigatorio: true },
    { n: 'meio', rotulo: 'Onde está', tipo: 'escolha', opcoes: [['banco', 'No banco'], ['especie', 'Em dinheiro']] },
    { n: 'data', rotulo: 'Quando', tipo: 'date', obrigatorio: true, valor: hoje() },
  ], 'Continuar', (v) => {
    const registrar = (depois = []) => mudar('Entrada registrada.', (d) => {
      novoMov(d, { area: a, tipo: 'entrada', origem: v.origem, desc: C.ORIGENS[v.origem], meio: v.meio, valor: v.valor, data: v.data });
      if (v.origem === 'salario' || v.origem === 'quinzena') adiar(d, depois);
    });
    if (v.origem !== 'salario') return registrar();
    // confere a divisão antes de confirmar
    const r = C.previaSalario(S.d, v.valor, v.data);
    const itens = (l) => l.map((c) => `<li class="item"><div><b>${esc(c.desc)}</b><small>${diaMes(c.venc)} · ${esc(c.pessoa || '')}</small></div><strong>${fmt(c.valor)}</strong></li>`).join('');
    const corpo = janela('Confira a divisão', `
      <h3>Um Pix para cada</h3><ul class="lista">${r.pessoas.map(([p, t]) => `<li class="item"><div><b>${esc(p)}</b></div><strong>${fmt(t)}</strong></li>`).join('') || '<li class="vazio">Nada para pagar.</li>'}</ul>
      ${r.cabem.length ? `<h3>Pagar com este salário</h3><ul class="lista">${itens(r.cabem)}</ul>` : ''}
      ${r.depois.length ? `<h3>Fica para a quinzena</h3><ul class="lista">${itens(r.depois)}</ul>` : ''}
      <p class="medio">Sobra ${fmt(r.resta)}</p><button type="button" class="btn pri" id="confirmar">Confirmar</button>`);
    corpo.querySelector('#confirmar').onclick = () => registrar(r.depois.map((c) => c.id));
  });
  return f;
}
// Marca o que ficou para a quinzena (lista vazia limpa as marcas).
function adiar(d, ids) {
  for (const c of d.contas) if (c.area === 'eu' && !c.pago) c.paraQuinzena = ids.includes(c.id);
  for (const fx of d.fixos) fx.adiadas = {};
  for (const id of ids) if (id.startsWith('f:')) { const [, fid, ym] = id.split(':'); d.fixos.find((x) => x.id === fid).adiadas[ym] = true; }
}

function pagar(ids) {
  const todas = C.emAberto(S.d, addMeses(hoje(), 120), area()).filter((c) => ids.includes(c.id));
  const total = todas.reduce((s, c) => s + c.valor, 0);
  const g = grupos(todas)[0];
  const corpo = janela('Paguei', `<p class="medio">${fmt(total)}</p><p>${esc(g.titulo)}</p><p>De onde saiu o dinheiro?</p>
    <button type="button" class="btn pri" data-m="banco">Do banco</button><button type="button" class="btn" data-m="especie">Dinheiro em espécie</button>`);
  corpo.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => mudar('Pagamento registrado.', (d) => {
    const mov = novoMov(d, { tipo: 'pagamento', desc: g.titulo, meio: b.dataset.m, valor: -total, contas: ids });
    for (const id of ids) {
      if (id.startsWith('f:')) { const [, fid, ym] = id.split(':'); d.fixos.find((x) => x.id === fid).pagos[ym] = mov.id; }
      else d.contas.find((c) => c.id === id).pago = mov.id;
    }
  }); });
}

// Apagar um lançamento também reabre o que ele pagou ou remove as parcelas que criou.
function apagar(id) {
  const m = S.d.movs.find((x) => x.id === id);
  if (!confirm(`Apagar "${m.desc}"?`)) return;
  mudar('Lançamento apagado.', (d) => {
    d.movs = d.movs.filter((x) => x.id !== id && !(m.par && x.par === m.par));
    for (const c of d.contas) if (c.pago === id) c.pago = null;
    d.contas = d.contas.filter((c) => c.mov !== id || c.pago);
    for (const f of d.fixos) for (const [ym, v] of Object.entries(f.pagos)) if (v === id) delete f.pagos[ym];
    for (const f of d.fotos) if (f.id === m.fotoId) f.feito = false;
  });
}

function saldo() {
  const a = area(); const s = C.saldos(S.d, a);
  formulario('Corrigir saldo', [
    { n: 'banco', rotulo: 'Tenho no banco', tipo: 'dinheiro', valor: Math.max(0, s.banco) },
    { n: 'especie', rotulo: 'Tenho em dinheiro', tipo: 'dinheiro', valor: Math.max(0, s.especie) },
  ], 'Salvar', (v) => mudar('Saldo atualizado.', (d) => {
    for (const k of ['banco', 'especie']) if (v[k] !== s[k]) novoMov(d, { tipo: 'ajuste', desc: 'Ajuste de saldo', meio: k, valor: v[k] - s[k] });
  }));
}

function divida() {
  formulario('Nova dívida', [
    { n: 'desc', rotulo: 'O que é', obrigatorio: true },
    { n: 'pessoa', rotulo: 'Para quem', obrigatorio: true },
    { n: 'valor', rotulo: 'Valor de cada parcela', tipo: 'dinheiro', obrigatorio: true },
    { n: 'vezes', rotulo: 'Quantas parcelas faltam', tipo: 'number', valor: 1, extra: 'min="1" max="60" inputmode="numeric"' },
    { n: 'venc', rotulo: 'Próximo vencimento (pode ser atrasado)', tipo: 'date', obrigatorio: true },
    { n: 'prioridade', rotulo: 'É empréstimo: pagar primeiro no mesmo dia', tipo: 'marcar' },
  ], 'Salvar', (v) => mudar('Dívida salva.', (d) => {
    const n = Math.max(1, Math.min(60, Number(v.vezes) || 1));
    for (let k = 0; k < n; k++) d.contas.push({ id: uid('c'), area: area(), desc: v.desc, pessoa: v.pessoa, valor: v.valor, venc: addMeses(v.venc, k, partes(v.venc).d), parcela: n > 1 ? { n: k + 1, total: n } : null, prioridade: v.prioridade, origem: 'divida', pago: null });
  }));
}

function fixa() {
  formulario('Conta fixa', [
    { n: 'desc', rotulo: 'O que é (aluguel, internet…)', obrigatorio: true },
    { n: 'valor', rotulo: 'Valor por mês', tipo: 'dinheiro', obrigatorio: true },
    { n: 'primeiro', rotulo: 'Próximo vencimento', tipo: 'date', obrigatorio: true },
    { n: 'pessoa', rotulo: 'Para quem (opcional)' },
  ], 'Salvar', (v) => mudar('Conta fixa salva.', (d) => d.fixos.push({ id: uid('x'), area: area(), desc: v.desc, pessoa: v.pessoa || v.desc, valor: v.valor, dia: partes(v.primeiro).d, desde: v.primeiro.slice(0, 7), pagos: {}, adiadas: {} })));
}

function verConta(ids) {
  const cs = S.d.contas.filter((c) => ids.includes(c.id));
  const corpo = janela('Detalhes', `<ul class="lista">${cs.map((c) => `<li class="item"><div><b>${esc(c.desc)}</b><small>${dataBR(c.venc)}${c.parcela ? ` · ${c.parcela.n} de ${c.parcela.total}` : ''}</small></div><strong>${fmt(c.valor)}</strong><button type="button" class="btn sm" data-x="${c.id}">Apagar</button></li>`).join('')}</ul>`);
  corpo.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => mudar('Conta apagada.', (d) => { d.contas = d.contas.filter((c) => c.id !== b.dataset.x); }); });
}

function comprar() {
  const a = area();
  const f = formulario('Posso comprar?', [
    { n: 'valor', rotulo: 'Quanto custa', tipo: 'dinheiro', obrigatorio: true },
    { n: 'meio', rotulo: 'Como vai pagar', tipo: 'escolha', opcoes: [['avista', 'À vista'], ...cartoesDa(a).map((c) => [c.id, `Crédito ${c.nome}`])] },
    { n: 'vezes', rotulo: 'Parcelas (crédito)', tipo: 'number', valor: 1, extra: 'min="1" max="60" inputmode="numeric"' },
  ], 'Ver', (v) => {
    const r = C.posso(S.d, { valor: v.valor, cartao: S.d.cartoes.find((c) => c.id === v.meio), vezes: Number(v.vezes) }, hoje(), a);
    f.querySelector('.resultado').innerHTML = r.ok
      ? `<div class="heroi bom"><p class="grande">Pode comprar</p><p>${r.noCartao ? `No mês mais apertado ainda sobram ${fmt(r.resta)}.` : `Sobram ${fmt(r.resta)} até ${diaMes(r.ate)} (${fmt(r.porDia)} por dia).`}</p></div>`
      : `<div class="heroi ruim"><p class="grande">${r.semRenda ? 'Falta sua renda' : 'Melhor não'}</p><p>${r.falta ? `${fmt(r.falta)}. ` : ''}${esc(r.motivo)}</p></div>`;
  });
  const ajustar = () => { f.querySelector('[data-campo=vezes]').hidden = f.elements.meio.value === 'avista'; f.querySelector('.resultado').innerHTML = ''; };
  f.elements.meio.addEventListener('change', ajustar); ajustar();
}

function editarPerfil(primeiro = false) {
  const p = S.d.perfil;
  formulario(primeiro ? 'Sua renda' : 'Perfil e renda', [
    { n: 'nome', rotulo: 'Como quer ser chamado', obrigatorio: true, valor: p.nome },
    { n: 'sal', rotulo: 'Salário que cai na conta', tipo: 'dinheiro', valor: p.salario.valor || '' },
    { n: 'salDia', rotulo: 'Dia do salário', tipo: 'number', valor: p.salario.dia || '', extra: 'min="1" max="31" inputmode="numeric"' },
    { n: 'adi', rotulo: 'Quinzena ou adiantamento (se tiver)', tipo: 'dinheiro', valor: p.adiant.valor || '' },
    { n: 'adiDia', rotulo: 'Dia da quinzena (pode deixar em branco)', tipo: 'number', valor: p.adiant.dia || '', extra: 'min="1" max="31" inputmode="numeric"' },
    ...(primeiro ? [
      { n: 'banco', rotulo: 'Hoje tenho no banco', tipo: 'dinheiro' },
      { n: 'especie', rotulo: 'Hoje tenho em dinheiro', tipo: 'dinheiro' },
    ] : [{ n: 'pouco', rotulo: 'Avisar "gastar pouco" abaixo de (por dia)', tipo: 'dinheiro', valor: p.pouco }]),
    { n: 'temEmpresa', rotulo: 'Tenho empresa (PJ)', tipo: 'marcar', valor: p.temEmpresa },
  ], 'Salvar', (v) => mudar('Perfil salvo.', (d) => {
    const dia = (x) => (Number(x) >= 1 && Number(x) <= 31 ? Math.floor(Number(x)) : null);
    Object.assign(d.perfil, { nome: v.nome, salario: { valor: v.sal, dia: dia(v.salDia) }, adiant: { valor: v.adi, dia: dia(v.adiDia) }, temEmpresa: v.temEmpresa });
    if ('pouco' in v) d.perfil.pouco = v.pouco;
    for (const k of ['banco', 'especie']) if (v[k]) novoMov(d, { area: 'eu', tipo: 'ajuste', desc: 'Saldo inicial', meio: k, valor: v[k] });
  }));
}

function dadosEmpresa() {
  const e = S.d.empresa;
  formulario('Dados da empresa', [
    { n: 'fantasia', rotulo: 'Nome da empresa', obrigatorio: true, valor: e.fantasia },
    { n: 'razao', rotulo: 'Razão social', valor: e.razao },
    { n: 'cnpj', rotulo: 'CNPJ', valor: e.cnpj, extra: 'autocapitalize="characters"' },
    { n: 'abertura', rotulo: 'Data de abertura', tipo: 'date', valor: e.abertura },
    { n: 'telefone', rotulo: 'Telefone', tipo: 'tel', valor: e.telefone },
    { n: 'email', rotulo: 'E-mail', tipo: 'email', valor: e.email },
  ], 'Salvar', (v) => {
    if (v.cnpj && !C.cnpjValido(v.cnpj)) return aviso('CNPJ inválido. Confira os números.');
    mudar('Empresa salva.', (d) => { d.empresa = v; });
  });
}

function retirada() {
  formulario('Tirar para mim', [
    { n: 'valor', rotulo: 'Quanto saiu da empresa para você', tipo: 'dinheiro', obrigatorio: true },
    { n: 'data', rotulo: 'Quando', tipo: 'date', obrigatorio: true, valor: hoje() },
  ], 'Registrar', (v) => mudar('Retirada registrada.', (d) => {
    const par = uid('r');
    novoMov(d, { area: 'pj', tipo: 'gasto', desc: 'Retirada para mim', meio: 'banco', valor: -v.valor, data: v.data, par });
    novoMov(d, { area: 'eu', tipo: 'entrada', origem: 'pj', desc: C.ORIGENS.pj, meio: 'banco', valor: v.valor, data: v.data, par });
  }));
}

function editarCartao(id) {
  const c = S.d.cartoes.find((x) => x.id === id);
  const dia = 'min="1" max="31" inputmode="numeric"';
  formulario(c ? 'Cartão' : 'Novo cartão', [
    { n: 'nome', rotulo: 'Nome do cartão', obrigatorio: true, valor: c?.nome },
    { n: 'fechamento', rotulo: 'Dia que fecha', tipo: 'number', obrigatorio: true, valor: c?.fechamento, extra: dia },
    { n: 'vencimento', rotulo: 'Dia que vence', tipo: 'number', obrigatorio: true, valor: c?.vencimento, extra: dia },
    ...(S.d.perfil.temEmpresa ? [{ n: 'area', rotulo: 'De quem é', tipo: 'escolha', opcoes: [['eu', 'Meu'], ['pj', 'Da empresa']], valor: c?.area || 'eu' }] : []),
  ], 'Salvar', (v) => {
    const [fe, ve] = [Number(v.fechamento), Number(v.vencimento)];
    if (!(fe >= 1 && fe <= 31 && ve >= 1 && ve <= 31)) return aviso('Os dias vão de 1 a 31.');
    mudar('Cartão salvo.', (d) => {
      const novo = { id: c?.id || uid('k'), nome: v.nome, fechamento: fe, vencimento: ve, area: v.area || c?.area || 'eu' };
      if (c) Object.assign(d.cartoes.find((x) => x.id === c.id), novo); else d.cartoes.push(novo);
    });
  });
}

// ======================= fatura do banco =======================
function importarFatura() {
  const cs = cartoesDa(area());
  if (!cs.length) { aviso('Cadastre o cartão primeiro.'); return editarCartao(); }
  const corpo = janela('Importar fatura', `<label class="campo"><span>Cartão</span><select id="imp-cartao">${cs.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select></label>
    <p>Nubank (CSV), Itaú (PDF ou Excel) ou Mercado Pago (PDF). O arquivo é lido só neste aparelho.</p><label class="btn pri">Escolher arquivo<input type="file" id="imp-arq" accept=".csv,.pdf,.xlsx" hidden></label>`);
  corpo.querySelector('#imp-arq').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const cartao = cs.find((c) => c.id === corpo.querySelector('#imp-cartao').value);
    let p;
    try { p = await lerFatura(file); } catch (err) { return aviso(err.message || 'Não consegui ler esse arquivo.'); }
    conferirFatura(cartao, p);
  };
}
async function lerFatura(file) {
  if (/\.xlsx$/i.test(file.name)) { const r = await parseXlsxFatura(await file.arrayBuffer()); return { venc: r.vencimento, linhas: r.linhas }; }
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import('../vendor/pdfjs/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
    const r = parsePDFFatura(await lerPaginasPDF(pdfjs, new Uint8Array(await file.arrayBuffer())));
    return { venc: r.vencimento, linhas: r.linhas };
  }
  const r = parseNubankCSV(await file.text(), file.name);
  return { venc: r.vencimento, linhas: r.linhas };
}
function conferirFatura(cartao, p) {
  const linhas = p.linhas.filter((l) => l.tipo !== 'pagamento');
  const total = Math.round(linhas.reduce((s, l) => s + l.valor, 0) * 100);
  const f = formulario('Conferir fatura', [{ n: 'venc', rotulo: 'Vencimento da fatura', tipo: 'date', obrigatorio: true, valor: p.venc || C.vencimentoCartao(cartao, hoje()) }], 'Importar', (v) => mudar('Fatura importada.', (d) => C.aplicarFatura(d, cartao, v.venc, p.linhas)),
    `<p class="medio">${fmt(total)}</p><p>${linhas.length} lançamentos, ${linhas.filter((l) => l.parcela).length} parcelados. Confira o total com o app do banco.</p><ul class="lista curta">${linhas.map((l) => `<li class="item"><div><b>${esc(l.desc)}</b><small>${dataBR(l.data)}${l.parcela ? ` · ${l.parcela.n} de ${l.parcela.total}` : ''}</small></div><strong>${fmt(Math.round(l.valor * 100))}</strong></li>`).join('')}</ul>`);
  return f;
}

// ======================= fotos =======================
const b64 = (blob) => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = erro; r.readAsDataURL(blob); });
// Reduz a foto antes de enviar (lado maior até 1800 px).
async function reduzir(file) {
  if (!file.type.startsWith('image/')) return file;
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}
let areaFoto = 'eu';
const entradaFoto = document.getElementById('foto');
entradaFoto.addEventListener('change', async () => {
  const file = entradaFoto.files[0]; entradaFoto.value = ''; if (!file) return;
  aviso('Enviando a foto…');
  try {
    const menor = await reduzir(file);
    const fileId = await api.chamar('foto_enviar', { tipo: menor.type, base64: await b64(menor) });
    const foto = { id: uid('f'), fileId, area: areaFoto, data: hoje(), feito: false };
    mudar('Foto guardada. Preencha agora ou depois.', (d) => d.fotos.push(foto));
    janela('Foto guardada', `<button type="button" class="btn pri" data-act="preencher" data-id="${foto.id}">Preencher agora</button><button type="button" class="btn" data-fechar>Depois</button>`);
  } catch (e) { aviso(`A foto não foi enviada: ${e.message} Tente de novo com internet.`); }
});

async function preencher(id) {
  const foto = S.d.fotos.find((f) => f.id === id);
  const form = gastei({}, foto);
  const nota = document.createElement('p'); nota.className = 'faixa';
  const ver = document.createElement('button'); ver.type = 'button'; ver.className = 'btn sm'; ver.textContent = 'Ver foto';
  ver.onclick = () => verFoto(foto.id, true);
  nota.textContent = 'Lendo a nota…'; form.prepend(ver, nota);
  try {
    const r = C.lerNota(await api.chamar('foto_texto', { id: foto.fileId }));
    if (!form.isConnected) return;
    if (r.valor && !form.elements.valor.value) form.elements.valor.value = num(r.valor / 100);
    if (r.desc && !form.elements.desc.value) form.elements.desc.value = r.desc;
    if (r.data) form.elements.data.value = r.data;
    nota.textContent = r.valor ? 'Confira o que foi lido antes de registrar.' : 'Não achei o valor. Preencha os campos.';
  } catch { nota.textContent = 'Sem leitura automática agora. Preencha os campos.'; }
}
async function verFoto(id, emOutraAba = false) {
  const foto = S.d.fotos.find((f) => f.id === id);
  try {
    const r = await api.chamar('foto_ver', { id: foto.fileId });
    const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: r.tipo }));
    const img = r.tipo.startsWith('image/') ? `<img class="nota" src="${url}" alt="Foto da nota">` : `<a class="btn pri" href="${url}" target="_blank" rel="noopener">Abrir PDF</a>`;
    if (emOutraAba) { const alvo = document.querySelector('#janela .corpo'); alvo?.insertAdjacentHTML('beforeend', img); } else janela('Comprovante', img);
  } catch (e) { aviso(e.message); }
}

// ======================= eventos =======================
function menuNovo() {
  janela('Registrar', `<div class="menu">${[['gastei', 'Gastei'], ['recebi', area() === 'pj' ? 'Entrou' : 'Recebi'], ['foto', 'Foto da nota'], ['comprar', 'Posso comprar?'], ['divida', 'Nova dívida'], ['fixa', 'Conta fixa']].map(([a, r]) => `<button type="button" class="btn" data-act="${a}">${r}</button>`).join('')}</div>`);
}
const ACOES = {
  novo: menuNovo, gastei: () => gastei(), recebi, comprar, divida, fixa, saldo, retirada,
  foto: () => { areaFoto = area(); fechar(); entradaFoto.click(); },
  preencher, 'ver-foto': (id) => verFoto(id),
  pagar: (id) => pagar(id.split(',')),
  'ver-conta': (id) => verConta(id.split(',')),
  'ver-pagas': () => { S.pagas = !S.pagas; render(); },
  fatura: importarFatura, cartao: editarCartao, perfil: () => editarPerfil(), 'dados-empresa': dadosEmpresa,
  apagar, desfazer: () => desfazer(),
  encerrar: (id) => { if (confirm('Encerrar essa conta fixa? Os meses já vencidos e não pagos continuam na lista.')) mudar('Conta fixa encerrada.', (d) => { d.fixos.find((f) => f.id === id).ate = hoje().slice(0, 7); }); },
  mes: (n) => { S.mes = addMeses((S.mes || hoje().slice(0, 7)) + '-01', Number(n)).slice(0, 7); render(); },
  dia: (data) => {
    const d = C.diasDoMes(S.d, data.slice(0, 7), hoje()).find((x) => x.data === data);
    janela(dataBR(data), `${d.tipo ? `<p class="medio">${TIPOS[d.tipo]}</p>` : ''}${d.recebe.length ? `<p>Cai: ${d.recebe.join(' e ')}. Pague as contas antes de gastar.</p>` : ''}
      ${d.vencem.length ? `<ul class="lista">${d.vencem.map((c) => `<li class="item"><div><b>${esc(c.desc)}</b><small>${esc(c.pessoa || '')}</small></div><strong>${fmt(c.valor)}</strong></li>`).join('')}</ul>` : ''}
      ${d.porDia != null ? `<p>Pode gastar ${fmt(d.porDia)} neste dia.</p>` : ''}${!d.tipo && !d.vencem.length ? '<p>Nada marcado.</p>' : ''}`);
  },
  sair: async () => { if (!confirm('Sair deste aparelho?')) return; await api.sair(); telaEntrada(); },
};
document.addEventListener('click', (e) => {
  const ir = e.target.closest('[data-ir]');
  if (ir) { S.view = ir.dataset.ir; fechar(); render(); window.scrollTo(0, 0); return; }
  const b = e.target.closest('[data-act]');
  if (b) ACOES[b.dataset.act](b.dataset.id);
});

async function iniciar() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
  const c = api.cache();
  if (!api.sessao() || !c) return telaEntrada();
  S.d = c.dados; S.revisao = c.revisao; render();
  const noInicio = JSON.stringify(S.d);
  try {
    const r = await api.chamar('carregar');
    if (JSON.stringify(S.d) !== noInicio) return; // já houve lançamento: a gravação dele cuida do conflito
    if (c.pendente) { if (r.revisao === c.revisao) await salvar(); else await resolverConflito(); return; }
    S.d = r.dados; S.revisao = r.revisao; api.guardar(S.d, S.revisao, false);
    if (!document.body.classList.contains('com-janela')) render();
  } catch (e) {
    if (e.codigo === 'auth') { await api.sair(); telaEntrada('Entre de novo.'); }
    else marcarSync('pendente');
  }
}
window.addEventListener('online', () => { if (S.d && S.sync === 'pendente') salvar(); });
iniciar();
