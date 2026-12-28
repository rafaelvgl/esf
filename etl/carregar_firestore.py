"""Grava no Firestore os datasets montados por etl.comparar, no mesmo formato que a página
carregar-dados.html usa (esf2627_dados/{id} + partes/{i}).

A chave da conta de serviço vem da variável de ambiente FIREBASE_SERVICE_ACCOUNT (o secret
do GitHub). O script nunca imprime a chave.

    python -m etl.carregar_firestore dados            # grava de verdade
    python -m etl.carregar_firestore dados --teste    # grava em esf2627_etl_teste, confere e apaga
    python -m etl.carregar_firestore dados --simular  # não conecta; só mostra o que gravaria
"""
import argparse, json, os, sys
from etl import comparar, publico

PREFIXO = 'esf2627'
LIMITE_PARTE = 450000


def partes_de(rows):
    partes, atual, tam = [], [], 2
    for r in rows:
        t = len(json.dumps(r, ensure_ascii=False, separators=(',', ':'))) + 1
        if atual and tam + t > LIMITE_PARTE:
            partes.append(atual); atual, tam = [], 2
        atual.append(r); tam += t
    if atual or not partes:
        partes.append(atual)
    return partes


def conectar():
    import firebase_admin
    from firebase_admin import credentials, firestore
    bruto = os.environ.get('FIREBASE_SERVICE_ACCOUNT', '')
    if not bruto.strip():
        sys.exit('FIREBASE_SERVICE_ACCOUNT não está definido')
    cred = credentials.Certificate(json.loads(bruto))
    firebase_admin.initialize_app(cred)
    return firestore.client(), firestore


def gravar(db, fsmod, colecao, ds, rows, info):
    partes = partes_de(rows)
    ref = db.collection(colecao).document(ds)
    antes = ref.get()
    n_antes = (antes.to_dict() or {}).get('partes', 0) if antes.exists else 0
    for i, p in enumerate(partes):
        ref.collection('partes').document(str(i)).set({'rows': p})
    for i in range(len(partes), n_antes):
        ref.collection('partes').document(str(i)).delete()
    ref.set({'partes': len(partes), 'linhas': len(rows), 'arquivo': info.get('arquivo', ''),
             'por': 'carga automática (GitHub)', 'atualizado_em': fsmod.SERVER_TIMESTAMP})
    return len(partes)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('raiz')
    ap.add_argument('--teste', action='store_true')
    ap.add_argument('--simular', action='store_true')
    ap.add_argument('--so', nargs='*', help='só estes datasets')
    a = ap.parse_args(argv)
    montado = comparar.montar(a.raiz)
    if a.so:
        montado = {k: v for k, v in montado.items() if k in a.so}
    for ds, (rows, info) in montado.items():
        print(f'{ds}: {len(rows)} linhas, {len(partes_de(rows))} parte(s) — {info["arquivo"]}')
    if a.simular:
        return 0
    db, fsmod = conectar()
    colecao = f'{PREFIXO}_etl_teste' if a.teste else f'{PREFIXO}_dados'
    for ds, (rows, info) in montado.items():
        n = gravar(db, fsmod, colecao, ds, rows, info)
        print(f'gravado {colecao}/{ds} em {n} parte(s)')
    if a.teste:
        ok = True
        for ds, (rows, _) in montado.items():
            ref = db.collection(colecao).document(ds)
            meta = ref.get().to_dict() or {}
            lidas = sum(len(p.to_dict().get('rows', [])) for p in ref.collection('partes').stream())
            print(f'conferência {ds}: meta {meta.get("linhas")} linhas, partes somam {lidas}')
            ok &= meta.get('linhas') == lidas == len(rows)
            for p in ref.collection('partes').stream():
                p.reference.delete()
            ref.delete()
        print('TESTE OK: leitura igual à gravação; coleção de teste apagada' if ok else 'TESTE FALHOU')
        return 0 if ok else 1
    publico.atualizar(db, fsmod, PREFIXO, montado, partes_de)
    return 0


if __name__ == '__main__':
    sys.exit(main())
