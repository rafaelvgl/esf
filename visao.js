// Visão geral: prazo, custo e segurança no topo, datas marco e andamento de cada frente.

dash.calc('v_custo', {
  title: 'Custo lançado na entressafra',
  description: 'Soma dos lançamentos de custo da indústria a partir do início da entressafra usado na aba Custos.',
  inputs: ['custos'],
  fn: (custos) => {
    const L = custos.filter((r) => String(r.data) >= window.INICIO_ESF);
    return [{ total: d3.sum(L, (r) => +r.valor), lancamentos: L.length, ultima: custos.length ? d3.max(custos, (r) => String(r.data)) : null }];
  }
});

dash.calc('v_seg', {
  title: 'Segurança na entressafra',
  description: 'Dias desde o último acidente registrado e eventos da entressafra por tipo, a partir do arquivo seguranca.json.',
  inputs: ['seguranca'],
  fn: (rows) => {
    const ev = rows.filter((r) => r && r.data).map((r) => ({ ...r, data: String(r.data).slice(0, 10), tipo: r.tipo || 'Evento' }));
    const acid = ev.filter((r) => /acidente/i.test(r.tipo) && !/quase/i.test(r.tipo) && r.data <= ESF.hoje).map((r) => r.data).sort();
    const ult = acid.length ? acid[acid.length - 1] : null;
    const desde = ult || ESF.inicio;
    const naEsf = ev.filter((r) => r.data >= ESF.inicio && r.data <= ESF.hoje);
    return [{
      registros: ev.length,
      ultimo_acidente: ult,
      dias_sem: ESF.hoje < desde ? null : ESF.dias(desde, ESF.hoje),
      eventos: naEsf.length,
      por_tipo: d3.rollups(naEsf, (v) => v.length, (r) => r.tipo).sort((a, b) => b[1] - a[1])
    }];
  }
});

(function () {
  const um = (src) => { const d = dash.data(src); return d.status === 'ok' && Array.isArray(d.data) ? d.data[0] || null : null; };
  const carregando = (...srcs) => srcs.some((s) => dash.data(s).status === 'loading');
  const total = ESF.dias(ESF.inicio, ESF.fim) + 1;
  const decorridos = Math.min(total, Math.max(0, ESF.dias(ESF.inicio, ESF.hoje) + 1));
  const quando = (n) => window.CM.quando(n);
  const linha = (rot, valor, cls) => h('div', { class: 'pl-l' }, h('span', { class: 'muted' }, rot), h('b', { class: cls || null }, valor == null || valor === '' ? '—' : valor));

  // Cabeçalho: período e andamento do prazo.
  dash.draw('esf-periodo', (el) => { el.textContent = fDataL(ESF.inicio) + ' a ' + fDataL(ESF.fim) + ' · ' + total + ' dias'; });
  dash.draw('esf-dia', (el) => {
    el.textContent = ESF.hoje < ESF.inicio ? 'Começa em ' + ESF.dias(ESF.hoje, ESF.inicio) + ' dias'
      : ESF.hoje > ESF.fim ? 'Entressafra encerrada' : 'Dia ' + decorridos + ' de ' + total;
  });
  dash.draw('esf-bar', (el) => { el.style.width = Math.round(decorridos / total * 100) + '%'; });

  // Pilar Prazo.
  dash.draw('v-prazo', (el) => {
    const m = dash.data('marcos');
    const prox = m.status === 'ok' ? m.data.find((r) => r.inicio >= ESF.hoje && r.situacao !== 'Concluída') : null;
    const c = um('c_kpi'), p = um('p_kpi'), cm = um('cm_kpi');
    const big = ESF.hoje < ESF.inicio ? ESF.dias(ESF.hoje, ESF.inicio) : ESF.hoje > ESF.fim ? 0 : ESF.dias(ESF.hoje, ESF.fim);
    el.replaceChildren(
      h('div', { class: 'pl-top' }, h('span', { class: 'pl-ic' }, '◷'), h('span', { class: 'pl-nome' }, 'Prazo')),
      h('div', { class: 'pl-big' }, String(big), h('small', {}, ESF.hoje < ESF.inicio ? ' dias para começar' : ' dias para o fim')),
      h('div', { class: 'barra' }, h('i', { style: 'width:' + Math.round(decorridos / total * 100) + '%;background:var(--c-prazo)' })),
      h('div', { class: 'pl-sub muted' }, Math.round(decorridos / total * 100) + '% do prazo corrido · fim em ' + fDataL(ESF.fim)),
      linha('Próximo marco', prox ? prox.titulo + ' · ' + CM.fDM(prox.inicio) + ' (' + quando(prox.faltam) + ')' : (m.status === 'ok' ? 'nenhum à frente' : null)),
      linha('Comissionamento', cm ? cm.concluidas + ' de ' + cm.total + ' etapas' + (cm.atrasadas ? ' · ' + cm.atrasadas + ' atrasadas' : '') : null, cm && cm.atrasadas ? 'bad' : null),
      linha('Aderência de horas', c && c.ader_horas != null ? fPct(c.ader_horas) : 'aguarda OS e apontamentos'),
      linha('Equipes que não fecham', p ? p.falta + ' de ' + p.equipes_prop : null, p && p.falta ? 'warn' : null));
  });

  // Pilar Custo.
  dash.draw('v-custo', (el) => {
    const k = um('v_custo'), o = um('o_kpi'), m = um('m_kpi');
    const pct = o && o.linhas ? o.chegou / o.linhas : null;
    el.replaceChildren(...[
      h('div', { class: 'pl-top' }, h('span', { class: 'pl-ic' }, '$'), h('span', { class: 'pl-nome' }, 'Custo')),
      window.painelSemValores ? h('div', { class: 'pl-big' }, pct == null ? '—' : fPct(pct), h('small', {}, ' dos materiais chegaram'))
        : h('div', { class: 'pl-big' }, k ? fBRL(k.total) : (carregando('custos') ? '…' : '—'), h('small', {}, ' lançados desde ' + fData(window.INICIO_ESF))),
      h('div', { class: 'barra' }, h('i', { style: 'width:' + Math.round((pct || 0) * 100) + '%;background:var(--c-custo)' })),
      h('div', { class: 'pl-sub muted' }, pct == null ? 'materiais do orçamento: sem dados' : window.painelSemValores ? 'valores em R$ só com login' : fPct(pct) + ' das linhas de material do orçamento já chegaram'),
      window.painelSemValores ? linha('Linhas no orçamento', o ? fInt(o.linhas) : null) : linha('Orçamento de materiais', o ? fBRL(o.valor) : null),
      linha('Material a caminho', o ? fInt(o.caminho) + ' linhas' : null),
      window.painelSemValores ? linha('Pendente no follow-up', m ? fInt(m.pendentes) + ' linhas' : null) : linha('Pendente no follow-up', m ? fBRL(m.valor_pendente) + ' a preço médio' : null),
      window.painelSemValores ? null : linha('Último lançamento', k && k.ultima ? fDataL(k.ultima) : null)].filter(Boolean));
  });

  // Pilar Segurança.
  dash.draw('v-seg', (el) => {
    const s = um('v_seg'), cm = um('cm_kpi');
    const sem = s && s.registros;
    const big = !sem ? '—' : s.dias_sem == null ? '0' : String(s.dias_sem);
    el.replaceChildren(
      h('div', { class: 'pl-top' }, h('span', { class: 'pl-ic' }, '✚'), h('span', { class: 'pl-nome' }, 'Segurança')),
      h('div', { class: 'pl-big' }, big, h('small', {}, sem ? ' dias sem acidente' : ' sem registros carregados')),
      h('div', { class: 'barra' }, h('i', { style: 'width:' + (sem ? 100 : 0) + '%;background:' + (s && s.ultimo_acidente && s.ultimo_acidente >= ESF.inicio ? 'var(--color-bad)' : 'var(--c-seg)') })),
      h('div', { class: 'pl-sub muted' }, !sem ? 'carregue seguranca.json para ver eventos e dias sem acidente' : s.ultimo_acidente ? 'último acidente em ' + fDataL(s.ultimo_acidente) : 'nenhum acidente registrado na entressafra'),
      linha('Eventos na entressafra', sem ? (s.eventos ? s.por_tipo.map(([t, n]) => n + ' ' + t.toLowerCase()).join(' · ') : 'nenhum') : null),
      linha('Atividades de risco, próximos 7 dias', cm ? fInt(cm.risco_7d) : null, cm && cm.risco_7d ? 'warn' : null),
      linha('Atividades de risco na partida', cm ? fInt(cm.risco_total) + ' no comissionamento' : null));
  });

  // Linha do tempo dos marcos.
  dash.draw('v-marcos-ch', (el) => {
    const d = dash.data('marcos');
    if (!ENT.estado(el, d, 'Sem marcos carregados. Carregue o arquivo comissionamento.json.')) return;
    const rows = d.data;
    const W = Math.max(320, el.clientWidth || 900);
    const ini = Math.min(ESF.t(ESF.inicio), d3.min(rows, (r) => ESF.t(r.inicio))) - 3 * 86400000;
    const fim = Math.max(ESF.t(ESF.fim), d3.max(rows, (r) => ESF.t(r.inicio))) + 3 * 86400000;
    const x = d3.scaleUtc().domain([ini, fim]).range([12, W - 12]);
    // rótulos em faixas, para não encavalar
    const faixas = [];
    const lab = rows.map((r) => {
      const txt = CM.fDM(r.inicio) + ' ' + r.titulo;
      const w = Math.min(txt.length, 34) * 6.6 + 8;
      let x0 = x(ESF.t(r.inicio)) - 4; if (x0 + w > W) x0 = W - w;
      let k = faixas.findIndex((f) => f <= x0);
      if (k < 0) { faixas.push(0); k = faixas.length - 1; }
      faixas[k] = x0 + w;
      return { r, k, x0, txt: txt.length > 34 ? txt.slice(0, 33) + '…' : txt };
    });
    const FH = 18, top = 8 + faixas.length * FH, eixo = top + 18, H = eixo + 28;
    const svg = d3.create('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Linha do tempo dos marcos');
    svg.append('rect').attr('x', x(ESF.t(ESF.inicio))).attr('width', x(ESF.t(ESF.fim) + 86400000) - x(ESF.t(ESF.inicio)))
      .attr('y', eixo - 5).attr('height', 10).attr('rx', 5).attr('fill', 'var(--c-prazo)').attr('fill-opacity', 0.18);
    const th = ESF.t(ESF.hoje);
    if (th > ESF.t(ESF.inicio)) svg.append('rect').attr('x', x(ESF.t(ESF.inicio))).attr('width', Math.max(0, x(Math.min(th, ESF.t(ESF.fim) + 86400000)) - x(ESF.t(ESF.inicio))))
      .attr('y', eixo - 5).attr('height', 10).attr('rx', 5).attr('fill', 'var(--c-prazo)').attr('fill-opacity', 0.6);
    const meses = d3.utcMonday.every(1).range(new Date(ini), new Date(fim));
    svg.append('g').selectAll('text').data(meses).join('text').attr('x', (s) => x(s)).attr('y', eixo + 22).attr('text-anchor', 'middle')
      .text((s) => CM.fDM(s.toISOString()));
    svg.append('g').selectAll('line').data(meses).join('line').attr('x1', (s) => x(s)).attr('x2', (s) => x(s)).attr('y1', eixo + 6).attr('y2', eixo + 10).attr('stroke', 'var(--cds-chart-axis)');
    const g = svg.append('g').selectAll('g').data(lab).join('g');
    g.append('line').attr('x1', (l) => x(ESF.t(l.r.inicio))).attr('x2', (l) => x(ESF.t(l.r.inicio)))
      .attr('y1', (l) => 8 + l.k * FH + 6).attr('y2', eixo - 6).attr('stroke', 'var(--cds-chart-grid)');
    g.append('text').attr('x', (l) => l.x0).attr('y', (l) => 8 + l.k * FH + 4).attr('class', (l) => l.r.situacao === 'Concluída' ? null : 'strong').text((l) => l.txt);
    g.append('path').attr('d', (l) => { const cx = x(ESF.t(l.r.inicio)); return `M${cx},${eixo - 7}L${cx + 7},${eixo}L${cx},${eixo + 7}L${cx - 7},${eixo}Z`; })
      .attr('fill', (l) => CM.COR[l.r.situacao]).attr('stroke', 'var(--color-bg)').attr('stroke-width', 1.5);
    if (th >= ini && th <= fim) {
      svg.append('line').attr('x1', x(th)).attr('x2', x(th)).attr('y1', 0).attr('y2', eixo + 8).attr('stroke', 'var(--color-fg)').attr('stroke-dasharray', '3,3');
      svg.append('text').attr('x', x(th) + 4).attr('y', eixo + 22).attr('class', 'strong').text('hoje');
    }
    el.replaceChildren(svg.node());
  });

  dash.draw('v-marcos-tb', (tb) => {
    const rows = ENT.rowsOf(tb, 'marcos', 4);
    if (!rows) return;
    const trs = rows.map((r) => h('tr', { class: r.situacao === 'Concluída' ? 'feito' : null },
      h('td', { class: 'nw' }, h('b', {}, CM.fDM(r.inicio)), h('span', { class: 'muted' }, ' ' + ESF.semana(r.inicio))),
      h('td', {}, r.titulo),
      h('td', { class: 'muted' }, r.area),
      h('td', { class: 'nw' }, h('span', { class: 'sit' }, h('i', { class: 'sw', style: 'background:' + CM.COR[r.situacao] }), r.situacao === 'Concluída' ? 'Cumprido' : r.situacao === 'Atrasada' ? 'Atrasado' : quando(r.faltam)))));
    if (!trs.length) trs.push(h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'Nenhum marco.')));
    tb.replaceChildren(...trs);
  });

  // Andamento por frente.
  dash.draw('v-frentes', (el) => {
    const o = um('o_kpi'), m = um('m_kpi'), c = um('c_kpi'), p = um('p_kpi'), k = um('v_custo'), cm = um('cm_kpi');
    const card = (aba, nome, big, sub, pct, cor) => h('button', { type: 'button', class: 'frente', onclick: () => window.abrirAba(aba, true) },
      h('div', { class: 'lbl' }, nome, h('span', { class: 'seta' }, '→')),
      h('div', { class: 'fr-big' }, big == null ? '—' : big),
      pct == null ? null : h('div', { class: 'barra fina' }, h('i', { style: 'width:' + Math.round(pct * 100) + '%;background:' + cor })),
      h('div', { class: 'delta' }, sub || ''));
    el.replaceChildren(...[
      card('materiais', 'Materiais', o ? fPct(o.linhas ? o.chegou / o.linhas : 0) : null,
        o ? fInt(o.chegou) + ' de ' + fInt(o.linhas) + ' linhas chegaram' + (m ? ' · ' + fInt(m.pendentes) + ' pendentes no follow-up' : '') : 'sem orçamento carregado', o && o.linhas ? o.chegou / o.linhas : null, 'var(--c-custo)'),
      card('cronograma', 'Cronograma', c && c.ader_horas != null ? fPct(c.ader_horas) : p ? window.PLAN.hm(p.h_servico * 60) : null,
        c && c.ader_horas != null ? 'aderência de horas · ' + fInt(c.atrasadas) + ' OS atrasadas' : p ? 'de serviço no plano · saldo ' + window.PLAN.hm(p.saldo * 60) : 'sem plano carregado', c && c.ader_horas != null ? Math.min(1, c.ader_horas) : null, 'var(--c-prazo)'),
      window.painelSemValores ? null : card('custos', 'Custos', k ? fBRL(k.total) : null, k ? fInt(k.lancamentos) + ' lançamentos desde ' + fData(window.INICIO_ESF) : 'sem custos carregados', null),
      card('comissionamento', 'Comissionamento', cm ? cm.concluidas + ' / ' + cm.total : null,
        cm ? (cm.prox_titulo ? 'próxima: ' + cm.prox_titulo + ' · ' + CM.fDM(cm.prox_data) : 'tudo concluído') : 'sem etapas carregadas', cm ? cm.pct : null, 'var(--color-ok)')].filter(Boolean));
  });
})();
