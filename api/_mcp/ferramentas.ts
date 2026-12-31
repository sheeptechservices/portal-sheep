// ─────────────────────────────────────────────────────────────────────────────
//  As ferramentas do MCP das tarefas.
//
//  Cada uma é um adaptador fino sobre as ações que a tela já usa: chama o
//  `handleAdminData` com o usuário do token, e com isso herda o porteiro da
//  matriz, o corte por equipe, as regras de etiqueta, os avisos e a auditoria.
//  Nenhuma regra de negócio mora aqui. O que mora aqui é tradução: nome de
//  etapa e de etiqueta para o nome exato, e-mail para id, patch parcial para o
//  objeto inteiro que `salvar_tarefa` espera.
// ─────────────────────────────────────────────────────────────────────────────
import type { Client } from '@libsql/client';
import {
  handleAdminData, tarefaVisivel, donosDaTarefa, projetosDaTarefa, type UsuarioAdmin,
} from '../_admin-handler.js';
import { podeAcao, type Permissoes } from '../_permissoes.js';
import { ErroFerramenta, type Ferramenta, type Servidor } from './protocolo.js';
import { enderecoDoPortal } from '../_email.js';
import { FERRAMENTAS_DE_APRESENTACAO } from './apresentacoes.js';

/** O endereço da tarefa no portal: a rota que abre a gaveta dela. */
const linkDaTarefa = (id: unknown) => `${enderecoDoPortal()}/tarefas/${Number(id)}`;
// A mesma lista de logos da tela (carrossel da entrada, seletores de cliente):
// fonte única, para o bot do WhatsApp pôr a logo do cliente no gráfico.
import { marcaDoCliente } from '../../src/lib/marcas.js';
// A outra fonte de logo: a que o cliente ganhou pelo portal, gravada no banco.
import { logosGravadas } from '../_logos-de-clientes.js';
import { taxaDeRetorno } from '../../src/lib/retornos.js';

export interface Ctx {
  db: Client;
  usuario: UsuarioAdmin;
  permissoes: Permissoes;
  /** Leituras de catálogo desta chamada, para não buscar duas vezes. */
  cache: Map<string, Promise<any>>;
}

const PRIORIDADES = ['Urgente', 'Alta', 'Média', 'Baixa'];
/** Quanto trabalho a tarefa dá. Vazio é resposta: "ainda não dimensionada". */
const COMPLEXIDADES = ['Difícil', 'Moderada', 'Simples'];
/** Marca de menção gravada no texto do comentário: `@[Nome](id)`. */
const MARCA = /@\[([^\]]+)\]\(([^)]+)\)/g;

// ── Acesso ao portal ────────────────────────────────────────────────────────

/**
 * O que a IA não faz, nem com a permissão da pessoa. Excluir uma tarefa leva a
 * conversa, os anexos e o histórico, e não tem volta: um pedido mal entendido
 * custaria caro demais. Quem quer excluir, exclui na tela. Vale para todo
 * papel, e mora aqui porque toda ferramenta passa por esta porta.
 */
const FORA_DA_IA = new Set(['excluir_tarefa']);

async function chamar(ctx: Ctx, metodo: 'GET' | 'POST', acao: string, dados: Record<string, unknown> = {}) {
  if (FORA_DA_IA.has(acao)) throw new ErroFerramenta('Esta ação não está disponível pela IA. Ela é feita na tela do portal.');
  let query = new URLSearchParams();
  let body: Record<string, unknown> = {};
  if (metodo === 'GET') {
    query = new URLSearchParams({ action: acao });
    for (const [k, v] of Object.entries(dados)) {
      if (v === undefined || v === null || v === '') continue;
      query.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
  } else {
    body = { ...dados, action: acao };
  }
  const r = await handleAdminData(metodo, query, body, ctx.db, ctx.usuario);
  if (r.status >= 400) throw new ErroFerramenta(String(r.body?.error ?? `O portal recusou (${r.status}).`));
  return r.body;
}

function lembrar<T>(ctx: Ctx, chave: string, buscar: () => Promise<T>): Promise<T> {
  if (!ctx.cache.has(chave)) ctx.cache.set(chave, buscar());
  return ctx.cache.get(chave)!;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const listaDe = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(x => String(x).trim()).filter(Boolean);

/** A explicação do campo, a mesma nas três ferramentas que o aceitam. */
const PONTOS_FOCAIS = 'Nomes de quem responde pela entrega do lado do cliente, um por item. '
  + 'Aparecem para o cliente na visão executiva.';

// ── Tradução de nomes ───────────────────────────────────────────────────────

async function etapas(ctx: Ctx): Promise<any[]> {
  return lembrar(ctx, 'etapas', async () => (await chamar(ctx, 'GET', 'tarefa_status_configs')).statuses ?? []);
}

async function etiquetasDoPortal(ctx: Ctx): Promise<any[]> {
  return lembrar(ctx, 'etiquetas', async () => (await chamar(ctx, 'GET', 'tarefa_etiquetas')).etiquetas ?? []);
}

async function pessoas(ctx: Ctx): Promise<{ id: string; nome: string; email: string }[]> {
  return lembrar(ctx, 'pessoas', async () => {
    const r = await ctx.db.execute('SELECT id, nome, email FROM usuarios');
    return r.rows.map(u => ({ id: String(u.id), nome: String(u.nome), email: String(u.email).toLowerCase() }));
  });
}

async function nomeDaEtapa(ctx: Ctx, pedido: string): Promise<string> {
  const lista = (await etapas(ctx)).map(e => String(e.nome));
  const achada = lista.find(n => semAcento(n) === semAcento(pedido));
  if (!achada) throw new ErroFerramenta(`Etapa "${pedido}" não existe. Etapas: ${lista.join(', ')}.`);
  return achada;
}

async function nomesDasEtiquetas(ctx: Ctx, pedidas: string[]): Promise<string[]> {
  const lista = (await etiquetasDoPortal(ctx)).map(e => String(e.nome));
  return pedidas.map(p => {
    const achada = lista.find(n => semAcento(n) === semAcento(p));
    if (!achada) throw new ErroFerramenta(`Etiqueta "${p}" não existe. Etiquetas: ${lista.join(', ')}.`);
    return achada;
  });
}

function nomeDaPrioridade(pedida: string): string {
  const achada = PRIORIDADES.find(p => semAcento(p) === semAcento(pedida));
  if (!achada) throw new ErroFerramenta(`Prioridade "${pedida}" não existe. Use ${PRIORIDADES.join(', ')}.`);
  return achada;
}

/** Texto vazio tira a marca, e é diferente de não mandar o campo. */
function nomeDaComplexidade(pedida: string): string {
  if (!pedida.trim()) return '';
  const achada = COMPLEXIDADES.find(c => semAcento(c) === semAcento(pedida));
  if (!achada) {
    throw new ErroFerramenta(`Complexidade "${pedida}" não existe. Use ${COMPLEXIDADES.join(', ')}.`);
  }
  return achada;
}

/** Id, e-mail ou `eu` para o id da pessoa. */
async function idsDasPessoas(ctx: Ctx, pedidas: string[]): Promise<string[]> {
  const todas = await pessoas(ctx);
  return pedidas.map(p => {
    if (p === 'eu') return ctx.usuario.id;
    const achada = todas.find(u => u.id === p || u.email === p.toLowerCase());
    if (!achada) throw new ErroFerramenta(`Pessoa "${p}" não encontrada. Use o id ou o e-mail de listar_pessoas.`);
    return achada.id;
  });
}

async function comNomes(ctx: Ctx, ids: string[]) {
  const todas = await pessoas(ctx);
  return ids.map(id => {
    const u = todas.find(x => x.id === id);
    return { id, nome: u?.nome ?? null, email: u?.email ?? null };
  });
}

function data(v: unknown, campo: string): string | null {
  if (v === null || v === '') return null;
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new ErroFerramenta(`${campo} precisa estar no formato AAAA-MM-DD.`);
  return s;
}

function etiquetasDaLinha(l: Record<string, any>): string[] {
  try { const v = JSON.parse(String(l.etiquetas ?? '[]')); return Array.isArray(v) ? v.map(String) : []; }
  catch { return []; }
}

/** O projeto pelo id, código, nome ou cliente, como em ver_projeto. Mais de um
 *  que bate é erro com as opções: escrever no projeto errado não tem desfazer
 *  fácil, e aqui não cabe adivinhar. */
async function projetoOuErro(ctx: Ctx, pedido: unknown) {
  const texto = String(pedido ?? '').trim();
  if (!texto) throw new ErroFerramenta('Diga qual projeto: id, código, nome ou cliente.');
  const r = await lembrar(ctx, 'projetos', () => chamar(ctx, 'GET', 'projetos'));
  const todos: any[] = r.projetos ?? [];
  const alvo = semAcento(texto);
  const exatos = todos.filter(x => [x.id, x.codigo, x.nome].some(v => v != null && semAcento(String(v)) === alvo));
  const achados = exatos.length ? exatos : todos.filter(x =>
    [x.id, x.codigo, x.nome, x.cliente_nome].some(v => v != null && semAcento(String(v)).includes(alvo)));
  if (achados.length === 0) throw new ErroFerramenta(`Nenhum projeto bate com "${texto}". Veja os nomes e códigos em listar_projetos.`);
  if (achados.length > 1) {
    throw new ErroFerramenta(`Mais de um projeto bate com "${texto}": ${achados.map(x => `${x.nome} (${x.codigo ?? x.id})`).join(', ')}. Chame de novo com o código ou o id.`);
  }
  return achados[0];
}

// ── A ficha do projeto ──────────────────────────────────────────────────────

/** As mesmas listas da tela do projeto (`ProjetosPage`, `papeisDeEquipe`). */
const TIPOS_DO_PROJETO = ['BI', 'IA', 'SaaS', 'Automação', 'Integração', 'App', 'Site', 'Consultoria', 'Outro'];
const STATUS_DO_PROJETO = ['Em andamento', 'Pausado', 'Concluído', 'Cancelado'];
const PAPEIS_NA_EQUIPE = ['Comercial', 'Gestor', 'Dev', 'QA'];

function escolhaDe(lista: string[], pedido: unknown, campo: string): string {
  const achada = lista.find(x => semAcento(x) === semAcento(String(pedido ?? '')));
  if (!achada) throw new ErroFerramenta(`${campo} "${pedido}" não existe. Use ${lista.join(', ')}.`);
  return achada;
}

/** O cliente pelo nome (ou por um projeto dele). Com `criar`, o que não existe
 *  nasce; nome parecido com um que já existe é erro com as opções, para não
 *  nascer um segundo cadastro do mesmo cliente com outra grafia. */
async function clienteDoPedido(ctx: Ctx, pedido: unknown, criar: boolean): Promise<{ id: string; nome: string; novo: boolean }> {
  const texto = String(pedido ?? '').trim();
  if (!texto) throw new ErroFerramenta('Diga qual cliente.');
  const r = await lembrar(ctx, 'projetos', () => chamar(ctx, 'GET', 'projetos'));
  const clientes: { id: string; nome: string }[] = (r.clientes ?? []).map((c: any) => ({ id: String(c.id), nome: String(c.nome) }));
  const alvo = semAcento(texto);
  const exato = clientes.find(c => c.id === texto || semAcento(c.nome) === alvo);
  if (exato) return { ...exato, novo: false };
  const parecidos = clientes.filter(c => semAcento(c.nome).includes(alvo) || alvo.includes(semAcento(c.nome)));
  if (!criar) {
    if (parecidos.length === 1) return { ...parecidos[0], novo: false };
    // Pelo projeto: o cliente dele.
    const projeto = await projetoOuErro(ctx, texto).catch(() => null);
    const doProjeto = projeto?.cliente_id ? clientes.find(c => c.id === String(projeto.cliente_id)) : undefined;
    if (doProjeto) return { ...doProjeto, novo: false };
    throw new ErroFerramenta(parecidos.length
      ? `Mais de um cliente bate com "${texto}": ${parecidos.map(c => c.nome).join(', ')}. Diga o nome exato.`
      : `Cliente "${texto}" não encontrado.`);
  }
  if (parecidos.length) {
    throw new ErroFerramenta(`Já existe cliente com nome parecido: ${parecidos.map(c => c.nome).join(', ')}. `
      + 'Se for o mesmo, use o nome exato; se for outro, confirme com a pessoa o nome completo.');
  }
  const novo = await chamar(ctx, 'POST', 'create_cliente', { nome: texto });
  ctx.cache.delete('projetos');
  return { id: String(novo.id), nome: String(novo.nome), novo: true };
}

/** Pessoas por id, e-mail, `eu` ou nome (exato, ou parte que só uma pessoa tem). */
async function idsDePessoasPorTexto(ctx: Ctx, pedidas: string[]): Promise<string[]> {
  const todas = await pessoas(ctx);
  return pedidas.map(p => {
    if (p === 'eu') return ctx.usuario.id;
    const direta = todas.find(u => u.id === p || u.email === p.toLowerCase());
    if (direta) return direta.id;
    const alvo = semAcento(p);
    const exatas = todas.filter(u => semAcento(u.nome ?? '') === alvo);
    const achadas = exatas.length ? exatas : todas.filter(u => semAcento(u.nome ?? '').includes(alvo));
    if (achadas.length === 1) return achadas[0].id;
    throw new ErroFerramenta(achadas.length
      ? `Mais de uma pessoa bate com "${p}": ${achadas.map(u => `${u.nome} (${u.email})`).join(', ')}. Use o e-mail.`
      : `Pessoa "${p}" não encontrada. Veja os nomes e e-mails em listar_pessoas.`);
  });
}

async function equipeDoPedido(ctx: Ctx, bruto: unknown): Promise<{ usuario_id: string; papel: string }[]> {
  const lista = Array.isArray(bruto) ? bruto : [];
  const equipe: { usuario_id: string; papel: string }[] = [];
  for (const m of lista) {
    const [id] = await idsDePessoasPorTexto(ctx, [String((m as any)?.pessoa ?? '').trim()]);
    const papel = escolhaDe(PAPEIS_NA_EQUIPE, (m as any)?.papel ?? 'Dev', 'Papel');
    // A mesma pessoa não acumula dois papéis no mesmo projeto: vale o primeiro.
    if (!equipe.some(x => x.usuario_id === id)) equipe.push({ usuario_id: id, papel });
  }
  return equipe;
}

function linksDoProjeto(bruto: unknown, campo: string) {
  const lista = Array.isArray(bruto) ? bruto : [];
  return lista.map((x: any) => {
    const url = String(typeof x === 'string' ? x : x?.url ?? '').trim();
    if (!/^https?:\/\/\S+$/i.test(url)) throw new ErroFerramenta(`${campo}: "${url}" não é um endereço http ou https.`);
    return { nome: typeof x === 'string' ? '' : String(x?.nome ?? '').trim(), url };
  });
}

/** Os campos simples da ficha, só os que vieram, já conferidos. */
async function camposDoProjeto(_ctx: Ctx, a: Record<string, any>): Promise<Record<string, unknown>> {
  const c: Record<string, unknown> = {};
  for (const campo of ['descricao', 'objetivo', 'observacoes']) {
    if (a[campo] !== undefined) c[campo] = a[campo] === null ? null : String(a[campo]);
  }
  if (a.tipo !== undefined) c.tipo = a.tipo ? escolhaDe(TIPOS_DO_PROJETO, a.tipo, 'Tipo') : null;
  if (a.status !== undefined) c.status = escolhaDe(STATUS_DO_PROJETO, a.status, 'Status');
  if (a.prioridade !== undefined) c.prioridade = escolhaDe(PRIORIDADES, a.prioridade, 'Prioridade');
  if (a.data_inicio !== undefined) c.data_inicio = data(a.data_inicio, 'data_inicio');
  if (a.previsao_entrega !== undefined) c.previsao_entrega = data(a.previsao_entrega, 'previsao_entrega');
  if (a.repositorios !== undefined) c.repositorios = linksDoProjeto(a.repositorios, 'repositorios');
  if (a.drives !== undefined) c.drives = linksDoProjeto(a.drives, 'drives');
  if (a.link_portal !== undefined) {
    const url = String(a.link_portal ?? '').trim();
    if (url && !/^https?:\/\/\S+$/i.test(url)) throw new ErroFerramenta(`link_portal: "${url}" não é um endereço http ou https.`);
    c.link_portal = url || null;
  }
  return c;
}

/** A entrega pelo id, com o projeto dela, dentro do que a pessoa enxerga. */
async function entregaOuErro(ctx: Ctx, id: unknown) {
  const r = await lembrar(ctx, 'projetos', () => chamar(ctx, 'GET', 'projetos'));
  for (const projeto of (r.projetos ?? []) as any[]) {
    const entrega = (projeto.entregas ?? []).find((e: any) => Number(e.id) === Number(id));
    if (entrega) return { entrega, projeto };
  }
  throw new ErroFerramenta(`Entrega ${id} não encontrada. Veja os ids em ver_projeto (secao entregas).`);
}

/** Os status que se escolhem à mão. "Em andamento" e "Bloqueada" o portal deduz
 *  das tarefas, e por isso não entram. */
const STATUS_DA_ENTREGA = ['Planejada', 'Triagem', 'Entregue', 'Validada', 'Cancelada'];
function statusDaEntrega(pedido: string): string {
  const achado = STATUS_DA_ENTREGA.find(x => semAcento(x) === semAcento(pedido));
  if (!achado) {
    throw new ErroFerramenta(`Status "${pedido}" não se escolhe à mão. Use ${STATUS_DA_ENTREGA.join(', ')}; "Em andamento" e "Bloqueada" vêm das tarefas.`);
  }
  return achado;
}

/** Prioridade da entrega: a posição na fila do cliente, de 1 em diante. */
function prioridadeDaEntrega(v: unknown): number | null {
  if (v === null || v === '' || v === undefined) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new ErroFerramenta('prioridade da entrega é um número inteiro de 1 em diante (a posição na fila), ou null.');
  return n;
}

async function tarefaOuErro(ctx: Ctx, id: unknown) {
  const t = await tarefaVisivel(ctx.db, ctx.usuario, Number(id));
  if (!t) throw new ErroFerramenta(`Tarefa ${id} não encontrada.`);
  return t;
}

// ── Esquemas reaproveitados ─────────────────────────────────────────────────

const umOuVarios = (descricao: string) => ({
  anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
  description: descricao,
});
const idNumero = (descricao: string) => ({ type: 'integer', description: descricao });

const LEITURA = { readOnlyHint: true, openWorldHint: false };
const ESCRITA = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const APAGA = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// ── As ferramentas ──────────────────────────────────────────────────────────

const FERRAMENTAS: Ferramenta<Ctx>[] = [
  {
    name: 'listar_tarefas',
    title: 'Listar tarefas',
    description: 'Lista tarefas com filtro, das mais novas para as mais antigas. Sem filtro de status, '
      + 'traz só as abertas (sem as concluídas e as desconsideradas). A descrição vem cortada em 300 '
      + 'caracteres; use ver_tarefa para o detalhe. Cada tarefa traz o link dela no portal. '
      + 'Tarefa que já voltou para trás depois de entregue (saiu de Em revisão ou de concluída para '
      + 'uma etapa anterior) traz retornos (quantas vezes), ultimo_retorno (de, para, quando, quem) e '
      + 'retorno_aceso (voltou e ainda não foi entregue de novo, o selo "Retornou" do portal). '
      + 'Pagine com cursor enquanto "proximo" vier preenchido.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: umOuVarios('Id do projeto (de listar_projetos). Acha também a tarefa que tem esse projeto entre os seus.'),
        status: umOuVarios('Nome da etapa, como em listar_status.'),
        responsavel: umOuVarios('Id, e-mail ou "eu".'),
        prioridade: umOuVarios('Urgente, Alta, Média ou Baixa.'),
        etiqueta: umOuVarios('Nome da etiqueta, como em listar_etiquetas.'),
        entrega: umOuVarios('Id da entrega.'),
        prazo_de: { type: 'string', description: 'Prazo a partir de (AAAA-MM-DD).' },
        prazo_ate: { type: 'string', description: 'Prazo até (AAAA-MM-DD).' },
        texto: { type: 'string', description: 'Busca no título e na descrição. "#123" acha pelo número.' },
        incluir_concluidas: { type: 'boolean', description: 'Traz também as concluídas e desconsideradas.' },
        retornadas: { type: 'boolean', description: 'Só as que voltaram para trás depois de entregues e ainda não foram entregues de novo (o botão "Retornadas" do portal).' },
        retornaram_desde: { type: 'string', description: 'Só as que voltaram para trás ao menos uma vez a partir deste dia (AAAA-MM-DD), estejam onde estiverem agora. Para incluir as que já fecharam, junte incluir_concluidas.' },
        limite: { type: 'integer', minimum: 1, maximum: 200, description: 'Padrão 50.' },
        cursor: { type: 'string', description: 'O "proximo" da página anterior.' },
      },
    },
    annotations: LEITURA,
    acoes: ['tarefas_filtradas'],
    async executar(a, ctx) {
      const status = await Promise.all(listaDe(a.status).map(s => nomeDaEtapa(ctx, s)));
      const etiquetas = await nomesDasEtiquetas(ctx, listaDe(a.etiqueta));
      const prioridade = listaDe(a.prioridade).map(nomeDaPrioridade);
      const r = await chamar(ctx, 'GET', 'tarefas_filtradas', {
        projeto: listaDe(a.projeto), status, responsavel: listaDe(a.responsavel), prioridade,
        etiqueta: etiquetas, entrega: listaDe(a.entrega),
        prazo_de: a.prazo_de ? data(a.prazo_de, 'prazo_de') : undefined,
        prazo_ate: a.prazo_ate ? data(a.prazo_ate, 'prazo_ate') : undefined,
        texto: a.texto, incluir_concluidas: a.incluir_concluidas ? '1' : undefined,
        retornadas: a.retornadas ? '1' : undefined,
        retornaram_desde: a.retornaram_desde ? data(a.retornaram_desde, 'retornaram_desde') : undefined,
        limite: a.limite, cursor: a.cursor,
      });
      return { ...r, tarefas: (r?.tarefas ?? []).map((t: any) => ({ ...t, link: linkDaTarefa(t.id) })) };
    },
  },
  {
    name: 'ver_tarefa',
    title: 'Ver tarefa',
    description: 'Tudo de uma tarefa: campos, descrição inteira, subtarefas, a conversa com respostas, '
      + 'menções, joinhas e anexos (só os dados do arquivo; o conteúdo vem por baixar_anexo), o '
      + 'histórico de alterações mais recente, o link no portal e quem já abriu a tarefa (vistos: '
      + 'quem, quantas vezes, a primeira e a última). Se a tarefa veio de um chamado do cliente, traz '
      + 'o chamado: número, quem pediu, urgência, as reaberturas e as respostas já dadas ao cliente '
      + '(com o id, para editar ou apagar).',
    inputSchema: {
      type: 'object',
      properties: {
        id: idNumero('Número da tarefa.'),
        historico: { type: 'integer', minimum: 0, maximum: 200, description: 'Quantos eventos do histórico trazer. Padrão 30.' },
      },
      required: ['id'],
    },
    annotations: LEITURA,
    acoes: ['tarefa_atividade', 'tarefa_subtarefas'],
    async executar(a, ctx) {
      const t = await tarefaOuErro(ctx, a.id);
      const [atividade, sub, doChamado] = await Promise.all([
        chamar(ctx, 'GET', 'tarefa_atividade', { id: t.id }),
        chamar(ctx, 'GET', 'tarefa_subtarefas', { id: t.id }),
        // O chamado é complemento: sem ele (ou sem permissão), a tarefa vem igual.
        chamar(ctx, 'GET', 'chamado_da_tarefa', { id: t.id }).catch(() => null),
      ]);
      const ch = doChamado?.chamado ?? null;
      const comentarios: any[] = atividade.comentarios ?? [];
      const linha = (c: any) => ({
        id: Number(c.id), autor: c.usuario_nome, autor_id: c.usuario_id, texto: c.texto,
        criado_em: c.criado_em, editado_em: c.editado_em ?? null,
        mencoes: c.mencoes, joinhas: c.joinhas,
        anexos: (c.anexos ?? []).map((x: any) => ({ id: Number(x.id), nome: x.nome, tipo: x.tipo, tamanho: Number(x.tamanho) })),
      });
      const historico = Number.isFinite(Number(a.historico)) ? Number(a.historico) : 30;
      return {
        id: Number(t.id),
        link: linkDaTarefa(t.id),
        titulo: t.titulo,
        descricao: t.descricao ?? '',
        projeto: { id: t.projeto_id, nome: t.projeto_nome },
        // A tarefa pode valer para mais de um projeto. O primeiro e o principal,
        // que e de quem sao a entrega e a ordem no quadro.
        projetos: projetosDaTarefa(t),
        entrega: t.entrega_id ? { id: Number(t.entrega_id), titulo: t.entrega_titulo } : null,
        status: t.status,
        prioridade: t.prioridade,
        complexidade: t.complexidade ?? null,
        responsaveis: await comNomes(ctx, donosDaTarefa(t)),
        prazo: t.prazo ?? null,
        etiquetas: etiquetasDaLinha(t),
        concluida_em: t.concluida_em ?? null,
        criado_em: t.criado_em,
        criado_por: t.criado_por_nome ?? null,
        subtarefas: (sub.subtarefas ?? []).map((s: any) => ({
          id: Number(s.id), titulo: s.titulo, feita: Number(s.feita) === 1,
          // O passo de cima, quando este é subitem dele. Nulo no primeiro nível.
          pai_id: s.pai_id == null ? null : Number(s.pai_id),
        })),
        comentarios: comentarios.filter(c => c.pai_id == null).map(c => ({
          ...linha(c),
          respostas: comentarios.filter(r => Number(r.pai_id) === Number(c.id)).map(linha),
        })),
        historico: (atividade.eventos ?? []).slice(0, historico).map((e: any) => ({
          quem: e.usuario_nome, acao: e.acao, campo: e.campo, de: e.de, para: e.para, quando: e.criado_em,
        })),
        // Quem abriu a tarefa no portal. Visitas a menos de dez minutos uma da
        // outra contam como uma só.
        vistos: (atividade.vistos ?? []).map((v: any) => ({
          quem: v.nome ?? 'alguém que saiu do portal', quem_id: v.usuario_id, vezes: Number(v.vezes) || 1,
          primeira: v.primeira_em, ultima: v.ultima_em,
        })),
        // O pedido do cliente por trás da tarefa, e o que o time já respondeu a
        // ele no painel (o que o cliente lê). Nulo quando a tarefa é interna.
        chamado: ch ? {
          numero: ch.numero, titulo: ch.titulo, solicitante: ch.solicitante, email: ch.email ?? null,
          urgencia: ch.urgencia, tipo: ch.tipo ?? null, aberto_em: ch.criado_em,
          reaberturas: (ch.reaberturas ?? []).map((e: any) => ({ autor: e.autor, texto: e.texto, quando: e.criado_em })),
          respostas_ao_cliente: (ch.respostas ?? []).map((r: any) => ({
            id: Number(r.id), texto: r.texto, autor: r.autor_nome ?? null, quando: r.criado_em,
            editada_em: r.editado_em ?? null, minha: !!r.minha,
          })),
        } : null,
      };
    },
  },
  {
    name: 'criar_tarefa',
    title: 'Criar tarefa',
    description: 'Cria uma tarefa num projeto. Sem status, ela nasce na etapa de entrada. A descrição '
      + 'aceita a marcação leve do portal (**negrito**, *itálico*, __sublinhado__, "- item"). Se uma '
      + 'etiqueta exigir comentário, ou bloquear, informe comentario_etiqueta: o de bloqueio vira o motivo '
      + 'preso à etiqueta, que o cliente lê na visão executiva.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto_id: { type: 'string', description: 'Id do projeto principal (de listar_projetos).' },
        projetos: {
          type: 'array', items: { type: 'string' },
          description: 'Outros projetos a que a tarefa também pertence. O principal entra sozinho.',
        },
        titulo: { type: 'string' },
        descricao: { type: 'string' },
        status: { type: 'string', description: 'Nome da etapa.' },
        prioridade: { type: 'string', description: 'Urgente, Alta, Média ou Baixa. Padrão Média.' },
        complexidade: {
          type: 'string',
          description: 'Difícil, Moderada ou Simples. Sem ela, a tarefa fica sem complexidade.',
        },
        responsaveis: { type: 'array', items: { type: 'string' }, description: 'Ids, e-mails ou "eu".' },
        prazo: { type: 'string', description: 'AAAA-MM-DD.' },
        etiquetas: { type: 'array', items: { type: 'string' } },
        entrega_id: { type: 'integer', description: 'Entrega do projeto a que a tarefa pertence.' },
        subtarefas: { type: 'array', items: { type: 'string' }, description: 'Passos, na ordem.' },
        comentario_etiqueta: { type: 'string', description: 'O porquê, quando a etiqueta pede ou bloqueia. Na que bloqueia, vira o motivo preso à etiqueta, que o cliente lê na visão executiva, e não entra na conversa.' },
        motivos_bloqueio: {
          type: 'object', additionalProperties: { type: 'string' },
          description: 'O motivo de cada etiqueta de bloqueio, pelo nome dela. Serve para escrever ou reescrever o motivo de uma que a tarefa já carrega. O cliente lê na visão executiva.',
        },
      },
      required: ['projeto_id', 'titulo'],
    },
    annotations: ESCRITA,
    acoes: ['salvar_tarefa', 'tarefa_status_configs', 'tarefa_etiquetas'],
    async executar(a, ctx) {
      const corpo = {
        projeto_id: String(a.projeto_id),
        projetos: [String(a.projeto_id), ...listaDe(a.projetos)],
        titulo: String(a.titulo),
        descricao: a.descricao != null ? String(a.descricao) : null,
        status: a.status ? await nomeDaEtapa(ctx, String(a.status)) : undefined,
        prioridade: a.prioridade ? nomeDaPrioridade(String(a.prioridade)) : 'Média',
        complexidade: a.complexidade !== undefined ? nomeDaComplexidade(String(a.complexidade)) : '',
        responsaveis: await idsDasPessoas(ctx, listaDe(a.responsaveis)),
        prazo: a.prazo ? data(a.prazo, 'prazo') : null,
        etiquetas: await nomesDasEtiquetas(ctx, listaDe(a.etiquetas)),
        entrega_id: a.entrega_id ?? null,
        subtarefas: listaDe(a.subtarefas).map(titulo => ({ titulo })),
        comentario_etiqueta: a.comentario_etiqueta,
        motivos_bloqueio: a.motivos_bloqueio,
      };
      const r = await chamar(ctx, 'POST', 'salvar_tarefa', corpo);
      return {
        id: Number(r.id), link: linkDaTarefa(r.id), status: r.status,
        responsaveis: await comNomes(ctx, r.responsaveis ?? []), projetos: r.projetos ?? [],
      };
    },
  },
  {
    name: 'editar_tarefa',
    title: 'Editar tarefa',
    description: 'Altera só os campos informados; o resto fica como está. Mover de etapa é trocar o '
      + 'status. Responsáveis e etiquetas podem ser trocados inteiros (responsaveis, etiquetas) ou '
      + 'somados e tirados (adicionar_*, remover_*). prazo: null apaga o prazo.',
    inputSchema: {
      type: 'object',
      properties: {
        id: idNumero('Número da tarefa.'),
        titulo: { type: 'string' },
        descricao: { type: 'string' },
        status: { type: 'string', description: 'Nome da etapa.' },
        prioridade: { type: 'string' },
        complexidade: {
          type: 'string',
          description: 'Difícil, Moderada, Simples - ou "" para tirar a marca.',
        },
        responsaveis: { type: 'array', items: { type: 'string' } },
        adicionar_responsaveis: { type: 'array', items: { type: 'string' } },
        remover_responsaveis: { type: 'array', items: { type: 'string' } },
        prazo: { type: ['string', 'null'], description: 'AAAA-MM-DD, ou null para apagar.' },
        etiquetas: { type: 'array', items: { type: 'string' } },
        adicionar_etiquetas: { type: 'array', items: { type: 'string' } },
        remover_etiquetas: { type: 'array', items: { type: 'string' } },
        projeto_id: { type: 'string', description: 'Muda o projeto principal da tarefa.' },
        projetos: {
          type: 'array', items: { type: 'string' },
          description: 'Troca a lista inteira de projetos. Sem ela, a de antes fica como está.',
        },
        entrega_id: { type: ['integer', 'null'] },
        comentario_etiqueta: { type: 'string', description: 'O porquê, quando a etiqueta pede ou bloqueia. Na que bloqueia, vira o motivo preso à etiqueta, que o cliente lê na visão executiva, e não entra na conversa.' },
        motivos_bloqueio: {
          type: 'object', additionalProperties: { type: 'string' },
          description: 'O motivo de cada etiqueta de bloqueio, pelo nome dela. Serve para escrever ou reescrever o motivo de uma que a tarefa já carrega. O cliente lê na visão executiva.',
        },
      },
      required: ['id'],
    },
    annotations: ESCRITA,
    acoes: ['salvar_tarefa', 'tarefa_status_configs', 'tarefa_etiquetas'],
    async executar(a, ctx) {
      const t = await tarefaOuErro(ctx, a.id);

      let donos = donosDaTarefa(t);
      if (a.responsaveis !== undefined) donos = await idsDasPessoas(ctx, listaDe(a.responsaveis));
      const somar = await idsDasPessoas(ctx, listaDe(a.adicionar_responsaveis));
      const tirar = await idsDasPessoas(ctx, listaDe(a.remover_responsaveis));
      donos = [...new Set([...donos, ...somar])].filter(id => !tirar.includes(id));

      let etiquetas = etiquetasDaLinha(t);
      if (a.etiquetas !== undefined) etiquetas = await nomesDasEtiquetas(ctx, listaDe(a.etiquetas));
      const postas = await nomesDasEtiquetas(ctx, listaDe(a.adicionar_etiquetas));
      // Tirar compara sem acento, e não pelo catálogo: uma etiqueta que saiu
      // de Configurações ainda precisa poder ser tirada da tarefa.
      const tirarEtq = listaDe(a.remover_etiquetas).map(semAcento);
      etiquetas = [...new Set([...etiquetas, ...postas])].filter(e => !tirarEtq.includes(semAcento(e)));

      const principal = a.projeto_id !== undefined ? String(a.projeto_id) : String(t.projeto_id);
      const corpo = {
        id: Number(t.id),
        projeto_id: principal,
        projetos: a.projetos !== undefined
          ? [principal, ...listaDe(a.projetos)]
          : [principal, ...projetosDaTarefa(t).filter(p => p !== principal)],
        entrega_id: a.entrega_id !== undefined ? a.entrega_id : t.entrega_id,
        titulo: a.titulo !== undefined ? String(a.titulo) : t.titulo,
        descricao: a.descricao !== undefined ? String(a.descricao) : t.descricao,
        status: a.status !== undefined ? await nomeDaEtapa(ctx, String(a.status)) : t.status,
        prioridade: a.prioridade !== undefined ? nomeDaPrioridade(String(a.prioridade)) : t.prioridade,
        // Não mandar o campo deixa como está; mandar vazio tira a marca.
        complexidade: a.complexidade !== undefined
          ? nomeDaComplexidade(String(a.complexidade))
          : (t.complexidade ?? ''),
        responsaveis: donos,
        prazo: a.prazo !== undefined ? data(a.prazo, 'prazo') : t.prazo,
        etiquetas,
        comentario_etiqueta: a.comentario_etiqueta,
        motivos_bloqueio: a.motivos_bloqueio,
      };
      const r = await chamar(ctx, 'POST', 'salvar_tarefa', corpo);
      return {
        id: Number(t.id), status: r.status, concluida_em: r.concluida_em ?? null,
        responsaveis: await comNomes(ctx, r.responsaveis ?? []), etiquetas,
        projetos: r.projetos ?? [],
      };
    },
  },
  {
    name: 'abrir_chamado',
    title: 'Abrir chamado do cliente',
    description: 'Abre um chamado no painel de chamados do cliente, em nome dele, como se ele tivesse '
      + 'aberto pelo painel: o cliente acompanha por lá, e a tarefa do time nasce sozinha na etapa de '
      + 'entrada, com o gestor do projeto, as etiquetas Cliente e Chamado (mais Bug ou Melhoria) e o '
      + 'prazo de dois dias úteis. Não crie a tarefa à parte. Use só quando pedirem um chamado; para '
      + 'trabalho interno, criar_tarefa.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto_id: { type: 'string', description: 'Id do projeto do cliente (de listar_projetos).' },
        titulo: { type: 'string', description: 'De 3 a 140 caracteres.' },
        descricao: { type: 'string', description: 'O que está acontecendo ou o que se pede. Pelo menos 5 caracteres.' },
        solicitante: { type: 'string', description: 'Quem do cliente está pedindo (nome).' },
        tipo: { type: 'string', enum: ['bug', 'melhoria'], description: 'bug: algo quebrou; melhoria: algo novo ou diferente.' },
        urgencia: { type: 'string', description: 'Urgente, Alta, Média ou Baixa.' },
        links: { type: 'array', items: { type: 'string' }, description: 'Até 5 endereços http ou https.' },
        anexos: {
          type: 'array',
          description: 'Imagem ou PDF, até 5 e 4 MB somados, em base64.',
          items: {
            type: 'object',
            properties: {
              nome: { type: 'string' },
              tipo: { type: 'string', description: 'image/png, image/jpeg, image/gif, image/webp ou application/pdf.' },
              base64: { type: 'string', description: 'Conteúdo em base64, sem o prefixo data:.' },
            },
            required: ['nome', 'tipo', 'base64'],
          },
        },
      },
      required: ['projeto_id', 'titulo', 'descricao', 'solicitante', 'tipo', 'urgencia'],
    },
    annotations: ESCRITA,
    acoes: ['abrir_chamado_cliente'],
    async executar(a, ctx) {
      const tipo = semAcento(String(a.tipo ?? ''));
      if (tipo !== 'bug' && tipo !== 'melhoria') throw new ErroFerramenta('tipo precisa ser bug ou melhoria.');
      const r = await chamar(ctx, 'POST', 'abrir_chamado_cliente', {
        projeto_id: String(a.projeto_id),
        titulo: String(a.titulo ?? ''),
        descricao: String(a.descricao ?? ''),
        solicitante: String(a.solicitante ?? ''),
        tipo,
        urgencia: nomeDaPrioridade(String(a.urgencia ?? '')),
        links: listaDe(a.links),
        anexos: Array.isArray(a.anexos) ? a.anexos : [],
      });
      return {
        chamado: r.numero, tarefa_id: r.tarefa_id, etapa: r.status, previsao: r.previsao,
        responsavel: r.responsavel, anexos: r.anexos, painel: r.painel,
      };
    },
  },
  {
    name: 'responder_chamado',
    title: 'Responder ao cliente no chamado',
    description: 'Escreve a resposta ao cliente que aparece no painel de chamados dele, dentro do chamado. '
      + 'É a única escrita do time que o cliente lê (o comentário da tarefa é interno). Aponte pela '
      + 'tarefa (tarefa_id) ou pelo chamado: projeto e numero do chamado no painel. Sai assinada pela '
      + 'pessoa conectada. Não manda e-mail nem WhatsApp: o cliente lê ao abrir o painel. Aceita a '
      + 'marcação leve. Escreva para o cliente, sem jargão interno.',
    inputSchema: {
      type: 'object',
      properties: {
        tarefa_id: idNumero('Número da tarefa do chamado.'),
        projeto: { type: 'string', description: 'Com numero, no lugar de tarefa_id: id, código, nome ou cliente.' },
        numero: idNumero('Número do chamado no painel do projeto.'),
        texto: { type: 'string', description: 'A resposta, como o cliente vai ler. De 2 a 6000 caracteres.' },
      },
      required: ['texto'],
    },
    annotations: ESCRITA,
    acoes: ['responder_chamado_cliente'],
    async executar(a, ctx) {
      let tarefaId = a.tarefa_id != null ? Number(a.tarefa_id) : null;
      let numero: number | null = null;
      if (tarefaId == null) {
        if (a.projeto == null || a.numero == null) throw new ErroFerramenta('Diga a tarefa (tarefa_id) ou o chamado (projeto e numero).');
        const projeto = await projetoOuErro(ctx, a.projeto);
        const r = await ctx.db.execute({
          sql: 'SELECT tarefa_id, numero FROM chamados_cliente WHERE projeto_id = ? AND numero = ?',
          args: [String(projeto.id), Number(a.numero)],
        });
        const linha = r.rows[0];
        if (!linha) throw new ErroFerramenta(`O projeto ${projeto.nome} não tem o chamado ${a.numero}.`);
        if (linha.tarefa_id == null) throw new ErroFerramenta(`O chamado ${a.numero} não tem tarefa, e a resposta sai pela tarefa.`);
        tarefaId = Number(linha.tarefa_id);
        numero = Number(linha.numero);
      }
      // Mesmo corte de quem enxerga a tarefa, antes de escrever para fora.
      await tarefaOuErro(ctx, tarefaId);
      const r = await chamar(ctx, 'POST', 'responder_chamado_cliente', { tarefa_id: tarefaId, texto: String(a.texto ?? '') });
      return { id: Number(r.id), tarefa_id: tarefaId, ...(numero != null ? { chamado: numero } : {}), criado_em: r.criado_em };
    },
  },
  {
    name: 'editar_resposta_chamado',
    title: 'Editar resposta ao cliente',
    description: 'Troca o texto de uma resposta ao cliente já enviada (o id vem de ver_tarefa, em '
      + 'chamado.respostas_ao_cliente). Só quem escreveu edita. No painel, ela aparece como editada.',
    inputSchema: {
      type: 'object',
      properties: { id: idNumero('Id da resposta.'), texto: { type: 'string' } },
      required: ['id', 'texto'],
    },
    annotations: ESCRITA,
    acoes: ['editar_resposta_chamado_cliente'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'POST', 'editar_resposta_chamado_cliente', { id: Number(a.id), texto: String(a.texto ?? '') });
      return { id: Number(a.id), editada_em: r.editado_em };
    },
  },
  {
    name: 'apagar_resposta_chamado',
    title: 'Apagar resposta ao cliente',
    description: 'Apaga uma resposta ao cliente já enviada (id de ver_tarefa). Só quem escreveu apaga. '
      + 'Some do painel do cliente na próxima vez que ele abrir. Não tem volta: confirme antes.',
    inputSchema: { type: 'object', properties: { id: idNumero('Id da resposta.') }, required: ['id'] },
    annotations: APAGA,
    acoes: ['apagar_resposta_chamado_cliente'],
    async executar(a, ctx) {
      await chamar(ctx, 'POST', 'apagar_resposta_chamado_cliente', { id: Number(a.id) });
      return { apagada: Number(a.id) };
    },
  },
  {
    name: 'adicionar_subtarefa',
    title: 'Adicionar subtarefa',
    description: 'Acrescenta um passo no fim da lista de subtarefas.',
    inputSchema: {
      type: 'object',
      properties: { tarefa_id: idNumero('Número da tarefa.'), titulo: { type: 'string' } },
      required: ['tarefa_id', 'titulo'],
    },
    annotations: ESCRITA,
    acoes: ['add_tarefa_subtarefa'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'POST', 'add_tarefa_subtarefa', { tarefa_id: Number(a.tarefa_id), titulo: a.titulo });
      return r.subtarefa;
    },
  },
  {
    name: 'editar_subtarefa',
    title: 'Editar subtarefa',
    description: 'Renomeia a subtarefa ou marca como feita e não feita.',
    inputSchema: {
      type: 'object',
      properties: {
        id: idNumero('Id da subtarefa (de ver_tarefa).'),
        titulo: { type: 'string' },
        feita: { type: 'boolean' },
      },
      required: ['id'],
    },
    annotations: ESCRITA,
    acoes: ['atualizar_tarefa_subtarefa'],
    async executar(a, ctx) {
      if (a.titulo === undefined && a.feita === undefined) throw new ErroFerramenta('Informe titulo ou feita.');
      await chamar(ctx, 'POST', 'atualizar_tarefa_subtarefa', { id: Number(a.id), titulo: a.titulo, feita: a.feita });
      return { ok: true };
    },
  },
  {
    name: 'excluir_subtarefa',
    title: 'Excluir subtarefa',
    description: 'Apaga um passo da lista de subtarefas.',
    inputSchema: { type: 'object', properties: { id: idNumero('Id da subtarefa.') }, required: ['id'] },
    annotations: APAGA,
    acoes: ['excluir_tarefa_subtarefa'],
    async executar(a, ctx) {
      await chamar(ctx, 'POST', 'excluir_tarefa_subtarefa', { id: Number(a.id) });
      return { ok: true };
    },
  },
  {
    name: 'comentar',
    title: 'Comentar na tarefa',
    description: 'Escreve na conversa da tarefa, como a pessoa conectada. responder_a põe o comentário '
      + 'na conversa de outro (resposta desce um nível só). mencionar marca pessoas (id ou e-mail): a '
      + 'marca entra no começo do texto se ainda não estiver nele. Anexos vão em base64, até 8 MB cada.',
    inputSchema: {
      type: 'object',
      properties: {
        tarefa_id: idNumero('Número da tarefa.'),
        texto: { type: 'string', description: 'Aceita a marcação leve do portal.' },
        responder_a: idNumero('Id do comentário a responder.'),
        mencionar: { type: 'array', items: { type: 'string' } },
        anexos: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              nome: { type: 'string', description: 'Nome do arquivo, com extensão.' },
              tipo: { type: 'string', description: 'MIME, como image/png. Padrão application/octet-stream.' },
              base64: { type: 'string', description: 'Conteúdo em base64, sem o prefixo data:.' },
            },
            required: ['nome', 'base64'],
          },
        },
      },
      required: ['tarefa_id'],
    },
    annotations: ESCRITA,
    acoes: ['add_tarefa_comentario'],
    async executar(a, ctx) {
      let texto = String(a.texto ?? '').trim();
      const marcados = new Set([...texto.matchAll(MARCA)].map(m => m[2]));
      const pedidos = await comNomes(ctx, await idsDasPessoas(ctx, listaDe(a.mencionar)));
      const faltam = pedidos.filter(p => !marcados.has(p.id));
      if (faltam.length) texto = `${faltam.map(p => `@[${p.nome}](${p.id})`).join(' ')} ${texto}`.trim();
      const mencoes = [...new Set([...texto.matchAll(MARCA)].map(m => m[2]))];

      const anexos = (Array.isArray(a.anexos) ? a.anexos : []).map((x: any) => {
        const base64 = String(x?.base64 ?? '').replace(/^data:[^,]*,/, '');
        return {
          nome: String(x?.nome ?? ''), tipo: String(x?.tipo ?? 'application/octet-stream'),
          base64, tamanho: Buffer.from(base64, 'base64').length,
        };
      });
      const r = await chamar(ctx, 'POST', 'add_tarefa_comentario', {
        tarefa_id: Number(a.tarefa_id), texto, pai_id: a.responder_a ?? null, mencoes, anexos,
      });
      return { id: Number(r.id), criado_em: r.criado_em };
    },
  },
  {
    name: 'excluir_comentario',
    title: 'Excluir comentário',
    description: 'Apaga um comentário da pessoa conectada, com as respostas dele. Comentário de outra pessoa não pode ser apagado.',
    inputSchema: { type: 'object', properties: { id: idNumero('Id do comentário.') }, required: ['id'] },
    annotations: APAGA,
    acoes: ['excluir_tarefa_comentario'],
    async executar(a, ctx) {
      await chamar(ctx, 'POST', 'excluir_tarefa_comentario', { id: Number(a.id) });
      return { ok: true };
    },
  },
  {
    name: 'joinha_comentario',
    title: 'Joinha no comentário',
    description: 'Dá (ou tira, com ligar: false) o joinha da pessoa conectada num comentário.',
    inputSchema: {
      type: 'object',
      properties: { id: idNumero('Id do comentário.'), ligar: { type: 'boolean', description: 'Padrão true.' } },
      required: ['id'],
    },
    annotations: { ...ESCRITA, idempotentHint: true },
    acoes: ['joinha_tarefa_comentario'],
    async executar(a, ctx) {
      await chamar(ctx, 'POST', 'joinha_tarefa_comentario', { id: Number(a.id), ligar: a.ligar !== false });
      return { ok: true };
    },
  },
  {
    name: 'baixar_anexo',
    title: 'Baixar anexo',
    description: 'O conteúdo de um anexo de comentário (id de ver_tarefa). Imagem volta como imagem; '
      + 'texto volta como texto; o resto volta como arquivo em base64.',
    inputSchema: { type: 'object', properties: { id: idNumero('Id do anexo.') }, required: ['id'] },
    annotations: LEITURA,
    acoes: ['tarefa_comentario_anexo_base64'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'GET', 'tarefa_comentario_anexo_base64', { id: Number(a.id) });
      const tipo = String(r?.tipo ?? 'application/octet-stream');
      const nome = String(r?.nome ?? `anexo-${a.id}`);
      const base64 = String(r?.base64 ?? '').replace(/^data:[^,]*,/, '');
      const uri = `portal-sheep://anexo/${Number(a.id)}/${encodeURIComponent(nome)}`;
      if (tipo.startsWith('image/')) {
        return { content: [{ type: 'text', text: nome }, { type: 'image', data: base64, mimeType: tipo }] };
      }
      if (tipo.startsWith('text/') || /json|xml|csv|markdown|yaml/.test(tipo)) {
        const texto = Buffer.from(base64, 'base64').toString('utf8');
        return { content: [{ type: 'resource', resource: { uri, mimeType: tipo, text: texto } }] };
      }
      return { content: [{ type: 'resource', resource: { uri, mimeType: tipo, blob: base64 } }] };
    },
  },
  {
    name: 'listar_reunioes',
    title: 'Listar reuniões',
    description: 'As reuniões registradas nos projetos e nas oportunidades, da mais recente para a mais antiga: '
      + 'de quem é, quando, assunto, o resumo (as notas), quem participou, as entregas em que foi tratada '
      + '(entregas) e se há transcrição do Fireflies (tem_transcricao). Filtra por entrega (id de ver_projeto, '
      + 'secao entregas). A transcrição inteira vem por transcricao_da_reuniao. Quem é membro vê só as dos '
      + 'projetos da equipe dele.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Id do projeto (de listar_projetos).' },
        oportunidade: { type: 'string', description: 'Id da oportunidade.' },
        entrega: { type: 'integer', description: 'Só as reuniões em que esta entrega foi tratada (id de ver_projeto).' },
        de: { type: 'string', description: 'A partir de (AAAA-MM-DD).' },
        ate: { type: 'string', description: 'Até (AAAA-MM-DD).' },
        texto: { type: 'string', description: 'Busca no assunto e no resumo.' },
        limite: { type: 'integer', minimum: 1, maximum: 50, description: 'Padrão 20.' },
      },
    },
    annotations: LEITURA,
    acoes: ['reunioes_lista'],
    async executar(a, ctx) {
      return chamar(ctx, 'GET', 'reunioes_lista', {
        projeto_id: a.projeto, oportunidade_id: a.oportunidade, entrega_id: a.entrega,
        de: a.de ? data(a.de, 'de') : undefined, ate: a.ate ? data(a.ate, 'ate') : undefined,
        texto: a.texto, limite: a.limite,
      });
    },
  },
  {
    name: 'buscar_no_fireflies',
    title: 'Buscar no Fireflies',
    description: 'As reuniões da conta do Fireflies, anexadas a um projeto do portal ou não, da mais recente para a mais '
      + 'antiga: id do Fireflies (fireflies_id), título, data, duração, participantes e link. Busca no título e nos '
      + 'participantes (texto) e filtra pelo dia (de, ate). Sem filtro, as mais recentes. O resumo vem por '
      + 'resumo_do_fireflies e a conversa por transcricao_da_reuniao, com o fireflies_id.',
    inputSchema: {
      type: 'object',
      properties: {
        texto: { type: 'string', description: 'Parte do título ou nome/e-mail de quem participou. Uma palavra acha mais que uma frase.' },
        de: { type: 'string', description: 'A partir do dia (AAAA-MM-DD).' },
        ate: { type: 'string', description: 'Até o dia (AAAA-MM-DD).' },
        limite: { type: 'integer', minimum: 1, maximum: 100, description: 'Padrão 30.' },
      },
    },
    annotations: LEITURA,
    acoes: ['fireflies_reunioes'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'GET', 'fireflies_reunioes', {
        busca: a.texto, de: a.de ? data(a.de, 'de') : undefined, ate: a.ate ? data(a.ate, 'ate') : undefined,
        limite: a.limite ?? 30,
      });
      return {
        reunioes: (r?.reunioes ?? []).map((m: any) => ({
          fireflies_id: m.id, titulo: m.titulo, data: m.data, duracao_minutos: m.duracao, participantes: m.participantes, link: m.url,
        })),
      };
    },
  },
  {
    name: 'resumo_do_fireflies',
    title: 'Resumo do Fireflies',
    description: 'O resumo que o Fireflies fez de uma reunião: visão geral, tópicos, palavras-chave e itens de ação, '
      + 'pelo fireflies_id (de buscar_no_fireflies ou de listar_reunioes). Vale o corte de listar_reunioes: reunião '
      + 'de projeto, só para a equipe dele; solta na conta, só para quem anexa reuniões.',
    inputSchema: {
      type: 'object',
      properties: { fireflies_id: { type: 'string', description: 'O id da reunião no Fireflies.' } },
      required: ['fireflies_id'],
    },
    annotations: LEITURA,
    acoes: ['fireflies_reuniao'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'GET', 'fireflies_reuniao', { id: String(a.fireflies_id) });
      const m = r?.reuniao ?? {};
      return {
        fireflies_id: m.id, titulo: m.titulo, data: m.data, duracao_minutos: m.duracao, participantes: m.participantes, link: m.url,
        resumo: m.resumo ?? null, topicos: m.detalhe?.topicos ?? null, itens_de_acao: m.detalhe?.acoes ?? null,
        palavras_chave: m.detalhe?.palavras ?? [],
      };
    },
  },
  {
    name: 'transcricao_da_reuniao',
    title: 'Transcrição da reunião',
    description: 'A transcrição inteira de uma reunião do Fireflies, fala por fala, numerada (n), com o minuto em que '
      + 'começou (inicio) e quem falou: pelo id da reunião no portal (reuniao) ou direto pelo id do Fireflies '
      + '(fireflies_id), para a que não foi anexada a projeto nenhum. Use a_partir e limite para ler aos pedaços.',
    inputSchema: {
      type: 'object',
      properties: {
        reuniao: { type: 'integer', description: 'Id da reunião no portal (de listar_reunioes).' },
        fireflies_id: { type: 'string', description: 'Id da reunião no Fireflies (de buscar_no_fireflies), no lugar de reuniao.' },
        a_partir: { type: 'integer', minimum: 1, description: 'Primeira fala a trazer (n). Padrão 1.' },
        limite: { type: 'integer', minimum: 1, maximum: 5000, description: 'Quantas falas. Padrão 400.' },
      },
    },
    annotations: LEITURA,
    acoes: ['reunioes_lista', 'fireflies_transcricao'],
    async executar(a, ctx) {
      let r: any;
      if (a.reuniao != null && a.reuniao !== '') {
        const lista = await chamar(ctx, 'GET', 'reunioes_lista', { id: a.reuniao, limite: 1 });
        r = lista?.reunioes?.[0];
        if (!r) throw new Error(`Reunião ${a.reuniao} não encontrada, ou fora do que esta pessoa vê.`);
        if (!r.fireflies_id) throw new Error('Esta reunião não veio do Fireflies e não tem transcrição; o resumo dela está em listar_reunioes.');
      } else if (a.fireflies_id) {
        // Direto do Fireflies: a reunião pode não estar em projeto nenhum.
        r = { id: null, fireflies_id: String(a.fireflies_id), assunto: null, data: null, projeto: null, oportunidade: null, participantes: [] };
      } else {
        throw new Error('Diga a reunião: reuniao (id no portal) ou fireflies_id.');
      }
      const t = await chamar(ctx, 'GET', 'fireflies_transcricao', { id: r.fireflies_id });
      const minuto = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      const falas = (t?.frases ?? []).map((f: any, i: number) => ({ n: i + 1, inicio: minuto(Number(f.inicio) || 0), quem: f.quem, texto: f.texto }));
      const desde = Math.max(1, Number(a.a_partir) || 1);
      const quantas = Math.min(Math.max(Number(a.limite) || 400, 1), 5000);
      const trecho = falas.slice(desde - 1, desde - 1 + quantas);
      const ultima = desde - 1 + trecho.length;
      return {
        reuniao: { id: r.id, fireflies_id: r.fireflies_id, assunto: r.assunto ?? t?.titulo ?? null, data: r.data ?? t?.data ?? null, projeto: r.projeto, oportunidade: r.oportunidade },
        titulo: t?.titulo ?? r.assunto, data: t?.data ?? r.data, duracao_minutos: t?.duracao ?? null,
        participantes: t?.participantes ?? r.participantes,
        total_de_falas: falas.length,
        falas: trecho,
        proxima: ultima < falas.length ? ultima + 1 : null,
      };
    },
  },
  {
    name: 'gravacao_da_reuniao',
    title: 'Gravação da reunião',
    description: 'O link do vídeo e do áudio de uma reunião gravada pelo Fireflies, para a pessoa abrir e assistir: '
      + 'pelo id da reunião no portal (reuniao) ou pelo id do Fireflies (fireflies_id). O link é assinado pelo '
      + 'Fireflies e expira em poucos dias, então peça de novo em vez de guardar. Você não assiste ao vídeo: para '
      + 'saber o que foi dito, use transcricao_da_reuniao. Vale o corte de listar_reunioes: reunião de projeto, só '
      + 'para a equipe dele; solta na conta, só para quem anexa reuniões.',
    inputSchema: {
      type: 'object',
      properties: {
        reuniao: { type: 'integer', description: 'Id da reunião no portal (de listar_reunioes).' },
        fireflies_id: { type: 'string', description: 'Id da reunião no Fireflies (de buscar_no_fireflies), no lugar de reuniao.' },
      },
    },
    annotations: LEITURA,
    acoes: ['reunioes_lista', 'fireflies_gravacao'],
    async executar(a, ctx) {
      let r: any;
      if (a.reuniao != null && a.reuniao !== '') {
        const lista = await chamar(ctx, 'GET', 'reunioes_lista', { id: a.reuniao, limite: 1 });
        r = lista?.reunioes?.[0];
        if (!r) throw new Error(`Reunião ${a.reuniao} não encontrada, ou fora do que esta pessoa vê.`);
        if (!r.fireflies_id) throw new Error('Esta reunião não veio do Fireflies e não tem gravação; o resumo dela está em listar_reunioes.');
      } else if (a.fireflies_id) {
        r = { id: null, fireflies_id: String(a.fireflies_id), assunto: null, data: null, projeto: null };
      } else {
        throw new Error('Diga a reunião: reuniao (id no portal) ou fireflies_id.');
      }
      const g = await chamar(ctx, 'GET', 'fireflies_gravacao', { id: r.fireflies_id });
      return {
        reuniao: { id: r.id, fireflies_id: r.fireflies_id, assunto: r.assunto ?? null, data: r.data ?? null, projeto: r.projeto ?? null },
        video: g?.video ?? null,
        audio: g?.audio ?? null,
        pagina_no_fireflies: `https://app.fireflies.ai/view/${encodeURIComponent(String(r.fireflies_id))}`,
        aviso: 'O link do vídeo e do áudio expira em poucos dias. Para abrir depois, peça a gravação de novo.',
      };
    },
  },
  {
    name: 'listar_projetos',
    title: 'Listar projetos',
    description: 'Os projetos em que a pessoa conectada pode ter tarefas, com os links, a equipe e as entregas de cada um, '
      + 'o grupo do WhatsApp do cliente vinculado ao projeto (whatsapp), quando houver, e a logo do cliente '
      + '(logo: url e detalhe, quando a logo tem desenho interno que não pode virar silhueta) '
      + 'e os links do projeto (links): portal, a ficha do projeto, para o time; chamados, o painel '
      + 'em que o cliente abre e acompanha os chamados sem login, e acompanha o board do projeto '
      + 'quando ele está ligado; sistema, o endereço do que foi entregue, quando há. '
      + 'O projeto "geral" guarda as demandas que não são de projeto nenhum.',
    inputSchema: {
      type: 'object',
      properties: {
        busca: { type: 'string', description: 'Só os projetos cujo nome, cliente ou código contém este texto.' },
      },
    },
    annotations: LEITURA,
    acoes: ['tarefas_projetos'],
    async executar(a, ctx) {
      const [r, gravadas] = await Promise.all([chamar(ctx, 'GET', 'tarefas_projetos'), logosGravadas(ctx.db)]);
      const base = enderecoDoPortal();
      const busca = semAcento(String(a.busca ?? ''));
      // A logo anexada pelo portal vale quando a casa não tem a marca em arquivo.
      const gravadaDe = (cliente: unknown) => gravadas.find(g => semAcento(g.nome) === semAcento(String(cliente ?? '')));
      const projetos = (r.projetos ?? [])
        .filter((p: any) => !busca || [p.nome, p.cliente, p.codigo, p.id].some(x => x != null && semAcento(String(x)).includes(busca)))
        .map(({ chamados_token, publico_token, link_portal, entregas, equipe, ...p }: any) => {
          const estatica = marcaDoCliente(p.cliente);
          const gravada = estatica ? undefined : gravadaDe(p.cliente);
          const m = estatica ?? (gravada ? { src: gravada.src, detalhe: true } : undefined);
          // O projeto geral não é de cliente: não tem painel nem página para mandar.
          const deCliente = String(p.id) !== 'geral';
          // Os links logo depois do nome: se a resposta vier cortada, o que
          // mais se pede não é o que fica de fora.
          return {
            ...p,
            links: {
              portal: deCliente ? `${base}/projetos/${encodeURIComponent(String(p.id))}` : null,
              chamados: deCliente && chamados_token ? `${base}/chamados/${String(chamados_token)}` : null,
              sistema: String(link_portal ?? '').trim() || null,
            },
            logo: m ? { url: `${base}${m.src}`, detalhe: !!m.detalhe } : null,
            equipe: equipe ?? [],
            entregas: entregas ?? [],
          };
        });
      // Teto da resposta: o cliente do MCP corta o que passa. Com muitos
      // projetos e entregas, as entregas viram contagem (o detalhe está em
      // ver_projeto) e a equipe perde o e-mail, nessa ordem.
      const caber = (lista: any[]) => JSON.stringify(lista).length <= 24_000;
      if (caber(projetos)) return { ...r, projetos };
      const semEntregas = projetos.map((p: any) => ({ ...p, entregas: undefined, entregas_total: p.entregas.length }));
      const aviso = 'Lista grande: as entregas vieram só como contagem. Use ver_projeto com secao entregas para a lista.';
      if (caber(semEntregas)) return { ...r, projetos: semEntregas, aviso };
      return {
        ...r, aviso,
        projetos: semEntregas.map((p: any) => ({ ...p, equipe: p.equipe.map((m: any) => ({ id: m.id, nome: m.nome, papel: m.papel })) })),
      };
    },
  },
  {
    name: 'ver_projeto',
    title: 'Ver projeto',
    description: 'A ficha de um projeto, como a tela mostra. O resumo (padrão) traz descrição, cliente, tipo, '
      + 'status, prioridade, datas, progresso, observações, links (ficha, painel de chamados, '
      + 'sistema entregue), repositórios do GitHub, pastas do Drive, acessos da equipe '
      + '(rótulo, usuário e endereço; a senha não vem, fica no portal), equipe com papel, a lista curta das '
      + 'entregas, a contagem das tarefas por etapa com as próximas abertas, as últimas reuniões e os '
      + 'arquivos. O detalhe de uma parte vem com secao (entregas, tarefas, reunioes ou arquivos), em '
      + 'páginas: cada entrega traz as reuniões em que foi tratada, e cada reunião, as entregas. Use para qualquer pergunta sobre um projeto ("qual o repositório do backend da 3SA", '
      + '"quem está no projeto da Click", "qual o link do sistema da Orteconte").',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Id, código (PRJ-26-011), nome do projeto ou nome do cliente.' },
        secao: {
          type: 'string', enum: ['resumo', 'entregas', 'tarefas', 'reunioes', 'arquivos'],
          description: 'resumo (padrão): a ficha com as listas curtas. As outras: o detalhe daquela parte, '
            + 'em páginas (entregas com descrição e responsáveis; tarefas abertas; reuniões com as notas).',
        },
        pagina: { type: 'integer', minimum: 1, description: 'A página do detalhe, a partir de 1.' },
      },
      required: ['projeto'],
    },
    annotations: LEITURA,
    acoes: ['projetos'],
    async executar(a, ctx) {
      const pedido = String(a.projeto ?? '').trim();
      if (!pedido) throw new ErroFerramenta('Diga qual projeto: id, código, nome ou cliente.');
      const secao = String(a.secao ?? 'resumo');
      if (!['resumo', 'entregas', 'tarefas', 'reunioes', 'arquivos'].includes(secao)) {
        throw new ErroFerramenta('secao precisa ser resumo, entregas, tarefas, reunioes ou arquivos.');
      }
      const r = await chamar(ctx, 'GET', 'projetos');
      const todos: any[] = (r.projetos ?? []).filter((p: any) => String(p.id) !== 'geral' || semAcento(pedido) === 'geral');
      const alvo = semAcento(pedido);
      const exatos = todos.filter(p => [p.id, p.codigo, p.nome].some(x => x != null && semAcento(String(x)) === alvo));
      const parciais = exatos.length ? exatos : todos.filter(p =>
        [p.id, p.codigo, p.nome, p.cliente_nome].some(x => x != null && semAcento(String(x)).includes(alvo)));
      if (parciais.length === 0) {
        throw new ErroFerramenta(`Nenhum projeto bate com "${pedido}". Veja os nomes e códigos em listar_projetos.`);
      }
      // Cliente com mais de um projeto: devolve a lista para escolher, em vez
      // de adivinhar qual deles a pessoa quis dizer.
      if (parciais.length > 1) {
        return {
          varios: true,
          aviso: `Mais de um projeto bate com "${pedido}": chame de novo com o id ou o código.`,
          projetos: parciais.map(p => ({ id: String(p.id), codigo: p.codigo ?? null, nome: p.nome, cliente: p.cliente_nome ?? null, status: p.status })),
        };
      }
      const p = parciais[0];
      const base = enderecoDoPortal();
      const deCliente = String(p.id) !== 'geral';
      const [lista, todasPessoas] = await Promise.all([etapas(ctx), pessoas(ctx)]);
      const fechadas = new Set(lista.filter(e => Number(e.is_conclusao) === 1 || Number(e.is_excluded) === 1).map(e => String(e.nome)));
      const nomeDe = (id: unknown) => todasPessoas.find(u => u.id === String(id))?.nome ?? String(id);
      const curto = (s: unknown, n: number) => {
        const t = String(s ?? '').trim();
        return !t ? null : t.length > n ? `${t.slice(0, n)}...` : t;
      };
      const tarefas: any[] = p.tarefas ?? [];
      const abertas = tarefas.filter(t => !fechadas.has(String(t.status)));
      const entregas: any[] = p.entregas ?? [];
      const reunioes: any[] = p.reunioes ?? [];
      const arquivos: any[] = p.arquivos ?? [];
      // O vínculo entre reunião e entrega, que a ficha traz pelo lado da
      // reunião: aqui ele vai para os dois lados, pelo título.
      const tituloDaEntrega = new Map(entregas.map(e => [Number(e.id), String(e.titulo)]));
      const entregasDaReuniao = (m: any) => ((m.entregas ?? []) as number[])
        .filter(id => tituloDaEntrega.has(Number(id))).map(id => ({ id: Number(id), titulo: tituloDaEntrega.get(Number(id)) }));
      const reunioesDaEntrega = (id: number) => reunioes.filter(m => ((m.entregas ?? []) as number[]).map(Number).includes(id))
        .map(m => ({ id: Number(m.id), data: m.data, assunto: m.assunto, fireflies_id: m.fireflies_id ?? null }));
      const tarefaCurta = (t: any) => ({
        id: Number(t.id), titulo: t.titulo, etapa: t.status, prazo: t.prazo ?? null, link: linkDaTarefa(t.id),
      });

      // O detalhe de uma parte, em páginas: projeto com dezenas de entregas
      // não cabe numa resposta só, e o que passa do limite chega cortado.
      if (secao !== 'resumo') {
        const porPagina = secao === 'reunioes' ? 10 : secao === 'arquivos' ? 100 : 25;
        const itens: any[] = secao === 'entregas'
          ? entregas.map(e => ({
            id: Number(e.id), titulo: e.titulo, status: e.status, prazo: e.prazo ?? null,
            prioridade: e.prioridade ?? null, descricao: curto(e.descricao, 600),
            responsaveis: (e.responsaveis ?? []).map(nomeDe), pontos_focais: e.pontos_focais ?? [], progresso: e.progresso ?? null,
            tarefas_feitas: e.tarefas_feitas ?? 0, tarefas_total: e.tarefas_total ?? 0,
            links: e.links ?? [], arquivos: (e.arquivos ?? []).map((f: any) => f.nome),
            reunioes: reunioesDaEntrega(Number(e.id)),
          }))
          : secao === 'tarefas'
            ? abertas.map(t => ({
              ...tarefaCurta(t), prioridade: t.prioridade ?? null, responsaveis: (t.responsaveis ?? []).map(nomeDe),
              ...(t.retornos ? { retornos: t.retornos, ultimo_retorno: t.ultimo_retorno ?? null, retorno_aceso: !!t.retorno_aceso } : {}),
            }))
            : secao === 'reunioes'
              ? reunioes.map(m => ({
                id: Number(m.id), data: m.data, assunto: m.assunto, participantes: m.participantes ?? [],
                entregas: entregasDaReuniao(m),
                notas: curto(m.notas, 800), fireflies_id: m.fireflies_id ?? null,
              }))
              : arquivos.map(f => ({ nome: f.nome, etiqueta: f.etiqueta ?? null, tipo: f.tipo ?? null }));
        const paginas = Math.max(1, Math.ceil(itens.length / porPagina));
        const pagina = Math.min(Math.max(1, Number(a.pagina ?? 1) || 1), paginas);
        return {
          projeto: { id: String(p.id), codigo: p.codigo ?? null, nome: p.nome, cliente: p.cliente_nome ?? null },
          secao, pagina, paginas, total: itens.length,
          itens: itens.slice((pagina - 1) * porPagina, pagina * porPagina),
          ...(pagina < paginas ? { proxima: pagina + 1 } : {}),
        };
      }

      const porEtapa: Record<string, number> = {};
      for (const t of tarefas) porEtapa[String(t.status)] = (porEtapa[String(t.status)] ?? 0) + 1;
      const porStatus: Record<string, number> = {};
      for (const e of entregas) porStatus[String(e.status)] = (porStatus[String(e.status)] ?? 0) + 1;
      const montar = (teto: { texto: number; entregas: number; tarefas: number }) => ({
        id: String(p.id), codigo: p.codigo ?? null, nome: p.nome, cliente: p.cliente_nome ?? null,
        tipo: p.tipo ?? null, status: p.status, prioridade: p.prioridade,
        data_inicio: p.data_inicio ?? null, previsao_entrega: p.previsao_entrega ?? null,
        progresso: Number(p.progresso ?? 0), criado_em: p.criado_em ?? null,
        // Os links primeiro: são o que mais se pede, e o que nunca pode faltar.
        links: {
          portal: deCliente ? `${base}/projetos/${encodeURIComponent(String(p.id))}` : null,
          chamados: deCliente && p.chamados_token ? `${base}/chamados/${String(p.chamados_token)}` : null,
          sistema: String(p.link_portal ?? '').trim() || null,
        },
        repositorios: p.repositorios ?? [],
        drives: p.drives ?? [],
        acessos: (p.acessos ?? []).map((x: any) => ({
          rotulo: x.rotulo, usuario: x.usuario ?? null, url: x.url ?? null, tem_senha: !!x.tem_senha,
        })),
        equipe: (p.equipe ?? []).map((m: any) => ({ nome: m.nome, email: m.email, papel: m.papel ?? null })),
        descricao: curto(p.descricao, teto.texto), objetivo: curto(p.objetivo, teto.texto),
        observacoes: curto(p.observacoes, teto.texto),
        entregas: {
          total: entregas.length, por_status: porStatus,
          lista: entregas.slice(0, teto.entregas).map(e => ({ id: Number(e.id), titulo: e.titulo, status: e.status, prazo: e.prazo ?? null })),
          omitidas: Math.max(0, entregas.length - teto.entregas),
        },
        tarefas: {
          total: tarefas.length, abertas: abertas.length, por_etapa: porEtapa,
          proximas: [...abertas].sort((x, y) => String(x.prazo || '9999').localeCompare(String(y.prazo || '9999')))
            .slice(0, teto.tarefas).map(tarefaCurta),
        },
        // O retrabalho do projeto: quantas das entregas dos últimos 90 dias
        // voltaram da revisão ou de concluída (a coluna "Retorno" do painel), e
        // as tarefas que voltaram e ainda não foram entregues de novo.
        retorno: ((x) => ({
          taxa_90_dias: x.pct, entregas_90_dias: x.entregas, voltaram_90_dias: x.retornos,
          retornadas_agora: tarefas.filter(t => t.retorno_aceso).slice(0, teto.tarefas).map(t => ({
            ...tarefaCurta(t), vezes: t.retornos ?? 1, ultimo_retorno: t.ultimo_retorno ?? null,
          })),
        }))(taxaDeRetorno(tarefas)),
        reunioes: {
          total: reunioes.length,
          ultimas: reunioes.slice(0, 5).map(m => ({
            id: Number(m.id), data: m.data, assunto: m.assunto, entregas: entregasDaReuniao(m).map(x => x.titulo),
          })),
        },
        arquivos: { total: arquivos.length, nomes: arquivos.slice(0, 20).map(f => f.nome) },
        detalhe: 'Para o detalhe, chame de novo com secao: entregas, tarefas, reunioes ou arquivos.',
      });
      // A resposta tem teto: o cliente do MCP corta o que passa, e o corte
      // levaria junto o que vem depois. Projeto grande encolhe as listas e os
      // textos até caber, e avisa que encolheu.
      for (const teto of [{ texto: 3000, entregas: 80, tarefas: 10 }, { texto: 1500, entregas: 40, tarefas: 5 }, { texto: 600, entregas: 15, tarefas: 3 }]) {
        const ficha = montar(teto);
        if (JSON.stringify(ficha).length <= 24_000) return ficha;
      }
      return { ...montar({ texto: 300, entregas: 0, tarefas: 0 }), aviso: 'Ficha grande: listas e textos encurtados. Use secao para o detalhe.' };
    },
  },
  {
    name: 'criar_projeto',
    title: 'Criar projeto',
    description: 'Cadastra um projeto novo com a ficha inteira, como a tela "Novo projeto". cliente é o nome do '
      + 'cliente: se ainda não existe, ele é criado. Precisa de ao menos uma entrega (os marcos do projeto). '
      + 'tipo: ' + 'BI, IA, SaaS, Automação, Integração, App, Site, Consultoria ou Outro. status: Em andamento (padrão), '
      + 'Pausado, Concluído ou Cancelado. equipe: pessoa (id, e-mail ou nome, de listar_pessoas) e papel '
      + '(Comercial, Gestor, Dev ou QA). O código do projeto e o painel de chamados do cliente saem sozinhos. '
      + 'Devolve o id, o código e os links.',
    inputSchema: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'O nome do projeto.' },
        cliente: { type: 'string', description: 'O nome do cliente. Criado se ainda não existe.' },
        descricao: { type: 'string', description: 'Aceita a marcação leve do portal.' },
        objetivo: { type: 'string' },
        tipo: { type: 'string' },
        status: { type: 'string' },
        prioridade: { type: 'string', description: 'Urgente, Alta, Média (padrão) ou Baixa.' },
        data_inicio: { type: 'string', description: 'AAAA-MM-DD.' },
        previsao_entrega: { type: 'string', description: 'AAAA-MM-DD.' },
        observacoes: { type: 'string' },
        repositorios: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, url: { type: 'string' } }, required: ['url'] }, description: 'Até 2.' },
        drives: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, url: { type: 'string' } }, required: ['url'] }, description: 'As pastas do Drive do projeto.' },
        link_portal: { type: 'string', description: 'O endereço do sistema entregue, quando há.' },
        equipe: {
          type: 'array',
          items: { type: 'object', properties: { pessoa: { type: 'string' }, papel: { type: 'string' } }, required: ['pessoa', 'papel'] },
        },
        entregas: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              titulo: { type: 'string' },
              descricao: { type: 'string' },
              prazo: { type: 'string', description: 'AAAA-MM-DD.' },
              responsaveis: { type: 'array', items: { type: 'string' }, description: 'Ids, e-mails ou nomes.' },
              marcador: { type: 'string', description: 'A área do cliente a que a entrega pertence.' },
              submarcador: { type: 'string' },
              pontos_focais: { type: 'array', items: { type: 'string' }, description: PONTOS_FOCAIS },
            },
            required: ['titulo'],
          },
        },
      },
      required: ['nome', 'entregas'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'create_projeto', 'create_cliente'],
    async executar(a, ctx) {
      const nome = String(a.nome ?? '').trim();
      if (!nome) throw new ErroFerramenta('O projeto precisa de um nome.');
      const entregasPedidas = Array.isArray(a.entregas) ? a.entregas : [];
      if (!entregasPedidas.length) throw new ErroFerramenta('O projeto precisa de ao menos uma entrega: diga os marcos.');
      const cliente = a.cliente !== undefined && String(a.cliente).trim() ? await clienteDoPedido(ctx, a.cliente, true) : null;
      const entregas = [];
      for (const e of entregasPedidas) {
        const titulo = String(e?.titulo ?? '').trim();
        if (!titulo) throw new ErroFerramenta('Toda entrega precisa de um título.');
        entregas.push({
          titulo, descricao: e.descricao ?? null, prazo: e.prazo ? data(e.prazo, 'prazo da entrega') : null,
          responsaveis: await idsDePessoasPorTexto(ctx, listaDe(e.responsaveis)),
          marcador: e.marcador ?? null, submarcador: e.submarcador ?? null,
          pontos_focais: listaDe(e.pontos_focais),
        });
      }
      const r = await chamar(ctx, 'POST', 'create_projeto', {
        nome, entregas,
        ...(await camposDoProjeto(ctx, a)),
        cliente_id: cliente?.id ?? null,
        equipe: a.equipe !== undefined ? await equipeDoPedido(ctx, a.equipe) : [],
      });
      ctx.cache.delete('projetos');
      const codigo = (await ctx.db.execute({ sql: 'SELECT codigo FROM projetos WHERE id = ?', args: [String(r.id)] })).rows[0]?.codigo;
      const base = enderecoDoPortal();
      return {
        id: String(r.id), codigo: codigo != null ? String(codigo) : null, nome,
        cliente: cliente ? { id: cliente.id, nome: cliente.nome, novo: cliente.novo } : null,
        entregas: entregas.length,
        links: {
          portal: `${base}/projetos/${encodeURIComponent(String(r.id))}`,
          chamados: r.chamados_token ? `${base}/chamados/${String(r.chamados_token)}` : null,
        },
      };
    },
  },
  {
    name: 'editar_projeto',
    title: 'Editar projeto',
    description: 'Muda só os campos informados da ficha de um projeto; o resto fica como está. cliente troca o '
      + 'cliente (criado se ainda não existe). equipe substitui a equipe inteira: mande a lista completa, com '
      + 'quem fica (ver_projeto mostra a atual). repositorios e drives também substituem a lista. Datas: null '
      + 'apaga. Entregas mudam com criar_entrega e editar_entrega, e o progresso sai delas.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Id, código, nome do projeto ou nome do cliente.' },
        nome: { type: 'string' },
        cliente: { type: 'string' },
        descricao: { type: 'string' },
        objetivo: { type: 'string' },
        tipo: { type: 'string' },
        status: { type: 'string' },
        prioridade: { type: 'string' },
        data_inicio: { type: ['string', 'null'] },
        previsao_entrega: { type: ['string', 'null'] },
        observacoes: { type: 'string' },
        repositorios: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, url: { type: 'string' } }, required: ['url'] } },
        drives: { type: 'array', items: { type: 'object', properties: { nome: { type: 'string' }, url: { type: 'string' } }, required: ['url'] } },
        link_portal: { type: 'string' },
        equipe: {
          type: 'array',
          items: { type: 'object', properties: { pessoa: { type: 'string' }, papel: { type: 'string' } }, required: ['pessoa', 'papel'] },
        },
      },
      required: ['projeto'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'update_projeto', 'create_cliente'],
    async executar(a, ctx) {
      const projeto = await projetoOuErro(ctx, a.projeto);
      if (String(projeto.id) === 'geral') throw new ErroFerramenta('O projeto geral não tem ficha para editar.');
      const campos: Record<string, unknown> = { ...(await camposDoProjeto(ctx, a)) };
      if (a.nome !== undefined) {
        const nome = String(a.nome ?? '').trim();
        if (!nome) throw new ErroFerramenta('O nome do projeto não pode ficar vazio.');
        campos.nome = nome;
      }
      if (a.cliente !== undefined) {
        campos.cliente_id = String(a.cliente ?? '').trim() ? (await clienteDoPedido(ctx, a.cliente, true)).id : null;
      }
      if (a.equipe !== undefined) {
        campos.equipe = await equipeDoPedido(ctx, a.equipe);
        // A gravação com equipe passa pela validação da ficha inteira, que pede o nome.
        if (campos.nome === undefined) campos.nome = projeto.nome;
      }
      if (!Object.keys(campos).length) throw new ErroFerramenta('Diga o que mudar no projeto.');
      await chamar(ctx, 'POST', 'update_projeto', { id: String(projeto.id), ...campos });
      ctx.cache.delete('projetos');
      return { ok: true, projeto: { id: String(projeto.id), nome: campos.nome ?? projeto.nome }, mudou: Object.keys(campos) };
    },
  },
  {
    name: 'definir_logo_do_cliente',
    title: 'Definir a logo do cliente',
    description: 'Grava (ou troca) a logo de um cliente, que passa a aparecer no carrossel de clientes do '
      + 'portal e nos seletores. imagem_base64 é o arquivo PNG, WEBP ou JPEG em base64, até 700 KB. '
      + 'remover: true tira a logo gravada.',
    inputSchema: {
      type: 'object',
      properties: {
        cliente: { type: 'string', description: 'O nome do cliente, ou um projeto dele (id, código ou nome).' },
        imagem_base64: { type: 'string' },
        remover: { type: 'boolean' },
      },
      required: ['cliente'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'salvar_logo_cliente', 'remover_logo_cliente'],
    async executar(a, ctx) {
      const cliente = await clienteDoPedido(ctx, a.cliente, false);
      if (a.remover === true) {
        await chamar(ctx, 'POST', 'remover_logo_cliente', { cliente_id: cliente.id });
        return { ok: true, cliente: cliente.nome, removida: true };
      }
      const r = await chamar(ctx, 'POST', 'salvar_logo_cliente', { cliente_id: cliente.id, base64: a.imagem_base64 });
      return { ok: true, cliente: cliente.nome, logo: `${enderecoDoPortal()}${r.src}` };
    },
  },
  {
    name: 'criar_entrega',
    title: 'Criar entrega',
    description: 'Cria uma entrega (um marco) num projeto. Nasce Planejada, a não ser que venha status '
      + 'Triagem ou Cancelada: Entregue e Validada pedem a evidência antes (anexar_na_entrega e depois '
      + 'editar_entrega). prioridade é a posição na fila do cliente, de 1 em diante. Devolve o id.',
    inputSchema: {
      type: 'object',
      properties: {
        projeto: { type: 'string', description: 'Id, código (PRJ-26-011), nome do projeto ou nome do cliente.' },
        titulo: { type: 'string' },
        descricao: { type: 'string', description: 'Aceita a marcação leve do portal.' },
        prazo: { type: 'string', description: 'AAAA-MM-DD.' },
        responsaveis: { type: 'array', items: { type: 'string' }, description: 'Ids ou e-mails (listar_pessoas).' },
        marcador: { type: 'string', description: 'A área do cliente a que a entrega pertence.' },
        submarcador: { type: 'string' },
        pontos_focais: { type: 'array', items: { type: 'string' }, description: PONTOS_FOCAIS },
        prioridade: { type: ['integer', 'null'] },
        status: { type: 'string', description: 'Planejada (padrão), Triagem ou Cancelada.' },
      },
      required: ['projeto', 'titulo'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'salvar_entrega'],
    async executar(a, ctx) {
      const projeto = await projetoOuErro(ctx, a.projeto);
      const titulo = String(a.titulo ?? '').trim();
      if (!titulo) throw new ErroFerramenta('A entrega precisa de um título.');
      const status = a.status !== undefined ? statusDaEntrega(String(a.status)) : 'Planejada';
      if (status === 'Entregue' || status === 'Validada') {
        throw new ErroFerramenta('Entrega nova não nasce Entregue nem Validada: crie, anexe a evidência com anexar_na_entrega e depois mude o status com editar_entrega.');
      }
      const campos = {
        projeto_id: String(projeto.id), titulo, descricao: a.descricao !== undefined ? String(a.descricao) : null,
        prazo: a.prazo !== undefined ? data(a.prazo, 'prazo') : null,
        responsaveis: await idsDasPessoas(ctx, listaDe(a.responsaveis)),
        marcador: a.marcador ?? null, submarcador: a.submarcador ?? null,
        pontos_focais: listaDe(a.pontos_focais),
        prioridade: prioridadeDaEntrega(a.prioridade),
      };
      const r = await chamar(ctx, 'POST', 'salvar_entrega', { ...campos, status });
      // O portal só cria Planejada ou Cancelada; a Triagem vai na gravação seguinte.
      if (status === 'Triagem') await chamar(ctx, 'POST', 'salvar_entrega', { ...campos, id: Number(r.id), status });
      return { id: Number(r.id), status: status === 'Triagem' ? status : r.status, projeto: { id: String(projeto.id), nome: projeto.nome } };
    },
  },
  {
    name: 'editar_entrega',
    title: 'Editar entrega',
    description: 'Altera só os campos informados de uma entrega; o resto fica como está. prazo: null apaga '
      + 'o prazo; prioridade: null tira da fila. Responsáveis podem ser trocados inteiros ou somados e '
      + 'tirados. status manual: Planejada, Triagem, Entregue, Validada ou Cancelada. Entregue pede a '
      + 'evidência de etapa "Entrega", e Validada a de etapa "Validação" (anexar_na_entrega): sem ela o '
      + 'portal recusa. "Em andamento" e "Bloqueada" vêm das tarefas e não se escolhem.',
    inputSchema: {
      type: 'object',
      properties: {
        id: idNumero('Id da entrega (ver_projeto, secao entregas).'),
        titulo: { type: 'string' },
        descricao: { type: 'string' },
        prazo: { type: ['string', 'null'], description: 'AAAA-MM-DD, ou null para apagar.' },
        responsaveis: { type: 'array', items: { type: 'string' } },
        adicionar_responsaveis: { type: 'array', items: { type: 'string' } },
        remover_responsaveis: { type: 'array', items: { type: 'string' } },
        marcador: { type: ['string', 'null'] },
        submarcador: { type: ['string', 'null'] },
        pontos_focais: { type: 'array', items: { type: 'string' }, description: `${PONTOS_FOCAIS} Troca a lista inteira; [] esvazia.` },
        prioridade: { type: ['integer', 'null'] },
        status: { type: 'string' },
      },
      required: ['id'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'salvar_entrega'],
    async executar(a, ctx) {
      const { entrega: e, projeto } = await entregaOuErro(ctx, a.id);
      let donos: string[] = Array.isArray(e.responsaveis) ? e.responsaveis.map(String) : [];
      if (a.responsaveis !== undefined) donos = await idsDasPessoas(ctx, listaDe(a.responsaveis));
      const somar = await idsDasPessoas(ctx, listaDe(a.adicionar_responsaveis));
      const tirar = await idsDasPessoas(ctx, listaDe(a.remover_responsaveis));
      donos = [...new Set([...donos, ...somar])].filter(id => !tirar.includes(id));
      const titulo = a.titulo !== undefined ? String(a.titulo).trim() : String(e.titulo);
      if (!titulo) throw new ErroFerramenta('A entrega precisa de um título.');
      const corpo: Record<string, unknown> = {
        id: Number(e.id), projeto_id: String(projeto.id), titulo,
        descricao: a.descricao !== undefined ? String(a.descricao) : (e.descricao ?? null),
        prazo: a.prazo !== undefined ? data(a.prazo, 'prazo') : (e.prazo ?? null),
        responsaveis: donos,
        marcador: a.marcador !== undefined ? a.marcador : (e.marcador ?? null),
        submarcador: a.submarcador !== undefined ? a.submarcador : (e.submarcador ?? null),
        prioridade: a.prioridade !== undefined ? prioridadeDaEntrega(a.prioridade) : (e.prioridade ?? null),
      };
      // Sem pontos focais ou status no pedido, o portal mantém o que está gravado.
      if (a.pontos_focais !== undefined) corpo.pontos_focais = listaDe(a.pontos_focais);
      if (a.status !== undefined) corpo.status = statusDaEntrega(String(a.status));
      await chamar(ctx, 'POST', 'salvar_entrega', corpo);
      // O status que valeu: o manual, ou o que o portal deduziu das tarefas.
      const depois = await chamar(ctx, 'GET', 'projetos');
      const atual = (depois.projetos ?? []).flatMap((x: any) => x.entregas ?? []).find((x: any) => Number(x.id) === Number(e.id));
      return { id: Number(e.id), titulo, status: atual?.status ?? corpo.status ?? e.status, projeto: { id: String(projeto.id), nome: projeto.nome } };
    },
  },
  {
    name: 'excluir_entrega',
    title: 'Excluir entrega',
    description: 'Apaga uma entrega, com os arquivos e as evidências dela. As tarefas que pendiam dela '
      + 'continuam no projeto, soltas. O projeto precisa de ao menos uma entrega. Não tem volta: '
      + 'confirme com a pessoa antes.',
    inputSchema: { type: 'object', properties: { id: idNumero('Id da entrega.') }, required: ['id'] },
    annotations: APAGA,
    acoes: ['projetos', 'excluir_entrega'],
    async executar(a, ctx) {
      const { entrega: e, projeto } = await entregaOuErro(ctx, a.id);
      await chamar(ctx, 'POST', 'excluir_entrega', { id: Number(e.id) });
      return { excluida: { id: Number(e.id), titulo: e.titulo }, projeto: { id: String(projeto.id), nome: projeto.nome } };
    },
  },
  {
    name: 'anexar_na_entrega',
    title: 'Anexar na entrega',
    description: 'Anexa arquivos numa entrega, em base64, até uns 3 MB cada. tipo "arquivo" (padrão): '
      + 'material da entrega. tipo "evidencia": a prova de uma etapa, que libera o status; etapa '
      + '"Entrega" (o comprovante do que foi enviado, para Entregue) ou "Validação" (o aceite do '
      + 'cliente, para Validada). substituir troca a prova anterior daquela etapa. O comentário vai junto '
      + 'da evidência.',
    inputSchema: {
      type: 'object',
      properties: {
        entrega_id: idNumero('Id da entrega.'),
        tipo: { type: 'string', enum: ['arquivo', 'evidencia'] },
        etapa: { type: 'string', enum: ['Entrega', 'Validação'], description: 'Só para evidência. Padrão Entrega.' },
        comentario: { type: 'string', description: 'Só para evidência.' },
        substituir: { type: 'boolean', description: 'Só para evidência: troca a prova anterior da etapa.' },
        anexos: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              nome: { type: 'string', description: 'Nome do arquivo, com extensão.' },
              tipo: { type: 'string', description: 'MIME, como application/pdf. Padrão application/octet-stream.' },
              base64: { type: 'string', description: 'Conteúdo em base64, sem o prefixo data:.' },
            },
            required: ['nome', 'base64'],
          },
        },
      },
      required: ['entrega_id', 'anexos'],
    },
    annotations: ESCRITA,
    acoes: ['projetos', 'add_entrega_arquivo', 'add_entrega_evidencia'],
    async executar(a, ctx) {
      const { entrega: e, projeto } = await entregaOuErro(ctx, a.entrega_id);
      const evidencia = String(a.tipo ?? 'arquivo') === 'evidencia';
      const etapa = String(a.etapa ?? 'Entrega');
      if (evidencia && !['Entrega', 'Validação'].includes(etapa)) throw new ErroFerramenta('etapa da evidência é Entrega ou Validação.');
      const anexos = (Array.isArray(a.anexos) ? a.anexos : []).map((x: any) => {
        const base64 = String(x?.base64 ?? '').replace(/^data:[^,]*,/, '');
        const nome = String(x?.nome ?? '').trim();
        if (!nome || !base64) throw new ErroFerramenta('Cada anexo precisa de nome e base64.');
        return { nome, tipo: String(x?.tipo ?? 'application/octet-stream'), base64, tamanho: Buffer.from(base64, 'base64').length };
      });
      if (!anexos.length) throw new ErroFerramenta('Faltou o arquivo.');
      if (evidencia) {
        // Em fila: com substituir, só a primeira troca a prova anterior, e as
        // outras se somam a ela, em vez de uma apagar a outra.
        for (const [i, x] of anexos.entries()) {
          await chamar(ctx, 'POST', 'add_entrega_evidencia', {
            entrega_id: Number(e.id), etapa, ...x,
            comentario: i === 0 ? String(a.comentario ?? '') : '', substituir: i === 0 && a.substituir === true,
          });
        }
      } else {
        // Arquivos não dependem um do outro: vão juntos.
        await Promise.all(anexos.map(x => chamar(ctx, 'POST', 'add_entrega_arquivo', { entrega_id: Number(e.id), ...x })));
      }
      return {
        entrega: { id: Number(e.id), titulo: e.titulo }, projeto: { id: String(projeto.id), nome: projeto.nome },
        anexados: anexos.map(x => x.nome), como: evidencia ? `evidência da etapa ${etapa}` : 'arquivo da entrega',
      };
    },
  },
  {
    name: 'listar_status',
    title: 'Listar etapas',
    description: 'As etapas do quadro de tarefas, na ordem. entrada: onde a tarefa nova nasce; '
      + 'conclusao: fecha a tarefa; desconsiderada: fora das contas; quem_move: papéis na equipe do '
      + 'projeto que podem levar tarefa para lá (vazio é todos; master e admin sempre podem).',
    inputSchema: { type: 'object', properties: {} },
    annotations: LEITURA,
    acoes: ['tarefa_status_configs'],
    async executar(_a, ctx) {
      return (await etapas(ctx)).map(e => ({
        nome: e.nome,
        entrada: Number(e.is_entrada) === 1,
        conclusao: Number(e.is_conclusao) === 1,
        desconsiderada: Number(e.is_excluded) === 1,
        quem_move: e.mover_papeis ?? [],
      }));
    },
  },
  {
    name: 'listar_etiquetas',
    title: 'Listar etiquetas',
    description: 'As etiquetas de tarefa e a regra de cada uma: exige_comentario pede comentario_etiqueta '
      + 'ao pôr; mover_para e atribuir_para agem sozinhas ao pôr; bloqueia marca a entrega como bloqueada '
      + 'e sempre pede comentario_etiqueta, que vira o motivo preso à etiqueta e o cliente lê na visão executiva; pendencia diz '
      + 'de quem a entrega bloqueada espera (cliente, time ou terceiros). Para bloqueio que espera o '
      + 'cliente, use "dev-pm: aguardando cliente"; para parceiro ou fornecedor, "dev-pm: bloqueio externo".',
    inputSchema: { type: 'object', properties: {} },
    annotations: LEITURA,
    acoes: ['tarefa_etiquetas'],
    async executar(_a, ctx) {
      return (await etiquetasDoPortal(ctx)).map(e => ({
        nome: e.nome,
        exige_comentario: Number(e.exige_comentario) === 1 || Number(e.bloqueia) === 1,
        mover_para: e.mover_para ?? null,
        atribuir_para: e.atribuir_para ?? null,
        bloqueia: Number(e.bloqueia) === 1,
        ...(Number(e.bloqueia) === 1 ? { pendencia: e.pendencia ?? 'time' } : {}),
      }));
    },
  },
  {
    name: 'listar_pessoas',
    title: 'Listar pessoas',
    description: 'Quem pode ser responsável ou mencionado, com id, e-mail e foto (URL da foto do perfil, quando há).',
    inputSchema: { type: 'object', properties: {} },
    annotations: LEITURA,
    acoes: ['usuarios_notificaveis'],
    async executar(_a, ctx) {
      const r = await chamar(ctx, 'GET', 'usuarios_notificaveis');
      return (r.usuarios ?? []).map((u: any) => ({ id: String(u.id), nome: u.nome, email: u.email, foto: u.foto_url ?? null }));
    },
  },
  {
    name: 'ler_mural',
    title: 'Ler o mural',
    description: 'Os recados do mural da equipe que a pessoa conectada enxerga: os que ela escreveu e os que a '
      + 'marcam, do mais novo para o mais antigo. Cada um com o texto, o autor, quando foi escrito ou editado, '
      + 'quem foi marcado, quem já viu a versão atual e quem ainda não, e as reações. Só leitura: ler aqui não '
      + 'marca o recado como visto (visto é quem abriu no portal).',
    inputSchema: {
      type: 'object',
      properties: {
        filtro: {
          type: 'string', enum: ['todos', 'para_mim', 'meus', 'nao_vistos'],
          description: 'todos (padrão); para_mim: os que me marcam; meus: os que escrevi; nao_vistos: os que me '
            + 'marcam e eu ainda não vi na versão atual.',
        },
        autor: { type: 'string', description: 'Só os recados de quem tem este nome ou e-mail (parte basta).' },
        busca: { type: 'string', description: 'Só os recados com este texto.' },
        desde: { type: 'string', description: 'Só os escritos a partir desta data, AAAA-MM-DD.' },
        limite: { type: 'integer', minimum: 1, maximum: 100, description: 'Quantos trazer. Padrão 30.' },
      },
    },
    annotations: LEITURA,
    acoes: ['mural_notas'],
    async executar(a, ctx) {
      const r = await chamar(ctx, 'GET', 'mural_notas');
      const eu = ctx.usuario.id;
      const todas = await pessoas(ctx);
      const nomeDe = (id: string) => todas.find(u => u.id === id)?.nome ?? 'Alguém';
      const filtro = String(a.filtro ?? 'todos');
      const autor = semAcento(String(a.autor ?? ''));
      const busca = semAcento(String(a.busca ?? ''));
      const desde = a.desde ? data(a.desde, 'desde') : null;
      const limite = Math.min(100, Math.max(1, Number(a.limite ?? 30) || 30));
      // Visto vale para a versão que está lá: quem viu antes da última edição
      // ainda não leu o texto de agora.
      const viuAtual = (n: any, usuarioId: string) => {
        const corte = String(n.editado_em ?? n.criado_em);
        return (n.vistos ?? []).some((v: any) => v.usuario_id === usuarioId && String(v.em) >= corte);
      };
      const notas = (r.notas ?? []).filter((n: any) => {
        const meMarca = (n.mencoes ?? []).includes(eu);
        if (filtro === 'meus' && n.autor_id !== eu) return false;
        if (filtro === 'para_mim' && !meMarca) return false;
        if (filtro === 'nao_vistos' && (!meMarca || viuAtual(n, eu))) return false;
        if (autor) {
          const email = todas.find(u => u.id === n.autor_id)?.email ?? '';
          if (!semAcento(String(n.autor_nome ?? '')).includes(autor) && !email.includes(autor)) return false;
        }
        if (busca && !semAcento(String(n.texto ?? '')).includes(busca)) return false;
        if (desde && String(n.criado_em).slice(0, 10) < desde) return false;
        return true;
      });
      const itens = notas.slice(0, limite).map((n: any) => {
        const marcados = (n.marcados ?? []) as { id: string; nome: string }[];
        return {
          id: n.id,
          // A marca de menção gravada no texto vira só o nome.
          texto: String(n.texto ?? '').replace(MARCA, '@$1').slice(0, 1500),
          autor: n.autor_nome || (n.autor_id ? nomeDe(n.autor_id) : null),
          escrito_por_mim: n.autor_id === eu,
          me_marca: (n.mencoes ?? []).includes(eu),
          criado_em: n.criado_em,
          editado_em: n.editado_em ?? null,
          marcados: marcados.map(m => m.nome),
          ja_viram: marcados.filter(m => viuAtual(n, m.id)).map(m => m.nome),
          ainda_nao_viram: marcados.filter(m => !viuAtual(n, m.id)).map(m => m.nome),
          reacoes: (n.reacoes ?? []).map((x: any) => ({ quem: x.nome, tipo: x.tipo })),
        };
      });
      // Teto da resposta, como em ver_projeto: o cliente do MCP corta o que
      // passa, e o corte levaria junto os recados do fim.
      while (itens.length > 1 && JSON.stringify(itens).length > 24_000) itens.pop();
      return {
        total: notas.length, mostrados: itens.length, recados: itens,
        ...(itens.length < Math.min(limite, notas.length) ? { aviso: 'Recados demais para uma resposta: use desde, autor ou busca.' } : {}),
      };
    },
  },
  // As apresentações narradas: o gerador de propostas por mensagem.
  ...FERRAMENTAS_DE_APRESENTACAO,
];

const INSTRUCOES = [
  'Servidor das tarefas do Portal Sheep. Tudo o que você grava sai assinado pela pessoa conectada, '
    + 'com as permissões dela: o que ela não pode fazer na tela, você também não pode.',
  'Vocabulário: projeto é o cliente ou a frente de trabalho; entrega é um marco do projeto; tarefa '
    + 'é o trabalho do dia a dia, e mora num projeto e opcionalmente numa entrega; etapa (status) é a '
    + 'coluna do quadro; etiqueta é uma marca, e algumas têm regra (ver listar_etiquetas).',
  'Antes de criar ou filtrar, use listar_projetos, listar_status, listar_etiquetas e listar_pessoas '
    + 'para os nomes e ids exatos. Pessoas podem ser informadas por e-mail.',
  'Texto de descrição e de comentário aceita a marcação leve: **negrito**, *itálico*, __sublinhado__ '
    + 'e linhas começando com "- " para lista. Menção é @[Nome](id).',
  'Escreva em português. Nunca use travessão longo nem travessão médio: para aposto ou pausa use hífen '
    + 'cercado de espaços ( - ), e para intervalo escreva "de 10 a 20".',
  'Chamado e tarefa: chamado é o pedido do cliente, que ele acompanha no painel de chamados do '
    + 'projeto; abrir_chamado o registra em nome dele e a tarefa do time nasce sozinha. Use só quando '
    + 'pedirem um chamado. Trabalho interno é criar_tarefa.',
  'Resposta ao cliente: responder_chamado escreve no painel de chamados, e é o que o cliente lê; '
    + 'comentar fica só para o time. Antes de responder, veja em ver_tarefa o que já foi respondido.',
  'Projeto: listar_projetos para achar o id e os links; ver_projeto para a ficha inteira (descrição, '
    + 'repositórios, Drive, acessos sem senha, equipe, entregas, reuniões e tarefas). criar_projeto '
    + 'cadastra um projeto novo com a ficha inteira e ao menos uma entrega, e cria o cliente se ele '
    + 'ainda não existe; editar_projeto muda só os campos informados. A logo do cliente entra com '
    + 'definir_logo_do_cliente e aparece sozinha no carrossel de clientes do portal.',
  'Entregas: criar_entrega, editar_entrega e excluir_entrega mexem nos marcos do projeto; '
    + 'anexar_na_entrega põe arquivo ou evidência nelas. Os ids das entregas vêm de ver_projeto '
    + '(secao entregas). Marcar como Entregue ou Validada pede antes a evidência daquela etapa.',
  'Tarefa não se exclui por aqui, só na tela do portal. Se pedirem para excluir uma, diga isso e passe o '
    + 'link dela; não a renomeie nem a mude de etapa no lugar, a não ser que a pessoa peça. Excluir entrega '
    + 'não tem volta: confirme com a pessoa antes.',
  'Proposta comercial: montar_apresentacao escreve a proposta de uma oportunidade do funil no padrão das '
    + 'apresentações narradas da casa e a deixa no gerador do portal como rascunho. Depois, narrar_apresentacao '
    + 'gera a voz (chame de novo enquanto faltar trecho) e compartilhar_apresentacao dá o link do cliente e, '
    + 'se pedirem, publica no hub. Para ajustes, ver_apresentacao e editar_apresentacao.',
].join('\n\n');

export const SERVIDOR: Servidor<Ctx> = {
  nome: 'portal-sheep-tarefas',
  versao: '1.0.0',
  instrucoes: INSTRUCOES,
  visiveis: ctx => FERRAMENTAS.filter(f => f.acoes.every(acao => podeAcao(ctx.permissoes, acao))),
};
