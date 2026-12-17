// ─────────────────────────────────────────────────────────────────────────────
//  A sessão do portal, do lado do pedido: o cookie que a carrega, e de onde o
//  pedido veio.
//
//  O token mora num cookie HttpOnly: nenhum script da página o lê, nem o nosso.
//  Antes ele ficava no `localStorage`, e bastava copiá-lo de lá para usar o
//  portal inteiro por fora da tela, como se fosse a pessoa. O navegador manda o
//  cookie sozinho, e a página só diz "use a sessão da janela" no cabeçalho
//  `x-admin-session: cookie`. Esse cabeçalho é obrigatório de propósito: um
//  site de fora não consegue mandá-lo, então o cookie sozinho não age.
//
//  Isso dificulta, e não impede: quem tem o login consegue automatizar a
//  própria sessão. Por isso cada pedido também é classificado pela origem, e o
//  que não parece ter saído de uma tela fica anotado na auditoria. A origem sai
//  de cabeçalhos que um programa pode imitar: serve para enxergar, não para
//  provar.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import {
  SESSAO_MAXIMA_MS, abrirSessao, auditarForaDaTela, deleteAdminSession, getAdminSession, renovarPeloCookie,
  type SessaoAdmin, type UsuarioAdmin, marcarAcesso,
} from './_admin-handler.js';

/** O mínimo de um pedido, para servir à Vercel e ao servidor local. */
export interface Pedido { headers: Record<string, string | string[] | undefined> }
interface Resposta { setHeader(nome: string, valor: string | string[]): unknown }

/** O que a página manda no lugar do token. */
export const PELO_COOKIE = 'cookie';
/** Visível para a página, e sem valor nenhum: só diz que há uma sessão, para a
 *  tela de entrada não piscar antes do portal. */
const DICA = 'sheep_entrou';
/** O token de antes, que ia no cabeçalho. Só o formato dele é aceito por lá. */
const TOKEN_ANTIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const cabecalho = (req: Pedido, nome: string) => {
  const v = req.headers[nome];
  return String((Array.isArray(v) ? v[0] : v) ?? '');
};
const hostDe = (req: Pedido) => cabecalho(req, 'x-forwarded-host') || cabecalho(req, 'host');
const ehLocal = (req: Pedido) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(hostDe(req));

/** O prefixo `__Host-` faz o navegador recusar o cookie que não vier seguro, da
 *  raiz e deste endereço exato. Ele exige HTTPS, que o servidor local não tem. */
const nomeDoCookie = (req: Pedido) => (ehLocal(req) ? 'sheep_sessao' : '__Host-sheep_sessao');

function cookie(req: Pedido, nome: string, valor: string, segundos: number, lePagina = false) {
  return [`${nome}=${valor}`, 'Path=/', `Max-Age=${segundos}`, 'SameSite=Strict',
    lePagina ? '' : 'HttpOnly', ehLocal(req) ? '' : 'Secure'].filter(Boolean).join('; ');
}

function porCookies(req: Pedido, res: Resposta, token: string) {
  const s = token ? Math.floor(SESSAO_MAXIMA_MS / 1000) : 0;
  res.setHeader('Set-Cookie', [cookie(req, nomeDoCookie(req), token, s), cookie(req, DICA, token ? '1' : '', s, true)]);
}

/** Abre a sessão de quem acabou de entrar. O token não volta no corpo: volta a
 *  palavra que a página passa a mandar. */
export async function entrar(db: Client, req: Pedido, res: Resposta, usuarioId: string): Promise<string> {
  porCookies(req, res, await abrirSessao(db, usuarioId));
  return PELO_COOKIE;
}

function tokenDoPedido(req: Pedido): { token: string; antigo: boolean } | null {
  const marca = cabecalho(req, 'x-admin-session');
  if (marca === PELO_COOKIE) {
    const nome = nomeDoCookie(req);
    for (const par of cabecalho(req, 'cookie').split(';')) {
      const i = par.indexOf('=');
      if (i > 0 && par.slice(0, i).trim() === nome) return { token: par.slice(i + 1).trim(), antigo: false };
    }
    return null;
  }
  // O token novo não vale pelo cabeçalho: é o que tira a serventia de copiá-lo.
  return TOKEN_ANTIGO.test(marca) ? { token: marca, antigo: true } : null;
}

/** De onde o pedido saiu. O navegador carimba `Sec-Fetch-Site` sozinho, e a
 *  página não consegue mudá-lo; o Safari antigo não carimba, mas manda de que
 *  página veio. */
export function origemDoPedido(req: Pedido): 'tela' | 'fora' {
  const site = cabecalho(req, 'sec-fetch-site');
  if (site) return site === 'same-origin' ? 'tela' : 'fora';
  try { return new URL(cabecalho(req, 'referer')).host === hostDe(req) ? 'tela' : 'fora'; } catch { return 'fora'; }
}

/** A sessão deste pedido, ou nulo. É a porta de todos os endereços do portal
 *  que pedem login. */
export async function sessaoDoPedido(db: Client, req: Pedido): Promise<SessaoAdmin | null> {
  const t = tokenDoPedido(req);
  if (!t) return null;
  // A aba escondida pergunta sozinha pelos avisos novos. Isso não é uso: não
  // marca o último acesso nem estica a sessão, que senão nunca venceria numa
  // aba esquecida aberta.
  const sozinha = cabecalho(req, 'x-segundo-plano') === '1';
  const sessao = await getAdminSession(db, t.token, !sozinha);
  if (!sessao) return null;
  const usuario: UsuarioAdmin = { ...sessao.usuario, origem: origemDoPedido(req) };
  // Programa usando a sessão não é a pessoa no portal: vira anotação, e não
  // último acesso.
  if (usuario.origem === 'fora') await auditarForaDaTela(db, usuario, cabecalho(req, 'user-agent'));
  else if (!sozinha) await marcarAcesso(db, sessao);
  return { ...sessao, usuario };
}

/** Sair: a sessão morre no servidor e o navegador esquece o cookie. Uma aba da
 *  versão antiga sai só da sessão dela, sem levar junto a nova. */
export async function sair(db: Client, req: Pedido, res: Resposta): Promise<void> {
  const t = tokenDoPedido(req);
  if (t) await deleteAdminSession(db, t.token).catch(() => {});
  if (!t?.antigo) porCookies(req, res, '');
}

/** Troca o token antigo, do navegador de quem já estava dentro, por um cookie,
 *  sem pedir a entrada de novo. Nulo quando ele já não vale. */
export async function trocarSessaoAntiga(db: Client, req: Pedido, res: Resposta): Promise<string | null> {
  const t = tokenDoPedido(req);
  if (!t?.antigo) return null;
  const novo = await renovarPeloCookie(db, t.token);
  if (!novo) return null;
  porCookies(req, res, novo);
  return PELO_COOKIE;
}
