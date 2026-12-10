// ─────────────────────────────────────────────────────────────────────────────
//  A porta pública do cliente.
//
//  Uma rota só para os módulos que respondem sem a sessão do portal: o projeto
//  está no teto de funções do plano, e uma rota a mais travaria o deploy. Cada
//  módulo mora no próprio arquivo, com as regras dele, e aqui só se escolhe
//  qual atende, pelo `modo`:
//
//  - `chamados`: o painel de chamados do cliente (`_chamados-publico.ts`);
//  - `hub`: a entrada por e-mail e o board do cliente (`_hub-cliente.ts`);
//  - `marcas` e `logo`: as logos que os clientes ganharam pelo portal, para o
//    carrossel da tela de entrada (`_logos-de-clientes.ts`);
//  - `antigo`: o endereço da página pública de acompanhamento, que saiu do ar
//    quando o painel de chamados ganhou o board. Quem ainda tem o link velho
//    (`/p/<token>`) é levado ao painel de chamados do mesmo projeto, e só isso:
//    a página em si não existe mais.
//
//  - `cartao` e `banner`: o cartão do link da proposta para o robô de prévia
//    do WhatsApp e afins, e a imagem dele (`_cartao-da-proposta.ts`).
//
//  Modo que não é nenhum desses é 404.
// ─────────────────────────────────────────────────────────────────────────────
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@libsql/client';
import { atenderChamados } from './_chamados-publico.js';
import { atenderLogos } from './_logos-de-clientes.js';
import { atenderHub } from './_hub-cliente.js';
import { atenderCartao } from './_cartao-da-proposta.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.query.modo === 'chamados') return atenderChamados(req, res);
  if (req.query.modo === 'marcas' || req.query.modo === 'logo') return atenderLogos(req, res);
  if (req.query.modo === 'hub') return atenderHub(req, res);
  if (req.query.modo === 'antigo') return linkAntigo(req, res);
  if (req.query.modo === 'cartao' || req.query.modo === 'banner') return atenderCartao(req, res);
  return res.status(404).json({ error: 'Não encontrado.' });
}

/**
 * O painel de chamados do projeto cujo link velho de acompanhamento chegou.
 * Devolve só o token do painel, que é o endereço para onde a tela leva. O
 * token velho é aleatório como o do painel, e quem o tem é o cliente a quem a
 * casa mandou a página: levá-lo ao painel não abre nada que ele já não tinha.
 */
async function linkAntigo(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const token = String(req.query.token ?? '').trim();
  if (req.method !== 'GET' || !/^[0-9a-f]{32}$/.test(token)) return res.status(404).json({ error: 'Não encontrado.' });
  const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });
  try {
    const r = await db.execute({
      sql: 'SELECT chamados_token FROM projetos WHERE publico_token = ? AND ativo = 1 AND chamados_token IS NOT NULL',
      args: [token],
    });
    const chamados = r.rows[0]?.chamados_token;
    if (!chamados) return res.status(404).json({ error: 'Não encontrado.' });
    return res.status(200).json({ chamados: String(chamados) });
  } catch {
    return res.status(500).json({ error: 'Não foi possível atender agora. Tente de novo.' });
  }
}
