// ─────────────────────────────────────────────────────────────────────────────
//  O estado de uma entrega, deduzido das tarefas dela.
//
//  Mora aqui, e não dentro do handler do painel, porque a página do cliente lê
//  a mesma entrega e precisa chegar ao mesmo resultado. Enquanto esta regra
//  viveu só do lado de dentro, o painel mostrava "Em andamento" e o cliente
//  continuava vendo "Planejada" na mesma entrega, com o mesmo banco.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';

/** As etapas de tarefa são configuráveis em Configurações > Etapas, então o
 *  que antes eram constantes agora é uma leitura. `entrada` é a etapa em que a
 *  tarefa nasce, e `conclusivas` são as que contam como trabalho terminado -
 *  é delas que sai o percentual da entrega. */
export interface EtapasDeTarefa {
  nomes: string[];
  entrada: string;
  /** A etapa de conversão: "feito". Conjunto por comodidade de consulta, mas a
   *  marcação é exclusiva, como a estrela do funil. */
  conclusivas: Set<string>;
  /** Etapas desconsideradas. Tarefa aqui não entra na conta da entrega - nem no
   *  numerador nem no denominador - e não conta como trabalho em curso. */
  desconsideradas: Set<string>;
  /** Etiquetas que travam a entrega. Vêm junto porque quem deduz o estado de
   *  uma entrega precisa das duas listas ao mesmo tempo. */
  bloqueio: Set<string>;
  /** De quem cada etiqueta de bloqueio espera: é o que a visão executiva diz
   *  ao cliente. A etiqueta sem a escolha conta como do time. */
  pendencia: Map<string, Pendencia>;
}

/** Com quem está a pendência de uma entrega: com o cliente (uma informação,
 *  um acesso, uma decisão, a validação), com o time da casa ou com um
 *  parceiro ou fornecedor. Combinado com a 3SA em 11/12/2026, para a cobrança
 *  saber a quem ir. */
export const PENDENCIAS = ['cliente', 'time', 'terceiros'] as const;
export type Pendencia = typeof PENDENCIAS[number];

/** Lê o que está gravado; o que não for um dos três é do time. */
export function lerPendencia(v: unknown): Pendencia {
  return (PENDENCIAS as readonly string[]).includes(String(v)) ? (String(v) as Pendencia) : 'time';
}

/** Usada quando a tabela ainda não foi semeada, e como valor de partida da
 *  semente: é a lista com que o sistema nasceu. */
export const ETAPAS_TAREFA_PADRAO: { nome: string; cor: string; entrada: boolean; conclusao: boolean }[] = [
  { nome: 'A fazer', cor: '#6E6F69', entrada: true, conclusao: false },
  { nome: 'Em andamento', cor: '#B58300', entrada: false, conclusao: false },
  { nome: 'Em revisão', cor: '#7C3AED', entrada: false, conclusao: false },
  { nome: 'Concluída', cor: '#23A455', entrada: false, conclusao: true },
];

export async function etapasDeTarefa(db: Client): Promise<EtapasDeTarefa> {
  const [r, etq] = await Promise.all([
    db.execute('SELECT nome, is_entrada, is_conclusao, is_excluded FROM tarefa_status_configs WHERE ativo = 1 ORDER BY ordem, id'),
    // `*`, e não a lista de colunas: o painel do cliente lê isto sem passar
    // pela garantia do esquema, e logo depois do deploy `pendencia` pode ainda
    // não existir. Nomeá-la derrubaria a visão até alguém abrir o portal.
    db.execute('SELECT * FROM tarefa_etiquetas WHERE ativo = 1 AND bloqueia = 1'),
  ]);
  const linhas = r.rows.length ? r.rows : ETAPAS_TAREFA_PADRAO.map(e => ({
    nome: e.nome, is_entrada: e.entrada ? 1 : 0, is_conclusao: e.conclusao ? 1 : 0, is_excluded: 0,
  }));
  const nomes = linhas.map(l => String(l.nome));
  return {
    nomes,
    // Sem marcação explícita vale a primeira da lista, como no funil.
    entrada: String(linhas.find(l => Number(l.is_entrada) === 1)?.nome ?? nomes[0] ?? ''),
    conclusivas: new Set(linhas.filter(l => Number(l.is_conclusao) === 1).map(l => String(l.nome))),
    desconsideradas: new Set(linhas.filter(l => Number(l.is_excluded) === 1).map(l => String(l.nome))),
    bloqueio: new Set(etq.rows.length
      ? etq.rows.map(l => String(l.nome))
      : ETIQUETAS_TAREFA_PADRAO.filter(e => e.bloqueia).map(e => e.nome)),
    pendencia: new Map(etq.rows.length
      ? etq.rows.map(l => [String(l.nome), lerPendencia(l.pendencia)])
      : ETIQUETAS_TAREFA_PADRAO.filter(e => e.bloqueia).map(e => [e.nome, lerPendencia(e.pendencia)])),
  };
}

/** A etiqueta do bloqueio que espera o cliente. Nasceu em 12/2026, separada
 *  do "bloqueio externo", que antes juntava cliente, parceiro e fornecedor. */
export const ETIQUETA_AGUARDANDO_CLIENTE = 'dev-pm: aguardando cliente';
/** O que o "bloqueio externo" passou a querer dizer, sem o cliente. */
export const ETIQUETA_EXTERNO_DESCRICAO = 'Depende de parceiro ou fornecedor.';
/** O texto de antes, para a migração só trocar o que ninguém reescreveu. */
export const ETIQUETA_EXTERNO_DESCRICAO_ANTIGA = 'Depende de cliente, parceiro ou fornecedor.';

/** As etiquetas com que o sistema nasce. Depois disso quem manda é a tabela
 *  `tarefa_etiquetas`, editável em Configurações > Etapas > Tarefas.
 *
 *  `bloqueia` não é decoração: enquanto uma tarefa aberta carrega uma dessas, a
 *  entrega a que ela pende aparece como bloqueada. O impedimento é uma
 *  circunstância da tarefa, não o lugar dela no fluxo, e por isso é etiqueta e
 *  não etapa. Toda etiqueta que bloqueia pede o motivo ao ser posta, e diz de
 *  quem a entrega espera (`pendencia`): os dois aparecem para o cliente. */
export const ETIQUETAS_TAREFA_PADRAO: {
  nome: string; cor: string; bloqueia: boolean; papeis: string[]; descricao: string;
  pendencia?: Pendencia;
}[] = [
  { nome: 'dev-pm: bloqueio externo', cor: '#D93025', bloqueia: true,
    papeis: ['Gestor', 'Dev'], pendencia: 'terceiros',
    descricao: ETIQUETA_EXTERNO_DESCRICAO },
  { nome: ETIQUETA_AGUARDANDO_CLIENTE, cor: '#C2410C', bloqueia: true,
    papeis: ['Gestor', 'Dev'], pendencia: 'cliente',
    descricao: 'Depende de informação, acesso, decisão ou validação do cliente.' },
  { nome: 'dev-pm: bloqueio interno', cor: '#D93025', bloqueia: true,
    papeis: ['Gestor', 'Dev'], pendencia: 'time',
    descricao: 'Depende da Sheep ou de outro card.' },
  { nome: 'pm: bug', cor: '#D93025', bloqueia: false,
    papeis: ['Gestor', 'Analista'],
    descricao: 'Comportamento divergente do esperado.' },
  { nome: 'pm: análise comercial', cor: '#C2410C', bloqueia: false,
    papeis: ['Gestor', 'Analista'],
    descricao: 'Pedido do cliente fora do escopo acordado.' },
  { nome: 'pm: funcionalidade', cor: '#7C3AED', bloqueia: false,
    papeis: ['Gestor', 'Analista'],
    descricao: 'Nova funcionalidade prevista no documento de requisitos.' },
  { nome: 'pm: melhoria', cor: '#0066CC', bloqueia: false,
    papeis: ['Gestor', 'Analista'],
    descricao: 'Ajuste em funcionalidade que já existe.' },
  { nome: 'pm: fora de escopo', cor: '#B58300', bloqueia: false,
    papeis: ['Gestor', 'Analista'],
    descricao: 'Pedido fora do escopo acordado no documento de requisitos.' },
  { nome: 'qa: bloqueado', cor: '#C2410C', bloqueia: true,
    papeis: ['Gestor', 'QA'], pendencia: 'terceiros',
    descricao: 'Não foi possível testar por causa externa.' },
  { nome: 'qa: reprovado', cor: '#D93025', bloqueia: false,
    papeis: ['Gestor', 'QA'],
    descricao: 'Card reprovado no teste.' },
];

/** O estado de uma entrega que ninguém resolveu à mão sai das tarefas dela.
 *  Sem tarefa nenhuma, "Planejada": não há o que deduzir. */
export function statusDeduzido(tarefasTodas: Record<string, any>[], etapas: EtapasDeTarefa): string {
  // Tarefa em etapa desconsiderada sai da conversa inteira: ela não trava, não
  // adianta e não segura a entrega em "Planejada".
  const tarefas = tarefasTodas.filter(t => !etapas.desconsideradas.has(String(t.status)));
  const vivas = tarefas.filter(t => !etapas.conclusivas.has(String(t.status)));
  const travada = vivas.some(t => {
    const etq: string[] = JSON.parse(String(t.etiquetas ?? '[]'));
    return etq.some(e => etapas.bloqueio.has(e));
  });
  if (travada) return 'Bloqueada';
  if (!tarefas.length) return 'Planejada';
  // Basta uma tarefa ter saído da etapa de entrada para a entrega estar andando
  // - e ela continua andando com tudo pronto, porque a entrega só termina
  // quando alguém a marca como entregue. Dizer "Planejada" com as tarefas
  // concluídas seria o contrário do que aconteceu.
  const comecou = tarefas.some(t => String(t.status) !== etapas.entrada);
  return comecou ? 'Em andamento' : 'Planejada';
}

/** Um motivo de espera, como o cliente lê: de quem se espera e, no bloqueio,
 *  o que foi escrito ao pôr a etiqueta. */
export interface MotivoDaPendencia {
  de: Pendencia;
  /** `validacao`: a entrega está com o cliente para testar e aceitar.
   *  `bloqueio`: uma tarefa aberta carrega etiqueta que trava. */
  tipo: 'validacao' | 'bloqueio';
  /** O comentário do bloqueio; vazio quando ele nasceu antes de a regra pedir. */
  texto: string;
  /** Quando o motivo foi escrito, só o dia. */
  desde: string | null;
  /** Os anexos do motivo, sem o conteúdo: a prévia busca cada um. */
  anexos: AnexoDoMotivo[];
}

export interface AnexoDoMotivo { id: number; nome: string; tipo: string; tamanho: number }

export interface PendenciaDaEntrega {
  /** Os lados com que a entrega está, na ordem de quem cobra primeiro. */
  com: Pendencia[];
  motivos: MotivoDaPendencia[];
}

/** O comentário gravado ao pôr uma etiqueta de bloqueio, pela chave
 *  `tarefa|etiqueta`, como sai da tabela `tarefa_motivos_bloqueio`. */
export type MotivosGravados = Map<string, { texto: string; criado_em: string | null; anexos?: AnexoDoMotivo[] }>;
export const chaveDoMotivo = (tarefaId: unknown, etiqueta: string) => `${Number(tarefaId)}|${etiqueta}`;

/** Com quem está a entrega agora. Validada e cancelada não esperam ninguém.
 *  Cada etiqueta de bloqueio numa tarefa aberta é um motivo, do lado que a
 *  etiqueta diz; a entregue espera a validação do cliente; e sem nada disso
 *  quem está com ela é o time, que é quem a faz andar. */
export function pendenciaDaEntrega(
  status: string, tarefasTodas: Record<string, any>[], etapas: EtapasDeTarefa, gravados: MotivosGravados,
): PendenciaDaEntrega | null {
  if (status === 'Validada' || status === 'Cancelada') return null;
  const motivos: MotivoDaPendencia[] = [];
  const abertas = tarefasTodas.filter(t => !etapas.desconsideradas.has(String(t.status))
    && !etapas.conclusivas.has(String(t.status)));
  for (const t of abertas) {
    let etq: string[] = [];
    try { etq = JSON.parse(String(t.etiquetas ?? '[]')); } catch { /* sem etiqueta */ }
    for (const e of etq) {
      if (!etapas.bloqueio.has(e)) continue;
      const g = gravados.get(chaveDoMotivo(t.id, e));
      motivos.push({
        de: etapas.pendencia.get(e) ?? 'time', tipo: 'bloqueio',
        texto: g?.texto ?? '', desde: g?.criado_em ? g.criado_em.slice(0, 10) : null,
        anexos: g?.anexos ?? [],
      });
    }
  }
  if (status === 'Entregue') motivos.unshift({ de: 'cliente', tipo: 'validacao', texto: '', desde: null, anexos: [] });
  const com = PENDENCIAS_NA_ORDEM.filter(p => motivos.some(m => m.de === p));
  return { com: com.length ? com : ['time'], motivos };
}
/** Quem cobra lê primeiro o que é do cliente, depois o de fora, e o do time
 *  por último. */
const PENDENCIAS_NA_ORDEM: Pendencia[] = ['cliente', 'terceiros', 'time'];

/** Percentual de uma entrega: fração das tarefas dela que foram concluídas.
 *  Entrega sem tarefa não tem como medir e vale 0.
 *
 *  100% é só da entrega validada pelo cliente, combinado com a 3SA em
 *  11/12/2026: "Entregue" quer dizer disponível para teste, e com todas as
 *  tarefas feitas ela para em 99% até o aceite. Sem o teto, a entrega que
 *  ainda pode voltar com um chamado já lia como encerrada. A entregue sem
 *  tarefa também fica em 99%: 0% diria que nada foi feito. */
export function progressoDaEntrega(tarefasTodas: Record<string, any>[], etapas: EtapasDeTarefa, status: string): number {
  if (status === 'Validada') return 100;
  const tarefas = tarefasTodas.filter(t => !etapas.desconsideradas.has(String(t.status)));
  if (!tarefas.length) return status === 'Entregue' ? 99 : 0;
  const feitas = tarefas.filter(t => etapas.conclusivas.has(String(t.status))).length;
  return Math.min(99, Math.round((feitas / tarefas.length) * 100));
}
