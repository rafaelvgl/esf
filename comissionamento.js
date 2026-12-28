// Aba Comissionamento: etapas do start-up, calendário de partida e marcos.
// Dados: dataset "comissionamento" (linhas tipo etapa, atividade e marco) e a situação marcada
// no painel, guardada em comissionamento_status (uma linha por etapa, só o campo status).

window.ESF = window.ESF || (function () {
  const q = new URLSearchParams(location.search).get('hoje'); // ?hoje=AAAA-MM-DD, só para conferir o painel em outra data
  const hoje = /^\d{4}-\d{2}-\d{2}$/.test(q || '') ? q : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const t = (s) => Date.parse(String(s).slice(0, 10) + 'T00:00:00Z');
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  return {
    inicio: '2026-12-21', fim: '2027-02-15', hoje, t, iso,
    dias: (a, b) => Math.round((t(b) - t(a)) / 86400000),
    soma: (s, n) => iso(t(s) + n * 86400000),
    semana: (s) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(t(s)).getUTCDay()]
  };
})();

window.h = window.h || function (tag, attrs, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) el.append(f instanceof Node ? f : document.createTextNode(String(f)));
  return el;
};

window.CM = {
  SITUACOES: ['Não iniciada', 'Em andamento', 'Concluída'],
  COR: { 'Concluída': 'var(--color-ok)', 'Em andamento': 'var(--c-prazo)', 'Atrasada': 'var(--color-bad)', 'Não iniciada': 'var(--cds-chart-muted)' },
  TIPO: { etapa: 'Etapa do start-up', atividade: 'Calendário de partida', marco: 'Marco da entressafra' },
  erroStatus: null
};

// Situação marcada no painel. Se a regra do Firestore ainda não foi publicada, vem vazia.
function cmStatus() {
  const d = dash.data('comiss_status');
  CM.erroStatus = d.status === 'error' ? d.error : null;
  return new Map(d.status === 'ok' && Array.isArray(d.data) ? d.data.map((r) => [r.id, r.status]) : []);
}

dash.calc('cm_itens', {
  title: 'Etapas e atividades do comissionamento',
  description: 'Cada etapa do start-up, atividade do calendário de partida e marco, com datas, área, risco e situação (marcada no painel ou calculada pela data).',
  inputs: ['comissionamento'],
  fn: (rows) => {
    const st = cmStatus();
    const hoje = ESF.hoje;
    return rows.filter((r) => r && r.id && r.inicio).map((r) => {
      const inicio = String(r.inicio).slice(0, 10);
      const fim = String(r.fim || r.inicio).slice(0, 10);
      const marcado = st.get(r.id) || '';
      let situacao;
      if (marcado === 'Concluída') situacao = 'Concluída';
      else if (r.tipo === 'marco' && !marcado) situacao = fim < hoje ? 'Concluída' : 'Não iniciada';
      else if (fim < hoje) situacao = 'Atrasada';
      else situacao = marcado || 'Não iniciada';
      return {
        id: String(r.id), tipo: r.tipo || 'etapa', seq: +r.seq || 0, titulo: r.titulo || '', inicio, fim,
        dias: r.dias, area: r.area || 'Geral', caldeiras: r.caldeiras || '', bagaco_t: r.bagaco_t == null ? null : +r.bagaco_t,
        marco: !!r.marco, risco: !!r.risco, obs: r.obs || '', fonte: r.fonte || '',
        marcado, situacao, faltam: ESF.dias(hoje, inicio)
      };
    }).sort((a, b) => a.inicio.localeCompare(b.inicio) || a.tipo.localeCompare(b.tipo) || a.seq - b.seq);
  }
});

dash.calc('cm_kpi', {
  title: 'Resumo do comissionamento',
  description: 'Etapas concluídas, próxima etapa, dias até o início da safra, bagaço estimado para os testes e atividades de risco nos próximos 7 dias.',
  inputs: ['cm_itens'],
  fn: (it) => {
    const trab = it.filter((r) => r.tipo !== 'marco');
    const abertos = trab.filter((r) => r.situacao !== 'Concluída');
    const prox = abertos.slice().sort((a, b) => a.inicio.localeCompare(b.inicio))[0] || null;
    const safra = it.find((r) => /data oficial/i.test(r.titulo)) || it.find((r) => /in.cio (de safra|moagem)/i.test(r.titulo));
    const ate7 = ESF.soma(ESF.hoje, 7);
    return [{
      total: trab.length,
      concluidas: trab.length - abertos.length,
      atrasadas: trab.filter((r) => r.situacao === 'Atrasada').length,
      pct: trab.length ? (trab.length - abertos.length) / trab.length : null,
      prox_titulo: prox ? prox.titulo : null, prox_data: prox ? prox.inicio : null,
      safra_data: safra ? safra.inicio : null, safra_faltam: safra ? ESF.dias(ESF.hoje, safra.inicio) : null,
      bagaco: d3.sum(it.filter((r) => r.tipo === 'etapa'), (r) => r.bagaco_t || 0),
      risco_total: trab.filter((r) => r.risco).length,
      risco_7d: trab.filter((r) => r.risco && r.situacao !== 'Concluída' && r.inicio <= ate7 && r.fim >= ESF.hoje).length,
      inicio: trab.length ? d3.min(trab, (r) => r.inicio) : null
    }];
  }
});

dash.calc('marcos', {
  title: 'Datas marco',
  description: 'Marcos da entressafra e do comissionamento, em ordem de data, com quantos dias faltam.',
  inputs: ['cm_itens'],
  fn: (it) => it.filter((r) => r.marco).sort((a, b) => a.inicio.localeCompare(b.inicio))
});

(function () {
  const p0 = dash.params();
  [['cm-f-tipo', 'cm_tipo'], ['cm-f-sit', 'cm_sit']].forEach(([id, k]) => document.querySelectorAll('#' + id).forEach((s) => {
    s.value = p0[k] || '';
    s.addEventListener('change', () => dash.setParams({ ...dash.params(), [k]: s.value }));
  }));

  const filtrar = (it) => {
    const p = dash.params();
    return it.filter((r) => r.tipo !== 'marco'
      && (!p.cm_tipo || r.tipo === p.cm_tipo)
      && (!p.cm_area || r.area === p.cm_area)
      && (!p.cm_sit || (p.cm_sit === 'Risco' ? r.risco : r.situacao === p.cm_sit)));
  };
  const fDM = (s) => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
  const quando = (n) => n == null ? '' : n === 0 ? 'hoje' : n > 0 ? 'em ' + n + (n === 1 ? ' dia' : ' dias') : 'há ' + (-n) + (n === -1 ? ' dia' : ' dias');
  window.CM.fDM = fDM; window.CM.quando = quando;

  const { val } = window.ENT;
  dash.draw('cm-k-conc', val('cm_kpi', 'concluidas', fInt));
  dash.draw('cm-k-total', val('cm_kpi', 'total', fInt));
  dash.draw('cm-k-atr', val('cm_kpi', 'atrasadas', fInt));
  dash.draw('cm-k-bag', val('cm_kpi', 'bagaco', (v) => fH(v) + ' t'));
  dash.draw('cm-k-risco', val('cm_kpi', 'risco_7d', fInt));
  dash.draw('cm-k-rtot', val('cm_kpi', 'risco_total', fInt));
  dash.draw('cm-k-safra', val('cm_kpi', 'safra_faltam', (n) => n > 0 ? n + (n === 1 ? ' dia' : ' dias') : n === 0 ? 'hoje' : 'começou'));
  dash.draw('cm-k-safrad', val('cm_kpi', 'safra_data', fDataL));
  dash.draw('cm-k-prox', val('cm_kpi', 'prox_titulo', (v) => v));
  dash.draw('cm-k-proxd', val('cm_kpi', 'prox_data', (s) => fDataL(s) + ' · ' + quando(ESF.dias(ESF.hoje, s))));
  dash.draw('cm-bar', (el) => {
    const k = dash.data('cm_kpi');
    if (k.status !== 'ok' || !k.data[0]) return;
    el.style.width = Math.round((k.data[0].pct || 0) * 100) + '%';
  });

  dash.draw('cm-f-area', (sel) => {
    const d = dash.data('cm_itens');
    if (d.status !== 'ok') return;
    const areas = Array.from(new Set(d.data.filter((r) => r.tipo !== 'marco').map((r) => r.area))).sort();
    const v = dash.params().cm_area || '';
    sel.replaceChildren(h('option', { value: '' }, 'Todas as áreas'), ...areas.map((a) => h('option', { value: a }, a)));
    sel.value = areas.includes(v) ? v : '';
    sel.onchange = () => dash.setParams({ ...dash.params(), cm_area: sel.value });
  });

  dash.draw('cm-aviso', (el) => {
    dash.data('cm_itens');
    el.style.display = CM.erroStatus ? '' : 'none';
    el.textContent = CM.erroStatus ? 'A situação das etapas ainda não pode ser salva nem lida: falta publicar a regra nova do Firestore (coleção esf2627_comissionamento_status). As datas aparecem normalmente.' : '';
  });

  dash.draw('cm-n', (el) => {
    const d = dash.data('cm_itens');
    if (d.status !== 'ok') { el.textContent = '—'; return; }
    const n = filtrar(d.data).length;
    el.textContent = n + (n === 1 ? ' item' : ' itens');
  });

  // Gráfico de Gantt: uma linha por etapa ou atividade, cor pela situação, hoje em linha tracejada.
  dash.draw('cm-gantt', (el) => {
    const d = dash.data('cm_itens');
    if (!ENT.estado(el, d, 'Sem etapas carregadas. Carregue o arquivo comissionamento.json.')) return;
    const rows = filtrar(d.data);
    if (!rows.length) { el.replaceChildren(h('p', { class: 'muted' }, 'Nenhuma etapa com estes filtros.')); return; }
    const W = Math.max(320, el.clientWidth || 800);
    const estreito = W < 640;
    const L = estreito ? 132 : 300, R = 12, T = 26, RH = estreito ? 22 : 24;
    const H = T + rows.length * RH + 8;
    const ini = d3.min(rows, (r) => ESF.t(r.inicio)) - 86400000, fim = d3.max(rows, (r) => ESF.t(r.fim)) + 2 * 86400000;
    const x = d3.scaleUtc().domain([ini, fim]).range([L, W - R]);
    const svg = d3.create('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Cronograma do comissionamento');
    const semanas = d3.utcMonday.range(new Date(ini), new Date(fim));
    svg.append('g').selectAll('line').data(semanas).join('line')
      .attr('x1', (s) => x(s)).attr('x2', (s) => x(s)).attr('y1', T - 6).attr('y2', H).attr('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(semanas).join('text')
      .attr('x', (s) => x(s) + 3).attr('y', 12).text((s) => fDM(s.toISOString()));
    const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${T + i * RH})`);
    g.append('rect').attr('x', 0).attr('width', W).attr('y', 0).attr('height', RH).attr('fill', (r, i) => i % 2 ? 'transparent' : 'rgba(20,30,45,.03)');
    const maxc = estreito ? 20 : 46;
    g.append('text').attr('x', 6).attr('y', RH / 2 + 4).attr('class', (r) => r.tipo === 'etapa' ? 'strong' : null)
      .text((r) => (r.risco ? '⚠ ' : '') + (r.titulo.length > maxc ? r.titulo.slice(0, maxc - 1) + '…' : r.titulo));
    g.append('rect').attr('rx', 3)
      .attr('x', (r) => x(ESF.t(r.inicio))).attr('y', 5).attr('height', RH - 10)
      .attr('width', (r) => Math.max(6, x(ESF.t(r.fim) + 86400000) - x(ESF.t(r.inicio)) - 2))
      .attr('fill', (r) => CM.COR[r.situacao]).attr('fill-opacity', (r) => r.situacao === 'Não iniciada' ? 0.55 : 0.95)
      .attr('stroke', (r) => r.risco ? 'var(--c-seg-risco)' : 'none').attr('stroke-width', 1.5);
    g.filter((r) => r.marco).append('path')
      .attr('d', (r) => { const cx = x(ESF.t(r.inicio)) - 7, cy = RH / 2; return `M${cx},${cy - 5}L${cx + 5},${cy}L${cx},${cy + 5}L${cx - 5},${cy}Z`; })
      .attr('fill', 'var(--color-fg)');
    const th = ESF.t(ESF.hoje);
    if (th >= ini && th <= fim) {
      svg.append('line').attr('x1', x(th)).attr('x2', x(th)).attr('y1', T - 8).attr('y2', H).attr('stroke', 'var(--color-fg)').attr('stroke-dasharray', '3,3');
      svg.append('text').attr('x', x(th) + 3).attr('y', 24).attr('class', 'strong').text('hoje');
    }
    el.replaceChildren(svg.node());
    const tip = ENT.tip(el);
    g.on('mousemove', (ev, r) => tip.show(ev, [r.titulo, fDataL(r.inicio) + (r.fim !== r.inicio ? ' a ' + fDataL(r.fim) : ''), r.area + ' · ' + r.situacao, r.risco ? 'Atividade de risco' : '', r.obs].filter(Boolean)))
      .on('mouseleave', () => tip.hide());
  });

  // Tabela com a situação editável.
  dash.draw('cm-tb', (tb) => {
    const d = dash.data('cm_itens');
    const rows = ENT.rowsOf(tb, 'cm_itens', 9);
    if (!rows) return;
    const lista = filtrar(rows);
    const trs = lista.map((r) => {
      const sel = h('select', { class: 'cm-sit', 'aria-label': 'Situação de ' + r.titulo, disabled: !!CM.erroStatus },
        ...CM.SITUACOES.map((s) => h('option', { value: s }, s)));
      sel.value = r.marcado || 'Não iniciada';
      sel.addEventListener('change', async () => {
        sel.disabled = true;
        try { await window.painelStore.gravar('comissionamento_status', r.id, { status: sel.value }); document.getElementById('cm-unsaved').hidden = true; }
        catch (e) { console.error(e); document.getElementById('cm-unsaved').hidden = false; sel.value = r.marcado || 'Não iniciada'; }
        sel.disabled = !!CM.erroStatus;
      });
      return h('tr', { 'data-key': r.id },
        h('td', { class: 'nw', 'data-l': 'Datas' }, fDM(r.inicio) + (r.fim !== r.inicio ? ' a ' + fDM(r.fim) : ''), h('div', { class: 'muted' }, ESF.semana(r.inicio) + ' · ' + quando(r.faltam))),
        h('td', { 'data-l': 'Etapa' }, r.marco ? h('span', { class: 'tag tag-marco' }, 'marco') : '', ' ', r.titulo, r.obs ? h('div', { class: 'warn' }, r.obs) : ''),
        h('td', { 'data-l': 'Origem' }, r.tipo === 'etapa' ? 'Start-up' : 'Calendário'),
        h('td', { 'data-l': 'Área' }, r.area),
        h('td', { class: 'nw', 'data-l': 'Caldeiras' }, r.caldeiras),
        h('td', { class: 'n', 'data-l': 'Bagaço (t)' }, r.bagaco_t ? fH(r.bagaco_t) : ''),
        h('td', { 'data-l': 'Risco' }, r.risco ? h('span', { class: 'tag tag-risco' }, 'risco') : ''),
        h('td', { 'data-l': 'Situação' }, h('span', { class: 'sit' }, h('i', { class: 'sw', style: 'background:' + CM.COR[r.situacao] }), r.situacao)),
        h('td', { class: 'so-edicao', 'data-l': 'Marcar' }, sel));
    });
    if (!trs.length) trs.push(h('tr', {}, h('td', { colspan: 9, class: 'muted' }, 'Nenhum item com estes filtros.')));
    tb.replaceChildren(...trs);
  });
})();
