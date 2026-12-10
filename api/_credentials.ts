import type { Client } from '@libsql/client';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

// ─────────────────────────────────────────────────────────────────────────────
//  Cofre de credenciais de integração (chaves de API salvas no banco).
//
//  Os valores são criptografados em repouso com AES-256-GCM. A chave-mestra é a
//  `APP_ENCRYPTION_KEY`, e só ela: até 08/2026 havia um fallback para a
//  `D4SIGN_CRYPT_KEY`, o que amarrava o cofre a uma credencial de terceiro - e
//  justamente a que o `/api/d4sign` público vazava. Com o fallback, rotacionar a
//  chave da D4Sign tornava o cofre ilegível em silêncio. Agora são independentes:
//  girar uma não mexe na outra.
//
//  Tabela: integration_credentials (criada em ensureAdminSchema)
//    chave      → identificador da integração (ex.: 'anthropic')
//    valor      → segredo criptografado (formato: v1:<iv>:<tag>:<ciphertext>, base64)
//    meta       → JSON com metadados não-secretos (ex.: modelo escolhido)
//    updated_at → ISO timestamp
// ─────────────────────────────────────────────────────────────────────────────

const ENC_PREFIX = 'v1';

function masterKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY ?? '';
  if (!raw) {
    throw new Error('APP_ENCRYPTION_KEY ausente - o cofre de credenciais não abre sem ela.');
  }
  // Deriva uma chave de 32 bytes estável a partir da passphrase.
  return createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [ENC_PREFIX, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
}

export function decryptSecret(enc: string): string {
  const parts = enc.split(':');
  if (parts.length !== 4 || parts[0] !== ENC_PREFIX) {
    throw new Error('Formato de credencial inválido.');
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]);
  return pt.toString('utf8');
}

export interface IntegrationCredential {
  value: string;                 // segredo já descriptografado
  meta: Record<string, any>;
  updatedAt: string;
}

export async function getIntegrationCredential(db: Client, chave: string): Promise<IntegrationCredential | null> {
  const res = await db.execute({
    sql: 'SELECT valor, meta, updated_at FROM integration_credentials WHERE chave = ?',
    args: [chave],
  });
  const row = res.rows[0];
  if (!row) return null;
  let value = '';
  try {
    value = decryptSecret(String(row.valor));
  } catch (err) {
    // Credencial corrompida ou chave-mestra trocada. Antes isso devolvia null
    // calado, e o sintoma aparecia longe da causa (a integração simplesmente
    // "parava de existir"). Agora o motivo fica no log.
    console.error(`[cofre] falha ao decifrar a credencial "${chave}":`, (err as Error).message);
    return null;
  }
  let meta: Record<string, any> = {};
  try { meta = row.meta ? JSON.parse(String(row.meta)) : {}; } catch { /* ignore */ }
  return { value, meta, updatedAt: String(row.updated_at ?? '') };
}

export async function saveIntegrationCredential(
  db: Client,
  chave: string,
  value: string,
  meta: Record<string, any> = {},
): Promise<void> {
  const enc = encryptSecret(value);
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO integration_credentials (chave, valor, meta, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, meta = excluded.meta, updated_at = excluded.updated_at`,
    args: [chave, enc, JSON.stringify(meta), now],
  });
}

// Atualiza apenas os metadados (ex.: trocar o modelo) sem exigir reenvio do segredo.
export async function updateIntegrationMeta(db: Client, chave: string, meta: Record<string, any>): Promise<boolean> {
  const now = new Date().toISOString();
  const res = await db.execute({
    sql: 'UPDATE integration_credentials SET meta = ?, updated_at = ? WHERE chave = ?',
    args: [JSON.stringify(meta), now, chave],
  });
  return (res.rowsAffected ?? 0) > 0;
}

export async function removeIntegrationCredential(db: Client, chave: string): Promise<void> {
  await db.execute({ sql: 'DELETE FROM integration_credentials WHERE chave = ?', args: [chave] });
}

// ── Anthropic (conveniência) ────────────────────────────────────────────────
export const ANTHROPIC_KEY = 'anthropic';
/** Identificador do Fireflies no cofre. */
export const FIREFLIES_KEY = 'fireflies';
/** Identificador do Resend no cofre - o serviço que entrega os e-mails. */
export const RESEND_KEY = 'resend';
/** Identificador da AWS no cofre. É só para ler a tabela de preços: o segredo
 *  é a Secret Access Key, e o Access Key ID, que não é segredo, vai nos
 *  metadados. */
export const AWS_PRECOS_KEY = 'aws_precos';

/** A credencial da AWS inteira, pronta para assinar, ou nula se não houver. */
export async function getAwsPrecosCredential(db: Client)
  : Promise<{ accessKeyId: string; secretAccessKey: string } | null> {
  const cred = await getIntegrationCredential(db, AWS_PRECOS_KEY).catch(() => null);
  const id = String(cred?.meta?.accessKeyId ?? '').trim();
  if (!cred?.value || !id) return null;
  return { accessKeyId: id, secretAccessKey: cred.value };
}
// Opus 5 custa o mesmo que o 4.8 ($5/$25 por MTok) e é melhor em compreensão de
// documento/visão - o que importa direto na leitura dos anexos da análise.
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5';

// Testa se a chave da Anthropic é válida (endpoint de listagem de modelos - não
// consome tokens). 200 = válida; 401 = inválida/revogada.
export async function validateAnthropicKey(apiKey: string): Promise<{ ok: boolean; error?: string }> {
  if (!apiKey || !apiKey.trim()) return { ok: false, error: 'Chave ausente.' };
  try {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=1', {
      headers: { 'x-api-key': apiKey.trim(), 'anthropic-version': '2023-06-01' },
    });
    if (res.ok) return { ok: true };
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'Chave inválida ou revogada.' };
    return { ok: false, error: `Falha na validação (HTTP ${res.status}).` };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com a Anthropic.' };
  }
}

/**
 * Todos os modelos que ESTA conta enxerga hoje, com o nome de exibição que a
 * própria Anthropic dá a cada um.
 *
 * A lista fixa no código envelhece: modelo novo sai e ninguém lembra de
 * acrescentá-lo, e modelo aposentado continua ali para ser escolhido e falhar
 * na hora da chamada. Aqui a fonte é a conta, e não a nossa memória - o mesmo
 * endereço que já serve para validar a chave, e que não consome token nenhum.
 */
export async function listarModelosAnthropic(apiKey: string): Promise<
  { ok: true; modelos: { id: string; nome: string }[] } | { ok: false; error: string }
> {
  if (!apiKey?.trim()) return { ok: false, error: 'Chave ausente.' };
  try {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
      headers: { 'x-api-key': apiKey.trim(), 'anthropic-version': '2023-06-01' },
    });
    const corpo: any = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) return { ok: false, error: 'Chave inválida ou revogada.' };
      return { ok: false, error: corpo?.error?.message ?? `Falha ao listar os modelos (HTTP ${res.status}).` };
    }
    const linhas: any[] = Array.isArray(corpo?.data) ? corpo.data : [];
    return {
      ok: true,
      modelos: linhas
        .filter(m => m?.id)
        .map(m => ({ id: String(m.id), nome: String(m.display_name ?? m.id) })),
    };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com a Anthropic.' };
  }
}

/** A chave do Fireflies vale contra a API GraphQL deles: a consulta mais barata
 *  que existe e o proprio usuario dono da chave, e ela ja devolve nome e e-mail
 *  para a tela dizer de qual conta a integracao e - "conectado" sem dizer a
 *  quem serve de pouco quando a casa tem mais de uma conta. */
export async function validateFirefliesKey(
  apiKey: string,
): Promise<{ ok: boolean; conta?: { nome: string | null; email: string | null }; error?: string }> {
  if (!apiKey || !apiKey.trim()) return { ok: false, error: 'Chave ausente.' };
  try {
    const res = await fetch('https://api.fireflies.ai/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({ query: '{ user { name email } }' }),
    });
    // O corpo e lido antes de olhar o status: o Fireflies responde 500 para
    // chave invalida, e so o `errors` de dentro diz o que houve. Confiar no
    // status devolveria "HTTP 500" para o caso mais comum de todos.
    const corpo: any = await res.json().catch(() => null);
    const erro: string | undefined = corpo?.errors?.[0]?.message;
    const naoAutorizado = res.status === 401 || res.status === 403
      || /unauthor|invalid|forbidden|token|authenticating|api key/i.test(erro ?? '');
    if (naoAutorizado) return { ok: false, error: 'Chave inválida ou revogada.' };
    if (erro) return { ok: false, error: erro };
    if (!res.ok) return { ok: false, error: `Falha na validação (HTTP ${res.status}).` };
    const u = corpo?.data?.user;
    if (!u) return { ok: false, error: 'A API respondeu sem os dados da conta.' };
    return {
      ok: true,
      conta: { nome: u.name ?? null, email: u.email ?? null },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com o Fireflies.' };
  }
}

/** Uma reuniao do Fireflies, no que interessa para escolher e anexar. */
export interface ReuniaoFireflies {
  id: string;
  titulo: string;
  /** ISO. A API devolve milissegundos desde a época. */
  data: string | null;
  /** Em minutos, arredondado. */
  duracao: number | null;
  participantes: string[];
  url: string | null;
  resumo: string | null;
  /** O resto do que a reunião carrega: resumos de outros tamanhos, tópicos com
   *  horário, palavras-chave e itens de ação. Guardado como veio, para a tela
   *  decidir o que mostrar sem uma ida nova à API. */
  detalhe: {
    gist: string | null;
    curto: string | null;
    topicos: string | null;
    notas: string | null;
    palavras: string[];
    acoes: string | null;
    organizador: string | null;
    reuniao_url: string | null;
  } | null;
}

/** Consulta a API do Fireflies. Isolada aqui porque tanto a listagem quanto o
 *  anexo precisam dela, e porque erro de GraphQL nao vem no status HTTP - vem
 *  no corpo, e quem chama nao deveria ter que saber disso. */
async function consultarFireflies(
  apiKey: string, query: string, variables?: Record<string, unknown>,
): Promise<{ ok: true; dados: any } | { ok: false; error: string }> {
  try {
    const res = await fetch('https://api.fireflies.ai/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({ query, variables }),
    });
    const corpo: any = await res.json().catch(() => null);
    const erro: string | undefined = corpo?.errors?.[0]?.message;
    if (erro) return { ok: false, error: erro };
    if (!res.ok) return { ok: false, error: `Falha na consulta (HTTP ${res.status}).` };
    if (!corpo?.data) return { ok: false, error: 'A API respondeu sem dados.' };
    return { ok: true, dados: corpo.data };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com o Fireflies.' };
  }
}

/** A data vem como milissegundos desde a época, as vezes em texto. */
function dataDeFireflies(v: unknown): string | null {
  if (v == null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (Number.isFinite(n) && n > 0) return new Date(n).toISOString();
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function reuniaoDeFireflies(t: any): ReuniaoFireflies {
  // `meeting_attendees` traz nome quando existe; `participants` e a lista de
  // e-mails. Prefere-se o nome, porque e ele que a pessoa reconhece.
  const convidados: string[] = Array.isArray(t?.meeting_attendees)
    ? t.meeting_attendees.map((p: any) => p?.displayName || p?.name || p?.email).filter(Boolean)
    : [];
  const emails: string[] = Array.isArray(t?.participants) ? t.participants.filter(Boolean) : [];
  const texto = (v: unknown) => (v == null || v === '' ? null : String(v));
  const r = t?.summary;
  return {
    id: String(t?.id ?? ''),
    titulo: String(t?.title ?? 'Reunião sem título'),
    data: dataDeFireflies(t?.date),
    duracao: Number.isFinite(Number(t?.duration)) ? Math.round(Number(t.duration)) : null,
    participantes: (convidados.length ? convidados : emails).slice(0, 12),
    url: t?.transcript_url ? String(t.transcript_url) : null,
    resumo: texto(r?.overview),
    detalhe: r || t?.meeting_link ? {
      gist: texto(r?.gist),
      curto: texto(r?.short_summary),
      topicos: texto(r?.shorthand_bullet),
      notas: texto(r?.notes),
      palavras: Array.isArray(r?.keywords) ? r.keywords.map((k: unknown) => String(k)) : [],
      acoes: texto(r?.action_items),
      organizador: texto(t?.organizer_email),
      reuniao_url: texto(t?.meeting_link),
    } : null,
  };
}

/** Quantas reunioes o Fireflies devolve por pedido. */
const PAGINA_FIREFLIES = 50;
/** Ate onde a busca desce no historico: 12 paginas, 600 reunioes. Passar disso
 *  seria uma dezena de idas ao Fireflies para achar o que um filtro por data
 *  acha melhor. */
const MAX_PAGINAS_FIREFLIES = 12;
/** Quantas paginas sao pedidas de uma vez. */
const PAGINAS_POR_VEZ = 4;

/** Uma pagina do historico, da mais recente para a mais antiga. */
async function paginaDeReunioes(
  apiKey: string, limite: number, pular: number,
): Promise<{ ok: true; reunioes: ReuniaoFireflies[] } | { ok: false; error: string }> {
  const query = `query($limit: Int, $skip: Int) {
    transcripts(limit: $limit, skip: $skip) {
      id title date duration transcript_url participants
      meeting_attendees { displayName name email }
    }
  }`;
  const r = await consultarFireflies(apiKey, query, { limit: limite, skip: pular });
  if (!r.ok) return r;
  return { ok: true, reunioes: (r.dados?.transcripts ?? []).map(reuniaoDeFireflies) };
}

/** Se a reuniao responde ao que foi digitado: o titulo ou quem participou. */
function combinaComBusca(m: ReuniaoFireflies, q: string): boolean {
  return m.titulo.toLocaleLowerCase('pt-BR').includes(q)
    || m.participantes.some(p => p.toLocaleLowerCase('pt-BR').includes(q));
}

/**
 * As reunioes da conta: as mais recentes quando nao ha busca, e as que
 * respondem ao texto quando ha.
 *
 * O filtro por texto e feito aqui e nao na API: o `transcripts` deles filtra
 * por titulo exato, e quem busca "weekly" quer achar "Weekly Orteconte"
 * tambem. Por isso a busca desce o historico de pagina em pagina, e para
 * assim que junta o que cabe na lista - ou quando o historico acaba. Sem
 * isso, a reuniao mais velha que as 50 ultimas nunca aparecia.
 */
export async function listarReunioesFireflies(
  apiKey: string, busca: string, limite = 50, periodo: { de?: string; ate?: string } = {},
): Promise<{ ok: true; reunioes: ReuniaoFireflies[] } | { ok: false; error: string }> {
  const q = busca.trim().toLocaleLowerCase('pt-BR');
  // O período é o dia de Brasília (AAAA-MM-DD), dos dois lados inclusive.
  const de = /^\d{4}-\d{2}-\d{2}$/.test(periodo.de ?? '') ? periodo.de! : null;
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(periodo.ate ?? '') ? periodo.ate! : null;
  if (!q && !de && !ate) return paginaDeReunioes(apiKey, limite, 0);
  const diaDe = (m: ReuniaoFireflies) => (m.data ? new Date(Date.parse(m.data) - 3 * 3600_000).toISOString().slice(0, 10) : null);
  const noPeriodo = (m: ReuniaoFireflies) => {
    const d = diaDe(m);
    if (!d) return !de && !ate;
    return (!de || d >= de) && (!ate || d <= ate);
  };

  const achadas: ReuniaoFireflies[] = [];
  // Quatro paginas por vez: uma atras da outra, descer 600 reunioes levava uns
  // cinco segundos, e quem digita no campo espera por eles.
  for (let lote = 0; lote * PAGINAS_POR_VEZ < MAX_PAGINAS_FIREFLIES; lote++) {
    const primeira = lote * PAGINAS_POR_VEZ;
    const paginas = await Promise.all(
      Array.from({ length: PAGINAS_POR_VEZ }, (_, i) =>
        paginaDeReunioes(apiKey, PAGINA_FIREFLIES, (primeira + i) * PAGINA_FIREFLIES)));
    let passouDoInicio = false;
    for (const r of paginas) {
      // Erro na primeira ida e erro da busca; depois dela, o que ja foi achado
      // vale mais que a mensagem - a lista sai menor, e nao vazia.
      if (!r.ok) return achadas.length ? { ok: true, reunioes: achadas } : r;
      for (const m of r.reunioes) {
        if ((!q || combinaComBusca(m, q)) && noPeriodo(m)) achadas.push(m);
        // O historico vem da mais nova para a mais velha: a primeira reuniao de
        // antes do comeco do periodo diz que o resto tambem e de antes.
        const d = diaDe(m);
        if (de && d && d < de) passouDoInicio = true;
      }
    }
    // A pagina incompleta e o fim do historico: nao ha mais o que descer.
    const acabou = paginas.some(r => r.ok && r.reunioes.length < PAGINA_FIREFLIES);
    if (acabou || passouDoInicio || achadas.length >= limite) break;
  }
  return { ok: true, reunioes: achadas.slice(0, limite) };
}

/** O detalhe de uma reuniao, com o resumo - e ele que vira a nota no projeto. */
export async function obterReuniaoFireflies(
  apiKey: string, id: string,
): Promise<{ ok: true; reuniao: ReuniaoFireflies } | { ok: false; error: string }> {
  const query = `query($id: String!) {
    transcript(id: $id) {
      id title date duration transcript_url participants organizer_email meeting_link
      meeting_attendees { displayName name email }
      summary { overview gist short_summary shorthand_bullet notes keywords action_items }
    }
  }`;
  const r = await consultarFireflies(apiKey, query, { id });
  if (!r.ok) return r;
  const t = r.dados?.transcript;
  if (!t) return { ok: false, error: 'Reunião não encontrada no Fireflies.' };
  return { ok: true, reuniao: reuniaoDeFireflies(t) };
}

/** Uma fala da reunião, como o Fireflies a devolve. */
export interface FraseFireflies {
  /** Segundos desde o começo da gravação. */
  inicio: number;
  quem: string;
  texto: string;
}

/**
 * A transcrição inteira, buscada só quando alguém pede para baixar.
 *
 * Nunca guardada: sao centenas de falas por reuniao, e o que o portal mostra
 * dela - o resumo, os assuntos com minutagem, os combinados - ja esta no
 * `dados`. Guardar o texto todo seria carregar o banco com o que se le uma vez
 * e se quer em arquivo.
 */
export async function obterTranscricaoFireflies(
  apiKey: string, id: string,
): Promise<{ ok: true; titulo: string; data: string | null; duracao: number | null;
             participantes: string[]; frases: FraseFireflies[] } | { ok: false; error: string }> {
  const query = `query($id: String!) {
    transcript(id: $id) {
      id title date duration participants
      meeting_attendees { displayName name email }
      sentences { speaker_name raw_text text start_time }
    }
  }`;
  const r = await consultarFireflies(apiKey, query, { id });
  if (!r.ok) return r;
  const t = r.dados?.transcript;
  if (!t) return { ok: false, error: 'Reunião não encontrada no Fireflies.' };
  const base = reuniaoDeFireflies(t);
  const frases: FraseFireflies[] = (Array.isArray(t.sentences) ? t.sentences : [])
    // `raw_text` e o que foi dito; `text` vem com a pontuacao arrumada por eles.
    // Fica o arrumado, e o cru serve de reserva quando ele nao vem.
    .map((f: any) => ({
      inicio: Number.isFinite(Number(f?.start_time)) ? Number(f.start_time) : 0,
      quem: String(f?.speaker_name ?? '').trim() || 'Alguém',
      texto: String(f?.text ?? f?.raw_text ?? '').trim(),
    }))
    .filter((f: FraseFireflies) => f.texto);
  if (frases.length === 0) {
    return { ok: false, error: 'Esta reunião não tem transcrição no Fireflies.' };
  }
  return {
    ok: true, titulo: base.titulo, data: base.data, duracao: base.duracao,
    participantes: base.participantes, frases,
  };
}

/** O endereço da gravação, buscado na hora de assistir.
 *
 *  Nunca guardado: a URL vem assinada pela CDN deles e expira em poucos dias.
 *  Salva no banco, ela funcionaria hoje e daria "acesso negado" na semana que
 *  vem, sem ninguém entender por quê. */
export async function obterGravacaoFireflies(
  apiKey: string, id: string,
): Promise<{ ok: true; video: string | null; audio: string | null } | { ok: false; error: string }> {
  const query = `query($id: String!) {
    transcript(id: $id) { video_url audio_url }
  }`;
  const r = await consultarFireflies(apiKey, query, { id });
  if (!r.ok) return r;
  const t = r.dados?.transcript;
  if (!t) return { ok: false, error: 'Reunião não encontrada no Fireflies.' };
  return {
    ok: true,
    video: t.video_url ? String(t.video_url) : null,
    audio: t.audio_url ? String(t.audio_url) : null,
  };
}

export interface AnthropicCredential {
  apiKey: string;
  model: string;
  source: 'db' | 'env';
}

// Resolve a credencial da Anthropic: primeiro o cofre do banco, com fallback para
// a env var ANTHROPIC_API_KEY (mantém compatibilidade com o que já existia).
export async function getAnthropicCredential(db: Client): Promise<AnthropicCredential | null> {
  try {
    const cred = await getIntegrationCredential(db, ANTHROPIC_KEY);
    if (cred?.value) {
      return { apiKey: cred.value, model: cred.meta.model || DEFAULT_ANTHROPIC_MODEL, source: 'db' };
    }
  } catch { /* cai no fallback de env */ }
  const envKey = process.env.ANTHROPIC_API_KEY;
  if (envKey) return { apiKey: envKey, model: DEFAULT_ANTHROPIC_MODEL, source: 'env' };
  return null;
}

/** A chave do Resend, conferida em duas tentativas.
 *
 *  A primeira é a lista de domínios: é a consulta mais barata que existe lá,
 *  não envia nada, e devolve justamente o que a tela precisa mostrar - de quais
 *  domínios esta conta pode enviar, e quais já estão verificados. Sem domínio
 *  verificado, o Resend só entrega para o e-mail do dono da conta, e é melhor a
 *  tela dizer isso antes de a régua começar a disparar.
 *
 *  Só que chave do Resend tem alcance: a de **acesso de envio** - a que a
 *  maioria cria - não enxerga domínio nenhum, e responde 401 ali. Recusá-la
 *  seria dizer "chave inválida" para uma chave que envia perfeitamente. Então a
 *  segunda tentativa bate na porta do envio com um corpo vazio: chave boa volta
 *  com erro de validação (falta destinatário), chave ruim volta com 401. Nada é
 *  enviado nos dois casos. */
export async function validateResendKey(apiKey: string): Promise<{
  ok: boolean;
  dominios?: { nome: string; situacao: string; verificado: boolean }[];
  /** A chave envia, mas não lista domínios: é uma chave de acesso de envio. */
  somenteEnvio?: boolean;
  error?: string;
}> {
  const chave = (apiKey ?? '').trim();
  if (!chave) return { ok: false, error: 'Chave ausente.' };
  try {
    const res = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${chave}` },
    });
    if (res.status === 401 || res.status === 403) {
      const envia = await chavePodeEnviar(chave);
      if (envia.ok) return { ok: true, dominios: [], somenteEnvio: true };
      return { ok: false, error: envia.error ?? 'Chave inválida ou revogada.' };
    }
    const corpo: any = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, error: corpo?.message ?? `Falha na validação (HTTP ${res.status}).` };
    }
    const lista: any[] = Array.isArray(corpo?.data) ? corpo.data : [];
    return {
      ok: true,
      dominios: lista.map(d => ({
        nome: String(d?.name ?? ''),
        situacao: String(d?.status ?? ''),
        verificado: String(d?.status ?? '').toLowerCase() === 'verified',
      })).filter(d => d.nome),
    };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com o Resend.' };
  }
}

/** Bate na porta do envio sem enviar nada: corpo vazio é recusado pela
 *  validação deles, e o que interessa aqui é justamente *qual* recusa vem. */
async function chavePodeEnviar(chave: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (res.status === 401 || res.status === 403) {
      const corpo: any = await res.json().catch(() => null);
      return { ok: false, error: corpo?.message ?? 'Chave inválida ou revogada.' };
    }
    // Qualquer outra resposta veio de uma chave autenticada: 422 e 400 são a
    // validação reclamando do corpo vazio, que é o que se queria.
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Sem conexão com o Resend.' };
  }
}

// ── Cartesia: a voz principal da narração ──────────────────────────────────
/** Identificador da Cartesia no cofre. */
export const CARTESIA_KEY = 'cartesia';
/** A versão da API da Cartesia que o portal fala. */
export const CARTESIA_VERSAO = '2026-08-14';

/** A chave da Cartesia vale se a API devolve a voz da casa com ela: confere a
 *  chave e a voz numa ida só. */
export async function validateCartesiaKey(apiKey: string, vozId: string): Promise<{ ok: boolean; error?: string }> {
  if (!apiKey || !apiKey.trim()) return { ok: false, error: 'Chave ausente.' };
  try {
    const r = await fetch(`https://api.cartesia.ai/voices/${encodeURIComponent(vozId)}`, {
      headers: { Authorization: `Bearer ${apiKey.trim()}`, 'Cartesia-Version': CARTESIA_VERSAO },
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status === 401 || r.status === 403) return { ok: false, error: 'A Cartesia recusou a chave.' };
    if (r.status === 404) return { ok: false, error: 'A chave vale, mas a voz da casa não foi encontrada nesta conta.' };
    if (!r.ok) return { ok: false, error: `A Cartesia respondeu ${r.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'A Cartesia não respondeu. Tente de novo.' };
  }
}
