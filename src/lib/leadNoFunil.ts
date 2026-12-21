// O recado entre os avisos e o funil: os avisos já perguntam ao servidor de
// minuto em minuto, e contam aqui os leads que viram. O quadro aberto busca só
// quando ouve um que ele não tem, em vez de fazer uma ronda própria.
const LEADS = 'leads-no-funil';

/** Os ids das oportunidades que nasceram de um lead. */
export function avisarLeads(ids: string[]): void {
  if (ids.length) window.dispatchEvent(new CustomEvent<string[]>(LEADS, { detail: ids }));
}

export function aoChegarLead(f: (ids: string[]) => void): () => void {
  const ouvir = (e: Event) => f((e as CustomEvent<string[]>).detail);
  window.addEventListener(LEADS, ouvir);
  return () => window.removeEventListener(LEADS, ouvir);
}
