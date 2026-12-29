// Aba Serviços terceiros em RDN: cronograma dos serviços com Gantt semanal, grupos que abrem,
// filtro por setor, cadastro de serviços e subitens, horas, pessoas e HH previstos, % real e foto semanal de cada subitem.
// Dados (Firestore, só para contas liberadas; sem login, a cópia aberta sem o campo "por"):
//   terceiros       uma linha por serviço (tipo "grupo") ou subitem (tipo "sub", com pai)
//                   (o campo turno guarda a equipe, A ou B; o nome ficou o original)
//   terceiros_fotos uma foto por documento (JPEG reduzido), ligada à linha e à semana
(function () {
  const COL = 'terceiros', COL_FOTOS = 'terceiros_fotos';
  const t = (s) => Date.parse(String(s).slice(0, 10) + 'T00:00:00Z');
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const DIA = 86400000;
  const dias = (a, b) => Math.round((t(b) - t(a)) / DIA);
  const hoje = () => (window.ESF && ESF.hoje) || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const segunda = (s) => { const d = new Date(t(s)); const w = (d.getUTCDay() + 6) % 7; return iso(t(s) - w * DIA); };
  const dm = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
  const dma = (s) => s ? dm(s) + '/' + s.slice(0, 4) : '';
  const pct = (v) => v == null || !isFinite(v) ? '–' : Math.round(v) + '%';
  const num = (v) => String(v).replace('.', ',');
  const ESF_INI = '2026-12-21', ESF_FIM = '2027-02-15';
  const $ = (id) => document.getElementById(id);

  const estado = { linhas: [], filtro: 'Todos', abertos: new Set(), fotosAbertas: new Set(), fotos: {}, fotoMsg: {}, erro: null, carregado: false };
  try { (JSON.parse(localStorage.getItem('esf2627:tc-abertos') || '[]') || []).forEach((i) => estado.abertos.add(i)); } catch (e) { /* ok */ }
  const guardarAbertos = () => { try { localStorage.setItem('esf2627:tc-abertos', JSON.stringify([...estado.abertos])); } catch (e) { /* ok */ } };

  const usuario = () => (($('usuario-email') && $('usuario-email').textContent) || '').trim().toLowerCase();
  const store = () => window.painelStore;

  // ---------- cálculo ----------
  function prev(a, b) {
    const tot = dias(a, b) + 1, el = dias(a, hoje()) + 1;
    return Math.max(0, Math.min(100, el / tot * 100));
  }
  // HH previsto = duração em horas x pessoas. Serviço com subitens soma o HH deles.
  const val = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);
  const hh = (l) => (val(l.horas) == null || val(l.pessoas) == null ? null : val(l.horas) * val(l.pessoas));
  const somaHH = (vs) => { const ok = vs.filter((v) => v != null); return ok.length ? ok.reduce((x, v) => x + v, 0) : null; };
  const nhh = (v) => v == null ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const temData = (l) => !!(l.inicio && l.fim);
  const real = (l) => (l.real == null || l.real === '' ? null : +l.real);

  function montar() {
    const grupos = estado.linhas.filter((l) => l.tipo === 'grupo').sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || String(a.item).localeCompare(String(b.item), 'pt', { numeric: true }));
    const subsDe = (g) => estado.linhas.filter((l) => l.tipo === 'sub' && l.pai === g.id).sort((a, b) => String(a.item).localeCompare(String(b.item), 'pt', { numeric: true }));
    return grupos.map((g) => {
      const subs = subsDe(g).map((s) => {
        const ok = temData(s), r = real(s);
        return { l: s, a: ok ? s.inicio : null, b: ok ? s.fim : null, dur: ok ? dias(s.inicio, s.fim) + 1 : 0, p: ok ? prev(s.inicio, s.fim) : null, r: r || 0, tem: r != null, hh: hh(s) };
      });
      let a = null, b = null, p = null, r = 0, tem = false;
      if (subs.length) {
        tem = subs.some((s) => s.tem);
        const datadas = subs.filter((s) => s.a);
        if (datadas.length === subs.length) {
          const w = datadas.reduce((x, s) => x + s.dur, 0);
          a = datadas.reduce((x, s) => (s.a < x ? s.a : x), datadas[0].a);
          b = datadas.reduce((x, s) => (s.b > x ? s.b : x), datadas[0].b);
          p = datadas.reduce((x, s) => x + s.p * s.dur, 0) / w;
          r = datadas.reduce((x, s) => x + s.r * s.dur, 0) / w;
        } else {
          a = g.inicio || (datadas.length ? datadas.map((s) => s.a).sort()[0] : null);
          b = g.fim || (datadas.length ? datadas.map((s) => s.b).sort().pop() : null);
          p = a && b ? prev(a, b) : null;
          r = subs.reduce((x, s) => x + s.r, 0) / subs.length;
        }
      } else {
        a = temData(g) ? g.inicio : null; b = temData(g) ? g.fim : null;
        p = a ? prev(a, b) : null; r = real(g) || 0; tem = real(g) != null;
      }
      return { g, subs, a, b, p, r, tem, setor: g.setor || 'Sem setor', peso: g.peso == null || g.peso === '' ? null : +g.peso, hh: subs.length ? somaHH(subs.map((s) => s.hh)) : hh(g) };
    });
  }

  function status(p, r, a, tem) {
    if (r >= 99.95) return ['Concluído', 'tc-s-ok'];
    if (p == null) return r > 0 ? ['Em andamento', 'tc-s-run'] : ['Sem datas', 'tc-s-none'];
    if (tem && r + 0.5 < p) return ['Atrasado', 'tc-s-late'];
    if ((a && a <= hoje()) || r > 0) return ['Em andamento', 'tc-s-run'];
    return ['Não iniciado', 'tc-s-none'];
  }

  // ---------- Gantt ----------
  function faixa(itens) {
    let a = ESF_INI, b = ESF_FIM;
    itens.forEach((x) => { if (x.a && x.a < a) a = x.a; if (x.b && x.b > b) b = x.b; x.subs.forEach((s) => { if (s.a && s.a < a) a = s.a; if (s.b && s.b > b) b = s.b; }); });
    const ini = segunda(a);
    const semanas = Math.ceil((dias(ini, b) + 1) / 7);
    return { ini, semanas, total: semanas * 7 };
  }
  function barra(F, a, b, r, cls) {
    const tr = h('div', { class: 'tc-track' + (cls ? ' ' + cls : ''), style: `--sem:${F.semanas}` });
    if (a && b) {
      const l = dias(F.ini, a) / F.total * 100, w = (dias(a, b) + 1) / F.total * 100;
      tr.append(h('div', { class: 'tc-pb', style: `left:${l}%;width:${w}%` }), h('div', { class: 'tc-rb', style: `left:${l}%;width:${w * Math.min(100, r) / 100}%` }));
    } else tr.append(h('div', { class: 'tc-tbd' }, 'datas a definir'));
    const x = dias(F.ini, hoje()) + 0.5;
    if (x >= 0 && x <= F.total) tr.append(h('div', { class: 'tc-hoje', style: `left:${x / F.total * 100}%` }));
    return tr;
  }
  function cabGantt(F) {
    const meses = [];
    for (let i = 0; i < F.total; i++) {
      const d = iso(t(F.ini) + i * DIA), m = d.slice(0, 7);
      if (!meses.length || meses[meses.length - 1].m !== m) meses.push({ m, n: 0 });
      meses[meses.length - 1].n++;
    }
    const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    return h('div', {},
      h('div', { class: 'tc-meses' }, meses.map((x) => h('div', { style: `width:${x.n / F.total * 100}%` }, x.n >= 4 ? nomes[+x.m.slice(5) - 1] + '/' + x.m.slice(2, 4) : ''))),
      h('div', { class: 'tc-sems', style: `--sem:${F.semanas}` }, Array.from({ length: F.semanas }, (_, i) => h('div', {}, iso(t(F.ini) + i * 7 * DIA).slice(8, 10)))));
  }

  // ---------- desenho ----------
  // Nome do serviço em até 2 linhas, para todas as linhas terem a mesma altura.
  function celulaFase(botao, nome, nota) {
    return h('td', { class: 'tc-fase' }, h('div', { class: 'tc-fase-in' }, botao,
      h('div', { class: 'tc-txt' + (nota ? ' tc-com-nota' : ''), title: nome + (nota ? ' · ' + nota : '') },
        h('span', { class: 'tc-nome' }, nome), nota ? h('span', { class: 'tc-nota' }, nota) : null)));
  }
  function desenhar() {
    const sec = $('terceiros');
    if (!sec || sec.hidden) return;
    const corpo = $('tc-corpo');
    const todos = montar();
    const setores = [...new Set(todos.map((x) => x.setor))].sort((a, b) => a.localeCompare(b, 'pt'));
    if (estado.filtro !== 'Todos' && !setores.includes(estado.filtro)) estado.filtro = 'Todos';
    $('tc-setores').replaceChildren(...['Todos', ...setores].map((s) => h('button', { type: 'button', 'aria-pressed': String(s === estado.filtro), onclick: () => { estado.filtro = s; desenhar(); } }, s)));
    const vis = todos.filter((x) => estado.filtro === 'Todos' || x.setor === estado.filtro);

    $('tc-aviso').hidden = !estado.erro;
    $('tc-aviso').textContent = estado.erro ? 'Não foi possível ler os serviços (' + estado.erro + '). Se for permissão, as regras novas do Firestore ainda não foram publicadas.' : '';
    $('tc-importar').hidden = !(estado.carregado && !estado.linhas.length && !estado.erro);

    // totais
    let comPeso = vis.filter((x) => x.peso != null && x.p != null);
    const semPeso = vis.filter((x) => x.peso == null && x.p != null);
    let base = comPeso.map((x) => ({ x, w: x.peso }));
    if (!comPeso.length) base = semPeso.map((x) => ({ x, w: 1 }));
    const W = base.reduce((s, y) => s + y.w, 0);
    const TP = W ? base.reduce((s, y) => s + y.x.p * y.w, 0) / W : null;
    const TR = W ? base.reduce((s, y) => s + y.x.r * y.w, 0) / W : null;
    const datas = vis.filter((x) => x.a);
    const TA = datas.length ? datas.map((x) => x.a).sort()[0] : null;
    const TB = datas.length ? datas.map((x) => x.b).sort().pop() : null;
    const dv = TP == null ? null : TR - TP;
    $('tc-k-real').textContent = pct(TR);
    $('tc-k-prev').textContent = pct(TP);
    $('tc-k-prev-l').textContent = 'previsto até ' + dm(hoje());
    $('tc-k-desv').textContent = dv == null ? '–' : (dv > 0.05 ? '+' : dv < -0.05 ? '−' : '') + num(Math.abs(dv).toFixed(1)) + ' p.p.';
    $('tc-k-desv').className = dv != null && dv < -0.05 ? 'bad' : dv != null ? 'good' : '';
    $('tc-k-fim').textContent = TB ? dma(TB) : 'a definir';
    $('tc-k-fora').textContent = comPeso.length && semPeso.length ? semPeso.length + ' sem peso, fora do %: ' + semPeso.map((x) => x.g.titulo).join(', ') : (comPeso.length ? 'média pelos pesos de cada serviço' : 'serviços sem peso: média simples');
    ['tc-k-real', 'tc-k-prev', 'tc-k-desv', 'tc-k-fim'].forEach((i) => $(i).classList.remove('dash-skeleton'));

    const F = faixa(vis);
    $('tc-gcab').replaceChildren(cabGantt(F));

    const linhas = [];
    if (TP != null) {
      const [st, sc] = status(TP, TR, TA, vis.some((x) => x.tem));
      linhas.push(h('tr', { class: 'tc-tot' },
        h('td', { class: 'tc-set' }), celulaFase(null, estado.filtro === 'Todos' ? 'Todos os serviços' : 'Setor ' + estado.filtro),
        h('td'), h('td', { class: 'n' }, comPeso.length ? num(W.toFixed(2)) + '%' : ''), h('td', { class: 'n' }, dm(TA)), h('td', { class: 'n' }, dm(TB)),
        h('td'), h('td'), h('td', { class: 'n tc-hh', title: 'Soma do HH dos serviços' }, nhh(somaHH(vis.map((x) => x.hh)))),
        h('td', { class: 'n' }, pct(TP)), h('td', { class: 'n' }, pct(TR)), h('td', {}, h('span', { class: 'tc-st ' + sc }, st)),
        h('td', { class: 'tc-g' }, barra(F, TA, TB, TR, 'tc-total')), h('td')));
    }
    vis.forEach((x) => {
      const g = x.g, aberto = estado.abertos.has(g.id);
      const [st, sc] = status(x.p, x.r, x.a, x.tem);
      const nf = Object.values(g.fotos || {}).reduce((s, n) => s + (+n || 0), 0);
      linhas.push(h('tr', { class: 'tc-grp' },
        h('td', { class: 'tc-set' }, h('span', { class: 'tc-setor', title: x.setor }, x.setor)),
        celulaFase(
          h('button', { type: 'button', class: 'tc-tg', 'aria-expanded': String(aberto), 'aria-label': (aberto ? 'Fechar' : 'Abrir') + ' o item ' + g.item, onclick: () => { aberto ? estado.abertos.delete(g.id) : estado.abertos.add(g.id); guardarAbertos(); desenhar(); } }, aberto ? '−' : '+'),
          g.item + '. ' + (g.titulo || '')),
        h('td', { class: 'nw' }, g.turno || '–'), h('td', { class: 'n' }, x.peso != null ? num(x.peso.toFixed(2)) + '%' : '–'),
        h('td', { class: 'n' }, x.a ? dm(x.a) : '–'), h('td', { class: 'n' }, x.b ? dm(x.b) : '–'),
        h('td', { class: 'n' }, x.subs.length ? '' : campoPrev(g, 'horas')), h('td', { class: 'n' }, x.subs.length ? '' : campoPrev(g, 'pessoas')),
        h('td', { class: 'n tc-hh', title: x.subs.length ? 'Soma do HH das etapas: ' + x.subs.filter((s) => s.hh != null).length + ' de ' + x.subs.length + ' com horas e pessoas' : 'Horas x pessoas' }, nhh(x.hh)),
        h('td', { class: 'n' }, pct(x.p)),
        h('td', { class: 'n' }, x.subs.length ? pct(x.r) : campoReal(g)),
        h('td', {}, h('span', { class: 'tc-st ' + sc }, st)),
        h('td', { class: 'tc-g' }, barra(F, x.a, x.b, x.r)),
        h('td', { class: 'tc-acoes' },
          h('button', { type: 'button', class: 'tc-mini so-edicao', onclick: () => abrirForm('grupo', g) }, 'Editar'),
          !x.subs.length ? botaoFotos(g, nf) : null)));
      if (!x.subs.length && estado.fotosAbertas.has(g.id)) linhas.push(linhaFotos(g));
      if (aberto && g.descricao) linhas.push(h('tr', { class: 'tc-sub tc-lin-desc' }, h('td', { class: 'tc-set' }), h('td', { colspan: '13' }, h('div', { class: 'tc-desc', title: g.descricao }, g.descricao))));
      if (aberto) {
        x.subs.forEach((s) => {
          const [ss, sc2] = status(s.p, s.r, s.a, s.tem);
          const n2 = Object.values(s.l.fotos || {}).reduce((v, n) => v + (+n || 0), 0);
          linhas.push(h('tr', { class: 'tc-sub' },
            h('td', { class: 'tc-set' }, h('span', { class: 'tc-setor-sub', title: x.setor }, x.setor)),
            celulaFase(null, s.l.item + ' ' + (s.l.titulo || ''), s.l.nota),
            h('td'), h('td'), h('td', { class: 'n' }, s.a ? dm(s.a) : '–'), h('td', { class: 'n' }, s.b ? dm(s.b) : '–'),
            h('td', { class: 'n' }, campoPrev(s.l, 'horas')), h('td', { class: 'n' }, campoPrev(s.l, 'pessoas')), h('td', { class: 'n tc-hh', title: 'Horas x pessoas' }, nhh(s.hh)),
            h('td', { class: 'n' }, pct(s.p)), h('td', { class: 'n' }, campoReal(s.l)),
            h('td', {}, h('span', { class: 'tc-st ' + sc2 }, ss)),
            h('td', { class: 'tc-g' }, barra(F, s.a, s.b, s.r)),
            h('td', { class: 'tc-acoes' },
              h('button', { type: 'button', class: 'tc-mini so-edicao', onclick: () => abrirForm('sub', s.l, g) }, 'Editar'),
              botaoFotos(s.l, n2))));
          if (estado.fotosAbertas.has(s.l.id)) linhas.push(linhaFotos(s.l));
        });
        linhas.push(h('tr', { class: 'tc-sub tc-novo' }, h('td', { class: 'tc-set' }), h('td', { colspan: '13' },
          h('button', { type: 'button', class: 'tc-mini', onclick: () => abrirForm('sub', null, g) }, '+ Subitem em ' + g.item))));
      }
    });
    if (!vis.length) linhas.push(h('tr', {}, h('td', { colspan: '14', class: 'muted' }, estado.carregado ? 'Nenhum serviço cadastrado ainda.' : 'Carregando…')));
    corpo.replaceChildren(...linhas);
  }

  function campoReal(l) {
    const v = real(l);
    if (window.painelSoLeitura) return pct(v);
    return h('input', {
      class: 'tc-real', type: 'number', min: '0', max: '100', step: '5', inputmode: 'numeric', value: v == null ? '' : String(v), placeholder: '0',
      'aria-label': '% real do item ' + l.item,
      onchange: async (e) => {
        const txt = e.target.value.trim();
        const val = txt === '' ? null : Math.max(0, Math.min(100, +txt || 0));
        try { await store().atualizar(COL, l.id, { real: val, por: usuario() }); }
        catch (err) { console.error(err); e.target.classList.add('erro'); alert('Não foi possível gravar o % real.'); }
      }
    });
  }
  // Horas e pessoas previstas, digitadas na linha.
  function lerPrev(txt, campo) {
    if (String(txt).trim() === '') return null;
    const n = Math.max(0, Math.min(campo === 'horas' ? 100000 : 1000, +String(txt).replace(',', '.') || 0));
    return campo === 'pessoas' ? Math.round(n) : Math.round(n * 100) / 100;
  }
  function campoPrev(l, campo) {
    const v = val(l[campo]);
    if (window.painelSoLeitura) return v == null ? '–' : num(v);
    return h('input', {
      class: 'tc-real tc-prev', type: 'number', min: '0', max: campo === 'horas' ? '100000' : '1000', step: campo === 'horas' ? 'any' : '1', inputmode: campo === 'horas' ? 'decimal' : 'numeric', value: v == null ? '' : String(v), placeholder: '–',
      'aria-label': (campo === 'horas' ? 'Duração em horas do item ' : 'Pessoas no item ') + l.item,
      onchange: async (e) => {
        try { await store().atualizar(COL, l.id, { [campo]: lerPrev(e.target.value, campo), por: usuario() }); }
        catch (err) { console.error(err); e.target.classList.add('erro'); alert('Não foi possível gravar ' + (campo === 'horas' ? 'a duração' : 'as pessoas') + '. Se for permissão, as regras novas do Firestore ainda não foram publicadas.'); }
      }
    });
  }
  function botaoFotos(l, n) {
    const ab = estado.fotosAbertas.has(l.id);
    return h('button', { type: 'button', class: 'tc-mini' + (ab ? ' on' : ''), 'aria-expanded': String(ab), onclick: () => { ab ? estado.fotosAbertas.delete(l.id) : (estado.fotosAbertas.add(l.id), carregarFotos(l.id)); desenhar(); } }, 'Fotos' + (n ? ' (' + n + ')' : ''));
  }

  // ---------- fotos ----------
  function semanasESF() {
    const out = [];
    for (let s = segunda(ESF_INI); s <= ESF_FIM; s = iso(t(s) + 7 * DIA)) out.push(s);
    return out;
  }
  async function carregarFotos(id) {
    estado.fotos[id] = { status: 'loading', lista: [] };
    try {
      const lista = await store().consultar(COL_FOTOS, 'linha', id);
      estado.fotos[id] = { status: 'ok', lista: lista.sort((a, b) => String(b.semana).localeCompare(String(a.semana)) || String(b.id).localeCompare(String(a.id))) };
    } catch (e) { console.error(e); estado.fotos[id] = { status: 'error', lista: [], erro: e.code || e.message }; }
    desenhar();
  }
  function linhaFotos(l) {
    const f = estado.fotos[l.id] || { status: 'loading', lista: [] };
    const atual = segunda(hoje());
    const sems = semanasESF();
    const sel = h('select', { class: 'dash-select', 'aria-label': 'Semana da foto' }, sems.map((s) => h('option', { value: s, selected: s === (sems.includes(atual) ? atual : sems[0]) || null }, 'Semana de ' + dm(s))));
    const leg = h('input', { class: 'dash-select tc-leg', type: 'text', maxlength: '200', placeholder: 'O que a foto mostra (opcional)', 'aria-label': 'Legenda da foto' });
    const msg = h('span', { class: 'muted', role: 'status', id: 'tc-msg-' + l.id }, estado.fotoMsg[l.id] || '');
    const aviso = (txt) => { estado.fotoMsg[l.id] = txt; const m = $('tc-msg-' + l.id); if (m) m.textContent = txt; };
    const arq = h('input', { type: 'file', accept: 'image/*', class: 'tc-arq', id: 'tc-arq-' + l.id });
    arq.addEventListener('change', async () => {
      const file = arq.files && arq.files[0];
      if (!file) return;
      aviso('Reduzindo e enviando a foto…');
      try {
        const img = await reduzir(file);
        const semana = sel.value;
        const id = l.id + '_' + semana.replace(/-/g, '') + '_' + Date.now().toString(36);
        await store().gravar(COL_FOTOS, id, { linha: l.id, semana, legenda: leg.value.trim().slice(0, 200), img, por: usuario() });
        const atual2 = estado.linhas.find((y) => y.id === l.id) || l;
        const cont = Object.assign({}, atual2.fotos || {});
        cont[semana] = (+cont[semana] || 0) + 1;
        await store().atualizar(COL, l.id, { fotos: cont });
        aviso('Foto registrada na semana de ' + dm(semana) + '.');
        leg.value = ''; arq.value = '';
        carregarFotos(l.id);
      } catch (e) { console.error(e); aviso('Não foi possível registrar a foto (' + (e.code || e.message) + ').'); }
    });
    const porSemana = {};
    f.lista.forEach((x) => { (porSemana[x.semana] = porSemana[x.semana] || []).push(x); });
    const blocos = Object.keys(porSemana).sort().reverse().map((s) => h('div', { class: 'tc-sem' },
      h('div', { class: 'tc-sem-t' }, 'Semana de ' + dm(s) + ' · ' + porSemana[s].length + (porSemana[s].length > 1 ? ' fotos' : ' foto')),
      h('div', { class: 'tc-thumbs' }, porSemana[s].map((x) => {
        const im = h('img', { alt: x.legenda || ('Foto da semana de ' + dm(s)), loading: 'lazy' });
        if (/^data:image\/(jpeg|png|webp);base64,/.test(String(x.img || ''))) im.src = x.img;
        return h('button', { type: 'button', class: 'tc-thumb', onclick: () => verFoto(x, l) }, im, h('span', {}, x.legenda || ''));
      }))));
    return h('tr', { class: 'tc-fotos' }, h('td', { colspan: '14' },
      h('div', { class: 'tc-fotos-cab' },
        h('strong', {}, 'Evidências de ' + l.item + ' ' + (l.titulo || '')),
        ...(window.painelSoLeitura ? [] : [sel, leg,
          h('label', { class: 'tc-mini tc-btn-foto', for: 'tc-arq-' + l.id }, 'Tirar ou escolher foto'), arq, msg])),
      f.status === 'loading' ? h('p', { class: 'muted' }, 'Carregando fotos…') :
        f.status === 'error' ? h('p', { class: 'bad' }, 'Não foi possível ler as fotos (' + f.erro + ').') :
          blocos.length ? blocos : h('p', { class: 'muted' }, window.painelSoLeitura ? 'Nenhuma foto ainda.' : 'Nenhuma foto ainda. Tire uma foto do campo por semana para registrar o avanço.')));
  }
  function verFoto(x, l) {
    const d = $('tc-foto');
    const im = $('tc-foto-img');
    im.removeAttribute('src');
    if (/^data:image\/(jpeg|png|webp);base64,/.test(String(x.img || ''))) im.src = x.img;
    $('tc-foto-txt').textContent = l.item + ' ' + (l.titulo || '') + ' · semana de ' + dm(x.semana) + (x.legenda ? ' · ' + x.legenda : '') + (x.por ? ' · ' + x.por : '');
    const ap = $('tc-foto-apagar');
    ap.hidden = !(window.painelAdmin || (x.por && x.por === usuario()));
    ap.onclick = async () => {
      if (!confirm('Apagar esta foto?')) return;
      try {
        await store().apagar(COL_FOTOS, x.id);
        const cont = Object.assign({}, l.fotos || {});
        cont[x.semana] = Math.max(0, (+cont[x.semana] || 1) - 1);
        await store().atualizar(COL, l.id, { fotos: cont });
        d.close(); carregarFotos(l.id);
      } catch (e) { console.error(e); alert('Não foi possível apagar a foto.'); }
    };
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  // Reduz a foto para caber num documento do Firestore (limite de 1 MiB).
  async function reduzir(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('arquivo não é uma imagem')); i.src = url; });
      for (const [lado, q] of [[1600, 0.72], [1280, 0.68], [1024, 0.6], [800, 0.55]]) {
        const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', q);
        if (d.length < 700000) return d;
      }
      throw new Error('foto grande demais mesmo reduzida');
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------- cadastro ----------
  let editando = null;
  function abrirForm(tipo, linha, grupo) {
    editando = { tipo, linha, grupo };
    const f = $('tc-form');
    f.reset();
    $('tc-f-tit').textContent = linha ? 'Editar ' + (tipo === 'grupo' ? 'serviço ' : 'subitem ') + linha.item : (tipo === 'grupo' ? 'Novo serviço' : 'Novo subitem em ' + grupo.item);
    f.querySelectorAll('[data-so-grupo]').forEach((e) => { e.hidden = tipo !== 'grupo'; });
    const setores = [...new Set(estado.linhas.filter((l) => l.tipo === 'grupo').map((l) => l.setor).filter(Boolean).concat(['Fábrica', 'Caldeira']))];
    $('tc-f-setores').replaceChildren(...setores.map((s) => h('option', { value: s })));
    const v = linha || {};
    f.elements.titulo.value = v.titulo || '';
    f.elements.descricao.value = v.descricao || '';
    f.elements.setor.value = v.setor || (estado.filtro !== 'Todos' ? estado.filtro : '');
    f.elements.turno.value = v.turno || '';
    f.elements.peso.value = v.peso == null ? '' : v.peso;
    f.elements.inicio.value = v.inicio || '';
    f.elements.fim.value = v.fim || '';
    f.elements.horas.value = v.horas == null ? '' : v.horas;
    f.elements.pessoas.value = v.pessoas == null ? '' : v.pessoas;
    $('tc-f-previsao').hidden = !!(linha && tipo === 'grupo' && estado.linhas.some((l) => l.pai === linha.id));
    $('tc-f-apagar').hidden = !(linha && window.painelAdmin);
    $('tc-f-msg').textContent = '';
    const d = $('tc-dlg');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    f.elements.titulo.focus();
  }
  function proximoItem(grupo) {
    if (!grupo) return String(estado.linhas.filter((l) => l.tipo === 'grupo').reduce((m, l) => Math.max(m, parseInt(l.item, 10) || 0), 0) + 1);
    const n = estado.linhas.filter((l) => l.tipo === 'sub' && l.pai === grupo.id).reduce((m, l) => Math.max(m, parseInt(String(l.item).split('.')[1], 10) || 0), 0) + 1;
    return grupo.item + '.' + n;
  }
  async function salvarForm(ev) {
    ev.preventDefault();
    const f = $('tc-form'), e = f.elements, { tipo, linha, grupo } = editando;
    const ini = e.inicio.value || '', fim = e.fim.value || '';
    if ((ini && !fim) || (!ini && fim)) { $('tc-f-msg').textContent = 'Preencha início e fim, ou deixe os dois em branco.'; return; }
    if (ini && fim && fim < ini) { $('tc-f-msg').textContent = 'O fim está antes do início.'; return; }
    const dados = { titulo: e.titulo.value.trim().slice(0, 200), inicio: ini || null, fim: fim || null, por: usuario() };
    if (!dados.titulo) { $('tc-f-msg').textContent = 'Dê um nome ao ' + (tipo === 'grupo' ? 'serviço.' : 'subitem.'); return; }
    if (tipo === 'grupo') {
      dados.descricao = e.descricao.value.trim().slice(0, 1000);
      dados.setor = e.setor.value.trim().slice(0, 40) || 'Sem setor';
      dados.turno = e.turno.value;
      dados.peso = e.peso.value === '' ? null : Math.max(0, Math.min(100, +String(e.peso.value).replace(',', '.') || 0));
    }
    // só grava horas e pessoas quando mudam
    ['horas', 'pessoas'].forEach((c) => { const n = lerPrev(e[c].value, c); if (n !== val((linha || {})[c])) dados[c] = n; });
    $('tc-f-msg').textContent = 'Gravando…';
    try {
      if (linha) await store().atualizar(COL, linha.id, dados);
      else {
        const novo = Object.assign({ tipo, item: proximoItem(grupo), real: null, fotos: {} }, dados);
        if (tipo === 'grupo') { novo.ordem = Date.now(); novo.pai = null; } else { novo.pai = grupo.id; estado.abertos.add(grupo.id); guardarAbertos(); }
        const id = (tipo === 'grupo' ? 'g' : 's') + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        await store().gravar(COL, id, novo);
      }
      $('tc-dlg').close();
    } catch (err) { console.error(err); $('tc-f-msg').textContent = 'Não foi possível gravar (' + (err.code || err.message) + ').'; }
  }
  async function apagarForm() {
    const { linha } = editando;
    const filhos = estado.linhas.filter((l) => l.pai === linha.id);
    if (!confirm('Apagar ' + linha.item + ' ' + linha.titulo + (filhos.length ? ' e os ' + filhos.length + ' subitens' : '') + '? As fotos continuam guardadas.')) return;
    try {
      for (const c of filhos) await store().apagar(COL, c.id);
      await store().apagar(COL, linha.id);
      $('tc-dlg').close();
    } catch (err) { console.error(err); $('tc-f-msg').textContent = 'Não foi possível apagar (' + (err.code || err.message) + ').'; }
  }

  // Importa um arquivo JSON com as linhas iniciais (lista de objetos com id, tipo, item...).
  async function importar(file) {
    const msg = $('tc-imp-msg');
    try {
      const j = JSON.parse(await file.text());
      const rows = Array.isArray(j) ? j : (j.rows || []);
      const ok = rows.filter((r) => r && /^[a-z0-9_-]{1,40}$/.test(String(r.id)) && (r.tipo === 'grupo' || r.tipo === 'sub'));
      msg.textContent = 'Gravando ' + ok.length + ' linhas…';
      const campos = ['tipo', 'pai', 'item', 'titulo', 'descricao', 'setor', 'turno', 'peso', 'inicio', 'fim', 'horas', 'pessoas', 'real', 'ordem', 'nota', 'fotos'];
      for (const r of ok) {
        const d = {}; campos.forEach((c) => { if (r[c] !== undefined) d[c] = r[c]; });
        d.por = usuario();
        await store().gravar(COL, String(r.id), d);
      }
      msg.textContent = ok.length + ' linhas importadas.';
    } catch (e) { console.error(e); msg.textContent = 'Não foi possível importar (' + (e.code || e.message) + ').'; }
  }

  // ---------- ligação ----------
  function ligar() {
    $('tc-novo').addEventListener('click', () => abrirForm('grupo', null, null));
    $('tc-abrir').addEventListener('click', () => { estado.linhas.filter((l) => l.tipo === 'grupo').forEach((l) => estado.abertos.add(l.id)); guardarAbertos(); desenhar(); });
    $('tc-fechar').addEventListener('click', () => { estado.abertos.clear(); estado.fotosAbertas.clear(); guardarAbertos(); desenhar(); });
    $('tc-form').addEventListener('submit', salvarForm);
    $('tc-f-cancelar').addEventListener('click', () => $('tc-dlg').close());
    $('tc-f-apagar').addEventListener('click', apagarForm);
    $('tc-foto-fechar').addEventListener('click', () => $('tc-foto').close());
    $('tc-imp-arq').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) importar(f); e.target.value = ''; });
    document.querySelectorAll('.ent-tabs [data-tab="terceiros"]').forEach((b) => b.addEventListener('click', () => setTimeout(desenhar, 0)));
  }
  function assinar() {
    store().assinar(COL, (rows, erro) => {
      estado.carregado = true;
      if (erro) { estado.erro = String(erro.code || erro.message || erro); estado.linhas = []; }
      else { estado.erro = null; estado.linhas = (rows || []).map((r) => Object.assign({}, r)); }
      desenhar();
    });
  }
  function iniciar() {
    if (!$('terceiros')) return;
    ligar();
    const tentar = () => { if (window.painelStore) { assinar(); desenhar(); } else setTimeout(tentar, 300); };
    tentar();
  }
  window.TC = { desenhar, _estado: estado, _montar: montar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
