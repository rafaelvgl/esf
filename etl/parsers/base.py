"""Leitura de PDFs de relatório por posição na página.

Cada relatório do sistema (MIR01570, MIR01550, ESR06015...) tem colunas em
posições fixas. Aqui as letras de cada linha são agrupadas pela altura na
página e repartidas entre as colunas pela posição horizontal.
"""
import re
import pdfplumber

NUM = re.compile(r'^-?[\d.,]+$')
GRUDADO = re.compile(r'^(-?\d{1,3}(?:,\d{3})*\.\d{2})(\d{1,3}(?:,\d{3})*\.\d+)$')


def numero(txt):
    """'1,085.0000' -> 1085.0 (o sistema usa vírgula de milhar e ponto decimal)."""
    t = (txt or '').strip().replace(' ', '')
    if not t:
        return None
    t = t.replace(',', '')
    try:
        return float(t)
    except ValueError:
        return None


def data_iso(txt):
    """'28/07/26' ou '28/07/2026' -> '2026-07-28'."""
    m = re.search(r'(\d{2})/(\d{2})/(\d{2,4})', txt or '')
    if not m:
        return ''
    d, mth, y = m.groups()
    if len(y) == 2:
        y = '20' + y
    return f'{y}-{mth}-{d}'


def linhas(pdf_path, tolerancia=1.6):
    """Gera (n_pagina, top, chars) com as letras de cada linha visual, na ordem da página."""
    with pdfplumber.open(pdf_path) as pdf:
        for n, pg in enumerate(pdf.pages, 1):
            chars = sorted(pg.chars, key=lambda c: (round(c['top'], 1), c['x0']))
            grupo, topo = [], None
            for c in chars:
                if topo is not None and abs(c['top'] - topo) > tolerancia:
                    yield n, topo, sorted(grupo, key=lambda c: c['x0'])
                    grupo = []
                if not grupo:
                    topo = c['top']
                grupo.append(c)
            if grupo:
                yield n, topo, sorted(grupo, key=lambda c: c['x0'])


def texto(chars, espaco=1.2):
    """Junta letras, pondo espaço onde há folga entre elas."""
    out, fim = [], None
    for c in chars:
        if c['text'].isspace():
            if out and out[-1] != ' ':
                out.append(' ')
            fim = c['x1']
            continue
        if fim is not None and c['x0'] - fim > espaco and out and out[-1] != ' ':
            out.append(' ')
        out.append(c['text'])
        fim = c['x1']
    return ''.join(out).strip()


def colunas(chars, limites):
    """Reparte as letras entre colunas. limites: [(nome, x_inicio), ...] em ordem crescente."""
    res = {nome: [] for nome, _ in limites}
    for c in chars:
        meio = c['x0']
        nome = limites[0][0]
        for nm, x in limites:
            if meio >= x:
                nome = nm
            else:
                break
        res[nome].append(c)
    return {k: texto(v) for k, v in res.items()}


def codigo_relatorio(pdf_path):
    """Acha o código do relatório (MIR01570, MIR01550, ESR06015...) na primeira página."""
    with pdfplumber.open(pdf_path) as pdf:
        t = pdf.pages[0].extract_text() or ''
    m = re.search(r'\b([A-Z]{3}\d{5})\b', t)
    return m.group(1) if m else None


def emissao(pdf_path):
    with pdfplumber.open(pdf_path) as pdf:
        t = pdf.pages[0].extract_text() or ''
    m = re.search(r'Emitido em:?\s*(\d{2}/\d{2}/\d{4})\s*(\d{2}:\d{2}(:\d{2})?)?', t)
    if not m:
        return '', ''
    return data_iso(m.group(1)), (m.group(2) or '')


def palavras(chars, espaco=1.2):
    """Agrupa letras em palavras pela folga horizontal."""
    out, atual, fim = [], [], None
    for c in chars:
        if c['text'].isspace():
            if atual:
                out.append(atual)
                atual = []
            continue
        # "****" é estouro de campo no relatório: vira palavra separada
        if atual and ((c['text'] == '*') != (atual[-1]['text'] == '*')):
            out.append(atual)
            atual = []
        if atual and c['x0'] - fim > espaco:
            out.append(atual)
            atual = []
        atual.append(c)
        fim = c['x1']
    if atual:
        out.append(atual)
    return out


def repartir(chars, spans, numericas=()):
    """Reparte uma linha em colunas.

    spans: [(nome, x_inicio, x_fim), ...] em ordem. Colunas de texto recebem letra a letra
    pela posição de início; números inteiros (palavras só com dígitos, ponto e vírgula) vão
    para a coluna numérica com que mais se sobrepõem, porque ficam alinhados à direita e
    podem invadir a coluna vizinha.
    """
    res = {nome: [] for nome, _, _ in spans}
    nums = [s for s in spans if s[0] in numericas]
    ws = []
    for w in palavras(chars):
        t = ''.join(c['text'] for c in w)
        # dois números colados ("1,350.0013,137.00"): corta depois das casas decimais do primeiro
        m = GRUDADO.match(t)
        if m:
            ws.extend([w[:m.end(1)], w[m.end(1):]])
        else:
            ws.append(w)
    for w in ws:
        t = ''.join(c['text'] for c in w)
        if set(t) == {'*'}:
            continue  # campo estourado no relatório (valor grande demais para a coluna)
        x0, x1 = w[0]['x0'], w[-1]['x1']
        if nums and NUM.match(t):
            melhor, sob = None, 0
            for nome, a, b in nums:
                s = min(x1, b) - max(x0, a)
                if s > sob:
                    melhor, sob = nome, s
            if melhor:
                res[melhor].extend(w)
                continue
        for c in w:
            nome = spans[0][0]
            for nm, a, _ in spans:
                if c['x0'] >= a - 0.5:
                    nome = nm
                else:
                    break
            res[nome].append(c)
    return {k: texto(sorted(v, key=lambda c: c['x0'])) for k, v in res.items()}
