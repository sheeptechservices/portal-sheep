"""Gera o motor das apresentacoes do portal a partir do kit sheep-presentations.

Uso (da raiz do portal, com o repositorio do kit clonado ao lado):
  python scripts/apresentacao-motor.py ../sheep-presentations/kit     public/propostas/apresentacao/motor.html public/propostas/apresentacao/recursos.json

Rodar de novo sempre que o kit mudar (hovers, navegacao, barra, transicoes):
o portal e o hub ficam com o mesmo motor da skill sheep-apresentacoes.

Do template da M Pericias fica tudo o que nao e conteudo: estilos, palco,
controles, narracao, sons, musica, transicoes, camada interativa e celular.
Os slides viram o marcador <!--SLIDES-->, e o que era da M Pericias (precos,
radar, animacoes sob medida) sai do script.
"""
import json
import re
import sys

kit, saida_html, saida_rec = sys.argv[1], sys.argv[2], sys.argv[3]
t = open(f'{kit}/exemplo-mpericias/deck.tpl.html', encoding='utf-8').read()


def trocar(antigo, novo, conta=1):
    global t
    n = t.count(antigo)
    if n != conta:
        raise SystemExit(f'esperava {conta} ocorrencia(s), achei {n}: {antigo[:80]!r}')
    t = t.replace(antigo, novo)


def trocar_re(padrao, novo, flags=re.S):
    global t
    t2, n = re.subn(padrao, novo, t, count=1, flags=flags)
    if n != 1:
        raise SystemExit(f'padrao nao achado: {padrao[:80]!r}')
    t = t2


# Titulo e cor do cliente.
trocar_re(r'<title>[^<]*</title>', '<title>__TITULO__</title>')
trocar('--m-teal:#3A9D9A; --m-teal-d:#2B7C79; --m-dark:#03222C; --m-mint:#E4F2F1; --m-mint2:#F2F9F8;',
       '--m-teal:__COR__; --m-teal-d:__COR_D__; --m-dark:__COR_K__; --m-mint:__COR_M__; --m-mint2:__COR_M2__;')
trocar('/* Palco 16:9 fixo (1600x900) escalado na tela. Identidade Sheep; teal da M Perícias nos mockups. */',
       '/* Palco 16:9 fixo (1600x900) escalado na tela. Identidade Sheep; a cor do cliente nos mockups. */')
# O verde da M Pericias que sobrou cravado nos estilos vira a cor do cliente.
for cru, var in [('#3A9D9A', 'var(--m-teal)'), ('#2B7C79', 'var(--m-teal-d)'), ('#03222C', 'var(--m-dark)')]:
    t = t.replace(cru, var)

# Os slides saem; entra o marcador.
trocar_re(r'(<div id="prog"></div>\n).*?(\n\s*<div id="corners"></div>)', r'\1<!--SLIDES-->\2')

# Precos da M Pericias.
trocar_re(r'/\* valores comerciais:.*?\n\(function\(\)\{document\.querySelectorAll\(\'\[data-price\]\'\).*?\}\)\(\);\n', '')
trocar('/* ---------- narração (ElevenLabs, voz Leonardo) ---------- */', '/* ---------- narração ---------- */')

# As animacoes sob medida da M Pericias saem; ficam os contadores e a barra da capa.
trocar_re(r"const RADAR=\[.*?\n(function setNum)", r'\1')
trocar_re(r"const ANIM=\{.*?\n\};\n", (
    "const ANIM={\n"
    "  'Capa':{init(sl){sl.querySelectorAll('.cvt-bar i').forEach(i=>i.style.width='0')},"
    "async run(id,sl){await wait(id,900);sl.querySelectorAll('.cvt-bar i').forEach(i=>i.style.width=i.dataset.w+'%')}},\n"
    "};\n"))

# A folha de impressao: o portal registra a proposta gerando o PDF, um slide
# por pagina, sem controles e com tudo revelado. O kit nao imprime; isto e do
# portal.
IMPRESSAO = """<style id="impressao">
@media print{
  @page{size:1600px 900px;margin:0}
  html,body{overflow:visible!important;height:auto!important;background:#F7F8F3!important}
  body::before{display:none!important}
  #stage{position:static!important;transform:none!important;width:1600px!important;height:auto!important;left:auto!important;top:auto!important}
  .slide{position:relative!important;inset:auto!important;width:1600px;height:900px;opacity:1!important;visibility:visible!important;transform:none!important;break-after:page;page-break-after:always;overflow:hidden}
  .slide:last-of-type{break-after:auto;page-break-after:auto}
  *,*::before,*::after{animation:none!important;transition:none!important}
  .rise,[data-s],[data-seq]>*{opacity:1!important;transform:none!important}
  .cvt-bar i{width:var(--w,0)!important}
  .c3l{stroke-dashoffset:0!important}.c3a{opacity:.4!important}.c3m,.c3b,.c3t{opacity:1!important}
  .cmp .recbadge{display:inline-block}
  #prog,#ctrl,#apill,#hint,#wipe,#corners,#rot,.cv-play,.ix-glare{display:none!important}
}
</style>"""
trocar('</style>\n\n<div id="stage">', '</style>' + IMPRESSAO + '\n\n<div id="stage">')

# Os icones dos controles fixos: o build do kit troca __IC_nome__ pelo SVG.
import ast
P = None
for no in ast.parse(open(f'{kit}/build.py', encoding='utf-8').read()).body:
    if isinstance(no, ast.Assign) and getattr(no.targets[0], 'id', None) == 'P':
        P = ast.literal_eval(no.value)


def svg(m):
    return ('<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + P[m.group(1)] + '</svg>')


t = re.sub(r'__IC_([a-z]+)__', svg, t)

# O motor nao usa travessao em lugar nenhum.
for proibido in [chr(0x2014), chr(0x2013)]:
    achados = [m.start() for m in re.finditer(proibido, t)]
    for p in achados:
        print('travessao em', repr(t[max(0, p - 60):p + 20]))
    t = t.replace(proibido, '-')

open(saida_html, 'w', encoding='utf-8', newline='\n').write(t)

k = open(f'{kit}/assets/sheep_k.txt', encoding='utf-8').read().strip()
w = open(f'{kit}/assets/sheep_w.txt', encoding='utf-8').read().strip()
if not k.startswith('data:'):
    k = 'data:image/png;base64,' + k
if not w.startswith('data:'):
    w = 'data:image/png;base64,' + w
audio = json.load(open(f'{kit}/assets/audio_assets.json', encoding='utf-8'))
# O build do kit cola KEYWAV, UIWAV e MUSWAV como texto cru no script.
rec = {'SHEEP_K': k, 'SHEEP_W': w, 'KEYWAV': audio['KEYWAV'], 'UIWAV': audio['UIWAV'], 'MUSWAV': audio['MUSWAV']}
json.dump(rec, open(saida_rec, 'w', encoding='utf-8'), separators=(',', ':'))

sobra = sorted(set(re.findall(r'__[A-Z_]+__', t)))
print('marcadores:', sobra)
print('motor', len(t), 'recursos', sum(len(v) for v in rec.values()))
