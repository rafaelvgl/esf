"""Teste da ligação GitHub -> Firebase com dados fictícios.

Grava três linhas inventadas em esf2627_etl_teste/conexao, lê de volta, confere e apaga.
Não toca em esf2627_dados e não usa nenhum dado da usina. Não imprime a chave.
"""
import sys, uuid
from etl.carregar_firestore import conectar, gravar, PREFIXO


def main():
    db, fsmod = conectar()
    col = f'{PREFIXO}_etl_teste'
    rows = [{'linha': i, 'texto': f'linha de teste {i}'} for i in range(3)]
    doc = 'conexao-' + uuid.uuid4().hex[:8]
    gravar(db, fsmod, col, doc, rows, {'arquivo': 'teste de conexão'})
    ref = db.collection(col).document(doc)
    meta = ref.get().to_dict() or {}
    lidas = sum(len(p.to_dict().get('rows', [])) for p in ref.collection('partes').stream())
    for p in ref.collection('partes').stream():
        p.reference.delete()
    ref.delete()
    ok = meta.get('linhas') == lidas == 3
    print('Projeto Firebase:', db.project)
    print('TESTE OK: gravou, leu e apagou 3 linhas de teste' if ok else f'TESTE FALHOU: meta={meta.get("linhas")} lidas={lidas}')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
