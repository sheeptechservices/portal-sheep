// ─────────────────────────────────────────────────────────────────────────────
//  Período de datas, de um dia a outro.
//
//  Mora fora do componente do filtro porque o servidor aplica o mesmo recorte
//  nas tarefas que ele entrega aos poucos, e um arquivo de tela não entra no
//  pacote do servidor.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A data cai dentro do período. Sem período, tudo passa; com período, a tarefa
 * sem data fica de fora - quem pede "o que vence esta semana" não quer as que
 * não vencem nunca.
 */
export function dentroDoPeriodo(iso: string | null | undefined, de: string, ate: string): boolean {
  if (!de && !ate) return true;
  if (!iso) return false;
  const dia = iso.slice(0, 10);
  return (!de || dia >= de) && (!ate || dia <= ate);
}
