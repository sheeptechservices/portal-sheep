// ─────────────────────────────────────────────────────────────────────────────
//  O quadro do cliente: o acesso por e-mail, a sessão dele e o quadro só de ler.
//
//  O painel de chamados de todo projeto é aberto: o link é a credencial, como
//  sempre foi. O quadro é opcional, ligado projeto a projeto na ficha
//  (`projetos.quadro_cliente`, desligado por padrão). Ligado, ele aparece como
//  uma aba ao lado dos chamados, e só essa aba pede entrada: o link sozinho
//  continua abrindo os chamados, e nunca o quadro.
//
//  O cliente não é usuário do portal. Ele entra pelo próprio e-mail, que a casa
//  cadastrou na ficha do projeto (`cliente_acessos`), com um código de seis
//  dígitos que chega na caixa dele. A sessão que nasce daí é outra, guardada em
//  outra tabela e mandada em outro cabeçalho (`x-cliente-sessao`): ela não abre
//  nada do portal de dentro, e o portal de dentro não a reconhece.
//
//  Mora como módulo, e não como rota própria, pelo mesmo motivo do painel de
//  chamados: o projeto está no teto de funções do plano. Quem atende é
//  `projeto-publico.ts`, que repassa para cá quando a pergunta é `modo=hub`.
//
//  As regras, que não afrouxam:
//
//  1. Nunca `SELECT *`. Cada campo que sai daqui está escrito abaixo.
//  2. O acesso é conferido a cada pedido, contra a ficha do projeto, e não
//     guardado na sessão: tirou o e-mail da ficha, ou desligou o quadro, a
//     porta fecha no pedido seguinte, sem esperar a sessão vencer. E e-mail de
//     projeto com o quadro desligado não recebe código: não há o que abrir.
//  3. O corte do quadro é feito aqui, e não na tela. Do card interno saem só o
//     título, a etapa, os responsáveis, o prazo, a prioridade e o dia em que
//     nasceu; descrição, comentário, etiqueta, complexidade, anexo e histórico
//     não saem do banco. O que o cliente não pode ver não chega ao navegador
//     dele.
//  4. Nenhum id interno sai daqui. O projeto é chamado pelo token do painel de
//     chamados, o card do chamado pelo número dele no projeto, e o card interno
//     não tem identificador nenhum - ele não abre.
//  5. Pedir código não diz se o e-mail tem acesso: a resposta é a mesma para
//     quem tem e para quem não tem. Senão a tela viraria um jeito de descobrir
//     quem trabalha com a casa.
//  6. O código vale dez minutos, uma vez só, com cinco tentativas. Pedir outro
//     mata o anterior.
// ─────────────────────────────────────────────────────────────────────────────
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type Client } from '@libsql/client';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { codigoEmail, notaEmail, notifyEmail, textoEmail } from './_email.js';

// ── Tabelas ─────────────────────────────────────────────────────────────────
//  Nascem aqui e também no esquema do portal: a ficha do projeto lê e grava os
//  acessos por dentro, e o hub pode ser o primeiro a rodar depois de um deploy.
export const DDL_HUB_DO_CLIENTE = [
  // Quem do cliente entra, projeto a projeto. O e-mail fica em minúsculas, e
  // é o par projeto + e-mail que não se repete.
  `CREATE TABLE IF NOT EXISTS cliente_acessos (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    projeto_id       TEXT NOT NULL,
    email            TEXT NOT NULL,
    nome             TEXT,
    criado_em        TEXT NOT NULL,
    criado_por_nome  TEXT,
    ultimo_acesso_em TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_cliente_acessos ON cliente_acessos (projeto_id, email)`,
  `CREATE INDEX IF NOT EXISTS idx_cliente_acessos_email ON cliente_acessos (email)`,
  // O código que vai por e-mail, guardado só pelo resumo dele.
  `CREATE TABLE IF NOT EXISTS cliente_codigos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT NOT NULL,
    hash        TEXT NOT NULL,
    criado_em   TEXT NOT NULL,
    expira_em   TEXT NOT NULL,
    tentativas  INTEGER NOT NULL DEFAULT 0,
    usado_em    TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cliente_codigos_email ON cliente_codigos (email, id)`,
  // A sessão do cliente, também só pelo resumo: quem lê o banco não entra.
  `CREATE TABLE IF NOT EXISTS cliente_sessoes (
    hash       TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    criado_em  TEXT NOT NULL,
    expira_em  TEXT NOT NULL,
    visto_em   TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_cliente_sessoes_email ON cliente_sessoes (email)`,
  // Quem entrou e quando, para a casa saber que o cliente está acompanhando.
  `CREATE TABLE IF NOT EXISTS cliente_entradas (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    email      TEXT NOT NULL,
    criado_em  TEXT NOT NULL
  )`,
  // A tarefa que o time não quer no quadro do cliente. Acréscimo de coluna:
  // falha quando ela já existe, e isso é o normal.
  `ALTER TABLE projeto_tarefas ADD COLUMN oculta_cliente INTEGER`,
  // O quadro ligado no projeto. Desligado por padrão: a maioria dos clientes
  // só precisa dos chamados.
  `ALTER TABLE projetos ADD COLUMN quadro_cliente INTEGER NOT NULL DEFAULT 0`,
];

let hubPronto: Promise<void> | null = null;
/** Uma vez por instância. O acréscimo de coluna que já existe falha, e não
 *  pode impedir o resto; falhou a criação de tabela, tenta de novo depois. */
export function garantirHub(db: Client): Promise<void> {
  hubPronto ??= (async () => {
    for (const sql of DDL_HUB_DO_CLIENTE) {
      try { await db.execute(sql); } catch (e) { if (!/^ALTER/.test(sql)) throw e; }
    }
  })().catch(e => { hubPronto = null; throw e; });
  return hubPronto;
}

// ── Prazos e tetos ──────────────────────────────────────────────────────────
const CODIGO_MINUTOS = 10;
const CODIGO_TENTATIVAS = 5;
/** Quantos códigos um e-mail pede numa janela de quinze minutos. */
const CODIGOS_POR_JANELA = 3;
const JANELA_CODIGOS_MS = 15 * 60_000;
const SESSAO_DIAS = 30;
/** O cartão concluído some do quadro depois deste tempo: o quadro é do que
 *  está andando, e um ano de entregas empurraria o resto para fora da tela. */
const CONCLUIDO_VISIVEL_DIAS = 30;
const MAX_CARDS = 600;

// Na memória da instância, como os outros limitadores públicos: o que se
// protege aqui é o banco e a caixa de entrada de uma enxurrada.
const JANELA_MS = 10 * 60_000;
const TETO_CODIGO_POR_IP = 10;
const TETO_ENTRAR_POR_IP = 30;
const pedidosDeCodigo = new Map<string, number[]>();
const tentativasDeEntrar = new Map<string, number[]>();

function passou(mapa: Map<string, number[]>, chave: string, janela: number, teto: number): boolean {
  const agora = Date.now();
  const desde = agora - janela;
  const recentes = (mapa.get(chave) ?? []).filter(t => t > desde);
  recentes.push(agora);
  mapa.set(chave, recentes);
  if (mapa.size > 5_000) {
    for (const [k, quando] of mapa) if (!quando.some(t => t > desde)) mapa.delete(k);
  }
  return recentes.length > teto;
}

function ipDe(req: VercelRequest): string {
  return String(
    (req.headers?.['x-forwarded-for'] as string | undefined)?.split(',')[0].trim()
    ?? req.socket?.remoteAddress
    ?? '0.0.0.0'
  );
}

// ── Peças ───────────────────────────────────────────────────────────────────
const EMAIL_VALIDO = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/;
export const normalizarEmail = (v: unknown) => String(v ?? '').trim().toLowerCase().slice(0, 160);
export const emailValido = (e: string) => e.length <= 160 && EMAIL_VALIDO.test(e);

/** O resumo que vai para o banco. O código tem seis dígitos, e por isso leva o
 *  e-mail e um segredo da casa junto: sem eles, o resumo de um código se
 *  adivinharia em um milhão de tentativas fora daqui. */
function resumo(...partes: string[]): string {
  return createHash('sha256').update([...partes, process.env.APP_ENCRYPTION_KEY ?? ''].join('|')).digest('hex');
}
const resumoDaSessao = (token: string) => createHash('sha256').update(token).digest('hex');

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Seis dígitos sem viés: o byte acima de 249 é descartado. */
function sortearCodigo(): string {
  let saida = '';
  while (saida.length < 6) {
    for (const b of randomBytes(6)) if (b < 250 && saida.length < 6) saida += String(b % 10);
  }
  return saida;
}

export interface SessaoDoCliente { email: string }

/** A sessão do cabeçalho, se ela existir e estiver no prazo. */
export async function sessaoDoPedido(db: Client, req: VercelRequest): Promise<SessaoDoCliente | null> {
  const token = String(req.headers?.['x-cliente-sessao'] ?? '').trim();
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const r = await db.execute({
    sql: 'SELECT email, expira_em, visto_em FROM cliente_sessoes WHERE hash = ?',
    args: [resumoDaSessao(token)],
  });
  const s = r.rows[0];
  if (!s || Date.parse(String(s.expira_em)) < Date.now()) return null;
  // O visto, no máximo uma vez a cada dez minutos: a página se atualiza a cada
  // minuto, e gravar a cada leitura seria uma escrita por minuto por cliente.
  const visto = s.visto_em ? Date.parse(String(s.visto_em)) : 0;
  if (Date.now() - visto > 10 * 60_000) {
    await db.execute({
      sql: 'UPDATE cliente_sessoes SET visto_em = ? WHERE hash = ?',
      args: [new Date().toISOString(), resumoDaSessao(token)],
    }).catch(() => {});
  }
  return { email: String(s.email) };
}

/** O projeto tem o quadro do cliente ligado? */
export async function quadroLigado(db: Client, projetoId: string): Promise<boolean> {
  const r = await db.execute({
    sql: 'SELECT COALESCE(quadro_cliente, 0) AS q FROM projetos WHERE id = ?', args: [projetoId],
  });
  return Number(r.rows[0]?.q ?? 0) === 1;
}

/** O acesso de um e-mail a um projeto, ou nada. */
async function acessoAo(db: Client, email: string, projetoId: string) {
  const r = await db.execute({
    sql: 'SELECT id, nome, ultimo_acesso_em FROM cliente_acessos WHERE projeto_id = ? AND email = ?',
    args: [projetoId, email],
  });
  return r.rows[0] ?? null;
}

/** Marca o último acesso, no máximo uma vez a cada dez minutos. */
async function marcarAcesso(db: Client, acesso: Record<string, unknown>) {
  const antes = acesso.ultimo_acesso_em ? Date.parse(String(acesso.ultimo_acesso_em)) : 0;
  if (Date.now() - antes < 10 * 60_000) return;
  await db.execute({
    sql: 'UPDATE cliente_acessos SET ultimo_acesso_em = ? WHERE id = ?',
    args: [new Date().toISOString(), acesso.id as never],
  }).catch(() => {});
}

/**
 * Quem está no painel de chamados. O painel não fecha para ninguém: o link
 * abre os chamados de todo projeto. Isto só diz se o projeto tem o quadro e,
 * quando tem, se quem pediu entrou com um e-mail da ficha dele. Sessão de
 * outro e-mail, vencida ou de projeto sem quadro vale o mesmo que nenhuma.
 */
export async function quemEstaNoPainel(db: Client, req: VercelRequest, projetoId: string):
  Promise<{ quadro: boolean; sessao: { email: string; nome: string | null } | null }> {
  await garantirHub(db);
  if (!await quadroLigado(db, projetoId)) return { quadro: false, sessao: null };
  const sessao = await sessaoDoPedido(db, req);
  const acesso = sessao ? await acessoAo(db, sessao.email, projetoId) : null;
  if (!sessao || !acesso) return { quadro: true, sessao: null };
  await marcarAcesso(db, acesso);
  return { quadro: true, sessao: { email: sessao.email, nome: acesso.nome != null ? String(acesso.nome) : null } };
}

/** Os projetos ativos, com o quadro ligado, que um e-mail acompanha, pelo
 *  token do painel. */
async function projetosDo(db: Client, email: string) {
  const r = await db.execute({
    sql: `SELECT p.nome, p.chamados_token, c.nome AS cliente_nome
          FROM cliente_acessos a
          JOIN projetos p ON p.id = a.projeto_id
          LEFT JOIN clientes c ON c.id = p.cliente_id
          WHERE a.email = ? AND p.ativo = 1 AND p.chamados_token IS NOT NULL
            AND COALESCE(p.quadro_cliente, 0) = 1
          ORDER BY p.nome`,
    args: [email],
  });
  return r.rows.map(p => ({
    token: String(p.chamados_token),
    nome: String(p.nome),
    cliente: p.cliente_nome != null ? String(p.cliente_nome) : null,
  }));
}

// ── A rota ──────────────────────────────────────────────────────────────────
export async function atenderHub(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const acao = String(req.query.acao ?? '');
  const db = createClient({ url: process.env.TURSO_DATABASE_URL!, authToken: process.env.TURSO_AUTH_TOKEN });
  try {
    await garantirHub(db);
    if (req.method === 'POST' && acao === 'codigo') return await pedirCodigo(req, res, db);
    if (req.method === 'POST' && acao === 'entrar') return await entrar(req, res, db);
    if (req.method === 'POST' && acao === 'sair') return await sair(req, res, db);
    if (req.method === 'GET' && acao === 'projetos') {
      const sessao = await sessaoDoPedido(db, req);
      if (!sessao) return res.status(401).json({ error: 'Entre com o seu e-mail.', login: true });
      return res.status(200).json({ email: sessao.email, projetos: await projetosDo(db, sessao.email) });
    }
    if (req.method === 'GET' && acao === 'quadro') return await quadro(req, res, db);
    return res.status(404).json({ error: 'Não encontrado.' });
  } catch {
    return res.status(500).json({ error: 'Não foi possível atender agora. Tente de novo.' });
  }
}

/** Manda o código, se o e-mail tiver acesso a algum projeto ativo. A resposta
 *  é a mesma nos dois casos (regra 5). */
async function pedirCodigo(req: VercelRequest, res: VercelResponse, db: Client) {
  if (passou(pedidosDeCodigo, ipDe(req), JANELA_MS, TETO_CODIGO_POR_IP)) {
    return res.status(429).json({ error: 'Muitos pedidos seguidos. Tente de novo em alguns minutos.' });
  }
  const email = normalizarEmail((req.body as Record<string, unknown> | undefined)?.email);
  if (!emailValido(email)) return res.status(400).json({ error: 'Confira o e-mail.' });
  const resposta = { ok: true, minutos: CODIGO_MINUTOS };

  const projetos = await projetosDo(db, email);
  if (projetos.length === 0) return res.status(200).json(resposta);

  const desde = new Date(Date.now() - JANELA_CODIGOS_MS).toISOString();
  const recentes = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM cliente_codigos WHERE email = ? AND criado_em > ?',
    args: [email, desde],
  });
  if (Number(recentes.rows[0]?.n ?? 0) >= CODIGOS_POR_JANELA) {
    return res.status(429).json({ error: 'Já mandamos alguns códigos para esse e-mail. Espere uns minutos e peça de novo.' });
  }

  const codigo = sortearCodigo();
  const agora = new Date();
  const expira = new Date(agora.getTime() + CODIGO_MINUTOS * 60_000);
  // O código novo mata os anteriores ainda vivos: dois códigos valendo são
  // duas portas, e só uma foi pedida.
  await db.batch([
    { sql: 'UPDATE cliente_codigos SET usado_em = ? WHERE email = ? AND usado_em IS NULL', args: [agora.toISOString(), email] },
    {
      sql: 'INSERT INTO cliente_codigos (email, hash, criado_em, expira_em) VALUES (?,?,?,?)',
      args: [email, resumo(email, codigo), agora.toISOString(), expira.toISOString()],
    },
  ], 'write');

  const nomes = projetos.map(p => p.nome);
  const corpo = textoEmail(nomes.length === 1
    ? `Use este código para entrar no acompanhamento do projeto ${nomes[0]}.`
    : 'Use este código para entrar no acompanhamento dos seus projetos com a Sheep.')
    + codigoEmail(codigo)
    + notaEmail(`Ele vale ${CODIGO_MINUTOS} minutos e serve uma vez só. Se não foi você quem pediu, `
      + 'é só ignorar este e-mail: sem o código, ninguém entra.');
  const enviado = await notifyEmail(db, email, 'Seu código de acesso', corpo, 'acesso-cliente', {
    previa: `Código de acesso, válido por ${CODIGO_MINUTOS} minutos.`,
    rodape: 'Você recebe este e-mail porque pediu para entrar no acompanhamento de projeto da Sheep.',
  });
  if (!enviado.ok) {
    // O código que não saiu não vale nada, e não pode contar no limite do
    // e-mail: quem pediu não recebeu.
    await db.execute({ sql: 'DELETE FROM cliente_codigos WHERE email = ? AND usado_em IS NULL', args: [email] });
    return res.status(502).json({ error: 'Não conseguimos mandar o código agora. Tente de novo em instantes.' });
  }
  return res.status(200).json(resposta);
}

/** Confere o código e abre a sessão. */
async function entrar(req: VercelRequest, res: VercelResponse, db: Client) {
  if (passou(tentativasDeEntrar, ipDe(req), JANELA_MS, TETO_ENTRAR_POR_IP)) {
    return res.status(429).json({ error: 'Muitas tentativas seguidas. Tente de novo em alguns minutos.' });
  }
  const corpo = (req.body ?? {}) as Record<string, unknown>;
  const email = normalizarEmail(corpo.email);
  const codigo = String(corpo.codigo ?? '').replace(/\D/g, '');
  if (!emailValido(email) || codigo.length !== 6) {
    return res.status(400).json({ error: 'Digite os seis dígitos que chegaram por e-mail.' });
  }
  const r = await db.execute({
    sql: `SELECT id, hash, expira_em, tentativas FROM cliente_codigos
          WHERE email = ? AND usado_em IS NULL ORDER BY id DESC LIMIT 1`,
    args: [email],
  });
  const linha = r.rows[0];
  if (!linha || Date.parse(String(linha.expira_em)) < Date.now()) {
    return res.status(400).json({ error: 'Esse código venceu. Peça outro.', vencido: true });
  }
  if (Number(linha.tentativas) >= CODIGO_TENTATIVAS) {
    return res.status(429).json({ error: 'Tentativas demais neste código. Peça outro.', vencido: true });
  }
  if (!iguais(resumo(email, codigo), String(linha.hash))) {
    await db.execute({ sql: 'UPDATE cliente_codigos SET tentativas = tentativas + 1 WHERE id = ?', args: [linha.id as never] });
    return res.status(400).json({ error: 'Código errado. Confira e digite de novo.' });
  }

  // O acesso pode ter saído da ficha entre o pedido do código e agora.
  const projetos = await projetosDo(db, email);
  const agora = new Date();
  await db.execute({ sql: 'UPDATE cliente_codigos SET usado_em = ? WHERE id = ?', args: [agora.toISOString(), linha.id as never] });
  if (projetos.length === 0) return res.status(403).json({ error: 'Este e-mail não tem mais acesso a nenhum projeto.' });

  const token = randomBytes(32).toString('hex');
  await db.batch([
    {
      sql: 'INSERT INTO cliente_sessoes (hash, email, criado_em, expira_em, visto_em) VALUES (?,?,?,?,?)',
      args: [resumoDaSessao(token), email, agora.toISOString(),
        new Date(agora.getTime() + SESSAO_DIAS * 86_400_000).toISOString(), agora.toISOString()],
    },
    { sql: 'INSERT INTO cliente_entradas (email, criado_em) VALUES (?,?)', args: [email, agora.toISOString()] },
    // A faxina das sessões vencidas vai junto da entrada, que é rara.
    { sql: 'DELETE FROM cliente_sessoes WHERE expira_em < ?', args: [agora.toISOString()] },
  ], 'write');
  return res.status(200).json({ sessao: token, email, projetos });
}

async function sair(req: VercelRequest, res: VercelResponse, db: Client) {
  const token = String(req.headers?.['x-cliente-sessao'] ?? '').trim();
  if (/^[0-9a-f]{64}$/.test(token)) {
    await db.execute({ sql: 'DELETE FROM cliente_sessoes WHERE hash = ?', args: [resumoDaSessao(token)] });
  }
  return res.status(200).json({ ok: true });
}

// ── O quadro ────────────────────────────────────────────────────────────────
/** As prioridades da casa. Valor fora da lista não sai: vira "sem prioridade". */
const PRIORIDADES_DO_QUADRO = ['Urgente', 'Alta', 'Média', 'Baixa'];
interface EtapaDoQuadro {
  nome: string; cor: string; ordem: number; entrada: boolean; conclusao: boolean; fora: boolean;
  /** Etapa pontual, que o quadro do time mantém recolhida: o do cliente também. */
  recolhida: boolean;
}

/** As responsabilidades guardadas em JSON. Formato torto vira lista vazia. */
function idsDe(v: unknown): string[] {
  try {
    const l = JSON.parse(String(v ?? '[]'));
    return Array.isArray(l) ? l.map(String) : [];
  } catch { return []; }
}

async function quadro(req: VercelRequest, res: VercelResponse, db: Client) {
  const token = String(req.query.token ?? '').trim();
  if (!/^[0-9a-f]{32}$/.test(token)) return res.status(404).json({ error: 'Quadro não encontrado.' });
  const sessao = await sessaoDoPedido(db, req);
  if (!sessao) return res.status(401).json({ error: 'Entre com o seu e-mail.', login: true });
  const p = (await db.execute({
    sql: 'SELECT id, nome FROM projetos WHERE chamados_token = ? AND ativo = 1 AND COALESCE(quadro_cliente, 0) = 1',
    args: [token],
  })).rows[0];
  // Projeto que não existe, com o quadro desligado ou de que a pessoa não tem
  // acesso respondem igual: o token de outro cliente não confirma nada.
  const acesso = p ? await acessoAo(db, sessao.email, String(p.id)) : null;
  if (!p || !acesso) return res.status(404).json({ error: 'Quadro não encontrado.' });
  await marcarAcesso(db, acesso);
  const projetoId = String(p.id);

  const [etapasLidas, tarefas] = await Promise.all([
    db.execute(`SELECT nome, cor, ordem, is_entrada, is_conclusao, is_excluded, always_collapsed
                FROM tarefa_status_configs WHERE ativo = 1 ORDER BY ordem, id`),
    db.execute({
      // Só o que o quadro mostra. Descrição, etiquetas e o resto ficam aqui.
      // O card de chamado leva o título do chamado, com a última correção do
      // cliente, e não o da tarefa: é o mesmo nome que ele lê na outra aba. O
      // e-mail de quem abriu o chamado não sai: vira só o "é meu" de quem entrou.
      sql: `SELECT t.titulo, t.status, t.prazo, t.prioridade, t.criado_em, t.responsaveis, t.responsavel_id,
                   t.concluida_em, ch.numero AS chamado, LOWER(COALESCE(ch.email, '')) AS chamado_email,
                   COALESCE((SELECT aj.titulo FROM chamado_cliente_ajustes aj
                              WHERE aj.chamado_id = ch.id AND aj.titulo IS NOT NULL AND aj.titulo <> ''
                              ORDER BY aj.seq DESC LIMIT 1), ch.titulo) AS chamado_titulo
            FROM projeto_tarefas t
            LEFT JOIN chamados_cliente ch ON ch.id = (SELECT c2.id FROM chamados_cliente c2
                                                     WHERE c2.tarefa_id = t.id AND c2.projeto_id = ? LIMIT 1)
            WHERE (t.projeto_id = ? OR EXISTS (SELECT 1 FROM json_each(COALESCE(t.projetos, '[]')) jp
                                              WHERE jp.value = ?))
              AND COALESCE(t.oculta_cliente, 0) = 0
            ORDER BY t.ordem, t.id
            LIMIT ?`,
      args: [projetoId, projetoId, projetoId, MAX_CARDS],
    }),
  ]);
  const etapas: EtapaDoQuadro[] = etapasLidas.rows.map(e => ({
    nome: String(e.nome), cor: String(e.cor ?? '#6E6F69'), ordem: Number(e.ordem ?? 0),
    entrada: Number(e.is_entrada) === 1, conclusao: Number(e.is_conclusao) === 1, fora: Number(e.is_excluded) === 1,
    recolhida: Number(e.always_collapsed) === 1,
  }));
  // A etapa de encerrar sem fazer (a Cancelada) fica fora do quadro do
  // cliente: é a que sai da conta e vem depois da conclusão.
  const conclusao = etapas.find(e => e.conclusao);
  const cancelada = (e: EtapaDoQuadro) => !!conclusao && e.fora && e.ordem > conclusao.ordem;
  const visiveis = etapas.filter(e => !cancelada(e));
  const porNome = new Map(visiveis.map(e => [e.nome, e]));
  const limiteConcluido = Date.now() - CONCLUIDO_VISIVEL_DIAS * 86_400_000;

  const linhas = tarefas.rows.filter(t => {
    const etapa = porNome.get(String(t.status));
    if (!etapa) return false;
    if (etapa.conclusao && t.concluida_em && Date.parse(String(t.concluida_em)) < limiteConcluido) return false;
    return true;
  });

  // Uma consulta só para os responsáveis de todos os cards. O id fica aqui.
  const donos = (t: Record<string, unknown>) => {
    const lista = idsDe(t.responsaveis);
    return lista.length ? lista : (t.responsavel_id != null ? [String(t.responsavel_id)] : []);
  };
  const ids = [...new Set(linhas.flatMap(donos))];
  const pessoas = new Map<string, { nome: string; foto_url: string | null }>();
  if (ids.length) {
    const r = await db.execute({
      sql: `SELECT id, nome, foto_url FROM usuarios WHERE ativo = 1 AND id IN (${ids.map(() => '?').join(',')})`,
      args: ids,
    });
    for (const u of r.rows) pessoas.set(String(u.id), { nome: String(u.nome), foto_url: u.foto_url != null ? String(u.foto_url) : null });
  }

  return res.status(200).json({
    projeto: { nome: String(p.nome) },
    etapas: visiveis.map(e => ({ nome: e.nome, cor: e.cor, concluida: e.conclusao, recolhida: e.recolhida })),
    cards: linhas.map(t => ({
      titulo: String((t.chamado != null ? t.chamado_titulo : t.titulo) ?? t.titulo ?? ''),
      etapa: String(t.status),
      prazo: /^\d{4}-\d{2}-\d{2}/.test(String(t.prazo ?? '')) ? String(t.prazo).slice(0, 10) : null,
      prioridade: PRIORIDADES_DO_QUADRO.includes(String(t.prioridade)) ? String(t.prioridade) : null,
      // Só o dia: é para ordenar o que é mais recente, e a hora não ajuda nisso.
      criado: /^\d{4}-\d{2}-\d{2}/.test(String(t.criado_em ?? '')) ? String(t.criado_em).slice(0, 10) : null,
      responsaveis: donos(t).map(id => pessoas.get(id)).filter((x): x is { nome: string; foto_url: string | null } => !!x),
      chamado: t.chamado != null ? Number(t.chamado) : null,
      // O chamado que quem entrou abriu: o "Meus chamados" da barra.
      meu: t.chamado != null && String(t.chamado_email) === sessao.email,
    })),
  });
}
