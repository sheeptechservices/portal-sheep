// ─────────────────────────────────────────────────────────────────────────────
//  A apresentação narrada publicada no hub da casa.
//
//  O hub (apresentacoes.sheeptechnology.com.br) é o repositório
//  `sheeptechservices/sheep-presentations` no Cloudflare Pages: todo commit na
//  `main` publica sozinho. Publicar daqui é fazer o que a skill faz à mão:
//
//    1. montar o arquivo único, com a voz embutida, em
//       `sites/<serial>/<cliente>/<proposta>/index.html`;
//    2. pôr a proposta (e o cliente, se for novo) em `presentations.json`, que é
//       o catálogo do hub;
//    3. pôr a linha na tabela do README;
//    4. tudo num commit só, assinado pela Sheep Technology.
//
//  O serial de cada proposta fica guardado aqui: publicar de novo reescreve o
//  mesmo endereço, e o link que o cliente já recebeu continua valendo.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { randomBytes } from 'crypto';
import { readFile } from 'fs/promises';
import { enderecoDoPortal } from './_email.js';
import {
  montarApresentacao, roteiroDaApresentacao, type BaseDaApresentacao, type Narracao,
} from '../src/lib/proposta/apresentacao/montar.js';
import { semMarca } from '../src/lib/proposta/apresentacao/slides.js';
import type { DadosProposta } from '../src/lib/proposta/tipos.js';
import { chaveDoTrecho } from './_narracao.js';
import { ORDEM_DAS_VOZES, vozDosTrechos, type NomeDaVoz } from '../src/lib/proposta/apresentacao/voz.js';

/** Identificador do token do GitHub no cofre. */
export const GITHUB_HUB_KEY = 'github_hub';
const DONO = 'sheeptechservices';
const REPO = 'sheep-presentations';
const SITE = 'https://apresentacoes.sheeptechnology.com.br';
const AUTOR = { name: 'Sheep Technology', email: 'assinaturas@sheeptechnology.com.br' };

/** Um pedido à API do GitHub, com o token do cofre. */
async function gh(token: string, caminho: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`https://api.github.com/repos/${DONO}/${REPO}${caminho}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) {
    const corpo = await r.text().catch(() => '');
    const erro = new Error(`GitHub ${r.status}: ${corpo.slice(0, 200)}`) as Error & { status?: number };
    erro.status = r.status;
    throw erro;
  }
  return r.status === 204 ? null : r.json();
}

/** O token alcança o repositório e pode escrever nele. */
export async function validarTokenDoHub(token: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const repo = await gh(token.trim(), '');
    if (!repo?.permissions?.push) return { ok: false, error: 'O token lê o repositório, mas não pode publicar nele.' };
    return { ok: true };
  } catch (e: any) {
    if (e?.status === 401) return { ok: false, error: 'Token recusado pelo GitHub.' };
    if (e?.status === 404) return { ok: false, error: `O token não alcança ${DONO}/${REPO}.` };
    return { ok: false, error: 'Não foi possível falar com o GitHub.' };
  }
}

/** Um texto como pedaço de endereço: sem acento, minúsculo, com hífen. */
function slugDe(texto: string, teto = 40): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, teto).replace(/-+$/, '') || 'proposta';
}

/** O serial do endereço: oito caracteres sem os que se confundem, como os da skill. */
function sortearSerial(): string {
  const alfabeto = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(randomBytes(8), b => alfabeto[b % alfabeto.length]).join('');
}

/** O motor e os recursos da apresentação. Em desenvolvimento estão no disco;
 *  na Vercel, `public/` não vai junto da função, e eles vêm do próprio portal. */
async function lerBase(): Promise<BaseDaApresentacao> {
  try {
    const [motor, recursos] = await Promise.all([
      readFile('public/propostas/apresentacao/motor.html', 'utf8'),
      readFile('public/propostas/apresentacao/recursos.json', 'utf8'),
    ]);
    return { motor, recursos: JSON.parse(recursos) };
  } catch {
    const origem = enderecoDoPortal();
    const [motor, recursos] = await Promise.all([
      fetch(`${origem}/propostas/apresentacao/motor.html`).then(r => { if (!r.ok) throw new Error('motor'); return r.text(); }),
      fetch(`${origem}/propostas/apresentacao/recursos.json`).then(r => { if (!r.ok) throw new Error('recursos'); return r.json(); }),
    ]);
    return { motor, recursos };
  }
}

/** A narração gravada, embutida no arquivo: o hub publica um arquivo só, que
 *  toca a voz sem depender do portal. */
async function narracaoEmbutida(db: Client, d: DadosProposta): Promise<Narracao> {
  const trechos = roteiroDaApresentacao(d).map(([k, texto]) => ({
    k,
    chaves: Object.fromEntries(ORDEM_DAS_VOZES.map(v => [v, chaveDoTrecho(texto, v)])) as Record<NomeDaVoz, string>,
  }));
  if (!trechos.length) return {};
  const chaves = [...new Set(trechos.flatMap(t => Object.values(t.chaves)))];
  const r = await db.execute({
    sql: `SELECT chave, base64, duracao FROM narracao_trechos WHERE chave IN (${chaves.map(() => '?').join(',')})`,
    args: chaves,
  }).catch(() => ({ rows: [] as Record<string, unknown>[] }));
  const porChave = new Map(r.rows.map(x => [String(x.chave), x]));
  // Uma voz só na apresentação inteira: a mesma regra do link do cliente.
  const gravadas = Object.fromEntries([...porChave].map(([c, x]) => [c, Number(x.duracao)]));
  const vozes = vozDosTrechos(trechos, gravadas);
  return Object.fromEntries(trechos.flatMap((t, i) => {
    const v = vozes[i];
    if (!v) return [];
    const x = porChave.get(t.chaves[v])!;
    return [[t.k, [`data:audio/mpeg;base64,${String(x.base64)}`, Number(x.duracao)]]];
  }));
}

let tabelaPronta: Promise<unknown> | null = null;
function garantirTabela(db: Client) {
  tabelaPronta ??= db.execute(`
    CREATE TABLE IF NOT EXISTS proposta_hub (
      proposta_id INTEGER PRIMARY KEY,
      serial TEXT NOT NULL,
      cliente_slug TEXT NOT NULL,
      slug TEXT NOT NULL,
      url TEXT NOT NULL,
      publicado_em TEXT NOT NULL
    )`).catch(e => { tabelaPronta = null; throw e; });
  return tabelaPronta;
}

/** O endereço da proposta no hub, quando ela já foi publicada. */
export async function enderecoNoHub(db: Client, propostaId: number): Promise<string | null> {
  await garantirTabela(db);
  const r = await db.execute({ sql: 'SELECT url FROM proposta_hub WHERE proposta_id = ?', args: [propostaId] });
  return r.rows[0]?.url != null ? String(r.rows[0].url) : null;
}

/**
 * Publica (ou publica de novo) a apresentação de uma proposta no hub.
 * Devolve o endereço público e quantos trechos foram com voz.
 */
export async function publicarNoHub(db: Client, token: string, propostaId: number)
  : Promise<{ ok: true; url: string; comVoz: number; trechos: number } | { ok: false; status: number; erro: string }> {
  const linha = (await db.execute({
    sql: 'SELECT id, dados FROM propostas_geradas WHERE id = ? AND COALESCE(externa, 0) = 0', args: [propostaId],
  })).rows[0];
  if (!linha?.dados) return { ok: false, status: 404, erro: 'Proposta não encontrada.' };
  const d = JSON.parse(String(linha.dados)) as DadosProposta;
  if (d.formato !== 'apresentacao') {
    return { ok: false, status: 400, erro: 'Só a apresentação narrada vai para o hub. Esta proposta está no deck antigo.' };
  }

  await garantirTabela(db);
  const ja = (await db.execute({ sql: 'SELECT * FROM proposta_hub WHERE proposta_id = ?', args: [propostaId] })).rows[0];

  const [base, narracao] = await Promise.all([lerBase(), narracaoEmbutida(db, d)]);
  const html = montarApresentacao(base, d, narracao);
  const trechos = roteiroDaApresentacao(d).length;

  // O catálogo e o README, como estão agora na main.
  const ref = await gh(token, '/git/ref/heads/main');
  const commitAtual = await gh(token, `/git/commits/${ref.object.sha}`);
  const lerArquivo = async (caminho: string) => {
    const a = await gh(token, `/contents/${caminho}?ref=${ref.object.sha}`);
    return Buffer.from(String(a.content), 'base64').toString('utf8');
  };
  const [catalogoTexto, readme] = await Promise.all([lerArquivo('presentations.json'), lerArquivo('README.md')]);
  const catalogo = JSON.parse(catalogoTexto) as {
    clientes: { slug: string; nome: string; cor: string; logo?: string }[];
    apresentacoes: Record<string, unknown>[];
  };

  // O cliente do hub: o que já existe com o mesmo nome, ou um novo.
  const nomeNormal = slugDe(d.cliente, 60);
  let cliente = ja ? catalogo.clientes.find(c => c.slug === String(ja.cliente_slug))
    : catalogo.clientes.find(c => slugDe(c.nome, 60) === nomeNormal || c.slug === nomeNormal.replace(/-/g, ''));
  if (!cliente) {
    cliente = { slug: nomeNormal.replace(/-/g, '') || 'cliente', nome: d.cliente, cor: d.apresentacao?.cor || '#0B0B0B' };
    catalogo.clientes.push(cliente);
  }
  const serial = ja ? String(ja.serial) : sortearSerial();
  const slug = ja ? String(ja.slug) : slugDe(d.subtitulo);
  const pasta = `sites/${serial}/${cliente.slug}/${slug}`;
  const url = `${SITE}/${serial}/${cliente.slug}/${slug}/`;

  const entrada = {
    cliente: cliente.slug,
    slug,
    serial,
    titulo: semMarca(d.apresentacao?.promessa || d.subtitulo),
    descricao: d.subtitulo,
    tipo: 'Proposta',
    data: new Date().toISOString().slice(0, 10),
    tags: d.entregas.map(e => semMarca(e.nome)).filter(Boolean).slice(0, 4),
  };
  catalogo.apresentacoes = [
    ...catalogo.apresentacoes.filter(a => !(a.serial === serial && a.cliente === cliente!.slug && a.slug === slug)),
    entrada,
  ];

  // A linha do README, no fim da tabela, uma vez só.
  let novoReadme = readme;
  if (!readme.includes(url)) {
    const linhas = readme.split('\n');
    const inicio = linhas.findIndex(l => l.startsWith('| Cliente |'));
    let fim = inicio + 2;
    while (fim < linhas.length && linhas[fim].startsWith('| ')) fim++;
    if (inicio >= 0) {
      linhas.splice(fim, 0, `| ${d.cliente} (${semMarca(d.subtitulo)}) | ${url} |`);
      novoReadme = linhas.join('\n');
    }
  }

  const blob = (conteudo: string, codificacao: 'utf-8' | 'base64') =>
    gh(token, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: conteudo, encoding: codificacao }) });
  const [bHtml, bCatalogo, bReadme] = await Promise.all([
    blob(Buffer.from(html, 'utf8').toString('base64'), 'base64'),
    blob(`${JSON.stringify(catalogo, null, 2)}\n`, 'utf-8'),
    blob(novoReadme, 'utf-8'),
  ]);
  const arvore = await gh(token, '/git/trees', {
    method: 'POST',
    body: JSON.stringify({
      base_tree: commitAtual.tree.sha,
      tree: [
        { path: `${pasta}/index.html`, mode: '100644', type: 'blob', sha: bHtml.sha },
        { path: 'presentations.json', mode: '100644', type: 'blob', sha: bCatalogo.sha },
        { path: 'README.md', mode: '100644', type: 'blob', sha: bReadme.sha },
      ],
    }),
  });
  const agora = new Date().toISOString();
  const commit = await gh(token, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({
      message: `${d.cliente}: ${semMarca(d.subtitulo)}${ja ? ' (atualização)' : ''}\n\nPublicada pelo Portal Sheep.`,
      tree: arvore.sha,
      parents: [ref.object.sha],
      author: { ...AUTOR, date: agora },
      committer: { ...AUTOR, date: agora },
    }),
  });
  try {
    await gh(token, '/git/refs/heads/main', { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
  } catch (e: any) {
    // Alguém publicou no meio do caminho: a main andou. Pedir de novo resolve.
    if (e?.status === 422) return { ok: false, status: 409, erro: 'O hub recebeu outra publicação agora. Tente de novo.' };
    throw e;
  }

  await db.execute({
    sql: `INSERT INTO proposta_hub (proposta_id, serial, cliente_slug, slug, url, publicado_em) VALUES (?,?,?,?,?,?)
          ON CONFLICT(proposta_id) DO UPDATE SET url = excluded.url, publicado_em = excluded.publicado_em`,
    args: [propostaId, serial, cliente.slug, slug, url, agora],
  });
  return { ok: true, url, comVoz: Object.keys(narracao).length, trechos };
}
