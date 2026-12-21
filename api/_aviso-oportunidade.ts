// ─────────────────────────────────────────────────────────────────────────────
//  O aviso de oportunidade nova, para quem está na lista "Nova oportunidade" das
//  Configurações: por e-mail, sempre, e no WhatsApp de quem tem o celular no
//  cadastro. Um só caminho para o cadastro à mão e para o lead do LinkedIn.
//
//  Nada aqui derruba quem chamou: sem Evolution, sem celular ou com o envio
//  recusado, a oportunidade já está no funil, e a falha fica no log.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import { telefoneValido } from '../src/lib/mascaras.js';
import { botaoEmail, enderecoDoPortal, fichaEmail, notifyEmail, textoEmail } from './_email.js';
import { configEvolution, enviarTexto, normalizarDestino } from './_evolution.js';
import { mensagemDeOportunidadeNova } from './_whatsapp-mensagens.js';

export interface OportunidadeNova {
  id: string; empresa: string; contato: string | null; origem: string | null; interesse?: string | null;
}

/** O celular do cadastro, no formato da Evolution. Nulo quando falta ou não vale. */
export function destinoDoCadastro(dados: unknown): string | null {
  try {
    const celular = String((JSON.parse(String(dados ?? '{}')) as Record<string, unknown>)?.celular ?? '').trim();
    return telefoneValido(celular) ? normalizarDestino(celular) : null;
  } catch { return null; }
}

/** `autor` é quem cadastrou à mão: ele já sabe, e fica de fora. Sem autor, a leva
 *  veio do LinkedIn. Várias de uma vez viram um aviso só. */
export async function avisarOportunidadeNova(
  db: Client, novas: OportunidadeNova[], autor: { id: string | null; nome: string | null } | null = null,
): Promise<void> {
  if (!novas.length) return;
  try {
    const r = await db.execute({
      sql: `SELECT u.email, c.dados FROM nova_oportunidade_notificacoes n
            JOIN usuarios u ON u.id = n.usuario_id
            LEFT JOIN usuarios_cadastro c ON c.usuario_id = u.id
            WHERE u.ativo = 1 AND u.id <> ?`,
      args: [autor?.id ?? ''],
    });
    if (!r.rows.length) return;
    const link = `${enderecoDoPortal()}/oportunidades${novas.length === 1 ? `/${novas[0].id}` : ''}`;
    await Promise.all([
      porEmail(db, r.rows.map(u => String(u.email)), novas, autor, link),
      porWhatsapp(db, r.rows.map(u => destinoDoCadastro(u.dados)), novas, autor, link),
    ]);
  } catch (e) {
    console.error('[oportunidade] aviso:', (e as Error).message);
  }
}

async function porEmail(
  db: Client, emails: string[], novas: OportunidadeNova[], autor: { nome: string | null } | null, link: string,
) {
  const [uma] = novas;
  const um = novas.length === 1;
  const abertura = autor ? `${autor.nome ?? 'Alguém'} cadastrou uma oportunidade no funil.`
    : um ? 'Um lead do LinkedIn acabou de entrar no funil.' : `${novas.length} leads do LinkedIn entraram no funil.`;
  const assunto = autor ? `Nova oportunidade: ${uma.empresa}`
    : um ? `Novo lead do LinkedIn: ${uma.empresa}` : `${novas.length} novos leads do LinkedIn`;
  const corpo = textoEmail(abertura)
    + fichaEmail(novas.slice(0, 20).map((n): [string, string] => [n.contato ?? 'Contato', n.empresa]))
    + botaoEmail(um ? 'Abrir a oportunidade' : 'Abrir o funil', link);
  await Promise.all(emails.map(e => notifyEmail(db, e, assunto, corpo, autor ? 'nova_oportunidade' : 'lead_linkedin',
    { rodape: 'Você recebe este aviso porque acompanha as novas oportunidades do funil.' })
    .catch(erro => console.error('[oportunidade] e-mail:', (erro as Error).message))));
}

async function porWhatsapp(
  db: Client, numeros: (string | null)[], novas: OportunidadeNova[], autor: { nome: string | null } | null, link: string,
) {
  // Duas contas da mesma pessoa têm o mesmo celular, e ele toca uma vez só.
  const destinos = [...new Set(numeros.filter((n): n is string => !!n))];
  if (!destinos.length) return;
  try {
    const cfg = await configEvolution(db);
    if (!cfg) return;
    const texto = mensagemDeOportunidadeNova({ novas, autor: autor ? autor.nome ?? 'alguém do time' : null, link });
    const envios = await Promise.all(destinos.map(d => enviarTexto(cfg, d, texto)));
    for (const e of envios) if (!e.ok) console.error('[whatsapp] aviso de oportunidade recusado:', e.erro);
  } catch (e) {
    console.error('[whatsapp] aviso de oportunidade falhou:', (e as Error).message);
  }
}
