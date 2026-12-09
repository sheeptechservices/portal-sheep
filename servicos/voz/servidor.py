# A voz das apresentações do portal: o Kokoro, na VPS, por HTTP.
#
# O portal roda na Vercel, onde o modelo (300 MB, Python e espeak) não cabe.
# Aqui ele roda como roda no bot do WhatsApp, com a mesma voz em português.
#
# Sem chave: cada pedido traz um tíquete de uso único que o portal acabou de
# criar, e este serviço o confere no próprio portal antes de gastar
# processador. Tíquete que não vale, ou que já foi usado, não fala nada.
#
#   POST /voz/falar  {"texto": "...", "ticket": "..."}  -> audio/mpeg
#   GET  /voz/saude                                     -> {"ok": true}
#
# Um trecho por vez: são dois processadores, e o Kokoro já usa os dois.
import json
import os
import re
import subprocess
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from kokoro_onnx import Kokoro

MODELOS = os.environ.get('KOKORO_MODELOS', '/opt/kokoro/modelos')
PORTAL = os.environ.get('PORTAL_URL', 'https://portal.sheeptechnology.com.br').rstrip('/')
VOZES = {'pm_alex', 'pm_santa', 'pf_dora'}
VOZ_PADRAO = os.environ.get('KOKORO_VOZ', 'pm_alex')
TEXTO_MAX = 600
PEDACO_MAX = 300
PAUSA_S = 0.18

kokoro = Kokoro(os.path.join(MODELOS, 'kokoro-v1.0.onnx'), os.path.join(MODELOS, 'voices-v1.0.bin'))
uma_por_vez = threading.Lock()


def pedacos(texto):
    """De frase em frase, até o teto de fonemas que o modelo aguenta por vez."""
    frases = [f.strip() for f in re.split(r'(?<=[.!?;:])\s+|\n+', texto) if f.strip()]
    atual = ''
    for f in frases:
        if atual and len(atual) + 1 + len(f) > PEDACO_MAX:
            yield atual
            atual = f
        else:
            atual = f'{atual} {f}'.strip()
    if atual:
        yield atual


def ticket_vale(ticket):
    """O portal confere e queima o tíquete. Qualquer falha é recusa."""
    if not re.fullmatch(r'[0-9a-f]{64}', ticket or ''):
        return False
    corpo = json.dumps({'action': 'voz-ticket', 'ticket': ticket}).encode()
    pedido = urllib.request.Request(f'{PORTAL}/api/admin-data', data=corpo, method='POST',
                                    headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(pedido, timeout=15) as r:
            return r.status == 200 and json.loads(r.read() or b'{}').get('ok') is True
    except Exception:
        return False


def falar(texto, voz):
    """O texto em mp3 mono de 24 kHz a 64 kbps, o formato que o portal guarda."""
    partes = []
    taxa = 24000
    with uma_por_vez:
        for trecho in pedacos(texto):
            amostras, taxa = kokoro.create(trecho, voice=voz, speed=1.0, lang='pt-br')
            partes.append(amostras)
            partes.append(np.zeros(int(taxa * PAUSA_S), dtype=np.float32))
    # A pausa do fim sai: ela só serve entre um pedaço e outro.
    som = np.concatenate(partes[:-1]) if len(partes) > 1 else np.zeros(1, dtype=np.float32)
    pcm = (np.clip(som, -1.0, 1.0) * 32767).astype(np.int16).tobytes()
    r = subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-f', 's16le', '-ar', str(taxa), '-ac', '1', '-i', 'pipe:0',
         '-ar', '24000', '-ac', '1', '-b:a', '64k', '-f', 'mp3', 'pipe:1'],
        input=pcm, capture_output=True, check=True)
    return r.stdout


class Pedido(BaseHTTPRequestHandler):
    def _json(self, status, dados):
        corpo = json.dumps(dados).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        if self.path == '/voz/saude':
            return self._json(200, {'ok': True})
        return self._json(404, {'error': 'não encontrado'})

    def do_POST(self):
        if self.path != '/voz/falar':
            return self._json(404, {'error': 'não encontrado'})
        try:
            tamanho = min(int(self.headers.get('Content-Length') or 0), 20000)
            dados = json.loads(self.rfile.read(tamanho) or b'{}')
        except Exception:
            return self._json(400, {'error': 'pedido inválido'})
        texto = str(dados.get('texto') or '').strip()
        voz = str(dados.get('voz') or VOZ_PADRAO)
        if not texto or len(texto) > TEXTO_MAX:
            return self._json(400, {'error': 'texto vazio ou longo demais'})
        if voz not in VOZES:
            return self._json(400, {'error': 'voz desconhecida'})
        if not ticket_vale(str(dados.get('ticket') or '')):
            return self._json(403, {'error': 'tíquete inválido'})
        try:
            mp3 = falar(texto, voz)
        except Exception as e:
            print('[voz] falhou:', e, flush=True)
            return self._json(500, {'error': 'a voz falhou'})
        self.send_response(200)
        self.send_header('Content-Type', 'audio/mpeg')
        self.send_header('Content-Length', str(len(mp3)))
        self.end_headers()
        self.wfile.write(mp3)

    def log_message(self, formato, *args):
        print('[voz]', self.address_string(), formato % args, flush=True)


if __name__ == '__main__':
    print('[voz] ouvindo na porta 8000', flush=True)
    ThreadingHTTPServer(('0.0.0.0', 8000), Pedido).serve_forever()
