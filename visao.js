/* publicado do painel */
(function () {
// Visão geral: um resumo de cada frente, as datas marco e a data de cada base.

dash.calc('v_custo', {
  title: 'Custo lançado na entressafra',
  description: 'Soma dos lançamentos de custo da indústria a partir do início da entressafra usado na aba Custos, e a data do último lançamento do arquivo.',
  inputs: ['custos'],
  fn: (custos) => {
    const L = custos.filter((r) => String(r.data) >= window.INICIO_ESF);
    return [{ total: L.length ? d3.sum(L, (r) => +r.valor) : null, lancamentos: L.length, ultima: d3.max(custos, (r) => String(r.data)) || null }];
  }
});

dash.calc('v_materiais', {
  title: 'Materiais que já chegaram',
  description: 'Linhas do orçamento que o follow-up dá como entregues ou prontas para retirada, sobre todas as linhas compradas.',
  inputs: ['o_kpi'],
  fn: (k) => [{ pct: k[0] && k[0].linhas ? k[0].chegou / k[0].linhas : null }]
});

(function () {
  const total = ESF.dias(ESF.inicio, ESF.fim) + 1;
  const dia = Math.min(total, Math.max(0, ESF.dias(ESF.inicio, ESF.hoje) + 1));
  const { val } = window.ENT;
  const quando = (n) => window.CM.quando(n);

  dash.draw('v-faltam', (el) => { el.textContent = String(ESF.hoje < ESF.inicio ? total : Math.max(0, ESF.dias(ESF.hoje, ESF.fim))); });
  dash.draw('v-dia', (el) => { el.textContent = String(dia); });
  dash.draw('v-total', (el) => { el.textContent = String(total); });
  dash.draw('v-corrido', (el) => { el.textContent = fPct(dia / total); });
  dash.draw('v-bar-prazo', (el) => { el.style.width = Math.round(dia / total * 100) + '%'; });

  const largura = (src, f, linha) => (el) => {
    const d = dash.data(src);
    const r = d.status === 'ok' && d.data ? (linha ? d.data.find(linha) : d.data[0]) : null;
    el.style.width = Math.round(Math.min(1, (r && r[f]) || 0) * 100) + '%';
  };
  const hm = (v) => window.PLAN.hm(v * 60);
  dash.draw('v-mat', val('v_materiais', 'pct', fPct));
  dash.draw('v-bar-mat', largura('v_materiais', 'pct'));
  dash.draw('v-mat-c', val('o_kpi', 'chegou', fInt));
  dash.draw('v-mat-l', val('o_kpi', 'linhas', fInt));
  dash.draw('v-mat-p', val('m_kpi', 'pendentes', fInt));
  dash.draw('v-orc', val('o_kpi', 'valor', fBRL));
  dash.draw('v-int', val('p_kpi', 'saldo', hm));
  dash.draw('v-int-s', val('p_kpi', 'h_servico', hm));
  dash.draw('v-int-f', val('p_kpi', 'falta', fInt));
  dash.draw('v-int-e', val('p_kpi', 'equipes_prop', fInt));
  dash.draw('v-custo', val('v_custo', 'total', fBRL));
  dash.draw('v-custo-u', val('v_custo', 'ultima', fDataL));
  dash.draw('v-cm', val('cm_kpi', 'concluidas', fInt));
  dash.draw('v-cm-t', val('cm_kpi', 'total', fInt));
  dash.draw('v-cm-a', val('cm_kpi', 'atrasadas', fInt));
  dash.draw('v-cm-p', val('cm_kpi', 'prox_titulo', (v) => v));
  dash.draw('v-cm-d', val('cm_kpi', 'prox_data', fDataL));
  dash.draw('v-bar-cm', largura('cm_kpi', 'pct'));
  dash.draw('v-risco', val('cm_kpi', 'risco_7d', fInt));
  dash.draw('v-risco-t', val('cm_kpi', 'risco_total', fInt));
  const todos = (r) => r.setor === 'Todos';
  const terc = (f, fmt) => (el) => {
    const d = dash.data('tc_resumo');
    if (d.status === 'loading') return;
    el.classList.remove('dash-skeleton');
    const r = d.status === 'ok' ? d.data.find(todos) : null;
    el.textContent = r && r[f] != null ? fmt(r[f]) : '—';
  };
  dash.draw('v-tc', terc('real', fPct));
  dash.draw('v-tc-p', terc('previsto', fPct));
  dash.draw('v-tc-n', terc('servicos', fInt));
  dash.draw('v-bar-tc', largura('tc_resumo', 'real', todos));

  // Bases: a data vem do próprio arquivo quando ele a traz.
  dash.draw('v-b-mat', (el) => { const d = dash.data('materiais'); el.textContent = d.status === 'ok' && d.data[0] ? fDataL(d.data[0].rel_atual) : '—'; });
  dash.draw('v-b-custo', val('v_custo', 'ultima', fDataL));
  dash.draw('v-b-idade', (el) => {
    let s = el.getAttribute('data-dia');
    if (s === 'materiais') { const d = dash.data('materiais'); s = d.status === 'ok' && d.data[0] ? d.data[0].rel_atual : null; }
    if (s === 'custos') { const d = dash.data('v_custo'); s = d.status === 'ok' && d.data[0] ? d.data[0].ultima : null; }
    el.textContent = s ? quando(ESF.dias(ESF.hoje, s)) : '—';
  });

  // Linha do tempo dos marcos.
  dash.draw('v-marcos-ch', (el) => {
    const d = dash.data('marcos');
    if (!ENT.estado(el, d, 'Sem marcos carregados.')) return;
    const rows = d.data;
    const W = Math.max(320, el.clientWidth || 900);
    const ini = Math.min(ESF.t(ESF.inicio), d3.min(rows, (r) => ESF.t(r.inicio))) - 3 * 86400000;
    const fim = Math.max(ESF.t(ESF.fim), d3.max(rows, (r) => ESF.t(r.inicio))) + 3 * 86400000;
    const x = d3.scaleUtc().domain([ini, fim]).range([12, W - 12]);
    const faixas = [];
    const max = W < 640 ? 24 : 34;
    const lab = rows.map((r) => {
      const cheio = CM.fDM(r.inicio) + ' ' + r.titulo;
      const txt = cheio.length > max ? cheio.slice(0, max - 1) + '…' : cheio;
      const w = txt.length * 6.8 + 10;
      let x0 = x(ESF.t(r.inicio)) - 4; if (x0 + w > W) x0 = W - w;
      let k = faixas.findIndex((f) => f <= x0);
      if (k < 0) { faixas.push(0); k = faixas.length - 1; }
      faixas[k] = x0 + w;
      return { r, k, x0, txt };
    });
    const FH = 18, eixo = 26 + faixas.length * FH, H = eixo + 28;
    const svg = d3.create('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Linha do tempo dos marcos da entressafra');
    const faixa = (a, b, op) => svg.append('rect').attr('x', x(a)).attr('width', Math.max(0, x(b) - x(a))).attr('y', eixo - 5).attr('height', 10).attr('rx', 5).style('fill', 'var(--c-prazo)').attr('fill-opacity', op);
    faixa(ESF.t(ESF.inicio), ESF.t(ESF.fim) + 86400000, 0.18);
    const th = ESF.t(ESF.hoje);
    if (th > ESF.t(ESF.inicio)) faixa(ESF.t(ESF.inicio), Math.min(th, ESF.t(ESF.fim) + 86400000), 0.6);
    const semanas = d3.utcMonday.every(W < 640 ? 2 : 1).range(new Date(ini), new Date(fim));
    svg.append('g').selectAll('text').data(semanas).join('text').attr('x', (s) => x(s)).attr('y', eixo + 22).attr('text-anchor', 'middle')
      .text((s) => CM.fDM(s.toISOString()));
    const g = svg.append('g').selectAll('g').data(lab).join('g');
    g.append('line').attr('x1', (l) => x(ESF.t(l.r.inicio))).attr('x2', (l) => x(ESF.t(l.r.inicio)))
      .attr('y1', (l) => 14 + l.k * FH).attr('y2', eixo - 6).style('stroke', 'var(--cds-chart-grid)');
    g.append('text').attr('x', (l) => l.x0).attr('y', (l) => 12 + l.k * FH).attr('class', (l) => (l.r.situacao === 'Concluída' ? null : 'strong')).text((l) => l.txt);
    g.append('path').attr('d', (l) => { const cx = x(ESF.t(l.r.inicio)); return `M${cx},${eixo - 7}L${cx + 7},${eixo}L${cx},${eixo + 7}L${cx - 7},${eixo}Z`; })
      .style('fill', (l) => CM.COR[l.r.situacao]).style('stroke', 'var(--color-panel)').attr('stroke-width', 1.5);
    if (th >= ini && th <= fim) svg.append('line').attr('x1', x(th)).attr('x2', x(th)).attr('y1', eixo - 12).attr('y2', eixo + 10).style('stroke', 'var(--color-fg)').attr('stroke-dasharray', '3,3');
    el.replaceChildren(svg.node());
    const tip = ENT.tip(el);
    g.on('mousemove', (ev, l) => tip.show(ev, [l.r.titulo, fDataL(l.r.inicio), l.r.situacao])).on('mouseleave', () => tip.hide());
  });

  dash.draw('v-marcos-tb', (tb) => {
    const rows = ENT.rowsOf(tb, 'marcos', 4);
    if (!rows) return;
    const trs = rows.map((r) => h('tr', { 'data-key': encodeURIComponent(r.id) },
      h('td', { class: 'nw' }, CM.fDM(r.inicio) + ' ' + ESF.semana(r.inicio)), h('td', {}, r.titulo), h('td', { class: 'muted' }, r.area),
      h('td', { class: 'nw' }, h('span', { class: 'sit' }, h('i', { class: 'sw', style: 'background:' + CM.COR[r.situacao] }),
        r.situacao === 'Concluída' ? 'Cumprido' : r.situacao === 'Atrasada' ? 'Atrasado' : quando(r.faltam)))));
    if (!trs.length) trs.push(h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'Nenhum marco.')));
    tb.replaceChildren(...trs);
  });

  document.querySelectorAll('.ent [data-ir]').forEach((b) => b.addEventListener('click', () => window.abrirAba(b.getAttribute('data-ir'))));
})();
})();
