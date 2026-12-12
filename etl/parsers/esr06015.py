"""ESR06015 – Relatório de Situação de Solicitações de Estoque (follow-up de materiais).

Uma linha por item de solicitação. O campo `grupo` segue os grupos que o painel usa
(Entregue, Pronto p/ retirada, Pedido emitido, RC / aprovação, Sem saldo / ressuprimento,
Cancelado). Os campos *_ant e `mudanca` são preenchidos depois, comparando com o relatório
anterior (veja etl/comparar.py).
"""
import re
import unicodedata
from .base import linhas, repartir, numero, data_iso, emissao

CODIGO = 'ESR06015'

SPANS = [
    ('filial', 0, 48), ('solicitacao', 48, 82), ('data', 82, 113), ('item', 113, 143),
    ('descricao', 143, 218), ('cst', 218, 240), ('solicitante_area', 240, 288),
    ('equipamento', 288, 325), ('os', 325, 350), ('pre', 350, 366), ('cc', 366, 401),
    ('situacao', 401, 466.8), ('solicitante', 466.8, 533), ('qtde', 533, 572),
    ('qtde_tot', 572, 600), ('requisicao', 600, 632), ('preco_medio', 632, 700),
    ('saldo_atual', 700, 752), ('fornecedor', 752, 2000),
]
NUMERICAS = ('item', 'qtde', 'qtde_tot', 'requisicao', 'preco_medio', 'saldo_atual')


def _sem_acento(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s or '') if unicodedata.category(c) != 'Mn').lower()


def grupo_de(situacao):
    s = _sem_acento(situacao)
    if not s:
        return 'Outro'
    if s.startswith('atendid'):
        return 'Entregue'
    if s.startswith('canc') or 'cancelad' in s or s.startswith('sol. can'):
        return 'Cancelado'
    if 'pront' in s or 'retirada' in s:
        return 'Pronto p/ retirada'
    if s.startswith('canc'):
        return 'Cancelado'
    if 'saldo' in s or 'ressupr' in s:
        return 'Sem saldo / ressuprimento'
    if s.startswith('rc') or 'aguard' in s or 'cotac' in s or s.startswith('aprov'):
        return 'RC / aprovação'
    if s.startswith('pedido') or s.startswith('transf'):
        return 'Pedido emitido'
    return 'Outro'


def ler(pdf_path):
    data_rel, hora_rel = emissao(pdf_path)
    rows, atual, cab_top = [], None, None
    for pag, top, chars in linhas(pdf_path):
        t0 = ''.join(c['text'] for c in chars[:12])
        if t0.startswith('Filial') and 'Solicita' in ''.join(c['text'] for c in chars):
            cab_top = top
            continue
        if cab_top is None:
            continue
        col = repartir(chars, SPANS, NUMERICAS)
        nova = re.match(r'^\d+\s*[A-Z]{2,4}', col['filial'] or '') and re.search(r'\d{5,}', col['solicitacao'] or '')
        if nova:
            atual = col
            atual['_pag'] = pag
            rows.append(atual)
        elif atual is not None and top - atual.get('_top', top) < 12 and not col['filial']:
            # continuação (nome do funcionário ou situação quebrados em duas linhas)
            for k, v in col.items():
                if v:
                    atual[k] = (atual.get(k, '') + ' ' + v).strip()
        if nova:
            atual['_top'] = top
        if 'Pág.' in ''.join(c['text'] for c in chars) or 'Emitido' in ''.join(c['text'] for c in chars):
            atual = None
    out = []
    vistos = {}
    for r in rows:
        sol = re.findall(r'\d+', r['solicitacao'])[-1]
        item = re.sub(r'\D', '', r['item'])
        chave = f'{sol}-{item}'
        vistos[chave] = vistos.get(chave, 0) + 1
        linha = chave if vistos[chave] == 1 else f'{chave}-{vistos[chave]}'
        dt = data_iso(r['data'])
        qtde = numero(r['qtde']) or 0.0
        preco = numero(r['preco_medio']) or 0.0
        dias = None
        if dt and data_rel:
            from datetime import date
            dias = (date.fromisoformat(data_rel) - date.fromisoformat(dt)).days
        out.append({
            'linha': linha, 'solicitacao': sol, 'data': dt, 'item': item,
            'descricao': r['descricao'], 'solicitante': r['solicitante'],
            'area_solicitante': r['solicitante_area'], 'equipamento': r['equipamento'], 'os': r['os'],
            'cc': r['cc'], 'situacao': r['situacao'], 'grupo': grupo_de(r['situacao']),
            'qtde': qtde, 'qtde_tot': numero(r['qtde_tot']), 'requisicao': r['requisicao'],
            'preco_medio': preco, 'valor_est': round(qtde * preco, 2),
            'saldo_atual': numero(r['saldo_atual']), 'fornecedor': r['fornecedor'],
            'dias': dias, 'rel_atual': data_rel, 'pagina': r['_pag'],
        })
    return {'relatorio': CODIGO, 'dataset': 'materiais', 'data_relatorio': data_rel,
            'hora_relatorio': hora_rel, 'rows': out}
