"""MIR01570 – Orçamento de materiais da entressafra (Manutenção Industrial).

Estrutura do relatório: Tipo de manutenção > Centro de custo > Equipamento (Seq.) >
Serviço (Sq. Serv) > Item (Sq. Item, com Mis e Equipe) > materiais (Cód., Dv, descrição,
unidade, quantidade, valor unitário, valor total).

Saída:
- rows: uma linha por material (o painel usa só quantidade acima de zero);
- servicos: um registro por item de serviço, com ou sem material, para ver o que entrou
  no orçamento de uma semana para outra;
- totais: os totais que o próprio relatório imprime, para conferência.
"""
import re
from .base import linhas, repartir, texto, numero, emissao

CODIGO = 'MIR01570'

ITEM = [('sq_serv', 0, 40), ('sq_item', 40, 64), ('descricao', 64, 228), ('mis', 228, 258),
        ('equipe', 258, 290), ('dt_prev', 290, 370), ('digitado', 370, 432),
        ('aprovado', 432, 482), ('reprovado', 482, 545), ('rc', 545, 2000)]
ITEM_NUM = ('digitado', 'aprovado', 'reprovado')
MAT = [('esq', 0, 55), ('cod', 55, 94), ('dv', 94, 102), ('material', 102, 305), ('un', 305, 360),
       ('qtde', 360, 440), ('v_unit', 440, 520), ('v_total', 520, 2000)]
MAT_NUM = ('cod', 'qtde', 'v_unit', 'v_total')

TOTAIS = [('Total do Material', 'material'), ('Total do Serviço', 'servico'),
          ('Total por Equipamento', 'equipamento'), ('Total do Centro de Custo', 'cc'),
          ('Total por Tipo de Manutenção', 'tipo'), ('Total do Geral', 'geral')]


def setor_de(cc_nome):
    s = re.sub(r'[-\s]*ENTRE[\s-]*SAFRA\s*$', '', cc_nome or '', flags=re.I).strip(' -')
    return s or (cc_nome or '').strip()


def ler(pdf_path):
    data_rel, hora_rel = emissao(pdf_path)
    tipo = cc = cc_nome = equip = seq = ''
    sq_serv = ''
    item = None
    em_material = False
    servicos, materiais, totais = [], [], []
    pend_total = None  # valor que veio numa linha separada do rótulo "Total ..."

    for pag, top, chars in linhas(pdf_path, tolerancia=1.6):
        t = texto(chars)
        if not t or t.startswith('Manutenção Industrial') or t.startswith('MIR01570') or t.startswith('Página'):
            continue
        if re.match(r'^Página \d+ de \d+$', t):
            continue
        m = re.match(r'^Tipo Manutenção:\s*(.+)$', t)
        if m:
            tipo = m.group(1).strip(); continue
        m = re.match(r'^Centro de Custo:\s*(\S+)\s*-\s*(.+)$', t)
        if m:
            novo = m.group(1)
            if novo != cc:
                equip = seq = ''
            cc, cc_nome = novo, m.group(2).strip(); continue
        m = re.match(r'^Equipamento:\s*(.*?)\s*Seq\.:\s*(\S+)\s*$', t)
        if m:
            equip, seq = m.group(1).strip(), m.group(2)
            sq_serv, item, em_material = '', None, False
            continue
        if t.startswith('Sq. Serv'):
            continue
        if t.startswith('Cód. Dv'):
            em_material = True; continue
        rot = next(((r, k) for r, k in TOTAIS if r in t), None)
        if rot:
            v = re.findall(r'-?\d[\d,]*\.\d{2}', t)
            valor = numero(v[-1]) if v else pend_total
            pend_total = None
            totais.append({'nivel': rot[1], 'valor': valor, 'tipo': tipo, 'cc': cc, 'seq': seq,
                           'sq_serv': sq_serv, 'sq_item': item['sq_item'] if item else ''})
            if rot[1] == 'material':
                em_material = False
            continue
        if re.fullmatch(r'-?\d[\d,]*\.\d{2}', t):
            pend_total = numero(t)  # o valor do total saiu numa linha à parte
            continue
        if em_material:
            col = repartir(chars, MAT, MAT_NUM)
            if re.fullmatch(r'\d+', col['cod'] or '') and col['v_total']:
                materiais.append({**item, 'cod': col['cod'], 'dv': col['dv'], 'material': col['material'],
                                  'un': col['un'], 'qtde': numero(col['qtde']) or 0.0,
                                  'v_unit': numero(col['v_unit']) or 0.0, 'v_total': numero(col['v_total']) or 0.0,
                                  'pagina': pag})
                continue
            if item and col['material'] and not col['cod']:
                materiais[-1]['material'] += ' ' + col['material']
                continue
        col = repartir(chars, ITEM, ITEM_NUM)
        if re.fullmatch(r'\d{3}', col['sq_item'] or ''):
            if re.fullmatch(r'\d{4}', col['sq_serv'] or ''):
                sq_serv = col['sq_serv']
            situ = next((k for k in ('aprovado', 'reprovado', 'digitado') if col[k]), '')
            item = {'tipo': tipo, 'cc': cc, 'cc_nome': cc_nome, 'setor': setor_de(cc_nome),
                    'equipamento': equip, 'seq': seq, 'sq_serv': sq_serv, 'sq_item': col['sq_item'],
                    'servico': col['descricao'], 'mis': col['mis'], 'equipe_rel': col['equipe'],
                    'dt_prev_entrega': col['dt_prev'], 'situacao_item': situ.capitalize(),
                    'valor_item': numero(col[situ]) if situ else None,
                    'rc': re.sub(r'^RC:\s*', '', col['rc']).strip()}
            servicos.append(item)
            em_material = False
            continue
        if item and not em_material and col['descricao'] and not col['sq_item']:
            item['servico'] = (item['servico'] + ' ' + col['descricao']).strip()
            if col['rc'] and not item['rc']:
                item['rc'] = re.sub(r'^RC:\s*', '', col['rc']).strip()

    # a descrição do serviço só fica completa depois das linhas de continuação
    rows = []
    for m in materiais:
        base = next(s for s in servicos if s['seq'] == m['seq'] and s['sq_serv'] == m['sq_serv']
                    and s['sq_item'] == m['sq_item'] and s['cc'] == m['cc'])
        m.update({k: base[k] for k in ('servico', 'rc')})
        rows.append(m)
    for i, r in enumerate(rows):
        r['area'] = r['cc_nome']
        r['ordem'] = i
    return {'relatorio': CODIGO, 'dataset': 'orcamento', 'data_relatorio': data_rel,
            'hora_relatorio': hora_rel, 'rows': rows, 'servicos': servicos, 'totais': totais}
