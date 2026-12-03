// ─────────────────────────────────────────────────────────────────────────────
//  O recorte e a ordem das tarefas, numa regra só para a tela e o servidor.
//
//  A tela de Tarefas não recebe mais a base inteira: as tarefas do fim do
//  fluxo (concluídas e canceladas, o "arquivo") descem aos poucos, quando a
//  coluna delas abre, e já filtradas e ordenadas pelo servidor. Para a página
//  que chega encaixar na que já está na tela, os dois lados precisam filtrar e
//  ordenar do mesmo jeito - e por isso a regra mora aqui, e não em cada um.
//
//  Sem React e com os imports em `.js`: o servidor importa este arquivo.
// ─────────────────────────────────────────────────────────────────────────────
import { semAcento, numeroNaBusca } from './texto.js';
import { porUrgencia } from './ordemDePrioridade.js';
import { dentroDoPeriodo } from './periodo.js';
import { nomesDosDonos } from './donosDaTarefa.js';
import { entregasDa } from './entregasDaTarefa.js';
import type { RegraDoRetorno } from './retornos.js';

/** O recorte da tela, em forma que viaja na URL. Todo campo vazio é "sem
 *  filtro" naquela dimensão. Projeto e responsável vão por nome, como na
 *  tela: o filtro casa nome repetido em dois lugares, e é isso que se quer. */
export interface FiltroDeTarefas {
  /** "Minhas tarefas": o id de quem abriu a tela. */
  minhasDe?: string | null;
  retornadas?: boolean;
  chamados?: boolean;
  projetos?: string[];
  status?: string[];
  responsaveis?: string[];
  etiquetas?: string[];
  complexidades?: string[];
  /** Ids de entrega, em texto: dois projetos podem ter entregas de mesmo nome. */
  entregas?: string[];
  prazoDe?: string;
  prazoAte?: string;
  busca?: string;
}

/** O que a regra lê de uma tarefa. `descricao` pode faltar: a carga do quadro
 *  vem sem ela, e aí quem diz se ela casa com a busca é `descricaoCasa`. */
export interface TarefaFiltravel {
  id: number;
  titulo: string;
  descricao?: string | null;
  status: string;
  prioridade?: string | null;
  prazo?: string | null;
  criado_em?: string | null;
  complexidade?: string | null;
  responsaveis?: string[] | null;
  etiquetas?: string[] | null;
  entrega_id: number | null;
  entregas?: number[];
  retornos?: number;
  ultimo_retorno?: unknown;
}

export interface ContextoDoFiltro<T> {
  /** Os nomes dos projetos da tarefa que quem filtra enxerga. */
  projetosDe: (t: T) => string[];
  pessoas: { id: string; nome: string }[];
  tituloDeEntrega: (id: number) => string | undefined;
  regraRetorno: RegraDoRetorno | null;
  /** A descrição casa com a busca, para a tarefa que chegou sem ela. */
  descricaoCasa?: (t: T) => boolean;
}

/** A tarefa nasceu de um chamado do cliente. */
export const veioDeChamado = (t: { etiquetas?: string[] | null }) => (t.etiquetas ?? []).includes('Chamado');

/** A tarefa voltou para trás depois de entregue e ainda não foi entregue de
 *  novo: o selo fica aceso. Voltou para a revisão (ou fechou), ele apaga. */
export function retornoAcesoDe(
  t: { status?: string | null; retornos?: number; ultimo_retorno?: unknown },
  regra: RegraDoRetorno | null,
): boolean {
  return !!regra && !!t.status && !!t.ultimo_retorno && (t.retornos ?? 0) > 0 && regra.antesDaEntrega(t.status);
}

/** Algum recorte está ligado. A ordem não conta: ela muda a fila, não o que
 *  está nela. */
export function filtroLigado(f: FiltroDeTarefas): boolean {
  return !!f.minhasDe || !!f.retornadas || !!f.chamados || !!f.busca?.trim()
    || !!f.prazoDe || !!f.prazoAte
    || [f.projetos, f.status, f.responsaveis, f.etiquetas, f.complexidades, f.entregas]
      .some(l => (l?.length ?? 0) > 0);
}

export function casaComOFiltro<T extends TarefaFiltravel>(
  t: T, f: FiltroDeTarefas, ctx: ContextoDoFiltro<T>,
): boolean {
  const tem = (l?: string[]) => (l?.length ?? 0) > 0;
  if (f.minhasDe && !(t.responsaveis ?? []).includes(f.minhasDe)) return false;
  if (f.retornadas && !retornoAcesoDe(t, ctx.regraRetorno)) return false;
  if (f.chamados && !veioDeChamado(t)) return false;
  // Filtrar por projeto acha a tarefa que apenas passa por ele, e não só a
  // que nasceu lá.
  if (tem(f.projetos) && !ctx.projetosDe(t).some(n => f.projetos!.includes(n))) return false;
  if (tem(f.status) && !f.status!.includes(t.status)) return false;
  // Basta um dos donos casar: quem filtra por uma pessoa quer as tarefas dela,
  // inclusive as que ela divide com outra.
  if (tem(f.responsaveis)
    && !nomesDosDonos(t, ctx.pessoas).some(n => f.responsaveis!.includes(n))) {
    return false;
  }
  if (tem(f.etiquetas) && !(t.etiquetas ?? []).some(e => f.etiquetas!.includes(e))) return false;
  if (tem(f.complexidades) && !f.complexidades!.includes(t.complexidade ?? '')) return false;
  if (tem(f.entregas) && !entregasDa(t).some(id => f.entregas!.includes(String(id)))) return false;
  if (!dentroDoPeriodo(t.prazo, f.prazoDe ?? '', f.prazoAte ?? '')) return false;

  const busca = f.busca ?? '';
  const numero = numeroNaBusca(busca);
  if (numero != null) return t.id === numero;
  const q = semAcento(busca.trim());
  if (!q) return true;
  if (semAcento(t.titulo).includes(q)) return true;
  // O nome da entrega entra porque é assim que ela é chamada em voz alta:
  // ninguém procura "as tarefas da entrega 12", procura pelo nome dela.
  if (semAcento(entregasDa(t).map(id => ctx.tituloDeEntrega(id) ?? '').join(' ')).includes(q)) return true;
  return typeof t.descricao === 'string'
    ? semAcento(t.descricao).includes(q)
    : !!ctx.descricaoCasa?.(t);
}

/** A fila de toda lista de tarefas da casa. Prioridade é a padrão, com o
 *  prazo desempatando dentro dela - e é também o desempate das outras ordens.
 *  O id fecha o desempate, para a ordem ser a mesma nos dois lados: sem ele,
 *  a página seguinte podia repetir ou pular uma tarefa. */
export function compararTarefas<T extends TarefaFiltravel>(
  ordem: string, recentes: boolean, nomeDoProjeto: (t: T) => string,
): (a: T, b: T) => number {
  if (recentes) {
    return (a, b) => String(b.criado_em ?? '').localeCompare(String(a.criado_em ?? '')) || b.id - a.id;
  }
  if (ordem === 'prioridade') return (a, b) => porUrgencia(a, b) || a.id - b.id;
  const chave: Record<string, (t: T) => string> = {
    // Sem prazo vai para o fim: o que tem data é o que cobra decisão hoje.
    prazo: t => t.prazo ?? '9999-12-31',
    projeto: t => semAcento(nomeDoProjeto(t)),
    titulo: t => semAcento(t.titulo),
  };
  const de = chave[ordem] ?? chave.prazo;
  return (a, b) => {
    const va = de(a), vb = de(b);
    return va < vb ? -1 : va > vb ? 1 : porUrgencia(a, b) || a.id - b.id;
  };
}

/** As etapas do arquivo: a que fecha e as que vêm depois dela no quadro (a
 *  cancelada, por exemplo). É o que só cresce, e por isso desce aos poucos.
 *  Triagem e Backlog, mesmo desconsideradas, ficam antes da que fecha: são
 *  fila de trabalho, e vêm na carga. Sem etapa que fecha, não há arquivo. */
export function etapasDoArquivo(nomes: string[], conclusivas: Set<string>): string[] {
  const i = nomes.findIndex(n => conclusivas.has(n));
  return i < 0 ? [] : nomes.slice(i);
}
