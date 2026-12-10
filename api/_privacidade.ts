// ─────────────────────────────────────────────────────────────────────────────
//  O aceite dos termos de privacidade de quem é da casa.
//
//  Cada aceite, recusa ou retirada é uma linha nova em `privacidade_registros`,
//  e nenhuma é apagada: esse histórico é a prova de que a Sheep tinha (ou não)
//  a autorização em cada momento. O estado de hoje é a última linha de cada
//  finalidade.
//
//  Pendente é o termo cuja versão atual a pessoa ainda não decidiu: o Aviso
//  nunca aceito, ou um termo que mudou de versão desde a última decisão. O
//  portal pede o aceite no próximo acesso, só do que está pendente.
//
//  Retirar uma autorização apaga, na hora, os dados daquele uso: os campos do
//  cadastro e, na imagem, a foto. O documento dá até 30 dias; apagar no gesto
//  é o mais simples de provar.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import {
  ARQUIVO_DA_FINALIDADE, CAMPOS_DA_FINALIDADE, FINALIDADES, VERSAO_ATUAL,
  type Finalidade,
} from '../src/lib/privacidade.js';

const DDL = [
  `CREATE TABLE IF NOT EXISTS privacidade_registros (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id  TEXT NOT NULL,
    termo       TEXT NOT NULL,
    finalidade  TEXT NOT NULL,
    versao      TEXT NOT NULL,
    aceito      INTEGER NOT NULL,
    aceito_em   TEXT,
    retirado_em TEXT,
    criado_em   TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_privacidade_usuario ON privacidade_registros (usuario_id, finalidade, id)`,
  // Os arquivos do cadastro (o CCMEI ou contrato social, o comprovante
  // bancário e a foto), um de cada tipo por pessoa. Sobem em partes, como o
  // arquivo da proposta: uma requisição da Vercel para em 4,5 MB.
  `CREATE TABLE IF NOT EXISTS cadastro_arquivos (
    usuario_id TEXT NOT NULL,
    tipo       TEXT NOT NULL,
    nome       TEXT NOT NULL,
    mime       TEXT NOT NULL,
    tamanho    INTEGER NOT NULL,
    partes     INTEGER NOT NULL,
    envio      TEXT NOT NULL,
    criado_em  TEXT NOT NULL,
    PRIMARY KEY (usuario_id, tipo)
  )`,
  `CREATE TABLE IF NOT EXISTS cadastro_arquivo_partes (
    envio      TEXT NOT NULL,
    ordem      INTEGER NOT NULL,
    base64     TEXT NOT NULL,
    usuario_id TEXT NOT NULL,
    criado_em  TEXT NOT NULL,
    PRIMARY KEY (envio, ordem)
  )`,
  // A alocação da pessoa, que só a Sheep preenche e vê: cliente ou projeto,
  // datas, valor por hora, vigência e situação. Fora de `usuarios_cadastro`
  // para a gravação do Perfil nunca tocar nela.
  `CREATE TABLE IF NOT EXISTS usuarios_alocacao (
    usuario_id     TEXT PRIMARY KEY,
    dados          TEXT NOT NULL,
    atualizado_em  TEXT NOT NULL,
    atualizado_por TEXT
  )`,
];

let pronto: Promise<void> | null = null;
/** Uma vez por instância; falhou, tenta de novo no pedido seguinte. */
export function garantirPrivacidade(db: Client): Promise<void> {
  pronto ??= (async () => { for (const sql of DDL) await db.execute(sql); })()
    .catch(e => { pronto = null; throw e; });
  return pronto;
}

export interface DecisaoAtual {
  aceito: boolean;
  versao: string;
  /** Quando aceitou, ou quando recusou ou retirou. */
  em: string;
  retirado_em: string | null;
}

export interface EstadoDaPrivacidade {
  /** A última decisão de cada finalidade; nulo é nunca decidida. */
  finalidades: Record<Finalidade, DecisaoAtual | null>;
  /** O que o portal tem de perguntar no próximo acesso. */
  pendentes: Finalidade[];
  /** As versões que valem hoje, para a tela dizer qual está aceitando. */
  versoes: typeof VERSAO_ATUAL;
}

/** A finalidade ativa: aceita, na versão que for. Uma versão nova de um termo
 *  pede a decisão de novo, mas não desliga o que já estava aceito enquanto a
 *  pessoa não decidir. */
export const ativa = (e: EstadoDaPrivacidade, f: Finalidade) => !!e.finalidades[f]?.aceito;

export async function estadoDaPrivacidade(db: Client, usuarioId: string): Promise<EstadoDaPrivacidade> {
  await garantirPrivacidade(db);
  const r = await db.execute({
    sql: `SELECT r.finalidade, r.versao, r.aceito, r.aceito_em, r.retirado_em, r.criado_em
          FROM privacidade_registros r
          JOIN (SELECT finalidade, MAX(id) AS id FROM privacidade_registros
                WHERE usuario_id = ? GROUP BY finalidade) u ON u.id = r.id`,
    args: [usuarioId],
  });
  const finalidades = Object.fromEntries(FINALIDADES.map(f => [f.id, null])) as Record<Finalidade, DecisaoAtual | null>;
  for (const l of r.rows) {
    const f = String(l.finalidade) as Finalidade;
    if (!(f in finalidades)) continue;
    finalidades[f] = {
      aceito: Number(l.aceito) === 1,
      versao: String(l.versao),
      em: String(l.aceito_em ?? l.retirado_em ?? l.criado_em),
      retirado_em: l.retirado_em != null ? String(l.retirado_em) : null,
    };
  }
  const pendentes = FINALIDADES.filter(f => {
    const d = finalidades[f.id];
    if (!d) return true;
    if (d.versao !== VERSAO_ATUAL[f.termo]) return true;
    return f.obrigatoria && !d.aceito;
  }).map(f => f.id);
  return { finalidades, pendentes, versoes: VERSAO_ATUAL };
}

/**
 * Grava as decisões que vieram da tela. Só a finalidade que mudou (ou que está
 * numa versão nova) ganha linha: decidir de novo o mesmo não enche o
 * histórico. O Aviso não se recusa: ele é condição para o cadastro.
 */
export async function registrarDecisoes(
  db: Client, usuarioId: string, decisoes: Partial<Record<Finalidade, boolean>>,
): Promise<{ ok: true; estado: EstadoDaPrivacidade } | { ok: false; erro: string }> {
  if (decisoes.ciencia === false) {
    return { ok: false, erro: 'O Aviso de Privacidade é condição para o cadastro e não pode ser recusado.' };
  }
  const antes = await estadoDaPrivacidade(db, usuarioId);
  const agora = new Date().toISOString();
  const linhas: { sql: string; args: any[] }[] = [];
  const apagar: Finalidade[] = [];
  for (const f of FINALIDADES) {
    const quer = decisoes[f.id];
    if (typeof quer !== 'boolean') continue;
    const atual = antes.finalidades[f.id];
    const versao = VERSAO_ATUAL[f.termo];
    if (atual && atual.aceito === quer && atual.versao === versao) continue;
    const retirou = !quer && !!atual?.aceito;
    linhas.push({
      sql: `INSERT INTO privacidade_registros
              (usuario_id, termo, finalidade, versao, aceito, aceito_em, retirado_em, criado_em)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [usuarioId, f.termo, f.id, versao, quer ? 1 : 0, quer ? agora : null, retirou ? agora : null, agora],
    });
    if (!quer) apagar.push(f.id);
  }
  if (linhas.length) await db.batch(linhas, 'write');
  for (const f of apagar) await apagarDadosDaFinalidade(db, usuarioId, f);
  return { ok: true, estado: await estadoDaPrivacidade(db, usuarioId) };
}

/** Tira do cadastro os campos de uma finalidade e, se houver, o arquivo dela. */
async function apagarDadosDaFinalidade(db: Client, usuarioId: string, f: Finalidade) {
  if (f === 'ciencia') return;
  const campos = CAMPOS_DA_FINALIDADE[f];
  const r = await db.execute({ sql: 'SELECT dados FROM usuarios_cadastro WHERE usuario_id = ?', args: [usuarioId] });
  if (r.rows[0]) {
    let dados: Record<string, string> = {};
    try { dados = JSON.parse(String(r.rows[0].dados ?? '{}')); } catch { dados = {}; }
    if (campos.some(c => c in dados)) {
      for (const c of campos) delete dados[c];
      await db.execute({
        sql: 'UPDATE usuarios_cadastro SET dados = ?, atualizado_em = ? WHERE usuario_id = ?',
        args: [JSON.stringify(dados), new Date().toISOString(), usuarioId],
      });
    }
  }
  const arquivo = ARQUIVO_DA_FINALIDADE[f];
  if (arquivo) await apagarArquivoDoCadastro(db, usuarioId, arquivo).catch(() => null);
}

/** Apaga um arquivo do cadastro e as partes dele. */
export async function apagarArquivoDoCadastro(db: Client, usuarioId: string, tipo: string) {
  const r = await db.execute({
    sql: 'SELECT envio FROM cadastro_arquivos WHERE usuario_id = ? AND tipo = ?', args: [usuarioId, tipo],
  }).catch(() => null);
  const envio = r?.rows[0]?.envio;
  if (envio == null) return;
  await db.batch([
    { sql: 'DELETE FROM cadastro_arquivo_partes WHERE envio = ?', args: [String(envio)] },
    { sql: 'DELETE FROM cadastro_arquivos WHERE usuario_id = ? AND tipo = ?', args: [usuarioId, tipo] },
  ], 'write');
}

/** Os campos do cadastro sem os das finalidades não autorizadas: o servidor
 *  não grava o que a pessoa não autorizou, mesmo que a tela mande. */
export function semCamposNaoAutorizados(dados: Record<string, string>, estado: EstadoDaPrivacidade) {
  const limpo = { ...dados };
  for (const [f, campos] of Object.entries(CAMPOS_DA_FINALIDADE) as [Finalidade, string[]][]) {
    if (!ativa(estado, f)) for (const c of campos) delete limpo[c];
  }
  return limpo;
}
