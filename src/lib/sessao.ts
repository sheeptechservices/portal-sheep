// ─────────────────────────────────────────────────────────────────────────────
//  A sessão, do lado da página.
//
//  A página não conhece o token: ele mora num cookie que só o navegador e o
//  servidor leem (ver `api/_sessao.ts`). O que ela manda em `x-admin-session` é
//  a palavra abaixo, que quer dizer "use a sessão desta janela".
// ─────────────────────────────────────────────────────────────────────────────

/** Vai no cabeçalho `x-admin-session`, no lugar do token de antes. */
export const SESSAO = 'cookie';

/** O cookie que a página pode ler. Só diz que há uma sessão. */
const DICA = 'sheep_entrou';
/** Onde o token ficava até 12/2026. */
const CHAVE_ANTIGA = 'dux_admin_token';

const tokenAntigo = () => {
  try {
    const v = localStorage.getItem(CHAVE_ANTIGA);
    // A palavra nova pode ter ficado guardada por uma aba da versão anterior.
    return v && v !== SESSAO ? v : null;
  } catch { return null; }
};
const apagarAntigo = () => { try { localStorage.removeItem(CHAVE_ANTIGA); } catch { /* sem armazenamento */ } };

export const temSessao = () => document.cookie.split('; ').includes(`${DICA}=1`);

/** Há uma sessão da versão anterior esperando a troca. */
export const temSessaoAntiga = () => !temSessao() && tokenAntigo() !== null;

export function esquecerSessao(): void {
  apagarAntigo();
  document.cookie = `${DICA}=; Path=/; Max-Age=0; SameSite=Strict`;
}

/** Já há sessão nova, e o token da versão anterior sobrou no navegador: encerra
 *  a sessão dele, que senão seguiria valendo para quem o copiou. */
export function largarSessaoAntiga(): void {
  const token = temSessao() ? tokenAntigo() : null;
  if (!token) return;
  apagarAntigo();
  fetch('/api/admin-data', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
    body: JSON.stringify({ action: 'logout' }),
  }).catch(() => { /* ela vence sozinha em poucos dias */ });
}

/**
 * Troca a sessão guardada pela versão anterior por um cookie, para ninguém
 * precisar entrar de novo por causa da mudança. Devolve se deu.
 *
 * Só esquece o token antigo quando o servidor respondeu: sem conexão, a próxima
 * abertura tenta outra vez.
 */
export async function trazerSessaoAntiga(): Promise<boolean> {
  const token = tokenAntigo();
  if (!token) return false;
  try {
    const r = await fetch('/api/admin-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
      body: JSON.stringify({ action: 'sessao-trocar' }),
    });
    if (r.ok || r.status === 401) apagarAntigo();
    return r.ok;
  } catch {
    return false;
  }
}
