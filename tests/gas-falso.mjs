// Roda apps-script/Code.gs em memória, com o mínimo das APIs do Google, para testar sem planilha.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

export function planilhaFalsa() {
  const linhas = []; const props = new Map(); const cache = new Map(); const arquivos = new Map();
  let colunas = 26;
  const range = (l, c, nl = 1, nc = 1) => {
    if (c + nc - 1 > colunas) throw new Error('fora das colunas da planilha');
    const r = {
      getValues: () => Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (_, j) => linhas[l - 1 + i]?.[c - 1 + j] ?? '')),
      getValue: () => r.getValues()[0][0],
      setValues: (v) => { v.forEach((lin, i) => lin.forEach((x, j) => { if (String(x).length > 50000) throw new Error('célula grande demais'); (linhas[l - 1 + i] ||= [])[c - 1 + j] = x; })); return r; },
      setValue: (x) => r.setValues([[x]]),
      clearContent: () => r.setValues(Array.from({ length: nl }, () => Array(nc).fill(''))),
      setNumberFormat: () => r,
    };
    return r;
  };
  const sheet = { getMaxColumns: () => colunas, insertColumnsAfter: (_a, n) => { colunas += n; }, getRange: range, getLastRow: () => linhas.length, getLastColumn: () => Math.max(0, ...linhas.map((l) => l.reduce((u, x, i) => (x !== '' && x != null ? i + 1 : u), 0))) };
  let criada = false;
  const ctx = {
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => (criada ? sheet : null), insertSheet: () => { criada = true; return sheet; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: (k) => props.delete(k) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {},
      computeDigest: (_a, t) => [...crypto.createHash('sha256').update(t).digest()].map((b) => (b > 127 ? b - 256 : b)),
      base64Decode: (s) => Buffer.from(s, 'base64'), base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (bytes, tipo, nome) => ({ bytes, tipo, nome }),
    },
    DriveApp: {
      getFoldersByName: () => ({ hasNext: () => true, next: () => ({ createFile: (b) => { const id = 'arq' + (arquivos.size + 1); arquivos.set(id, b); return { getId: () => id }; } }) }),
      getFileById: (id) => { const b = arquivos.get(id); if (!b) throw new Error('não existe'); return { getName: () => b.nome, getBlob: () => ({ getContentType: () => b.tipo, getBytes: () => b.bytes }) }; },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  return {
    linhas, arquivos,
    convite: () => ctx.convite_(),
    chamar: (corpo) => ctx.doPost({ postData: { contents: corpo } }).t,
  };
}
