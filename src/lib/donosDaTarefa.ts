// ─────────────────────────────────────────────────────────────────────────────
//  Os nomes de quem cuida de uma tarefa.
//
//  A tarefa guarda ids; nome e foto a tela já tem, na lista de pessoas. Ter a
//  tradução num lugar só evita que o filtro e a exportação discordem sobre o
//  que fazer com um id que não casa com ninguém - o que acontece quando alguém
//  sai da casa e o cadastro é desativado.
// ─────────────────────────────────────────────────────────────────────────────

interface ComDonos {
  responsaveis?: string[] | null;
}

interface Pessoa {
  id: string;
  nome: string;
}

/** O e-mail do cliente que cuida da tarefa. Quem entra no board do projeto
 *  dele pode ser responsável, e o id dele leva o e-mail (`cliente:<email>`):
 *  ele não é pessoa do portal, e o e-mail é o nome com que ele aparece. Para
 *  qualquer outro id, nulo. */
export function emailDoCliente(id: string): string | null {
  return id.startsWith('cliente:') ? id.slice('cliente:'.length) || null : null;
}

/** O nome de quem cuida: o da lista de pessoas, ou o e-mail do cliente. */
export function nomeDoDono(id: string, pessoas: Pessoa[]): string | null {
  return pessoas.find(p => p.id === id)?.nome ?? emailDoCliente(id);
}

/** Os nomes, na ordem em que foram escolhidos. Id sem dono conhecido some da
 *  lista em vez de virar "?" no filtro. */
export function nomesDosDonos(t: ComDonos, pessoas: Pessoa[]): string[] {
  return (t.responsaveis ?? [])
    .map(id => nomeDoDono(id, pessoas))
    .filter((n): n is string => !!n);
}
