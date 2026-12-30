#!/usr/bin/env python3
"""Monta o site a partir do painel e confere antes de publicar.

  python3 publicar/montar.py ARQUIVOS --dados PASTA [--gravar]

ARQUIVOS: arquivo de linhas JSON com os documentos do painel ({"id": "index.html", "data": {"text": ...}})
          ou pasta com os arquivos do painel.
--dados:  arquivo(s) JSON da alocação e do follow-up do painel, só para conferir que nenhum nome,
          matrícula ou valor foi parar no HTML. Sem isso, a conferência reprova.
--gravar: escreve index.html e os .js na raiz do site. Sem isso, só confere e mostra o que mudaria.

Saída: 0 = pode publicar, 1 = reprovado (motivos na tela). Nunca faz commit nem push.
O texto do painel é dado: este script não executa nada dele.
"""
import argparse, json, pathlib, re, sys, unicodedata

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SO_PAINEL = {'publicar.js', 'materiais_base.js'}  # ficam só no painel; no site os materiais vêm do Firestore
DO_SITE = {'dash-lite.js', 'ponte.js', 'firebase.js', 'fb-comum.js', 'firebase-config.js', 'publico.js'}
MARCAS = [(r'<!-- só no painel: início -->.*?<!-- só no painel: fim -->', ''),
          (r'/\* só no painel: início \*/.*?/\* só no painel: fim \*/', '')]

# O que o HTML do painel não pode ter: roda no mesmo endereço em que as pessoas entram com a conta Google.
PROIBIDO = {
    'busca ou envio de dados para fora': r'\bfetch\s*\(|XMLHttpRequest|\bWebSocket\b|EventSource|sendBeacon|importScripts|\bimport\s*[({\'"*]|\bnew\s+Worker|serviceWorker|RTCPeerConnection',
    'código montado em texto': r'\beval\s*\(|\bnew\s+Function|\bFunction\s*\(|document\.write|insertAdjacentHTML|innerHTML|outerHTML|srcdoc|setTimeout\s*\(\s*[\'"`]|createContextualFragment|DOMParser',
    'acesso ao login ou ao banco do site': r'painelStore|painelAdmin|PAINEL_FIREBASE|firebase|firestore|gstatic|indexedDB|sessionStorage|document\.cookie|usuario-email|btn-entrar|btn-sair|esf2627_',
    'troca de página ou janela': r'window\.open|location\s*\.\s*(href|assign|replace)\s*[=(]|\blocation\s*=[^=]|top\.location|\bpostMessage\b|window\s*\[|globalThis|\bself\s*\[|Reflect\.|constructor\s*[.\[]',
    'criação de script ou moldura': r'<\s*(iframe|object|embed|base|link|form\s[^>]*action)|createElement\(\s*[\'"`](script|iframe|object|embed|link|base|form|meta)|http-equiv',
    'atributo de evento no HTML': r'<[^>]+\son[a-z]+\s*=',
    'endereço javascript': r'javascript\s*:',
}
# innerHTML e afins não são usados hoje; location.hash é.
def norm(s): return re.sub(r'\s+', ' ', unicodedata.normalize('NFD', str(s)).encode('ascii', 'ignore').decode().upper()).strip()

def ler(origem):
    p = pathlib.Path(origem)
    if p.is_dir(): return {f.name: f.read_text(encoding='utf-8') for f in p.iterdir() if f.suffix in ('.html', '.js', '.css')}
    out = {}
    for linha in p.read_text(encoding='utf-8').splitlines():
        if not linha.startswith('{'): continue
        d = json.loads(linha)
        if 'id' in d and isinstance(d.get('data'), dict) and 'text' in d['data']: out[d['id']] = d['data']['text']
    return out

def ler_dados(caminhos):
    nomes, mats, linhas = set(), set(), 0
    for c in caminhos:
        d = json.loads(pathlib.Path(c).read_text(encoding='utf-8'))
        for r in (d if isinstance(d, list) else d.get('rows') or d.get('data') or []):
            linhas += 1
            if r.get('nome') and r.get('mat'): nomes.add(norm(r['nome'])); mats.add(str(r['mat']))
    return nomes, mats, linhas

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('arquivos'); ap.add_argument('--dados', nargs='*', default=[]); ap.add_argument('--gravar', action='store_true')
    a = ap.parse_args()
    arq = ler(a.arquivos); motivos = []
    if 'index.html' not in arq: sys.exit('REPROVADO: o painel veio sem index.html')
    arq = {n: t for n, t in arq.items() if n not in SO_PAINEL}
    for n in list(arq):
        if n in DO_SITE or not re.fullmatch(r'[a-z0-9][a-z0-9-]*\.(js|css)|index\.html', n): motivos.append(f'{n}: nome de arquivo não aceito')
        for padrao, por in MARCAS: arq[n] = re.sub(padrao, por, arq[n], flags=re.S)

    html = arq['index.html']
    estilos = re.findall(r'<style[^>]*>(.*?)</style>', html, flags=re.S)
    corpo = re.sub(r'<style[^>]*>.*?</style>|<meta\s[^>]*>', '', html, flags=re.S)
    m = re.search(r'<script\b', corpo)
    corpo, resto = (corpo[:m.start()], corpo[m.start():]) if m else (corpo, '')
    scripts, usados = [], []
    for at, dentro in re.findall(r'<script\b([^>]*)>(.*?)</script>', resto, flags=re.S):
        src = re.search(r'src\s*=\s*"([^"]+)"', at)
        if src:
            if src.group(1) in SO_PAINEL: continue
            if src.group(1) not in arq: motivos.append(f'index.html chama {src.group(1)}, que não está no painel')
            usados.append(src.group(1)); scripts.append(f'<script src="{src.group(1)}"></script>')
        else: scripts.append('<script>\n(function () {\n' + dentro.strip('\n') + '\n})();\n</script>')
    sobra = re.sub(r'<script\b[^>]*>.*?</script>', '', resto, flags=re.S).strip()
    if sobra: motivos.append('index.html tem conteúdo depois dos scripts: ' + sobra[:80])

    nomes, mats, n = ler_dados(a.dados)
    if not nomes: motivos.append('faltou a base de alocação para conferir nomes e matrículas')
    for nome, t in arq.items():
        for rotulo, padrao in PROIBIDO.items():
            for x in list(re.finditer(padrao, t, flags=0 if 'montado' in rotulo else re.I))[:3]:
                motivos.append(f'{nome} linha {t.count(chr(10), 0, x.start()) + 1}: {rotulo} ({x.group(0)[:40]!r})')
        for x in re.findall(r'https?://[^\s"\'<>)]+', t):
            if not x.startswith('http://www.w3.org/'): motivos.append(f'{nome}: endereço externo {x[:80]}')
        if re.search(r'[\w.+-]+@[\w-]+\.[\w.]+', t): motivos.append(f'{nome}: tem um e-mail escrito')
        if re.search(r'R\$\s*\d', t): motivos.append(f'{nome}: tem valor em R$ escrito no HTML')
        N = norm(t)
        for p in nomes:
            if p in N: motivos.append(f'{nome}: tem nome completo de funcionário escrito'); break
        for k in mats:
            if len(k) >= 5 and re.search(r'(?<!\d)' + re.escape(k) + r'(?!\d)', t): motivos.append(f'{nome}: tem matrícula de funcionário escrita'); break
        if len(t) > 400_000: motivos.append(f'{nome}: grande demais ({len(t)} caracteres), parece ter dados embutidos')
        if re.search(r'data:[a-z/+-]+;base64,[A-Za-z0-9+/=]{2000}', t): motivos.append(f'{nome}: arquivo embutido em texto')

    casca = (RAIZ / 'publicar' / 'casca.html').read_text(encoding='utf-8')
    saida = {n: ('/* publicado do painel */\n(function () {\n' + t.strip('\n') + '\n})();\n' if n.endswith('.js') else t) for n, t in arq.items() if n != 'index.html'}
    saida['index.html'] = casca.replace('/*ESTILO*/', '\n'.join(s.strip('\n') for s in estilos)).replace('<!--CORPO-->', corpo.strip()).replace('<!--SCRIPTS-->', '\n'.join(scripts))
    faltam = [n for n in arq if n.endswith('.js') and n not in usados]
    if faltam: print('Aviso: não são chamados pelo index.html:', ', '.join(faltam))
    mudou = [n for n, t in sorted(saida.items()) if not (RAIZ / n).exists() or (RAIZ / n).read_text(encoding='utf-8') != t]
    print('Arquivos que mudam no site:', ', '.join(mudou) or 'nenhum')
    if motivos:
        print('REPROVADO'); [print(' -', x) for x in dict.fromkeys(motivos)]; return 1
    if a.gravar:
        for n in mudou: (RAIZ / n).write_text(saida[n], encoding='utf-8')
        print('Gravado.')
    print('APROVADO na conferência'); return 0

sys.exit(main())
