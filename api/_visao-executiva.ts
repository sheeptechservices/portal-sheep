// ─────────────────────────────────────────────────────────────────────────────
//  A visão executiva do projeto, no painel do cliente.
//
//  O cliente pediu uma leitura de diretoria do andamento: em que pé está cada
//  entrega, o quanto já foi feito, em que fase ela está e quando chega. Aqui sai
//  isso, entrega por entrega, sem tarefa, conversa nem nome de ninguém.
//
//  Ligar a visão e separar em abas são escolhas do projeto, na ficha
//  (`projetos.visao_executiva`): por padrão ela nem aparece no link, e ligada
//  sem separação é uma tabela só. O projeto que atende um
//  grupo de empresas, como o da 3SA, escolhe separar pelo marcador e chamar
//  cada aba de Empresa; outro pode separar pelo submarcador, por área. A regra
//  é uma só para todos, e o que muda é a configuração. O
//  estado e o percentual saem pela mesma regra do painel de dentro
//  (`_entregas.ts`), para o cliente nunca ver um número diferente do time.
//
//  Quem abre é quem tem o link do painel, como os chamados. Nunca `SELECT *`:
//  cada campo que sai está escrito abaixo, e a tarefa que o time escondeu do
//  cliente não entra em conta nenhuma.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { etapasDeTarefa, progressoDaEntrega, statusDeduzido } from './_entregas.js';
import { posicaoDaPrioridade, PRIORIDADES } from '../src/lib/ordemDePrioridade.js';

/** As fases que a tela desenha, na ordem. */
export const FASES = ['Planejamento', 'Desenvolvimento', 'Testes', 'Homologação', 'Entrega'] as const;
export type Fase = typeof FASES[number];

/** Por onde as entregas se separam em abas, e como cada aba se chama. */
export const CAMPOS_DE_GRUPO = ['marcador', 'submarcador'] as const;
export const ROTULOS_DE_GRUPO = ['Empresa', 'Área', 'Frente', 'Módulo'] as const;
export type CampoDeGrupo = typeof CAMPOS_DE_GRUPO[number];
export type RotuloDeGrupo = typeof ROTULOS_DE_GRUPO[number];

/** A visão executiva como o projeto a configurou na ficha. Desligada por
 *  padrão: só aparece no link do cliente no projeto que a escolheu. Desligar
 *  guarda a separação escolhida, para religar sem refazer. */
export interface ConfigDaVisao {
  ativa: boolean;
  /** Nulo é uma tabela só, sem abas. */
  agrupar: CampoDeGrupo | null;
  rotulo: RotuloDeGrupo;
}

/** As abas que a tela desenha: só quando a visão separa. */
export interface Agrupamento { agrupar: CampoDeGrupo; rotulo: RotuloDeGrupo }

/** Lê o que está gravado em `projetos.visao_executiva`. Vazio é desligada;
 *  qualquer coisa fora do esperado cai no padrão, e a tela nunca quebra por
 *  uma configuração torta. */
export function lerConfigDaVisao(v: unknown): ConfigDaVisao {
  const padrao: ConfigDaVisao = { ativa: false, agrupar: null, rotulo: 'Empresa' };
  if (v == null || String(v).trim() === '') return padrao;
  try {
    const x = JSON.parse(String(v));
    if (!x || typeof x !== 'object') return padrao;
    return {
      ativa: x.ativa !== false,
      agrupar: CAMPOS_DE_GRUPO.includes(x.agrupar) ? x.agrupar : null,
      rotulo: ROTULOS_DE_GRUPO.includes(x.rotulo) ? x.rotulo : 'Empresa',
    };
  } catch { return padrao; }
}

/** Se a visão executiva está ligada no projeto. */
export async function visaoLigada(db: Client, projetoId: string): Promise<boolean> {
  const r = await db.execute({ sql: 'SELECT visao_executiva FROM projetos WHERE id = ?', args: [projetoId] });
  return lerConfigDaVisao(r.rows[0]?.visao_executiva).ativa;
}

/** A situação que a tela pinta: concluída, andando, em teste, travada ou por
 *  começar. */
export type Situacao = 'concluida' | 'andamento' | 'testes' | 'bloqueada' | 'pendente';

export interface EntregaExecutiva {
  id: number;
  titulo: string;
  descricao: string;
  /** A aba da entrega, quando o projeto separa; vazio vai para "Outras
   *  entregas". Sem separação, vem vazio para todas. */
  grupo: string;
  /** A linha miúda sob o título: o marcador e o submarcador que não viraram
   *  aba. */
  detalhe: string;
  prazo: string | null;
  progresso: number;
  fase: Fase;
  situacao: Situacao;
  /** O status da entrega, como o time o vê: Planejada, Em andamento,
   *  Bloqueada, Entregue, Validada ou Cancelada. É o que os cartões contam. */
  status: string;
  /** A maior urgência entre as tarefas abertas dela, na escala do portal. Nulo
   *  quando não há tarefa aberta. */
  prioridade: string | null;
  tarefas: { total: number; feitas: number };
}

const DO_PROJETO = `(t.projeto_id = ? OR EXISTS (SELECT 1 FROM json_each(COALESCE(t.projetos, '[]')) jp WHERE jp.value = ?))`;

const listaJson = (v: unknown): number[] => {
  try { const x = JSON.parse(String(v ?? '[]')); return Array.isArray(x) ? x.map(Number) : []; } catch { return []; }
};

/** O texto da descrição sem as marcas do campo rico, numa frase curta. */
function resumoDe(texto: unknown): string {
  const limpo = String(texto ?? '')
    .replace(/\*\*|__|\*/g, '')
    .replace(/^\s*- (\[[ x]\] )?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpo.length <= 140) return limpo;
  return `${limpo.slice(0, 140).replace(/\s+\S*$/, '')}...`;
}

export async function visaoExecutiva(db: Client, projetoId: string): Promise<{
  agrupamento: Agrupamento | null;
  entregas: EntregaExecutiva[];
  atualizado_em: string;
}> {
  const [etapas, entregas, tarefas, projeto] = await Promise.all([
    etapasDeTarefa(db),
    db.execute({
      sql: `SELECT id, titulo, descricao, marcador, submarcador, status, prazo, prioridade, ordem
            FROM projeto_entregas WHERE projeto_id = ?
            ORDER BY ordem, id`,
      args: [projetoId],
    }),
    db.execute({
      sql: `SELECT t.status, t.prioridade, t.etiquetas, t.entrega_id, t.entregas
            FROM projeto_tarefas t
            WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0`,
      args: [projetoId, projetoId],
    }),
    db.execute({ sql: 'SELECT visao_executiva FROM projetos WHERE id = ?', args: [projetoId] }),
  ]);
  const config = lerConfigDaVisao(projeto.rows[0]?.visao_executiva);
  const agrupamento: Agrupamento | null = config.agrupar ? { agrupar: config.agrupar, rotulo: config.rotulo } : null;

  // A etapa de revisão do time é a fase de testes para o cliente: é a última
  // antes de concluir, e a única que não é nem entrada nem conclusão.
  const ordemDasEtapas = etapas.nomes;
  const indiceConclusao = ordemDasEtapas.findIndex(n => etapas.conclusivas.has(n));
  const etapaDeTeste = indiceConclusao > 0 ? ordemDasEtapas[indiceConclusao - 1] : null;

  const lista = entregas.rows.map(e => {
    const id = Number(e.id);
    const daEntrega = tarefas.rows.filter(t => (
      Number(t.entrega_id) === id || listaJson(t.entregas).includes(id)));
    const gravado = String(e.status);
    // Gravado à mão vale como está; o resto sai das tarefas. A triagem conta
    // como planejamento: para o cliente, é entrega que ainda não começou.
    const status = ['Entregue', 'Validada', 'Cancelada'].includes(gravado) ? gravado
      : statusDeduzido(daEntrega, etapas);
    const validas = daEntrega.filter(t => !etapas.desconsideradas.has(String(t.status)));
    const abertas = validas.filter(t => !etapas.conclusivas.has(String(t.status)));
    const feitas = validas.length - abertas.length;
    const progresso = status === 'Entregue' || status === 'Validada' ? 100 : progressoDaEntrega(daEntrega, etapas);

    // A fase: entregue e validada são as duas do fim; andando, é teste quando
    // tudo o que falta já está em revisão; o resto é desenvolvimento ou
    // planejamento.
    let fase: Fase;
    let situacao: Situacao;
    if (status === 'Validada') { fase = 'Entrega'; situacao = 'concluida'; }
    else if (status === 'Entregue') { fase = 'Homologação'; situacao = 'concluida'; }
    else if (status === 'Bloqueada') {
      fase = feitas > 0 || abertas.some(t => String(t.status) !== etapas.entrada) ? 'Desenvolvimento' : 'Planejamento';
      situacao = 'bloqueada';
    } else if (status === 'Em andamento') {
      const emTeste = !!etapaDeTeste && abertas.length > 0 && abertas.every(t => String(t.status) === etapaDeTeste);
      fase = emTeste ? 'Testes' : 'Desenvolvimento';
      situacao = emTeste ? 'testes' : 'andamento';
    } else { fase = 'Planejamento'; situacao = 'pendente'; }

    const urgencias = abertas.map(t => posicaoDaPrioridade(t.prioridade as string | null));
    const maior = urgencias.length ? Math.min(...urgencias) : null;

    return {
      id,
      titulo: String(e.titulo),
      descricao: resumoDe(e.descricao),
      grupo: agrupamento ? String(e[agrupamento.agrupar] ?? '').trim() : '',
      detalhe: (['marcador', 'submarcador'] as const)
        .filter(c => c !== agrupamento?.agrupar)
        .map(c => String(e[c] ?? '').trim())
        .filter(Boolean)
        .join(' · '),
      prazo: e.prazo ? String(e.prazo).slice(0, 10) : null,
      progresso,
      fase,
      situacao,
      status,
      prioridade: maior != null && maior < PRIORIDADES.length ? PRIORIDADES[maior] : null,
      tarefas: { total: validas.length, feitas },
      // A ordem de prioridade que a casa deu à entrega, quando deu.
      ordem: e.prioridade != null ? Number(e.prioridade) : null,
    };
  });

  // A ordem que a casa deu à entrega vem primeiro; sem ela, a ordem do projeto.
  lista.sort((a, b) => (a.ordem ?? 1e9) - (b.ordem ?? 1e9));
  return {
    agrupamento,
    entregas: lista.map(({ ordem: _o, ...e }) => e),
    atualizado_em: new Date().toISOString(),
  };
}
