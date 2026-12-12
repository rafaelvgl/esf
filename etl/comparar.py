"""Monta os datasets do painel a partir da pasta de dados e compara com o relatório anterior.

Pasta de dados: <raiz>/<AAAA-MM-DD>/<CODIGO>.json (um por relatório e data) e
<raiz>/ids_orcamento.json (mapa estável chave natural -> o#####).
"""
import json, os, re, glob


def _ler(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def versoes(raiz, codigo):
    """Lista (data, caminho) do relatório, da mais antiga para a mais nova."""
    out = []
    for p in glob.glob(os.path.join(raiz, '*', codigo + '.json')):
        d = os.path.basename(os.path.dirname(p))
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', d):
            out.append((d, p))
    return sorted(out)


def atual_e_anterior(raiz, codigo, ate=None):
    v = [x for x in versoes(raiz, codigo) if not ate or x[0] <= ate]
    if not v:
        return None, None
    atual = _ler(v[-1][1])
    ant = _ler(v[-2][1]) if len(v) > 1 else None
    return atual, ant


# ---------- follow-up de materiais (ESR06015)
def materiais(atual, ant):
    antes = {r['linha']: r for r in (ant or {}).get('rows', [])}
    rows, eventos = [], []
    for r in atual['rows']:
        a = antes.get(r['linha'])
        r = dict(r, rel_atual=atual['data_relatorio'], rel_anterior=(ant or {}).get('data_relatorio', ''))
        # sem relatório anterior (primeira carga), a linha conta como igual a ela mesma
        base = a if a else (None if ant else r)
        r['grupo_ant'] = base['grupo'] if base else ''
        r['situacao_ant'] = base['situacao'] if base else ''
        r['mudanca'] = 'novo' if (ant and not a) else ('mudou' if a and a['situacao'] != r['situacao'] else 'igual')
        if r['mudanca'] != 'igual':
            eventos.append({'tipo': 'material_' + r['mudanca'], 'chave': r['linha'], 'descricao': r['descricao'],
                            'de': r['situacao_ant'], 'para': r['situacao'], 'grupo': r['grupo'],
                            'valor': r['valor_est'], 'equipe': '', 'setor': r.get('area_solicitante', '')})
        rows.append(r)
    return rows, eventos


# ---------- orçamento (MIR01570)
def chave_material(r):
    return '|'.join([r['tipo'][:3], r['cc'], r['seq'], r['sq_serv'], r['sq_item'], str(r['cod'])])


def chave_servico(s):
    return '|'.join([s['tipo'][:3], s['cc'], s['seq'], s['sq_serv'], s['sq_item']])


def orcamento(atual, ant, ids):
    """ids: dict chave -> o#####, atualizado aqui (só cresce; nunca reaproveita um número)."""
    prox = max([int(v[1:]) for v in ids.values()] or [0]) + 1
    vistos, rows = {}, []
    for r in atual['rows']:
        if not r['qtde'] or r['qtde'] <= 0:
            continue
        k = chave_material(r)
        n = vistos.get(k, 0); vistos[k] = n + 1
        if n:
            k += f'#{n}'
        if k not in ids:
            ids[k] = f'o{prox:05d}'; prox += 1
        rows.append({'id': ids[k], 'setor': r['setor'], 'area': r['area'], 'tipo': r['tipo'], 'cc': r['cc'],
                     'cc_nome': r['cc_nome'], 'equipamento': r['equipamento'], 'servico': r['servico'],
                     'cod': r['cod'], 'material': r['material'], 'un': r['un'], 'qtde': r['qtde'],
                     'v_unit': r['v_unit'], 'v_total': r['v_total'], 'seq': r['seq'], 'sq_serv': r['sq_serv'],
                     'sq_item': r['sq_item'], 'mis': r['mis'], 'equipe_rel': r['equipe_rel'],
                     'situacao_item': r['situacao_item'], 'rc': r['rc']})
    eventos = []
    if ant:
        antes = {chave_servico(s) for s in ant.get('servicos', [])}
        for s in atual.get('servicos', []):
            if chave_servico(s) not in antes:
                eventos.append({'tipo': 'orcamento_item_novo', 'chave': chave_servico(s), 'descricao': s['servico'],
                                'de': '', 'para': s['situacao_item'], 'grupo': s['equipamento'],
                                'valor': s['valor_item'] or 0, 'equipe': s['equipe_rel'], 'setor': s['setor']})
    return rows, eventos


# ---------- atividades por equipe (MIR01550)
def chave_atividade(r):
    return r.get('os') or f"{r['atividade']}|{r['equipe']}|{r.get('sq')}"


def atividades(atual, ant):
    rows = [dict(r, rel_atual=atual['data_relatorio']) for r in atual['rows']]
    eventos = []
    if ant:
        antes = {chave_atividade(r) for r in ant['rows']}
        for r in rows:
            if chave_atividade(r) not in antes:
                eventos.append({'tipo': 'atividade_nova', 'chave': chave_atividade(r), 'descricao': r['descricao'],
                                'de': '', 'para': r.get('situacao', ''), 'grupo': r.get('mis', ''),
                                'valor': r.get('total') or 0, 'equipe': r['equipe'], 'setor': r.get('cc', '')})
    return rows, eventos


def montar(raiz, ate=None):
    """Devolve {dataset: (rows, info)} e a lista de mudanças desde o relatório anterior."""
    saida, mudancas = {}, []
    ids_p = os.path.join(raiz, 'ids_orcamento.json')
    ids = _ler(ids_p) if os.path.exists(ids_p) else {}
    for cod, ds in (('ESR06015', 'materiais'), ('MIR01570', 'orcamento'), ('MIR01550', 'atividades_equipe')):
        at, an = atual_e_anterior(raiz, cod, ate)
        if not at:
            continue
        if cod == 'ESR06015':
            rows, ev = materiais(at, an)
        elif cod == 'MIR01570':
            rows, ev = orcamento(at, an, ids)
        else:
            rows, ev = atividades(at, an)
        for e in ev:
            e.update(relatorio=cod, data=at['data_relatorio'], data_anterior=(an or {}).get('data_relatorio', ''))
        mudancas += ev
        saida[ds] = (rows, {'arquivo': f"{at.get('arquivo', cod)} ({cod} de {at['data_relatorio']})"})
    with open(ids_p, 'w', encoding='utf-8') as f:
        json.dump(ids, f, ensure_ascii=False, indent=0, sort_keys=True)
    saida['mudancas'] = (mudancas, {'arquivo': 'comparação com o relatório anterior'})
    return saida
