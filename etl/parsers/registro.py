"""Escolhe o leitor pelo código impresso no relatório."""
from . import esr06015, mir01570, mir01550
from .base import codigo_relatorio

LEITORES = {m.CODIGO: m for m in (esr06015, mir01570, mir01550)}


class RelatorioDesconhecido(Exception):
    pass


def ler(pdf_path):
    cod = codigo_relatorio(pdf_path)
    if cod not in LEITORES:
        # o relatório de apontamentos de OS ainda não existe; quando chegar, ganha um leitor aqui
        raise RelatorioDesconhecido(f'{pdf_path}: relatório {cod or "sem código"} ainda não tem leitor')
    return LEITORES[cod].ler(pdf_path)
