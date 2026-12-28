// Funções do Firebase usadas pelo painel e pela página de carga de dados.
const VERSAO = '10.12.2';
export const CFG = window.PAINEL_FIREBASE || {};
export const PREFIXO = (window.PAINEL_CONFIG && window.PAINEL_CONFIG.prefixo) || 'esf2627';
export const configurado = !!(CFG.apiKey && CFG.projectId);
export const col = (nome) => PREFIXO + '_' + nome;
const LIMITE_PARTE = 450000; // caracteres de JSON por documento (o Firestore aceita até 1 MiB)

let _fb = null;
export function _usarParaTeste(fb) { _fb = fb; } // usado só nos testes
export async function firebase() {
  if (_fb) return _fb;
  const app = await import(`https://www.gstatic.com/firebasejs/${VERSAO}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${VERSAO}/firebase-firestore.js`);
  const au = await import(`https://www.gstatic.com/firebasejs/${VERSAO}/firebase-auth.js`);
  const a = app.initializeApp(CFG);
  _fb = { fs, au, db: fs.getFirestore(a), auth: au.getAuth(a) };
  return _fb;
}

export async function entrar() {
  const { au, auth } = await firebase();
  const prov = new au.GoogleAuthProvider();
  prov.setCustomParameters({ prompt: 'select_account' });
  try { await au.signInWithPopup(auth, prov); }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) await au.signInWithRedirect(auth, prov);
    else throw e;
  }
}
export async function sair() { const { au, auth } = await firebase(); await au.signOut(auth); }
export async function aoMudarUsuario(cb) { const { au, auth } = await firebase(); au.onAuthStateChanged(auth, cb); }

// Perfil da conta na lista de liberadas: null se não estiver liberada.
export async function perfil(email) {
  const { fs, db } = await firebase();
  try { const d = await fs.getDoc(fs.doc(db, col('usuarios'), String(email).toLowerCase())); return d.exists() ? d.data() : null; }
  catch (e) { if (e.code === 'permission-denied') return null; throw e; }
}

// onde: 'dados' (completo, só contas liberadas) ou 'publico' (cópia aberta, ver publico.js)
export async function lerDataset(id, onde = 'dados') {
  const { fs, db } = await firebase();
  const meta = await fs.getDoc(fs.doc(db, col(onde), id));
  if (!meta.exists()) return [];
  const n = meta.data().partes || 0;
  const partes = await Promise.all(Array.from({ length: n }, (_, i) => fs.getDoc(fs.doc(db, col(onde), id, 'partes', String(i)))));
  return partes.flatMap((p) => (p.exists() ? p.data().rows || [] : []));
}

export async function gravarDataset(id, rows, info, onde = 'dados') {
  const { fs, db } = await firebase();
  const partes = [];
  let atual = [], tam = 2;
  for (const r of rows) {
    const t = JSON.stringify(r).length + 1;
    if (atual.length && tam + t > LIMITE_PARTE) { partes.push(atual); atual = []; tam = 2; }
    atual.push(r); tam += t;
  }
  if (atual.length || !partes.length) partes.push(atual);
  const ref = fs.doc(db, col(onde), id);
  const antes = await fs.getDoc(ref);
  const nAntes = antes.exists() ? antes.data().partes || 0 : 0;
  // uma parte por vez, para não passar do limite de tamanho de cada gravação
  for (let i = 0; i < partes.length; i++) await fs.setDoc(fs.doc(db, col(onde), id, 'partes', String(i)), { rows: partes[i] });
  for (let i = partes.length; i < nAntes; i++) await fs.deleteDoc(fs.doc(db, col(onde), id, 'partes', String(i)));
  const meta = { partes: partes.length, linhas: rows.length, atualizado_em: fs.serverTimestamp() };
  if (onde === 'dados') Object.assign(meta, { arquivo: info.arquivo || '', por: info.por || '' });
  await fs.setDoc(ref, meta);
  return partes.length;
}

export async function apagarDataset(id, onde) {
  const { fs, db } = await firebase();
  const ref = fs.doc(db, col(onde), id);
  const m = await fs.getDoc(ref);
  if (!m.exists()) return;
  for (let i = 0; i < (m.data().partes || 0); i++) await fs.deleteDoc(fs.doc(db, col(onde), id, 'partes', String(i)));
  await fs.deleteDoc(ref);
}

export async function listarDatasets() {
  const { fs, db } = await firebase();
  const s = await fs.getDocs(fs.collection(db, col('dados')));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function listarUsuarios() {
  const { fs, db } = await firebase();
  const s = await fs.getDocs(fs.collection(db, col('usuarios')));
  return s.docs.map((d) => ({ email: d.id, ...d.data() }));
}
export async function liberarUsuario(email, admin) {
  const { fs, db } = await firebase();
  await fs.setDoc(fs.doc(db, col('usuarios'), String(email).trim().toLowerCase()), { admin: !!admin, liberado_em: fs.serverTimestamp() });
}
export async function removerUsuario(email) {
  const { fs, db } = await firebase();
  await fs.deleteDoc(fs.doc(db, col('usuarios'), String(email).toLowerCase()));
}

// Linhas digitadas no painel (equipe de cada linha do orçamento), ao vivo.
export async function assinar(nome, cb) {
  const { fs, db } = await firebase();
  fs.onSnapshot(fs.collection(db, col(nome)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (erro) => { console.error(erro); cb(null, erro); });
}
export async function gravarLinha(nome, id, dados) {
  const { fs, db } = await firebase();
  return fs.setDoc(fs.doc(db, col(nome), id), { ...dados, atualizado_em: fs.serverTimestamp() });
}
// Grava só os campos informados, mantendo os outros (mapas como "fotos" se mesclam).
export async function atualizarLinha(nome, id, dados) {
  const { fs, db } = await firebase();
  return fs.setDoc(fs.doc(db, col(nome), id), { ...dados, atualizado_em: fs.serverTimestamp() }, { merge: true });
}
// Linhas de uma coleção com campo == valor (usado para buscar as fotos de uma linha só quando abertas).
export async function consultarLinhas(nome, campo, valor) {
  const { fs, db } = await firebase();
  const s = await fs.getDocs(fs.query(fs.collection(db, col(nome)), fs.where(campo, '==', valor)));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function apagarLinha(nome, id) {
  const { fs, db } = await firebase();
  return fs.deleteDoc(fs.doc(db, col(nome), id));
}
