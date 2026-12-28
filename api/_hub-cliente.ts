// ─────────────────────────────────────────────────────────────────────────────
//  O quadro do cliente: o acesso por e-mail, a sessão dele e o quadro em que
//  ele trabalha junto com o time.
//
//  O painel de chamados de todo projeto é aberto: o link é a credencial, como
//  sempre foi. O quadro e a visão executiva são opcionais, ligados projeto a
//  projeto na ficha (`projetos.quadro_cliente` e `projetos.visao_executiva`,
//  desligados por padrão). Ligados, eles aparecem como abas ao lado dos
//  chamados, e só essas abas pedem entrada, pela mesma porta e com a mesma
//  lista de e-mails: o link sozinho continua abrindo os chamados, e nunca o
//  quadro nem a visão executiva.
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
//     guardado na sessão: tirou o e-mail da ficha, ou desligou o quadro e a
//     visão executiva, a porta fecha no pedido seguinte, sem esperar a sessão
//     vencer. E e-mail de projeto sem nenhuma das duas não recebe código: não
//     há o que abrir.
//  3. Quem entrou vê o projeto inteiro, como alguém do time: a tarefa com a
//     descrição, a conversa, os anexos e o histórico. O que fica de fora é o
//     que não é do projeto dele, a tarefa que o time escondeu do quadro e o
//     e-mail de quem é da casa. As trancas de mexer estão na seção do quadro,
//     lá embaixo.
//  4. O projeto é chamado pelo token do painel de chamados. Os ids de tarefa,
//     de comentário e de pessoa saem, porque a ficha trabalha com eles, e cada
//     um é conferido contra o projeto no pedido que o usa.
//  5. Pedir código com e-mail sem acesso para na hora, e diz por quê: quem
//     digitou o e-mail errado ou não foi cadastrado não fica esperando um
//     código que não vai chegar. Vindo do link de um projeto, vale o acesso
//     àquele projeto; na entrada geral, a algum. O que segura quem quisesse
//     testar e-mails em série é o teto de pedidos por IP.
//  6. O código vale dez minutos, uma vez só, com cinco tentativas. Pedir outro
//     mata o anterior.
// ─────────────────────────────────────────────────────────────────────────────
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type Client } from '@libsql/client';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { codigoEmail, notaEmail, notifyEmail, textoEmail } from './_email.js';
import type { UsuarioAdmin } from './_admin-handler.js';
import { regraDoRetorno, type Retorno } from '../src/lib/retornos.js';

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
  // Como a visão executiva separa as entregas em abas, em JSON
  // (`{"agrupar":"marcador","rotulo":"Empresa"}`). Vazio é não separar, que é
  // o que vale para quase todo projeto. Ver `_visao-executiva.ts`.
  `ALTER TABLE projetos ADD COLUMN visao_executiva TEXT`,
  // Os pontos focais da entrega, que a visão executiva mostra.
  `ALTER TABLE projeto_entregas ADD COLUMN pontos_focais TEXT`,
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
/** Quanto tempo a entrada vale, contado do dia em que a pessoa entrou. */
const SESSAO_DIAS = 60;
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

/** O projeto tem alguma aba que pede entrada: o quadro ou a visão executiva.
 *  A visão gravada sem `ativa` vale ligada (é o formato em que ela nasceu). */
const PEDE_ENTRADA = `(COALESCE(p.quadro_cliente, 0) = 1 OR (p.visao_executiva IS NOT NULL
  AND json_valid(p.visao_executiva) AND COALESCE(json_extract(p.visao_executiva, '$.ativa'), 1) = 1))`;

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
  const r = await db.execute({
    sql: `SELECT COALESCE(p.quadro_cliente, 0) AS quadro, ${PEDE_ENTRADA} AS entrada FROM projetos p WHERE p.id = ?`,
    args: [projetoId],
  });
  const quadro = Number(r.rows[0]?.quadro ?? 0) === 1;
  if (Number(r.rows[0]?.entrada ?? 0) !== 1) return { quadro, sessao: null };
  const sessao = await sessaoDoPedido(db, req);
  const acesso = sessao ? await acessoAo(db, sessao.email, projetoId) : null;
  if (!sessao || !acesso) return { quadro, sessao: null };
  await marcarAcesso(db, acesso);
  return { quadro, sessao: { email: sessao.email, nome: acesso.nome != null ? String(acesso.nome) : null } };
}

/** Os projetos ativos, com o quadro ou a visão executiva ligados, que um
 *  e-mail acompanha, pelo token do painel. */
async function projetosDo(db: Client, email: string) {
  const r = await db.execute({
    sql: `SELECT p.nome, p.chamados_token, c.nome AS cliente_nome
          FROM cliente_acessos a
          JOIN projetos p ON p.id = a.projeto_id
          LEFT JOIN clientes c ON c.id = p.cliente_id
          WHERE a.email = ? AND p.ativo = 1 AND p.chamados_token IS NOT NULL
            AND ${PEDE_ENTRADA}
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
    if (req.method === 'GET' && acao === 'tarefas') return await tarefasDoQuadro(req, res, db);
    if ((req.method === 'GET' || req.method === 'POST') && acao === 'api') return await portaDoQuadro(req, res, db);
    return res.status(404).json({ error: 'Não encontrado.' });
  } catch {
    return res.status(500).json({ error: 'Não foi possível atender agora. Tente de novo.' });
  }
}

/** Manda o código, se o e-mail tiver acesso (regra 5). Com o token do painel,
 *  o acesso tem de ser àquele projeto. */
async function pedirCodigo(req: VercelRequest, res: VercelResponse, db: Client) {
  if (passou(pedidosDeCodigo, ipDe(req), JANELA_MS, TETO_CODIGO_POR_IP)) {
    return res.status(429).json({ error: 'Muitos pedidos seguidos. Tente de novo em alguns minutos.' });
  }
  const email = normalizarEmail((req.body as Record<string, unknown> | undefined)?.email);
  if (!emailValido(email)) return res.status(400).json({ error: 'Confira o e-mail.' });
  const resposta = { ok: true, minutos: CODIGO_MINUTOS };

  const projetos = await projetosDo(db, email);
  const token = String((req.body as Record<string, unknown> | undefined)?.token ?? '').trim();
  const temAcesso = token ? projetos.some(p => p.token === token) : projetos.length > 0;
  if (!temAcesso) {
    return res.status(403).json({
      error: token
        ? 'Este e-mail não tem acesso ao acompanhamento deste projeto. Peça à Sheep para incluí-lo.'
        : 'Este e-mail não tem acesso a nenhum projeto. Peça à Sheep para incluí-lo.',
      semAcesso: true,
    });
  }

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
//  O cliente com o quadro ligado abre a tarefa inteira, como alguém do time,
//  e conversa em qualquer uma. Mexer - campos, etapa, passo a passo, excluir -
//  ele mexe só na tarefa que ele mesmo criou; na do time, só comenta.
//  Quem faz o trabalho é o mesmo despacho do portal (`handleAdminData`), com um
//  usuário montado aqui para o cliente (`atorDoCliente`) - assim as regras de
//  gravar, o diário e os avisos ao time são os mesmos, e o que ele faz fica no
//  histórico da tarefa com o e-mail dele.
//
//  As trancas, que não afrouxam:
//
//  1. Só passam as ações de tarefa listadas abaixo (`LEITURAS` e `ESCRITAS`).
//     Ação fora da lista é recusada, por mais que o despacho a conheça.
//  2. O usuário do cliente alcança um projeto só, o do token, e dentro dele só
//     as tarefas que o time não escondeu (`guardaDoCliente`, no despacho). É a
//     segunda tranca, para um esquecimento aqui não abrir outro cliente.
//  3. O que o corpo traz é conferido antes de seguir: o projeto é sempre o do
//     quadro, quem cuida sai da equipe do projeto, a etiqueta e a etapa saem do
//     que está ativo. A tarefa que também é de outro projeto só o time edita.
//  4. Editar e excluir, só a tarefa que ele mesmo criou
//     (`guardaDeEdicaoDoCliente`, no despacho). Comentar vale em todas, e o
//     comentário de outra pessoa ele não edita nem apaga.
//  5. O acesso é conferido a cada pedido: tirou o e-mail da ficha ou desligou o
//     quadro, a porta fecha no pedido seguinte.

/** O cliente no portal de dentro. O id leva o e-mail, para o comentário e o
 *  passo dele se reconhecerem como dele; o e-mail da pessoa fica vazio de
 *  propósito, porque é por ele que o portal decide quem é admin, e um e-mail da
 *  casa cadastrado como cliente não pode virar admin por esta porta. */
export function atorDoCliente(email: string, projetoId: string): UsuarioAdmin {
  return { id: `cliente:${email}`, email: '', nome: email, foto_url: null, papel: 'membro', cliente: { projetoId } };
}

/** O que o cliente lê, e o que escreve. O resto do despacho não é dele. */
const LEITURAS = new Set(['tarefa_atividade', 'tarefa_subtarefas', 'tarefa_comentario_anexo_base64', 'tarefa_motivos_bloqueio',
  'tarefa_motivo_anexo_base64']);
const ESCRITAS = new Set([
  'salvar_tarefa', 'excluir_tarefa',
  'add_tarefa_subtarefa', 'atualizar_tarefa_subtarefa', 'excluir_tarefa_subtarefa', 'reordenar_tarefa_subtarefas',
  'add_tarefa_comentario', 'editar_tarefa_comentario', 'excluir_tarefa_comentario', 'joinha_tarefa_comentario',
  'subir_anexo_comentario',
  'publicar_motivo_bloqueio', 'editar_motivo_bloqueio', 'excluir_motivo_bloqueio',
]);
/** Gravações por e-mail numa janela de dez minutos: folga para quem trabalha
 *  de verdade (cada pausa na digitação é uma), teto para um laço. */
const TETO_ESCRITAS_POR_EMAIL = 400;
const escritasDoCliente = new Map<string, number[]>();

interface ClienteNoQuadro { projetoId: string; projetoNome: string; email: string; ator: UsuarioAdmin }

/** Quem pediu, se ele pode estar no quadro deste token. Responde a recusa por
 *  conta própria e devolve nulo, para quem chamou só sair. */
async function clienteNoQuadro(req: VercelRequest, res: VercelResponse, db: Client): Promise<ClienteNoQuadro | null> {
  const token = String(req.query.token ?? '').trim();
  if (!/^[0-9a-f]{32}$/.test(token)) { res.status(404).json({ error: 'Quadro não encontrado.', semQuadro: true }); return null; }
  const sessao = await sessaoDoPedido(db, req);
  if (!sessao) { res.status(401).json({ error: 'Entre com o seu e-mail.', login: true }); return null; }
  const p = (await db.execute({
    sql: 'SELECT id, nome FROM projetos WHERE chamados_token = ? AND ativo = 1 AND COALESCE(quadro_cliente, 0) = 1',
    args: [token],
  })).rows[0];
  // Projeto que não existe, com o quadro desligado ou de que a pessoa não tem
  // acesso respondem igual: o token de outro cliente não confirma nada.
  const acesso = p ? await acessoAo(db, sessao.email, String(p.id)) : null;
  if (!p || !acesso) { res.status(404).json({ error: 'Quadro não encontrado.', semQuadro: true }); return null; }
  await marcarAcesso(db, acesso);
  return {
    projetoId: String(p.id), projetoNome: String(p.nome), email: sessao.email,
    ator: atorDoCliente(sessao.email, String(p.id)),
  };
}

/** A tarefa é deste projeto? Na lista dele, como o quadro de dentro lê. */
const DO_PROJETO = `(t.projeto_id = ? OR EXISTS (SELECT 1 FROM json_each(COALESCE(t.projetos, '[]')) jp WHERE jp.value = ?))`;

/** Quem pode cuidar de tarefa do projeto: a equipe dele, quem já cuida de
 *  alguma tarefa dele e os e-mails do cliente que entram no board. É a lista
 *  que o cliente vê e a régua do que ele grava.
 *
 *  O cliente entra com o id do usuário dele no despacho (`cliente:<email>`), o
 *  mesmo dos comentários e do histórico, e o nome dele é o e-mail. Vêm depois
 *  do time. */
async function pessoasDoQuadro(db: Client, projetoId: string) {
  const clientes = await db.execute({
    sql: 'SELECT email FROM cliente_acessos WHERE projeto_id = ? ORDER BY email', args: [projetoId],
  });
  const r = await db.execute({
    sql: `SELECT u.id, u.nome, u.foto_url FROM usuarios u
          WHERE u.ativo = 1 AND (
            u.id IN (SELECT usuario_id FROM projeto_equipe WHERE projeto_id = ?)
            OR u.id IN (SELECT je.value FROM projeto_tarefas t, json_each(COALESCE(t.responsaveis, '[]')) je
                        WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0))
          ORDER BY u.nome`,
    args: [projetoId, projetoId, projetoId],
  });
  // O e-mail de quem é do time não sai: o cliente fala com ele pela tarefa.
  return [
    ...r.rows.map(u => ({ id: String(u.id), nome: String(u.nome), email: '', foto_url: u.foto_url != null ? String(u.foto_url) : null })),
    ...clientes.rows.map(c => ({ id: `cliente:${String(c.email)}`, nome: String(c.email), email: '', foto_url: null as string | null })),
  ];
}

interface EtapaLida {
  id: number; nome: string; cor: string; descricao: string | null; ordem: number;
  is_entrada: number; is_conclusao: number; is_excluded: number; always_collapsed: number;
}

/** As etapas que o quadro do cliente mostra. A de encerrar sem fazer (a
 *  Cancelada: fora da conta e depois da conclusão) fica de fora. */
async function etapasDoQuadro(db: Client): Promise<EtapaLida[]> {
  const r = await db.execute(`SELECT id, nome, cor, descricao, ordem, is_entrada, is_conclusao, is_excluded, always_collapsed
                              FROM tarefa_status_configs WHERE ativo = 1 ORDER BY ordem, id`);
  const etapas = r.rows.map(e => ({
    id: Number(e.id), nome: String(e.nome), cor: String(e.cor ?? '#6E6F69'),
    descricao: e.descricao != null ? String(e.descricao) : null, ordem: Number(e.ordem ?? 0),
    is_entrada: Number(e.is_entrada ?? 0), is_conclusao: Number(e.is_conclusao ?? 0),
    is_excluded: Number(e.is_excluded ?? 0), always_collapsed: Number(e.always_collapsed ?? 0),
  }));
  const conclusao = etapas.find(e => e.is_conclusao === 1);
  return etapas.filter(e => !(conclusao && e.is_excluded === 1 && e.ordem > conclusao.ordem));
}

/** As etiquetas ativas, no formato que a ficha lê. A regra por papel é da
 *  equipe, e não vale para quem é de fora. */
async function etiquetasDoQuadro(db: Client) {
  const r = await db.execute(`SELECT id, nome, cor, descricao, ordem, bloqueia, exige_comentario
                              FROM tarefa_etiquetas WHERE ativo = 1 ORDER BY ordem, id`);
  return r.rows.map(e => ({
    id: Number(e.id), nome: String(e.nome), cor: String(e.cor ?? '#6E6F69'),
    descricao: e.descricao != null ? String(e.descricao) : null, ordem: Number(e.ordem ?? 0),
    bloqueia: Number(e.bloqueia ?? 0), exige_comentario: Number(e.exige_comentario ?? 0), papeis: [] as string[],
  }));
}

/** Uma lista guardada em JSON. Formato torto vira lista vazia. */
function listaJson(v: unknown): string[] {
  try {
    const l = JSON.parse(String(v ?? '[]'));
    return Array.isArray(l) ? l.map(String) : [];
  } catch { return []; }
}

/** O quadro inteiro do projeto, no formato da tela de Tarefas de dentro. */
async function tarefasDoQuadro(req: VercelRequest, res: VercelResponse, db: Client) {
  const c = await clienteNoQuadro(req, res, db);
  if (!c) return;
  const [etapas, etiquetas, pessoas, entregas, tarefas, trocas] = await Promise.all([
    etapasDoQuadro(db),
    etiquetasDoQuadro(db),
    pessoasDoQuadro(db, c.projetoId),
    db.execute({
      sql: 'SELECT id, titulo FROM projeto_entregas WHERE projeto_id = ? ORDER BY ordem, id',
      args: [c.projetoId],
    }),
    db.execute({
      sql: `SELECT t.id, t.projeto_id, t.projetos, t.entrega_id, t.entregas, t.titulo, t.descricao, t.status,
                   t.prioridade, t.complexidade, t.responsaveis, t.responsavel_id, t.prazo, t.etiquetas, t.ordem,
                   t.concluida_em, t.criado_em, t.criado_por_id,
                   ch.numero AS chamado, LOWER(COALESCE(ch.email, '')) AS chamado_email,
                   (SELECT COUNT(*) FROM tarefa_comentarios cm WHERE cm.tarefa_id = t.id) AS comentarios,
                   (SELECT COUNT(*) FROM tarefa_comentario_anexos a
                      JOIN tarefa_comentarios cm ON cm.id = a.comentario_id WHERE cm.tarefa_id = t.id) AS anexos
            FROM projeto_tarefas t
            LEFT JOIN chamados_cliente ch ON ch.id = (SELECT c2.id FROM chamados_cliente c2
                                                     WHERE c2.tarefa_id = t.id AND c2.projeto_id = ? LIMIT 1)
            WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0
            ORDER BY t.ordem, t.id
            LIMIT ?`,
      args: [c.projetoId, c.projetoId, c.projetoId, MAX_CARDS],
    }),
    // As trocas de etapa, de onde sai o selo "Retornou", como no quadro de
    // dentro (ver src/lib/retornos.ts).
    db.execute({
      sql: `SELECT e.tarefa_id, e.de, e.para, e.usuario_nome, e.criado_em FROM tarefa_eventos e
            WHERE e.campo = 'status' AND e.tarefa_id IN (
              SELECT t.id FROM projeto_tarefas t WHERE ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0)
            ORDER BY e.id`,
      args: [c.projetoId, c.projetoId],
    }),
  ]);

  const porNome = new Map(etapas.map(e => [e.nome, e]));
  const limiteConcluido = Date.now() - CONCLUIDO_VISIVEL_DIAS * 86_400_000;
  const quem = new Map(pessoas.map(p => [p.id, p]));
  const entregasDoProjeto = new Set(entregas.rows.map(e => Number(e.id)));
  const ator = c.ator.id;
  // Quantas vezes cada tarefa voltou depois de entregue, e a volta mais recente.
  const regra = regraDoRetorno(etapas);
  const voltas = new Map<number, { retornos: number; ultimo: Retorno }>();
  for (const e of trocas.rows) {
    const de = String(e.de ?? '');
    const para = String(e.para ?? '');
    if (!regra.ehRetorno(de, para)) continue;
    const id = Number(e.tarefa_id);
    voltas.set(id, {
      retornos: (voltas.get(id)?.retornos ?? 0) + 1,
      ultimo: { de, para, quando: String(e.criado_em), quem: e.usuario_nome != null ? String(e.usuario_nome) : null },
    });
  }

  const linhas = tarefas.rows.filter(t => {
    const etapa = porNome.get(String(t.status));
    if (!etapa) return false;
    if (etapa.is_conclusao === 1 && t.concluida_em && Date.parse(String(t.concluida_em)) < limiteConcluido) return false;
    return true;
  });

  return res.status(200).json({
    voce: { id: ator, email: c.email },
    projeto: {
      id: c.projetoId, nome: c.projetoNome,
      entregas: entregas.rows.map(e => ({ id: Number(e.id), titulo: String(e.titulo) })),
    },
    etapas, etiquetas, pessoas,
    tarefas: linhas.map(t => {
      const donos = listaJson(t.responsaveis);
      const lista = donos.length ? donos : (t.responsavel_id != null ? [String(t.responsavel_id)] : []);
      const dono = quem.get(lista[0] ?? '');
      const projetos = [String(t.projeto_id), ...listaJson(t.projetos)].filter((v, i, l) => v && l.indexOf(v) === i);
      // Só as entregas deste projeto: o id de um marco de outro cliente não sai.
      const suasEntregas = [t.entrega_id, ...listaJson(t.entregas)].map(Number)
        .filter((v, i, l) => v > 0 && l.indexOf(v) === i && entregasDoProjeto.has(v));
      return {
        id: Number(t.id),
        projeto_id: c.projetoId,
        projetos: [c.projetoId],
        entrega_id: suasEntregas[0] ?? null,
        entregas: suasEntregas,
        titulo: String(t.titulo ?? ''),
        descricao: t.descricao != null ? String(t.descricao) : null,
        status: String(t.status),
        prioridade: String(t.prioridade ?? 'Média'),
        complexidade: t.complexidade != null ? String(t.complexidade) : null,
        responsaveis: lista,
        responsavel_id: lista[0] ?? null,
        responsavel_nome: dono?.nome ?? null,
        responsavel_email: null,
        responsavel_foto: dono?.foto_url ?? null,
        prazo: /^\d{4}-\d{2}-\d{2}/.test(String(t.prazo ?? '')) ? String(t.prazo).slice(0, 10) : null,
        etiquetas: listaJson(t.etiquetas),
        ordem: Number(t.ordem ?? 0),
        concluida_em: t.concluida_em != null ? String(t.concluida_em) : null,
        criado_em: String(t.criado_em ?? ''),
        comentarios: Number(t.comentarios ?? 0),
        anexos: Number(t.anexos ?? 0),
        chamado: t.chamado != null ? Number(t.chamado) : null,
        // O "Minhas tarefas" da barra: o chamado que quem entrou abriu, a
        // tarefa que ele criou aqui e a de que ele cuida.
        meu: (t.chamado != null && String(t.chamado_email) === c.email) || String(t.criado_por_id ?? '') === ator
          || lista.includes(ator),
        // A tarefa que ele criou ele também pode excluir.
        minha: String(t.criado_por_id ?? '') === ator,
        // Também é de outro projeto: o cliente lê e conversa, e só o time edita.
        compartilhada: projetos.length > 1 || String(t.projeto_id) !== c.projetoId,
        ...(voltas.has(Number(t.id))
          ? { retornos: voltas.get(Number(t.id))!.retornos, ultimo_retorno: voltas.get(Number(t.id))!.ultimo }
          : {}),
      };
    }),
  });
}

/** A porta: confere a ação e o corpo, e entrega ao despacho do portal. */
async function portaDoQuadro(req: VercelRequest, res: VercelResponse, db: Client) {
  const c = await clienteNoQuadro(req, res, db);
  if (!c) return;
  // Importado aqui, e não no alto: o despacho importa este arquivo, e o ciclo
  // no carregamento deixaria um dos dois pela metade.
  const { handleAdminData } = await import('./_admin-handler.js');

  if (req.method === 'GET') {
    const acao = String(req.query.action ?? '');
    if (!LEITURAS.has(acao)) return res.status(403).json({ error: 'Esta ação não está disponível no quadro.' });
    const q = new URLSearchParams({ action: acao, id: String(req.query.id ?? '') });
    const r = await handleAdminData('GET', q, null, db, c.ator);
    return res.status(r.status).json(r.body);
  }

  const corpo = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const acao = String(corpo.action ?? '');
  // A visita à tarefa é do time: a lista de "quem viu" é de gente da casa.
  if (acao === 'registrar_visualizacao_tarefa') return res.status(200).json({ ok: true });
  if (!ESCRITAS.has(acao)) return res.status(403).json({ error: 'Esta ação não está disponível no quadro.' });
  if (passou(escritasDoCliente, c.email, JANELA_MS, TETO_ESCRITAS_POR_EMAIL)) {
    return res.status(429).json({ error: 'Muitas alterações seguidas. Espere uns minutos e tente de novo.' });
  }
  const conferido = await conferirCorpo(db, c, acao, corpo);
  if ('erro' in conferido) return res.status(conferido.status).json({ error: conferido.erro });
  const r = await handleAdminData('POST', new URLSearchParams(), conferido.corpo, db, c.ator);
  return res.status(r.status).json(r.body);
}

type Conferido = { corpo: Record<string, unknown> } | { erro: string; status: number };

/** O corpo como o despacho vai recebê-lo: com o que o cliente não decide
 *  trocado pelo que vale, e recusado quando pede o que não pode. */
async function conferirCorpo(db: Client, c: ClienteNoQuadro, acao: string, corpo: Record<string, unknown>): Promise<Conferido> {
  if (acao === 'add_tarefa_comentario' || acao === 'editar_tarefa_comentario') {
    // Marcar, só quem é do projeto: o despacho aceita qualquer pessoa ativa.
    if (!Array.isArray(corpo.mencoes) || corpo.mencoes.length === 0) return { corpo };
    const daqui = new Set((await pessoasDoQuadro(db, c.projetoId)).map(p => p.id));
    return { corpo: { ...corpo, mencoes: corpo.mencoes.map(String).filter(id => daqui.has(id)) } };
  }
  if (acao !== 'salvar_tarefa') return { corpo };

  const id = corpo.id != null && corpo.id !== '' ? Number(corpo.id) : null;
  if (id != null && !(Number.isFinite(id) && id > 0)) return { erro: 'Tarefa não encontrada.', status: 404 };
  let antes: Record<string, unknown> | null = null;
  if (id != null) {
    antes = (await db.execute({
      sql: `SELECT t.projeto_id, t.projetos, t.responsaveis, t.responsavel_id, t.etiquetas
            FROM projeto_tarefas t WHERE t.id = ? AND ${DO_PROJETO} AND COALESCE(t.oculta_cliente, 0) = 0`,
      args: [id, c.projetoId, c.projetoId],
    })).rows[0] ?? null;
    if (!antes) return { erro: 'Tarefa não encontrada.', status: 404 };
    const projetos = new Set([String(antes.projeto_id), ...listaJson(antes.projetos)]);
    if (projetos.size > 1 || String(antes.projeto_id) !== c.projetoId) {
      return { erro: 'Esta tarefa também é de outro projeto, e só o time a edita.', status: 403 };
    }
  }

  const [pessoas, etapas, etiquetas] = await Promise.all([
    pessoasDoQuadro(db, c.projetoId), etapasDoQuadro(db), etiquetasDoQuadro(db),
  ]);
  // Quem cuida: alguém do projeto, ou quem já cuidava desta tarefa.
  const donosAntes = antes ? (listaJson(antes.responsaveis).length ? listaJson(antes.responsaveis)
    : antes.responsavel_id != null ? [String(antes.responsavel_id)] : []) : [];
  const podemCuidar = new Set([...pessoas.map(p => p.id), ...donosAntes]);
  const responsaveis = Array.isArray(corpo.responsaveis) ? corpo.responsaveis.map(String) : donosAntes;
  if (responsaveis.some(r => !podemCuidar.has(r))) {
    return { erro: 'Escolha para cuidar da tarefa alguém da equipe do projeto.', status: 400 };
  }
  // A etiqueta: uma das ativas, ou uma que a tarefa já carregava.
  const etiquetasValidas = new Set([...etiquetas.map(e => e.nome), ...(antes ? listaJson(antes.etiquetas) : [])]);
  const pedidas = Array.isArray(corpo.etiquetas) ? corpo.etiquetas.map(String) : (antes ? listaJson(antes.etiquetas) : []);
  if (pedidas.some(e => !etiquetasValidas.has(e))) return { erro: 'Essa etiqueta não existe mais.', status: 400 };
  // A etapa: uma das que o quadro mostra.
  if (corpo.status != null && !etapas.some(e => e.nome === String(corpo.status))) {
    return { erro: 'Essa etapa não existe no quadro.', status: 400 };
  }

  const ajustado: Record<string, unknown> = {
    ...corpo,
    // O projeto é sempre o do quadro, e só ele.
    projeto_id: c.projetoId,
    projetos: [c.projetoId],
    responsaveis,
    responsavel_id: responsaveis[0] ?? null,
    etiquetas: pedidas,
  };
  // A data de conclusão quem carimba é o servidor; corrigi-la é do time.
  delete ajustado.concluida_em;
  return { corpo: ajustado };
}
