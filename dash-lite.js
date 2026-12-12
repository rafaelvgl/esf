/* Motor mínimo do painel: fontes de dados, cálculos, desenhos e filtros. Sem servidor. */
(function () {
  const CFG = window.PAINEL_CONFIG || {};
  const PREFIXO = CFG.prefixo || 'esf2627';
  const DATASETS = {
    materiais: { url: 'data/materiais.json' },
    orcamento: { url: 'data/orcamento.json' },
    os: { url: 'data/os.csv', format: 'csv' },
    apontamento: { url: 'data/apontamento.csv', format: 'csv' },
    custos: { url: 'data/custos.json' },
    custos_materiais: { url: 'data/custos_materiais.json' },
    alocacao: { url: 'data/alocacao.json' },
    excecoes: { url: 'data/excecoes.json' },
    atividades: { url: 'data/atividades.json' },
    equipes: { url: 'data/equipes.json' },
    comissionamento: { url: 'data/comissionamento.json' },
    seguranca: { url: 'data/seguranca.json' },
    orc_equipes: { store: 'orcamento_equipes' },
    comiss_status: { store: 'comissionamento_status' }
  };
  const PARAMS_PADRAO = { periodo: 'esf', feriados: 'todos', o_setor: '', o_equipe: '', o_sit: '', cm_tipo: '', cm_area: '', cm_sit: '' };

  const fontes = {};            // id -> {status, data, error}
  const calcs = {};             // id -> spec
  const memo = {};              // id -> {chave, valor}
  const desenhos = new Map();   // nome -> fn ou {mount, update, unmount}
  const feitos = new WeakMap(); // el -> retorno do mount
  const aoDados = [];
  let geracao = 0;
  let params = Object.assign({}, PARAMS_PADRAO, lerParams());

  function lerParams() { try { return JSON.parse(localStorage.getItem(PREFIXO + ':filtros') || '{}'); } catch (e) { return {}; } }
  function gravarParams() { try { localStorage.setItem(PREFIXO + ':filtros', JSON.stringify(params)); } catch (e) { /* sem armazenamento */ } }

  // Todas as fontes passam pelo painelStore (Firestore com login, ou modo local para teste).
  const pendentes = new Set();
  function carregar(id) {
    fontes[id] = { status: 'loading' };
    if (!window.painelStore) { pendentes.add(id); return; }
    buscar(id);
  }
  function buscar(id) {
    const ds = DATASETS[id];
    if (ds.store) {
      window.painelStore.assinar(ds.store, (rows, erro) => {
        if (erro) definir(id, { status: 'error', error: String(erro) });
        else definir(id, { status: 'ok', data: rows });
      });
      return;
    }
    window.painelStore.lerDataset(id, ds)
      .then((rows) => definir(id, { status: 'ok', data: Array.from(rows || []) }))
      .catch((e) => { console.error('Falha ao carregar', id, e); definir(id, { status: 'error', error: String(e && e.code || e) }); });
  }
  function definir(id, estado) { fontes[id] = estado; geracao++; agendar(); }

  function data(id) {
    if (DATASETS[id]) { if (!fontes[id]) carregar(id); return fontes[id]; }
    const c = calcs[id];
    if (!c) return { status: 'error', error: 'Fonte desconhecida: ' + id };
    const chave = geracao + '|' + JSON.stringify(params);
    if (memo[id] && memo[id].chave === chave) return memo[id].valor;
    const ins = c.inputs.map(data);
    let valor;
    if (ins.some((d) => d.status === 'error')) valor = { status: 'error', error: 'Uma fonte falhou' };
    else if (ins.some((d) => d.status !== 'ok')) valor = { status: 'loading' };
    else {
      try { valor = { status: 'ok', data: c.fn(...ins.map((d) => d.data)) }; }
      catch (e) { console.error('Falha no cálculo', id, e); valor = { status: 'error', error: String(e) }; }
    }
    if (valor.status !== 'loading') memo[id] = { chave, valor };
    return valor;
  }

  function oculto(el) { return !!el.closest('[hidden]'); }
  function rodar(nome) {
    const f = desenhos.get(nome);
    if (!f) return;
    document.querySelectorAll('[data-draw="' + nome + '"]').forEach((el) => {
      if (oculto(el)) return;
      try {
        if (typeof f === 'function') f(el);
        else {
          if (!feitos.has(el)) { el.replaceChildren(); feitos.set(el, f.mount ? f.mount(el) : undefined); }
          if (f.update) f.update(el, feitos.get(el));
        }
      } catch (e) { console.error('Falha no desenho', nome, e); }
    });
  }
  let pedido = false;
  function agendar() {
    if (pedido || !iniciado) return;
    pedido = true;
    requestAnimationFrame(() => {
      pedido = false;
      aoDados.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      desenhos.forEach((_, nome) => rodar(nome));
    });
  }

  let iniciado = false;
  window.dash = {
    colors: ['#5b9cf6', '#e8a33d', '#a98cf2', '#34b3a0', '#e06c8a'],
    calc(id, spec) { calcs[id] = spec; },
    data,
    draw(nome, f) { if (f) desenhos.set(nome, f); else if (iniciado) rodar(nome); },
    params() { return params; },
    setParams(p) { params = Object.assign({}, p); gravarParams(); agendar(); },
    resetParams() { params = Object.assign({}, PARAMS_PADRAO); gravarParams(); agendar(); },
    setLink(id) { try { history.replaceState(null, '', '#' + encodeURIComponent(id)); } catch (e) { /* ok */ } agendar(); },
    onData(fn) { aoDados.push(fn); },
    _iniciar() {
      iniciado = true;
      Object.keys(DATASETS).forEach((id) => { if (!fontes[id]) carregar(id); });
      agendar();
      let largura = window.innerWidth;
      window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - largura) > 20) { largura = window.innerWidth; agendar(); } });
    },
    _storePronto() { const ids = Array.from(pendentes); pendentes.clear(); ids.forEach(buscar); },
    _datasets: DATASETS
  };

  // Gravação das linhas digitadas no painel (equipe de cada linha do orçamento).
  window.claude = {
    async use(nome) {
      if (nome !== 'db') throw new Error('Recurso indisponível: ' + nome);
      if (!window.painelStore) throw new Error('Banco ainda não conectado');
      return {
        doc(caminho) {
          const partes = caminho.split('/');
          const id = partes.pop();
          const ds = Object.values(DATASETS).find((d) => d.store && caminho.startsWith('data/' + d.store.replace(/_/g, '/') + '/'));
          const colecao = ds ? ds.store : partes.slice(1).join('_');
          return {
            set: (dados) => window.painelStore.gravar(colecao, id, dados),
            delete: () => window.painelStore.apagar(colecao, id)
          };
        }
      };
    }
  };
})();
