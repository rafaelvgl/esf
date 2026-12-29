/* publicado do painel */
(function () {
window.ORC = window.ORC || { busca: '' };
window.ORC_CHEGOU = ['Entregue', 'Pronto p/ retirada'];
window.ORC_CAMINHO = ['Pedido emitido', 'RC / aprovação', 'Sem saldo / ressuprimento'];

dash.calc('o_linhas', {
  title: 'Orçamento de materiais com a situação do follow-up',
  description: 'Cada linha comprada do orçamento (quantidade acima de zero), com a equipe digitada no painel e a situação da linha do follow-up que tem o mesmo código de material. Entre várias linhas com o mesmo código, vale primeiro a de mesma quantidade, depois a não cancelada e a mais recente, uma linha do follow-up para cada linha do orçamento.',
  inputs: ['orcamento', 'materiais', 'orc_equipes'],
  fn: (orcamento, materiais, equipes) => {
    const eq = new Map();
    for (const e of equipes || []) if (e && e.id && e.equipe) eq.set(String(e.id), String(e.equipe));
    const porCod = new Map();
    for (const m of materiais || []) {
      const k = String(m.item || '').trim();
      if (!k) continue;
      if (!porCod.has(k)) porCod.set(k, []);
      porCod.get(k).push(m);
    }
    const melhor = (a, b) => {
      const ca = a.grupo === 'Cancelado' ? 1 : 0, cb = b.grupo === 'Cancelado' ? 1 : 0;
      if (ca !== cb) return ca - cb;
      return String(b.data || '').localeCompare(String(a.data || ''));
    };
    for (const l of porCod.values()) l.sort(melhor);
    const usado = new Set();
    const par = new Map();
    const genericos = new Set(['999999']);
    const linhas = orcamento.slice();
    // 1ª passada: mesmo código e mesma quantidade
    for (const o of linhas) {
      const cod = String(o.cod || '').trim();
      if (genericos.has(cod)) continue;
      const c = (porCod.get(cod) || []).find((m) => !usado.has(m) && Math.abs(+m.qtde - +o.qtde) < 1e-6);
      if (c) { usado.add(c); par.set(o.id, [c, 'Código e quantidade']); }
    }
    // 2ª passada: mesmo código, quantidade diferente
    for (const o of linhas) {
      if (par.has(o.id)) continue;
      const cod = String(o.cod || '').trim();
      if (genericos.has(cod)) continue;
      const lst = porCod.get(cod) || [];
      const c = lst.find((m) => !usado.has(m));
      if (c) { usado.add(c); par.set(o.id, [c, 'Só pelo código']); }
      else if (lst.length) par.set(o.id, [lst[0], 'Código repetido']);
    }
    return linhas.map((o) => {
      const p = par.get(o.id);
      const m = p ? p[0] : null;
      const cod = String(o.cod || '').trim();
      return {
        id: o.id, setor: o.setor, area: o.area, tipo: o.tipo, cc: o.cc, cc_nome: o.cc_nome,
        equipamento: o.equipamento, servico: o.servico, cod: o.cod, material: o.material, un: o.un,
        qtde: +o.qtde, v_total: +o.v_total,
        equipe: eq.get(o.id) || '',
        grupo: m ? m.grupo : 'Sem vínculo',
        situacao: m ? m.situacao : '',
        solicitacao: m ? m.solicitacao : '',
        qtde_fup: m ? +m.qtde : null,
        data_fup: m ? m.data : '',
        vinculo: p ? p[1] : (genericos.has(cod) ? 'Código genérico 999999' : 'Código não está no follow-up')
      };
    });
  }
});

dash.calc('o_kpi', {
  title: 'Totais do orçamento de materiais',
  description: 'Linhas compradas, valor, quantas já chegaram segundo o follow-up, quantas estão a caminho, quantas não casaram e quantas já têm equipe.',
  inputs: ['o_linhas'],
  fn: (l) => {
    const sem = l.filter((r) => r.grupo === 'Sem vínculo');
    return [{
      linhas: l.length,
      valor: d3.sum(l, (r) => r.v_total),
      chegou: l.filter((r) => ORC_CHEGOU.includes(r.grupo)).length,
      caminho: l.filter((r) => ORC_CAMINHO.includes(r.grupo)).length,
      cancelado: l.filter((r) => r.grupo === 'Cancelado').length,
      sem_vinculo: sem.length,
      genericos: sem.filter((r) => r.vinculo === 'Código genérico 999999').length,
      com_equipe: l.filter((r) => r.equipe).length
    }];
  }
});

dash.calc('o_setor', {
  title: 'Orçamento de materiais por setor',
  description: 'Linhas e valor de cada setor, e a situação delas no follow-up.',
  inputs: ['o_linhas'],
  fn: (l) => d3.groups(l, (r) => r.setor).map(([setor, g]) => ({
    setor,
    linhas: g.length,
    valor: d3.sum(g, (r) => r.v_total),
    chegou: g.filter((r) => ORC_CHEGOU.includes(r.grupo)).length,
    caminho: g.filter((r) => ORC_CAMINHO.includes(r.grupo)).length,
    sem_vinculo: g.filter((r) => r.grupo === 'Sem vínculo' || r.grupo === 'Cancelado').length,
    com_equipe: g.filter((r) => r.equipe).length
  })).sort((a, b) => b.valor - a.valor)
});

(function () {
  const p0 = dash.params();
  document.querySelectorAll('#o-f-sit').forEach((s) => {
    s.value = p0.o_sit || '';
    s.addEventListener('change', () => dash.setParams({ ...dash.params(), o_sit: s.value }));
  });
  document.querySelectorAll('#o-f-busca').forEach((s) => {
    s.addEventListener('input', () => { ORC.busca = s.value; dash.draw('o-tb'); dash.draw('o-n'); });
  });
})();

function orcFiltradas() {
  const d = dash.data('o_linhas');
  if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
  const p = dash.params();
  const st = p.o_setor || '', eq = p.o_equipe || '', sit = p.o_sit || '';
  const q = (ORC.busca || '').trim().toLowerCase();
  return d.data.filter((r) => {
    if (st && r.setor !== st) return false;
    if (eq === '__sem') { if (r.equipe) return false; } else if (eq && r.equipe !== eq) return false;
    if (sit === 'chegou' && !ORC_CHEGOU.includes(r.grupo)) return false;
    if (sit === 'caminho' && !ORC_CAMINHO.includes(r.grupo)) return false;
    if (sit === 'sem' && !(r.grupo === 'Sem vínculo' || r.grupo === 'Cancelado')) return false;
    if (q && !(String(r.material).toLowerCase().includes(q) || String(r.equipamento).toLowerCase().includes(q) || String(r.cod).includes(q) || String(r.servico).toLowerCase().includes(q))) return false;
    return true;
  });
}

function orcSit(r) {
  if (r.grupo === 'Entregue') return 'Chegou';
  if (r.grupo === 'Pronto p/ retirada') return 'Chegou, retirar';
  if (r.grupo === 'Pedido emitido') return 'Pedido emitido';
  if (r.grupo === 'RC / aprovação') return 'RC / aprovação';
  if (r.grupo === 'Sem saldo / ressuprimento') return 'Sem saldo';
  if (r.grupo === 'Cancelado') return 'Cancelado no follow-up';
  return 'Sem vínculo';
}
function orcCor(r) {
  if (r.grupo === 'Sem vínculo') return 'var(--cds-chart-muted)';
  return (window.COR && COR[r.grupo]) || 'var(--cds-chart-muted)';
}

async function orcSalvar(id, valor, inp) {
  const v = String(valor || '').trim().toUpperCase();
  let ok = true;
  try {
    const db = await claude.use('db');
    const ref = db.doc('data/orcamento/equipes/' + id);
    if (v) await ref.set({ equipe: v });
    else if (typeof ref.delete === 'function') await ref.delete();
    else await ref.set({ equipe: '' });
  } catch (e) { ok = false; }
  if (inp) { inp.classList.toggle('erro', !ok); if (ok) inp.value = v; }
  document.querySelectorAll('#o-unsaved').forEach((p) => { p.hidden = ok; });
}

dash.draw('o-k-linhas', ENT.val('o_kpi', 'linhas', fInt));
dash.draw('o-k-valor', ENT.val('o_kpi', 'valor', fBRL));
dash.draw('o-k-chegou', ENT.val('o_kpi', 'chegou', fInt));
dash.draw('o-k-caminho', ENT.val('o_kpi', 'caminho', fInt));
dash.draw('o-k-sem', ENT.val('o_kpi', 'sem_vinculo', fInt));
dash.draw('o-k-gen', ENT.val('o_kpi', 'genericos', fInt));
dash.draw('o-k-canc', ENT.val('o_kpi', 'cancelado', fInt));
dash.draw('o-k-eq', ENT.val('o_kpi', 'com_equipe', fInt));

dash.draw('o-tb-setor', (tb) => {
  const rows = ENT.rowsOf(tb, 'o_setor', 7);
  if (!rows) return;
  ENT.render(tb, rows, [
    { k: 'setor' }, { k: 'linhas', n: 1, f: fInt }, { k: 'valor', n: 1, f: fBRL },
    { k: 'chegou', n: 1, f: fInt }, { k: 'caminho', n: 1, f: fInt },
    { k: 'sem_vinculo', n: 1, f: fInt }, { k: 'com_equipe', n: 1, f: fInt }
  ], (r) => r.setor);
});

dash.draw('o-f-setor', (sel) => {
  const d = dash.data('orcamento');
  const setores = d.status === 'ok' ? Array.from(new Set(d.data.map((r) => r.setor))).sort((a, b) => a.localeCompare(b, 'pt')) : [];
  sel.replaceChildren(new Option('Todos os setores', ''), ...setores.map((s) => new Option(s, s)));
  sel.value = dash.params().o_setor || '';
  sel.onchange = () => dash.setParams({ ...dash.params(), o_setor: sel.value });
});

dash.draw('o-f-eq', (sel) => {
  const d = dash.data('orc_equipes');
  const eqs = d.status === 'ok' && Array.isArray(d.data) ? Array.from(new Set(d.data.map((r) => r.equipe).filter(Boolean))).sort() : [];
  const atual = dash.params().o_equipe || '';
  if (atual && atual !== '__sem' && !eqs.includes(atual)) eqs.push(atual);
  sel.replaceChildren(new Option('Todas as equipes', ''), new Option('Ainda sem equipe', '__sem'), ...eqs.map((s) => new Option(s, s)));
  sel.value = atual;
  sel.onchange = () => dash.setParams({ ...dash.params(), o_equipe: sel.value });
});

dash.draw('o-eq-lista', (dl) => {
  const d = dash.data('equipes');
  const eqs = d.status === 'ok' && Array.isArray(d.data) ? d.data : [];
  dl.replaceChildren(...eqs.map((r) => { const o = document.createElement('option'); o.value = r.equipe; if (r.setor) o.label = r.setor; return o; }));
});

dash.draw('o-n', (el) => {
  const l = orcFiltradas();
  if (!l) { el.textContent = '—'; return; }
  el.textContent = fInt(l.length) + (l.length === 1 ? ' linha' : ' linhas') + ' · ' + fBRL(d3.sum(l, (r) => r.v_total));
});

dash.draw('o-tb', {
  mount: (tb) => ({ linhas: new Map(), grupos: new Map() }),
  update: (tb, made) => {
    const NCOL = 6;
    const d = dash.data('o_linhas');
    if (d.status !== 'ok') {
      made.linhas.clear(); made.grupos.clear();
      const tr = document.createElement('tr'); const td = document.createElement('td');
      td.colSpan = NCOL; td.className = 'muted';
      td.textContent = d.status === 'error' ? 'Não foi possível carregar o orçamento.' : '—';
      tr.append(td); tb.replaceChildren(tr); return;
    }
    const l = orcFiltradas() || [];
    // Agrupa as linhas do mesmo setor + equipamento + serviço, na ordem do orçamento.
    const grupos = new Map();
    for (const r of l) {
      const k = [r.setor, r.equipamento, r.servico].join('\u0001');
      let g = grupos.get(k);
      if (!g) { g = { k, setor: r.setor, equipamento: r.equipamento, servico: r.servico, linhas: [] }; grupos.set(k, g); }
      g.linhas.push(r);
    }
    const cols = ['Material', 'Qtde', 'Valor', 'Equipe', 'Situação', 'Follow-up'];
    const out = [];
    for (const g of grupos.values()) {
      let gh = made.grupos.get(g.k);
      if (!gh) {
        const tr = document.createElement('tr'); tr.className = 'o-grp';
        const td = document.createElement('td'); td.colSpan = NCOL; tr.append(td);
        gh = { tr, td, sig: '' }; made.grupos.set(g.k, gh);
      }
      const nCh = g.linhas.filter((r) => ORC_CHEGOU.includes(r.grupo)).length;
      const eqs = Array.from(new Set(g.linhas.map((r) => r.equipe).filter(Boolean))).sort();
      const gsig = [g.linhas.length, d3.sum(g.linhas, (r) => r.v_total), nCh, eqs.join(',')].join('|');
      if (gsig !== gh.sig) {
        gh.sig = gsig;
        const t = document.createElement('div'); t.className = 'o-grp-t';
        const b = document.createElement('strong'); b.textContent = g.equipamento || 'Sem equipamento';
        t.append(b, document.createTextNode(' · ' + g.setor));
        const sv = document.createElement('div'); sv.className = 'muted o-grp-s'; sv.textContent = g.servico || '';
        const rs = document.createElement('div'); rs.className = 'muted o-grp-s';
        rs.textContent = fInt(g.linhas.length) + (g.linhas.length === 1 ? ' material' : ' materiais') + ' · ' + fBRL(d3.sum(g.linhas, (r) => r.v_total)) +
          ' · ' + fInt(nCh) + ' chegaram' + (eqs.length ? ' · Equipe: ' + eqs.join(', ') : '');
        gh.td.replaceChildren(t, ...(g.servico ? [sv] : []), rs);
      }
      out.push(gh.tr);
      for (const r of g.linhas) {
        let it = made.linhas.get(r.id);
        if (!it) {
          const tr = document.createElement('tr'); tr.className = 'o-item';
          tr.dataset.key = encodeURIComponent(r.id);
          const tds = cols.map((c, i) => { const td = document.createElement('td'); td.setAttribute('data-l', c); if (i === 1 || i === 2) td.className = 'n'; tr.append(td); return td; });
          const inp = document.createElement('input');
          inp.type = 'text'; inp.className = 'o-eq'; inp.setAttribute('list', 'o-eq-lista');
          inp.setAttribute('aria-label', 'Equipe que vai usar este material'); inp.placeholder = 'Equipe';
          inp.autocomplete = 'off'; inp.spellcheck = false; inp.maxLength = 20;
          inp.addEventListener('change', () => orcSalvar(inp.dataset.id, inp.value, inp));
          inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') inp.blur(); });
          tds[3].append(inp);
          it = { tr, tds, inp, sig: '' };
          made.linhas.set(r.id, it);
        }
        it.inp.disabled = !(window.EDITA && EDITA.pode); // equipe se digita no site
        const sig = [r.cod, r.material, r.qtde, r.un, r.v_total, r.grupo, r.situacao, r.solicitacao, r.vinculo, r.qtde_fup].join('|');
        if (sig !== it.sig) {
          it.sig = sig;
          const [tMat, tQ, tV, , tSit, tFup] = it.tds;
          tMat.replaceChildren(document.createTextNode(r.material || ''));
          { const s = document.createElement('div'); s.className = 'muted'; s.textContent = 'Cód. ' + r.cod; tMat.append(s); }
          tQ.textContent = fNum(r.qtde) + ' ' + (r.un || '');
          tV.textContent = fBRL(r.v_total);
          const sp = document.createElement('span'); sp.className = 'sit';
          const sw = document.createElement('i'); sw.className = 'sw'; sw.style.background = orcCor(r);
          sp.append(sw, document.createTextNode(orcSit(r)));
          tSit.replaceChildren(sp);
          tSit.classList.toggle('good', ORC_CHEGOU.includes(r.grupo));
          if (r.solicitacao) {
            tFup.classList.remove('muted');
            tFup.replaceChildren(document.createTextNode('Sol. ' + r.solicitacao + ' · ' + (r.situacao || '')));
            const s = document.createElement('div'); s.className = 'muted';
            s.textContent = r.vinculo + (r.vinculo !== 'Código e quantidade' && r.qtde_fup != null ? ' (qtde no follow-up ' + fNum(r.qtde_fup) + ')' : '');
            tFup.append(s);
          } else {
            tFup.replaceChildren(document.createTextNode(r.vinculo));
            tFup.classList.add('muted');
          }
        }
        it.inp.dataset.id = r.id;
        if (document.activeElement !== it.inp) it.inp.value = r.equipe || '';
        out.push(it.tr);
      }
    }
    if (!out.length) {
      const tr = document.createElement('tr'); const td = document.createElement('td');
      td.colSpan = NCOL; td.className = 'muted'; td.textContent = 'Nenhuma linha com esses filtros.';
      tr.append(td); out.push(tr);
    }
    const igual = tb.children.length === out.length && out.every((n, i) => tb.children[i] === n);
    if (!igual) tb.replaceChildren(...out);
  }
});
})();
