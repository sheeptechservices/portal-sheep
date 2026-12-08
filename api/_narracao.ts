// ─────────────────────────────────────────────────────────────────────────────
//  A narração das apresentações: a voz gerada pela Cartesia e guardada aqui.
//
//  Cada trecho é gravado pela chave que sai do próprio texto (ver
//  `src/lib/proposta/apresentacao/voz`). Gerar de novo um trecho que não mudou
//  não chama a Cartesia: a voz custa por caractere, e uma proposta revisada
//  dez vezes não pode pagar dez vezes pelo que ficou igual.
//
//  O áudio sai em mp3 mono de 24 kHz a 64 kbps: é a faixa de voz, e um trecho
//  de dez segundos fica perto de 80 kB. A apresentação inteira cabe no que um
//  link de proposta aguenta baixar no celular.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { createHash } from 'crypto';
import { VOZ, assinaturaDoTrecho, chaveValida, textoParaVoz } from '../src/lib/proposta/apresentacao/voz.js';

/** A versão da API da Cartesia. É ela que fixa o formato do pedido. */
const VERSAO_CARTESIA = '2026-08-14';
const TAXA = 24000;
const BITS = 64000;

export const chaveDoTrecho = (texto: string) =>
  createHash('sha256').update(assinaturaDoTrecho(texto), 'utf8').digest('hex');

let tabelaPronta: Promise<unknown> | null = null;

/** A tabela nasce na primeira vez em que é usada. É só uma tabela nova, que a
 *  versão no ar ignora: não quebra nada que já roda. */
function garantirTabela(db: Client) {
  tabelaPronta ??= db.execute(`
    CREATE TABLE IF NOT EXISTS narracao_trechos (
      chave TEXT PRIMARY KEY,
      texto TEXT NOT NULL,
      base64 TEXT NOT NULL,
      duracao REAL NOT NULL,
      criado_em TEXT NOT NULL
    )`).catch(e => { tabelaPronta = null; throw e; });
  return tabelaPronta;
}

/**
 * A duração de um mp3, somando os quadros.
 *
 * Contar quadro a quadro vale para taxa fixa e variável. O cabeçalho ID3 do
 * começo, quando há, é pulado.
 */
export function duracaoDoMp3(buf: Uint8Array): number {
  let i = 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const tamanho = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    i = 10 + tamanho;
  }
  const TAXAS_BITS: Record<string, number[]> = {
    // MPEG 1, camada III
    '1': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    // MPEG 2 e 2.5, camada III
    '2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  };
  const AMOSTRAGENS: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let segundos = 0;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const versao = (buf[i + 1] >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const camada = (buf[i + 1] >> 1) & 0x03; // 1 = camada III
    const indiceBits = (buf[i + 2] >> 4) & 0x0f;
    const indiceTaxa = (buf[i + 2] >> 2) & 0x03;
    const enchimento = (buf[i + 2] >> 1) & 0x01;
    if (versao === 1 || camada !== 1 || indiceBits === 0 || indiceBits === 15 || indiceTaxa === 3) { i++; continue; }
    const kbps = TAXAS_BITS[versao === 3 ? '1' : '2'][indiceBits];
    const taxa = AMOSTRAGENS[versao][indiceTaxa];
    const amostras = versao === 3 ? 1152 : 576;
    const tamanho = Math.floor(((amostras / 8) * kbps * 1000) / taxa) + enchimento;
    if (tamanho < 4) { i++; continue; }
    segundos += amostras / taxa;
    i += tamanho;
  }
  return Math.round(segundos * 100) / 100;
}

/** Confere uma chave da Cartesia listando uma voz: não gasta crédito. */
export async function validarChaveCartesia(chave: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch('https://api.cartesia.ai/voices?limit=1', {
      headers: { Authorization: `Bearer ${chave.trim()}`, 'Cartesia-Version': VERSAO_CARTESIA },
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return { ok: true };
    if (r.status === 401 || r.status === 403) return { ok: false, error: 'Chave recusada pela Cartesia.' };
    return { ok: false, error: `A Cartesia respondeu ${r.status}.` };
  } catch {
    return { ok: false, error: 'Não foi possível falar com a Cartesia.' };
  }
}

/**
 * O trecho narrado: o que já está gravado, ou gerado agora na Cartesia.
 * Devolve a chave e a duração, que é o que a apresentação precisa para tocar.
 */
export async function narrarTrecho(db: Client, chaveApi: string, texto: string)
  : Promise<{ ok: true; chave: string; duracao: number; nova: boolean } | { ok: false; status: number; erro: string }> {
  const fala = textoParaVoz(texto);
  if (fala.length < 2) return { ok: false, status: 400, erro: 'Trecho sem texto.' };
  if (fala.length > 600) return { ok: false, status: 400, erro: 'Trecho longo demais para um só áudio. Divida em frases menores.' };
  await garantirTabela(db);
  const chave = chaveDoTrecho(texto);
  const ja = await db.execute({ sql: 'SELECT duracao FROM narracao_trechos WHERE chave = ?', args: [chave] });
  if (ja.rows[0]) return { ok: true, chave, duracao: Number(ja.rows[0].duracao), nova: false };

  let r: Response;
  try {
    r = await fetch('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chaveApi}`,
        'Cartesia-Version': VERSAO_CARTESIA,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_id: VOZ.modelo,
        transcript: fala,
        voice: { id: VOZ.id },
        language: VOZ.idioma,
        output_format: { container: 'mp3', sample_rate: TAXA, bit_rate: BITS },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, status: 502, erro: 'A Cartesia não respondeu. Tente de novo.' };
  }
  if (!r.ok) {
    const corpo = await r.text().catch(() => '');
    console.error('[narracao] cartesia', r.status, corpo.slice(0, 300));
    const erro = r.status === 401 || r.status === 403 ? 'A chave da Cartesia foi recusada. Confira em Configurações > Integrações.'
      : r.status === 402 ? 'A conta da Cartesia está sem crédito.'
        : r.status === 429 ? 'A Cartesia pediu para esperar. Tente de novo em instantes.'
          : `A Cartesia respondeu ${r.status}.`;
    return { ok: false, status: 502, erro };
  }
  const bytes = new Uint8Array(await r.arrayBuffer());
  const duracao = duracaoDoMp3(bytes);
  if (!duracao) return { ok: false, status: 502, erro: 'A Cartesia devolveu um áudio vazio.' };
  await db.execute({
    sql: `INSERT INTO narracao_trechos (chave, texto, base64, duracao, criado_em) VALUES (?,?,?,?,?)
          ON CONFLICT(chave) DO NOTHING`,
    args: [chave, fala, Buffer.from(bytes).toString('base64'), duracao, new Date().toISOString()],
  });
  return { ok: true, chave, duracao, nova: true };
}

/** As durações dos trechos já gravados, entre as chaves pedidas. */
export async function duracoesDosTrechos(db: Client, chaves: unknown): Promise<Record<string, number>> {
  const lista = (Array.isArray(chaves) ? chaves : []).filter(chaveValida).slice(0, 80) as string[];
  if (!lista.length) return {};
  await garantirTabela(db);
  const r = await db.execute({
    sql: `SELECT chave, duracao FROM narracao_trechos WHERE chave IN (${lista.map(() => '?').join(',')})`,
    args: lista,
  });
  return Object.fromEntries(r.rows.map(x => [String(x.chave), Number(x.duracao)]));
}

/** O áudio de um trecho, em bytes, ou nulo. */
export async function audioDoTrecho(db: Client, chave: string): Promise<Buffer | null> {
  if (!chaveValida(chave)) return null;
  await garantirTabela(db);
  const r = await db.execute({ sql: 'SELECT base64 FROM narracao_trechos WHERE chave = ?', args: [chave] });
  const b = r.rows[0]?.base64;
  return b == null ? null : Buffer.from(String(b), 'base64');
}
