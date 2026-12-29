/* publicado do painel */
(function () {
window.MAT = window.MAT || { grupo: '', sol: '' };
window.PEND = ['Sem saldo / ressuprimento', 'RC / aprovação', 'Pedido emitido', 'Pronto p/ retirada'];
window.ORDEM = ['Entregue', 'Pronto p/ retirada', 'Pedido emitido', 'RC / aprovação', 'Sem saldo / ressuprimento', 'Cancelado'];
window.COR = {
  'Sem saldo / ressuprimento': 'var(--cds-chart-status-critical)',
  'RC / aprovação': dash.colors[1],
  'Pedido emitido': dash.colors[0],
  'Pronto p/ retirada': dash.colors[2],
  'Entregue': 'var(--color-ok)',
  'Cancelado': 'var(--cds-chart-muted)'
};
window.SERIES = [['sem_saldo', 'Sem saldo / ressuprimento', 'Sem saldo'], ['rc', 'RC / aprovação', 'RC / aprovação'], ['pedido', 'Pedido emitido', 'Pedido emitido'], ['pronto', 'Pronto p/ retirada', 'Pronto p/ retirada']];

document.querySelectorAll('#materiais .sw[data-grp]').forEach((s) => { s.style.background = COR[s.getAttribute('data-grp')] || 'var(--cds-chart-muted)'; });

dash.calc('m_kpi', {
  title: 'Totais do follow-up de materiais',
  description: 'Linhas entregues e pendentes no relatório atual e no anterior, e o que mudou entre os dois.',
  inputs: ['materiais'],
  fn: (materiais) => {
    const pend = ['Sem saldo / ressuprimento', 'RC / aprovação', 'Pedido emitido', 'Pronto p/ retirada'];
    const ent = materiais.filter((r) => r.grupo === 'Entregue').length;
    const naoCanc = materiais.filter((r) => r.grupo !== 'Cancelado').length;
    const p = materiais.filter((r) => pend.includes(r.grupo));
    return [{
      linhas: materiais.length,
      entregues: ent,
      entregues_ant: materiais.filter((r) => r.grupo_ant === 'Entregue').length,
      pct_entregue: naoCanc ? ent / naoCanc : 0,
      pendentes: p.length,
      pendentes_ant: materiais.filter((r) => pend.includes(r.grupo_ant)).length,
      valor_pendente: d3.sum(p, (r) => +r.valor_est),
      max_dias: p.length ? d3.max(p, (r) => +r.dias) : 0,
      mudaram: materiais.filter((r) => r.mudanca === 'mudou').length,
      novos: materiais.filter((r) => r.mudanca === 'novo').length,
      viraram_entregue: materiais.filter((r) => r.mudanca === 'mudou' && r.grupo === 'Entregue').length
    }];
  }
});

dash.calc('m_grupo', {
  title: 'Materiais por situação',
  description: 'Linhas em cada grupo de situação no relatório anterior e no atual, e o valor estimado no atual.',
  inputs: ['materiais'],
  fn: (materiais) => {
    const ordem = ['Entregue', 'Pronto p/ retirada', 'Pedido emitido', 'RC / aprovação', 'Sem saldo / ressuprimento', 'Cancelado'];
    return ordem.map((g) => {
      const now = materiais.filter((r) => r.grupo === g);
      const before = materiais.filter((r) => r.grupo_ant === g).length;
      return { grupo: g, linhas_ant: before, linhas: now.length, variacao: now.length - before, valor: d3.sum(now, (r) => +r.valor_est) };
    });
  }
});

dash.calc('m_solic', {
  title: 'Pendências de materiais por solicitante',
  description: 'Linhas pendentes de cada solicitante, separadas por situação, com o valor estimado.',
  inputs: ['materiais'],
  fn: (materiais) => {
    const keys = { 'Sem saldo / ressuprimento': 'sem_saldo', 'RC / aprovação': 'rc', 'Pedido emitido': 'pedido', 'Pronto p/ retirada': 'pronto' };
    const m = new Map();
    for (const r of materiais) {
      const k = keys[r.grupo];
      if (!k) continue;
      if (!m.has(r.solicitante)) m.set(r.solicitante, { solicitante: r.solicitante, sem_saldo: 0, rc: 0, pedido: 0, pronto: 0, total: 0, valor: 0 });
      const o = m.get(r.solicitante);
      o[k] += 1; o.total += 1; o.valor += +r.valor_est || 0;
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }
});

dash.calc('m_idade', {
  title: 'Idade das pendências de materiais',
  description: 'Linhas pendentes por faixa de dias desde a solicitação até a data do relatório, separadas por situação.',
  inputs: ['materiais'],
  fn: (materiais) => {
    const faixas = [['até 15 dias', 0, 15], ['16 a 30 dias', 16, 30], ['31 a 60 dias', 31, 60], ['mais de 60 dias', 61, 1e9]];
    const keys = { 'Sem saldo / ressuprimento': 'sem_saldo', 'RC / aprovação': 'rc', 'Pedido emitido': 'pedido', 'Pronto p/ retirada': 'pronto' };
    return faixas.map(([faixa, a, b]) => {
      const o = { faixa, sem_saldo: 0, rc: 0, pedido: 0, pronto: 0, total: 0, valor: 0 };
      for (const r of materiais) {
        const k = keys[r.grupo];
        if (!k || +r.dias < a || +r.dias > b) continue;
        o[k] += 1; o.total += 1; o.valor += +r.valor_est || 0;
      }
      return o;
    });
  }
});

dash.calc('m_cc', {
  title: 'Pendências de materiais por centro de custo',
  description: 'Linhas pendentes e valor estimado pendente por centro de custo.',
  inputs: ['materiais'],
  fn: (materiais) => {
    const pend = ['Sem saldo / ressuprimento', 'RC / aprovação', 'Pedido emitido', 'Pronto p/ retirada'];
    const p = materiais.filter((r) => pend.includes(r.grupo));
    return d3.rollups(p, (v) => ({ pendentes: v.length, valor: d3.sum(v, (r) => +r.valor_est) }), (r) => r.cc)
      .map(([cc, o]) => ({ cc, ...o }))
      .sort((a, b) => b.valor - a.valor);
  }
});

(function () {
  const { rowsOf, render, val } = window.ENT;
  const corGrupo = (r) => COR[r.grupo] || 'var(--cds-chart-muted)';
  ['m-rel', 'm-relant'].forEach((n, i) => dash.draw(n, (el) => {
    const d = dash.data('materiais');
    if (d.status === 'loading') return;
    const r = d.status === 'ok' && d.data[0] ? d.data[0] : null;
    el.textContent = r ? fDataL(i ? r.rel_anterior : r.rel_atual) : '—';
  }));
  [['m-t-pend', 'pendentes', fInt], ['m-t-valor', 'valor_pendente', fBRL], ['m-t-mud', 'mudaram', fInt], ['m-t-atend', 'viraram_entregue', fInt], ['m-t-max', 'max_dias', fInt],
   ['m-k-ent', 'entregues', fInt], ['m-k-pct', 'pct_entregue', fPct], ['m-k-ent0', 'entregues_ant', fInt], ['m-k-pend', 'pendentes', fInt], ['m-k-pend0', 'pendentes_ant', fInt],
   ['m-k-valor', 'valor_pendente', fBRL], ['m-k-mud', 'mudaram', fInt], ['m-k-novos', 'novos', fInt]].forEach(([n, f, fmt]) => dash.draw(n, val('m_kpi', f, fmt)));

  dash.draw('m-grupos', (tb) => {
    const cols = [{ k: 'grupo', sw: corGrupo }, { k: 'linhas_ant', n: 1, f: fInt }, { k: 'linhas', n: 1, f: fInt },
      { k: 'variacao', n: 1, f: (v) => (v > 0 ? '+' : '') + fInt(v) }, { k: 'valor', n: 1, f: fBRL }];
    const rows = rowsOf(tb, 'm_grupo', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.grupo);
  });

  dash.draw('m-cc-rows', (tb) => {
    const cols = [{ k: 'cc' }, { k: 'pendentes', n: 1, f: fInt }, { k: 'valor', n: 1, f: fBRL }];
    const rows = rowsOf(tb, 'm_cc', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.cc);
  });

  function mudancas() {
    const d = dash.data('materiais');
    return d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => r.mudanca !== 'igual') : null;
  }
  function mudFiltradas() {
    const s = window.MAT.mSol || '', g = window.MAT.mGrupo || '';
    return (mudancas() || []).filter((r) => (!s || r.solicitante === s) && (!g || r.grupo === g));
  }
  function refreshMud() { dash.draw('m-mud-rows'); dash.draw('m-n-mud'); }
  document.querySelectorAll('#m-fm-grupo').forEach((sel) => {
    sel.value = window.MAT.mGrupo || '';
    sel.addEventListener('change', () => { window.MAT.mGrupo = sel.value; refreshMud(); });
  });
  dash.draw('m-fm-sol', (sel) => {
    const nomes = Array.from(new Set((mudancas() || []).map((r) => r.solicitante).filter(Boolean))).sort();
    sel.replaceChildren(new Option('Todos os solicitantes', ''), ...nomes.map((n) => new Option(n, n)));
    sel.value = window.MAT.mSol || '';
    sel.onchange = () => { window.MAT.mSol = sel.value; refreshMud(); };
  });
  dash.draw('m-n-mud', (el) => {
    const m = mudancas();
    if (!m) { el.textContent = '—'; return; }
    const f = mudFiltradas();
    el.textContent = fInt(f.length) + ' de ' + fInt(m.length) + ' linhas · ' + fBRL(d3.sum(f, (r) => +r.valor_est || 0));
  });
  dash.draw('m-mud-rows', (tb) => {
    const cols = [{ k: 'solicitacao', nw: 1 }, { k: 'descricao' }, { k: 'solicitante', nw: 1 },
      { k: 'situacao_ant', f: (v) => v || 'nova linha' }, { k: 'situacao', sw: corGrupo }, { k: 'valor_est', n: 1, f: fBRL }];
    if (!rowsOf(tb, 'materiais', cols.length)) return;
    const m = mudFiltradas()
      .sort((a, b) => ORDEM.indexOf(a.grupo) - ORDEM.indexOf(b.grupo) || (+b.valor_est) - (+a.valor_est));
    render(tb, m, cols, (r) => r.linha, window.MAT.mSol || window.MAT.mGrupo ? 'Nenhuma linha com estes filtros.' : 'Nenhuma linha mudou de situação.');
  });

  function lista() {
    const d = dash.data('materiais');
    if (d.status !== 'ok') return null;
    const g = window.MAT.grupo, s = window.MAT.sol;
    return d.data.filter((r) => (g === 'Todos' ? true : g ? r.grupo === g : PEND.includes(r.grupo)) && (!s || r.solicitante === s))
      .sort((a, b) => (+b.dias) - (+a.dias) || (+b.valor_est) - (+a.valor_est));
  }
  function refreshLista() { dash.draw('m-tb-lista'); dash.draw('m-n-lista'); dash.draw('m-f-sol'); }

  document.querySelectorAll('#m-f-grupo').forEach((sel) => {
    sel.value = window.MAT.grupo;
    sel.addEventListener('change', () => { window.MAT.grupo = sel.value; refreshLista(); });
  });

  dash.draw('m-f-sol', (sel) => {
    const d = dash.data('materiais');
    const nomes = d.status === 'ok' ? Array.from(new Set(d.data.map((r) => r.solicitante))).sort() : [];
    sel.replaceChildren(new Option('Todos os solicitantes', ''), ...nomes.map((n) => new Option(n, n)));
    sel.value = window.MAT.sol;
    sel.onchange = () => { window.MAT.sol = sel.value; refreshLista(); dash.draw('m-ch-solic'); };
  });

  dash.draw('m-n-lista', (el) => {
    const l = lista();
    el.textContent = l ? fInt(l.length) + ' linhas · ' + fBRL(d3.sum(l, (r) => +r.valor_est)) : '—';
  });

  dash.draw('m-tb-lista', (tb) => {
    const cols = [{ k: 'dias', n: 1, f: fInt, cls: (v, r) => PEND.includes(r.grupo) ? (v > 30 ? 'bad' : v > 15 ? 'warn' : null) : null },
      { k: 'data', nw: 1, f: fData }, { k: 'solicitacao', nw: 1 }, { k: 'item', nw: 1 }, { k: 'descricao' },
      { k: 'qtde', n: 1, f: fNum }, { k: 'saldo_atual', n: 1, f: fNum }, { k: 'situacao', sw: corGrupo }, { k: 'requisicao', nw: 1 },
      { k: 'solicitante', nw: 1 }, { k: 'cc', nw: 1 }, { k: 'valor_est', n: 1, f: fBRL }];
    const rows = rowsOf(tb, 'materiais', cols.length); if (!rows) return;
    render(tb, lista(), cols, (r) => r.linha, 'Nenhuma linha com estes filtros.');
  });

  const linhasTip = (titulo, r) => [titulo, ...SERIES.filter(([k]) => r[k]).map(([k, , lb]) => `${lb}: ${fInt(r[k])}`), `Total: ${fInt(r.total)} linhas · ${fBRL(r.valor)}`];

  dash.draw('m-ch-solic', (el) => {
    const d = dash.data('m_solic');
    if (!ENT.estado(el, d, 'Nenhuma pendência.')) return;
    const rows = d.data;
    const W = el.clientWidth || 400, bh = 22, gap = 8;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('role', 'img').attr('aria-label', 'Linhas pendentes por solicitante, empilhadas por situação');
    const meas = svg.append('g');
    const nameW = d3.max(rows, (r) => meas.append('text').text(r.solicitante).node().getComputedTextLength()) || 80;
    meas.remove();
    const L = Math.min(nameW + 10, W * 0.45), R = 44;
    const H = rows.length * (bh + gap);
    svg.attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.total) || 1]).range([L, W - R]);
    const tip = ENT.tip(el);
    const g = svg.selectAll('g.row').data(rows).join('g').attr('class', 'row').attr('transform', (r, i) => `translate(0,${i * (bh + gap)})`);
    g.append('text').attr('x', L - 8).attr('y', bh / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((r) => r.solicitante)
      .style('font-weight', (r) => r.solicitante === window.MAT.sol ? '600' : null);
    g.each(function (r) {
      let acc = 0;
      for (const [k, grp] of SERIES) {
        if (!r[k]) continue;
        d3.select(this).append('rect').attr('x', x(acc)).attr('y', 0).attr('height', bh).attr('width', Math.max(0, x(acc + r[k]) - x(acc))).style('fill', COR[grp])
          .style('opacity', window.MAT.sol && window.MAT.sol !== r.solicitante ? 0.4 : 1);
        acc += r[k];
      }
      d3.select(this).append('text').attr('class', 'strong').attr('x', x(r.total) + 6).attr('y', bh / 2).attr('dy', '0.35em').text(fInt(r.total));
      d3.select(this).append('rect').attr('x', 0).attr('y', -gap / 2).attr('width', W).attr('height', bh + gap).style('fill', 'transparent').style('cursor', 'pointer')
        .on('mousemove', (ev) => tip.show(ev, linhasTip(r.solicitante, r)))
        .on('mouseleave', () => tip.hide())
        .on('click', () => { window.MAT.sol = window.MAT.sol === r.solicitante ? '' : r.solicitante; refreshLista(); dash.draw('m-ch-solic'); });
    });
  });

  dash.draw('m-ch-idade', (el) => {
    const d = dash.data('m_idade');
    if (!ENT.estado(el, d, 'Nenhuma pendência.')) return;
    const rows = d.data;
    const W = el.clientWidth || 400, H = 260, T = 22, B = 28, Lm = 4, Rm = 4;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Linhas pendentes por faixa de idade, empilhadas por situação');
    const x = d3.scaleBand().domain(rows.map((r) => r.faixa)).range([Lm, W - Rm]).padding(0.28);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.total) || 1]).range([H - B, T]);
    const tip = ENT.tip(el);
    svg.append('line').attr('x1', Lm).attr('x2', W - Rm).attr('y1', H - B).attr('y2', H - B).style('stroke', 'var(--cds-chart-axis)');
    const g = svg.selectAll('g.col').data(rows).join('g').attr('class', 'col');
    g.each(function (r) {
      let acc = 0;
      for (const [k, grp] of SERIES) {
        if (!r[k]) continue;
        d3.select(this).append('rect').attr('x', x(r.faixa)).attr('width', x.bandwidth()).attr('y', y(acc + r[k])).attr('height', y(acc) - y(acc + r[k])).style('fill', COR[grp]);
        acc += r[k];
      }
      d3.select(this).append('text').attr('class', 'strong').attr('x', x(r.faixa) + x.bandwidth() / 2).attr('y', y(r.total) - 6).attr('text-anchor', 'middle').text(fInt(r.total));
      d3.select(this).append('text').attr('x', x(r.faixa) + x.bandwidth() / 2).attr('y', H - B + 16).attr('text-anchor', 'middle').text(r.faixa);
      d3.select(this).append('rect').attr('x', x(r.faixa) - x.step() * x.paddingInner() / 2).attr('width', x.step()).attr('y', 0).attr('height', H).style('fill', 'transparent')
        .on('mousemove', (ev) => tip.show(ev, linhasTip(r.faixa, r)))
        .on('mouseleave', () => tip.hide());
    });
  });
})();
})();
