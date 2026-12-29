/* publicado do painel */
(function () {
window.INICIO_ESF = '2026-12-12';

dash.calc('k_kpi', {
  title: 'Custos no período',
  description: 'Total lançado no período escolhido, sem depreciação, de manutenção e de materiais de estoque, e a data do último lançamento do arquivo.',
  inputs: ['custos', 'custos_materiais'],
  fn: (custos, custos_materiais) => {
    const p = dash.params().periodo || 'esf';
    const desde = p === 'tudo' ? '' : p === 'dez' ? '2026-12-01' : window.INICIO_ESF;
    const L = custos.filter((r) => String(r.data) >= desde);
    const M = custos_materiais.filter((r) => String(r.data) >= desde);
    return [{
      periodo: p,
      desde: desde || (custos.length ? d3.min(custos, (r) => String(r.data)) : ''),
      total: d3.sum(L, (r) => +r.valor),
      lancamentos: L.length,
      sem_depreciacao: d3.sum(L.filter((r) => r.classificacao !== 'Depreciação'), (r) => +r.valor),
      manutencao: d3.sum(L.filter((r) => r.classificacao === 'Manutenção'), (r) => +r.valor),
      materiais: d3.sum(M, (r) => +r.valor),
      ultima_data: custos.length ? d3.max(custos, (r) => String(r.data)) : null
    }];
  }
});

dash.calc('k_semana', {
  title: 'Custo por semana',
  description: 'Total lançado em cada semana (segunda a domingo), separado entre antes e depois do início da entressafra.',
  inputs: ['custos'],
  fn: (custos) => d3.rollups(custos, (v) => ({
    safra: d3.sum(v.filter((r) => String(r.data) < window.INICIO_ESF), (r) => +r.valor),
    entressafra: d3.sum(v.filter((r) => String(r.data) >= window.INICIO_ESF), (r) => +r.valor),
    total: d3.sum(v, (r) => +r.valor)
  }), (r) => r.semana).map(([semana, o]) => ({ semana, ...o })).sort((a, b) => a.semana.localeCompare(b.semana))
});

dash.calc('k_class', {
  title: 'Custos por classificação',
  description: 'Valor de cada classificação no período escolhido e sua parte do total.',
  inputs: ['custos'],
  fn: (custos) => {
    const p = dash.params().periodo || 'esf';
    const desde = p === 'tudo' ? '' : p === 'dez' ? '2026-12-01' : window.INICIO_ESF;
    const L = custos.filter((r) => String(r.data) >= desde);
    const tot = d3.sum(L, (r) => +r.valor);
    return d3.rollups(L, (v) => ({ grupo: v[0].grupo, valor: d3.sum(v, (r) => +r.valor) }), (r) => r.classificacao)
      .map(([classificacao, o]) => ({ classificacao, ...o, pct: tot ? o.valor / tot : null })).sort((a, b) => b.valor - a.valor);
  }
});

dash.calc('k_cc', {
  title: 'Custos por centro de custo',
  description: 'Valor de cada centro de custo no período escolhido e sua parte do total.',
  inputs: ['custos'],
  fn: (custos) => {
    const p = dash.params().periodo || 'esf';
    const desde = p === 'tudo' ? '' : p === 'dez' ? '2026-12-01' : window.INICIO_ESF;
    const L = custos.filter((r) => String(r.data) >= desde);
    const tot = d3.sum(L, (r) => +r.valor);
    return d3.rollups(L, (v) => d3.sum(v, (r) => +r.valor), (r) => r.cc)
      .map(([cc, valor]) => ({ cc, valor, pct: tot ? valor / tot : null })).sort((a, b) => b.valor - a.valor);
  }
});

dash.calc('k_conta', {
  title: 'Custos por conta',
  description: 'Valor de cada conta contábil no período escolhido.',
  inputs: ['custos'],
  fn: (custos) => {
    const p = dash.params().periodo || 'esf';
    const desde = p === 'tudo' ? '' : p === 'dez' ? '2026-12-01' : window.INICIO_ESF;
    const L = custos.filter((r) => String(r.data) >= desde);
    return d3.rollups(L, (v) => ({ classificacao: v[0].classificacao, valor: d3.sum(v, (r) => +r.valor) }), (r) => r.conta)
      .map(([conta, o]) => ({ conta, ...o })).sort((a, b) => b.valor - a.valor);
  }
});

dash.calc('k_itens', {
  title: 'Maiores itens de material',
  description: 'Os 50 itens de estoque de maior valor no período escolhido, com a quantidade e o centro de custo que mais consumiu.',
  inputs: ['custos_materiais'],
  fn: (custos_materiais) => {
    const p = dash.params().periodo || 'esf';
    const desde = p === 'tudo' ? '' : p === 'dez' ? '2026-12-01' : window.INICIO_ESF;
    const M = custos_materiais.filter((r) => String(r.data) >= desde);
    return d3.rollups(M, (v) => {
      const porCC = d3.rollups(v, (w) => d3.sum(w, (r) => +r.valor), (r) => r.cc).sort((a, b) => b[1] - a[1]);
      return { quantidade: d3.sum(v, (r) => +r.quantidade || 0), valor: d3.sum(v, (r) => +r.valor), cc: porCC.length ? porCC[0][0] : '' };
    }, (r) => r.item).map(([item, o]) => ({ item, ...o })).sort((a, b) => b.valor - a.valor).slice(0, 50);
  }
});

(function () {
  const { rowsOf, render, val } = window.ENT;
  const SERIE = { safra: 'var(--cds-chart-muted)', entressafra: dash.colors[0] };
  document.querySelectorAll('#custos .sw[data-serie]').forEach((s) => { s.style.background = SERIE[s.getAttribute('data-serie')]; });

  document.querySelectorAll('#k-periodo').forEach((sel) => {
    sel.value = dash.params().periodo || 'esf';
    sel.addEventListener('change', () => dash.setParams({ periodo: sel.value }));
  });

  dash.draw('k-inicio', (el) => { el.textContent = fDataL(window.INICIO_ESF); });

  [['k-t-total', 'total', fBRL], ['k-t-ult', 'ultima_data', fDataL], ['k-k-total', 'total', fBRL], ['k-k-n', 'lancamentos', fInt],
   ['k-k-semdep', 'sem_depreciacao', fBRL], ['k-k-manut', 'manutencao', fBRL], ['k-k-mat', 'materiais', fBRL]].forEach(([n, f, fmt]) => dash.draw(n, val('k_kpi', f, fmt)));

  dash.draw('k-aviso', (el) => {
    const k = dash.data('k_kpi');
    const r = k.status === 'ok' && Array.isArray(k.data) ? k.data[0] : null;
    el.textContent = r && r.periodo === 'esf' && r.lancamentos === 0
      ? 'Ainda não há lançamentos da entressafra no arquivo, que vai até ' + fDataL(r.ultima_data) + '. Os números aparecem com o primeiro arquivo que trouxer lançamentos a partir de ' + fDataL(window.INICIO_ESF) + '. Escolha outro período acima para ver o fim da safra.'
      : '';
  });

  dash.draw('k-class-rows', (tb) => {
    const cols = [{ k: 'classificacao' }, { k: 'grupo', nw: 1 }, { k: 'valor', n: 1, f: fBRL }, { k: 'pct', n: 1, f: fPct }];
    const rows = rowsOf(tb, 'k_class', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.classificacao, 'Nenhum lançamento no período.');
  });
  dash.draw('k-cc-rows', (tb) => {
    const cols = [{ k: 'cc' }, { k: 'valor', n: 1, f: fBRL }, { k: 'pct', n: 1, f: fPct }];
    const rows = rowsOf(tb, 'k_cc', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.cc, 'Nenhum lançamento no período.');
  });
  dash.draw('k-conta-rows', (tb) => {
    const cols = [{ k: 'conta' }, { k: 'classificacao', nw: 1 }, { k: 'valor', n: 1, f: fBRL }];
    const rows = rowsOf(tb, 'k_conta', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.conta, 'Nenhum lançamento no período.');
  });
  dash.draw('k-itens-rows', (tb) => {
    const cols = [{ k: 'item' }, { k: 'cc' }, { k: 'quantidade', n: 1, f: fNum }, { k: 'valor', n: 1, f: fBRL }];
    const rows = rowsOf(tb, 'k_itens', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.item, 'Nenhum material no período.');
  });

  const fK = (v) => v >= 1e6 ? LOC.format(',.2f')(v / 1e6) + ' mi' : v >= 1e3 ? LOC.format(',.0f')(v / 1e3) + ' mil' : LOC.format(',.0f')(v);
  dash.draw('k-ch-sem', (el) => {
    const d = dash.data('k_semana');
    if (!ENT.estado(el, d, 'Nenhum lançamento no arquivo.')) return;
    const rows = d.data;
    const W = el.clientWidth || 400, H = 260, T = 22, B = 28, Lm = 4, Rm = 4;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Custo lançado por semana, separado entre safra e entressafra');
    const x = d3.scaleBand().domain(rows.map((r) => r.semana)).range([Lm, W - Rm]).padding(0.25);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.total) || 1]).range([H - B, T]);
    const tip = ENT.tip(el);
    svg.append('line').attr('x1', Lm).attr('x2', W - Rm).attr('y1', H - B).attr('y2', H - B).style('stroke', 'var(--cds-chart-axis)');
    const mostrarValor = x.bandwidth() >= 34;
    const g = svg.selectAll('g.col').data(rows).join('g').attr('class', 'col');
    g.each(function (r) {
      const s = d3.select(this);
      s.append('rect').attr('x', x(r.semana)).attr('width', x.bandwidth()).attr('y', y(r.safra)).attr('height', y(0) - y(r.safra)).style('fill', SERIE.safra);
      s.append('rect').attr('x', x(r.semana)).attr('width', x.bandwidth()).attr('y', y(r.total)).attr('height', y(r.safra) - y(r.total)).style('fill', SERIE.entressafra);
      if (mostrarValor) s.append('text').attr('class', 'strong').attr('x', x(r.semana) + x.bandwidth() / 2).attr('y', y(r.total) - 6).attr('text-anchor', 'middle').text(fK(r.total));
      s.append('text').attr('x', x(r.semana) + x.bandwidth() / 2).attr('y', H - B + 16).attr('text-anchor', 'middle').text(fData(r.semana).slice(0, 5));
      s.append('rect').attr('x', x(r.semana) - x.step() * x.paddingInner() / 2).attr('width', x.step()).attr('y', 0).attr('height', H).style('fill', 'transparent')
        .on('mousemove', (ev) => tip.show(ev, ['Semana de ' + fDataL(r.semana), 'Total: ' + fBRL(r.total), ...(r.entressafra ? ['Entressafra: ' + fBRL(r.entressafra)] : []), ...(r.entressafra && r.safra ? ['Safra: ' + fBRL(r.safra)] : [])]))
        .on('mouseleave', () => tip.hide());
    });
  });
})();
})();
