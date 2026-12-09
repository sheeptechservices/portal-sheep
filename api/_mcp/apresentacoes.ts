// ─────────────────────────────────────────────────────────────────────────────
//  As ferramentas do MCP para as apresentações narradas.
//
//  É o gerador de propostas por mensagem: o bot do WhatsApp pede, a IA do
//  portal escreve no padrão da casa (o mesmo da skill sheep-apresentacoes), a
//  voz sai do Kokoro na VPS e o link vai para quem pediu. Tudo cai no mesmo
//  lugar que a tela usa: a proposta nasce no histórico do gerador e no card do
//  funil, como rascunho, e continua editável lá.
//
//  Montar e narrar são separados porque cada um leva de um a três minutos, e o
//  bot tem um teto de tempo por mensagem. Narrar faz o que couber e diz quanto
//  falta: chamar de novo continua de onde parou, sem refazer nada.
// ─────────────────────────────────────────────────────────────────────────────
import { handleAdminData, registrarAuditoria } from '../_admin-handler.js';
import { enderecoDoPortal } from '../_email.js';
import { preencherProposta } from '../_proposta-ia.js';
import { chaveDoTrecho, duracoesDosTrechos, narrarTrecho } from '../_narracao.js';
import { roteiroDaApresentacao } from '../../src/lib/proposta/apresentacao/montar.js';
import { slidesDaApresentacao, semMarca } from '../../src/lib/proposta/apresentacao/slides.js';
import { APRESENTADO_POR, VALIDADE_DIAS, type DadosProposta } from '../../src/lib/proposta/tipos.js';
import { ErroFerramenta, type Ferramenta } from './protocolo.js';
import type { Ctx } from './ferramentas.js';

const ESCRITA = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const LEITURA = { readOnlyHint: true, openWorldHint: false };

/** O tempo que narrar gasta por chamada, deixando folga para o bot responder. */
const ORCAMENTO_DA_VOZ_MS = 100_000;

async function chamar(ctx: Ctx, metodo: 'GET' | 'POST', acao: string, dados: Record<string, unknown> = {}) {
  const query = metodo === 'GET'
    ? new URLSearchParams(Object.entries({ action: acao, ...dados }).map(([k, v]) => [k, String(v)]))
    : new URLSearchParams();
  const body = metodo === 'POST' ? { ...dados, action: acao } : {};
  const r = await handleAdminData(metodo, query, body, ctx.db, ctx.usuario);
  if (r.status >= 400) throw new ErroFerramenta(String(r.body?.error ?? `O portal recusou (${r.status}).`));
  return r.body;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Travessão longo ou médio vira hífen com espaços: a regra da casa vale para
 *  o que chega por mensagem também. */
const TRACOS = new RegExp(`\\s*[${String.fromCharCode(0x2014, 0x2013)}]\\s*`, 'g');
function semTravessao<T>(v: T): T {
  if (typeof v === 'string') return v.replace(TRACOS, ' - ') as T;
  if (Array.isArray(v)) return v.map(semTravessao) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'prototipo' ? x : semTravessao(x)])) as T;
  }
  return v;
}

/** A oportunidade pelo id ou pelo nome da empresa. Nome ambíguo é recusado
 *  com a lista, para quem pediu escolher. */
async function oportunidadeDe(ctx: Ctx, pedida: string): Promise<{ id: string; empresa: string }> {
  const leads = ((await chamar(ctx, 'GET', 'propostas_leads')).leads ?? []) as { id: string; empresa: string | null }[];
  const exata = leads.find(l => l.id === pedida.trim());
  if (exata) return { id: exata.id, empresa: exata.empresa ?? '' };
  const alvo = semAcento(pedida);
  const iguais = leads.filter(l => semAcento(l.empresa ?? '') === alvo);
  const parecidas = iguais.length ? iguais : leads.filter(l => semAcento(l.empresa ?? '').includes(alvo));
  if (parecidas.length === 1) return { id: parecidas[0].id, empresa: parecidas[0].empresa ?? '' };
  if (!parecidas.length) {
    throw new ErroFerramenta(`Nenhuma oportunidade aberta no funil com "${pedida}". Ela precisa existir no funil antes da proposta.`);
  }
  throw new ErroFerramenta(`Mais de uma oportunidade com "${pedida}": ${parecidas.slice(0, 8)
    .map(l => `${l.empresa} (id ${l.id})`).join(', ')}. Diga qual, pelo id.`);
}

/** A linha da proposta e os campos dela. Só a apresentação narrada passa. */
async function propostaDe(ctx: Ctx, id: unknown) {
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new ErroFerramenta('proposta_id inválido.');
  const r = await chamar(ctx, 'GET', 'proposta_dados', { id: n });
  const linha = await ctx.db.execute({
    sql: 'SELECT oportunidade_id, rascunho FROM propostas_geradas WHERE id = ?', args: [n],
  });
  const dados = r?.dados as DadosProposta | undefined;
  if (!dados || !linha.rows[0]) throw new ErroFerramenta('Proposta não encontrada.');
  if (dados.formato !== 'apresentacao') {
    throw new ErroFerramenta('Esta proposta está no deck antigo. Pelo WhatsApp, só a apresentação narrada.');
  }
  return {
    id: n, dados,
    oportunidadeId: String(linha.rows[0].oportunidade_id),
    rascunho: Number(linha.rows[0].rascunho) === 1,
  };
}

/** O resumo que volta ao bot: o bastante para contar o que saiu e conferir,
 *  sem a proposta inteira. */
function resumo(d: DadosProposta) {
  const a = d.apresentacao;
  const confirmar = JSON.stringify(d).match(/\[a confirmar[^\]]*\]/gi) ?? [];
  return {
    cliente: d.cliente,
    subtitulo: d.subtitulo,
    promessa: a?.promessa ? semMarca(a.promessa) : null,
    slides: slidesDaApresentacao(d).map(s => (/data-title="([^"]+)"/.exec(s.html)?.[1] ?? '')),
    frentes: d.entregas.map(e => e.nome),
    meses: d.cronograma.meses,
    investimento: d.investimento.opcoes.map(o => ({
      opcao: o.rotulo, titulo: o.titulo, valor: o.valor ? `R$ ${o.valor}` : 'a definir', unidade: o.unidade,
      ...(o.recomendada ? { recomendada: true } : {}),
    })),
    a_confirmar: [...new Set(confirmar)].slice(0, 12),
  };
}

export const FERRAMENTAS_DE_APRESENTACAO: Ferramenta<Ctx>[] = [
  {
    name: 'montar_apresentacao',
    title: 'Montar a apresentação de uma proposta',
    description: 'A IA do portal escreve a proposta de uma oportunidade do funil no padrão das apresentações '
      + 'narradas da casa (capa, o que vimos, modelo, uma frente por entrega, cronograma, investimento, '
      + 'próximos passos e o roteiro da voz), a partir do card, das reuniões do Fireflies e do contexto. '
      + 'A proposta fica no gerador do portal como rascunho, no card da oportunidade. Leva de um a dois '
      + 'minutos. Depois, narrar_apresentacao gera a voz e compartilhar_apresentacao dá o link.',
    inputSchema: {
      type: 'object',
      required: ['oportunidade'],
      properties: {
        oportunidade: { type: 'string', description: 'O id da oportunidade no funil ou o nome da empresa.' },
        contexto: {
          type: 'string',
          description: 'O que quem pediu quer que a proposta leve em conta: escopo, modelo de contratação, '
            + 'valores, prazos, o que foi combinado. Vale acima do resto do material.',
        },
        formato: {
          type: 'string', enum: ['mensal', 'fechado', 'ambos'],
          description: 'mensal: time dedicado; fechado: escopo único; ambos: as duas opções lado a lado.',
        },
        valor: { type: 'string', description: 'O valor já decidido, como foi dito (ex.: "R$ 24 mil por mês").' },
        prazo: { type: 'string', description: 'O prazo já decidido (ex.: "6 meses").' },
        time: { type: 'string', description: 'O time já decidido (ex.: "2 devs e 1 QA").' },
        opcoes: { type: 'integer', minimum: 1, maximum: 3, description: 'Quantas opções de investimento.' },
      },
    },
    annotations: ESCRITA,
    acoes: ['propostas_leads', 'registrar_proposta', 'propostas_geradas'],
    async executar(a, ctx) {
      const op = await oportunidadeDe(ctx, String(a.oportunidade ?? ''));
      await registrarAuditoria(ctx.db, ctx.usuario, 'proposta_ia', `${op.id} (pelo MCP)`);
      const r = await preencherProposta(ctx.db, {
        oportunidadeId: op.id,
        contexto: String(a.contexto ?? '').trim().slice(0, 20000),
        informado: {
          formato: a.formato ? String(a.formato) : '',
          opcoes: Number(a.opcoes) || 0,
          valor: String(a.valor ?? ''),
          prazo: String(a.prazo ?? ''),
          time: String(a.time ?? ''),
        },
        semPerguntas: true,
      });
      if ('pausa' in r) throw new ErroFerramenta('A IA parou para perguntar. Mande o que falta no contexto e tente de novo.');
      if (r.status !== 200) throw new ErroFerramenta(String(r.body?.error ?? 'A IA não preencheu a proposta.'));
      const p = r.body.proposta;
      const dados: DadosProposta = semTravessao({
        cliente: p.cliente || op.empresa,
        subtitulo: p.subtitulo || 'Proposta',
        preparadoPor: ctx.usuario.nome,
        apresentadoPor: APRESENTADO_POR,
        validadeDias: VALIDADE_DIAS,
        projeto: p.projeto,
        ganhos: p.ganhos,
        entregas: p.entregas,
        ...(p.comoFunciona ? { comoFunciona: p.comoFunciona } : {}),
        cronograma: p.cronograma,
        investimento: p.investimento,
        ...(p.infra ? { infra: p.infra } : {}),
        formato: 'apresentacao' as const,
        apresentacao: p.apresentacao ?? { tipo: 'Proposta', promessa: '' },
      });
      // O mesmo subtítulo para a mesma oportunidade reescreveria a proposta
      // que já existe: a que nasce aqui ganha a data no nome.
      const ja = await ctx.db.execute({
        sql: 'SELECT 1 FROM propostas_geradas WHERE oportunidade_id = ? AND lower(subtitulo) = lower(?) LIMIT 1',
        args: [op.id, dados.subtitulo],
      });
      if (ja.rows[0]) {
        const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
        dados.subtitulo = `${dados.subtitulo} (WhatsApp ${hoje})`;
      }
      const slides = slidesDaApresentacao(dados).length;
      const reg = await chamar(ctx, 'POST', 'registrar_proposta', {
        oportunidade_id: op.id, cliente: dados.cliente, subtitulo: dados.subtitulo, dados, slides, rascunho: true,
      });
      return {
        proposta_id: Number(reg.id),
        ...resumo(dados),
        reunioes_lidas: r.body.reunioes,
        no_portal: `${enderecoDoPortal()}/gerador-propostas/historico`,
        proximo: 'Confira o resumo com quem pediu. Para a voz, narrar_apresentacao; para o link, compartilhar_apresentacao.',
      };
    },
  },
  {
    name: 'ver_apresentacao',
    title: 'Ver uma apresentação',
    description: 'Os campos de uma apresentação narrada do gerador: capa, diagnóstico, modelo, frentes (com a '
      + 'tela de cada uma), cronograma, investimento, infra e o roteiro da voz, trecho a trecho, com as '
      + 'chaves que editar_apresentacao usa.',
    inputSchema: {
      type: 'object', required: ['proposta_id'],
      properties: { proposta_id: { type: 'integer', description: 'O id da proposta.' } },
    },
    annotations: LEITURA,
    acoes: ['proposta_dados'],
    async executar(a, ctx) {
      const { id, dados: d } = await propostaDe(ctx, a.proposta_id);
      const saida = {
        proposta_id: id,
        cliente: d.cliente,
        subtitulo: d.subtitulo,
        apresentacao: { ...d.apresentacao, narracao: undefined },
        projeto: d.projeto,
        ganhos: d.ganhos,
        entregas: d.entregas.map(e => ({ nome: e.nome, resumo: e.resumo, itens: e.itens, tela: e.tela ?? null })),
        comoFunciona: d.comoFunciona ?? null,
        cronograma: d.cronograma,
        investimento: d.investimento,
        infra: d.infra ? { modelo: d.infra.modelo ?? 'cenarios', manutencao: d.infra.manutencao, nota: d.infra.nota } : null,
        roteiro: Object.fromEntries(roteiroDaApresentacao(d)),
      };
      return saida;
    },
  },
  {
    name: 'editar_apresentacao',
    title: 'Editar uma apresentação',
    description: 'Troca campos de uma apresentação narrada. alteracoes leva só o que muda, com os mesmos nomes '
      + 'de ver_apresentacao: um campo de cima (cliente, subtitulo, projeto, ganhos, entregas, comoFunciona, '
      + 'cronograma, investimento, infra) é trocado inteiro; apresentacao é mesclada, e apresentacao.narracao '
      + 'troca só os trechos informados. Trecho da voz que mudou precisa de narrar_apresentacao de novo.',
    inputSchema: {
      type: 'object', required: ['proposta_id', 'alteracoes'],
      properties: {
        proposta_id: { type: 'integer', description: 'O id da proposta.' },
        alteracoes: { type: 'object', description: 'Os campos que mudam.' },
      },
    },
    annotations: ESCRITA,
    acoes: ['proposta_dados', 'atualizar_proposta'],
    async executar(a, ctx) {
      const { id, dados, oportunidadeId, rascunho } = await propostaDe(ctx, a.proposta_id);
      const alt = semTravessao((a.alteracoes ?? {}) as Partial<DadosProposta>);
      if (typeof alt !== 'object' || Array.isArray(alt)) throw new ErroFerramenta('alteracoes precisa ser um objeto.');
      const PERMITIDOS = ['cliente', 'subtitulo', 'projeto', 'ganhos', 'entregas', 'comoFunciona', 'cronograma',
        'investimento', 'infra', 'apresentacao'];
      const estranhos = Object.keys(alt).filter(k => !PERMITIDOS.includes(k));
      if (estranhos.length) throw new ErroFerramenta(`Campos que não existem: ${estranhos.join(', ')}.`);
      const novo: DadosProposta = { ...dados, ...alt } as DadosProposta;
      if (alt.apresentacao) {
        novo.apresentacao = {
          ...(dados.apresentacao ?? { tipo: 'Proposta', promessa: '' }),
          ...alt.apresentacao,
          narracao: { ...(dados.apresentacao?.narracao ?? {}), ...(alt.apresentacao.narracao ?? {}) },
        };
      }
      // A tela não guarda o protótipo pelo bot: o que já estava fica.
      if (alt.entregas) {
        novo.entregas = alt.entregas.map((e, i) => ({
          ...e,
          itens: Array.isArray(e.itens) ? e.itens : [],
          ...(dados.entregas[i]?.prototipo && !e.prototipo ? { prototipo: dados.entregas[i].prototipo } : {}),
        }));
      }
      await chamar(ctx, 'POST', 'atualizar_proposta', {
        id, oportunidade_id: oportunidadeId, cliente: novo.cliente, subtitulo: novo.subtitulo,
        dados: novo, slides: slidesDaApresentacao(novo).length, rascunho,
      });
      return { proposta_id: id, ...resumo(novo) };
    },
  },
  {
    name: 'narrar_apresentacao',
    title: 'Gerar a voz de uma apresentação',
    description: 'Gera, na voz da casa (Kokoro), os trechos do roteiro que ainda não têm áudio. Faz o que couber '
      + 'em cerca de um minuto e meio e diz quantos faltam: chamar de novo continua de onde parou. Trecho que '
      + 'não mudou nunca é gerado de novo.',
    inputSchema: {
      type: 'object', required: ['proposta_id'],
      properties: { proposta_id: { type: 'integer', description: 'O id da proposta.' } },
    },
    annotations: ESCRITA,
    acoes: ['proposta_dados', 'narrar_trecho'],
    async executar(a, ctx) {
      const { id, dados } = await propostaDe(ctx, a.proposta_id);
      const inicio = Date.now();
      const trechos = roteiroDaApresentacao(dados).map(([k, texto]) => ({ k, texto, chave: chaveDoTrecho(texto) }));
      const gravadas = await duracoesDosTrechos(ctx.db, trechos.map(t => t.chave));
      const faltando = [...new Map(trechos.filter(t => !gravadas[t.chave]).map(t => [t.chave, t])).values()];
      const erros: string[] = [];
      let feitos = 0;
      for (const t of faltando) {
        if (Date.now() - inicio > ORCAMENTO_DA_VOZ_MS) break;
        const r = await narrarTrecho(ctx.db, t.texto);
        if (r.ok) feitos += 1;
        else erros.push(`${t.k}: ${r.erro}`);
      }
      const agora = await duracoesDosTrechos(ctx.db, trechos.map(t => t.chave));
      const comVoz = trechos.filter(t => agora[t.chave]).length;
      return {
        proposta_id: id,
        trechos: trechos.length,
        com_voz: comVoz,
        faltam: trechos.length - comVoz,
        gerados_agora: feitos,
        segundos_de_audio: Math.round(trechos.reduce((s, t) => s + (agora[t.chave] ?? 0), 0)),
        ...(erros.length ? { erros: erros.slice(0, 5) } : {}),
        proximo: trechos.length - comVoz > 0 && !erros.length
          ? 'Faltam trechos: chame narrar_apresentacao de novo.'
          : 'Voz pronta. compartilhar_apresentacao dá o link.',
      };
    },
  },
  {
    name: 'compartilhar_apresentacao',
    title: 'Compartilhar uma apresentação',
    description: 'O link da apresentação para mandar ao cliente (o mesmo do botão Compartilhar do portal). Com '
      + 'publicar_no_hub, publica também no hub de apresentações da casa (apresentacoes.sheeptechnology.com.br), '
      + 'que fica no ar em cerca de um minuto.',
    inputSchema: {
      type: 'object', required: ['proposta_id'],
      properties: {
        proposta_id: { type: 'integer', description: 'O id da proposta.' },
        publicar_no_hub: { type: 'boolean', description: 'Publicar também no hub. Padrão: não.' },
      },
    },
    annotations: ESCRITA,
    acoes: ['proposta_dados', 'compartilhar_proposta'],
    async executar(a, ctx) {
      const { id } = await propostaDe(ctx, a.proposta_id);
      const r = await chamar(ctx, 'POST', 'compartilhar_proposta', { id });
      const saida: Record<string, unknown> = { proposta_id: id, link: `${enderecoDoPortal()}/proposta/${r.token}` };
      if (a.publicar_no_hub === true) {
        const h = await chamar(ctx, 'POST', 'publicar_no_hub', { id });
        saida.hub = h.url;
        saida.hub_com_voz = `${h.com_voz} de ${h.trechos} trechos`;
      }
      return saida;
    },
  },
];
