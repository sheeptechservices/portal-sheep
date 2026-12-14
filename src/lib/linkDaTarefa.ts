import { linkDe } from './rotas';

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
