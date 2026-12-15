// ─────────────────────────────────────────────────────────────────────────────
//  Quem pode mover tarefa para cada etapa, pelo papel na equipe do projeto.
//
//  A regra é uma só, e vale nos dois lados: o servidor recusa, e a tela avisa
//  antes de pintar. O papel é o daquele projeto - a mesma pessoa pode ser
//  Gestor num e Dev noutro -, e não o papel dela no sistema.
//
//  Etapa sem papel marcado é livre. E só o membro é barrado: master e admin
//  fazem tudo na operação, como no resto do portal.
//
//  A recusa nunca é só um não: ela diz quem, naquele projeto, pode mover. Sem
//  isso a pessoa descobre que não é ela e continua sem saber a quem pedir.
// ─────────────────────────────────────────────────────────────────────────────

/** Alguém da equipe do projeto. */
export interface QuemMove {
  id: string;
  nome: string;
  papel: string;
  foto_url?: string | null;
  /** Falso em quem perdeu o acesso ao portal e ficou na equipe: não se indica. */
  ativo?: boolean;
}

/** Por que a pessoa não move, e a quem ela pede. */
export interface Trava {
  etapa: string;
  papeis: string[];
  projetoId: string;
  projeto: string | null;
  /** Quem da equipe pode mover. Vazia quando ninguém tem esses papéis hoje. */
  quem: QuemMove[];
  /** A explicação inteira numa frase, para o servidor, o balão e a dica. */
  texto: string;
}

const emLista = (itens: string[]) => (itens.length < 2
  ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);

/** "Só Gestor e QA movem tarefas para..." */
export function regraDaEtapa(t: Pick<Trava, 'etapa' | 'papeis'>): string {
  return `Só ${emLista(t.papeis)} ${t.papeis.length === 1 ? 'move' : 'movem'} tarefas para "${t.etapa}"`;
}

/** A trava desta etapa para quem tem este papel, ou nulo quando ele pode. */
export function travaDaEtapaPara(
  etapa: { nome: string; mover_papeis?: string[] | null } | undefined,
  papelNoProjeto: string | null | undefined,
  projeto: { id: string; nome?: string | null; equipe?: QuemMove[] },
): Trava | null {
  const papeis = etapa?.mover_papeis ?? [];
  if (!etapa || papeis.length === 0 || (papelNoProjeto && papeis.includes(papelNoProjeto))) return null;
  const quem = (projeto.equipe ?? []).filter(m => m.ativo !== false && papeis.includes(m.papel));
  return {
    etapa: etapa.nome, papeis, projetoId: projeto.id, projeto: projeto.nome ?? null, quem,
    texto: `${regraDaEtapa({ etapa: etapa.nome, papeis })} neste projeto. ${quem.length
      ? `Quem pode: ${emLista(quem.map(m => `${m.nome} (${m.papel})`))}.`
      : 'Ninguém da equipe tem esse papel hoje: peça a um Master ou Admin.'}`,
  };
}

/** A pergunta da tela: o que impede esta pessoa de levar uma tarefa deste
 *  projeto para lá, ou nulo quando nada impede. */
export type TravaDeEtapa = (projetoId: string, status: string) => Trava | null;

export function travaDeEtapas(
  etapas: { nome: string; mover_papeis?: string[] | null }[],
  projetos: { id: string; nome?: string | null; equipe?: QuemMove[] }[],
  usuario: { id: string; papel?: string } | null | undefined,
  /** A Geral é da casa inteira: não tem equipe, e por isso não tem papel. */
  semEquipe: string,
): TravaDeEtapa {
  if (!usuario || String(usuario.papel ?? 'membro').toLowerCase() !== 'membro') return () => null;
  return (projetoId, status) => {
    if (!projetoId || projetoId === semEquipe) return null;
    const projeto = projetos.find(p => p.id === projetoId);
    const papel = projeto?.equipe?.find(m => m.id === usuario.id)?.papel;
    return travaDaEtapaPara(etapas.find(e => e.nome === status), papel, projeto ?? { id: projetoId });
  };
}
