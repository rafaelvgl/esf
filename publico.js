// Cópia aberta do painel: o que qualquer pessoa com o link lê, sem login.
// Os dados completos continuam em esf2627_dados e esf2627_terceiros, só para contas liberadas.
// Aqui saem só os campos de publico-campos.json, sem nome, matrícula nem e-mail de ninguém da alocação.
//   esf2627_publico/_config          { aberto, valores, desde }
//   esf2627_publico/{dataset}        mesmo formato de esf2627_dados
//   esf2627_publico_terceiros[_fotos] linhas e fotos sem o campo "por"
import * as F from './fb-comum.js';

let _campos = null;
export async function campos() {
  if (!_campos) {
    const r = await fetch('publico-campos.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('publico-campos.json não encontrado');
    _campos = await r.json();
  }
  return _campos;
}
export const datasets = (cfg) => Object.keys(cfg).filter((k) => !k.startsWith('_'));

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
// Só diz férias ou feriado; qualquer outro motivo (atestado, por exemplo) vira "Ausência".
function motivoAberto(e) {
  const m = norm(e.motivo) + ' ' + norm(e.excecao);
  if (m.includes('FERIAS')) return { motivo: 'Férias', excecao: '' };
  if (m.includes('NATAL') || m.includes('ANO NO') || m.includes('FERIADO')) return { motivo: 'Feriado', excecao: /NATAL|ANO NO/.test(norm(e.excecao)) ? norm(e.excecao) : '' };
  return { motivo: 'Ausência', excecao: '' };
}
// Matrícula -> número de ordem, o mesmo na alocação e nas exceções.
export function numerar(alocacao, excecoes) {
  const mats = Array.from(new Set([...(alocacao || []), ...(excecoes || [])].map((r) => String(r.mat)))).sort();
  return new Map(mats.map((m, i) => [m, String(i + 1).padStart(3, '0')]));
}
export function filtrar(ds, rows, regra, valores, numeros) {
  if (!regra || (regra.so_com_valores && !valores)) return null;
  const lista = regra.campos.concat(valores ? regra.valores || [] : []);
  return rows.map((r) => {
    let x = r;
    if (regra.pessoas) {
      const n = numeros.get(String(r.mat));
      x = Object.assign({}, r, { mat: n, nome: 'Pessoa ' + n }, ds === 'excecoes' ? motivoAberto(r) : null);
    }
    const o = {};
    lista.forEach((c) => { if (x[c] !== undefined) o[c] = x[c]; });
    return o;
  });
}

export async function config() {
  try {
    const { fs, db } = await F.firebase();
    const d = await fs.getDoc(fs.doc(db, F.col('publico'), '_config'));
    return d.exists() ? d.data() : null;
  } catch (e) { if (e.code !== 'permission-denied') console.error(e); return null; }
}
async function gravarConfig(d) {
  const { fs, db } = await F.firebase();
  await fs.setDoc(fs.doc(db, F.col('publico'), '_config'), { ...d, desde: fs.serverTimestamp() });
}

// Regrava a cópia aberta de um ou mais datasets a partir dos dados completos.
export async function copiar(ids, valores) {
  const cfg = await campos();
  const quais = new Set(ids || datasets(cfg));
  if (quais.has('alocacao') || quais.has('excecoes')) { quais.add('alocacao'); quais.add('excecoes'); }
  const lidos = {};
  for (const id of quais) if (cfg[id]) lidos[id] = await F.lerDataset(id);
  const numeros = numerar(lidos.alocacao, lidos.excecoes);
  for (const id of Object.keys(lidos)) {
    const rows = filtrar(id, lidos[id], cfg[id], valores, numeros);
    if (rows && rows.length) await F.gravarDataset(id, rows, {}, 'publico');
    else await F.apagarDataset(id, 'publico');
  }
}

const semPor = (d) => { const o = Object.assign({}, d); delete o.por; delete o.id; return o; };
const ESPELHADAS = ['terceiros', 'terceiros_fotos'];
export const espelhada = (c) => ESPELHADAS.includes(c);
// Copia uma linha digitada no painel para a cópia aberta (ou apaga lá se ela foi apagada).
export async function espelhar(c, id) {
  const { fs, db } = await F.firebase();
  const o = await fs.getDoc(fs.doc(db, F.col(c), id));
  const ref = fs.doc(db, F.col('publico_' + c), id);
  if (o.exists()) await fs.setDoc(ref, semPor(o.data())); else await fs.deleteDoc(ref);
}
async function copiarLinhas(c) {
  const { fs, db } = await F.firebase();
  const [orig, cop] = await Promise.all([fs.getDocs(fs.collection(db, F.col(c))), fs.getDocs(fs.collection(db, F.col('publico_' + c)))]);
  const ids = new Set(orig.docs.map((d) => d.id));
  for (const d of orig.docs) await fs.setDoc(fs.doc(db, F.col('publico_' + c), d.id), semPor(d.data()));
  for (const d of cop.docs) if (!ids.has(d.id)) await fs.deleteDoc(fs.doc(db, F.col('publico_' + c), d.id));
}

// Abre (ou atualiza) a leitura sem login. A cópia é gravada antes de abrir.
export async function abrir(valores, avisar) {
  const diz = avisar || (() => {});
  diz('Copiando os dados sem nomes' + (valores ? '' : ' e sem valores') + '…');
  await copiar(null, valores);
  diz('Copiando os serviços terceiros…');
  for (const c of ESPELHADAS) await copiarLinhas(c);
  await gravarConfig({ aberto: true, valores: !!valores });
}
// Volta a exigir login: primeiro fecha, depois apaga a cópia.
export async function fechar(avisar) {
  await gravarConfig({ aberto: false, valores: false });
  (avisar || (() => {}))('Fechado. Apagando a cópia aberta…');
  const { fs, db } = await F.firebase();
  for (const id of datasets(await campos())) await F.apagarDataset(id, 'publico');
  for (const c of ESPELHADAS) {
    const s = await fs.getDocs(fs.collection(db, F.col('publico_' + c)));
    for (const d of s.docs) await fs.deleteDoc(d.ref);
  }
}
