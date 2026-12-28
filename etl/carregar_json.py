"""Grava no Firestore os arquivos JSON prontos do painel (comissionamento.json, seguranca.json)
que ficam na pasta painel/ do repositório privado de dados. Cada arquivo tem o formato
{"rows": [...]} e vira o dataset esf2627_dados/{nome do arquivo}, igual à página carregar-dados.html.

    python -m etl.carregar_json ../dados            # grava de verdade
    python -m etl.carregar_json ../dados --simular  # não conecta; só mostra o que gravaria
"""
import argparse, json, pathlib, sys
from etl import publico
from etl.carregar_firestore import PREFIXO, conectar, gravar, partes_de

ACEITOS = {'comissionamento', 'seguranca'}


def ler(raiz):
    pasta = pathlib.Path(raiz) / 'painel'
    saida = {}
    for f in sorted(pasta.glob('*.json')) if pasta.is_dir() else []:
        if f.stem not in ACEITOS:
            print(f'ignorado {f.name}: nome não esperado')
            continue
        dados = json.loads(f.read_text(encoding='utf-8'))
        rows = dados.get('rows') if isinstance(dados, dict) else dados
        if not isinstance(rows, list):
            sys.exit(f'{f.name}: esperado {{"rows": [...]}}')
        saida[f.stem] = (rows, {'arquivo': f.name})
    return saida


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('raiz')
    ap.add_argument('--simular', action='store_true')
    a = ap.parse_args(argv)
    montado = ler(a.raiz)
    if not montado:
        print('nenhum arquivo em painel/')
        return 0
    for ds, (rows, info) in montado.items():
        print(f'{ds}: {len(rows)} linhas, {len(partes_de(rows))} parte(s) — {info["arquivo"]}')
    if a.simular:
        return 0
    db, fsmod = conectar()
    for ds, (rows, info) in montado.items():
        n = gravar(db, fsmod, f'{PREFIXO}_dados', ds, rows, info)
        print(f'gravado {PREFIXO}_dados/{ds} em {n} parte(s)')
    publico.atualizar(db, fsmod, PREFIXO, montado, partes_de)
    return 0


if __name__ == '__main__':
    sys.exit(main())
