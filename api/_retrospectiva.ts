// ─────────────────────────────────────────────────────────────────────────────
//  A retrospectiva do ano: o que passou pelas mãos de cada pessoa, contado
//  pelas tarefas que ela concluiu.
//
//  Aparece na virada do ano, junto com o tema do Ano Novo. A conta sai do
//  diário de etapas (`tarefa_eventos`): uma tarefa conta no mês em que entrou
//  pela primeira vez numa etapa de conclusão daquele ano, e conta para quem é
//  responsável por ela hoje. Uma tarefa reaberta e fechada de novo conta uma
//  vez só.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { etapasDeTarefa } from './_entregas.js';

export interface Retrospectiva {
  ano: number;
  concluidas: number;
  por_mes: number[];
  mes_mais_forte: number | null;
  dia_preferido: number | null;
  projetos: number;
  projeto_principal: string | null;
  dificeis: number;
  chamados: number;
  time: number;
}

const lista = (v: unknown): string[] => {
  try { const x = JSON.parse(String(v ?? '[]')); return Array.isArray(x) ? x.map(String) : []; } catch { return []; }
};

/** O ano que a retrospectiva fecha: em 1º de janeiro ainda é o que acabou. */
export function anoDaRetrospectiva(agora = new Date()): number {
  return agora.getMonth() === 0 ? agora.getFullYear() - 1 : agora.getFullYear();
}

export async function retrospectiva(db: Client, usuarioId: string, ano = anoDaRetrospectiva()): Promise<Retrospectiva> {
  const etapas = await etapasDeTarefa(db);
  const conclusivas = [...etapas.conclusivas];
  const vazia: Retrospectiva = {
    ano, concluidas: 0, por_mes: Array(12).fill(0), mes_mais_forte: null, dia_preferido: null,
    projetos: 0, projeto_principal: null, dificeis: 0, chamados: 0, time: 0,
  };
  if (!conclusivas.length) return vazia;
  // Do ano inteiro, de uma vez: o diário guarda uma linha por troca, e a conta
  // por pessoa é feita aqui, sobre a primeira conclusão de cada tarefa.
  const r = await db.execute({
    sql: `SELECT e.tarefa_id, MIN(e.criado_em) AS quando, t.responsaveis, t.responsavel_id, t.complexidade,
                 t.etiquetas, t.projeto_id, p.nome AS projeto_nome
          FROM tarefa_eventos e
          JOIN projeto_tarefas t ON t.id = e.tarefa_id
          LEFT JOIN projetos p ON p.id = t.projeto_id
          WHERE e.campo = 'status' AND e.para IN (${conclusivas.map(() => '?').join(',')})
            AND e.criado_em >= ? AND e.criado_em < ?
            AND t.titulo NOT LIKE '[TESTE]%'
          GROUP BY e.tarefa_id`,
    args: [...conclusivas, `${ano}-01-01`, `${ano + 1}-01-01`],
  });
  const minhas = r.rows.filter(x => {
    const donos = lista(x.responsaveis);
    return donos.includes(usuarioId) || (!donos.length && String(x.responsavel_id ?? '') === usuarioId);
  });
  const out: Retrospectiva = { ...vazia, time: r.rows.length, concluidas: minhas.length };
  const dias = Array(7).fill(0);
  const porProjeto = new Map<string, number>();
  for (const x of minhas) {
    const d = new Date(String(x.quando));
    out.por_mes[d.getMonth()]++;
    dias[d.getDay()]++;
    if (String(x.complexidade ?? '') === 'Difícil') out.dificeis++;
    if (lista(x.etiquetas).includes('Chamado')) out.chamados++;
    const nome = String(x.projeto_nome ?? '');
    if (nome) porProjeto.set(nome, (porProjeto.get(nome) ?? 0) + 1);
  }
  out.projetos = porProjeto.size;
  if (minhas.length) {
    out.mes_mais_forte = out.por_mes.indexOf(Math.max(...out.por_mes));
    out.dia_preferido = dias.indexOf(Math.max(...dias));
    out.projeto_principal = [...porProjeto].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }
  return out;
}
