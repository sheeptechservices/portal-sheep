// Casos de teste do MCP das tarefas, contra um SQLite de verdade.
//
//   node scripts/test-mcp.mjs
//
// Cobre as três travas que não aparecem na tela: o OAuth (PKCE, código de uso
// único, rotação do refresh), o esconderijo (quem não tem o MCP não fica
// sabendo que ele existe) e a vitrine de ferramentas cortada pela permissão.
// Por último, um passeio pelas ferramentas de verdade, sobre o handler inteiro.
//
// Mesmo arranjo do `test-permissoes.mjs`: o TypeScript é empacotado pelo
// esbuild num arquivo temporário antes de rodar.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { createClient } from '@libsql/client';
import { build } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'dux-mcp-'));
const entrada = join(temp, 'entrada.ts');
const bundle = join(temp, 'mcp.mjs');

// O endereço do portal que o emissor e o metadado usam.
process.env.PORTAL_URL = 'https://portal.teste';
// O cofre das integrações só abre com uma chave: aqui, uma descartável.
process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('hex');

try {
  writeFileSync(entrada, [
    `export * as O from ${JSON.stringify(join(raiz, 'api/_mcp/oauth.ts'))};`,
    `export * as R from ${JSON.stringify(join(raiz, 'api/_mcp/protocolo.ts'))};`,
    `export * as F from ${JSON.stringify(join(raiz, 'api/_mcp/ferramentas.ts'))};`,
    `export * as H from ${JSON.stringify(join(raiz, 'api/_admin-handler.ts'))};`,
    `export * as P from ${JSON.stringify(join(raiz, 'api/_permissoes.ts'))};`,
    `export * as V from ${JSON.stringify(join(raiz, 'api/_visao-executiva.ts'))};`,
    `export * as C from ${JSON.stringify(join(raiz, 'api/_hub-cliente.ts'))};`,
    `export * as K from ${JSON.stringify(join(raiz, 'api/_credentials.ts'))};`,
    `export * as T from ${JSON.stringify(join(raiz, 'src/lib/mascaras.ts'))};`,
    `export * as D from ${JSON.stringify(join(raiz, 'src/lib/cadastro.ts'))};`,
  ].join('\n'));
  await build({
    absWorkingDir: raiz,
    entryPoints: [entrada],
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    logLevel: 'silent',
  });
  const M = await import(pathToFileURL(bundle).href);
  await rodar(M);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

async function rodar({ O, R, F, H, P, V, C, K, T, D }) {
  const db = createClient({ url: 'file::memory:' });
  await H.ensureAdminSchema(db);

  let falhas = 0;
  const eq = (nome, obtido, esperado) => {
    if (obtido === esperado) { console.log(`  ok     ${nome}`); return; }
    falhas++;
    console.log(`  FALHA  ${nome}: obtido=${String(obtido)} esperado=${String(esperado)}`);
  };
  const titulo = t => console.log(`\n${t}`);
  const recusa = async (promessa) => {
    try { await promessa; return 'passou'; } catch (e) { return e?.codigo ?? e?.message ?? 'erro'; }
  };

  const agora = new Date().toISOString();
  const pessoa = async (id, email, nome, papel, mcp) => {
    await db.execute({
      sql: `INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em, mcp_habilitado)
            VALUES (?,?,?,?,1,?,?)`,
      args: [id, email, nome, papel, agora, mcp ? 1 : 0],
    });
    return { id, email, nome, foto_url: null, papel };
  };
  const admin = await pessoa('u-admin', 'guilhermezaidan@wearedux.com', 'Gui', 'admin', false);
  const ana = await pessoa('u-ana', 'ana@wearedux.com', 'Ana Souza', 'membro', true);
  const bia = await pessoa('u-bia', 'bia@wearedux.com', 'Bia Lima', 'membro', false);
  const caio = await pessoa('u-caio', 'caio@wearedux.com', 'Caio', 'master', false);

  // ── OAuth ────────────────────────────────────────────────────────────────
  titulo('1. redirect_uri aceitos e recusados');
  eq('https', O.redirectAceito('https://claude.ai/api/mcp/auth_callback'), true);
  eq('http no localhost', O.redirectAceito('http://localhost:33418/callback'), true);
  eq('http no 127.0.0.1', O.redirectAceito('http://127.0.0.1:5000/cb'), true);
  eq('esquema de aplicativo', O.redirectAceito('cursor://anysphere.cursor-retrieval/oauth/callback'), true);
  eq('http fora do computador NÃO', O.redirectAceito('http://evil.com/cb'), false);
  eq('javascript: NÃO', O.redirectAceito('javascript:alert(1)'), false);
  eq('com fragmento NÃO', O.redirectAceito('https://a.com/cb#x'), false);

  titulo('2. Registro dinâmico');
  const volta = 'http://localhost:33418/callback';
  const cliente = await O.registrarCliente(db, { client_name: 'Claude Code', redirect_uris: [volta] });
  eq('devolve client_id', typeof cliente.client_id, 'string');
  eq('cliente público', cliente.token_endpoint_auth_method, 'none');
  eq('redirect ruim recusado', await recusa(O.registrarCliente(db, { redirect_uris: ['http://evil.com/cb'] })), 'invalid_redirect_uri');
  eq('cliente com segredo recusado', await recusa(O.registrarCliente(db, {
    redirect_uris: [volta], token_endpoint_auth_method: 'client_secret_post',
  })), 'invalid_client_metadata');

  titulo('3. Pedido de autorização');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const pedidoBom = {
    client_id: cliente.client_id, redirect_uri: volta, response_type: 'code',
    code_challenge: challenge, code_challenge_method: 'S256', state: 'xyz',
  };
  const { pedido, clienteNome } = await O.conferirPedido(db, pedidoBom);
  eq('nome do cliente para a tela', clienteNome, 'Claude Code');
  eq('redirect não registrado recusado', await recusa(O.conferirPedido(db, { ...pedidoBom, redirect_uri: 'http://localhost:1/x' })), 'invalid_request');
  eq('sem PKCE recusado', await recusa(O.conferirPedido(db, { ...pedidoBom, code_challenge: undefined })), 'invalid_request');
  eq('PKCE plain recusado', await recusa(O.conferirPedido(db, { ...pedidoBom, code_challenge_method: 'plain' })), 'invalid_request');
  eq('cliente inexistente recusado', await recusa(O.conferirPedido(db, { ...pedidoBom, client_id: 'x' })), 'invalid_client');

  titulo('4. Código de uso único e PKCE');
  const url1 = new URL(await O.emitirCodigo(db, ana.id, pedido, 'https://portal.teste'));
  eq('volta com state', url1.searchParams.get('state'), 'xyz');
  eq('volta com iss', url1.searchParams.get('iss'), 'https://portal.teste');
  const troca = (code, v = verifier) => O.trocarCodigo(db, {
    grant_type: 'authorization_code', code, code_verifier: v, client_id: cliente.client_id, redirect_uri: volta,
  });
  eq('verifier errado recusado', await recusa(troca(url1.searchParams.get('code'), 'x'.repeat(43))), 'invalid_grant');
  eq('o mesmo código não serve de novo', await recusa(troca(url1.searchParams.get('code'))), 'invalid_grant');

  const url2 = new URL(await O.emitirCodigo(db, ana.id, pedido, 'https://portal.teste'));
  const tokens = await troca(url2.searchParams.get('code'));
  eq('emite Bearer', tokens.token_type, 'Bearer');
  eq('código já trocado não serve de novo', await recusa(troca(url2.searchParams.get('code'))), 'invalid_grant');
  eq('token identifica a Ana', (await O.usuarioDoToken(db, tokens.access_token))?.email, 'ana@wearedux.com');
  eq('token inventado não identifica ninguém', await O.usuarioDoToken(db, 'inventado'), null);

  const url3 = new URL(await O.emitirCodigo(db, bia.id, pedido, 'https://portal.teste'));
  eq('quem não tem MCP não recebe token', await recusa(troca(url3.searchParams.get('code'))), 'invalid_grant');

  titulo('5. Rotação do refresh');
  const novos = await O.renovarToken(db, { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: cliente.client_id });
  eq('novo access funciona', (await O.usuarioDoToken(db, novos.access_token))?.id, ana.id);
  eq('access antigo morreu', await O.usuarioDoToken(db, tokens.access_token), null);
  eq('refresh antigo não serve de novo', await recusa(O.renovarToken(db, { refresh_token: tokens.refresh_token })), 'invalid_grant');

  titulo('6. Desligar o MCP corta na hora');
  eq('conexão aparece no Perfil', (await O.conexoesDoUsuario(db, ana.id)).length, 1);
  await db.execute({ sql: 'UPDATE usuarios SET mcp_habilitado = 0 WHERE id = ?', args: [ana.id] });
  eq('token parou de valer', await O.usuarioDoToken(db, novos.access_token), null);
  await db.execute({ sql: 'UPDATE usuarios SET mcp_habilitado = 1 WHERE id = ?', args: [ana.id] });

  // ── O esconderijo ────────────────────────────────────────────────────────
  titulo('7. Quem não tem o MCP não fica sabendo dele');
  const acao = (u, metodo, nome, dados = {}) => metodo === 'GET'
    ? H.handleAdminData('GET', new URLSearchParams({ action: nome, ...dados }), {}, db, u)
    : H.handleAdminData('POST', new URLSearchParams(), { action: nome, ...dados }, db, u);

  eq('me da Ana traz mcp', (await acao(ana, 'GET', 'me')).body.usuario.mcp, true);
  eq('me da Bia não traz o campo', 'mcp' in (await acao(bia, 'GET', 'me')).body.usuario, false);
  const inexistente = await acao(caio, 'GET', 'acao_que_nao_existe');
  const escondido = await acao(caio, 'GET', 'mcp_conexoes');
  eq('master sem MCP: mesmo status de ação inexistente', escondido.status, inexistente.status);
  eq('master sem MCP: mesma mensagem', escondido.body.error, inexistente.body.error);
  eq('lista de usuários do master não traz mcp', 'mcp' in (await acao(caio, 'GET', 'usuarios')).body.usuarios[0], false);
  eq('lista de usuários do admin também não', 'mcp' in (await acao(admin, 'GET', 'usuarios')).body.usuarios[0], false);
  eq('não há ação de ligar pela tela', (await acao(admin, 'POST', 'set_usuario_mcp', { usuario_id: bia.id, mcp: true })).status,
    (await acao(admin, 'POST', 'acao_que_nao_existe')).status);

  titulo('8. A tela de conectar emite o código só para quem tem');
  const autoriza = await acao(ana, 'POST', 'mcp_autorizar', { pedido: pedidoBom });
  eq('Ana recebe a URL de volta', new URL(autoriza.body.redirecionar).searchParams.has('code'), true);
  eq('Bia recebe a resposta de inexistente', (await acao(bia, 'POST', 'mcp_autorizar', { pedido: pedidoBom })).status,
    (await acao(bia, 'POST', 'acao_que_nao_existe')).status);

  // ── Ferramentas ──────────────────────────────────────────────────────────
  titulo('9. A vitrine de ferramentas segue a permissão');
  const ctx = async u => ({ db, usuario: u, permissoes: await P.permissoesDoUsuario(db, u), cache: new Map() });
  const nomes = c => F.SERVIDOR.visiveis(c).map(f => f.name);
  eq('papel não configurado vê criar_entrega', nomes(await ctx(ana)).includes('criar_entrega'), true);
  eq('excluir tarefa não existe na IA, nem para o dono', nomes(await ctx(admin)).includes('excluir_tarefa'), false);
  await P.salvarMatrizPapel(db, 'membro', ['tarefas:ver', 'tarefas:editar', 'tarefas:comentar'], admin);
  P.invalidarCachePermissoes();
  const ctxAna = await ctx(ana);
  eq('sem projetos:editar some criar_entrega', nomes(ctxAna).includes('criar_entrega'), false);
  eq('comentar continua', nomes(ctxAna).includes('comentar'), true);
  const escondida = await R.atender({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'criar_entrega', arguments: { projeto: 'p1', titulo: 'x' } } }, F.SERVIDOR, ctxAna);
  eq('chamar a escondida é "desconhecida"', escondida.error?.code, R.ERRO_PARAMS);
  const exclusao = await R.atender({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'excluir_tarefa', arguments: { id: 1 } } }, F.SERVIDOR, await ctx(admin));
  eq('o dono chamando excluir_tarefa também recebe "desconhecida"', exclusao.error?.code, R.ERRO_PARAMS);

  titulo('10. Passeio pelas ferramentas');
  await db.execute({ sql: `INSERT INTO projetos (id, nome, criado_em) VALUES ('p1', 'Projeto Um', ?)`, args: [agora] });
  await db.execute({ sql: `INSERT INTO projetos (id, nome, criado_em) VALUES ('p2', 'Projeto Dois', ?)`, args: [agora] });
  await db.execute(`INSERT INTO projeto_equipe (projeto_id, usuario_id, papel) VALUES ('p1', 'u-ana', 'Dev')`);
  const chamarF = async (c, name, args) => {
    const r = await R.atender({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }, F.SERVIDOR, c);
    if (r.error) return { erro: r.error.message };
    const bloco = r.result.content[0];
    return r.result.isError ? { erro: bloco.text } : JSON.parse(bloco.text);
  };

  const init = await R.atender({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, F.SERVIDOR, ctxAna);
  eq('initialize ecoa a versão', init.result.protocolVersion, '2025-06-18');
  eq('instruções proíbem travessão', /travessão/.test(init.result.instructions), true);
  eq('notificação não tem resposta', await R.atender({ jsonrpc: '2.0', method: 'notifications/initialized' }, F.SERVIDOR, ctxAna), null);

  const criada = await chamarF(ctxAna, 'criar_tarefa', {
    projeto_id: 'p1', titulo: 'Revisar contrato', descricao: 'Texto **longo**', prioridade: 'alta',
    responsaveis: ['eu'], subtarefas: ['Ler', 'Anotar'],
  });
  eq('criou com id', typeof criada.id, 'number');
  eq('prioridade sem acento vira a do portal', (await chamarF(ctxAna, 'ver_tarefa', { id: criada.id })).prioridade, 'Alta');

  const fora = await chamarF(ctxAna, 'criar_tarefa', { projeto_id: 'p2', titulo: 'Fora da equipe' });
  eq('não cria em projeto fora da equipe', typeof fora.erro, 'string');

  const editada = await chamarF(ctxAna, 'editar_tarefa', { id: criada.id, titulo: 'Revisar contrato v2' });
  eq('editar devolve o id', editada.id, criada.id);
  const vista = await chamarF(ctxAna, 'ver_tarefa', { id: criada.id });
  eq('patch parcial preserva a descrição', vista.descricao, 'Texto **longo**');
  eq('patch parcial preserva o responsável', vista.responsaveis[0]?.id, ana.id);
  eq('subtarefas criadas junto', vista.subtarefas.length, 2);

  const lista = await chamarF(ctxAna, 'listar_tarefas', { responsavel: 'ana@wearedux.com', texto: 'v2' });
  eq('lista com filtro acha a tarefa', lista.tarefas?.[0]?.id, criada.id);
  eq('lista por número', (await chamarF(ctxAna, 'listar_tarefas', { texto: `#${criada.id}` })).total, 1);

  const etapaRuim = await chamarF(ctxAna, 'editar_tarefa', { id: criada.id, status: 'Etapa inventada' });
  eq('etapa inexistente vira erro legível', /não existe/.test(etapaRuim.erro ?? ''), true);

  const coment = await chamarF(ctxAna, 'comentar', { tarefa_id: criada.id, texto: 'Pode revisar?', mencionar: ['ana@wearedux.com'] });
  eq('comentou', typeof coment.id, 'number');
  const comConversa = await chamarF(ctxAna, 'ver_tarefa', { id: criada.id });
  eq('menção entrou no texto', comConversa.comentarios[0]?.texto, '@[Ana Souza](u-ana) Pode revisar?');
  eq('menção gravada', comConversa.comentarios[0]?.mencoes?.[0]?.usuario_id, ana.id);

  const ctxBia = await ctx(bia);
  eq('outro membro não enxerga a tarefa', /não encontrada/.test((await chamarF(ctxBia, 'ver_tarefa', { id: criada.id })).erro ?? ''), true);
  const sub = await H.handleAdminData('GET', new URLSearchParams({ action: 'tarefa_subtarefas', id: String(criada.id) }), {}, db, bia);
  eq('subtarefas de tarefa alheia agora barradas', sub.status >= 400, true);

  titulo('11. Pontos focais da entrega');
  const dono = await pessoa('u-dono', 'dono@wearedux.com', 'Dono', 'admin', true);
  const ENTREGA = { projeto_id: 'p1', titulo: 'Conciliação', descricao: 'x' };
  const gravar = corpo => H.handleAdminData('POST', new URLSearchParams(), { action: 'salvar_entrega', ...corpo }, db, dono);
  const focaisDe = async id => (await db.execute({ sql: 'SELECT pontos_focais FROM projeto_entregas WHERE id = ?', args: [id] })).rows[0].pontos_focais;
  const nova = await gravar({ ...ENTREGA, pontos_focais: ['  Natália  Coutinho ', 'natalia coutinho', '', 'Lucca Creto', 7] });
  const idE = nova.body.id;
  eq('grava limpo e sem repetido', await focaisDe(idE), '["Natália Coutinho","Lucca Creto"]');
  await gravar({ ...ENTREGA, id: idE, prazo: '2026-12-31' });
  eq('pedido sem o campo não apaga', await focaisDe(idE), '["Natália Coutinho","Lucca Creto"]');
  const lida = (await H.handleAdminData('GET', new URLSearchParams({ action: 'projetos' }), {}, db, dono))
    .body.projetos.find(p => p.id === 'p1').entregas.find(e => e.id === idE);
  eq('a listagem devolve a lista pronta', JSON.stringify(lida.pontos_focais), '["Natália Coutinho","Lucca Creto"]');
  await C.garantirHub(db);
  eq('a visão executiva leva os nomes', (await V.visaoExecutiva(db, 'p1')).entregas.find(e => e.id === idE).pontos_focais.join(), 'Natália Coutinho,Lucca Creto');
  const contatosDe = async () => JSON.stringify((await H.handleAdminData('GET', new URLSearchParams({ action: 'projetos' }), {}, db, dono))
    .body.projetos.find(p => p.id === 'p1').contatos_focais);
  const DOIS = ['Natália Coutinho', 'Lucca Creto'];
  eq('WhatsApp torto recusa', (await gravar({ ...ENTREGA, id: idE, pontos_focais: DOIS, contatos_focais: [{ nome: 'Natália Coutinho', whatsapp: '123' }] })).status, 400);
  eq('e-mail torto recusa', (await gravar({ ...ENTREGA, id: idE, pontos_focais: DOIS, contatos_focais: [{ nome: 'Lucca Creto', email: 'lucca@' }] })).status, 400);
  await gravar({ ...ENTREGA, id: idE, pontos_focais: DOIS, contatos_focais: [
    { nome: 'Natália Coutinho', whatsapp: '5531988887777', email: ' Nat@Cli.com ' },
    { nome: 'Lucca Creto', whatsapp: '', email: '' },
    { nome: 'Quem não está na entrega', whatsapp: '31977776666' },
  ] });
  eq('o contato fica no projeto, limpo, e só de quem está na entrega', await contatosDe(),
    '[{"nome":"Natália Coutinho","whatsapp":"(31) 98888-7777","email":"nat@cli.com"}]');
  await gravar({ ...ENTREGA, titulo: 'Outra', pontos_focais: ['natalia coutinho', 'Lucca Creto'], contatos_focais: [
    { nome: 'natalia coutinho', whatsapp: '(31) 98888-7777', email: 'nat@cli.com' },
    { nome: 'Lucca Creto', whatsapp: '+1 415 555 2671', email: '' },
  ] });
  eq('a mesma pessoa em outra entrega é o mesmo contato', await contatosDe(),
    '[{"nome":"Lucca Creto","whatsapp":"+14155552671","email":null},{"nome":"natalia coutinho","whatsapp":"(31) 98888-7777","email":"nat@cli.com"}]');
  await gravar({ ...ENTREGA, id: idE, prazo: '2026-12-30' });
  eq('pedido sem o contato não mexe nele', (await contatosDe()).includes('98888-7777'), true);
  await gravar({ ...ENTREGA, id: idE, pontos_focais: DOIS, contatos_focais: [{ nome: 'Natália Coutinho', whatsapp: '', email: '' }] });
  eq('os dois vazios apagam', (await contatosDe()).includes('natalia'), false);
  const ctxDono = await ctx(dono);
  await chamarF(ctxDono, 'editar_entrega', { id: idE, titulo: 'Conciliação 2' });
  eq('editar pelo conector preserva', await focaisDe(idE), '["Natália Coutinho","Lucca Creto"]');
  await chamarF(ctxDono, 'editar_entrega', { id: idE, pontos_focais: [] });
  eq('lista vazia pelo conector esvazia', await focaisDe(idE), '[]');
  const peloConector = await chamarF(ctxDono, 'criar_entrega', { projeto: 'p1', titulo: 'Folha', pontos_focais: ['Kenia'] });
  eq('criar pelo conector grava', await focaisDe(peloConector.id), '["Kenia"]');

  titulo('12. Tarefas relacionadas');
  const post = (quem, corpo) => H.handleAdminData('POST', new URLSearchParams(), corpo, db, quem);
  const tarefaEm = async (projeto, nome) => Number((await post(dono, { action: 'salvar_tarefa', projeto_id: projeto, titulo: nome, descricao: '', etiquetas: [] })).body.id);
  const [t1, t2, t3] = [await tarefaEm('p1', 'Um'), await tarefaEm('p1', 'Dois'), await tarefaEm('p2', 'Três')];
  const relacionar = (quem, a, b, ligar = true) => post(quem, { action: 'relacionar_tarefas', tarefa_id: a, outra_id: b, ligar });
  const relacionadas = async (quem, id) => {
    const r = await H.handleAdminData('GET', new URLSearchParams({ action: 'tarefa_relacionadas', id: String(id) }), {}, db, quem);
    return r.status === 200 ? r.body.tarefas.map(t => t.titulo).join() : r.status;
  };
  await relacionar(dono, t2, t1);
  await relacionar(dono, t1, t2);
  await relacionar(dono, t1, t3);
  eq('a relação aparece de um lado', await relacionadas(dono, t1), 'Dois,Três');
  eq('e do outro, uma vez só', await relacionadas(dono, t2), 'Um');
  eq('com ela mesma não', (await relacionar(dono, t1, t1)).status, 400);
  eq('com tarefa que não existe não', (await relacionar(dono, t1, 99999)).status, 404);
  eq('membro não lê a de projeto em que não está', await relacionadas(ana, t1), 'Dois');
  eq('membro não relaciona com a que não vê', (await relacionar(ana, t2, t3)).status >= 400, true);
  eq('fora da equipe não lê a lista', await relacionadas(bia, t1) >= 400, true);
  const doCliente = { id: 'cliente:x@x.com', email: '', nome: 'x', foto_url: null, papel: 'membro', cliente: { projetoId: 'p1' } };
  eq('cliente não lê as relações', await relacionadas(doCliente, t1) >= 400, true);
  eq('cliente não relaciona', (await relacionar(doCliente, t1, t2)).status >= 400, true);
  await relacionar(dono, t2, t1, false);
  eq('desfazer pelo outro lado desfaz', await relacionadas(dono, t1), 'Três');
  await post(dono, { action: 'excluir_tarefa', id: t3 });
  eq('excluir a tarefa leva a relação', Number((await db.execute('SELECT COUNT(*) AS n FROM tarefa_relacoes')).rows[0].n), 0);

  titulo('12b. Tarefa concluída e a retrospectiva do ano');
  const etapaFim = (await db.execute('SELECT nome FROM tarefa_status_configs WHERE is_conclusao = 1 ORDER BY ordem LIMIT 1')).rows[0]?.nome;
  const baseConclusao = { action: 'salvar_tarefa', projeto_id: 'p1', titulo: 'Conciliação do mês', descricao: '', etiquetas: ['Chamado'],
    complexidade: 'Difícil', responsaveis: [dono.id] };
  const nascida = await post(dono, baseConclusao);
  eq('nascer não é concluir', nascida.body.concluiu, undefined);
  const fechou = await post(dono, { ...baseConclusao, id: nascida.body.id, status: etapaFim });
  eq('entrar na etapa de conclusão avisa', fechou.body.concluiu, true);
  const deNovo = await post(dono, { ...baseConclusao, id: nascida.body.id, status: etapaFim, titulo: 'Conciliação do mês (2)' });
  eq('salvar de novo, já concluída, não avisa', deNovo.body.concluiu, undefined);
  const respRetro = await H.handleAdminData('GET', new URLSearchParams({ action: 'retrospectiva' }), {}, db, dono);
  const retro = respRetro.body;
  const mes = new Date().getMonth() === 0 ? 11 : new Date().getMonth();
  eq('a retrospectiva conta a tarefa no mês dela', [retro.concluidas >= 1, retro.dificeis >= 1, retro.chamados >= 1, retro.por_mes.length].join(), 'true,true,true,12');
  eq('e só a de quem é responsável', (await H.handleAdminData('GET', new URLSearchParams({ action: 'retrospectiva' }), {}, db,
    { ...dono, id: 'u-ninguem' })).body.concluidas, 0);
  if (new Date().getMonth() !== 0) eq('no mês em que fechou', retro.por_mes[mes] >= 1, true);

  titulo('13. Entregas na busca rápida');
  const naBusca = async (quem, q) => {
    const r = await H.handleAdminData('GET', new URLSearchParams({ action: 'quick_search', q }), {}, db, quem);
    return (r.body.entregas ?? []).map(e => `${e.titulo}/${e.status}`).join();
  };
  const prc = async (projeto, nome) => Number((await gravar({ projeto_id: projeto, titulo: nome })).body.id);
  const a16 = await prc('p1', 'PRC-016 · Fechamento contábil');
  await prc('p2', 'PRC-016 · Fechamento da folha');
  const velha = await prc('p1', 'PRC-017 · Fechamento antigo');
  await gravar({ id: velha, projeto_id: 'p1', titulo: 'PRC-017 · Fechamento antigo', status: 'Cancelada' });
  eq('acha sem acento e pelo código', await naBusca(dono, 'fechamento contabil'), 'PRC-016 · Fechamento contábil/Planejada');
  eq('acha nos dois projetos', (await naBusca(dono, 'prc-016')).split(',').length, 2);
  eq('sem acesso a Projetos, nenhuma entrega', await naBusca(ana, 'prc 016'), '');
  await P.salvarMatrizPapel(db, 'membro', ['tarefas:ver', 'projetos:ver'], admin);
  eq('membro só acha a do projeto dele', await naBusca(ana, 'prc 016'), 'PRC-016 · Fechamento contábil/Planejada');
  eq('acha com o ponto do meio no caminho', await naBusca(dono, 'PRC016 fechamento contabil'), 'PRC-016 · Fechamento contábil/Planejada');
  eq('fora da equipe não acha', await naBusca(bia, 'fechamento'), '');
  eq('a cancelada vem por último', (await naBusca(dono, 'fechamento')).endsWith('antigo/Cancelada'), true);
  const etapaDeFora = (await db.execute('SELECT nome FROM tarefa_status_configs WHERE is_entrada = 0 AND is_conclusao = 0 ORDER BY ordem LIMIT 1')).rows[0]?.nome;
  await post(dono, { action: 'salvar_tarefa', projeto_id: 'p1', entrega_id: a16, titulo: 'x', descricao: '', etiquetas: [], status: etapaDeFora });
  const naFicha = (await H.handleAdminData('GET', new URLSearchParams({ action: 'projetos' }), {}, db, dono))
    .body.projetos.find(p => p.id === 'p1').entregas.find(e => e.id === a16).status;
  eq('o status é o mesmo da ficha', await naBusca(dono, 'fechamento contabil'), `PRC-016 · Fechamento contábil/${naFicha}`);
  console.log(`         (${naFicha})`);

  titulo('14. O que falta no cadastro');
  const situacao = async quem => (await H.handleAdminData('GET', new URLSearchParams({ action: 'cadastro_situacao' }), {}, db, quem)).body;
  const faltas = async quem => (await situacao(quem)).passos.map(p => p.faltam).join();
  eq('quem nunca preencheu vê tudo por fazer', await faltas(ana), '10,1,4,5,1');
  await post(ana, { action: 'privacidade_decidir', decisoes: { ciencia: true } });
  const EMPRESA = { cnpj: '11222333000181', razao_social: 'Ana LTDA', tipo_empresa: 'LTDA', regime_tributario: 'Simples Nacional', cep: '30110000', logradouro: 'Rua A', numero: '1', bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'MG' };
  const PESSOA = { nome_completo: 'Ana Souza', cpf: '52998224725', celular: '31999990000' };
  const CONTA = { banco: '001', agencia: '1234', conta: '123-4', tipo_conta: 'corrente', conta_confirmada: 'sim' };
  const gravado = await post(ana, { action: 'salvar_perfil_cadastro', dados: { ...EMPRESA, ...PESSOA, residencial_diferente: 'sim' } });
  eq('o cadastro de teste gravou', gravado.status, 200);
  eq('morar em outro endereço soma os campos dele', await faltas(ana), '0,1,6,5,1');
  await post(ana, { action: 'salvar_perfil_cadastro', dados: { ...EMPRESA, ...PESSOA, ...CONTA, residencial_diferente: 'nao' } });
  eq('faltando só os arquivos', await faltas(ana), '0,1,0,0,1');
  eq('e ainda não está completo', (await situacao(ana)).completo, false);
  for (const tipo of ['ccmei', 'comprovante']) {
    await db.execute({ sql: `INSERT INTO cadastro_arquivos (usuario_id, tipo, nome, mime, tamanho, partes, envio, criado_em) VALUES (?, ?, 'a.pdf', 'application/pdf', 1, 1, ?, ?)`, args: [ana.id, tipo, tipo, agora] });
  }
  const fim = await situacao(ana);
  eq('com os dois arquivos, completo, mesmo sem os opcionais', `${fim.completo} ${fim.percentual}`, 'true 100');
  eq('a resposta não leva dado nenhum do cadastro', JSON.stringify(fim).includes('11222333000181') || JSON.stringify(fim).includes('Ana'), false);
  eq('o de um não mexe no do outro', await faltas(bia), '10,1,4,5,1');

  titulo('15. O e-mail de quem ganha o acesso à IA');
  // O Resend e a Evolution são interceptados: nada sai deste teste.
  const fetchDeVerdade = globalThis.fetch;
  const saiu = [];
  let resendNoAr = true;
  process.env.RESEND_API_KEY = 'chave-de-teste';
  process.env.RESEND_FROM_EMAIL = 'Portal <portal@x.com>';
  const zaps = [];
  let zapResposta = () => new Response('{}', { status: 201 });
  globalThis.fetch = async (url, opcoes) => {
    if (String(url).startsWith('https://evolution.teste/')) {
      zaps.push({ url: String(url), ...JSON.parse(opcoes.body) });
      return zapResposta();
    }
    if (!String(url).startsWith('https://api.resend.com/')) throw new Error(`rede inesperada: ${url}`);
    if (!resendNoAr) return new Response(JSON.stringify({ message: 'fora do ar' }), { status: 500 });
    saiu.push(JSON.parse(opcoes.body));
    return new Response(JSON.stringify({ id: 'e1' }), { status: 200 });
  };
  try {
    await pessoa('novo', 'novo@x.com', 'Nina <b>Souza</b>', 'membro', false);
    const chave = (id, ia, quem = admin) => post(quem, { action: 'set_usuario_ia', usuario_id: id, ia });
    const ligou = await chave('novo', true);
    eq('ligar manda um e-mail para a pessoa', `${ligou.body.avisado?.email} ${saiu.length} ${saiu[0]?.to}`, 'true 1 novo@x.com');
    const html = saiu[0]?.html ?? '';
    eq('com o endereço do MCP', html.includes('https://portal.teste/api/mcp'), true);
    eq('o comando do Claude Code e o arquivo do Cursor', html.includes('--scope user portal-sheep https://portal.teste/api/mcp') && html.includes('mcpServers'), true);
    eq('e o link do Perfil', html.includes('href="https://portal.teste/perfil"'), true);
    eq('o nome da pessoa não vira HTML', html.includes('<b>Souza'), false);
    eq('nada de travessão no texto', /[\u2013\u2014]/.test(html), false);
    await chave('novo', true);
    eq('ligar de novo não repete o e-mail', saiu.length, 1);
    const desligou = await chave('novo', false);
    eq('desligar não manda nada', `${saiu.length} ${'avisado' in desligou.body} ${desligou.body.ia}`, '1 false false');
    resendNoAr = false;
    const semEmail = await chave('novo', true);
    eq('e-mail que falha não desfaz a liberação', `${semEmail.status} ${semEmail.body.avisado?.email} ${await O.mcpHabilitado(db, 'novo')}`, '200 false true');
    resendNoAr = true;
    await db.execute({ sql: 'UPDATE usuarios SET mcp_habilitado = 0 WHERE id = ?', args: [admin.id] });
    await chave(admin.id, true);
    eq('ligar em si mesmo não manda e-mail', saiu.length, 1);
    await db.execute("UPDATE usuarios SET ativo = 0, mcp_habilitado = 0 WHERE id = 'novo'");
    await chave('novo', true);
    eq('quem está sem acesso ao portal não recebe', saiu.length, 1);
    eq('quem não é admin não liga', (await chave('novo', false, bia)).status, 403);
    eq('pessoa que não existe', (await chave('ninguem', true)).status, 404);

    const alternar = async (id, celular) => {
      await db.execute({ sql: 'UPDATE usuarios SET ativo = 1, mcp_habilitado = 0 WHERE id = ?', args: [id] });
      await db.execute({ sql: 'INSERT INTO usuarios_cadastro (usuario_id, dados, atualizado_em) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET dados = excluded.dados', args: [id, JSON.stringify({ celular }), agora] });
      return (await chave(id, true)).body.avisado;
    };
    const diz = a => `${a?.email} ${a?.whatsapp} ${zaps.length}`;
    eq('sem a Evolution conectada, só o e-mail', diz(await alternar('novo', '31999990000')), 'true null 0');
    await K.saveIntegrationCredential(db, 'evolution', 'chave-de-teste', { url: 'https://evolution.teste', instancia: 'casa' });
    eq('sem celular no cadastro, só o e-mail', diz(await alternar('novo', '')), 'true null 0');
    eq('com celular, sai nos dois', diz(await alternar('novo', '31999990000')), 'true true 1');
    eq('pelo número da casa, com o 55', `${zaps[0].url} ${zaps[0].number}`, 'https://evolution.teste/message/sendText/casa 5531999990000');
    const zap = zaps[0].text;
    eq('com o endereço e o comando', zap.includes('```https://portal.teste/api/mcp```') && zap.includes('--scope user portal-sheep https://portal.teste/api/mcp'), true);
    eq('e com quem tirar dúvida', zap.includes('Dúvidas? Fale com Gui.'), true);
    eq('nada de travessão na mensagem', /[\u2013\u2014]/.test(zap), false);
    zapResposta = () => new Response(JSON.stringify({ response: { message: [{ exists: false }] } }), { status: 400 });
    const semZap = await alternar('novo', '31999990000');
    eq('número sem WhatsApp não derruba o e-mail nem a liberação', `${semZap.email} ${semZap.whatsapp} ${await O.mcpHabilitado(db, 'novo')}`, 'true false true');
    eq('e a tela recebe o motivo', semZap.motivo, 'Esse número não tem WhatsApp.');
    const antes = zaps.length;
    const cortado = await alternar('novo', '55319999900');
    eq('número que perdeu o fim nem chega a ser enviado', `${cortado.whatsapp} ${cortado.motivo} ${zaps.length - antes}`, 'false O número do cadastro está errado. 0');
    if (process.env.PREVIA_DO_ZAP) writeFileSync(process.env.PREVIA_DO_ZAP, zap);
    if (process.env.PREVIA_DO_EMAIL) writeFileSync(process.env.PREVIA_DO_EMAIL, html);
  } finally {
    globalThis.fetch = fetchDeVerdade;
  }

  titulo('16. O telefone do cadastro');
  const telefone = async celular => (await post(ana, { action: 'salvar_perfil_cadastro', dados: { ...EMPRESA, ...PESSOA, ...CONTA, celular, residencial_diferente: 'nao' } })).status;
  eq('celular e fixo com DDD', `${await telefone('31999990000')} ${await telefone('3133334444')}`, '200 200');
  eq('número com o 55 e sem o fim é recusado', await telefone('55319999900'), 400);
  await db.execute({ sql: "UPDATE usuarios_cadastro SET dados = json_set(dados, '$.celular', '55319999900') WHERE usuario_id = ?", args: [ana.id] });
  eq('e o que já estava gravado assim volta ao checklist', await faltas(ana), '0,0,1,0,0');
  for (const [nome, entra, sai] of [
    ['colado com +55', '+55 31 99999-0000', '(31) 99999-0000'], ['com 55 e sem o +', '5531999990000', '(31) 99999-0000'],
    ['com o zero da operadora', '031999990000', '(31) 99999-0000'], ['DDD 55, do Rio Grande do Sul', '55999990000', '(55) 99999-0000'],
    ['DDD 55 com o país', '+55 55 99999-0000', '(55) 99999-0000'], ['DDD 91 com o país', '+55 91 98888-7777', '(91) 98888-7777'],
  ]) eq(nome, T.mascaraTelefone(entra), sai);
  eq('digitado tecla a tecla com o 55', [...'+5531999990000'].reduce((c, x) => T.mascaraTelefone(c + x), ''), '(31) 99999-0000');

  titulo('17. Os acessos do projeto na carga da tela de Tarefas');
  for (const [projeto, senha] of [['p1', 'senha-de-teste-1'], ['p2', 'senha-de-teste-2']]) {
    await post(admin, { action: 'salvar_projeto_acesso', projeto_id: projeto, rotulo: `Portal ${projeto}`, usuario: 'equipe@teste', senha });
  }
  const quadro = async quem => (await H.handleAdminData('GET', new URLSearchParams({ action: 'projetos', quadro: '1' }), {}, db, quem)).body;
  const abrirSenha = async (quem, id) => (await H.handleAdminData('GET', new URLSearchParams({ action: 'projeto_acesso_senha', id: String(id) }), {}, db, quem)).body.senha;
  const permitir = async chaves => { await P.salvarMatrizPapel(db, 'membro', chaves, admin); P.invalidarCachePermissoes(); };
  const tudoNoQuadro = await quadro(admin);
  const doProjeto = (corpo, id) => corpo.projetos.find(x => x.id === id)?.acessos ?? [];
  eq('o admin recebe os dois', `${doProjeto(tudoNoQuadro, 'p1').length} ${doProjeto(tudoNoQuadro, 'p2').length}`, '1 1');
  eq('a carga não leva senha nem segredo', /senha-de-teste|segredo/.test(JSON.stringify(tudoNoQuadro)), false);
  await permitir(['tarefas:ver', 'projetos:ver']);
  const daAna = await quadro(ana);
  eq('o membro recebe só o do projeto dele', daAna.projetos.flatMap(x => x.acessos.map(a => a.rotulo)).join(), 'Portal p1');
  eq('e abre a senha dele', await abrirSenha(ana, doProjeto(daAna, 'p1')[0].id), 'senha-de-teste-1');
  eq('a do projeto de fora é recusada', await abrirSenha(ana, doProjeto(tudoNoQuadro, 'p2')[0].id), undefined);
  await permitir(['tarefas:ver']);
  const soTarefas = await quadro(ana);
  eq('quem vê tarefas e não vê projetos continua com o quadro, sem acessos', `${soTarefas.projetos.some(x => x.id === 'p1')} ${soTarefas.projetos.flatMap(x => x.acessos).length}`, 'true 0');

  titulo('18. Quem pode mover tarefa para cada etapa');
  await permitir(['tarefas:ver', 'tarefas:editar', 'projetos:ver', 'projetos:editar']);
  const etapasDe = async quem => (await H.handleAdminData('GET', new URLSearchParams({ action: 'tarefa_status_configs' }), {}, db, quem)).body.statuses;
  const inicio = await etapasDe(admin);
  eq('toda etapa nasce livre', inicio.every(e => e.mover_papeis.length === 0), true);
  const entradaDe = inicio.find(e => Number(e.is_entrada) === 1).nome;
  const fimDe = inicio.find(e => Number(e.is_conclusao) === 1);
  const meio = inicio.find(e => e.nome !== entradaDe && e.nome !== fimDe.nome);
  const configurar = (e, extra) => post(admin, { action: 'update_tarefa_status', id: e.id, nome: e.nome, cor: e.cor, descricao: e.descricao, notificar_papeis: [], ...extra });
  await configurar(fimDe, { mover_papeis: ['Gestor', 'QA'] });
  await configurar(fimDe, {});
  eq('gravar sem o campo não destrava', (await etapasDe(admin)).find(e => e.id === fimDe.id).mover_papeis.join(), 'Gestor,QA');

  const gravarTarefa = (quem, corpo) => post(quem, { action: 'salvar_tarefa', projeto_id: 'p1', titulo: '[TESTE] trava', responsaveis: [], etiquetas: [], ...corpo });
  const alvo = (await gravarTarefa(ana, { status: entradaDe })).body.id;
  const statusDe = async id => String((await db.execute({ sql: 'SELECT status FROM projeto_tarefas WHERE id = ?', args: [id] })).rows[0].status);
  eq('Dev move para etapa livre', (await gravarTarefa(ana, { id: alvo, status: meio.nome })).status, 200);
  const recusada = await gravarTarefa(ana, { id: alvo, status: fimDe.nome });
  eq('Dev não move para a travada', `${recusada.status} ${recusada.body.error}`, `403 Só Gestor e QA movem tarefas para "${fimDe.nome}" neste projeto. Ninguém da equipe tem esse papel hoje: peça a um Master ou Admin.`);
  await db.execute("INSERT INTO projeto_equipe (projeto_id, usuario_id, papel) VALUES ('p1', 'u-bia', 'QA'), ('p1', 'u-caio', 'Gestor')");
  const comNomes = async () => (await gravarTarefa(ana, { id: alvo, status: fimDe.nome })).body.error.split('. ')[1];
  eq('a recusa diz quem da equipe pode', await comNomes(), 'Quem pode: Bia Lima (QA) e Caio (Gestor).');
  await db.execute("UPDATE usuarios SET ativo = 0 WHERE id = 'u-caio'");
  eq('sem indicar quem perdeu o acesso ao portal', await comNomes(), 'Quem pode: Bia Lima (QA).');
  await db.execute("UPDATE usuarios SET ativo = 1 WHERE id = 'u-caio'");
  eq('e a tarefa fica onde estava', await statusDe(alvo), meio.nome);
  eq('nem cria já dentro dela', (await gravarTarefa(ana, { status: fimDe.nome })).status, 403);
  const daGeral = (await post(ana, { action: 'salvar_tarefa', projeto_id: 'geral', titulo: '[TESTE] geral', status: fimDe.nome, responsaveis: [], etiquetas: [] }));
  eq('na Geral, que não tem equipe, a etapa é livre', daGeral.status, 200);
  eq('mas trazer de lá para o projeto conta como mover', (await gravarTarefa(ana, { id: daGeral.body.id, status: fimDe.nome })).status, 403);
  eq('pela etapa de entrada ela entra', (await gravarTarefa(ana, { id: daGeral.body.id, status: entradaDe })).status, 200);

  eq('o admin move, com ou sem papel no projeto', (await gravarTarefa(admin, { id: alvo, status: fimDe.nome })).status, 200);
  eq('o Dev edita o resto da tarefa que já está lá', (await gravarTarefa(ana, { id: alvo, status: fimDe.nome, titulo: '[TESTE] outro título' })).status, 200);
  eq('e pode tirá-la de lá', (await gravarTarefa(ana, { id: alvo, status: meio.nome })).status, 200);

  await db.execute("UPDATE projeto_equipe SET papel = 'Gestor' WHERE projeto_id = 'p1' AND usuario_id = 'u-ana'");
  await db.execute("INSERT INTO projeto_equipe (projeto_id, usuario_id, papel) VALUES ('p2', 'u-ana', 'Dev')");
  eq('como Gestora do projeto, ela move', (await gravarTarefa(ana, { id: alvo, status: fimDe.nome })).status, 200);
  eq('no outro, onde é Dev, não', (await gravarTarefa(ana, { projeto_id: 'p2', status: fimDe.nome })).status, 403);

  await configurar(inicio.find(e => e.nome === entradaDe), { mover_papeis: ['QA'] });
  eq('entrada travada: a tarefa ainda nasce nela', (await gravarTarefa(ana, { status: entradaDe })).status, 200);
  eq('mas não volta para ela', (await gravarTarefa(ana, { id: alvo, status: entradaDe })).status, 403);
  await db.execute({ sql: "INSERT INTO tarefa_etiquetas (nome, ativo, mover_para) VALUES ('[TESTE] volta', 1, ?)", args: [entradaDe] });
  const comEtiqueta = await gravarTarefa(ana, { id: alvo, status: fimDe.nome, etiquetas: ['[TESTE] volta'] });
  eq('a regra de uma etiqueta move por ela', `${comEtiqueta.status} ${await statusDe(alvo)}`, `200 ${entradaDe}`);
  const pelaIa = await chamarF(await ctx(ana), 'listar_status', {});
  eq('a IA lê quem move cada etapa', JSON.stringify(pelaIa).includes('quem_move'), true);

  titulo('19. Exportar o cadastro de várias pessoas');
  const exportar = (quem, ids) => post(quem, { action: 'exportar_cadastros', usuario_ids: ids });
  eq('o membro não exporta', (await exportar(bia, [ana.id])).status, 403);
  eq('nem o master, que lê a ficha', (await exportar(caio, [ana.id])).status, 403);
  eq('sem ninguém escolhido não sai arquivo', (await exportar(admin, [])).status, 400);
  await db.execute({ sql: `INSERT INTO usuarios_cadastro (usuario_id, dados, atualizado_em) VALUES (?, ?, ?)
    ON CONFLICT (usuario_id) DO UPDATE SET dados = excluded.dados`,
    args: [ana.id, JSON.stringify({ cnpj: '11222333000181', logradouro: 'Rua A', res_logradouro: 'Rua B', agencia: '0001', emergencia_nome: 'Não autorizado' }), agora] });
  const saida = await exportar(admin, [bia.id, ana.id, 'nao-existe']);
  eq('saem só as escolhidas, na ordem pedida', saida.body.pessoas.map(p => p.nome).join(), 'Bia Lima,Ana Souza');
  eq('com os dados preenchidos', saida.body.pessoas[1].cadastro.cnpj, '11222333000181');
  eq('sem o opcional que a pessoa não autorizou', 'emergencia_nome' in saida.body.pessoas[1].cadastro, false);
  const registro = (await db.execute("SELECT usuario_id, alvo FROM auditoria WHERE acao = 'exportar_cadastros' ORDER BY id DESC LIMIT 1")).rows[0];
  eq('fica registrado quem baixou e de quem', `${registro.usuario_id} ${registro.alvo}`, `${admin.id} bia@wearedux.com, ana@wearedux.com`);
  const tabela = D.tabelaDeCadastros(saida.body.pessoas, p => p);
  const celula = nome => tabela[2][tabela[0].indexOf(nome)];
  eq('nenhuma coluna repete o nome', new Set(tabela[0]).size, tabela[0].length);
  eq('cada endereço na sua coluna', `${celula('Logradouro (fiscal)')} | ${celula('Logradouro (residencial)')}`, 'Rua A | Rua B');
  eq('CNPJ com a máscara e agência com os zeros', `${celula('CNPJ')} ${celula('Agência')}`, '11.222.333/0001-81 0001');

  console.log(falhas === 0 ? '\nOK - todos os casos passaram.' : `\n${falhas} FALHA(S).`);
  if (falhas) process.exit(1);
}
