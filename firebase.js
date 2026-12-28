// Login e dados do painel. Sem configuração em firebase-config.js, o painel roda em
// modo de teste: lê a pasta data/ (se existir) e guarda as equipes só neste navegador.
// Com a leitura por link aberta (carregar-dados.html > Acesso por link), quem não entra vê a
// cópia aberta, sem editar. Quem entra com conta liberada usa os dados completos, como sempre.
import * as F from './fb-comum.js';
import * as P from './publico.js';

const $ = (s) => Array.from(document.querySelectorAll(s));
function aviso(t) { $('#painel-aviso').forEach((p) => { p.textContent = t || ''; p.hidden = !t; }); }
function modoLogin(on) { document.body.classList.toggle('sem-login', on); $('#login').forEach((e) => { e.hidden = !on; }); $('#abrindo').forEach((e) => { e.hidden = true; }); }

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

// Depois de gravar uma linha dos serviços terceiros, atualiza a cópia aberta (se houver uma).
// Falha na cópia não desfaz nem bloqueia a gravação.
async function gravarE(c, id, gravacao) {
  await gravacao;
  if (!P.espelhada(c)) return;
  try { const cfg = await P.config(); if (cfg && cfg.aberto) await P.espelhar(c, id); } catch (e) { console.error('Cópia aberta não atualizada', e); }
}
const storeFirestore = {
  lerDataset: (id) => F.lerDataset(id),
  assinar: (c, cb) => F.assinar(c, cb),
  gravar: (c, id, d) => gravarE(c, id, F.gravarLinha(c, id, d)),
  apagar: (c, id) => gravarE(c, id, F.apagarLinha(c, id)),
  atualizar: (c, id, d) => gravarE(c, id, F.atualizarLinha(c, id, d)),
  consultar: (c, campo, valor) => F.consultarLinhas(c, campo, valor)
};

// Quem abre o link sem entrar: só leitura, só da cópia aberta.
const publica = (c) => (P.espelhada(c) ? 'publico_' + c : c);
const recusar = async () => { throw new Error('Entre com uma conta liberada para editar.'); };
const storeVisitante = {
  lerDataset: (id) => F.lerDataset(id, 'publico'),
  assinar: (c, cb) => F.assinar(publica(c), cb),
  consultar: (c, campo, valor) => F.consultarLinhas(publica(c), campo, valor),
  gravar: recusar, apagar: recusar, atualizar: recusar
};

function liberarPainel(store) {
  window.painelStore = store;
  if (window.dash && window.dash._storePronto) window.dash._storePronto();
}

$('#btn-entrar, #btn-entrar-topo').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true;
  try { await F.entrar(); } catch (e) { console.error(e); const t = 'Não foi possível entrar (' + (e.code || e.message) + ').'; if (window.painelSoLeitura) aviso(t); $('#login-msg').forEach((p) => { p.textContent = t; p.hidden = false; }); }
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
  // Até saber se há login ou acesso por link, fica só "Abrindo o painel…". Se demorar demais, oferece o login.
  setTimeout(() => { if ($('#abrindo').some((e) => !e.hidden)) modoLogin(true); }, 20000);
  let liberado = false;
  function abrirVisitante(cfg, u) {
    window.painelSoLeitura = true;
    window.painelSemValores = !cfg.valores;
    document.body.classList.add('so-leitura');
    document.body.classList.toggle('sem-valores', !cfg.valores);
    $('#visitante').forEach((p) => { p.hidden = false; });
    $('#visitante-txt').forEach((s) => { s.textContent = (u ? 'A conta ' + u.email + ' não está liberada para editar' : 'Só leitura') + (cfg.valores ? '' : ' · valores em R$ só com login'); });
    modoLogin(false);
    if (!cfg.valores && location.hash === '#custos') window.abrirAba('visao', true);
    if (!liberado) { liberado = true; liberarPainel(storeVisitante); }
  }
  try {
    await F.aoMudarUsuario(async (u) => {
      const p = u ? await F.perfil(u.email) : null;
      if (p && window.painelSoLeitura) { location.reload(); return; } // entrou: recarrega com os dados completos
      if (!p) {
        const cfg = await P.config();
        if (cfg && cfg.aberto) { abrirVisitante(cfg, u); return; }
      }
      if (!u) { modoLogin(true); return; }
      $('#usuario-email').forEach((s) => { s.textContent = u.email; });
      $('#usuario').forEach((p) => { p.hidden = false; });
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
    modoLogin(true);
    $('#login-msg').forEach((m) => { m.textContent = 'Não foi possível conectar ao Firebase.'; m.hidden = false; });
  }
})();
