// Casos de teste dos leads do LinkedIn (`api/_linkedin.ts`), num SQLite de
// verdade e com um LinkedIn de mentira: nada sai desta máquina.
//
//   node scripts/test-linkedin.mjs
//
// Cobre o que quebra calado: a volta da autorização sem sessão, o lead repetido,
// o que vai em cada campo da oportunidade, o aviso forjado e o acesso vencido.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { createClient } from '@libsql/client';
import { build } from 'esbuild';

process.env.APP_ENCRYPTION_KEY = randomBytes(16).toString('hex');
process.env.PORTAL_URL = 'https://portal.teste';
delete process.env.RESEND_API_KEY;

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const temp = join(raiz, 'node_modules', '.teste-linkedin');
mkdirSync(temp, { recursive: true });
try {
  writeFileSync(join(temp, 'entrada.ts'), [
    `export * as L from ${JSON.stringify(join(raiz, 'api/_linkedin.ts'))};`,
    `export * as H from ${JSON.stringify(join(raiz, 'api/_admin-handler.ts'))};`,
    `export * as C from ${JSON.stringify(join(raiz, 'api/_credentials.ts'))};`,
  ].join('\n'));
  await build({
    absWorkingDir: raiz, entryPoints: [join(temp, 'entrada.ts')], outfile: join(temp, 'linkedin.mjs'),
    bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent',
  });
  await rodar(await import(pathToFileURL(join(temp, 'linkedin.mjs')).href));
} finally {
  rmSync(temp, { recursive: true, force: true });
}

async function rodar({ L, H, C }) {
  // Em arquivo, e não em memória: a transação abre outra conexão, e o banco em
  // memória é de uma só.
  const pasta = mkdtempSync(join(tmpdir(), 'teste-linkedin-'));
  const db = createClient({ url: `file:${join(pasta, 'teste.db')}` });
  await H.ensureAdminSchema(db);
  console.error = () => { /* as recusas de propósito encheriam a saída */ };
  let falhas = 0;
  const eq = (nome, obtido, esperado) => {
    if (JSON.stringify(obtido) === JSON.stringify(esperado)) { console.log(`  ok     ${nome}`); return; }
    falhas++;
    console.log(`  FALHA  ${nome}: obtido=${JSON.stringify(obtido)} esperado=${JSON.stringify(esperado)}`);
  };
  const titulo = t => console.log(`\n${t}`);
  const DIA = 86_400_000;
  const um = async (sql, args = []) => (await db.execute({ sql, args })).rows[0];
  const admin = { id: 'm', email: 'm@x.com', nome: 'M', foto_url: null, papel: 'master' };
  await db.execute("INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em) VALUES ('m','m@x.com','M','master',1,'2026-01-01')");
  const post = async (action, extra = {}) => H.handleAdminData('POST', new URLSearchParams(), { action, ...extra }, db, admin);
  const get = async action => (await H.handleAdminData('GET', new URLSearchParams({ action }), {}, db, admin)).body;

  // ── O LinkedIn de mentira ────────────────────────────────────────────────
  const ANUNCIOS = 'urn:li:sponsoredAccount:1', PAGINA = 'urn:li:organization:2', DE_FORA = 'urn:li:sponsoredAccount:99';
  const FORM = {
    name: 'Diagnóstico gratuito',
    content: { questions: [
      ...['FIRST_NAME', 'LAST_NAME', 'EMAIL', 'WORK_EMAIL', 'PHONE_NUMBER', 'COMPANY_NAME', 'JOB_TITLE', 'CITY', 'STATE', 'COUNTRY', 'GENDER', 'INDUSTRY']
        .map((predefinedField, i) => ({ questionId: i + 1, predefinedField, name: predefinedField, question: { localized: { en_US: predefinedField } } })),
      { questionId: 50, name: 'q', question: { localized: { pt_BR: 'O que você procura?' } },
        questionDetails: { multipleChoiceQuestionDetails: { options: [
          { id: 0, text: { localized: { pt_BR: 'BI' } } }, { id: 1, text: { localized: { pt_BR: 'Automação' } } }] } } },
    ] },
  };
  const texto = (questionId, answer) => ({ questionId, answerDetails: { textQuestionAnswer: { answer } } });
  const lead = (id, quando, extra = {}) => ({
    id, submittedAt: quando, testLead: false, leadType: 'SPONSORED', owner: { sponsoredAccount: ANUNCIOS },
    versionedLeadGenFormUrn: 'urn:li:versionedLeadGenForm:(urn:li:leadGenForm:7,1)',
    leadMetadataInfo: { sponsoredLeadMetadataInfo: { campaign: { name: 'Campanha X' } } },
    formResponse: { answers: [
      texto(1, 'Ana'), texto(2, 'Souza'), texto(3, 'ana@pessoal.com'), texto(4, 'ana@acme.com'), texto(5, '+55 31 98244-0323'),
      texto(6, 'Acme  Ltda'), texto(7, 'Diretora'), texto(8, 'Belo Horizonte'), texto(9, 'Minas Gerais'), texto(10, 'br'),
      texto(11, 'F'), texto(12, 'Varejo'), { questionId: 50, answerDetails: { multipleChoiceAnswer: { options: [0, 1] } } },
    ] }, ...extra,
  });
  const mundo = { leads: [], chamadas: [], trocas: [], expires: 60 * 86_400, refresh: null, formulario: 200, status: 200, zaps: [], emails: [], zapCaido: false };
  const json = (corpo, status = 200, cab = {}) => new Response(corpo == null ? null : JSON.stringify(corpo), { status, headers: cab });
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    mundo.chamadas.push(`${init.method ?? 'GET'} ${u}`);
    if (u.startsWith('https://www.linkedin.com/oauth/v2/accessToken')) {
      const c = new URLSearchParams(init.body);
      mundo.trocas.push(Object.fromEntries(c));
      if (c.get('code') === 'ruim') return json({ error: 'invalid_request' }, 400);
      return json({ access_token: `acesso-${mundo.trocas.length}`, expires_in: mundo.expires, ...(mundo.refresh ? { refresh_token: mundo.refresh } : {}) });
    }
    if (u.startsWith('https://zap.teste/')) {
      const { number, text } = JSON.parse(init.body);
      mundo.zaps.push({ number, text });
      return mundo.zapCaido ? json({}, 500) : json({ ok: true });
    }
    if (u.startsWith('https://api.resend.com/')) { mundo.emails.push(JSON.parse(init.body)); return json({ id: 'e' }); }
    if (!u.startsWith('https://api.linkedin.com/rest/')) throw new Error(`chamada inesperada: ${u}`);
    if (mundo.status !== 200) return json({ message: 'não' }, mundo.status);
    const h = init.headers;
    if (!/^Bearer acesso-/.test(h.Authorization) || !/^\d{6}$/.test(h['LinkedIn-Version']) || h['X-Restli-Protocol-Version'] !== '2.0.0') return json({}, 400);
    if (u.includes('/adAccountUsers')) return json({ elements: [{ account: ANUNCIOS }, { account: ANUNCIOS }] });
    if (u.includes('/organizationAcls')) return json({ elements: [{ organization: PAGINA, role: 'ADMINISTRATOR' }] });
    if (u.includes('/adAccounts/1')) return json({ name: 'Anúncios da casa' });
    if (u.includes('/organizations/2')) return json({ localizedName: 'Casa' });
    if (u.includes('/leadForms/7')) return json(FORM, mundo.formulario);
    if (u.endsWith('/leadNotifications')) return json(null, 201, { 'x-restli-id': '55' });
    if (u.includes('/leadNotifications/')) return json(null, 204);
    const um1 = /leadFormResponses\/([\w-]+)$/.exec(u);
    if (um1) { const l = mundo.leads.find(x => x.id === um1[1]); return l ? json(l) : json({}, 404); }
    if (u.includes('/leadFormResponses?')) {
      const q = new URL(u).searchParams;
      const tipo = /leadType:(\w+)/.exec(q.get('leadType'))[1];
      const dono = /:(urn:li:\w+:\d+)\)/.exec(q.get('owner'))[1];
      const todos = mundo.leads.filter(l => l.leadType === tipo && Object.values(l.owner)[0] === dono);
      const i = Number(q.get('start'));
      return json({ elements: todos.slice(i, i + Number(q.get('count'))), paging: { total: todos.length } });
    }
    return json({}, 404);
  };

  const porta = async (etapa, busca, { method = 'GET', body } = {}) => {
    const r = { status: 200, corpo: null, cab: {} };
    const res = {
      setHeader: (k, v) => { r.cab[k] = v; return res; }, status: s => { r.status = s; return res; },
      json: b => { r.corpo = b; return res; }, end: () => res,
    };
    await L.portaDoLinkedin(db, etapa, new URLSearchParams(busca), { method, body, headers: {} }, res);
    return r;
  };

  titulo('1. As chaves');
  eq('sem nada, a tela sabe que falta', (await get('linkedin_config')).tem_app, false);
  eq('não conecta sem as chaves', (await post('linkedin_conectar')).status, 400);
  eq('sem o segredo não grava', (await post('save_linkedin_app', { client_id: 'abc' })).status, 400);
  const salvo = await post('save_linkedin_app', { client_id: 'abc', client_secret: 'muito-secreto' });
  eq('grava', salvo.status, 200);
  eq('o segredo não volta para a tela', JSON.stringify(await get('linkedin_config')).includes('muito-secreto'), false);
  const linha = await um("SELECT valor, meta FROM integration_credentials WHERE chave = 'linkedin_app'");
  eq('nem fica legível no banco', `${linha.valor}${linha.meta}`.includes('muito-secreto'), false);
  eq('nem na auditoria', JSON.stringify((await db.execute('SELECT * FROM auditoria')).rows).includes('muito-secreto'), false);

  titulo('2. A autorização');
  const pedir = async () => new URL((await post('linkedin_conectar')).body.url).searchParams;
  const p = await pedir();
  eq('volta para o endereço do portal', p.get('redirect_uri'), 'https://portal.teste/api/linkedin/retorno');
  eq('pede a permissão dos leads', p.get('scope').split(' ').includes('r_marketing_leadgen_automation'), true);
  const voltou = r => new URL(r.cab.Location).searchParams.get('linkedin');
  eq('estado inventado não entra', voltou(await porta('retorno', { code: 'x', state: 'f'.repeat(48) })), 'erro');
  eq('nem estado vazio', voltou(await porta('retorno', { code: 'x' })), 'erro');
  eq('e nada foi trocado', mundo.trocas.length, 0);
  await porta('retorno', { error: 'unauthorized_scope_error', state: p.get('state') });
  eq('permissão que falta é explicada', /Lead Sync API/.test((await get('linkedin_config')).erro), true);
  const p2 = await pedir();
  eq('a tela sabe que a autorização está aberta', (await get('linkedin_config')).pendente, true);
  eq('a volta certa conecta', voltou(await porta('retorno', { code: 'bom', state: p2.get('state') })), 'ok');
  eq('a troca leva o segredo e o mesmo endereço', [mundo.trocas[0].client_secret, mundo.trocas[0].redirect_uri], ['muito-secreto', p.get('redirect_uri')]);
  eq('o mesmo estado não serve de novo', voltou(await porta('retorno', { code: 'bom', state: p2.get('state') })), 'erro');
  eq('conectado, e sem erro velho', await get('linkedin_config').then(c => [c.conectado, c.erro, c.pendente]), [true, null, false]);

  titulo('3. As contas');
  eq('lista sem repetir, com nome', (await get('linkedin_contas')).contas.map(c => `${c.tipo}:${c.nome}`), ['anuncios:Anúncios da casa', 'pagina:Casa']);
  eq('conta que não é da pessoa não entra', (await post('linkedin_escolher', { contas: [DE_FORA] })).status, 400);
  const agora = Date.now();
  mundo.leads = [lead('velho-1', agora - 60 * DIA), lead('mes-1', agora - 10 * DIA), lead('novo-1', agora - 1000)];
  const esc = await post('linkedin_escolher', { contas: [ANUNCIOS, PAGINA], desde: '30' });
  eq('entram os do período escolhido', [esc.status, esc.body.novos, esc.body.total], [200, 2, 2]);
  eq('o LinkedIn vai avisar na hora', esc.body.na_hora, true);

  titulo('4. A oportunidade');
  const o = await um("SELECT * FROM oportunidades WHERE id = (SELECT oportunidade_id FROM linkedin_leads WHERE resposta_id = 'novo-1')");
  eq('contato', [o.empresa, o.contato_nome, o.contato_cargo, o.contato_email, o.contato_telefone],
    ['Acme Ltda', 'Ana Souza', 'Diretora', 'ana@acme.com', '(31) 98244-0323']);
  eq('lugar e origem', [o.cidade, o.estado, o.pais, o.origem], ['Belo Horizonte', 'MG', 'Brasil', 'LinkedIn']);
  eq('o resto nas observações', o.observacoes.split('\n'), ['- Formulário: Diagnóstico gratuito', '- Campanha: Campanha X',
    '- Veio de: Anúncio', '- O que você procura?: BI, Automação', '- Outro e-mail: ana@pessoal.com', '- Setor: Varejo']);
  const entrada = Number((await um('SELECT id FROM status_configs WHERE ativo = 1 ORDER BY COALESCE(is_entrada, 0) DESC, ordem LIMIT 1')).id);
  const quadro = (await get('board')).submissions;
  eq('aparece no quadro, na etapa de entrada', quadro.filter(s => Number(s.current_status_id) === entrada).length, 2);

  titulo('5. Sem repetir');
  eq('outra leitura não traz de novo', (await post('linkedin_sincronizar')).body.novos, 0);
  await post('delete_submission', { id: o.id });
  eq('nem o que foi excluído do funil', (await post('linkedin_sincronizar')).body.novos, 0);
  mundo.leads.push(...Array.from({ length: 230 }, (_, i) => lead(`lote-${i}`, agora + i)));
  eq('mais de uma página entra inteira', (await post('linkedin_sincronizar')).body.novos, 230);
  mundo.leads.push(lead('teste-1', agora + 500, { testLead: true }));
  await post('linkedin_sincronizar');
  eq('lead de teste entra marcado', (await um("SELECT empresa FROM oportunidades WHERE id = (SELECT oportunidade_id FROM linkedin_leads WHERE resposta_id = 'teste-1')")).empresa, '[TESTE] Acme Ltda');
  mundo.leads.push(lead('sem-form', agora + 600, { versionedLeadGenFormUrn: 'urn:li:versionedLeadGenForm:(urn:li:leadGenForm:8,1)' }));
  eq('sem o formulário, espera em vez de gravar às cegas', (await post('linkedin_sincronizar')).body.novos, 0);
  eq('e a tela diz', /Anúncios da casa/.test((await get('linkedin_config')).erro), true);
  mundo.leads.pop();
  eq('resolvido, o erro sai', (await post('linkedin_sincronizar')).body.erro, null);

  titulo('6. O aviso na hora');
  const chave = JSON.parse((await um("SELECT meta FROM integration_credentials WHERE chave = 'linkedin_app'")).meta).chave_aviso;
  const codigo = '890e4665-4dfe-4ab1-b689-ed553bceeed0';
  eq('a conferência do LinkedIn', (await porta('aviso', { chave, challengeCode: codigo })).corpo,
    { challengeCode: codigo, challengeResponse: createHmac('sha256', 'muito-secreto').update(codigo).digest('hex') });
  eq('não assina outro texto', (await porta('aviso', { chave, challengeCode: 'hmacsha256={}' })).status, 400);
  eq('sem a chave, nada', (await porta('aviso', { chave: 'x', challengeCode: codigo })).status, 404);
  const total = async () => Number((await um('SELECT COUNT(*) n FROM linkedin_leads')).n);
  const avisar = (id, extra = {}) => porta('aviso', { chave }, { method: 'POST', body: { leadGenFormResponse: `urn:li:leadGenFormResponse:${id}`, leadAction: 'CREATED', ...extra } });
  const antes = await total();
  mundo.leads.push(lead('aviso-1', Date.now()));
  await avisar('aviso-1'); await avisar('aviso-1');
  eq('o lead avisado entra uma vez só', await total() - antes, 1);
  await avisar('nao-existe');
  await avisar('../adAccounts/1');
  mundo.leads.push(lead('alheio', Date.now(), { owner: { sponsoredAccount: DE_FORA } }));
  await avisar('alheio');
  eq('inventado, torto ou de outra conta não entra', await total() - antes, 1);

  titulo('7. As notificações do portal');
  const avisos = (await get('inbox')).itens.filter(i => i.tipo === 'lead');
  eq('o lead novo avisa', avisos.some(i => i.chave === 'lead:aviso-1' && i.alvo), true);
  eq('o antigo, trazido depois, não', avisos.some(i => i.chave === 'lead:mes-1'), false);
  eq('dá para marcar como lido', (await post('marcar_inbox_lido', { chaves: ['lead:aviso-1'] })).body.lidas, 1);

  titulo('8. O aviso ao comercial, por e-mail e WhatsApp');
  await C.saveIntegrationCredential(db, 'evolution', 'chave', { url: 'https://zap.teste', instancia: 'casa' });
  process.env.RESEND_API_KEY = 'teste'; process.env.RESEND_FROM_EMAIL = 'portal@x.com';
  const pessoa = async (id, celular, ativo = 1) => {
    await db.execute({ sql: "INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em) VALUES (?,?,?,'membro',?,'2026-01-01')", args: [id, `${id}@x.com`, id, ativo] });
    if (celular) await db.execute({ sql: "INSERT INTO usuarios_cadastro (usuario_id, dados, atualizado_em) VALUES (?,?,'2026-01-01')", args: [id, JSON.stringify({ celular })] });
    return (await post('add_nova_oportunidade_notif', { usuario_id: id })).body.notificacao.tem_celular;
  };
  const cria = async (extra = {}) => {
    mundo.zaps = []; mundo.emails = [];
    const r = await post('create_submission', { empresa: 'Padaria *Sol*', contato_nome: 'Rita', contato_telefone: '31977776666', origem: 'Indicação', ...extra });
    return [r.status, mundo.zaps.length, mundo.emails.length];
  };
  eq('lista vazia não avisa ninguém', await cria(), [200, 0, 0]);
  eq('diz quem tem celular', [await pessoa('ana', '(31) 98888-7777'), await pessoa('beto', null), await pessoa('caio', '123'),
    await pessoa('ana2', '31988887777'), await pessoa('saiu', '31966665555', 0)], [true, false, false, true, true]);
  eq('o número não vai para a tela', JSON.stringify(await get('nova_oportunidade_notifs')).includes('8888'), false);
  eq('cadastro à mão: um WhatsApp por número, e-mail a cada ativo', await cria(), [200, 1, 4]);
  const zap = mundo.zaps[0];
  eq('com o DDI', zap.number, '5531988887777');
  eq('diz a empresa, o contato, a origem e quem cadastrou', ['🏢 Padaria Sol', 'Rita', 'Indicação', 'Cadastrada por M', 'https://portal.teste/oportunidades/'].every(t => zap.text.includes(t)), true);
  eq('o link para chamar o contato', zap.text.includes('💬 Chamar no WhatsApp: https://wa.me/5531977776666'), true);
  mundo.zaps = []; mundo.emails = [];
  await post('create_submission', { empresa: 'Mercado Lua', contato_nome: 'Lia', contato_cargo: 'Sócia', contato_email: 'lia@lua.com',
    contato_telefone: '123', briefing: '**Quer** um portal\n- 3 lojas\n- [ ] ver o ERP' });
  const zap2 = mundo.zaps[0].text;
  eq('o briefing em lista, sem as marcas', ['👤 Lia, Sócia', '📋 *Briefing*', '• Quer um portal', '• 3 lojas', '• ver o ERP', '✉️ lia@lua.com'].every(t => zap2.includes(t)), true);
  eq('telefone que não vale não vira link', zap2.includes('wa.me'), false);
  eq('sem telefone que vale, o e-mail fica sem o botão', mundo.emails.length > 0 && !mundo.emails.some(e => JSON.stringify(e).includes('wa.me')), true);
  mundo.zaps = []; mundo.emails = [];
  await post('add_nova_oportunidade_notif', { usuario_id: 'm' });
  eq('quem cadastrou fica de fora', await cria(), [200, 1, 4]);
  const etapa = Number((await db.execute("INSERT INTO status_configs (nome, cor, ordem, ativo, is_conversion) VALUES ('Ganha', '#000000', 99, 1, 1)")).lastInsertRowid);
  eq('lançada já vendida não avisa', await cria({ status_id: etapa }), [200, 0, 0]);
  mundo.zapCaido = true;
  eq('WhatsApp fora do ar não impede o cadastro', (await cria())[0], 200);
  mundo.zapCaido = false; mundo.zaps = []; mundo.emails = [];
  mundo.leads.push(lead('aviso-2', Date.now()));
  await avisar('aviso-2');
  eq('o lead do LinkedIn avisa também', [mundo.zaps.length, mundo.zaps[0].text.startsWith('🎯 *Novo lead do LinkedIn*'), mundo.emails.length], [1, true, 5]);
  console.log(`\n${mundo.zaps[0].text}\n`);
  eq('com as respostas do formulário no briefing', mundo.zaps[0].text.includes('📋 *Briefing*'), true);
  mundo.zaps = [];
  mundo.leads.push(lead('leva-1', Date.now()), lead('leva-2', Date.now()), lead('velho-1', Date.now() - 20 * DIA));
  await post('linkedin_sincronizar');
  eq('a leva vira uma mensagem, sem os antigos', [mundo.zaps.length, mundo.zaps[0].text.split('\n')[0]], [1, '🎯 *2 novos leads do LinkedIn*']);
  console.log(`\n${zap.text}\n`);
  delete process.env.RESEND_API_KEY;

  titulo('9. O acesso no fim');
  const vencer = async (ms, acesso) => {
    await db.execute({ sql: "UPDATE integration_credentials SET meta = ? WHERE chave = 'linkedin_token'",
      args: [JSON.stringify({ expira_em: new Date(Date.now() + ms).toISOString(), renova: acesso })] });
  };
  eq('longe do fim, sem aviso', avisos.some(i => i.chave.startsWith('linkedin:')), false);
  await vencer(3 * DIA, false);
  eq('perto do fim, avisa quem cuida', (await get('inbox')).itens.some(i => i.titulo === 'O acesso ao LinkedIn está vencendo'), true);
  await vencer(-1000, false);
  eq('vencido, a tela mostra', await get('linkedin_config').then(c => [c.conectado, c.vencido]), [false, true]);
  eq('e não chama o LinkedIn à toa', (await post('linkedin_sincronizar')).status, 400);
  mundo.refresh = 'renova-1';
  await porta('retorno', { code: 'bom', state: (await pedir()).get('state') });
  eq('conectar de novo mantém as contas', (await get('linkedin_config')).contas.length, 2);
  await vencer(3 * DIA, true);
  mundo.refresh = null;
  await post('linkedin_sincronizar');
  eq('com renovação, ele se renova sozinho', [mundo.trocas.at(-1).grant_type, mundo.trocas.at(-1).refresh_token], ['refresh_token', 'renova-1']);
  mundo.status = 403;
  eq('recusa vira recado, e não silêncio', /Lead Sync API/.test((await post('linkedin_sincronizar')).body.erro), true);
  mundo.status = 200;

  titulo('10. Remover');
  mundo.chamadas = [];
  eq('remove', (await post('remove_linkedin')).status, 200);
  eq('tira os avisos do LinkedIn', mundo.chamadas.some(c => c.startsWith('DELETE') && c.endsWith('/leadNotifications/55')), true);
  eq('as credenciais saem', Number((await um("SELECT COUNT(*) n FROM integration_credentials WHERE chave LIKE 'linkedin%'")).n), 0);
  eq('as oportunidades ficam', await total() > 200, true);
  await db.execute("INSERT INTO papel_permissoes_meta (papel, atualizado_em) VALUES ('membro', '2026-01-01')");
  await db.execute("INSERT INTO papel_permissoes (papel, chave) VALUES ('membro', 'oportunidades:ver')");
  const membro = { id: 'z', email: 'z@x.com', nome: 'Z', foto_url: null, papel: 'membro' };
  eq('membro sem a permissão não alcança', (await H.handleAdminData('GET', new URLSearchParams({ action: 'linkedin_config' }), {}, db, membro)).status, 403);

  db.close();
  // O Windows pode segurar o arquivo por mais um instante: fica para a limpeza dele.
  try { rmSync(pasta, { recursive: true, force: true }); } catch { /* temporário */ }
  console.log(falhas ? `\n${falhas} caso(s) falharam.` : '\nOK - todos os casos passaram.');
  if (falhas) process.exitCode = 1;
}
