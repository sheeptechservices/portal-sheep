// Casos de teste da sessão do portal (`api/_sessao.ts`), num SQLite de verdade.
//
//   node scripts/test-sessao.mjs
//
// Cobre o que não se vê na tela: o token só no cookie, o cabeçalho que um site
// de fora não manda, a troca da sessão antiga sem novo login, os prazos, e a
// anotação de quem usa a sessão por fora da tela.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { createClient } from '@libsql/client';
import { build } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
// Dentro do repositório, para os pacotes externos se resolverem.
const temp = join(raiz, 'node_modules', '.teste-sessao');
mkdirSync(temp, { recursive: true });
try {
  writeFileSync(join(temp, 'entrada.ts'), [
    `export * as S from ${JSON.stringify(join(raiz, 'api/_sessao.ts'))};`,
    `export * as H from ${JSON.stringify(join(raiz, 'api/_admin-handler.ts'))};`,
  ].join('\n'));
  await build({
    absWorkingDir: raiz, entryPoints: [join(temp, 'entrada.ts')], outfile: join(temp, 'sessao.mjs'),
    bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent',
  });
  await rodar(await import(pathToFileURL(join(temp, 'sessao.mjs')).href));
} finally {
  rmSync(temp, { recursive: true, force: true });
}

async function rodar({ S, H }) {
  const db = createClient({ url: 'file::memory:' });
  await H.ensureAdminSchema(db);
  let falhas = 0;
  const eq = (nome, obtido, esperado) => {
    if (obtido === esperado) { console.log(`  ok     ${nome}`); return; }
    falhas++;
    console.log(`  FALHA  ${nome}: obtido=${String(obtido)} esperado=${String(esperado)}`);
  };
  const titulo = t => console.log(`\n${t}`);
  const DIA = 86_400_000;
  const em = ms => new Date(Date.now() + ms).toISOString();
  for (const [id, nome] of [['u1', 'Ana'], ['u2', 'Bia']]) {
    await db.execute({ sql: `INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em) VALUES (?,?,?,'membro',1,?)`, args: [id, `${id}@x.com`, nome, em(0)] });
  }
  const um = async (sql, args = []) => (await db.execute({ sql, args })).rows[0];

  const HOST = 'portal.teste';
  const pedido = (extra = {}) => ({ headers: { host: HOST, 'sec-fetch-site': 'same-origin', 'x-admin-session': 'cookie', ...extra } });
  const resposta = () => { const r = { cookies: [], setHeader: (n, v) => { if (n === 'Set-Cookie') r.cookies = v; } }; return r; };
  const entrarComo = async id => {
    const res = resposta();
    const corpo = await S.entrar(db, pedido(), res, id);
    return { corpo, cookies: res.cookies, cookie: res.cookies[0].split(';')[0], token: res.cookies[0].split(';')[0].split('=')[1] };
  };
  const quem = async req => (await S.sessaoDoPedido(db, req))?.usuario.id ?? null;

  titulo('1. O token mora só no cookie');
  const ana = await entrarComo('u1');
  eq('o corpo não traz o token', ana.corpo, 'cookie');
  eq('o cookie é HttpOnly, seguro e só deste endereço', /^__Host-sheep_sessao=[0-9a-f]{64}; Path=\/; Max-Age=\d+; SameSite=Strict; HttpOnly; Secure$/.test(ana.cookies[0]), true);
  eq('o que a página lê não é segredo', /^sheep_entrou=1; /.test(ana.cookies[1]) && !ana.cookies[1].includes(ana.token), true);
  const linha = await um('SELECT token FROM admin_sessions');
  eq('o banco guarda só o resumo', linha.token, `h:${createHash('sha256').update(ana.token).digest('hex')}`);
  const local = resposta();
  await S.entrar(db, { headers: { host: 'localhost:5173' } }, local, 'u2');
  eq('no servidor local, sem HTTPS, o cookie também entra', /^sheep_sessao=/.test(local.cookies[0]) && !local.cookies[0].includes('Secure'), true);

  titulo('2. Quem entra e quem não entra');
  eq('cookie com a marca da página', await quem(pedido({ cookie: `outro=1; ${ana.cookie}` })), 'u1');
  eq('cookie sem a marca (pedido de outro site)', await quem(pedido({ cookie: ana.cookie, 'x-admin-session': undefined })), null);
  eq('marca sem cookie', await quem(pedido()), null);
  eq('o token novo copiado para o cabeçalho não vale', await quem(pedido({ 'x-admin-session': ana.token })), null);
  eq('o resumo do banco não serve de token', await quem(pedido({ 'x-admin-session': String(linha.token) })), null);
  eq('nem no cookie', await quem(pedido({ cookie: `__Host-sheep_sessao=${linha.token}` })), null);
  eq('cookie com o nome do servidor local não vale em produção', await quem(pedido({ cookie: `sheep_sessao=${ana.token}` })), null);

  titulo('3. Prazos');
  const prazo = async token => um('SELECT created_at, expires_at FROM admin_sessions WHERE token = ?', [`h:${createHash('sha256').update(token).digest('hex')}`]);
  const dias = v => Math.round((Date.parse(v) - Date.now()) / DIA);
  eq('nasce valendo 7 dias', dias((await prazo(ana.token)).expires_at), 7);
  const envelhecer = (token, criada, vista) => db.execute({
    sql: 'UPDATE admin_sessions SET created_at = ?, visto_em = ?, expires_at = ? WHERE token = ?',
    args: [em(criada), em(vista), em(DIA), `h:${createHash('sha256').update(token).digest('hex')}`],
  });
  await envelhecer(ana.token, -10 * DIA, -2 * DIA);
  await quem(pedido({ cookie: ana.cookie }));
  eq('usar empurra o prazo para 7 dias de novo', dias((await prazo(ana.token)).expires_at), 7);
  await envelhecer(ana.token, -28 * DIA, -2 * DIA);
  await quem(pedido({ cookie: ana.cookie }));
  eq('mas nunca além de 30 dias da entrada', dias((await prazo(ana.token)).expires_at), 2);
  await db.execute({ sql: 'UPDATE admin_sessions SET expires_at = ? WHERE token = ?', args: [em(-1000), `h:${createHash('sha256').update(ana.token).digest('hex')}`] });
  eq('vencida não entra', await quem(pedido({ cookie: ana.cookie })), null);

  titulo('3b. O último acesso acompanha o uso');
  const acesso = async id => (await um('SELECT ultimo_acesso FROM usuarios WHERE id = ?', [id])).ultimo_acesso;
  const porAcesso = (id, ms) => db.execute({ sql: 'UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?', args: [em(ms), id] });
  await db.execute("INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em) VALUES ('u3', 'u3@x.com', 'Caio', 'membro', 1, '2026-12-01T00:00:00.000Z')");
  const caio = await entrarComo('u3');
  await porAcesso('u3', -13 * DIA);
  await quem(pedido({ cookie: caio.cookie, 'sec-fetch-site': undefined, 'user-agent': 'python-requests/2.32' }));
  eq('um programa com a sessão não conta como a pessoa no portal', dias(await acesso('u3')), -13);
  await quem(pedido({ cookie: caio.cookie }));
  eq('usar o portal atualiza, sem novo login', Date.now() - Date.parse(await acesso('u3')) < 5000, true);
  await porAcesso('u3', -2 * 60_000);
  const recente = await acesso('u3');
  await quem(pedido({ cookie: caio.cookie }));
  eq('mas não grava a cada pedido', await acesso('u3'), recente);
  // A aba escondida perguntando pelos avisos não é a pessoa no portal.
  await porAcesso('u3', -13 * DIA);
  await envelhecer(caio.token, -10 * DIA, -2 * DIA);
  const sozinha = pedido({ cookie: caio.cookie, 'x-segundo-plano': '1' });
  eq('a aba escondida continua lendo', await quem(sozinha), 'u3');
  eq('sem contar como acesso', dias(await acesso('u3')), -13);
  eq('nem esticar a sessão', dias((await prazo(caio.token)).expires_at), 1);
  // Quem não voltou desde que só o login gravava a data: a lista usa a sessão.
  await porAcesso('u3', -13 * DIA);
  await db.execute({ sql: "UPDATE admin_sessions SET visto_em = ? WHERE usuario_id = 'u3'", args: [em(-DIA)] });
  const master = { id: 'm', email: 'm@x.com', nome: 'M', foto_url: null, papel: 'master' };
  const lista = async () => (await H.handleAdminData('GET', new URLSearchParams({ action: 'usuarios' }), {}, db, master)).body.usuarios;
  eq('a lista mostra o uso da sessão, e não o login velho', dias((await lista()).find(u => u.id === 'u3').ultimo_acesso), -1);
  await db.execute("INSERT INTO usuarios (id, email, nome, papel, ativo, criado_em) VALUES ('u9', 'u9@x.com', 'Nunca', 'membro', 1, '2026-12-01T00:00:00.000Z')");
  eq('quem nunca entrou continua sem data', (await lista()).find(u => u.id === 'u9').ultimo_acesso, null);

  titulo('4. A sessão de antes do cookie');
  const antiga = async (token, criada = -DIA) => {
    await db.execute({ sql: 'INSERT INTO admin_sessions (token, created_at, expires_at, usuario_id, visto_em) VALUES (?,?,?,?,?)', args: [token, em(criada), em(29 * DIA), 'u1', em(criada)] });
    return token;
  };
  const T1 = await antiga('11111111-1111-4111-8111-111111111111');
  eq('ainda entra pelo cabeçalho, até o prazo da mudança', await quem(pedido({ 'x-admin-session': T1 })), 'u1');
  eq('usar não estica a antiga', dias((await um('SELECT expires_at FROM admin_sessions WHERE token = ?', [T1])).expires_at), 29);
  const troca = resposta();
  eq('a página troca por cookie sem novo login', await S.trocarSessaoAntiga(db, pedido({ 'x-admin-session': T1 }), troca), 'cookie');
  const cookieNovo = troca.cookies[0].split(';')[0];
  eq('o cookie é da mesma pessoa', await quem(pedido({ cookie: cookieNovo })), 'u1');
  eq('o teto conta da entrada original', Math.round((Date.parse((await prazo(cookieNovo.split('=')[1])).created_at) - Date.now()) / DIA), -1);
  eq('a antiga morre em horas', Date.parse((await um('SELECT expires_at FROM admin_sessions WHERE token = ?', [T1])).expires_at) - Date.now() < 12.1 * 3_600_000, true);
  const T2 = await antiga('22222222-2222-4222-8222-222222222222', -40 * DIA);
  eq('entrada de mais de 30 dias pede login', await S.trocarSessaoAntiga(db, pedido({ 'x-admin-session': T2 }), resposta()), null);
  eq('token inventado não troca', await S.trocarSessaoAntiga(db, pedido({ 'x-admin-session': '33333333-3333-4333-8333-333333333333' }), resposta()), null);
  eq('a sessão de cookie não passa pela troca', await S.trocarSessaoAntiga(db, pedido({ cookie: cookieNovo }), resposta()), null);

  titulo('5. Sair');
  const abaVelha = resposta();
  await S.sair(db, pedido({ 'x-admin-session': T1, cookie: cookieNovo }), abaVelha);
  eq('a aba da versão antiga não derruba a nova', await quem(pedido({ cookie: cookieNovo })), 'u1');
  eq('nem apaga o cookie dela', abaVelha.cookies.length, 0);
  const saida = resposta();
  await S.sair(db, pedido({ cookie: cookieNovo }), saida);
  eq('sair apaga os dois cookies', saida.cookies.every(c => c.includes('Max-Age=0')), true);
  eq('e a sessão morre no servidor', await quem(pedido({ cookie: cookieNovo })), null);

  titulo('6. De onde veio');
  const bia = await entrarComo('u2');
  const req = extra => pedido({ cookie: bia.cookie, ...extra });
  const origem = async r => (await S.sessaoDoPedido(db, r)).usuario.origem;
  const anotadas = async () => Number((await um("SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'acesso_fora_da_tela' AND usuario_id = 'u2'")).n);
  eq('a página do portal', await origem(req()), 'tela');
  eq('Safari antigo, pela página de origem', await origem(req({ 'sec-fetch-site': undefined, referer: `https://${HOST}/tarefas` })), 'tela');
  eq('a tela não deixa anotação', await anotadas(), 0);
  eq('um programa', await origem(req({ 'sec-fetch-site': undefined, 'user-agent': 'python-requests/2.32' })), 'fora');
  await S.sessaoDoPedido(db, req({ 'sec-fetch-site': undefined, 'user-agent': 'python-requests/2.32' }));
  eq('fica anotado uma vez por dia, e não a cada pedido', await anotadas(), 1);
  eq('com o nome do programa', (await um("SELECT alvo FROM auditoria WHERE acao = 'acesso_fora_da_tela'")).alvo, 'python-requests/2.32');
  const daTela = (await S.sessaoDoPedido(db, req())).usuario;
  await H.registrarAuditoria(db, daTela, 'teste_tela', null);
  await H.registrarAuditoria(db, { ...daTela, origem: 'ia' }, 'teste_ia', null);
  eq('a ação leva a origem', `${(await um("SELECT origem FROM auditoria WHERE acao='teste_tela'")).origem} ${(await um("SELECT origem FROM auditoria WHERE acao='teste_ia'")).origem}`, 'tela ia');
  await db.execute("UPDATE usuarios SET ativo = 0 WHERE id = 'u2'");
  eq('desativada perde a sessão no pedido seguinte', await quem(req()), null);

  console.log(falhas === 0 ? '\nOK - todos os casos passaram.' : `\n${falhas} FALHA(S).`);
  if (falhas) process.exitCode = 1;
}
