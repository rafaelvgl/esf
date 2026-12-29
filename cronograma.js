/* publicado do painel */
(function () {
dash.calc('c_os', {
  title: 'OS com horas previstas e apontadas',
  description: 'Cada OS do plano com as horas previstas até a data de corte, as horas apontadas e a situação (concluída, atrasada, em andamento ou não iniciada).',
  inputs: ['os', 'apontamento'],
  fn: (os, apontamento) => {
    const D = 86400000;
    const dia = (s) => { if (!s) return null; const t = Date.parse(String(s).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? null : t; };
    const datas = apontamento.map((a) => dia(a.data)).filter((v) => v != null);
    const corte = datas.length ? Math.max(...datas) : Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
    const apont = d3.rollup(apontamento, (v) => d3.sum(v, (a) => +a.horas || 0), (a) => String(a.os).trim());
    const concluida = (r) => !!(r.data_conclusao && String(r.data_conclusao).trim()) || /conclu|encerr|finaliz|fechad|executad|baixad/i.test(r.status || '');
    return os.map((r) => {
      const ini = dia(r.inicio_prev), fim = dia(r.fim_prev) ?? ini;
      const hp = +r.horas_prev || 0;
      let hpc = 0;
      if (ini != null) {
        const n = Math.max(1, Math.round((fim - ini) / D) + 1);
        const k = Math.min(n, Math.max(0, Math.round((corte - ini) / D) + 1));
        hpc = hp * k / n;
      }
      const c = concluida(r);
      const atrasada = !c && fim != null && fim < corte;
      return {
        os: String(r.os).trim(), descricao: r.descricao || '', equipamento: r.equipamento || '',
        setor: r.setor || 'Sem setor', equipe: r.equipe || 'Sem equipe', tipo: r.tipo || '', status: r.status || '',
        inicio_prev: r.inicio_prev || '', fim_prev: r.fim_prev || '',
        horas_prev: hp, horas_prev_corte: hpc, horas_apontadas: apont.get(String(r.os).trim()) || 0,
        concluida: c ? 1 : 0, prevista_ate_corte: fim != null && fim <= corte ? 1 : 0, atrasada: atrasada ? 1 : 0,
        situacao: c ? 'Concluída' : atrasada ? 'Atrasada' : (ini != null && ini <= corte ? 'Em andamento' : 'Não iniciada'),
        corte: new Date(corte).toISOString().slice(0, 10)
      };
    });
  }
});

dash.calc('c_kpi', {
  title: 'Aderência do cronograma',
  description: 'Totais de OS e horas, aderência de horas (apontadas ÷ previstas até o corte) e de execução (concluídas ÷ previstas para terminar até o corte).',
  inputs: ['c_os', 'apontamento'],
  fn: (osRows, apontamento) => {
    const noPlano = new Set(osRows.map((r) => r.os));
    const total = d3.sum(apontamento, (a) => +a.horas || 0);
    const apontPlano = d3.sum(apontamento.filter((a) => noPlano.has(String(a.os).trim())), (a) => +a.horas || 0);
    const hpc = d3.sum(osRows, (r) => r.horas_prev_corte);
    const prev = osRows.filter((r) => r.prevista_ate_corte);
    const prevConcl = prev.filter((r) => r.concluida).length;
    const datas = apontamento.map((a) => String(a.data || '').slice(0, 10)).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)).sort();
    return [{
      os: osRows.length,
      concluidas: osRows.filter((r) => r.concluida).length,
      horas_prev: d3.sum(osRows, (r) => r.horas_prev),
      horas_prev_corte: hpc,
      horas_apontadas: apontPlano,
      horas_fora: total - apontPlano,
      ader_horas: hpc > 0 ? apontPlano / hpc : null,
      os_prev_corte: prev.length,
      os_prev_concl: prevConcl,
      ader_exec: prev.length ? prevConcl / prev.length : null,
      atrasadas: osRows.filter((r) => r.atrasada).length,
      corte: osRows.length ? osRows[0].corte : (datas.length ? datas[datas.length - 1] : new Date().toISOString().slice(0, 10))
    }];
  }
});

dash.calc('c_equipe', {
  title: 'Aderência por equipe',
  description: 'OS, horas previstas até o corte, horas apontadas e as duas aderências de cada equipe.',
  inputs: ['c_os'],
  fn: (osRows) => d3.rollups(osRows, (v) => {
    const hpc = d3.sum(v, (r) => r.horas_prev_corte), ha = d3.sum(v, (r) => r.horas_apontadas);
    const prev = v.filter((r) => r.prevista_ate_corte);
    return { os: v.length, concluidas: v.filter((r) => r.concluida).length, atrasadas: v.filter((r) => r.atrasada).length, horas_prev_corte: hpc, horas_apontadas: ha,
      ader_horas: hpc > 0 ? ha / hpc : null, ader_exec: prev.length ? prev.filter((r) => r.concluida).length / prev.length : null };
  }, (r) => r.equipe).map(([equipe, o]) => ({ equipe, ...o })).sort((a, b) => b.horas_prev_corte - a.horas_prev_corte)
});

dash.calc('c_setor', {
  title: 'Aderência por setor',
  description: 'OS, horas previstas até o corte, horas apontadas e as duas aderências de cada setor.',
  inputs: ['c_os'],
  fn: (osRows) => d3.rollups(osRows, (v) => {
    const hpc = d3.sum(v, (r) => r.horas_prev_corte), ha = d3.sum(v, (r) => r.horas_apontadas);
    const prev = v.filter((r) => r.prevista_ate_corte);
    return { os: v.length, concluidas: v.filter((r) => r.concluida).length, atrasadas: v.filter((r) => r.atrasada).length, horas_prev_corte: hpc, horas_apontadas: ha,
      ader_horas: hpc > 0 ? ha / hpc : null, ader_exec: prev.length ? prev.filter((r) => r.concluida).length / prev.length : null };
  }, (r) => r.setor).map(([setor, o]) => ({ setor, ...o })).sort((a, b) => b.horas_prev_corte - a.horas_prev_corte)
});

dash.calc('c_curva', {
  title: 'Horas acumuladas por semana',
  description: 'Horas previstas (espalhadas por igual entre início e fim de cada OS) e horas apontadas, somadas por semana de segunda a domingo e acumuladas.',
  inputs: ['os', 'apontamento'],
  fn: (os, apontamento) => {
    const D = 86400000;
    const dia = (s) => { if (!s) return null; const t = Date.parse(String(s).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? null : t; };
    const seg = (t) => { const w = (new Date(t).getUTCDay() + 6) % 7; return t - w * D; };
    const prev = new Map(), ap = new Map();
    const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    for (const r of os) {
      const ini = dia(r.inicio_prev); if (ini == null) continue;
      const fim = Math.max(ini, dia(r.fim_prev) ?? ini);
      const n = Math.round((fim - ini) / D) + 1, hp = +r.horas_prev || 0;
      for (let i = 0; i < n; i++) add(prev, seg(ini + i * D), hp / n);
    }
    let ultima = null;
    for (const a of apontamento) {
      const t = dia(a.data); if (t == null) continue;
      add(ap, seg(t), +a.horas || 0);
      ultima = Math.max(ultima ?? t, t);
    }
    const semanas = [...new Set([...prev.keys(), ...ap.keys()])].sort((a, b) => a - b);
    if (!semanas.length) return [];
    const out = []; let pa = 0, aa = 0;
    for (let t = semanas[0]; t <= semanas[semanas.length - 1]; t += 7 * D) {
      pa += prev.get(t) || 0; aa += ap.get(t) || 0;
      out.push({ semana: new Date(t).toISOString().slice(0, 10), previsto: prev.get(t) || 0, apontado: ap.get(t) || 0,
        previsto_acum: pa, apontado_acum: ultima != null && t <= seg(ultima) ? aa : null });
    }
    return out;
  }
});

(function () {
  const { rowsOf, render, val } = window.ENT;
  const CR = window.CR = window.CR || { eq: '', st: '', sit: '' };
  const SERIE = { prev: 'var(--cds-chart-muted)', apont: dash.colors[0] };
  document.querySelectorAll('#cronograma .sw[data-serie]').forEach((s) => { s.style.background = SERIE[s.getAttribute('data-serie')]; });
  const corSit = { 'Concluída': 'var(--color-ok)', 'Atrasada': 'var(--cds-chart-status-critical)', 'Em andamento': dash.colors[0], 'Não iniciada': 'var(--cds-chart-muted)' };

  dash.onData(() => {
    const d = dash.data('os');
    const tem = d.status === 'ok' && d.data.length > 0;
    document.querySelectorAll('#cr-vazio').forEach((el) => { el.hidden = d.status === 'loading' || tem; });
  });

  [['cr-t-corte', 'corte', fDataL], ['cr-t-ah', 'ader_horas', fPct], ['cr-t-ae', 'ader_exec', fPct], ['cr-t-atr', 'atrasadas', fInt],
   ['cr-k-os', 'os', fInt], ['cr-k-concl', 'concluidas', fInt], ['cr-k-hpc', 'horas_prev_corte', fH], ['cr-k-hp', 'horas_prev', fH],
   ['cr-k-ha', 'horas_apontadas', fH], ['cr-k-hf', 'horas_fora', fH], ['cr-k-ah', 'ader_horas', fPct], ['cr-k-ae', 'ader_exec', fPct],
   ['cr-k-oc', 'os_prev_concl', fInt], ['cr-k-op', 'os_prev_corte', fInt]].forEach(([n, f, fmt]) => dash.draw(n, val('c_kpi', f, fmt)));

  const aderCls = (v) => v == null ? null : v < 0.8 ? 'bad' : v < 0.95 ? 'warn' : 'good';
  const grpCols = (k) => [{ k }, { k: 'os', n: 1, f: fInt }, { k: 'concluidas', n: 1, f: fInt }, { k: 'horas_prev_corte', n: 1, f: fH }, { k: 'horas_apontadas', n: 1, f: fH },
    { k: 'ader_horas', n: 1, f: fPct, cls: aderCls }, { k: 'ader_exec', n: 1, f: fPct, cls: aderCls }];
  dash.draw('cr-eq-rows', (tb) => {
    const cols = grpCols('equipe'); const rows = rowsOf(tb, 'c_equipe', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.equipe, 'Sem OS carregadas.');
  });
  dash.draw('cr-st-rows', (tb) => {
    const cols = grpCols('setor'); const rows = rowsOf(tb, 'c_setor', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.setor, 'Sem OS carregadas.');
  });

  function lista() {
    const d = dash.data('c_os');
    if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    const ord = { 'Atrasada': 0, 'Em andamento': 1, 'Não iniciada': 2, 'Concluída': 3 };
    return d.data.filter((r) => (!CR.eq || r.equipe === CR.eq) && (!CR.st || r.setor === CR.st) && (!CR.sit || r.situacao === CR.sit))
      .sort((a, b) => ord[a.situacao] - ord[b.situacao] || String(a.fim_prev).localeCompare(String(b.fim_prev)));
  }
  const refresh = () => ['cr-tb-lista', 'cr-n-lista', 'cr-f-eq', 'cr-f-st'].forEach((n) => dash.draw(n));
  function filtro(name, campo, todos) {
    dash.draw(name, (sel) => {
      const d = dash.data('c_os');
      const nomes = d.status === 'ok' && Array.isArray(d.data) ? Array.from(new Set(d.data.map((r) => r[campo]))).sort() : [];
      sel.replaceChildren(new Option(todos, ''), ...nomes.map((n) => new Option(n, n)));
      sel.value = CR[campo === 'equipe' ? 'eq' : 'st'];
      sel.onchange = () => { CR[campo === 'equipe' ? 'eq' : 'st'] = sel.value; refresh(); };
    });
  }
  filtro('cr-f-eq', 'equipe', 'Todas as equipes');
  filtro('cr-f-st', 'setor', 'Todos os setores');
  document.querySelectorAll('#cr-f-sit').forEach((sel) => {
    sel.value = CR.sit;
    sel.addEventListener('change', () => { CR.sit = sel.value; refresh(); });
  });
  dash.draw('cr-n-lista', (el) => {
    const l = lista();
    el.textContent = l ? fInt(l.length) + ' OS · ' + fH(d3.sum(l, (r) => r.horas_prev)) + ' h previstas' : '—';
  });
  dash.draw('cr-tb-lista', (tb) => {
    const cols = [{ k: 'os', nw: 1 }, { k: 'descricao' }, { k: 'equipamento' }, { k: 'setor', nw: 1 }, { k: 'equipe', nw: 1 }, { k: 'status', nw: 1 },
      { k: 'inicio_prev', nw: 1, f: fData }, { k: 'fim_prev', nw: 1, f: fData }, { k: 'horas_prev', n: 1, f: fNum }, { k: 'horas_apontadas', n: 1, f: fNum },
      { k: 'situacao', sw: (r) => corSit[r.situacao] }];
    const rows = rowsOf(tb, 'c_os', cols.length); if (!rows) return;
    render(tb, lista(), cols, (r) => r.os, rows.length ? 'Nenhuma OS com estes filtros.' : 'Sem OS carregadas.');
  });

  dash.draw('cr-ch-curva', (el) => {
    const d = dash.data('c_curva');
    if (!ENT.estado(el, d, 'A curva aparece quando as OS e o apontamento forem carregados.')) return;
    const rows = d.data.map((r) => ({ ...r, t: Date.parse(r.semana + 'T00:00:00Z') }));
    const W = el.clientWidth || 400, H = 260, T = 14, B = 26, R = 12;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Horas acumuladas por semana, previstas e apontadas');
    const ymax = d3.max(rows, (r) => Math.max(r.previsto_acum, r.apontado_acum || 0)) || 1;
    const y = d3.scaleLinear().domain([0, ymax]).nice().range([H - B, T]);
    const ticks = y.ticks(5);
    const meas = svg.append('g'); const Lw = d3.max(ticks, (t) => meas.append('text').text(fH(t)).node().getComputedTextLength()) || 30; meas.remove();
    const L = Lw + 10;
    const x = d3.scaleUtc().domain(d3.extent(rows, (r) => r.t)).range([L + 16, W - R - 16]);
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', L).attr('x2', W - R).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', L - 6).attr('y', y).attr('dy', '0.35em').attr('text-anchor', 'end').text(fH);
    const fmtX = d3.utcFormat('%d/%m');
    const nx = Math.max(2, Math.floor((W - L) / 70));
    const step = Math.max(1, Math.ceil(rows.length / nx));
    svg.append('g').selectAll('text').data(rows.filter((r, i) => i % step === 0)).join('text').attr('x', (r) => x(r.t)).attr('y', H - 8).attr('text-anchor', 'middle').text((r) => fmtX(new Date(r.t)));
    const line = (f) => d3.line().defined((r) => f(r) != null).x((r) => x(r.t)).y((r) => y(f(r)));
    svg.append('path').datum(rows).attr('d', line((r) => r.previsto_acum)).style('fill', 'none').style('stroke', SERIE.prev).style('stroke-width', 2).style('stroke-dasharray', '5 4');
    svg.append('path').datum(rows).attr('d', line((r) => r.apontado_acum)).style('fill', 'none').style('stroke', SERIE.apont).style('stroke-width', 2.5);
    const tip = ENT.tip(el);
    const guia = svg.append('line').attr('y1', T).attr('y2', H - B).style('stroke', 'var(--cds-chart-reference)').style('display', 'none');
    svg.append('rect').attr('x', L).attr('y', 0).attr('width', W - R - L).attr('height', H).style('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [mx] = d3.pointer(ev);
        const i = d3.minIndex(rows, (r) => Math.abs(x(r.t) - mx)); const r = rows[i];
        guia.attr('x1', x(r.t)).attr('x2', x(r.t)).style('display', null);
        tip.show(ev, ['Semana de ' + fDataL(r.semana), 'Previsto acumulado: ' + fH(r.previsto_acum) + ' h', 'Apontado acumulado: ' + (r.apontado_acum == null ? '—' : fH(r.apontado_acum) + ' h'),
          'Na semana: ' + fH(r.previsto) + ' h previstas · ' + fH(r.apontado) + ' h apontadas']);
      })
      .on('mouseleave', () => { guia.style('display', 'none'); tip.hide(); });
  });
})();
})();
