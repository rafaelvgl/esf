/* publicado do painel */
(function () {
// Planejamento da entressafra: serviços (atividades) × mão de obra (alocação e exceções)
window.PLAN = (function () {
  const JORN = 530; // minutos de um dia a 100% (8h50), como no relatório de exceções
  // Correções combinadas com a gerência (13/12/2026) enquanto o sistema não é corrigido.
  // Decisão 13/12: quem veio no relatório com a jornada calculada sobre 8:00 (ex.: 85% = 6:48)
  // passa a ter a mesma base dos demais, 8:50 (85% = 7:30). Regra geral, sem nomes no código.
  const JORNADA_CORRIGIDA = (a) => { const p = +a.pct, m = +a.min; if (!(p > 0) || !(m > 1)) return null; const b8 = Math.floor(p / 100 * 480), b = Math.floor(p / 100 * JORN); return (b8 !== b && Math.abs(m - b8) <= 1) ? b : null; };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const motivoDe = (x) => { const u = norm(x); return u.includes('FERIAS') ? 'Férias' : (u.includes('NATAL') || u.includes('ANO NO')) ? 'Feriado' : String(x || 'Outro'); };
  const mapaEquipes = (equipes) => new Map(equipes.map((e) => [e.equipe, e]));
  const setorDe = (m, t) => (m.get(t) || {}).setor || 'Terceiros e outras equipes';
  // Feriados gerais: dias em que alguma exceção é Natal ou Ano Novo (a "véspera" sozinha não conta)
  const feriadosGerais = (excecoes) => new Set(excecoes.filter((e) => { const u = norm(e.excecao || e.motivo).trim(); return u.includes('NATAL') || u === 'ANO NOVO'; }).map((e) => e.data));

  // Um registro por pessoa e dia, com as horas do arquivo e as horas disponíveis já corrigidas
  function pessoaDia(alocacao, excecoes, equipes, feriadosTodos) {
    const m = mapaEquipes(equipes);
    const exc = new Map();
    excecoes.forEach((e) => { const k = e.mat + '|' + e.data; if (!exc.has(k)) exc.set(k, motivoDe(e.motivo || e.excecao)); });
    const feriados = feriadosGerais(excecoes);
    return alocacao.map((a) => {
      const k = a.mat + '|' + a.data;
      let motivo = exc.get(k) || '';
      if (!motivo && feriadosTodos && feriados.has(a.data)) motivo = 'Feriado';
      const minArq = +a.min || 0;
      const corr = JORNADA_CORRIGIDA(a);
      const minBase = corr != null ? corr : minArq;
      return {
        mat: String(a.mat), nome: a.nome, equipe: a.equipe, setor: setorDe(m, a.equipe), data: a.data, pct: +a.pct || 0,
        min_arq: minArq, min_disp: motivo ? 0 : Math.max(0, minBase), motivo, no_arquivo: exc.has(k), corrigido: corr != null && !motivo ? 1 : 0
      };
    });
  }

  function diasUteis(pdia, excecoes, feriadosTodos) {
    const feriados = feriadosGerais(excecoes);
    return Array.from(new Set(pdia.map((r) => r.data))).sort().filter((d) => !(feriadosTodos && feriados.has(d)));
  }

  // Programa as atividades de cada equipe na ordem de execução, consumindo as horas disponíveis do dia
  function programar(pdia, atividades, equipes, excecoes, feriadosTodos) {
    const m = mapaEquipes(equipes);
    const datas = Array.from(new Set(pdia.map((r) => r.data))).sort();
    const uteis = diasUteis(pdia, excecoes, feriadosTodos);
    const cap = d3.rollup(pdia, (v) => d3.sum(v, (r) => r.min_disp) / 60, (r) => r.equipe, (r) => r.data);
    const porEq = d3.group(atividades, (a) => a.equipe);
    const dia = []; const ativ = [];
    const equipesTodas = Array.from(new Set([...cap.keys(), ...porEq.keys()])).sort();
    for (const eq of equipesTodas) {
      const lista = (porEq.get(eq) || []).slice().sort((a, b) => (a.sq - b.sq) || String(a.atividade).localeCompare(String(b.atividade)));
      const demanda = d3.sum(lista, (a) => a.total_min) / 60;
      const c = cap.get(eq);
      const setor = setorDe(m, eq);
      const temCap = c && d3.sum(c.values()) > 0;
      const dias = temCap ? datas : uteis;
      const capDia = (d) => temCap ? (c.get(d) || 0) : (dias.length ? demanda / dias.length : 0);
      let i = 0, resto = lista.length ? lista[0].total_min / 60 : 0, ini = null;
      const marca = (a, de, ate) => ativ.push({
        atividade: a.atividade, descricao: a.descricao, sq: a.sq, equipe: eq, setor, equipamento: a.equipamento || '', mis: a.mis || '',
        horas: a.total_min / 60, qt: a.qt, treinamento: a.treinamento ? 1 : 0, inicio: de, fim: ate, sem_alocacao: temCap ? 0 : 1
      });
      for (const d of dias) {
        const k = capDia(d);
        let livre = k, feito = 0;
        while (i < lista.length && livre > 1e-9) {
          if (ini == null) ini = d;
          const usa = Math.min(livre, resto);
          livre -= usa; resto -= usa; feito += usa;
          if (resto <= 1e-9) { marca(lista[i], ini, d); i++; ini = null; resto = i < lista.length ? lista[i].total_min / 60 : 0; }
        }
        dia.push({ data: d, equipe: eq, setor, cap: k, prev: feito });
      }
      for (; i < lista.length; i++) { marca(lista[i], ini, null); ini = null; }
    }
    return { dia, ativ };
  }

  // Decisão da gerência (13/12/2026): Natal e Ano Novo (25/12, 31/12 e 01/01) parados para todos.
  const feriadosTodos = () => true;
  const hm = (m) => { const s = m < 0 ? '-' : ''; m = Math.abs(Math.round(m)); return s + Math.floor(m / 60).toLocaleString('pt-BR') + ':' + String(m % 60).padStart(2, '0'); };
  return { JORN, JORNADA_CORRIGIDA, hm, motivoDe, pessoaDia, programar, feriadosTodos, diasUteis, feriadosGerais };
})();

dash.calc('p_pdia', {
  title: 'Disponibilidade por pessoa e dia',
  description: 'Cada pessoa da alocação em cada dia útil, com as horas do relatório e as horas disponíveis: zero nos dias de férias e feriado, e nunca negativas.',
  inputs: ['alocacao', 'excecoes', 'equipes'],
  fn: (alocacao, excecoes, equipes) => PLAN.pessoaDia(alocacao, excecoes, equipes, PLAN.feriadosTodos())
});

dash.calc('p_dia', {
  title: 'Curva S prevista por equipe e dia',
  description: 'Horas disponíveis e horas de serviço programadas por equipe em cada dia. As atividades entram na ordem de execução até esgotar as horas do dia. Equipes sem alocação têm as horas espalhadas por igual nos dias úteis.',
  inputs: ['p_pdia', 'atividades', 'equipes', 'excecoes'],
  fn: (pdia, atividades, equipes, excecoes) => PLAN.programar(pdia, atividades, equipes, excecoes, PLAN.feriadosTodos()).dia
});

dash.calc('p_ativ', {
  title: 'Atividades programadas',
  description: 'Cada atividade da relação do José com início e fim previstos pela programação por equipe. Sem fim quando a equipe não tem horas suficientes até 15/02.',
  inputs: ['p_pdia', 'atividades', 'equipes', 'excecoes'],
  fn: (pdia, atividades, equipes, excecoes) => PLAN.programar(pdia, atividades, equipes, excecoes, PLAN.feriadosTodos()).ativ
});

dash.calc('p_equipe', {
  title: 'Horas por equipe',
  description: 'Por equipe: pessoas, horas do relatório de alocação, horas disponíveis corrigidas, horas de serviço, saldo e dia em que o serviço termina pela programação.',
  inputs: ['p_pdia', 'p_ativ', 'equipes'],
  fn: (pdia, ativ, equipes) => {
    const pe = d3.group(pdia, (r) => r.equipe);
    const ae = d3.group(ativ, (r) => r.equipe);
    return equipes.map((e) => {
      const p = pe.get(e.equipe) || []; const a = ae.get(e.equipe) || [];
      const disp = d3.sum(p, (r) => r.min_disp) / 60; const serv = d3.sum(a, (r) => r.horas);
      const abertas = a.filter((r) => !r.fim).length;
      const fim = abertas ? null : d3.max(a, (r) => r.fim) || null;
      return {
        equipe: e.equipe, nome: e.nome || '', setor: e.setor, pessoas: new Set(p.map((r) => r.mat)).size,
        h_arquivo: d3.sum(p, (r) => r.min_arq) / 60, h_disp: disp, h_servico: serv,
        h_trein: d3.sum(a.filter((r) => r.treinamento), (r) => r.horas), atividades: a.length,
        saldo: p.length ? disp - serv : null, termino: fim, abertas,
        situacao: !p.length ? 'Sem alocação' : abertas ? 'Falta mão de obra' : 'Fecha no prazo'
      };
    }).filter((r) => r.pessoas || r.atividades);
  }
});

dash.calc('p_setor', {
  title: 'Horas por setor',
  description: 'As equipes somadas por setor (pelo prefixo do código da equipe).',
  inputs: ['p_equipe', 'p_pdia'],
  fn: (eq, pdia) => d3.rollups(eq, (v) => {
    const comAloc = v.filter((r) => r.pessoas);
    const qs = new Set(v.map((r) => r.equipe));
    return {
      equipes: v.length, pessoas: new Set(pdia.filter((r) => qs.has(r.equipe)).map((r) => r.mat)).size, h_arquivo: d3.sum(v, (r) => r.h_arquivo), h_disp: d3.sum(v, (r) => r.h_disp),
      h_servico: d3.sum(v, (r) => r.h_servico), h_servico_aloc: d3.sum(comAloc, (r) => r.h_servico),
      saldo: comAloc.length ? d3.sum(comAloc, (r) => r.h_disp) - d3.sum(comAloc, (r) => r.h_servico) : null,
      falta: v.filter((r) => r.situacao === 'Falta mão de obra').length
    };
  }, (r) => r.setor).map(([setor, o]) => ({ setor, ...o })).sort((a, b) => b.h_servico - a.h_servico)
});

dash.calc('p_kpi', {
  title: 'Resumo do planejamento',
  description: 'Totais de horas de serviço, horas disponíveis das equipes próprias, saldo e equipes que não fecham no prazo.',
  inputs: ['p_equipe', 'p_pdia'],
  fn: (eq, pdia) => {
    const prop = eq.filter((r) => r.pessoas);
    const datas = pdia.map((r) => r.data).sort();
    return [{
      atividades: d3.sum(eq, (r) => r.atividades), h_servico: d3.sum(eq, (r) => r.h_servico),
      h_servico_prop: d3.sum(prop, (r) => r.h_servico), h_servico_terc: d3.sum(eq.filter((r) => !r.pessoas), (r) => r.h_servico),
      h_arquivo: d3.sum(prop, (r) => r.h_arquivo), h_disp: d3.sum(prop, (r) => r.h_disp),
      saldo: d3.sum(prop, (r) => r.h_disp) - d3.sum(prop, (r) => r.h_servico),
      pessoas: new Set(pdia.map((r) => r.mat)).size, equipes_prop: prop.length,
      falta: prop.filter((r) => r.situacao === 'Falta mão de obra').length,
      de: datas[0] || null, ate: datas[datas.length - 1] || null
    }];
  }
});

dash.calc('p_pessoa', {
  title: 'Disponibilidade por pessoa',
  description: 'Cada funcionário com o percentual alocado, os dias úteis, os dias de férias e de feriado, as horas do relatório e as horas disponíveis corrigidas.',
  inputs: ['p_pdia'],
  fn: (pdia) => d3.rollups(pdia, (v) => {
    const r0 = v[0];
    const jor = Math.floor(r0.pct / 100 * PLAN.JORN);
    const dif = v.filter((r) => !r.motivo && Math.abs(r.min_arq - jor) > 2).length;
    const neg = v.filter((r) => r.min_arq < 0).length;
    const obs = [neg ? neg + ' dia(s) com horas negativas no relatório' : '', dif ? dif + ' dia(s) com jornada diferente de ' + Math.floor(jor / 60) + 'h' + String(jor % 60).padStart(2, '0') : ''].filter(Boolean).join('; ');
    return {
      mat: r0.mat, nome: r0.nome, equipe: Array.from(new Set(v.map((r) => r.equipe))).sort().join(', '), setor: r0.setor, pct: r0.pct,
      dias: v.length, dias_ferias: v.filter((r) => r.motivo === 'Férias').length, dias_feriado: v.filter((r) => r.motivo === 'Feriado').length,
      h_arquivo: d3.sum(v, (r) => r.min_arq) / 60, h_disp: d3.sum(v, (r) => r.min_disp) / 60, obs
    };
  }, (r) => r.mat).map(([, o]) => o).sort((a, b) => a.setor.localeCompare(b.setor) || a.equipe.localeCompare(b.equipe) || a.nome.localeCompare(b.nome))
});

dash.calc('p_exc', {
  title: 'Exceções e treinamentos',
  description: 'Períodos em que cada funcionário fica fora do serviço (férias e feriados, do relatório de exceções) e os treinamentos da relação de atividades, por equipe.',
  inputs: ['p_pdia', 'p_ativ'],
  fn: (pdia, ativ) => {
    const out = [];
    const dias = Array.from(new Set(pdia.map((r) => r.data))).sort();
    const pos = new Map(dias.map((d, i) => [d, i]));
    const grupos = d3.groups(pdia.filter((r) => r.motivo), (r) => r.mat + '|' + r.equipe + '|' + r.motivo);
    for (const [, v] of grupos) {
      v.sort((a, b) => a.data.localeCompare(b.data));
      let ini = v[0], ant = v[0], n = 1, h = (ini.pct / 100) * PLAN.JORN / 60;
      const fecha = () => out.push({ chave: ini.mat + '|' + ini.equipe + '|' + ini.motivo + '|' + ini.data, nome: ini.nome, equipe: ini.equipe, setor: ini.setor, motivo: ini.motivo, de: ini.data, ate: ant.data, dias: n, horas: h });
      for (let i = 1; i < v.length; i++) {
        const r = v[i];
        if (pos.get(r.data) === pos.get(ant.data) + 1) { ant = r; n++; h += (r.pct / 100) * PLAN.JORN / 60; }
        else { fecha(); ini = r; ant = r; n = 1; h = (r.pct / 100) * PLAN.JORN / 60; }
      }
      fecha();
    }
    ativ.filter((a) => a.treinamento).forEach((a) => out.push({
      chave: 'T|' + a.equipe + '|' + a.atividade, nome: 'Equipe toda (' + a.qt + ' pessoa' + (a.qt > 1 ? 's' : '') + ')', equipe: a.equipe, setor: a.setor,
      motivo: 'Treinamento', de: a.inicio, ate: a.fim, dias: null, horas: a.horas
    }));
    return out.sort((a, b) => String(a.de).localeCompare(String(b.de)) || a.nome.localeCompare(b.nome));
  }
});

dash.calc('p_erros', {
  title: 'Conferência do relatório de alocação',
  description: 'Somas por equipe conferidas contra os totais do relatório, os pontos em que o cálculo das horas não fecha e o que foi decidido para cada um.',
  inputs: ['alocacao', 'excecoes', 'equipes'],
  fn: (alocacao, excecoes, equipes) => {
    const out = [];
    const hm = PLAN.hm;
    const soma = d3.rollup(alocacao, (v) => d3.sum(v, (r) => +r.min), (r) => r.equipe);
    const comTot = equipes.filter((e) => e.total_arquivo_min != null);
    const difs = comTot.filter((e) => (soma.get(e.equipe) || 0) !== e.total_arquivo_min);
    const tot = d3.sum(alocacao, (r) => +r.min);
    out.push({ id: 'somas', ok: difs.length ? 0 : 1, item: 'Somatória por equipe e total geral',
      detalhe: difs.length ? difs.length + ' equipe(s) com total diferente da soma das linhas: ' + difs.map((e) => e.equipe).join(', ') : 'As ' + comTot.length + ' equipes batem com a soma das linhas, e o total geral dá ' + hm(tot) + '.', decisao: '', impacto: null });
    const dec = d3.sum(alocacao, (r) => { const m = Math.abs(+r.min); const v = Math.floor(m / 60) + (m % 60) / 100; return r.min < 0 ? -v : v; });
    out.push({ id: 'formato', ok: 1, item: 'Horas em formato h.mm', detalhe: 'O relatório escreve 7.30 para 7h30. Somada como número decimal, a coluna daria ' + LOC.format(',.0f')(dec) + ' em vez de ' + hm(tot) + '.', decisao: 'Ler 7.30 como 7h30 e mostrar tudo em HH:MM.', impacto: null });
    const exc = new Set(excecoes.map((e) => e.mat + '|' + e.data));
    const neg = alocacao.filter((r) => +r.min < 0);
    if (neg.length) out.push({ id: 'neg', ok: 1, item: 'Horas negativas em dias de férias', detalhe: neg.length + ' dias aparecem com horas negativas (−0:01 e −1:20 na instrumentação) em vez de zero, tirando ' + hm(-d3.sum(neg, (r) => +r.min)) + ' da soma.', decisao: 'Voltar a zero.', impacto: -d3.sum(neg, (r) => +r.min) / 60 });
    const sobra = alocacao.filter((r) => +r.min > 0 && exc.has(r.mat + '|' + r.data));
    if (sobra.length) out.push({ id: 'sobra', ok: 1, item: 'Dias de exceção com horas sobrando', detalhe: sobra.length + ' dias de feriado ou férias ainda mostram ' + hm(d3.sum(sobra, (r) => +r.min)) + ' alocadas.', decisao: 'Desconsiderar, é muito pouco. Esses dias ficam com zero.', impacto: -d3.sum(sobra, (r) => +r.min) / 60 });
    const fer = Array.from(PLAN.feriadosGerais(excecoes)).sort();
    fer.forEach((d) => {
      const al = alocacao.filter((r) => r.data === d);
      const sem = al.filter((r) => !exc.has(r.mat + '|' + r.data) && +r.min > 0);
      if (!sem.length) return;
      const porEq = d3.groups(sem, (r) => r.equipe).sort((x, y) => x[0].localeCompare(y[0]));
      out.push({ id: 'fer' + d, ok: 1, item: 'Alocados no feriado de ' + fDataL(d), detalhe: sem.length + ' de ' + al.length + ' pessoas alocadas nesse dia não têm a exceção de feriado (' + hm(d3.sum(sem, (r) => +r.min)) + '). ' + porEq.map(([eq, v]) => eq + ': ' + v.map((r) => r.nome).sort().join(', ')).join('. ') + '.', decisao: 'Feriado para todos: as horas saem da disponibilidade. Corrigir no sistema.', impacto: -d3.sum(sem, (r) => +r.min) / 60 });
    });
    const cont = d3.rollup(excecoes, (v) => v.length, (e) => e.mat + '|' + e.data);
    const dup = Array.from(cont).filter(([, n]) => n > 1);
    if (dup.length) out.push({ id: 'dup', ok: 1, item: 'Exceções lançadas em dobro', detalhe: dup.length + ' pessoa-dia têm a mesma exceção lançada mais de uma vez (' + d3.sum(dup, ([, n]) => n - 1) + ' linhas a mais).', decisao: 'Não muda a alocação. Ajustar no sistema.', impacto: null });
    const corr = PLAN.JORNADA_CORRIGIDA;
    const jornDif = d3.rollups(alocacao.filter((r) => +r.min > 1 && !exc.has(r.mat + '|' + r.data) && Math.abs(+r.min - Math.floor(r.pct / 100 * PLAN.JORN)) > 2), (v) => v, (r) => r.mat);
    jornDif.forEach(([mat, v]) => {
      const r0 = v[0]; const fixo = corr(r0);
      const uteis = fixo != null ? v.filter((r) => !fer.includes(r.data)) : v;
      out.push({ id: 'jorn' + mat, ok: fixo != null ? 1 : 0, item: 'Jornada diferente do resto da equipe', detalhe: r0.nome + ' (' + r0.equipe + '): ' + v.length + ' dias com ' + hm(+r0.min) + ' por dia. Os demais com ' + LOC.format(',.0f')(r0.pct) + '% têm ' + hm(Math.floor(r0.pct / 100 * PLAN.JORN)) + ' (8:50 × ' + LOC.format(',.0f')(r0.pct) + '%).',
        decisao: fixo != null ? 'Corrigido na análise para ' + hm(fixo) + ' por dia trabalhado. O sistema será corrigido depois.' : '', impacto: fixo != null ? d3.sum(uteis, (r) => fixo - +r.min) / 60 : null });
    });
    // Efeito líquido: horas disponíveis das equipes próprias contra a soma do relatório
    const pdia = PLAN.pessoaDia(alocacao, excecoes, equipes, true);
    const prop = new Set(equipes.filter((e) => e.propria).map((e) => e.equipe));
    const arq = d3.sum(alocacao.filter((r) => prop.has(r.equipe)), (r) => +r.min);
    const disp = d3.sum(pdia.filter((r) => prop.has(r.equipe)), (r) => r.min_disp);
    out.push({ id: 'liquido', ok: 1, item: 'Efeito líquido nas equipes próprias', detalhe: 'Soma do relatório: ' + hm(arq) + '. Disponível depois dos ajustes: ' + hm(disp) + '.', decisao: '', impacto: (disp - arq) / 60 });
    return out;
  }
});

(function () {
  const { rowsOf, render, val } = window.ENT;
  const CRP = window.CRP = window.CRP || { st: '', eq: '', mot: '', busca: '' };
  const fHm = (h) => h == null ? '' : PLAN.hm(h * 60);
  const filtra = (r) => (!CRP.st || r.setor === CRP.st) && (!CRP.eq || r.equipe === CRP.eq);
  const SERIE = { prev: dash.colors[0], cap: 'var(--cds-chart-muted)', dem: 'var(--cds-chart-status-critical)' };
  document.querySelectorAll('#cronograma .sw[data-pserie]').forEach((s) => { s.style.background = SERIE[s.getAttribute('data-pserie')]; });

  [['p-t-serv', 'h_servico', fHm], ['p-t-ativ', 'atividades', fInt], ['p-t-disp', 'h_disp', fHm], ['p-t-falta', 'falta', fInt], ['p-t-de', 'de', fDataL], ['p-t-ate', 'ate', fDataL],
   ['p-k-serv', 'h_servico', fHm], ['p-k-sprop', 'h_servico_prop', fHm], ['p-k-sterc', 'h_servico_terc', fHm], ['p-k-disp', 'h_disp', fHm], ['p-k-arq', 'h_arquivo', fHm],
   ['p-k-saldo', 'saldo', fHm], ['p-k-pess', 'pessoas', fInt], ['p-k-eqp', 'equipes_prop', fInt], ['p-k-falta', 'falta', fInt]].forEach(([n, f, fmt]) => dash.draw(n, val('p_kpi', f, fmt)));

  const refresh = () => ['p-f-st', 'p-f-eq', 'p-ch-curva', 'p-n-curva', 'p-tb-eq', 'p-tb-pess', 'p-tb-exc', 'p-n-exc', 'p-tb-ativ', 'p-n-ativ'].forEach((n) => dash.draw(n));
  dash.draw('p-f-st', (sel) => {
    const d = dash.data('p_equipe');
    const nomes = d.status === 'ok' && Array.isArray(d.data) ? Array.from(new Set(d.data.map((r) => r.setor))).sort() : [];
    sel.replaceChildren(new Option('Todos os setores', ''), ...nomes.map((n) => new Option(n, n)));
    sel.value = CRP.st;
    sel.onchange = () => { CRP.st = sel.value; CRP.eq = ''; refresh(); };
  });
  dash.draw('p-f-eq', (sel) => {
    const d = dash.data('p_equipe');
    const rows = d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => !CRP.st || r.setor === CRP.st) : [];
    sel.replaceChildren(new Option('Todas as equipes', ''), ...rows.sort((a, b) => a.equipe.localeCompare(b.equipe)).map((r) => new Option(r.equipe + (r.nome ? ' · ' + r.nome : ''), r.equipe)));
    sel.value = CRP.eq;
    sel.onchange = () => { CRP.eq = sel.value; refresh(); };
  });
  document.querySelectorAll('#p-f-mot').forEach((sel) => {
    sel.value = CRP.mot;
    sel.addEventListener('change', () => { CRP.mot = sel.value; refresh(); });
  });
  document.querySelectorAll('#p-f-busca').forEach((inp) => {
    inp.value = CRP.busca;
    inp.addEventListener('input', () => { CRP.busca = inp.value; dash.draw('p-tb-ativ'); dash.draw('p-n-ativ'); });
  });

  function serie() {
    const d = dash.data('p_dia');
    if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    const rows = d.data.filter(filtra);
    const por = d3.rollups(rows, (v) => ({ prev: d3.sum(v, (r) => r.prev) }), (r) => r.data).sort((a, b) => a[0].localeCompare(b[0]));
    const e = dash.data('p_equipe');
    const eqs = e.status === 'ok' && Array.isArray(e.data) ? e.data.filter(filtra) : [];
    const dem = d3.sum(eqs, (r) => r.h_servico);
    const capProp = new Set(eqs.filter((r) => r.pessoas).map((r) => r.equipe));
    const capDia = d3.rollup(rows.filter((r) => capProp.has(r.equipe)), (v) => d3.sum(v, (r) => r.cap), (r) => r.data);
    let ap = 0, ac = 0;
    const s = por.map(([data, o]) => { ap += o.prev; ac += capDia.get(data) || 0; return { data, t: Date.parse(data + 'T00:00:00Z'), prev: o.prev, prev_acum: ap, cap_acum: ac }; });
    return { s, dem, temCap: capProp.size > 0 };
  }
  dash.draw('p-n-curva', (el) => {
    const x = serie();
    if (!x) { el.textContent = '—'; return; }
    const ult = x.s[x.s.length - 1];
    const fimPrev = x.s.find((r) => r.prev_acum >= x.dem - 0.5);
    el.textContent = !x.s.length ? 'Sem dados para este filtro.' :
      fHm(x.dem) + ' de serviço' + (x.temCap ? ' e ' + fHm(ult.cap_acum) + ' disponíveis' : '') + '. ' +
      (fimPrev ? 'Pelo plano, termina em ' + fDataL(fimPrev.data) + '.' : 'Até ' + fDataL(ult.data) + ' ficam ' + fHm(x.dem - ult.prev_acum) + ' sem mão de obra (' + fPct((x.dem - ult.prev_acum) / x.dem) + ' do serviço).');
  });
  dash.draw('p-ch-curva', (el) => {
    const d = dash.data('p_dia');
    if (!ENT.estado(el, d, 'Sem dados de planejamento.')) return;
    const x = serie(); const rows = x.s;
    if (!rows.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'Sem dados para este filtro.'; el.replaceChildren(p); return; }
    const W = el.clientWidth || 400, H = 300, T = 16, B = 26, R = 46;
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Curva S prevista: horas de serviço acumuladas, horas disponíveis acumuladas e total de serviço');
    const ymax = Math.max(x.dem, d3.max(rows, (r) => Math.max(r.prev_acum, r.cap_acum))) || 1;
    const y = d3.scaleLinear().domain([0, ymax]).nice().range([H - B, T]);
    const ticks = y.ticks(5);
    const meas = svg.append('g'); const Lw = d3.max(ticks, (t) => meas.append('text').text(fH(t)).node().getComputedTextLength()) || 30; meas.remove();
    const L = Lw + 10;
    const xs = d3.scaleUtc().domain(d3.extent(rows, (r) => r.t)).range([L + 8, W - R]);
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', L).attr('x2', W - R).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', L - 6).attr('y', y).attr('dy', '0.35em').attr('text-anchor', 'end').text(fH);
    const fmtX = d3.utcFormat('%d/%m');
    const nx = Math.max(2, Math.floor((W - L) / 64)); const step = Math.max(1, Math.ceil(rows.length / nx));
    svg.append('g').selectAll('text').data(rows.filter((r, i) => i % step === 0)).join('text').attr('x', (r) => xs(r.t)).attr('y', H - 8).attr('text-anchor', 'middle').text((r) => fmtX(new Date(r.t)));
    svg.append('line').attr('x1', L).attr('x2', W - R).attr('y1', y(x.dem)).attr('y2', y(x.dem)).style('stroke', SERIE.dem).style('stroke-dasharray', '2 3').style('stroke-width', 1.5);
    svg.append('text').attr('x', W - R + 4).attr('y', y(x.dem)).attr('dy', '0.35em').text('100%');
    const line = (f) => d3.line().x((r) => xs(r.t)).y((r) => y(f(r)));
    if (x.temCap) svg.append('path').datum(rows).attr('d', line((r) => r.cap_acum)).style('fill', 'none').style('stroke', SERIE.cap).style('stroke-width', 2).style('stroke-dasharray', '5 4');
    svg.append('path').datum(rows).attr('d', line((r) => r.prev_acum)).style('fill', 'none').style('stroke', SERIE.prev).style('stroke-width', 2.5);
    const ult = rows[rows.length - 1];
    svg.append('text').attr('x', W - R + 4).attr('y', y(ult.prev_acum)).attr('dy', '0.35em').text(fPct(x.dem ? ult.prev_acum / x.dem : null));
    const tip = ENT.tip(el);
    const guia = svg.append('line').attr('y1', T).attr('y2', H - B).style('stroke', 'var(--cds-chart-reference)').style('display', 'none');
    svg.append('rect').attr('x', L).attr('y', 0).attr('width', W - R - L).attr('height', H).style('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [mx] = d3.pointer(ev);
        const r = rows[d3.minIndex(rows, (q) => Math.abs(xs(q.t) - mx))];
        guia.attr('x1', xs(r.t)).attr('x2', xs(r.t)).style('display', null);
        tip.show(ev, [fDataL(r.data), 'Serviço previsto acumulado: ' + fHm(r.prev_acum) + ' (' + fPct(x.dem ? r.prev_acum / x.dem : null) + ')',
          x.temCap ? 'Horas disponíveis acumuladas: ' + fHm(r.cap_acum) : 'Equipes sem alocação: horas espalhadas por igual',
          'No dia: ' + fHm(r.prev) + ' de serviço']);
      })
      .on('mouseleave', () => { guia.style('display', 'none'); tip.hide(); });
  });

  const sitCls = (v) => v === 'Falta mão de obra' ? 'bad' : v === 'Sem alocação' ? 'warn' : 'good';
  const saldoCls = (v) => v == null ? null : v < 0 ? 'bad' : 'good';
  dash.draw('p-tb-st', (tb) => {
    const cols = [{ k: 'setor' }, { k: 'pessoas', n: 1, f: fInt }, { k: 'h_arquivo', n: 1, f: fHm }, { k: 'h_disp', n: 1, f: fHm }, { k: 'h_servico', n: 1, f: fHm }, { k: 'saldo', n: 1, f: fHm, cls: saldoCls }, { k: 'falta', n: 1, f: fInt }];
    const rows = rowsOf(tb, 'p_setor', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.setor, 'Sem dados.');
  });
  dash.draw('p-tb-eq', (tb) => {
    const cols = [{ k: 'equipe', nw: 1 }, { k: 'nome' }, { k: 'setor' }, { k: 'pessoas', n: 1, f: fInt }, { k: 'h_arquivo', n: 1, f: fHm }, { k: 'h_disp', n: 1, f: fHm },
      { k: 'h_servico', n: 1, f: fHm }, { k: 'saldo', n: 1, f: fHm, cls: saldoCls }, { k: 'termino', nw: 1, f: (v, r) => v ? fData(v) : (r.pessoas ? 'Não fecha' : '') }, { k: 'situacao', nw: 1, cls: sitCls }];
    const rows = rowsOf(tb, 'p_equipe', cols.length); if (!rows) return;
    const ord = { 'Falta mão de obra': 0, 'Fecha no prazo': 1, 'Sem alocação': 2 };
    render(tb, rows.filter(filtra).sort((a, b) => ord[a.situacao] - ord[b.situacao] || (a.saldo ?? 0) - (b.saldo ?? 0) || b.h_servico - a.h_servico), cols, (r) => r.equipe, 'Nenhuma equipe com estes filtros.');
  });
  dash.draw('p-tb-pess', (tb) => {
    const cols = [{ k: 'nome' }, { k: 'equipe', nw: 1 }, { k: 'setor' }, { k: 'pct', n: 1, f: (v) => fInt(v) + '%' }, { k: 'dias', n: 1, f: fInt }, { k: 'dias_ferias', n: 1, f: fInt },
      { k: 'dias_feriado', n: 1, f: fInt }, { k: 'h_arquivo', n: 1, f: fHm }, { k: 'h_disp', n: 1, f: fHm }, { k: 'obs' }];
    const rows = rowsOf(tb, 'p_pessoa', cols.length); if (!rows) return;
    render(tb, rows.filter((r) => (!CRP.st || r.setor === CRP.st) && (!CRP.eq || r.equipe.split(', ').includes(CRP.eq))), cols, (r) => r.mat, 'Ninguém com estes filtros.');
  });
  const lExc = () => { const d = dash.data('p_exc'); return d.status === 'ok' && Array.isArray(d.data) ? d.data.filter((r) => filtra(r) && (!CRP.mot || r.motivo === CRP.mot)) : null; };
  dash.draw('p-n-exc', (el) => {
    const l = lExc(); if (!l) { el.textContent = '—'; return; }
    const m = d3.rollups(l, (v) => d3.sum(v, (r) => r.horas), (r) => r.motivo);
    el.textContent = l.length ? fInt(l.length) + ' lançamentos · ' + m.map(([k, h]) => k + ' ' + fHm(h)).join(' · ') : 'Nenhuma exceção com estes filtros.';
  });
  dash.draw('p-tb-exc', (tb) => {
    const cols = [{ k: 'nome' }, { k: 'equipe', nw: 1 }, { k: 'motivo', nw: 1 }, { k: 'de', nw: 1, f: fData }, { k: 'ate', nw: 1, f: (v) => v ? fData(v) : 'após 15/02' }, { k: 'dias', n: 1, f: (v) => v == null ? '' : fInt(v) }, { k: 'horas', n: 1, f: fHm }];
    const rows = rowsOf(tb, 'p_exc', cols.length); if (!rows) return;
    render(tb, lExc(), cols, (r) => r.chave, 'Nenhuma exceção com estes filtros.');
  });
  const LIM = 300;
  const lAtiv = () => {
    const d = dash.data('p_ativ'); if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    const q = CRP.busca.trim().toLowerCase();
    return d.data.filter((r) => filtra(r) && (!q || (r.atividade + ' ' + r.descricao + ' ' + r.equipamento).toLowerCase().includes(q)))
      .sort((a, b) => String(a.inicio || '9').localeCompare(String(b.inicio || '9')) || a.equipe.localeCompare(b.equipe) || a.sq - b.sq);
  };
  dash.draw('p-n-ativ', (el) => {
    const l = lAtiv(); if (!l) { el.textContent = '—'; return; }
    el.textContent = fInt(l.length) + ' atividades · ' + fHm(d3.sum(l, (r) => r.horas)) + (l.length > LIM ? ' · mostrando as ' + LIM + ' primeiras; use a busca ou os filtros' : '');
  });
  dash.draw('p-tb-ativ', (tb) => {
    const cols = [{ k: 'atividade', nw: 1 }, { k: 'descricao' }, { k: 'equipamento', nw: 1 }, { k: 'equipe', nw: 1 }, { k: 'sq', n: 1, f: fInt }, { k: 'qt', n: 1, f: fInt }, { k: 'horas', n: 1, f: fHm },
      { k: 'inicio', nw: 1, f: (v) => v ? fData(v) : '' }, { k: 'fim', nw: 1, f: (v, r) => v ? fData(v) : (r.inicio || r.horas ? 'Após 15/02' : '') }];
    const rows = rowsOf(tb, 'p_ativ', cols.length); if (!rows) return;
    render(tb, lAtiv().slice(0, LIM), cols, (r) => r.equipe + '|' + r.atividade, 'Nenhuma atividade com estes filtros.');
  });
  dash.draw('p-tb-err', (tb) => {
    const cols = [{ k: 'item' }, { k: 'detalhe' }, { k: 'decisao' }, { k: 'impacto', n: 1, f: (v) => v == null ? '' : (v > 0 ? '+' : '') + fHm(v) }];
    const rows = rowsOf(tb, 'p_erros', cols.length); if (!rows) return;
    render(tb, rows, cols, (r) => r.id, 'Nada a apontar.');
    tb.querySelectorAll('tr').forEach((tr, i) => { if (rows[i]) tr.classList.toggle('okrow', !!rows[i].ok); });
  });
})();
})();
