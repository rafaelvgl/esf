/* publicado do painel */
(function () {
// Serviços de terceiros: cronograma com grupos que abrem, filtro por setor, % real, horas, pessoas,
// HH previsto e foto semanal de cada etapa.
// Dados digitados no site (só conta liberada grava); o painel mostra uma cópia:
//   terceiros        um documento por serviço (tipo "grupo") ou etapa (tipo "sub", com pai)
//   terceiros_fotos  um documento por foto, com o id da imagem guardada no painel

window.TC = window.TC || { setor: 'Todos', abertos: new Set(), redesenhando: false, form: null, foto: null };
try { (JSON.parse(localStorage.getItem('esf2627:tc-abertos') || '[]') || []).forEach((i) => TC.abertos.add(i)); } catch (e) { /* ok */ }

window.tcNum = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v);

dash.calc('tc_itens', {
  title: 'Serviços de terceiros com previsto e realizado',
  description: 'Cada serviço e etapa com datas, % previsto, % real, HH e situação. Previsto da etapa: dias corridos decorridos, contando hoje, sobre a duração. Serviço: média das etapas pela duração. Se alguma etapa não tem datas, o previsto sai das datas do serviço e o realizado é a média simples das etapas. HH: horas vezes pessoas.',
  inputs: ['terceiros', 'terceiros_fotos'],
  fn: (linhas, fotos) => {
    const hoje = ESF.hoje;
    const prev = (a, b) => Math.max(0, Math.min(1, (ESF.dias(a, hoje) + 1) / (ESF.dias(a, b) + 1)));
    const nf = d3.rollup(fotos || [], (v) => v.length, (f) => f.linha);
    const hh = (l) => (tcNum(l.horas) == null || tcNum(l.pessoas) == null ? null : tcNum(l.horas) * tcNum(l.pessoas));
    const real = (l) => (tcNum(l.real) == null ? null : tcNum(l.real) / 100);
    const situacao = (p, r, a, tem) => {
      if (r >= 0.9995) return 'Concluído';
      if (p == null) return r > 0 ? 'Em andamento' : 'Sem datas';
      if (tem && r + 0.005 < p) return 'Atrasado';
      if ((a && a <= hoje) || r > 0) return 'Em andamento';
      return 'Não iniciado';
    };
    const ordem = (a, b) => String(a.item).localeCompare(String(b.item), 'pt', { numeric: true });
    const base = (l) => ({
      id: l.id, tipo: l.tipo, pai: l.pai || null, item: String(l.item), titulo: l.titulo || '', descricao: l.descricao || '', nota: l.nota || '',
      equipe: l.equipe || '', horas: tcNum(l.horas), pessoas: tcNum(l.pessoas), fotos: nf.get(l.id) || 0
    });
    const saida = [];
    linhas.filter((l) => l.tipo === 'grupo').sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || ordem(a, b)).forEach((g) => {
      const setor = g.setor || 'Sem setor';
      const subs = linhas.filter((l) => l.tipo === 'sub' && l.pai === g.id).sort(ordem).map((s) => {
        const ok = !!(s.inicio && s.fim), r = real(s);
        const p = ok ? prev(s.inicio, s.fim) : null;
        return { ...base(s), setor, peso: null, inicio: ok ? s.inicio : null, fim: ok ? s.fim : null, dur: ok ? ESF.dias(s.inicio, s.fim) + 1 : 0,
          previsto: p, real: r || 0, tem_real: r != null, hh: hh(s), situacao: situacao(p, r || 0, ok ? s.inicio : null, r != null) };
      });
      let a = null, b = null, p = null, r = 0, tem = false;
      if (subs.length) {
        tem = subs.some((s) => s.tem_real);
        const dat = subs.filter((s) => s.inicio);
        if (dat.length === subs.length) {
          const w = d3.sum(dat, (s) => s.dur);
          a = d3.min(dat, (s) => s.inicio); b = d3.max(dat, (s) => s.fim);
          p = d3.sum(dat, (s) => s.previsto * s.dur) / w;
          r = d3.sum(dat, (s) => s.real * s.dur) / w;
        } else {
          a = g.inicio || d3.min(dat, (s) => s.inicio) || null;
          b = g.fim || d3.max(dat, (s) => s.fim) || null;
          p = a && b ? prev(a, b) : null;
          r = d3.mean(subs, (s) => s.real);
        }
      } else {
        const ok = !!(g.inicio && g.fim);
        a = ok ? g.inicio : null; b = ok ? g.fim : null; p = ok ? prev(a, b) : null;
        tem = real(g) != null; r = real(g) || 0;
      }
      const hs = subs.map((s) => s.hh).filter((v) => v != null);
      saida.push({ ...base(g), setor, peso: tcNum(g.peso) == null ? null : tcNum(g.peso) / 100, inicio: a, fim: b, dur: a && b ? ESF.dias(a, b) + 1 : 0,
        previsto: p, real: r, tem_real: tem, hh: subs.length ? (hs.length ? d3.sum(hs) : null) : hh(g), etapas: subs.length, situacao: situacao(p, r, a, tem) }, ...subs);
    });
    return saida;
  }
});

dash.calc('tc_resumo', {
  title: 'Resumo dos serviços de terceiros',
  description: 'Uma linha para todos os serviços e uma por setor: % realizado e previsto (média pelos pesos; sem peso, média simples), desvio, término e HH. Serviço sem peso fica fora da média quando há outros com peso.',
  inputs: ['tc_itens'],
  fn: (itens) => {
    const gs = itens.filter((r) => r.tipo === 'grupo');
    const conta = (setor, v) => {
      const com = v.filter((x) => x.peso != null && x.previsto != null), sem = v.filter((x) => x.peso == null && x.previsto != null);
      const b = com.length ? com.map((x) => [x, x.peso]) : sem.map((x) => [x, 1]);
      const W = d3.sum(b, (y) => y[1]);
      const p = W ? d3.sum(b, (y) => y[0].previsto * y[1]) / W : null, r = W ? d3.sum(b, (y) => y[0].real * y[1]) / W : null;
      const ini = d3.min(v, (x) => x.inicio) || null;
      const hs = v.map((x) => x.hh).filter((n) => n != null);
      return { setor, servicos: v.length, peso: com.length ? W : null, real: r, previsto: p, desvio: p == null ? null : (r - p) * 100,
        inicio: ini, fim: d3.max(v, (x) => x.fim) || null, hh: hs.length ? d3.sum(hs) : null,
        situacao: p == null ? 'Sem datas' : r >= 0.9995 ? 'Concluído' : v.some((x) => x.tem_real) && r + 0.005 < p ? 'Atrasado' : (ini && ini <= ESF.hoje) || r > 0 ? 'Em andamento' : 'Não iniciado',
        fora: com.length ? sem.map((x) => x.titulo).join(', ') : '', simples: !com.length };
    };
    return [conta('Todos', gs), ...d3.groups(gs, (x) => x.setor).map(([s, v]) => conta(s, v)).sort((a, b) => a.setor.localeCompare(b.setor, 'pt'))];
  }
});

(function () {
  const dm = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '');
  const nhh = (v) => (v == null ? '–' : fNum(v));
  const pct = (v) => (v == null ? '–' : fPct(v));
  const itens = () => { const d = dash.data('tc_itens'); return d.status === 'ok' ? d.data : null; };
  const resumo = () => {
    const d = dash.data('tc_resumo');
    if (d.status !== 'ok') return null;
    return d.data.find((r) => r.setor === TC.setor) || d.data[0] || null;
  };
  const CLS = { 'Concluído': 'tc-s-ok', 'Atrasado': 'tc-s-late', 'Em andamento': 'tc-s-run' };
  const etiqueta = (s) => h('span', { class: 'tc-st ' + (CLS[s] || 'tc-s-none') }, s);
  const PARTES = ['tc-tb', 'tc-setores', 'tc-gcab', 'tc-k-real', 'tc-k-prev', 'tc-k-desv', 'tc-k-fim', 'tc-k-fora'];
  const redesenhar = () => PARTES.forEach((n) => dash.draw(n));
  const guardar = () => { try { localStorage.setItem('esf2627:tc-abertos', JSON.stringify([...TC.abertos])); } catch (e) { /* ok */ } };
  const mostrar = (sel, sim) => document.querySelectorAll(sel).forEach((e) => { e.hidden = !sim; });
  const el = (id) => document.querySelector('#' + id);

  async function gravar(id, dados, novo) {
    const db = await claude.use('db');
    const ref = db.doc('data/terceiros/linhas/' + id);
    if (novo) await ref.set(dados); else await ref.update(dados);
  }

  // ---------- resumo do topo ----------
  const campoResumo = (f, fmt) => (e) => {
    const d = dash.data('tc_resumo');
    if (d.status === 'loading') return;
    e.classList.remove('dash-skeleton');
    const r = resumo();
    e.setAttribute('data-where', 'setor=' + encodeURIComponent(r ? r.setor : 'Todos'));
    e.textContent = r && r[f] != null ? fmt(r[f]) : '—';
  };
  dash.draw('tc-k-real', campoResumo('real', fPct));
  dash.draw('tc-k-prev', campoResumo('previsto', fPct));
  dash.draw('tc-k-desv', campoResumo('desvio', (v) => (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + LOC.format(',.1f')(Math.abs(v)) + ' p.p.'));
  dash.draw('tc-k-fim', campoResumo('fim', fDataL));
  dash.draw('tc-k-fora', (e) => {
    const r = resumo();
    e.textContent = !r ? '—' : r.simples ? 'média simples, sem pesos' : r.fora ? 'fora da média, sem peso: ' + r.fora : 'média pelos pesos';
  });
  dash.draw('tc-hoje', (e) => { e.textContent = dm(ESF.hoje); });

  dash.draw('tc-setores', (e) => {
    const d = dash.data('tc_resumo');
    if (d.status !== 'ok') { e.replaceChildren(); return; }
    if (!d.data.some((r) => r.setor === TC.setor)) TC.setor = 'Todos';
    e.replaceChildren(...d.data.map((r) => h('button', { type: 'button', 'aria-pressed': String(r.setor === TC.setor), onclick: () => { TC.setor = r.setor; redesenhar(); } }, r.setor)));
  });

  // ---------- Gantt ----------
  function faixa(rows) {
    let a = ESF.inicio, b = ESF.fim;
    rows.forEach((r) => { if (r.inicio && r.inicio < a) a = r.inicio; if (r.fim && r.fim > b) b = r.fim; });
    const ini = ESF.soma(a, -((new Date(ESF.t(a)).getUTCDay() + 6) % 7));
    const semanas = Math.ceil((ESF.dias(ini, b) + 1) / 7);
    return { ini, semanas, total: semanas * 7 };
  }
  function barra(F, r, total) {
    const tr = h('div', { class: 'tc-track' + (total ? ' tc-total' : ''), style: '--sem:' + F.semanas });
    if (r.inicio && r.fim) {
      const l = ESF.dias(F.ini, r.inicio) / F.total * 100, w = (ESF.dias(r.inicio, r.fim) + 1) / F.total * 100;
      tr.append(h('div', { class: 'tc-pb', style: `left:${l}%;width:${w}%` }), h('div', { class: 'tc-rb', style: `left:${l}%;width:${w * Math.min(1, r.real || 0)}%` }));
    } else tr.append(h('div', { class: 'tc-tbd' }, 'datas a definir'));
    const x = ESF.dias(F.ini, ESF.hoje) + 0.5;
    if (x >= 0 && x <= F.total) tr.append(h('div', { class: 'tc-hj', style: `left:${x / F.total * 100}%` }));
    return tr;
  }
  dash.draw('tc-gcab', (e) => {
    const F = faixa(itens() || []);
    const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const meses = [];
    for (let i = 0; i < F.total; i++) {
      const m = ESF.soma(F.ini, i).slice(0, 7);
      if (!meses.length || meses[meses.length - 1].m !== m) meses.push({ m, n: 0 });
      meses[meses.length - 1].n++;
    }
    e.replaceChildren(
      h('div', { class: 'tc-meses' }, meses.map((x) => h('div', { style: `width:${x.n / F.total * 100}%` }, x.n >= 4 ? nomes[+x.m.slice(5) - 1] + '/' + x.m.slice(2, 4) : ''))),
      h('div', { class: 'tc-sems', style: '--sem:' + F.semanas }, d3.range(F.semanas).map((i) => h('div', {}, ESF.soma(F.ini, i * 7).slice(8, 10)))));
  });

  // ---------- tabela ----------
  // Lê o que foi digitado: undefined quando não é número.
  function ler(txt, campo) {
    const s = String(txt).trim().replace('%', '').replace(',', '.');
    if (s === '') return null;
    const n = +s;
    if (!isFinite(n) || n < 0) return undefined;
    if (campo === 'real') return Math.min(100, Math.round(n * 10) / 10);
    if (campo === 'pessoas') return Math.min(1000, Math.round(n));
    return Math.min(100000, Math.round(n * 100) / 100);
  }
  const ROT = { real: '% real', horas: 'Duração em horas', pessoas: 'Pessoas' };
  function campo(r, c) {
    const v = c === 'real' ? (r.tem_real ? Math.round(r.real * 1000) / 10 : null) : r[c];
    if (!EDITA.pode) return c === 'real' ? pct(r.real) : v == null ? '–' : fNum(v);
    const inicial = v == null ? '' : String(v).replace('.', ',');
    const inp = h('input', { class: 'tc-in', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: c === 'real' ? '0' : '–', 'data-k': r.id + '|' + c, 'aria-label': ROT[c] + ' do item ' + r.item });
    inp.value = inicial;
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.value = inicial; inp.blur(); } });
    inp.addEventListener('blur', async () => {
      if (TC.redesenhando || inp.value === inicial) return;
      const n = ler(inp.value, c);
      if (n === undefined) { inp.classList.add('erro'); return; }
      if (n === v) { inp.value = inicial; return; }
      let ok = true;
      await new Promise((f) => setTimeout(f)); // deixa o foco ir para o próximo campo antes de redesenhar
      try { await gravar(r.id, { [c]: n }); } catch (e) { ok = false; inp.classList.add('erro'); }
      mostrar('#tc-unsaved', !ok);
    });
    return inp;
  }
  function celulaFase(botao, nome, nota) {
    return h('td', { class: 'tc-fase' }, h('div', { class: 'tc-fase-in' }, botao,
      h('div', { class: 'tc-txt' }, h('span', { class: 'tc-nome' }, nome), nota ? h('span', { class: 'tc-nota' }, nota) : null)));
  }
  function acoes(r) {
    return h('td', { class: 'tc-acoes' },
      EDITA.pode ? h('button', { type: 'button', class: 'tc-mini', 'data-k': r.id + '|editar', 'aria-label': 'Editar o item ' + r.item, onclick: () => abrirForm(r.tipo, r) }, 'Editar') : null,
      r.etapas ? null : h('button', { type: 'button', class: 'tc-mini', 'data-k': r.id + '|fotos', 'aria-label': 'Fotos do item ' + r.item, onclick: () => abrirFotos(r) }, r.fotos ? 'Fotos (' + r.fotos + ')' : 'Fotos'));
  }
  dash.draw('tc-tb', (tb) => {
    const rows = ENT.rowsOf(tb, 'tc_itens', 14);
    if (!rows) return;
    const F = faixa(rows);
    const vis = rows.filter((r) => TC.setor === 'Todos' || r.setor === TC.setor);
    const out = [];
    const t = resumo();
    if (t && vis.length) out.push(h('tr', { class: 'tc-tot' },
      h('td'), celulaFase(null, t.setor === 'Todos' ? 'Todos os serviços' : 'Setor ' + t.setor), h('td'),
      h('td', { class: 'n' }, t.peso == null ? '' : LOC.format('.2%')(t.peso)), h('td', { class: 'n' }, dm(t.inicio)), h('td', { class: 'n' }, dm(t.fim)), h('td'), h('td'),
      h('td', { class: 'n' }, nhh(t.hh)), h('td', { class: 'n' }, pct(t.previsto)), h('td', { class: 'n' }, pct(t.real)), h('td', {}, etiqueta(t.situacao)),
      h('td', { class: 'tc-g' }, barra(F, t, true)), h('td')));
    vis.forEach((r) => {
      const g = r.tipo === 'grupo';
      if (!g && !TC.abertos.has(r.pai)) return;
      const aberto = g && TC.abertos.has(r.id);
      const folha = !r.etapas;
      out.push(h('tr', { class: g ? 'tc-grp' : 'tc-sub', 'data-key': encodeURIComponent(r.id) },
        h('td', { class: g ? 'nw' : 'nw muted' }, r.setor),
        celulaFase(g ? h('button', { type: 'button', class: 'tc-tg', 'data-k': r.id + '|abrir', 'aria-expanded': String(aberto), 'aria-label': (aberto ? 'Fechar' : 'Abrir') + ' o item ' + r.item,
          onclick: () => { if (aberto) TC.abertos.delete(r.id); else TC.abertos.add(r.id); guardar(); dash.draw('tc-tb'); } }, aberto ? '−' : '+') : null,
        r.item + (g ? '. ' : ' ') + r.titulo, r.nota),
        h('td', { class: 'nw' }, g ? r.equipe || '–' : ''),
        h('td', { class: 'n' }, g ? (r.peso == null ? '–' : LOC.format('.2%')(r.peso)) : ''),
        h('td', { class: 'n' }, dm(r.inicio) || '–'), h('td', { class: 'n' }, dm(r.fim) || '–'),
        h('td', { class: 'n' }, folha ? campo(r, 'horas') : ''), h('td', { class: 'n' }, folha ? campo(r, 'pessoas') : ''),
        h('td', { class: 'n' }, nhh(r.hh)), h('td', { class: 'n' }, pct(r.previsto)),
        h('td', { class: 'n' }, folha ? campo(r, 'real') : pct(r.real)),
        h('td', {}, etiqueta(r.situacao)), h('td', { class: 'tc-g' }, barra(F, r)), acoes(r)));
      if (aberto && r.descricao) out.push(h('tr', { class: 'tc-sub' }, h('td'), h('td', { colspan: '13', class: 'tc-desc' }, r.descricao)));
      if (aberto && EDITA.pode && !r.etapas) out.push(linhaNova(r));
      const i = vis.indexOf(r);
      if (!g && EDITA.pode && (i === vis.length - 1 || vis[i + 1].tipo === 'grupo')) out.push(linhaNova(rows.find((x) => x.id === r.pai)));
    });
    if (!vis.length) out.push(h('tr', {}, h('td', { colspan: '14', class: 'muted' }, 'Nenhum serviço cadastrado ainda.')));

    // Uma gravação de outra pessoa redesenha a tabela: o que está sendo digitado continua no campo.
    const at = document.activeElement;
    const k = at && tb.contains(at) && at.dataset ? at.dataset.k : null, txt = k ? at.value : '', orig = k ? at.defaultValue : '';
    TC.redesenhando = true;
    tb.replaceChildren(...out);
    TC.redesenhando = false;
    if (k) {
      const novo = Array.from(tb.querySelectorAll('[data-k]')).find((i) => i.dataset.k === k);
      if (novo) { if (txt !== orig && at.dataset.sujo) novo.value = txt; novo.dataset.sujo = at.dataset.sujo || ''; novo.focus({ preventScroll: true }); }
    }
  });
  document.querySelectorAll('#terceiros').forEach((s) => s.addEventListener('input', (ev) => { if (ev.target.dataset && ev.target.dataset.k) ev.target.dataset.sujo = '1'; }));
  const linhaNova = (g) => h('tr', { class: 'tc-sub' }, h('td'), h('td', { colspan: '13', class: 'tc-desc' },
    h('button', { type: 'button', class: 'tc-mini', onclick: () => abrirForm('sub', null, g) }, '+ Etapa em ' + g.item)));

  // ---------- cadastro de serviço e etapa ----------
  function abrirForm(tipo, r, grupo) {
    TC.form = { tipo, r, grupo, erro: '' };
    const d = dash.data('terceiros');
    const v = r ? (d.status === 'ok' && d.data.find((l) => l.id === r.id)) || {} : {};
    document.querySelectorAll('#tc-form').forEach((f) => {
      f.reset();
      const e = f.elements;
      ['titulo', 'descricao', 'setor', 'equipe', 'inicio', 'fim', 'peso', 'horas', 'pessoas'].forEach((c) => { if (e[c]) e[c].value = v[c] == null ? '' : ['peso', 'horas'].includes(c) ? String(v[c]).replace('.', ',') : v[c]; });
      if (!r && tipo === 'grupo' && TC.setor !== 'Todos' && e.setor) e.setor.value = TC.setor;
    });
    mostrar('#tc-form [data-so-grupo]', tipo === 'grupo');
    mostrar('#tc-form [data-so-folha]', !(r && r.etapas));
    mostrar('#tc-f-apagar', !!r);
    mostrar('#tc-f-confirma', false);
    mostrar('#tc-form-p', true);
    ['tc-f-tit', 'tc-f-msg', 'tc-f-setores'].forEach((n) => dash.draw(n));
    const p = el('tc-form-p'); if (p) p.scrollIntoView({ block: 'center' });
    const t = document.querySelector('#tc-form [name="titulo"]'); if (t) t.focus({ preventScroll: true });
  }
  const fecharForm = () => { TC.form = null; mostrar('#tc-form-p', false); };
  const avisar = (m) => { if (TC.form) TC.form.erro = m; dash.draw('tc-f-msg'); };
  dash.draw('tc-f-tit', (e) => {
    const f = TC.form;
    e.textContent = !f ? '—' : f.r ? 'Editar ' + f.r.item + ' ' + f.r.titulo : f.tipo === 'grupo' ? 'Novo serviço' : 'Nova etapa em ' + f.grupo.item + '. ' + f.grupo.titulo;
  });
  dash.draw('tc-f-msg', (e) => { e.textContent = (TC.form && TC.form.erro) || ''; });
  dash.draw('tc-f-setores', (dl) => {
    const s = Array.from(new Set((itens() || []).map((r) => r.setor).concat(['Fábrica', 'Caldeira']))).sort((a, b) => a.localeCompare(b, 'pt'));
    dl.replaceChildren(...s.map((x) => h('option', { value: x })));
  });
  function proximo(grupo) {
    const l = itens() || [];
    if (!grupo) return String((d3.max(l.filter((r) => r.tipo === 'grupo'), (r) => parseInt(r.item, 10) || 0) || 0) + 1);
    return grupo.item + '.' + ((d3.max(l.filter((r) => r.pai === grupo.id), (r) => parseInt(r.item.split('.')[1], 10) || 0) || 0) + 1);
  }
  async function salvar(ev) {
    ev.preventDefault();
    if (!TC.form) return;
    const e = ev.target.elements, { tipo, r, grupo } = TC.form;
    const val = (c) => (e[c] ? e[c].value.trim() : '');
    const ini = val('inicio') || null, fim = val('fim') || null;
    if (!val('titulo')) return avisar('Dê um nome ao ' + (tipo === 'grupo' ? 'serviço.' : 'item.'));
    if (!ini !== !fim) return avisar('Preencha início e fim, ou deixe os dois em branco.');
    if (ini && fim < ini) return avisar('O fim está antes do início.');
    const dados = { titulo: val('titulo').slice(0, 200), inicio: ini, fim };
    if (tipo === 'grupo') {
      const peso = ler(val('peso'), 'horas');
      if (peso === undefined || peso > 100) return avisar('O peso precisa ser um número de 0 a 100.');
      Object.assign(dados, { descricao: val('descricao').slice(0, 1000), setor: val('setor').slice(0, 40) || 'Sem setor', equipe: val('equipe'), peso });
    }
    if (!(r && r.etapas)) {
      for (const c of ['horas', 'pessoas']) {
        const n = ler(val(c), c);
        if (n === undefined) return avisar(ROT[c] + ' precisa ser um número.');
        dados[c] = n;
      }
    }
    try {
      if (r) await gravar(r.id, dados);
      else {
        const id = (tipo === 'grupo' ? 'g' : 's') + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        await gravar(id, { tipo, pai: grupo ? grupo.id : null, item: proximo(grupo), ordem: grupo ? null : Date.now(), real: null, ...dados }, true);
        TC.abertos.add(grupo ? grupo.id : id); guardar();
      }
      fecharForm();
    } catch (err) { avisar('Não foi salvo. Entre com uma conta liberada.'); }
  }
  async function apagar() {
    if (!TC.form || !TC.form.r) return;
    const r = TC.form.r;
    try {
      const db = await claude.use('db');
      for (const f of (itens() || []).filter((x) => x.pai === r.id)) await db.doc('data/terceiros/linhas/' + f.id).delete();
      await db.doc('data/terceiros/linhas/' + r.id).delete();
      fecharForm();
    } catch (err) { avisar('Não foi apagado. Só o administrador do site apaga.'); }
  }

  // ---------- fotos da semana ----------
  const linhaFoto = () => (TC.foto && (itens() || []).find((r) => r.id === TC.foto.id)) || null;
  const PF = ['tc-ft-tit', 'tc-ft-msg', 'tc-ft-lista', 'tc-ft-ver', 'tc-ft-sem'];
  function abrirFotos(r) {
    TC.foto = { id: r.id, ver: null, msg: '', semana: null, apagar: false };
    mostrar('#tc-fotos-p', true);
    if (window.PONTE) window.PONTE.abrirFotos(r.id);
    PF.forEach((n) => dash.draw(n));
    const p = el('tc-fotos-p'); if (p) p.scrollIntoView({ block: 'center' });
  }
  const aviso = (m) => { if (TC.foto) TC.foto.msg = m; dash.draw('tc-ft-msg'); };
  const seg = (s) => ESF.soma(s, -((new Date(ESF.t(s)).getUTCDay() + 6) % 7));
  const imagem = (x) => (/^data:image\/(jpeg|png|webp);base64,/.test(String(x.img || '')) ? x.img : /^[0-9a-f]{32}$/.test(String(x.asset || '')) ? '/_blob/' + x.asset : null);
  dash.draw('tc-ft-tit', (e) => { const r = linhaFoto(); e.textContent = r ? r.item + ' ' + r.titulo : '—'; });
  dash.draw('tc-ft-msg', (e) => { e.textContent = (TC.foto && TC.foto.msg) || ''; });
  dash.draw('tc-ft-sem', (sel) => {
    const sems = d3.range(0, Math.ceil(ESF.dias(ESF.inicio, ESF.fim) / 7) + 1).map((i) => ESF.soma(ESF.inicio, i * 7)).filter((s) => s <= ESF.hoje || s === ESF.inicio);
    const atual = seg(ESF.hoje);
    if (!sems.includes(atual)) sems.push(atual);
    sel.replaceChildren(...sems.sort().reverse().map((s) => h('option', { value: s }, 'Semana de ' + dm(s))));
    sel.value = (TC.foto && TC.foto.semana) || atual;
    sel.onchange = () => { if (TC.foto) TC.foto.semana = sel.value; };
  });
  dash.draw('tc-ft-lista', (e) => {
    const d = dash.data('terceiros_fotos');
    if (!TC.foto || d.status !== 'ok') { e.replaceChildren(); return; }
    const fs = d.data.filter((x) => x.linha === TC.foto.id);
    if (!fs.length) { e.replaceChildren(h('p', { class: 'muted' }, 'Nenhuma foto registrada ainda.')); return; }
    e.replaceChildren(...d3.groups(fs, (x) => x.semana).sort((a, b) => String(b[0]).localeCompare(a[0])).map(([s, v]) => h('div', { class: 'tc-sem' },
      h('div', { class: 'sub' }, 'Semana de ' + dm(s) + ' · ' + v.length + (v.length > 1 ? ' fotos' : ' foto')),
      h('div', { class: 'tc-thumbs' }, v.map((x) => h('button', { type: 'button', class: 'tc-thumb', onclick: () => { TC.foto.ver = x.id; TC.foto.apagar = false; dash.draw('tc-ft-ver'); } },
        h('img', { src: imagem(x), alt: x.legenda || 'Foto da semana de ' + dm(s), loading: 'lazy' }), h('span', {}, x.legenda || '')))))));
  });
  dash.draw('tc-ft-ver', (e) => {
    const d = dash.data('terceiros_fotos');
    const x = TC.foto && d.status === 'ok' ? d.data.find((f) => f.id === TC.foto.ver) : null;
    if (!x) { e.replaceChildren(); return; }
    const botao = (txt, fn, cls) => h('button', { type: 'button', class: 'tc-mini ' + (cls || ''), onclick: fn }, txt);
    e.replaceChildren(h('img', { class: 'tc-grande', src: imagem(x), alt: x.legenda || 'Foto de evidência' }),
      h('p', { class: 'sub' }, 'Semana de ' + dm(x.semana) + (x.legenda ? ' · ' + x.legenda : '')),
      h('div', { class: 'filters' }, botao('Fechar a foto', () => { TC.foto.ver = null; dash.draw('tc-ft-ver'); }),
        !EDITA.pode ? null : TC.foto.apagar
          ? [h('span', { class: 'muted' }, 'Apagar de vez esta foto?'), botao('Sim, apagar', () => apagarFoto(x), 'perigo'), botao('Não', () => { TC.foto.apagar = false; dash.draw('tc-ft-ver'); })]
          : botao('Apagar a foto', () => { TC.foto.apagar = true; dash.draw('tc-ft-ver'); }, 'perigo')));
  });
  async function apagarFoto(x) {
    try {
      const db = await claude.use('db');
      await db.doc('data/terceiros/fotos/' + x.id).delete();
      try { await EDITA.assets.delete(x.asset); } catch (e) { /* a imagem fica sem uso */ }
      TC.foto.ver = null; aviso('Foto apagada.');
    } catch (e) { aviso('A foto não foi apagada.'); }
  }
  // Reduz a foto antes de guardar: até 1600 px no lado maior, em JPEG.
  async function reduzir(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('imagem')); i.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('imagem'))), 'image/jpeg', 0.75));
    } finally { URL.revokeObjectURL(url); }
  }
  async function enviarFoto(arq) {
    const file = arq.files && arq.files[0];
    const r = linhaFoto();
    if (!file || !r || !EDITA.assets) return;
    const leg = document.querySelector('#tc-ft-leg');
    aviso('Reduzindo e enviando a foto…');
    let b;
    try { b = await reduzir(file); } catch (e) { arq.value = ''; aviso('Este arquivo não abre como imagem.'); return; }
    try {
      const a = await EDITA.assets.upload(b);
      const semana = TC.foto.semana || seg(ESF.hoje);
      const db = await claude.use('db');
      await db.collection('data/terceiros/fotos').add({ linha: r.id, semana, legenda: leg ? leg.value.trim().slice(0, 200) : '', asset: a.id, em: new Date().toISOString() });
      if (leg) leg.value = '';
      aviso('Foto registrada na semana de ' + dm(semana) + '.');
    } catch (e) { aviso('A foto não foi salva. Entre com uma conta liberada.'); }
    arq.value = '';
  }

  // ---------- ligações ----------
  const clicar = (sel, fn) => document.querySelectorAll(sel).forEach((b) => b.addEventListener('click', fn));
  clicar('#tc-novo', () => abrirForm('grupo', null, null));
  clicar('#tc-abrir', () => { (itens() || []).filter((r) => r.tipo === 'grupo').forEach((r) => TC.abertos.add(r.id)); guardar(); dash.draw('tc-tb'); });
  clicar('#tc-fechar', () => { TC.abertos.clear(); guardar(); dash.draw('tc-tb'); });
  clicar('#tc-f-cancelar', fecharForm);
  clicar('#tc-f-apagar', () => mostrar('#tc-f-confirma', true));
  clicar('#tc-f-nao', () => mostrar('#tc-f-confirma', false));
  clicar('#tc-f-sim', apagar);
  clicar('#tc-ft-fechar', () => { TC.foto = null; mostrar('#tc-fotos-p', false); });
  document.querySelectorAll('#tc-form').forEach((f) => f.addEventListener('submit', salvar));
  // Dois botões: no Android, sem "capture" o celular abre só a galeria.
  document.querySelectorAll('#tc-ft-cam, #tc-ft-arq').forEach((a) => a.addEventListener('change', () => enviarFoto(a)));
})();
})();
