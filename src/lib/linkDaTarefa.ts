import { lerRota, linkDe } from './rotas';

/**
 * Copia o link que abre a tarefa direto (`/tarefas/996`), para quem já tem
 * acesso ao portal. Responde se copiou, para o botão confirmar no lugar.
 *
 * O `prompt` é o plano B: sem HTTPS ou com a permissão negada não existe área
 * de transferência, e ali dá ao menos para copiar à mão.
 */
export async function copiarLinkDaTarefa(id: number): Promise<boolean> {
  const url = linkDe({ pagina: 'tarefas', item: String(id) });
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    window.prompt('Copie o link da tarefa:', url);
    return false;
  }
}

/** O endereço do portal no ar. Vale junto do endereço em que a página está
 *  aberta: link copiado de um é reconhecido no outro. */
const PORTAL = 'portal.sheeptechnology.com.br';

/** Um endereço no meio do texto, com ou sem o `https://`. */
const ENDERECO = /(?:https?:\/\/)?[\w.-]+(?::\d+)?\/[^\s<>()"']*/gi;

/**
 * As tarefas do portal cujo link aparece no texto, sem repetir.
 *
 * Entende os jeitos que o portal escreve o endereço de uma tarefa: a ficha
 * (`/tarefas/996`), a tarefa por cima do projeto (`/projetos/x?tarefa=996`) e a
 * ficha por cima de outra tela (`/?ficha=tarefa.996`), além do link antigo
 * (`/?tarefa=996`). Link de outro site, mesmo com o mesmo caminho, não conta.
 */
export function tarefasNoTexto(texto: string): number[] {
  const ids: number[] = [];
  for (const [bruto] of texto.matchAll(ENDERECO)) {
    let url: URL;
    try { url = new URL(/^https?:/i.test(bruto) ? bruto : `https://${bruto}`); } catch { continue; }
    if (url.host !== window.location.host && url.host !== PORTAL) continue;
    const r = lerRota(url);
    const alvo = (r.pagina === 'tarefas' && r.item)
      || r.params.tarefa
      || (r.params.ficha?.startsWith('tarefa.') ? r.params.ficha.slice('tarefa.'.length) : '');
    // Só os dígitos do começo: a frase que termina no link deixa um ponto nele.
    const id = Number(/^\d+/.exec(alvo)?.[0] ?? 0);
    if (id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
