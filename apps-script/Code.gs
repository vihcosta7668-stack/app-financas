/**
 * Finanças — armazenamento em uma Planilha Google.
 *
 * Uma linha por pessoa na aba "usuarios". Os dados de cada uma são um JSON nas colunas G em diante
 * (dividido em pedaços, porque a célula aceita no máximo 50 mil caracteres).
 * Fotos de notas e comprovantes vão para a pasta "Financas - comprovantes" do Drive.
 *
 * Cadastro exige o código de convite (menu Finanças da planilha). A senha não é gravada: só o resumo (hash).
 * Atenção: quem é dono da planilha consegue ler os dados de todas as linhas.
 */
var ABA = 'usuarios';
var PASTA = 'Financas - comprovantes';
var TAM = 40000;
var COL_JSON = 7; // login, nome, salt, hash, tokens, revisao, json...

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Finanças')
    .addItem('Mostrar o código de convite', 'mostrarConvite')
    .addItem('Gerar um código novo', 'novoConvite')
    .addToUi();
}
function convite_() {
  var p = PropertiesService.getScriptProperties();
  var c = p.getProperty('CONVITE');
  if (!c) { c = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(); p.setProperty('CONVITE', c); }
  return c;
}
function mostrarConvite() { SpreadsheetApp.getUi().alert('Código de convite', convite_(), SpreadsheetApp.getUi().ButtonSet.OK); }
function novoConvite() { PropertiesService.getScriptProperties().deleteProperty('CONVITE'); mostrarConvite(); }

function doGet() { return saida_({ ok: true, msg: 'Finanças. Abra o app para usar.' }); }
function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var rota = ROTAS[req.fn];
    if (!rota) throw erro_('erro', 'Função desconhecida.');
    // Fotos e leitura não mexem na planilha: não travam os outros enquanto rodam.
    if (req.fn.indexOf('foto_') === 0) return saida_({ ok: true, r: rota(req.args || {}) });
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try { return saida_({ ok: true, r: rota(req.args || {}) }); } finally { lock.releaseLock(); }
  } catch (err) {
    return saida_({ ok: false, codigo: err.codigo || 'erro', msg: String(err.message || err) });
  }
}
function saida_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function erro_(codigo, msg) { var e = new Error(msg); e.codigo = codigo; return e; }

function aba_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(ABA);
  if (!sh) {
    sh = ss.insertSheet(ABA);
    sh.getRange(1, 1, 1, 7).setValues([['login', 'nome', 'salt', 'senha (hash)', 'sessões', 'revisão', 'dados (JSON)']]);
  }
  return sh;
}
function achar_(login) {
  var sh = aba_();
  var n = sh.getLastRow();
  if (n < 2) return null;
  var logins = sh.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < logins.length; i++) if (String(logins[i][0]) === login) return i + 2;
  return null;
}
function login_(txt) {
  var l = String(txt || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(l)) throw erro_('erro', 'Usuário: 3 a 30 letras ou números, sem espaço.');
  return l;
}
function hex_(bytes) { return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join(''); }
function sha_(t) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t, Utilities.Charset.UTF_8)); }
function hashSenha_(senha, salt) { var h = salt + senha; for (var i = 0; i < 1000; i++) h = sha_(salt + h); return h; }

// Sessão: o app guarda "login:segredo"; a planilha guarda só o hash do segredo (até 5 aparelhos).
function novaSessao_(linha, login) {
  var segredo = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var cel = aba_().getRange(linha, 5);
  var lista = String(cel.getValue() || '').split(',').filter(String);
  lista.push(sha_(segredo));
  cel.setValue(lista.slice(-5).join(','));
  return login + ':' + segredo;
}
function sessao_(token) {
  var p = String(token || '').split(':');
  var linha = p.length === 2 && achar_(p[0]);
  if (!linha || String(aba_().getRange(linha, 5).getValue()).split(',').indexOf(sha_(p[1])) < 0) throw erro_('auth', 'Entre de novo.');
  return { linha: linha, login: p[0] };
}

function gravarJson_(linha, dados) {
  var texto = JSON.stringify(dados);
  var pedacos = [];
  // "~" na frente impede que um pedaço seja lido como fórmula.
  for (var i = 0; i < texto.length; i += TAM) pedacos.push('~' + texto.slice(i, i + TAM));
  var sh = aba_();
  var antes = Math.max(0, sh.getLastColumn() - COL_JSON + 1);
  if (antes) sh.getRange(linha, COL_JSON, 1, antes).clearContent();
  var faltam = COL_JSON - 1 + pedacos.length - sh.getMaxColumns();
  if (faltam > 0) sh.insertColumnsAfter(sh.getMaxColumns(), faltam);
  sh.getRange(linha, COL_JSON, 1, pedacos.length).setNumberFormat('@').setValues([pedacos]);
}
function lerJson_(linha) {
  var sh = aba_();
  var v = sh.getRange(linha, COL_JSON, 1, Math.max(1, sh.getLastColumn() - COL_JSON + 1)).getValues()[0];
  var texto = v.map(function (x) { return String(x).slice(1); }).join('');
  return texto ? JSON.parse(texto) : null;
}

function pasta_() {
  var it = DriveApp.getFoldersByName(PASTA);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA);
}
function arquivoDe_(login, id) {
  var f = DriveApp.getFileById(String(id));
  if (f.getName().indexOf(login + '__') !== 0) throw erro_('erro', 'Arquivo não encontrado.');
  return f;
}

var ROTAS = {
  cadastrar: function (a) {
    if (String(a.convite || '').trim().toUpperCase() !== convite_()) throw erro_('erro', 'Código de convite inválido.');
    var login = login_(a.login);
    if (String(a.senha || '').length < 6) throw erro_('erro', 'A senha precisa de 6 caracteres ou mais.');
    if (achar_(login)) throw erro_('erro', 'Esse usuário já existe.');
    var sh = aba_();
    var linha = sh.getLastRow() + 1;
    var salt = Utilities.getUuid();
    var nome = String((a.dados && a.dados.perfil && a.dados.perfil.nome) || login).replace(/^[=+\-@]+/, '');
    sh.getRange(linha, 1, 1, 6).setNumberFormat('@').setValues([[login, nome, salt, hashSenha_(a.senha, salt), '', '1']]);
    gravarJson_(linha, a.dados);
    return { token: novaSessao_(linha, login), dados: a.dados, revisao: 1 };
  },
  entrar: function (a) {
    var login = login_(a.login);
    var cache = CacheService.getScriptCache();
    var erros = Number(cache.get('erros_' + login) || 0);
    if (erros >= 5) throw erro_('erro', 'Muitas tentativas. Espere 15 minutos.');
    var linha = achar_(login);
    var v = linha && aba_().getRange(linha, 3, 1, 2).getValues()[0];
    if (!v || hashSenha_(String(a.senha || ''), String(v[0])) !== String(v[1])) {
      cache.put('erros_' + login, String(erros + 1), 900);
      throw erro_('erro', 'Usuário ou senha incorretos.');
    }
    cache.remove('erros_' + login);
    return { token: novaSessao_(linha, login), dados: lerJson_(linha), revisao: Number(aba_().getRange(linha, 6).getValue()) };
  },
  sair: function (a) {
    var s = sessao_(a.token);
    var cel = aba_().getRange(s.linha, 5);
    var h = sha_(String(a.token).split(':')[1]);
    cel.setValue(String(cel.getValue()).split(',').filter(function (x) { return x !== h; }).join(','));
    return true;
  },
  carregar: function (a) {
    var s = sessao_(a.token);
    return { dados: lerJson_(s.linha), revisao: Number(aba_().getRange(s.linha, 6).getValue()) };
  },
  salvar: function (a) {
    var s = sessao_(a.token);
    var atual = Number(aba_().getRange(s.linha, 6).getValue());
    if (Number(a.revisao) !== atual) throw erro_('conflito', 'Os dados mudaram em outro aparelho.');
    if (!a.dados || !a.dados.perfil) throw erro_('erro', 'Dados inválidos.');
    gravarJson_(s.linha, a.dados);
    aba_().getRange(s.linha, 6).setValue(atual + 1);
    return atual + 1;
  },
  foto_enviar: function (a) {
    var s = sessao_(a.token);
    var tipo = String(a.tipo || '');
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(tipo)) throw erro_('erro', 'Envie uma imagem ou PDF.');
    var nome = s.login + '__' + new Date().toISOString().replace(/[:.]/g, '-');
    var blob = Utilities.newBlob(Utilities.base64Decode(a.base64), tipo, nome);
    return pasta_().createFile(blob).getId();
  },
  foto_ver: function (a) {
    var s = sessao_(a.token);
    var b = arquivoDe_(s.login, a.id).getBlob();
    return { tipo: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) };
  },
  // Leitura do texto (OCR) pelo Google Drive. Precisa do serviço avançado "Drive API" (ver README).
  foto_texto: function (a) {
    var s = sessao_(a.token);
    var blob = arquivoDe_(s.login, a.id).getBlob();
    if (typeof Drive === 'undefined') throw erro_('semocr', 'Leitura automática não ativada na planilha.');
    var doc = Drive.Files.create({ name: 'ocr-temporario', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'pt' });
    try { return DocumentApp.openById(doc.id).getBody().getText(); } finally { DriveApp.getFileById(doc.id).setTrashed(true); }
  },
};
