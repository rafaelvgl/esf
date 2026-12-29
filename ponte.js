/* Liga o HTML publicado pelo painel aos dados deste site.
   O painel lê e grava em caminhos como data/terceiros/linhas; aqui eles viram as coleções do Firestore.
   Este arquivo é do site: a publicação do painel não mexe nele. */
(function () {
  const D = window.dash;
  D._datasets.cm_status = { store: 'comissionamento_status' };
  D._datasets.terceiros = { store: 'terceiros' };
  D._datasets.terceiros_fotos = { store: 'terceiros_fotos' };
  delete D._datasets.comiss_status;

  const COLECAO = {
    'data/terceiros/linhas': 'terceiros', 'data/terceiros/fotos': 'terceiros_fotos',
    'data/comissionamento/status': 'comissionamento_status', 'data/orcamento/equipes': 'orcamento_equipes'
  };
  const CAMPOS_LINHA = ['tipo', 'pai', 'item', 'titulo', 'descricao', 'setor', 'turno', 'peso', 'inicio', 'fim', 'horas', 'pessoas', 'real', 'ordem', 'nota', 'fotos', 'por'];
  const usuario = () => ((document.getElementById('usuario-email') || {}).textContent || '').trim().toLowerCase();

  // No Firestore a equipe A/B fica no campo "turno", nome original.
  const lerLinha = (l) => { const o = Object.assign({}, l, { equipe: l.turno || '' }); delete o.turno; delete o.por; return o; };
  function gravarLinha(d) {
    const o = Object.assign({}, d, { por: usuario() });
    if ('equipe' in o) o.turno = o.equipe;
    return Object.fromEntries(Object.entries(o).filter(([k]) => CAMPOS_LINHA.includes(k)));
  }

  // As fotos pesam: a lista mostra só a contagem, e as imagens de uma etapa vêm quando ela é aberta.
  let linhas = [], avisarFotos = null;
  const abertas = {};
  function listaFotos() {
    const out = [];
    linhas.forEach((l) => {
      if (abertas[l.id]) { out.push(...abertas[l.id]); return; }
      Object.entries(l.fotos || {}).forEach(([semana, n]) => { for (let i = 0; i < (+n || 0); i++) out.push({ id: l.id + '_' + semana + '_' + i, linha: l.id, semana, legenda: '', carregando: true }); });
    });
    return out;
  }
  const mudouFotos = () => { if (avisarFotos) avisarFotos(listaFotos()); };
  async function abrirFotos(id) {
    try { abertas[id] = (await store.consultar('terceiros_fotos', 'linha', id)).map((f) => { const o = Object.assign({}, f); delete o.por; return o; }); }
    catch (e) { console.error('Fotos não carregadas', e); }
    mudouFotos();
  }
  async function contar(id, semana, delta) {
    const l = linhas.find((x) => x.id === id); if (!l) return;
    const n = Math.max(0, (+(l.fotos || {})[semana] || 0) + delta);
    await store.atualizar('terceiros', id, { fotos: { [semana]: n } });
  }

  let store = null, pronto;
  const esperar = new Promise((ok) => { pronto = ok; });
  Object.defineProperty(window, 'painelStore', {
    get: () => store,
    set(v) {
      const original = v.assinar.bind(v);
      store = Object.assign({}, v, {
        assinar(c, cb) {
          if (c === 'terceiros_fotos') { avisarFotos = cb; mudouFotos(); return; }
          if (c === 'terceiros') { original(c, (rows, erro) => { if (erro) { cb(rows, erro); return; } linhas = rows; cb(rows.map(lerLinha)); mudouFotos(); }); return; }
          original(c, cb);
        }
      });
      pronto();
    }
  });

  function alvo(caminho) {
    const p = String(caminho).split('/'), id = p.pop(), c = COLECAO[p.join('/')];
    if (!c || !id) throw new Error('Caminho fora do painel: ' + caminho);
    return { c, id };
  }
  const novoId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  async function gravarFoto(id, d) {
    const img = guardadas.get(d.asset);
    if (!img) throw new Error('Imagem não encontrada');
    await store.gravar('terceiros_fotos', id, { linha: d.linha, semana: d.semana, legenda: String(d.legenda || '').slice(0, 200), img, por: usuario() });
    guardadas.delete(d.asset);
    await contar(d.linha, d.semana, 1);
    await abrirFotos(d.linha);
  }
  async function gravar(c, id, d) {
    if (c === 'terceiros') return store.gravar(c, id, gravarLinha(d));
    if (c === 'terceiros_fotos') return gravarFoto(id, d);
    return store.gravar(c, id, d);
  }
  const db = {
    doc(caminho) {
      const { c, id } = alvo(caminho);
      return {
        set: (d) => gravar(c, id, d),
        update: (d) => (c === 'terceiros' ? store.atualizar(c, id, gravarLinha(d)) : store.atualizar(c, id, d)),
        async delete() {
          const f = c === 'terceiros_fotos' ? listaFotos().find((x) => x.id === id) : null;
          await store.apagar(c, id);
          if (f) { await contar(f.linha, f.semana, -1); await abrirFotos(f.linha); }
        }
      };
    },
    collection(caminho) {
      if (!COLECAO[caminho]) throw new Error('Caminho fora do painel: ' + caminho);
      return { async add(d) { const id = novoId(); await gravar(COLECAO[caminho], id, d); return { id }; } };
    }
  };

  // Imagem guardada no próprio documento: até cerca de 870 KB de texto (limite da regra: 900 mil).
  const guardadas = new Map();
  async function reduzirAte(blob, max) {
    const url = URL.createObjectURL(blob);
    try {
      const im = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('imagem')); i.src = url; });
      for (const [lado, q] of [[1600, 0.72], [1280, 0.7], [1024, 0.65], [800, 0.6]]) {
        const k = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        const t = cv.toDataURL('image/jpeg', q);
        if (t.length < max) return t;
      }
      throw new Error('Imagem grande demais');
    } finally { URL.revokeObjectURL(url); }
  }
  const assets = {
    async upload(blob) { const id = novoId(); guardadas.set(id, await reduzirAte(blob, 600000)); return { id }; },
    async delete() { /* a imagem sai junto com o documento */ }
  };

  window.PONTE = { abrirFotos };
  window.claude = {
    async use(nome) {
      if (nome !== 'db' && nome !== 'assets') return null;
      await esperar;
      if (nome === 'assets') return window.painelSoLeitura ? null : assets;
      return db;
    }
  };

  // Mesmo comportamento do painel: setParams muda só os filtros informados.
  const trocar = D.setParams;
  D.setParams = (p) => trocar(Object.assign({}, D.params(), p));
  D.refresh = () => {};
  D.loader = () => {};
})();
