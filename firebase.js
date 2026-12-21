// Login e dados do painel. Sem configuração em firebase-config.js, o painel roda em
// modo de teste: lê a pasta data/ (se existir) e guarda as equipes só neste navegador.
import * as F from './fb-comum.js';

const $ = (s) => Array.from(document.querySelectorAll(s));
function aviso(t) { $('#painel-aviso').forEach((p) => { p.textContent = t || ''; p.hidden = !t; }); }
function modoLogin(on) { document.body.classList.toggle('sem-login', on); $('#login').forEach((e) => { e.hidden = !on; }); }

function storeLocal() {
  const chave = (c) => F.PREFIXO + ':' + c;
  const ouvintes = {};
  const ler = (c) => { try { return JSON.parse(localStorage.getItem(chave(c)) || '{}'); } catch (e) { return {}; } };
  const avisar = (c) => { const m = ler(c); (ouvintes[c] || []).forEach((cb) => cb(Object.entries(m).map(([id, d]) => ({ id, ...d })))); };
  return {
    async lerDataset(id, ds) {
      const r = await fetch(ds.url + '?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('Arquivo ' + ds.url + ' não encontrado');
      const t = await r.text();
      if (ds.format === 'csv') return d3.csvParse(t);
      const j = JSON.parse(t); return Array.isArray(j) ? j : (j.rows || []);
    },
    assinar(c, cb) { (ouvintes[c] = ouvintes[c] || []).push(cb); avisar(c); },
    async gravar(c, id, d) { const m = ler(c); m[id] = d; localStorage.setItem(chave(c), JSON.stringify(m)); avisar(c); },
    async apagar(c, id) { const m = ler(c); delete m[id]; localStorage.setItem(chave(c), JSON.stringify(m)); avisar(c); },
    async atualizar(c, id, d) { const m = ler(c); m[id] = Object.assign({}, m[id] || {}, d); localStorage.setItem(chave(c), JSON.stringify(m)); avisar(c); },
    async consultar(c, campo, valor) { return Object.entries(ler(c)).map(([id, d]) => ({ id, ...d })).filter((r) => r[campo] === valor); }
  };
}

const storeFirestore = {
  lerDataset: (id) => F.lerDataset(id),
  assinar: (c, cb) => F.assinar(c, cb),
  gravar: (c, id, d) => F.gravarLinha(c, id, d),
  apagar: (c, id) => F.apagarLinha(c, id),
  atualizar: (c, id, d) => F.atualizarLinha(c, id, d),
  consultar: (c, campo, valor) => F.consultarLinhas(c, campo, valor)
};

function liberarPainel(store) {
  window.painelStore = store;
  if (window.dash && window.dash._storePronto) window.dash._storePronto();
}

$('#btn-entrar').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true;
  try { await F.entrar(); } catch (e) { console.error(e); $('#login-msg').forEach((p) => { p.textContent = 'Não foi possível entrar (' + (e.code || e.message) + ').'; p.hidden = false; }); }
  b.disabled = false;
}));
$('#btn-sair').forEach((b) => b.addEventListener('click', async () => { await F.sair(); location.reload(); }));

(async () => {
  if (!F.configurado) {
    modoLogin(false);
    aviso('Modo de teste: Firebase não configurado. Os dados vêm da pasta data/ e as equipes ficam só neste navegador.');
    liberarPainel(storeLocal());
    return;
  }
  modoLogin(true);
  let liberado = false;
  try {
    await F.aoMudarUsuario(async (u) => {
      if (!u) { modoLogin(true); return; }
      $('#usuario-email').forEach((s) => { s.textContent = u.email; });
      $('#usuario').forEach((p) => { p.hidden = false; });
      const p = await F.perfil(u.email);
      if (!p) {
        modoLogin(true);
        $('#login-msg').forEach((m) => { m.textContent = 'A conta ' + u.email + ' ainda não está liberada para este painel. Peça a liberação ao responsável.'; m.hidden = false; });
        return;
      }
      modoLogin(false);
      $('#login-msg').forEach((m) => { m.hidden = true; });
      $('#link-carga').forEach((a) => { a.hidden = !p.admin; });
      window.painelAdmin = !!p.admin;
      if (!liberado) { liberado = true; liberarPainel(storeFirestore); }
    });
  } catch (e) {
    console.error(e);
    $('#login-msg').forEach((m) => { m.textContent = 'Não foi possível conectar ao Firebase.'; m.hidden = false; });
  }
})();
