// ─────────────────────────────────────────────────────────────────────────────
//  A narração das apresentações: a voz gerada e guardada aqui.
//
//  A voz principal é a Cartesia (João, Sonic 3.5), a mesma da skill de
//  apresentações, em mp3 de 44,1 kHz a 128 kbps. A chave fica no cofre
//  (Configurações > Integrações).
//
//  A reserva é o Kokoro, que roda na VPS da Sheep, ao lado do bot
//  (`servicos/voz`): ele não cabe numa função da Vercel (modelo de 300 MB,
//  Python e espeak). Sem chave entre os dois: cada pedido leva um tíquete de
//  uso único, criado aqui na hora, que o serviço de voz confere de volta no
//  portal (`voz-ticket`) e que morre no uso ou em dois minutos. O áudio dele
//  sai em mp3 mono de 24 kHz a 64 kbps.
//
//  Cada trecho é guardado pela chave que sai do próprio texto e da voz (ver
//  `src/lib/proposta/apresentacao/voz`): um trecho que não mudou nunca é
//  pedido de novo, e as duas vozes moram lado a lado.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { createHash, randomBytes } from 'crypto';
import {
  ORDEM_DAS_VOZES, VOZES, assinaturaDoTrecho, chaveValida, textoParaVoz, type NomeDaVoz,
} from '../src/lib/proposta/apresentacao/voz.js';
import { CARTESIA_KEY, CARTESIA_VERSAO, getIntegrationCredential } from './_credentials.js';
import { roteiroDaApresentacao } from '../src/lib/proposta/apresentacao/montar.js';
import type { DadosProposta } from '../src/lib/proposta/tipos.js';

/** Onde o serviço de voz responde. O caminho /voz/ chega a ele pelo Traefik
 *  da VPS, no mesmo domínio da Evolution. */
const SERVICO_DE_VOZ = (process.env.VOZ_URL ?? 'https://evolutionapi.sheeptechnology.com.br').replace(/\/+$/, '');
const VIDA_DO_TICKET_MS = 2 * 60_000;

export const chaveDoTrecho = (texto: string, voz: NomeDaVoz = 'cartesia') =>
  createHash('sha256').update(assinaturaDoTrecho(texto, voz), 'utf8').digest('hex');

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

let ticketsProntos: Promise<unknown> | null = null;
function garantirTickets(db: Client) {
  ticketsProntos ??= db.execute(`
    CREATE TABLE IF NOT EXISTS voz_tickets (
      ticket TEXT PRIMARY KEY,
      expira_em TEXT NOT NULL
    )`).catch(e => { ticketsProntos = null; throw e; });
  return ticketsProntos;
}

/** Um tíquete novo, de uso único, para um pedido ao serviço de voz. */
async function criarTicket(db: Client): Promise<string> {
  await garantirTickets(db);
  const ticket = randomBytes(32).toString('hex');
  const agora = Date.now();
  await db.batch([
    // Os vencidos saem de carona: a tabela não cresce.
    { sql: 'DELETE FROM voz_tickets WHERE expira_em < ?', args: [new Date(agora).toISOString()] },
    { sql: 'INSERT INTO voz_tickets (ticket, expira_em) VALUES (?, ?)', args: [ticket, new Date(agora + VIDA_DO_TICKET_MS).toISOString()] },
  ], 'write');
  return ticket;
}

/** O serviço de voz conferindo um tíquete: vale uma vez, e só dentro do
 *  prazo. A conferência já o apaga. */
export async function queimarTicket(db: Client, ticket: unknown): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(String(ticket ?? ''))) return false;
  await garantirTickets(db);
  const r = await db.execute({
    sql: 'DELETE FROM voz_tickets WHERE ticket = ? AND expira_em >= ? RETURNING ticket',
    args: [String(ticket), new Date().toISOString()],
  });
  return r.rows.length === 1;
}

type Gerado = { ok: true; bytes: Uint8Array } | { ok: false; status: number; erro: string };

/** O trecho na voz da Cartesia. Sem chave no cofre, nem tenta. */
async function gerarNaCartesia(db: Client, fala: string): Promise<Gerado> {
  const cred = await getIntegrationCredential(db, CARTESIA_KEY).catch(() => null);
  if (!cred?.value) return { ok: false, status: 503, erro: 'A Cartesia não está conectada em Configurações > Integrações.' };
  const v = VOZES.cartesia;
  let r: Response;
  try {
    r = await fetch('https://api.cartesia.ai/tts/bytes', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cred.value}`,
        'Cartesia-Version': CARTESIA_VERSAO,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model_id: v.modelo,
        transcript: fala,
        voice: { id: v.id },
        language: v.idioma,
        output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
      }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    return { ok: false, status: 502, erro: 'A Cartesia não respondeu.' };
  }
  if (!r.ok) {
    const corpo = await r.text().catch(() => '');
    console.error('[narracao] cartesia', r.status, corpo.slice(0, 300));
    return { ok: false, status: 502, erro: `A Cartesia respondeu ${r.status}.` };
  }
  return { ok: true, bytes: new Uint8Array(await r.arrayBuffer()) };
}

/** O trecho na voz do Kokoro, pelo serviço da VPS. */
async function gerarNoKokoro(db: Client, fala: string): Promise<Gerado> {
  let r: Response;
  try {
    r = await fetch(`${SERVICO_DE_VOZ}/voz/falar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: fala, voz: VOZES.kokoro.id, ticket: await criarTicket(db) }),
      // O Kokoro leva alguns segundos por trecho, e os pedidos fazem fila lá.
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    return { ok: false, status: 502, erro: 'O serviço de voz não respondeu. Tente de novo.' };
  }
  if (!r.ok) {
    const corpo = await r.text().catch(() => '');
    console.error('[narracao] servico de voz', r.status, corpo.slice(0, 300));
    return { ok: false, status: 502, erro: `O serviço de voz respondeu ${r.status}.` };
  }
  return { ok: true, bytes: new Uint8Array(await r.arrayBuffer()) };
}

type Narrado = { ok: true; chave: string; duracao: number; nova: boolean; voz: NomeDaVoz }
  | { ok: false; status: number; erro: string };

/** Um trecho numa voz: o que já está gravado, ou gerado agora e guardado. */
async function narrarNaVoz(db: Client, texto: string, voz: NomeDaVoz): Promise<Narrado> {
  const fala = textoParaVoz(texto);
  await garantirTabela(db);
  const chave = chaveDoTrecho(texto, voz);
  const ja = await db.execute({ sql: 'SELECT duracao FROM narracao_trechos WHERE chave = ?', args: [chave] });
  if (ja.rows[0]) return { ok: true, chave, duracao: Number(ja.rows[0].duracao), nova: false, voz };
  const g = voz === 'cartesia' ? await gerarNaCartesia(db, fala) : await gerarNoKokoro(db, fala);
  if (!g.ok) return g;
  const duracao = duracaoDoMp3(g.bytes);
  if (!duracao) return { ok: false, status: 502, erro: 'A voz voltou com um áudio vazio.' };
  await db.execute({
    sql: `INSERT INTO narracao_trechos (chave, texto, base64, duracao, criado_em) VALUES (?,?,?,?,?)
          ON CONFLICT(chave) DO NOTHING`,
    args: [chave, fala, Buffer.from(g.bytes).toString('base64'), duracao, new Date().toISOString()],
  });
  return { ok: true, chave, duracao, nova: true, voz };
}

/** O texto que a voz aceita, ou o motivo de não aceitar. */
function falaRecusada(texto: string): string | null {
  const fala = textoParaVoz(texto);
  if (fala.length < 2) return 'Trecho sem texto.';
  if (fala.length > 600) return 'Trecho longo demais para um só áudio. Divida em frases menores.';
  return null;
}

/**
 * O trecho narrado: na Cartesia, e no Kokoro quando ela falha. Devolve a
 * chave, a duração e a voz que ficou, que é o que a tela precisa.
 */
export async function narrarTrecho(db: Client, texto: string): Promise<Narrado> {
  const recusa = falaRecusada(texto);
  if (recusa) return { ok: false, status: 400, erro: recusa };
  let ultimo: Narrado | null = null;
  for (const voz of ORDEM_DAS_VOZES) {
    ultimo = await narrarNaVoz(db, texto, voz);
    if (ultimo.ok) return ultimo;
  }
  return ultimo ?? { ok: false, status: 502, erro: 'Nenhuma voz respondeu.' };
}

/** As durações dos trechos já gravados, entre as chaves pedidas. */
export async function duracoesDosTrechos(db: Client, chaves: unknown): Promise<Record<string, number>> {
  const lista = (Array.isArray(chaves) ? chaves : []).filter(chaveValida).slice(0, 160) as string[];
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

/**
 * A voz que falta numa apresentação inteira, dentro do orçamento de tempo.
 * Trecho que não mudou nunca é pedido de novo, então chamar de novo continua
 * de onde parou.
 *
 * Primeiro tudo na Cartesia. Se algum trecho não sair nela, a apresentação
 * inteira ganha também a voz do Kokoro: quem toca é uma voz só (ver
 * `vozDosTrechos`), e a reserva tem de estar completa para valer. A próxima
 * chamada tenta de novo a Cartesia no que faltou, e quando ela fecha, a
 * apresentação passa a tocar nela.
 */
export async function narrarApresentacao(db: Client, dados: DadosProposta, orcamentoMs = 90_000):
  Promise<{ total: number; comVoz: number; faltam: number; reserva: boolean; erro: string | null }> {
  const inicio = Date.now();
  const textos = [...new Set(roteiroDaApresentacao(dados).map(([, texto]) => texto))]
    .filter(t => !falaRecusada(t));
  let erro: string | null = null;

  // Dois de cada vez: o segundo pedido já espera enquanto o primeiro volta.
  const rodar = async (voz: NomeDaVoz, fila: string[]) => {
    const feitos = new Set<string>();
    const trabalhar = async () => {
      for (let t = fila.shift(); t !== undefined; t = fila.shift()) {
        if (Date.now() - inicio > orcamentoMs) return;
        const r = await narrarNaVoz(db, t, voz).catch(() => null);
        if (r?.ok) feitos.add(t);
        else erro = r && !r.ok ? r.erro : 'A voz não respondeu.';
      }
    };
    await Promise.all([trabalhar(), trabalhar()]);
    return feitos;
  };

  const chavesDe = (voz: NomeDaVoz) => textos.map(t => chaveDoTrecho(t, voz));
  const jaCartesia = await duracoesDosTrechos(db, chavesDe('cartesia'));
  const semCartesia = textos.filter(t => !jaCartesia[chaveDoTrecho(t, 'cartesia')]);
  const feitosCartesia = await rodar('cartesia', [...semCartesia]);
  const faltam = semCartesia.length - feitosCartesia.size;

  let reserva = false;
  if (faltam > 0) {
    const jaKokoro = await duracoesDosTrechos(db, chavesDe('kokoro'));
    const semKokoro = textos.filter(t => !jaKokoro[chaveDoTrecho(t, 'kokoro')]);
    const feitosKokoro = await rodar('kokoro', [...semKokoro]);
    reserva = feitosKokoro.size === semKokoro.length;
  }
  return { total: textos.length, comVoz: textos.length - faltam, faltam, reserva, erro: faltam > 0 ? erro : null };
}
