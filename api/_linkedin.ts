// ─────────────────────────────────────────────────────────────────────────────
//  Os leads do LinkedIn no funil.
//
//  Quem preenche um formulário do LinkedIn (de anúncio, de evento ou da página
//  da empresa) vira oportunidade na etapa de entrada, com a origem "LinkedIn".
//  É a Lead Sync API deles, a única que entrega lead: mensagem, comentário e
//  pedido de conexão não passam por ela, e aqui não chegam.
//
//  Dois caminhos trazem o mesmo lead, de propósito:
//
//   - o aviso: o LinkedIn chama `/api/linkedin/aviso` na hora em que alguém
//     responde. O corpo dele não é prova de nada, e por isso só diz QUAL lead
//     olhar: o conteúdo é sempre buscado lá, com o nosso acesso;
//   - a varredura: de carona no uso do portal, de hora em hora, para o que o
//     aviso perdeu.
//
//  Quem impede a repetição é a chave de `linkedin_leads`, gravada na mesma
//  transação da oportunidade. Excluir a oportunidade não apaga a chave: o lead
//  descartado não volta na varredura seguinte.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import {
  getIntegrationCredential, removeIntegrationCredential, saveIntegrationCredential, updateIntegrationMeta,
} from './_credentials.js';
import { botaoEmail, enderecoDoPortal, fichaEmail, notifyEmail, textoEmail } from './_email.js';
import { mascaraTelefone, telefoneValido } from '../src/lib/mascaras.js';

/** O aplicativo: o segredo é o valor, e o resto (client id, contas) o `meta`. */
export const LINKEDIN_KEY = 'linkedin_app';
/** O acesso que a pessoa autorizou, separado porque troca sozinho. */
const TOKEN_KEY = 'linkedin_token';

const API = 'https://api.linkedin.com/rest';
/** A versão da API, por mês. Cada uma vale pelo menos um ano: esta precisa ser
 *  trocada até 11/2027. */
const VERSAO = '202611';
const ESCOPOS = 'r_marketing_leadgen_automation r_ads r_organization_admin';

const ESTADO_VALE_MS = 10 * 60_000;
/** Faltando isto, o acesso é renovado (ou a tela pede para conectar de novo). */
export const RENOVAR_ANTES_MS = 7 * 86_400_000;
const VARRER_A_CADA_MS = 60 * 60_000;
/** Varredura mais velha que isto é de uma instância que morreu no meio. */
const RESERVA_PRESA_MS = 5 * 60_000;
const TEMPO_DA_CHAMADA_MS = 8_000;
const POR_PAGINA = 100;
const PAGINAS_MAX = 30;
/** Lead mais velho que isto entra no funil calado: é histórico, e não novidade. */
const LEAD_RECENTE_MS = 2 * 86_400_000;

export const DDL_LINKEDIN = [
  `CREATE TABLE IF NOT EXISTS linkedin_leads (
    resposta_id     TEXT PRIMARY KEY,
    oportunidade_id TEXT NOT NULL,
    conta           TEXT NOT NULL,
    tipo            TEXT NOT NULL,
    formulario      TEXT,
    teste           INTEGER NOT NULL DEFAULT 0,
    enviado_em      TEXT NOT NULL,
    criado_em       TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_linkedin_leads_enviado ON linkedin_leads (enviado_em)`,
  // Uma linha só: quando foi a última varredura, e o que deu errado nela.
  `CREATE TABLE IF NOT EXISTS linkedin_varredura (
    id           INTEGER PRIMARY KEY CHECK (id = 1),
    ultima_em    TEXT,
    ultimo_erro  TEXT,
    reservado_em TEXT
  )`,
];

// ── O que fica guardado ─────────────────────────────────────────────────────

export interface ContaDoLinkedin {
  urn: string;
  nome: string;
  tipo: 'anuncios' | 'pagina';
}
/** A conta escolhida. `desde` é dela, e não da integração: a que entra depois
 *  não pode trazer os leads do tempo em que ninguém a acompanhava. */
interface ContaEscolhida extends ContaDoLinkedin { desde: string }

interface MetaDoApp {
  client_id: string;
  /** Vai no endereço do aviso: quem não a tem não faz o portal consultar nada. */
  chave_aviso: string;
  contas: ContaEscolhida[];
  /** Os avisos cadastrados no LinkedIn, para tirá-los depois. */
  avisos: string[];
  avisos_ok: boolean;
  estado?: string | null;
  estado_ate?: string | null;
  /** O motivo da última autorização que não deu certo, para a tela explicar. */
  erro_conexao?: string | null;
}
interface Acesso { access_token: string; refresh_token?: string | null }
interface App { segredo: string; meta: MetaDoApp; em: string }

async function lerApp(db: Client): Promise<App | null> {
  const c = await getIntegrationCredential(db, LINKEDIN_KEY);
  if (!c?.value || !c.meta?.client_id) return null;
  const m = c.meta;
  return {
    segredo: c.value,
    em: c.updatedAt,
    meta: {
      client_id: String(m.client_id),
      chave_aviso: String(m.chave_aviso ?? ''),
      contas: Array.isArray(m.contas) ? m.contas : [],
      avisos: Array.isArray(m.avisos) ? m.avisos : [],
      avisos_ok: !!m.avisos_ok,
      estado: m.estado ?? null,
      estado_ate: m.estado_ate ?? null,
      erro_conexao: m.erro_conexao ?? null,
    },
  };
}
const gravarMeta = (db: Client, app: App, muda: Partial<MetaDoApp>) =>
  updateIntegrationMeta(db, LINKEDIN_KEY, { ...app.meta, ...muda });

/** O endereço que precisa estar cadastrado, igual, no aplicativo do LinkedIn. */
const enderecoDeRetorno = () => `${enderecoDoPortal()}/api/linkedin/retorno`;

// ── As chamadas ─────────────────────────────────────────────────────────────

interface Resposta { ok: boolean; status: number; corpo: any; id: string | null }

async function chamar(token: string, caminho: string, metodo: 'GET' | 'POST' | 'DELETE' = 'GET', corpo?: unknown)
  : Promise<Resposta> {
  try {
    const r = await fetch(`${API}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        'LinkedIn-Version': VERSAO,
        'X-Restli-Protocol-Version': '2.0.0',
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      signal: AbortSignal.timeout(TEMPO_DA_CHAMADA_MS),
    });
    return {
      ok: r.ok, status: r.status, corpo: await r.json().catch(() => null),
      id: r.headers.get('x-restli-id') ?? r.headers.get('x-linkedin-id'),
    };
  } catch (e) {
    console.error('[linkedin]', metodo, caminho.split('?')[0], (e as Error).message);
    return { ok: false, status: 0, corpo: null, id: null };
  }
}

/** O que dizer a quem está na tela. O texto do LinkedIn fica no log: ele vem em
 *  inglês, e fala de campo da API. */
function motivoDe(r: Resposta): string {
  if (r.corpo?.message) console.error('[linkedin]', r.status, r.corpo.message);
  if (r.status === 401) return 'O acesso ao LinkedIn venceu ou foi retirado. Conecte a conta de novo.';
  if (r.status === 403) {
    return 'O LinkedIn recusou a leitura. Confira se o aplicativo tem o Lead Sync API liberado e se a sua conta '
      + 'administra esta página ou conta de anúncios.';
  }
  if (r.status === 426) return 'A versão da API do LinkedIn que o portal usa venceu. Avise quem cuida do portal.';
  if (r.status === 429) return 'O LinkedIn pediu para esperar: muitas consultas em pouco tempo.';
  if (r.status === 0) return 'O LinkedIn não respondeu. Tente de novo.';
  return `O LinkedIn respondeu com erro (${r.status}).`;
}

interface AcessoNovo { access_token: string; expires_in?: number; refresh_token?: string }

async function pedirAcesso(app: App, campos: Record<string, string>): Promise<AcessoNovo | null> {
  try {
    const r = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...campos, client_id: app.meta.client_id, client_secret: app.segredo }).toString(),
      signal: AbortSignal.timeout(TEMPO_DA_CHAMADA_MS),
    });
    const c: any = await r.json().catch(() => null);
    if (!r.ok || !c?.access_token) {
      console.error('[linkedin] acesso:', r.status, c?.error, c?.error_description);
      return null;
    }
    return c;
  } catch (e) {
    console.error('[linkedin] acesso:', (e as Error).message);
    return null;
  }
}

async function guardarAcesso(db: Client, r: AcessoNovo, antes?: Acesso): Promise<string> {
  const acesso: Acesso = { access_token: r.access_token, refresh_token: r.refresh_token ?? antes?.refresh_token ?? null };
  const expira = new Date(Date.now() + (Number(r.expires_in) || 60 * 86_400) * 1000).toISOString();
  await saveIntegrationCredential(db, TOKEN_KEY, JSON.stringify(acesso), {
    expira_em: expira, renova: !!acesso.refresh_token,
  });
  return acesso.access_token;
}

/** O acesso pronto para usar, renovado se estiver no fim. Nulo quando não há,
 *  ou quando venceu e o LinkedIn não deu como renovar. */
async function tokenValido(db: Client, app: App): Promise<string | null> {
  const c = await getIntegrationCredential(db, TOKEN_KEY);
  if (!c?.value) return null;
  let acesso: Acesso;
  try { acesso = JSON.parse(c.value); } catch { return null; }
  const resta = Date.parse(String(c.meta?.expira_em ?? '')) - Date.now();
  if (acesso.refresh_token && !(resta > RENOVAR_ANTES_MS)) {
    const novo = await pedirAcesso(app, { grant_type: 'refresh_token', refresh_token: acesso.refresh_token });
    if (novo) return guardarAcesso(db, novo, acesso);
  }
  return resta > 0 ? acesso.access_token : null;
}

/** Quando o acesso vence sem que o portal consiga renovar sozinho. Nulo quando
 *  não há o que avisar. Lê só o `meta`, sem abrir o segredo. */
export async function vencimentoDoAcesso(db: Client): Promise<string | null> {
  const r = await db.execute({ sql: 'SELECT meta FROM integration_credentials WHERE chave = ?', args: [TOKEN_KEY] });
  try {
    const m = JSON.parse(String(r.rows[0]?.meta ?? '{}'));
    if (!m.expira_em) return null;
    const resta = Date.parse(m.expira_em) - Date.now();
    // Com renovação automática, só há o que avisar se ela já falhou de vez.
    return resta < (m.renova ? 0 : RENOVAR_ANTES_MS) ? String(m.expira_em) : null;
  } catch { return null; }
}

// ── A tela de Integrações ───────────────────────────────────────────────────

/** As ações do cartão. O porteiro já conferiu a permissão antes de chegar aqui. */
export async function acaoDoLinkedin(db: Client, acao: string, body: any): Promise<{ status: number; body: any }> {
  if (acao === 'linkedin_config') return { status: 200, body: await situacao(db) };

  if (acao === 'save_linkedin_app') {
    const clientId = String(body?.client_id ?? '').trim();
    const novo = String(body?.client_secret ?? '').trim();
    const atual = await lerApp(db);
    if (!clientId) return { status: 400, body: { error: 'Informe o Client ID.' } };
    const mesmo = atual?.meta.client_id === clientId ? atual : null;
    const segredo = novo || mesmo?.segredo;
    if (!segredo) return { status: 400, body: { error: 'Informe o Client Secret deste aplicativo.' } };
    // O acesso é do aplicativo que o emitiu: trocado o aplicativo, ele não vale.
    if (!mesmo) await removeIntegrationCredential(db, TOKEN_KEY);
    const meta: MetaDoApp = {
      client_id: clientId,
      chave_aviso: atual?.meta.chave_aviso || randomBytes(24).toString('hex'),
      contas: mesmo?.meta.contas ?? [],
      avisos: mesmo?.meta.avisos ?? [],
      avisos_ok: mesmo?.meta.avisos_ok ?? false,
    };
    await saveIntegrationCredential(db, LINKEDIN_KEY, segredo, meta);
    return { status: 200, body: await situacao(db) };
  }

  if (acao === 'remove_linkedin') {
    const app = await lerApp(db);
    if (app) {
      const token = await tokenValido(db, app);
      if (token) await tirarAvisos(token, app.meta.avisos);
    }
    await removeIntegrationCredential(db, TOKEN_KEY);
    await removeIntegrationCredential(db, LINKEDIN_KEY);
    await db.execute('DELETE FROM linkedin_varredura');
    return { status: 200, body: { ok: true } };
  }

  const app = await lerApp(db);
  if (!app) return { status: 400, body: { error: 'Salve primeiro o Client ID e o Client Secret.' } };

  if (acao === 'linkedin_conectar') {
    const estado = randomBytes(24).toString('hex');
    await gravarMeta(db, app, {
      estado, estado_ate: new Date(Date.now() + ESTADO_VALE_MS).toISOString(), erro_conexao: null,
    });
    const busca = new URLSearchParams({
      response_type: 'code', client_id: app.meta.client_id, redirect_uri: enderecoDeRetorno(),
      state: estado, scope: ESCOPOS,
    });
    return {
      status: 200,
      // Espaço como %20, que é como a documentação deles escreve a lista.
      body: { url: `https://www.linkedin.com/oauth/v2/authorization?${busca.toString().replace(/\+/g, '%20')}` },
    };
  }

  const token = await tokenValido(db, app);
  if (!token) return { status: 400, body: { error: 'Conecte a conta do LinkedIn primeiro.' } };

  if (acao === 'linkedin_contas') {
    const r = await contasDisponiveis(token);
    if (!r.contas.length && r.erro) return { status: 502, body: { error: r.erro } };
    return { status: 200, body: { contas: r.contas, aviso: r.erro } };
  }

  if (acao === 'linkedin_escolher') {
    const pedidas = new Set<string>((Array.isArray(body?.contas) ? body.contas : []).map(String));
    const { contas: disponiveis, erro } = await contasDisponiveis(token);
    // Só entra conta que o LinkedIn acabou de dizer que é desta pessoa, ou que já
    // estava escolhida: o nome e o tipo não saem do que a tela mandou.
    const antes = new Map(app.meta.contas.map(c => [c.urn, c]));
    const contas: ContaEscolhida[] = [];
    for (const urn of pedidas) {
      const conta = disponiveis.find(c => c.urn === urn) ?? antes.get(urn);
      if (conta) contas.push({ urn, nome: conta.nome, tipo: conta.tipo, desde: antes.get(urn)?.desde ?? inicioDe(body?.desde) });
    }
    if (pedidas.size && !contas.length) {
      return { status: 400, body: { error: erro ?? 'Estas contas não estão disponíveis para você no LinkedIn.' } };
    }
    await tirarAvisos(token, app.meta.avisos);
    const avisos = await cadastrarAvisos(token, app, contas);
    await gravarMeta(db, app, { contas, avisos: avisos.ids, avisos_ok: avisos.ok });
    const v = contas.length ? await varrer(db, { forcar: true }) : { novos: 0 };
    return { status: 200, body: { ...await situacao(db), novos: v.novos } };
  }

  if (acao === 'linkedin_sincronizar') {
    const v = await varrer(db, { forcar: true });
    return { status: 200, body: { ...await situacao(db), novos: v.novos } };
  }

  return { status: 400, body: { error: 'Ação desconhecida.' } };
}

/** A partir de quando os leads de uma conta nova entram. */
function inicioDe(escolha: unknown): string {
  if (escolha === 'tudo') return new Date(0).toISOString();
  if (escolha === '30') return new Date(Date.now() - 30 * 86_400_000).toISOString();
  return new Date().toISOString();
}

async function situacao(db: Client) {
  const app = await lerApp(db);
  const base = { retorno: enderecoDeRetorno() };
  if (!app) return { ...base, tem_app: false, conectado: false, contas: [], total: 0 };
  const [acesso, varredura, total] = await Promise.all([
    getIntegrationCredential(db, TOKEN_KEY),
    db.execute('SELECT ultima_em, ultimo_erro FROM linkedin_varredura WHERE id = 1'),
    db.execute('SELECT COUNT(*) AS n FROM linkedin_leads'),
  ]);
  const expira = acesso?.value ? String(acesso.meta?.expira_em ?? '') || null : null;
  const vencido = !!expira && Date.parse(expira) <= Date.now();
  return {
    ...base,
    tem_app: true,
    client_id: app.meta.client_id,
    conectado: !!expira && !vencido,
    vencido,
    // Autorização aberta e ainda sem volta: a tela espera por ela.
    pendente: !!app.meta.estado && Date.parse(String(app.meta.estado_ate)) > Date.now(),
    expira_em: expira,
    renova: !!acesso?.meta?.renova,
    contas: app.meta.contas.map(({ urn, nome, tipo }) => ({ urn, nome, tipo })),
    na_hora: app.meta.avisos_ok,
    erro: app.meta.erro_conexao ?? varredura.rows[0]?.ultimo_erro ?? null,
    ultima_em: varredura.rows[0]?.ultima_em ?? null,
    total: Number(total.rows[0]?.n ?? 0),
    updated_at: app.em,
  };
}

// ── As contas de quem autorizou ─────────────────────────────────────────────

const idDoUrn = (urn: string) => urn.split(':').pop() ?? '';

async function contasDisponiveis(token: string): Promise<{ contas: ContaDoLinkedin[]; erro: string | null }> {
  const [anuncios, paginas] = await Promise.all([
    chamar(token, '/adAccountUsers?q=authenticatedUser&count=100&start=0'),
    chamar(token, '/organizationAcls?q=roleAssignee&state=APPROVED&count=100&start=0'),
  ]);
  const urns = (r: Resposta, campo: string) =>
    [...new Set<string>((r.corpo?.elements ?? []).map((e: any) => String(e?.[campo] ?? '')).filter(Boolean))];
  const nomear = async (urn: string, tipo: ContaDoLinkedin['tipo']): Promise<ContaDoLinkedin> => {
    const id = encodeURIComponent(idDoUrn(urn));
    const r = await chamar(token, tipo === 'anuncios' ? `/adAccounts/${id}` : `/organizations/${id}`);
    const nome = tipo === 'anuncios' ? r.corpo?.name : r.corpo?.localizedName;
    return { urn, tipo, nome: String(nome ?? '').trim() || `Conta ${idDoUrn(urn)}` };
  };
  const contas = await Promise.all([
    ...urns(anuncios, 'account').map(u => nomear(u, 'anuncios')),
    ...urns(paginas, 'organization').map(u => nomear(u, 'pagina')),
  ]);
  const falha = !anuncios.ok ? anuncios : !paginas.ok ? paginas : null;
  return { contas, erro: falha ? motivoDe(falha) : null };
}

/** Os tipos de lead de cada conta: o anúncio é da conta de anúncios, e o resto
 *  é da página. */
const tiposDe = (c: ContaDoLinkedin) => (c.tipo === 'anuncios' ? ['SPONSORED'] : ['EVENT', 'COMPANY', 'ORGANIZATION_PRODUCT']);
const campoDoDono = (c: ContaDoLinkedin) => (c.tipo === 'anuncios' ? 'sponsoredAccount' : 'organization');

// ── Os avisos na hora ───────────────────────────────────────────────────────

const enderecoDoAviso = (app: App) => `${enderecoDoPortal()}/api/linkedin/aviso?chave=${app.meta.chave_aviso}`;

async function cadastrarAvisos(token: string, app: App, contas: ContaDoLinkedin[]) {
  const pedidos = contas.flatMap(c => tiposDe(c).map(tipo => ({ c, tipo })));
  const respostas = await Promise.all(pedidos.map(({ c, tipo }) => chamar(token, '/leadNotifications', 'POST', {
    webhook: enderecoDoAviso(app), owner: { [campoDoDono(c)]: c.urn }, leadType: tipo,
  })));
  // A recusa vai para o log. Sem o aviso a integração continua valendo, só que
  // pela varredura, e a tela diz isso.
  for (const r of respostas) if (!r.ok) motivoDe(r);
  // "Na hora" só vale quando toda conta tem ao menos um aviso de pé.
  const cobertas = new Set(pedidos.filter((_, i) => respostas[i].ok).map(p => p.c.urn));
  return {
    ids: respostas.map(r => r.id ?? (r.corpo?.id != null ? String(r.corpo.id) : null)).filter((x): x is string => !!x),
    ok: contas.length > 0 && contas.every(c => cobertas.has(c.urn)),
  };
}

async function tirarAvisos(token: string, ids: string[]) {
  await Promise.all(ids.map(id => chamar(token, `/leadNotifications/${encodeURIComponent(id)}`, 'DELETE')));
}

// ── Do lead à oportunidade ──────────────────────────────────────────────────

interface Pergunta { rotulo: string; campo: string | null; opcoes: Map<number, string> }
interface Formulario { nome: string | null; perguntas: Map<number, Pergunta> }

const primeiroTexto = (t: any): string => {
  if (typeof t === 'string') return t.trim();
  const v = Object.values(t?.localized ?? {})[0];
  return typeof v === 'string' ? v.trim() : '';
};

export function lerFormulario(corpo: any): Formulario {
  const perguntas = new Map<number, Pergunta>();
  for (const q of corpo?.content?.questions ?? []) {
    const opcoes = new Map<number, string>();
    for (const o of q?.questionDetails?.multipleChoiceQuestionDetails?.options ?? []) {
      opcoes.set(Number(o?.id), primeiroTexto(o?.text));
    }
    perguntas.set(Number(q?.questionId), {
      rotulo: primeiroTexto(q?.question) || String(q?.name ?? '').trim() || 'Pergunta',
      campo: q?.predefinedField ? String(q.predefinedField) : null,
      opcoes,
    });
  }
  return { nome: String(corpo?.name ?? '').trim() || null, perguntas };
}

const UF_POR_NOME: Record<string, string> = {
  acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE', 'distrito federal': 'DF',
  'espirito santo': 'ES', goias: 'GO', maranhao: 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', para: 'PA', paraiba: 'PB', parana: 'PR', pernambuco: 'PE', piaui: 'PI',
  'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO',
};
/** O funil guarda a sigla, e o LinkedIn manda o que a pessoa tem no perfil. */
function ufDe(v: string | undefined): string | null {
  const s = (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const uf = UF_POR_NOME[s] ?? s.toUpperCase();
  return Object.values(UF_POR_NOME).includes(uf) ? uf : null;
}

/** O telefone como o funil o escreve, quando é daqui; o de fora fica como veio. */
function telefoneDe(v: string | undefined): string | null {
  if (!v) return null;
  const legivel = mascaraTelefone(v);
  return telefoneValido(legivel) ? legivel : v;
}

const DE_ONDE: Record<string, string> = {
  SPONSORED: 'Anúncio', EVENT: 'Evento', COMPANY: 'Página da empresa', ORGANIZATION_PRODUCT: 'Página de produto',
};
/** Os campos do LinkedIn que o funil não tem, com o nome que vai na observação. */
const ROTULOS: Record<string, string> = {
  EMAIL: 'Outro e-mail', PHONE_NUMBER: 'Outro telefone', STATE: 'Estado', ZIP_CODE: 'CEP',
  LINKEDIN_PROFILE_LINK: 'Perfil no LinkedIn', INDUSTRY: 'Setor', COMPANY_SIZE: 'Tamanho da empresa',
  SENIORITY: 'Senioridade', JOB_FUNCTION: 'Área', SCHOOL: 'Instituição', DEGREE: 'Formação',
  FIELD_OF_STUDY: 'Curso', START_DATE: 'Início', GRADUATION_DATE: 'Conclusão',
};

/** Tudo o que a oportunidade recebe de um lead. O que não tem campo no funil vai
 *  para as observações, com a pergunta junto: resposta solta não diz nada. */
export function oportunidadeDoLead(lead: any, form: Formulario) {
  const campos = new Map<string, string>();
  const extras: [string, string][] = [];
  for (const a of lead?.formResponse?.answers ?? []) {
    const p = form.perguntas.get(Number(a?.questionId));
    const d = a?.answerDetails ?? {};
    const valor = String(d.textQuestionAnswer?.answer
      ?? (d.multipleChoiceAnswer?.options ?? []).map((o: any) => p?.opcoes.get(Number(o)) || `opção ${o}`).join(', '))
      .replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!valor) continue;
    if (p?.campo) campos.set(p.campo, valor);
    else extras.push([p?.rotulo ?? 'Resposta', valor]);
  }
  // Tira o campo da pilha: o que sobrar nela é o que vai para as observações.
  const usar = (...nomes: string[]): string | undefined => {
    const nome = nomes.find(n => campos.has(n));
    if (!nome) return undefined;
    const v = campos.get(nome);
    campos.delete(nome);
    return v;
  };
  const contato = [usar('FIRST_NAME'), usar('LAST_NAME')].filter(Boolean).join(' ') || null;
  const email = usar('WORK_EMAIL', 'EMAIL') ?? null;
  const telefone = telefoneDe(usar('WORK_PHONE_NUMBER', 'PHONE_NUMBER'));
  const cargo = usar('JOB_TITLE') ?? null;
  const cidade = usar('CITY') ?? null;
  const pais = usar('COUNTRY');
  const uf = ufDe(campos.get('STATE'));
  if (uf) campos.delete('STATE');
  const empresa = usar('COMPANY_NAME') ?? contato ?? email ?? 'Lead do LinkedIn';
  // Gênero não entra: não ajuda a vender, e é dado pessoal que ninguém pediu.
  campos.delete('GENDER');

  const linhas: [string, string][] = [
    ['Formulário', form.nome ?? ''],
    ['Campanha', String(lead?.leadMetadataInfo?.sponsoredLeadMetadataInfo?.campaign?.name ?? '').trim()],
    ['Veio de', DE_ONDE[String(lead?.leadType)] ?? ''],
    ...extras,
    ...[...campos].map(([c, v]): [string, string] => [ROTULOS[c] ?? c, v]),
  ];
  return {
    // Lead de teste do LinkedIn entra marcado, para não se passar por venda.
    empresa: `${lead?.testLead ? '[TESTE] ' : ''}${empresa}`,
    contato_nome: contato, contato_cargo: cargo, contato_email: email, contato_telefone: telefone,
    cidade, estado: uf,
    pais: !pais || /^(br|bra|brazil|brasil)$/i.test(pais) ? 'Brasil' : pais,
    observacoes: linhas.filter(([, v]) => v).map(([r, v]) => `- ${r}: ${v}`).join('\n') || null,
  };
}

type Formularios = Map<string, Promise<Formulario>>;

function formularioDo(token: string, lead: any, cache: Formularios): Promise<Formulario> {
  const id = /leadGenForm:(\d+)/.exec(String(lead?.versionedLeadGenFormUrn ?? ''))?.[1] ?? '';
  const guardado = cache.get(id);
  if (guardado) return guardado;
  // Sem o formulário não se sabe qual resposta é o e-mail: melhor deixar o lead
  // para a próxima varredura do que gravar uma oportunidade às cegas.
  const f = chamar(token, `/leadForms/${id}`).then(r => {
    if (!r.ok) throw new Error(motivoDe(r));
    return lerFormulario(r.corpo);
  });
  cache.set(id, f);
  return f;
}

interface Entrou { id: string; empresa: string; contato: string | null; enviado: string }

/** Grava o lead como oportunidade. Nulo quando ele já tinha entrado. */
async function importar(db: Client, token: string, conta: ContaDoLinkedin, lead: any, cache: Formularios)
  : Promise<Entrou | null> {
  const resposta = String(lead?.id ?? '');
  if (!resposta) return null;
  const form = await formularioDo(token, lead, cache);
  const o = oportunidadeDoLead(lead, form);
  const id = randomUUID();
  // A data é a do envio: o histórico importado conta no mês em que chegou.
  const enviado = new Date(Number(lead.submittedAt) || Date.now()).toISOString();
  const etapa = (await db.execute(
    'SELECT id, nome FROM status_configs WHERE ativo = 1 ORDER BY COALESCE(is_entrada, 0) DESC, ordem LIMIT 1')).rows[0];
  try {
    await db.batch([
      // Primeiro a chave: repetida, ela derruba a transação inteira.
      {
        sql: `INSERT INTO linkedin_leads (resposta_id, oportunidade_id, conta, tipo, formulario, teste, enviado_em, criado_em)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [resposta, id, conta.urn, String(lead.leadType ?? ''), form.nome, lead.testLead ? 1 : 0, enviado,
          new Date().toISOString()],
      },
      {
        sql: `INSERT INTO oportunidades (id, created_at, empresa, contato_nome, contato_cargo, contato_email,
                contato_telefone, cidade, estado, pais, origem, observacoes, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?,?,?,'LinkedIn',?,'LinkedIn')`,
        args: [id, enviado, o.empresa, o.contato_nome, o.contato_cargo, o.contato_email, o.contato_telefone,
          o.cidade, o.estado, o.pais, o.observacoes],
      },
      ...(etapa ? [{
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_nome)
              VALUES (?, 'status_change', ?, ?, ?, 'LinkedIn')`,
        args: [id, Number(etapa.id), `Movido para ${etapa.nome}`, enviado],
      }] : []),
    ], 'write');
  } catch (e) {
    if (/linkedin_leads\.resposta_id/i.test((e as Error).message)) return null;
    throw e;
  }
  return { id, empresa: o.empresa, contato: o.contato_nome, enviado };
}

/** O e-mail de quem assina "nova oportunidade" nas Configurações. Um por leva. */
async function avisarPorEmail(db: Client, entraram: Entrou[]) {
  const novos = entraram.filter(e => Date.now() - Date.parse(e.enviado) < LEAD_RECENTE_MS);
  if (!novos.length) return;
  const r = await db.execute(`SELECT u.email FROM nova_oportunidade_notificacoes n
    JOIN usuarios u ON u.id = n.usuario_id WHERE u.ativo = 1`);
  const um = novos.length === 1;
  const link = um ? `${enderecoDoPortal()}/oportunidades/${novos[0].id}` : `${enderecoDoPortal()}/oportunidades`;
  const corpo = textoEmail(um ? 'Um lead do LinkedIn acabou de entrar no funil.'
    : `${novos.length} leads do LinkedIn entraram no funil.`)
    + fichaEmail(novos.slice(0, 20).map((n): [string, string] => [n.contato ?? 'Contato', n.empresa]))
    + botaoEmail(um ? 'Abrir a oportunidade' : 'Abrir o funil', link);
  await Promise.all(r.rows.map(u => notifyEmail(db, String(u.email),
    um ? `Novo lead do LinkedIn: ${novos[0].empresa}` : `${novos.length} novos leads do LinkedIn`, corpo, 'lead_linkedin',
    { rodape: 'Você recebe este aviso porque acompanha as novas oportunidades do funil.' })));
}

// ── A varredura ─────────────────────────────────────────────────────────────

async function leadsDaConta(token: string, conta: ContaDoLinkedin, tipo: string)
  : Promise<{ leads: any[]; erro: string | null }> {
  const leads: any[] = [];
  const base = `/leadFormResponses?q=owner&owner=(${campoDoDono(conta)}:${encodeURIComponent(conta.urn)})`
    + `&leadType=(leadType:${tipo})`;
  for (let p = 0; p < PAGINAS_MAX; p++) {
    let r = await chamar(token, `${base}&count=${POR_PAGINA}&start=${p * POR_PAGINA}`);
    // A paginação é do padrão da API, e não da página deste recurso: recusada,
    // vale a primeira página que ele devolve sozinho.
    const semPaginar = r.status === 400 && p === 0;
    if (semPaginar) r = await chamar(token, base);
    if (!r.ok) return { leads, erro: motivoDe(r) };
    const pagina: any[] = r.corpo?.elements ?? [];
    leads.push(...pagina);
    const total = Number(r.corpo?.paging?.total);
    if (semPaginar || !pagina.length || (Number.isFinite(total) ? leads.length >= total : pagina.length < POR_PAGINA)) break;
  }
  return { leads, erro: null };
}

/** Confere todas as contas e traz o que falta. Uma por vez em todo o portal: a
 *  linha reservada no banco segura as outras instâncias. */
export async function varrer(db: Client, { forcar = false } = {}): Promise<{ novos: number; erro: string | null }> {
  const agora = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  await db.execute('INSERT OR IGNORE INTO linkedin_varredura (id) VALUES (1)');
  const reserva = await db.execute({
    sql: `UPDATE linkedin_varredura SET reservado_em = ?
          WHERE id = 1 AND (reservado_em IS NULL OR reservado_em < ?) AND (? = 1 OR ultima_em IS NULL OR ultima_em < ?)`,
    args: [iso(agora), iso(agora - RESERVA_PRESA_MS), forcar ? 1 : 0, iso(agora - VARRER_A_CADA_MS)],
  });
  if (!reserva.rowsAffected) return { novos: 0, erro: null };

  const entraram: Entrou[] = [];
  let erro: string | null = null;
  try {
    const app = await lerApp(db);
    const token = app?.meta.contas.length ? await tokenValido(db, app) : null;
    if (app?.meta.contas.length && !token) erro = 'O acesso ao LinkedIn venceu. Conecte a conta de novo.';
    if (app && token) {
      const conhecidos = new Set((await db.execute('SELECT resposta_id FROM linkedin_leads')).rows.map(r => String(r.resposta_id)));
      const formularios: Formularios = new Map();
      for (const conta of app.meta.contas) {
        const listas = await Promise.all(tiposDe(conta).map(t => leadsDaConta(token, conta, t)));
        // A página cobre tipos que quem conectou pode não administrar: a conta só
        // está com problema quando nenhum deles respondeu.
        if (listas.every(l => l.erro)) erro ??= `${conta.nome}: ${listas[0].erro}`;
        for (const lead of listas.flatMap(l => l.leads)) {
          if (conhecidos.has(String(lead?.id)) || !(Number(lead?.submittedAt) >= Date.parse(conta.desde))) continue;
          try {
            const e = await importar(db, token, conta, lead, formularios);
            if (e) entraram.push(e);
          } catch (e) { erro ??= `${conta.nome}: ${(e as Error).message}`; }
        }
      }
    }
  } catch (e) {
    console.error('[linkedin] varredura:', (e as Error).message);
    erro ??= 'A última leitura do LinkedIn falhou. O portal tenta de novo sozinho.';
  } finally {
    await db.execute({
      sql: 'UPDATE linkedin_varredura SET ultima_em = ?, ultimo_erro = ?, reservado_em = NULL WHERE id = 1',
      args: [iso(Date.now()), erro],
    }).catch(() => { /* a reserva vence sozinha */ });
  }
  await avisarPorEmail(db, entraram).catch(e => console.error('[linkedin] e-mail:', (e as Error).message));
  return { novos: entraram.length, erro };
}

let proximaConferencia = 0;
/** A varredura de carona numa requisição qualquer do portal. Sem integração, o
 *  custo é uma consulta curta a cada cinco minutos por instância. */
export async function varrerSeVenceu(db: Client): Promise<void> {
  if (Date.now() < proximaConferencia) return;
  proximaConferencia = Date.now() + 5 * 60_000;
  const r = await db.execute({
    sql: `SELECT 1 FROM integration_credentials c LEFT JOIN linkedin_varredura v ON v.id = 1
          WHERE c.chave = ? AND (v.ultima_em IS NULL OR v.ultima_em < ?)`,
    args: [TOKEN_KEY, new Date(Date.now() - VARRER_A_CADA_MS).toISOString()],
  });
  if (r.rows.length) await varrer(db);
}

// ── As portas públicas: a volta da autorização e o aviso ────────────────────

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function portaDoLinkedin(
  db: Client, etapa: string, busca: URLSearchParams, req: VercelRequest, res: VercelResponse,
) {
  res.setHeader('Cache-Control', 'no-store');
  if (etapa === 'retorno' && req.method === 'GET') return voltaDaAutorizacao(db, busca, res);
  if (etapa === 'aviso') return avisoDeLead(db, busca, req, res);
  return res.status(404).json({ error: 'Não encontrado.' });
}

/** Quem volta do LinkedIn chega sem o cookie da sessão (ele é `Strict`, e a
 *  navegação vem de outro site). O que prova que o pedido nasceu aqui é o
 *  `state`: só quem abriu a tela de Integrações o recebeu, vale dez minutos e
 *  serve uma vez. */
async function voltaDaAutorizacao(db: Client, busca: URLSearchParams, res: VercelResponse) {
  const voltar = (como: 'ok' | 'erro') => {
    res.setHeader('Location', `${enderecoDoPortal()}/configuracoes/integracoes?linkedin=${como}`);
    return res.status(302).end();
  };
  const app = await lerApp(db);
  const vale = app?.meta.estado && Date.parse(String(app.meta.estado_ate)) > Date.now()
    && iguais(String(busca.get('state') ?? ''), app.meta.estado);
  if (!app || !vale) return voltar('erro');

  const falhar = async (motivo: string) => {
    await gravarMeta(db, app, { estado: null, estado_ate: null, erro_conexao: motivo });
    return voltar('erro');
  };
  const recusa = busca.get('error');
  if (recusa) {
    console.error('[linkedin] autorização:', recusa, busca.get('error_description'));
    if (/cancel/i.test(recusa)) return falhar('A autorização foi cancelada no LinkedIn.');
    if (/scope/i.test(recusa)) {
      return falhar('O aplicativo não tem todas as permissões. No LinkedIn Developers, em Products, o Lead Sync API '
        + `precisa estar liberado, e em Auth precisam aparecer: ${ESCOPOS.split(' ').join(', ')}.`);
    }
    return falhar('O LinkedIn recusou a autorização. Confira o Client ID e o endereço de retorno no aplicativo.');
  }
  // O `state` é gasto antes da troca: a mesma volta não roda duas vezes.
  await gravarMeta(db, app, { estado: null, estado_ate: null, erro_conexao: null });
  const r = await pedirAcesso(app, {
    grant_type: 'authorization_code', code: String(busca.get('code') ?? ''), redirect_uri: enderecoDeRetorno(),
  });
  if (!r) return falhar('O LinkedIn não aceitou a conexão. Confira o Client Secret e o endereço de retorno no aplicativo.');
  await guardarAcesso(db, r);
  return voltar('ok');
}

function lerCorpo(corpo: unknown): any {
  if (typeof corpo !== 'string') return corpo;
  try { return JSON.parse(corpo); } catch { return null; }
}

async function avisoDeLead(db: Client, busca: URLSearchParams, req: VercelRequest, res: VercelResponse) {
  const app = await lerApp(db);
  if (!app || !iguais(String(busca.get('chave') ?? ''), app.meta.chave_aviso)) {
    return res.status(404).json({ error: 'Não encontrado.' });
  }
  // A conferência do endereço, repetida pelo LinkedIn a cada duas horas. Só o
  // formato deles é assinado: assinar qualquer texto daria a quem pergunta uma
  // assinatura válida para o que quisesse.
  if (req.method === 'GET') {
    const codigo = String(busca.get('challengeCode') ?? '');
    if (!UUID.test(codigo)) return res.status(400).json({ error: 'challengeCode ausente.' });
    return res.status(200).json({
      challengeCode: codigo,
      challengeResponse: createHmac('sha256', app.segredo).update(codigo).digest('hex'),
    });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const corpo = lerCorpo(req.body);
  const id = /^urn:li:leadGenFormResponse:([\w-]{1,100})$/.exec(String(corpo?.leadGenFormResponse ?? ''))?.[1];
  if (id && corpo?.leadAction !== 'DELETED') {
    try {
      const token = await tokenValido(db, app);
      const r = token ? await chamar(token, `/leadFormResponses/${id}`) : null;
      const dono = Object.values(r?.corpo?.owner ?? {})[0];
      const conta = app.meta.contas.find(c => c.urn === dono);
      if (token && r?.ok && conta && Number(r.corpo.submittedAt) >= Date.parse(conta.desde)) {
        const e = await importar(db, token, conta, r.corpo, new Map());
        if (e) await avisarPorEmail(db, [e]);
      }
    } catch (e) {
      // A varredura traz o que falhar aqui: pedir ao LinkedIn para repetir não
      // ajudaria, e aviso recusado muitas vezes faz ele bloquear o endereço.
      console.error('[linkedin] aviso:', (e as Error).message);
    }
  }
  return res.status(200).json({ ok: true });
}
