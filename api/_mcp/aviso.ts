// ─────────────────────────────────────────────────────────────────────────────
//  O aviso de quem acabou de ganhar o acesso à IA, com o passo a passo: por
//  e-mail, sempre, e no WhatsApp de quem tem o número no cadastro.
//
//  O e-mail vai completo, e não só com um link para o Perfil: a configuração acontece em
//  outro aplicativo, com o e-mail aberto do lado. Os nomes dos menus são os da
//  documentação de cada aplicativo, conferidos em 12/2026.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import {
  botaoEmail, enderecoDoPortal, esc, notaEmail, notifyEmail, passosEmail, textoEmail, trechoEmail,
} from '../_email.js';
import { comandoDoClaudeCode } from '../../src/lib/conectarIa.js';
import { telefoneValido } from '../../src/lib/mascaras.js';
import { configEvolution, enviarTexto, normalizarDestino } from '../_evolution.js';
import { mensagemDeIaLiberada } from '../_whatsapp-mensagens.js';

const b = (t: string) => `<strong style="color:#121316">${esc(t)}</strong>`;

/** O corpo, separado do envio para dar para ver sem mandar. */
export function corpoDoAvisoDeIa(nome: string, quemLiberou: string | null): string {
  const portal = enderecoDoPortal();
  const endereco = `${portal}/api/mcp`;
  const cursor = JSON.stringify({ mcpServers: { 'portal-sheep': { url: endereco } } }, null, 2);
  const primeiro = nome.trim().split(/\s+/)[0] ?? '';

  return textoEmail(`Olá${primeiro ? `, ${primeiro}` : ''}. ${quemLiberou ? `${quemLiberou} liberou` : 'Foi liberado'} o seu acesso à IA do Portal Sheep. `
      + 'Com ele, o seu aplicativo de IA consulta e atualiza projetos e tarefas do portal, com as mesmas permissões que você já tem.')
    + textoEmail('Para configurar, use este endereço no seu aplicativo:')
    + trechoEmail(endereco)
    + passosEmail('Claude, no site ou no computador', [
      `Abra ${b('claude.ai/customize/connectors')}, a página de conectores do Claude.`,
      `Clique em ${b('+ Add')} e depois em ${b('Add custom connector')} (adicionar conector personalizado).`,
      `Cole o endereço acima, clique em ${b('Continue')}, confira se a forma de entrar é ${b('OAuth')} e clique em ${b('Add')}.`,
      `Clique em ${b('Connect')}. O portal abre no navegador: entre com a sua conta e confirme em ${b('Conectar')}.`,
      `Na conversa, ligue o conector no botão ${b('+')}, em ${b('Connectors')}.`,
    ], 'Em conta de empresa (Team ou Enterprise), só o dono da organização adiciona o conector. Se ele já estiver na sua lista, basta clicar em Connect.')
    + passosEmail('Claude Code', [
      'No terminal, rode o comando abaixo uma vez só.',
      `Abra o Claude Code, digite ${b('/mcp')}, escolha ${b('portal-sheep')} e a opção de entrar.`,
      `O portal abre no navegador: entre com a sua conta e confirme em ${b('Conectar')}.`,
    ])
    + trechoEmail(comandoDoClaudeCode(endereco))
    + passosEmail('Cursor', [
      `Abra o arquivo ${b('.cursor/mcp.json')}, que fica na sua pasta de usuário. Se não existir, crie.`,
      'Cole o conteúdo abaixo. Se o arquivo já tiver outros servidores, acrescente só o portal-sheep à lista.',
      `Reinicie o Cursor e entre quando ele pedir. No portal, confirme em ${b('Conectar')}.`,
    ])
    + trechoEmail(cursor)
    + textoEmail('Para testar, pergunte à IA: "Quais são as minhas tarefas no Portal Sheep?"')
    + botaoEmail('Abrir o meu Perfil', `${portal}/perfil`)
    + notaEmail('No Perfil, em Conectar IA, ficam o endereço, o comando e os aplicativos conectados, que você pode desconectar quando quiser. Se o portal já estiver aberto, recarregue a página para o bloco aparecer.')
    + notaEmail('O que a IA fizer sai assinado por você. Confira antes de confirmar uma alteração.');
}

/** O que houve com o aviso no WhatsApp: `null` quando não havia como mandar (sem
 *  celular no cadastro, ou sem a Evolution), e o motivo quando não saiu. */
interface AvisoNoWhatsapp { whatsapp: boolean | null; motivo?: string }

/** No WhatsApp, pelo número da casa. */
async function avisarNoWhatsapp(
  db: Client, pessoa: { id: string; nome: string }, quemLiberou: string | null,
): Promise<AvisoNoWhatsapp> {
  try {
    const r = await db.execute({ sql: 'SELECT dados FROM usuarios_cadastro WHERE usuario_id = ?', args: [pessoa.id] });
    const dados = JSON.parse(String(r.rows[0]?.dados ?? '{}')) as Record<string, unknown>;
    const celular = String(dados.celular ?? '').trim();
    const cfg = celular ? await configEvolution(db) : null;
    if (!cfg) return { whatsapp: null };
    const destino = telefoneValido(celular) ? normalizarDestino(celular) : null;
    if (!destino) return { whatsapp: false, motivo: 'O número do cadastro está errado.' };
    const portal = enderecoDoPortal();
    const endereco = `${portal}/api/mcp`;
    const envio = await enviarTexto(cfg, destino, mensagemDeIaLiberada({
      nome: pessoa.nome, quemLiberou, endereco, comando: comandoDoClaudeCode(endereco), perfil: `${portal}/perfil`,
    }));
    if (!envio.ok) console.error('[whatsapp] aviso da IA recusado:', envio.erro);
    return envio.ok ? { whatsapp: true } : { whatsapp: false, motivo: envio.erro };
  } catch (e) {
    console.error('[whatsapp] aviso da IA falhou:', (e as Error).message);
    return { whatsapp: false };
  }
}

/** Os dois avisos, juntos: um não espera o outro nem depende dele. */
export async function avisarIaLiberada(
  db: Client, pessoa: { id: string; nome: string; email: string }, quemLiberou: string | null,
): Promise<{ email: boolean } & AvisoNoWhatsapp> {
  const [email, zap] = await Promise.all([
    avisarPorEmail(db, pessoa, quemLiberou).then(r => r.ok, () => false),
    avisarNoWhatsapp(db, pessoa, quemLiberou),
  ]);
  return { email, ...zap };
}

function avisarPorEmail(db: Client, pessoa: { nome: string; email: string }, quemLiberou: string | null) {
  return notifyEmail(db, pessoa.email, 'Sua IA já pode acessar o Portal Sheep',
    corpoDoAvisoDeIa(pessoa.nome, quemLiberou), 'ia_liberada', {
      previa: 'Veja como conectar o Claude, o Claude Code ou o Cursor.',
      rodape: 'Você recebe este e-mail porque alguém da Sheep liberou a IA do portal para a sua conta.',
    });
}
