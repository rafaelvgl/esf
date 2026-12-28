"""Mantém em dia a cópia aberta do painel (esf2627_publico), lida sem login enquanto o acesso por
link estiver aberto (carregar-dados.html > Acesso por link). Mesmas regras de publico.js: só saem os
campos de publico-campos.json, e os valores em R$ só se a cópia foi aberta com valores.

Os dados com nome de pessoas (alocacao, excecoes) não passam por aqui: quem copia é a página."""
import json, pathlib

ARQUIVO = pathlib.Path(__file__).resolve().parent.parent / 'publico-campos.json'


def filtrar(ds, rows, valores, regras=None):
    regra = (regras or json.loads(ARQUIVO.read_text(encoding='utf-8'))).get(ds)
    if not regra or regra.get('pessoas') or (regra.get('so_com_valores') and not valores):
        return None
    campos = regra['campos'] + (regra.get('valores', []) if valores else [])
    return [{c: r[c] for c in campos if c in r} for r in rows]


def atualizar(db, fsmod, prefixo, montado, partes_de):
    cfg = db.collection(f'{prefixo}_publico').document('_config').get()
    cfg = (cfg.to_dict() or {}) if cfg.exists else {}
    if not cfg.get('aberto'):
        return
    for ds, (rows, _) in montado.items():
        abertas = filtrar(ds, rows, bool(cfg.get('valores')))
        if not abertas:
            continue
        ref = db.collection(f'{prefixo}_publico').document(ds)
        antes = ref.get()
        n_antes = (antes.to_dict() or {}).get('partes', 0) if antes.exists else 0
        partes = partes_de(abertas)
        for i, p in enumerate(partes):
            ref.collection('partes').document(str(i)).set({'rows': p})
        for i in range(len(partes), n_antes):
            ref.collection('partes').document(str(i)).delete()
        ref.set({'partes': len(partes), 'linhas': len(abertas), 'atualizado_em': fsmod.SERVER_TIMESTAMP})
        print(f'cópia aberta {ds}: {len(abertas)} linhas' + ('' if cfg.get('valores') else ', sem valores'))
