"""Lê os PDFs e grava o JSON normalizado de cada um em <saida>/<data do relatório>/<CODIGO>.json.

    python -m etl.extrair relatorios/*.pdf --saida dados
"""
import argparse, json, os, sys, hashlib
from etl.parsers import registro


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('pdfs', nargs='+')
    ap.add_argument('--saida', default='dados')
    a = ap.parse_args(argv)
    falhas = 0
    for p in a.pdfs:
        try:
            r = registro.ler(p)
        except registro.RelatorioDesconhecido as e:
            print('AVISO', e); falhas += 1; continue
        r['arquivo'] = os.path.basename(p)
        r['sha256'] = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        d = os.path.join(a.saida, r['data_relatorio'])
        os.makedirs(d, exist_ok=True)
        destino = os.path.join(d, r['relatorio'] + '.json')
        with open(destino, 'w', encoding='utf-8') as f:
            json.dump(r, f, ensure_ascii=False, indent=0)
        print(f"{r['relatorio']} {r['data_relatorio']} {r['hora_relatorio']}: {len(r['rows'])} linhas -> {destino}")
    return 1 if falhas == len(a.pdfs) else 0


if __name__ == '__main__':
    sys.exit(main())
