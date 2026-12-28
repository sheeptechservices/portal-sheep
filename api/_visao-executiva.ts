// ─────────────────────────────────────────────────────────────────────────────
//  A visão executiva do projeto, no painel do cliente.
//
//  O cliente pediu uma leitura de diretoria do andamento: em que pé está cada
//  entrega, o quanto já foi feito, em que status ela está e quando chega. Aqui sai
//  isso, entrega por entrega, sem tarefa nem conversa. O único nome que sai é o
//  do ponto focal, que é gente do próprio cliente; quem executa aqui não aparece.
//  Da tarefa, só sai o motivo escrito ao pôr uma etiqueta de bloqueio, que o
//  formulário avisa que o cliente vai ler.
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
import {
  chaveDoMotivo, etapasDeTarefa, pendenciaDaEntrega, progressoDaEntrega, statusDeduzido,
  type MotivosGravados, type PendenciaDaEntrega,
} from './_entregas.js';
import { lerPontosFocais } from '../src/lib/pontosFocais.js';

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

export interface EntregaExecutiva {
  id: number;
  titulo: string;
  /** O resumo da descrição, sem marcas, para a linha da tabela. */
  descricao: string;
  /** A descrição inteira, com as marcas leves do campo rico, para a gaveta
   *  que abre no clique da linha. */
  descricao_completa: string;
  /** A aba da entrega, quando o projeto separa; vazio vai para "Outras
   *  entregas". Sem separação, vem vazio para todas. */
  grupo: string;
  /** A linha miúda sob o título: o marcador e o submarcador que não viraram
   *  aba. */
  detalhe: string;
  prazo: string | null;
  progresso: number;
  /** O status da entrega, como o time o vê: Planejada, Em andamento,
   *  Bloqueada, Entregue ou Validada. É o que os cartões contam. A cancelada
   *  fica fora da visão: não vai ser feita, e não entra em conta nenhuma. */
  status: string;
  /** A prioridade da entrega: o número da fila que o cliente manda (1, 2,
   *  3...), contado dentro da área ou empresa. Nulo é ainda não priorizada. */
  prioridade: number | null;
  /** Quem responde pela entrega do lado do cliente. */
  pontos_focais: string[];
  tarefas: { total: number; feitas: number };
  /** Com quem a entrega está agora e por quê. Nulo na validada. Os motivos de
   *  bloqueio são o texto que o time escreveu ao pôr a etiqueta, e é só isso
   *  que sai da tarefa: nem título, nem quem escreveu. */
  pendencia: PendenciaDaEntrega | null;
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
  const [etapas, entregas, tarefas, projeto, motivos, anexosDosMotivos] = await Promise.all([
    etapasDeTarefa(db),
    db.execute({
      sql: `SELECT id, titulo, descricao, marcador, submarcador, status, prazo, prioridade, ordem,
                   pontos_focais
            FROM projeto_entregas WHERE projeto_id = ? AND status <> 'Cancelada'
            ORDER BY ordem, id`,
      args: [projetoId],
    }),
    db.execute({
      sql: `SELECT t.id, t.status, t.prioridade, t.etiquetas, t.entrega_id, t.entregas
            FROM projeto_tarefas t
            WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0`,
      args: [projetoId, projetoId],
    }),
    db.execute({ sql: 'SELECT visao_executiva FROM projetos WHERE id = ?', args: [projetoId] }),
    // Os motivos de bloqueio das tarefas do projeto. A tabela nasce na garantia
    // do esquema, que o painel do cliente não roda: logo depois do deploy ela
    // pode não existir, e a visão segue sem motivo em vez de cair.
    db.execute({
      sql: `SELECT m.tarefa_id, m.etiqueta, m.texto, m.criado_em
            FROM tarefa_motivos_bloqueio m JOIN projeto_tarefas t ON t.id = m.tarefa_id
            WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0`,
      args: [projetoId, projetoId],
    }).catch(() => ({ rows: [] as Record<string, unknown>[] })),
    // Os anexos dos motivos, sem o conteúdo: a prévia busca cada um pelo id,
    // com o mesmo corte. Mesma tolerância da tabela que pode não existir.
    db.execute({
      sql: `SELECT a.id, a.tarefa_id, a.etiqueta, a.nome, a.tipo, a.tamanho
            FROM tarefa_motivo_anexos a JOIN projeto_tarefas t ON t.id = a.tarefa_id
            WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0 ORDER BY a.id`,
      args: [projetoId, projetoId],
    }).catch(() => ({ rows: [] as Record<string, unknown>[] })),
  ]);
  const gravados: MotivosGravados = new Map(motivos.rows.map(m => [
    chaveDoMotivo(m.tarefa_id, String(m.etiqueta)),
    {
      texto: String(m.texto ?? '').trim(), criado_em: m.criado_em != null ? String(m.criado_em) : null,
      anexos: anexosDosMotivos.rows
        .filter(a => Number(a.tarefa_id) === Number(m.tarefa_id) && String(a.etiqueta) === String(m.etiqueta))
        .map(a => ({ id: Number(a.id), nome: String(a.nome), tipo: String(a.tipo), tamanho: Number(a.tamanho) })),
    },
  ]));
  const config = lerConfigDaVisao(projeto.rows[0]?.visao_executiva);
  const agrupamento: Agrupamento | null = config.agrupar ? { agrupar: config.agrupar, rotulo: config.rotulo } : null;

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
    // A mesma conta do painel de dentro: 100% só com a validação do cliente.
    const progresso = progressoDaEntrega(daEntrega, etapas, status);

    return {
      id,
      titulo: String(e.titulo),
      descricao: resumoDe(e.descricao),
      descricao_completa: String(e.descricao ?? '').trim(),
      grupo: agrupamento ? String(e[agrupamento.agrupar] ?? '').trim() : '',
      detalhe: (['marcador', 'submarcador'] as const)
        .filter(c => c !== agrupamento?.agrupar)
        .map(c => String(e[c] ?? '').trim())
        .filter(Boolean)
        .join(' · '),
      prazo: e.prazo ? String(e.prazo).slice(0, 10) : null,
      progresso,
      status,
      prioridade: e.prioridade != null ? Number(e.prioridade) : null,
      pontos_focais: lerPontosFocais(e.pontos_focais),
      tarefas: { total: validas.length, feitas },
      pendencia: pendenciaDaEntrega(status, daEntrega, etapas, gravados),
    };
  });

  // A prioridade que o cliente deu à entrega vem primeiro; sem ela, a ordem do
  // projeto (o sort é estável, e a leitura já veio nessa ordem).
  lista.sort((a, b) => (a.prioridade ?? 1e9) - (b.prioridade ?? 1e9));
  return {
    agrupamento,
    entregas: lista,
    atualizado_em: new Date().toISOString(),
  };
}


/** O conteúdo de um anexo de motivo de bloqueio, para a prévia na visão
 *  executiva. Só alcança anexo de tarefa deste projeto que o time não
 *  escondeu do cliente, e só enquanto a etiqueta dele continua na tarefa:
 *  é exatamente o que a visão mostra. Nulo é "não achei", seja qual for. */
export async function anexoDeMotivoDaVisao(db: Client, projetoId: string, id: number)
  : Promise<{ nome: string; tipo: string; base64: string } | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const r = await db.execute({
    sql: `SELECT a.nome, a.tipo, a.base64, a.etiqueta, t.etiquetas
          FROM tarefa_motivo_anexos a JOIN projeto_tarefas t ON t.id = a.tarefa_id
          WHERE a.id = ? AND ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0`,
    args: [id, projetoId, projetoId],
  }).catch(() => ({ rows: [] as Record<string, unknown>[] }));
  const linha = r.rows[0];
  if (!linha) return null;
  let etq: string[] = [];
  try { etq = JSON.parse(String(linha.etiquetas ?? '[]')); } catch { /* sem etiqueta */ }
  if (!etq.includes(String(linha.etiqueta))) return null;
  return { nome: String(linha.nome), tipo: String(linha.tipo), base64: String(linha.base64) };
}
