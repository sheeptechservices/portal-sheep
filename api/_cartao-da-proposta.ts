// ─────────────────────────────────────────────────────────────────────────────
//  O cartão do link da proposta: o que o WhatsApp mostra quando o link é colado.
//
//  O robô de prévia (WhatsApp, Telegram, LinkedIn...) não roda JavaScript: ele
//  lê as marcas `og:` do HTML que chega. O portal é uma página só, montada no
//  navegador, e por isso o robô via "Portal Sheep" em todo link. A Vercel
//  desvia só os robôs (pelo user-agent, em `vercel.json`) para cá, e aqui eles
//  recebem uma página mínima com o título, a descrição e a imagem da proposta.
//  Gente de verdade continua caindo direto na página da proposta.
//
//  A imagem é desenhada no navegador de quem compartilha (`src/lib/proposta/
//  banner.ts`), com a letra e a marca da casa, e guardada aqui. O servidor só a
//  devolve: nada de Chrome para um cartão.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@libsql/client';
import { tokenDeProposta } from './_proposta-publica.js';

/** O teto da imagem, em base64. O WhatsApp descarta a prévia acima de uns
 *  300 kB; o desenho da casa fica perto de 60 kB. */
export const TETO_DO_BANNER = 700_000;

let pronta: Promise<unknown> | null = null;

/** A tabela nasce no primeiro uso. É uma tabela nova, que a versão no ar
 *  ignora. */
export function garantirBanners(db: Client) {
  pronta ??= db.execute(`
    CREATE TABLE IF NOT EXISTS proposta_banners (
      proposta_id INTEGER PRIMARY KEY,
      assinatura  TEXT NOT NULL,
      jpeg        TEXT NOT NULL,
      criado_em   TEXT NOT NULL
    )`).catch(e => { pronta = null; throw e; });
  return pronta;
}

export async function guardarBanner(db: Client, id: number, assinatura: string, jpeg: string) {
  await garantirBanners(db);
  await db.execute({
    sql: `INSERT INTO proposta_banners (proposta_id, assinatura, jpeg, criado_em) VALUES (?,?,?,?)
          ON CONFLICT(proposta_id) DO UPDATE SET assinatura = excluded.assinatura, jpeg = excluded.jpeg,
          criado_em = excluded.criado_em`,
    args: [id, assinatura, jpeg, new Date().toISOString()],
  });
}

const escapar = (v: string) => v
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** O endereço de quem pediu, para as marcas levarem URL absoluta. */
function origem(req: VercelRequest): string {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'portal.sheeptechnology.com.br');
  return `https://${host.split(',')[0].trim()}`;
}

/**
 * O que o robô de prévia lê: `modo=cartao` devolve a página com as marcas, e
 * `modo=banner` a imagem. Token que não vale recebe o cartão genérico, sem
 * dizer se a proposta existiu.
 */
export async function atenderCartao(req: VercelRequest, res: VercelResponse) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const token = String(req.query.token ?? '').trim();
  const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });

  if (req.query.modo === 'banner') {
    if (!tokenDeProposta(token)) { res.status(404); return res.end(); }
    try {
      await garantirBanners(db);
      const r = await db.execute({
        sql: `SELECT b.jpeg FROM proposta_banners b JOIN propostas_geradas p ON p.id = b.proposta_id
              WHERE p.token_publico = ?`,
        args: [token],
      });
      const jpeg = r.rows[0]?.jpeg;
      if (jpeg == null) { res.status(404); return res.end(); }
      const bytes = Buffer.from(String(jpeg), 'base64');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', String(bytes.byteLength));
      res.setHeader('Cache-Control', 'public, max-age=300');
      // `end`, e não `send`: é o que existe tanto na Vercel quanto na API local.
      res.status(200);
      return res.end(bytes);
    } catch {
      res.status(500);
      return res.end();
    }
  }

  // O cartão. O título é o da casa, e a descrição diz de quem é a proposta.
  let cliente = '';
  let subtitulo = '';
  let temBanner = false;
  if (tokenDeProposta(token)) {
    try {
      await garantirBanners(db);
      const r = await db.execute({
        sql: `SELECT p.cliente, p.subtitulo, b.proposta_id AS banner FROM propostas_geradas p
              LEFT JOIN proposta_banners b ON b.proposta_id = p.id WHERE p.token_publico = ?`,
        args: [token],
      });
      const l = r.rows[0];
      if (l) {
        cliente = String(l.cliente ?? '');
        subtitulo = String(l.subtitulo ?? '');
        temBanner = l.banner != null;
      }
    } catch { /* cai no cartão genérico */ }
  }
  const base = origem(req);
  const titulo = cliente ? `Proposta Técnica e Comercial | ${cliente}` : 'Proposta | Sheep Technology';
  const descricao = cliente
    ? `${subtitulo ? `${subtitulo}. ` : ''}Apresentação preparada pela Sheep Technology para ${cliente}.`
    : 'Apresentação preparada pela Sheep Technology.';
  const imagem = temBanner
    ? `${base}/api/projeto-publico?modo=banner&token=${token}`
    : `${base}/icon-512.png`;
  const url = `${base}/proposta/${tokenDeProposta(token) ? token : ''}`;
  const html = `<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8">
<title>${escapar(titulo)}</title>
<meta name="description" content="${escapar(descricao)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sheep Technology">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${escapar(titulo)}">
<meta property="og:description" content="${escapar(descricao)}">
<meta property="og:url" content="${escapar(url)}">
<meta property="og:image" content="${escapar(imagem)}">
<meta property="og:image:secure_url" content="${escapar(imagem)}">
${temBanner ? '<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="${temBanner ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${escapar(titulo)}">
<meta name="twitter:description" content="${escapar(descricao)}">
<meta name="twitter:image" content="${escapar(imagem)}">
</head><body><p><a href="${escapar(url)}">${escapar(titulo)}</a></p></body></html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200);
  return res.end(html);
}
