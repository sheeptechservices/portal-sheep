/** Texto pronto para comparar: sem acento e em minúsculas.
 *
 *  Quem busca digita "reuniao" e "analise", e a lista tem "reunião" e "análise".
 *  Comparar as duas formas cruas não casa nada, e cada tela que tentou resolver
 *  isso sozinha escreveu a mesma linha de novo. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
}

/** O texto contém o termo, ignorando acento e caixa. Termo vazio casa com tudo:
 *  busca em branco não filtra nada. */
export function contemTermo(texto: string | null | undefined, termo: string): boolean {
  const q = semAcento(termo.trim());
  if (!q) return true;
  return semAcento(String(texto ?? '')).includes(q);
}

/** O número que a busca pede quando ela é "#1014": é assim que a equipe chama
 *  uma tarefa, e aí o que se quer é aquela tarefa, não um texto que tenha
 *  "1014" no meio. Qualquer outra busca devolve null e segue pelo texto. */
export function numeroNaBusca(termo: string): number | null {
  const m = /^#\s*(\d+)$/.exec(termo.trim());
  return m ? Number(m[1]) : null;
}
