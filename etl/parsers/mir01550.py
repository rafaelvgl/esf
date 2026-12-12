"""MIR01550 – Relatório de atividades da entressafra (atividades por equipe).

As colunas são lidas a partir do cabeçalho de cada página, e não de posições fixas,
para que o relatório continue legível quando passar a trazer as ordens de serviço
(Nr. Os e Horas Gastas preenchidos, ou colunas novas). Uma coluna que o código não
conhece vira um campo com o nome do cabeçalho.

As durações vêm em horas.minutos (0.30 = 30 minutos); a saída traz horas decimais.
"""
import re
import unicodedata
from .base import linhas, repartir, texto, palavras, numero, emissao

CODIGO = 'MIR01550'

ROTULOS = [  # (início do rótulo no cabeçalho, campo)
    ('Atividade', 'atividade'), ('Situação', 'situacao'), ('Descrição', 'descricao'),
    ('Sq.', 'sq'), ('Equipto', 'equipamento'), ('Mis', 'mis'), ('C.', 'cc'),
    ('Dur. Prevista', 'dur_prevista'), ('Qt.', 'qt'), ('Dur. Prev. Total', 'total'),
    ('Equipe', 'equipe'), ('Nr.', 'os'), ('Horas', 'horas_gastas'),
]
NUMERICAS = ('sq', 'dur_prevista', 'qt', 'total', 'horas_gastas', 'os')
HHMM = ('dur_prevista', 'total', 'horas_gastas')


def hhmm(txt):
    """'1078.30' (horas.minutos) -> 1078.5 horas."""
    v = numero(txt)
    if v is None:
        return None
    s = -1 if v < 0 else 1
    v = abs(v)
    h = int(v)
    m = round((v - h) * 100)
    return s * (h + m / 60)


def _slug(t):
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '_', t).strip('_')


def spans_do_cabecalho(chars):
    ws = palavras(chars)
    itens = [(w[0]['x0'], ''.join(c['text'] for c in w)) for w in ws]
    cols, i = [], 0
    while i < len(itens):
        x, w = itens[i]
        achou = None
        for rot, campo in ROTULOS:
            partes = rot.split()
            if [p for _, p in itens[i:i + len(partes)]] == partes:
                # 'Dur.' abre dois rótulos; o mais longo que casar vence
                if not achou or len(partes) > len(achou[0].split()):
                    achou = (rot, campo)
        if achou:
            n = len(achou[0].split())
            cols.append([achou[1], x])
            i += n
            # palavras seguintes que não abrem rótulo novo fazem parte deste (ex.: 'Sucinta', 'Custo')
            while i < len(itens) and not any(itens[i][1] == r.split()[0] for r, _ in ROTULOS):
                i += 1
        else:
            cols.append([_slug(w), x]); i += 1
    spans = []
    for k, (campo, x) in enumerate(cols):
        ini = 0 if k == 0 else x - 3
        fim = cols[k + 1][1] - 3 if k + 1 < len(cols) else 5000
        spans.append((campo, ini, fim))
    return spans


def ler(pdf_path):
    data_rel, hora_rel = emissao(pdf_path)
    spans = None
    mis_grupo = ''
    rows, totais = [], {}
    atual, modo, ult_top, ult_pag = None, None, None, None

    for pag, top, chars in linhas(pdf_path, tolerancia=1.6):
        t = texto(chars)
        if not t:
            continue
        if t.startswith('Atividade') and 'Situação' in t:
            spans = spans_do_cabecalho(chars); ult_top = top; ult_pag = pag; continue
        if t.startswith(('Unidade de', 'RELATÓRIO', 'MIR01550', 'Página')):
            continue
        m = re.match(r'^MIS\s*:\s*(.*)$', t)
        if m:
            if m.group(1).strip() != 'Todos':
                mis_grupo = m.group(1).strip()
            continue
        m = re.match(r'^Total (MIS|Geral):\s*(.*)$', t)
        if m:
            if m.group(1) == 'Geral':
                v = m.group(2).split()
                totais = {'dur_prevista': hhmm(v[0]) if v else None,
                          'qt': numero(v[1]) if len(v) > 1 else None,
                          'total': hhmm(v[2]) if len(v) > 2 else None}
            atual = None; continue
        if not spans:
            continue
        col = repartir(chars, spans, NUMERICAS)
        novo = chars[0]['x0'] < spans[1][1] and col.get('atividade') and col.get('situacao')
        if novo:
            r = {'atividade': col['atividade'], 'situacao': col['situacao'],
                 'descricao': col.get('descricao', ''), 'descricao_completa': ''}
            for c, _, _ in spans:
                if c in r:
                    continue
                v = col.get(c, '')
                if c in HHMM:
                    r[c] = hhmm(v)
                elif c in ('qt',):
                    r[c] = numero(v)
                elif c == 'sq':
                    r[c] = int(numero(v)) if numero(v) is not None else None
                else:
                    r[c] = v
            r['mis'] = r.get('mis') or mis_grupo
            r['mis_grupo'] = mis_grupo
            r['pagina'] = pag
            rows.append(r)
            atual, modo = r, 'sucinta'
        elif atual is not None:
            salto = (top - ult_top) if pag == ult_pag else 99
            if modo == 'sucinta' and salto > 10.3:
                modo = 'completa'
            alvo = 'descricao' if modo == 'sucinta' else 'descricao_completa'
            atual[alvo] = (atual[alvo] + ' ' + t).strip()
        ult_top, ult_pag = top, pag

    for i, r in enumerate(rows):
        r['descricao_completa'] = r['descricao_completa'] or r['descricao']
        r['ordem'] = i
        # nome usado pelo painel (planejamento.js)
        r['total_min'] = round(r['total'] * 60) if r.get('total') is not None else None
    return {'relatorio': CODIGO, 'dataset': 'atividades_equipe', 'data_relatorio': data_rel,
            'hora_relatorio': hora_rel, 'rows': rows, 'totais': totais}
