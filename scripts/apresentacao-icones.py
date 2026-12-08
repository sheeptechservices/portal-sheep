"""Gera icones.ts a partir do mapa P do build.py do kit.
Uso (da raiz do portal):
  python scripts/apresentacao-icones.py ../sheep-presentations/kit src/lib/proposta/apresentacao/icones.ts"""
import ast
import json
import sys

kit, saida = sys.argv[1], sys.argv[2]
src = open(f'{kit}/build.py', encoding='utf-8').read()
arvore = ast.parse(src)
P = None
for no in arvore.body:
    if isinstance(no, ast.Assign) and getattr(no.targets[0], 'id', None) == 'P':
        P = ast.literal_eval(no.value)
assert P, 'mapa P nao achado'

linhas = [
    '// ' + '─' * 77,
    '//  Os ícones das apresentações, os mesmos do kit `sheep-presentations`.',
    '//',
    '//  Vivem à parte dos ícones do portal (`components/icons.tsx`) porque são',
    '//  desenho do deck, que sai como um arquivo só para o cliente: o motor usa',
    '//  este mesmo mapa no navegador (`ic()`), para os botões que ele troca.',
    '//  Gerado por `scripts/apresentacao-icones.py` a partir de `kit/build.py`.',
    '// ' + '─' * 77,
    '',
    'export const ICONES: Record<string, string> = {',
]
for k, v in P.items():
    linhas.append(f'  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)},')
linhas += [
    '};',
    '',
    '/** O ícone em SVG de traço, herdando a cor do texto. */',
    'export function ic(nome: string, tamanho = 16, traco = 2): string {',
    '  return `<svg class="ic" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor" stroke-width="${traco}" stroke-linecap="round" stroke-linejoin="round" '
    + 'aria-hidden="true">${ICONES[nome] ?? \'\'}</svg>`;',
    '}',
    '',
]
open(saida, 'w', encoding='utf-8', newline='\n').write('\n'.join(linhas))
print(len(P), 'icones')
