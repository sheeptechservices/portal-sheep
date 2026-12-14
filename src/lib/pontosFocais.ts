// ─────────────────────────────────────────────────────────────────────────────
//  Os pontos focais de uma entrega: quem responde por ela do lado do cliente.
//
//  São nomes, e não usuários do portal: o ponto focal quase nunca tem acesso
//  aqui, e exigir cadastro faria o campo ficar vazio. A regra de como a lista é
//  limpa mora fora da tela e do servidor porque os dois precisam da mesma: a
//  tela monta o chip, o servidor grava, e o conector entra pelo servidor.
//
//  Sem React e sem nada de navegador: o servidor importa este arquivo.
// ─────────────────────────────────────────────────────────────────────────────

export const MAX_PONTOS_FOCAIS = 10;
const MAX_NOME = 80;

/** O nome como se compara: "Natália Coutinho" e "natalia coutinho" são a mesma
 *  pessoa escrita duas vezes. */
export const chaveDoNome = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();

/** Os nomes sem espaço sobrando, sem vazio e sem repetido, com a primeira
 *  grafia valendo. */
export function nomesDistintos(v: unknown): string[] {
  const vistos = new Set<string>();
  const nomes: string[] = [];
  for (const bruto of Array.isArray(v) ? v : []) {
    if (typeof bruto !== 'string') continue;
    const nome = bruto.replace(/\s+/g, ' ').trim().slice(0, MAX_NOME).trim();
    const chave = chaveDoNome(nome);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    nomes.push(nome);
  }
  return nomes;
}

/** A lista de uma entrega, pronta para gravar: os nomes distintos, até o teto. */
export const limparPontosFocais = (v: unknown) => nomesDistintos(v).slice(0, MAX_PONTOS_FOCAIS);

/** Lê a coluna, que guarda a lista em JSON. Vazia ou torta é ninguém. */
export function lerPontosFocais(v: unknown): string[] {
  try { return limparPontosFocais(JSON.parse(String(v ?? '[]'))); } catch { return []; }
}
