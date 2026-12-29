#!/usr/bin/env python3
"""Leva para o painel o que foi lançado no site (serviços de terceiros, comissionamento e equipe dos materiais).

  python3 publicar/copiar_dados.py --atual LINHAS STATUS EQUIPES --saida PASTA

--atual: os três arquivos de linhas JSON lidos do painel (data/terceiros/linhas, data/comissionamento/status,
         data/orcamento/equipes), com id, data e version.
Lê a cópia aberta do site (sem login). Se o acesso por link estiver fechado, para sem mudar nada.
Escreve um JSON por documento que mudou e imprime a lista de gravações (op, path, file_path, ifVersion).
Valor preenchido só no painel é mantido e listado em "so_no_painel".
Documento que existe no painel e não existe mais no site aparece em "apagados", só como aviso.
As fotos não são copiadas: ficam no site.
"""
import argparse, json, pathlib, sys, urllib.request
BASE = 'https://firestore.googleapis.com/v1/projects/processo-80456/databases/(default)/documents/'
FONTES = [('esf2627_publico_terceiros', 'data/terceiros/linhas'), ('esf2627_comissionamento_status', 'data/comissionamento/status'), ('esf2627_orcamento_equipes', 'data/orcamento/equipes')]

def valor(x):
    k, v = next(iter(x.items()))
    if k == 'integerValue': return int(v)
    if k == 'nullValue': return None
    if k == 'mapValue': return {a: valor(b) for a, b in v.get('fields', {}).items()}
    if k == 'arrayValue': return [valor(b) for b in v.get('values', [])]
    return v
def baixar(col):
    out, tok = {}, ''
    while True:
        with urllib.request.urlopen(f'{BASE}{col}?pageSize=300' + (f'&pageToken={tok}' if tok else ''), timeout=60) as r: d = json.load(r)
        for x in d.get('documents', []):
            o = {k: valor(v) for k, v in x.get('fields', {}).items() if k not in ('atualizado_em', 'por', 'fotos')}
            if 'turno' in o: o['equipe'] = o.pop('turno')
            out[x['name'].split('/')[-1]] = o
        tok = d.get('nextPageToken', '')
        if not tok: return out
def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--atual', nargs=3, required=True); ap.add_argument('--saida', required=True); a = ap.parse_args()
    saida = pathlib.Path(a.saida); saida.mkdir(parents=True, exist_ok=True); ops, apagados, so_painel = [], [], []
    for (col, caminho), arq in zip(FONTES, a.atual):
        atual = {}
        for l in pathlib.Path(arq).read_text(encoding='utf-8').splitlines():
            if l.startswith('{'):
                d = json.loads(l)
                if 'id' in d and 'data' in d: atual[d['id']] = d
        site = baixar(col)
        if caminho.startswith('data/terceiros') and not site: sys.exit('Site sem serviços na cópia aberta: nada foi mudado.')
        for i, o in site.items():
            limpo = lambda x: {k: v for k, v in x.items() if v not in (None, '')}
            # Valor que só existe no painel não é apagado por campo vazio do site: fica e entra no aviso.
            if i in atual:
                for k, v in atual[i]['data'].items():
                    if v not in (None, '') and o.get(k) in (None, ''): o[k] = v; so_painel.append(f'{caminho}/{i}: {k} = {v}')
            if i in atual and limpo(atual[i]['data']) == limpo(o): continue
            f = saida / (caminho.replace('/', '__') + '__' + i + '.json'); f.write_text(json.dumps(o, ensure_ascii=False), encoding='utf-8')
            op = {'op': 'set', 'path': f'{caminho}/{i}', 'file_path': str(f.resolve())}
            if i in atual: op['ifVersion'] = atual[i]['version']
            ops.append(op)
        apagados += [f'{caminho}/{i}' for i in atual if i not in site]
    print(json.dumps({'gravar': ops, 'apagados': apagados, 'so_no_painel': so_painel}, ensure_ascii=False))
try: main()
except urllib.error.HTTPError as e: sys.exit(f'Site fechado ou fora do ar ({e.code}): nada foi mudado.')
