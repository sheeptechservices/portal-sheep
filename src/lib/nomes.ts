// ─────────────────────────────────────────────────────────────────────────────
//  Como um nome de pessoa aparece onde não cabe inteiro.
//
//  Moravam no `AdminApp`, e a ficha e o card de tarefa os pediam de lá. Desde
//  que o quadro do cliente abre a mesma ficha, quem os pedia de lá arrastava o
//  portal de dentro inteiro para a página pública; aqui eles não arrastam nada.
//  O `AdminApp` continua reexportando, para as páginas pedirem de onde sempre
//  pediram.
// ─────────────────────────────────────────────────────────────────────────────

/** Primeiro nome + inicial do sobrenome: o que cabe no cabeçalho. */
export function nomeCurto(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length <= 1) return partes[0] ?? '';
  return `${partes[0]} ${partes[partes.length - 1][0]}.`;
}

/** Iniciais para o avatar quando o Google não deu foto. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}
