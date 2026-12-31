import type { Client } from '@libsql/client';
import { randomUUID, randomBytes, scrypt, timingSafeEqual, createHash } from 'crypto';
import {
  ANTHROPIC_KEY, CARTESIA_KEY, DEFAULT_ANTHROPIC_MODEL, FIREFLIES_KEY, validateCartesiaKey,
  getIntegrationCredential, saveIntegrationCredential, encryptSecret, decryptSecret,
  RESEND_KEY, validateResendKey,
  updateIntegrationMeta, removeIntegrationCredential, validateAnthropicKey,
  validateFirefliesKey, listarModelosAnthropic, listarReunioesFireflies, obterReuniaoFireflies,
  obterTranscricaoFireflies,
  obterGravacaoFireflies,
  AWS_PRECOS_KEY, getAwsPrecosCredential,
} from './_credentials.js';
import {
  EVOLUTION_KEY, configEvolution, enviarTexto, estadoDaInstancia, gruposDaInstancia, normalizarDestino,
  normalizarUrl, perfilDaInstancia, qrDaInstancia, type ConfigEvolution,
} from './_evolution.js';
import { mensagemDeChamadoConcluido } from './_whatsapp-mensagens.js';
import { travaDaEtapaPara } from '../src/lib/moverEtapa.js';
import { regraDoRetorno, type RegraDoRetorno, type Retorno } from '../src/lib/retornos.js';
import {
  casaComOFiltro, compararTarefas, etapasDoArquivo, type FiltroDeTarefas,
} from '../src/lib/filtroDeTarefas.js';
import { narrarApresentacao, narrarTrecho } from './_narracao.js';
import { VOZES } from '../src/lib/proposta/apresentacao/voz.js';
import { guardarBanner, TETO_DO_BANNER } from './_cartao-da-proposta.js';
import { GITHUB_HUB_KEY, publicarNoHub, validarTokenDoHub } from './_hub-apresentacoes.js';
import { validarChaveAws } from './_aws-precos.js';
import { DDL_LINKEDIN, acaoDoLinkedin, varrerSeVenceu, vencimentoDoAcesso } from './_linkedin.js';
import { lerCurriculo } from './_leitura-curriculo.js';
import { lerTituloDoArquivo } from './_proposta-fonte.js';
import {
  botaoEmail, citacaoEmail, codigoEmail, enderecoDoPortal, esc, fichaEmail, layoutEmail, notaEmail,
  notifyEmail, remetenteDeEmail, remetenteEndereco, textoEmail,
} from './_email.js';
import { obterDdl } from './_schema.js';
import {
  chaveDoNome, lerPontosFocais, limparContatoFocal, limparPontosFocais, type ContatoFocal,
} from '../src/lib/pontosFocais.js';
import { estadoDoCadastro } from '../src/lib/cadastroCompleto.js';
import { telefoneValido } from '../src/lib/mascaras.js';
import { OUTRO_BANCO } from '../src/lib/bancos.js';
import { DDL_FILA_DE_EMAILS, enfileirarAvisos, enviarResumosVencidos } from './_resumo-email.js';
import { DDL_AJUSTES_DO_CHAMADO, lerChamado, registrarChamado } from './_chamados-publico.js';
import { DDL_LOGOS_DE_CLIENTES, conferirLogo, enderecoDaLogo } from './_logos-de-clientes.js';
import { DDL_HUB_DO_CLIENTE, emailValido, normalizarEmail } from './_hub-cliente.js';
import { CAMPOS_DE_GRUPO, lerConfigDaVisao, ROTULOS_DE_GRUPO } from './_visao-executiva.js';
import {
  apagarArquivoDoCadastro, ativa, estadoDaPrivacidade, garantirPrivacidade, registrarDecisoes,
  semCamposNaoAutorizados,
} from './_privacidade.js';
import { FINALIDADES, type Finalidade } from '../src/lib/privacidade.js';
import {
  ETAPAS_TAREFA_PADRAO, ETIQUETAS_TAREFA_PADRAO, etapasDeTarefa, progressoDaEntrega,
  statusDeduzido, type EtapasDeTarefa, ETIQUETA_AGUARDANDO_CLIENTE, ETIQUETA_EXTERNO_DESCRICAO,
  ETIQUETA_EXTERNO_DESCRICAO_ANTIGA, PENDENCIAS,
} from './_entregas.js';
import {
  emailAdmin, ehEmailAdmin, ordemPapel, papelEfetivo, podeGerenciarUsuarios, podeVerUsuarios,
  PAPEIS_ATRIBUIVEIS, type Papel,
} from './_papeis.js';
import {
  CATALOGO, CHAVES as CHAVES_TODAS, PERMISSAO_DA_ACAO, LIVRE, SO_ADMIN, SO_ADMIN_LEITURA,
  TUDO as TUDO_PERM,
  ensurePermissoesSchema, permissoesDoUsuario, podeAcao, pode,
  matrizDoPapel, salvarMatrizPapel, negado, type Permissoes,
} from './_permissoes.js';
import {
  ensureMcpSchema, conferirPedido, emitirCodigo, mcpHabilitado, conexoesDoUsuario, desconectar,
  emitirTokenFixo, ErroOAuth,
} from './_mcp/oauth.js';
import { avisarIaLiberada } from './_mcp/aviso.js';
import { avisarOportunidadeNova, destinoDoCadastro } from './_aviso-oportunidade.js';
import { retrospectiva } from './_retrospectiva.js';

// Migração de schema: guardada pela promessa, não por um booleano.
//
// O booleano era erguido *antes* do trabalho começar, então quem chegasse
// durante os ~115 ALTER/CREATE sequenciais recebia "pronto" e ia consultar
// tabela que ainda não existia. Guardando a promessa, o segundo a chegar espera
// o primeiro terminar de verdade. Falha limpa o cache, para a próxima tentar de
// novo em vez de herdar um schema pela metade.
let _schemaPromessa: Promise<void> | null = null;

// ─────────────────────────────────────────────────────────────────────────────
//  O relato (chamado): o que a fila aceita e como cada estado se chama.
//
//  Mora aqui, e não no `_email`, porque é regra da fila e não de envio. Esteve
//  lá por engano entre 05/09 e 08/09/2026, quando o bloco de e-mail foi extraído
//  e levou estas linhas junto - e como `api/` não era conferido pelo TypeScript,
//  a referência quebrada só apareceu em produção.
// ─────────────────────────────────────────────────────────────────────────────
/** O que a fila de chamados aceita como anexo, e quanto. Imagem cobre o print
 *  de tela; PDF cobre o documento que o cliente encaminhou. Cinco arquivos de
 *  5 MB e o teto - acima disso o corpo da requisicao nao passaria mesmo. */
const TIPOS_DE_ANEXO_DO_RELATO = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];
const MAX_ANEXOS_DO_RELATO = 5;

function conferirAnexosDoRelato(crus: unknown):
  { ok: true; anexos: { nome: string; tipo: string; base64: string }[] } | { ok: false; error: string } {
  if (!Array.isArray(crus)) return { ok: true, anexos: [] };
  if (crus.length > MAX_ANEXOS_DO_RELATO) {
    return { ok: false, error: `São no máximo ${MAX_ANEXOS_DO_RELATO} anexos.` };
  }
  const limpos: { nome: string; tipo: string; base64: string }[] = [];
  for (const cru of crus) {
    const item = cru as { nome?: string; tipo?: string; base64?: string };
    if (!item?.base64) continue;
    const nome = String(item.nome ?? 'anexo').slice(0, 80);
    const tipo = String(item.tipo ?? '');
    if (!TIPOS_DE_ANEXO_DO_RELATO.includes(tipo)) {
      return { ok: false, error: `"${nome}" precisa ser uma imagem ou um PDF.` };
    }
    const conteudo = String(item.base64).split(',').pop() ?? '';
    // Cada 4 letras de base64 sao 3 bytes: da para conferir o tamanho sem
    // decodificar o arquivo inteiro na memoria da funcao.
    if (conteudo.length * 0.75 > 5 * 1024 * 1024) {
      return { ok: false, error: `"${nome}" passa de 5 MB.` };
    }
    if (conteudo) limpos.push({ nome, tipo, base64: conteudo });
  }
  return { ok: true, anexos: limpos };
}

/** A escala de urgência do relato: as mesmas quatro palavras que o portal já
 *  usa em projeto e em tarefa (ver `src/lib/prioridades.tsx`). */
const URGENCIAS_DO_RELATO = ['Urgente', 'Alta', 'Média', 'Baixa'];

/** Andamento do relato. Quatro estados e nada de "reaberto": se voltou, volta
 *  para `aberto`, e a auditoria conta a história. Estado a mais numa fila
 *  pequena só cria dúvida sobre qual usar. */
const STATUS_DO_RELATO = ['aberto', 'em_analise', 'resolvido', 'descartado'];
/** O que o chamado e: defeito no que existe, ou pedido do que nao existe. Sao
 *  dois porque a pergunta que a fila responde e uma so - "isto esta quebrado?"
 *  -, e uma terceira gaveta viraria o deposito de quem nao quis escolher.
 *  Chamado gravado antes desta coluna fica sem tipo, e a fila o mostra assim
 *  ate alguem classificar: inventar um tipo para ele seria dado errado com
 *  cara de dado certo. */
const TIPOS_DO_RELATO = ['bug', 'melhoria'];

/** Os modelos que o gerador de contratos conhece. A tela os oferece em cartao;
 *  aqui eles existem para o historico nao aceitar um modelo inventado. */
const MODELOS_DE_CONTRATO = ['servicos', 'colaborador'];

/**
 * Se este chamado e de quem esta perguntando.
 *
 * O `id` e a resposta quando existe; o e-mail cobre o relato gravado antes de o
 * id do autor existir - a mesma dupla que a consulta da fila ja usa para
 * decidir o que cada um enxerga. Relato antigo pode ter um dos dois nulo, e
 * `null` nunca casa com `null`: e por isso que os dois lados sao conferidos
 * antes de comparar.
 */
function ehDonoDoRelato(
  // `Record`, e nao um formato com os dois campos: o que chega aqui e uma
  // `Row` do libSQL, que so tem indice - declarar as colunas esperadas nao a
  // aceitaria, e obrigaria a um `as` em cada chamada.
  linha: Record<string, unknown>,
  usuario?: UsuarioAdmin | null,
): boolean {
  const id = linha.autor_id != null ? String(linha.autor_id) : null;
  const email = linha.autor_email != null ? String(linha.autor_email) : null;
  if (id && usuario?.id && id === usuario.id) return true;
  return !!email && !!usuario?.email && email === usuario.email;
}

/** Como cada estado se escreve para quem lê. A chave é de banco; o e-mail que
 *  chega em quem reportou não pode dizer "em_analise". */
const ROTULO_DO_STATUS: Record<string, string> = {
  aberto: 'Aberto',
  em_analise: 'Em análise',
  resolvido: 'Resolvido',
  descartado: 'Descartado',
};

const FORA_DA_EQUIPE = {
  status: 403,
  body: { error: 'Você não faz parte da equipe deste projeto.' },
};

/** Portão de escrita: membro só mexe em projeto onde está na equipe. Master e
 *  admin passam direto. Devolve a recusa, ou `null` para seguir.
 *
 *  `de` diz de onde o projeto é deduzido quando a ação recebe o id de um filho
 *  (entrega, anexo, evidência) em vez do projeto. */
/** Uma lista de frases, vindas do corpo do pedido ou de uma coluna JSON.
 *  Linha em branco sai, espaco das pontas sai, e o que nao for lista vira lista
 *  vazia. */
function listaDeTexto(v: unknown): string[] {
  const cru = typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return []; } })() : v;
  if (!Array.isArray(cru)) return [];
  return cru.map(x => String(x ?? '').trim()).filter(Boolean).slice(0, 50);
}

/** Quantos perfis cabem numa vitrine. Teto alto porque o modo "banco inteiro"
 *  copia todo mundo; a pagina do cliente tem busca para varrer. */
const MAX_NA_VITRINE = 300;

/** Todo mundo que pode aparecer numa vitrine: quem quer ser da casa e quem ja
 *  e. Descartado fica de fora - mostrar ao cliente quem a casa dispensou seria
 *  o contrario do que a vitrine existe para fazer. */
async function todosDoBanco(db: Client): Promise<{ tipo: 'interno' | 'externo'; id: string }[]> {
  const [externos, internos] = await Promise.all([
    db.execute(`SELECT id FROM talentos_externos WHERE situacao <> 'descartado' ORDER BY nome`),
    db.execute('SELECT id FROM usuarios WHERE ativo = 1 ORDER BY nome'),
  ]);
  return [
    ...externos.rows.map(x => ({ tipo: 'externo' as const, id: String(x.id) })),
    ...internos.rows.map(x => ({ tipo: 'interno' as const, id: String(x.id) })),
  ].slice(0, MAX_NA_VITRINE);
}

/**
 * Poe o resumo em forma de leitura.
 *
 * O texto vem do curriculo que a propria pessoa escreveu: e um paragrafo unico
 * de mil caracteres, com marcadores no meio da frase, emoji de trofeu e
 * espacamento de colagem. Jogado num cartao, vira parede - ninguem le, e o
 * cliente desiste antes do terceiro.
 *
 * Aqui ele vira linhas: o que vinha depois de um marcador vira um item, o
 * emoji sai e o espaco em excesso some. O conteudo e o mesmo; o que muda e
 * poder passar o olho.
 */
function arrumarResumo(texto: string): string {
  if (!texto) return '';
  return texto
    // Emoji e simbolo decorativo: no cartao eles nao informam nada, e brigam
    // com o traco do desenho da casa.
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}]/gu, '')
    // O marcador vira quebra de linha - e assim que ele foi escrito para ser
    // lido, ainda que tenha chegado no meio do paragrafo.
    .replace(/\s*[•·▪●◦]\s*/g, '\n')
    .split('\n')
    // Pontuacao solta na frente do item sai: quem marca a linha aqui e a
    // propria lista, e o que sobrou do curriculo era hifen, traco ou espaco.
    .map(linha => linha.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+/u, '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 4000);
}

/**
 * Tira do texto o nome de quem ele descreve.
 *
 * O resumo e escrito pela propria pessoa, e metade comeca por "Sou o Fulano".
 * Copiar isso para a vitrine seria entregar o nome no primeiro paragrafo,
 * justamente o que ela existe para nao fazer. O apelido entra no lugar.
 *
 * E uma rede, e nao uma garantia: apelido, ex-empresa e projeto conhecido
 * continuam passando, e e por isso que existe a revisao antes de mandar o link.
 */
function semOProprioNome(texto: string, nome: string, apelido: string): string {
  const partes = nome.split(/\s+/).map(p => p.trim()).filter(p => p.length >= 3);
  if (!partes.length || !texto) return texto;
  // Do nome inteiro para os pedacos: "Arthur Godoy" antes de "Arthur", senao
  // sobraria "Profissional A Godoy".
  const alvos = [nome, ...partes].filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  let saida = texto;
  for (const alvo of alvos) {
    saida = saida.replace(new RegExp(`\\b${alvo}\\b`, 'gi'), apelido);
  }
  return saida;
}

/**
 * Copia gente para dentro de uma vitrine, ja sem nada que identifique.
 *
 * O que entra e o que descreve o trabalho: senioridade, tempo, competencias
 * avaliadas e habilidades. Nome, e-mail, telefone, cidade e LinkedIn nem sao
 * lidos - o recorte e a propria consulta, e nao um `delete` depois.
 */
async function copiarParaVitrine(
  db: Client,
  vitrineId: number,
  gente: { tipo: 'interno' | 'externo'; id: string }[],
  aPartirDe = 0,
): Promise<number> {
  if (!gente.length) return 0;
  const [fichas, notas, comps, habilidades] = await Promise.all([
    // O nome vem junto por um motivo so: apaga-lo do resumo. Ele nao e gravado
    // na vitrine nem sai na resposta publica.
    db.execute(`SELECT id, nome, resumo, senioridade, tempo_experiencia, modelo_trabalho,
                       contratacao, nivel_ingles
                FROM talentos_externos`),
    db.execute('SELECT tipo, pessoa_id, competencia_id, nota FROM talento_notas'),
    db.execute('SELECT id, nome FROM talento_competencias WHERE ativa = 1 ORDER BY ordem, id'),
    db.execute('SELECT tipo, pessoa_id, nome, nivel FROM talento_habilidades ORDER BY nivel DESC, nome'),
  ]);
  const nomeDaComp = new Map(comps.rows.map(c => [Number(c.id), String(c.nome)]));
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let ordem = aPartirDe;
  let entraram = 0;
  for (const p of gente) {
    const ficha = p.tipo === 'externo' ? fichas.rows.find(f => String(f.id) === p.id) : undefined;
    // Quem e da casa nao tem ficha de candidato: o que descreve o trabalho dele
    // sao as competencias avaliadas e as habilidades declaradas.
    const competencias = notas.rows
      .filter(n => String(n.tipo) === p.tipo && String(n.pessoa_id) === p.id)
      .map(n => ({ nome: nomeDaComp.get(Number(n.competencia_id)) ?? '', nota: Number(n.nota) }))
      .filter(c => c.nome);
    const suasHabilidades = habilidades.rows
      .filter(h => String(h.tipo) === p.tipo && String(h.pessoa_id) === p.id)
      .map(h => `${String(h.nome)} ${h.nivel == null ? '' : `${Number(h.nivel)}/5`}`.trim());
    const apelido = `Profissional ${LETRAS[ordem] ?? String(ordem + 1)}`;
    await db.execute({
      sql: `INSERT INTO vitrine_perfis
              (vitrine_id, pessoa_tipo, pessoa_id, apelido, resumo, senioridade,
               tempo_experiencia, modelo_trabalho, contratacao, ingles, competencias,
               habilidades, ordem)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        vitrineId, p.tipo, p.id,
        apelido,
        ficha?.resumo == null
          ? ''
          : semOProprioNome(arrumarResumo(String(ficha.resumo)), String(ficha.nome ?? ''), apelido),
        ficha?.senioridade == null ? null : String(ficha.senioridade),
        ficha?.tempo_experiencia == null ? null : String(ficha.tempo_experiencia),
        ficha?.modelo_trabalho == null ? null : String(ficha.modelo_trabalho),
        ficha?.contratacao == null ? null : String(ficha.contratacao),
        ficha?.nivel_ingles == null ? null : String(ficha.nivel_ingles),
        JSON.stringify(competencias),
        JSON.stringify(suasHabilidades),
        ordem,
      ],
    });
    ordem++;
    entraram++;
  }
  return entraram;
}

/**
 * O "projeto" das demandas gerais da Planning: as que nao sao de projeto
 * nenhum. Existe como linha de `projetos` para as tarefas dele serem tarefas
 * como as outras - mesma gaveta, mesmo quadro, mesma tela de Tarefas.
 *
 * A linha nasce com `ativo = 0`, e e isso que a mantem fora de toda lista de
 * projetos (a casa filtra `ativo = 1` em todo canto), inclusive na versao que
 * estiver no ar quando ela for criada. Quem precisa dela a pede pelo id.
 */
const PROJETO_GERAL = 'geral';

/**
 * O porteiro do cliente que entrou no quadro do projeto dele (`_hub-cliente.ts`).
 *
 * Ele alcança um projeto só, o do quadro em que entrou, e dentro dele só as
 * tarefas: entrega, arquivo, reunião e evidência são do time. A tarefa que o
 * time escondeu do quadro do cliente também fica de fora, pelo id ou não. A
 * Geral, que todo membro alcança, não é dele.
 *
 * É a segunda tranca: a porta do hub já só deixa passar as ações de tarefa e
 * confere o projeto antes de chamar aqui. Esta existe para um esquecimento lá
 * não virar acesso a outro cliente.
 */
async function guardaDoCliente(db: Client, projetoId: string, id: unknown, de: string) {
  if (id === undefined || id === null || id === '') return FORA_DO_QUADRO;
  if (de === 'projeto') return String(id) === projetoId ? null : FORA_DO_QUADRO;
  if (de !== 'tarefa') return FORA_DO_QUADRO;
  const linha = (await db.execute({
    sql: 'SELECT projeto_id, projetos, COALESCE(oculta_cliente, 0) AS oculta FROM projeto_tarefas WHERE id = ?',
    args: [id as never],
  })).rows[0];
  if (!linha || Number(linha.oculta) === 1) return FORA_DO_QUADRO;
  return projetosDaTarefa(linha).includes(projetoId) ? null : FORA_DO_QUADRO;
}

/** A recusa do cliente: a mesma para o que não existe e o que não é dele, para
 *  o id de outro projeto não confirmar nada. */
const FORA_DO_QUADRO = { status: 404, body: { error: 'Tarefa não encontrada.' } };

/**
 * Quem pode ler uma reunião do Fireflies pelo id dela (resumo, transcrição,
 * gravação). O mesmo corte da lista de reuniões, para o id não abrir o que a
 * lista esconde: a reunião anexada a projeto é da equipe dele, a anexada a
 * oportunidade é de quem vê o funil, e a solta na conta é de quem anexa
 * reuniões, que é quem já busca na conta inteira para escolher qual anexar.
 * Fora disso, a mesma recusa do que não existe.
 */
async function guardaDaReuniaoFireflies(
  db: Client, usuario: UsuarioAdmin | null | undefined, permissoes: Permissoes, firefliesId: string,
) {
  const ligadas = (await db.execute({
    sql: 'SELECT projeto_id, oportunidade_id FROM projeto_reunioes WHERE fireflies_id = ?', args: [firefliesId],
  })).rows;
  for (const l of ligadas) {
    if (l.oportunidade_id) {
      if (pode(permissoes, 'oportunidades:ver')) return null;
      continue;
    }
    if (pode(permissoes, 'projetos:ver') && !(await guardaDaEquipe(db, usuario, l.projeto_id))) return null;
  }
  if (!ligadas.length && podeAcao(permissoes, 'fireflies_reunioes')) return null;
  return { status: 404, body: { error: 'Reunião não encontrada.' } };
}

/**
 * O cliente mexe só na tarefa que ele criou: título, campos, etapa e passo a
 * passo. Na do time ele lê e conversa - o comentário passa pelo porteiro de
 * cima, e não por este. Para quem não é cliente, não faz nada.
 */
async function guardaDeEdicaoDoCliente(db: Client, usuario: UsuarioAdmin | null | undefined, tarefaId: unknown) {
  if (!usuario?.cliente) return null;
  const linha = (await db.execute({
    sql: 'SELECT criado_por_id FROM projeto_tarefas WHERE id = ?', args: [tarefaId as never],
  })).rows[0];
  if (!linha) return FORA_DO_QUADRO;
  return String(linha.criado_por_id ?? '') === usuario.id ? null : {
    status: 403,
    body: { error: 'Esta tarefa é do time: nela você comenta, e só edita as tarefas que você criou.' },
  };
}

async function guardaDaEquipe(
  db: Client,
  usuario: UsuarioAdmin | null | undefined,
  id: unknown,
  de: 'projeto' | 'entrega' | 'evidencia' | 'entrega_arquivo' | 'arquivo'
    | 'reuniao' | 'tarefa' = 'projeto',
) {
  // O cliente no quadro dele vem antes de tudo: ele não é membro de equipe
  // nenhuma, e a régua dele é outra (ver `guardaDoCliente`).
  if (usuario?.cliente) return guardaDoCliente(db, usuario.cliente.projetoId, id, de);
  if (papelEfetivo(usuario?.email, usuario?.papel) !== 'membro') return null;
  if (id === undefined || id === null || id === '') return FORA_DA_EQUIPE;

  const ORIGEM: Record<string, string> = {
    projeto: 'SELECT ? AS projeto_id',
    entrega: 'SELECT projeto_id FROM projeto_entregas WHERE id = ?',
    // A tarefa vale para mais de um projeto, e a lista vem junto: quem está na
    // equipe de qualquer um deles a enxerga.
    tarefa: 'SELECT projeto_id, projetos FROM projeto_tarefas WHERE id = ?',
    evidencia: `SELECT t.projeto_id FROM entrega_evidencias e
                JOIN projeto_entregas t ON t.id = e.entrega_id WHERE e.id = ?`,
    entrega_arquivo: `SELECT t.projeto_id FROM entrega_arquivos a
                      JOIN projeto_entregas t ON t.id = a.entrega_id WHERE a.id = ?`,
    arquivo: 'SELECT projeto_id FROM projeto_arquivos WHERE id = ?',
    reuniao: 'SELECT projeto_id FROM projeto_reunioes WHERE id = ?',
  };
  const dono = await db.execute({ sql: ORIGEM[de], args: [id as never] });
  const linha = dono.rows[0];
  // Um projeto para quase tudo; a tarefa e a excecao, e traz a lista dela.
  const projetos = de === 'tarefa'
    ? projetosDaTarefa(linha)
    : (linha?.projeto_id ? [String(linha.projeto_id)] : []);
  if (!projetos.length) return FORA_DA_EQUIPE;
  // A Geral e da casa inteira: nao tem equipe, e toda pessoa pode cuidar das
  // demandas que nao sao de projeto nenhum.
  if (projetos.includes(PROJETO_GERAL)) return null;

  // Estar na equipe de um dos projetos basta: a tarefa e a mesma nas duas
  // listas, e enxerga-la pela metade seria mostrar um card que nao abre.
  const membro = await db.execute({
    sql: `SELECT 1 FROM projeto_equipe
          WHERE usuario_id = ? AND projeto_id IN (${projetos.map(() => '?').join(',')})`,
    args: [usuario?.id ?? '', ...projetos],
  });
  return membro.rows.length ? null : FORA_DA_EQUIPE;
}

/**
 * A linha inteira da tarefa, se quem pergunta a enxerga. Nulo quando ela não
 * existe ou mora num projeto fora da equipe - para quem pergunta, dá no mesmo.
 * É o que o MCP lê antes de editar, porque `salvar_tarefa` grava o objeto
 * inteiro e um campo que faltasse no corpo seria apagado.
 */
export async function tarefaVisivel(db: Client, usuario: UsuarioAdmin | null | undefined, id: number) {
  if (!Number.isFinite(id) || id <= 0) return null;
  if (await guardaDaEquipe(db, usuario, id, 'tarefa')) return null;
  const r = await db.execute({
    sql: `SELECT t.*, p.nome AS projeto_nome, en.titulo AS entrega_titulo
          FROM projeto_tarefas t
          JOIN projetos p ON p.id = t.projeto_id
          LEFT JOIN projeto_entregas en ON en.id = t.entrega_id
          WHERE t.id = ?`,
    args: [id],
  });
  return (r.rows[0] as Record<string, any> | undefined) ?? null;
}

/** Os campos da tarefa que viram linha no diário, e como cada um se lê.
 *  `descricao` entra sem os valores: o texto inteiro no histórico faria o
 *  diário virar o rascunho, e "editou a descrição" já é o fato. */
/** Teto de um anexo, igual ao da tela: 8 MB. O conteúdo vai para o banco em
 *  base64, e arquivo grande aqui pesa em toda leitura da conversa. */
const LIMITE_ANEXO = 8 * 1024 * 1024;

/** O anexo de comentário sobe sozinho, num pedido só dele, e o pedido da
 *  Vercel para em 4,5 MB: em base64, 3 MB de arquivo chegam com folga. */
const LIMITE_ANEXO_DE_COMENTARIO = 3 * 1024 * 1024;

/** A proposta subida como arquivo: até 12 partes de 2,4 MB, que em base64 dão
 *  3,2 milhões de letras cada - o pedido inteiro fica abaixo dos 4,5 MB da
 *  Vercel. A tela para em 25 MB, que cabe em 11. */
const MAX_PARTES_DA_PROPOSTA = 12;
const LETRAS_POR_PARTE = 3_200_000;
const idDeEnvio = (v: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(v ?? ''));

const CAMPOS_NO_DIARIO = [
  'titulo', 'descricao', 'status', 'prioridade', 'complexidade', 'responsavel', 'prazo', 'entrega',
  'etiquetas',
] as const;

type FotoDaTarefa = Record<string, string>;

/** Os responsáveis de uma linha de tarefa, venha ela do banco (JSON em texto)
 *  ou do corpo da requisição (lista pronta).
 *
 *  Cai no `responsavel_id` quando a lista não existe: é o formato de antes de
 *  a tarefa aceitar mais de um dono, e linha antiga que ainda não passou pela
 *  migração continua legível. */
export function donosDaTarefa(r: Record<string, any> | null | undefined): string[] {
  if (!r) return [];
  const bruto = r.responsaveis;
  const lista = Array.isArray(bruto)
    ? bruto
    : (() => {
      try { const v = JSON.parse(String(bruto ?? 'null')); return Array.isArray(v) ? v : null; }
      catch { return null; }
    })();
  if (lista) return lista.map(String).map(s => s.trim()).filter(Boolean);
  const um = String(r.responsavel_id ?? '').trim();
  return um ? [um] : [];
}

/** Os projetos de uma linha de tarefa, com o principal na frente.
 *
 *  Mesma forma dos responsáveis: a lista quando ela existe, e o `projeto_id`
 *  sozinho quando não - linha antiga, ou corpo de pedido que ainda só sabe
 *  mandar um projeto. O principal é sempre o primeiro, e é dele a entrega e a
 *  ordem no quadro. */
export function projetosDaTarefa(r: Record<string, any> | null | undefined): string[] {
  if (!r) return [];
  const bruto = r.projetos;
  const lista = Array.isArray(bruto)
    ? bruto
    : (() => {
      try { const v = JSON.parse(String(bruto ?? 'null')); return Array.isArray(v) ? v : null; }
      catch { return null; }
    })();
  const principal = String(r.projeto_id ?? '').trim();
  const ids = (lista ?? []).map(String).map(s => s.trim()).filter(Boolean);
  // O principal na frente, sem repetir: a lista gravada pode ter vindo de uma
  // gravação que mudou o projeto principal e não reordenou.
  const todos = [...new Set([...(principal ? [principal] : []), ...ids])];
  return todos;
}

/**
 * As entregas da tarefa, com a principal (`entrega_id`) na frente.
 *
 * A tarefa pode servir a mais de uma entrega, como pode servir a mais de um
 * projeto: o trabalho que fecha um item de duas entregas conta no progresso
 * das duas. `entrega_id` continua sendo a principal - a que aparece no card e
 * a de quem lê um campo só (o MCP, o diário, a página do cliente antiga).
 * Sem a coluna nova preenchida, a lista é a principal sozinha.
 */
export function entregasDaTarefa(r: Record<string, any> | null | undefined): number[] {
  if (!r) return [];
  const bruto = r.entregas;
  const lista = Array.isArray(bruto)
    ? bruto
    : (() => {
      try { const v = JSON.parse(String(bruto ?? 'null')); return Array.isArray(v) ? v : null; }
      catch { return null; }
    })();
  const principal = Number(r.entrega_id);
  const ids = (lista ?? []).map(Number).filter(n => Number.isFinite(n) && n > 0);
  const temPrincipal = Number.isFinite(principal) && principal > 0;
  return [...new Set([...(temPrincipal ? [principal] : []), ...ids])];
}

/** O giro de cada tarefa, contado das trocas de etapa do diário: quantas vezes
 *  ela voltou para trás depois de entregue, a volta mais recente (o selo do
 *  card) e as datas do último ano de entregas e retornos (a taxa de retorno do
 *  painel). Tarefa que nunca foi entregue nem voltou não entra no mapa. As
 *  trocas vêm na ordem em que aconteceram. */
function giroDasTrocas(trocas: Record<string, unknown>[], regra: RegraDoRetorno) {
  const umAnoAtras = new Date(Date.now() - 365 * 86400_000).toISOString();
  const giro = new Map<number, { retornos: number; ultimo: Retorno | null; entregues_em: string[]; retornos_em: string[] }>();
  for (const e of trocas) {
    const de = String(e.de ?? '');
    const para = String(e.para ?? '');
    const volta = regra.ehRetorno(de, para);
    if (!volta && !regra.ehEntrega(de, para)) continue;
    const id = Number(e.tarefa_id);
    const g = giro.get(id) ?? { retornos: 0, ultimo: null, entregues_em: [], retornos_em: [] };
    const quando = String(e.criado_em);
    if (volta) {
      g.retornos++;
      g.ultimo = { de, para, quando, quem: e.usuario_nome != null ? String(e.usuario_nome) : null };
      if (quando >= umAnoAtras) g.retornos_em.push(quando);
    } else if (quando >= umAnoAtras) {
      g.entregues_em.push(quando);
    }
    giro.set(id, g);
  }
  return giro;
}

/** A regra de retorno das etapas como o servidor as lê. */
function regraDasEtapas(etapas: EtapasDeTarefa): RegraDoRetorno {
  return regraDoRetorno(etapas.nomes.map(nome => ({
    nome,
    is_conclusao: etapas.conclusivas.has(nome),
    is_excluded: etapas.desconsideradas.has(nome),
  })));
}

/** Quantos repositorios cabem num projeto.
 *
 *  Dois, e nao uma lista aberta: um projeto tem no maximo o de tras e o da
 *  frente, e quando ele tem cinco o que existe ali sao cinco projetos que
 *  ninguem separou. O teto e produto, e por isso mora aqui e nao no schema -
 *  a coluna guarda uma lista, e mudar de ideia sobre o numero nao pede
 *  migracao. */
const MAX_REPOSITORIOS = 2;

/** Quantas pastas do Drive cabem. Aqui nao ha teto de produto - um projeto tem
 *  quantas pastas o cliente tiver -, e o numero e so guarda contra corpo de
 *  pedido absurdo. */
const MAX_DRIVES = 20;

/** Um endereco do projeto: o nome que se le e o endereco que se abre. */
interface LinkDoProjeto { nome: string; url: string }

/** O nome que um endereco ganha quando ninguem escreveu um.
 *
 *  Do GitHub da para deduzir - `owner/repo` esta na propria URL, e e assim que
 *  o repositorio e chamado em voz alta. Do Drive nao da: a pasta e um id
 *  opaco, e por isso ali o nome e digitado. */
function nomeDoEndereco(url: string): string {
  const limpo = url.trim();
  const gh = /github\.com\/([^/?#]+)\/([^/?#]+)/i.exec(limpo);
  if (gh) return `${gh[1]}/${gh[2].replace(/\.git$/i, '')}`;
  try { return new URL(limpo).hostname.replace(/^www\./, ''); } catch { return limpo.slice(0, 60); }
}

/** Lista de enderecos vinda do banco, na mesma ideia da `donosDaTarefa`: o
 *  banco guarda JSON, e a tela quer a lista pronta.
 *
 *  Tres formatos convivem, e todos precisam continuar legiveis: a lista de
 *  objetos de hoje, a lista de strings da primeira versao com mais de um, e a
 *  coluna unica de antes disso. Migrar os dados nao resolveria - a coluna velha
 *  continua sendo escrita como reserva de rollback. */
function linksDoProjeto(
  bruto: unknown, legado: unknown, teto: number,
): LinkDoProjeto[] {
  const lista = Array.isArray(bruto)
    ? bruto
    : (() => {
      try { const v = JSON.parse(String(bruto ?? 'null')); return Array.isArray(v) ? v : null; }
      catch { return null; }
    })();
  if (lista) {
    return lista
      .map(x => (typeof x === 'string'
        ? { nome: nomeDoEndereco(x), url: x.trim() }
        : { nome: String((x as any)?.nome ?? '').trim(), url: String((x as any)?.url ?? '').trim() }))
      .filter(x => x.url)
      .map(x => ({ nome: x.nome || nomeDoEndereco(x.url), url: x.url }))
      .slice(0, teto);
  }
  const um = String(legado ?? '').trim();
  return um ? [{ nome: nomeDoEndereco(um), url: um }] : [];
}

/** O que vem da tela, limpo e dentro do teto. */
function linksDoPedido(bruto: unknown, teto: number): LinkDoProjeto[] {
  const lista = Array.isArray(bruto) ? bruto : [];
  return lista
    .map(x => (typeof x === 'string'
      ? { nome: '', url: x.trim() }
      : { nome: String((x as any)?.nome ?? '').trim().slice(0, 120), url: String((x as any)?.url ?? '').trim() }))
    .filter(x => x.url)
    .map(x => ({ nome: x.nome || nomeDoEndereco(x.url), url: x.url }))
    .slice(0, teto);
}

/** O estado da tarefa reduzido a texto, para comparar antes com depois. */
function fotoDaTarefa(r: Record<string, any> | null | undefined): FotoDaTarefa | null {
  if (!r) return null;
  const etiquetas = (() => {
    try { const v = JSON.parse(String(r.etiquetas ?? '[]')); return Array.isArray(v) ? v.join(', ') : ''; }
    catch { return ''; }
  })();
  return {
    titulo: String(r.titulo ?? ''),
    descricao: String(r.descricao ?? ''),
    status: String(r.status ?? ''),
    prioridade: String(r.prioridade ?? ''),
    complexidade: String(r.complexidade ?? ''),
    responsavel: donosDaTarefa(r).join(', '),
    prazo: String(r.prazo ?? '').slice(0, 10),
    entrega: String(r.entrega_id ?? ''),
    etiquetas,
  };
}

/**
 * Escreve o diário da tarefa: uma linha por campo que mudou.
 *
 * Nunca derruba a gravação. O diário é importante, mas desfazer uma alteração
 * que já deu certo por causa do registro dela seria pior - é a mesma regra da
 * auditoria geral.
 */
/**
 * Avisa o grupo do WhatsApp do projeto que um chamado do cliente foi
 * concluído. Chamado pela gravação da tarefa no instante em que ela entra na
 * etapa de conclusão - e de novo a cada vez, se o chamado for reaberto e
 * concluído outra vez.
 *
 * Nada aqui derruba a gravação: sem Evolution, sem grupo no projeto ou com o
 * envio recusado, a tarefa conclui do mesmo jeito, e a falha fica no log.
 */
async function avisarChamadoConcluido(db: Client, tarefaId: number): Promise<void> {
  try {
    const r = await db.execute({
      sql: `SELECT c.numero, c.titulo, c.tipo, c.solicitante, c.criado_em, p.chamados_token, w.grupo_id
            FROM chamados_cliente c
            JOIN projetos p ON p.id = c.projeto_id
            JOIN projeto_whatsapp w ON w.projeto_id = c.projeto_id
            WHERE c.tarefa_id = ?
            ORDER BY c.id DESC LIMIT 1`,
      args: [tarefaId],
    });
    const ch = r.rows[0];
    if (!ch) return;
    const cfg = await configEvolution(db);
    if (!cfg) return;
    const dia = new Date(String(ch.criado_em)).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const painel = ch.chamados_token ? `${enderecoDoPortal()}/chamados/${String(ch.chamados_token)}` : null;
    // O texto mora em _whatsapp-mensagens, o único lugar com emoji fora do
    // Slack: lá a convenção do WhatsApp vale, aqui não.
    const texto = mensagemDeChamadoConcluido({
      numero: Number(ch.numero), titulo: String(ch.titulo),
      tipo: ch.tipo != null ? String(ch.tipo) : null,
      solicitante: String(ch.solicitante), dia, painel,
    });
    const envio = await enviarTexto(cfg, String(ch.grupo_id), texto);
    if (!envio.ok) console.error(`[whatsapp] aviso do chamado ${ch.numero} recusado:`, envio.erro);
  } catch (e) {
    console.error('[whatsapp] aviso do chamado falhou:', (e as Error).message);
  }
}

async function registrarEventosDaTarefa(
  db: Client,
  tarefaId: number | string,
  autorId: string | null,
  autorNome: string,
  antes: FotoDaTarefa | null,
  depois: FotoDaTarefa,
  fechou: { antes: boolean; depois: boolean },
): Promise<void> {
  try {
    const agora = new Date().toISOString();
    const linhas: { acao: string; campo: string | null; de: string | null; para: string | null }[] = [];

    if (!antes) {
      linhas.push({ acao: 'criou', campo: null, de: null, para: null });
    } else {
      for (const campo of CAMPOS_NO_DIARIO) {
        if (antes[campo] === depois[campo]) continue;
        // A descrição entra sem os valores: ver CAMPOS_NO_DIARIO.
        const guardaValores = campo !== 'descricao';
        linhas.push({
          acao: 'alterou',
          campo,
          de: guardaValores ? (antes[campo] || null) : null,
          para: guardaValores ? (depois[campo] || null) : null,
        });
      }
      // Concluir não é "mudou o status": é o fato que o resto do sistema conta.
      if (fechou.antes !== fechou.depois) {
        linhas.push({ acao: fechou.depois ? 'concluiu' : 'reabriu', campo: null, de: null, para: null });
      }
    }
    if (linhas.length === 0) return;

    // Nomes no lugar dos ids: o diário é para ler, e "trocou o responsável de
    // a3f2 para 91bc" não conta história nenhuma.
    const ids = new Set<string>();
    for (const l of linhas) {
      if (l.campo !== 'responsavel') continue;
      if (l.de) ids.add(l.de);
      if (l.para) ids.add(l.para);
    }
    const nomes = new Map<string, string>();
    if (ids.size > 0) {
      const lista = [...ids];
      const achados = await db.execute({
        sql: `SELECT id, nome FROM usuarios WHERE id IN (${lista.map(() => '?').join(',')})`,
        args: lista,
      });
      for (const r of achados.rows) nomes.set(String(r.id), String(r.nome));
    }
    const legivel = (campo: string | null, v: string | null) =>
      campo === 'responsavel' && v ? (nomes.get(v) ?? v) : v;

    for (const l of linhas) {
      await db.execute({
        sql: `INSERT INTO tarefa_eventos
                (tarefa_id, usuario_id, usuario_nome, acao, campo, de, para, criado_em)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [tarefaId as never, autorId, autorNome, l.acao, l.campo,
          legivel(l.campo, l.de), legivel(l.campo, l.para), agora],
      });
    }
  } catch { /* o diário não desfaz o que já foi gravado */ }
}

/** "Entregue" é o que saiu da nossa mão; "Validada" é o que o cliente aceitou.
 *  Os dois falam do mundo fora do sistema, então os dois pedem prova. */
/** Antes do plano: a entrega chegou e alguém ainda vai decidir o que fazer com
 *  ela. Escolhida à mão como as resoluções, e como elas não se desfaz sozinha
 *  quando uma tarefa começa a andar - é isso que a torna uma etapa, e não um
 *  estado deduzido. Não pede prova: não é resolução de nada. */
const ENTREGA_TRIAGEM = 'Triagem';
const ENTREGA_ENTREGUE = 'Entregue';
const ENTREGA_VALIDADA = 'Validada';
const ENTREGA_CANCELADA = 'Cancelada';

/** Cada estado é provado pela sua própria evidência: o comprovante do que foi
 *  enviado não serve de aceite do cliente, e vice-versa. A etapa gravada na
 *  evidência é o que diz qual é qual. */
const PROVA_DA_ETAPA: Record<string, string> = {
  [ENTREGA_ENTREGUE]: 'Entrega',
  [ENTREGA_VALIDADA]: 'Validação',
};
const EXIGEM_PROVA = Object.keys(PROVA_DA_ETAPA);

/** Os únicos estados que uma pessoa escolhe. "Planejada" é o de partida e o
 *  destino de quem reabre; "Em andamento" e "Bloqueada" serão deduzidos das
 *  tarefas da entrega, e por isso ninguém os digita. */
const STATUS_MANUAL = [
  'Planejada', ENTREGA_TRIAGEM, ENTREGA_ENTREGUE, ENTREGA_VALIDADA, ENTREGA_CANCELADA,
];

/** Chave da preferência que liga a regra. Guardada como texto por causa do
 *  formato do `app_config`. */
const CHAVE_ETIQUETA_POR_PAPEL = 'tarefas.etiquetas_por_papel';

/** A regra de fluxo de uma etiqueta, lida do corpo da requisição. Vazio vira
 *  nulo: "" e "não mexe" são a mesma coisa, e guardar os dois faria a tela
 *  oferecer uma etapa em branco. */
function regraDoCorpo(body: any) {
  return {
    exige_comentario: body?.exige_comentario ? 1 : 0,
    mover_para: String(body?.mover_para ?? '').trim() || null,
    atribuir_para: String(body?.atribuir_para ?? '').trim() || null,
    // De quem a etiqueta de bloqueio espera. Fora dos três, nulo, que conta
    // como do time.
    pendencia: (PENDENCIAS as readonly string[]).includes(String(body?.pendencia)) ? String(body.pendencia) : null,
  };
}

/** A etiqueta mora dentro de uma lista JSON em cada tarefa, então renomear ou
 *  excluir exige reescrever essas listas: sem isso a tarefa ficaria carregando
 *  uma etiqueta que não existe mais. `novo` nulo remove. Devolve quantas tarefas
 *  foram tocadas. */
async function reescreverEtiqueta(db: Client, antigo: string, novo: string | null): Promise<number> {
  // O LIKE é só para não trazer a base inteira; a checagem que vale é a de
  // igualdade exata, item a item, logo abaixo.
  const r = await db.execute({
    sql: `SELECT id, etiquetas FROM projeto_tarefas WHERE etiquetas LIKE ?`,
    args: [`%${antigo}%`],
  });
  let tocadas = 0;
  for (const linha of r.rows) {
    const lista: string[] = JSON.parse(String(linha.etiquetas ?? '[]'));
    if (!lista.includes(antigo)) continue;
    const nova = novo === null
      ? lista.filter(e => e !== antigo)
      : [...new Set(lista.map(e => (e === antigo ? novo : e)))];
    await db.execute({
      sql: 'UPDATE projeto_tarefas SET etiquetas = ? WHERE id = ?',
      args: [JSON.stringify(nova), linha.id],
    });
    tocadas++;
  }
  // O motivo do bloqueio é guardado pelo nome da etiqueta, então segue o mesmo
  // caminho: muda de nome com ela, ou sai junto.
  await db.batch(['tarefa_motivos_bloqueio', 'tarefa_motivo_anexos'].map(tabela => (novo === null
    ? { sql: `DELETE FROM ${tabela} WHERE etiqueta = ?`, args: [antigo] }
    : { sql: `UPDATE ${tabela} SET etiqueta = ? WHERE etiqueta = ?`, args: [novo, antigo] })), 'write');
  return tocadas;
}

/** O motivo de cada etiqueta de bloqueio de uma tarefa, com o autor e os
 *  anexos (sem o conteúdo, que vem pela prévia). Leitura da ficha e resposta
 *  das ações do motivo. */
async function motivosDaTarefa(db: Client, tarefaId: number) {
  const [m, a] = await Promise.all([
    db.execute({
      sql: `SELECT m.etiqueta, m.texto, m.autor_id, m.autor_nome, m.criado_em, m.editado_em, u.foto_url
            FROM tarefa_motivos_bloqueio m LEFT JOIN usuarios u ON u.id = m.autor_id
            WHERE m.tarefa_id = ?`,
      args: [tarefaId],
    }),
    db.execute({
      sql: 'SELECT id, etiqueta, nome, tipo, tamanho FROM tarefa_motivo_anexos WHERE tarefa_id = ? ORDER BY id',
      args: [tarefaId],
    }),
  ]);
  return Object.fromEntries(m.rows.map(r => [String(r.etiqueta), {
    texto: String(r.texto ?? ''),
    autor_id: r.autor_id != null ? String(r.autor_id) : null,
    autor_nome: r.autor_nome != null ? String(r.autor_nome) : null,
    foto_url: r.foto_url != null ? String(r.foto_url) : null,
    criado_em: r.criado_em != null ? String(r.criado_em) : null,
    editado_em: r.editado_em != null ? String(r.editado_em) : null,
    anexos: a.rows.filter(x => String(x.etiqueta) === String(r.etiqueta)).map(x => ({
      id: Number(x.id), nome: String(x.nome), tipo: String(x.tipo), tamanho: Number(x.tamanho),
    })),
  }]));
}

/** Recalcula o progresso do projeto a partir das entregas. É a razão de o campo
 *  ter deixado de ser manual: fração de entrega concluída é um número que o
 *  sistema sabe, e estimativa digitada envelhece sozinha. */
/** Grava o contato de cada ponto focal no projeto: um por pessoa, valendo para
 *  todas as entregas dela. Os dois campos vazios apagam o que havia. Devolve o
 *  motivo do primeiro torto, sem gravar nenhum. */
async function gravarContatosFocais(db: Client, projetoId: string, lista: unknown[], autor: string | null)
  : Promise<string | null> {
  const limpos: ContatoFocal[] = [];
  for (const c of lista) {
    const r = limparContatoFocal(c);
    if (!r.ok) return r.erro;
    limpos.push(r.contato);
  }
  if (!limpos.length) return null;
  const agora = new Date().toISOString();
  await db.batch(limpos.map(c => (c.whatsapp || c.email
    ? {
      sql: `INSERT INTO projeto_contatos_focais (projeto_id, chave, nome, whatsapp, email, atualizado_em, atualizado_por)
            VALUES (?,?,?,?,?,?,?)
            ON CONFLICT(projeto_id, chave) DO UPDATE SET nome = excluded.nome, whatsapp = excluded.whatsapp,
              email = excluded.email, atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por`,
      args: [projetoId, chaveDoNome(c.nome), c.nome, c.whatsapp, c.email, agora, autor],
    }
    : {
      sql: 'DELETE FROM projeto_contatos_focais WHERE projeto_id = ? AND chave = ?',
      args: [projetoId, chaveDoNome(c.nome)],
    })), 'write');
  return null;
}

async function recalcularProgresso(db: Client, projetoId: string) {
  // Só "Validada" conta como pronta: entregue e ainda sem o aceite é trabalho
  // que pode voltar. Cancelada sai da conta inteira, e não só do numerador:
  // deixou de ser trabalho a fazer, e mantê-la no denominador travaria o
  // projeto abaixo de 100% para sempre.
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS total,
                 SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS feitas
          FROM projeto_entregas WHERE projeto_id = ? AND status <> ?`,
    args: [ENTREGA_VALIDADA, projetoId, ENTREGA_CANCELADA],
  });
  const total = Number(r.rows[0]?.total ?? 0);
  const feitas = Number(r.rows[0]?.feitas ?? 0);
  await db.execute({
    sql: 'UPDATE projetos SET progresso = ? WHERE id = ?',
    args: [total ? Math.round((feitas / total) * 100) : 0, projetoId],
  });
}

/** Entregue e validada são afirmações sobre o mundo: cada uma só vale com a
 *  prova da sua etapa. */
async function temProva(db: Client, entregaId: number, etapa: string) {
  const r = await db.execute({
    sql: 'SELECT COUNT(*) AS n FROM entrega_evidencias WHERE entrega_id = ? AND etapa = ?',
    args: [entregaId, etapa],
  });
  return Number(r.rows[0]?.n ?? 0) > 0;
}


/**
 * Todo projeto tem o painel de chamados do cliente: o que ainda não tem ganha
 * o link agora. O link é a única credencial do painel, então vem da
 * aleatoriedade criptográfica (32 hexadecimais), e não do `randomblob` do
 * banco. Projeto em dia custa uma consulta que volta vazia.
 */
async function garantirPaineisDeChamados(db: Client) {
  const sem = await db.execute('SELECT id FROM projetos WHERE chamados_token IS NULL');
  if (!sem.rows.length) return;
  const agora = new Date().toISOString();
  await db.batch(sem.rows.map(r => ({
    sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?
          WHERE id = ? AND chamados_token IS NULL`,
    args: [randomUUID().replace(/-/g, ''), agora, String(r.id)],
  })), 'write');
}

export function ensureAdminSchema(db: Client): Promise<void> {
  if (!_schemaPromessa) {
    _schemaPromessa = migrarSchema(db).catch(err => {
      _schemaPromessa = null;
      throw err;
    });
  }
  return _schemaPromessa;
}

async function migrarSchema(db: Client) {
  // DDL que só vai ao banco quando muda alguma coisa - ver `_schema.ts`.
  const ddl = await obterDdl(db);

  // ── O funil passa a se chamar Oportunidades ──────────────────────────────
  //
  //  O rename vem antes de qualquer CREATE, e essa ordem é a coisa mais
  //  importante deste bloco: se as tabelas novas nascessem primeiro, o rename
  //  encontraria o destino ocupado, falharia, e os dados ficariam presos nas
  //  antigas enquanto a tela lê as vazias.
  //
  //  Cada linha é conferida contra o inventário do banco (`_schema.ts`): base
  //  já renomeada não tenta de novo, e base nova - que já nasce com o nome
  //  certo - simplesmente pula.
  //
  //  É migração quebrante, e vale dizer: a versão anterior do portal procura
  //  `leads` e para de funcionar assim que isto roda. Ela roda no servidor, na
  //  primeira requisição depois do deploy, junto do código que já usa os nomes
  //  novos.
  for (const [de, para] of [
    ['leads', 'oportunidades'],
    ['lead_eventos', 'oportunidade_eventos'],
    ['lead_arquivos', 'oportunidade_arquivos'],
    ['lead_etapa_arquivos', 'oportunidade_etapa_arquivos'],
    ['lead_pendencias', 'oportunidade_pendencias'],
    ['lead_deps', 'oportunidade_deps'],
  ]) {
    try { await ddl(`ALTER TABLE ${de} RENAME TO ${para}`); } catch { /* já renomeada */ }
  }
  for (const tabela of [
    'oportunidade_eventos', 'oportunidade_arquivos', 'oportunidade_etapa_arquivos',
    'oportunidade_pendencias', 'oportunidade_deps', 'projeto_reunioes',
  ]) {
    try {
      await ddl(`ALTER TABLE ${tabela} RENAME COLUMN lead_id TO oportunidade_id`);
    } catch { /* já renomeada */ }
  }
  // As permissões gravadas seguem o nome: sem isto, todo papel que já foi
  // configurado perderia o funil inteiro no instante do deploy - as chaves no
  // banco continuariam `leads:*` e o código passaria a perguntar por
  // `oportunidades:*`.
  try {
    await db.execute(
      `UPDATE papel_permissoes SET chave = 'oportunidades:' || substr(chave, 7)
       WHERE chave LIKE 'leads:%'`,
    );
  } catch { /* a tabela de permissões ainda não existe nesta base */ }

  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidades (
      id                  TEXT PRIMARY KEY,
      created_at          TEXT NOT NULL,
      cnpj_contratado     TEXT,
      nome_contratado     TEXT,
      situacao_contratado TEXT,
      cnpj_sacado         TEXT,
      nome_sacado         TEXT,
      situacao_sacado     TEXT,
      valor               TEXT,
      valor_numerico      REAL,
      prazo_limite        TEXT,
      decisions           TEXT,
      fim_type            INTEGER
    )
  `);
  // Sobrou da era do crédito, onde guardava as parcelas de um recebível. Hoje
  // guarda em quantas vezes o valor estimado da oportunidade se divide. A
  // afinidade continua TEXT, e por isso quem lê converte: o número entra como
  // '12' e voltaria assim para a tela.
  try { await ddl(`ALTER TABLE oportunidades ADD COLUMN parcelas TEXT`); } catch {}

  // O funil comercial. A tabela nasceu para operação de crédito - cedente,
  // sacado, parcelas, trava - e o que o comercial precisa é outra coisa: com
  // quem se está falando, de onde veio, o que quer, quanto vale e qual é o
  // próximo passo. As colunas antigas ficam onde estão, sem uso: a tabela está
  // vazia, e apagar coluna em produção é risco sem prêmio nenhum.
  for (const col of [
    `ALTER TABLE oportunidades ADD COLUMN empresa TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN cnpj TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN contato_nome TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN contato_cargo TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN contato_email TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN contato_telefone TEXT`,
    // De onde a oportunidade veio: indicação, prospecção, site, evento, LinkedIn.
    `ALTER TABLE oportunidades ADD COLUMN origem TEXT`,
    // O que ele quer, no vocabulário dos projetos da casa (BI, SaaS...).
    `ALTER TABLE oportunidades ADD COLUMN interesse TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN valor_estimado REAL`,
    `ALTER TABLE oportunidades ADD COLUMN responsavel_id TEXT`,
    // O próximo passo e quando ele é: é o que faz o funil andar.
    `ALTER TABLE oportunidades ADD COLUMN proxima_acao TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN proxima_acao_em TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN observacoes TEXT`,
    // Cobrado quando a oportunidade cai na etapa de perda: sem o motivo, o funil
    // registra que se perdeu e não ensina nada.
    `ALTER TABLE oportunidades ADD COLUMN motivo_perda TEXT`,
    // Onde a empresa fica. Separado em três colunas, e não num campo só: o
    // comercial filtra por estado e conta oportunidade por praça, e "Belo Horizonte /
    // MG" numa string não se agrupa.
    `ALTER TABLE oportunidades ADD COLUMN cidade TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN estado TEXT`,
    `ALTER TABLE oportunidades ADD COLUMN pais TEXT`,
    // Quem apontou a oportunidade. Vale principalmente quando a origem é indicação, e é
    // o que permite agradecer a quem indicou - e ver quem indica mais.
    `ALTER TABLE oportunidades ADD COLUMN indicado_por TEXT`,
    // Veio por um parceiro. Marca, e não texto: é o que separa o funil próprio
    // do que chega por canal, e essa conta precisa de um sim ou não.
    `ALTER TABLE oportunidades ADD COLUMN parceria INTEGER NOT NULL DEFAULT 0`,
    // Em que mercado a empresa atua. Diferente de `interesse`, que é o que ela
    // quer da gente.
    `ALTER TABLE oportunidades ADD COLUMN segmento TEXT`,
    // O briefing: o entendimento inteiro do que essa oportunidade é. As outras
    // colunas de texto respondem perguntas curtas - `interesse` é o que a
    // empresa quer em uma linha, `observacoes` é o que foi conversado -, e
    // nenhuma delas cabe a operação, o problema, o que se propôs e o que ficou
    // de fora. Sem um lugar para isso, esse entendimento fica na cabeça de quem
    // atendeu, e a proposta é escrita duas vezes.
    `ALTER TABLE oportunidades ADD COLUMN briefing TEXT`,
    // Quente, Morno ou Frio: o quanto essa conversa está perto de virar
    // negócio. Escala fechada de propósito - "meio quente" escrito à mão vira
    // um quarto degrau que só quem escreveu entende.
    `ALTER TABLE oportunidades ADD COLUMN temperatura TEXT`,
    // Recorrente ou de escopo fechado. Muda o que a proposta é, e muda a conta:
    // um contrato que se repete e uma entrega que acaba não se somam no mesmo
    // lugar de um relatório.
    `ALTER TABLE oportunidades ADD COLUMN tipo_projeto TEXT`,
    // Quanto do negócio fica com quem trouxe, em porcento. Só faz sentido com
    // `parceria = 1`, e por isso o campo só aparece quando ela está marcada.
    `ALTER TABLE oportunidades ADD COLUMN parceria_percentual REAL`,
    // A comissão combinada com quem indicou, em porcento. Anda com
    // `indicado_por`: sem alguém indicando não há a quem comissionar.
    `ALTER TABLE oportunidades ADD COLUMN indicacao_percentual REAL`,
  ]) {
    try { await ddl(col); } catch { /* já existe */ }
  }

  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidade_arquivos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      categoria      TEXT NOT NULL,
      nome           TEXT NOT NULL,
      tipo           TEXT NOT NULL,
      tamanho        INTEGER NOT NULL,
      base64         TEXT NOT NULL
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS status_configs (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      nome  TEXT NOT NULL,
      cor   TEXT NOT NULL DEFAULT '#AAAAAA',
      ordem INTEGER NOT NULL DEFAULT 0,
      ativo INTEGER NOT NULL DEFAULT 1,
      -- O que a etapa quer dizer. Vira a dica que aparece na hora de escolher:
      -- o nome cabe em duas palavras, e o critério de quando usar cada uma nem
      -- sempre cabe.
      descricao TEXT
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS status_notificacoes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      status_id  INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      UNIQUE(status_id, usuario_id)
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS nova_oportunidade_notificacoes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id TEXT NOT NULL UNIQUE
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidade_eventos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      tipo           TEXT NOT NULL,
      status_id      INTEGER,
      descricao      TEXT,
      parent_id      INTEGER,
      criado_em      TEXT NOT NULL
    )
  `);
  // Migration: add parent_id if it doesn't exist yet
  try {
    await ddl(`ALTER TABLE oportunidade_eventos ADD COLUMN parent_id INTEGER`);
  } catch (_) { /* already exists */ }

  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidade_etapa_arquivos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      status_id      INTEGER NOT NULL,
      nome           TEXT NOT NULL,
      tipo           TEXT NOT NULL,
      tamanho        INTEGER NOT NULL,
      base64         TEXT NOT NULL,
      criado_em      TEXT NOT NULL
    )
  `);
  // Categoria do anexo (Lastro, Proposta, etc.) - em ambas as tabelas de arquivos
  try { await ddl(`ALTER TABLE oportunidade_etapa_arquivos ADD COLUMN categoria TEXT`); } catch {}

  await ddl(`
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token      TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )
  `);
  // A página pública de acompanhamento saiu do ar: o cliente acompanha pelo
  // painel de chamados, com o board. O token dela (`publico_token`) fica só
  // para o link velho (`/p/<token>`) levar ao painel do mesmo projeto; as
  // colunas ficam onde estão, porque apagar coluna em produção é risco sem
  // prêmio.
  // Endereço do que foi entregue: o portal, o sistema, o site. Diferente de
  // `repositorio` e `drive`, que são de dentro.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN link_portal TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projetos ADD COLUMN publico_token TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projetos ADD COLUMN publicado_em TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projetos ADD COLUMN publicado_por_nome TEXT`); } catch {}
  try {
    await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_projetos_publico
               ON projetos (publico_token) WHERE publico_token IS NOT NULL`);
  } catch { /* índice já existe */ }

  // O painel de chamados do cliente: um link próprio por projeto, separado da
  // página de acompanhamento (ligar um não liga o outro). Todo projeto tem o
  // dele, desde que nasce, e ele não se desliga: o projeto que ainda não tinha
  // ganha o link aqui, uma vez por processo.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN chamados_token TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projetos ADD COLUMN chamados_ativado_em TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projetos ADD COLUMN chamados_ativado_por TEXT`); } catch {}
  try {
    await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_projetos_chamados
               ON projetos (chamados_token) WHERE chamados_token IS NOT NULL`);
  } catch { /* índice já existe */ }
  try { await garantirPaineisDeChamados(db); } catch { /* tenta de novo no próximo processo */ }
  // O que o cliente escreveu no chamado, guardado à parte da tarefa: é o que
  // ele vê no painel, e a tarefa do time pode mudar por dentro sem que isso
  // desça. Da tarefa o painel lê só a etapa, que é o status do chamado.
  await ddl(`
    CREATE TABLE IF NOT EXISTS chamados_cliente (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id  TEXT NOT NULL,
      -- O número que o cliente vê: a contagem dentro do projeto. O id e o da
      -- tarefa são sequências da casa inteira e não saem para fora.
      numero      INTEGER,
      tarefa_id   INTEGER,
      titulo      TEXT NOT NULL,
      descricao   TEXT NOT NULL,
      solicitante TEXT NOT NULL,
      email       TEXT,
      urgencia    TEXT NOT NULL,
      -- Links que o cliente mandou junto, em JSON. Só http e https.
      links       TEXT,
      criado_em   TEXT NOT NULL
    )
  `);
  try { await ddl(`ALTER TABLE chamados_cliente ADD COLUMN numero INTEGER`); } catch {}
  try { await ddl(`ALTER TABLE chamados_cliente ADD COLUMN links TEXT`); } catch {}
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_chamados_cliente_projeto
               ON chamados_cliente (projeto_id, criado_em DESC)`);
  } catch { /* índice já existe */ }
  try {
    await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_chamados_cliente_numero
               ON chamados_cliente (projeto_id, numero)`);
  } catch { /* índice já existe */ }
  // Os anexos do chamado, do lado do cliente. Uma cópia também vai para o
  // primeiro comentário da tarefa; esta é a que o cliente vê para sempre.
  await ddl(`
    CREATE TABLE IF NOT EXISTS chamado_cliente_anexos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      chamado_id INTEGER NOT NULL,
      -- A posição no chamado (1, 2, 3): é por ela que o painel pede o arquivo.
      ordem      INTEGER,
      -- A reabertura em que o arquivo veio. Nulo: veio na abertura.
      evento_id  INTEGER,
      nome       TEXT NOT NULL,
      tipo       TEXT NOT NULL,
      tamanho    INTEGER NOT NULL,
      base64     TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  try { await ddl(`ALTER TABLE chamado_cliente_anexos ADD COLUMN ordem INTEGER`); } catch {}
  try { await ddl(`ALTER TABLE chamado_cliente_anexos ADD COLUMN evento_id INTEGER`); } catch {}
  // As reaberturas do chamado, do lado do cliente: o que ele escreveu, os links
  // e quando. `seq` é a contagem dentro do chamado, que é o que sai para fora.
  await ddl(`
    CREATE TABLE IF NOT EXISTS chamado_cliente_eventos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      chamado_id INTEGER NOT NULL,
      seq        INTEGER NOT NULL,
      tipo       TEXT NOT NULL,
      texto      TEXT,
      links      TEXT,
      autor      TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_chamado_cliente_eventos
               ON chamado_cliente_eventos (chamado_id, seq)`);
  } catch { /* índice já existe */ }
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_chamado_cliente_anexos
               ON chamado_cliente_anexos (chamado_id)`);
  } catch { /* índice já existe */ }
  // As correções que o cliente faz num chamado aberto. A definição mora com o
  // painel, que também a garante: ele pode rodar antes deste esquema.
  for (const sql of DDL_AJUSTES_DO_CHAMADO) {
    try { await ddl(sql); } catch { /* já existe */ }
  }
  // A logo que o cliente ganha pelo portal. A definição mora com a rota que a
  // serve, que também a garante.
  try { await ddl(DDL_LOGOS_DE_CLIENTES); } catch { /* já existe */ }
  // O hub do cliente: quem do cliente entra em cada projeto, os códigos, as
  // sessões dele e a tarefa escondida do quadro dele. A definição mora com o
  // hub, que também a garante.
  for (const sql of DDL_HUB_DO_CLIENTE) {
    try { await ddl(sql); } catch { /* já existe */ }
  }

  // Dono da sessão. A coluna aceita nulo porque nasceu depois da tabela, e as
  // sessões da senha compartilhada (removida em 28/08/2026) não tinham dono;
  // `getAdminSession` recusa toda linha sem ele.
  try { await ddl(`ALTER TABLE admin_sessions ADD COLUMN usuario_id TEXT`); } catch {}
  // Última vez que a sessão foi usada. É o que faz a validade andar para frente
  // e o que responde quem está no painel agora - `expires_at` sozinho passou a
  // significar "entrou no último mês", que é outra pergunta.
  try { await ddl(`ALTER TABLE admin_sessions ADD COLUMN visto_em TEXT`); } catch {}

  // Quem tem acesso ao painel. A linha nasce no primeiro login com o Google e é
  // atualizada a cada entrada; o e-mail (sempre minúsculo) é a identidade, já que
  // é ele que o ID token carrega. `papel` fica gravado desde já, mas nada ainda
  // lê dele: hoje todo mundo do domínio tem o mesmo acesso.
  await ddl(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      nome          TEXT NOT NULL,
      foto_url      TEXT,
      papel         TEXT NOT NULL DEFAULT 'membro',
      ativo         INTEGER NOT NULL DEFAULT 1,
      criado_em     TEXT NOT NULL,
      ultimo_acesso TEXT
    )
  `);
  // O MCP: a marca de quem pode usar e as tabelas do OAuth dele.
  await ensureMcpSchema(ddl);

  await ddl(`
    -- Os dados cadastrais de cada pessoa da casa, preenchidos por ela mesma no
    -- Perfil: documentos, contato, endereco, a empresa (para quem e PJ), o PIX
    -- e o contato de emergencia. Um JSON por pessoa, com as chaves conferidas
    -- na gravacao: campo novo entra sem mexer na estrutura da tabela. So a
    -- propria pessoa le e grava o seu.
    CREATE TABLE IF NOT EXISTS usuarios_cadastro (
      usuario_id    TEXT PRIMARY KEY,
      dados         TEXT NOT NULL DEFAULT '{}',
      atualizado_em TEXT NOT NULL
    )
  `);

  await ddl(`
    -- As tarefas que cada pessoa fixou para ter a mao, na secao Fixadas do
    -- menu lateral. De cada um: fixar nao muda nada para o resto da equipe.
    -- O grupo do WhatsApp de cada projeto: quando um chamado do cliente
    -- daquele projeto e concluido, o numero da casa avisa ali. Sem linha, o
    -- projeto nao avisa ninguem.
    CREATE TABLE IF NOT EXISTS projeto_whatsapp (
      projeto_id    TEXT PRIMARY KEY,
      grupo_id      TEXT NOT NULL,
      grupo_nome    TEXT,
      atualizado_em TEXT NOT NULL
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS tarefas_fixadas (
      usuario_id TEXT NOT NULL,
      tarefa_id  INTEGER NOT NULL,
      criado_em  TEXT NOT NULL,
      PRIMARY KEY (usuario_id, tarefa_id)
    )
  `);

  // Quem abriu cada tarefa: uma linha por pessoa, com a primeira e a última
  // vez e quantas vezes. Reabrir em seguida não conta de novo (ver
  // `registrar_visualizacao_tarefa`), para o número dizer visitas, e não cliques.
  await ddl(`
    CREATE TABLE IF NOT EXISTS tarefa_visualizacoes (
      tarefa_id   INTEGER NOT NULL,
      usuario_id  TEXT NOT NULL,
      primeira_em TEXT NOT NULL,
      ultima_em   TEXT NOT NULL,
      vezes       INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (tarefa_id, usuario_id)
    )
  `);


  // ── Banco de talentos ───────────────────────────────────────────────────────
  // Quem trabalha na casa mora em `usuarios`; aqui ficam duas coisas que aquela
  // tabela nao tem: quem ainda nao trabalha, e a avaliacao de qualquer um dos
  // dois.
  await ddl(`
    CREATE TABLE IF NOT EXISTS talentos_externos (
      id            TEXT PRIMARY KEY,
      nome          TEXT NOT NULL,
      email         TEXT,
      telefone      TEXT,
      foto_url      TEXT,
      /** O que a pessoa quer fazer aqui. */
      interesse     TEXT,
      /** De onde ela veio: indicacao, LinkedIn, site, evento. */
      origem        TEXT,
      /** 'novo' | 'conversando' | 'contratado' | 'descartado'. */
      situacao      TEXT NOT NULL DEFAULT 'novo',
      observacoes   TEXT,
      criado_em     TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT
    )
  `);

  // A ficha do candidato. Estas colunas nasceram da importacao das candidaturas
  // do sistema antigo: o formulario de la perguntava tudo isto, e jogar fora o
  // que ja foi respondido seria pedir de novo. Todas opcionais - interessado
  // cadastrado a mao no portal continua sendo so nome, e-mail e interesse.
  const colunasDoCandidato = [
    // Quem e
    'nascimento TEXT', 'sexo TEXT', 'cidade TEXT', 'estado TEXT', 'uf TEXT',
    'linkedin TEXT', 'github TEXT',
    // A que se candidatou, e como quer trabalhar
    'vaga TEXT', 'modelo_trabalho TEXT', 'contratacao TEXT',
    // Perfil profissional
    'resumo TEXT', 'senioridade TEXT', 'tempo_experiencia TEXT',
    'nivel_ingles TEXT', 'outro_idioma TEXT',
    // Situacao fiscal
    'possui_cnpj INTEGER', 'regime_fiscal TEXT',
    // A prova de trabalho que a pessoa contou
    'case_sucesso TEXT',
    // Quem apresentou a pessoa a casa
    'indicado_por TEXT', 'indicado_por_email TEXT',
    // De onde a linha veio, para nao importar duas vezes e para nao perder o
    // que o sistema antigo ja sabia
    'id_origem TEXT', 'status_origem TEXT', 'candidatura_em TEXT',
    'atualizado_origem_em TEXT',
  ];
  for (const coluna of colunasDoCandidato) {
    try { await ddl(`ALTER TABLE talentos_externos ADD COLUMN ${coluna}`); } catch {}
  }

  // ── A vitrine de profissionais ──────────────────────────────────────────
  //
  // O que a casa mostra a um cliente depois de selecionar gente para uma vaga:
  // uma pagina fora do portal, aberta por um endereco que ninguem adivinha, com
  // os escolhidos sem nome e sem contato.
  //
  // O perfil que aparece la e uma COPIA, e nao uma consulta ao cadastro. Duas
  // razoes: o que foi revisado e o que sai (mexer na ficha depois nao muda o que
  // o cliente ja viu), e a copia so tem campo que pode ser mostrado - o nome, o
  // e-mail e o telefone nao chegam nem a existir do lado publico.
  await ddl(`
    CREATE TABLE IF NOT EXISTS vitrines (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      token           TEXT NOT NULL UNIQUE,
      titulo          TEXT NOT NULL,
      empresa         TEXT,
      recado          TEXT,
      /** Ate quando o endereco abre. Nulo: sem prazo. */
      expira_em       TEXT,
      /** Fechada a mao antes do prazo. */
      revogada_em     TEXT,
      criado_em       TEXT NOT NULL,
      atualizado_em   TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT NOT NULL
    )
  `);
  await ddl(`
    CREATE TABLE IF NOT EXISTS vitrine_perfis (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      vitrine_id    INTEGER NOT NULL,
      /** De quem e o perfil. So o portal enxerga: e por aqui que quem recebeu o
       *  interesse acha a pessoa de verdade. */
      pessoa_tipo   TEXT NOT NULL,
      pessoa_id     TEXT NOT NULL,
      /** Como a pessoa aparece: "Profissional A". */
      apelido       TEXT NOT NULL,
      resumo        TEXT NOT NULL DEFAULT '',
      senioridade   TEXT,
      tempo_experiencia TEXT,
      modelo_trabalho   TEXT,
      contratacao   TEXT,
      ingles        TEXT,
      /** As competencias avaliadas, ja com nota: [{"nome":"Dados","nota":4}]. */
      competencias  TEXT NOT NULL DEFAULT '[]',
      /** As habilidades declaradas: ["React 4", "SQL 5"]. */
      habilidades   TEXT NOT NULL DEFAULT '[]',
      ordem         INTEGER NOT NULL DEFAULT 0
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_vitrine_perfis ON vitrine_perfis (vitrine_id, ordem, id)`);
  // Quem entra: os escolhidos de uma vaga ('selecao') ou o banco inteiro
  // ('todos'). A diferenca e so quem e copiado na abertura - o que o cliente ve
  // continua sendo a copia revisada, nos dois casos.
  try { await ddl(`ALTER TABLE vitrines ADD COLUMN modo TEXT NOT NULL DEFAULT 'selecao'`); } catch { /* ja existe */ }
  await ddl(`
    CREATE TABLE IF NOT EXISTS vitrine_interesses (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      vitrine_id  INTEGER NOT NULL,
      perfil_id   INTEGER NOT NULL,
      mensagem    TEXT,
      criado_em   TEXT NOT NULL,
      /** Quem do lado de la disse o nome, quando disse. Campo livre: a pagina
       *  nao tem login, e obrigar cadastro para dizer "gostei" afasta. */
      quem        TEXT
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_vitrine_interesses ON vitrine_interesses (vitrine_id, criado_em DESC)`);
  await ddl(`
    CREATE TABLE IF NOT EXISTS vitrine_acessos (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      vitrine_id  INTEGER NOT NULL,
      criado_em   TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_vitrine_acessos ON vitrine_acessos (vitrine_id, criado_em DESC)`);

  // As competencias avaliadas. Lista, e nao colunas: renomear ou acrescentar uma
  // competencia nao pode pedir migracao de tabela.
  await ddl(`
    CREATE TABLE IF NOT EXISTS talento_competencias (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      nome  TEXT NOT NULL UNIQUE,
      ordem INTEGER NOT NULL DEFAULT 0,
      ativa INTEGER NOT NULL DEFAULT 1
    )
  `);

  // A nota de uma pessoa numa competencia. `tipo` diz de qual cadastro ela vem -
  // 'interno' aponta para `usuarios`, 'externo' para `talentos_externos` -, e o
  // par com `pessoa_id` e unico por competencia: a nota e uma so, e cada
  // gravacao carimba quem a deu e quando.
  await ddl(`
    CREATE TABLE IF NOT EXISTS talento_notas (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo           TEXT NOT NULL,
      pessoa_id      TEXT NOT NULL,
      competencia_id INTEGER NOT NULL,
      nota           INTEGER NOT NULL,
      atualizado_em  TEXT NOT NULL,
      atualizado_por_id   TEXT,
      atualizado_por_nome TEXT,
      UNIQUE (tipo, pessoa_id, competencia_id)
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_talento_notas_pessoa ON talento_notas (tipo, pessoa_id)`);

  // O que se soube da pessoa conversando com ela: o retorno da entrevista.
  //
  // Separado das notas de competencia de proposito. A nota e um numero que
  // muda - ela e o estado atual do que a casa sabe -, e isto aqui e um fato
  // datado: "conversei em 12/09 e foi assim". Regravar por cima apagaria a
  // conversa de antes, que e justamente o que se quer reler antes da proxima.
  await ddl(`
    CREATE TABLE IF NOT EXISTS talento_feedbacks (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo        TEXT NOT NULL,
      pessoa_id   TEXT NOT NULL,
      texto       TEXT NOT NULL,
      autor_id    TEXT,
      autor_nome  TEXT NOT NULL,
      criado_em   TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_talento_feedbacks_pessoa
             ON talento_feedbacks (tipo, pessoa_id, criado_em)`);

  // As habilidades que a propria pessoa declarou, com quanto tempo de uso e que
  // nivel se da. Tabela, e nao coluna JSON: assim uma habilidade e uma linha
  // procuravel, e nao um texto que so a tela sabe abrir. Mesma convencao de
  // `tipo` das notas, para o dia em que alguem da casa declarar as suas.
  await ddl(`
    CREATE TABLE IF NOT EXISTS talento_habilidades (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo      TEXT NOT NULL,
      pessoa_id TEXT NOT NULL,
      nome      TEXT NOT NULL,
      /** Como veio escrito: "3 anos", "6 meses". */
      tempo     TEXT,
      /** De 1 a 5, como a pessoa se avaliou. */
      nivel     INTEGER,
      UNIQUE (tipo, pessoa_id, nome)
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_talento_hab_pessoa ON talento_habilidades (tipo, pessoa_id)`);

  // O historico das analises de vaga. Cada consulta fica gravada inteira: o que
  // foi perguntado, o que a IA entendeu e a ordem que ela deu. Nao e cache - a
  // base muda, e a mesma vaga daqui a um mes da outra resposta -, e sim
  // registro: uma leitura que custou dinheiro e dois minutos merece poder ser
  // reaberta, e uma decisao de alocacao merece poder ser conferida depois.
  //
  // O relatorio vai como veio, em JSON, e nao em colunas: ele e o retrato de uma
  // leitura, e retrato nao se edita. As colunas soltas ao lado existem so para a
  // lista nao precisar abrir trinta JSONs para se desenhar.
  await ddl(`
    CREATE TABLE IF NOT EXISTS analises_vaga (
      id             TEXT PRIMARY KEY,
      criado_em      TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT,
      /** O que foi digitado. E a entrada, e e o que permite refazer. */
      texto          TEXT,
      /** O relatorio inteiro, como a tela o recebeu. */
      relatorio      TEXT NOT NULL,
      titulo         TEXT,
      modelo         TEXT,
      pessoas        INTEGER,
      /** A resposta bateu no teto de tamanho e foi remendada. */
      cortado        INTEGER NOT NULL DEFAULT 0,
      topo_nome      TEXT,
      topo_nota      INTEGER,
      /** De qual analise esta foi refeita, quando foi. */
      refeita_de     TEXT
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_analises_vaga_data ON analises_vaga (criado_em DESC)`);

  // Os anexos ficam a parte porque sao pesados e quase nunca sao lidos: a lista
  // e a leitura do relatorio nao os tocam, e eles so voltam quando alguem manda
  // refazer a analise.
  await ddl(`
    CREATE TABLE IF NOT EXISTS analise_vaga_anexos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      analise_id TEXT NOT NULL,
      nome       TEXT,
      tipo       TEXT,
      tamanho    INTEGER,
      base64     TEXT
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_analise_anexos ON analise_vaga_anexos (analise_id)`);

  // A avaliacao nasceu numa escala de 0 a 100 e passou a ser de 1 a 10 - dez
  // degraus e o que alguem consegue distinguir ao dar nota, e "56" fingia uma
  // precisao que ninguem tem. As notas ja dadas descem de escala aqui, uma vez:
  // depois disto nenhuma passa de 10 nem e zero, entao rodar de novo nao mexe em
  // nada. O piso e 1 porque zero, na escala nova, nao existe.
  await db.execute(
    `UPDATE talento_notas
        SET nota = MAX(1, CAST(ROUND(nota / 10.0) AS INTEGER))
      WHERE nota > 10 OR nota < 1`,
  );

  // Semeia as competencias na primeira partida. Sao um ponto de partida para a
  // casa renomear, nao uma escala fechada.
  const temComp = await db.execute('SELECT COUNT(*) c FROM talento_competencias');
  if (Number(temComp.rows[0].c) === 0) {
    const padrao = ['Comunicação', 'Colaboração', 'Autonomia', 'Resolução de problemas',
      'Aprendizado', 'Domínio técnico', 'Organização', 'Iniciativa'];
    for (let i = 0; i < padrao.length; i++) {
      await db.execute({
        sql: 'INSERT INTO talento_competencias (nome, ordem) VALUES (?, ?)',
        args: [padrao[i], i],
      });
    }
  }

  // Convite para criar a própria senha. O que vai no e-mail é um link de uso
  // único, e não a senha: senha no corpo da mensagem fica na caixa de quem
  // recebe e no painel de quem envia, e continua valendo depois de vazar. Um
  // link morre no primeiro uso, e o que ele deixa para trás não abre nada.
  //
  // A tabela guarda o *hash* do token, como as senhas: quem ler a tabela não
  // consegue montar o link de volta.
  await ddl(`
    CREATE TABLE IF NOT EXISTS senha_tokens (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id  TEXT NOT NULL,
      token_hash  TEXT NOT NULL UNIQUE,
      criado_em   TEXT NOT NULL,
      expira_em   TEXT NOT NULL,
      usado_em    TEXT,
      /** Quem mandou o convite - a auditoria de quem abriu a porta. */
      criado_por  TEXT
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_senha_tokens_usuario ON senha_tokens (usuario_id)`);

  // Cada e-mail que sai fica registrado: para quem foi, sobre o quê, e se o
  // Resend aceitou. É o começo da régua de comunicação - régua que não sabe o
  // que já mandou reenvia a mesma coisa - e é também o que faz "o e-mail não
  // chegou" ter resposta, em vez de virar investigação.
  await ddl(`
    CREATE TABLE IF NOT EXISTS emails_enviados (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      destino     TEXT NOT NULL,
      assunto     TEXT NOT NULL,
      /** O que gerou o e-mail: 'mencao', 'etapa_tarefa', 'etapa_oportunidade', 'teste'. */
      tipo        TEXT NOT NULL DEFAULT 'aviso',
      /** 'enviado' | 'falhou' | 'sem_integracao'. */
      situacao    TEXT NOT NULL,
      /** O id que o Resend devolve, para cruzar com o painel deles. */
      resend_id   TEXT,
      erro        TEXT,
      criado_em   TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_emails_enviados_data ON emails_enviados (criado_em DESC)`);
  // A fila dos avisos de etapa, que saem juntos num resumo - ver `_resumo-email.ts`.
  for (const sql of DDL_FILA_DE_EMAILS) await ddl(sql);

  // Os relatos do cartão do menu.
  //
  // Existe porque o e-mail sozinho não é registro: ele some numa caixa de
  // entrada, e some de vez quando o Resend recusa - e aí o que a pessoa
  // escreveu não está em lugar nenhum. Gravar antes de avisar inverte isso: o
  // aviso pode falhar, o relato fica.
  //
  // O print mora aqui em base64, como os outros anexos do sistema. Ele é
  // opcional e é o que pesa na linha, então toda leitura de lista o deixa de
  // fora - quem quiser ver busca um por vez.
  await ddl(`
    CREATE TABLE IF NOT EXISTS reportes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      texto        TEXT NOT NULL,
      /** 'Urgente' | 'Alta' | 'Média' | 'Baixa' - a escala de prioridade da casa. */
      urgencia     TEXT NOT NULL,
      /** Em que tela a pessoa estava. */
      pagina       TEXT,
      autor_id     TEXT,
      autor_nome   TEXT NOT NULL,
      autor_email  TEXT,
      print_nome   TEXT,
      print_tipo   TEXT,
      print_base64 TEXT,
      /** 'aberto' | 'em_analise' | 'resolvido' | 'descartado'. Quem muda é o
       *  dono do painel; todo mundo vê. */
      status       TEXT NOT NULL DEFAULT 'aberto',
      criado_em    TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_reportes_data ON reportes (criado_em DESC)`);
  // O tipo do chamado: 'bug' ou 'melhoria'. Nasce nulo, e nulo quer dizer "sem
  // classificacao" - o que a fila mostra para o que foi gravado antes disto
  // existir. Sem `DEFAULT`, de proposito: um padrao carimbaria de melhoria os
  // chamados antigos, inclusive os que eram defeito.
  try { await ddl(`ALTER TABLE reportes ADD COLUMN tipo TEXT`); } catch {}
  // Quando o chamado foi reaberto pela ultima vez. Nulo quer dizer que nunca
  // foi, que e o caso da esmagadora maioria.
  //
  // E carimbo de data, e nao um quinto status: reaberto volta para `aberto`,
  // porque e la que ele esta de novo. Um estado proprio dividiria a fila em
  // duas gavetas que pedem o mesmo trabalho, e todo filtro por "o que falta"
  // teria de lembrar de somar as duas.
  try { await ddl(`ALTER TABLE reportes ADD COLUMN reaberto_em TEXT`); } catch {}

  // Os anexos do chamado. Tabela, e nao as colunas `print_*`: um chamado tem um
  // print, mas tambem tem "o print da tela, o print do console e o PDF que o
  // cliente mandou". Coluna unica obrigava a escolher qual dos tres contar.
  //
  // As colunas antigas ficam onde estao e continuam sendo lidas: chamado gravado
  // antes disto tem o print la, e reescrever historico para caber num formato
  // novo e pior do que ler os dois.
  await ddl(`
    CREATE TABLE IF NOT EXISTS reporte_anexos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      reporte_id INTEGER NOT NULL,
      nome       TEXT NOT NULL,
      tipo       TEXT NOT NULL,
      tamanho    INTEGER NOT NULL,
      base64     TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_reporte_anexos ON reporte_anexos (reporte_id)`);

  // As notas do chamado: o que quem cuidou escreveu ao mudar o andamento.
  //
  // Tabela, e não uma coluna `comentario` no próprio relato: um chamado passa
  // por mais de uma mão e mais de um andamento, e coluna única faria a nota
  // seguinte apagar a anterior - some justamente o histórico que a fila existe
  // para guardar. O andamento vai gravado junto porque a nota só se entende ao
  // lado dele: "já existe na versão nova" ao lado de Descartado é uma frase;
  // sozinha, é outra.
  await ddl(`
    CREATE TABLE IF NOT EXISTS reporte_notas (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      reporte_id INTEGER NOT NULL,
      texto      TEXT NOT NULL,
      /** O andamento que a nota acompanhou. */
      status     TEXT,
      autor_id   TEXT,
      autor_nome TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_reporte_notas_relato ON reporte_notas (reporte_id, criado_em)`);

  await ensurePermissoesSchema(ddl);

  // Trilha de auditoria: uma linha por ação que grava algo, com quem fez. É o
  // registro que cobre o que não tem coluna de autoria própria (configurações,
  // notificações, anexos), então nenhuma alteração fica anônima.
  await ddl(`
    CREATE TABLE IF NOT EXISTS auditoria (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id    TEXT,
      usuario_nome  TEXT NOT NULL,
      usuario_email TEXT,
      acao          TEXT NOT NULL,
      alvo          TEXT,
      criado_em     TEXT NOT NULL
    )
  `);
  try { await ddl(`CREATE INDEX IF NOT EXISTS idx_auditoria_criado ON auditoria (criado_em DESC)`); } catch {}
  // De onde saiu a ação: a tela, a IA ou um programa com a sessão da pessoa.
  // Nulo é o que foi gravado antes de a origem existir.
  try { await ddl(`ALTER TABLE auditoria ADD COLUMN origem TEXT`); } catch {}

  await ddl(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      ip           TEXT NOT NULL,
      attempted_at TEXT NOT NULL
    )
  `);

  try { await ddl(`ALTER TABLE oportunidades ADD COLUMN deleted_at TEXT`); } catch {}
  // Datas de execução, gravadas só pelo sistema e não pelo formulário:
  // `data_execucao` registra quando a operação foi de fato executada.
  try { await ddl(`ALTER TABLE oportunidades ADD COLUMN previsao_execucao TEXT`); } catch {}
  try { await ddl(`ALTER TABLE oportunidades ADD COLUMN data_execucao TEXT`); } catch {}



  // Migration: add is_conversion flag
  try {
    await ddl(`ALTER TABLE status_configs ADD COLUMN is_conversion INTEGER NOT NULL DEFAULT 0`);
  } catch (_) { /* already exists */ }

  // Migration: add is_excluded flag
  try {
    await ddl(`ALTER TABLE status_configs ADD COLUMN is_excluded INTEGER NOT NULL DEFAULT 0`);
  } catch (_) { /* already exists */ }

  // Migration: add requires_pendencia flag (etapa exige pendências ao receber um card)
  try {
    await ddl(`ALTER TABLE status_configs ADD COLUMN requires_pendencia INTEGER NOT NULL DEFAULT 0`);
  } catch (_) { /* already exists */ }

  // Migration: add is_entrada flag (etapa que recebe as oportunidades do formulário)
  try {
    await ddl(`ALTER TABLE status_configs ADD COLUMN is_entrada INTEGER NOT NULL DEFAULT 0`);
  } catch (_) { /* already exists */ }

  // Convidado: quem entra sem ser do domínio da casa. A linha nasce no painel de
  // Usuários, antes da primeira entrada, e é ela que autoriza o login com Google
  // de um e-mail de fora. Sem a marca, e-mail de fora continua sem acesso.
  try {
    await ddl(`ALTER TABLE usuarios ADD COLUMN convidado INTEGER NOT NULL DEFAULT 0`);
    // A senha de quem entra sem Google. Só o convidado tem: quem é da casa
    // entra pelo Workspace, e uma segunda porta para ele seria uma porta a
    // mais para defender. Guarda o hash, nunca a senha.
    await ddl(`ALTER TABLE usuarios ADD COLUMN senha_hash TEXT`);
  } catch (_) { /* already exists */ }

  // Migration: add always_collapsed flag (etapa pontual - fica recolhida no kanban
  // mesmo tendo cards; a etapa vazia já recolhe por padrão)
  try {
    await ddl(`ALTER TABLE status_configs ADD COLUMN always_collapsed INTEGER NOT NULL DEFAULT 0`);
  } catch (_) { /* already exists */ }

  // Pendências (checklist) de uma oportunidade - ex.: "Aprovado com Pendência"
  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidade_pendencias (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      descricao      TEXT NOT NULL,
      categoria      TEXT,
      resolvida      INTEGER NOT NULL DEFAULT 0,
      status_id      INTEGER,
      criado_em      TEXT NOT NULL,
      resolvido_em   TEXT
    )
  `);

  // Relatório DEPS (cedente/sacado) persistido por oportunidade - gerado no módulo
  // de Análise de Crédito e acessível no balão da parte no card da oportunidade.
  await ddl(`
    CREATE TABLE IF NOT EXISTS oportunidade_deps (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      alvo           TEXT NOT NULL,
      nome           TEXT,
      documento      TEXT,
      norm_json      TEXT NOT NULL,
      criado_em      TEXT NOT NULL
    )
  `);
  // Payload BRUTO da consulta DEPS (~50-150 KB de JSON). O norm_json guarda só ~15
  // campos; o bruto é o que permite renderizar o relatório completo (todos os blocos)
  // e alimentar o parecer da IA sem uma nova consulta paga.
  try { await ddl(`ALTER TABLE oportunidade_deps ADD COLUMN raw_json TEXT`); } catch {}

  // A origem de liquidez da oportunidade. A coluna vinha na lista de migrações
  // do cadastro antigo, e saiu junto com ela - mas ela é do funil, não do
  // legado: sem esta linha, base nova nasceria sem a coluna e a correção abaixo
  // quebraria na primeira partida.
  try { await ddl(`ALTER TABLE oportunidades ADD COLUMN liquidez TEXT`); } catch {}
  // Data migration: corrige "FIDIC" → "FIDC" na origem de liquidez (idempotente) - DUX-327
  await db.execute(`UPDATE oportunidades SET liquidez = 'FIDC' WHERE liquidez = 'FIDIC'`);

  // Seed default statuses on first run
  const cnt = await db.execute('SELECT COUNT(*) as c FROM status_configs');
  if (Number(cnt.rows[0].c) === 0) {
    await db.execute(`INSERT INTO status_configs (nome, cor, ordem) VALUES ('Em análise', '#FFB400', 1)`);
    await db.execute(`INSERT INTO status_configs (nome, cor, ordem) VALUES ('Documentação', '#0066CC', 2)`);
    await db.execute(`INSERT INTO status_configs (nome, cor, ordem) VALUES ('Aprovado', '#1E8A3E', 3)`);
    await db.execute(`INSERT INTO status_configs (nome, cor, ordem) VALUES ('Cancelado', '#D93025', 4)`);
  }

  // Cofre de credenciais de integração (chaves de API criptografadas em repouso).
  await ddl(`
    CREATE TABLE IF NOT EXISTS integration_credentials (
      chave      TEXT PRIMARY KEY,
      valor      TEXT NOT NULL,
      meta       TEXT,
      updated_at TEXT NOT NULL
    )
  `);

  // Os leads do LinkedIn que já viraram oportunidade, e a última varredura.
  for (const sql of DDL_LINKEDIN) await ddl(sql);

  // ── Cofre de senhas da casa ───────────────────────────────────────────────
  //
  //  Guardar é livre: quem tem permissão cadastra uma senha e pronto. Ver é que
  //  custa - e custa de propósito, porque aqui dentro moram senha de servidor e
  //  de GitHub, e uma sessão esquecida aberta numa máquina não pode ser a única
  //  coisa entre quem senta ali e as senhas todas.
  //
  //  Para ver, a pessoa pede um código, ele vai para o e-mail da própria sessão
  //  e vale três minutos. Conferido o código, o cofre fica aberto por um tempo
  //  curto e depois tranca de novo. É uma segunda prova de identidade, no canal
  //  que a casa já controla: quem roubou a sessão do navegador não tem a caixa
  //  de entrada.
  //
  //  Em repouso o conteúdo é cifrado pelo servidor, com AES-256-GCM e a
  //  `APP_ENCRYPTION_KEY` - o mesmo cofre de integrações logo acima, e as mesmas
  //  funções. O banco sozinho não devolve senha nenhuma.
  //
  //  Um cofre só para a casa, e não um por pessoa: a senha do servidor é a mesma
  //  para quem precisa dela, e um cofre por pessoa viraria cópias da mesma senha
  //  envelhecendo em ritmos diferentes.
  await ddl(`
    CREATE TABLE IF NOT EXISTS cofre_segredos (
      id                  TEXT PRIMARY KEY,
      -- Em claro, os dois: são o que a lista mostra e o que a busca alcança com
      -- o cofre ainda trancado. Quem os escreve sabe que ficam legíveis - por
      -- isso o título é "GitHub da conta assinaturas", e nunca a senha em si.
      titulo              TEXT NOT NULL,
      categoria           TEXT,
      -- O resto (usuário, senha, endereço, notas) num pacote cifrado só.
      segredo             TEXT NOT NULL,
      criado_em           TEXT NOT NULL,
      criado_por_id       TEXT,
      criado_por_nome     TEXT,
      atualizado_em       TEXT,
      atualizado_por_id   TEXT,
      atualizado_por_nome TEXT
    )
  `);
  // Os acessos de um projeto: o login do portal entregue, do ERP do cliente, do
  // painel que a equipe usa para tocar aquele trabalho.
  //
  // Nao e o Cofre. La moram as senhas da casa, uma por vez, atras de um codigo
  // por e-mail, porque uma sessao esquecida aberta nao pode ser a unica coisa
  // entre quem senta na maquina e as senhas todas. Aqui e o acesso daquele
  // projeto, ao lado do resto da ficha dele, para quem ja enxerga o projeto -
  // pedir um codigo de e-mail para ler o login de homologacao que o time usa
  // dez vezes por dia seria trocar o trabalho pela cerimonia.
  //
  // Duas coisas continuam valendo, e sao as que importam:
  //   1. A senha em repouso e cifrada (AES-256-GCM, a mesma chave do Cofre). O
  //      banco sozinho nao devolve senha nenhuma.
  //   2. Ela nunca sai na listagem. Desce por acao propria, uma de cada vez,
  //      quando alguem clica para ver ou para copiar.
  //
  // A pagina do cliente nao le esta tabela, e nao deve passar a ler.
  await ddl(`
    CREATE TABLE IF NOT EXISTS projeto_acessos (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id          TEXT NOT NULL,
      -- Em claro: e o que a ficha mostra. "Portal de homologacao", nunca a
      -- senha em si.
      rotulo              TEXT NOT NULL,
      usuario             TEXT,
      url                 TEXT,
      -- So a senha, cifrada.
      segredo             TEXT,
      ordem               INTEGER NOT NULL DEFAULT 0,
      criado_em           TEXT NOT NULL,
      criado_por_nome     TEXT,
      atualizado_em       TEXT,
      atualizado_por_nome TEXT
    )
  `);

  // As ferramentas de fora que o hub lista ao lado das da casa: um nome, uma
  // frase do que ela faz, o link e a coluna (área) em que ela mora. As da casa
  // continuam no código, porque cada uma é uma página do portal; estas são só
  // um atalho para outro endereço, e por isso cabem numa tabela.
  await ddl(`
    CREATE TABLE IF NOT EXISTS ferramenta_links (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      area            TEXT NOT NULL,
      nome            TEXT NOT NULL,
      descricao       TEXT,
      url             TEXT NOT NULL,
      ordem           INTEGER NOT NULL DEFAULT 0,
      criado_em       TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT,
      atualizado_em   TEXT
    )
  `);

  await ddl(`
    CREATE TABLE IF NOT EXISTS cofre_tokens (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id   TEXT NOT NULL,
      -- Só o hash. A tabela não remonta o código, do mesmo jeito que a coluna de
      -- senha não remonta a senha.
      hash         TEXT NOT NULL,
      criado_em    TEXT NOT NULL,
      expira_em    TEXT NOT NULL,
      -- Quantas vezes já erraram este código. Seis dígitos em três minutos são
      -- adivinháveis por força bruta; um teto de tentativas não são.
      tentativas   INTEGER NOT NULL DEFAULT 0,
      usado_em     TEXT,
      -- Até quando o cofre fica aberto depois do código conferido. É esta
      -- coluna, e não a sessão do portal, que responde "pode ver?".
      liberado_ate TEXT
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_cofre_token_dono
               ON cofre_tokens (usuario_id, criado_em)`);
  } catch { /* índice já existe */ }

  // Quem vê cada segredo. Nulo ou 'todos' é o cofre inteiro, como sempre foi;
  // 'so_eu' é só quem o criou (`criado_por_id`). Não há exceção para admin: um
  // segredo pessoal que o admin enxergasse seria pessoal só no nome.
  try { await ddl(`ALTER TABLE cofre_segredos ADD COLUMN visibilidade TEXT`); } catch {}

  // Quem mexeu no cofre, e quando: abriu com o código, viu um segredo, copiou
  // uma senha, gravou, excluiu. Tabela própria, e não só a auditoria geral,
  // porque aqui o título vai junto, copiado na hora - segredo excluído continua
  // legível no registro, e a auditoria geral só guarda o id.
  await ddl(`
    CREATE TABLE IF NOT EXISTS cofre_acessos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      -- 'abriu', 'viu', 'copiou', 'criou', 'editou', 'excluiu'.
      acao           TEXT NOT NULL,
      segredo_id     TEXT,
      segredo_titulo TEXT,
      -- O segredo era pessoal na hora, e de quem: quem audita não lê o título
      -- de um segredo pessoal alheio.
      pessoal        INTEGER NOT NULL DEFAULT 0,
      dono_id        TEXT,
      -- O que mudou numa edição, em poucas palavras ("passou a ser só de quem
      -- criou").
      detalhe        TEXT,
      usuario_id     TEXT,
      usuario_nome   TEXT NOT NULL,
      usuario_email  TEXT,
      criado_em      TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_cofre_acessos_quando ON cofre_acessos (criado_em DESC)`);
  } catch { /* índice já existe */ }
  // O que a auditoria geral já tinha do cofre entra uma vez, na primeira vez
  // que a tabela nasce vazia: o registro começa com a história, e não no dia
  // em que ele foi criado. O título vem do segredo, se ele ainda existe.
  try {
    const vazia = await db.execute('SELECT 1 FROM cofre_acessos LIMIT 1');
    if (!vazia.rows.length) {
      await db.execute(`
        INSERT INTO cofre_acessos
          (acao, segredo_id, segredo_titulo, pessoal, dono_id, usuario_id, usuario_nome, usuario_email, criado_em)
        SELECT CASE a.acao
                 WHEN 'cofre_abrir' THEN 'abriu'
                 WHEN 'cofre_revelar' THEN 'viu'
                 WHEN 'salvar_segredo' THEN 'editou'
                 ELSE 'excluiu' END,
               CASE WHEN a.acao = 'cofre_abrir' THEN NULL ELSE a.alvo END,
               s.titulo, 0, s.criado_por_id,
               a.usuario_id, a.usuario_nome, a.usuario_email, a.criado_em
        FROM auditoria a
        LEFT JOIN cofre_segredos s ON s.id = a.alvo
        WHERE a.acao IN ('cofre_abrir', 'cofre_revelar', 'salvar_segredo', 'excluir_segredo')
        ORDER BY a.criado_em`);
    }
  } catch (err) {
    console.error('[cofre] importação do histórico:', (err as Error).message);
  }

  // Autoria nas entidades editáveis. Roda depois de todos os CREATE TABLE porque
  // é ALTER: cada uma guarda o id do usuário e uma cópia do nome. O id é a
  // referência; o nome é o que a tela mostra e continua legível mesmo que a
  // pessoa saia da empresa e o cadastro dela seja desativado. Linha gravada antes
  // do login individual fica com os dois nulos e aparece como "Sistema" na UI.
  const colunasAutoria: Array<[string, string[]]> = [
    ['oportunidade_eventos',    ['autor_id TEXT', 'autor_nome TEXT']],
    ['oportunidades',           ['criado_por_id TEXT', 'criado_por_nome TEXT', 'atualizado_por_id TEXT', 'atualizado_por_nome TEXT', 'atualizado_em TEXT']],
    ['oportunidade_pendencias', ['criado_por_id TEXT', 'criado_por_nome TEXT', 'resolvido_por_id TEXT', 'resolvido_por_nome TEXT']],
  ];
  for (const [tabela, colunas] of colunasAutoria) {
    for (const coluna of colunas) {
      try { await ddl(`ALTER TABLE ${tabela} ADD COLUMN ${coluna}`); } catch {}
    }
  }

  // Projetos da casa. `responsavel_id` aponta para `usuarios`, e não guarda o
  // nome: assim renomear alguém se propaga, e desativar não deixa órfão visível.
  await ddl(`
    CREATE TABLE IF NOT EXISTS projetos (
      id                  TEXT PRIMARY KEY,
      codigo              TEXT UNIQUE,
      nome                TEXT NOT NULL,
      cliente_id          TEXT,
      tipo                TEXT,
      repositorio         TEXT,
      drive               TEXT,
      descricao           TEXT,
      objetivo            TEXT,
      status              TEXT NOT NULL DEFAULT 'Em andamento',
      prioridade          TEXT NOT NULL DEFAULT 'Média',
      data_inicio         TEXT,
      previsao_entrega    TEXT,
      progresso           INTEGER NOT NULL DEFAULT 0,
      observacoes         TEXT,
      ativo               INTEGER NOT NULL DEFAULT 1,
      criado_em           TEXT NOT NULL,
      criado_por_id       TEXT,
      criado_por_nome     TEXT,
      atualizado_em       TEXT,
      atualizado_por_id   TEXT,
      atualizado_por_nome TEXT
    )
  `);

  // Colunas acrescentadas depois do primeiro desenho da tabela. O `ddl` só vai
  // ao banco quando muda algo, então repetir aqui não custa ida nenhuma.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN tipo TEXT`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE projetos ADD COLUMN repositorio TEXT`); } catch { /* já existe */ }
  // A lista de repositorios, em JSON. A coluna `repositorio` acima fica onde
  // esta e continua sendo escrita com o primeiro da lista: ela e o que uma
  // versao anterior do portal leria se este deploy voltasse atras, e nesse caso
  // e melhor ver um repositorio do que ver nenhum.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN repositorios TEXT`); } catch {}
  // As pastas do Drive, pelo mesmo desenho dos repositorios: JSON aqui, e a
  // coluna `drive` de cima virando reserva com a primeira da lista.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN drives TEXT`); } catch {}
  // A posicao do projeto na reuniao de planning, escolhida arrastando as
  // divisorias. Uma so para a casa inteira, e nao por pessoa: e a sequencia em
  // que a sala percorre os projetos, e todo mundo na sala precisa ver a mesma.
  // Nula e "ainda nao ordenado", que entra depois dos ordenados, por prioridade.
  try { await ddl(`ALTER TABLE projetos ADD COLUMN planning_ordem INTEGER`); } catch {}

  // Clientes atendidos. Registro próprio, e não `cedentes`: aquele é cadastro de
  // crédito, com CNPJ e limite; aqui basta quem é o cliente do projeto.
  await ddl(`
    CREATE TABLE IF NOT EXISTS clientes (
      id        TEXT PRIMARY KEY,
      nome      TEXT NOT NULL UNIQUE,
      ativo     INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    )
  `);

  // Equipe do projeto. Tabela de ligação com papel, e não colunas fixas de
  // gestor e devs: quem está no time e em que função é a mesma pergunta, e
  // separá-la em dois lugares obrigaria a mexer no schema a cada papel novo.
  // A chave é (projeto, usuário): a mesma pessoa não acumula dois papéis no
  // mesmo projeto.
  await ddl(`
    CREATE TABLE IF NOT EXISTS projeto_equipe (
      projeto_id TEXT NOT NULL,
      usuario_id TEXT NOT NULL,
      papel      TEXT NOT NULL DEFAULT 'Dev',
      PRIMARY KEY (projeto_id, usuario_id)
    )
  `);

  // Anexos do projeto. `etiqueta` classifica (proposta, contrato, slide...);
  // o arquivo vai em base64, igual aos anexos de cedente.
  await ddl(`
    CREATE TABLE IF NOT EXISTS projeto_arquivos (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id      TEXT NOT NULL,
      etiqueta        TEXT NOT NULL DEFAULT 'Documento',
      nome            TEXT NOT NULL,
      tipo            TEXT NOT NULL,
      tamanho         INTEGER NOT NULL,
      base64          TEXT NOT NULL,
      comentario      TEXT,
      etapa           TEXT NOT NULL DEFAULT 'Entrega',
      criado_em       TEXT NOT NULL,
      criado_por_nome TEXT
    )
  `);

  // Os objetivos da semana sairam do sistema em 16/11/2026, com o historico e as
  // provas anexadas. As duas tabelas deles se vao na subida desta versao - e
  // nao antes: a versao anterior, enquanto estiver no ar, ainda le e grava
  // nelas. Apagar o que ja nao existe nao faz nada, entao rodar de novo e mudo.
  try { await ddl('DROP TABLE IF EXISTS planning_evidencias'); } catch {}
  try { await ddl('DROP TABLE IF EXISTS planning_semana'); } catch {}

  await ddl(`
    -- O mural da equipe: recados livres - a reuniao de quarta com o cliente, o
    -- que cada um precisa deixar pronto. Sem forma fixa: e texto com as marcas
    -- da casa e as pessoas marcadas nele, no mesmo formato do comentario de
    -- tarefa (\`@[Nome](id)\`). Cada recado so e lido por quem o escreveu e por
    -- quem foi marcado nele.
    CREATE TABLE IF NOT EXISTS mural_notas (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      texto            TEXT NOT NULL,
      autor_id         TEXT,
      autor_nome       TEXT,
      criado_em        TEXT NOT NULL,
      editado_em       TEXT,
      editado_por_nome TEXT
    )
  `);
  await ddl(`
    -- Quem foi marcado em cada recado. Tabela propria, como a das mencoes em
    -- comentario: e por ela que o inbox acha o aviso de cada pessoa.
    CREATE TABLE IF NOT EXISTS mural_mencoes (
      nota_id    INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      PRIMARY KEY (nota_id, usuario_id)
    )
  `);
  await ddl(`
    -- Quem viu cada recado, e quando viu pela ultima vez. Conta quando o
    -- recado aparece na tela de quem foi marcado, com o mural aberto. Uma
    -- linha por pessoa, regravada a cada vez: e o \`visto_em\` comparado com a
    -- ultima edicao que diz se a pessoa leu a versao que esta la.
    CREATE TABLE IF NOT EXISTS mural_vistos (
      nota_id    INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      visto_em   TEXT NOT NULL,
      PRIMARY KEY (nota_id, usuario_id)
    )
  `);
  await ddl(`
    -- As reacoes a um recado: concordo, feito, duvida, otimo. Cada pessoa da
    -- cada uma uma vez, e o mesmo gesto a tira.
    CREATE TABLE IF NOT EXISTS mural_reacoes (
      nota_id    INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      tipo       TEXT NOT NULL,
      criado_em  TEXT NOT NULL,
      PRIMARY KEY (nota_id, usuario_id, tipo)
    )
  `);

  await ddl(`
    -- Etapas do quadro de tarefas. Mesma estrutura das etapas do funil
    -- (\`status_configs\`): nome, cor e ordem editáveis em Configurações. As duas
    -- marcações existem porque a entrega lê o andamento daqui - \`is_entrada\` é
    -- "ainda não começou" e \`is_conclusao\` é o que entra no percentual.
    CREATE TABLE IF NOT EXISTS tarefa_status_configs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      nome         TEXT NOT NULL,
      cor          TEXT NOT NULL DEFAULT '#6E6F69',
      ordem        INTEGER NOT NULL DEFAULT 0,
      ativo        INTEGER NOT NULL DEFAULT 1,
      is_entrada   INTEGER NOT NULL DEFAULT 0,
      -- \`is_conclusao\` é a estrela de conversão do funil com outro nome: a etapa
      -- que significa "feito". Exclusiva, como lá.
      is_conclusao INTEGER NOT NULL DEFAULT 0,
      -- Tarefa aqui sai da conta da entrega inteira, e não só do numerador -
      -- cancelada não deveria puxar o percentual para baixo.
      is_excluded  INTEGER NOT NULL DEFAULT 0,
      always_collapsed INTEGER NOT NULL DEFAULT 0,
      -- O que a etapa quer dizer, para quem escolhe.
      descricao TEXT,
      -- Papéis da equipe a quem a etapa é oferecida, em JSON. Lista vazia é
      -- "todo mundo". Triagem, por exemplo, é decisão de quem organiza a fila,
      -- e oferecê-la a quem executa só polui a lista.
      papeis TEXT
    )
  `);

  // As duas últimas colunas chegaram depois da tabela.
  // Quem e avisado quando uma tarefa chega na etapa, por papel na equipe do
  // projeto (Gestor, Dev, QA...). Substitui a lista de pessoas: papel se mantem
  // sozinho quando alguem entra ou sai do time, e a lista de nomes nao.
  //
  // A coluna `papeis` continua onde esta, e nao vira esta: ela governava quem
  // enxergava a etapa, e a versao que esta no ar ainda le aquilo. Aqui a etapa
  // passa a ser de todo mundo, e este campo so diz quem recebe o aviso.
  try {
    await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN notificar_papeis TEXT`);
  } catch { /* coluna ja existe */ }

  // Quem pode mover tarefa para a etapa, por papel na equipe do projeto. Lista
  // vazia ou nula e "todo mundo" (ver `src/lib/moverEtapa.ts`).
  try {
    await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN mover_papeis TEXT`);
  } catch { /* coluna ja existe */ }

  // O aviso de etapa no inbox: uma linha por pessoa avisada, para a gaveta
  // saber o que ja foi lido e o que ainda nao.
  await ddl(`
    CREATE TABLE IF NOT EXISTS tarefa_avisos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      tarefa_id  INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      etapa      TEXT NOT NULL,
      autor_nome TEXT,
      criado_em  TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_aviso_dono
               ON tarefa_avisos (usuario_id, criado_em DESC)`);
  } catch { /* indice ja existe */ }

  try {
    await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN is_excluded INTEGER NOT NULL DEFAULT 0`);
  } catch { /* coluna já existe */ }
  try {
    await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN always_collapsed INTEGER NOT NULL DEFAULT 0`);
  } catch { /* coluna já existe */ }

  await ddl(`
    -- Quem é avisado quando uma tarefa chega numa etapa. Mesma forma da
    -- \`status_notificacoes\` do funil, inclusive o par único.
    CREATE TABLE IF NOT EXISTS tarefa_status_notificacoes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      status_id  INTEGER NOT NULL,
      usuario_id TEXT NOT NULL,
      UNIQUE(status_id, usuario_id)
    )
  `);

  // Etapas do quadro de tarefas, na primeira execução. As tarefas guardam o
  // nome da etapa, então esta semente precisa casar com o que já está gravado.
  const cntTarefa = await db.execute('SELECT COUNT(*) as c FROM tarefa_status_configs');
  if (Number(cntTarefa.rows[0].c) === 0) {
    for (const [i, e] of ETAPAS_TAREFA_PADRAO.entries()) {
      await db.execute({
        sql: `INSERT INTO tarefa_status_configs (nome, cor, ordem, is_entrada, is_conclusao)
              VALUES (?,?,?,?,?)`,
        args: [e.nome, e.cor, i + 1, e.entrada ? 1 : 0, e.conclusao ? 1 : 0],
      });
    }
  }

  await ddl(`
    -- Etiquetas de tarefa. \`bloqueia\` é a única que muda o comportamento do
    -- sistema: enquanto uma tarefa aberta a carrega, a entrega a que ela pende
    -- aparece como bloqueada. O resto é classificação.
    CREATE TABLE IF NOT EXISTS tarefa_etiquetas (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      nome      TEXT NOT NULL,
      cor       TEXT NOT NULL DEFAULT '#6E6F69',
      descricao TEXT,
      ordem     INTEGER NOT NULL DEFAULT 0,
      ativo     INTEGER NOT NULL DEFAULT 1,
      bloqueia  INTEGER NOT NULL DEFAULT 0,
      -- Papéis da equipe que enxergam a etiqueta, em JSON. Lista vazia ou nula
      -- é "todo mundo". Só vale quando a regra está ligada.
      papeis    TEXT,
      -- A regra de fluxo da etiqueta: o que acontece com a tarefa quando ela é
      -- posta. Etiqueta não é só classificação - "pm: bug" quer dizer que
      -- alguém precisa olhar, e quem lê disso é a regra, não a memória de quem
      -- etiquetou. Nulo em mover_para e atribuir_para é "não mexe".
      exige_comentario INTEGER NOT NULL DEFAULT 0,
      mover_para       TEXT,
      atribuir_para    TEXT
    )
  `);

  // Os papéis da etapa chegaram depois da tabela.
  try { await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN papeis TEXT`); } catch { /* já existe */ }

  // A descrição chegou depois das duas tabelas de etapa.
  try { await ddl(`ALTER TABLE status_configs ADD COLUMN descricao TEXT`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE tarefa_status_configs ADD COLUMN descricao TEXT`); } catch { /* já existe */ }

  // A regra de fluxo chegou depois da tabela.
  try { await ddl(`ALTER TABLE tarefa_etiquetas ADD COLUMN exige_comentario INTEGER NOT NULL DEFAULT 0`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE tarefa_etiquetas ADD COLUMN mover_para TEXT`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE tarefa_etiquetas ADD COLUMN atribuir_para TEXT`); } catch { /* já existe */ }
  // De quem a etiqueta de bloqueio espera: cliente, time ou terceiros. Só vale
  // nas que bloqueiam; nulo conta como do time (`lerPendencia`).
  try { await ddl(`ALTER TABLE tarefa_etiquetas ADD COLUMN pendencia TEXT`); } catch { /* já existe */ }

  await ddl(`
    -- O motivo escrito ao pôr uma etiqueta de bloqueio numa tarefa, um por par
    -- tarefa e etiqueta. O mesmo texto entra na conversa da tarefa; aqui ele
    -- mora à parte porque o cliente o lê na visão executiva, e garimpar a
    -- conversa atrás do "[etiqueta]" quebraria no primeiro comentário editado.
    CREATE TABLE IF NOT EXISTS tarefa_motivos_bloqueio (
      tarefa_id  INTEGER NOT NULL,
      etiqueta   TEXT NOT NULL,
      texto      TEXT NOT NULL,
      autor_id   TEXT,
      autor_nome TEXT,
      criado_em  TEXT NOT NULL,
      PRIMARY KEY (tarefa_id, etiqueta)
    )
  `);
  // O motivo é um comentário único da etiqueta: tem autor, e só ele edita.
  try { await ddl(`ALTER TABLE tarefa_motivos_bloqueio ADD COLUMN editado_em TEXT`); } catch { /* já existe */ }
  await ddl(`
    -- Os anexos do motivo de bloqueio: prints e arquivos que mostram o que
    -- falta. Presos à tarefa e à etiqueta, como o motivo, e vistos pelo cliente
    -- na visão executiva. Em base64, como os anexos de comentário.
    CREATE TABLE IF NOT EXISTS tarefa_motivo_anexos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      tarefa_id  INTEGER NOT NULL,
      etiqueta   TEXT NOT NULL,
      nome       TEXT NOT NULL,
      tipo       TEXT NOT NULL,
      tamanho    INTEGER NOT NULL,
      base64     TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_motivo_anexos ON tarefa_motivo_anexos (tarefa_id, etiqueta)`);
  } catch { /* índice já existe */ }

  // A coluna chegou depois da tabela.
  try {
    await ddl(`ALTER TABLE tarefa_etiquetas ADD COLUMN papeis TEXT`);
  } catch { /* coluna já existe */ }

  // As nove semeadas nasceram antes da coluna existir. O papel padrão de cada
  // uma vem do prefixo do nome, que é o que ele significa: `dev-pm` é conversa
  // de desenvolvimento com produto, `pm` classifica o pedido, `qa` é o veredito
  // do teste. Etiqueta criada à mão fica sem papel, ou seja, visível a todos.
  for (const e of ETIQUETAS_TAREFA_PADRAO) {
    await db.execute({
      sql: 'UPDATE tarefa_etiquetas SET papeis = ? WHERE nome = ? AND papeis IS NULL',
      args: [JSON.stringify(e.papeis), e.nome],
    });
  }

  await ddl(`
    -- Chave/valor das preferências da casa. Nasceu para guardar se a lista de
    -- etiquetas respeita o papel de quem está na equipe do projeto.
    CREATE TABLE IF NOT EXISTS app_config (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    )
  `);

  // Semente: as etiquetas com que o sistema nasceu, traduzidas do Linear da
  // casa. As tarefas guardam o nome, então isto casa com o que já está gravado.
  const cntEtiqueta = await db.execute('SELECT COUNT(*) as c FROM tarefa_etiquetas');
  if (Number(cntEtiqueta.rows[0].c) === 0) {
    for (const [i, e] of ETIQUETAS_TAREFA_PADRAO.entries()) {
      await db.execute({
        sql: `INSERT INTO tarefa_etiquetas (nome, cor, descricao, ordem, bloqueia, papeis, pendencia)
              VALUES (?,?,?,?,?,?,?)`,
        args: [e.nome, e.cor, e.descricao, i + 1, e.bloqueia ? 1 : 0, JSON.stringify(e.papeis), e.pendencia ?? null],
      });
    }
  }

  // Uma vez só, marcada no `app_config`: a pendência das etiquetas que já
  // existiam, a etiqueta nova do cliente e o "bloqueio externo" sem o cliente
  // na descrição. Marcada porque a etiqueta nova não pode voltar sozinha
  // depois de alguém a excluir, e porque o `ddl` não diz se a coluna acabou de
  // nascer.
  const MIGRACAO_PENDENCIA = 'migracao.etiquetas_pendencia';
  const pendenciaFeita = await db.execute({ sql: 'SELECT 1 FROM app_config WHERE chave = ?', args: [MIGRACAO_PENDENCIA] });
  if (!pendenciaFeita.rows[0]) {
    const externo = await db.execute({
      sql: 'SELECT ordem FROM tarefa_etiquetas WHERE ativo = 1 AND nome = ?', args: ['dev-pm: bloqueio externo'],
    });
    const jaTem = await db.execute({
      sql: 'SELECT 1 FROM tarefa_etiquetas WHERE ativo = 1 AND nome = ?', args: [ETIQUETA_AGUARDANDO_CLIENTE],
    });
    const nova = ETIQUETAS_TAREFA_PADRAO.find(e => e.nome === ETIQUETA_AGUARDANDO_CLIENTE)!;
    await db.batch([
      ...ETIQUETAS_TAREFA_PADRAO.filter(e => e.pendencia).map(e => ({
        sql: 'UPDATE tarefa_etiquetas SET pendencia = ? WHERE nome = ? AND pendencia IS NULL',
        args: [e.pendencia!, e.nome] as never[],
      })),
      {
        sql: 'UPDATE tarefa_etiquetas SET descricao = ? WHERE nome = ? AND descricao = ?',
        args: [ETIQUETA_EXTERNO_DESCRICAO, 'dev-pm: bloqueio externo', ETIQUETA_EXTERNO_DESCRICAO_ANTIGA] as never[],
      },
      // Logo depois do "bloqueio externo" na lista: a ordem empata e o id,
      // maior, a põe em seguida.
      ...(jaTem.rows[0] ? [] : [{
        sql: `INSERT INTO tarefa_etiquetas (nome, cor, descricao, ordem, bloqueia, papeis, pendencia)
              VALUES (?,?,?,?,1,?,?)`,
        args: [nova.nome, nova.cor, nova.descricao, Number(externo.rows[0]?.ordem ?? 999),
          JSON.stringify(nova.papeis), 'cliente'] as never[],
      }]),
      { sql: 'INSERT OR IGNORE INTO app_config (chave, valor) VALUES (?, ?)', args: [MIGRACAO_PENDENCIA, '1'] as never[] },
    ], 'write');
  }

  await ddl(`
    -- Tarefa do projeto. \`entrega_id\` é opcional: nem todo trabalho pende de um
    -- marco, e obrigar a escolher um faria a pessoa inventar vínculo. Quando
    -- existe, é dela que saem o andamento e o percentual daquela entrega.
    CREATE TABLE IF NOT EXISTS projeto_tarefas (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id      TEXT NOT NULL,
      entrega_id      INTEGER,
      titulo          TEXT NOT NULL,
      descricao       TEXT,
      status          TEXT NOT NULL DEFAULT 'A fazer',
      prioridade      TEXT NOT NULL DEFAULT 'Média',
      responsavel_id  TEXT,
      prazo           TEXT,
      etiquetas       TEXT,
      ordem           INTEGER NOT NULL DEFAULT 0,
      concluida_em    TEXT,
      criado_em       TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT
    )
  `);

  // A tarefa passou a aceitar mais de um responsável. JSON numa coluna, como as
  // entregas já fazem: é lista curta, lida inteira e nunca cruzada em SQL.
  //
  // `responsavel_id` fica onde está, e continua sendo gravado com o primeiro da
  // lista. Não é fonte de verdade - é o que faz uma volta atrás no código não
  // perder o dono das tarefas, e apagar coluna em produção é risco sem prêmio.
  try { await ddl(`ALTER TABLE projeto_tarefas ADD COLUMN responsaveis TEXT`); } catch {}
  // A conversão das tarefas que já existem. `WHERE responsaveis IS NULL` faz
  // disto uma coisa só: depois da primeira vez não há linha para tocar.
  try {
    await db.execute(`UPDATE projeto_tarefas
                      SET responsaveis = '["' || responsavel_id || '"]'
                      WHERE responsaveis IS NULL AND responsavel_id IS NOT NULL AND responsavel_id <> ''`);
    await db.execute(`UPDATE projeto_tarefas SET responsaveis = '[]' WHERE responsaveis IS NULL`);
  } catch { /* a coluna acabou de nascer numa base sem tarefas */ }

  // Quanto trabalho a tarefa dá: Difícil, Moderada ou Simples. Nasce vazia, e
  // vazia é resposta - a tarefa que ninguém dimensionou não vira "Moderada"
  // por conta própria, porque isso seria um palpite gravado como fato.
  try { await ddl(`ALTER TABLE projeto_tarefas ADD COLUMN complexidade TEXT`); } catch {}

  // A tarefa passou a valer para mais de um projeto: a mesma demanda que serve
  // dois clientes, o trabalho da casa que também é de um projeto. Lista em JSON
  // numa coluna, como os responsáveis.
  //
  // `projeto_id` fica onde está e continua sendo o principal - o primeiro da
  // lista. É dele a entrega, a ordem no quadro e a contagem: entrega é marco de
  // um projeto só, e uma tarefa em duas listas precisa de um lugar de origem.
  try { await ddl(`ALTER TABLE projeto_tarefas ADD COLUMN projetos TEXT`); } catch {}
  // As entregas da tarefa, quando ela serve a mais de uma. JSON, como
  // `projetos`; `entrega_id` segue sendo a principal. Coluna nova e opcional:
  // a versão anterior do portal simplesmente não a lê.
  try { await ddl(`ALTER TABLE projeto_tarefas ADD COLUMN entregas TEXT`); } catch {}
  try {
    await db.execute(`UPDATE projeto_tarefas
                      SET projetos = '["' || projeto_id || '"]'
                      WHERE projetos IS NULL AND projeto_id IS NOT NULL AND projeto_id <> ''`);
  } catch { /* a coluna acabou de nascer numa base sem tarefas */ }

  await ddl(`
    -- Diário da tarefa: quem mexeu, quando e no quê. Uma linha por campo
    -- alterado, e não por gravação: "mudou o prazo" e "trocou o responsável"
    -- são fatos diferentes, e juntá-los num registro só obrigaria a tela a
    -- desempacotar JSON para contar a história.
    --
    -- Guarda o nome junto do id de propósito. O nome é o que foi verdade no
    -- momento do fato; o id serve para a foto e para o link. Só com o id, um
    -- histórico de dois anos viraria "usuário removido" por toda parte.
    CREATE TABLE IF NOT EXISTS tarefa_eventos (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      tarefa_id    INTEGER NOT NULL,
      usuario_id   TEXT,
      usuario_nome TEXT NOT NULL,
      acao         TEXT NOT NULL,
      campo        TEXT,
      de           TEXT,
      para         TEXT,
      criado_em    TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_eventos
               ON tarefa_eventos (tarefa_id, id DESC)`);
  } catch { /* índice já existe */ }
  // As trocas de etapa, sem o resto do diário. A listagem de projetos, o
  // inbox e o diário do dia pedem só `campo = 'status'` (o inbox, dos últimos
  // 30 dias), e sem este índice cada pedido lia o diário inteiro - toda
  // alteração de todo campo de toda tarefa. Com o inbox de cada aba aberta
  // indo ao servidor a cada minuto, era isso que estourava a cota de leitura.
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_eventos_campo
               ON tarefa_eventos (campo, criado_em)`);
  } catch { /* índice já existe */ }

  await ddl(`
    -- Comentário da tarefa. \`pai_id\` nulo abre uma conversa; preenchido é
    -- resposta dentro dela. Um nível só de propósito: resposta de resposta
    -- vira escada e ninguém acha o começo do assunto.
    -- O passo a passo de uma tarefa. Tabela propria, e nao uma lista JSON na
    -- tarefa: cada item se marca e se desmarca sozinho, e uma lista guardada
    -- inteira faria duas pessoas marcando ao mesmo tempo apagarem uma a outra.
    CREATE TABLE IF NOT EXISTS tarefa_subtarefas (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      tarefa_id INTEGER NOT NULL,
      titulo    TEXT NOT NULL,
      feita     INTEGER NOT NULL DEFAULT 0,
      ordem     INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_subtarefa_tarefa
               ON tarefa_subtarefas (tarefa_id, ordem, id)`);
  } catch { /* índice já existe */ }
  // O passo dentro de outro passo: o subitem aponta para o item de cima. Um
  // nível só, como nas respostas da conversa - o subitem não tem filho. Nulo é
  // passo de primeiro nível, que é como toda linha anterior a esta coluna fica.
  try { await ddl(`ALTER TABLE tarefa_subtarefas ADD COLUMN pai_id INTEGER`); } catch { /* já existe */ }

  await ddl(`
    CREATE TABLE IF NOT EXISTS tarefa_comentarios (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      tarefa_id    INTEGER NOT NULL,
      pai_id       INTEGER,
      usuario_id   TEXT,
      usuario_nome TEXT NOT NULL,
      texto        TEXT NOT NULL,
      criado_em    TEXT NOT NULL,
      editado_em   TEXT
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_comentarios
               ON tarefa_comentarios (tarefa_id, id)`);
  } catch { /* índice já existe */ }
  // O inbox pergunta pelos comentários de uma pessoa (quem reagiu ao que ela
  // escreveu) e pelas respostas a eles (pelo pai). Sem os dois índices, cada
  // pergunta lia todos os comentários.
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_comentarios_autor
               ON tarefa_comentarios (usuario_id, criado_em)`);
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_comentarios_pai
               ON tarefa_comentarios (pai_id)`);
  } catch { /* índice já existe */ }

  await ddl(`
    -- Quem foi marcado num comentário. Tabela própria, e não só o texto: é por
    -- ela que se pergunta "onde me citaram", coisa que varrer texto não
    -- responde sem ler a tabela inteira.
    CREATE TABLE IF NOT EXISTS tarefa_comentario_mencoes (
      comentario_id INTEGER NOT NULL,
      usuario_id    TEXT NOT NULL,
      PRIMARY KEY (comentario_id, usuario_id)
    )
  `);
  // A chave começa pelo comentário; "onde me citaram" começa pela pessoa.
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_mencoes_usuario
               ON tarefa_comentario_mencoes (usuario_id)`);
  } catch { /* índice já existe */ }

  await ddl(`
    -- O joinha num comentário: quem concordou, e quando. Um por pessoa - a
    -- chave é o par -, e tirar o joinha apaga a linha. O \`criado_em\` é o que
    -- põe o aviso de joinha na ordem certa do inbox de quem escreveu.
    CREATE TABLE IF NOT EXISTS tarefa_comentario_joinhas (
      comentario_id INTEGER NOT NULL,
      usuario_id    TEXT NOT NULL,
      criado_em     TEXT NOT NULL,
      PRIMARY KEY (comentario_id, usuario_id)
    )
  `);

  // O anexo que subiu e ainda espera o comentário. Os anexos iam todos dentro
  // do pedido do comentário, e sete prints passavam dos 4,5 MB que a Vercel
  // aceita: o pedido era recusado antes de chegar aqui. Agora cada um sobe
  // sozinho para cá, e o comentário os puxa de uma vez quando é criado. O que
  // ficou para trás - a aba fechada antes de comentar - sai depois de um dia.
  await ddl(`
    CREATE TABLE IF NOT EXISTS comentario_anexos_pendentes (
      id         TEXT PRIMARY KEY,
      usuario_id TEXT,
      nome       TEXT NOT NULL,
      tipo       TEXT NOT NULL,
      tamanho    INTEGER NOT NULL,
      base64     TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    )
  `);
  await ddl(`
    -- Anexo do comentário. Mesmo formato das evidências de entrega: o conteúdo
    -- mora no banco em base64, que é o que este portal já faz em toda parte.
    CREATE TABLE IF NOT EXISTS tarefa_comentario_anexos (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      comentario_id INTEGER NOT NULL,
      nome          TEXT NOT NULL,
      tipo          TEXT NOT NULL,
      tamanho       INTEGER NOT NULL,
      base64        TEXT NOT NULL,
      criado_em     TEXT NOT NULL
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_comentario_anexos
               ON tarefa_comentario_anexos (comentario_id)`);
  } catch { /* índice já existe */ }

  await ddl(`
    -- Registro de reunião do projeto. Participantes ficam num JSON de ids em
    -- vez de tabela de ligação: a lista é só para exibir, nunca é consultada
    -- por pessoa, e uma tabela a mais aqui pagaria um custo sem uso.
    CREATE TABLE IF NOT EXISTS projeto_reunioes (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id      TEXT NOT NULL,
      data            TEXT NOT NULL,
      assunto         TEXT NOT NULL,
      notas           TEXT NOT NULL,
      participantes   TEXT,
      criado_em       TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT
    )
  `);

  // Reunião puxada do Fireflies: o id de lá evita anexar a mesma duas vezes, e
  // o link leva à transcrição, que é onde mora o detalhe que a nota resume.
  try { await ddl(`ALTER TABLE projeto_reunioes ADD COLUMN fireflies_id TEXT`); } catch {}
  try { await ddl(`ALTER TABLE projeto_reunioes ADD COLUMN link TEXT`); } catch {}
  // Onde cada reunião foi tratada: as entregas que ela puxou.
  //
  // Tabela à parte, e não coluna: uma reunião trata de várias entregas, e uma
  // entrega volta em várias reuniões. A tarefa não se liga direto - ela herda
  // as reuniões da entrega a que pertence, que é onde a conversa acontece. O
  // `tipo` continua na chave porque o dia em que outro destino existir, ele
  // entra sem migração.
  await ddl(`
    CREATE TABLE IF NOT EXISTS reuniao_vinculos (
      reuniao_id INTEGER NOT NULL,
      tipo       TEXT NOT NULL,
      alvo_id    INTEGER NOT NULL,
      criado_em  TEXT NOT NULL,
      PRIMARY KEY (reuniao_id, tipo, alvo_id)
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_vinculo_alvo
               ON reuniao_vinculos (tipo, alvo_id)`);
  } catch { /* índice já existe */ }

  // As tarefas relacionadas. A relação não tem direção: guarda-se uma linha só
  // por par, com a de menor id na frente, e as duas fichas leem a mesma.
  await ddl(`
    CREATE TABLE IF NOT EXISTS tarefa_relacoes (
      menor_id      INTEGER NOT NULL,
      maior_id      INTEGER NOT NULL,
      criado_em     TEXT NOT NULL,
      criado_por_id TEXT,
      PRIMARY KEY (menor_id, maior_id)
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_tarefa_relacao_maior ON tarefa_relacoes (maior_id)`);
  } catch { /* índice já existe */ }

  // O que o Fireflies devolve além do resumo - tópicos com horário,
  // palavras-chave, itens de ação. JSON num campo só: é conteúdo de leitura,
  // não dado que a casa consulte ou cruze.
  try { await ddl(`ALTER TABLE projeto_reunioes ADD COLUMN dados TEXT`); } catch {}
  // A reunião do funil: a mesma tabela, com a oportunidade no lugar do projeto. O
  // comercial conversa antes de existir projeto, e um segundo diário de
  // reuniões nasceria igual a este e terminaria diferente.
  //
  // `projeto_id` é NOT NULL desde o início e continua sendo: a reunião de um
  // a oportunidade entra com ele vazio, que é o que a diz de quem ela não é. Nenhum
  // projeto tem id vazio, então a listagem de projetos não a alcança.
  try { await ddl(`ALTER TABLE projeto_reunioes ADD COLUMN oportunidade_id TEXT`); } catch {}
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_reuniao_oportunidade
               ON projeto_reunioes (oportunidade_id, data)`);
  } catch { /* índice já existe */ }

  // Quem garante que a mesma reunião não entra duas vezes é o banco, e não uma
  // consulta antes do INSERT: dois cliques quase juntos passavam os dois pela
  // conferência e inseriam os dois.
  //
  // O dono entra na chave: com duas oportunidades a reunião de ambos teria o mesmo
  // `projeto_id` vazio, e o segunda oportunidade não conseguiria anexar a mesma
  // conversa. Para a reunião de projeto nada muda - ali `oportunidade_id` é nulo.
  try {
    await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_reuniao_dono_fireflies
               ON projeto_reunioes (projeto_id, COALESCE(oportunidade_id, ''), fireflies_id)
               WHERE fireflies_id IS NOT NULL`);
    await ddl(`DROP INDEX IF EXISTS idx_reuniao_fireflies`);
  } catch { /* índice já existe, ou há duplicata antiga a limpar */ }

  await ddl(`
    -- Entregas do projeto: os marcos a que as tarefas serão penduradas depois.
    -- Substituem o campo único "objetivo": um projeto tem vários resultados
    -- esperados, cada um com dono, prazo e prova de conclusão própria.
    -- \`links\` e \`responsaveis\` são JSON pelo mesmo motivo dos participantes de
    -- reunião: listas de exibição, nunca consultadas por item.
    CREATE TABLE IF NOT EXISTS projeto_entregas (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      projeto_id      TEXT NOT NULL,
      titulo          TEXT NOT NULL,
      descricao       TEXT,
      -- Dois niveis de etiqueta, e nao um: uma entrega e de um lado da casa
      -- (empresa, frente, produto) e de uma area dentro dele. Com um campo so,
      -- "Alldax - Fiscal" virava texto colado e o agrupamento so sabia ler a
      -- linha inteira.
      marcador        TEXT,
      submarcador     TEXT,
      status          TEXT NOT NULL DEFAULT 'Planejada',
      prazo           TEXT,
      responsaveis    TEXT,
      links           TEXT,
      ordem           INTEGER NOT NULL DEFAULT 0,
      criado_em       TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT
    )
  `);

  await ddl(`
    -- Evidência de entrega. Tabela própria, e não uma etiqueta em
    -- projeto_arquivos, porque ela é condição para concluir a entrega: misturar
    -- com o anexo geral do projeto tornaria essa regra impossível de checar.
    CREATE TABLE IF NOT EXISTS entrega_evidencias (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      entrega_id      INTEGER NOT NULL,
      nome            TEXT NOT NULL,
      tipo            TEXT NOT NULL,
      tamanho         INTEGER NOT NULL,
      base64          TEXT NOT NULL,
      criado_em       TEXT NOT NULL,
      criado_por_nome TEXT
    )
  `);

  // Anexos da entrega: o documento, a imagem, a planilha que a entrega carrega.
  //
  // Tabela à parte da de evidências, e não uma coluna `tipo` nela: evidência é
  // prova de um estado - o comprovante do envio, o aceite do cliente -, entra
  // por um caminho só e não se apaga. Anexo é material de apoio, entra e sai
  // quando quiser. Juntar os dois numa tabela só faria toda regra da evidência
  // precisar perguntar antes se aquela linha é mesmo evidência.
  //
  // O conteúdo vai em base64 na própria linha, como nas evidências e nos anexos
  // do projeto: são poucos arquivos por entrega, e um balde à parte seria mais
  // uma peça de infraestrutura para manter.
  await ddl(`
    CREATE TABLE IF NOT EXISTS entrega_arquivos (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      entrega_id      INTEGER NOT NULL,
      nome            TEXT NOT NULL,
      tipo            TEXT NOT NULL,
      tamanho         INTEGER NOT NULL,
      base64          TEXT NOT NULL,
      criado_em       TEXT NOT NULL,
      criado_por_id   TEXT,
      criado_por_nome TEXT
    )
  `);
  try {
    await ddl(`CREATE INDEX IF NOT EXISTS idx_entrega_arquivo_dono
               ON entrega_arquivos (entrega_id, criado_em)`);
  } catch { /* índice já existe */ }

  // Descrição breve do projeto, acrescentada depois da tabela existir.
  try {
    await ddl(`ALTER TABLE projetos ADD COLUMN descricao TEXT`);
  } catch { /* coluna já existe */ }

  // Pasta do projeto no Drive, acrescentada depois da tabela existir.
  try {
    await ddl(`ALTER TABLE projetos ADD COLUMN drive TEXT`);
  } catch { /* coluna já existe */ }

  // A categoria da entrega virou marcador e ganhou um segundo nível. O `ddl`
  // sabe pular o que já está feito: em base nova a coluna já nasce com o nome
  // certo e o RENAME não chega a ser enviado.
  await ddl(`ALTER TABLE projeto_entregas RENAME COLUMN categoria TO marcador`);
  try {
    await ddl(`ALTER TABLE projeto_entregas ADD COLUMN marcador TEXT`);
  } catch { /* coluna já existe */ }
  try {
    await ddl(`ALTER TABLE projeto_entregas ADD COLUMN submarcador TEXT`);
  } catch { /* coluna já existe */ }
  // A coluna antiga sai quando este código sobe. Ela existe apenas na base que
  // passou pela renomeação e depois teve `categoria` devolvida à mão, para a
  // versão ainda publicada continuar lendo as entregas enquanto o deploy não
  // saía - a consulta de lá pede a coluna pelo nome, e sem ela a listagem
  // inteira falhava.
  try {
    await ddl(`ALTER TABLE projeto_entregas DROP COLUMN categoria`);
  } catch { /* já saiu, ou nunca existiu nesta base */ }

  // A prioridade da entrega, acrescentada depois. Numero livre, sem unicidade:
  // cada area do cliente monta a propria fila, entao duas entregas de areas
  // diferentes podem ser 1 ao mesmo tempo. Nulo e "ainda nao priorizada".
  try {
    await ddl(`ALTER TABLE projeto_entregas ADD COLUMN prioridade INTEGER`);
  } catch { /* coluna já existe */ }

  // Os pontos focais da entrega: os nomes de quem responde por ela do lado do
  // cliente, em JSON. Nomes, e não usuários: quase nenhum deles entra no portal.
  try {
    await ddl(`ALTER TABLE projeto_entregas ADD COLUMN pontos_focais TEXT`);
  } catch { /* coluna já existe */ }

  // O contato de cada ponto focal, um por pessoa no projeto: a entrega guarda só
  // o nome, e o WhatsApp e o e-mail ficam aqui, escritos uma vez para todas as
  // entregas em que ela aparece. A chave é o nome comparável da entrega.
  await ddl(`
    CREATE TABLE IF NOT EXISTS projeto_contatos_focais (
      projeto_id     TEXT NOT NULL,
      chave          TEXT NOT NULL,
      nome           TEXT NOT NULL,
      whatsapp       TEXT,
      email          TEXT,
      atualizado_em  TEXT NOT NULL,
      atualizado_por TEXT,
      PRIMARY KEY (projeto_id, chave)
    )
  `);

  // Etapa da evidência, acrescentada depois. As que já existiam provam a
  // entrega: era o único estado que pedia prova quando foram anexadas.
  try {
    await ddl(`ALTER TABLE entrega_evidencias ADD COLUMN etapa TEXT NOT NULL DEFAULT 'Entrega'`);
  } catch { /* coluna já existe */ }

  // A tabela de evidências pode ter sido criada antes do comentário existir.
  try {
    await ddl(`ALTER TABLE entrega_evidencias ADD COLUMN comentario TEXT`);
  } catch { /* coluna já existe */ }

  // Projetos: coluna acrescentada depois da tabela existir. Inofensiva se já
  // estiver lá.
  try {
    await ddl(`ALTER TABLE projetos ADD COLUMN prioridade TEXT NOT NULL DEFAULT 'Média'`);
  } catch { /* coluna já existe */ }

  // Projeto que existia antes das entregas tinha um "objetivo" só. Ele vira a
  // primeira entrega, senão esses projetos ficariam inválidos pela regra nova
  // de exigir ao menos uma - e o texto que alguém escreveu se perderia.
  const semEntrega = await db.execute(`
    SELECT id, objetivo FROM projetos p
    WHERE p.ativo = 1
      AND TRIM(COALESCE(p.objetivo, '')) <> ''
      AND NOT EXISTS (SELECT 1 FROM projeto_entregas e WHERE e.projeto_id = p.id)
  `);
  for (const p of semEntrega.rows) {
    await db.execute({
      sql: `INSERT INTO projeto_entregas (projeto_id, titulo, descricao, status, ordem, criado_em)
            VALUES (?,?,?,'Planejada',0,?)`,
      args: [p.id, 'Objetivo final', p.objetivo, new Date().toISOString()],
    });
    // O progresso deixou de ser digitado e passou a sair das entregas: o valor
    // manual que estava gravado não corresponde mais a nada.
    await recalcularProgresso(db, String(p.id));
  }

  // Semente dos clientes: os mesmos que aparecem no carrossel da entrada.
  const cliCnt = await db.execute('SELECT COUNT(*) c FROM clientes');
  if (Number(cliCnt.rows[0].c) === 0) {
    const agora = new Date().toISOString();
    for (const nome of [
      '300 Franchising', 'Bitka Analytics', 'bip.', 'Cheirin Bão', 'Click!',
      'Chart Marketing', 'Consigo Cred', 'FM Rocket', 'GR2', 'Grupo 3SA', 'J17 Bank',
      'Orteconte', 'Prontomed',
      'Shell', 'Vale',
    ]) {
      await db.execute({
        sql: 'INSERT OR IGNORE INTO clientes (id, nome, ativo, criado_em) VALUES (?,?,1,?)',
        args: [randomUUID(), nome, agora],
      });
    }
  }

  // ── O que cada um ja leu no inbox ────────────────────────────────────────
  //
  //  O inbox nao guarda os avisos: ele os monta na hora, a partir do que ja
  //  existe no banco - a fila de chamados, os pedidos que os clientes abriram
  //  pela pagina do projeto, as reunioes do Fireflies. Uma tabela de avisos
  //  seria uma segunda copia dessas tres, envelhecendo em ritmo proprio: um
  //  chamado apagado deixaria o aviso dele para tras, e o pedido do cliente
  //  passaria a existir em dois lugares com dois textos.
  //
  //  O que precisa ser guardado e so o que o banco nao sabe: quem ja leu o que.
  //  Uma linha por pessoa e por aviso, com a chave sendo o tipo e o id da coisa
  //  de onde ele saiu - `reporte:12`, `tarefa:87`, `reuniao:01JABC`.
  await ddl(`
    CREATE TABLE IF NOT EXISTS inbox_lidos (
      usuario_id TEXT NOT NULL,
      chave      TEXT NOT NULL,
      lido_em    TEXT NOT NULL,
      PRIMARY KEY (usuario_id, chave)
    )
  `);
  // Quando a pessoa tirou o aviso da gaveta.
  //
  // Lido e limpo sao coisas diferentes: lido e "ja vi", limpo e "nao quero mais
  // ver". Nada mais tira um aviso do inbox - nem atrelar a reuniao, nem
  // resolver o chamado. O aviso resolvido continua na lista dizendo que foi
  // resolvido, e quem decide quando ele sai e quem esta olhando.
  try { await ddl(`ALTER TABLE inbox_lidos ADD COLUMN limpo_em TEXT`); } catch {}

  // ── Contratos gerados ────────────────────────────────────────────────────
  //
  //  O que o gerador de contratos ja emitiu.
  //
  //  Guarda os campos que a tela preencheu, e nao o arquivo: o documento e o
  //  modelo mais esses campos, entao com eles na mao ele sai de novo igual - e
  //  um .docx por contrato encheria a linha de base64 para guardar o que o
  //  sistema ja sabe montar sozinho.
  //
  //  Uma linha por contrato, e nao por download. Gerar em PDF e depois em Word
  //  e o mesmo contrato saindo duas vezes, e duas linhas iguais na fila fariam
  //  o historico contar cliques em vez de contratos. Quem diz o que e o mesmo
  //  contrato e a `chave` - modelo, CNPJ da contratada e data do fecho -, e por
  //  isso refazer um contrato corrigido atualiza a linha em vez de criar outra.
  await ddl(`
    CREATE TABLE IF NOT EXISTS contratos_gerados (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      -- 'servicos' | 'colaborador', o modelo de onde o documento saiu.
      modelo        TEXT NOT NULL,
      -- Quem foi contratado, como sai escrito no documento.
      titulo        TEXT NOT NULL,
      -- A identidade do contrato. Unica: e por ela que refazer atualiza.
      chave         TEXT NOT NULL,
      -- Os campos do formulario, em JSON. E o que permite gerar de novo.
      dados         TEXT NOT NULL,
      autor_id      TEXT,
      autor_nome    TEXT NOT NULL,
      autor_email   TEXT,
      criado_em     TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    )
  `);
  await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_contratos_chave
             ON contratos_gerados (chave)`);
  // A aba abre sempre pelo modelo aberto, e sempre do mais novo para o mais
  // velho: as duas colunas na ordem em que a consulta as usa.
  await ddl(`CREATE INDEX IF NOT EXISTS idx_contratos_modelo
             ON contratos_gerados (modelo, atualizado_em DESC)`);

  // ── Propostas geradas ────────────────────────────────────────────────────
  //
  //  Toda proposta que sai do gerador, presa ao lead do funil de onde ela veio:
  //  e o que faz o chip dela aparecer no card do lead, e o que faz o historico
  //  do gerador dizer para quem foi cada uma.
  //
  //  Guarda os campos, e nao o arquivo: a apresentacao sai do template com eles,
  //  como o contrato sai do modelo. A mesma proposta refeita - mesmo lead, mesmo
  //  subtitulo - atualiza a linha em vez de virar outra, pela `chave`.
  await ddl(`
    CREATE TABLE IF NOT EXISTS propostas_geradas (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      oportunidade_id TEXT NOT NULL,
      cliente         TEXT NOT NULL,
      subtitulo       TEXT NOT NULL,
      chave           TEXT NOT NULL,
      dados           TEXT NOT NULL,
      slides          INTEGER,
      autor_id        TEXT,
      autor_nome      TEXT NOT NULL,
      criado_em       TEXT NOT NULL,
      atualizado_em   TEXT NOT NULL
    )
  `);
  // A proposta guardada sem ter saído em PDF: rascunho. Ela vive no histórico
  // como as outras, para continuar depois, e diz no chip que ainda não foi.
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN rascunho INTEGER NOT NULL DEFAULT 0`); } catch { /* já existe */ }
  // A proposta evolui em versões, e elas andam juntas: a principal tem
  // `origem_id` nulo, cada versão aponta para ela e `versao` as numera dentro
  // da família. É o que faz o histórico mostrar a evolução de uma proposta num
  // bloco só, em vez de linhas soltas com o mesmo cliente e o mesmo subtítulo.
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN origem_id INTEGER`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN versao INTEGER NOT NULL DEFAULT 1`); } catch { /* já existe */ }
  // O endereço público da proposta, para mandar o link em vez do PDF. Nasce
  // vazio e só ganha valor quando alguém compartilha: proposta que nunca saiu
  // por link não tem porta aberta para fora.
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN token_publico TEXT`); } catch { /* já existe */ }
  await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_propostas_token ON propostas_geradas (token_publico)`);
  // A proposta que não saiu do gerador: feita fora - no PowerPoint, no Canva,
  // num HTML à parte - e subida pelo histórico como arquivo. Mora na mesma
  // tabela para ganhar de graça o que a proposta tem: o lead, as versões, o
  // link público e o chip no card. `externa` é o que diz que os campos não
  // existem e que o conteúdo é o arquivo.
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN externa INTEGER NOT NULL DEFAULT 0`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN arquivo_nome TEXT`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN arquivo_tipo TEXT`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN arquivo_tamanho INTEGER`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN arquivo_partes INTEGER`); } catch { /* já existe */ }
  try { await ddl(`ALTER TABLE propostas_geradas ADD COLUMN arquivo_envio TEXT`); } catch { /* já existe */ }
  // O arquivo, em partes. Uma requisição da Vercel para em 4,5 MB, na ida e na
  // volta, e o PDF de uma apresentação passa disso com facilidade: ele sobe e
  // desce em pedaços de 2,4 MB, cada um numa linha. O `envio` é o id do upload,
  // nascido no navegador - as partes chegam antes de a proposta existir, e só
  // viram proposta quando todas estão aqui.
  await ddl(`
    CREATE TABLE IF NOT EXISTS proposta_arquivo_partes (
      envio     TEXT NOT NULL,
      ordem     INTEGER NOT NULL,
      base64    TEXT NOT NULL,
      criado_em TEXT NOT NULL,
      PRIMARY KEY (envio, ordem)
    )
  `);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_propostas_origem ON propostas_geradas (origem_id)`);
  await ddl(`CREATE UNIQUE INDEX IF NOT EXISTS idx_propostas_chave ON propostas_geradas (chave)`);
  await ddl(`CREATE INDEX IF NOT EXISTS idx_propostas_oportunidade
             ON propostas_geradas (oportunidade_id, atualizado_em DESC)`);

  // Índices nas chaves estrangeiras. Sem eles, cada busca por `oportunidade_id`
  // (etc.) vira full table scan: o board roda subqueries correlacionadas por
  // linha e cada abertura de detalhe varre as tabelas filhas inteiras, o que
  // dispara o "rows read" do Turso. Os índices transformam isso em busca direta.
  const indices = [
    // Cobre comentario_count, o MAX(id) de status_change do board e o detalhe.
    `CREATE INDEX IF NOT EXISTS idx_eventos_sol ON oportunidade_eventos (oportunidade_id, tipo, id)`,
    `CREATE INDEX IF NOT EXISTS idx_eventos_parent ON oportunidade_eventos (parent_id)`,
    `CREATE INDEX IF NOT EXISTS idx_etapa_arq_sol ON oportunidade_etapa_arquivos (oportunidade_id)`,
    `CREATE INDEX IF NOT EXISTS idx_sol_arq_sol ON oportunidade_arquivos (oportunidade_id)`,
    `CREATE INDEX IF NOT EXISTS idx_pend_sol ON oportunidade_pendencias (oportunidade_id, resolvida)`,
    `CREATE INDEX IF NOT EXISTS idx_deps_sol ON oportunidade_deps (oportunidade_id)`,
    `CREATE INDEX IF NOT EXISTS idx_reuniao_projeto ON projeto_reunioes (projeto_id, data)`,
    `CREATE INDEX IF NOT EXISTS idx_entrega_projeto ON projeto_entregas (projeto_id, ordem)`,
    `CREATE INDEX IF NOT EXISTS idx_tarefa_projeto ON projeto_tarefas (projeto_id, ordem)`,
    `CREATE INDEX IF NOT EXISTS idx_tarefa_etapa_ordem ON tarefa_status_configs (ordem)`,
    `CREATE INDEX IF NOT EXISTS idx_tarefa_etiqueta_ordem ON tarefa_etiquetas (ordem)`,
    `CREATE INDEX IF NOT EXISTS idx_tarefa_entrega ON projeto_tarefas (entrega_id)`,
    // Os pedidos do cliente no inbox: as tarefas dos últimos 30 dias, pela data.
    `CREATE INDEX IF NOT EXISTS idx_tarefa_criada ON projeto_tarefas (criado_em)`,
    `CREATE INDEX IF NOT EXISTS idx_evidencia_entrega ON entrega_evidencias (entrega_id)`,
    `CREATE INDEX IF NOT EXISTS idx_projeto_acesso ON projeto_acessos (projeto_id)`,
    // Autoria. A tela de Perfil filtra por pessoa (`autor_id`, `criado_por_id`,
    // `usuario_id`) e nenhum dos índices acima começa por essas colunas, então
    // cada contagem varria a tabela inteira. Índice por coluna consultada, e
    // não por coluna existente: autoria que ninguém filtra não ganha índice,
    // porque índice também custa em toda gravação.
    // `(autor_id, tipo)` serve as duas contagens de eventos: a de comentários
    // usa as duas colunas, a de eventos usa só o prefixo.
    `CREATE INDEX IF NOT EXISTS idx_eventos_autor ON oportunidade_eventos (autor_id, tipo)`,
    `CREATE INDEX IF NOT EXISTS idx_oport_autor ON oportunidades (criado_por_id)`,
    `CREATE INDEX IF NOT EXISTS idx_pend_autor ON oportunidade_pendencias (criado_por_id)`,
    // `(usuario_id, id DESC)` cobre a contagem e as últimas 15 ações no mesmo
    // índice - o ORDER BY sai de graça, sem passo de ordenação.
    `CREATE INDEX IF NOT EXISTS idx_auditoria_usuario ON auditoria (usuario_id, id DESC)`,
  ];
  for (const sql of indices) { try { await ddl(sql); } catch { /* tabela ainda não existe em algum estado - ignora */ } }


}

// Chaves protegidas: âncoras semânticas do gating público.
const CADASTRO_LOCKED_CHAVES = ['aprovado', 'rejeitado'];

/** Recusa das rotas de gestão de usuários. Mesma resposta na leitura e na escrita. */
const NEGADO_USUARIOS = {
  status: 403,
  body: { error: 'Somente o administrador do sistema gerencia usuários e acessos.' },
} as const;

/**
 * A resposta que uma ação que não existe daria a esta pessoa: 403 do porteiro
 * para quem tem a matriz configurada; para quem pode tudo, a do fim do
 * despacho, que muda com o método. É o que o MCP responde a quem não o tem,
 * para a recusa não ser, ela mesma, o aviso de que há algo ali.
 */
function comoAcaoInexistente(
  permissoes: Awaited<ReturnType<typeof permissoesDoUsuario>>, method: string,
) {
  if (!podeAcao(permissoes, '@inexistente')) return negado(undefined);
  return method === 'GET'
    ? { status: 400, body: { error: 'Unknown action' } }
    : { status: 405, body: { error: 'Method not allowed' } };
}

// ── Quem está no painel ──────────────────────────────────────────────────────
//  A identidade vem do login com o Google (ver _google-auth.ts) e é gravada em
//  `usuarios`. Toda sessão tem dono: a entrada pela senha compartilhada, a
//  única que não tinha, saiu em 28/08/2026. Registros gravados antes disso
//  seguem com o nome que ela carimbava ("Acesso compartilhado"), como texto.

/** A anotação de sessão usada por fora da tela (`auditarForaDaTela`). */
const ACESSO_FORA = 'acesso_fora_da_tela';
const DIA_MS = 24 * 60 * 60 * 1000;

export interface UsuarioAdmin {
  id: string;
  email: string;
  nome: string;
  foto_url: string | null;
  /** Sempre o papel *efetivo* - ver `_papeis.ts`, nunca o cru da coluna. */
  papel: Papel;
  /** Só no cliente que entrou no quadro do projeto dele: não é pessoa do
   *  portal, e alcança só as tarefas daquele projeto (`guardaDoCliente`). */
  cliente?: { projetoId: string };
  /** De onde veio este pedido: uma tela do portal, a IA pelo MCP, ou um
   *  programa usando a sessão da pessoa. Vai para a auditoria. */
  origem?: 'tela' | 'ia' | 'fora';
}

export interface SessaoAdmin {
  token: string;
  usuario: UsuarioAdmin;
  /** O último acesso gravado até aqui, para saber se já é hora de regravar. */
  ultimoAcesso?: string | null;
}

/** Autoria das mudanças que vêm do portal público de aceite, onde quem age é o
 *  sacado e não uma pessoa do painel. */
export const AUTOR_PORTAL = 'Portal de aceite';

/** Tabelas que guardam "quem mexeu por último". União de literais de propósito:
 *  o nome da tabela entra na SQL por interpolação e nunca pode vir de fora. */
export type TabelaComEdicao = 'oportunidades';

/**
 * Carimba "quem mexeu por último". Nunca derruba a ação que a chamou - autoria
 * perdida é ruim, gravação desfeita é pior.
 *
 * `autorNome` nulo é transição sem pessoa (expiração de prazo, rotina): a UI
 * mostra "Sistema", que é o mesmo que ela já faz para linha antiga sem autoria.
 */
export async function marcarEdicao(
  db: Client, tabela: TabelaComEdicao, id: string,
  autorId: string | null, autorNome: string | null, quando: string
): Promise<void> {
  try {
    await db.execute({
      sql: `UPDATE ${tabela} SET atualizado_por_id = ?, atualizado_por_nome = ?, atualizado_em = ? WHERE id = ?`,
      args: [autorId, autorNome, quando, id],
    });
  } catch (err) {
    console.error(`[autoria/${tabela}]`, (err as Error).message);
  }
}

/**
 * Nome de exibição a partir do que o Google devolve. É comum o perfil corporativo
 * trazer um sufixo de empresa ("Fulano de Tal | DUX"), e ele estraga as iniciais e
 * o nome curto - "DUX" viraria o sobrenome. Corta no primeiro separador; hífen
 * fica de fora de propósito, porque existe sobrenome com hífen.
 */
function nomeDeExibicao(nome: string, email: string): string {
  const limpo = String(nome ?? '').split(/[|•·]/)[0].replace(/\s+/g, ' ').trim();
  return limpo || email.split('@')[0];
}

function rowToUsuario(r: Record<string, any>): UsuarioAdmin {
  const email = String(r.email);
  return {
    id: String(r.id),
    email,
    nome: String(r.nome),
    foto_url: r.foto_url != null ? String(r.foto_url) : null,
    // Único ponto onde o papel entra no sistema, e ele passa pelo `papelEfetivo`:
    // o nível de admin sai do e-mail, não da coluna. Uma linha adulterada no
    // banco não vira admin, e o dono do painel é admin mesmo que a coluna esteja
    // atrasada (é o que segura o primeiro acesso, antes do próximo login gravar).
    papel: papelEfetivo(email, r.papel),
  };
}

/**
 * Grava (ou atualiza) o usuário a partir da conta Google já verificada. O e-mail
 * é a identidade; nome e foto são relidos do Google a cada entrada. Desativar a
 * linha (`ativo = 0`) tira o acesso sem depender do Workspace.
 *
 * `accessToken` é o do escopo `profile` que veio junto da entrada. Serve para
 * buscar a foto quando o ID token não trouxe `picture`, que é o caso do
 * Workspace daqui.
 */
/**
 * O e-mail foi convidado e continua valendo?
 *
 * É a pergunta que a entrada faz quando a conta não é do domínio da casa. Só
 * responde sim para linha marcada como convidada e ativa - desligar o acesso no
 * painel basta para barrar a próxima entrada.
 */

// ── Cofre de senhas: o código que vai por e-mail ─────────────────────────────
//
//  Guardar é livre; ver pede uma segunda prova de identidade, no canal que a
//  casa já controla. Quem tomou a sessão do navegador não tem a caixa de
//  entrada, e é essa distância que o código cobre.

/** Quanto tempo o código vale. Três minutos: o bastante para trocar de janela e
 *  copiar, curto o bastante para um código esquecido na caixa não servir depois. */
const COFRE_TOKEN_MINUTOS = 3;
/** Quanto tempo o cofre fica aberto depois do código conferido. */
const COFRE_ABERTO_MINUTOS = 10;
/** Quantos erros o mesmo código aguenta. Seis dígitos em três minutos são
 *  adivinháveis por força bruta; com teto, não são. */
const COFRE_TENTATIVAS = 5;

const hashDoCodigo = (codigo: string) => createHash('sha256').update(codigo).digest('hex');

/** Seis dígitos, sorteados sem viés: o resto de um byte por 10 favorece os
 *  primeiros algarismos, e aqui o sorteio é a única coisa que segura a porta. */
function sortearCodigoDoCofre(): string {
  let saida = '';
  while (saida.length < 6) {
    for (const b of randomBytes(6)) {
      if (b < 250 && saida.length < 6) saida += String(b % 10);
    }
  }
  return saida;
}

/** Até quando o cofre está aberto para esta pessoa, ou `null` se está trancado.
 *  É a única resposta que libera conteúdo, e ela vem do banco - a tela não opina. */
async function cofreAbertoAte(db: Client, usuarioId: string | undefined): Promise<string | null> {
  if (!usuarioId) return null;
  const r = await db.execute({
    sql: `SELECT liberado_ate FROM cofre_tokens
          WHERE usuario_id = ? AND liberado_ate IS NOT NULL AND liberado_ate > ?
          ORDER BY id DESC LIMIT 1`,
    args: [usuarioId, new Date().toISOString()],
  });
  return r.rows[0]?.liberado_ate != null ? String(r.rows[0].liberado_ate) : null;
}

// ── Senha do convidado ───────────────────────────────────────────────────────
//
//  Quem tem e-mail da casa entra pelo Google e ponto. O convidado - um cliente,
//  um parceiro - nem sempre tem conta Google, e para ele existe esta segunda
//  porta: e-mail e senha, criados por quem convidou.
//
//  A senha nunca é guardada. O que fica na linha é `scrypt$sal$hash`, com sal
//  próprio por pessoa: duas pessoas com a mesma senha têm hashes diferentes, e
//  um vazamento da tabela não devolve as senhas.

/** Custo do scrypt. O padrão do Node, que leva ~100ms por conferência - tempo
 *  de sobra para uma entrada, e caro o suficiente para quem tenta adivinhar. */
const SCRYPT_N = 16384;
const SCRYPT_BYTES = 64;

function derivar(senha: string, sal: Buffer): Promise<Buffer> {
  return new Promise((ok, erro) => {
    scrypt(senha.normalize('NFKC'), sal, SCRYPT_BYTES, { N: SCRYPT_N }, (e, chave) => {
      if (e) erro(e); else ok(chave);
    });
  });
}

/** O tamanho mínimo. Curto demais não protege nem contra chute de terceiro. */
export const SENHA_MINIMA = 8;

/** Uma senha sorteada aqui, e não na tela: a senha que vai por e-mail nunca
 *  passa pelo navegador de quem clicou - ele pede o envio, e é só. Sem letra
 *  parecida com número (l, I, O, 0), porque alguém vai digitá-la à mão. */
export function sortearSenha(tamanho = 14): string {
  const alfabeto = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(tamanho);
  return Array.from(bytes, b => alfabeto[b % alfabeto.length]).join('');
}

export async function criarHashSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const chave = await derivar(senha, sal);
  return `scrypt$${sal.toString('hex')}$${chave.toString('hex')}`;
}

/** Confere a senha contra o hash guardado, sem vazar tempo: a comparação é
 *  constante, senão o próprio relógio diria quantos bytes acertaram. */
export async function conferirSenha(senha: string, guardado: string | null): Promise<boolean> {
  if (!guardado) return false;
  const [algo, salHex, chaveHex] = guardado.split('$');
  if (algo !== 'scrypt' || !salHex || !chaveHex) return false;
  try {
    const esperado = Buffer.from(chaveHex, 'hex');
    const veio = await derivar(senha, Buffer.from(salHex, 'hex'));
    return esperado.length === veio.length && timingSafeEqual(esperado, veio);
  } catch {
    return false;
  }
}

// ── O link de criar a própria senha ─────────────────────────────────────────
//
//  O que viaja por e-mail é um endereço com um token grande e aleatório. Aqui
//  fica só o hash dele: a tabela não permite remontar o link, do mesmo jeito
//  que a coluna de senha não permite remontar a senha.
//
//  O token vale 24 horas e uma vez só. E a checagem de quem ele é acontece no
//  resgate, não na criação: se a pessoa perdeu o acesso no meio do caminho, o
//  link deixa de abrir.

/** Quanto tempo o convite fica de pé. Curto porque é um caminho de acesso
 *  esperando ser usado - e longo o bastante para caber um fim de semana. */
const TOKEN_SENHA_HORAS = 24;

const hashDoToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Cria o convite e devolve o token cru - a única vez em que ele existe fora
 *  do e-mail. Convites anteriores da mesma pessoa morrem aqui: dois links
 *  vivos são duas portas, e só uma delas foi pedida. */
export async function criarTokenSenha(
  db: Client, usuarioId: string, criadoPor: string | null,
): Promise<string> {
  await ensureAdminSchema(db);
  await db.execute({
    sql: 'DELETE FROM senha_tokens WHERE usuario_id = ? AND usado_em IS NULL',
    args: [usuarioId],
  });
  const token = randomBytes(32).toString('base64url');
  const agora = new Date();
  await db.execute({
    sql: `INSERT INTO senha_tokens (usuario_id, token_hash, criado_em, expira_em, criado_por)
          VALUES (?, ?, ?, ?, ?)`,
    args: [
      usuarioId,
      hashDoToken(token),
      agora.toISOString(),
      new Date(agora.getTime() + TOKEN_SENHA_HORAS * 3600_000).toISOString(),
      criadoPor,
    ],
  });
  return token;
}

/** De quem é o convite, se ele ainda vale. Devolve `null` para token
 *  inexistente, expirado, já usado ou de alguém que perdeu o acesso - sem
 *  distinguir entre os casos para fora. */
export async function donoDoTokenSenha(
  db: Client, token: string,
): Promise<{ id: string; nome: string; email: string } | null> {
  await ensureAdminSchema(db);
  if (!token) return null;
  const r = await db.execute({
    sql: `SELECT t.id, t.expira_em, t.usado_em, u.id AS usuario_id, u.nome, u.email, u.ativo, u.convidado
          FROM senha_tokens t
          JOIN usuarios u ON u.id = t.usuario_id
          WHERE t.token_hash = ?
          LIMIT 1`,
    args: [hashDoToken(token)],
  });
  const linha = r.rows[0] as Record<string, any> | undefined;
  if (!linha) return null;
  if (linha.usado_em) return null;
  if (String(linha.expira_em) <= new Date().toISOString()) return null;
  // A elegibilidade é conferida agora, e não quando o link foi criado: acesso
  // removido no meio do caminho fecha a porta.
  if (Number(linha.ativo) !== 1 || Number(linha.convidado) !== 1) return null;
  return { id: String(linha.usuario_id), nome: String(linha.nome), email: String(linha.email) };
}

/** Gasta o convite e grava a senha que a pessoa escolheu. Devolve o usuário,
 *  para quem chamou poder abrir a sessão dele em seguida. */
export async function usarTokenSenha(
  db: Client, token: string, senha: string,
): Promise<{ ok: true; usuario: UsuarioAdmin } | { ok: false; erro: string }> {
  const dono = await donoDoTokenSenha(db, token);
  if (!dono) return { ok: false, erro: 'Este link não vale mais. Peça um novo ao time.' };
  if (senha.length < SENHA_MINIMA) {
    return { ok: false, erro: `A senha precisa de ao menos ${SENHA_MINIMA} caracteres.` };
  }
  const agora = new Date().toISOString();
  // Marca primeiro, e só grava a senha se a marca pegou: dois cliques ao mesmo
  // tempo no mesmo link não podem virar duas gravações.
  const gasto = await db.execute({
    sql: 'UPDATE senha_tokens SET usado_em = ? WHERE token_hash = ? AND usado_em IS NULL',
    args: [agora, hashDoToken(token)],
  });
  if ((gasto.rowsAffected ?? 0) === 0) {
    return { ok: false, erro: 'Este link já foi usado. Peça um novo ao time.' };
  }
  await db.execute({
    sql: 'UPDATE usuarios SET senha_hash = ? WHERE id = ?',
    args: [await criarHashSenha(senha), dono.id],
  });
  // Senha nova fecha as sessões antigas daquela pessoa - inclusive as de quem
  // porventura estivesse entrando com a senha anterior.
  await db.execute({ sql: 'DELETE FROM admin_sessions WHERE usuario_id = ?', args: [dono.id] });
  const r = await db.execute({
    sql: 'SELECT id, email, nome, foto_url, papel FROM usuarios WHERE id = ?', args: [dono.id],
  });
  const u = r.rows[0] as Record<string, any>;
  return {
    ok: true,
    usuario: {
      id: String(u.id),
      email: String(u.email),
      nome: String(u.nome),
      foto_url: u.foto_url != null ? String(u.foto_url) : null,
      papel: papelEfetivo(String(u.email), u.papel),
    },
  };
}

/** Quem entra por e-mail e senha. Só convidado ativo com senha definida - e a
 *  recusa é sempre a mesma, sem dizer se o que falhou foi o e-mail ou a senha. */
export async function usuarioPorSenha(
  db: Client, email: string, senha: string,
): Promise<UsuarioAdmin | null> {
  await ensureAdminSchema(db);
  const r = await db.execute({
    sql: `SELECT id, email, nome, foto_url, papel, ativo, senha_hash
          FROM usuarios
          WHERE email = ? AND ativo = 1 AND convidado = 1
          LIMIT 1`,
    args: [email.trim().toLowerCase()],
  });
  const linha = r.rows[0] as Record<string, any> | undefined;
  if (!linha) return null;
  if (!await conferirSenha(senha, linha.senha_hash != null ? String(linha.senha_hash) : null)) {
    return null;
  }
  const agora = new Date().toISOString();
  await db.execute({
    sql: 'UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?',
    args: [agora, String(linha.id)],
  });
  return {
    id: String(linha.id),
    email: String(linha.email),
    nome: String(linha.nome),
    foto_url: linha.foto_url != null ? String(linha.foto_url) : null,
    papel: papelEfetivo(String(linha.email), linha.papel),
  };
}

export async function usuarioConvidadoAtivo(db: Client, email: string): Promise<boolean> {
  await ensureAdminSchema(db);
  const r = await db.execute({
    sql: `SELECT 1 FROM usuarios
          WHERE email = ? AND ativo = 1 AND convidado = 1
          LIMIT 1`,
    args: [email.trim().toLowerCase()],
  });
  return r.rows.length > 0;
}

export async function upsertUsuarioGoogle(
  db: Client,
  conta: { email: string; nome: string; foto: string | null },
  accessToken?: string | null
): Promise<UsuarioAdmin> {
  await ensureAdminSchema(db);
  const email = conta.email.toLowerCase();
  const agora = new Date().toISOString();

  // Falhar aqui não pode derrubar a entrada: sem foto o avatar cai nas iniciais
  // e a próxima entrada tenta de novo.
  let foto = conta.foto;
  if (!foto && accessToken) {
    try {
      foto = await fotoDoPerfilGoogle(accessToken, email);
    } catch (err) {
      console.warn('[upsertUsuarioGoogle] foto do Google:', (err as Error).message);
    }
  }

  // O papel gravado é acertado a cada entrada: e-mail de admin vira 'admin' e
  // qualquer outra linha que esteja com 'admin' desce para 'master'. Quem manda
  // continua sendo o `papelEfetivo`; isso aqui só mantém a coluna coerente com
  // ele, para a tela de gestão não mostrar um nível que não vale.
  await db.execute({
    sql: `INSERT INTO usuarios (id, email, nome, foto_url, papel, ativo, criado_em, ultimo_acesso)
          VALUES (?, ?, ?, ?, ?, 1, ?, ?)
          ON CONFLICT(email) DO UPDATE SET
            nome = excluded.nome,
            -- COALESCE, e não sobrescrita: entrada que veio sem foto (Google fora
            -- do ar, escopo negado) não pode apagar a que já estava gravada.
            foto_url = COALESCE(excluded.foto_url, usuarios.foto_url),
            papel = CASE
                      WHEN usuarios.email = ? THEN 'admin'
                      WHEN usuarios.papel = 'admin' THEN 'master'
                      ELSE usuarios.papel
                    END,
            ultimo_acesso = excluded.ultimo_acesso`,
    args: [
      randomUUID(), email, nomeDeExibicao(conta.nome, email), foto,
      papelEfetivo(email, 'membro'), agora, agora,
      // Quem está entrando, quando é admin; senão nada casa. Os admins agora
      // são uma lista, e comparar com o e-mail do dono rebaixaria os outros.
      ehEmailAdmin(email) ? email : '',
    ],
  });
  const res = await db.execute({
    sql: 'SELECT id, email, nome, foto_url, papel, ativo FROM usuarios WHERE email = ?',
    args: [email],
  });
  const row = res.rows[0] as Record<string, any> | undefined;
  if (!row) throw new Error('usuário não gravado');
  if (!Number(row.ativo)) throw new Error(`usuário desativado: ${email}`);
  return rowToUsuario(row);
}

const PEOPLE_API = 'https://people.googleapis.com/v1/people/me?personFields=photos,emailAddresses';

/**
 * Foto do perfil do próprio usuário, lida na People API com o access token da
 * entrada. Serve para o Workspace que não expõe a claim `picture` no ID token:
 * como aqui é a pessoa pedindo o dado dela mesma, a política de visibilidade do
 * diretório não se aplica.
 *
 * O access token vem do navegador, então nada dele é confiável: a resposta só
 * vale se o e-mail do dono do token bater com o da sessão (senão dava para
 * colar a foto de outra conta no seu usuário), e a URL tem que ser do domínio
 * de imagens do Google. Devolve null quando a conta só tem o monograma gerado.
 */
async function fotoDoPerfilGoogle(accessToken: string, emailSessao: string): Promise<string | null> {
  const res = await fetch(PEOPLE_API, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`People API respondeu ${res.status}`);
  const dados = await res.json() as {
    photos?: Array<{ url?: string; default?: boolean; metadata?: { primary?: boolean } }>;
    emailAddresses?: Array<{ value?: string }>;
  };

  const emails = (dados.emailAddresses ?? []).map(e => String(e.value ?? '').toLowerCase());
  if (!emails.includes(emailSessao.toLowerCase())) throw new Error('token de outra conta Google');

  // `default: true` é o monograma que o Google desenha para quem não tem foto -
  // não adianta gravar, as nossas iniciais fazem o mesmo e herdam o tema.
  const fotos = (dados.photos ?? []).filter(f => typeof f.url === 'string' && !f.default);
  const url = (fotos.find(f => f.metadata?.primary) ?? fotos[0])?.url;
  if (!url) return null;

  const host = new URL(url).hostname;
  if (!host.endsWith('.googleusercontent.com')) throw new Error(`host inesperado: ${host}`);
  // Tamanho normalizado: a People API devolve com sufixo variável (=s100).
  return `${url.replace(/=s\d+(-c)?$/, '')}=s96-c`;
}

/**
 * Quanto tempo uma sessão sobrevive sem ser usada. A janela anda para frente a
 * cada uso (ver `renovarSessao`), então quem abre o painel toda semana quase
 * nunca precisa entrar de novo. Eram trinta dias até 12/2026: tempo demais para
 * uma sessão esquecida num computador emprestado continuar abrindo a porta.
 */
const SESSAO_OCIOSA_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Teto absoluto, contado da entrada e independente de uso. Sem ele a janela
 * deslizante nunca fecharia, e uma aba esquecida aberta valeria para sempre.
 */
export const SESSAO_MAXIMA_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Passo da renovação. Renovar a cada requisição somaria uma escrita no banco em
 * toda chamada de API; adiar em uma hora não muda nada para quem está usando.
 */
const RENOVAR_APOS_MS = 60 * 60 * 1000;

/**
 * Janela de "está no painel agora", usada na tela de usuários. Tem de ser maior
 * que o passo da renovação, senão quem está usando pisca para fora da lista no
 * intervalo entre duas renovações.
 */
const SESSAO_ATIVA_MS = 2 * 60 * 60 * 1000;

/** Passo do "último acesso": a tela de Usuários mostra minutos, e uma escrita a
 *  cada requisição não diria nada a mais. */
const MARCAR_ACESSO_APOS_MS = 5 * 60 * 1000;

/**
 * Marca que a pessoa está usando o portal. Antes só o login gravava esta data,
 * e como a sessão dura dias, quem usava todo dia aparecia com o acesso velho.
 * Silenciosa, como a renovação: um UPDATE que falha não derruba quem trabalha.
 */
export async function marcarAcesso(db: Client, sessao: SessaoAdmin): Promise<void> {
  const antes = Date.parse(String(sessao.ultimoAcesso ?? ''));
  if (Number.isFinite(antes) && Date.now() - antes < MARCAR_ACESSO_APOS_MS) return;
  await db.execute({
    sql: 'UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?',
    args: [new Date().toISOString(), sessao.usuario.id],
  }).catch(() => { /* fica a data anterior */ });
}

/** O banco guarda só o resumo do token: quem lê a tabela não ganha sessão
 *  nenhuma. O prefixo separa a sessão de agora da antiga, gravada em claro. */
const PREFIXO_DO_RESUMO = 'h:';
const ehTokenNovo = (token: string) => /^[0-9a-f]{64}$/.test(token);
const chaveDaSessao = (token: string) =>
  (ehTokenNovo(token) ? PREFIXO_DO_RESUMO + createHash('sha256').update(token).digest('hex') : token);

/**
 * Até quando a sessão aberta antes do cookie ainda vale pelo cabeçalho. O
 * portal troca sozinho a de quem abre a tela (`renovarPeloCookie`); depois deste
 * dia, quem não abriu entra de novo, e o token copiado do navegador morre.
 */
const SESSOES_ANTIGAS_ATE = '2026-12-23T03:00:00.000Z';
/** O que resta à sessão antiga depois da troca: o dia de trabalho de outra aba
 *  que ainda não recarregou. */
const SOBRA_DA_ANTIGA_MS = 12 * 60 * 60 * 1000;

/** Abre uma sessão e devolve o token, que só existe aqui e no cookie. `desde` é
 *  a entrada original, quando esta continua outra: o teto conta dela. */
export async function abrirSessao(db: Client, usuarioId: string, desde?: string): Promise<string> {
  await ensureAdminSchema(db);
  const token = randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  const nasceu = Date.parse(desde ?? now);
  const exp = new Date(Math.min(Date.now() + SESSAO_OCIOSA_MS, nasceu + SESSAO_MAXIMA_MS)).toISOString();
  await db.execute({ sql: 'DELETE FROM admin_sessions WHERE expires_at <= ?', args: [now] });
  await db.execute({
    sql: `INSERT INTO admin_sessions (token, created_at, expires_at, usuario_id, visto_em)
          VALUES (?, ?, ?, ?, ?)`,
    args: [chaveDaSessao(token), new Date(nasceu).toISOString(), exp, usuarioId, now],
  });
  return token;
}

/** A sessão antiga continuada numa de cookie. Nulo quando ela já não vale, ou
 *  quando a entrada passou do teto: aí a pessoa entra de novo. */
export async function renovarPeloCookie(db: Client, antigo: string): Promise<string | null> {
  const sessao = await getAdminSession(db, antigo);
  if (!sessao) return null;
  const r = await db.execute({ sql: 'SELECT created_at FROM admin_sessions WHERE token = ?', args: [antigo] });
  const desde = String(r.rows[0]?.created_at ?? '');
  if (!(Date.parse(desde) + SESSAO_MAXIMA_MS > Date.now())) return null;
  const token = await abrirSessao(db, sessao.usuario.id, desde);
  await db.execute({
    sql: 'UPDATE admin_sessions SET expires_at = MIN(expires_at, ?) WHERE token = ?',
    args: [new Date(Date.now() + SOBRA_DA_ANTIGA_MS).toISOString(), antigo],
  });
  return token;
}

/**
 * Empurra a validade da sessão para frente enquanto ela está em uso, sem passar
 * do teto absoluto. Silenciosa de propósito: se a escrita falhar, a sessão
 * segue valendo até a validade que já tinha - derrubar quem está trabalhando
 * por causa de um UPDATE seria pior do que renovar uma hora mais tarde.
 */
async function renovarSessao(db: Client, token: string, row: Record<string, any>): Promise<void> {
  // A antiga está de saída: renovar desfaria o prazo dela.
  if (!ehTokenNovo(token)) return;
  const agora = Date.now();
  const visto = Date.parse(String(row.visto_em ?? row.created_at ?? ''));
  if (Number.isFinite(visto) && agora - visto < RENOVAR_APOS_MS) return;

  const nascimento = Date.parse(String(row.created_at ?? ''));
  const teto = Number.isFinite(nascimento) ? nascimento + SESSAO_MAXIMA_MS : agora + SESSAO_OCIOSA_MS;
  const nova = new Date(Math.min(agora + SESSAO_OCIOSA_MS, teto)).toISOString();
  try {
    await db.execute({
      sql: 'UPDATE admin_sessions SET expires_at = ?, visto_em = ? WHERE token = ?',
      args: [nova, new Date(agora).toISOString(), chaveDaSessao(token)],
    });
  } catch { /* a sessão continua valendo com a validade anterior */ }
}

/**
 * Sessão viva com o dono, ou null. Usuário desativado depois de entrar perde o
 * acesso na requisição seguinte - a sessão deixa de valer, não vira anônima.
 *
 * `emUso` falso é a página perguntando sozinha: confere, e não renova.
 */
export async function getAdminSession(db: Client, token: string, emUso = true): Promise<SessaoAdmin | null> {
  await ensureAdminSchema(db);
  const now = new Date().toISOString();
  // Nem o resumo guardado no banco serve de token, nem a antiga passa do prazo.
  if (!ehTokenNovo(token) && (token.startsWith(PREFIXO_DO_RESUMO) || now > SESSOES_ANTIGAS_ATE)) return null;
  const res = await db.execute({
    sql: `SELECT s.token, s.usuario_id, s.created_at, s.visto_em,
                 u.id, u.email, u.nome, u.foto_url, u.papel, u.ativo, u.ultimo_acesso
          FROM admin_sessions s
          LEFT JOIN usuarios u ON u.id = s.usuario_id
          WHERE s.token = ? AND s.expires_at > ?`,
    args: [chaveDaSessao(token), now],
  });
  const row = res.rows[0] as Record<string, any> | undefined;
  if (!row) return null;
  // Sessão sem dono não vale mais nada: só a senha compartilhada criava dessas,
  // e ela foi removida em 28/08/2026. As que ainda estavam abertas caem aqui, na
  // requisição seguinte, em vez de seguirem gravando anônimo até expirar. É esta
  // linha que garante que não existe escrita sem pessoa - não a ausência do
  // formulário na tela.
  if (row.usuario_id == null) return null;
  if (row.id == null || !Number(row.ativo)) return null;
  // Sessão boa e em uso: a validade anda para frente.
  if (emUso) await renovarSessao(db, token, row);
  return {
    token, usuario: rowToUsuario(row),
    ultimoAcesso: row.ultimo_acesso != null ? String(row.ultimo_acesso) : null,
  };
}

/**
 * Trilha de auditoria. Nunca derruba a requisição: o registro é importante, mas
 * não ao ponto de desfazer uma ação que já deu certo por causa dele.
 */
/** O segredo como o porteiro precisa dele: o título, se é pessoal e de quem.
 *  Nulo quando não existe - ou quando existe mas é pessoal de outra pessoa,
 *  que para quem pergunta dá no mesmo. Responder "existe, mas não é seu"
 *  contaria que ele existe. */
async function segredoVisivel(db: Client, id: string, usuario?: UsuarioAdmin | null)
  : Promise<{ titulo: string; pessoal: boolean; donoId: string | null } | null> {
  const r = await db.execute({
    sql: 'SELECT titulo, visibilidade, criado_por_id FROM cofre_segredos WHERE id = ?', args: [id],
  });
  const s = r.rows[0];
  if (!s) return null;
  const pessoal = String(s.visibilidade ?? '') === 'so_eu';
  const donoId = s.criado_por_id != null ? String(s.criado_por_id) : null;
  if (pessoal && (!usuario?.id || donoId !== usuario.id)) return null;
  return { titulo: String(s.titulo), pessoal, donoId };
}

/** Uma linha no registro do cofre. Falhar aqui não derruba o gesto: o registro
 *  é apoio, e quem pediu a senha já passou pelo porteiro. */
async function registrarNoCofre(db: Client, usuario: UsuarioAdmin, acao: string,
  segredo?: { id: string; titulo: string; pessoal: boolean; donoId: string | null } | null, detalhe?: string) {
  try {
    await db.execute({
      sql: `INSERT INTO cofre_acessos
              (acao, segredo_id, segredo_titulo, pessoal, dono_id, detalhe,
               usuario_id, usuario_nome, usuario_email, criado_em)
            VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [
        acao, segredo?.id ?? null, segredo?.titulo ?? null, segredo?.pessoal ? 1 : 0,
        segredo?.donoId ?? null, detalhe ?? null,
        usuario.id, usuario.nome, usuario.email,
        new Date().toISOString(),
      ],
    });
  } catch (err) {
    console.error('[cofre] registro:', acao, (err as Error).message);
  }
}

export async function registrarAuditoria(
  db: Client,
  usuario: UsuarioAdmin,
  acao: string,
  alvo?: string | null
): Promise<void> {
  try {
    await db.execute({
      sql: 'INSERT INTO auditoria (usuario_id, usuario_nome, usuario_email, acao, alvo, criado_em, origem) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [
        usuario.id,
        usuario.nome,
        usuario.email,
        acao,
        alvo ?? null,
        new Date().toISOString(),
        usuario.origem ?? null,
      ],
    });
  } catch (err) {
    console.error('[auditoria]', acao, (err as Error).message);
  }
}

/** Quem já foi anotado hoje por esta instância: a conferência no banco não
 *  precisa se repetir a cada pedido de um programa que faz centenas. */
const foraAnotados = new Map<string, number>();

/**
 * A sessão usada por fora da tela, anotada uma vez por dia por pessoa. É o único
 * registro de quem só lê: a auditoria das ações guarda o que é escrito.
 */
export async function auditarForaDaTela(db: Client, usuario: UsuarioAdmin, programa: string): Promise<void> {
  const agora = Date.now();
  if (agora - (foraAnotados.get(usuario.id) ?? 0) < DIA_MS) return;
  foraAnotados.set(usuario.id, agora);
  try {
    const ja = await db.execute({
      sql: 'SELECT 1 FROM auditoria WHERE usuario_id = ? AND acao = ? AND criado_em > ? LIMIT 1',
      args: [usuario.id, ACESSO_FORA, new Date(agora - DIA_MS).toISOString()],
    });
    if (!ja.rows.length) await registrarAuditoria(db, usuario, ACESSO_FORA, programa.slice(0, 120) || 'Programa sem nome');
  } catch { /* o registro não derruba o pedido */ }
}

export async function deleteAdminSession(db: Client, token: string): Promise<void> {
  await db.execute({ sql: 'DELETE FROM admin_sessions WHERE token = ?', args: [chaveDaSessao(token)] });
}

const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_MAX = 5;

export async function checkLoginRateLimit(db: Client, ip: string): Promise<boolean> {
  await ensureAdminSchema(db);
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
  // Clean up old attempts opportunistically
  await db.execute({ sql: 'DELETE FROM login_attempts WHERE attempted_at <= ?', args: [since] });
  const res = await db.execute({
    sql: 'SELECT COUNT(*) as c FROM login_attempts WHERE ip = ? AND attempted_at > ?',
    args: [ip, since],
  });
  return Number(res.rows[0].c) >= RATE_MAX;
}

export async function recordFailedLogin(db: Client, ip: string): Promise<void> {
  await db.execute({
    sql: 'INSERT INTO login_attempts (ip, attempted_at) VALUES (?, ?)',
    args: [ip, new Date().toISOString()],
  });
}

export async function clearLoginAttempts(db: Client, ip: string): Promise<void> {
  await db.execute({ sql: 'DELETE FROM login_attempts WHERE ip = ?', args: [ip] });
}

/**
 * Etapa de entrada do pipeline de oportunidades: a marcada com `is_entrada` nas
 * Configurações → Etapas. Sem marcação (ou se a etapa marcada foi excluída),
 * cai na primeira etapa ativa por ordem - o comportamento antigo.
 */
export async function getEntryStatusId(db: Client): Promise<number | null> {
  const marked = await db.execute(
    `SELECT id FROM status_configs WHERE ativo = 1 AND is_entrada = 1 ORDER BY ordem ASC LIMIT 1`
  );
  if (marked.rows.length > 0) return Number(marked.rows[0].id);
  const first = await db.execute(
    `SELECT id FROM status_configs WHERE ativo = 1 ORDER BY ordem ASC LIMIT 1`
  );
  return first.rows.length > 0 ? Number(first.rows[0].id) : null;
}

export async function healOrphanedCards(db: Client) {
  try {
    const targetId = await getEntryStatusId(db);
    if (targetId === null) return;
    const now = new Date().toISOString();
    const orphans = await db.execute(`
      SELECT s.id
      FROM oportunidades s
      INNER JOIN (
        SELECT e.oportunidade_id, e.status_id
        FROM oportunidade_eventos e
        WHERE e.tipo = 'status_change'
          AND e.id = (
            SELECT MAX(e2.id) FROM oportunidade_eventos e2
            WHERE e2.oportunidade_id = e.oportunidade_id AND e2.tipo = 'status_change'
          )
      ) curr ON curr.oportunidade_id = s.id
      LEFT JOIN status_configs sc ON sc.id = curr.status_id AND sc.ativo = 1
      WHERE sc.id IS NULL
    `);
    for (const row of orphans.rows) {
      await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em)
              VALUES (?, 'status_change', ?, 'Reagrupado após exclusão de etapa', ?)`,
        args: [row.id, targetId, now],
      });
    }
  } catch (_) { /* non-fatal */ }
}

/**
 * A inscrição recém-criada, já com nome e e-mail resolvidos.
 *
 * A tabela guarda só `usuario_id`; a UI precisa do nome para desenhar a linha
 * sem uma segunda ida ao servidor.
 */
async function inscritoCriado(db: Client, id: number, usuarioId: string) {
  const u = await db.execute({
    sql: 'SELECT nome, email, foto_url FROM usuarios WHERE id = ?', args: [usuarioId],
  });
  const row = u.rows[0];
  return {
    id,
    usuario_id: usuarioId,
    usuario_nome: String(row?.nome ?? ''),
    usuario_email: String(row?.email ?? ''),
    // A foto vai junto: sem ela o chip recém-criado nasceria com a inicial e só
    // ganharia o rosto no recarregamento seguinte.
    usuario_foto: (row?.foto_url as string | null) ?? null,
  };
}


async function notifyMentions(texto: string, oportunidadeId: string, db: Client, ids: string[] = []) {
  // O ponto faz parte do apelido ("guilherme.zaidan"), então [\w.]+ e não \w+.
  const apelidos = [...new Set((texto.match(/@([\w.]+)/g) ?? []).map(m => m.slice(1)))];
  if (apelidos.length === 0 && ids.length === 0) return;

  const sol = await db.execute({
    sql: 'SELECT empresa FROM oportunidades WHERE id = ?',
    args: [oportunidadeId],
  });
  const nomeSol = String(sol.rows[0]?.empresa ?? oportunidadeId);

  // Quem a tela marcou pela lista: o id é o que segura a ligação quando alguém
  // muda de nome, e não depende de o apelido casar com a parte local do e-mail.
  const porId = ids.length > 0 ? await db.execute({
    sql: `SELECT email, nome FROM usuarios WHERE ativo = 1
          AND id IN (${ids.map(() => '?').join(',')})`,
    args: ids,
  }) : null;
  const avisados = new Set<string>();
  for (const linha of porId?.rows ?? []) {
    const email = String(linha.email);
    if (avisados.has(email.toLowerCase())) continue;
    avisados.add(email.toLowerCase());
    notifyEmail(db, email, 'Você foi mencionado em um comentário',
      corpoDeMencao(nomeSol, texto), 'mencao',
      { previa: texto, rodape: 'Você recebe este aviso porque foi citado no comentário.' });
  }

  for (const apelido of apelidos) {
    // O apelido casa com a parte local do e-mail: @guilherme.zaidan encontra
    // guilherme.zaidan@dominio. É o mesmo critério que a UI usa para sugerir.
    const u = await db.execute({
      sql: 'SELECT email, nome FROM usuarios WHERE ativo = 1 AND lower(email) LIKE ? LIMIT 1',
      args: [`${apelido.toLowerCase()}@%`],
    });
    const dest = u.rows[0];
    if (!dest) { console.warn('[mention-notify] sem usuário para o apelido:', apelido); continue; }
    // Já avisado pelo id: o mesmo comentário não manda dois e-mails.
    if (avisados.has(String(dest.email).toLowerCase())) continue;
    avisados.add(String(dest.email).toLowerCase());
    notifyEmail(db, String(dest.email), 'Você foi mencionado em um comentário',
      corpoDeMencao(nomeSol, texto), 'mencao',
      { previa: texto, rodape: 'Você recebe este aviso porque foi citado no comentário.' });
  }
}

async function notifyStageMentions(texto: string, oportunidadeId: string, db: Client) {
  const stageNames = [...new Set((texto.match(/#\[([^\]]+)\]/g) ?? []).map(m => m.slice(2, -1)))];
  if (stageNames.length === 0) return;

  console.log('[stage-notify] stage mentions detected:', stageNames);

  const sol = await db.execute({
    sql: 'SELECT empresa FROM oportunidades WHERE id = ?',
    args: [oportunidadeId],
  });
  const nomeSol = String(sol.rows[0]?.empresa ?? oportunidadeId);

  for (const stageName of stageNames) {
    const statusResult = await db.execute({
      sql: 'SELECT id FROM status_configs WHERE nome = ? AND ativo = 1 LIMIT 1',
      args: [stageName],
    });
    if (statusResult.rows.length === 0) { console.warn('[stage-notify] no status found for:', stageName); continue; }
    const statusId = statusResult.rows[0].id;

    const inscritos = await emailsDosInscritos(db, 'status_notificacoes', { coluna: 'status_id', valor: statusId });
    if (inscritos.length === 0) { console.log('[stage-notify] sem inscritos na etapa:', stageName); continue; }

    for (const dest of inscritos) {
      notifyEmail(db, dest.email, `A etapa "${stageName}" foi mencionada em um comentário`,
        corpoDeMencao(nomeSol, texto), 'mencao',
        { previa: texto, rodape: `Você recebe este aviso porque acompanha a etapa "${stageName}".` });
    }
  }
}

/** Os três avisos de menção dizem a mesma coisa - em que oportunidade, e o que
 *  foi escrito -, e o que muda entre eles é só o assunto e a razão no rodapé. */
function corpoDeMencao(oportunidade: string, texto: string): string {
  return fichaEmail([['Oportunidade', oportunidade]]) + citacaoEmail(texto);
}

/**
 * O comentário como se lê fora da conversa: no e-mail e na prévia do inbox.
 *
 * A marcação `@[Nome](id)` vira só o nome, e as marcas leves da escrita
 * (`**negrito**`, `*itálico*`, `__sublinhado__`) saem, ficando o texto: nenhum
 * dos dois lugares desenha formatação, e os asteriscos à vista leriam como
 * erro. O item de lista vira um ponto. A regra das marcas é a de
 * `src/lib/marcacao`; aqui só se desfaz a escrita dela.
 */
function comentarioLido(bruto: unknown): string {
  return String(bruto ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/@\[([^\]]+)\]\([^)]+\)/g, '@$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1$2')
    .replace(/^\s*-\s+/gm, '\u2022 ')
    .trim();
}

/**
 * Avisa por e-mail quem foi marcado num comentário de tarefa.
 *
 * O balão do portal já acende para quem está com ele aberto; o e-mail alcança
 * quem não está - que é justamente o caso de quem foi chamado para responder
 * alguma coisa. É o mesmo par que a mudança de etapa já usava, e o mesmo que o
 * comentário de oportunidade já fazia: a tarefa era a única conversa que
 * avisava só por dentro.
 *
 * Três recusas, todas de propósito:
 *  - quem escreveu não recebe aviso do próprio comentário;
 *  - quem não enxerga a tarefa não recebe o texto dela, ainda que marcado - o
 *    corte de equipe vale para o e-mail como vale para a tela;
 *  - sem e-mail cadastrado não há o que mandar.
 *
 * Falhar aqui nunca derruba o comentário: o envio é efeito colateral, e o
 * comentário já está gravado quando esta função roda.
 */
async function avisarMencionados(
  db: Client,
  marcados: Record<string, unknown>[],
  dados: { tarefaId: number; texto: string; autorId: string | null; autorNome: string },
): Promise<void> {
  const destinos = marcados.filter(m => String(m.id) !== String(dados.autorId ?? '') && m.email);
  if (destinos.length === 0) return;
  try {
    const t = await db.execute({
      sql: `SELECT t.titulo, p.nome AS projeto FROM projeto_tarefas t
            JOIN projetos p ON p.id = t.projeto_id
            WHERE t.id = ?`,
      args: [dados.tarefaId],
    });
    const titulo = String(t.rows[0]?.titulo ?? 'Tarefa');
    const projeto = String(t.rows[0]?.projeto ?? '-');
    // O texto do comentário guarda a marcação como `@[Nome](id)`. No e-mail ela
    // vira só o nome, que é o que quem escreveu leu na tela.
    const lido = comentarioLido(dados.texto);
    const link = `${enderecoDoPortal()}/tarefas/${dados.tarefaId}`;
    const corpo = fichaEmail([
      ['Tarefa', titulo],
      ['Projeto', projeto],
      ['Quem marcou', dados.autorNome],
    ]) + citacaoEmail(lido) + botaoEmail('Abrir a tarefa', link);

    for (const dest of destinos) {
      // O mesmo porteiro da tela: marcar alguém não dá a ela acesso ao que ela
      // não podia ler.
      const barrado = await guardaDaEquipe(db, {
        id: String(dest.id), email: String(dest.email), nome: String(dest.nome ?? ''),
        foto_url: null, papel: String(dest.papel ?? 'membro') as UsuarioAdmin['papel'],
      }, dados.tarefaId, 'tarefa');
      if (barrado) continue;
      void notifyEmail(db, String(dest.email), `${dados.autorNome} marcou você em "${titulo}"`,
        corpo, 'mencao_tarefa',
        {
          previa: lido.slice(0, 140),
          rodape: 'Você recebe este aviso porque foi citado no comentário da tarefa.',
        });
    }
  } catch (e) {
    // Aviso é efeito colateral: o comentário já está gravado, e uma falha aqui
    // não pode virar erro na tela de quem escreveu.
    console.error('[mencao-tarefa]', (e as Error).message);
  }
}

/**
 * E-mails dos inscritos numa lista de notificação.
 *
 * O e-mail sai sempre de `usuarios`, nunca de cópia guardada na tabela de
 * inscrição: usuário desativado (`ativo = 0`) para de receber sem precisar
 * limpar inscrição nenhuma.
 */
async function emailsDosInscritos(
  db: Client, tabela: 'status_notificacoes' | 'tarefa_status_notificacoes',
  filtro?: { coluna: 'status_id'; valor: unknown },
): Promise<{ email: string; nome: string }[]> {
  const r = await db.execute({
    sql: `SELECT u.email, u.nome FROM ${tabela} n
          JOIN usuarios u ON u.id = n.usuario_id
          WHERE u.ativo = 1${filtro ? ` AND n.${filtro.coluna} = ?` : ''}`,
    args: filtro ? [filtro.valor as any] : [],
  });
  return r.rows.map(x => ({ email: String(x.email), nome: String(x.nome) }));
}

// ── Busca rápida (⌘K) ────────────────────────────────────────────────────────
// SQLite não faz collation acento-insensível, então dobramos os acentos na mão
// (colunas e termo passam pela mesma normalização).
const ACENTOS: [string, string][] = [
  ['á','a'],['à','a'],['â','a'],['ã','a'],['ä','a'],
  ['é','e'],['è','e'],['ê','e'],['ë','e'],
  ['í','i'],['ì','i'],['î','i'],['ï','i'],
  ['ó','o'],['ò','o'],['ô','o'],['õ','o'],['ö','o'],
  ['ú','u'],['ù','u'],['û','u'],['ü','u'],
  ['ç','c'],['ñ','n'],
];

/** Pontuação ignorada na comparação de nomes - "J.B. Comércio" casa com "JB Comercio". */
const PONTUACAO = ["'.'", "','", "'-'", "'/'", "'('", "')'", "''''", "':'", "';'", "'_'"];

/**
 * Expressão SQL que devolve a coluna dobrada para comparação: minúscula, sem
 * acentos, sem pontuação e sem espaços repetidos (tirar a pontuação pode deixar
 * dois espaços no lugar dela).
 */
function sqlFold(col: string): string {
  let e = `LOWER(COALESCE(${col},''))`;
  e = ACENTOS.reduce((acc, [de, para]) => `REPLACE(${acc},'${de}','${para}')`, e);
  e = PONTUACAO.reduce((acc, ch) => `REPLACE(${acc},${ch},'')`, e);
  for (let i = 0; i < 3; i++) e = `REPLACE(${e},'  ',' ')`;
  return `TRIM(${e})`;
}

/** Expressão SQL que mantém só os dígitos de um documento mascarado. */
function sqlDigits(col: string): string {
  return ["'.'", "'-'", "'/'", "' '", "'('", "')'"].reduce(
    (acc, ch) => `REPLACE(${acc},${ch},'')`, `COALESCE(${col},'')`
  );
}

/** Mesma dobra do sqlFold, aplicada ao termo digitado. */
function foldTerm(s: string): string {
  const semAcento = ACENTOS.reduce((acc, [de, para]) => acc.split(de).join(para), s.toLowerCase());
  return semAcento.replace(/[.,/()':;_-]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Identificador do que a ação mexeu, para a linha de auditoria ficar rastreável.
 * Numa criação o id ainda não existe no pedido, então vem da resposta.
 */
/** As chaves que o corpo mandou, conferidas: uma ou varias, sem repetidas e
 *  sem tipo que o inbox nao conheca. */
function chavesDoInbox(body: any): string[] {
  const cruas = Array.isArray(body?.chaves) ? body.chaves : [body?.chave];
  return [...new Set(cruas
    .map((c: unknown) => String(c ?? '').trim())
    .filter((c: string) => /^(reporte|tarefa|reaberto|reuniao|mencao|resposta|joinha|etapa|retorno|vitrine|mural|lead|linkedin):.{1,100}$/.test(c)))] as string[];
}

/** Um aviso do inbox. O mesmo formato para as tres fontes: a gaveta desenha
 *  uma linha so, e quem sabe de onde o aviso veio e o `tipo`. */
interface ItemDoInbox {
  /** `reporte:12` (`reporte:12:<reaberto_em>` depois de reaberto), `tarefa:87`,
   *  `reaberto:<id do evento do chamado de cliente>`, `reuniao:01JABC`, `mencao:340`, `resposta:341`,
   *  `joinha:340:<usuario>`, `etapa:12`, `retorno:<id do diário>`, `lead:<id da resposta>`,
   *  `linkedin:<quando o acesso vence>` - tipo e id da coisa. Menção e resposta
   *  levam o id do comentário: duas na mesma tarefa são dois avisos. O joinha
   *  leva também quem deu, porque cada pessoa que concorda é um aviso, e a
   *  etapa leva o id do aviso, que já é por pessoa.
   *
   *  Todo prefixo daqui precisa estar em `chavesDoInbox`: é ela que decide o
   *  que pode ser marcado e limpo, e uma fonte nova que não entre lá nasce com
   *  o gesto recusado pelo servidor. */
  chave: string;
  tipo: 'chamado' | 'pedido' | 'reuniao' | 'mencao' | 'resposta' | 'joinha' | 'etapa' | 'retorno' | 'vitrine' | 'mural' | 'lead';
  titulo: string;
  descricao: string;
  /** O canto direito da linha: urgencia do chamado, projeto do pedido. */
  etiqueta: string;
  quando: string;
  lido: boolean;
  /** O que ja aconteceu com o assunto do aviso: reuniao atrelada, chamado
   *  resolvido. Ausente enquanto nada aconteceu. */
  situacao?: string;
  /** O id que a tela de destino precisa para abrir a ficha, quando existe. */
  alvo?: string;
}

/** JSON de coluna, sem derrubar a leitura da lista inteira se uma linha
 *  estiver ilegivel. */
function comoObjeto(valor: unknown): Record<string, unknown> {
  try {
    const x = JSON.parse(String(valor ?? '{}'));
    return x && typeof x === 'object' ? x as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** Os campos do cadastro do Perfil e o teto de cada um, nos blocos do
 *  documento de LGPD (ver `src/lib/cadastro.ts`). Documento, CEP e telefone vão
 *  gravados só com os dígitos; a tela formata na leitura. */
const CAMPOS_DO_CADASTRO: Record<string, number> = {
  cnpj: 14, razao_social: 150, nome_fantasia: 150, tipo_empresa: 10, regime_tributario: 20,
  cep: 8, logradouro: 120, numero: 20, complemento: 60, bairro: 80, cidade: 80, uf: 2,
  nome_completo: 120, cpf: 11, celular: 13, residencial_diferente: 3,
  res_cep: 8, res_logradouro: 120, res_numero: 20, res_complemento: 60, res_bairro: 80, res_cidade: 80, res_uf: 2,
  banco: 3, banco_outro: 80, banco_outro_codigo: 8, agencia: 6, conta: 20, tipo_conta: 10, conta_confirmada: 3, pix_tipo: 10, pix_chave: 140,
  aniversario: 5, presente_preferencia: 20, presente_gostos: 80, camiseta: 3, brinde_diferente: 3,
  brinde_cep: 8, brinde_logradouro: 120, brinde_numero: 20, brinde_complemento: 60,
  brinde_bairro: 80, brinde_cidade: 80, brinde_uf: 2,
  emergencia_nome: 120, emergencia_telefone: 13, emergencia_parentesco: 40,
  cargo_divulgacao: 80,
};
const SO_DIGITOS = new Set(['cpf', 'cnpj', 'cep', 'res_cep', 'brinde_cep', 'celular', 'emergencia_telefone', 'agencia', 'banco_outro_codigo']);
const UFS_DO_BRASIL = new Set(['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']);
const LISTAS_DO_CADASTRO: Record<string, string[]> = {
  tipo_empresa: ['MEI', 'ME', 'EPP', 'LTDA', 'SLU', 'Outro'],
  regime_tributario: ['MEI', 'Simples Nacional', 'Lucro Presumido', 'Lucro Real'],
  tipo_conta: ['corrente', 'pagamento'],
  pix_tipo: ['cnpj', 'email', 'celular', 'aleatoria'],
  presente_preferencia: ['sheep', 'pix'],
  camiseta: ['PP', 'P', 'M', 'G', 'GG', 'XGG'],
  residencial_diferente: ['sim', 'nao'],
  brinde_diferente: ['sim', 'nao'],
  conta_confirmada: ['sim'],
};
/** Os gostos para presente, que vão vários no mesmo campo, separados por
 *  vírgula. Só estes: campo aberto aqui viraria dado de saúde. */
const GOSTOS_DO_CADASTRO = new Set(['doces', 'cafe', 'bebidas', 'livros', 'tecnologia', 'experiencias', 'casa']);

/** O CPF com os dois digitos verificadores certos. */
function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(cpf[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(cpf[9]) && dv(10) === Number(cpf[10]);
}

/** Confere o cadastro que veio da tela: so as chaves conhecidas, cada uma no
 *  formato e no tamanho dela. Vazio e valido - o cadastro se completa aos
 *  poucos -, e campo vazio nem e gravado. O que o documento manda travar
 *  trava aqui também: conta bancária sem a confirmação de que é do CNPJ, e a
 *  chave Pix de CPF, que não é da empresa. */
function conferirCadastro(cru: unknown): { dados: Record<string, string> } | { erro: string } {
  if (!cru || typeof cru !== 'object') return { erro: 'Cadastro ausente.' };
  const dados: Record<string, string> = {};
  for (const [campo, teto] of Object.entries(CAMPOS_DO_CADASTRO)) {
    let v = String((cru as Record<string, unknown>)[campo] ?? '').trim();
    if (SO_DIGITOS.has(campo)) v = v.replace(/\D/g, '');
    if (!v) continue;
    if (v.length > teto) return { erro: `O campo ${campo.replace(/_/g, ' ')} passou do tamanho.` };
    dados[campo] = v;
  }
  // O endereço residencial e o de brindes só existem quando são diferentes.
  if (dados.residencial_diferente !== 'sim') for (const c of Object.keys(dados)) if (c.startsWith('res_')) delete dados[c];
  if (dados.brinde_diferente !== 'sim') for (const c of Object.keys(dados)) if (c.startsWith('brinde_') && c !== 'brinde_diferente') delete dados[c];
  // Do que a pessoa gosta só interessa quando quem escolhe o presente é a Sheep.
  if (dados.presente_preferencia !== 'sheep') delete dados.presente_gostos;
  if (dados.presente_gostos && !dados.presente_gostos.split(',').every(g => GOSTOS_DO_CADASTRO.has(g))) {
    return { erro: 'Valor desconhecido em gostos.' };
  }
  if (dados.pix_tipo === 'cpf') return { erro: 'A chave Pix precisa ser da empresa: escolha CNPJ, e-mail, telefone ou chave aleatória.' };
  for (const [campo, lista] of Object.entries(LISTAS_DO_CADASTRO)) {
    if (dados[campo] && !lista.includes(dados[campo])) return { erro: `Valor desconhecido em ${campo.replace(/_/g, ' ')}.` };
  }
  if (dados.cpf && !cpfValido(dados.cpf)) return { erro: 'O CPF não confere. Revise os números.' };
  if (dados.cnpj && dados.cnpj.length !== 14) return { erro: 'O CNPJ precisa de 14 números.' };
  for (const c of ['cep', 'res_cep', 'brinde_cep']) if (dados[c] && dados[c].length !== 8) return { erro: 'O CEP precisa de 8 números.' };
  for (const c of ['uf', 'res_uf', 'brinde_uf']) {
    if (dados[c] && !UFS_DO_BRASIL.has(dados[c].toUpperCase())) return { erro: 'Estado desconhecido.' };
    if (dados[c]) dados[c] = dados[c].toUpperCase();
  }
  for (const campo of ['celular', 'emergencia_telefone']) {
    if (dados[campo] && !telefoneValido(dados[campo])) {
      return { erro: 'O telefone não confere. Escreva o DDD e o número, sem o 55 do país.' };
    }
  }
  if (dados.aniversario) {
    const m = /^(\d{2})\/(\d{2})$/.exec(dados.aniversario);
    const dia = Number(m?.[1]), mes = Number(m?.[2]);
    if (!m || mes < 1 || mes > 12 || dia < 1 || dia > new Date(2024, mes, 0).getDate()) {
      return { erro: 'O aniversário vai como dia e mês, como 15/03.' };
    }
  }
  if (dados.banco && !/^\d{3}$/.test(dados.banco)) return { erro: 'Banco desconhecido.' };
  // O nome e o número escritos à mão só existem para o banco fora da lista.
  if (dados.banco !== OUTRO_BANCO) { delete dados.banco_outro; delete dados.banco_outro_codigo; }
  if (dados.banco_outro_codigo && (![3, 8].includes(dados.banco_outro_codigo.length) || dados.banco_outro_codigo === OUTRO_BANCO)) {
    return { erro: 'O número do banco tem 3 dígitos, ou 8 quando é o ISPB.' };
  }
  if ((dados.banco || dados.agencia || dados.conta) && dados.conta_confirmada !== 'sim') {
    return { erro: 'Confirme que a conta bancária está em nome do CNPJ informado.' };
  }
  if (dados.pix_chave && !dados.pix_tipo) return { erro: 'Escolha o tipo da chave Pix.' };
  if (dados.pix_chave) {
    const d = dados.pix_chave.replace(/\D/g, '');
    const ok = dados.pix_tipo === 'cnpj' ? d.length === 14
      : dados.pix_tipo === 'celular' ? telefoneValido(d.length > 11 && d.startsWith('55') ? d.slice(2) : d)
      : dados.pix_tipo === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.pix_chave)
      : /^[0-9a-f-]{32,36}$/i.test(dados.pix_chave);
    if (!ok) return { erro: 'A chave Pix não confere com o tipo escolhido.' };
  }
  return { dados };
}

/** A alocação de uma pessoa, que só a Sheep preenche. */
const SITUACOES_DA_ALOCACAO = ['Ativo', 'Inativo', 'Encerrado'];
function conferirAlocacao(cru: unknown): { dados: Record<string, string> } | { erro: string } {
  if (!cru || typeof cru !== 'object') return { erro: 'Alocação ausente.' };
  const c = cru as Record<string, unknown>;
  const texto = (k: string, teto: number) => String(c[k] ?? '').trim().slice(0, teto);
  const dados: Record<string, string> = {
    projeto: texto('projeto', 150),
    data_inicio: texto('data_inicio', 10),
    data_termino: texto('data_termino', 10),
    valor_hora: texto('valor_hora', 20),
    vigencia: texto('vigencia', 10),
    situacao: texto('situacao', 20),
  };
  for (const k of ['data_inicio', 'data_termino', 'vigencia']) {
    if (dados[k] && !/^\d{4}-\d{2}-\d{2}$/.test(dados[k])) return { erro: 'Data inválida na alocação.' };
  }
  if (dados.valor_hora && !/^\d{1,6}(,\d{1,2})?$/.test(dados.valor_hora.replace(/\./g, ''))) {
    return { erro: 'O valor por hora vai só com o número, como 85,00.' };
  }
  if (dados.situacao && !SITUACOES_DA_ALOCACAO.includes(dados.situacao)) return { erro: 'Situação desconhecida.' };
  for (const k of Object.keys(dados)) if (!dados[k]) delete dados[k];
  return { dados };
}

/** Os arquivos do cadastro: o que cada tipo aceita, e o teto. */
const ARQUIVOS_DO_CADASTRO: Record<string, string[]> = {
  ccmei: ['application/pdf', 'image/jpeg', 'image/png'],
  comprovante: ['application/pdf', 'image/jpeg', 'image/png'],
  foto: ['image/jpeg', 'image/png'],
};
const LIMITE_DO_ARQUIVO_DO_CADASTRO = 10 * 1024 * 1024;
/** 10 MB em partes de 2,4 MB. */
const MAX_PARTES_DO_CADASTRO = 5;

async function arquivosDoCadastro(db: Client, usuarioId: string) {
  const r = await db.execute({
    sql: 'SELECT tipo, nome, mime, tamanho, partes, criado_em FROM cadastro_arquivos WHERE usuario_id = ?',
    args: [usuarioId],
  });
  return r.rows.map(a => ({
    tipo: String(a.tipo), nome: String(a.nome), mime: String(a.mime),
    tamanho: Number(a.tamanho), partes: Number(a.partes), criado_em: String(a.criado_em),
  }));
}

function alvoDaAcao(body: any, resposta: any): string | null {
  // De quem eram os dados que saíram: o registro serve para responder isso.
  if (body?.action === 'exportar_cadastros') {
    return (resposta?.pessoas ?? []).map((p: any) => String(p.email)).join(', ');
  }
  const alvo = body?.id ?? body?.oportunidade_id ?? body?.analise_id ??
               body?.status_id ?? body?.chave ??
               body?.usuario_id ?? body?.papel ??
               resposta?.id ?? resposta?.submission?.id ??
               resposta?.operacao?.id ?? resposta?.status?.id;
  return alvo != null && alvo !== '' ? String(alvo) : null;
}

/** Os ids do Fireflies que vieram no corpo. Uma lista, e não um por
 *  requisição: escolher cinco reuniões e esperar cinco idas ao servidor faria
 *  a tela piscar cinco vezes. */
function idsDoCorpo(body: any): string[] {
  return Array.isArray(body?.fireflies_ids)
    ? body.fireflies_ids.map((x: unknown) => String(x).trim()).filter(Boolean)
    : [String(body?.fireflies_id ?? '').trim()].filter(Boolean);
}

/**
 * Anexa reuniões do Fireflies a um projeto ou a uma oportunidade.
 *
 * O dono é o que muda entre os dois lados, e é só ele: o resto - o que já está
 * anexado, a busca em paralelo, o resumo virando nota - é a mesma coisa, e em
 * duas cópias começaria igual e terminaria diferente.
 *
 * Devolve as linhas que entraram, e não só a conta: quem anexou vê a reunião
 * aparecer no gesto, sem esperar a listagem inteira voltar.
 */
async function anexarDoFireflies(
  db: Client,
  dono: { projetoId?: string; oportunidadeId?: string },
  ids: string[],
  autorId: string | null,
  autorNome: string | null,
): Promise<{ status: number; body: any }> {
  if (ids.length === 0) return { status: 400, body: { error: 'Escolha a reunião.' } };
  const projetoId = dono.projetoId ?? '';
  const oportunidadeId = dono.oportunidadeId ?? null;

  const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
  if (!cred?.value) {
    return { status: 400, body: { error: 'Fireflies não conectado. Configure em Configurações › Integrações.' } };
  }

  // O que já está anexado sai da lista em silêncio: quem mandou cinco não quer
  // um erro porque uma delas já estava lá.
  const jaTem = await db.execute({
    sql: `SELECT fireflies_id FROM projeto_reunioes
          WHERE projeto_id = ? AND COALESCE(oportunidade_id, '') = ? AND fireflies_id IS NOT NULL`,
    args: [projetoId, oportunidadeId ?? ''],
  });
  const conhecidos = new Set(jaTem.rows.map(r => String(r.fireflies_id)));
  const novos = ids.filter(id => !conhecidos.has(id));
  if (novos.length === 0) {
    return { status: 400, body: { error: 'Essas reuniões já estão anexadas.' } };
  }

  // As buscas vão juntas: eram uma por vez, e dez reuniões viravam dez idas em
  // fila ao Fireflies - segundos de tela parada, que foi o que fez a pessoa
  // clicar de novo.
  const buscadas = await Promise.all(
    novos.map(id => obterReuniaoFireflies(cred.value, id).then(r => ({ id, r }))),
  );

  const agora = new Date().toISOString();
  const entraram: any[] = [];
  const falhas: string[] = [];
  for (const { id: firefliesId, r } of buscadas) {
    if (!r.ok) { falhas.push(r.error); continue; }
    const m = r.reuniao;
    // Sem resumo, a nota diz de onde veio em vez de ficar vazia: o registro
    // existe para apontar a conversa, e o link é o que ele carrega.
    const notas = m.resumo?.trim()
      || 'Reunião gravada no Fireflies. A transcrição e o resumo estão no link.';
    const linha = {
      projeto_id: projetoId,
      oportunidade_id: oportunidadeId,
      data: (m.data ?? agora).slice(0, 10),
      assunto: m.titulo,
      notas,
      // Os participantes de lá são nomes e e-mails de fora, e não ids da casa:
      // guardar no mesmo campo faria a tela procurar usuário que não existe.
      // Vão no `dados`, junto do resto.
      participantes: [] as string[],
      fireflies_id: firefliesId,
      link: m.url,
      dados: JSON.stringify({
        duracao: m.duracao,
        participantes: m.participantes,
        ...(m.detalhe ?? {}),
      }),
      criado_por_nome: autorNome,
    };
    // `OR IGNORE` com o índice único: se outra requisição inseriu a mesma
    // reunião no meio do caminho, esta simplesmente não faz nada.
    const ins = await db.execute({
      sql: `INSERT OR IGNORE INTO projeto_reunioes
              (projeto_id, oportunidade_id, data, assunto, notas, participantes, fireflies_id, link,
               dados, criado_em, criado_por_id, criado_por_nome)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        linha.projeto_id, linha.oportunidade_id, linha.data, linha.assunto, linha.notas,
        JSON.stringify(linha.participantes), linha.fireflies_id, linha.link,
        linha.dados, agora, autorId, autorNome,
      ],
    });
    if (Number(ins.rowsAffected ?? 0) > 0) {
      entraram.push({ ...linha, id: Number(ins.lastInsertRowid) });
    }
  }
  // Todas já estavam lá (o clique repetido chegou depois do primeiro): não é
  // erro, é nada a fazer.
  if (entraram.length === 0 && falhas.length === 0) {
    return { status: 200, body: { ok: true, anexadas: 0, falhas: 0, reunioes: [] } };
  }
  // Nenhuma entrou: o motivo da primeira falha explica melhor que um "ok".
  if (entraram.length === 0) {
    return { status: 400, body: { error: falhas[0] ?? 'Não foi possível anexar.' } };
  }
  return {
    status: 200,
    body: { ok: true, anexadas: entraram.length, falhas: falhas.length, reunioes: entraram },
  };
}

export async function handleAdminData(
  method: string,
  query: URLSearchParams,
  body: any,
  db: Client,
  usuario: UsuarioAdmin
): Promise<{ status: number; body: any }> {
  // O resumo dos avisos de etapa vai de carona: corre ao lado do despacho, e
  // não na frente dele, então quem pediu só espera se o envio demorar mais do
  // que a própria ação. Uma vez por minuto por instância - ver `_resumo-email.ts`.
  const carona = ensureAdminSchema(db)
    .then(() => enviarResumosVencidos(db))
    .catch(e => console.error('[resumo-email]', (e as Error).message));
  // A varredura dos leads do LinkedIn vai na mesma carona, de hora em hora.
  const leads = ensureAdminSchema(db)
    .then(() => varrerSeVenceu(db))
    .catch(e => console.error('[linkedin]', (e as Error).message));
  const resultado = await despacharAdminData(method, query, body, db, usuario);
  // Toda ação que gravou alguma coisa deixa registro de quem fez. Fica fora do
  // despacho de propósito: assim nenhuma ação nova nasce sem auditoria.
  if (method === 'POST' && resultado.status < 400) {
    const acao = String(body?.action ?? '');
    if (acao) await registrarAuditoria(db, usuario, acao, alvoDaAcao(body, resultado.body));
  }
  await Promise.all([carona, leads]);
  return resultado;
}

async function despacharAdminData(
  method: string,
  query: URLSearchParams,
  body: any,
  db: Client,
  usuario: UsuarioAdmin
): Promise<{ status: number; body: any }> {
  await ensureAdminSchema(db);
  // Autoria a carimbar nas gravações desta requisição.
  const autorId = usuario.id;
  const autorNome = usuario.nome;

  // ── Porteiro ──────────────────────────────────────────────────────────────
  // Uma checagem, antes de qualquer despacho: é aqui que a matriz de permissões
  // do papel `membro` vale de verdade. Fica fora do corpo das ações de propósito,
  // como a auditoria - assim nenhuma ação nova nasce sem porteiro, e ação que
  // ninguém mapeou é recusada em vez de liberada por esquecimento
  // (`scripts/check-permissoes.mjs` acusa a que faltar).
  const acaoPedida = method === 'GET' ? String(query.get('action') ?? '') : String(body?.action ?? '');
  const permissoes = await permissoesDoUsuario(db, usuario);
  // O cliente no quadro dele só roda ação que as permissões dele cobrem. A
  // livre, que vale para todo mundo logado (a lista de pessoas, o "me"), é de
  // quem é da casa.
  if (usuario?.cliente) {
    const exigida = PERMISSAO_DA_ACAO[acaoPedida];
    if (!acaoPedida || exigida === LIVRE || exigida === SO_ADMIN || exigida === SO_ADMIN_LEITURA
      || !podeAcao(permissoes, acaoPedida)) {
      return { status: 403, body: { error: 'Esta ação não está disponível no quadro.' } };
    }
  }
  if (acaoPedida) {
    const exigida = PERMISSAO_DA_ACAO[acaoPedida];
    if (exigida === SO_ADMIN) {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;
    } else if (exigida === SO_ADMIN_LEITURA) {
      // A leitura da tela de Usuarios o master tambem alcanca; mexer, nao.
      if (!podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
    } else if (exigida !== LIVRE && !podeAcao(permissoes, acaoPedida)) {
      return negado(exigida);
    }
  }

  // ── GET ──────────────────────────────────────────────
  if (method === 'GET') {
    const action = query.get('action');

    // Quem está logado nesta sessão. `usuario` nulo = entrou pela senha
    // compartilhada, e a UI mostra isso em vez de inventar uma pessoa.
    if (action === 'me') {
      // `permissoes` acompanha a identidade para a tela não oferecer o que o
      // servidor vai recusar. `'*'` = pode tudo (master, admin, ou papel cuja
      // matriz nunca foi configurada).
      // `mcp` só existe na resposta de quem tem o acesso: para os outros o
      // campo não vem nem como `false`, e nada na tela sabe que ele existe.
      const [comMcp, privacidade] = await Promise.all([
        mcpHabilitado(db, usuario?.id),
        // O que falta aceitar dos termos de privacidade: com algo pendente, o
        // portal abre o aceite antes de qualquer tela.
        usuario?.id ? estadoDaPrivacidade(db, usuario.id).catch(() => null) : Promise.resolve(null),
      ]);
      return {
        status: 200,
        body: {
          privacidade,
          usuario: { ...usuario, ...(comMcp ? { mcp: true } : {}) },
          autor: autorNome,
          permissoes: permissoes === TUDO_PERM ? '*' : [...permissoes],
        },
      };
    }

    // Página de Perfil: os dados do usuário da sessão mais o retrato do que ele
    // já fez. Cada um só enxerga a si mesmo - não é tela de administração de
    // usuários, e o id vem da sessão, nunca da query.
    // ── Banco de talentos ─────────────────────────────────────────────────────
    // As duas abas numa consulta só: o painel abre nas duas, e trocar de aba não
    // pode ir ao servidor de novo.
    if (action === 'talentos') {
      const [comps, internos, externos, notas, habilidades] = await Promise.all([
        db.execute('SELECT id, nome FROM talento_competencias WHERE ativa = 1 ORDER BY ordem, id'),
        db.execute(`SELECT id, nome, email, foto_url, papel, criado_em
                    FROM usuarios WHERE ativo = 1 ORDER BY nome`),
        db.execute(`SELECT id, nome, email, telefone, foto_url, interesse, origem, situacao, criado_em,
                           cidade, uf, senioridade, tempo_experiencia, nivel_ingles, possui_cnpj,
                           indicado_por
                    FROM talentos_externos ORDER BY criado_em DESC`),
        db.execute('SELECT tipo, pessoa_id, nota FROM talento_notas'),
        // As habilidades vêm com a lista, e não só com a ficha: é por elas que
        // a tela filtra ("quem sabe Dados & BI") e busca. São noventa linhas de
        // texto curto - menos do que uma foto.
        db.execute('SELECT tipo, pessoa_id, nome FROM talento_habilidades'),
      ]);
      // A média resume a avaliação numa linha da tabela. Quem não tem nota
      // nenhuma vem sem média, e não com zero: zero é uma nota ruim, e o que
      // existe ali é a ausência dela.
      const soma = new Map<string, { total: number; quantas: number }>();
      for (const n of notas.rows) {
        const chave = `${n.tipo}:${n.pessoa_id}`;
        const atual = soma.get(chave) ?? { total: 0, quantas: 0 };
        atual.total += Number(n.nota ?? 0);
        atual.quantas += 1;
        soma.set(chave, atual);
      }
      // Uma casa decimal: numa escala de dez degraus, arredondar para inteiro
      // apagaria a diferença entre quem tem 6,4 e quem tem 6,6.
      const media = (tipo: string, id: unknown) => {
        const a = soma.get(`${tipo}:${String(id)}`);
        return a && a.quantas ? Math.round((a.total / a.quantas) * 10) / 10 : null;
      };
      const porPessoa = new Map<string, string[]>();
      for (const h of habilidades.rows) {
        const chave = `${h.tipo}:${h.pessoa_id}`;
        porPessoa.set(chave, [...(porPessoa.get(chave) ?? []), String(h.nome)]);
      }
      const listaDeHabilidades = (tipo: string, id: unknown) =>
        porPessoa.get(`${tipo}:${String(id)}`) ?? [];
      return {
        status: 200,
        body: {
          competencias: comps.rows.map(c => ({ id: Number(c.id), nome: String(c.nome) })),
          internos: internos.rows.map(u => ({
            id: String(u.id),
            nome: String(u.nome),
            email: String(u.email ?? ''),
            foto_url: u.foto_url != null ? String(u.foto_url) : null,
            papel: String(u.papel ?? 'membro'),
            desde: String(u.criado_em ?? ''),
            media: media('interno', u.id),
            habilidades: listaDeHabilidades('interno', u.id),
          })),
          externos: externos.rows.map(t => ({
            id: String(t.id),
            nome: String(t.nome),
            email: t.email != null ? String(t.email) : '',
            telefone: t.telefone != null ? String(t.telefone) : '',
            foto_url: t.foto_url != null ? String(t.foto_url) : null,
            interesse: t.interesse != null ? String(t.interesse) : '',
            origem: t.origem != null ? String(t.origem) : '',
            situacao: String(t.situacao ?? 'novo'),
            desde: String(t.criado_em ?? ''),
            media: media('externo', t.id),
            // O que a tabela mostra e filtra. O resto da ficha vem em
            // `talento_detalhe`, quando alguem abre a pessoa.
            cidade: t.cidade != null ? String(t.cidade) : '',
            uf: t.uf != null ? String(t.uf) : '',
            senioridade: t.senioridade != null ? String(t.senioridade) : '',
            tempo_experiencia: t.tempo_experiencia != null ? String(t.tempo_experiencia) : '',
            nivel_ingles: t.nivel_ingles != null ? String(t.nivel_ingles) : '',
            possui_cnpj: t.possui_cnpj == null ? null : Number(t.possui_cnpj) === 1,
            indicado_por: t.indicado_por != null ? String(t.indicado_por) : '',
            habilidades: listaDeHabilidades('externo', t.id),
          })),
        },
      };
    }

    // As notas de uma pessoa, mais o que só a ficha dela precisa: as
    // habilidades declaradas e, para quem veio de fora, a candidatura inteira.
    // Numa ida só - a visão geral abre com as três coisas.
    // O historico das analises de vaga: a lista, sem os relatorios.
    /**
     * As vitrines abertas, com a conta do que cada uma tem. A lista da aba.
     */
    if (action === 'vitrines') {
      const [r, perfis, interesses, acessos] = await Promise.all([
        db.execute(`SELECT id, token, titulo, empresa, recado, expira_em, revogada_em, modo,
                           criado_em, atualizado_em, criado_por_nome
                    FROM vitrines ORDER BY criado_em DESC LIMIT 200`),
        db.execute('SELECT vitrine_id, COUNT(*) AS n FROM vitrine_perfis GROUP BY vitrine_id'),
        db.execute('SELECT vitrine_id, COUNT(*) AS n FROM vitrine_interesses GROUP BY vitrine_id'),
        db.execute(`SELECT vitrine_id, COUNT(*) AS n, MAX(criado_em) AS ultimo
                    FROM vitrine_acessos GROUP BY vitrine_id`),
      ]);
      const conta = (linhas: { rows: any[] }, id: number) =>
        Number(linhas.rows.find(x => Number(x.vitrine_id) === id)?.n ?? 0);
      return {
        status: 200,
        body: {
          vitrines: r.rows.map(x => {
            const id = Number(x.id);
            return {
              id,
              token: String(x.token),
              titulo: String(x.titulo),
              modo: String(x.modo ?? 'selecao'),
              empresa: x.empresa == null ? null : String(x.empresa),
              recado: x.recado == null ? null : String(x.recado),
              expira_em: x.expira_em == null ? null : String(x.expira_em),
              revogada_em: x.revogada_em == null ? null : String(x.revogada_em),
              criado_em: String(x.criado_em),
              atualizado_em: String(x.atualizado_em),
              criado_por_nome: String(x.criado_por_nome),
              perfis: conta(perfis, id),
              interesses: conta(interesses, id),
              acessos: conta(acessos, id),
              ultimo_acesso: acessos.rows.find(a => Number(a.vitrine_id) === id)?.ultimo ?? null,
            };
          }),
        },
      };
    }

    /** Uma vitrine com os perfis como eles vao aparecer, e os interesses que
     *  chegaram. E por aqui que se revisa antes de mandar o link. */
    if (action === 'vitrine') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const [v, perfis, interesses] = await Promise.all([
        db.execute({ sql: 'SELECT * FROM vitrines WHERE id = ?', args: [id] }),
        db.execute({
          sql: 'SELECT * FROM vitrine_perfis WHERE vitrine_id = ? ORDER BY ordem, id', args: [id],
        }),
        db.execute({
          sql: `SELECT i.id, i.perfil_id, i.mensagem, i.quem, i.criado_em, p.apelido
                FROM vitrine_interesses i
                LEFT JOIN vitrine_perfis p ON p.id = i.perfil_id
                WHERE i.vitrine_id = ? ORDER BY i.criado_em DESC`,
          args: [id],
        }),
      ]);
      if (!v.rows[0]) return { status: 404, body: { error: 'Vitrine não encontrada.' } };
      return {
        status: 200,
        body: {
          vitrine: v.rows[0],
          // Aqui dentro do portal o perfil vem com a pessoa a que pertence: e
          // isso que deixa achar quem o cliente escolheu.
          perfis: perfis.rows.map(p => ({
            ...p,
            competencias: JSON.parse(String(p.competencias ?? '[]')),
            habilidades: JSON.parse(String(p.habilidades ?? '[]')),
          })),
          interesses: interesses.rows,
        },
      };
    }

    if (action === 'analises_vaga') {
      const r = await db.execute(`
        SELECT a.id, a.criado_em, a.criado_por_nome, a.titulo, a.modelo, a.pessoas,
               a.cortado, a.topo_nome, a.topo_nota, a.refeita_de,
               (SELECT COUNT(*) FROM analise_vaga_anexos x WHERE x.analise_id = a.id) AS anexos
        FROM analises_vaga a
        ORDER BY a.criado_em DESC
        LIMIT 200
      `);
      return {
        status: 200,
        body: {
          analises: r.rows.map(a => ({
            id: String(a.id),
            criado_em: String(a.criado_em),
            autor: a.criado_por_nome != null ? String(a.criado_por_nome) : null,
            titulo: a.titulo != null ? String(a.titulo) : 'Vaga sem título',
            modelo: a.modelo != null ? String(a.modelo) : null,
            pessoas: Number(a.pessoas ?? 0),
            cortado: Number(a.cortado ?? 0) === 1,
            topo_nome: a.topo_nome != null ? String(a.topo_nome) : null,
            topo_nota: a.topo_nota == null ? null : Number(a.topo_nota),
            refeita: a.refeita_de != null,
            anexos: Number(a.anexos ?? 0),
          })),
        },
      };
    }

    // Uma analise guardada, inteira. O relatorio volta como foi gravado - ele e
    // o retrato daquele dia, e nao um calculo refeito agora.
    if (action === 'analise_vaga') {
      const id = String(query.get('id') ?? '');
      if (!id) return { status: 400, body: { error: 'id required' } };
      const [r, anexos] = await Promise.all([
        db.execute({
          sql: `SELECT id, criado_em, criado_por_nome, texto, relatorio, refeita_de
                FROM analises_vaga WHERE id = ?`,
          args: [id],
        }),
        db.execute({
          sql: 'SELECT nome, tipo, tamanho FROM analise_vaga_anexos WHERE analise_id = ?',
          args: [id],
        }),
      ]);
      const a = r.rows[0];
      if (!a) return { status: 404, body: { error: 'Análise não encontrada.' } };
      let relatorio: any = null;
      try { relatorio = JSON.parse(String(a.relatorio)); } catch { /* gravacao antiga ou torta */ }
      if (!relatorio) return { status: 500, body: { error: 'O relatório guardado não pôde ser lido.' } };
      return {
        status: 200,
        body: {
          id: String(a.id),
          criado_em: String(a.criado_em),
          autor: a.criado_por_nome != null ? String(a.criado_por_nome) : null,
          texto: a.texto != null ? String(a.texto) : '',
          refeita: a.refeita_de != null,
          anexos: anexos.rows.map(x => ({
            nome: String(x.nome ?? 'anexo'),
            tipo: String(x.tipo ?? ''),
            tamanho: Number(x.tamanho ?? 0),
          })),
          relatorio,
        },
      };
    }

    /**
     * O retorno das conversas com a pessoa, do mais recente para o mais antigo.
     *
     * Uma lista, e nao um campo: cada entrevista e um fato datado, e reler a
     * conversa anterior antes da proxima e o motivo de isto existir.
     */
    if (action === 'talento_feedbacks') {
      const tipo = query.get('tipo') === 'externo' ? 'externo' : 'interno';
      const pessoa = String(query.get('id') ?? '');
      if (!pessoa) return { status: 400, body: { error: 'id required' } };
      const r = await db.execute({
        sql: `SELECT id, texto, autor_id, autor_nome, criado_em
              FROM talento_feedbacks
              WHERE tipo = ? AND pessoa_id = ?
              ORDER BY criado_em DESC, id DESC`,
        args: [tipo, pessoa],
      });
      return { status: 200, body: { feedbacks: r.rows } };
    }

    if (action === 'talento_notas') {
      const tipo = query.get('tipo') === 'externo' ? 'externo' : 'interno';
      const pessoa = query.get('id');
      if (!pessoa) return { status: 400, body: { error: 'id required' } };
      const [r, hab, ficha] = await Promise.all([
        db.execute({
          sql: `SELECT competencia_id, nota, atualizado_em, atualizado_por_nome
                FROM talento_notas WHERE tipo = ? AND pessoa_id = ?`,
          args: [tipo, pessoa],
        }),
        db.execute({
          sql: `SELECT nome, tempo, nivel FROM talento_habilidades
                WHERE tipo = ? AND pessoa_id = ?
                ORDER BY nivel DESC, nome`,
          args: [tipo, pessoa],
        }),
        tipo === 'externo'
          ? db.execute({
            sql: `SELECT nascimento, sexo, cidade, estado, uf, linkedin, github,
                         vaga, modelo_trabalho, contratacao, resumo, senioridade,
                         tempo_experiencia, nivel_ingles, outro_idioma, possui_cnpj,
                         regime_fiscal, case_sucesso, indicado_por, indicado_por_email,
                         id_origem, status_origem, candidatura_em, atualizado_origem_em,
                         observacoes
                  FROM talentos_externos WHERE id = ?`,
            args: [pessoa],
          })
          : Promise.resolve({ rows: [] as any[] }),
      ]);
      const f = ficha.rows[0] as Record<string, any> | undefined;
      const texto = (v: unknown) => (v != null && String(v) !== '' ? String(v) : null);
      return {
        status: 200,
        body: {
          habilidades: hab.rows.map(h => ({
            nome: String(h.nome),
            tempo: texto(h.tempo),
            nivel: h.nivel == null ? null : Number(h.nivel),
          })),
          ficha: f ? {
            nascimento: texto(f.nascimento),
            sexo: texto(f.sexo),
            cidade: texto(f.cidade),
            estado: texto(f.estado),
            uf: texto(f.uf),
            linkedin: texto(f.linkedin),
            github: texto(f.github),
            vaga: texto(f.vaga),
            modelo_trabalho: texto(f.modelo_trabalho),
            contratacao: texto(f.contratacao),
            resumo: texto(f.resumo),
            senioridade: texto(f.senioridade),
            tempo_experiencia: texto(f.tempo_experiencia),
            nivel_ingles: texto(f.nivel_ingles),
            outro_idioma: texto(f.outro_idioma),
            possui_cnpj: f.possui_cnpj == null ? null : Number(f.possui_cnpj) === 1,
            regime_fiscal: texto(f.regime_fiscal),
            case_sucesso: texto(f.case_sucesso),
            indicado_por: texto(f.indicado_por),
            indicado_por_email: texto(f.indicado_por_email),
            id_origem: texto(f.id_origem),
            status_origem: texto(f.status_origem),
            candidatura_em: texto(f.candidatura_em),
            atualizado_origem_em: texto(f.atualizado_origem_em),
            observacoes: texto(f.observacoes),
          } : null,
          notas: r.rows.map(n => ({
            competencia_id: Number(n.competencia_id),
            nota: Number(n.nota),
            atualizado_em: String(n.atualizado_em ?? ''),
            atualizado_por_nome: n.atualizado_por_nome != null ? String(n.atualizado_por_nome) : null,
          })),
        },
      };
    }

    if (action === 'perfil') {
      const conta = (sql: string) => db.execute({ sql, args: [usuario.id] });
      const [linha, comentarios, eventos, oportunidades, pendencias, acoes, ultimas, cadastro] = await Promise.all([
        conta('SELECT id, email, nome, foto_url, papel, criado_em, ultimo_acesso FROM usuarios WHERE id = ?'),
        conta("SELECT COUNT(*) c FROM oportunidade_eventos WHERE autor_id = ? AND tipo = 'comentario'"),
        conta('SELECT COUNT(*) c FROM oportunidade_eventos WHERE autor_id = ?'),
        conta('SELECT COUNT(*) c FROM oportunidades WHERE criado_por_id = ?'),
        // Só conta o que foi aberto depois que a coluna passou a ser gravada:
        // pendência anterior a isso tem o nome, mas não o id.
        conta('SELECT COUNT(*) c FROM oportunidade_pendencias WHERE criado_por_id = ?'),
        conta('SELECT COUNT(*) c FROM auditoria WHERE usuario_id = ?'),
        conta('SELECT acao, alvo, criado_em, origem FROM auditoria WHERE usuario_id = ? ORDER BY id DESC LIMIT 15'),
        conta('SELECT dados, atualizado_em FROM usuarios_cadastro WHERE usuario_id = ?'),
      ]);
      await garantirPrivacidade(db);
      const [privacidade, arquivos] = await Promise.all([
        estadoDaPrivacidade(db, usuario.id), arquivosDoCadastro(db, usuario.id),
      ]);
      const n = (r: { rows: any[] }) => Number(r.rows[0]?.c ?? 0);
      const dadosCadastrais = (() => {
        try { return JSON.parse(String(cadastro.rows[0]?.dados ?? '{}')); } catch { return {}; }
      })();
      return {
        status: 200,
        body: {
          usuario: linha.rows[0] ?? null,
          resumo: {
            comentarios: n(comentarios), eventos: n(eventos), oportunidades: n(oportunidades),
            pendencias: n(pendencias), acoes: n(acoes),
          },
          ultimas_acoes: ultimas.rows,
          cadastro: dadosCadastrais,
          cadastro_atualizado_em: cadastro.rows[0]?.atualizado_em ?? null,
          privacidade,
          arquivos,
        },
      };
    }

    // O que falta no cadastro de quem está logado, para o balão do menu. Só a
    // situação: nenhum dado do cadastro sai por aqui.
    if (action === 'cadastro_situacao') {
      await garantirPrivacidade(db);
      const [cadastro, arquivos] = await Promise.all([
        db.execute({ sql: 'SELECT dados FROM usuarios_cadastro WHERE usuario_id = ?', args: [usuario.id] }),
        db.execute({ sql: 'SELECT tipo FROM cadastro_arquivos WHERE usuario_id = ?', args: [usuario.id] }),
      ]);
      let dados: Record<string, unknown> = {};
      try { dados = JSON.parse(String(cadastro.rows[0]?.dados ?? '{}')) ?? {}; } catch { /* ilegível conta como vazio */ }
      const tipos = new Set(arquivos.rows.map(a => String(a.tipo)));
      return {
        status: 200,
        // O celular gravado antes de a máscara entender o +55 pode ter perdido
        // o fim: esse conta como faltando, e o checklist pede de novo.
        body: estadoDoCadastro(c => (c === 'celular' ? telefoneValido(String(dados[c] ?? '')) : !!String(dados[c] ?? '').trim()), t => tipos.has(t),
          { residencialDiferente: dados.residencial_diferente === 'sim', outroBanco: dados.banco === OUTRO_BANCO }),
      };
    }

    // Catálogo de permissões + a matriz salva do papel. A tela desenha os
    // checkboxes a partir daqui, e não de uma cópia própria: assim não existe
    // checkbox sem permissão real nem permissão sem checkbox.
    if (action === 'permissoes') {
      if (!podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
      const matriz = await matrizDoPapel(db, 'membro');
      return {
        status: 200,
        body: {
          catalogo: CATALOGO,
          papel: 'membro',
          // Papel nunca configurado: a tela mostra tudo marcado, que é o que
          // vale na prática até o primeiro salvamento.
          concedidas: matriz.configurado ? matriz.chaves : [...CHAVES_TODAS],
          configurado: matriz.configurado,
          atualizado_em: matriz.atualizado_em,
          atualizado_por_nome: matriz.atualizado_por_nome,
        },
      };
    }

    // O mural de quem pergunta, do recado mais novo para o mais antigo: os que
    // a pessoa escreveu e os que a marcam. O corte é aqui, e não na tela: o
    // recado de outros nunca chega ao navegador de quem não foi marcado nele.
    if (action === 'mural_notas') {
      const eu = usuario.id;
      const [notas, marcas, vistos, reacoes] = await Promise.all([
        db.execute({
          sql: `SELECT n.id, n.texto, n.autor_id, n.autor_nome, n.criado_em, n.editado_em, n.editado_por_nome
                FROM mural_notas n
                WHERE n.autor_id = ?
                   OR EXISTS (SELECT 1 FROM mural_mencoes m WHERE m.nota_id = n.id AND m.usuario_id = ?)
                ORDER BY n.criado_em DESC, n.id DESC LIMIT 200`,
          args: [eu, eu],
        }),
        db.execute({
          sql: `SELECT m.nota_id, m.usuario_id, u.nome, u.foto_url FROM mural_mencoes m
                JOIN mural_notas n ON n.id = m.nota_id
                LEFT JOIN usuarios u ON u.id = m.usuario_id
                WHERE (n.autor_id = ? OR EXISTS (SELECT 1 FROM mural_mencoes x WHERE x.nota_id = n.id AND x.usuario_id = ?))`,
          args: [eu, eu],
        }),
        db.execute({
          sql: `SELECT v.nota_id, v.usuario_id, v.visto_em FROM mural_vistos v
                JOIN mural_notas n ON n.id = v.nota_id
                WHERE (n.autor_id = ? OR EXISTS (SELECT 1 FROM mural_mencoes x WHERE x.nota_id = n.id AND x.usuario_id = ?))`,
          args: [eu, eu],
        }),
        db.execute({
          sql: `SELECT r.nota_id, r.usuario_id, r.tipo, u.nome FROM mural_reacoes r
                JOIN mural_notas n ON n.id = r.nota_id
                LEFT JOIN usuarios u ON u.id = r.usuario_id
                WHERE (n.autor_id = ? OR EXISTS (SELECT 1 FROM mural_mencoes x WHERE x.nota_id = n.id AND x.usuario_id = ?))
                ORDER BY r.criado_em`,
          args: [eu, eu],
        }),
      ]);
      const juntar = <T>(linhas: Record<string, unknown>[], peca: (l: Record<string, unknown>) => T) => {
        const mapa = new Map<number, T[]>();
        for (const l of linhas) {
          const id = Number(l.nota_id);
          mapa.set(id, [...(mapa.get(id) ?? []), peca(l)]);
        }
        return mapa;
      };
      const marcadosEm = juntar(marcas.rows, l => ({
        id: String(l.usuario_id),
        nome: String(l.nome ?? 'Alguém'),
        foto: l.foto_url == null ? null : String(l.foto_url),
      }));
      const vistosEm = juntar(vistos.rows, l => ({ usuario_id: String(l.usuario_id), em: String(l.visto_em) }));
      const reacoesEm = juntar(reacoes.rows, l => ({
        usuario_id: String(l.usuario_id), tipo: String(l.tipo), nome: String(l.nome ?? 'Alguém'),
      }));
      return {
        status: 200,
        body: {
          notas: notas.rows.map(n => ({
            id: Number(n.id),
            texto: String(n.texto ?? ''),
            autor_id: n.autor_id == null ? null : String(n.autor_id),
            autor_nome: String(n.autor_nome ?? ''),
            criado_em: String(n.criado_em),
            editado_em: n.editado_em == null ? null : String(n.editado_em),
            editado_por_nome: n.editado_por_nome == null ? null : String(n.editado_por_nome),
            mencoes: (marcadosEm.get(Number(n.id)) ?? []).map(m => m.id),
            marcados: marcadosEm.get(Number(n.id)) ?? [],
            vistos: vistosEm.get(Number(n.id)) ?? [],
            reacoes: reacoesEm.get(Number(n.id)) ?? [],
          })),
        },
      };
    }

    // Lista enxuta para o seletor de destinatários de notificação. Separada da
    // ação `usuarios`, que é exclusiva do dono do painel: escolher quem recebe
    // aviso não exige poder gerenciar gente, só chegar em Configurações.
    if (action === 'usuarios_notificaveis') {
      // Membro só enxerga quem divide projeto com ele. É a mesma regra da
      // listagem de projetos, aplicada à lista que alimenta todo seletor de
      // pessoa da tela - responsável de tarefa, marcação em comentário,
      // filtros. Sem isso o quadro vinha cortado por equipe mas o dropdown ao
      // lado dele mostrava a casa inteira.
      //
      // Entra também quem responde por alguma tarefa desses projetos, mesmo
      // fora da equipe: senão o seletor da tarefa apareceria vazio justamente
      // na tarefa que a pessoa está olhando.
      if (papelEfetivo(usuario?.email, usuario?.papel) === 'membro') {
        const r = await db.execute({
          sql: `
            SELECT DISTINCT u.id, u.nome, u.email, u.foto_url
            FROM usuarios u
            WHERE u.ativo = 1 AND (
              u.id = ?
              OR u.id IN (
                SELECT e.usuario_id FROM projeto_equipe e
                WHERE e.projeto_id IN (
                  SELECT projeto_id FROM projeto_equipe WHERE usuario_id = ?
                )
              )
              OR EXISTS (
                SELECT 1 FROM projeto_tarefas t, json_each(COALESCE(t.responsaveis, '[]')) d
                WHERE d.value = u.id AND t.projeto_id IN (
                  SELECT projeto_id FROM projeto_equipe WHERE usuario_id = ?
                )
              )
            )
            ORDER BY u.nome
          `,
          args: [usuario?.id ?? '', usuario?.id ?? '', usuario?.id ?? ''],
        });
        return { status: 200, body: { usuarios: r.rows } };
      }

      const r = await db.execute(`
        SELECT id, nome, email, foto_url FROM usuarios
        WHERE ativo = 1 ORDER BY nome
      `);
      return { status: 200, body: { usuarios: r.rows } };
    }

    // Gestão de usuários: a lista inteira, com papel, acesso e sessões abertas.
    // Só o dono do painel enxerga - ver `podeGerenciarUsuarios`.
    // As tarefas que quem esta logado fixou, da mais recente para a mais
    // antiga. Tarefa apagada some sozinha (o JOIN nao a acha), e a de um
    // projeto que a pessoa deixou de alcancar fica de fora: a lista nunca
    // mostra o titulo de um card que nao abre.
    if (action === 'tarefas_fixadas') {
      const r = await db.execute({
        sql: `SELECT t.id, t.titulo, t.status, t.concluida_em, p.nome AS projeto, c.cor
              FROM tarefas_fixadas f
              JOIN projeto_tarefas t ON t.id = f.tarefa_id
              LEFT JOIN projetos p ON p.id = t.projeto_id
              LEFT JOIN tarefa_status_configs c ON c.nome = t.status AND c.ativo = 1
              WHERE f.usuario_id = ?
              ORDER BY f.criado_em DESC`,
        args: [usuario.id],
      });
      const vistas = await Promise.all(r.rows.map(async l =>
        (await guardaDaEquipe(db, usuario, l.id, 'tarefa')) ? null : l));
      return {
        status: 200,
        body: {
          tarefas: vistas.filter(Boolean).map(l => ({
            id: Number(l!.id), titulo: String(l!.titulo ?? ''), status: String(l!.status ?? ''),
            cor: l!.cor != null ? String(l!.cor) : null, projeto: l!.projeto != null ? String(l!.projeto) : null,
            concluida: l!.concluida_em != null,
          })),
        },
      };
    }

    // A ficha cadastral de uma pessoa, aberta pela tela de Usuarios: os dados
    // que ela preencheu no Perfil. So quem le a tela de Usuarios (o dono do
    // painel e o master) alcanca, e a trava e a do mapa de permissoes.
    if (action === 'usuario_cadastro') {
      if (!podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
      const id = String(query.get('id') ?? '');
      const [pessoa, cad] = await Promise.all([
        db.execute({ sql: 'SELECT id, email, nome, foto_url, papel FROM usuarios WHERE id = ?', args: [id] }),
        db.execute({ sql: 'SELECT dados, atualizado_em FROM usuarios_cadastro WHERE usuario_id = ?', args: [id] }),
      ]);
      if (!pessoa.rows[0]) return { status: 404, body: { error: 'Pessoa não encontrada.' } };
      let dados: Record<string, string> = {};
      try { dados = JSON.parse(String(cad.rows[0]?.dados ?? '{}')); } catch { dados = {}; }
      await garantirPrivacidade(db);
      const [privacidade, arquivos, aloc, projetos] = await Promise.all([
        estadoDaPrivacidade(db, id),
        arquivosDoCadastro(db, id),
        db.execute({ sql: 'SELECT dados, atualizado_em, atualizado_por FROM usuarios_alocacao WHERE usuario_id = ?', args: [id] }),
        db.execute('SELECT nome FROM projetos WHERE ativo = 1 ORDER BY nome'),
      ]);
      let alocacao: Record<string, string> = {};
      try { alocacao = JSON.parse(String(aloc.rows[0]?.dados ?? '{}')); } catch { alocacao = {}; }
      return {
        status: 200,
        body: {
          usuario: pessoa.rows[0], cadastro: dados, atualizado_em: cad.rows[0]?.atualizado_em ?? null,
          privacidade, arquivos,
          alocacao, alocacao_atualizada_em: aloc.rows[0]?.atualizado_em ?? null,
          alocacao_atualizada_por: aloc.rows[0]?.atualizado_por ?? null,
          projetos: projetos.rows.map(p => String(p.nome)),
        },
      };
    }

    if (action === 'usuarios') {
      if (!podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
      const agora = new Date().toISOString();
      const [lista, sessoes] = await Promise.all([
        // A ordem final é dada em JS, pelo papel *efetivo* - ver o sort abaixo.
        // Aqui fica só o critério de desempate, que o banco resolve de graça.
        db.execute(`
          SELECT id, email, nome, foto_url, papel, ativo, convidado, criado_em,
                 -- O uso da sessao entra na conta: por muito tempo so o login
                 -- gravava o ultimo acesso, e a data de quem ainda nao voltou
                 -- desde entao esta atrasada.
                 NULLIF(MAX(COALESCE(ultimo_acesso, ''), COALESCE((SELECT MAX(s.visto_em)
                   FROM admin_sessions s WHERE s.usuario_id = usuarios.id), '')), '') AS ultimo_acesso,
                 senha_hash IS NOT NULL AS tem_senha, mcp_habilitado,
                 (SELECT c.atualizado_em FROM usuarios_cadastro c WHERE c.usuario_id = usuarios.id) AS cadastro_em
          FROM usuarios
          ORDER BY ativo DESC, ultimo_acesso DESC, nome
        `),
        // Quem está com o painel aberto agora. Uma pessoa pode ter mais de uma
        // sessão viva (outro navegador, outro computador), daí o COUNT.
        db.execute({
          // Pelo último uso, e não pela validade: com a janela deslizante,
          // "sessão viva" quer dizer só "entrou na última semana".
          sql: `SELECT usuario_id, COUNT(*) c FROM admin_sessions
                WHERE expires_at > ? AND usuario_id IS NOT NULL
                  AND COALESCE(visto_em, created_at) > ?
                GROUP BY usuario_id`,
          args: [agora, new Date(Date.now() - SESSAO_ATIVA_MS).toISOString()],
        }),
      ]);
      const abertas = new Map(sessoes.rows.map(r => [String(r.usuario_id), Number(r.c)]));
      // A última vez, no mês, em que a sessão de cada um foi usada por fora.
      const fora = new Map((await db.execute({
        sql: `SELECT usuario_id, MAX(criado_em) AS em FROM auditoria WHERE acao = ? AND criado_em > ? GROUP BY usuario_id`,
        args: [ACESSO_FORA, new Date(Date.now() - 30 * DIA_MS).toISOString()],
      })).rows.map(r => [String(r.usuario_id), String(r.em)]));
      const usuarios = lista.rows.map(r => {
        const email = String(r.email);
        return {
          id: String(r.id),
          email,
          nome: String(r.nome),
          foto_url: r.foto_url != null ? String(r.foto_url) : null,
          papel: papelEfetivo(email, r.papel),
          ativo: Number(r.ativo) === 1,
          // Quem entra por convite, e não pelo domínio da casa.
          convidado: Number(r.convidado) === 1,
          // Tem senha definida: pode entrar sem Google, pela porta alternativa.
          tem_senha: Number(r.tem_senha) === 1,
          // Acesso à IA (o MCP do portal): ligado pessoa a pessoa, por um admin.
          ia: Number(r.mcp_habilitado) === 1,
          // Quando mexeu no próprio cadastro pela última vez; nulo é "nunca".
          cadastro_em: r.cadastro_em != null ? String(r.cadastro_em) : null,
          criado_em: String(r.criado_em ?? ''),
          ultimo_acesso: r.ultimo_acesso != null ? String(r.ultimo_acesso) : null,
          sessoes_abertas: abertas.get(String(r.id)) ?? 0,
          fora_da_tela_em: fora.get(String(r.id)) ?? null,
        };
      });
      // Admin no topo, depois Master, depois Membro. A ordenação é aqui, e não
      // no ORDER BY, porque quem manda é o papel efetivo (que sai do e-mail) e
      // não a coluna - ela só se acerta na entrada seguinte da pessoa. Dentro de
      // cada papel, quem perdeu o acesso desce, e o resto vem do SQL: último
      // acesso mais recente primeiro, nome como desempate. O `sort` do JS é
      // estável, então essa ordem de base é preservada.
      usuarios.sort((a, b) =>
        ordemPapel(a.papel) - ordemPapel(b.papel) ||
        Number(b.ativo) - Number(a.ativo)
      );
      return { status: 200, body: { usuarios, admin_email: emailAdmin() } };
    }

    if (action === 'board') {
      // Paraleliza as duas consultas - cada round-trip ao banco custa latência
      const [statuses, subs] = await Promise.all([
      db.execute(
        'SELECT * FROM status_configs WHERE ativo = 1 ORDER BY ordem'
      ),
      db.execute(`
        SELECT
          s.id, s.created_at,
          s.empresa, s.cnpj,
          s.contato_nome, s.contato_cargo, s.contato_email, s.contato_telefone,
          s.origem, s.interesse, s.valor_estimado,
          CAST(s.parcelas AS INTEGER) AS parcelas,
          s.responsavel_id, u.nome AS responsavel_nome, u.foto_url AS responsavel_foto,
          s.proxima_acao, s.proxima_acao_em, s.motivo_perda,
          COUNT(DISTINCT a.id) + (SELECT COUNT(*) FROM oportunidade_etapa_arquivos ea WHERE ea.oportunidade_id = s.id) AS arquivo_count,
          (SELECT COUNT(*) FROM oportunidade_eventos c WHERE c.oportunidade_id = s.id AND c.tipo = 'comentario') AS comentario_count,
          (SELECT COUNT(*) FROM oportunidade_pendencias p WHERE p.oportunidade_id = s.id AND p.resolvida = 0) AS pendencia_aberta_count,
          (SELECT COUNT(*) FROM oportunidade_pendencias p WHERE p.oportunidade_id = s.id) AS pendencia_total_count,
          -- O bastante para desenhar o chip: assunto, data e de onde veio. O
          -- resumo e os tópicos ficam de fora de propósito - são parágrafos por
          -- reunião, e o quadro inteiro os carregaria para mostrar um chip.
          (SELECT json_group_array(json_object(
              'id', r.id, 'assunto', r.assunto, 'data', r.data,
              'fireflies', CASE WHEN r.fireflies_id IS NULL THEN 0 ELSE 1 END))
           FROM projeto_reunioes r WHERE r.oportunidade_id = s.id) AS reunioes,
          -- As propostas geradas para o lead, para o chip do card. So o que o
          -- chip mostra; os campos da apresentacao descem ao abrir a previa.
          (SELECT json_group_array(json_object(
              'id', pg.id, 'subtitulo', pg.subtitulo, 'versao', pg.versao,
              'atualizado_em', pg.atualizado_em,
              -- A de fora abre pelo arquivo, e nao pelos campos.
              'externa', pg.externa, 'arquivo_nome', pg.arquivo_nome,
              'arquivo_tipo', pg.arquivo_tipo, 'arquivo_partes', pg.arquivo_partes))
           FROM propostas_geradas pg WHERE pg.oportunidade_id = s.id) AS propostas,
          curr.status_id AS current_status_id,
          curr.criado_em  AS status_since
        FROM oportunidades s
        LEFT JOIN usuarios u ON u.id = s.responsavel_id
        LEFT JOIN oportunidade_arquivos a ON a.oportunidade_id = s.id
        LEFT JOIN (
          SELECT e.oportunidade_id, e.status_id, e.criado_em
          FROM oportunidade_eventos e
          WHERE e.tipo = 'status_change'
            AND e.id = (
              SELECT MAX(e2.id) FROM oportunidade_eventos e2
              WHERE e2.oportunidade_id = e.oportunidade_id AND e2.tipo = 'status_change'
            )
        ) curr ON curr.oportunidade_id = s.id
        WHERE s.deleted_at IS NULL
        GROUP BY s.id
        ORDER BY s.created_at DESC
      `),
      ]);
      return {
        status: 200,
        body: {
          statuses: statuses.rows,
          // O JSON vira lista aqui, e não na tela: o quadro tem um formato só,
          // e desmontar texto no navegador seria repetir isto em cada visão.
          submissions: subs.rows.map(r => ({
            ...r,
            reunioes: JSON.parse(String(r.reunioes ?? '[]')) as unknown[],
            propostas: JSON.parse(String(r.propostas ?? '[]')) as unknown[],
          })),
        },
      };
    }

    // Busca rápida global (⌘K): as oportunidades do funil.
    // Casa por empresa, nome do contato, CNPJ (com ou sem máscara) e id do card.
    if (action === 'quick_search') {
      const raw = (query.get('q') ?? '').trim();
      if (raw.length < 2) return { status: 200, body: { oportunidades: [], projetos: [], entregas: [], tarefas: [] } };

      // A busca é livre para qualquer sessão, mas o resultado não: quem não
      // enxerga o kanban não pode achar cards dele por aqui. Sem este filtro a
      // busca rápida seria a porta dos fundos das duas páginas.
      const veOportunidades = pode(permissoes, 'oportunidades:ver');
      const veProjetos = pode(permissoes, 'projetos:ver');
      const veTarefas = pode(permissoes, 'tarefas:ver');
      if (!veOportunidades && !veProjetos && !veTarefas) {
        return { status: 200, body: { oportunidades: [], projetos: [], entregas: [], tarefas: [] } };
      }

      const digits = raw.replace(/\D/g, '');
      const LIMIT = 8;
      // "#1014" é o número da tarefa, e só ela: a busca vai direto ao id, sem
      // o teto das mil mais recentes, e não mistura oportunidade nem projeto.
      const numeroDaTarefa = /^#\s*(\d+)$/.exec(raw)?.[1] ?? null;

      // A dobra (minúscula, sem acento, sem pontuação) acontece aqui, e não em
      // SQL: uma pilha de 37 REPLACE aninhados por coluna estoura o parser do
      // Turso antes de a consulta rodar. O funil é pequeno o bastante para o
      // filtro caber na memória - e a comparação fica igual à do resto da casa.
      const linhas = !veOportunidades || numeroDaTarefa ? { rows: [] as Record<string, unknown>[] } : await db.execute(`
        SELECT
          s.id, s.created_at, s.empresa, s.cnpj, s.contato_nome, s.valor_estimado,
          st.nome AS status_nome, st.cor AS status_cor
        FROM oportunidades s
        LEFT JOIN status_configs st ON st.id = (
          SELECT e.status_id FROM oportunidade_eventos e
          WHERE e.oportunidade_id = s.id AND e.tipo = 'status_change'
          ORDER BY e.id DESC LIMIT 1
        )
        WHERE s.deleted_at IS NULL
        ORDER BY s.created_at DESC
        LIMIT 1000
      `);

      const alvo = foldTerm(raw);
      const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
      const achados = linhas.rows.filter(r => {
        if (foldTerm(String(r.empresa ?? '')).includes(alvo)) return true;
        if (foldTerm(String(r.contato_nome ?? '')).includes(alvo)) return true;
        if (foldTerm(String(r.id ?? '')).includes(alvo)) return true;
        return !!digits && digits.length >= 3 && soDigitos(r.cnpj).includes(digits);
      }).slice(0, LIMIT);

      // Projeto e tarefa, pelo nome. O recorte de equipe e o mesmo da tela de
      // Projetos: quem so enxerga o que e seu nao acha aqui o que nao acharia
      // la - a busca rapida nao pode ser a porta dos fundos de nenhuma pagina.
      const soDaEquipeAqui = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      const projetos = !veProjetos || numeroDaTarefa ? { rows: [] as Record<string, unknown>[] } : await db.execute({
        sql: `
          SELECT p.id, p.codigo, p.nome, p.status, c.nome AS cliente_nome
          FROM projetos p
          LEFT JOIN clientes c ON c.id = p.cliente_id
          WHERE p.ativo = 1
            AND (? = 0 OR EXISTS (
              SELECT 1 FROM projeto_equipe e
              WHERE e.projeto_id = p.id AND e.usuario_id = ?
            ))
          ORDER BY p.criado_em DESC
          LIMIT 500
        `,
        args: [soDaEquipeAqui ? 1 : 0, usuario?.id ?? ''],
      });
      const projetosAchados = projetos.rows.filter(r =>
        foldTerm(String(r.nome ?? '')).includes(alvo)
        || foldTerm(String(r.codigo ?? '')).includes(alvo)).slice(0, LIMIT);

      // A entrega mora na ficha do projeto: quem acha uma é quem acharia a
      // outra. As canceladas vêm por último - quem procura quase nunca quer uma.
      const entregas = !veProjetos || numeroDaTarefa ? { rows: [] as Record<string, unknown>[] } : await db.execute({
        sql: `
          SELECT e.id, e.titulo, e.status, e.marcador, e.projeto_id, p.nome AS projeto_nome
          FROM projeto_entregas e
          JOIN projetos p ON p.id = e.projeto_id
          WHERE p.ativo = 1
            AND (? = 0 OR EXISTS (
              SELECT 1 FROM projeto_equipe m
              WHERE m.projeto_id = p.id AND m.usuario_id = ?
            ))
          ORDER BY e.status = 'Cancelada', p.criado_em DESC, e.ordem, e.id
          LIMIT 2000
        `,
        args: [soDaEquipeAqui ? 1 : 0, usuario?.id ?? ''],
      });
      // Só letras e números: o título traz o código ("PRC-016 · Fechar o mês"), e
      // ele é digitado de todo jeito - "prc 016", "prc016", "prc-016 fechar".
      const seco = (v: unknown) => foldTerm(String(v ?? '')).replace(/[^\p{L}\p{N}]/gu, '');
      const alvoSeco = seco(raw);
      const entregasAchadas = !alvoSeco ? [] : entregas.rows
        .filter(r => seco(r.titulo).includes(alvoSeco)).slice(0, LIMIT);
      // "Em andamento" e "Bloqueada" não estão gravados: saem das tarefas, pela
      // mesma regra da ficha, senão a busca diria outra coisa da mesma entrega.
      if (entregasAchadas.length) {
        const marcas = entregasAchadas.map(() => '?').join(',');
        const ids = entregasAchadas.map(e => Number(e.id));
        const [etapas, delas] = await Promise.all([
          etapasDeTarefa(db),
          db.execute({
            sql: `SELECT t.status, t.prioridade, t.etiquetas, t.entrega_id, t.entregas FROM projeto_tarefas t
                  WHERE t.entrega_id IN (${marcas})
                     OR EXISTS (SELECT 1 FROM json_each(COALESCE(t.entregas, '[]')) j WHERE j.value IN (${marcas}))`,
            args: [...ids, ...ids],
          }),
        ]);
        for (const e of entregasAchadas) {
          if (STATUS_MANUAL.includes(String(e.status)) && String(e.status) !== 'Planejada') continue;
          e.status = statusDeduzido(delas.rows.filter(t => entregasDaTarefa(t).includes(Number(e.id))), etapas);
        }
      }

      const tarefas = !veTarefas ? { rows: [] as Record<string, unknown>[] } : await db.execute({
        sql: `
          SELECT t.id, t.titulo, t.status, t.projeto_id, p.nome AS projeto_nome,
                 -- A cor da etapa, para a pílula da busca sair na cor do quadro.
                 (SELECT sc.cor FROM tarefa_status_configs sc WHERE sc.nome = t.status
                  ORDER BY sc.ativo DESC, sc.id LIMIT 1) AS status_cor
          FROM projeto_tarefas t
          JOIN projetos p ON p.id = t.projeto_id
          WHERE (p.ativo = 1 OR p.id = ?)
            AND (? = 0 OR p.id = ? OR EXISTS (
              SELECT 1 FROM projeto_equipe e
              WHERE e.projeto_id = p.id AND e.usuario_id = ?
            ))
            -- Pelo número: a própria tarefa e, depois dela, as que começam
            -- com os mesmos dígitos, para "#10" já mostrar o caminho.
            AND (? IS NULL OR CAST(t.id AS TEXT) LIKE ? || '%')
          ORDER BY ${numeroDaTarefa ? 'CAST(t.id AS TEXT) = ? DESC, t.id' : 't.id DESC'}
          LIMIT ${numeroDaTarefa ? LIMIT : 1000}
        `,
        args: [PROJETO_GERAL, soDaEquipeAqui ? 1 : 0, PROJETO_GERAL, usuario?.id ?? '',
          numeroDaTarefa, numeroDaTarefa, ...(numeroDaTarefa ? [numeroDaTarefa] : [])],
      });
      const tarefasAchadas = numeroDaTarefa ? tarefas.rows : tarefas.rows
        .filter(r => foldTerm(String(r.titulo ?? '')).includes(alvo)).slice(0, LIMIT);

      return {
        status: 200,
        body: {
          oportunidades: achados,
          projetos: projetosAchados,
          entregas: entregasAchadas,
          tarefas: tarefasAchadas,
        },
      };
    }

    if (action === 'status_configs') {
      const [statuses, notifs] = await Promise.all([
        db.execute('SELECT * FROM status_configs WHERE ativo = 1 ORDER BY ordem'),
        db.execute(`SELECT n.*, u.nome AS usuario_nome, u.email AS usuario_email,
                            u.foto_url AS usuario_foto
                     FROM status_notificacoes n JOIN usuarios u ON u.id = n.usuario_id
                     ORDER BY u.nome`),
      ]);
      const result = statuses.rows.map(s => ({
        ...s,
        notificacoes: notifs.rows.filter(n => Number(n.status_id) === Number(s.id)),
      }));
      return { status: 200, body: { statuses: result } };
    }

    // Etapas do quadro de tarefas. A tela de Tarefas monta as colunas com isto,
    // e Configurações > Etapas edita a mesma lista.
    // A retrospectiva do ano de quem pergunta, para o tema do Ano Novo.
    if (action === 'retrospectiva') {
      if (!usuario.id) return { status: 400, body: { error: 'Sessão sem usuário.' } };
      return { status: 200, body: await retrospectiva(db, usuario.id) };
    }

    if (action === 'tarefa_status_configs') {
      // Sem a lista de inscritos: quem a etapa avisa e dito por papel, na
      // propria linha dela.
      const etapas = await db.execute(
        'SELECT * FROM tarefa_status_configs WHERE ativo = 1 ORDER BY ordem, id');
      return {
        status: 200,
        body: {
          statuses: etapas.rows.map(e => ({
            ...e,
            // As duas listas chegam prontas, como na etiqueta: a tela não
            // deveria precisar saber que isto mora como JSON.
            papeis: JSON.parse(String(e.papeis ?? '[]')) as string[],
            notificar_papeis: JSON.parse(String(e.notificar_papeis ?? '[]')) as string[],
            mover_papeis: JSON.parse(String(e.mover_papeis ?? '[]')) as string[],
          })),
        },
      };
    }

    // Quantas tarefas carregam a etiqueta. É o que o aviso de exclusão mostra.
    if (action === 'tarefa_etiqueta_uso') {
      const nome = query.get('nome') ?? '';
      const r = await db.execute({
        sql: 'SELECT id, etiquetas FROM projeto_tarefas WHERE etiquetas LIKE ?',
        args: [`%${nome}%`],
      });
      const count = r.rows.filter(l =>
        (JSON.parse(String(l.etiquetas ?? '[]')) as string[]).includes(nome)).length;
      return { status: 200, body: { count } };
    }

    if (action === 'tarefa_etiquetas') {
      const [r, cfg] = await Promise.all([
        db.execute('SELECT * FROM tarefa_etiquetas WHERE ativo = 1 ORDER BY ordem, id'),
        db.execute({
          sql: 'SELECT valor FROM app_config WHERE chave = ?',
          args: [CHAVE_ETIQUETA_POR_PAPEL],
        }),
      ]);
      return {
        status: 200,
        body: {
          etiquetas: r.rows.map(e => ({
            ...e,
            papeis: JSON.parse(String(e.papeis ?? '[]')) as string[],
          })),
          // A regra nasce desligada: ligá-la sem querer esconderia etiqueta de
          // quem já usa o sistema.
          porPapel: String(cfg.rows[0]?.valor ?? '0') === '1',
        },
      };
    }

    // Quantas tarefas moram numa etapa. É o que decide se excluir pede destino.
    if (action === 'tarefa_status_card_count') {
      const nome = query.get('nome') ?? '';
      const r = await db.execute({
        sql: 'SELECT COUNT(*) as count FROM projeto_tarefas WHERE status = ?',
        args: [nome],
      });
      return { status: 200, body: { count: Number(r.rows[0]?.count ?? 0) } };
    }

    if (action === 'status_card_count') {
      const statusId = query.get('status_id');
      // Count cards whose latest status_change points to this stage (active or inactive)
      const r = await db.execute({
        sql: `SELECT COUNT(*) as count FROM oportunidades s
              INNER JOIN (
                SELECT e.oportunidade_id FROM oportunidade_eventos e
                WHERE e.tipo = 'status_change' AND CAST(e.status_id AS TEXT) = CAST(? AS TEXT)
                  AND e.id = (
                    SELECT MAX(e2.id) FROM oportunidade_eventos e2
                    WHERE e2.oportunidade_id = e.oportunidade_id AND e2.tipo = 'status_change'
                  )
              ) curr ON curr.oportunidade_id = s.id
              WHERE s.deleted_at IS NULL`,
        args: [statusId],
      });
      return { status: 200, body: { count: Number(r.rows[0]?.count ?? 0) } };
    }

    // Credenciais da DEPS vivem em variáveis de ambiente - a UI
    // só reflete o que está configurado; o segredo nunca sai do servidor.
    if (action === 'deps_config') {
      const email = process.env.DEPS_EMAIL ?? '';
      const senha = process.env.DEPS_SENHA ?? '';
      return {
        status: 200,
        body: {
          has_credentials: !!(email && senha),
          email,
          produto_pj: process.env.DEPS_PRODUTO_PJ ?? '',
          produto_pf: process.env.DEPS_PRODUTO_PF ?? '',
        },
      };
    }

    // Histórico de análises de crédito. Filtros opcionais: q (cedente/sacado/
    // protocolo), status, de/ate (data ISO yyyy-mm-dd). Sem snapshot - a lista
    // só precisa dos campos de prateleira.
    // Relatórios DEPS (cedente/sacado) salvos de uma oportunidade - para o link no balão.
    if (action === 'deps_by_oportunidade') {
      const sid = query.get('oportunidade_id');
      if (!sid) return { status: 400, body: { error: 'oportunidade_id required' } };
      // Mais recente por alvo (agrupa por alvo, pega o maior id).
      const r = await db.execute({
        sql: `SELECT d.alvo, d.nome, d.documento, d.norm_json, d.raw_json, d.criado_em
              FROM oportunidade_deps d
              WHERE d.oportunidade_id = ? AND d.id = (
                SELECT MAX(d2.id) FROM oportunidade_deps d2 WHERE d2.oportunidade_id = d.oportunidade_id AND d2.alvo = d.alvo
              )`,
        args: [sid],
      });
      const deps: Record<string, any> = {};
      for (const row of r.rows as any[]) {
        let norm = null; try { norm = JSON.parse(String(row.norm_json)); } catch { /* ignore */ }
        // raw_json é opcional: registros gravados antes da migração não têm o bruto.
        let raw = null; try { raw = row.raw_json ? JSON.parse(String(row.raw_json)) : null; } catch { /* ignore */ }
        if (norm) deps[String(row.alvo)] = { nome: row.nome, documento: row.documento, norm, raw, criado_em: row.criado_em };
      }
      return { status: 200, body: { deps } };
    }

    // Pendências de uma oportunidade (leve) - usada ao mover no board para pré-preencher
    // o modal de "Registrar pendências" com as pendências já existentes.
    if (action === 'pendencias_by_oportunidade') {
      const sid = query.get('oportunidade_id');
      if (!sid) return { status: 400, body: { error: 'oportunidade_id required' } };
      const r = await db.execute({
        sql: 'SELECT id, descricao, categoria, resolvida FROM oportunidade_pendencias WHERE oportunidade_id = ? ORDER BY resolvida ASC, criado_em ASC',
        args: [sid],
      });
      return { status: 200, body: { pendencias: r.rows } };
    }

    // Detalhe de uma análise - inclui snapshot e parecer da IA (reimpressão)
    // ── Projetos ──────────────────────────────────────────────────────────
    if (action === 'projetos') {
      // Membro só enxerga projeto em que está na equipe. O corte é aqui, e não
      // na tela: filtrar no front mandaria a base inteira para o navegador de
      // quem não deve vê-la.
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      // A carga da tela de Tarefas (`quadro=1`): só o que o quadro e a ficha da
      // tarefa leem. Ficam de fora a descrição de cada tarefa (desce quando a
      // ficha abre), as tarefas do arquivo (descem aos poucos, por
      // `tarefas_sob_demanda`), os arquivos e as evidências, e as
      // reuniões que não estão presas a uma entrega. As contas da entrega
      // continuam vendo todas as tarefas: o que sai é só o que viaja.
      const doQuadro = query.get('quadro') === '1';
      const semLinhas = Promise.resolve({ rows: [] as Record<string, unknown>[] });

      // As etapas entram na mesma leva. Sozinhas, antes das outras, elas
      // custavam uma ida e volta inteira ao banco em cada recarregamento - e a
      // listagem é o que roda depois de toda ação da tela.
      const [etapasTarefa, projs, equipe, arqs, clientes, reunioes, vinculos, entregas,
        evidencias, arquivosDeEntrega, tarefas, conversas, anexosDaConversa,
        acessos, trocasDeEtapa, contatosFocais] = await Promise.all([
        etapasDeTarefa(db),
        db.execute({
          sql: `
            SELECT p.*, c.nome AS cliente_nome
            FROM projetos p
            LEFT JOIN clientes c ON c.id = p.cliente_id
            WHERE (p.ativo = 1 OR p.id = ?)
              AND (? = 0 OR p.id = ? OR EXISTS (
                SELECT 1 FROM projeto_equipe e
                WHERE e.projeto_id = p.id AND e.usuario_id = ?
              ))
            -- A Geral por ultimo: quem abre uma tarefa nova sem escolher cai
            -- no primeiro da lista, e esse tem de ser um projeto de verdade.
            ORDER BY p.id = ?, p.criado_em DESC
          `,
          args: [PROJETO_GERAL, soDaEquipe ? 1 : 0, PROJETO_GERAL, usuario?.id ?? '', PROJETO_GERAL],
        }),
        db.execute(`
          SELECT e.projeto_id, e.usuario_id, e.papel, u.nome, u.email, u.foto_url, u.ativo
          FROM projeto_equipe e JOIN usuarios u ON u.id = e.usuario_id
          ORDER BY u.nome
        `),
        // O base64 fica de fora da listagem: um anexo pesado por projeto
        // tornaria o board inviável. O conteúdo vem por ação própria.
        doQuadro ? semLinhas : db.execute(`
          SELECT id, projeto_id, etiqueta, nome, tipo, tamanho, criado_em, criado_por_nome
          FROM projeto_arquivos ORDER BY criado_em
        `),
        db.execute('SELECT id, nome FROM clientes WHERE ativo = 1 ORDER BY nome'),
        // Sem a coluna `dados`: ela guarda o resumo inteiro do Fireflies, e
        // trazê-la aqui era um terço de tudo o que a listagem carregava - de
        // toda reunião de todo projeto, a cada recarregamento, para mostrar o
        // resumo de uma. Ele vem por ação própria quando o projeto abre.
        db.execute(`
          SELECT id, projeto_id, data, assunto, notas, participantes, criado_por_nome,
                 fireflies_id, link
          FROM projeto_reunioes ORDER BY data DESC, id DESC
        `),
        db.execute(`SELECT reuniao_id, tipo, alvo_id FROM reuniao_vinculos`),
        db.execute(`
          SELECT id, projeto_id, titulo, descricao, marcador, submarcador, status, prazo,
                 responsaveis, links, ordem, prioridade, pontos_focais
          FROM projeto_entregas ORDER BY ordem, id
        `),
        // Sem o base64: a listagem carregaria o conteúdo de todo arquivo de
        // todo projeto. O conteúdo vem por ação própria, ao baixar.
        doQuadro ? semLinhas : db.execute(`
          SELECT id, entrega_id, nome, tipo, tamanho, comentario, etapa, criado_em, criado_por_nome
          FROM entrega_evidencias ORDER BY criado_em
        `),
        // Sem o base64: a listagem carrega dezenas de entregas de uma vez, e o
        // conteúdo desce quando alguém pede aquele arquivo.
        doQuadro ? semLinhas : db.execute(`
          SELECT id, entrega_id, nome, tipo, tamanho, criado_em, criado_por_nome
          FROM entrega_arquivos ORDER BY criado_em
        `),
        db.execute(`
          SELECT t.id, t.projeto_id, t.projetos, t.entrega_id, t.entregas, t.titulo,
                 ${doQuadro ? '' : 't.descricao,'} t.status,
                 t.prioridade, t.complexidade,
                 t.responsavel_id, t.responsaveis, t.prazo, t.etiquetas, t.ordem, t.concluida_em,
                 t.criado_em,
                 u.nome AS responsavel_nome, u.email AS responsavel_email, u.foto_url AS responsavel_foto
          FROM projeto_tarefas t
          LEFT JOIN usuarios u ON u.id = t.responsavel_id
          ORDER BY t.ordem, t.id
        `),
        // Quantos comentários e quantos anexos cada tarefa tem. Contagem por
        // grupo, e não uma subconsulta por linha: o quadro carrega centenas de
        // tarefas de uma vez, e ali a diferença aparece.
        db.execute(`
          SELECT tarefa_id, COUNT(*) AS n FROM tarefa_comentarios GROUP BY tarefa_id
        `),
        db.execute(`
          SELECT c.tarefa_id, COUNT(*) AS n
          FROM tarefa_comentario_anexos a
          JOIN tarefa_comentarios c ON c.id = a.comentario_id
          GROUP BY c.tarefa_id
        `),
        // A senha fica de fora, sempre: a ficha mostra o rotulo e o usuario, e
        // o resto desce por acao propria quando alguem pede para ver. Vem tambem
        // na carga do quadro, porque a ficha da tarefa os mostra; quem so ve
        // tarefas, sem ver projetos, fica sem - a senha ja lhe seria recusada.
        !pode(permissoes, 'projetos:ver') ? semLinhas : db.execute(`
          SELECT id, projeto_id, rotulo, usuario, url, ordem,
                 segredo IS NOT NULL AND segredo <> '' AS tem_senha,
                 criado_em, criado_por_nome, atualizado_em, atualizado_por_nome
          FROM projeto_acessos ORDER BY ordem, id
        `),
        // As trocas de etapa do diário, de onde se contam os retornos e as
        // entregas de cada tarefa (ver src/lib/retornos.ts). Só as colunas que
        // a conta usa: o diário tem uma linha por campo alterado.
        db.execute(`
          SELECT tarefa_id, de, para, usuario_nome, criado_em
          FROM tarefa_eventos WHERE campo = 'status' ORDER BY id
        `),
        db.execute('SELECT projeto_id, nome, whatsapp, email FROM projeto_contatos_focais ORDER BY nome'),
      ]);
      const nComentarios = new Map(conversas.rows.map(r => [Number(r.tarefa_id), Number(r.n)]));
      const nAnexos = new Map(anexosDaConversa.rows.map(r => [Number(r.tarefa_id), Number(r.n)]));
      const regraRetorno = regraDasEtapas(etapasTarefa);
      const giro = giroDasTrocas(trocasDeEtapa.rows, regraRetorno);
      // As etapas que a carga do quadro deixa de fora: descem aos poucos.
      const doArquivo = new Set(doQuadro ? etapasDoArquivo(etapasTarefa.nomes, etapasTarefa.conclusivas) : []);
      // A Geral nasce na primeira leitura que nao a encontra, e nao no
      // `migrarSchema`: la ela custaria uma ida ao banco a cada processo novo,
      // e aqui custa uma so, na vida inteira da base.
      const linhasDeProjeto = [...projs.rows] as Record<string, unknown>[];
      if (!linhasDeProjeto.some(p => p.id === PROJETO_GERAL)) {
        const criadoEm = new Date().toISOString();
        await db.execute({
          sql: `INSERT OR IGNORE INTO projetos (id, nome, status, prioridade, ativo, criado_em)
                VALUES (?, 'Geral', 'Em andamento', 'Média', 0, ?)`,
          args: [PROJETO_GERAL, criadoEm],
        });
        linhasDeProjeto.push({
          id: PROJETO_GERAL, codigo: null, nome: 'Geral', cliente_id: null, cliente_nome: null,
          status: 'Em andamento', prioridade: 'Média', progresso: 0, ativo: 0, criado_em: criadoEm,
          planning_ordem: null,
        });
      }
      const projetos = linhasDeProjeto.map(p => ({
        ...p,
        // O banco guarda JSON; a tela quer a lista pronta, como nas tarefas.
        repositorios: linksDoProjeto(p.repositorios, p.repositorio, MAX_REPOSITORIOS),
        drives: linksDoProjeto(p.drives, p.drive, MAX_DRIVES),
        equipe: equipe.rows.filter(e => e.projeto_id === p.id)
          .map(e => ({
            id: e.usuario_id, nome: e.nome, email: e.email, foto_url: e.foto_url, papel: e.papel,
            ativo: Number(e.ativo) === 1,
          })),
        arquivos: arqs.rows.filter(a => a.projeto_id === p.id),
        contatos_focais: contatosFocais.rows.filter(c => c.projeto_id === p.id)
          .map((c): ContatoFocal => ({
            nome: String(c.nome), whatsapp: (c.whatsapp as string | null) ?? null, email: (c.email as string | null) ?? null,
          })),
        entregas: entregas.rows.filter(x => x.projeto_id === p.id).map(x => {
          // A tarefa conta em cada entrega a que serve, e não só na principal.
          const daEntrega = tarefas.rows.filter(t => entregasDaTarefa(t).includes(Number(x.id)));
          // O estado gravado só vale quando é resolução de alguém. Nos demais
          // casos quem manda são as tarefas, e é aqui que isso é resolvido -
          // uma coluna a mais no banco ficaria velha a cada tarefa movida.
          const status = STATUS_MANUAL.includes(String(x.status)) && String(x.status) !== 'Planejada'
            ? String(x.status)
            : statusDeduzido(daEntrega, etapasTarefa);
          return {
            ...x,
            responsaveis: JSON.parse(String(x.responsaveis ?? '[]')) as string[],
            pontos_focais: lerPontosFocais(x.pontos_focais),
            links: JSON.parse(String(x.links ?? '[]')) as { label: string; url: string }[],
            evidencias: evidencias.rows.filter(e => e.entrega_id === x.id),
            arquivos: arquivosDeEntrega.rows.filter(a => a.entrega_id === x.id),
            status,
            // A contagem que aparece na entrega é a mesma que gera o
            // percentual, então também deixa as desconsideradas de fora.
            tarefas_total: daEntrega.filter(t => !etapasTarefa.desconsideradas.has(String(t.status))).length,
            tarefas_feitas: daEntrega.filter(t => etapasTarefa.conclusivas.has(String(t.status))).length,
            progresso: progressoDaEntrega(daEntrega, etapasTarefa, status),
          };
        }),
        // A tarefa entra na lista de todos os projetos dela: e a mesma tarefa
        // vista de dois lugares, e nao uma copia em cada um.
        tarefas: tarefas.rows
          .filter(t => projetosDaTarefa(t).includes(String(p.id)) && !doArquivo.has(String(t.status)))
          .map(t => ({
          ...t,
          etiquetas: JSON.parse(String(t.etiquetas ?? '[]')) as string[],
          // O banco guarda JSON; a tela quer a lista pronta, como nas entregas.
          responsaveis: donosDaTarefa(t),
          projetos: projetosDaTarefa(t),
          entregas: entregasDaTarefa(t),
          // Só os números: o conteúdo da conversa desce quando o card abre.
          comentarios: nComentarios.get(Number(t.id)) ?? 0,
          anexos: nAnexos.get(Number(t.id)) ?? 0,
          ...((g) => (g ? {
            retornos: g.retornos, ultimo_retorno: g.ultimo, entregues_em: g.entregues_em, retornos_em: g.retornos_em,
            // O selo, já resolvido: a tela recalcula com a etapa de agora (que
            // muda no gesto, antes da gravação); quem só lê, como o MCP, usa este.
            retorno_aceso: g.retornos > 0 && regraRetorno.antesDaEntrega(String(t.status)),
          } : {}))(giro.get(Number(t.id))),
        })),
        acessos: acessos.rows.filter(a => a.projeto_id === p.id).map(a => ({
          ...a,
          // O SQLite devolve 0/1; a tela quer a resposta.
          tem_senha: Number(a.tem_senha) === 1,
        })),
        reunioes: reunioes.rows.filter(x => x.projeto_id === p.id).map(x => ({
          ...x,
          // O banco guarda JSON; a tela quer a lista pronta.
          participantes: JSON.parse(String(x.participantes ?? '[]')) as string[],
          // Onde a reunião foi tratada. Vai junto para os dois lados poderem
          // desenhar o vínculo sem uma segunda ida ao servidor.
          entregas: vinculos.rows
            .filter(v => Number(v.reuniao_id) === Number(x.id) && v.tipo === 'entrega')
            .map(v => Number(v.alvo_id)),
        }))
          // A ficha da tarefa só mostra as reuniões da entrega dela.
          .filter(x => !doQuadro || x.entregas.length > 0),
      }));
      if (!doQuadro) return { status: 200, body: { projetos, clientes: clientes.rows } };

      // O resumo do arquivo, sem as tarefas: quantas há em cada etapa dele, e
      // os valores que elas usam, para os filtros oferecerem o que existe lá
      // também (a etiqueta que só sobrou em tarefa concluída, por exemplo).
      // Conta a tarefa que esta pessoa enxerga, pelo mesmo corte dos projetos.
      const visiveis = new Set(linhasDeProjeto.map(p => String(p.id)));
      const totais: Record<string, number> = Object.fromEntries([...doArquivo].map(n => [n, 0]));
      const usos = {
        projetos: new Set<string>(), responsaveis: new Set<string>(), etiquetas: new Set<string>(),
        entregas: new Set<number>(), complexidades: new Set<string>(),
      };
      for (const t of tarefas.rows) {
        if (!doArquivo.has(String(t.status))) continue;
        const dela = projetosDaTarefa(t).filter(id => visiveis.has(id));
        if (dela.length === 0) continue;
        totais[String(t.status)]++;
        dela.forEach(id => usos.projetos.add(id));
        donosDaTarefa(t).forEach(id => usos.responsaveis.add(id));
        (JSON.parse(String(t.etiquetas ?? '[]')) as string[]).forEach(e => usos.etiquetas.add(e));
        entregasDaTarefa(t).forEach(id => usos.entregas.add(id));
        usos.complexidades.add(String(t.complexidade ?? ''));
      }
      return {
        status: 200,
        body: {
          projetos,
          clientes: clientes.rows,
          arquivo: {
            etapas: [...doArquivo],
            totais,
            usos: {
              projetos: [...usos.projetos], responsaveis: [...usos.responsaveis], etiquetas: [...usos.etiquetas],
              entregas: [...usos.entregas], complexidades: [...usos.complexidades],
            },
          },
        },
      };
    }

    // ── Tarefas sob demanda ────────────────────────────────────────────────
    // O que a carga do quadro (`projetos` com `quadro=1`) deixa de fora, em
    // pedaços: as páginas do arquivo (a etapa que fecha e as que vêm depois
    // dela), já no recorte e na ordem da tela; quantas o recorte tem em cada
    // etapa; e tarefas pelo id, com a descrição, para a ficha que abre, a cópia
    // e a exportação.
    //
    //   escopo        arquivo (padrão), abertas (o resto) ou todas
    //   etapa         só uma etapa
    //   ids           só estas tarefas, separadas por vírgula
    //   f             o recorte da tela, em JSON (ver src/lib/filtroDeTarefas.ts)
    //   ordem         a ordem da tela; recentes=1 liga "Recentes"
    //   cursor        de onde a página começa
    //   limite        o tamanho da página (até 200; 0 só conta; `tudo` traz todas)
    //   descricao=1   as linhas vêm com a descrição
    //   contar=1      vem também o total de cada etapa no recorte
    //   so_ids=1      vêm só os ids do recorte, sem linha nenhuma
    //
    // Filtra e ordena aqui, com a mesma regra da tela: a página que chega tem
    // de encaixar na fila que já está desenhada.
    if (action === 'tarefas_sob_demanda') {
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      let filtro: FiltroDeTarefas = {};
      try {
        const f = JSON.parse(String(query.get('f') ?? '{}'));
        if (f && typeof f === 'object') filtro = f as FiltroDeTarefas;
      } catch { /* recorte ilegível: sem recorte */ }
      const ids = String(query.get('ids') ?? '').split(',')
        .map(x => Number(x.trim())).filter(n => Number.isFinite(n) && n > 0);
      const escopo = String(query.get('escopo') ?? 'arquivo');
      const etapa = query.get('etapa');
      const comDescricao = query.get('descricao') === '1';
      // A busca por texto passa pela descrição, que o quadro não tem. Aqui ela
      // sai do banco para a conta, e só viaja na resposta quando pedida.
      const buscaPorTexto = !!filtro.busca?.trim() && !/^#\s*\d+$/.test(filtro.busca.trim());
      const lerDescricao = comDescricao || buscaPorTexto;

      const etapas = await etapasDeTarefa(db);
      const arquivo = etapasDoArquivo(etapas.nomes, etapas.conclusivas);
      const regra = regraDasEtapas(etapas);
      const contar = query.get('contar') === '1';
      const vazio = {
        tarefas: [], ids: [], total: 0, proximo: null,
        totais: contar ? Object.fromEntries(arquivo.map(n => [n, 0])) : undefined,
      };

      const onde: string[] = [];
      const args: (string | number)[] = [];
      if (escopo === 'arquivo' || escopo === 'abertas') {
        if (arquivo.length) {
          onde.push(`t.status ${escopo === 'abertas' ? 'NOT IN' : 'IN'} (${arquivo.map(() => '?').join(',')})`);
          args.push(...arquivo);
        } else if (escopo === 'arquivo') {
          return { status: 200, body: vazio };
        }
      }
      if (etapa) { onde.push('t.status = ?'); args.push(etapa); }
      if (ids.length) { onde.push(`t.id IN (${ids.map(() => '?').join(',')})`); args.push(...ids); }

      const semLinhas = Promise.resolve({ rows: [] as Record<string, unknown>[] });
      const [projs, pessoas, entregas, linhas, trocasDeTodas] = await Promise.all([
        // O mesmo corte da carga do quadro: projeto ativo (ou a Geral) e, para
        // membro, só os da equipe dele.
        db.execute({
          sql: `SELECT p.id, p.nome FROM projetos p
                WHERE (p.ativo = 1 OR p.id = ?)
                  AND (? = 0 OR p.id = ? OR EXISTS (
                    SELECT 1 FROM projeto_equipe e WHERE e.projeto_id = p.id AND e.usuario_id = ?))`,
          args: [PROJETO_GERAL, soDaEquipe ? 1 : 0, PROJETO_GERAL, usuario?.id ?? ''],
        }),
        db.execute('SELECT id, nome FROM usuarios'),
        buscaPorTexto ? db.execute('SELECT id, titulo FROM projeto_entregas') : semLinhas,
        db.execute({
          sql: `SELECT t.id, t.projeto_id, t.projetos, t.entrega_id, t.entregas, t.titulo,
                       ${lerDescricao ? 't.descricao,' : ''} t.status, t.prioridade, t.complexidade,
                       t.responsavel_id, t.responsaveis, t.prazo, t.etiquetas, t.ordem, t.concluida_em,
                       t.criado_em,
                       u.nome AS responsavel_nome, u.email AS responsavel_email, u.foto_url AS responsavel_foto
                FROM projeto_tarefas t
                LEFT JOIN usuarios u ON u.id = t.responsavel_id
                ${onde.length ? `WHERE ${onde.join(' AND ')}` : ''}`,
          args,
        }),
        // "Retornadas" filtra pelo giro, então ele é contado antes do recorte.
        // Sem esse filtro, só o da página desce, lá embaixo.
        filtro.retornadas
          ? db.execute(`SELECT tarefa_id, de, para, usuario_nome, criado_em
                        FROM tarefa_eventos WHERE campo = 'status' ORDER BY id`)
          : semLinhas,
      ]);

      const visiveis = new Map(projs.rows.map(p => [String(p.id), String(p.nome ?? '')]));
      const tituloDeEntrega = new Map(entregas.rows.map(e => [Number(e.id), String(e.titulo ?? '')]));
      const giroDeTodas = filtro.retornadas ? giroDasTrocas(trocasDeTodas.rows, regra) : null;
      const texto = (v: unknown) => (v == null ? null : String(v));
      const todas = linhas.rows.map(r => {
        const g = giroDeTodas?.get(Number(r.id));
        return {
          linha: r,
          id: Number(r.id),
          titulo: String(r.titulo ?? ''),
          ...(lerDescricao ? { descricao: String(r.descricao ?? '') } : {}),
          status: String(r.status ?? ''),
          prioridade: texto(r.prioridade),
          prazo: texto(r.prazo),
          criado_em: texto(r.criado_em),
          complexidade: texto(r.complexidade),
          responsaveis: donosDaTarefa(r),
          etiquetas: (() => {
            try { return JSON.parse(String(r.etiquetas ?? '[]')) as string[]; } catch { return []; }
          })(),
          entrega_id: r.entrega_id == null ? null : Number(r.entrega_id),
          entregas: entregasDaTarefa(r),
          projetos: projetosDaTarefa(r).filter(id => visiveis.has(id)),
          retornos: g?.retornos,
          ultimo_retorno: g?.ultimo ?? undefined,
        };
      }).filter(t => t.projetos.length > 0);

      // O nome que a ordem "Projeto" lê: o do principal, quando esta pessoa o
      // enxerga, senão o primeiro que ela enxerga - como na tela.
      const nomeDoProjeto = (t: (typeof todas)[number]) =>
        visiveis.get(String(t.linha.projeto_id)) ?? visiveis.get(t.projetos[0]) ?? '';
      const recorte = todas
        .filter(t => casaComOFiltro(t, filtro, {
          projetosDe: x => x.projetos.map(id => visiveis.get(id) ?? ''),
          pessoas: pessoas.rows.map(u => ({ id: String(u.id), nome: String(u.nome ?? '') })),
          tituloDeEntrega: id => tituloDeEntrega.get(id),
          regraRetorno: regra,
        }))
        .sort(compararTarefas(String(query.get('ordem') ?? 'prioridade'), query.get('recentes') === '1', nomeDoProjeto));

      const totais = contar ? Object.fromEntries(arquivo.map(n => [n, 0])) as Record<string, number> : undefined;
      if (totais) for (const t of recorte) totais[t.status] = (totais[t.status] ?? 0) + 1;
      if (query.get('so_ids') === '1') {
        return { status: 200, body: { ...vazio, ids: recorte.map(t => t.id), total: recorte.length, totais } };
      }

      const desloca = Math.max(Number(query.get('cursor')) || 0, 0);
      const pedido = query.get('limite');
      const limite = pedido === 'tudo' ? recorte.length
        : Math.min(Math.max(pedido == null ? 40 : Number(pedido) || 0, 0), 200);
      const pagina = recorte.slice(desloca, desloca + limite);

      // As contagens e o giro, só da página. Em lotes: a exportação pede o
      // arquivo inteiro, e o SQLite tem teto de variáveis por consulta.
      const emLotes = async (sql: (marcas: string) => string) => {
        const linhasDoLote: Record<string, unknown>[] = [];
        const lista = pagina.map(t => t.id);
        for (let i = 0; i < lista.length; i += 400) {
          const lote = lista.slice(i, i + 400);
          const r = await db.execute({ sql: sql(lote.map(() => '?').join(',')), args: lote });
          linhasDoLote.push(...r.rows);
        }
        return linhasDoLote;
      };
      const [conversas, anexos, trocas] = await Promise.all([
        emLotes(m => `SELECT tarefa_id, COUNT(*) AS n FROM tarefa_comentarios
                      WHERE tarefa_id IN (${m}) GROUP BY tarefa_id`),
        emLotes(m => `SELECT c.tarefa_id, COUNT(*) AS n
                      FROM tarefa_comentario_anexos a JOIN tarefa_comentarios c ON c.id = a.comentario_id
                      WHERE c.tarefa_id IN (${m}) GROUP BY c.tarefa_id`),
        giroDeTodas ? Promise.resolve([]) : emLotes(m => `SELECT tarefa_id, de, para, usuario_nome, criado_em
                      FROM tarefa_eventos WHERE campo = 'status' AND tarefa_id IN (${m}) ORDER BY id`),
      ]);
      const nComentarios = new Map(conversas.map(r => [Number(r.tarefa_id), Number(r.n)]));
      const nAnexos = new Map(anexos.map(r => [Number(r.tarefa_id), Number(r.n)]));
      const giro = giroDeTodas ?? giroDasTrocas(trocas, regra);

      // A linha sai no mesmo formato da carga do quadro, para entrar na mesma
      // lista sem tradução.
      const tarefas = pagina.map(t => {
        const { descricao, ...semDescricao } = t.linha as Record<string, unknown>;
        const g = giro.get(t.id);
        return {
          ...semDescricao,
          ...(comDescricao ? { descricao: descricao ?? null } : {}),
          etiquetas: t.etiquetas,
          responsaveis: t.responsaveis,
          projetos: projetosDaTarefa(t.linha),
          entregas: t.entregas,
          comentarios: nComentarios.get(t.id) ?? 0,
          anexos: nAnexos.get(t.id) ?? 0,
          ...(g ? {
            retornos: g.retornos, ultimo_retorno: g.ultimo, entregues_em: g.entregues_em, retornos_em: g.retornos_em,
            retorno_aceso: g.retornos > 0 && regra.antesDaEntrega(t.status),
          } : {}),
        };
      });
      const ate = desloca + pagina.length;
      return {
        status: 200,
        body: { tarefas, total: recorte.length, proximo: ate < recorte.length ? String(ate) : null, totais },
      };
    }

    // Conversa de muitas tarefas de uma vez, para a exportação. A de uma
    // tarefa só continua sendo `tarefa_atividade`: aqui não vêm eventos, nem
    // menções, nem anexos - só o texto, que é o que vira documento.
    if (action === 'tarefas_comentarios') {
      const ids = String(query.get('ids') ?? '')
        .split(',')
        .map(x => Number(x.trim()))
        .filter(n => Number.isFinite(n) && n > 0);
      if (ids.length === 0) return { status: 200, body: { comentarios: [] } };

      // Mesmo corte da listagem, feito no SQL: membro não lê a conversa de
      // tarefa que ele nem enxerga. Conferir tarefa por tarefa custaria uma
      // consulta por card.
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      const linhas: unknown[] = [];
      // O SQLite tem teto de variáveis por consulta; em lotes o export de uma
      // base inteira não esbarra nele.
      for (let i = 0; i < ids.length; i += 400) {
        const lote = ids.slice(i, i + 400);
        const r = await db.execute({
          sql: `SELECT c.id, c.tarefa_id, c.pai_id, c.usuario_nome, c.texto, c.criado_em,
                       -- Os nomes do que veio preso, numa coluna so: metade da
                       -- conversa da casa e um print, e sem isto a fala saia
                       -- vazia do arquivo.
                       (SELECT GROUP_CONCAT(a.nome, '|')
                        FROM tarefa_comentario_anexos a
                        WHERE a.comentario_id = c.id) AS anexos
                FROM tarefa_comentarios c
                JOIN projeto_tarefas t ON t.id = c.tarefa_id
                WHERE c.tarefa_id IN (${lote.map(() => '?').join(',')})
                  AND (? = 0 OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = t.projeto_id AND e.usuario_id = ?
                  ))
                ORDER BY c.tarefa_id, c.id`,
          args: [...lote, soDaEquipe ? 1 : 0, usuario?.id ?? ''],
        });
        linhas.push(...r.rows);
      }
      return { status: 200, body: { comentarios: linhas } };
    }

    // O passo a passo de muitas tarefas de uma vez, para a exportação. Mesmo
    // motivo do de cima: uma consulta por tarefa faria da exportação de uma
    // base inteira centenas de idas ao banco.
    if (action === 'tarefas_subtarefas') {
      const ids = String(query.get('ids') ?? '')
        .split(',')
        .map(x => Number(x.trim()))
        .filter(n => Number.isFinite(n) && n > 0);
      if (ids.length === 0) return { status: 200, body: { subtarefas: [] } };

      // Mesmo corte da listagem: membro não lê o passo a passo de tarefa que
      // ele nem enxerga.
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      const linhas: unknown[] = [];
      for (let i = 0; i < ids.length; i += 400) {
        const lote = ids.slice(i, i + 400);
        const r = await db.execute({
          sql: `SELECT s.tarefa_id, s.id, s.pai_id, s.titulo, s.feita
                FROM tarefa_subtarefas s
                JOIN projeto_tarefas t ON t.id = s.tarefa_id
                WHERE s.tarefa_id IN (${lote.map(() => '?').join(',')})
                  AND (? = 0 OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = t.projeto_id AND e.usuario_id = ?
                  ))
                ORDER BY s.tarefa_id, s.ordem, s.id`,
          args: [...lote, soDaEquipe ? 1 : 0, usuario?.id ?? ''],
        });
        linhas.push(...r.rows);
      }
      return { status: 200, body: { subtarefas: linhas } };
    }

    // O passo a passo da tarefa. Leitura: mora aqui, com o resto do que a tela
    // busca ao abrir uma tarefa.
    // O motivo de cada etiqueta de bloqueio da tarefa, com autor e anexos,
    // para a ficha mostrar ao lado da etiqueta. Com o corte do passo a passo.
    if (action === 'tarefa_motivos_bloqueio') {
      const tarefaId = Number(query.get('id') ?? 0);
      if (!Number.isFinite(tarefaId) || tarefaId <= 0) {
        return { status: 400, body: { error: 'id ausente.' } };
      }
      const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa');
      if (barrado) return barrado;
      return { status: 200, body: { motivos: await motivosDaTarefa(db, tarefaId) } };
    }

    // O arquivo de um anexo do motivo, para a prévia e para baixar.
    if (action === 'tarefa_motivo_anexo_base64') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: 'SELECT tarefa_id, nome, tipo, base64 FROM tarefa_motivo_anexos WHERE id = ?', args: [id],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Anexo não encontrado.' } };
      const barrado = await guardaDaEquipe(db, usuario, r.rows[0].tarefa_id, 'tarefa');
      if (barrado) return barrado;
      return { status: 200, body: { nome: r.rows[0].nome, tipo: r.rows[0].tipo, base64: r.rows[0].base64 } };
    }

    if (action === 'tarefa_subtarefas') {
      const tarefaId = Number(query.get('id') ?? 0);
      if (!Number.isFinite(tarefaId) || tarefaId <= 0) {
        return { status: 400, body: { error: 'id ausente.' } };
      }
      // Mesmo corte da listagem: sem ele, um membro que soubesse o id lia o
      // passo a passo de tarefa de projeto em que não está.
      const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: `SELECT id, pai_id, titulo, feita, ordem FROM tarefa_subtarefas
              WHERE tarefa_id = ? ORDER BY ordem, id`,
        args: [tarefaId],
      });
      return { status: 200, body: { subtarefas: r.rows } };
    }

    // ── Tarefas relacionadas ────────────────────────────────────────────────
    // Coisa do time: a relação pode apontar para outro projeto, e o cliente no
    // quadro dele não pode nem saber o nome da tarefa do outro lado.
    if (action === 'tarefa_relacionadas') {
      const id = Number(query.get('id') ?? 0);
      if (!Number.isInteger(id) || id <= 0) return { status: 400, body: { error: 'id ausente.' } };
      if (usuario?.cliente) return FORA_DO_QUADRO;
      const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: `SELECT t.id, t.titulo, t.status, t.projeto_id, t.projetos, p.nome AS projeto_nome
              FROM tarefa_relacoes r
              JOIN projeto_tarefas t ON t.id = CASE WHEN r.menor_id = ? THEN r.maior_id ELSE r.menor_id END
              LEFT JOIN projetos p ON p.id = t.projeto_id
              WHERE r.menor_id = ? OR r.maior_id = ?
              ORDER BY r.criado_em, t.id`,
        args: [id, id, id],
      });
      // O mesmo corte da listagem: o membro não lê o título da tarefa de um
      // projeto em que não está, mesmo que alguém a tenha relacionado.
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      const meus = soDaEquipe
        ? new Set([PROJETO_GERAL, ...(await db.execute({
          sql: 'SELECT projeto_id FROM projeto_equipe WHERE usuario_id = ?', args: [usuario?.id ?? ''],
        })).rows.map(x => String(x.projeto_id))])
        : null;
      return {
        status: 200,
        body: {
          tarefas: r.rows.filter(t => !meus || projetosDaTarefa(t).some(p => meus.has(p))).map(t => ({
            id: Number(t.id), titulo: String(t.titulo ?? ''), status: String(t.status ?? ''),
            projeto_id: String(t.projeto_id ?? ''), projeto_nome: t.projeto_nome == null ? null : String(t.projeto_nome),
          })),
        },
      };
    }

    // ── Tarefas, em recorte ─────────────────────────────────────────────────
    // A listagem com filtro que o MCP usa. A da tela vem dentro de `projetos`,
    // que desce o banco inteiro de uma vez; aqui o filtro é no SQL e a resposta
    // é paginada, porque quem lê é uma IA com contexto contado.
    if (action === 'tarefas_filtradas') {
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      // A tarefa vale para mais de um projeto, entao o corte por equipe pergunta
      // pela lista inteira: estar na equipe de um deles basta.
      const DOS_PROJETOS = `json_each(COALESCE(t.projetos, json_array(t.projeto_id)))`;
      const onde: string[] = [
        '(p.ativo = 1 OR p.id = ?)',
        `(? = 0 OR EXISTS (SELECT 1 FROM ${DOS_PROJETOS} j
                           WHERE j.value = ? OR EXISTS (
                             SELECT 1 FROM projeto_equipe e
                             WHERE e.projeto_id = j.value AND e.usuario_id = ?)))`,
      ];
      const args: unknown[] = [PROJETO_GERAL, soDaEquipe ? 1 : 0, PROJETO_GERAL, usuario?.id ?? ''];
      const lista = (chave: string) => String(query.get(chave) ?? '')
        .split(',').map(x => x.trim()).filter(Boolean);
      const dentro = (coluna: string, valores: string[]) => {
        onde.push(`${coluna} IN (${valores.map(() => '?').join(',')})`);
        args.push(...valores);
      };

      // Filtrar por projeto acha a tarefa que apenas passa por ele: quem filtra
      // "Concimed" quer tudo o que e da Concimed, e nao so o que nasceu la.
      const projetosPedidos = lista('projeto');
      if (projetosPedidos.length) {
        onde.push(`EXISTS (SELECT 1 FROM ${DOS_PROJETOS} j
                           WHERE j.value IN (${projetosPedidos.map(() => '?').join(',')}))`);
        args.push(...projetosPedidos);
      }
      const statusPedidos = lista('status');
      if (statusPedidos.length) dentro('t.status', statusPedidos);
      const prioridades = lista('prioridade');
      if (prioridades.length) dentro('t.prioridade', prioridades);
      // Como o filtro por projeto: acha a tarefa que serve à entrega, seja ela
      // a principal ou uma das outras.
      const entregas = lista('entrega').map(Number).filter(Number.isFinite).map(String);
      if (entregas.length) {
        onde.push(`EXISTS (SELECT 1 FROM json_each(COALESCE(t.entregas, json_array(t.entrega_id))) je
                           WHERE CAST(je.value AS TEXT) IN (${entregas.map(() => '?').join(',')}))`);
        args.push(...entregas);
      }

      // Responsável por id, por e-mail ou `eu`. E-mail vira id aqui, para o
      // filtro não depender de quem chama saber o id de ninguém.
      const donosPedidos = lista('responsavel');
      if (donosPedidos.length) {
        const ids = donosPedidos.filter(d => !d.includes('@')).map(d => (d === 'eu' ? usuario?.id ?? '' : d));
        const emails = donosPedidos.filter(d => d.includes('@')).map(d => d.toLowerCase());
        if (emails.length) {
          const r = await db.execute({
            sql: `SELECT id FROM usuarios WHERE lower(email) IN (${emails.map(() => '?').join(',')})`,
            args: emails,
          });
          ids.push(...r.rows.map(l => String(l.id)));
        }
        if (ids.length === 0) return { status: 200, body: { tarefas: [], total: 0, proximo: null } };
        onde.push(`EXISTS (SELECT 1 FROM json_each(COALESCE(t.responsaveis, '[]')) d
                           WHERE d.value IN (${ids.map(() => '?').join(',')}))`);
        args.push(...ids);
      }
      const etiquetas = lista('etiqueta');
      if (etiquetas.length) {
        onde.push(`EXISTS (SELECT 1 FROM json_each(COALESCE(t.etiquetas, '[]')) x
                           WHERE x.value IN (${etiquetas.map(() => '?').join(',')}))`);
        args.push(...etiquetas);
      }
      const prazoDe = String(query.get('prazo_de') ?? '').trim();
      if (prazoDe) { onde.push('t.prazo IS NOT NULL AND t.prazo >= ?'); args.push(prazoDe); }
      const prazoAte = String(query.get('prazo_ate') ?? '').trim();
      if (prazoAte) { onde.push('t.prazo IS NOT NULL AND t.prazo <= ?'); args.push(prazoAte); }

      const texto = String(query.get('texto') ?? '').trim();
      if (texto) {
        // "#123" ou "123" também acham a tarefa pelo número, que é como as
        // pessoas se referem a ela na conversa.
        const numero = /^#?(\d+)$/.exec(texto)?.[1];
        onde.push(`(t.titulo LIKE ? OR t.descricao LIKE ?${numero ? ' OR t.id = ?' : ''})`);
        args.push(`%${texto}%`, `%${texto}%`, ...(numero ? [Number(numero)] : []));
      }

      // As voltas para trás de cada tarefa, pela regra do selo (ver
      // src/lib/retornos.ts): elas filtram ("retornadas", "retornaram desde")
      // e vão junto em cada tarefa da resposta.
      const etapas = await etapasDeTarefa(db);
      const regraRetorno = regraDoRetorno(etapas.nomes.map(nome => ({
        nome, is_conclusao: etapas.conclusivas.has(nome), is_excluded: etapas.desconsideradas.has(nome),
      })));
      const voltas = new Map<number, { retornos: number; ultimo: Retorno; datas: string[] }>();
      if (regraRetorno.etapasDeEntrega.length) {
        const de = regraRetorno.etapasDeEntrega;
        const r = await db.execute({
          sql: `SELECT tarefa_id, de, para, usuario_nome, criado_em FROM tarefa_eventos
                WHERE campo = 'status' AND de IN (${de.map(() => '?').join(',')}) ORDER BY id`,
          args: de,
        });
        for (const e of r.rows) {
          if (!regraRetorno.ehRetorno(String(e.de ?? ''), String(e.para ?? ''))) continue;
          const id = Number(e.tarefa_id);
          const v = voltas.get(id) ?? { retornos: 0, ultimo: null as unknown as Retorno, datas: [] };
          v.retornos++;
          v.ultimo = { de: String(e.de), para: String(e.para), quando: String(e.criado_em), quem: e.usuario_nome != null ? String(e.usuario_nome) : null };
          v.datas.push(String(e.criado_em));
          voltas.set(id, v);
        }
      }
      // "retornadas": o selo aceso, voltou e ainda não foi entregue de novo.
      // "retornaram_desde": voltou ao menos uma vez a partir do dia, esteja
      // onde estiver agora.
      const soAcesas = query.get('retornadas') === '1';
      const retornaramDesde = String(query.get('retornaram_desde') ?? '').trim();
      if (soAcesas || retornaramDesde) {
        const ids = [...voltas.entries()]
          .filter(([, v]) => !retornaramDesde || v.datas.some(d => d.slice(0, 10) >= retornaramDesde))
          .map(([id]) => id);
        if (ids.length === 0) return { status: 200, body: { tarefas: [], total: 0, proximo: null } };
        onde.push(`t.id IN (${ids.map(() => '?').join(',')})`);
        args.push(...ids);
        if (soAcesas) {
          const antes = etapas.nomes.filter(n => regraRetorno.antesDaEntrega(n));
          if (antes.length === 0) return { status: 200, body: { tarefas: [], total: 0, proximo: null } };
          onde.push(`t.status IN (${antes.map(() => '?').join(',')})`);
          args.push(...antes);
        }
      }

      // Concluída e desconsiderada ficam de fora por padrão: o que se pergunta
      // quase sempre é o que ainda está aberto. Pedir um status pelo nome
      // derruba o corte, porque aí a pergunta já disse o que quer.
      // "retornadas" já diz onde a tarefa está (antes da entrega), e inclui a
      // que voltou para o Backlog, como o botão da tela: o corte não se aplica.
      if (!statusPedidos.length && !soAcesas && query.get('incluir_concluidas') !== '1') {
        const fechadas = [...etapas.conclusivas, ...etapas.desconsideradas];
        if (fechadas.length) {
          onde.push(`t.status NOT IN (${fechadas.map(() => '?').join(',')})`);
          args.push(...fechadas);
        }
      }

      const limite = Math.min(Math.max(Number(query.get('limite')) || 50, 1), 200);
      const desloca = Math.max(Number(query.get('cursor')) || 0, 0);
      const filtro = onde.join(' AND ');
      const [linhas, contagem, pessoas] = await Promise.all([
        db.execute({
          sql: `SELECT t.id, t.projeto_id, t.projetos, p.nome AS projeto_nome,
                       t.entrega_id, t.entregas, en.titulo AS entrega_titulo,
                       t.titulo, substr(COALESCE(t.descricao, ''), 1, 300) AS descricao,
                       length(COALESCE(t.descricao, '')) AS descricao_tamanho,
                       t.status, t.prioridade, t.complexidade, t.responsaveis, t.prazo,
                       t.etiquetas, t.concluida_em,
                       t.criado_em, t.criado_por_nome,
                       (SELECT COUNT(*) FROM tarefa_comentarios c WHERE c.tarefa_id = t.id) AS comentarios,
                       (SELECT COUNT(*) FROM tarefa_comentario_anexos a
                        JOIN tarefa_comentarios c ON c.id = a.comentario_id
                        WHERE c.tarefa_id = t.id) AS anexos
                FROM projeto_tarefas t
                JOIN projetos p ON p.id = t.projeto_id
                LEFT JOIN projeto_entregas en ON en.id = t.entrega_id
                WHERE ${filtro}
                ORDER BY t.criado_em DESC, t.id DESC
                LIMIT ? OFFSET ?`,
          args: [...args, limite, desloca] as never[],
        }),
        db.execute({
          sql: `SELECT COUNT(*) AS n FROM projeto_tarefas t JOIN projetos p ON p.id = t.projeto_id
                WHERE ${filtro}`,
          args: args as never[],
        }),
        db.execute('SELECT id, nome, email FROM usuarios'),
      ]);
      const quem = new Map(pessoas.rows.map(u => [String(u.id), { id: String(u.id), nome: String(u.nome), email: String(u.email) }]));
      const total = Number(contagem.rows[0]?.n ?? 0);
      const nomeDoProjeto = new Map(
        (await db.execute('SELECT id, nome FROM projetos')).rows.map(p => [String(p.id), String(p.nome)]));
      const tarefas = linhas.rows.map(l => ({
        ...l,
        // Os projetos da tarefa, com o principal na frente. `projeto_nome`
        // continua sendo o do principal, para quem so le um.
        projetos: projetosDaTarefa(l).map(id => ({ id, nome: nomeDoProjeto.get(id) ?? null })),
        entregas: entregasDaTarefa(l),
        responsaveis: donosDaTarefa(l).map(id => quem.get(id) ?? { id, nome: null, email: null }),
        etiquetas: (() => { try { return JSON.parse(String(l.etiquetas ?? '[]')); } catch { return []; } })(),
        descricao_cortada: Number(l.descricao_tamanho) > 300,
        // Só na tarefa que já voltou: quantas vezes, a volta mais recente e se
        // o selo está aceso (voltou e ainda não foi entregue de novo).
        ...((v) => (v ? {
          retornos: v.retornos, ultimo_retorno: v.ultimo,
          retorno_aceso: regraRetorno.antesDaEntrega(String(l.status)),
        } : {}))(voltas.get(Number(l.id))),
      }));
      return {
        status: 200,
        body: { tarefas, total, proximo: desloca + tarefas.length < total ? String(desloca + tarefas.length) : null },
      };
    }

    // Os projetos que a pessoa enxerga, com as entregas de cada um: é o mapa
    // de onde uma tarefa pode morar. Mesmo corte de equipe da listagem.
    if (action === 'tarefas_projetos') {
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      const projs = await db.execute({
        // O grupo do WhatsApp vinculado ao projeto (o do aviso de chamado
        // concluído): é por ele que o bot sabe de que cliente é cada grupo.
        // Os tokens dos links do cliente (painel de chamados e acompanhamento)
        // vão junto: quem lê esta lista já os recebe na ação `projetos`, com o
        // mesmo corte por equipe, e é daqui que o MCP monta os links.
        sql: `SELECT p.id, p.codigo, p.nome, p.status, c.nome AS cliente,
                     p.chamados_token, p.publico_token, p.link_portal,
                     w.grupo_id AS whatsapp_grupo_id, w.grupo_nome AS whatsapp_grupo_nome
              FROM projetos p LEFT JOIN clientes c ON c.id = p.cliente_id
              LEFT JOIN projeto_whatsapp w ON w.projeto_id = p.id
              WHERE (p.ativo = 1 OR p.id = ?)
                AND (? = 0 OR p.id = ? OR EXISTS (
                  SELECT 1 FROM projeto_equipe e WHERE e.projeto_id = p.id AND e.usuario_id = ?))
              ORDER BY p.id = ?, p.nome`,
        args: [PROJETO_GERAL, soDaEquipe ? 1 : 0, PROJETO_GERAL, usuario?.id ?? '', PROJETO_GERAL],
      });
      const ids = projs.rows.map(p => String(p.id));
      if (ids.length === 0) return { status: 200, body: { projetos: [] } };
      const marcas = ids.map(() => '?').join(',');
      const [entregas, equipe] = await Promise.all([
        db.execute({
          sql: `SELECT id, projeto_id, titulo, status FROM projeto_entregas
                WHERE projeto_id IN (${marcas}) ORDER BY ordem, id`,
          args: ids,
        }),
        db.execute({
          sql: `SELECT e.projeto_id, e.usuario_id, e.papel, u.nome, u.email
                FROM projeto_equipe e JOIN usuarios u ON u.id = e.usuario_id
                WHERE e.projeto_id IN (${marcas}) ORDER BY u.nome`,
          args: ids,
        }),
      ]);
      return {
        status: 200,
        body: {
          projetos: projs.rows.map(({ whatsapp_grupo_id, whatsapp_grupo_nome, ...p }) => ({
            ...p,
            whatsapp: whatsapp_grupo_id != null
              ? { grupo_id: String(whatsapp_grupo_id), grupo_nome: whatsapp_grupo_nome != null ? String(whatsapp_grupo_nome) : null }
              : null,
            entregas: entregas.rows.filter(e => e.projeto_id === p.id)
              .map(e => ({ id: Number(e.id), titulo: e.titulo, status: e.status })),
            equipe: equipe.rows.filter(e => e.projeto_id === p.id)
              .map(e => ({ id: String(e.usuario_id), nome: e.nome, email: e.email, papel: e.papel })),
          })),
        },
      };
    }

    // ── MCP: a tela de conectar e as conexões do Perfil ─────────────────────
    // Quem não tem o MCP ligado recebe daqui a mesma resposta de uma ação que
    // não existe: nem a mensagem de erro conta que existe algo a pedir.
    if (action === 'mcp_pedido' || action === 'mcp_conexoes') {
      if (!(await mcpHabilitado(db, usuario?.id))) return comoAcaoInexistente(permissoes, method);
      if (action === 'mcp_conexoes') {
        return {
          status: 200,
          body: { endereco: `${enderecoDoPortal()}/api/mcp`, conexoes: await conexoesDoUsuario(db, usuario!.id) },
        };
      }
      try {
        const { pedido, clienteNome } = await conferirPedido(db, Object.fromEntries(query));
        return {
          status: 200,
          body: {
            cliente: clienteNome, redirect_uri: pedido.redirect_uri, state: pedido.state,
            // A conta que vai ficar ligada ao cliente, para a pessoa conferir
            // antes de dizer sim.
            conta: { nome: usuario!.nome, email: usuario!.email },
          },
        };
      } catch (err) {
        // `oauth` separa o pedido malformado da recusa de quem não tem o
        // MCP: a tela mostra o primeiro e, no segundo, só volta ao início.
        if (err instanceof ErroOAuth) return { status: 400, body: { error: err.message, oauth: true } };
        throw err;
      }
    }

    // O chamado do cliente por trás de uma tarefa: quem pediu, a urgência que
    // ele marcou e cada reabertura, com o que escreveu, os links e os anexos.
    // É o que a ficha da tarefa mostra no bloco do chamado. Mesmo corte da
    // conversa: membro fora da equipe não lê o chamado de uma tarefa que não
    // enxerga.
    if (action === 'chamado_da_tarefa') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa');
      if (barrado) return barrado;
      const ch = await db.execute({
        sql: `SELECT id, numero, titulo, solicitante, email, urgencia, tipo, links, criado_em
              FROM chamados_cliente WHERE tarefa_id = ? ORDER BY id DESC LIMIT 1`,
        args: [id],
      });
      const c = ch.rows[0];
      if (!c) return { status: 200, body: { chamado: null } };
      const [eventos, anexos, ajustes, respostas] = await Promise.all([
        db.execute({
          sql: `SELECT id, seq, autor, texto, links, criado_em FROM chamado_cliente_eventos
                WHERE chamado_id = ? ORDER BY seq DESC`,
          args: [c.id],
        }),
        db.execute({
          sql: `SELECT id, evento_id, nome, tipo, tamanho FROM chamado_cliente_anexos
                WHERE chamado_id = ? AND evento_id IS NOT NULL ORDER BY ordem`,
          args: [c.id],
        }),
        // As correções do cliente, da mais antiga para a mais nova: a ficha
        // calcula o "de" de cada uma somando as anteriores ao original.
        db.execute({
          sql: `SELECT seq, titulo, descricao, solicitante, urgencia, tipo, autor, criado_em
                FROM chamado_cliente_ajustes WHERE chamado_id = ? ORDER BY seq`,
          args: [c.id],
        }).catch(() => ({ rows: [] as Record<string, unknown>[] })),
        // O que o time já respondeu ao cliente, na ordem em que foi escrito.
        db.execute({
          sql: `SELECT id, texto, autor_id, autor_nome, criado_em, editado_em FROM chamado_cliente_respostas
                WHERE chamado_id = ? ORDER BY seq`,
          args: [c.id],
        }).catch(() => ({ rows: [] as Record<string, unknown>[] })),
      ]);
      const links = (v: unknown): string[] => {
        try { const l = JSON.parse(String(v ?? '[]')); return Array.isArray(l) ? l.map(String) : []; } catch { return []; }
      };
      return {
        status: 200,
        body: {
          chamado: {
            numero: Number(c.numero),
            titulo: String(c.titulo),
            solicitante: String(c.solicitante),
            email: c.email != null ? String(c.email) : null,
            urgencia: String(c.urgencia),
            tipo: c.tipo != null ? String(c.tipo) : null,
            links: links(c.links),
            criado_em: String(c.criado_em),
            reaberturas: eventos.rows.map(e => ({
              seq: Number(e.seq),
              autor: String(e.autor),
              texto: String(e.texto ?? ''),
              links: links(e.links),
              criado_em: String(e.criado_em),
              anexos: anexos.rows.filter(a => Number(a.evento_id) === Number(e.id)).map(a => ({
                id: Number(a.id), nome: String(a.nome), tipo: String(a.tipo), tamanho: Number(a.tamanho ?? 0),
              })),
            })),
            ajustes: ajustes.rows.map(a => ({
              seq: Number(a.seq),
              autor: String(a.autor),
              criado_em: String(a.criado_em),
              titulo: a.titulo != null ? String(a.titulo) : null,
              descricao: a.descricao != null ? String(a.descricao) : null,
              solicitante: a.solicitante != null ? String(a.solicitante) : null,
              urgencia: a.urgencia != null ? String(a.urgencia) : null,
              tipo: a.tipo != null && a.tipo !== '' ? String(a.tipo) : null,
            })),
            // `minha` diz se quem lê pode apagar: só quem escreveu.
            respostas: respostas.rows.map(r => ({
              id: Number(r.id),
              texto: String(r.texto),
              autor: String(r.autor_nome),
              criado_em: String(r.criado_em),
              editado_em: r.editado_em != null ? String(r.editado_em) : null,
              minha: !!usuario?.id && String(r.autor_id ?? '') === usuario.id,
            })),
          },
        },
      };
    }

    // O conteúdo de um anexo do chamado, para a prévia na ficha da tarefa. Só
    // desce o arquivo de um chamado ligado à tarefa pedida, e a tarefa passa
    // pelo mesmo corte de equipe.
    if (action === 'chamado_anexo_base64') {
      const id = Number(query.get('id'));
      const tarefa = Number(query.get('tarefa'));
      if (!Number.isFinite(id) || !Number.isFinite(tarefa)) return { status: 400, body: { error: 'id inválido.' } };
      const barrado = await guardaDaEquipe(db, usuario, tarefa, 'tarefa');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: `SELECT a.nome, a.tipo, a.base64 FROM chamado_cliente_anexos a
              JOIN chamados_cliente ch ON ch.id = a.chamado_id
              WHERE a.id = ? AND ch.tarefa_id = ?`,
        args: [id, tarefa],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Arquivo não encontrado.' } };
      return { status: 200, body: { nome: String(r.rows[0].nome), tipo: String(r.rows[0].tipo), base64: String(r.rows[0].base64) } };
    }

    if (action === 'tarefa_atividade') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      // Mesmo corte da listagem: membro fora da equipe não lê a conversa de uma
      // tarefa que não enxerga.
      const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa');
      if (barrado) return barrado;

      const [eventos, comentarios, mencoes, anexos, joinhas, vistos] = await Promise.all([
        db.execute({
          sql: `SELECT id, usuario_id, usuario_nome, acao, campo, de, para, criado_em
                FROM tarefa_eventos WHERE tarefa_id = ? ORDER BY id DESC`,
          args: [id],
        }),
        db.execute({
          sql: `SELECT c.id, c.pai_id, c.usuario_id, c.usuario_nome, c.texto, c.criado_em,
                       c.editado_em, u.foto_url
                FROM tarefa_comentarios c
                LEFT JOIN usuarios u ON u.id = c.usuario_id
                WHERE c.tarefa_id = ? ORDER BY c.id`,
          args: [id],
        }),
        db.execute({
          sql: `SELECT m.comentario_id, m.usuario_id, u.nome
                FROM tarefa_comentario_mencoes m
                JOIN tarefa_comentarios c ON c.id = m.comentario_id
                LEFT JOIN usuarios u ON u.id = m.usuario_id
                WHERE c.tarefa_id = ?`,
          args: [id],
        }),
        // Sem o base64: a lista traz o que descreve o anexo, e o conteúdo só
        // desce quando alguém clica. Uma conversa com cinco imagens não pode
        // custar cinco imagens a cada abertura do card.
        db.execute({
          sql: `SELECT a.id, a.comentario_id, a.nome, a.tipo, a.tamanho
                FROM tarefa_comentario_anexos a
                JOIN tarefa_comentarios c ON c.id = a.comentario_id
                WHERE c.tarefa_id = ? ORDER BY a.id`,
          args: [id],
        }),
        db.execute({
          sql: `SELECT j.comentario_id, j.usuario_id, u.nome
                FROM tarefa_comentario_joinhas j
                JOIN tarefa_comentarios c ON c.id = j.comentario_id
                LEFT JOIN usuarios u ON u.id = j.usuario_id
                WHERE c.tarefa_id = ? ORDER BY j.criado_em`,
          args: [id],
        }),
        // Quem já abriu a tarefa, só lendo: quem registra a visita é a gaveta.
        db.execute({
          sql: `SELECT v.usuario_id, u.nome, v.primeira_em, v.ultima_em, v.vezes
                FROM tarefa_visualizacoes v
                LEFT JOIN usuarios u ON u.id = v.usuario_id
                WHERE v.tarefa_id = ? ORDER BY v.ultima_em DESC`,
          args: [id],
        }),
      ]);

      const porComentario = <T,>(linhas: T[], chave: (l: T) => number) => {
        const mapa = new Map<number, T[]>();
        for (const l of linhas) {
          const k = chave(l);
          const lista = mapa.get(k);
          if (lista) lista.push(l); else mapa.set(k, [l]);
        }
        return mapa;
      };
      const marcados = porComentario(mencoes.rows, r => Number(r.comentario_id));
      const arquivos = porComentario(anexos.rows, r => Number(r.comentario_id));
      const curtidas = porComentario(joinhas.rows, r => Number(r.comentario_id));

      return {
        status: 200,
        body: {
          vistos: vistos.rows.map(l => ({
            usuario_id: String(l.usuario_id), nome: l.nome != null ? String(l.nome) : null,
            primeira_em: String(l.primeira_em), ultima_em: String(l.ultima_em), vezes: Number(l.vezes) || 1,
          })),
          eventos: eventos.rows,
          comentarios: comentarios.rows.map(c => ({
            ...c,
            mencoes: (marcados.get(Number(c.id)) ?? []).map(m => ({
              usuario_id: String(m.usuario_id), nome: m.nome ?? null,
            })),
            anexos: arquivos.get(Number(c.id)) ?? [],
            joinhas: (curtidas.get(Number(c.id)) ?? []).map(j => ({
              usuario_id: String(j.usuario_id), nome: j.nome ?? null,
            })),
          })),
        },
      };
    }

    if (action === 'tarefa_comentario_anexo_base64') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const dono = await db.execute({
        sql: `SELECT c.tarefa_id FROM tarefa_comentario_anexos a
              JOIN tarefa_comentarios c ON c.id = a.comentario_id WHERE a.id = ?`,
        args: [id],
      });
      if (!dono.rows[0]) return { status: 404, body: { error: 'Anexo não encontrado.' } };
      const barrado = await guardaDaEquipe(db, usuario, dono.rows[0].tarefa_id, 'tarefa');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: 'SELECT nome, tipo, base64 FROM tarefa_comentario_anexos WHERE id = ?',
        args: [id],
      });
      return { status: 200, body: r.rows[0] };
    }

    if (action === 'entrega_arquivo_base64') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const barrado = await guardaDaEquipe(db, usuario, id, 'entrega_arquivo');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: 'SELECT nome, tipo, base64 FROM entrega_arquivos WHERE id = ?',
        args: [id],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Anexo não encontrado.' } };
      return { status: 200, body: r.rows[0] };
    }

    if (action === 'entrega_evidencia_base64') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const barrado = await guardaDaEquipe(db, usuario, id, 'evidencia');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: 'SELECT nome, tipo, base64 FROM entrega_evidencias WHERE id = ?',
        args: [id],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Evidência não encontrada.' } };
      return { status: 200, body: r.rows[0] };
    }

    /**
     * A senha de um acesso, decifrada. Uma de cada vez, e so para quem ja
     * enxerga o projeto - o mesmo porteiro do resto da ficha.
     *
     * Por acao propria, e nao na listagem, de proposito: assim ela sai do banco
     * quando alguem pede para ver, e nao a cada recarregamento da tela de
     * projetos, no navegador de todo mundo.
     */
    if (action === 'projeto_acesso_senha') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: 'SELECT projeto_id, segredo FROM projeto_acessos WHERE id = ?',
        args: [id],
      });
      const linha = r.rows[0];
      if (!linha) return { status: 404, body: { error: 'Acesso não encontrado.' } };
      const barrado = await guardaDaEquipe(db, usuario, linha.projeto_id);
      if (barrado) return barrado;
      if (!linha.segredo) return { status: 200, body: { senha: '' } };
      try {
        return { status: 200, body: { senha: decryptSecret(String(linha.segredo)) } };
      } catch {
        return { status: 500, body: { error: 'Não foi possível abrir esta senha.' } };
      }
    }

    if (action === 'projeto_arquivo_base64') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const barrado = await guardaDaEquipe(db, usuario, id, 'arquivo');
      if (barrado) return barrado;
      const r = await db.execute({
        sql: 'SELECT nome, tipo, base64 FROM projeto_arquivos WHERE id = ?',
        args: [id],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Anexo não encontrado.' } };
      return { status: 200, body: r.rows[0] };
    }

    if (action === 'anthropic_config') {
      // Só está "conectado" se houver credencial salva no banco (Turso) E ela for
      // válida numa checagem ao vivo contra a API da Anthropic. .env não conta aqui.
      const cred = await getIntegrationCredential(db, ANTHROPIC_KEY);
      if (!cred?.value) {
        return { status: 200, body: { has_key: false, connected: false, valid: false, model: DEFAULT_ANTHROPIC_MODEL, updated_at: null } };
      }
      const test = await validateAnthropicKey(cred.value);
      return {
        status: 200,
        body: {
          has_key: true,
          connected: test.ok,
          valid: test.ok,
          error: test.ok ? null : (test.error ?? 'Conexão inválida.'),
          model: cred.meta?.model || DEFAULT_ANTHROPIC_MODEL,
          updated_at: cred.updatedAt ?? null,
        },
      };
    }

    // Os modelos que a conta da Anthropic enxerga hoje. Sem chave salva, lista
    // vazia e sem erro: a tela cai na relacao conhecida, que e o que ela precisa
    // mostrar justamente enquanto ninguem conectou nada ainda.
    if (action === 'anthropic_modelos') {
      const cred = await getIntegrationCredential(db, ANTHROPIC_KEY);
      if (!cred?.value) return { status: 200, body: { modelos: [] } };
      const r = await listarModelosAnthropic(cred.value);
      return {
        status: 200,
        body: r.ok ? { modelos: r.modelos } : { modelos: [], error: r.error },
      };
    }

    // A AWS entra só para ler a tabela de preços: a IA do gerador de propostas
    // estima o custo de infra por ela. A checagem é ao vivo, como nas outras.
    if (action === 'aws_config') {
      const cred = await getAwsPrecosCredential(db);
      const salva = await getIntegrationCredential(db, AWS_PRECOS_KEY).catch(() => null);
      if (!cred) {
        return { status: 200, body: { has_key: false, connected: false, access_key_id: null, updated_at: null } };
      }
      const teste = await validarChaveAws(cred);
      return {
        status: 200,
        body: {
          has_key: true,
          connected: teste.ok,
          error: teste.ok ? null : (teste.error ?? 'Conexão inválida.'),
          // Só o começo e o fim: o ID não é segredo, mas não precisa ficar
          // inteiro na tela.
          access_key_id: `${cred.accessKeyId.slice(0, 4)}...${cred.accessKeyId.slice(-4)}`,
          updated_at: salva?.updatedAt ?? null,
        },
      };
    }

    // ── LinkedIn: os leads dos formulários no funil ─────────────────────────
    if (action === 'linkedin_config' || action === 'linkedin_contas') return acaoDoLinkedin(db, action, null);

    // ── Evolution API: o WhatsApp da casa ────────────────────────────────────
    // A situação ao vivo: se endereço, chave e instância conferem, e se o
    // número está pareado (estado "open"). A chave nunca volta para a tela.
    if (action === 'evolution_config') {
      const cfg = await configEvolution(db);
      const salva = await getIntegrationCredential(db, EVOLUTION_KEY).catch(() => null);
      if (!cfg) {
        return { status: 200, body: { has_key: false, connected: false, estado: null, updated_at: null,
          url: salva?.meta?.url ?? null, instancia: salva?.meta?.instancia ?? null } };
      }
      const [estado, perfil] = await Promise.all([estadoDaInstancia(cfg), perfilDaInstancia(cfg)]);
      return {
        status: 200,
        body: {
          has_key: true,
          valida: estado.ok,
          connected: estado.ok && estado.estado === 'open',
          estado: estado.ok ? estado.estado : null,
          error: estado.ok ? null : estado.erro,
          numero: perfil.numero, perfil: perfil.nome,
          url: cfg.url, instancia: cfg.instancia,
          updated_at: salva?.updatedAt ?? null,
        },
      };
    }

    // O grupo que o projeto avisa, e se a Evolution está ligada: sem ela a
    // ficha só explica onde conectar.
    if (action === 'projeto_whatsapp') {
      const projetoId = String(query.get('projeto_id') ?? '');
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const [cfg, linha] = await Promise.all([
        configEvolution(db),
        db.execute({ sql: 'SELECT grupo_id, grupo_nome FROM projeto_whatsapp WHERE projeto_id = ?', args: [projetoId] }),
      ]);
      return {
        status: 200,
        body: {
          evolution: !!cfg,
          grupo_id: linha.rows[0]?.grupo_id ?? null,
          grupo_nome: linha.rows[0]?.grupo_nome ?? null,
        },
      };
    }

    // Quem do cliente entra no hub deste projeto, e o endereço para mandar.
    if (action === 'cliente_acessos') {
      const projetoId = String(query.get('projeto_id') ?? '');
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const [acessos, projeto] = await Promise.all([
        db.execute({
          sql: `SELECT id, email, nome, criado_em, criado_por_nome, ultimo_acesso_em
                FROM cliente_acessos WHERE projeto_id = ? ORDER BY email`,
          args: [projetoId],
        }),
        db.execute({
          sql: 'SELECT chamados_token, COALESCE(quadro_cliente, 0) AS quadro, visao_executiva FROM projetos WHERE id = ?',
          args: [projetoId],
        }),
      ]);
      const token = projeto.rows[0]?.chamados_token;
      return {
        status: 200,
        body: {
          // Só chamados (padrão) ou chamados e quadro. Os e-mails só valem com
          // o quadro ligado: desligado, eles ficam guardados e não entram.
          quadro: Number(projeto.rows[0]?.quadro ?? 0) === 1,
          // A visão executiva: se está no link e como separa as entregas.
          visao: lerConfigDaVisao(projeto.rows[0]?.visao_executiva),
          acessos: acessos.rows.map(a => ({
            id: Number(a.id), email: String(a.email), nome: a.nome != null ? String(a.nome) : null,
            criado_em: String(a.criado_em), criado_por_nome: a.criado_por_nome != null ? String(a.criado_por_nome) : null,
            ultimo_acesso_em: a.ultimo_acesso_em != null ? String(a.ultimo_acesso_em) : null,
          })),
          // O endereço que vai para o cliente: o painel do projeto, aberto, com
          // a aba do quadro quando ele está ligado.
          link: token ? `${enderecoDoPortal()}/chamados/${String(token)}` : null,
        },
      };
    }

    // Se a tarefa aparece no quadro do cliente. Só faz sentido em projeto com o
    // quadro ligado, e não vale para a tarefa de chamado: essa o cliente já
    // acompanha pelo próprio chamado.
    if (action === 'tarefa_visivel_cliente') {
      const id = Number(query.get('id'));
      if (!Number.isInteger(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      { const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa'); if (barrado) return barrado; }
      const r = await db.execute({
        sql: `SELECT COALESCE(t.oculta_cliente, 0) AS oculta,
                     EXISTS (SELECT 1 FROM chamados_cliente ch WHERE ch.tarefa_id = t.id) AS chamado,
                     EXISTS (SELECT 1 FROM projetos p
                             WHERE COALESCE(p.quadro_cliente, 0) = 1
                               AND (p.id = t.projeto_id
                                    OR p.id IN (SELECT value FROM json_each(COALESCE(t.projetos, '[]'))))) AS hub
              FROM projeto_tarefas t WHERE t.id = ?`,
        args: [id],
      });
      const t = r.rows[0];
      if (!t) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
      return { status: 200, body: { hub: Number(t.hub) === 1, chamado: Number(t.chamado) === 1, oculta: Number(t.oculta) === 1 } };
    }

    // Os grupos em que o número da casa está, para a ficha do projeto escolher.
    if (action === 'evolution_grupos') {
      const cfg = await configEvolution(db);
      if (!cfg) return { status: 400, body: { error: 'Conecte a Evolution em Configurações > Integrações.' } };
      const r = await gruposDaInstancia(cfg);
      if (!r.ok) return { status: 400, body: { error: r.erro } };
      return { status: 200, body: { grupos: r.grupos } };
    }

    // Só o estado, para a tela acompanhar o pareamento pelo QR sem refazer a
    // consulta inteira a cada poucos segundos.
    if (action === 'evolution_estado') {
      const cfg = await configEvolution(db);
      if (!cfg) return { status: 200, body: { estado: null } };
      const estado = await estadoDaInstancia(cfg);
      if (!estado.ok) return { status: 200, body: { estado: null, error: estado.erro } };
      const perfil = estado.estado === 'open' ? await perfilDaInstancia(cfg) : { numero: null, nome: null };
      return { status: 200, body: { estado: estado.estado, numero: perfil.numero, perfil: perfil.nome } };
    }

    // ── Cartesia: a voz principal da narração ────────────────────────────────
    if (action === 'cartesia_config') {
      const cred = await getIntegrationCredential(db, CARTESIA_KEY);
      if (!cred?.value) return { status: 200, body: { has_key: false, connected: false, updated_at: null } };
      const teste = await validateCartesiaKey(cred.value, VOZES.cartesia.id);
      return {
        status: 200,
        body: {
          has_key: true, connected: teste.ok, error: teste.ok ? null : (teste.error ?? 'Conexão inválida.'),
          updated_at: cred.updatedAt ?? null,
        },
      };
    }

    // ── GitHub: o hub de apresentações ────────────────────────────────────────
    if (action === 'github_hub_config') {
      const cred = await getIntegrationCredential(db, GITHUB_HUB_KEY);
      if (!cred?.value) return { status: 200, body: { has_key: false, connected: false, updated_at: null } };
      const teste = await validarTokenDoHub(cred.value);
      return {
        status: 200,
        body: {
          has_key: true, connected: teste.ok, error: teste.ok ? null : (teste.error ?? 'Conexão inválida.'),
          updated_at: cred.updatedAt ?? null,
        },
      };
    }

    if (action === 'fireflies_config') {
      const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
      if (!cred?.value) {
        return { status: 200, body: { has_key: false, connected: false, conta: null, updated_at: null } };
      }
      // A checagem e ao vivo, como na Anthropic: chave salva nao quer dizer
      // chave valida, e a tela precisa saber a diferenca.
      const teste = await validateFirefliesKey(cred.value);
      return {
        status: 200,
        body: {
          has_key: true,
          connected: teste.ok,
          error: teste.ok ? null : (teste.error ?? 'Conexão inválida.'),
          conta: teste.conta ?? cred.meta?.conta ?? null,
          updated_at: cred.updatedAt ?? null,
        },
      };
    }

    // ── Resend: quem entrega os e-mails ──────────────────────────────────────
    //
    // A chave mora no cofre, e o remetente mora ao lado dela, nos metadados: os
    // dois juntos são a integração. As variáveis de ambiente seguem valendo
    // como plano B para o ambiente que ainda não passou por aqui.
    if (action === 'resend_config') {
      const cred = await getIntegrationCredential(db, RESEND_KEY);
      const doAmbiente = !!(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
      if (!cred?.value) {
        return {
          status: 200,
          body: {
            has_key: false,
            connected: false,
            // O ambiente ainda entrega, e a tela precisa dizer isso - senão
            // "não conectado" contradiz os e-mails que estão saindo.
            pelo_ambiente: doAmbiente,
            from: process.env.RESEND_FROM_EMAIL ?? null,
            reply_to: null,
            dominios: [],
            updated_at: null,
          },
        };
      }
      // A checagem é ao vivo, como nas outras: chave salva não quer dizer chave
      // válida, e a tela precisa saber a diferença.
      const teste = await validateResendKey(cred.value);
      return {
        status: 200,
        body: {
          has_key: true,
          connected: teste.ok,
          error: teste.ok ? null : (teste.error ?? 'Conexão inválida.'),
          pelo_ambiente: false,
          from: cred.meta?.from ?? null,
          reply_to: cred.meta?.reply_to ?? null,
          dominios: teste.dominios?.length ? teste.dominios : (cred.meta?.dominios ?? []),
          // Chave de acesso de envio não lista domínio: a tela precisa saber
          // disso para não acusar de "não verificado" o que ela não consegue ver.
          somente_envio: !!teste.somenteEnvio,
          updated_at: cred.updatedAt ?? null,
        },
      };
    }

    // O que já saiu: a régua de comunicação vai crescer em cima disto, e por
    // enquanto ele responde "o e-mail chegou?" sem virar investigação.
    // O painel comercial: quantas oportunidades fecharam em cada mês.
    //
    // O que marca o fechamento é `data_execucao` - o "Fechado em" da ficha, que
    // só existe depois que o negócio fecha de fato. A previsão fica de fora de
    // propósito: ela é aposta do comercial, e um gráfico que mistura o que
    // aconteceu com o que se espera não responde nem uma coisa nem outra.
    //
    // Os meses vazios vêm na série, com zero. Sem eles o gráfico encosta um mês
    // movimentado no outro e some com o intervalo entre os dois - que é
    // justamente a variação que ele existe para mostrar.
    if (action === 'painel_comercial') {
      // Janela em meses. Valor que não é número cai no padrão, e não em `NaN`:
      // com `NaN` o laço abaixo não roda uma vez sequer, e a série sai vazia -
      // a página quebrava ao ler o primeiro mês dela.
      // Ausente, vazio ou não numérico: doze meses. `Number(null)` é zero, e o
      // zero era preso no mínimo de três - a página pedia doze e recebia três.
      const bruto = query.get('meses');
      const pedido = bruto ? Number(bruto) : 12;
      // Ate 60 meses: o filtro do painel oferece "desde 2023", que ja passa dos
      // 36 que o teto antigo permitia.
      const MESES = Math.min(60, Math.max(3, Number.isFinite(pedido) ? Math.trunc(pedido) : 12));
      const hoje = new Date();
      const serie: { mes: string; fechados: number; valor: number; projetos: ProjetoFechado[] }[] = [];
      for (let i = MESES - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - i, 1));
        serie.push({ mes: d.toISOString().slice(0, 7), fechados: 0, valor: 0, projetos: [] });
      }
      const desde = `${serie[0].mes}-01`;

      // `valor_estimado`, e nao `valor_numerico`: a segunda e coluna da era de
      // credito desta tabela, que o funil nunca escreve - o painel somava um
      // campo vazio. Quem carrega o dinheiro do negocio e o "Valor estimado" da
      // ficha, que e o que se ve no card.
      const r = await db.execute({
        sql: `SELECT substr(data_execucao, 1, 7) AS mes,
                     COUNT(*) AS fechados,
                     COALESCE(SUM(valor_estimado), 0) AS valor
              FROM oportunidades
              WHERE data_execucao IS NOT NULL AND data_execucao <> '' AND data_execucao >= ?
              GROUP BY mes`,
        args: [desde],
      });
      const porMes = new Map(r.rows.map(x => [String(x.mes), x]));
      for (const ponto of serie) {
        const achado = porMes.get(ponto.mes);
        if (!achado) continue;
        ponto.fechados = Number(achado.fechados ?? 0);
        ponto.valor = Number(achado.valor ?? 0);
      }

      // Os projetos de cada mês, para o clique na coluna poder mostrar quais
      // foram. Vêm junto com a série, e não numa ação por mês: são os mesmos
      // registros que a consulta acima já contou, e uma ida ao servidor a cada
      // clique poria espera num gesto que hoje é instantâneo. O teto de 400 é
      // rede de segurança - com um ano assim, a lista deixaria de caber numa
      // dica e o painel precisaria de outra tela.
      const fechadas = await db.execute({
        sql: `SELECT id, substr(data_execucao, 1, 7) AS mes, empresa, interesse,
                     COALESCE(valor_estimado, 0) AS valor
              FROM oportunidades
              WHERE data_execucao IS NOT NULL AND data_execucao <> '' AND data_execucao >= ?
              ORDER BY valor DESC, empresa
              LIMIT 400`,
        args: [desde],
      });
      const projetosPorMes = new Map<string, ProjetoFechado[]>();
      for (const x of fechadas.rows) {
        const mes = String(x.mes);
        const item: ProjetoFechado = {
          id: String(x.id),
          empresa: x.empresa != null ? String(x.empresa) : 'Sem nome',
          interesse: x.interesse != null ? String(x.interesse) : null,
          valor: Number(x.valor ?? 0),
        };
        const jaTem = projetosPorMes.get(mes);
        if (jaTem) jaTem.push(item);
        else projetosPorMes.set(mes, [item]);
      }
      for (const ponto of serie) ponto.projetos = projetosPorMes.get(ponto.mes) ?? [];

      // O que está em aberto agora não tem mês: é a foto de hoje, e serve de
      // contexto para o que a série mostra.
      const abertas = await db.execute(`
        SELECT COUNT(*) AS n, COALESCE(SUM(valor_estimado), 0) AS valor
        FROM oportunidades
        WHERE (data_execucao IS NULL OR data_execucao = '') AND (motivo_perda IS NULL OR motivo_perda = '')
      `);
      return {
        status: 200,
        body: {
          serie,
          emAberto: {
            quantas: Number(abertas.rows[0]?.n ?? 0),
            valor: Number(abertas.rows[0]?.valor ?? 0),
          },
        },
      };
    }

    // A fila de relatos, para o cartão do menu.
    //
    // A ordem é fixa e é por urgência, não por data: a fila existe para dizer o
    // que atacar primeiro, e ordenada por chegada ela devolveria a caixa de
    // entrada que ela veio substituir. Dentro do mesmo degrau, o mais recente
    // na frente.
    //
    // O `print_base64` fica de fora: é ele que pesa, e uma lista de cinquenta
    // linhas traria dezenas de megabytes para mostrar miniatura nenhuma. O que
    // vai é o aviso de que existe print, e quem quiser ver busca aquele.
    // Uma nota do chamado, como a fila a lê. O tipo mora aqui perto de quem o
    // devolve; o cliente tem o dele.
    type ReporteNota = { texto: string; status: string | null; autor_nome: string; criado_em: string };

    /** Um projeto fechado, como o painel comercial o mostra ao abrir um mês. */
    type ProjetoFechado = { id: string; empresa: string; interesse: string | null; valor: number };

    if (action === 'reportes') {
      // Cada um vê o que escreveu; o dono do painel vê a fila inteira. O
      // recorte é na consulta, e não na tela: esconder na tela deixaria a
      // resposta aberta a quem souber chamar a ação direto.
      //
      // O `OR` do e-mail cobre o relato gravado antes de o id do autor existir.
      const filaInteira = podeGerenciarUsuarios(usuario);
      const meus = `WHERE (r.autor_id IS NOT NULL AND r.autor_id = ?)
                       OR (r.autor_email IS NOT NULL AND r.autor_email = ?)`;
      // A foto sai de `usuarios` no momento da leitura, e não de cópia gravada
      // junto do relato: quem troca a foto troca em toda a fila, inclusive no
      // que reportou no mês passado.
      const r = await db.execute({
        sql: `
        SELECT r.id, r.texto, r.urgencia, r.tipo, r.pagina, r.autor_id, r.autor_nome,
               r.autor_email, r.print_nome, r.print_base64 IS NOT NULL AS tem_print,
               r.status, r.criado_em, r.reaberto_em, u.foto_url AS autor_foto
        FROM reportes r
        LEFT JOIN usuarios u ON u.id = r.autor_id
        ${filaInteira ? '' : meus}
        ORDER BY CASE r.urgencia
                   WHEN 'Urgente' THEN 0
                   WHEN 'Alta'    THEN 1
                   WHEN 'Média'   THEN 2
                   WHEN 'Baixa'   THEN 3
                   ELSE 4
                 END,
                 r.criado_em DESC
        LIMIT 200
      `,
        args: filaInteira ? [] : [usuario?.id ?? '', usuario?.email ?? ''],
      });
      // As notas e os anexos dos relatos que a página vai mostrar, numa consulta
      // cada. Uma por relato seria uma ida por linha da fila, e a fila tem
      // duzentas.
      const ids = r.rows.map(x => Number(x.id));
      const anexosPorRelato = new Map<number, { id: number; nome: string; tipo: string; tamanho: number }[]>();
      if (ids.length) {
        // Sem o `base64`: a lista descreve os arquivos, e o conteúdo só desce
        // quando alguém abre um. Uma fila de duzentos chamados não pode custar
        // duzentas imagens só por ter carregado.
        const a = await db.execute({
          sql: `SELECT id, reporte_id, nome, tipo, tamanho FROM reporte_anexos
                WHERE reporte_id IN (${ids.map(() => '?').join(',')})
                ORDER BY id`,
          args: ids,
        });
        for (const x of a.rows) {
          const chave = Number(x.reporte_id);
          anexosPorRelato.set(chave, [...(anexosPorRelato.get(chave) ?? []), {
            id: Number(x.id),
            nome: String(x.nome),
            tipo: String(x.tipo),
            tamanho: Number(x.tamanho ?? 0),
          }]);
        }
      }
      const notasPorRelato = new Map<number, ReporteNota[]>();
      if (ids.length) {
        const n = await db.execute({
          sql: `SELECT reporte_id, texto, status, autor_nome, criado_em
                FROM reporte_notas
                WHERE reporte_id IN (${ids.map(() => '?').join(',')})
                ORDER BY criado_em`,
          args: ids,
        });
        for (const x of n.rows) {
          const dono = Number(x.reporte_id);
          const nota: ReporteNota = {
            texto: String(x.texto),
            status: x.status != null ? String(x.status) : null,
            autor_nome: String(x.autor_nome),
            criado_em: String(x.criado_em),
          };
          const jaTem = notasPorRelato.get(dono);
          if (jaTem) jaTem.push(nota);
          else notasPorRelato.set(dono, [nota]);
        }
      }
      return {
        status: 200,
        body: {
          reportes: r.rows.map(x => ({
            id: Number(x.id),
            texto: String(x.texto),
            urgencia: String(x.urgencia),
            // Nulo continua nulo ate a fila da tela: e ela que sabe desenhar
            // "sem classificacao" sem que isso vire um tipo de mentira.
            tipo: x.tipo != null ? String(x.tipo) : null,
            // Quem pode corrigir e apagar esta linha. Vem decidido daqui, e nao
            // comparado na tela: a regra e uma so, e ela ja mora do lado que
            // recusa. A tela so escolhe o que desenhar com a resposta.
            meu: ehDonoDoRelato(x, usuario),
            pagina: x.pagina != null ? String(x.pagina) : null,
            autor_nome: String(x.autor_nome),
            autor_email: x.autor_email != null ? String(x.autor_email) : null,
            autor_foto: x.autor_foto != null ? String(x.autor_foto) : null,
            print_nome: x.print_nome != null ? String(x.print_nome) : null,
            tem_print: Number(x.tem_print) === 1,
            // O print antigo entra na lista de anexos com id nulo - é ele que a
            // ação serve quando não vem `anexo`. Assim a tela tem uma lista só,
            // e não dois caminhos para a mesma coisa.
            anexos: [
              ...(Number(x.tem_print) === 1
                ? [{ id: null, nome: x.print_nome != null ? String(x.print_nome) : 'print.png', tipo: 'image/png', tamanho: 0 }]
                : []),
              ...(anexosPorRelato.get(Number(x.id)) ?? []),
            ],
            status: String(x.status ?? 'aberto'),
            criado_em: String(x.criado_em),
            reaberto_em: x.reaberto_em != null ? String(x.reaberto_em) : null,
            notas: notasPorRelato.get(Number(x.id)) ?? [],
          })),
        },
      };
    }

    // O print de um relato, um por vez - ver o comentário da lista. O mesmo
    // recorte da fila vale aqui: sem ele, quem não vê o relato ainda poderia
    // pedir a imagem dele pelo id.
    if (action === 'reporte_print') {
      const r = await db.execute({
        sql: `SELECT print_nome, print_tipo, print_base64, autor_id, autor_email
              FROM reportes WHERE id = ?`,
        args: [query.get('id')],
      });
      const linha = r.rows[0];
      if (linha && !podeGerenciarUsuarios(usuario)) {
        const meu = (linha.autor_id != null && String(linha.autor_id) === (usuario?.id ?? ''))
          || (linha.autor_email != null && String(linha.autor_email) === (usuario?.email ?? ''));
        if (!meu) return { status: 404, body: { error: 'Sem print.' } };
      }
      // Com `anexo`, é um dos arquivos da tabela nova; sem, é o print antigo da
      // própria linha. O recorte de quem pode ver já foi feito acima, no dono do
      // chamado - o id do anexo sozinho não abre nada.
      const anexoId = Number(query.get('anexo') ?? 0);
      if (anexoId > 0) {
        const a = await db.execute({
          sql: 'SELECT nome, tipo, base64 FROM reporte_anexos WHERE id = ? AND reporte_id = ?',
          args: [anexoId, query.get('id')],
        });
        const arquivo = a.rows[0];
        if (!arquivo) return { status: 404, body: { error: 'Anexo não encontrado.' } };
        return {
          status: 200,
          body: { nome: String(arquivo.nome), tipo: String(arquivo.tipo), base64: String(arquivo.base64) },
        };
      }
      if (!linha?.print_base64) return { status: 404, body: { error: 'Sem print.' } };
      return {
        status: 200,
        body: {
          nome: linha.print_nome != null ? String(linha.print_nome) : 'print.png',
          tipo: linha.print_tipo != null ? String(linha.print_tipo) : 'image/png',
          base64: String(linha.print_base64),
        },
      };
    }

    if (action === 'emails_enviados') {
      const r = await db.execute(`
        SELECT id, destino, assunto, tipo, situacao, erro, criado_em
        FROM emails_enviados
        ORDER BY criado_em DESC
        LIMIT 50
      `);
      return {
        status: 200,
        body: {
          emails: r.rows.map(x => ({
            id: Number(x.id),
            destino: String(x.destino),
            assunto: String(x.assunto),
            tipo: String(x.tipo),
            situacao: String(x.situacao),
            erro: x.erro != null ? String(x.erro) : null,
            criado_em: String(x.criado_em),
          })),
        },
      };
    }

    // As reuniões da conta do Fireflies, para escolher qual anexar. Não grava
    // nada: é a vitrine de onde se puxa.
    // O resumo das reuniões de um projeto: tópicos, itens de ação e palavras
    // -chave, do jeito que o Fireflies devolveu. Vem por fora da listagem
    // porque só quem abre o projeto lê isto, e é o item mais pesado que existe
    // por lá.
    if (action === 'reunioes_dados') {
      const projetoId = String(query.get('projeto_id') ?? '').trim();
      if (!projetoId) return { status: 400, body: { error: 'projeto_id ausente.' } };
      const r = await db.execute({
        sql: 'SELECT id, dados FROM projeto_reunioes WHERE projeto_id = ? AND dados IS NOT NULL',
        args: [projetoId],
      });
      return { status: 200, body: { dados: r.rows } };
    }

    // Uma reunião de oportunidade inteira, pedida quando o chip do card é clicado. O
    // quadro carrega só o que o chip mostra; o resumo, os tópicos e os
    // combinados vêm agora, e de uma reunião só.
    if (action === 'reuniao_oportunidade') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id ausente.' } };
      const r = await db.execute({
        // `oportunidade_id IS NOT NULL` porque a permissão daqui é a do funil: sem isto
        // ela leria a reunião de um projeto pelo id.
        sql: `SELECT id, projeto_id, oportunidade_id, data, assunto, notas, participantes,
                     fireflies_id, link, dados, criado_por_nome
              FROM projeto_reunioes WHERE id = ? AND oportunidade_id IS NOT NULL`,
        args: [id],
      });
      const linha = r.rows[0];
      if (!linha) return { status: 404, body: { error: 'Reunião não encontrada.' } };
      return {
        status: 200,
        body: {
          reuniao: {
            ...linha,
            participantes: JSON.parse(String(linha.participantes ?? '[]')) as string[],
          },
        },
      };
    }

    // As reuniões, para o MCP: id, de quem é, quando, assunto, o resumo e se há
    // transcrição. A transcrição em si vem por `fireflies_transcricao`, só
    // quando pedida. Quem é membro só vê as reuniões dos projetos da equipe
    // dele; as do funil, só quem vê o funil.
    if (action === 'reunioes_lista') {
      const id = Number(query.get('id') ?? 0);
      const projetoId = String(query.get('projeto_id') ?? '').trim();
      const oportunidadeId = String(query.get('oportunidade_id') ?? '').trim();
      const entregaId = Number(query.get('entrega_id') ?? 0);
      const de = String(query.get('de') ?? '').trim();
      const ate = String(query.get('ate') ?? '').trim();
      const texto = String(query.get('texto') ?? '').trim().toLowerCase();
      const limite = Math.min(Math.max(Number(query.get('limite')) || 20, 1), 50);
      const onde: string[] = [];
      const args: (string | number)[] = [];
      if (Number.isInteger(id) && id > 0) { onde.push('r.id = ?'); args.push(id); }
      if (projetoId) { onde.push('r.projeto_id = ? AND r.oportunidade_id IS NULL'); args.push(projetoId); }
      if (oportunidadeId) { onde.push('r.oportunidade_id = ?'); args.push(oportunidadeId); }
      // As reuniões em que uma entrega foi tratada, pelo vínculo da ficha.
      if (Number.isInteger(entregaId) && entregaId > 0) {
        onde.push(`EXISTS (SELECT 1 FROM reuniao_vinculos v WHERE v.reuniao_id = r.id AND v.tipo = 'entrega' AND v.alvo_id = ?)`);
        args.push(entregaId);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(de)) { onde.push('substr(r.data, 1, 10) >= ?'); args.push(de); }
      if (/^\d{4}-\d{2}-\d{2}$/.test(ate)) { onde.push('substr(r.data, 1, 10) <= ?'); args.push(ate); }
      if (texto) { onde.push('(LOWER(r.assunto) LIKE ? OR LOWER(r.notas) LIKE ?)'); args.push(`%${texto}%`, `%${texto}%`); }
      if (!pode(permissoes, 'projetos:ver')) onde.push('r.oportunidade_id IS NOT NULL');
      if (!pode(permissoes, 'oportunidades:ver')) onde.push('r.oportunidade_id IS NULL');
      const r = await db.execute({
        sql: `SELECT r.id, r.projeto_id, p.nome AS projeto_nome, r.oportunidade_id, o.empresa AS oportunidade_nome,
                     r.data, r.assunto, r.notas, r.participantes, r.fireflies_id, r.link
              FROM projeto_reunioes r
              LEFT JOIN projetos p ON p.id = r.projeto_id
              LEFT JOIN oportunidades o ON o.id = r.oportunidade_id
              ${onde.length ? `WHERE ${onde.join(' AND ')}` : ''}
              ORDER BY r.data DESC, r.id DESC
              LIMIT ?`,
        args: [...args, limite * 3],
      });
      const vistas: typeof r.rows = [];
      for (const l of r.rows) {
        if (vistas.length >= limite) break;
        if (!l.oportunidade_id && await guardaDaEquipe(db, usuario, l.projeto_id)) continue;
        vistas.push(l);
      }
      // As entregas em que cada reunião foi tratada, com o título, numa ida só.
      const vinculos = vistas.length ? (await db.execute({
        sql: `SELECT v.reuniao_id, e.id, e.titulo FROM reuniao_vinculos v JOIN projeto_entregas e ON e.id = v.alvo_id
              WHERE v.tipo = 'entrega' AND v.reuniao_id IN (${vistas.map(() => '?').join(',')})
              ORDER BY e.ordem, e.id`,
        args: vistas.map(l => Number(l.id)),
      })).rows : [];
      return {
        status: 200,
        body: {
          reunioes: vistas.map(l => ({
            id: Number(l.id),
            projeto: l.oportunidade_id ? null : { id: String(l.projeto_id), nome: l.projeto_nome != null ? String(l.projeto_nome) : null },
            oportunidade: l.oportunidade_id ? { id: String(l.oportunidade_id), nome: l.oportunidade_nome != null ? String(l.oportunidade_nome) : null } : null,
            data: String(l.data),
            assunto: String(l.assunto ?? ''),
            resumo: String(l.notas ?? ''),
            participantes: (() => { try { return JSON.parse(String(l.participantes ?? '[]')); } catch { return []; } })(),
            entregas: vinculos.filter(v => Number(v.reuniao_id) === Number(l.id))
              .map(v => ({ id: Number(v.id), titulo: String(v.titulo) })),
            tem_transcricao: !!l.fireflies_id,
            fireflies_id: l.fireflies_id != null ? String(l.fireflies_id) : null,
            link: l.link != null ? String(l.link) : null,
          })),
        },
      };
    }

    // A transcrição inteira, na hora de baixar. Como a gravação, ela não fica
    // guardada: o que o portal mostra da reunião já está no `dados`, e o texto
    // todo se lê uma vez e se quer em arquivo.
    if (action === 'fireflies_transcricao') {
      const id = String(query.get('id') ?? '').trim();
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      { const barrado = await guardaDaReuniaoFireflies(db, usuario, permissoes, id); if (barrado) return barrado; }
      const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
      if (!cred?.value) {
        return { status: 400, body: { error: 'Fireflies não conectado. Configure em Configurações › Integrações.' } };
      }
      const r = await obterTranscricaoFireflies(cred.value, id);
      if (!r.ok) return { status: 400, body: { error: r.error } };
      return {
        status: 200,
        body: {
          titulo: r.titulo, data: r.data, duracao: r.duracao,
          participantes: r.participantes, frases: r.frases,
        },
      };
    }

    // O endereço da gravação, na hora de assistir. Não fica guardado: a URL da
    // CDN deles é assinada e expira em dias.
    if (action === 'fireflies_gravacao') {
      const id = String(query.get('id') ?? '').trim();
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      { const barrado = await guardaDaReuniaoFireflies(db, usuario, permissoes, id); if (barrado) return barrado; }
      const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
      if (!cred?.value) {
        return { status: 400, body: { error: 'Fireflies não conectado.' } };
      }
      const r = await obterGravacaoFireflies(cred.value, id);
      if (!r.ok) return { status: 400, body: { error: r.error } };
      if (!r.video && !r.audio) {
        return { status: 404, body: { error: 'Esta reunião não tem gravação disponível.' } };
      }
      return { status: 200, body: { video: r.video, audio: r.audio } };
    }

    if (action === 'fireflies_reunioes') {
      const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
      if (!cred?.value) {
        return { status: 400, body: { error: 'Fireflies não conectado. Configure em Configurações › Integrações.' } };
      }
      const limite = Math.min(Math.max(Number(query.get('limite')) || 50, 1), 100);
      const r = await listarReunioesFireflies(cred.value, String(query.get('busca') ?? ''), limite, {
        de: String(query.get('de') ?? ''), ate: String(query.get('ate') ?? ''),
      });
      if (!r.ok) return { status: 400, body: { error: r.error } };
      return { status: 200, body: { reunioes: r.reunioes } };
    }

    // Uma reunião da conta do Fireflies, com o resumo e os combinados, esteja
    // ela anexada a um projeto ou não. Não grava nada.
    if (action === 'fireflies_reuniao') {
      const id = String(query.get('id') ?? '').trim();
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      { const barrado = await guardaDaReuniaoFireflies(db, usuario, permissoes, id); if (barrado) return barrado; }
      const cred = await getIntegrationCredential(db, FIREFLIES_KEY);
      if (!cred?.value) {
        return { status: 400, body: { error: 'Fireflies não conectado. Configure em Configurações › Integrações.' } };
      }
      const r = await obterReuniaoFireflies(cred.value, id);
      if (!r.ok) return { status: 400, body: { error: r.error } };
      return { status: 200, body: { reuniao: r.reuniao } };
    }

    if (action === 'get_oportunidade_files') {
      const id = query.get('id');
      if (!id) return { status: 400, body: { error: 'id required' } };
      const rows = await db.execute({
        sql: `SELECT nome, tipo, tamanho, categoria, base64 FROM oportunidade_arquivos WHERE oportunidade_id = ?
              UNION ALL
              SELECT nome, tipo, tamanho, categoria, base64 FROM oportunidade_etapa_arquivos WHERE oportunidade_id = ?`,
        args: [id, id],
      });
      return { status: 200, body: { arquivos: rows.rows } };
    }

    if (action === 'nova_oportunidade_notifs') {
      const notifs = await db.execute(`SELECT n.*, u.nome AS usuario_nome, u.email AS usuario_email,
                            u.foto_url AS usuario_foto, c.dados AS cadastro
                     FROM nova_oportunidade_notificacoes n JOIN usuarios u ON u.id = n.usuario_id
                     LEFT JOIN usuarios_cadastro c ON c.usuario_id = u.id
                     ORDER BY u.nome`);
      // Só se há celular que valha, e nunca o número: a tela diz a quem o WhatsApp chega.
      return {
        status: 200,
        body: { notificacoes: notifs.rows.map(({ cadastro, ...n }) => ({ ...n, tem_celular: !!destinoDoCadastro(cadastro) })) },
      };
    }

    if (action === 'detail') {
      const id = query.get('id');
      if (!id) return { status: 400, body: { error: 'Missing id' } };

      const sub = await db.execute({ sql: 'SELECT * FROM oportunidades WHERE id = ?', args: [id] });
      if (!sub.rows[0]) return { status: 404, body: { error: 'Not found' } };
      const submission = sub.rows[0] as Record<string, any>;
      // Quem responde pela oportunidade: a ficha mostra a pessoa, e a linha guarda o id.
      if (submission.responsavel_id) {
        const r = await db.execute({ sql: 'SELECT nome, foto_url FROM usuarios WHERE id = ?', args: [submission.responsavel_id] });
        submission.responsavel_nome = (r.rows[0] as any)?.nome ?? null;
        submission.responsavel_foto = (r.rows[0] as any)?.foto_url ?? null;
      }

      const eventos = await db.execute({
        // A foto vem por junção, e não gravada no evento: assim o avatar
        // acompanha a foto atual da pessoa, enquanto `autor_nome` continua
        // sendo o nome congelado na hora em que a ação aconteceu.
        sql: `SELECT e.*, sc.nome AS status_nome, sc.cor AS status_cor, u.foto_url AS autor_foto
              FROM oportunidade_eventos e
              LEFT JOIN status_configs sc ON sc.id = e.status_id
              LEFT JOIN usuarios u ON u.id = e.autor_id
              WHERE e.oportunidade_id = ? ORDER BY e.criado_em ASC`,
        args: [id],
      });

      const etapaArquivos = await db.execute({
        sql: `SELECT sa.id, sa.status_id, sa.nome, sa.tipo, sa.tamanho, sa.categoria, sa.criado_em,
                     sc.nome AS status_nome
              FROM oportunidade_etapa_arquivos sa
              LEFT JOIN status_configs sc ON sc.id = sa.status_id
              WHERE sa.oportunidade_id = ? ORDER BY sa.criado_em DESC`,
        args: [id],
      });

      const formArquivos = await db.execute({
        sql: 'SELECT id, categoria, nome, tipo, tamanho FROM oportunidade_arquivos WHERE oportunidade_id = ?',
        args: [id],
      });

      // A descricao vem junto: e ela que vira a dica da etapa na pilula, como
      // ja acontece no quadro de tarefas.
      const statuses = await db.execute(
        'SELECT id, nome, cor, descricao FROM status_configs WHERE ativo = 1 ORDER BY ordem'
      );

      const pendencias = await db.execute({
        sql: 'SELECT id, descricao, categoria, resolvida, status_id, criado_em, resolvido_em FROM oportunidade_pendencias WHERE oportunidade_id = ? ORDER BY resolvida ASC, criado_em ASC',
        args: [id],
      });

      // As reuniões vêm junto, como vêm no projeto: a aba abre com elas na
      // mão, e não com uma segunda ida ao servidor depois do clique.
      const reunioes = await db.execute({
        sql: `SELECT id, projeto_id, oportunidade_id, data, assunto, notas, participantes,
                     fireflies_id, link, dados, criado_por_nome
              FROM projeto_reunioes WHERE oportunidade_id = ? ORDER BY data DESC, id DESC`,
        args: [id],
      });

      return {
        status: 200,
        body: {
          submission,
          eventos: eventos.rows,
          etapa_arquivos: etapaArquivos.rows,
          form_arquivos: formArquivos.rows,
          statuses: statuses.rows,
          pendencias: pendencias.rows,
          reunioes: reunioes.rows.map(r => ({
            ...r,
            participantes: JSON.parse(String(r.participantes ?? '[]')) as string[],
          })),
        },
      };
    }

    /**
     * A prateleira do cofre: o que existe lá dentro, sem nada do que existe
     * dentro de cada coisa.
     *
     * O conteúdo não vem junto de propósito. Mandá-lo e esconder na tela seria
     * esconder de quem olha a tela, e não de quem olha a resposta - e a resposta
     * é a que qualquer aba de rede mostra. Quem quiser um segredo pede aquele
     * segredo, com o cofre aberto.
     */
    // As ferramentas de fora, para o hub. Quem abre o hub vê todas: um atalho
    // não guarda nada além do endereço, e o endereço é o que se quer achar.
    if (action === 'ferramentas_links') {
      const r = await db.execute(
        `SELECT id, area, nome, descricao, url, ordem FROM ferramenta_links ORDER BY ordem, id`,
      );
      return { status: 200, body: { links: r.rows } };
    }

    if (action === 'cofre') {
      // O segredo pessoal alheio não vem nem na prateleira: o título dele é da
      // pessoa, e o recorte é aqui, na consulta, e não na tela.
      const [itens, aberto] = await Promise.all([
        db.execute({
          sql: `SELECT id, titulo, categoria, visibilidade,
                       CASE WHEN criado_por_id = ? THEN 1 ELSE 0 END AS meu,
                       criado_em, criado_por_nome, atualizado_em, atualizado_por_nome
                FROM cofre_segredos
                WHERE COALESCE(visibilidade, 'todos') != 'so_eu' OR criado_por_id = ?
                ORDER BY titulo COLLATE NOCASE`,
          args: [usuario?.id ?? '', usuario?.id ?? ''],
        }),
        cofreAbertoAte(db, usuario?.id),
      ]);
      return { status: 200, body: { segredos: itens.rows, liberado_ate: aberto } };
    }

    /**
     * O registro do cofre: quem abriu, viu, copiou, gravou e excluiu, e quando.
     *
     * Permissão própria (`cofre:auditar`): ver quem mexe nas senhas é coisa de
     * quem responde por elas. O segredo pessoal de outra pessoa aparece sem o
     * título - quem audita vê que houve o acesso, e não o que a pessoa guarda.
     */
    if (action === 'cofre_acessos') {
      const r = await db.execute(`
        SELECT id, acao, segredo_id, segredo_titulo, pessoal, dono_id, detalhe,
               usuario_nome, usuario_email, criado_em
        FROM cofre_acessos ORDER BY criado_em DESC, id DESC LIMIT 500`);
      const acessos = r.rows.map(a => {
        const alheio = Number(a.pessoal) === 1 && String(a.dono_id ?? '') !== (usuario?.id ?? '');
        return {
          id: Number(a.id),
          acao: String(a.acao),
          segredo_id: a.segredo_id != null ? String(a.segredo_id) : null,
          segredo_titulo: alheio ? null : (a.segredo_titulo != null ? String(a.segredo_titulo) : null),
          pessoal: Number(a.pessoal) === 1,
          detalhe: a.detalhe != null ? String(a.detalhe) : null,
          usuario_nome: String(a.usuario_nome),
          usuario_email: a.usuario_email != null ? String(a.usuario_email) : null,
          criado_em: String(a.criado_em),
        };
      });
      return { status: 200, body: { acessos } };
    }

    /**
     * O inbox: o que chegou de fora e pede uma olhada.
     *
     * Tres fontes, e o mesmo formato para as tres. O recorte de quem ve o que
     * acontece aqui, na consulta, e nao na tela - esconder no navegador seria
     * esconder de quem olha a tela, e nao de quem olha a resposta:
     *
     *   - Chamados do time: quem cuida da fila. O resto do time so ve os
     *     proprios chamados, e o proprio chamado nao e novidade para quem o
     *     escreveu.
     *   - Pedidos de cliente: quem enxerga o projeto. Membro so ve projeto em
     *     que esta na equipe, como no resto do sistema.
     *   - Reunioes do Fireflies: quem edita projeto, que e quem as atrela.
     *   - Mencoes em comentario de tarefa: quem foi marcado, e so se enxerga a
     *     tarefa - membro fora da equipe do projeto nao conseguiria abri-la.
     *   - Respostas e joinhas nos comentarios de tarefa: quem escreveu o
     *     comentario, com o mesmo corte de equipe.
     *
     * Com `leve=1` o Fireflies fica de fora. E a leitura que a tela repete de
     * tempos em tempos para acender o balao: ela nao pode custar uma ida a uma
     * API de fora a cada minuto de cada pessoa com o portal aberto.
     *
     * A janela e de 30 dias. Aviso de mes passado nao e aviso, e a lista
     * precisa caber numa gaveta - o que passou disso se procura na fila, no
     * quadro ou no Fireflies, que e onde mora inteiro.
     */
    if (action === 'inbox') {
      const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const cuidaDaFila = podeGerenciarUsuarios(usuario);
      const soDaEquipe = papelEfetivo(usuario?.email, usuario?.papel) === 'membro';
      // A reunião vai para um projeto ou para uma oportunidade, cada lado com a
      // sua permissão: quem cuida do funil não precisa editar projeto para
      // prender a reunião de venda no card do cliente.
      const podeNoProjeto = podeAcao(permissoes, 'vincular_reuniao');
      const podeNaOportunidade = podeAcao(permissoes, 'anexar_reuniao_fireflies_oportunidade');
      const podeAtrelar = podeNoProjeto || podeNaOportunidade;
      const leve = query.get('leve') === '1';

      // O mesmo corte de equipe das tres fontes de conversa de tarefa: membro so
      // e avisado do que consegue abrir.
      const daEquipe = `(? = 0 OR p.id = ? OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = p.id AND e.usuario_id = ?
                  ))`;
      const argsDaEquipe = [soDaEquipe ? 1 : 0, PROJETO_GERAL, usuario?.id ?? ''];

      // O interesse que um cliente marcou na vitrine. Quem vê o banco de
      // talentos vê o aviso: é a mesma gente que abre a vitrine e responde por
      // ela.
      const veVitrine = podeAcao(permissoes, 'vitrines');

      const [chamados, pedidos, reabertos, lidos, mencoes, respostas, joinhas, etapas, interesses, noMural, voltas, etapasDoQuadro, leadsNovos, vencimento] = await Promise.all([
        cuidaDaFila
          ? db.execute({
            // Sem filtro de andamento: chamado resolvido continua no inbox, com
            // o andamento dele na linha. Quem tira e quem limpa.
            //
            // A janela conta a reabertura tambem: um chamado de dois meses
            // atras que voltou ontem e novidade de ontem.
            sql: `SELECT id, texto, tipo, urgencia, status, autor_nome, criado_em, reaberto_em
                  FROM reportes
                  WHERE criado_em >= ? OR reaberto_em >= ?
                  ORDER BY COALESCE(reaberto_em, criado_em) DESC LIMIT 40`,
            args: [desde, desde],
          })
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
        db.execute({
          // A etiqueta `Cliente` e o que a pagina publica carimba em todo pedido
          // que vira tarefa. E por ela que o pedido do cliente se distingue da
          // tarefa que o time abriu.
          sql: `SELECT t.id, t.titulo, t.criado_em, t.criado_por_nome,
                       t.projeto_id, p.nome AS projeto_nome
                FROM projeto_tarefas t
                JOIN projetos p ON p.id = t.projeto_id
                WHERE t.etiquetas LIKE '%"Cliente"%'
                  AND t.criado_em >= ?
                  AND (? = 0 OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = p.id AND e.usuario_id = ?
                  ))
                ORDER BY t.criado_em DESC LIMIT 40`,
          args: [desde, soDaEquipe ? 1 : 0, usuario?.id ?? ''],
        }),
        // O pedido de cliente que voltou. A janela conta a data da volta, e não
        // a do pedido: o chamado de três meses atrás reaberto ontem é novidade
        // de ontem. Quem vê é quem já via o pedido - a mesma equipe do projeto.
        // Só entra o chamado cuja tarefa existe, que é para onde o aviso leva.
        db.execute({
          sql: `SELECT ev.id, ev.texto, ev.autor, ev.criado_em,
                       ch.titulo, ch.tarefa_id, p.nome AS projeto_nome
                FROM chamado_cliente_eventos ev
                JOIN chamados_cliente ch ON ch.id = ev.chamado_id
                JOIN projeto_tarefas t ON t.id = ch.tarefa_id
                JOIN projetos p ON p.id = ch.projeto_id
                WHERE ev.tipo = 'reaberto'
                  AND ev.criado_em >= ?
                  AND (? = 0 OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = p.id AND e.usuario_id = ?
                  ))
                ORDER BY ev.criado_em DESC LIMIT 40`,
          args: [desde, soDaEquipe ? 1 : 0, usuario?.id ?? ''],
        }).catch(() => ({ rows: [] as Record<string, unknown>[] })),
        db.execute({
          sql: 'SELECT chave, limpo_em FROM inbox_lidos WHERE usuario_id = ?',
          args: [usuario?.id ?? ''],
        }),
        // Quem marcou a si mesmo nao e avisado: a pessoa ja sabe o que escreveu.
        db.execute({
          sql: `SELECT c.id, c.tarefa_id, c.texto, c.usuario_nome, c.criado_em,
                       t.titulo AS tarefa_titulo, p.nome AS projeto_nome
                FROM tarefa_comentario_mencoes m
                JOIN tarefa_comentarios c ON c.id = m.comentario_id
                JOIN projeto_tarefas t ON t.id = c.tarefa_id
                JOIN projetos p ON p.id = t.projeto_id
                WHERE m.usuario_id = ?
                  AND c.criado_em >= ?
                  AND (c.usuario_id IS NULL OR c.usuario_id <> ?)
                  AND ${daEquipe}
                ORDER BY c.criado_em DESC LIMIT 40`,
          args: [usuario?.id ?? '', desde, usuario?.id ?? '', ...argsDaEquipe],
        }),
        // Resposta na conversa que a pessoa abriu. A resposta que ja a marca fica
        // de fora: o aviso de mencao ja diz a mesma coisa, e dois avisos para um
        // comentario so viram ruido.
        db.execute({
          sql: `SELECT r.id, r.tarefa_id, r.texto, r.usuario_nome, r.criado_em,
                       t.titulo AS tarefa_titulo
                FROM tarefa_comentarios r
                JOIN tarefa_comentarios pai ON pai.id = r.pai_id
                JOIN projeto_tarefas t ON t.id = r.tarefa_id
                JOIN projetos p ON p.id = t.projeto_id
                WHERE pai.usuario_id = ?
                  AND r.criado_em >= ?
                  AND (r.usuario_id IS NULL OR r.usuario_id <> ?)
                  AND NOT EXISTS (
                    SELECT 1 FROM tarefa_comentario_mencoes m
                    WHERE m.comentario_id = r.id AND m.usuario_id = ?
                  )
                  AND ${daEquipe}
                ORDER BY r.criado_em DESC LIMIT 40`,
          args: [usuario?.id ?? '', desde, usuario?.id ?? '', usuario?.id ?? '', ...argsDaEquipe],
        }),
        // Joinha no comentario da pessoa, de outra pessoa.
        db.execute({
          sql: `SELECT j.comentario_id, j.usuario_id, j.criado_em, u.nome AS quem,
                       c.tarefa_id, c.texto, t.titulo AS tarefa_titulo
                FROM tarefa_comentario_joinhas j
                JOIN tarefa_comentarios c ON c.id = j.comentario_id
                JOIN projeto_tarefas t ON t.id = c.tarefa_id
                JOIN projetos p ON p.id = t.projeto_id
                LEFT JOIN usuarios u ON u.id = j.usuario_id
                WHERE c.usuario_id = ?
                  AND j.usuario_id <> ?
                  AND j.criado_em >= ?
                  AND ${daEquipe}
                ORDER BY j.criado_em DESC LIMIT 40`,
          args: [usuario?.id ?? '', usuario?.id ?? '', desde, ...argsDaEquipe],
        }),
        // Tarefa que chegou numa etapa que o papel da pessoa acompanha. O
        // aviso e gravado no momento do gesto: quem o recebe ja estava na
        // equipe naquele instante, e mudar de time depois nao reescreve o que
        // aconteceu.
        db.execute({
          sql: `SELECT a.id, a.tarefa_id, a.etapa, a.autor_nome, a.criado_em,
                       t.titulo AS tarefa_titulo, p.nome AS projeto_nome
                FROM tarefa_avisos a
                JOIN projeto_tarefas t ON t.id = a.tarefa_id
                JOIN projetos p ON p.id = t.projeto_id
                WHERE a.usuario_id = ?
                  AND a.criado_em >= ?
                ORDER BY a.criado_em DESC LIMIT 40`,
          args: [usuario?.id ?? '', desde],
        }),
        // Interesse marcado numa vitrine. O apelido vem do perfil daquela
        // vitrine, e não do cadastro: é por ele que o cliente conhece a pessoa,
        // e é ele que a revisão precisa procurar.
        veVitrine
          ? db.execute({
            sql: `SELECT i.id, i.criado_em, i.quem, i.vitrine_id,
                         p.apelido, v.titulo, v.empresa
                  FROM vitrine_interesses i
                  JOIN vitrines v ON v.id = i.vitrine_id
                  LEFT JOIN vitrine_perfis p ON p.id = i.perfil_id
                  WHERE i.criado_em >= ?
                  ORDER BY i.criado_em DESC LIMIT 40`,
            args: [desde],
          })
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
        // Marcado num recado do mural, por outra pessoa. Vale a última
        // gravação: o recado corrigido que passou a marcar alguém avisa agora.
        db.execute({
          sql: `SELECT n.id, n.texto, n.autor_nome,
                       COALESCE(n.editado_em, n.criado_em) AS quando
                FROM mural_mencoes m
                JOIN mural_notas n ON n.id = m.nota_id
                WHERE m.usuario_id = ?
                  AND (n.autor_id IS NULL OR n.autor_id <> ?)
                  AND COALESCE(n.editado_em, n.criado_em) >= ?
                ORDER BY quando DESC LIMIT 40`,
          args: [usuario?.id ?? '', usuario?.id ?? '', desde],
        }),
        // Tarefa da pessoa que voltou para trás no quadro, movida por outra
        // pessoa. A consulta traz as trocas de etapa; qual delas é retorno a
        // regra decide logo abaixo, a mesma do selo do card. O LIKE é só o
        // primeiro corte pela lista de donos (JSON); a conferência fina é a
        // de `donosDaTarefa`.
        db.execute({
          sql: `SELECT e.id, e.tarefa_id, e.de, e.para, e.usuario_nome, e.criado_em,
                       t.titulo AS tarefa_titulo, t.responsavel_id, t.responsaveis, p.nome AS projeto_nome
                FROM tarefa_eventos e
                JOIN projeto_tarefas t ON t.id = e.tarefa_id
                JOIN projetos p ON p.id = t.projeto_id
                WHERE e.campo = 'status'
                  AND e.criado_em >= ?
                  AND (e.usuario_id IS NULL OR e.usuario_id <> ?)
                  AND (t.responsavel_id = ? OR t.responsaveis LIKE ?)
                  AND ${daEquipe}
                ORDER BY e.criado_em DESC LIMIT 80`,
          args: [desde, usuario?.id ?? '', usuario?.id ?? '', `%"${usuario?.id ?? ''}"%`, ...argsDaEquipe],
        }),
        etapasDeTarefa(db),
        // Lead que entrou pelo LinkedIn, para quem vê o funil. O histórico que
        // veio junto na primeira leitura não avisa: só o que chegou perto da
        // hora em que foi enviado é novidade.
        podeAcao(permissoes, 'board')
          ? db.execute({
            sql: `SELECT l.resposta_id, l.oportunidade_id, l.formulario, l.criado_em, o.empresa, o.contato_nome
                  FROM linkedin_leads l
                  JOIN oportunidades o ON o.id = l.oportunidade_id
                  WHERE l.criado_em >= ? AND o.deleted_at IS NULL
                    AND julianday(l.criado_em) - julianday(l.enviado_em) < 2
                  ORDER BY l.criado_em DESC LIMIT 40`,
            args: [desde],
          })
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
        // O acesso ao LinkedIn no fim: vencido, os leads param de entrar calados.
        podeAcao(permissoes, 'linkedin_config') ? vencimentoDoAcesso(db) : Promise.resolve(null),
      ]);

      const jaLido = new Set(lidos.rows.map(x => String(x.chave)));
      const jaLimpo = new Set(lidos.rows.filter(x => x.limpo_em).map(x => String(x.chave)));
      const itens: ItemDoInbox[] = [];

      for (const c of chamados.rows) {
        // Cada reabertura e um aviso novo, com chave propria. Com a chave do
        // chamado, o lido e o limpo da primeira vez valeriam para a volta, e
        // quem cuida da fila nunca saberia que ele voltou.
        const chave = c.reaberto_em ? `reporte:${c.id}:${c.reaberto_em}` : `reporte:${c.id}`;
        if (jaLimpo.has(chave)) continue;
        const texto = String(c.texto ?? '').trim();
        itens.push({
          chave,
          tipo: 'chamado',
          titulo: c.reaberto_em ? `${c.autor_nome} reabriu um chamado` : `${c.autor_nome} reportou`,
          descricao: texto.length > 160 ? `${texto.slice(0, 160)}…` : texto,
          etiqueta: String(c.urgencia ?? ''),
          quando: String(c.reaberto_em ?? c.criado_em),
          lido: jaLido.has(chave),
          // O que ja aconteceu com ele desde que chegou. Aberto nao vira
          // situacao: e o estado de quem ainda espera, e dize-lo em toda linha
          // seria repetir "novo" numa gaveta de novidades.
          situacao: String(c.status ?? '') === 'aberto' ? undefined
            : String(c.status) === 'em_analise' ? 'Em análise'
              : String(c.status) === 'resolvido' ? 'Resolvido' : 'Descartado',
        });
      }

      for (const t of pedidos.rows) {
        if (jaLimpo.has(`tarefa:${t.id}`)) continue;
        itens.push({
          chave: `tarefa:${t.id}`,
          tipo: 'pedido',
          titulo: String(t.titulo ?? ''),
          descricao: `${t.criado_por_nome ?? 'Um cliente'} pediu pela página de ${t.projeto_nome}`,
          etiqueta: String(t.projeto_nome ?? ''),
          quando: String(t.criado_em),
          lido: jaLido.has(`tarefa:${t.id}`),
          // O id da tarefa, que e o que a tela de Tarefas pede para abrir a
          // gaveta dela - o mesmo caminho da busca rapida.
          alvo: String(t.id),
        });
      }

      // A marcacao vem gravada como `@[Nome](id)`: na gaveta ela vira so o
      // nome, que e o que quem escreveu leu na tela, e as marcas de negrito e
      // lista saem. Numa linha so: a previa nao tem altura para quebra.
      const trecho = (bruto: unknown) => {
        const texto = comentarioLido(bruto).replace(/\s*\n\s*/g, ' ');
        return texto.length > 160 ? `${texto.slice(0, 160)}…` : texto;
      };

      // Cada reabertura é um aviso, com o id do evento na chave: o lido e o
      // limpo do pedido original não podem engolir a volta, e a segunda
      // reabertura do mesmo chamado é notícia nova de novo. Leva à tarefa,
      // que é onde o motivo virou comentário.
      for (const r of reabertos.rows) {
        const chave = `reaberto:${r.id}`;
        if (jaLimpo.has(chave)) continue;
        itens.push({
          chave,
          tipo: 'pedido',
          titulo: `${r.autor ?? 'Um cliente'} reabriu um chamado`,
          descricao: trecho(`${r.titulo ?? ''}: ${r.texto ?? ''}`),
          etiqueta: String(r.projeto_nome ?? ''),
          quando: String(r.criado_em),
          lido: jaLido.has(chave),
          alvo: String(r.tarefa_id),
        });
      }

      // As tres fontes de conversa de tarefa levam a tarefa como alvo, que e
      // onde a conversa mora: a gaveta dela abre na tela de Tarefas, pelo mesmo
      // caminho do pedido de cliente.
      const daConversa = (
        chave: string, tipo: 'mencao' | 'resposta' | 'joinha', titulo: string,
        texto: unknown, tarefaTitulo: unknown, quando: unknown, tarefaId: unknown,
      ) => {
        if (jaLimpo.has(chave)) return;
        itens.push({
          chave, tipo, titulo,
          descricao: trecho(texto),
          etiqueta: String(tarefaTitulo ?? ''),
          quando: String(quando),
          lido: jaLido.has(chave),
          alvo: String(tarefaId),
        });
      };

      for (const c of mencoes.rows) {
        daConversa(`mencao:${c.id}`, 'mencao', `${c.usuario_nome ?? 'Alguém'} mencionou você`,
          c.texto, c.tarefa_titulo, c.criado_em, c.tarefa_id);
      }
      for (const r of respostas.rows) {
        daConversa(`resposta:${r.id}`, 'resposta', `${r.usuario_nome ?? 'Alguém'} respondeu seu comentário`,
          r.texto, r.tarefa_titulo, r.criado_em, r.tarefa_id);
      }
      for (const e of etapas.rows) {
        const chave = `etapa:${e.id}`;
        if (jaLimpo.has(chave)) continue;
        itens.push({
          chave,
          tipo: 'etapa',
          titulo: `${e.autor_nome ?? 'Alguém'} moveu para "${e.etapa}"`,
          descricao: String(e.tarefa_titulo ?? ''),
          etiqueta: String(e.projeto_nome ?? ''),
          quando: String(e.criado_em),
          lido: jaLido.has(chave),
          alvo: String(e.tarefa_id),
        });
      }

      // As voltas para trás das tarefas da pessoa: "Fulano devolveu para
      // Fazer". Leva à tarefa, como o aviso de etapa.
      const regraDasVoltas = regraDoRetorno(etapasDoQuadro.nomes.map(nome => ({
        nome,
        is_conclusao: etapasDoQuadro.conclusivas.has(nome),
        is_excluded: etapasDoQuadro.desconsideradas.has(nome),
      })));
      for (const v of voltas.rows) {
        const chave = `retorno:${v.id}`;
        if (jaLimpo.has(chave)) continue;
        if (!regraDasVoltas.ehRetorno(String(v.de ?? ''), String(v.para ?? ''))) continue;
        if (!usuario?.id || !donosDaTarefa(v).includes(usuario.id)) continue;
        itens.push({
          chave,
          tipo: 'retorno',
          titulo: `${v.usuario_nome ?? 'Alguém'} devolveu de "${v.de}" para "${v.para}"`,
          descricao: String(v.tarefa_titulo ?? ''),
          etiqueta: String(v.projeto_nome ?? ''),
          quando: String(v.criado_em),
          lido: jaLido.has(chave),
          alvo: String(v.tarefa_id),
        });
      }

      for (const i of interesses.rows) {
        const chave = `vitrine:${i.id}`;
        if (jaLimpo.has(chave)) continue;
        const quem = String(i.quem ?? i.empresa ?? '').trim() || 'Um cliente';
        itens.push({
          chave,
          tipo: 'vitrine',
          titulo: `${quem} tem interesse em ${i.apelido ?? 'um profissional'}`,
          descricao: String(i.titulo ?? ''),
          // Sem etiqueta: a fonte na propria linha ja diz vitrine, e o titulo
          // dela esta na descricao.
          etiqueta: '',
          quando: String(i.criado_em),
          lido: jaLido.has(chave),
          // A vitrine, que e onde os pedidos dela sao lidos.
          alvo: String(i.vitrine_id),
        });
      }

      for (const l of leadsNovos.rows) {
        const chave = `lead:${l.resposta_id}`;
        if (jaLimpo.has(chave)) continue;
        itens.push({
          chave,
          tipo: 'lead',
          titulo: `Novo lead: ${l.empresa}`,
          descricao: [l.contato_nome, l.formulario].filter(Boolean).join(' - ') || 'Pelo formulário do LinkedIn',
          etiqueta: '',
          quando: String(l.criado_em),
          lido: jaLido.has(chave),
          alvo: String(l.oportunidade_id),
        });
      }

      // Sem `alvo`: quem resolve é a tela de Integrações, e não uma oportunidade.
      if (vencimento && !jaLimpo.has(`linkedin:${vencimento}`)) {
        const venceu = Date.parse(vencimento) <= Date.now();
        itens.push({
          chave: `linkedin:${vencimento}`,
          tipo: 'lead',
          titulo: venceu ? 'O acesso ao LinkedIn venceu' : 'O acesso ao LinkedIn está vencendo',
          descricao: venceu ? 'Os leads pararam de entrar no funil. Conecte a conta de novo em Integrações.'
            : 'Conecte a conta de novo em Integrações para os leads continuarem entrando.',
          etiqueta: '',
          quando: new Date(venceu ? Date.parse(vencimento) : Date.parse(vencimento) - 7 * 86_400_000).toISOString(),
          lido: jaLido.has(`linkedin:${vencimento}`),
        });
      }

      for (const n of noMural.rows) {
        const chave = `mural:${n.id}`;
        if (jaLimpo.has(chave)) continue;
        const quem = String(n.autor_nome ?? '').trim() || 'Alguém';
        itens.push({
          chave,
          tipo: 'mural',
          titulo: `${quem} marcou você no mural`,
          descricao: trecho(n.texto),
          etiqueta: 'Mural da equipe',
          quando: String(n.quando),
          lido: jaLido.has(chave),
          alvo: String(n.id),
        });
      }

      for (const j of joinhas.rows) {
        // O trecho e do comentario que recebeu o joinha: e o que diz a quem
        // escreveu de qual das suas falas se trata.
        daConversa(`joinha:${j.comentario_id}:${j.usuario_id}`, 'joinha',
          `${j.quem ?? 'Alguém'} deu joinha no seu comentário`,
          j.texto, j.tarefa_titulo, j.criado_em, j.tarefa_id);
      }

      // O Fireflies e o unico que mora fora do banco, e por isso e o unico que
      // pode falhar. Falha dele nao derruba o inbox: as outras fontes ja estao
      // na mao, e um aviso a menos e melhor que uma gaveta que nao abre.
      if (podeAtrelar && !leve) {
        const cred = await getIntegrationCredential(db, FIREFLIES_KEY).catch(() => null);
        if (cred?.value) {
          const r = await listarReunioesFireflies(cred.value, '', 20).catch(() => null);
          if (r && r.ok) {
            // Onde cada reunião já está: projeto e oportunidade moram na mesma
            // tabela, e o aviso diz qual dos dois - "atrelada" sozinho não
            // dizia onde procurar.
            const atreladas = await db.execute(
              `SELECT fireflies_id,
                      MAX(CASE WHEN projeto_id IS NOT NULL THEN 1 ELSE 0 END) AS em_projeto,
                      MAX(CASE WHEN oportunidade_id IS NOT NULL THEN 1 ELSE 0 END) AS em_oportunidade
               FROM projeto_reunioes WHERE fireflies_id IS NOT NULL GROUP BY fireflies_id`);
            const jaTem = new Map(atreladas.rows.map(x => [
              String(x.fireflies_id),
              Number(x.em_projeto) && Number(x.em_oportunidade) ? 'Vinculada a um projeto e a uma oportunidade'
                : Number(x.em_oportunidade) ? 'Vinculada a uma oportunidade' : 'Vinculada a um projeto',
            ]));
            for (const m of r.reunioes) {
              if (jaLimpo.has(`reuniao:${m.id}`) || !m.data || m.data < desde) continue;
              itens.push({
                chave: `reuniao:${m.id}`,
                tipo: 'reuniao',
                titulo: m.titulo,
                descricao: m.participantes.length
                  ? `Com ${m.participantes.slice(0, 3).join(', ')}`
                    + (m.participantes.length > 3 ? ` e mais ${m.participantes.length - 3}` : '')
                  : 'Gravada no Fireflies, ainda sem vínculo',
                // Sem etiqueta: o nome da fonte na propria linha ja diz
                // Fireflies, e repetir a palavra ao lado dela e ruido.
                etiqueta: '',
                quando: m.data,
                lido: jaLido.has(`reuniao:${m.id}`),
                // Atrelada, ela continua na lista dizendo que ja foi: o aviso
                // vira registro do que se fez, e nao some por conta propria.
                situacao: jaTem.get(m.id),
              });
            }
          }
        }
      }

      // Os projetos a que uma reuniao pode ser atrelada vao junto da lista, e
      // nao numa acao propria: a caixa de vincular abre em cima do inbox, e uma
      // segunda ida ao servidor deixaria o seletor vazio no primeiro quadro.
      // Sao id e nome, que e o que a caixa mostra - a listagem inteira de
      // projetos pesa cem vezes isto.
      // O cliente vem junto do nome: a casa tem dois projetos chamados "SDR IA",
      // e numa lista de nomes soltos eles sao a mesma linha duas vezes.
      const projetos = podeNoProjeto && itens.some(i => i.tipo === 'reuniao')
        ? (await db.execute({
          sql: `SELECT p.id, p.nome, c.nome AS cliente
                FROM projetos p
                LEFT JOIN clientes c ON c.id = p.cliente_id
                WHERE p.ativo = 1
                  AND (? = 0 OR EXISTS (
                    SELECT 1 FROM projeto_equipe e
                    WHERE e.projeto_id = p.id AND e.usuario_id = ?
                  ))
                ORDER BY c.nome COLLATE NOCASE, p.nome COLLATE NOCASE`,
          args: [soDaEquipe ? 1 : 0, usuario?.id ?? ''],
        })).rows.map(p => ({
          id: String(p.id),
          nome: String(p.nome),
          cliente: p.cliente == null ? null : String(p.cliente),
        }))
        : [];

      // As oportunidades do funil, pelo mesmo motivo: id, empresa e o contato,
      // que é o que distingue duas empresas de nome parecido no seletor.
      const oportunidades = podeNaOportunidade && itens.some(i => i.tipo === 'reuniao')
        ? (await db.execute(`
            SELECT id, empresa, contato_nome FROM oportunidades
            WHERE deleted_at IS NULL AND COALESCE(TRIM(empresa), '') != ''
            ORDER BY empresa COLLATE NOCASE`)).rows.map(o => ({
          id: String(o.id),
          nome: String(o.empresa),
          contato: o.contato_nome == null || !String(o.contato_nome).trim() ? null : String(o.contato_nome),
        }))
        : [];

      itens.sort((a, b) => (a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0));
      return {
        status: 200,
        body: { itens, naoLidos: itens.filter(i => !i.lido).length, projetos, oportunidades },
      };
    }

    /**
     * Os leads do funil a que uma proposta pode ser presa: o seletor do gerador.
     *
     * Enxuto - id, empresa, contato e etapa -, e para quem abre o gerador, e nao
     * so para quem ve o funil: sem a lista, quem monta propostas nao conseguiria
     * cumprir a regra de que toda proposta tem um lead. A perdida fica de fora:
     * proposta nova para lead perdido e reabrir o lead, e isso se faz no funil.
     */
    if (action === 'propostas_leads') {
      const r = await db.execute(`
        SELECT s.id, s.empresa, s.contato_nome, sc.nome AS etapa
        FROM oportunidades s
        LEFT JOIN (
          SELECT e.oportunidade_id, e.status_id
          FROM oportunidade_eventos e
          WHERE e.tipo = 'status_change'
            AND e.id = (SELECT MAX(e2.id) FROM oportunidade_eventos e2
                        WHERE e2.oportunidade_id = e.oportunidade_id AND e2.tipo = 'status_change')
        ) curr ON curr.oportunidade_id = s.id
        LEFT JOIN status_configs sc ON sc.id = curr.status_id
        WHERE s.deleted_at IS NULL AND COALESCE(sc.is_excluded, 0) = 0
        ORDER BY s.empresa COLLATE NOCASE
      `);
      // As etapas vao junto: o gerador abre o cadastro de lead, que pergunta a
      // etapa, e quem monta proposta nem sempre enxerga o funil para busca-las.
      const etapas = await db.execute(
        'SELECT id, nome, cor, ordem, is_entrada, is_conversion, is_excluded FROM status_configs WHERE ativo = 1 ORDER BY ordem');
      return {
        status: 200,
        body: {
          etapas: etapas.rows,
          leads: r.rows.map(x => ({
            id: String(x.id),
            empresa: x.empresa == null ? null : String(x.empresa),
            contato: x.contato_nome == null ? null : String(x.contato_nome),
            etapa: x.etapa == null ? null : String(x.etapa),
          })),
        },
      };
    }

    /** O historico do gerador de propostas: todas as que sairam, da mais nova
     *  para a mais velha, com o lead de cada uma. Sem os dados - eles descem por
     *  `proposta_dados` quando alguem pede aquela. */
    if (action === 'propostas_geradas') {
      const r = await db.execute(`
        SELECT p.id, p.oportunidade_id, p.cliente, p.subtitulo, p.slides, p.autor_nome,
               p.rascunho, p.origem_id, p.versao, p.criado_em, p.atualizado_em, p.token_publico,
               p.externa, p.arquivo_nome, p.arquivo_tipo, p.arquivo_tamanho, p.arquivo_partes,
               json_extract(p.dados, '$.formato') AS formato,
               s.empresa AS lead_empresa
        FROM propostas_geradas p
        LEFT JOIN oportunidades s ON s.id = p.oportunidade_id
        ORDER BY p.atualizado_em DESC
        LIMIT 300
      `);
      // O endereço no hub das que já foram publicadas. A tabela nasce na
      // primeira publicação: antes dela, nenhuma tem endereço.
      const noHub = await db.execute('SELECT proposta_id, url FROM proposta_hub')
        .then(h => new Map(h.rows.map(x => [Number(x.proposta_id), String(x.url)])))
        .catch(() => new Map<number, string>());
      return {
        status: 200,
        body: {
          propostas: r.rows.map(x => ({
            // A apresentação narrada é a que vai para o hub.
            narrada: x.formato === 'apresentacao',
            hub_url: noHub.get(Number(x.id)) ?? null,
            id: Number(x.id),
            oportunidade_id: String(x.oportunidade_id),
            lead_empresa: x.lead_empresa == null ? null : String(x.lead_empresa),
            cliente: String(x.cliente),
            subtitulo: String(x.subtitulo),
            slides: x.slides == null ? null : Number(x.slides),
            rascunho: Number(x.rascunho) === 1,
            // A principal vem com `origem_id` nulo; as versões apontam para ela.
            origem_id: x.origem_id == null ? null : Number(x.origem_id),
            versao: Number(x.versao ?? 1) || 1,
            autor_nome: String(x.autor_nome),
            criado_em: String(x.criado_em),
            atualizado_em: String(x.atualizado_em),
            // O link público, quando já foi compartilhada: copiar de novo é na hora.
            token_publico: x.token_publico == null ? null : String(x.token_publico),
            // A subida de fora vem com o arquivo descrito: é por ele que a tela
            // abre, baixa e diz de onde a proposta veio.
            arquivo: Number(x.externa) === 1 ? {
              nome: String(x.arquivo_nome ?? 'proposta'),
              tipo: String(x.arquivo_tipo ?? 'application/octet-stream'),
              tamanho: Number(x.arquivo_tamanho ?? 0),
              partes: Number(x.arquivo_partes ?? 0),
            } : null,
          })),
        },
      };
    }

    /** Uma parte do arquivo de uma proposta subida de fora. A tela pede todas
     *  em paralelo e junta: o arquivo inteiro não cabe numa resposta. */
    if (action === 'proposta_arquivo_parte') {
      const id = Number(query.get('id'));
      const ordem = Number(query.get('ordem'));
      if (!Number.isFinite(id) || !Number.isInteger(ordem) || ordem < 0) {
        return { status: 400, body: { error: 'Parte inválida.' } };
      }
      const r = await db.execute({
        sql: `SELECT a.base64 FROM propostas_geradas p
              JOIN proposta_arquivo_partes a ON a.envio = p.arquivo_envio AND a.ordem = ?
              WHERE p.id = ? AND p.externa = 1`,
        args: [ordem, id],
      });
      const base64 = r.rows[0]?.base64;
      if (base64 == null) return { status: 404, body: { error: 'O arquivo desta proposta não está inteiro.' } };
      return { status: 200, body: { base64: String(base64) } };
    }

    /** Os campos de uma proposta, para montar a apresentacao de novo: a previa
     *  do chip no card do lead e a segunda via do historico. */
    if (action === 'proposta_dados') {
      const id = Number(query.get('id'));
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: 'SELECT id, cliente, subtitulo, dados FROM propostas_geradas WHERE id = ?', args: [id],
      });
      const x = r.rows[0];
      if (!x) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      return {
        status: 200,
        body: { id: Number(x.id), cliente: String(x.cliente), subtitulo: String(x.subtitulo), dados: comoObjeto(x.dados) },
      };
    }

    /**
     * O historico do gerador de contratos, do modelo aberto na tela.
     *
     * A fila e da casa, e nao de quem gerou: contrato emitido pela Sheep e
     * documento da Sheep, e o segundo a precisar dele quase nunca e o primeiro
     * que o emitiu. Quem abre o gerador ve o que o gerador ja emitiu.
     *
     * Os dados vem junto porque e deles que o documento sai de novo - a lista
     * seria so uma lista de nomes sem eles.
     */
    if (action === 'contratos_gerados') {
      const modelo = String(query.get('modelo') ?? '').trim();
      const r = await db.execute({
        sql: `SELECT id, modelo, titulo, dados, autor_id, autor_nome, criado_em, atualizado_em
              FROM contratos_gerados
              ${modelo ? 'WHERE modelo = ?' : ''}
              ORDER BY atualizado_em DESC
              LIMIT 200`,
        args: modelo ? [modelo] : [],
      });
      return {
        status: 200,
        body: {
          contratos: r.rows.map(x => ({
            id: Number(x.id),
            modelo: String(x.modelo),
            titulo: String(x.titulo),
            // Guardado com cinto: linha ilegivel vira linha sem botao de gerar,
            // e nao uma tela que nao abre.
            dados: comoObjeto(x.dados),
            autor_id: x.autor_id == null ? null : String(x.autor_id),
            autor_nome: String(x.autor_nome),
            criado_em: String(x.criado_em),
            atualizado_em: String(x.atualizado_em),
          })),
        },
      };
    }

    return { status: 400, body: { error: 'Unknown action' } };
  }

  // ── POST ─────────────────────────────────────────────
  if (method === 'POST') {
    const action = body?.action;

    if (action === 'save_resend_key') {
      const key = String(body?.key ?? '').trim();
      const from = String(body?.from ?? '').trim();
      if (!key) return { status: 400, body: { error: 'Informe a chave da API.' } };
      // Sem remetente não há envio: o Resend recusa, e é melhor recusar aqui,
      // onde a pessoa está olhando o campo.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(remetenteEndereco(from))) {
        return { status: 400, body: { error: 'Informe o e-mail de quem envia.' } };
      }
      const teste = await validateResendKey(key);
      if (!teste.ok) return { status: 400, body: { error: teste.error ?? 'Chave inválida.' } };
      await saveIntegrationCredential(db, RESEND_KEY, key, {
        from,
        reply_to: String(body?.reply_to ?? '').trim() || null,
        dominios: teste.dominios ?? [],
        somente_envio: !!teste.somenteEnvio,
        validated_at: new Date().toISOString(),
      });
      await registrarAuditoria(db, usuario, 'save_resend_key', from);
      return {
        status: 200,
        body: {
          ok: true,
          connected: true,
          dominios: teste.dominios ?? [],
          somente_envio: !!teste.somenteEnvio,
        },
      };
    }

    // Trocar só o remetente, sem reenviar a chave: quem já conectou não precisa
    // ir buscar a chave de novo para mudar o endereço que assina os e-mails.
    if (action === 'set_resend_remetente') {
      const cred = await getIntegrationCredential(db, RESEND_KEY);
      if (!cred?.value) return { status: 400, body: { error: 'Conecte o Resend antes.' } };
      const from = String(body?.from ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(remetenteEndereco(from))) {
        return { status: 400, body: { error: 'Informe o e-mail de quem envia.' } };
      }
      await updateIntegrationMeta(db, RESEND_KEY, {
        ...cred.meta,
        from,
        reply_to: String(body?.reply_to ?? '').trim() || null,
      });
      await registrarAuditoria(db, usuario, 'set_resend_remetente', from);
      return { status: 200, body: { ok: true, from } };
    }

    if (action === 'remove_resend_key') {
      await removeIntegrationCredential(db, RESEND_KEY);
      await registrarAuditoria(db, usuario, 'remove_resend_key', null);
      return { status: 200, body: { ok: true } };
    }

    // O teste vai para quem pediu, e só para ele: o que se quer saber é se o
    // e-mail chega, e a caixa de quem está olhando a tela é a única que dá para
    // conferir na hora. Escolher o destino era uma decisão a mais no meio de um
    // gesto que existe justamente para não exigir nenhuma.
    if (action === 'enviar_email_teste') {
      const destino = usuario?.email ?? '';
      if (!destino) return { status: 400, body: { error: 'Sua sessão está sem e-mail.' } };
      const r = await notifyEmail(db, destino, 'Teste de envio do Portal Sheep',
        textoEmail('Se você está lendo isto, a integração com o Resend está entregando.')
        + notaEmail(`Enviado a pedido de ${esc(usuario?.nome ?? 'alguém')} pelo painel de Integrações.`),
        'teste',
        {
          previa: 'A integração com o Resend está entregando.',
          rodape: 'Você recebe este aviso porque pediu um teste de envio no painel.',
        });
      if (!r.ok) return { status: 400, body: { error: r.erro ?? 'O envio falhou.' } };
      return { status: 200, body: { ok: true, destino, id: r.id ?? null } };
    }


    // Código do projeto: PRJ-<ano com 2 dígitos>-<sequencial de 3>. Gerado aqui e
    // não no formulário, para não existirem dois projetos disputando o mesmo
    // número. A busca é pelo maior sequencial do ano, e não pela contagem:
    // projeto excluído não pode fazer o próximo repetir um código já usado.
    async function proximoCodigo(): Promise<string> {
      const ano = String(new Date().getFullYear()).slice(-2);
      const r = await db.execute({
        sql: `SELECT codigo FROM projetos WHERE codigo LIKE ? ORDER BY codigo DESC LIMIT 1`,
        args: [`PRJ-${ano}-%`],
      });
      const ultimo = String(r.rows[0]?.codigo ?? '');
      const seq = ultimo ? Number(ultimo.split('-')[2] ?? 0) + 1 : 1;
      return `PRJ-${ano}-${String(seq).padStart(3, '0')}`;
    }

    /** Regrava a equipe do projeto. Apaga e insere: a lista que chega é a
     *  verdade, e diferença incremental aqui só traria estado intermediário. */
    async function gravarEquipe(projetoId: string, membros: unknown) {
      await db.execute({ sql: 'DELETE FROM projeto_equipe WHERE projeto_id = ?', args: [projetoId] });
      for (const m of Array.isArray(membros) ? membros : []) {
        const uid = String((m as any)?.usuario_id ?? '');
        if (!uid) continue;
        await db.execute({
          sql: 'INSERT OR IGNORE INTO projeto_equipe (projeto_id, usuario_id, papel) VALUES (?,?,?)',
          args: [projetoId, uid, String((m as any)?.papel ?? 'Dev')],
        });
      }
    }

/** A regra de "ao menos uma entrega" vive fora de `faltaEmProjeto` porque as
 *  duas rotas a conferem em lugares diferentes: na criação, no que veio no
 *  corpo; na edição, no que já está gravado. A tela manda `entregas: []` ao
 *  editar - as entregas de projeto existente são gravadas uma a uma, em ação
 *  própria -, e validar o corpo ali recusava projeto que tem entrega. */
function faltaEntregaNoCorpo(p: any): string | null {
  if (!Array.isArray(p?.entregas) || p.entregas.length === 0) {
    return 'O projeto precisa de ao menos uma entrega.';
  }
  if (p.entregas.some((e: any) => !String(e?.titulo ?? '').trim())) {
    return 'Toda entrega precisa de um título.';
  }
  return null;
}

/** Texto do corpo, aparado; vazio vira nulo. A coluna guarda "não informado"
 *  como ausência, e não como string em branco - senão a tela precisa saber que
 *  as duas coisas são a mesma. */
function texto(v: unknown): string | null {
  const t = String(v ?? '').trim();
  return t || null;
}

/** Número do corpo, ou nulo. */
/** Uma marca de sim ou não, como o banco a guarda. Aceita o que a tela mandar -
 *  booleano, 0/1, "sim" - porque o corpo vem de JSON e nem todo caminho manda
 *  do mesmo jeito. */
function marca(v: unknown): number {
  if (typeof v === 'string') return /^(1|true|sim)$/i.test(v.trim()) ? 1 : 0;
  return v ? 1 : 0;
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** O que impede o projeto de ser gravado.
 *
 *  Só o nome. Desde que a criação passou a acontecer no clique em "Novo
 *  projeto", o cliente, o tipo, as datas e a equipe são escolhidos com o painel
 *  já aberto e o projeto já existindo - e recusar a gravação no meio do
 *  preenchimento jogaria fora o que a pessoa acabou de escrever, que é
 *  exatamente o oposto de gravar sozinho.
 *
 *  Eles continuam sendo cobrados, no formulário: o campo que falta se anuncia
 *  enquanto se escreve e o rodapé lista o que resta. Aviso, e não porta
 *  trancada. Anexo é opcional; a evidência é cobrada na conclusão da entrega,
 *  não aqui. */
function faltaEmProjeto(p: any): string | null {
  if (!String(p?.nome ?? '').trim()) return 'O nome do projeto é obrigatório.';
  return null;
}

    if (action === 'create_projeto') {
      const p = body;
      const falta = faltaEmProjeto(p) ?? faltaEntregaNoCorpo(p);
      if (falta) return { status: 400, body: { error: falta } };
      const id = randomUUID();
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO projetos (
                id, codigo, nome, descricao, cliente_id, tipo, repositorio, repositorios,
                drive, drives, link_portal,
                objetivo, status, prioridade, data_inicio, previsao_entrega, progresso, observacoes,
                ativo, criado_em, criado_por_id, criado_por_nome
              ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
        args: [
          id, await proximoCodigo(), String(p.nome).trim(),
          String(p.descricao ?? '').trim() || null, p.cliente_id || null,
          p.tipo || null,
          // As duas colunas saem da mesma lista: a nova guarda tudo, e a antiga
          // fica com o primeiro, para uma versao anterior do portal ainda achar
          // um endereco ali.
          linksDoPedido(p.repositorios, MAX_REPOSITORIOS)[0]?.url ?? null,
          JSON.stringify(linksDoPedido(p.repositorios, MAX_REPOSITORIOS)),
          linksDoPedido(p.drives, MAX_DRIVES)[0]?.url ?? null,
          JSON.stringify(linksDoPedido(p.drives, MAX_DRIVES)),
          String(p.link_portal ?? '').trim() || null, p.objetivo ?? null,
          p.status ?? 'Em andamento', p.prioridade ?? 'Média',
          p.data_inicio || null, p.previsao_entrega || null,
          Math.min(100, Math.max(0, Number(p.progresso ?? 0))), p.observacoes ?? null,
          agora, autorId, autorNome,
        ],
      });
      await gravarEquipe(id, p.equipe);
      const agoraEntrega = new Date().toISOString();
      for (const [i, e] of (p.entregas as any[]).entries()) {
        await db.execute({
          sql: `INSERT INTO projeto_entregas
                  (projeto_id, titulo, descricao, marcador, submarcador, status, prazo, responsaveis,
                   links, pontos_focais, ordem, criado_em, criado_por_id, criado_por_nome)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [
            id, String(e.titulo).trim(), e.descricao ?? null,
            String(e.marcador ?? '').trim() || null, String(e.submarcador ?? '').trim() || null,
            // Concluída exige evidência, que só pode ser anexada depois de a
            // entrega existir. Por isso a criacao nunca nasce entregue.
            e.status === ENTREGA_CANCELADA ? ENTREGA_CANCELADA : 'Planejada',
            e.prazo || null,
            JSON.stringify(Array.isArray(e.responsaveis) ? e.responsaveis : []),
            JSON.stringify(Array.isArray(e.links) ? e.links : []),
            JSON.stringify(limparPontosFocais(e.pontos_focais)),
            i, agoraEntrega, autorId, autorNome,
          ],
        });
      }
      const contatos = (p.entregas as any[]).flatMap(e => (Array.isArray(e.contatos_focais) ? e.contatos_focais : []));
      const erroDoContato = await gravarContatosFocais(db, id, contatos, autorNome);
      if (erroDoContato) console.error('[projeto] contato de ponto focal recusado:', erroDoContato);
      await recalcularProgresso(db, id);
      // O projeto nasce com o painel de chamados do cliente, como todo projeto.
      const chamadosToken = randomUUID().replace(/-/g, '');
      await db.execute({
        sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
              WHERE id = ? AND chamados_token IS NULL`,
        args: [chamadosToken, new Date().toISOString(), autorNome, id],
      });
      return { status: 200, body: { id, chamados_token: chamadosToken } };
    }

    if (action === 'update_projeto') {
      const p = body;
      if (!p?.id) return { status: 400, body: { error: 'id ausente.' } };
      const barrado = await guardaDaEquipe(db, usuario, p.id);
      if (barrado) return barrado;
      // A edição parcial da aba de gestão manda só status e progresso; validar
      // tudo aqui barraria arrastar o slider. Só o formulário completo, que
      // envia `equipe`, passa pela validação inteira.
      if (p.equipe !== undefined) {
        const falta = faltaEmProjeto(p);
        if (falta) return { status: 400, body: { error: falta } };
        // As entregas gravadas é que valem aqui, não a lista do corpo.
        const quantas = await db.execute({
          sql: 'SELECT COUNT(*) AS n FROM projeto_entregas WHERE projeto_id = ?',
          args: [p.id],
        });
        if (Number(quantas.rows[0].n) === 0) {
          return { status: 400, body: { error: 'O projeto precisa de ao menos uma entrega.' } };
        }
      }
      // Só entra no SET o campo que veio no corpo. Antes o UPDATE reescrevia a
      // linha inteira, e a edição parcial da aba de gestão - que manda apenas
      // status e progresso - zerava `tipo` e `repositorio` sem querer.
      const CAMPOS: Record<string, (v: any) => unknown> = {
        nome: v => String(v ?? '').trim(),
        descricao: v => String(v ?? '').trim() || null,
        cliente_id: v => v || null,
        tipo: v => v || null,
        // A tela manda `repositorios` e `drives`, e as colunas antigas saem
        // deles - ver o INSERT acima. Elas nao chegam mais da tela, e por isso
        // nao estao neste mapa: quem escreve nelas sao as linhas abaixo.
        repositorios: v => JSON.stringify(linksDoPedido(v, MAX_REPOSITORIOS)),
        drives: v => JSON.stringify(linksDoPedido(v, MAX_DRIVES)),
        link_portal: v => String(v ?? '').trim() || null,
        objetivo: v => v ?? null,
        status: v => v ?? 'Em andamento',
        prioridade: v => v ?? 'Média',
        data_inicio: v => v || null,
        previsao_entrega: v => v || null,
        // `progresso` não entra: ele é calculado a partir das entregas
        // concluídas, e aceitar um valor de fora o faria divergir na primeira
        // gravação de projeto.
        observacoes: v => v ?? null,
      };
      const sets: string[] = [];
      const args: unknown[] = [];
      for (const [campo, normalizar] of Object.entries(CAMPOS)) {
        if (p[campo] === undefined) continue;
        sets.push(`${campo}=?`);
        args.push(normalizar(p[campo]));
      }
      // As colunas antigas acompanham as listas, com o primeiro de cada uma.
      // Ficam fora do mapa acima porque não são campos que a tela manda: são
      // espelhos, e espelho só se mexe quando o original se mexe.
      if (p.repositorios !== undefined) {
        sets.push('repositorio=?');
        args.push(linksDoPedido(p.repositorios, MAX_REPOSITORIOS)[0]?.url ?? null);
      }
      if (p.drives !== undefined) {
        sets.push('drive=?');
        args.push(linksDoPedido(p.drives, MAX_DRIVES)[0]?.url ?? null);
      }
      await db.execute({
        sql: `UPDATE projetos SET ${sets.concat([
          'atualizado_por_id=?', 'atualizado_por_nome=?', 'atualizado_em=?',
        ]).join(', ')} WHERE id=?`,
        args: [...args, autorId, autorNome, new Date().toISOString(), p.id] as never,
      });
      if (p.equipe !== undefined) await gravarEquipe(String(p.id), p.equipe);
      return { status: 200, body: { ok: true } };
    }

    // O painel de chamados do cliente. Todo projeto tem o dele e ele não se
    // desliga; ativar fica para o projeto que ainda não ganhou o link (devolve
    // o que já existe, se houver), e desligar é recusado.
    if (action === 'ativar_chamados_projeto' || action === 'desativar_chamados_projeto') {
      const id = String(body?.id ?? '');
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, id); if (barrado) return barrado; }
      if (action === 'desativar_chamados_projeto') {
        return { status: 400, body: { error: 'O painel de chamados faz parte de todo projeto e não se desliga.' } };
      }
      const atual = await db.execute({
        sql: 'SELECT chamados_token FROM projetos WHERE id = ? AND ativo = 1',
        args: [id],
      });
      if (!atual.rows[0]) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      const jaTem = atual.rows[0].chamados_token;
      if (jaTem) return { status: 200, body: { ok: true, token: String(jaTem) } };
      // O link é a única credencial do painel: 32 hexadecimais de aleatoriedade
      // criptográfica, como o da página de acompanhamento.
      const token = randomUUID().replace(/-/g, '');
      await db.execute({
        sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
              WHERE id = ?`,
        args: [token, new Date().toISOString(), autorNome, id],
      });
      return { status: 200, body: { ok: true, token } };
    }

    if (action === 'delete_projeto') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id); if (barrado) return barrado; }
      // Exclusão lógica, como no resto do sistema: o histórico de auditoria
      // continua apontando para uma linha que existe.
      await db.execute({
        sql: 'UPDATE projetos SET ativo = 0, atualizado_por_id=?, atualizado_por_nome=?, atualizado_em=? WHERE id = ?',
        args: [autorId, autorNome, new Date().toISOString(), body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'add_projeto_arquivo') {
      { const barrado = await guardaDaEquipe(db, usuario, body.projeto_id); if (barrado) return barrado; }
      const a = body;
      if (!a?.projeto_id || !a?.nome || !a?.base64) {
        return { status: 400, body: { error: 'Anexo incompleto.' } };
      }
      const r = await db.execute({
        sql: `INSERT INTO projeto_arquivos (projeto_id, etiqueta, nome, tipo, tamanho, base64, criado_em, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [
          a.projeto_id, a.etiqueta || 'Documento', a.nome, a.tipo ?? 'application/octet-stream',
          Number(a.tamanho ?? 0), a.base64, new Date().toISOString(), autorNome,
        ],
      });
      return { status: 200, body: { id: Number(r.lastInsertRowid) } };
    }

    // Reetiquetar anexo já gravado. A lista de anexos é agrupada pela etiqueta,
    // então trocar aqui move o arquivo de grupo.
    if (action === 'salvar_tarefa') {
      const t = body;
      const titulo = String(t.titulo ?? '').trim();
      if (!t.projeto_id) return { status: 400, body: { error: 'projeto_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, t.projeto_id); if (barrado) return barrado; }
      // O cliente edita pelo id: a tarefa também tem de ser do quadro dele, e
      // não basta o corpo dizer o projeto certo.
      if (usuario.cliente && t.id) {
        const barrado = await guardaDaEquipe(db, usuario, t.id, 'tarefa')
          ?? await guardaDeEdicaoDoCliente(db, usuario, t.id);
        if (barrado) return barrado;
      }
      if (!titulo) return { status: 400, body: { error: 'A tarefa precisa de um título.' } };

      /**
       * Os projetos da tarefa, com o principal na frente.
       *
       * O corpo pode mandar `projetos` ou não. Não mandando, a lista que já
       * está gravada continua como está - é o que faz uma gravação que só
       * conhece `projeto_id` (o MCP, um cliente antigo) mudar o principal sem
       * jogar fora os outros.
       *
       * Cada projeto a mais passa pelo mesmo porteiro do principal: pôr a
       * tarefa num projeto que a pessoa não enxerga seria escrever onde ela não
       * pode ler.
       */
      const projetosPedidos: string[] | null = Array.isArray(t.projetos)
        ? [...new Set(t.projetos.map((x: unknown) => String(x ?? '').trim()).filter(Boolean))] as string[]
        : null;
      const linhaAntes = t.id
        ? (await db.execute({
          sql: 'SELECT projeto_id, projetos, entrega_id, entregas, complexidade, descricao, status FROM projeto_tarefas WHERE id = ?',
          args: [t.id],
        })).rows[0]
        : null;
      // Sem `descricao` no corpo, a gravada continua, como a complexidade logo
      // abaixo. É o que deixa quem só troca a etapa (o diário, o MCP) gravar
      // sem carregar o texto inteiro - antes, a ausência apagava a descrição.
      if (t.id && linhaAntes && !('descricao' in t)) t.descricao = linhaAntes.descricao ?? null;
      const projetosAntes: string[] = projetosDaTarefa(linhaAntes);
      const principal = String(t.projeto_id);
      const outros = (projetosPedidos ?? projetosAntes).filter(p => p !== principal);
      for (const p of outros) {
        const barrado = await guardaDaEquipe(db, usuario, p);
        if (barrado) {
          return { status: 403, body: { error: 'Você não participa de um dos projetos escolhidos.' } };
        }
      }
      const projetos = JSON.stringify([principal, ...outros]);

      /**
       * As entregas da tarefa, com a principal na frente.
       *
       * Como em `projetos`: o corpo pode mandar a lista (`entregas`) ou só a
       * principal (`entrega_id`). Sem a lista, as outras que já estavam
       * gravadas continuam - mover o card de etapa manda só a principal, e não
       * pode desfazer o resto. Sem principal nenhuma, a tarefa fica solta.
       *
       * Cada entrega precisa ser de um dos projetos da tarefa: entrega de um
       * projeto pendurada em tarefa de outro sujaria o progresso de um marco
       * que não é dela. As que não passam caem em silêncio, como já caía a
       * entrega antiga quando a tarefa mudava de projeto.
       */
      const principalPedida = Number(t.entrega_id) > 0 ? Number(t.entrega_id) : null;
      const pedidas: number[] = Array.isArray(t.entregas)
        ? (t.entregas as unknown[]).map(Number).filter(n => Number.isFinite(n) && n > 0)
        : principalPedida == null
          ? []
          : entregasDaTarefa(linhaAntes).filter(id => id !== principalPedida);
      const candidatas = [...new Set([...(principalPedida != null ? [principalPedida] : []), ...pedidas])];
      const validas = candidatas.length
        ? new Set((await db.execute({
          sql: `SELECT id FROM projeto_entregas
                WHERE id IN (${candidatas.map(() => '?').join(',')})
                  AND projeto_id IN (${[principal, ...outros].map(() => '?').join(',')})`,
          args: [...candidatas, principal, ...outros] as never[],
        })).rows.map(r => Number(r.id)))
        : new Set<number>();
      const entregasDaGravacao = candidatas.filter(id => validas.has(id));
      const entregaPrincipal = entregasDaGravacao[0] ?? null;
      const entregasJson = entregasDaGravacao.length > 1 ? JSON.stringify(entregasDaGravacao) : null;

      /**
       * Quanto trabalho a tarefa dá.
       *
       * Só os três do catálogo entram; qualquer outra coisa vira vazio, que é
       * "ainda não dimensionada" - e é com esse vazio que toda tarefa anterior a
       * este campo continua.
       *
       * Não mandar o campo é diferente de mandá-lo vazio: quem grava sem ele -
       * arrastar o card de coluna, o MCP - fica com o que já estava, e quem o
       * manda vazio está mesmo tirando a marca.
       */
      const COMPLEXIDADES = ['Difícil', 'Moderada', 'Simples'];
      const complexidade = t.complexidade === undefined
        ? (linhaAntes?.complexidade ?? null)
        : (COMPLEXIDADES.includes(String(t.complexidade ?? '').trim())
          ? String(t.complexidade).trim()
          : null);

      const listaEtiquetas: string[] = Array.isArray(t.etiquetas) ? t.etiquetas.map(String) : [];
      const etiquetas = JSON.stringify(listaEtiquetas);
      // As etiquetas que a tarefa não tinha antes. Só elas disparam regra:
      // regravar uma tarefa que já carrega "pm: bug" não é o momento de mover
      // nem de cobrar comentário de novo.
      const antesEtiquetas: string[] = t.id
        ? await (async () => {
          const r = await db.execute({
            sql: 'SELECT etiquetas FROM projeto_tarefas WHERE id = ?', args: [t.id],
          });
          try { return JSON.parse(String(r.rows[0]?.etiquetas ?? '[]')) as string[]; } catch { return []; }
        })()
        : [];
      const postas = listaEtiquetas.filter(e => !antesEtiquetas.includes(e));

      // A regra de fluxo das etiquetas que acabaram de entrar. Uma consulta só,
      // e nenhuma quando ninguém etiquetou nada agora.
      const regras = postas.length === 0 ? [] : (await db.execute({
        sql: `SELECT nome, exige_comentario, mover_para, atribuir_para, bloqueia
              FROM tarefa_etiquetas
              WHERE ativo = 1 AND nome IN (${postas.map(() => '?').join(',')})`,
        args: postas,
      })).rows;

      // Comentário exigido é uma condição para gravar, e não um aviso depois:
      // a tarefa não muda de mão sem a explicação que a regra pede. A etiqueta
      // que bloqueia pede sempre, marcada ou não: o motivo é o que o cliente lê
      // na visão executiva, e entrega travada sem porquê não diz a quem cobrar.
      const comentarioRegra = String(t.comentario_etiqueta ?? '').trim();
      // O motivo de cada etiqueta de bloqueio, como a ficha manda: ele mora na
      // etiqueta, à vista na ficha e na visão executiva, e não na conversa. Quem
      // manda só o comentário (o conector) vale para todas as que travam.
      const motivosPedidos: Record<string, string> = t.motivos_bloqueio && typeof t.motivos_bloqueio === 'object'
        ? Object.fromEntries(Object.entries(t.motivos_bloqueio as Record<string, unknown>)
          .map(([k, v]) => [String(k), String(v ?? '').trim()]))
        : {};
      const travam = regras.filter(r => Number(r.bloqueia) === 1).map(r => String(r.nome));
      // O motivo já publicado vale: a ficha o publica antes, pelo botão de
      // enviar (`publicar_motivo_bloqueio`), e só então a gravação leva a
      // etiqueta. Quem não publica antes (o conector) manda o texto junto.
      const motivosAntes = t.id && (travam.length || Object.keys(motivosPedidos).length)
        ? await db.execute({
          sql: 'SELECT etiqueta, texto, autor_id FROM tarefa_motivos_bloqueio WHERE tarefa_id = ?', args: [t.id],
        })
        : { rows: [] as Record<string, unknown>[] };
      const gravadoAntes = new Map(motivosAntes.rows.map(m => [String(m.etiqueta), {
        texto: String(m.texto ?? ''), autor_id: m.autor_id != null ? String(m.autor_id) : null,
      }]));
      const motivoDe = (e: string) => gravadoAntes.get(e)?.texto || motivosPedidos[e] || comentarioRegra;
      // A conversa recebe só o comentário das que pedem explicação e não
      // travam; o motivo do bloqueio tem lugar próprio.
      const cobram = regras
        .filter(r => Number(r.exige_comentario) === 1 && Number(r.bloqueia) !== 1)
        .map(r => String(r.nome));
      // A etiqueta que saiu leva o motivo junto. Só quando a lista veio: a
      // gravação que não manda etiquetas não está tirando nenhuma.
      const tiradas = Array.isArray(t.etiquetas) ? antesEtiquetas.filter(e => !listaEtiquetas.includes(e)) : [];
      const faltam = [...(comentarioRegra ? [] : cobram), ...travam.filter(e => !motivoDe(e))];
      if (faltam.length > 0) {
        return {
          status: 400,
          body: {
            error: faltam.length > 1
              ? `As etiquetas ${faltam.join(', ')} pedem uma explicação do porquê.`
              : travam.includes(faltam[0])
                ? `A etiqueta "${faltam[0]}" pede o motivo do bloqueio.`
                : `A etiqueta "${faltam[0]}" pede um comentário explicando o porquê.`,
            exige_comentario: faltam,
          },
        };
      }
      // O motivo trocado pelo conector, de uma etiqueta que a tarefa já
      // carregava: só o do próprio autor, como na ficha, e só se mudou, para o
      // "desde" não andar a cada gravação.
      const jaTravam = Object.keys(motivosPedidos).filter(e => motivosPedidos[e]
        && listaEtiquetas.includes(e) && antesEtiquetas.includes(e)
        && gravadoAntes.get(e)?.autor_id === autorId && gravadoAntes.get(e)?.texto !== motivosPedidos[e]);
      const motivosTrocados = jaTravam.length
        ? (await db.execute({
          sql: `SELECT nome FROM tarefa_etiquetas WHERE ativo = 1 AND bloqueia = 1
                AND nome IN (${jaTravam.map(() => '?').join(',')})`,
          args: jaTravam,
        })).rows.map(r => String(r.nome))
        : [];

      // Mover e atribuir: a última etiqueta posta vence, porque foi o gesto mais
      // recente de quem estava editando.
      // A lista de donos, resolvida uma vez e usada em tudo o que vem depois.
      let donos = donosDaTarefa(t);
      for (const r of regras) {
        if (r.mover_para) t.status = String(r.mover_para);
        // "Atribuir para" troca o dono, não acrescenta: é o mesmo gesto de
        // antes, quando havia um só, e somar caladamente deixaria a tarefa com
        // gente que ninguém pôs ali.
        if (r.atribuir_para) donos = [String(r.atribuir_para)];
      }
      const responsaveis = JSON.stringify(donos);
      // O primeiro da lista continua indo para a coluna antiga. Ver a nota da
      // migração: é rede para uma volta atrás do código, não fonte de verdade.
      const donoPrincipal = donos[0] ?? null;

      // A data de conclusão é carimbada pelo servidor: é ela que responde
      // "quando isso ficou pronto", e deixar a tela mandar abriria espaço para
      // divergir do momento em que a mudança de fato ocorreu.
      const etapas = await etapasDeTarefa(db);
      const statusPedido = String(t.status ?? etapas.entrada);

      // A etapa pode ser só de alguns papéis do projeto. Conta como mover tudo
      // o que põe a tarefa lá: trocar a etapa, criar já nela e trazer de outro
      // projeto - sem os dois últimos, a trava se contornaria pela porta do
      // lado. Ficam livres a etapa de entrada, na tarefa que chega ao projeto
      // (é onde toda tarefa nasce), e a mudança feita pela regra de uma
      // etiqueta, que é configuração da casa e não gesto de quem etiquetou. O
      // cliente no quadro dele tem a régua própria, e não é papel de equipe.
      const chegaAoProjeto = !linhaAntes || String(linhaAntes.projeto_id) !== principal;
      if (
        !usuario.cliente && principal !== PROJETO_GERAL
        && papelEfetivo(usuario.email, usuario.papel) === 'membro'
        && (chegaAoProjeto ? statusPedido !== etapas.entrada : String(linhaAntes?.status) !== statusPedido)
        && !regras.some(r => r.mover_para)
      ) {
        const [etapa, equipe] = await Promise.all([
          db.execute({
            sql: 'SELECT mover_papeis FROM tarefa_status_configs WHERE ativo = 1 AND nome = ?',
            args: [statusPedido],
          }),
          // A equipe inteira, e não só o papel de quem pede: a recusa diz a
          // quem pedir.
          db.execute({
            sql: `SELECT e.usuario_id, e.papel, u.nome, u.ativo
                  FROM projeto_equipe e JOIN usuarios u ON u.id = e.usuario_id
                  WHERE e.projeto_id = ? ORDER BY u.nome`,
            args: [principal],
          }),
        ]);
        const pessoas = equipe.rows.map(m => ({
          id: String(m.usuario_id), nome: String(m.nome), papel: String(m.papel), ativo: Number(m.ativo) === 1,
        }));
        const trava = travaDaEtapaPara(
          { nome: statusPedido, mover_papeis: listaDeTexto(etapa.rows[0]?.mover_papeis) },
          pessoas.find(m => m.id === usuario.id)?.papel,
          { id: principal, equipe: pessoas },
        );
        if (trava) return { status: 403, body: { error: trava.texto } };
      }
      // Só avisa quando a tarefa realmente trocou de coluna - salvar o título de
      // novo não é notícia para ninguém. Tarefa nova sempre é.
      let mudouDeEtapa = true;
      // Acabou de entrar numa etapa de conclusão, vinda de uma que não era: a
      // tela comemora com isto, e só com isto - salvar de novo uma tarefa que
      // já estava concluída não é conclusão nova.
      let concluiu = false;
      const fecha = etapas.conclusivas.has(statusPedido);
      // A data de conclusão continua sendo carimbada pelo servidor por padrão.
      // O corpo só a substitui quando alguém a corrige de propósito - mover o
      // card de quinta para quarta no relatório, por exemplo - e nunca para
      // frente: não se conclui coisa amanhã.
      const agora = new Date();
      const corrigida = t.concluida_em ? new Date(String(t.concluida_em)) : null;
      const dataValida = corrigida && !Number.isNaN(corrigida.getTime()) && corrigida <= agora
        ? corrigida.toISOString()
        : null;
      const concluida = fecha ? (dataValida ?? agora.toISOString()) : null;

      // A foto do que a gravação está pedindo, para o diário comparar.
      const depois = fotoDaTarefa({
        titulo, descricao: t.descricao, status: statusPedido, prioridade: t.prioridade ?? 'Média',
        complexidade, responsaveis: donos, prazo: t.prazo, entrega_id: entregaPrincipal, etiquetas,
      })!;

      // O que a tela precisa saber do que foi gravado: o id da nova e os campos
      // que quem decide é o servidor. Com eles a tela monta a linha sozinha, em
      // vez de recarregar a listagem inteira para ver a tarefa aparecer.
      let novaId: number | null = null;
      let gravada: { ordem?: number; criado_em?: string; concluida_em: string | null } = { concluida_em: null };

      if (t.id) {
        const antes = await db.execute({
          sql: `SELECT projeto_id, titulo, descricao, status, prioridade, complexidade,
                       responsavel_id, responsaveis, prazo,
                       entrega_id, etiquetas, concluida_em
                FROM projeto_tarefas WHERE id = ?`,
          args: [t.id],
        });
        if (!antes.rows[0]) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
        // Já estava concluída e continua: preserva o carimbo original.
        const carimbo = fecha
          ? (dataValida
            // Já estava concluída e ninguém corrigiu a data: preserva o
            // carimbo original.
            ?? (etapas.conclusivas.has(String(antes.rows[0].status))
              ? antes.rows[0].concluida_em
              : concluida))
          : null;
        mudouDeEtapa = String(antes.rows[0].status) !== statusPedido;

        // A tarefa pode ter trocado de projeto, e `projeto_id` ficava de fora do
        // UPDATE: a tela mostrava o projeto novo, o banco guardava o antigo, e a
        // primeira recarga devolvia o card para a coluna de onde ele tinha
        // saído. Trocar de projeto é edição como qualquer outra, e grava aqui.
        const mudouDeProjeto = String(antes.rows[0].projeto_id) !== String(t.projeto_id);
        // As entregas já vêm conferidas contra os projetos da tarefa (acima):
        // numa mudança de projeto, só sobrevivem as que são de um deles.
        // No projeto novo ela entra no fim, como uma tarefa que acabasse de
        // chegar: a ordem antiga é de outra lista e colidiria com quem já está lá.
        const ordemNova = mudouDeProjeto
          ? Number((await db.execute({
            sql: 'SELECT COALESCE(MAX(ordem), -1) + 1 AS proxima FROM projeto_tarefas WHERE projeto_id = ?',
            args: [t.projeto_id],
          })).rows[0]?.proxima ?? 0)
          : null;

        await db.execute({
          sql: `UPDATE projeto_tarefas
                SET projeto_id=?, projetos=?, entrega_id=?, entregas=?, titulo=?, descricao=?, status=?,
                    prioridade=?, complexidade=?, responsavel_id=?, responsaveis=?, prazo=?,
                    etiquetas=?, concluida_em=?${mudouDeProjeto ? ', ordem=?' : ''}
                WHERE id=?`,
          args: [t.projeto_id, projetos, entregaPrincipal, entregasJson, titulo, t.descricao ?? null, statusPedido,
            t.prioridade ?? 'Média', complexidade, donoPrincipal, responsaveis, t.prazo || null, etiquetas,
            carimbo as never, ...(mudouDeProjeto ? [ordemNova as never] : []), t.id],
        });
        gravada = { concluida_em: (carimbo as string | null) ?? null };
        const jaFechada = etapas.conclusivas.has(String(antes.rows[0].status));
        concluiu = fecha && !jaFechada;
        await registrarEventosDaTarefa(db, t.id, autorId, autorNome,
          fotoDaTarefa(antes.rows[0]), depois,
          { antes: jaFechada, depois: fecha });
        // Acabou de concluir: se a tarefa veio de um chamado do cliente, o
        // grupo do projeto fica sabendo.
        if (fecha && !jaFechada) await avisarChamadoConcluido(db, Number(t.id));
      } else {
        const ordem = await db.execute({
          sql: 'SELECT COALESCE(MAX(ordem), -1) + 1 AS proxima FROM projeto_tarefas WHERE projeto_id = ?',
          args: [t.projeto_id],
        });
        const criadaEm = new Date().toISOString();
        const inserida = await db.execute({
          sql: `INSERT INTO projeto_tarefas
                  (projeto_id, projetos, entrega_id, entregas, titulo, descricao, status, prioridade,
                   complexidade, responsavel_id, responsaveis, prazo, etiquetas, ordem, concluida_em,
                   criado_em, criado_por_id, criado_por_nome)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [t.projeto_id, projetos, entregaPrincipal, entregasJson, titulo, t.descricao ?? null,
            statusPedido, t.prioridade ?? 'Média', complexidade, donoPrincipal, responsaveis,
            t.prazo || null, etiquetas, Number(ordem.rows[0].proxima), concluida,
            criadaEm, autorId, autorNome],
        });
        // O id sai do próprio insert. Reler a última linha da tabela custava
        // outra ida ao banco para saber o que já estava ali.
        novaId = Number(inserida.lastInsertRowid);
        gravada = { ordem: Number(ordem.rows[0].proxima), criado_em: criadaEm, concluida_em: concluida };
        await registrarEventosDaTarefa(db, novaId, autorId, autorNome,
          null, depois, { antes: false, depois: fecha });
      }
      // Avisa quem a etapa de destino manda avisar: os papeis dela na equipe
      // daquele projeto. O aviso vai ao inbox e ao e-mail - a gaveta acende
      // para quem esta com o portal aberto, e o e-mail alcanca quem nao esta.
      if (mudouDeEtapa) {
        const etapa = await db.execute({
          sql: `SELECT id, notificar_papeis FROM tarefa_status_configs
                WHERE ativo = 1 AND nome = ?`,
          args: [statusPedido],
        });
        const etapaId = etapa.rows[0]?.id;
        if (etapaId != null) {
          const papeisAvisados = listaDeTexto(etapa.rows[0]?.notificar_papeis);
          // Quem esta na equipe do projeto com um dos papeis, menos quem moveu:
          // o proprio gesto ja e o aviso de quem o fez.
          const equipe = papeisAvisados.length === 0 ? { rows: [] as any[] } : await db.execute({
            sql: `SELECT u.id, u.nome, u.email
                  FROM projeto_equipe pe
                  JOIN usuarios u ON u.id = pe.usuario_id
                  WHERE pe.projeto_id = ?
                    AND pe.papel IN (${papeisAvisados.map(() => '?').join(',')})
                    AND u.ativo = 1`,
            args: [t.projeto_id, ...papeisAvisados],
          });
          const inscritos = equipe.rows
            .filter(x => String(x.id) !== String(autorId ?? ''))
            .map(x => ({ id: String(x.id), nome: String(x.nome), email: String(x.email) }))
            .filter(x => x.email);
          if (inscritos.length > 0) {
            const agoraAviso = new Date().toISOString();
            const alvoDaTarefa = novaId ?? Number(t.id);
            await db.batch(inscritos.map(dest => ({
              sql: `INSERT INTO tarefa_avisos (tarefa_id, usuario_id, etapa, autor_nome, criado_em)
                    VALUES (?,?,?,?,?)`,
              args: [alvoDaTarefa, dest.id, statusPedido, autorNome, agoraAviso],
            })));
          }
          if (inscritos.length > 0) {
            const [projeto, resp] = await Promise.all([
              db.execute({ sql: 'SELECT nome FROM projetos WHERE id = ?', args: [t.projeto_id] }),
              // Os nomes não vêm no corpo: a tela manda os ids.
              donos.length
                ? db.execute({
                  sql: `SELECT nome FROM usuarios WHERE id IN (${donos.map(() => '?').join(',')}) ORDER BY nome`,
                  args: donos,
                })
                : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
            ]);
            const nomeProjeto = String(projeto.rows[0]?.nome ?? '-');
            // O cliente que cuida da tarefa (`cliente:<email>`) não é usuário:
            // entra pelo e-mail, que é o nome com que ele aparece.
            const nomesDonos = [
              ...resp.rows.map(x => String(x.nome)),
              ...donos.filter(id => id.startsWith('cliente:')).map(id => id.slice('cliente:'.length)),
            ].join(', ');
            // O e-mail não sai agora: entra na fila de cada um e chega junto
            // com os outros avisos de etapa, quando o quadro parar de mexer.
            await enfileirarAvisos(db, inscritos.map(d => d.email), {
              tipo: 'etapa_tarefa',
              alvo: String(novaId ?? t.id),
              titulo,
              grupo: nomeProjeto,
              etapa: statusPedido,
              detalhe: nomesDonos || 'sem responsável',
              autor: autorNome,
              assunto: `Tarefa "${titulo}" chegou em "${statusPedido}"`,
              ficha: [
                ['Tarefa', titulo],
                ['Projeto', nomeProjeto],
                [donos.length > 1 ? 'Responsáveis' : 'Responsável', nomesDonos || 'sem responsável'],
                ['Etapa', statusPedido],
              ],
              previa: `${titulo} - ${statusPedido}`,
              rodape: `Você recebe este aviso pelo seu papel na equipe deste projeto,`
                + ` que a etapa "${statusPedido}" avisa.`,
            });
          }
        }
      }
      // A lista que a pessoa montou antes de a tarefa existir. Só na criação:
      // depois disso cada item grava sozinho.
      const passos: unknown[] = Array.isArray(t.subtarefas) ? t.subtarefas : [];
      if (novaId != null && passos.length > 0) {
        const agora = new Date().toISOString();
        await db.batch(passos
          .map((p: any) => String(p?.titulo ?? '').trim())
          .filter(Boolean)
          .map((titulo, i) => ({
            sql: `INSERT INTO tarefa_subtarefas (tarefa_id, titulo, feita, ordem, criado_em)
                  VALUES (?,?,0,?,?)`,
            args: [novaId, titulo, i, agora] as never[],
          })), 'write');
      }

      // O comentário que a regra pediu entra na conversa da tarefa, como
      // qualquer outro: é lá que se procura o porquê de uma mudança, e um campo
      // escondido no formulário não seria lido por ninguém depois.
      // `cobram` só tem nome quando esta gravação é a que pôs a etiqueta. Sem
     // essa condição, a tela que grava sozinha reenviaria o mesmo texto a cada
     // alteração seguinte e a conversa encheria de cópias.
      const alvoComentario = novaId ?? Number(t.id);
      if (Number.isFinite(alvoComentario)) {
        const agora = new Date().toISOString();
        const escritas: { sql: string; args: never[] }[] = [];
        if (comentarioRegra && cobram.length > 0) {
          escritas.push({
            sql: `INSERT INTO tarefa_comentarios (tarefa_id, pai_id, usuario_id, usuario_nome, texto, criado_em)
                  VALUES (?,?,?,?,?,?)`,
            args: [alvoComentario, null, autorId, autorNome,
              `${cobram.map(e => `[${e}]`).join(' ')} ${comentarioRegra}`.trim(), agora] as never[],
          });
        }
        // O motivo do bloqueio mora na etiqueta, por tarefa: é de lá que a
        // ficha o mostra ao lado dela e a visão executiva o lê. Não entra na
        // conversa. O que já foi publicado pela ficha não é tocado aqui; o que
        // veio junto (o conector) nasce agora, com o autor desta gravação.
        for (const e of travam.filter(x => !gravadoAntes.has(x))) {
          escritas.push({
            sql: `INSERT INTO tarefa_motivos_bloqueio (tarefa_id, etiqueta, texto, autor_id, autor_nome, criado_em)
                  VALUES (?,?,?,?,?,?) ON CONFLICT(tarefa_id, etiqueta) DO NOTHING`,
            args: [alvoComentario, e, motivoDe(e), autorId, autorNome, agora] as never[],
          });
        }
        for (const e of motivosTrocados) {
          escritas.push({
            sql: `UPDATE tarefa_motivos_bloqueio SET texto = ?, editado_em = ?
                  WHERE tarefa_id = ? AND etiqueta = ? AND autor_id IS ?`,
            args: [motivosPedidos[e], agora, alvoComentario, e, autorId] as never[],
          });
        }
        // A etiqueta que saiu leva o motivo e os anexos dele.
        if (tiradas.length) {
          for (const tabela of ['tarefa_motivos_bloqueio', 'tarefa_motivo_anexos']) {
            escritas.push({
              sql: `DELETE FROM ${tabela} WHERE tarefa_id = ? AND etiqueta IN (${tiradas.map(() => '?').join(',')})`,
              args: [alvoComentario, ...tiradas] as never[],
            });
          }
        }
        // Numa ida só: comentário, motivo e limpeza vão juntos ou não vão.
        if (escritas.length) await db.batch(escritas, 'write');
      }
      // O responsável volta junto porque a regra da etiqueta pode tê-lo trocado
      // sem que a tela soubesse: sem isto o card mostraria o dono antigo até a
      // reconciliação.
      return {
        status: 200,
        body: {
          ok: true, id: novaId ?? t.id, status: statusPedido,
          // A lista volta porque a regra da etiqueta pode tê-la trocado sem que
          // a tela soubesse.
          responsaveis: donos, responsavel_id: donoPrincipal,
          // E a dos projetos porque quem gravou sem mandá-la fica com a de
          // antes: é o servidor que diz em quais projetos a tarefa ficou.
          projetos: JSON.parse(projetos) as string[],
          ...gravada,
          ...(concluiu ? { concluiu: true } : {}),
        },
      };
    }


    // ── Chamado aberto por dentro, em nome do cliente ───────────────────────
    // Para o MCP e o bot do WhatsApp. Passa pela mesma rotina do painel do
    // cliente - a cópia que ele acompanha, a tarefa na Triagem com o gestor, as
    // etiquetas, o prazo de partida e o aviso -, só que assinado por quem
    // registrou. Todo projeto tem o painel; o que ainda não tiver o endereço
    // ganha aqui, como em `garantirPaineisDeChamados`.
    if (action === 'abrir_chamado_cliente') {
      if (!usuario) return { status: 403, body: { error: 'Chamado por dentro precisa de uma pessoa na sessão.' } };
      const projetoId = String(body?.projeto_id ?? '').trim();
      if (!projetoId) return { status: 400, body: { error: 'Falta dizer o projeto do chamado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const p = await db.execute({
        sql: 'SELECT nome, chamados_token FROM projetos WHERE id = ? AND ativo = 1', args: [projetoId],
      });
      const projeto = p.rows[0];
      if (!projeto) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      const dados = lerChamado((body ?? {}) as Record<string, unknown>);
      if (typeof dados === 'string') return { status: 400, body: { error: dados } };
      let painel = projeto.chamados_token != null ? String(projeto.chamados_token) : '';
      if (!painel) {
        painel = randomUUID().replace(/-/g, '');
        await db.execute({
          sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
                WHERE id = ? AND chamados_token IS NULL`,
          args: [painel, new Date().toISOString(), usuario.nome, projetoId],
        });
        const gravado = await db.execute({ sql: 'SELECT chamados_token FROM projetos WHERE id = ?', args: [projetoId] });
        painel = String(gravado.rows[0]?.chamados_token ?? painel);
      }
      const r = await registrarChamado(db, projetoId, String(projeto.nome), dados, { id: usuario.id, nome: usuario.nome });
      await registrarAuditoria(db, usuario, 'abrir_chamado_cliente', `${String(projeto.nome)} - chamado ${r.numero}`);
      return {
        status: 200,
        body: {
          ok: true, numero: r.numero, tarefa_id: r.tarefaId, status: r.status, previsao: r.previsao,
          responsavel: r.responsavel, anexos: r.anexos.length,
          painel: `${enderecoDoPortal()}/chamados/${painel}`,
        },
      };
    }

    // ── Tarefa que vira chamado ──────────────────────────────────────────────
    // A própria tarefa ganha a cópia do cliente no painel de chamados do projeto
    // dela, em vez de nascer outra: ela fica com a etapa, o prazo, os
    // responsáveis e o histórico, e ganha as etiquetas que todo chamado tem.
    // É o que o time fazia por script quando o cliente pedia por fora (no
    // WhatsApp, numa reunião) algo que já estava no quadro.
    if (action === 'tarefa_virar_chamado') {
      if (!usuario) return { status: 403, body: { error: 'Precisa de uma pessoa na sessão.' } };
      const tarefaId = Number(body?.tarefa_id);
      if (!Number.isFinite(tarefaId)) return { status: 400, body: { error: 'tarefa_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      const solicitante = String(body?.solicitante ?? '').trim().slice(0, 120);
      const email = String(body?.email ?? '').trim().toLowerCase().slice(0, 160) || null;
      const tipo = String(body?.tipo ?? '');
      const NOME_DO_TIPO: Record<string, string> = { bug: 'Bug', melhoria: 'Melhoria' };
      if (!solicitante) return { status: 400, body: { error: 'Diga quem do cliente pediu.' } };
      if (!NOME_DO_TIPO[tipo]) return { status: 400, body: { error: 'Escolha se é bug ou melhoria.' } };
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, body: { error: 'Confira o e-mail de quem pediu.' } };
      const t = (await db.execute({
        sql: 'SELECT id, projeto_id, titulo, descricao, prioridade, etiquetas, criado_em FROM projeto_tarefas WHERE id = ?',
        args: [tarefaId],
      })).rows[0];
      if (!t) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
      const projetoId = t.projeto_id != null ? String(t.projeto_id) : '';
      if (!projetoId) return { status: 400, body: { error: 'A tarefa precisa estar num projeto para virar chamado.' } };
      const ja = await db.execute({ sql: 'SELECT numero FROM chamados_cliente WHERE tarefa_id = ?', args: [tarefaId] });
      if (ja.rows[0]) return { status: 409, body: { error: `Esta tarefa já é o chamado nº ${ja.rows[0].numero}.` } };
      const p = await db.execute({ sql: 'SELECT nome, chamados_token FROM projetos WHERE id = ?', args: [projetoId] });
      if (!p.rows[0]) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      // O projeto que ainda não tem o painel ganha aqui, como na abertura por
      // dentro: o chamado precisa de onde o cliente o acompanhar.
      if (p.rows[0].chamados_token == null) {
        await db.execute({
          sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
                WHERE id = ? AND chamados_token IS NULL`,
          args: [randomUUID().replace(/-/g, ''), new Date().toISOString(), usuario.nome, projetoId],
        });
      }
      // O que o cliente lê: a descrição da tarefa, sem a nota de origem do time.
      const descricao = String(t.descricao ?? '').split('\n\nOrigem:')[0].trim() || String(t.titulo);
      const urgencia = ['Baixa', 'Média', 'Alta', 'Urgente'].includes(String(t.prioridade)) ? String(t.prioridade) : 'Média';
      const chamado = await db.execute({
        sql: `INSERT INTO chamados_cliente (projeto_id, numero, tarefa_id, titulo, descricao, solicitante, email,
                                            urgencia, tipo, links, criado_em)
              SELECT ?, COALESCE(MAX(numero), 0) + 1, ?, ?, ?, ?, ?, ?, ?, '[]', ?
              FROM chamados_cliente WHERE projeto_id = ?
              RETURNING numero`,
        args: [projetoId, tarefaId, String(t.titulo), descricao, solicitante, email, urgencia, tipo,
          new Date().toISOString(), projetoId],
      });
      const numero = Number(chamado.rows[0]?.numero);
      let antes: string[] = [];
      try { antes = JSON.parse(String(t.etiquetas ?? '[]')); } catch { antes = []; }
      const etiquetas = [...antes];
      for (const e of ['Cliente', 'Chamado', NOME_DO_TIPO[tipo]]) if (!etiquetas.includes(e)) etiquetas.push(e);
      const agora = new Date().toISOString();
      await db.batch([
        { sql: 'UPDATE projeto_tarefas SET etiquetas = ? WHERE id = ?', args: [JSON.stringify(etiquetas), tarefaId] },
        // O diário registra a troca de etiquetas, no formato da gravação pela tela.
        {
          sql: `INSERT INTO tarefa_eventos (tarefa_id, usuario_id, usuario_nome, acao, campo, de, para, criado_em)
                VALUES (?, ?, ?, 'alterou', 'etiquetas', ?, ?, ?)`,
          args: [tarefaId, usuario.id, usuario.nome, antes.join(', ') || null, etiquetas.join(', '), agora],
        },
      ], 'write');
      await registrarAuditoria(db, usuario, 'tarefa_virar_chamado', `${String(p.rows[0].nome)} - tarefa ${tarefaId} virou o chamado ${numero}`);
      return { status: 200, body: { ok: true, numero, etiquetas } };
    }

    // ── Resposta ao cliente, pelo chamado da tarefa ─────────────────────────
    // O que o time escreve aqui aparece no painel de chamados do cliente, dentro
    // do chamado. É a única coisa da conversa do time que sai para fora: o
    // comentário da tarefa continua interno. O chamado sai da tarefa, e a
    // tarefa passa pelo mesmo corte de equipe de comentar.
    if (action === 'responder_chamado_cliente') {
      const tarefaId = Number(body?.tarefa_id);
      if (!Number.isFinite(tarefaId)) return { status: 400, body: { error: 'tarefa_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      const texto = String(body?.texto ?? '').trim().slice(0, 6000);
      if (texto.length < 2) return { status: 400, body: { error: 'Escreva a resposta para o cliente.' } };
      const ch = await db.execute({
        sql: 'SELECT id FROM chamados_cliente WHERE tarefa_id = ? ORDER BY id DESC LIMIT 1',
        args: [tarefaId],
      });
      const chamadoId = ch.rows[0]?.id;
      if (chamadoId == null) return { status: 404, body: { error: 'Esta tarefa não veio de um chamado do cliente.' } };
      const agora = new Date().toISOString();
      const r = await db.execute({
        sql: `INSERT INTO chamado_cliente_respostas (chamado_id, seq, texto, autor_id, autor_nome, criado_em)
              SELECT ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ?
              FROM chamado_cliente_respostas WHERE chamado_id = ?
              RETURNING id, seq`,
        args: [chamadoId, texto, autorId, autorNome ?? 'Time Sheep', agora, chamadoId],
      });
      return { status: 200, body: { ok: true, id: Number(r.rows[0]?.id), seq: Number(r.rows[0]?.seq), criado_em: agora } };
    }

    // Editar uma resposta já enviada: só quem escreveu, como no comentário. O
    // texto novo substitui o antigo, e a resposta fica marcada como editada -
    // no painel do cliente também, para ele saber que o que leu mudou.
    if (action === 'editar_resposta_chamado_cliente') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id ausente.' } };
      const texto = String(body?.texto ?? '').trim().slice(0, 6000);
      if (texto.length < 2) return { status: 400, body: { error: 'Escreva a resposta para o cliente.' } };
      const alvo = await db.execute({
        sql: `SELECT rs.autor_id, ch.tarefa_id FROM chamado_cliente_respostas rs
              JOIN chamados_cliente ch ON ch.id = rs.chamado_id WHERE rs.id = ?`,
        args: [id],
      });
      const linha = alvo.rows[0];
      if (!linha) return { status: 404, body: { error: 'Resposta não encontrada.' } };
      if (linha.tarefa_id != null) {
        const barrado = await guardaDaEquipe(db, usuario, Number(linha.tarefa_id), 'tarefa');
        if (barrado) return barrado;
      }
      if (!autorId || String(linha.autor_id ?? '') !== autorId) {
        return { status: 403, body: { error: 'Só quem escreveu a resposta pode editá-la.' } };
      }
      const agora = new Date().toISOString();
      await db.execute({
        sql: 'UPDATE chamado_cliente_respostas SET texto = ?, editado_em = ? WHERE id = ?',
        args: [texto, agora, id],
      });
      return { status: 200, body: { ok: true, editado_em: agora } };
    }

    // Apagar uma resposta já enviada: só quem escreveu, como no comentário.
    // Some do painel do cliente na próxima leitura dele.
    if (action === 'apagar_resposta_chamado_cliente') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id ausente.' } };
      const alvo = await db.execute({
        sql: `SELECT rs.autor_id, ch.tarefa_id FROM chamado_cliente_respostas rs
              JOIN chamados_cliente ch ON ch.id = rs.chamado_id WHERE rs.id = ?`,
        args: [id],
      });
      const linha = alvo.rows[0];
      if (!linha) return { status: 404, body: { error: 'Resposta não encontrada.' } };
      if (linha.tarefa_id != null) {
        const barrado = await guardaDaEquipe(db, usuario, Number(linha.tarefa_id), 'tarefa');
        if (barrado) return barrado;
      }
      if (!autorId || String(linha.autor_id ?? '') !== autorId) {
        return { status: 403, body: { error: 'Só quem escreveu a resposta pode apagá-la.' } };
      }
      await db.execute({ sql: 'DELETE FROM chamado_cliente_respostas WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'excluir_tarefa') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'tarefa'); if (barrado) return barrado; }
      // O cliente apaga só a tarefa que ele mesmo criou: o card que se abre e
      // se abandona, ou o pedido que ele desistiu. O trabalho do time não.
      if (usuario.cliente) {
        const dono = await db.execute({ sql: 'SELECT criado_por_id FROM projeto_tarefas WHERE id = ?', args: [body.id] });
        if (String(dono.rows[0]?.criado_por_id ?? '') !== usuario.id) {
          return { status: 403, body: { error: 'Só dá para excluir a tarefa que você mesmo criou.' } };
        }
      }
      await db.execute({ sql: 'DELETE FROM projeto_tarefas WHERE id = ?', args: [body.id] });
      // O que pendia da tarefa vai junto: diário, conversa, marcações e anexos.
      // Sem isto o banco acumula conversa órfã, que ninguém mais alcança.
      await db.execute({ sql: 'DELETE FROM tarefa_eventos WHERE tarefa_id = ?', args: [body.id] });
      await db.execute({ sql: 'DELETE FROM tarefa_subtarefas WHERE tarefa_id = ?', args: [body.id] });
      await db.execute({ sql: 'DELETE FROM tarefa_relacoes WHERE menor_id = ? OR maior_id = ?', args: [body.id, body.id] });
      const conversas = await db.execute({
        sql: 'SELECT id FROM tarefa_comentarios WHERE tarefa_id = ?', args: [body.id],
      });
      for (const c of conversas.rows) {
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_mencoes WHERE comentario_id = ?', args: [c.id as never] });
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_joinhas WHERE comentario_id = ?', args: [c.id as never] });
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_anexos WHERE comentario_id = ?', args: [c.id as never] });
      }
      await db.execute({ sql: 'DELETE FROM tarefa_comentarios WHERE tarefa_id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    // Liga ou desliga duas tarefas. Precisa enxergar as duas: relacionar é
    // mostrar uma na ficha da outra.
    if (action === 'relacionar_tarefas') {
      const a = Number(body?.tarefa_id);
      const b = Number(body?.outra_id);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) {
        return { status: 400, body: { error: 'Diga as duas tarefas.' } };
      }
      if (a === b) return { status: 400, body: { error: 'Uma tarefa não se relaciona com ela mesma.' } };
      if (usuario?.cliente) return FORA_DO_QUADRO;
      for (const id of [a, b]) {
        const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa');
        if (barrado) return barrado;
      }
      const par = [Math.min(a, b), Math.max(a, b)];
      if (body?.ligar === false) {
        await db.execute({ sql: 'DELETE FROM tarefa_relacoes WHERE menor_id = ? AND maior_id = ?', args: par });
        return { status: 200, body: { ok: true, ligado: false } };
      }
      const existem = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM projeto_tarefas WHERE id IN (?, ?)', args: par });
      if (Number(existem.rows[0]?.n) !== 2) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
      await db.execute({
        sql: 'INSERT OR IGNORE INTO tarefa_relacoes (menor_id, maior_id, criado_em, criado_por_id) VALUES (?,?,?,?)',
        args: [...par, new Date().toISOString(), autorId],
      });
      return { status: 200, body: { ok: true, ligado: true } };
    }

    // ── Diário e conversa da tarefa ─────────────────────────────────────────

    // ── Subtarefas ──────────────────────────────────────────────────────────
    if (action === 'add_tarefa_subtarefa') {
      const tarefaId = Number(body?.tarefa_id);
      const titulo = String(body?.titulo ?? '').trim();
      if (!Number.isFinite(tarefaId)) return { status: 400, body: { error: 'tarefa_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      { const barrado = await guardaDeEdicaoDoCliente(db, usuario, tarefaId); if (barrado) return barrado; }
      if (!titulo) return { status: 400, body: { error: 'Escreva o que precisa ser feito.' } };
      // Subitem: o pai tem de ser passo desta mesma tarefa. Se o pai já for
      // subitem, o novo entra ao lado dele, no mesmo item de cima - é o que
      // segura a lista em um nível só.
      let paiId: number | null = null;
      if (body?.pai_id != null && body.pai_id !== '') {
        const pai = (await db.execute({
          sql: 'SELECT id, pai_id, tarefa_id FROM tarefa_subtarefas WHERE id = ?',
          args: [Number(body.pai_id)],
        })).rows[0];
        if (!pai || Number(pai.tarefa_id) !== tarefaId) {
          return { status: 400, body: { error: 'O passo de cima não é desta tarefa.' } };
        }
        paiId = pai.pai_id != null ? Number(pai.pai_id) : Number(pai.id);
      }
      // A posição sai no próprio INSERT, e não numa consulta antes dele: quem
      // escreve uma lista escreve vários passos seguidos, e cada ida a mais ao
      // banco aparecia como espera entre um passo e o seguinte.
      const r = await db.execute({
        sql: `INSERT INTO tarefa_subtarefas (tarefa_id, pai_id, titulo, feita, ordem, criado_em)
              VALUES (?,?,?,0,
                (SELECT COALESCE(MAX(ordem), -1) + 1 FROM tarefa_subtarefas WHERE tarefa_id = ?),
                ?)
              RETURNING id, ordem`,
        args: [tarefaId, paiId, titulo, tarefaId, new Date().toISOString()],
      });
      const linha = r.rows[0];
      return {
        status: 200,
        body: {
          subtarefa: {
            id: Number(linha?.id ?? r.lastInsertRowid),
            pai_id: paiId, titulo, feita: 0, ordem: Number(linha?.ordem ?? 0),
          },
        },
      };
    }

    if (action === 'atualizar_tarefa_subtarefa') {
      const id = Number(body?.id);
      const alvo = await db.execute({
        sql: 'SELECT tarefa_id FROM tarefa_subtarefas WHERE id = ?', args: [id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Item não encontrado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, alvo.rows[0].tarefa_id, 'tarefa'); if (barrado) return barrado; }
      { const barrado = await guardaDeEdicaoDoCliente(db, usuario, alvo.rows[0].tarefa_id); if (barrado) return barrado; }
      // Marcar e renomear vêm pelo mesmo caminho: é a mesma linha, e separar em
      // duas ações faria a tela decidir qual chamar a cada tecla.
      const titulo = body?.titulo !== undefined ? String(body.titulo).trim() : null;
      if (titulo !== null && !titulo) return { status: 400, body: { error: 'O item precisa de um texto.' } };
      await db.execute({
        sql: `UPDATE tarefa_subtarefas
              SET titulo = COALESCE(?, titulo), feita = COALESCE(?, feita)
              WHERE id = ?`,
        args: [titulo, body?.feita === undefined ? null : (body.feita ? 1 : 0), id],
      });
      return { status: 200, body: { ok: true } };
    }

    /**
     * A ordem dos passos, depois de alguém arrastar um deles.
     *
     * Vem a lista inteira de ids, na ordem nova, e não "o passo X foi para a
     * posição 3": com a lista, a gravação é uma foto do que está na tela, e dois
     * arrastos seguidos não podem se atropelar. Id que não é daquela tarefa é
     * simplesmente ignorado - a ordem é dos passos dela.
     */
    if (action === 'reordenar_tarefa_subtarefas') {
      const tarefaId = Number(body?.tarefa_id);
      if (!Number.isFinite(tarefaId)) return { status: 400, body: { error: 'tarefa_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      { const barrado = await guardaDeEdicaoDoCliente(db, usuario, tarefaId); if (barrado) return barrado; }
      const pedidos = (Array.isArray(body?.ids) ? body.ids : []).map(Number).filter(Number.isFinite);
      if (!pedidos.length) return { status: 400, body: { error: 'Nenhum passo para ordenar.' } };
      const daTarefa = new Set((await db.execute({
        sql: 'SELECT id FROM tarefa_subtarefas WHERE tarefa_id = ?', args: [tarefaId],
      })).rows.map(r => Number(r.id)));
      const ordenados = [...new Set(pedidos as number[])].filter(id => daTarefa.has(id));
      if (!ordenados.length) return { status: 400, body: { error: 'Nenhum passo desta tarefa.' } };
      await db.batch(ordenados.map((id, i) => ({
        sql: 'UPDATE tarefa_subtarefas SET ordem = ? WHERE id = ? AND tarefa_id = ?',
        args: [i, id, tarefaId] as never[],
      })));
      return { status: 200, body: { ok: true } };
    }

    if (action === 'excluir_tarefa_subtarefa') {
      const id = Number(body?.id);
      const alvo = await db.execute({
        sql: 'SELECT tarefa_id FROM tarefa_subtarefas WHERE id = ?', args: [id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Item não encontrado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, alvo.rows[0].tarefa_id, 'tarefa'); if (barrado) return barrado; }
      { const barrado = await guardaDeEdicaoDoCliente(db, usuario, alvo.rows[0].tarefa_id); if (barrado) return barrado; }
      // Os subitens vão junto: sem o passo de cima, eles ficam sem assunto.
      await db.execute({ sql: 'DELETE FROM tarefa_subtarefas WHERE id = ? OR pai_id = ?', args: [id, id] });
      return { status: 200, body: { ok: true } };
    }

    /** Um anexo de comentário, sozinho. Devolve o id com que o comentário vai
     *  buscá-lo. */
    // ── O motivo de uma etiqueta de bloqueio ────────────────────────────────
    // Um comentário só por etiqueta, sem respostas: quem escreve publica pelo
    // botão (a ficha confirma antes que o cliente vai ver), e só o autor
    // edita e exclui. Os anexos sobem antes pela mesma área de espera dos
    // comentários, e chegam aqui pelos ids.
    if (action === 'publicar_motivo_bloqueio' || action === 'editar_motivo_bloqueio'
      || action === 'excluir_motivo_bloqueio') {
      const tarefaId = Number(body?.tarefa_id);
      const etiqueta = String(body?.etiqueta ?? '').trim();
      if (!Number.isFinite(tarefaId) || tarefaId <= 0 || !etiqueta) {
        return { status: 400, body: { error: 'Tarefa ou etiqueta ausente.' } };
      }
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      const [trava, atual] = await Promise.all([
        db.execute({
          sql: 'SELECT 1 FROM tarefa_etiquetas WHERE ativo = 1 AND bloqueia = 1 AND nome = ?', args: [etiqueta],
        }),
        db.execute({
          sql: 'SELECT autor_id, autor_nome FROM tarefa_motivos_bloqueio WHERE tarefa_id = ? AND etiqueta = ?',
          args: [tarefaId, etiqueta],
        }),
      ]);
      const existente = atual.rows[0];
      const agora = new Date().toISOString();

      if (action === 'excluir_motivo_bloqueio') {
        if (!existente) return { status: 404, body: { error: 'Este motivo já não existe.' } };
        if (String(existente.autor_id ?? '') !== String(autorId ?? '')) {
          return { status: 403, body: { error: 'Só quem escreveu o motivo pode excluí-lo.' } };
        }
        await db.batch(['tarefa_motivos_bloqueio', 'tarefa_motivo_anexos'].map(tabela => ({
          sql: `DELETE FROM ${tabela} WHERE tarefa_id = ? AND etiqueta = ?`, args: [tarefaId, etiqueta],
        })), 'write');
        return { status: 200, body: { ok: true } };
      }

      if (!trava.rows[0]) return { status: 400, body: { error: `"${etiqueta}" não é uma etiqueta de bloqueio.` } };
      const texto = String(body?.texto ?? '').trim();
      if (!texto) return { status: 400, body: { error: 'Escreva o motivo do bloqueio.' } };
      // O cliente no quadro dele publica motivo só na tarefa que ele criou: na
      // do time ele não põe etiqueta.
      if (action === 'publicar_motivo_bloqueio') {
        const barrado = await guardaDeEdicaoDoCliente(db, usuario, tarefaId);
        if (barrado) return barrado;
      }
      if (action === 'publicar_motivo_bloqueio' && existente) {
        return { status: 409, body: { error: `Esta etiqueta já tem um motivo, escrito por ${String(existente.autor_nome ?? 'outra pessoa')}.` } };
      }
      if (action === 'editar_motivo_bloqueio') {
        if (!existente) return { status: 404, body: { error: 'Este motivo já não existe.' } };
        if (String(existente.autor_id ?? '') !== String(autorId ?? '')) {
          return { status: 403, body: { error: 'Só quem escreveu o motivo pode editá-lo.' } };
        }
      }
      // Os anexos que já subiram pela área de espera, todos ou nenhum.
      const ids: string[] = Array.isArray(body?.anexos_ids)
        ? [...new Set((body.anexos_ids as unknown[]).map(v => String(v)))].slice(0, 30) : [];
      const pendentes = ids.length ? (await db.execute({
        sql: `SELECT id, nome, tipo, tamanho, base64 FROM comentario_anexos_pendentes
              WHERE id IN (${ids.map(() => '?').join(',')}) AND usuario_id IS ?`,
        args: [...ids, autorId ?? null],
      })).rows : [];
      if (pendentes.length !== ids.length) {
        return { status: 400, body: { error: 'Um dos anexos não chegou. Anexe de novo e envie.' } };
      }
      const remover = Array.isArray(body?.remover_anexos)
        ? (body.remover_anexos as unknown[]).map(Number).filter(Number.isFinite) : [];
      await db.batch([
        action === 'publicar_motivo_bloqueio'
          ? {
            sql: `INSERT INTO tarefa_motivos_bloqueio (tarefa_id, etiqueta, texto, autor_id, autor_nome, criado_em)
                  VALUES (?,?,?,?,?,?)`,
            args: [tarefaId, etiqueta, texto, autorId ?? null, autorNome, agora] as never[],
          }
          : {
            sql: 'UPDATE tarefa_motivos_bloqueio SET texto = ?, editado_em = ? WHERE tarefa_id = ? AND etiqueta = ?',
            args: [texto, agora, tarefaId, etiqueta] as never[],
          },
        ...pendentes.map(a => ({
          sql: `INSERT INTO tarefa_motivo_anexos (tarefa_id, etiqueta, nome, tipo, tamanho, base64, criado_em)
                VALUES (?,?,?,?,?,?,?)`,
          args: [tarefaId, etiqueta, a.nome, a.tipo, a.tamanho, a.base64, agora] as never[],
        })),
        ...(ids.length ? [{
          sql: `DELETE FROM comentario_anexos_pendentes WHERE id IN (${ids.map(() => '?').join(',')})`,
          args: ids as never[],
        }] : []),
        ...(remover.length ? [{
          sql: `DELETE FROM tarefa_motivo_anexos WHERE tarefa_id = ? AND etiqueta = ?
                AND id IN (${remover.map(() => '?').join(',')})`,
          args: [tarefaId, etiqueta, ...remover] as never[],
        }] : []),
      ], 'write');
      // O motivo como ficou, com os ids dos anexos que só o servidor sabe.
      const motivos = await motivosDaTarefa(db, tarefaId);
      return { status: 200, body: { ok: true, motivo: motivos[etiqueta] ?? null } };
    }

    if (action === 'subir_anexo_comentario') {
      const nome = String(body?.nome ?? '').trim().slice(0, 200);
      const base64 = String(body?.base64 ?? '');
      if (!nome || !base64) return { status: 400, body: { error: 'O anexo chegou vazio.' } };
      // O tamanho do arquivo, contado no base64: cada 4 letras são 3 bytes, menos
      // o `=` de enchimento do fim.
      const tamanho = Math.floor(base64.length * 3 / 4) - (/==$/.test(base64) ? 2 : /=$/.test(base64) ? 1 : 0);
      if (tamanho > LIMITE_ANEXO_DE_COMENTARIO) {
        return { status: 413, body: { error: `"${nome}" passa de 3 MB.` } };
      }
      const id = randomUUID();
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO comentario_anexos_pendentes (id, usuario_id, nome, tipo, tamanho, base64, criado_em)
              VALUES (?,?,?,?,?,?,?)`,
        args: [id, autorId ?? null, nome, String(body?.tipo ?? 'application/octet-stream').slice(0, 150),
          tamanho, base64, agora],
      });
      // O que ficou para trás de outras vezes sai aqui: é quando se sobe que
      // o lixo se forma.
      await db.execute({
        sql: 'DELETE FROM comentario_anexos_pendentes WHERE criado_em < ?',
        args: [new Date(Date.now() - 86_400_000).toISOString()],
      }).catch(() => null);
      return { status: 200, body: { ok: true, id } };
    }

    if (action === 'add_tarefa_comentario') {
      const tarefaId = Number(body?.tarefa_id);
      if (!Number.isFinite(tarefaId)) return { status: 400, body: { error: 'tarefa_id ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      const texto = String(body?.texto ?? '').trim();
      const anexos: any[] = Array.isArray(body?.anexos) ? body.anexos : [];
      // Os anexos que já subiram, um a um, pela área de espera. Conferidos antes
      // de o comentário existir: faltando um, nada é gravado, e quem escreveu
      // continua com o texto e os arquivos na caixa.
      const idsDosAnexos: string[] = Array.isArray(body?.anexos_ids)
        ? [...new Set((body.anexos_ids as unknown[]).map(v => String(v)))].slice(0, 30) : [];
      if (idsDosAnexos.length) {
        const achados = await db.execute({
          sql: `SELECT id FROM comentario_anexos_pendentes
                WHERE id IN (${idsDosAnexos.map(() => '?').join(',')}) AND usuario_id IS ?`,
          args: [...idsDosAnexos, autorId ?? null],
        });
        if (achados.rows.length !== idsDosAnexos.length) {
          return { status: 400, body: { error: 'Um dos anexos não chegou. Anexe de novo e comente.' } };
        }
      }
      // Comentário só com anexo é legítimo; vazio de tudo, não.
      if (!texto && anexos.length === 0 && idsDosAnexos.length === 0) {
        return { status: 400, body: { error: 'Escreva alguma coisa ou anexe um arquivo.' } };
      }

      // Resposta só desce um nível: se o pai já for resposta, a nova entra na
      // mesma conversa, e não pendurada nele. É o que impede a escada.
      let pai: number | null = null;
      if (body?.pai_id != null && body.pai_id !== '') {
        const alvo = await db.execute({
          sql: 'SELECT id, pai_id, tarefa_id FROM tarefa_comentarios WHERE id = ?',
          args: [Number(body.pai_id)],
        });
        const linha = alvo.rows[0];
        if (!linha || Number(linha.tarefa_id) !== tarefaId) {
          return { status: 400, body: { error: 'A conversa não pertence a esta tarefa.' } };
        }
        pai = linha.pai_id != null ? Number(linha.pai_id) : Number(linha.id);
      }

      const agora = new Date().toISOString();
      const criado = await db.execute({
        sql: `INSERT INTO tarefa_comentarios (tarefa_id, pai_id, usuario_id, usuario_nome, texto, criado_em)
              VALUES (?,?,?,?,?,?)`,
        args: [tarefaId, pai, autorId, autorNome, texto, agora],
      });
      // O id sai do próprio insert: reler a última linha da tabela era outra
      // ida ao banco no meio do envio de um comentário.
      const comentarioId = Number(criado.lastInsertRowid);

      // As marcações são conferidas contra os usuários que existem: o texto vem
      // da tela, e id inventado viraria menção a ninguém.
      const cruas: unknown[] = Array.isArray(body?.mencoes) ? body.mencoes : [];
      const pedidas: string[] = [...new Set(cruas.map(v => String(v)))];
      if (pedidas.length > 0) {
        const validos = await db.execute({
          sql: `SELECT id, nome, email, papel FROM usuarios
                WHERE ativo = 1 AND id IN (${pedidas.map(() => '?').join(',')})`,
          args: pedidas,
        });
        // Numa leva só: uma ida ao banco por pessoa marcada fazia um comentário
        // com quatro menções custar quatro voltas.
        if (validos.rows.length > 0) {
          await db.batch(validos.rows.map(r => ({
            sql: 'INSERT OR IGNORE INTO tarefa_comentario_mencoes (comentario_id, usuario_id) VALUES (?,?)',
            args: [comentarioId, String(r.id)],
          })), 'write');
        }
        await avisarMencionados(db, validos.rows, {
          tarefaId, texto, autorId, autorNome,
        });
      }

      // Confere todos antes de gravar qualquer um: recusar o terceiro no meio
      // do laço deixaria os dois primeiros gravados num comentário que a tela
      // considera recusado.
      const paraGravar: { sql: string; args: never[] }[] = [];
      for (const a of anexos) {
        const tamanho = Number(a?.tamanho ?? 0);
        if (!a?.nome || !a?.base64) continue;
        if (tamanho > LIMITE_ANEXO) {
          return { status: 400, body: { error: `"${String(a.nome)}" passa do limite de anexo.` } };
        }
        paraGravar.push({
          sql: `INSERT INTO tarefa_comentario_anexos (comentario_id, nome, tipo, tamanho, base64, criado_em)
                VALUES (?,?,?,?,?,?)`,
          args: [comentarioId, String(a.nome), String(a.tipo ?? 'application/octet-stream'),
            tamanho, String(a.base64), agora] as never[],
        });
      }
      // Os da área de espera passam para o comentário, na ordem em que foram
      // anexados, e saem de lá no mesmo lote.
      for (const id of idsDosAnexos) {
        paraGravar.push({
          sql: `INSERT INTO tarefa_comentario_anexos (comentario_id, nome, tipo, tamanho, base64, criado_em)
                SELECT ?, nome, tipo, tamanho, base64, ? FROM comentario_anexos_pendentes WHERE id = ?`,
          args: [comentarioId, agora, id] as never[],
        });
      }
      if (idsDosAnexos.length) {
        paraGravar.push({
          sql: `DELETE FROM comentario_anexos_pendentes WHERE id IN (${idsDosAnexos.map(() => '?').join(',')})`,
          args: idsDosAnexos as never[],
        });
      }
      // Numa leva só, como as menções.
      if (paraGravar.length > 0) await db.batch(paraGravar, 'write');
      return { status: 200, body: { ok: true, id: comentarioId, criado_em: agora } };
    }

    if (action === 'excluir_tarefa_comentario') {
      const id = Number(body?.id);
      const alvo = await db.execute({
        sql: 'SELECT id, tarefa_id, usuario_id FROM tarefa_comentarios WHERE id = ?', args: [id],
      });
      const linha = alvo.rows[0];
      if (!linha) return { status: 404, body: { error: 'Comentário não encontrado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, linha.tarefa_id, 'tarefa'); if (barrado) return barrado; }
      // Comentário é fala de alguém: só o autor apaga a própria, e isso vale
      // para todo papel - admin e master também não apagam a fala de outro.
      const dono = String(linha.usuario_id ?? '') === usuario.id;
      if (!dono) {
        return { status: 403, body: { error: 'Só quem escreveu pode apagar este comentário.' } };
      }
      // As respostas vão junto: sem o começo, elas ficam sem assunto.
      const filhas = await db.execute({
        sql: 'SELECT id FROM tarefa_comentarios WHERE pai_id = ?', args: [id],
      });
      for (const c of [...filhas.rows.map(r => Number(r.id)), id]) {
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_mencoes WHERE comentario_id = ?', args: [c] });
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_joinhas WHERE comentario_id = ?', args: [c] });
        await db.execute({ sql: 'DELETE FROM tarefa_comentario_anexos WHERE comentario_id = ?', args: [c] });
        await db.execute({ sql: 'DELETE FROM tarefa_comentarios WHERE id = ?', args: [c] });
      }
      return { status: 200, body: { ok: true } };
    }

    // Troca o texto de um comentario, e tambem os anexos: tira os que a pessoa
    // removeu (`remover_anexos`) e junta os que subiram pela area de espera
    // (`anexos_ids`), como no envio. Mesma regra de apagar: so o autor, em
    // qualquer papel.
    if (action === 'editar_tarefa_comentario') {
      const id = Number(body?.id);
      const alvo = await db.execute({
        sql: `SELECT c.id, c.tarefa_id, c.usuario_id,
                     (SELECT COUNT(*) FROM tarefa_comentario_anexos a WHERE a.comentario_id = c.id) AS anexos
              FROM tarefa_comentarios c WHERE c.id = ?`,
        args: [id],
      });
      const linha = alvo.rows[0];
      if (!linha) return { status: 404, body: { error: 'Comentário não encontrado.' } };
      const tarefaId = Number(linha.tarefa_id);
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      const dono = !!usuario?.id && String(linha.usuario_id ?? '') === String(usuario.id);
      if (!dono) {
        return { status: 403, body: { error: 'Só quem escreveu pode editar este comentário.' } };
      }
      const texto = String(body?.texto ?? '').trim();

      // Os anexos a tirar: so os deste comentario. Id de outro e ignorado, e nao
      // vira recusa - a conta abaixo usa so os que de fato saem daqui.
      const pedidosRemover: number[] = Array.isArray(body?.remover_anexos)
        ? [...new Set((body.remover_anexos as unknown[]).map(Number).filter(Number.isFinite))] : [];
      const removidos = pedidosRemover.length
        ? (await db.execute({
          sql: `SELECT id FROM tarefa_comentario_anexos
                WHERE comentario_id = ? AND id IN (${pedidosRemover.map(() => '?').join(',')})`,
          args: [id, ...pedidosRemover],
        })).rows.map(r => Number(r.id))
        : [];
      // Os novos, que ja subiram pela area de espera, conferidos antes de
      // qualquer gravacao: faltando um, nada muda, e a caixa continua aberta.
      const idsNovos: string[] = Array.isArray(body?.anexos_ids)
        ? [...new Set((body.anexos_ids as unknown[]).map(v => String(v)))].slice(0, 30) : [];
      if (idsNovos.length) {
        const achados = await db.execute({
          sql: `SELECT id FROM comentario_anexos_pendentes
                WHERE id IN (${idsNovos.map(() => '?').join(',')}) AND usuario_id IS ?`,
          args: [...idsNovos, autorId ?? null],
        });
        if (achados.rows.length !== idsNovos.length) {
          return { status: 400, body: { error: 'Um dos anexos não chegou. Anexe de novo e salve.' } };
        }
      }
      // Comentario so de anexo pode ficar sem texto; sem os dois, nao sobra nada.
      const anexosNoFim = Number(linha.anexos) - removidos.length + idsNovos.length;
      if (!texto && anexosNoFim <= 0) {
        return { status: 400, body: { error: 'Escreva alguma coisa. Para tirar o comentário, apague.' } };
      }

      // As marcacoes acompanham o texto novo: quem saiu do texto sai da lista,
      // e so quem entrou agora e avisado - quem ja estava marcado ja recebeu.
      const cruas: unknown[] = Array.isArray(body?.mencoes) ? body.mencoes : [];
      const pedidas: string[] = [...new Set(cruas.map(v => String(v)))];
      const [validos, antes] = await Promise.all([
        pedidas.length
          ? db.execute({
            sql: `SELECT id, nome, email, papel FROM usuarios
                  WHERE ativo = 1 AND id IN (${pedidas.map(() => '?').join(',')})`,
            args: pedidas,
          })
          : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
        db.execute({
          sql: 'SELECT usuario_id FROM tarefa_comentario_mencoes WHERE comentario_id = ?', args: [id],
        }),
      ]);
      const jaMarcados = new Set(antes.rows.map(r => String(r.usuario_id)));
      const ficam = validos.rows.map(r => String(r.id));

      const agora = new Date().toISOString();
      await db.batch([
        {
          sql: 'UPDATE tarefa_comentarios SET texto = ?, editado_em = ? WHERE id = ?',
          args: [texto, agora, id],
        },
        {
          sql: ficam.length
            ? `DELETE FROM tarefa_comentario_mencoes
               WHERE comentario_id = ? AND usuario_id NOT IN (${ficam.map(() => '?').join(',')})`
            : 'DELETE FROM tarefa_comentario_mencoes WHERE comentario_id = ?',
          args: [id, ...ficam],
        },
        ...ficam.map(u => ({
          sql: 'INSERT OR IGNORE INTO tarefa_comentario_mencoes (comentario_id, usuario_id) VALUES (?,?)',
          args: [id, u],
        })),
        ...(removidos.length ? [{
          sql: `DELETE FROM tarefa_comentario_anexos
                WHERE comentario_id = ? AND id IN (${removidos.map(() => '?').join(',')})`,
          args: [id, ...removidos],
        }] : []),
        // Os da area de espera passam para o comentario e saem de la no mesmo
        // lote, como no envio.
        ...idsNovos.map(p => ({
          sql: `INSERT INTO tarefa_comentario_anexos (comentario_id, nome, tipo, tamanho, base64, criado_em)
                SELECT ?, nome, tipo, tamanho, base64, ? FROM comentario_anexos_pendentes WHERE id = ?`,
          args: [id, agora, p],
        })),
        ...(idsNovos.length ? [{
          sql: `DELETE FROM comentario_anexos_pendentes WHERE id IN (${idsNovos.map(() => '?').join(',')})`,
          args: idsNovos,
        }] : []),
      ], 'write');

      const novos = validos.rows.filter(r => !jaMarcados.has(String(r.id)));
      if (novos.length) await avisarMencionados(db, novos, { tarefaId, texto, autorId, autorNome });
      // A lista final volta quando os anexos mudaram: o anexo novo so abre com
      // o id que nasceu aqui, e a tela monta a lista com ele, sem reler a
      // conversa inteira.
      const anexos = removidos.length || idsNovos.length
        ? (await db.execute({
          sql: `SELECT id, nome, tipo, tamanho FROM tarefa_comentario_anexos
                WHERE comentario_id = ? ORDER BY id`,
          args: [id],
        })).rows.map(r => ({ id: Number(r.id), nome: String(r.nome), tipo: String(r.tipo), tamanho: Number(r.tamanho) }))
        : undefined;
      return { status: 200, body: { ok: true, editado_em: agora, ...(anexos ? { anexos } : {}) } };
    }

    // Da ou tira o joinha de quem clicou. `ligar` diz o que a tela pintou, e
    // nao "inverta": dois cliques rapidos mandariam dois "inverta" e o
    // resultado dependeria da ordem de chegada.
    if (action === 'joinha_tarefa_comentario') {
      const id = Number(body?.id);
      const alvo = await db.execute({
        sql: 'SELECT tarefa_id FROM tarefa_comentarios WHERE id = ?', args: [id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Comentário não encontrado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, alvo.rows[0].tarefa_id, 'tarefa'); if (barrado) return barrado; }
      if (body?.ligar === false) {
        await db.execute({
          sql: 'DELETE FROM tarefa_comentario_joinhas WHERE comentario_id = ? AND usuario_id = ?',
          args: [id, usuario.id],
        });
      } else {
        await db.execute({
          sql: `INSERT OR IGNORE INTO tarefa_comentario_joinhas (comentario_id, usuario_id, criado_em)
                VALUES (?,?,?)`,
          args: [id, usuario.id, new Date().toISOString()],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    if (action === 'salvar_entrega') {
      const e = body;
      const barrado = await guardaDaEquipe(db, usuario, e.projeto_id);
      if (barrado) return barrado;
      const titulo = String(e.titulo ?? '').trim();
      if (!e.projeto_id) return { status: 400, body: { error: 'projeto_id ausente.' } };
      if (!titulo) return { status: 400, body: { error: 'A entrega precisa de um título.' } };

      const responsaveis = JSON.stringify(Array.isArray(e.responsaveis) ? e.responsaveis : []);
      // As referências saíram da tela quando a entrega ganhou anexos de verdade.
      // A coluna fica, e só é reescrita quando o corpo a traz: uma tela que não
      // conhece mais o campo não pode apagar o que foi guardado antes dela.
      const mudaLinks = e.links !== undefined;
      const links = JSON.stringify(Array.isArray(e.links) ? e.links : []);
      // Pela mesma razão, os pontos focais só mudam quando vêm no pedido: uma aba
      // aberta antes de o campo existir não pode apagá-los ao trocar o prazo.
      const mudaFocais = e.pontos_focais !== undefined;
      const focais = JSON.stringify(limparPontosFocais(e.pontos_focais));
      // O contato de quem é ponto focal vem junto quando a tela o mostra, e só
      // dos nomes desta entrega. Torto, recusa tudo antes de gravar qualquer coisa.
      const contatos = Array.isArray(e.contatos_focais) ? e.contatos_focais : [];
      for (const c of contatos) {
        const limpo = limparContatoFocal(c);
        if (!limpo.ok) return { status: 400, body: { error: limpo.erro } };
      }
      // Vazio vira nulo: "" e "sem marcador" são a mesma coisa, e guardar os dois
      // faria a lista de sugestões oferecer um item em branco.
      const marcador = String(e.marcador ?? '').trim() || null;
      const submarcador = String(e.submarcador ?? '').trim() || null;
      // A prioridade e a fila da area do cliente: inteiro de 1 para cima, que se
      // repete entre areas. Campo em branco volta a nulo, que e "ainda nao
      // priorizada" - diferente de 0, que seria uma posicao.
      const numeroPrioridade = Number(e.prioridade);
      const prioridade = e.prioridade === null || e.prioridade === undefined || e.prioridade === ''
        || !Number.isFinite(numeroPrioridade) || numeroPrioridade < 1
        ? null
        : Math.min(999, Math.round(numeroPrioridade));

      // O status só é uma escolha quando é resolução de alguém: planejada,
      // entregue, validada ou cancelada. "Em andamento" e "Bloqueada" são
      // deduzidos das tarefas a cada leitura, e a tela devolve no formulário o
      // mesmo status que recebeu - recusar a gravação por causa disso impedia
      // editar o prazo de qualquer entrega que já tivesse tarefa andando. Fora
      // da lista manual, o pedido é ignorado e o que está gravado continua.
      const mudaStatus = e.status !== undefined && STATUS_MANUAL.includes(String(e.status));

      let criada: { id?: number; ordem?: number; status?: string } = {};

      if (e.id) {
        const etapaExigida = mudaStatus ? PROVA_DA_ETAPA[e.status] : undefined;
        if (etapaExigida && !(await temProva(db, Number(e.id), etapaExigida))) {
          return {
            status: 400,
            body: {
              error: e.status === ENTREGA_ENTREGUE
                ? 'Anexe o comprovante do que foi enviado antes de marcar como entregue.'
                : 'Anexe o aceite do cliente antes de marcar como validada.',
            },
          };
        }
        const campos = [titulo, e.descricao ?? null, marcador, submarcador,
          e.prazo || null, responsaveis, prioridade, ...(mudaLinks ? [links] : []),
          ...(mudaFocais ? [focais] : [])];
        await db.execute({
          sql: `UPDATE projeto_entregas
                SET titulo=?, descricao=?, marcador=?, submarcador=?, prazo=?,
                    responsaveis=?, prioridade=?${mudaLinks ? ', links=?' : ''}${
                      mudaFocais ? ', pontos_focais=?' : ''}${mudaStatus ? ', status=?' : ''}
                WHERE id=?`,
          args: mudaStatus ? [...campos, e.status, e.id] : [...campos, e.id],
        });
      } else {
        // Entrega nova nunca nasce entregue nem validada: nao ha prova a anexar.
        const ordem = await db.execute({
          sql: 'SELECT COALESCE(MAX(ordem), -1) + 1 AS proxima FROM projeto_entregas WHERE projeto_id = ?',
          args: [e.projeto_id],
        });
        const inserida = await db.execute({
          sql: `INSERT INTO projeto_entregas
                  (projeto_id, titulo, descricao, marcador, submarcador, status, prazo, responsaveis,
                   links, pontos_focais, ordem, prioridade, criado_em, criado_por_id, criado_por_nome)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          args: [
            e.projeto_id, titulo, e.descricao ?? null, marcador, submarcador,
            // Entrega nova nasce planejada: concluir exige prova, que ainda não
            // tem onde se prender.
            e.status === ENTREGA_CANCELADA ? ENTREGA_CANCELADA : 'Planejada',
            e.prazo || null, responsaveis, links, focais,
            Number(ordem.rows[0].proxima), prioridade,
            new Date().toISOString(), autorId, autorNome,
          ],
        });
        // O que a tela não teria como saber: o id e a posição na lista. Com
        // eles ela desenha a entrega nova na hora, sem esperar a listagem.
        criada = {
          id: Number(inserida.lastInsertRowid),
          ordem: Number(ordem.rows[0].proxima),
          status: e.status === ENTREGA_CANCELADA ? ENTREGA_CANCELADA : 'Planejada',
        };
      }
      // Só de quem continua na lista: o contato de um nome que acabou de sair
      // da entrega não é assunto deste pedido.
      if (mudaFocais && contatos.length) {
        const daEntrega = new Set(limparPontosFocais(e.pontos_focais).map(chaveDoNome));
        await gravarContatosFocais(db, String(e.projeto_id),
          contatos.filter((c: any) => daEntrega.has(chaveDoNome(String(c?.nome ?? '')))), autorNome);
      }
      await recalcularProgresso(db, String(e.projeto_id));
      return { status: 200, body: { ok: true, ...criada } };
    }

    if (action === 'excluir_entrega') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'entrega'); if (barrado) return barrado; }
      const dono = await db.execute({
        sql: 'SELECT projeto_id FROM projeto_entregas WHERE id = ?',
        args: [body.id],
      });
      const projetoId = dono.rows[0]?.projeto_id;
      if (!projetoId) return { status: 404, body: { error: 'Entrega não encontrada.' } };
      const restantes = await db.execute({
        sql: 'SELECT COUNT(*) AS n FROM projeto_entregas WHERE projeto_id = ?',
        args: [projetoId],
      });
      if (Number(restantes.rows[0].n) <= 1) {
        return { status: 400, body: { error: 'O projeto precisa de ao menos uma entrega.' } };
      }
      await db.execute({ sql: 'DELETE FROM entrega_evidencias WHERE entrega_id = ?', args: [body.id] });
      await db.execute({ sql: 'DELETE FROM entrega_arquivos WHERE entrega_id = ?', args: [body.id] });
      // A tarefa sobrevive à entrega, solta no projeto: apagá-la junto perderia
      // trabalho que existe, só porque o marco a que pendia foi reorganizado.
      // Sai também da lista das tarefas que serviam a ela e a outras: a
      // principal passa a ser a seguinte da lista, como no projeto.
      const comEla = await db.execute({
        sql: `SELECT id, entrega_id, entregas FROM projeto_tarefas
              WHERE entrega_id = ? OR EXISTS (SELECT 1 FROM json_each(COALESCE(entregas, '[]')) je
                                              WHERE je.value = ?)`,
        args: [body.id, body.id],
      });
      if (comEla.rows.length) {
        await db.batch(comEla.rows.map(r => {
          const resto = entregasDaTarefa(r).filter(id => id !== Number(body.id));
          return {
            sql: 'UPDATE projeto_tarefas SET entrega_id = ?, entregas = ? WHERE id = ?',
            args: [resto[0] ?? null, resto.length > 1 ? JSON.stringify(resto) : null, r.id] as never[],
          };
        }), 'write');
      }
      await db.execute({ sql: 'DELETE FROM projeto_entregas WHERE id = ?', args: [body.id] });
      await recalcularProgresso(db, String(projetoId));
      return { status: 200, body: { ok: true } };
    }

    if (action === 'add_entrega_arquivo') {
      { const barrado = await guardaDaEquipe(db, usuario, body.entrega_id, 'entrega'); if (barrado) return barrado; }
      if (!body.entrega_id) return { status: 400, body: { error: 'entrega_id ausente.' } };
      const nome = String(body.nome ?? '').trim();
      if (!nome || !body.base64) return { status: 400, body: { error: 'Arquivo ausente.' } };
      const criadoEm = new Date().toISOString();
      const r = await db.execute({
        sql: `INSERT INTO entrega_arquivos
                (entrega_id, nome, tipo, tamanho, base64, criado_em, criado_por_id, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [body.entrega_id, nome, String(body.tipo ?? ''), Number(body.tamanho ?? 0),
          String(body.base64), criadoEm, autorId, autorNome],
      });
      // O id sai do próprio insert: a tela põe a linha na lista sem esperar a
      // listagem inteira voltar.
      return {
        status: 200,
        body: {
          id: Number(r.lastInsertRowid), entrega_id: Number(body.entrega_id), nome,
          tipo: String(body.tipo ?? ''), tamanho: Number(body.tamanho ?? 0),
          criado_em: criadoEm, criado_por_nome: autorNome,
        },
      };
    }

    if (action === 'excluir_entrega_arquivo') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      { const barrado = await guardaDaEquipe(db, usuario, id, 'entrega_arquivo'); if (barrado) return barrado; }
      await db.execute({ sql: 'DELETE FROM entrega_arquivos WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'add_entrega_evidencia') {
      { const barrado = await guardaDaEquipe(db, usuario, body.entrega_id, 'entrega'); if (barrado) return barrado; }
      if (!body.entrega_id) return { status: 400, body: { error: 'entrega_id ausente.' } };
      const etapa = String(body.etapa ?? 'Entrega');
      // `substituir` troca a prova daquela etapa, e só dela: reentregar não pode
      // apagar o aceite, nem revalidar pode apagar o comprovante de envio. A
      // anterior fica guardada até a nova existir, então a entrega não passa um
      // instante sequer sem prova.
      if (body.substituir) {
        await db.execute({
          sql: 'DELETE FROM entrega_evidencias WHERE entrega_id = ? AND etapa = ?',
          args: [body.entrega_id, etapa],
        });
      }
      await db.execute({
        sql: `INSERT INTO entrega_evidencias
                (entrega_id, nome, tipo, tamanho, base64, comentario, etapa, criado_em, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?,?)`,
        args: [body.entrega_id, body.nome, body.tipo, body.tamanho, body.base64,
          String(body.comentario ?? '').trim() || null, etapa, new Date().toISOString(), autorNome],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'excluir_entrega_evidencia') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'evidencia'); if (barrado) return barrado; }
      // Tirar a última prova de uma entrega concluída a devolve para andamento:
      // deixar "Concluída" sem evidência quebraria a regra pelas costas.
      const alvo = await db.execute({
        sql: `SELECT e.entrega_id, e.id, e.etapa, t.projeto_id, t.status
              FROM entrega_evidencias e JOIN projeto_entregas t ON t.id = e.entrega_id
              WHERE e.id = ?`,
        args: [body.id],
      });
      const linha = alvo.rows[0];
      if (!linha) return { status: 404, body: { error: 'Evidência não encontrada.' } };
      await db.execute({ sql: 'DELETE FROM entrega_evidencias WHERE id = ?', args: [body.id] });
      // Tirar a prova de um estado desfaz esse estado, e só ele: perder o aceite
      // devolve a entrega para "Entregue", que a prova de envio ainda sustenta.
      // Sem prova nenhuma, cai para "Planejada" - "Em andamento" é deduzido das
      // tarefas e ninguém, nem o servidor, o grava à mão.
      const etapaDoEstado = PROVA_DA_ETAPA[String(linha.status)];
      if (etapaDoEstado && etapaDoEstado === String(linha.etapa)
          && !(await temProva(db, Number(linha.entrega_id), etapaDoEstado))) {
        const aindaEntregue = await temProva(db, Number(linha.entrega_id), PROVA_DA_ETAPA[ENTREGA_ENTREGUE]);
        await db.execute({
          sql: 'UPDATE projeto_entregas SET status = ? WHERE id = ?',
          args: [aindaEntregue ? ENTREGA_ENTREGUE : 'Planejada', linha.entrega_id],
        });
        await recalcularProgresso(db, String(linha.projeto_id));
      }
      return { status: 200, body: { ok: true } };
    }

    if (action === 'registrar_reuniao_projeto') {
      { const barrado = await guardaDaEquipe(db, usuario, body.projeto_id); if (barrado) return barrado; }
      const assunto = String(body.assunto ?? '').trim();
      const notas = String(body.notas ?? '').trim();
      if (!body.projeto_id) return { status: 400, body: { error: 'projeto_id ausente.' } };
      if (!body.data) return { status: 400, body: { error: 'Informe a data da reunião.' } };
      if (!assunto) return { status: 400, body: { error: 'Informe o assunto da reunião.' } };
      if (!notas) return { status: 400, body: { error: 'Registre o que foi tratado.' } };
      const r = await db.execute({
        sql: `INSERT INTO projeto_reunioes
                (projeto_id, data, assunto, notas, participantes, criado_em, criado_por_id, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [
          body.projeto_id, body.data, assunto, notas,
          JSON.stringify(Array.isArray(body.participantes) ? body.participantes : []),
          new Date().toISOString(), autorId, autorNome,
        ],
      });
      // Id e autor voltam para a tela desenhar a reunião sem recarregar tudo.
      return { status: 200, body: { ok: true, id: Number(r.lastInsertRowid), criado_por_nome: autorNome } };
    }

    // Anexa reuniões do Fireflies ao projeto. O resumo vira a nota, e o link
    // fica guardado: a transcrição inteira mora lá, e copiá-la para cá seria
    // manter duas versões da mesma conversa.
    if (action === 'anexar_reuniao_fireflies') {
      { const barrado = await guardaDaEquipe(db, usuario, body.projeto_id); if (barrado) return barrado; }
      const projetoId = String(body?.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'projeto_id ausente.' } };
      return anexarDoFireflies(db, { projetoId }, idsDoCorpo(body), autorId, autorNome);
    }

    // A mesma coisa, do lado do funil. Ação própria porque a permissão é outra:
    // quem cuida de oportunidade não é necessariamente quem edita projeto.
    if (action === 'anexar_reuniao_fireflies_oportunidade') {
      const oportunidadeId = String(body?.oportunidade_id ?? '');
      if (!oportunidadeId) return { status: 400, body: { error: 'oportunidade_id ausente.' } };
      const existe = await db.execute({ sql: 'SELECT id FROM oportunidades WHERE id = ?', args: [oportunidadeId] });
      if (!existe.rows[0]) return { status: 404, body: { error: 'Oportunidade não encontrada.' } };
      return anexarDoFireflies(db, { oportunidadeId }, idsDoCorpo(body), autorId, autorNome);
    }

    // Liga ou desliga uma reunião de uma entrega ou de uma tarefa. O mesmo
    // caminho serve aos dois lados da tela: o chip da reunião e o detalhe da
    // entrega mandam a mesma coisa.
    if (action === 'vincular_reuniao') {
      { const barrado = await guardaDaEquipe(db, usuario, body.reuniao_id, 'reuniao'); if (barrado) return barrado; }
      const reuniaoId = Number(body?.reuniao_id);
      const alvoId = Number(body?.alvo_id);
      const tipo = String(body?.tipo ?? '');
      if (!Number.isFinite(reuniaoId) || !Number.isFinite(alvoId)) {
        return { status: 400, body: { error: 'Vínculo inválido.' } };
      }
      // Só entrega: a tarefa vê as reuniões da entrega dela, e um segundo
      // caminho para o mesmo fato daria duas verdades sobre a mesma conversa.
      if (tipo !== 'entrega') {
        return { status: 400, body: { error: 'O vínculo da reunião é com a entrega.' } };
      }
      // O alvo tem de ser do mesmo projeto da reunião: sem isso, uma reunião
      // apontaria para a entrega de outro cliente.
      const mesmo = await db.execute({
        sql: `SELECT 1 FROM projeto_entregas a
              JOIN projeto_reunioes r ON r.projeto_id = a.projeto_id
              WHERE a.id = ? AND r.id = ?`,
        args: [alvoId, reuniaoId],
      });
      if (mesmo.rows.length === 0) {
        return { status: 400, body: { error: 'A reunião e o destino são de projetos diferentes.' } };
      }

      if (body?.ligar === false) {
        await db.execute({
          sql: 'DELETE FROM reuniao_vinculos WHERE reuniao_id = ? AND tipo = ? AND alvo_id = ?',
          args: [reuniaoId, tipo, alvoId],
        });
        return { status: 200, body: { ok: true, ligado: false } };
      }
      await db.execute({
        sql: `INSERT OR IGNORE INTO reuniao_vinculos (reuniao_id, tipo, alvo_id, criado_em)
              VALUES (?,?,?,?)`,
        args: [reuniaoId, tipo, alvoId, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true, ligado: true } };
    }

    if (action === 'excluir_reuniao_projeto') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'reuniao'); if (barrado) return barrado; }
      await db.execute({ sql: 'DELETE FROM reuniao_vinculos WHERE reuniao_id = ?', args: [body.id] });
      await db.execute({ sql: 'DELETE FROM projeto_reunioes WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    // A reunião da oportunidade. Registrar à mão, como no projeto: nem toda conversa
    // do comercial passa por uma chamada gravada.
    if (action === 'registrar_reuniao_oportunidade') {
      const oportunidadeId = String(body?.oportunidade_id ?? '');
      const assunto = String(body.assunto ?? '').trim();
      const notas = String(body.notas ?? '').trim();
      if (!oportunidadeId) return { status: 400, body: { error: 'oportunidade_id ausente.' } };
      if (!body.data) return { status: 400, body: { error: 'Informe a data da reunião.' } };
      if (!assunto) return { status: 400, body: { error: 'Informe o assunto da reunião.' } };
      if (!notas) return { status: 400, body: { error: 'Registre o que foi tratado.' } };
      const existe = await db.execute({ sql: 'SELECT id FROM oportunidades WHERE id = ?', args: [oportunidadeId] });
      if (!existe.rows[0]) return { status: 404, body: { error: 'Oportunidade não encontrada.' } };

      const participantes = Array.isArray(body.participantes) ? body.participantes : [];
      const r = await db.execute({
        sql: `INSERT INTO projeto_reunioes
                (projeto_id, oportunidade_id, data, assunto, notas, participantes, criado_em,
                 criado_por_id, criado_por_nome)
              VALUES ('',?,?,?,?,?,?,?,?)`,
        args: [
          oportunidadeId, body.data, assunto, notas, JSON.stringify(participantes),
          new Date().toISOString(), autorId, autorNome,
        ],
      });
      // A linha inteira volta: a tela desenha a reunião com o que a pessoa
      // acabou de escrever, sem recarregar o painel para vê-la aparecer.
      return {
        status: 200,
        body: {
          ok: true,
          reuniao: {
            id: Number(r.lastInsertRowid), projeto_id: '', oportunidade_id: oportunidadeId,
            data: body.data, assunto, notas, participantes,
            fireflies_id: null, link: null, dados: null, criado_por_nome: autorNome,
          },
        },
      };
    }

    // Só reunião de oportunidade sai por aqui: sem o `oportunidade_id` no WHERE, quem cuida do
    // funil apagaria a reunião de um projeto pelo id.
    if (action === 'excluir_reuniao_oportunidade') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id ausente.' } };
      const r = await db.execute({
        sql: 'DELETE FROM projeto_reunioes WHERE id = ? AND oportunidade_id IS NOT NULL',
        args: [id],
      });
      if (Number(r.rowsAffected ?? 0) === 0) {
        return { status: 404, body: { error: 'Reunião não encontrada.' } };
      }
      return { status: 200, body: { ok: true } };
    }

    // Trocar o gestor pela listagem. Mexe só nesse papel: regravar a equipe
    // inteira a partir da tabela apagaria quem não aparece nela.
    if (action === 'definir_gestor_projeto') {
      { const barrado = await guardaDaEquipe(db, usuario, body.projeto_id); if (barrado) return barrado; }
      const projetoId = String(body.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'projeto_id ausente.' } };
      const novo = String(body.usuario_id ?? '');

      // Quem era gestor vira Dev em vez de sair do time: a pessoa continua no
      // projeto, só deixou de responder por ele.
      await db.execute({
        sql: `UPDATE projeto_equipe SET papel = 'Dev' WHERE projeto_id = ? AND papel = 'Gestor'`,
        args: [projetoId],
      });
      if (novo) {
        await db.execute({
          sql: `INSERT INTO projeto_equipe (projeto_id, usuario_id, papel) VALUES (?,?,'Gestor')
                ON CONFLICT(projeto_id, usuario_id) DO UPDATE SET papel = 'Gestor'`,
          args: [projetoId, novo],
        });
      }
      await db.execute({
        sql: 'UPDATE projetos SET atualizado_por_id=?, atualizado_por_nome=?, atualizado_em=? WHERE id=?',
        args: [autorId, autorNome, new Date().toISOString(), projetoId],
      });
      return { status: 200, body: { ok: true } };
    }

    // A ordem das divisorias da Planning. Recebe a lista inteira, na ordem nova,
    // e numera de 1 em diante numa ida so ao banco: arrastar um projeto muda a
    // posicao de todos os que estavam entre a origem e o destino.
    if (action === 'ordenar_planning') {
      const ids = Array.isArray(body.ids) ? (body.ids as unknown[]).map(String).filter(Boolean) : [];
      if (ids.length === 0) return { status: 400, body: { error: 'Lista de projetos vazia.' } };
      for (const id of ids) {
        const barrado = await guardaDaEquipe(db, usuario, id);
        if (barrado) return barrado;
      }
      await db.batch(ids.map((id, i) => ({
        sql: 'UPDATE projetos SET planning_ordem = ? WHERE id = ?',
        args: [i + 1, id],
      })), 'write');
      return { status: 200, body: { ok: true } };
    }

    if (action === 'salvar_projeto_acesso') {
      { const barrado = await guardaDaEquipe(db, usuario, body.projeto_id); if (barrado) return barrado; }
      const rotulo = String(body?.rotulo ?? '').trim();
      if (!body?.projeto_id) return { status: 400, body: { error: 'projeto_id ausente.' } };
      if (!rotulo) return { status: 400, body: { error: 'O acesso precisa de um nome.' } };
      const agora = new Date().toISOString();
      const id = Number(body?.id ?? 0);
      // A senha so e regravada quando vem no corpo: a tela edita o rotulo sem
      // ter a senha em maos, e mandar vazio nao pode apagar o que esta la.
      const trocaSenha = typeof body?.senha === 'string';
      const segredo = trocaSenha ? (body.senha ? encryptSecret(String(body.senha)) : null) : null;
      if (id) {
        const r = await db.execute({
          sql: `UPDATE projeto_acessos
                SET rotulo = ?, usuario = ?, url = ?,
                    ${trocaSenha ? 'segredo = ?,' : ''}
                    atualizado_em = ?, atualizado_por_nome = ?
                WHERE id = ? AND projeto_id = ?`,
          args: [rotulo, texto(body?.usuario), texto(body?.url),
            ...(trocaSenha ? [segredo] : []), agora, autorNome, id, String(body.projeto_id)] as never[],
        });
        if (r.rowsAffected === 0) return { status: 404, body: { error: 'Acesso não encontrado.' } };
        return { status: 200, body: { id, atualizado_em: agora, atualizado_por_nome: autorNome } };
      }
      const fim = await db.execute({
        sql: 'SELECT COALESCE(MAX(ordem), -1) + 1 AS proxima FROM projeto_acessos WHERE projeto_id = ?',
        args: [String(body.projeto_id)],
      });
      const novo = await db.execute({
        sql: `INSERT INTO projeto_acessos
                (projeto_id, rotulo, usuario, url, segredo, ordem, criado_em, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [String(body.projeto_id), rotulo, texto(body?.usuario), texto(body?.url),
          segredo, Number(fim.rows[0].proxima), agora, autorNome],
      });
      return {
        status: 200,
        body: {
          id: Number(novo.lastInsertRowid), ordem: Number(fim.rows[0].proxima),
          criado_em: agora, criado_por_nome: autorNome,
        },
      };
    }

    if (action === 'excluir_projeto_acesso') {
      const alvo = await db.execute({
        sql: 'SELECT projeto_id FROM projeto_acessos WHERE id = ?', args: [body.id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Acesso não encontrado.' } };
      { const barrado = await guardaDaEquipe(db, usuario, alvo.rows[0].projeto_id); if (barrado) return barrado; }
      await db.execute({ sql: 'DELETE FROM projeto_acessos WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    // Quem abriu a tarefa. A gaveta chama ao abrir: registra quem está logado
    // e devolve a lista inteira, já com esta visita, para a aba Visualizações.
    // Uma nova visita só conta depois de 10 minutos da anterior; antes disso só
    // a hora da última vez anda.
    if (action === 'registrar_visualizacao_tarefa') {
      const tarefaId = Number(body?.id);
      if (!Number.isInteger(tarefaId) || tarefaId <= 0) return { status: 400, body: { error: 'Tarefa inválida.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      await db.execute({
        sql: `INSERT INTO tarefa_visualizacoes (tarefa_id, usuario_id, primeira_em, ultima_em, vezes)
              VALUES (?, ?, ?, ?, 1)
              ON CONFLICT (tarefa_id, usuario_id) DO UPDATE SET
                vezes = vezes + CASE WHEN julianday(excluded.ultima_em) - julianday(ultima_em) > 10.0 / 1440 THEN 1 ELSE 0 END,
                ultima_em = excluded.ultima_em`,
        args: [tarefaId, usuario.id, new Date().toISOString(), new Date().toISOString()],
      });
      const r = await db.execute({
        sql: `SELECT v.usuario_id, u.nome, u.foto_url, v.primeira_em, v.ultima_em, v.vezes
              FROM tarefa_visualizacoes v
              LEFT JOIN usuarios u ON u.id = v.usuario_id
              WHERE v.tarefa_id = ?
              ORDER BY v.ultima_em DESC`,
        args: [tarefaId],
      });
      return {
        status: 200,
        body: {
          ok: true,
          vistos: r.rows.map(l => ({
            usuario_id: String(l.usuario_id), nome: l.nome != null ? String(l.nome) : 'Alguém que saiu do portal',
            foto_url: l.foto_url != null ? String(l.foto_url) : null,
            primeira_em: String(l.primeira_em), ultima_em: String(l.ultima_em), vezes: Number(l.vezes) || 1,
          })),
        },
      };
    }

    // Fixar e desafixar uma tarefa no menu de quem esta logado. So a tarefa
    // que a pessoa alcanca se fixa; desafixar vale sempre, ate para a que ela
    // deixou de alcancar.
    if (action === 'fixar_tarefa') {
      const tarefaId = Number(body?.id);
      if (!Number.isInteger(tarefaId) || tarefaId <= 0) return { status: 400, body: { error: 'Tarefa inválida.' } };
      if (body?.fixar === false) {
        await db.execute({
          sql: 'DELETE FROM tarefas_fixadas WHERE usuario_id = ? AND tarefa_id = ?',
          args: [usuario.id, tarefaId],
        });
        return { status: 200, body: { ok: true } };
      }
      const existe = await db.execute({ sql: 'SELECT 1 FROM projeto_tarefas WHERE id = ?', args: [tarefaId] });
      if (!existe.rows[0]) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
      { const barrado = await guardaDaEquipe(db, usuario, tarefaId, 'tarefa'); if (barrado) return barrado; }
      await db.execute({
        sql: `INSERT INTO tarefas_fixadas (usuario_id, tarefa_id, criado_em) VALUES (?, ?, ?)
              ON CONFLICT (usuario_id, tarefa_id) DO NOTHING`,
        args: [usuario.id, tarefaId, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true } };
    }

    // Os dados cadastrais de quem esta logado. Sempre os da sessao: id nenhum
    // vem da tela, entao ninguem grava no cadastro de outra pessoa.
    if (action === 'salvar_perfil_cadastro') {
      const conferido = conferirCadastro(body?.dados);
      if ('erro' in conferido) return { status: 400, body: { error: conferido.erro } };
      // O cadastro existe sob o Aviso de Privacidade: sem ele aceito, nada se
      // grava. E o que a pessoa não autorizou não entra, mesmo que a tela mande.
      const estado = await estadoDaPrivacidade(db, usuario.id);
      if (!ativa(estado, 'ciencia')) {
        return { status: 403, body: { error: 'Aceite o Aviso de Privacidade antes de gravar o cadastro.' } };
      }
      const dadosGravados = semCamposNaoAutorizados(conferido.dados, estado);
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO usuarios_cadastro (usuario_id, dados, atualizado_em) VALUES (?, ?, ?)
              ON CONFLICT (usuario_id) DO UPDATE SET dados = excluded.dados, atualizado_em = excluded.atualizado_em`,
        args: [usuario.id, JSON.stringify(dadosGravados), agora],
      });
      return { status: 200, body: { ok: true, atualizado_em: agora, dados: dadosGravados } };
    }

    // ── Privacidade: o aceite dos termos e os arquivos do cadastro ────────────
    //  Sempre da pessoa da sessão: id nenhum vem da tela para gravar.
    if (action === 'privacidade_estado') {
      return { status: 200, body: { privacidade: await estadoDaPrivacidade(db, usuario.id) } };
    }

    // As decisões da pessoa: aceitar o Aviso, autorizar ou retirar cada uso
    // opcional. Retirar apaga na hora os dados daquele uso.
    if (action === 'privacidade_decidir') {
      const cru = body?.decisoes ?? {};
      const decisoes: Partial<Record<Finalidade, boolean>> = {};
      for (const f of FINALIDADES) if (typeof cru[f.id] === 'boolean') decisoes[f.id] = cru[f.id];
      const r = await registrarDecisoes(db, usuario.id, decisoes);
      if (!r.ok) return { status: 400, body: { error: r.erro } };
      return { status: 200, body: { ok: true, privacidade: r.estado } };
    }

    // Uma parte de um arquivo do cadastro. O envio é da pessoa que o começou:
    // ninguém completa nem troca o envio de outra.
    if (action === 'enviar_parte_cadastro') {
      await garantirPrivacidade(db);
      const envio = String(body?.envio ?? '');
      const ordem = Number(body?.ordem);
      const base64 = String(body?.base64 ?? '');
      if (!idDeEnvio(envio) || !Number.isInteger(ordem) || ordem < 0 || ordem >= MAX_PARTES_DO_CADASTRO) {
        return { status: 400, body: { error: 'Parte inválida.' } };
      }
      if (!base64 || base64.length > LETRAS_POR_PARTE || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
        return { status: 400, body: { error: 'Esta parte do arquivo chegou estragada.' } };
      }
      const [dono, anexado] = await Promise.all([
        db.execute({ sql: 'SELECT usuario_id FROM cadastro_arquivo_partes WHERE envio = ? LIMIT 1', args: [envio] }),
        db.execute({ sql: 'SELECT 1 FROM cadastro_arquivos WHERE envio = ? LIMIT 1', args: [envio] }),
      ]);
      if ((dono.rows[0] && String(dono.rows[0].usuario_id) !== usuario.id) || anexado.rows[0]) {
        return { status: 409, body: { error: 'Este envio já foi concluído.' } };
      }
      await db.execute({
        sql: `INSERT OR REPLACE INTO cadastro_arquivo_partes (envio, ordem, base64, usuario_id, criado_em)
              VALUES (?, ?, ?, ?, ?)`,
        args: [envio, ordem, base64, usuario.id, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true } };
    }

    // O arquivo que acabou de subir vira o do cadastro, no lugar do anterior.
    if (action === 'anexar_arquivo_cadastro') {
      await garantirPrivacidade(db);
      const tipo = String(body?.tipo ?? '');
      const envio = String(body?.envio ?? '');
      const partes = Number(body?.partes);
      const nome = String(body?.nome ?? '').trim().slice(0, 200) || 'arquivo';
      const mime = String(body?.mime ?? '');
      const tamanho = Number(body?.tamanho);
      if (!ARQUIVOS_DO_CADASTRO[tipo]) return { status: 400, body: { error: 'Tipo de arquivo desconhecido.' } };
      if (!ARQUIVOS_DO_CADASTRO[tipo].includes(mime)) {
        return { status: 400, body: { error: tipo === 'foto' ? 'A foto vai em JPG ou PNG.' : 'Mande em PDF, JPG ou PNG.' } };
      }
      if (!Number.isFinite(tamanho) || tamanho <= 0 || tamanho > LIMITE_DO_ARQUIVO_DO_CADASTRO) {
        return { status: 400, body: { error: 'O arquivo passa de 10 MB.' } };
      }
      if (!idDeEnvio(envio) || !Number.isInteger(partes) || partes < 1 || partes > MAX_PARTES_DO_CADASTRO) {
        return { status: 400, body: { error: 'Envio inválido.' } };
      }
      const estado = await estadoDaPrivacidade(db, usuario.id);
      if (!ativa(estado, 'ciencia')) return { status: 403, body: { error: 'Aceite o Aviso de Privacidade antes de anexar.' } };
      if (tipo === 'foto' && !ativa(estado, 'imagem')) {
        return { status: 403, body: { error: 'A foto só entra com a autorização de uso de imagem.' } };
      }
      const chegou = await db.execute({
        sql: 'SELECT COUNT(*) AS n FROM cadastro_arquivo_partes WHERE envio = ? AND usuario_id = ?',
        args: [envio, usuario.id],
      });
      if (Number(chegou.rows[0]?.n ?? 0) !== partes) return { status: 409, body: { error: 'O arquivo não chegou inteiro. Mande de novo.' } };
      await apagarArquivoDoCadastro(db, usuario.id, tipo);
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO cadastro_arquivos (usuario_id, tipo, nome, mime, tamanho, partes, envio, criado_em)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [usuario.id, tipo, nome, mime, tamanho, partes, envio, agora],
      });
      // As partes que ficaram pela metade, desta pessoa, saem depois de um dia.
      await db.execute({
        sql: `DELETE FROM cadastro_arquivo_partes WHERE usuario_id = ? AND criado_em < ?
                AND envio NOT IN (SELECT envio FROM cadastro_arquivos)`,
        args: [usuario.id, new Date(Date.now() - 86_400_000).toISOString()],
      }).catch(() => null);
      return { status: 200, body: { ok: true, arquivo: { tipo, nome, mime, tamanho, partes, criado_em: agora } } };
    }

    if (action === 'remover_arquivo_cadastro') {
      const tipo = String(body?.tipo ?? '');
      if (!ARQUIVOS_DO_CADASTRO[tipo]) return { status: 400, body: { error: 'Tipo de arquivo desconhecido.' } };
      await garantirPrivacidade(db);
      await apagarArquivoDoCadastro(db, usuario.id, tipo);
      return { status: 200, body: { ok: true } };
    }

    // Uma parte de um arquivo do cadastro, para baixar ou mostrar. O próprio
    // dono lê os seus; os de outra pessoa, só quem lê a ficha cadastral.
    if (action === 'arquivo_cadastro_parte') {
      await garantirPrivacidade(db);
      const dono = String(query.get('usuario_id') ?? '') || usuario.id;
      if (dono !== usuario.id && !podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
      const tipo = String(query.get('tipo') ?? '');
      const ordem = Number(query.get('ordem'));
      const r = await db.execute({
        sql: `SELECT p.base64, a.nome, a.mime FROM cadastro_arquivos a
              JOIN cadastro_arquivo_partes p ON p.envio = a.envio AND p.ordem = ?
              WHERE a.usuario_id = ? AND a.tipo = ?`,
        args: [ordem, dono, tipo],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Arquivo não encontrado.' } };
      return { status: 200, body: { base64: String(r.rows[0].base64), nome: String(r.rows[0].nome), mime: String(r.rows[0].mime) } };
    }

    // A alocação da pessoa, que só a Sheep preenche (o bloco 4 do documento).
    if (action === 'salvar_alocacao') {
      if (!podeVerUsuarios(usuario)) return NEGADO_USUARIOS;
      await garantirPrivacidade(db);
      const id = String(body?.usuario_id ?? '');
      const existe = await db.execute({ sql: 'SELECT 1 FROM usuarios WHERE id = ?', args: [id] });
      if (!existe.rows[0]) return { status: 404, body: { error: 'Pessoa não encontrada.' } };
      const conferido = conferirAlocacao(body?.dados);
      if ('erro' in conferido) return { status: 400, body: { error: conferido.erro } };
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO usuarios_alocacao (usuario_id, dados, atualizado_em, atualizado_por) VALUES (?, ?, ?, ?)
              ON CONFLICT (usuario_id) DO UPDATE SET dados = excluded.dados, atualizado_em = excluded.atualizado_em,
                atualizado_por = excluded.atualizado_por`,
        args: [id, JSON.stringify(conferido.dados), agora, usuario?.nome ?? null],
      });
      return { status: 200, body: { ok: true, atualizado_em: agora, dados: conferido.dados } };
    }

    // Escrever e corrigir um recado do mural. Todo mundo escreve; corrigir e
    // excluir é só de quem escreveu - o recado de outra pessoa não se mexe, e
    // a tela nem oferece. As marcações são regravadas a cada gravação: tirar
    // alguém do texto tira o recado da vista dele e o aviso.
    if (action === 'salvar_mural_nota') {
      if (!autorId) return { status: 403, body: { error: 'Entre com a sua conta para escrever no mural.' } };
      const textoNota = String(body?.texto ?? '').trim();
      if (!textoNota) return { status: 400, body: { error: 'A anotação precisa de texto.' } };
      if (textoNota.length > 8000) return { status: 400, body: { error: 'Anotação longa demais (até 8000 caracteres).' } };
      const pedidos = [...new Set((Array.isArray(body?.mencoes) ? body.mencoes : [])
        .map((x: unknown) => String(x ?? '').trim()).filter(Boolean))].slice(0, 50) as string[];
      // Só quem existe: um id inventado no corpo não vira aviso de ninguém.
      const marcados = pedidos.length
        ? (await db.execute({
          sql: `SELECT id FROM usuarios WHERE id IN (${pedidos.map(() => '?').join(',')})`,
          args: pedidos,
        })).rows.map(r => String(r.id))
        : [];
      const agora = new Date().toISOString();
      let id = Number(body?.id ?? 0);
      if (id) {
        const dono = (await db.execute({ sql: 'SELECT autor_id FROM mural_notas WHERE id = ?', args: [id] })).rows[0];
        if (!dono) return { status: 404, body: { error: 'Esse recado não existe mais.' } };
        if (String(dono.autor_id ?? '') !== autorId) {
          return { status: 403, body: { error: 'Só quem escreveu o recado pode mudá-lo.' } };
        }
        await db.execute({
          sql: 'UPDATE mural_notas SET texto = ?, editado_em = ?, editado_por_nome = ? WHERE id = ?',
          args: [textoNota, agora, autorNome, id],
        });
        await db.execute({ sql: 'DELETE FROM mural_mencoes WHERE nota_id = ?', args: [id] });
      } else {
        const r = await db.execute({
          sql: 'INSERT INTO mural_notas (texto, autor_id, autor_nome, criado_em) VALUES (?,?,?,?)',
          args: [textoNota, autorId, autorNome, agora],
        });
        id = Number(r.lastInsertRowid);
      }
      if (marcados.length) {
        await db.batch(marcados.map(u => ({
          sql: 'INSERT OR IGNORE INTO mural_mencoes (nota_id, usuario_id) VALUES (?,?)',
          args: [id, u],
        })), 'write');
      }
      return { status: 200, body: { ok: true, id, quando: agora, mencoes: marcados } };
    }

    // Quem foi marcado viu estes recados agora. Só vale para quem foi marcado,
    // e nunca para o autor - quem escreveu não "vê" o próprio recado. A linha
    // é regravada com a hora nova: é ela que diz se a última edição foi lida.
    if (action === 'ver_mural_notas') {
      if (!autorId) return { status: 200, body: { ok: true } };
      const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : [])
        .map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x) && x > 0))].slice(0, 200) as number[];
      if (!ids.length) return { status: 200, body: { ok: true } };
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO mural_vistos (nota_id, usuario_id, visto_em)
              SELECT m.nota_id, ?, ? FROM mural_mencoes m
              JOIN mural_notas n ON n.id = m.nota_id
              WHERE m.usuario_id = ? AND (n.autor_id IS NULL OR n.autor_id <> ?)
                AND m.nota_id IN (${ids.map(() => '?').join(',')})
              ON CONFLICT (nota_id, usuario_id) DO UPDATE SET visto_em = excluded.visto_em`,
        args: [autorId, agora, autorId, autorId, ...ids],
      });
      return { status: 200, body: { ok: true, em: agora } };
    }

    // Reagir a um recado: quem o lê - o autor e quem foi marcado - dá ou tira
    // uma das quatro reações. O mesmo gesto liga e desliga.
    if (action === 'reagir_mural_nota') {
      if (!autorId) return { status: 403, body: { error: 'Entre com a sua conta para reagir.' } };
      const id = Number(body?.id ?? 0);
      const tipo = String(body?.tipo ?? '');
      if (!id || !['concordo', 'feito', 'duvida', 'otimo'].includes(tipo)) {
        return { status: 400, body: { error: 'Reação desconhecida.' } };
      }
      const alcance = await db.execute({
        sql: `SELECT 1 FROM mural_notas n WHERE n.id = ? AND (n.autor_id = ? OR EXISTS (SELECT 1 FROM mural_mencoes x WHERE x.nota_id = n.id AND x.usuario_id = ?))`,
        args: [id, autorId, autorId],
      });
      if (!alcance.rows[0]) return { status: 404, body: { error: 'Esse recado não está no seu mural.' } };
      const ja = await db.execute({
        sql: 'SELECT 1 FROM mural_reacoes WHERE nota_id = ? AND usuario_id = ? AND tipo = ?',
        args: [id, autorId, tipo],
      });
      if (ja.rows[0]) {
        await db.execute({
          sql: 'DELETE FROM mural_reacoes WHERE nota_id = ? AND usuario_id = ? AND tipo = ?',
          args: [id, autorId, tipo],
        });
        return { status: 200, body: { ok: true, ativa: false } };
      }
      await db.execute({
        sql: 'INSERT INTO mural_reacoes (nota_id, usuario_id, tipo, criado_em) VALUES (?,?,?,?)',
        args: [id, autorId, tipo, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true, ativa: true } };
    }

    if (action === 'excluir_mural_nota') {
      const id = Number(body?.id ?? 0);
      if (!id) return { status: 400, body: { error: 'Recado ausente.' } };
      const dono = (await db.execute({ sql: 'SELECT autor_id FROM mural_notas WHERE id = ?', args: [id] })).rows[0];
      if (!dono) return { status: 200, body: { ok: true } };
      if (!autorId || String(dono.autor_id ?? '') !== autorId) {
        return { status: 403, body: { error: 'Só quem escreveu o recado pode excluí-lo.' } };
      }
      await db.batch([
        { sql: 'DELETE FROM mural_mencoes WHERE nota_id = ?', args: [id] },
        { sql: 'DELETE FROM mural_vistos WHERE nota_id = ?', args: [id] },
        { sql: 'DELETE FROM mural_reacoes WHERE nota_id = ?', args: [id] },
        { sql: 'DELETE FROM mural_notas WHERE id = ?', args: [id] },
      ], 'write');
      return { status: 200, body: { ok: true } };
    }

    if (action === 'etiquetar_projeto_arquivo') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'arquivo'); if (barrado) return barrado; }
      await db.execute({
        sql: 'UPDATE projeto_arquivos SET etiqueta = ? WHERE id = ?',
        args: [String(body.etiqueta ?? 'Outro'), body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_projeto_arquivo') {
      { const barrado = await guardaDaEquipe(db, usuario, body.id, 'arquivo'); if (barrado) return barrado; }
      await db.execute({ sql: 'DELETE FROM projeto_arquivos WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'create_cliente') {
      const nome = String(body?.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'O nome do cliente é obrigatório.' } };
      // Devolve o nome como está gravado, não como foi digitado: quem escrever
      // "cliente novo" recebe de volta "Cliente Novo" e a tela não passa a
      // exibir uma segunda grafia do mesmo registro.
      const existente = await db.execute({
        sql: 'SELECT id, nome FROM clientes WHERE lower(nome) = lower(?) LIMIT 1', args: [nome],
      });
      if (existente.rows[0]) {
        return { status: 200, body: { id: String(existente.rows[0].id), nome: String(existente.rows[0].nome) } };
      }
      const id = randomUUID();
      await db.execute({
        sql: 'INSERT INTO clientes (id, nome, ativo, criado_em) VALUES (?,?,1,?)',
        args: [id, nome, new Date().toISOString()],
      });
      return { status: 200, body: { id, nome } };
    }

    // A logo do cliente: grava (ou troca) e tira. Ela entra sozinha no carrossel
    // da tela de entrada e nos seletores, pela rota pública das marcas.
    if (action === 'salvar_logo_cliente' || action === 'remover_logo_cliente') {
      const clienteId = String(body?.cliente_id ?? '').trim();
      const cliente = clienteId ? (await db.execute({
        sql: 'SELECT id, nome FROM clientes WHERE id = ?', args: [clienteId],
      })).rows[0] : undefined;
      if (!cliente) return { status: 404, body: { error: 'Cliente não encontrado.' } };
      await db.execute(DDL_LOGOS_DE_CLIENTES);
      if (action === 'remover_logo_cliente') {
        await db.execute({ sql: 'DELETE FROM cliente_logos WHERE cliente_id = ?', args: [clienteId] });
        return { status: 200, body: { ok: true, cliente: { id: clienteId, nome: String(cliente.nome) } } };
      }
      const logo = conferirLogo(body?.base64);
      if ('erro' in logo) return { status: 400, body: { error: logo.erro } };
      const versao = randomBytes(6).toString('hex');
      await db.execute({
        sql: `INSERT INTO cliente_logos (cliente_id, mime, dados, versao, atualizado_em, atualizado_por)
              VALUES (?,?,?,?,?,?)
              ON CONFLICT(cliente_id) DO UPDATE SET mime = excluded.mime, dados = excluded.dados,
                versao = excluded.versao, atualizado_em = excluded.atualizado_em,
                atualizado_por = excluded.atualizado_por`,
        args: [clienteId, logo.mime, logo.dados, versao, new Date().toISOString(), usuario?.nome ?? null],
      });
      return { status: 200, body: { ok: true, cliente: { id: clienteId, nome: String(cliente.nome) }, src: enderecoDaLogo(clienteId, versao) } };
    }

    // Matriz de permissões do papel. Chave fora do catálogo é descartada em
    // `salvarMatrizPapel`, então a tela não consegue inventar permissão.
    /**
     * Manda o código de acesso para o e-mail da sessão.
     *
     * O destino não vem do corpo: é o e-mail de quem está logado, lido aqui. Se
     * viesse da tela, quem tomasse a sessão escolheria para onde mandar o
     * código - e a segunda prova deixaria de ser segunda.
     *
     * Os códigos anteriores da pessoa morrem aqui. Dois códigos vivos são duas
     * portas, e só uma delas foi pedida.
     */
    if (action === 'cofre_enviar_token') {
      const dono = usuario?.id;
      const paraOnde = String(usuario?.email ?? '').trim();
      if (!dono || !paraOnde) {
        return { status: 400, body: { error: 'A sessão não tem e-mail para onde mandar o código.' } };
      }
      // Um pedido a cada meio minuto. Sem isto, o botão vira uma máquina de
      // encher a caixa de entrada de quem está logado.
      const recente = await db.execute({
        sql: 'SELECT criado_em FROM cofre_tokens WHERE usuario_id = ? ORDER BY id DESC LIMIT 1',
        args: [dono],
      });
      const ultimo = recente.rows[0]?.criado_em ? Date.parse(String(recente.rows[0].criado_em)) : 0;
      if (Date.now() - ultimo < 30_000) {
        return { status: 429, body: { error: 'Espere meio minuto para pedir outro código.' } };
      }

      await db.execute({
        sql: 'DELETE FROM cofre_tokens WHERE usuario_id = ? AND usado_em IS NULL',
        args: [dono],
      });
      const codigo = sortearCodigoDoCofre();
      const agora = new Date();
      const expira = new Date(agora.getTime() + COFRE_TOKEN_MINUTOS * 60_000);
      await db.execute({
        sql: 'INSERT INTO cofre_tokens (usuario_id, hash, criado_em, expira_em) VALUES (?,?,?,?)',
        args: [dono, hashDoCodigo(codigo), agora.toISOString(), expira.toISOString()],
      });

      const corpo = textoEmail('Use este código para abrir o cofre de senhas do portal.')
        + codigoEmail(codigo)
        + notaEmail(`Ele vale ${COFRE_TOKEN_MINUTOS} minutos e serve uma vez só. Se não foi você`
          + ' quem pediu, ignore este e-mail e avise o time.');
      const enviado = await notifyEmail(db, paraOnde, 'Código para abrir o cofre de senhas', corpo, 'cofre', {
        previa: 'Código do cofre, válido por ' + COFRE_TOKEN_MINUTOS + ' minutos.',
        rodape: 'Você está recebendo porque pediu acesso ao cofre de senhas do portal.',
      });
      if (!enviado.ok) {
        // O código que não saiu não vale nada, e deixá-lo na tabela travaria a
        // próxima tentativa no limitador de meio minuto - por um e-mail que
        // ninguém recebeu.
        await db.execute({
          sql: 'DELETE FROM cofre_tokens WHERE usuario_id = ? AND usado_em IS NULL',
          args: [dono],
        });
        return { status: 502, body: { error: 'Não foi possível enviar o código. Tente de novo.' } };
      }
      return { status: 200, body: { expira_em: expira.toISOString(), email: paraOnde } };
    }

    /**
     * Confere o código e abre o cofre por um tempo.
     *
     * Três recusas diferentes, e a mensagem diz qual: código errado, código
     * vencido e tentativas esgotadas pedem coisas diferentes de quem está do
     * outro lado - reescrever, pedir outro, pedir outro.
     */
    if (action === 'cofre_abrir') {
      const dono = usuario.id;
      const codigo = String(body?.codigo ?? '').replace(/[^0-9]/g, '');
      if (!codigo) return { status: 400, body: { error: 'Digite o código que chegou por e-mail.' } };

      const r = await db.execute({
        sql: `SELECT id, hash, expira_em, tentativas FROM cofre_tokens
              WHERE usuario_id = ? AND usado_em IS NULL ORDER BY id DESC LIMIT 1`,
        args: [dono],
      });
      const linha = r.rows[0];
      if (!linha) return { status: 400, body: { error: 'Peça um código antes.', vencido: true } };
      if (Date.parse(String(linha.expira_em)) < Date.now()) {
        return { status: 400, body: { error: 'Esse código venceu. Peça outro.', vencido: true } };
      }
      if (Number(linha.tentativas) >= COFRE_TENTATIVAS) {
        return { status: 429, body: { error: 'Tentativas demais neste código. Peça outro.', vencido: true } };
      }
      if (hashDoCodigo(codigo) !== String(linha.hash)) {
        await db.execute({
          sql: 'UPDATE cofre_tokens SET tentativas = tentativas + 1 WHERE id = ?',
          args: [linha.id as never],
        });
        return { status: 400, body: { error: 'Código errado.' } };
      }

      const ate = new Date(Date.now() + COFRE_ABERTO_MINUTOS * 60_000).toISOString();
      await db.execute({
        sql: 'UPDATE cofre_tokens SET usado_em = ?, liberado_ate = ? WHERE id = ?',
        args: [new Date().toISOString(), ate, linha.id as never],
      });
      await registrarNoCofre(db, usuario, 'abriu');
      return { status: 200, body: { liberado_ate: ate } };
    }

    /**
     * O conteúdo de um segredo, decifrado.
     *
     * Um por vez, e sempre com o cofre aberto conferido aqui - a tela some com o
     * botão quando ele fecha, mas esconder botão é cortesia, e o porteiro é
     * este.
     */
    if (action === 'cofre_revelar') {
      const id = String(body?.id ?? '').trim();
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      const ate = await cofreAbertoAte(db, usuario?.id);
      if (!ate) return { status: 403, body: { error: 'O cofre está trancado.', trancado: true } };
      const visivel = await segredoVisivel(db, id, usuario);
      if (!visivel) return { status: 404, body: { error: 'Segredo não encontrado.' } };

      const r = await db.execute({
        sql: 'SELECT segredo FROM cofre_segredos WHERE id = ?', args: [id],
      });
      if (!r.rows[0]) return { status: 404, body: { error: 'Segredo não encontrado.' } };
      let conteudo: any;
      try {
        conteudo = JSON.parse(decryptSecret(String(r.rows[0].segredo)));
      } catch {
        return { status: 500, body: { error: 'Não foi possível abrir este segredo.' } };
      }
      // A cópia rápida da lista pede só a senha, e só ela desce: o resto da
      // ficha não precisa sair do servidor para ir à área de transferência.
      const soASenha = body?.para === 'copiar';
      await registrarNoCofre(db, usuario, soASenha ? 'copiou' : 'viu', { id, ...visivel });
      return {
        status: 200,
        body: soASenha
          ? { conteudo: { senha: String(conteudo?.senha ?? '') }, liberado_ate: ate }
          : { conteudo, liberado_ate: ate },
      };
    }

    /** Grava um segredo, novo ou editado. Guardar é livre: o que custa é ver. */
    if (action === 'salvar_segredo') {
      const titulo = String(body?.titulo ?? '').trim();
      if (!titulo) return { status: 400, body: { error: 'O título é obrigatório.' } };
      const conteudo = body?.conteudo;
      if (!conteudo || typeof conteudo !== 'object') {
        return { status: 400, body: { error: 'Conteúdo ausente.' } };
      }
      // A cifra é do servidor, com a chave do ambiente. O corpo chega em claro
      // por HTTPS e nunca é gravado assim.
      const segredo = encryptSecret(JSON.stringify({
        usuario: String(conteudo.usuario ?? ''),
        senha: String(conteudo.senha ?? ''),
        url: String(conteudo.url ?? ''),
        notas: String(conteudo.notas ?? ''),
      }));
      const categoria = texto(body?.categoria);
      const agora = new Date().toISOString();
      const id = String(body?.id ?? '').trim();
      // Quem vê: o cofre inteiro, ou só quem criou. Sem o campo, o segredo que
      // já existe fica como está, e o novo nasce para todos, como sempre foi.
      const pedida = body?.visibilidade === 'so_eu' ? 'so_eu'
        : body?.visibilidade === 'todos' ? 'todos' : null;
      if (id) {
        const atual = await segredoVisivel(db, id, usuario);
        if (!atual) return { status: 404, body: { error: 'Segredo não encontrado.' } };
        const antes = atual.pessoal ? 'so_eu' : 'todos';
        const depois = pedida ?? antes;
        // Mudar quem vê é de quem criou. Sem esta trava, qualquer um com a
        // permissão de gravar tornaria "só meu" o segredo que o time usa, e ele
        // sumiria da tela de todo mundo.
        if (depois !== antes && (!usuario?.id || atual.donoId !== usuario.id)) {
          return { status: 403, body: { error: 'Só quem criou o segredo muda quem pode vê-lo.' } };
        }
        const r = await db.execute({
          sql: `UPDATE cofre_segredos
                SET titulo = ?, categoria = ?, segredo = ?, visibilidade = ?,
                    atualizado_em = ?, atualizado_por_id = ?, atualizado_por_nome = ?
                WHERE id = ?`,
          args: [titulo, categoria, segredo, depois, agora, autorId, autorNome, id],
        });
        if (r.rowsAffected === 0) return { status: 404, body: { error: 'Segredo não encontrado.' } };
        await registrarNoCofre(db, usuario, 'editou',
          { id, titulo, pessoal: depois === 'so_eu', donoId: atual.donoId },
          depois === antes ? undefined
            : depois === 'so_eu' ? 'passou a ser só de quem criou' : 'passou a ser de todos');
        return {
          status: 200,
          body: { id, visibilidade: depois, atualizado_em: agora, atualizado_por_nome: autorNome },
        };
      }
      const novo = randomUUID();
      const visibilidade = pedida ?? 'todos';
      await db.execute({
        sql: `INSERT INTO cofre_segredos
                (id, titulo, categoria, segredo, visibilidade, criado_em, criado_por_id, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?)`,
        args: [novo, titulo, categoria, segredo, visibilidade, agora, autorId, autorNome],
      });
      await registrarNoCofre(db, usuario, 'criou',
        { id: novo, titulo, pessoal: visibilidade === 'so_eu', donoId: autorId ?? null });
      return {
        status: 200,
        body: { id: novo, visibilidade, meu: 1, criado_em: agora, criado_por_nome: autorNome },
      };
    }

    // Cria (sem id) ou corrige (com id) uma ferramenta de fora. O link precisa
    // ser http ou https: o card o abre direto numa aba nova, e qualquer outro
    // esquema ali seria um clique que roda o que não devia.
    if (action === 'salvar_ferramenta_link') {
      const AREAS = ['gestao', 'comercial', 'operacional', 'juridico', 'financeiro', 'tecnologia'];
      const nome = String(body?.nome ?? '').trim().slice(0, 120);
      const descricao = String(body?.descricao ?? '').trim().slice(0, 600);
      const area = String(body?.area ?? '').trim();
      const bruto = String(body?.url ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'Dê um nome à ferramenta.' } };
      if (!AREAS.includes(area)) return { status: 400, body: { error: 'Escolha a área da ferramenta.' } };
      let url: string;
      try {
        const u = new URL(/^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('esquema');
        url = u.toString();
      } catch {
        return { status: 400, body: { error: 'O link não é um endereço válido.' } };
      }
      const agora = new Date().toISOString();
      if (body?.id != null && body.id !== '') {
        const id = Number(body.id);
        const r = await db.execute({
          sql: `UPDATE ferramenta_links SET area = ?, nome = ?, descricao = ?, url = ?, atualizado_em = ?
                WHERE id = ?`,
          args: [area, nome, descricao || null, url, agora, id],
        });
        if (!r.rowsAffected) return { status: 404, body: { error: 'Ferramenta não encontrada.' } };
        return { status: 200, body: { ok: true, id, url } };
      }
      // No fim da coluna: a mais nova entra depois das que já estavam.
      const r = await db.execute({
        sql: `INSERT INTO ferramenta_links (area, nome, descricao, url, ordem, criado_em, criado_por_id, criado_por_nome)
              VALUES (?,?,?,?, (SELECT COALESCE(MAX(ordem), -1) + 1 FROM ferramenta_links), ?,?,?)
              RETURNING id`,
        args: [area, nome, descricao || null, url, agora, autorId, autorNome],
      });
      return { status: 200, body: { ok: true, id: Number(r.rows[0]?.id ?? r.lastInsertRowid), url } };
    }

    if (action === 'excluir_ferramenta_link') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id ausente.' } };
      await db.execute({ sql: 'DELETE FROM ferramenta_links WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'excluir_segredo') {
      const id = String(body?.id ?? '').trim();
      if (!id) return { status: 400, body: { error: 'id ausente.' } };
      // Pessoal alheio não se exclui, nem se sabe que existe.
      const visivel = await segredoVisivel(db, id, usuario);
      if (!visivel) return { status: 404, body: { error: 'Segredo não encontrado.' } };
      await db.execute({ sql: 'DELETE FROM cofre_segredos WHERE id = ?', args: [id] });
      await registrarNoCofre(db, usuario, 'excluiu', { id, ...visivel });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'set_permissoes_papel') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;
      const papel = String(body?.papel ?? 'membro').trim().toLowerCase();
      if (papel !== 'membro') {
        return { status: 400, body: { error: 'Só o papel Membro tem matriz: Master e Admin fazem tudo por definição.' } };
      }
      const chaves = Array.isArray(body?.chaves) ? body.chaves.map((c: unknown) => String(c)) : [];
      const matriz = await salvarMatrizPapel(db, papel, chaves, usuario);
      return { status: 200, body: { ok: true, papel, ...matriz } };
    }

    // ── Gestão de usuários ───────────────────────────────────────────────────
    // Convite: o acesso de quem não é do domínio da casa começa aqui.
    //
    // Quem tem e-mail da casa entra sozinho, pelo Workspace. Para o resto - um
    // cliente, um parceiro, alguém com conta pessoal - a entrada só existe se a
    // linha estiver cadastrada antes, e é esta ação que a cria. A conferência
    // acontece no login (`usuarioConvidadoAtivo`), então tirar o acesso na lista
    // fecha a porta na entrada seguinte.
    if (action === 'convidar_usuario') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;

      const email = String(body?.email ?? '').trim().toLowerCase();
      const nome = String(body?.nome ?? '').trim();
      const papel = String(body?.papel ?? 'membro').trim().toLowerCase() as Papel;
      // A senha é opcional: sem ela, a pessoa entra pelo Google. Com ela, ganha
      // também a porta de e-mail e senha - que é a única saída para quem não
      // tem conta Google nenhuma.
      const senha = String(body?.senha ?? '');

      // Endereço exato, e nunca um domínio inteiro: convite é para uma pessoa.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { status: 400, body: { error: 'Escreva um e-mail válido.' } };
      }
      if (!nome) return { status: 400, body: { error: 'Escreva o nome de quem vai entrar.' } };
      if (!PAPEIS_ATRIBUIVEIS.includes(papel)) {
        return { status: 400, body: { error: `Papel inválido. Use ${PAPEIS_ATRIBUIVEIS.join(' ou ')}.` } };
      }
      if (senha && senha.length < SENHA_MINIMA) {
        return { status: 400, body: { error: `A senha precisa de ao menos ${SENHA_MINIMA} caracteres.` } };
      }
      const hash = senha ? await criarHashSenha(senha) : null;

      const ja = await db.execute({
        sql: 'SELECT id, ativo FROM usuarios WHERE email = ?', args: [email],
      });
      const linha = ja.rows[0] as Record<string, any> | undefined;
      const agora = new Date().toISOString();

      if (linha) {
        // Já existe. Ativa é conflito - a pessoa já entra, e criar de novo só
        // duplicaria a linha. Sem acesso, o convite devolve o acesso, que é o
        // que quem clicou está pedindo.
        if (Number(linha.ativo) === 1) {
          return { status: 409, body: { error: 'Esse e-mail já tem acesso ao portal.' } };
        }
        // Sem senha no corpo, a que existia continua valendo: reativar um
        // convite não é motivo para tirar a porta de quem já entrava por ela.
        await db.execute({
          sql: hash
            ? 'UPDATE usuarios SET nome = ?, papel = ?, ativo = 1, convidado = 1, senha_hash = ? WHERE id = ?'
            : 'UPDATE usuarios SET nome = ?, papel = ?, ativo = 1, convidado = 1 WHERE id = ?',
          args: hash ? [nome, papel, hash, String(linha.id)] : [nome, papel, String(linha.id)],
        });
      } else {
        await db.execute({
          sql: `INSERT INTO usuarios (id, email, nome, foto_url, papel, ativo, convidado, criado_em, ultimo_acesso, senha_hash)
                VALUES (?, ?, ?, NULL, ?, 1, 1, ?, NULL, ?)`,
          args: [randomUUID(), email, nome, papel, agora, hash],
        });
      }

      // Devolve a linha inteira: a tela põe a pessoa na lista sem recarregar.
      const criado = await db.execute({
        sql: `SELECT id, email, nome, foto_url, papel, ativo, convidado, criado_em, ultimo_acesso,
                     senha_hash IS NOT NULL AS tem_senha
              FROM usuarios WHERE email = ?`,
        args: [email],
      });
      const u = criado.rows[0] as Record<string, any>;
      return {
        status: 200,
        body: {
          usuario: {
            id: String(u.id),
            email: String(u.email),
            nome: String(u.nome),
            foto_url: u.foto_url != null ? String(u.foto_url) : null,
            papel: papelEfetivo(String(u.email), u.papel),
            ativo: Number(u.ativo) === 1,
            convidado: Number(u.convidado) === 1,
            tem_senha: Number(u.tem_senha) === 1,
            // Convite novo nunca nasce com a IA ligada.
            ia: false,
            criado_em: String(u.criado_em ?? ''),
            ultimo_acesso: u.ultimo_acesso != null ? String(u.ultimo_acesso) : null,
            sessoes_abertas: 0,
          },
        },
      };
    }

    // A senha de um convidado, depois do convite: definir, trocar ou tirar.
    //
    // Só de convidado. Quem tem e-mail da casa entra pelo Workspace, e dar a
    // ele uma senha seria abrir uma segunda porta para uma conta que já tem
    // dono - com a diferença de que essa porta não passa pelo 2FA da empresa.
    if (action === 'definir_senha_usuario') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;

      const alvoId = String(body?.usuario_id ?? '');
      const senha = String(body?.senha ?? '');
      if (!alvoId) return { status: 400, body: { error: 'Falta dizer de quem é a senha.' } };

      const r = await db.execute({
        sql: 'SELECT email, nome, convidado FROM usuarios WHERE id = ?', args: [alvoId],
      });
      const alvo = r.rows[0] as Record<string, any> | undefined;
      if (!alvo) return { status: 404, body: { error: 'Essa pessoa não está na lista.' } };
      if (Number(alvo.convidado) !== 1) {
        return { status: 400, body: { error: 'Só convidado entra por senha. Quem é da casa entra pelo Google.' } };
      }
      // Senha vazia tira a senha: a pessoa continua no portal, mas volta a
      // entrar só pelo Google.
      if (senha && senha.length < SENHA_MINIMA) {
        return { status: 400, body: { error: `A senha precisa de ao menos ${SENHA_MINIMA} caracteres.` } };
      }

      await db.execute({
        sql: 'UPDATE usuarios SET senha_hash = ? WHERE id = ?',
        args: [senha ? await criarHashSenha(senha) : null, alvoId],
      });
      // Trocar a senha derruba as sessões abertas daquela pessoa: senha nova com
      // sessão velha de pé não fecha porta nenhuma.
      await db.execute({ sql: 'DELETE FROM admin_sessions WHERE usuario_id = ?', args: [alvoId] });

      await registrarAuditoria(db, usuario,
        senha ? 'definir_senha_usuario' : 'remover_senha_usuario', String(alvo.email));
      return { status: 200, body: { ok: true, tem_senha: !!senha } };
    }

    // Manda para o convidado um link de criar a própria senha.
    //
    // O que viaja não é a senha: é um endereço com um token grande, que vale 24
    // horas e uma vez só. Senha escrita no corpo do e-mail fica na caixa de quem
    // recebe e no painel de quem envia, e continua valendo depois de vazar. Um
    // link morre no primeiro uso.
    //
    // A senha atual - se houver - continua valendo até a pessoa criar a nova:
    // derrubá-la aqui trancaria quem ainda não abriu o e-mail.
    if (action === 'enviar_link_senha') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;

      const alvoId = String(body?.usuario_id ?? '');
      if (!alvoId) return { status: 400, body: { error: 'Falta dizer para quem é a senha.' } };

      const r = await db.execute({
        sql: 'SELECT email, nome, ativo, convidado FROM usuarios WHERE id = ?', args: [alvoId],
      });
      const alvo = r.rows[0] as Record<string, any> | undefined;
      if (!alvo) return { status: 404, body: { error: 'Essa pessoa não está na lista.' } };
      if (Number(alvo.convidado) !== 1) {
        return { status: 400, body: { error: 'Só convidado entra por senha. Quem é da casa entra pelo Google.' } };
      }
      if (Number(alvo.ativo) !== 1) {
        return { status: 400, body: { error: 'Devolva o acesso antes de mandar uma senha.' } };
      }

      const token = await criarTokenSenha(db, alvoId, usuario?.email ?? null);
      const link = `${enderecoDoPortal()}/senha/${token}`;
      const envio = await notifyEmail(db, String(alvo.email), 'Crie sua senha do Portal Sheep',
        textoEmail(`Olá, ${String(alvo.nome)}. Você tem acesso ao Portal Sheep. Crie sua senha por este link:`)
        + botaoEmail('Criar minha senha', link)
        + notaEmail(`Se o botão não abrir, copie este endereço:<br><span style="word-break:break-all;color:#5B5B57">${esc(link)}</span>`)
        + notaEmail(`O link vale por 24 horas e só pode ser usado uma vez. Depois de criar a senha, entre com <strong>${esc(String(alvo.email))}</strong> em "Entrar com e-mail e senha".`),
        'convite_senha',
        {
          previa: 'Crie sua senha para entrar no Portal Sheep.',
          rodape: 'Você recebe este e-mail porque alguém da Sheep liberou seu acesso ao portal.',
        });

      if (!envio.ok) {
        // O convite fica sem valor prático: ninguém o recebeu. Some daqui para
        // não deixar link vivo que não chegou a lugar nenhum.
        await db.execute({
          sql: 'DELETE FROM senha_tokens WHERE usuario_id = ? AND usado_em IS NULL',
          args: [alvoId],
        });
        return { status: 400, body: { error: envio.erro ?? 'O e-mail não saiu.' } };
      }

      await registrarAuditoria(db, usuario, 'enviar_link_senha', String(alvo.email));
      return { status: 200, body: { ok: true, destino: String(alvo.email) } };
    }

    // Acesso à IA (o MCP do portal) de uma pessoa. Só admin, e vale também
    // para a própria conta: diferente do papel, ligar a IA em si mesmo não
    // tranca ninguém fora. Desligar não apaga as conexões, mas elas param na
    // hora: todo token é conferido contra esta marca a cada uso.
    if (action === 'set_usuario_ia') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;
      const alvoId = String(body?.usuario_id ?? '');
      if (!alvoId) return { status: 400, body: { error: 'usuario_id ausente.' } };
      const ia = body?.ia === true || body?.ia === 1 ? 1 : 0;
      const alvo = (await db.execute({
        sql: 'SELECT nome, email, ativo FROM usuarios WHERE id = ?', args: [alvoId],
      })).rows[0];
      if (!alvo) return { status: 404, body: { error: 'Usuário não encontrado.' } };
      // Só conta como mudança o que mudou de fato: é o que impede um clique
      // repetido de mandar o e-mail duas vezes.
      const res = await db.execute({
        sql: 'UPDATE usuarios SET mcp_habilitado = ? WHERE id = ? AND COALESCE(mcp_habilitado, 0) <> ?',
        args: [ia, alvoId, ia],
      });
      const corpo = { ok: true, usuario_id: alvoId, ia: ia === 1 };
      if (res.rowsAffected === 0) return { status: 200, body: corpo };
      const email = String(alvo.email);
      await registrarAuditoria(db, usuario, ia ? 'ligar_ia_usuario' : 'desligar_ia_usuario', email);
      // O passo a passo vai por e-mail para quem ganhou o acesso, e também no
      // WhatsApp de quem tem o número no cadastro. Quem ligou em si mesmo já
      // está na tela, e quem está sem acesso ao portal não tem onde entrar. O
      // aviso que falha não desfaz a liberação: a tela conta o que saiu.
      if (!ia || alvoId === usuario?.id || Number(alvo.ativo) !== 1) return { status: 200, body: corpo };
      const avisado = await avisarIaLiberada(db, { id: alvoId, nome: String(alvo.nome ?? ''), email }, usuario?.nome ?? null);
      return { status: 200, body: { ...corpo, avisado } };
    }

    // Token fixo para automação (o bot do WhatsApp): só quem tem o MCP gera, e
    // o valor volta uma vez só, nesta resposta.
    if (action === 'mcp_token_fixo') {
      if (!(await mcpHabilitado(db, usuario.id))) return comoAcaoInexistente(permissoes, method);
      const nome = String(body?.nome ?? '').trim() || 'Automação';
      const token = await emitirTokenFixo(db, usuario.id, nome);
      return { status: 200, body: { ok: true, token, nome } };
    }

    // O "sim" da tela de conectar: emite o código e devolve para onde voltar.
    if (action === 'mcp_autorizar' || action === 'mcp_desconectar') {
      if (!(await mcpHabilitado(db, usuario?.id))) return comoAcaoInexistente(permissoes, method);
      if (action === 'mcp_desconectar') {
        const ok = await desconectar(db, usuario!.id, Number(body?.id));
        return ok
          ? { status: 200, body: { ok: true } }
          : { status: 404, body: { error: 'Conexão não encontrada.' } };
      }
      try {
        const { pedido, clienteNome } = await conferirPedido(db, body?.pedido ?? {});
        const redirecionar = await emitirCodigo(db, usuario!.id, pedido, enderecoDoPortal());
        return { status: 200, body: { redirecionar, cliente: clienteNome } };
      } catch (err) {
        // `oauth` separa o pedido malformado da recusa de quem não tem o
        // MCP: a tela mostra o primeiro e, no segundo, só volta ao início.
        if (err instanceof ErroOAuth) return { status: 400, body: { error: err.message, oauth: true } };
        throw err;
      }
    }

    // O cadastro de varias pessoas de uma vez, para a planilha. Leitura que vai
    // por POST de proposito: e ele que deixa registro na auditoria, e aqui
    // importa saber quem levou os dados de quem. Os campos opcionais so vao com
    // a autorizacao da pessoa, como na ficha.
    if (action === 'exportar_cadastros') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;
      const ids = [...new Set((Array.isArray(body?.usuario_ids) ? body.usuario_ids : []).map(String))] as string[];
      if (!ids.length) return { status: 400, body: { error: 'Escolha ao menos uma pessoa.' } };
      if (ids.length > 500) return { status: 400, body: { error: 'São no máximo 500 pessoas por arquivo.' } };
      await garantirPrivacidade(db);
      const r = await db.execute({
        sql: `SELECT u.id, u.nome, u.email, u.papel, u.ativo, c.dados, c.atualizado_em
              FROM usuarios u LEFT JOIN usuarios_cadastro c ON c.usuario_id = u.id
              WHERE u.id IN (${ids.map(() => '?').join(',')})`,
        args: ids,
      });
      const pessoas = await Promise.all(r.rows.map(async l => {
        let dados: Record<string, string> = {};
        try { dados = JSON.parse(String(l.dados ?? '{}')); } catch { dados = {}; }
        return {
          id: String(l.id), nome: String(l.nome), email: String(l.email),
          papel: papelEfetivo(String(l.email), l.papel), ativo: Number(l.ativo) === 1,
          cadastro: semCamposNaoAutorizados(dados, await estadoDaPrivacidade(db, String(l.id))),
          atualizado_em: l.atualizado_em != null ? String(l.atualizado_em) : null,
        };
      }));
      // Na ordem pedida, que e a da tela.
      pessoas.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      return { status: 200, body: { pessoas } };
    }

    if (action === 'set_papel' || action === 'set_usuario_ativo') {
      if (!podeGerenciarUsuarios(usuario)) return NEGADO_USUARIOS;

      const alvoId = String(body?.usuario_id ?? '');
      if (!alvoId) return { status: 400, body: { error: 'usuario_id ausente.' } };

      const res = await db.execute({
        sql: 'SELECT id, email, nome, papel, ativo FROM usuarios WHERE id = ?',
        args: [alvoId],
      });
      const linha = res.rows[0] as Record<string, any> | undefined;
      if (!linha) return { status: 404, body: { error: 'Usuário não encontrado.' } };
      if (ehEmailAdmin(String(linha.email))) {
        return { status: 409, body: { error: 'A conta de administrador do sistema não pode ser alterada por aqui.' } };
      }

      if (action === 'set_papel') {
        const papel = String(body?.papel ?? '').trim().toLowerCase() as Papel;
        // `admin` não está na lista de propósito: esse nível vem do e-mail
        // fixado no servidor, não de um UPDATE.
        if (!PAPEIS_ATRIBUIVEIS.includes(papel)) {
          return { status: 400, body: { error: `Papel inválido. Use ${PAPEIS_ATRIBUIVEIS.join(' ou ')}.` } };
        }
        await db.execute({ sql: 'UPDATE usuarios SET papel = ? WHERE id = ?', args: [papel, alvoId] });
        return { status: 200, body: { ok: true, usuario_id: alvoId, papel } };
      }

      const ativo = body?.ativo === true || body?.ativo === 1 ? 1 : 0;
      await db.execute({ sql: 'UPDATE usuarios SET ativo = ? WHERE id = ?', args: [ativo, alvoId] });
      if (!ativo) {
        // Corta agora, não na próxima expiração: `getAdminSession` já recusa
        // sessão de inativo, mas apagar deixa o efeito imediato e visível na
        // contagem de sessões abertas da tela.
        await db.execute({ sql: 'DELETE FROM admin_sessions WHERE usuario_id = ?', args: [alvoId] });
      }
      return { status: 200, body: { ok: true, usuario_id: alvoId, ativo: ativo === 1 } };
    }

    // Persiste (upsert) o relatório DEPS de um alvo, ligado à oportunidade - fica
    // acessível no balão do cedente/sacado no card.
    if (action === 'save_oportunidade_deps') {
      const { oportunidade_id, alvo, nome, documento, norm, raw } = body;
      if (!oportunidade_id || (alvo !== 'ced' && alvo !== 'sac') || !norm) {
        return { status: 400, body: { error: 'Dados inválidos.' } };
      }
      await db.execute({ sql: 'DELETE FROM oportunidade_deps WHERE oportunidade_id = ? AND alvo = ?', args: [oportunidade_id, alvo] });
      await db.execute({
        sql: `INSERT INTO oportunidade_deps (oportunidade_id, alvo, nome, documento, norm_json, raw_json, criado_em) VALUES (?,?,?,?,?,?,?)`,
        args: [oportunidade_id, alvo, nome ?? null, documento ?? null, JSON.stringify(norm),
               raw ? JSON.stringify(raw) : null, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'move') {
      const { oportunidade_id, status_id } = body;
      const now = new Date().toISOString();
      const sc = await db.execute({ sql: 'SELECT nome FROM status_configs WHERE id = ?', args: [status_id] });
      const nome = String(sc.rows[0]?.nome ?? '');

      await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_id, autor_nome)
              VALUES (?, 'status_change', ?, ?, ?, ?, ?)`,
        args: [oportunidade_id, status_id, `Movido para ${nome}`, now, autorId, autorNome],
      });
      await marcarEdicao(db, 'oportunidades', oportunidade_id, autorId, autorNome, now);

      // Avisa por e-mail quem acompanha a etapa de destino
      {
        const inscritos = await emailsDosInscritos(db, 'status_notificacoes', { coluna: 'status_id', valor: status_id });
        if (inscritos.length > 0) {
          const s = (await db.execute({ sql: 'SELECT nome_contratado, cnpj_contratado, valor FROM oportunidades WHERE id = ?', args: [oportunidade_id] })).rows[0];
          const contratado = String(s?.nome_contratado ?? '-');
          const cnpj = String(s?.cnpj_contratado ?? '');
          const valor = String(s?.valor ?? '-');
          // Como a etapa de tarefa: vai para a fila e sai no resumo.
          await enfileirarAvisos(db, inscritos.map(d => d.email), {
            tipo: 'etapa_oportunidade',
            alvo: String(oportunidade_id),
            titulo: contratado,
            grupo: 'Funil',
            etapa: nome,
            detalhe: valor !== '-' ? `Valor ${valor}` : undefined,
            autor: autorNome,
            assunto: `Oportunidade movida para "${nome}"`,
            ficha: [
              ['Contratado', cnpj ? `${contratado} (${cnpj})` : contratado],
              ['Valor', valor],
              ['Etapa', nome],
            ],
            previa: `${contratado} - ${nome}`,
            rodape: `Você recebe este aviso porque acompanha a etapa "${nome}" do funil.`,
          });
        }
      }
      return { status: 200, body: { ok: true } };
    }

    if (action === 'comment') {
      const now = new Date().toISOString();
      const result = await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, descricao, parent_id, criado_em, autor_id, autor_nome)
              VALUES (?, 'comentario', ?, ?, ?, ?, ?)`,
        args: [body.oportunidade_id, body.texto, body.parent_id ?? null, now, autorId, autorNome],
      });
      if (body.texto) {
        // Os ids vêm da tela, que sabe quem foi escolhido na lista; o texto
        // continua sendo lido para os comentários antigos, escritos com
        // `@apelido` antes de a caixa passar a guardar o id.
        const marcados: string[] = Array.isArray(body?.mencoes)
          ? [...new Set<string>(body.mencoes.map((v: unknown) => String(v)))] : [];
        notifyMentions(body.texto, body.oportunidade_id, db, marcados)
          .catch(e => console.error('[mention-notify]', e));
        notifyStageMentions(body.texto, body.oportunidade_id, db).catch(e => console.error('[stage-notify]', e));
      }
      return {
        status: 200,
        body: { ok: true, id: Number(result.lastInsertRowid), criado_em: now, autor_id: autorId, autor_nome: autorNome },
      };
    }

    // Um relato do time: bug, ideia ou dúvida, mandado do menu lateral.
    //
    //  Não vira registro em tabela própria de propósito. O que se quer aqui é
    //  que alguém leia, e o e-mail já é lido todo dia - uma caixa de entrada
    //  nova dentro do portal seria mais um lugar para esquecer de olhar. E o
    //  `emails_enviados` guarda o texto de toda tentativa, então nem o envio
    //  que falhar some sem deixar rastro.
    if (action === 'reportar') {
      const texto = String(body?.texto ?? '').trim();
      if (!texto) return { status: 400, body: { error: 'Escreva o que você quer contar.' } };
      if (texto.length > 4000) {
        return { status: 400, body: { error: 'O relato passou de 4000 caracteres.' } };
      }
      // A urgência é a escala de prioridade da casa. Escolha fora da escala não
      // vira "sem urgência" caladamente: é recusada, porque o que chega no
      // e-mail vira fila de trabalho de alguém.
      const urgencia = String(body?.urgencia ?? '').trim();
      if (!URGENCIAS_DO_RELATO.includes(urgencia)) {
        return { status: 400, body: { error: 'Escolha a urgência.' } };
      }
      // O tipo separa a fila em duas leituras: o que quebrou e o que falta. Vem
      // de quem escreve porque e quem sabe - de fora, "o relatorio nao bate" e
      // "queria um relatorio novo" chegam com a mesma cara.
      const tipo = String(body?.tipo ?? '').trim();
      if (!TIPOS_DO_RELATO.includes(tipo)) {
        return { status: 400, body: { error: 'Diga se é um bug ou uma melhoria.' } };
      }
      // Os anexos são opcionais e vão até cinco. `print` continua aceito como um
      // anexo só: é o formato que o cartão mandava antes, e recusá-lo quebraria
      // uma aba aberta desde antes do deploy.
      const crus = Array.isArray(body?.anexos) ? body.anexos
        : (body?.print ? [body.print] : []);
      const conferidos = conferirAnexosDoRelato(crus);
      if (!conferidos.ok) return { status: 400, body: { error: conferidos.error } };
      const arquivos = conferidos.anexos;
      // Os mesmos arquivos, no formato que o e-mail pede.
      const anexos = arquivos.length
        ? arquivos.map(a => ({ filename: a.nome, content: a.base64 }))
        : undefined;
      // De onde veio, para quem lê não precisar perguntar "em que tela?".
      const de = String(body?.pagina ?? '').trim().slice(0, 80);
      const quem = autorNome ?? usuario?.email ?? 'Alguém';
      const agora = new Date().toISOString();

      // Grava PRIMEIRO. O e-mail é o aviso, não o registro: se o Resend recusar,
      // o relato continua existindo e aparece na fila do cartão. Ao contrário,
      // uma recusa apagaria o que a pessoa escreveu.
      const gravado = await db.execute({
        sql: `INSERT INTO reportes
                (texto, urgencia, tipo, pagina, autor_id, autor_nome, autor_email, criado_em)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [texto, urgencia, tipo, de || null, autorId, quem, usuario?.email ?? null, agora],
      });
      const id = Number(gravado.lastInsertRowid ?? 0);
      // Três anexos são três gravações ao mesmo tempo, e não uma fila.
      await Promise.all(arquivos.map(a => db.execute({
        sql: `INSERT INTO reporte_anexos (reporte_id, nome, tipo, tamanho, base64, criado_em)
              VALUES (?,?,?,?,?,?)`,
        args: [id, a.nome, a.tipo, Math.round(a.base64.length * 0.75), a.base64, agora],
      })));

      const r = await notifyEmail(
        db, emailAdmin(),
        // A urgência vai no assunto porque é nele que se faz a triagem de uma
        // caixa de entrada: dentro do corpo ela só aparece depois de abrir.
        `Portal: ${quem} reportou ${tipo === 'bug' ? 'um bug' : 'uma melhoria'} (${urgencia})`,
        fichaEmail([
          ['Quem', usuario?.email ? `${quem} (${usuario.email})` : quem],
          ['Onde', de],
          ['Tipo', tipo === 'bug' ? 'Bug' : 'Melhoria'],
          ['Urgência', urgencia],
        ])
        + citacaoEmail(texto)
        + (anexos ? notaEmail(anexos.length === 1
          ? 'O anexo vai junto.'
          : `Os ${anexos.length} anexos vão juntos.`) : ''),
        'reporte',
        {
          anexos,
          previa: texto,
          rodape: 'Você recebe este aviso porque é quem cuida do portal.',
        },
      );
      // Aviso que falhou não vira erro: o relato está registrado, e dizer "não
      // deu" depois de gravar seria mentira. O que a tela mostra é o aviso.
      return {
        status: 200,
        body: { ok: true, id, aviso: r.ok ? null : `Gravado, mas o e-mail não saiu: ${r.erro}` },
      };
    }

    // O andamento do relato. Só o dono do painel muda - a ação está marcada
    // `SO_ADMIN` -, e é por isso que a fila mostra o status a todo mundo sem
    // oferecer o campo a ninguém mais.
    // ── Banco de talentos ─────────────────────────────────────────────────────
    // O currículo lido pela IA, como rascunho da ficha. Não grava nada: quem
    // cadastra confere o que veio e só então manda `criar_talento_externo`.
    if (action === 'ler_curriculo') {
      const r = await lerCurriculo(db, body?.anexo ?? {});
      if (!r.ok) return { status: r.status, body: { error: r.erro } };
      return { status: 200, body: { ok: true, ...r.lido } };
    }

    // O candidato cadastrado à mão, com ou sem currículo lido. Devolve só o que
    // o servidor sabe sozinho - o id e a hora -; a linha a tela já montou com o
    // que a pessoa escreveu.
    if (action === 'criar_talento_externo') {
      const nome = String(body?.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'O nome é obrigatório.' } };
      const id = randomUUID();
      const agora = new Date().toISOString();
      // Lista fechada de campos, como no update: nome de coluna vindo do corpo
      // é porta aberta.
      const colunas = ['email', 'telefone', 'interesse', 'origem', 'observacoes', 'nascimento', 'sexo',
        'cidade', 'estado', 'uf', 'linkedin', 'github', 'modelo_trabalho', 'contratacao', 'resumo',
        'senioridade', 'tempo_experiencia', 'nivel_ingles', 'outro_idioma', 'regime_fiscal',
        'case_sucesso', 'indicado_por'];
      const cnpj = body?.possui_cnpj == null || body?.possui_cnpj === '' ? null : marca(body.possui_cnpj);
      const habilidades: { nome: string; tempo: string | null }[] = [];
      const vistas = new Set<string>();
      for (const h of Array.isArray(body?.habilidades) ? body.habilidades.slice(0, 40) : []) {
        const n = String(h?.nome ?? '').trim().slice(0, 60);
        if (!n || vistas.has(n.toLowerCase())) continue;
        vistas.add(n.toLowerCase());
        habilidades.push({ nome: n, tempo: texto(h?.tempo) });
      }
      await db.batch([
        {
          sql: `INSERT INTO talentos_externos
                (id, nome, situacao, possui_cnpj, candidatura_em, criado_em, criado_por_id, criado_por_nome,
                 ${colunas.join(', ')})
                VALUES (?, ?, 'novo', ?, ?, ?, ?, ?, ${colunas.map(() => '?').join(', ')})`,
          args: [id, nome, cnpj, agora, agora, autorId ?? null, autorNome ?? null,
            ...colunas.map(c => texto(body?.[c]))],
        },
        ...habilidades.map(h => ({
          sql: `INSERT OR IGNORE INTO talento_habilidades (tipo, pessoa_id, nome, tempo, nivel)
                VALUES ('externo', ?, ?, ?, NULL)`,
          args: [id, h.nome, h.tempo],
        })),
      ], 'write');
      return { status: 200, body: { ok: true, id, criado_em: agora } };
    }

    if (action === 'update_talento_externo') {
      // Lista fechada de campos: nome de coluna vindo do corpo é porta aberta.
      const campos = ['nome', 'email', 'telefone', 'foto_url', 'interesse', 'origem', 'situacao', 'observacoes'];
      const mudar = campos.filter(c => c in (body ?? {}));
      if (!body?.id || mudar.length === 0) return { status: 400, body: { error: 'Nada a gravar.' } };
      await db.execute({
        sql: `UPDATE talentos_externos SET ${mudar.map(c => `${c} = ?`).join(', ')} WHERE id = ?`,
        args: [...mudar.map(c => texto(body[c])), body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_talento_externo') {
      // As notas e as habilidades vão junto: sem a pessoa elas não têm de quem
      // falar, e ficariam apontando para um id que não existe mais.
      await db.execute({ sql: 'DELETE FROM talento_notas WHERE tipo = ? AND pessoa_id = ?', args: ['externo', String(body?.id)] });
      await db.execute({ sql: 'DELETE FROM talento_habilidades WHERE tipo = ? AND pessoa_id = ?', args: ['externo', String(body?.id)] });
      await db.execute({ sql: 'DELETE FROM talentos_externos WHERE id = ?', args: [body?.id] });
      return { status: 200, body: { ok: true } };
    }

    // Uma nota. Grava por cima da anterior: a avaliação é o retrato de agora, e
    // o que interessa guardar é quem deu a última e quando.
    /** Grava o retorno de uma conversa. Sempre uma linha nova: o retorno de
     *  ontem continua ali, e e ele que se le antes da proxima entrevista. */
    if (action === 'salvar_talento_feedback') {
      const tipo = body?.tipo === 'externo' ? 'externo' : 'interno';
      const pessoa = String(body?.pessoa_id ?? '');
      const texto = String(body?.texto ?? '').trim();
      if (!pessoa) return { status: 400, body: { error: 'Pessoa ausente.' } };
      if (!texto) return { status: 400, body: { error: 'Escreva o que a conversa mostrou.' } };
      const agora = new Date().toISOString();
      const r = await db.execute({
        sql: `INSERT INTO talento_feedbacks (tipo, pessoa_id, texto, autor_id, autor_nome, criado_em)
              VALUES (?,?,?,?,?,?)`,
        args: [tipo, pessoa, texto.slice(0, 8000), autorId ?? null, autorNome ?? 'Alguém', agora],
      });
      return {
        status: 200,
        body: {
          ok: true,
          feedback: {
            id: Number(r.lastInsertRowid), texto: texto.slice(0, 8000),
            autor_id: autorId ?? null, autor_nome: autorNome ?? 'Alguém', criado_em: agora,
          },
        },
      };
    }

    /** Tira um retorno da lista. So quem escreveu: apagar a leitura de outra
     *  pessoa sobre uma entrevista seria reescrever o que ela viu. */
    if (action === 'excluir_talento_feedback') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const dono = await db.execute({
        sql: 'SELECT autor_id FROM talento_feedbacks WHERE id = ?', args: [id],
      });
      if (!dono.rows[0]) return { status: 404, body: { error: 'Retorno não encontrado.' } };
      if (String(dono.rows[0].autor_id ?? '') !== String(autorId ?? '')) {
        return { status: 403, body: { error: 'Só quem escreveu pode apagar este retorno.' } };
      }
      await db.execute({ sql: 'DELETE FROM talento_feedbacks WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'salvar_talento_nota') {
      const tipo = body?.tipo === 'externo' ? 'externo' : 'interno';
      const pessoa = String(body?.pessoa_id ?? '');
      const comp = Number(body?.competencia_id);
      // `Number(null)` é zero, e `Number('')` também: nota ausente viraria nota
      // zero, que é uma avaliação péssima em vez de avaliação nenhuma. Só número
      // ou texto com número passam daqui.
      const cru = body?.nota;
      const bruta = typeof cru === 'number'
        ? cru
        : (typeof cru === 'string' && cru.trim() !== '' ? Number(cru) : NaN);
      if (!pessoa || !Number.isFinite(comp)) return { status: 400, body: { error: 'Pessoa ou competência ausente.' } };
      // Nota fora da escala é erro de quem chamou, e não valor a guardar.
      if (!Number.isFinite(bruta) || bruta < 1 || bruta > 10) {
        return { status: 400, body: { error: 'A nota vai de 1 a 10.' } };
      }
      const nota = Math.round(bruta);
      const agora = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO talento_notas
              (tipo, pessoa_id, competencia_id, nota, atualizado_em, atualizado_por_id, atualizado_por_nome)
              VALUES (?,?,?,?,?,?,?)
              ON CONFLICT (tipo, pessoa_id, competencia_id)
              DO UPDATE SET nota = excluded.nota,
                            atualizado_em = excluded.atualizado_em,
                            atualizado_por_id = excluded.atualizado_por_id,
                            atualizado_por_nome = excluded.atualizado_por_nome`,
        args: [tipo, pessoa, comp, nota, agora, autorId ?? null, autorNome ?? null],
      });
      return { status: 200, body: { ok: true, nota, atualizado_em: agora, atualizado_por_nome: autorNome ?? null } };
    }

    if (action === 'set_reporte_status') {
      const status = String(body?.status ?? '');
      if (!STATUS_DO_RELATO.includes(status)) {
        return { status: 400, body: { error: 'Status desconhecido.' } };
      }
      const r = await db.execute({
        sql: 'UPDATE reportes SET status = ? WHERE id = ?',
        args: [status, body?.id],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Relato não encontrado.' } };

      // A nota é gravada mesmo quando o e-mail não vai. Ela é registro do
      // chamado, e não texto do aviso: decidir não avisar agora não apaga o
      // motivo da mudança, que é o que alguém vai procurar daqui a um mês.
      const comentario = String(body?.comentario ?? '').trim().slice(0, 2000);
      const agoraNota = new Date().toISOString();
      if (comentario) {
        await db.execute({
          sql: `INSERT INTO reporte_notas (reporte_id, texto, status, autor_id, autor_nome, criado_em)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [body?.id, comentario, status, autorId ?? null, autorNome ?? 'alguém do time', agoraNota],
        });
      }

      // Avisar quem reportou é escolha de quem mexeu no status, e vem no corpo:
      // nem toda mudança merece um e-mail - passar de Aberto para Em análise no
      // meio da triagem não é notícia, e resolver é.
      if (!body?.avisar) return { status: 200, body: { ok: true, nota: comentario ? { texto: comentario, status, autor_nome: autorNome ?? 'alguém do time', criado_em: agoraNota } : null } };

      const linha = (await db.execute({
        sql: 'SELECT texto, urgencia, pagina, autor_nome, autor_email FROM reportes WHERE id = ?',
        args: [body?.id],
      })).rows[0];
      const para = String(linha?.autor_email ?? '').trim();
      // Sem e-mail não há para quem mandar - e o status já mudou, então isso é
      // aviso, e não erro.
      const notaGravada = comentario
        ? { texto: comentario, status, autor_nome: autorNome ?? 'alguém do time', criado_em: agoraNota }
        : null;
      if (!para) {
        return { status: 200, body: { ok: true, nota: notaGravada, aviso: 'O status mudou, mas o relato não tem o e-mail de quem reportou.' } };
      }

      const rotulo = ROTULO_DO_STATUS[status] ?? status;
      const texto = String(linha?.texto ?? '');
      const envio = await notifyEmail(
        db, para,
        `Seu chamado está "${rotulo}"`,
        fichaEmail([
          ['Andamento', rotulo],
          ['Urgência', String(linha?.urgencia ?? '')],
          ['Onde', String(linha?.pagina ?? '')],
        ])
        + citacaoEmail(texto)
        // O recado de quem mexeu, quando houver. Vem depois do relato, e com
        // rótulo: sem ele as duas citações seriam duas caixas iguais, e quem lê
        // não saberia qual é a própria frase e qual é a resposta.
        + (comentario
          ? textoEmail(`${autorNome ?? 'Quem cuidou'} escreveu:`) + citacaoEmail(comentario)
          : '')
        + notaEmail(`Quem mudou: ${esc(autorNome ?? 'alguém do time')}.`),
        'reporte_status',
        {
          previa: comentario || `Agora está ${rotulo.toLowerCase()}.`,
          rodape: 'Você recebe este aviso porque foi você quem reportou isso.',
        },
      );
      return {
        status: 200,
        body: {
          ok: true,
          nota: notaGravada,
          aviso: envio.ok ? null : `O status mudou, mas o e-mail não saiu: ${envio.erro}`,
        },
      };
    }

    // Reclassificar. Existe porque quem escreve nem sempre acerta de primeira -
    // "o filtro nao traz nada" pode ser defeito ou pode ser campo que nunca
    // existiu -, e porque a fila herdou chamados sem tipo nenhum.
    //
    // Sem e-mail, ao contrario da mudanca de andamento: trocar a gaveta de um
    // chamado nao muda nada para quem reportou, e aviso que nao diz respeito a
    // ninguem e o que faz as pessoas pararem de ler os que dizem.
    if (action === 'set_reporte_tipo') {
      const tipo = String(body?.tipo ?? '');
      if (!TIPOS_DO_RELATO.includes(tipo)) {
        return { status: 400, body: { error: 'Tipo desconhecido.' } };
      }
      const r = await db.execute({
        sql: 'UPDATE reportes SET tipo = ? WHERE id = ?',
        args: [tipo, body?.id],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Relato não encontrado.' } };
      return { status: 200, body: { ok: true } };
    }

    /**
     * Corrigir o proprio chamado.
     *
     * Texto e urgencia, e mais nada: o tipo e triagem, e triagem e de quem
     * cuida da fila - por isso ele nao entra aqui nem quando quem pede e o
     * autor. O andamento, pelo mesmo motivo, tambem nao.
     *
     * A dona do chamado e conferida contra o banco, e nao contra o que o corpo
     * do pedido diz: quem chama a acao escolhe o `id`, e so isso.
     */
    if (action === 'editar_reporte') {
      const linha = (await db.execute({
        sql: 'SELECT autor_id, autor_email FROM reportes WHERE id = ?',
        args: [body?.id],
      })).rows[0];
      if (!linha) return { status: 404, body: { error: 'Relato não encontrado.' } };
      if (!ehDonoDoRelato(linha, usuario)) {
        return { status: 403, body: { error: 'Só quem reportou pode editar este chamado.' } };
      }
      const texto = String(body?.texto ?? '').trim();
      if (!texto) return { status: 400, body: { error: 'Escreva o que você quer contar.' } };
      if (texto.length > 4000) {
        return { status: 400, body: { error: 'O relato passou de 4000 caracteres.' } };
      }
      const urgencia = String(body?.urgencia ?? '').trim();
      if (!URGENCIAS_DO_RELATO.includes(urgencia)) {
        return { status: 400, body: { error: 'Escolha a urgência.' } };
      }
      await db.execute({
        sql: 'UPDATE reportes SET texto = ?, urgencia = ? WHERE id = ?',
        args: [texto, urgencia, body?.id],
      });
      return { status: 200, body: { ok: true } };
    }

    /**
     * Apagar o proprio chamado.
     *
     * Some de vez, com os anexos e as notas junto - e por isso e do autor, e de
     * mais ninguem. Quem cuida da fila tem o `Descartado`, que diz "olhei e nao
     * vai ser feito" sem apagar o que a pessoa escreveu.
     */
    if (action === 'excluir_reporte') {
      const linha = (await db.execute({
        sql: 'SELECT autor_id, autor_email FROM reportes WHERE id = ?',
        args: [body?.id],
      })).rows[0];
      if (!linha) return { status: 404, body: { error: 'Relato não encontrado.' } };
      if (!ehDonoDoRelato(linha, usuario)) {
        return { status: 403, body: { error: 'Só quem reportou pode excluir este chamado.' } };
      }
      // Os filhos primeiro: a tabela nao tem cascata, e anexo orfao continuaria
      // ocupando o banco com um base64 que ninguem mais alcanca.
      await db.execute({ sql: 'DELETE FROM reporte_anexos WHERE reporte_id = ?', args: [body?.id] });
      await db.execute({ sql: 'DELETE FROM reporte_notas WHERE reporte_id = ?', args: [body?.id] });
      await db.execute({ sql: 'DELETE FROM reportes WHERE id = ?', args: [body?.id] });
      return { status: 200, body: { ok: true } };
    }

    /**
     * Reabrir o proprio chamado.
     *
     * So a partir de `resolvido`, e so pelo autor. Reabrir de `descartado`
     * seria discutir uma decisao que alguem tomou, e isso se faz falando com a
     * pessoa; reabrir de `aberto` ou `em_analise` nao quer dizer nada, porque
     * ele ja esta na fila.
     *
     * O motivo e obrigatorio. Reabrir sem dizer por que devolve para a fila um
     * chamado que ja tinha sido dado como feito, e quem cuida dela precisa
     * saber o que continua faltando - senao a unica coisa que chega e "voltou".
     */
    if (action === 'reabrir_reporte') {
      const linha = (await db.execute({
        sql: 'SELECT texto, urgencia, pagina, status, autor_id, autor_nome, autor_email FROM reportes WHERE id = ?',
        args: [body?.id],
      })).rows[0];
      if (!linha) return { status: 404, body: { error: 'Relato não encontrado.' } };
      if (!ehDonoDoRelato(linha, usuario)) {
        return { status: 403, body: { error: 'Só quem reportou pode reabrir este chamado.' } };
      }
      if (String(linha.status ?? '') !== 'resolvido') {
        return { status: 400, body: { error: 'Só dá para reabrir um chamado que está resolvido.' } };
      }
      const motivo = String(body?.comentario ?? '').trim().slice(0, 2000);
      if (!motivo) {
        return { status: 400, body: { error: 'Diga o que continua faltando.' } };
      }
      const agora = new Date().toISOString();
      await db.execute({
        sql: `UPDATE reportes SET status = 'aberto', reaberto_em = ? WHERE id = ?`,
        args: [agora, body?.id],
      });
      // O motivo entra como nota do chamado, na mesma lista em que moram os
      // recados de quem mudou o andamento: e a historia dele, em ordem.
      await db.execute({
        sql: `INSERT INTO reporte_notas (reporte_id, texto, status, autor_id, autor_nome, criado_em)
              VALUES (?, ?, 'aberto', ?, ?, ?)`,
        args: [body?.id, motivo, autorId ?? null, autorNome ?? 'quem reportou', agora],
      });

      // O aviso vai para quem cuida da fila, e nao para quem reabriu: quem
      // reabriu acabou de fazer isso, e nao precisa ser informado do proprio
      // gesto. Falhar no e-mail nao desfaz a reabertura - ela ja esta gravada.
      const quem = autorNome ?? usuario?.email ?? 'Quem reportou';
      const envio = await notifyEmail(
        db, emailAdmin(),
        `Portal: ${quem} reabriu um chamado`,
        fichaEmail([
          ['Quem reabriu', usuario?.email ? `${quem} (${usuario.email})` : quem],
          ['Onde', String(linha.pagina ?? '')],
          ['Urgência', String(linha.urgencia ?? '')],
        ])
        + citacaoEmail(String(linha.texto ?? ''))
        + textoEmail('Motivo da reabertura:')
        + citacaoEmail(motivo),
        'reporte_status',
        {
          previa: motivo,
          rodape: 'Você recebe este aviso porque é quem cuida do portal.',
        },
      );
      return {
        status: 200,
        body: {
          ok: true,
          reaberto_em: agora,
          aviso: envio.ok ? null : `O chamado voltou para a fila, mas o e-mail não saiu: ${envio.erro}`,
        },
      };
    }

    /**
     * Marca aviso como lido. Um, ou os que estao na tela de quem clicou em
     * "marcar todas".
     *
     * As chaves vem da tela de proposito: marcar tudo e dizer "vi o que voce me
     * mostrou", e nao "vi o que existir no banco neste instante". O que chegou
     * enquanto a gaveta estava aberta continua por ler, que e o certo.
     */
    if (action === 'marcar_inbox_lido') {
      const chaves = chavesDoInbox(body);
      if (!chaves.length) return { status: 400, body: { error: 'Nenhum aviso para marcar.' } };
      if (chaves.length > 200) return { status: 400, body: { error: 'Avisos demais de uma vez.' } };

      const agora = new Date().toISOString();
      await db.batch(chaves.map(chave => ({
        sql: `INSERT INTO inbox_lidos (usuario_id, chave, lido_em) VALUES (?,?,?)
              ON CONFLICT(usuario_id, chave) DO NOTHING`,
        args: [usuario.id, chave, agora],
      })));
      return { status: 200, body: { ok: true, lidas: chaves.length } };
    }

    /**
     * Tira avisos da gaveta. Um, ou todos os que estao na tela.
     *
     * Limpar e decisao de quem olha, e a unica forma de um aviso sair do inbox:
     * atrelar a reuniao e resolver o chamado mudam a linha, nao a tiram. O
     * limpo tambem vale como lido - nao faz sentido guardar "por ler" o que a
     * pessoa mandou embora.
     */
    if (action === 'limpar_inbox') {
      const chaves = chavesDoInbox(body);
      if (!chaves.length) return { status: 400, body: { error: 'Nenhum aviso para limpar.' } };
      if (chaves.length > 200) return { status: 400, body: { error: 'Avisos demais de uma vez.' } };

      const agora = new Date().toISOString();
      await db.batch(chaves.map(chave => ({
        sql: `INSERT INTO inbox_lidos (usuario_id, chave, lido_em, limpo_em) VALUES (?,?,?,?)
              ON CONFLICT(usuario_id, chave) DO UPDATE SET limpo_em = excluded.limpo_em`,
        args: [usuario.id, chave, agora, agora],
      })));
      return { status: 200, body: { ok: true, limpas: chaves.length } };
    }

    /**
     * Registra que um contrato saiu do gerador.
     *
     * O documento e montado no navegador - o .docx e o PDF sao escritos la, e
     * nunca passam por aqui. O que sobe e o que a tela preencheu, que e o que
     * o modelo precisa para gerar o mesmo documento outra vez.
     */
    /**
     * A proposta acabou de sair do gerador, e o lead dela passa a saber.
     *
     * O lead e obrigatorio: toda proposta tem um card no funil, e e la que a
     * casa acompanha o que foi mandado para quem. Os campos vao junto porque sao
     * eles que montam a apresentacao de novo - no chip do card e no historico.
     */
    /**
     * Uma proposta do histórico, editada e gravada de volta.
     *
     * Pelo id, e não pela chave como o registro: a edição pode trocar o
     * subtítulo, e pela chave ela viraria uma segunda proposta em vez de
     * regravar a que foi aberta. A chave é recalculada, e se ela já for de
     * outra proposta da mesma oportunidade a gravação é recusada - duas linhas
     * com a mesma chave seriam a mesma proposta contada duas vezes.
     */
    if (action === 'atualizar_proposta') {
      const id = Number(body?.id);
      const oportunidadeId = String(body?.oportunidade_id ?? '').trim();
      const cliente = String(body?.cliente ?? '').trim().slice(0, 200);
      const subtitulo = String(body?.subtitulo ?? '').trim().slice(0, 300);
      const dados = body?.dados;
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      if (!oportunidadeId) {
        return { status: 400, body: { error: 'Escolha a oportunidade a que esta proposta pertence.' } };
      }
      if (!cliente || !subtitulo || !dados || typeof dados !== 'object') {
        return { status: 400, body: { error: 'Proposta sem dados para gravar.' } };
      }
      const texto = JSON.stringify(dados);
      if (texto.length > 200000) {
        return { status: 413, body: { error: 'Os dados desta proposta não cabem no histórico.' } };
      }
      const [existe, op] = await Promise.all([
        db.execute({
          sql: 'SELECT id, oportunidade_id, subtitulo, chave FROM propostas_geradas WHERE id = ?', args: [id],
        }),
        db.execute({
          sql: 'SELECT id FROM oportunidades WHERE id = ? AND deleted_at IS NULL', args: [oportunidadeId],
        }),
      ]);
      if (!existe.rows[0]) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      if (!op.rows[0]) return { status: 404, body: { error: 'A oportunidade escolhida não está mais no funil.' } };
      // A mesma oportunidade e o mesmo subtítulo: a chave fica a que a linha já
      // tem. É o que deixa editar uma versão salva "como nova" - ela divide o
      // subtítulo com a original, e recalcular a chave a faria esbarrar nela.
      const atual = existe.rows[0];
      const mesmaIdentidade = String(atual.oportunidade_id) === oportunidadeId
        && String(atual.subtitulo).toLocaleLowerCase('pt-BR') === subtitulo.toLocaleLowerCase('pt-BR');
      const chave = mesmaIdentidade
        ? String(atual.chave)
        : `${oportunidadeId}|${subtitulo.toLocaleLowerCase('pt-BR')}`;
      const outra = mesmaIdentidade ? { rows: [] as unknown[] } : await db.execute({
        sql: 'SELECT id FROM propostas_geradas WHERE chave = ? AND id <> ?', args: [chave, id],
      });
      if (outra.rows[0]) {
        return {
          status: 409,
          body: { error: 'Já existe outra proposta com este subtítulo para esta oportunidade. Troque o subtítulo.' },
        };
      }
      const agora = new Date().toISOString();
      const slides = Number(body?.slides);
      await db.execute({
        sql: `UPDATE propostas_geradas
              SET oportunidade_id = ?, cliente = ?, subtitulo = ?, chave = ?, dados = ?,
                  slides = COALESCE(?, slides), rascunho = ?, autor_id = ?, autor_nome = ?,
                  atualizado_em = ?
              WHERE id = ?`,
        args: [
          oportunidadeId, cliente, subtitulo, chave, texto,
          Number.isFinite(slides) ? slides : null,
          // Guardar como rascunho mantém a marca; gerar o PDF a tira, que é o
          // que faz o rascunho virar proposta.
          marca(body?.rascunho),
          autorId ?? null, autorNome ?? 'alguém do time', agora, id,
        ],
      });
      return { status: 200, body: { ok: true, id, atualizado_em: agora } };
    }

    /**
     * Uma proposta do histórico, editada e guardada como uma proposta nova, ao
     * lado da original. É a saída de quem mexeu e quer poder voltar atrás: a
     * versão de antes continua no histórico, intacta.
     *
     * A chave ganha um sufixo próprio. Sem ele a cópia - que quase sempre
     * mantém o subtítulo - bateria na chave da original e a sobrescreveria,
     * que é justamente o que esta ação existe para evitar.
     */
    if (action === 'salvar_proposta_como_nova') {
      const oportunidadeId = String(body?.oportunidade_id ?? '').trim();
      const cliente = String(body?.cliente ?? '').trim().slice(0, 200);
      const subtitulo = String(body?.subtitulo ?? '').trim().slice(0, 300);
      const dados = body?.dados;
      // A única proposta sem oportunidade é a conversão de uma proposta de
      // fora que também não tinha: ela herda o vazio da original, e a
      // oportunidade é escolhida depois, ao editar no gerador.
      let semOportunidade = false;
      if (!oportunidadeId) {
        const origemDe = Number(body?.origem_de);
        const original = Number.isFinite(origemDe) && origemDe > 0
          ? (await db.execute({
            sql: 'SELECT externa, oportunidade_id FROM propostas_geradas WHERE id = ?', args: [origemDe],
          })).rows[0]
          : undefined;
        semOportunidade = Number(original?.externa) === 1 && !String(original?.oportunidade_id ?? '');
        if (!semOportunidade) {
          return { status: 400, body: { error: 'Escolha a oportunidade a que esta proposta pertence.' } };
        }
      }
      if (!cliente || !subtitulo || !dados || typeof dados !== 'object') {
        return { status: 400, body: { error: 'Proposta sem dados para gravar.' } };
      }
      if (!semOportunidade) {
        const op = await db.execute({
          sql: 'SELECT id FROM oportunidades WHERE id = ? AND deleted_at IS NULL', args: [oportunidadeId],
        });
        if (!op.rows[0]) return { status: 404, body: { error: 'A oportunidade escolhida não está mais no funil.' } };
      }
      const texto = JSON.stringify(dados);
      if (texto.length > 200000) {
        return { status: 413, body: { error: 'Os dados desta proposta não cabem no histórico.' } };
      }
      const agora = new Date().toISOString();
      const chave = `${oportunidadeId}|${subtitulo.toLocaleLowerCase('pt-BR')}|${randomUUID()}`;
      const slides = Number(body?.slides);
      // De qual proposta esta cópia saiu. Com ela, a cópia entra na família da
      // original como a versão seguinte, e o histórico as mostra juntas; sem
      // ela - uma proposta salva assim antes de as versões existirem -, a linha
      // nasce principal, como era.
      const veioDe = Number(body?.origem_de);
      const familia = Number.isFinite(veioDe) && veioDe > 0 ? await familiaDaProposta(veioDe) : null;
      const r = await db.execute({
        sql: `INSERT INTO propostas_geradas
                (oportunidade_id, cliente, subtitulo, chave, dados, slides, rascunho, origem_id,
                 versao, autor_id, autor_nome, criado_em, atualizado_em)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
              RETURNING id, versao, criado_em, atualizado_em`,
        args: [
          oportunidadeId, cliente, subtitulo, chave, texto,
          Number.isFinite(slides) ? slides : null, marca(body?.rascunho),
          familia?.raiz ?? null, familia?.proxima ?? 1,
          autorId ?? null, autorNome ?? 'alguém do time', agora, agora,
        ],
      });
      const linha = r.rows[0];
      return {
        status: 200,
        body: {
          ok: true, id: Number(linha?.id ?? 0),
          origem_id: familia?.raiz ?? null, versao: Number(linha?.versao ?? 1),
          criado_em: String(linha?.criado_em ?? agora), atualizado_em: String(linha?.atualizado_em ?? agora),
        },
      };
    }

    /**
     * Uma versão nova a partir de uma proposta do histórico: a cópia nasce com
     * tudo o que a de origem tem e segue a vida dela própria, editada e apagada
     * sem tocar na original.
     *
     * Nasce rascunho de propósito. Ela ainda não foi para ninguém, e sem a
     * marca o funil anunciaria como entregue uma proposta que acabou de ser
     * duplicada. Gerar o PDF dela tira a marca, como em qualquer outra.
     */
    if (action === 'criar_versao_proposta') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: `SELECT id, oportunidade_id, cliente, subtitulo, dados, slides, externa
              FROM propostas_geradas WHERE id = ?`,
        args: [id],
      });
      const base = r.rows[0];
      if (!base) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      // Copiar um arquivo não faz versão nenhuma: a versão da proposta de fora
      // é o arquivo novo, subido por `criar_proposta_externa`.
      if (Number(base.externa) === 1) {
        return { status: 400, body: { error: 'Esta proposta veio de fora: a versão nova sobe como arquivo.' } };
      }
      const familia = await familiaDaProposta(id);
      if (!familia) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      const oportunidadeId = String(base.oportunidade_id);
      const subtitulo = String(base.subtitulo);
      const agora = new Date().toISOString();
      // A chave ganha um sufixo próprio: a versão divide o subtítulo com a
      // original, e a chave sem sufixo bateria na dela.
      const chave = `${oportunidadeId}|${subtitulo.toLocaleLowerCase('pt-BR')}|${randomUUID()}`;
      const nova = await db.execute({
        sql: `INSERT INTO propostas_geradas
                (oportunidade_id, cliente, subtitulo, chave, dados, slides, rascunho, origem_id,
                 versao, autor_id, autor_nome, criado_em, atualizado_em)
              VALUES (?,?,?,?,?,?,1,?,?,?,?,?,?)
              RETURNING id, versao, criado_em, atualizado_em`,
        args: [
          oportunidadeId, String(base.cliente), subtitulo, chave, String(base.dados),
          base.slides == null ? null : Number(base.slides),
          familia.raiz, familia.proxima,
          autorId ?? null, autorNome ?? 'alguém do time', agora, agora,
        ],
      });
      const linha = nova.rows[0];
      return {
        status: 200,
        body: {
          ok: true, id: Number(linha?.id ?? 0), origem_id: familia.raiz,
          versao: Number(linha?.versao ?? familia.proxima),
          criado_em: String(linha?.criado_em ?? agora), atualizado_em: String(linha?.atualizado_em ?? agora),
        },
      };
    }

    /**
     * Uma parte do arquivo de uma proposta que está subindo. As partes chegam
     * em paralelo, antes de a proposta existir; mandar a mesma de novo grava
     * por cima, que é o que torna a nova tentativa segura.
     */
    if (action === 'enviar_parte_proposta') {
      const envio = String(body?.envio ?? '');
      const ordem = Number(body?.ordem);
      const base64 = String(body?.base64 ?? '');
      if (!idDeEnvio(envio) || !Number.isInteger(ordem) || ordem < 0 || ordem >= MAX_PARTES_DA_PROPOSTA) {
        return { status: 400, body: { error: 'Parte inválida.' } };
      }
      if (!base64 || base64.length > LETRAS_POR_PARTE || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
        return { status: 400, body: { error: 'Esta parte do arquivo chegou estragada.' } };
      }
      // Um envio que já virou proposta está fechado: sem isto, quem soubesse o
      // id trocaria o arquivo de uma proposta que já foi para o cliente.
      const usado = await db.execute({
        sql: 'SELECT 1 FROM propostas_geradas WHERE arquivo_envio = ? LIMIT 1', args: [envio],
      });
      if (usado.rows[0]) return { status: 409, body: { error: 'Este envio já foi concluído.' } };
      await db.execute({
        sql: `INSERT OR REPLACE INTO proposta_arquivo_partes (envio, ordem, base64, criado_em)
              VALUES (?, ?, ?, ?)`,
        args: [envio, ordem, base64, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true } };
    }

    /**
     * O título e o cliente de uma proposta que acabou de subir, lidos pela IA
     * no arquivo. A gaveta pede isto logo depois da subida: o nome da proposta
     * vem dela, e não de quem sobe.
     */
    if (action === 'ler_proposta_externa') {
      const envio = String(body?.envio ?? '');
      const partes = Number(body?.partes);
      if (!idDeEnvio(envio) || !Number.isInteger(partes) || partes < 1 || partes > MAX_PARTES_DA_PROPOSTA) {
        return { status: 400, body: { error: 'Envio inválido.' } };
      }
      const r = await lerTituloDoArquivo(db, envio, partes,
        String(body?.arquivo_nome ?? 'proposta').slice(0, 200), String(body?.arquivo_tipo ?? '').slice(0, 150));
      if (!r.ok) return { status: r.status, body: { error: r.erro } };
      return { status: 200, body: { ok: true, titulo: r.titulo, cliente: r.cliente } };
    }

    /**
     * A proposta feita fora do gerador, com o arquivo já inteiro aqui.
     *
     * Ela entra no histórico como as outras - presa a uma oportunidade, com
     * versão e link público -, e não como rascunho: quem sobe um arquivo pronto
     * está registrando o que foi para o cliente. Com `origem_id`, é a versão
     * nova de uma proposta que já existe, e herda a oportunidade dela.
     */
    if (action === 'criar_proposta_externa') {
      const envio = String(body?.envio ?? '');
      const partes = Number(body?.partes);
      const cliente = String(body?.cliente ?? '').trim().slice(0, 200);
      const subtitulo = String(body?.subtitulo ?? '').trim().slice(0, 300);
      const nome = String(body?.arquivo_nome ?? '').trim().slice(0, 200) || 'proposta';
      const tipo = String(body?.arquivo_tipo ?? '').trim().slice(0, 150) || 'application/octet-stream';
      const tamanho = Math.max(0, Math.round(Number(body?.arquivo_tamanho) || 0));
      if (!idDeEnvio(envio) || !Number.isInteger(partes) || partes < 1 || partes > MAX_PARTES_DA_PROPOSTA) {
        return { status: 400, body: { error: 'Envio inválido.' } };
      }
      if (!cliente || !subtitulo) {
        return { status: 400, body: { error: 'A proposta precisa do cliente e do subtítulo.' } };
      }
      let oportunidadeId = String(body?.oportunidade_id ?? '').trim();
      let familia: { raiz: number; proxima: number } | null = null;
      const origem = Number(body?.origem_id);
      if (Number.isFinite(origem) && origem > 0) {
        familia = await familiaDaProposta(origem);
        if (!familia) return { status: 404, body: { error: 'A proposta de origem não existe mais.' } };
        const raiz = await db.execute({
          sql: 'SELECT oportunidade_id FROM propostas_geradas WHERE id = ?', args: [familia.raiz],
        });
        oportunidadeId = String(raiz.rows[0]?.oportunidade_id ?? oportunidadeId);
      }
      // A oportunidade é opcional aqui: a proposta feita fora pode chegar antes
      // de o lead existir no funil. Sem ela, a linha guarda vazio, e o chip do
      // card simplesmente não aparece.
      if (oportunidadeId) {
        const lead = await db.execute({
          sql: 'SELECT 1 FROM oportunidades WHERE id = ? AND deleted_at IS NULL', args: [oportunidadeId],
        });
        if (!lead.rows[0]) return { status: 404, body: { error: 'A oportunidade não existe mais.' } };
      }
      // O arquivo tem de estar inteiro, da primeira à última parte. Faltando
      // uma, a proposta abriria quebrada na mesa do cliente.
      const chegou = await db.execute({
        sql: `SELECT COUNT(*) AS n, MIN(ordem) AS menor, MAX(ordem) AS maior
              FROM proposta_arquivo_partes WHERE envio = ?`,
        args: [envio],
      });
      const c = chegou.rows[0];
      if (Number(c?.n) !== partes || Number(c?.menor) !== 0 || Number(c?.maior) !== partes - 1) {
        return { status: 400, body: { error: 'O arquivo não chegou inteiro. Suba de novo.' } };
      }
      const usado = await db.execute({
        sql: 'SELECT 1 FROM propostas_geradas WHERE arquivo_envio = ? LIMIT 1', args: [envio],
      });
      if (usado.rows[0]) return { status: 409, body: { error: 'Este arquivo já virou proposta.' } };
      const agora = new Date().toISOString();
      // A chave segue o desenho das outras - oportunidade, subtítulo e um
      // sufixo próprio -, para o renomear do histórico tratá-la igual.
      const chave = `${oportunidadeId}|${subtitulo.toLocaleLowerCase('pt-BR')}|externa-${envio}`;
      const nova = await db.execute({
        sql: `INSERT INTO propostas_geradas
                (oportunidade_id, cliente, subtitulo, chave, dados, slides, rascunho, origem_id, versao,
                 autor_id, autor_nome, criado_em, atualizado_em,
                 externa, arquivo_nome, arquivo_tipo, arquivo_tamanho, arquivo_partes, arquivo_envio)
              VALUES (?,?,?,?,?,NULL,0,?,?,?,?,?,?,1,?,?,?,?,?)
              RETURNING id, versao, criado_em, atualizado_em`,
        args: [
          oportunidadeId, cliente, subtitulo, chave, JSON.stringify({ cliente, subtitulo }),
          familia?.raiz ?? null, familia?.proxima ?? 1,
          autorId ?? null, autorNome ?? 'alguém do time', agora, agora,
          nome, tipo, tamanho, partes, envio,
        ],
      });
      // Os envios que ficaram pela metade - a aba fechada no meio da subida -
      // saem depois de dois dias. Aqui, e não num agendamento: é quando se
      // sobe que o lixo se forma.
      const antes = new Date(Date.now() - 2 * 86_400_000).toISOString();
      await db.execute({
        sql: `DELETE FROM proposta_arquivo_partes
              WHERE criado_em < ?
                AND envio NOT IN (SELECT arquivo_envio FROM propostas_geradas WHERE arquivo_envio IS NOT NULL)`,
        args: [antes],
      }).catch(() => null);
      const linha = nova.rows[0];
      return {
        status: 200,
        body: {
          ok: true, id: Number(linha?.id ?? 0), origem_id: familia?.raiz ?? null,
          versao: Number(linha?.versao ?? 1),
          criado_em: String(linha?.criado_em ?? agora), atualizado_em: String(linha?.atualizado_em ?? agora),
        },
      };
    }

    /**
     * O link público de uma proposta do histórico, para mandar ao cliente no
     * lugar do PDF.
     *
     * O token nasce no primeiro pedido e fica: compartilhar de novo devolve o
     * mesmo endereço, para o link que já foi mandado continuar valendo. Ele
     * mostra a proposta como ela está - editar depois muda o que o cliente vê,
     * e apagar a proposta fecha a porta junto.
     */
    if (action === 'compartilhar_proposta') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      // 32 hexadecimais: o link é a única credencial da página.
      await db.execute({
        sql: 'UPDATE propostas_geradas SET token_publico = ? WHERE id = ? AND token_publico IS NULL',
        args: [randomUUID().replace(/-/g, ''), id],
      });
      const r = await db.execute({ sql: 'SELECT token_publico FROM propostas_geradas WHERE id = ?', args: [id] });
      const token = r.rows[0]?.token_publico;
      if (token == null) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      return { status: 200, body: { ok: true, token: String(token) } };
    }

    /**
     * A imagem do cartão do link, desenhada na tela de quem compartilha. É o
     * que o WhatsApp mostra quando o link da proposta é colado numa conversa.
     */
    if (action === 'banner_proposta') {
      const id = Number(body?.id);
      const assinatura = String(body?.assinatura ?? '').slice(0, 600);
      const jpeg = String(body?.jpeg ?? '');
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      if (!assinatura || !jpeg || jpeg.length > TETO_DO_BANNER || !/^[A-Za-z0-9+/=]+$/.test(jpeg)) {
        return { status: 400, body: { error: 'Imagem inválida.' } };
      }
      const existe = await db.execute({ sql: 'SELECT 1 FROM propostas_geradas WHERE id = ?', args: [id] });
      if (!existe.rows[0]) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      await guardarBanner(db, id, assinatura, jpeg);
      return { status: 200, body: { ok: true } };
    }

    /**
     * A voz que falta numa apresentação narrada, gerada em segundo plano. O
     * gerador chama depois de gravar a proposta, sem esperar: texto de
     * narração que mudou ganha a voz nova antes de alguém abrir o link.
     */
    if (action === 'garantir_voz_proposta') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({ sql: 'SELECT dados FROM propostas_geradas WHERE id = ?', args: [id] });
      if (!r.rows[0]) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      let dados: any = null;
      try { dados = JSON.parse(String(r.rows[0].dados ?? '{}')); } catch { dados = null; }
      if (dados?.formato !== 'apresentacao') return { status: 200, body: { ok: true, voz: null } };
      const voz = await narrarApresentacao(db, dados, 100_000);
      return { status: 200, body: { ok: true, voz } };
    }

    /**
     * O nome de uma proposta do histórico: o cliente e o subtítulo, trocados
     * sem abrir o gerador. É o que conserta o nome que saiu errado sem ter de
     * percorrer os passos de novo.
     *
     * O nome também mora dentro dos campos da apresentação, e por isso ele é
     * trocado nos dois lugares: só na linha, o PDF continuaria saindo com o
     * nome antigo. A data de atualização não se mexe - trocar o nome não é
     * refazer a proposta, e subi-la no histórico por isso seria mentira.
     */
    if (action === 'renomear_proposta') {
      const id = Number(body?.id);
      const cliente = String(body?.cliente ?? '').trim().slice(0, 200);
      const subtitulo = String(body?.subtitulo ?? '').trim().slice(0, 300);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      if (!cliente || !subtitulo) {
        return { status: 400, body: { error: 'A proposta precisa do cliente e do subtítulo.' } };
      }
      const r = await db.execute({
        sql: 'SELECT id, oportunidade_id, chave, dados FROM propostas_geradas WHERE id = ?', args: [id],
      });
      const linha = r.rows[0];
      if (!linha) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      // A chave é a identidade: a oportunidade e o subtítulo, mais o sufixo
      // próprio das cópias. O sufixo vai junto na troca - sem ele a versão
      // passaria a dividir a chave com a principal.
      const partes = String(linha.chave).split('|');
      const sufixo = partes.length > 2 ? `|${partes.slice(2).join('|')}` : '';
      const chave = `${String(linha.oportunidade_id)}|${subtitulo.toLocaleLowerCase('pt-BR')}${sufixo}`;
      if (chave !== String(linha.chave)) {
        const outra = await db.execute({
          sql: 'SELECT id FROM propostas_geradas WHERE chave = ? AND id <> ?', args: [chave, id],
        });
        if (outra.rows[0]) {
          return {
            status: 409,
            body: { error: 'Já existe outra proposta com este subtítulo para esta oportunidade. Troque o subtítulo.' },
          };
        }
      }
      const dados = comoObjeto(linha.dados);
      dados.cliente = cliente;
      dados.subtitulo = subtitulo;
      await db.execute({
        sql: 'UPDATE propostas_geradas SET cliente = ?, subtitulo = ?, chave = ?, dados = ? WHERE id = ?',
        args: [cliente, subtitulo, chave, JSON.stringify(dados), id],
      });
      return { status: 200, body: { ok: true } };
    }

    /**
     * Apaga uma proposta do histórico. Some com ela o chip dela no card do
     * lead - o registro é o que prende a proposta à oportunidade.
     *
     * Apagar a principal de uma família não leva as versões junto: a mais
     * antiga das que ficam assume o lugar dela, e as outras passam a apontar
     * para essa. Sem isso as versões ficariam apontando para uma linha que não
     * existe mais, e o histórico não saberia onde pô-las.
     */
    if (action === 'excluir_proposta') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: 'SELECT id, origem_id, arquivo_envio FROM propostas_geradas WHERE id = ?', args: [id],
      });
      const linha = r.rows[0];
      if (!linha) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      let novaPrincipal: number | null = null;
      if (linha.origem_id == null) {
        const filhas = await db.execute({
          sql: 'SELECT id FROM propostas_geradas WHERE origem_id = ? ORDER BY versao, id LIMIT 1',
          args: [id],
        });
        const herdeira = filhas.rows[0];
        if (herdeira) {
          novaPrincipal = Number(herdeira.id);
          await db.execute({
            sql: 'UPDATE propostas_geradas SET origem_id = NULL WHERE id = ?', args: [novaPrincipal],
          });
          await db.execute({
            sql: 'UPDATE propostas_geradas SET origem_id = ? WHERE origem_id = ? AND id <> ?',
            args: [novaPrincipal, id, novaPrincipal],
          });
        }
      }
      await db.execute({ sql: 'DELETE FROM propostas_geradas WHERE id = ?', args: [id] });
      // A proposta de fora leva o arquivo junto: sem ela, as partes não são de
      // ninguém e só pesariam no banco.
      if (linha.arquivo_envio != null) {
        await db.execute({
          sql: 'DELETE FROM proposta_arquivo_partes WHERE envio = ?', args: [String(linha.arquivo_envio)],
        });
      }
      return { status: 200, body: { ok: true, nova_principal: novaPrincipal } };
    }

    /**
     * Abre uma vitrine com as pessoas escolhidas.
     *
     * O perfil nasce do cadastro, ja sem nada que identifique: o apelido e uma
     * letra, e o que vem junto e o que descreve o trabalho - senioridade, tempo,
     * competencias avaliadas e habilidades. Nome, e-mail, telefone, cidade e
     * LinkedIn ficam de fora da copia, e nao apenas da tela.
     */
    if (action === 'criar_vitrine') {
      const titulo = String(body?.titulo ?? '').trim().slice(0, 200);
      if (!titulo) return { status: 400, body: { error: 'A vitrine precisa de um título.' } };
      // 'todos' abre o banco inteiro para o cliente garimpar; 'selecao' mostra
      // só quem foi escolhido para aquela vaga.
      const modo = body?.modo === 'todos' ? 'todos' : 'selecao';
      const escolhidos = modo === 'todos'
        ? await todosDoBanco(db)
        : (Array.isArray(body?.pessoas) ? body.pessoas : [])
          .map((p: any) => ({ tipo: String(p?.tipo ?? ''), id: String(p?.id ?? '') }))
          .filter((p: { tipo: string; id: string }) =>
            (p.tipo === 'interno' || p.tipo === 'externo') && p.id)
          .slice(0, MAX_NA_VITRINE);
      if (!escolhidos.length) {
        return {
          status: 400,
          body: {
            error: modo === 'todos'
              ? 'O banco de talentos está vazio - não há quem mostrar.'
              : 'Escolha ao menos um profissional.',
          },
        };
      }
      const expira = String(body?.expira_em ?? '').trim();
      if (expira && !/^\d{4}-\d{2}-\d{2}$/.test(expira)) {
        return { status: 400, body: { error: 'Validade fora do formato AAAA-MM-DD.' } };
      }

      const agora = new Date().toISOString();
      // 32 hexadecimais: o link é a única credencial da página.
      const token = randomUUID().replace(/-/g, '');
      const r = await db.execute({
        sql: `INSERT INTO vitrines
                (token, titulo, empresa, recado, expira_em, modo, criado_em, atualizado_em,
                 criado_por_id, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?,?,?)
              RETURNING id`,
        args: [
          token, titulo,
          String(body?.empresa ?? '').trim().slice(0, 200) || null,
          String(body?.recado ?? '').trim().slice(0, 1000) || null,
          expira || null, modo, agora, agora, autorId ?? null, autorNome ?? 'alguém do time',
        ],
      });
      const vitrineId = Number(r.rows[0]?.id ?? 0);
      await copiarParaVitrine(db, vitrineId, escolhidos as never);
      return { status: 200, body: { ok: true, id: vitrineId, token, modo, perfis: escolhidos.length } };
    }

    /**
     * Traz para a vitrine quem entrou no banco depois que ela foi aberta.
     *
     * So faz sentido no modo "banco inteiro": ali a promessa e mostrar todo
     * mundo, e quem se cadastrou ontem tem de aparecer. Quem ja esta na vitrine
     * fica como esta - o texto revisado nao e reescrito por uma sincronizacao.
     */
    if (action === 'sincronizar_vitrine') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const v = (await db.execute({
        sql: 'SELECT modo FROM vitrines WHERE id = ?', args: [id],
      })).rows[0];
      if (!v) return { status: 404, body: { error: 'Vitrine não encontrada.' } };
      if (String(v.modo ?? 'selecao') !== 'todos') {
        return { status: 400, body: { error: 'Esta vitrine mostra uma seleção, e não o banco inteiro.' } };
      }
      const dentro = await db.execute({
        sql: 'SELECT pessoa_tipo, pessoa_id, MAX(ordem) AS ultima FROM vitrine_perfis WHERE vitrine_id = ? GROUP BY pessoa_tipo, pessoa_id',
        args: [id],
      });
      const jaTem = new Set(dentro.rows.map(x => `${x.pessoa_tipo}:${x.pessoa_id}`));
      const ultima = Math.max(-1, ...dentro.rows.map(x => Number(x.ultima ?? -1)));
      const faltando = (await todosDoBanco(db)).filter(p => !jaTem.has(`${p.tipo}:${p.id}`));
      const entraram = await copiarParaVitrine(db, id, faltando, ultima + 1);
      if (entraram) {
        await db.execute({
          sql: 'UPDATE vitrines SET atualizado_em = ? WHERE id = ?',
          args: [new Date().toISOString(), id],
        });
      }
      return { status: 200, body: { ok: true, entraram } };
    }

    /** A revisao de um perfil antes de mandar o link: o texto que sai, e o
     *  apelido. E aqui que o "trabalhei no Bradesco" vira "banco grande". */
    if (action === 'salvar_vitrine_perfil') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const campos: Record<string, unknown> = {};
      if (body?.apelido !== undefined) {
        const apelido = String(body.apelido ?? '').trim().slice(0, 80);
        if (!apelido) return { status: 400, body: { error: 'O perfil precisa de um apelido.' } };
        campos.apelido = apelido;
      }
      if (body?.resumo !== undefined) campos.resumo = String(body.resumo ?? '').trim().slice(0, 4000);
      for (const c of ['senioridade', 'tempo_experiencia', 'modelo_trabalho', 'contratacao', 'ingles']) {
        if (body?.[c] !== undefined) campos[c] = String(body[c] ?? '').trim().slice(0, 120) || null;
      }
      if (body?.habilidades !== undefined) {
        campos.habilidades = JSON.stringify((Array.isArray(body.habilidades) ? body.habilidades : [])
          .map((h: unknown) => String(h ?? '').trim()).filter(Boolean).slice(0, 40));
      }
      if (!Object.keys(campos).length) return { status: 400, body: { error: 'Nada para gravar.' } };
      const sets = Object.keys(campos).map(c => `${c} = ?`).join(', ');
      const r = await db.execute({
        sql: `UPDATE vitrine_perfis SET ${sets} WHERE id = ?`,
        args: [...Object.values(campos), id] as never[],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Perfil não encontrado.' } };
      return { status: 200, body: { ok: true } };
    }

    /** Tira um perfil da vitrine. O cadastro da pessoa nao e tocado. */
    if (action === 'remover_vitrine_perfil') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      await db.execute({ sql: 'DELETE FROM vitrine_perfis WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    /** Fecha o endereco antes do prazo, ou reabre o que foi fechado. */
    if (action === 'revogar_vitrine') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const fechar = body?.reabrir !== true;
      await db.execute({
        sql: 'UPDATE vitrines SET revogada_em = ?, atualizado_em = ? WHERE id = ?',
        args: [fechar ? new Date().toISOString() : null, new Date().toISOString(), id],
      });
      return { status: 200, body: { ok: true, revogada: fechar } };
    }

    /** Apaga a vitrine e o que veio com ela. O link morre junto. */
    if (action === 'excluir_vitrine') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      for (const tabela of ['vitrine_interesses', 'vitrine_acessos', 'vitrine_perfis']) {
        await db.execute({ sql: `DELETE FROM ${tabela} WHERE vitrine_id = ?`, args: [id] });
      }
      await db.execute({ sql: 'DELETE FROM vitrines WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true } };
    }

    /**
     * A família de uma proposta, e o número que a próxima versão dela leva.
     *
     * Vir de uma versão é o mesmo que vir da principal: a família é um leque, e
     * não uma corrente, senão o histórico precisaria subir de pai em pai para
     * saber de que proposta cada linha é. Por isso a raiz é sempre a origem da
     * linha pedida, e a principal é a que não tem origem.
     */
    async function familiaDaProposta(id: number): Promise<{ raiz: number; proxima: number } | null> {
      const r = await db.execute({
        sql: 'SELECT id, origem_id FROM propostas_geradas WHERE id = ?', args: [id],
      });
      const linha = r.rows[0];
      if (!linha) return null;
      const raiz = linha.origem_id == null ? Number(linha.id) : Number(linha.origem_id);
      const alta = await db.execute({
        sql: 'SELECT MAX(versao) AS maior FROM propostas_geradas WHERE id = ? OR origem_id = ?',
        args: [raiz, raiz],
      });
      const maior = Number(alta.rows[0]?.maior ?? 1);
      return { raiz, proxima: (Number.isFinite(maior) && maior > 0 ? maior : 1) + 1 };
    }

    /** O rascunho saiu em PDF pelo histórico: a marca cai, e nada mais muda. */
    if (action === 'proposta_deixa_de_ser_rascunho') {
      const id = Number(body?.id);
      if (!Number.isFinite(id)) return { status: 400, body: { error: 'id inválido.' } };
      const r = await db.execute({
        sql: 'UPDATE propostas_geradas SET rascunho = 0 WHERE id = ?', args: [id],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Proposta não encontrada.' } };
      return { status: 200, body: { ok: true } };
    }

    if (action === 'registrar_proposta') {
      const oportunidadeId = String(body?.oportunidade_id ?? '').trim();
      const cliente = String(body?.cliente ?? '').trim().slice(0, 200);
      const subtitulo = String(body?.subtitulo ?? '').trim().slice(0, 300);
      const dados = body?.dados;
      if (!oportunidadeId) {
        return { status: 400, body: { error: 'Escolha o lead do funil a que esta proposta pertence.' } };
      }
      if (!cliente || !subtitulo || !dados || typeof dados !== 'object') {
        return { status: 400, body: { error: 'Proposta sem dados para registrar.' } };
      }
      const lead = await db.execute({
        sql: 'SELECT id FROM oportunidades WHERE id = ? AND deleted_at IS NULL', args: [oportunidadeId],
      });
      if (!lead.rows[0]) return { status: 404, body: { error: 'O lead escolhido não está mais no funil.' } };
      const texto = JSON.stringify(dados);
      if (texto.length > 200000) {
        return { status: 413, body: { error: 'Os dados desta proposta não cabem no histórico.' } };
      }
      const agora = new Date().toISOString();
      const chave = `${oportunidadeId}|${subtitulo.toLocaleLowerCase('pt-BR')}`;
      const slides = Number(body?.slides);
      const r = await db.execute({
        sql: `INSERT INTO propostas_geradas
                (oportunidade_id, cliente, subtitulo, chave, dados, slides, rascunho, autor_id,
                 autor_nome, criado_em, atualizado_em)
              VALUES (?,?,?,?,?,?,?,?,?,?,?)
              ON CONFLICT(chave) DO UPDATE SET
                cliente = excluded.cliente,
                dados = excluded.dados,
                slides = excluded.slides,
                rascunho = excluded.rascunho,
                autor_id = excluded.autor_id,
                autor_nome = excluded.autor_nome,
                atualizado_em = excluded.atualizado_em
              RETURNING id, criado_em, atualizado_em`,
        args: [
          oportunidadeId, cliente, subtitulo, chave, texto,
          Number.isFinite(slides) ? slides : null, marca(body?.rascunho),
          autorId ?? null, autorNome ?? 'alguém do time', agora, agora,
        ],
      });
      const linha = r.rows[0];
      return {
        status: 200,
        body: {
          ok: true,
          id: Number(linha?.id ?? 0),
          criado_em: String(linha?.criado_em ?? agora),
          atualizado_em: String(linha?.atualizado_em ?? agora),
        },
      };
    }

    if (action === 'registrar_contrato') {
      const modelo = String(body?.modelo ?? '').trim();
      const titulo = String(body?.titulo ?? '').trim().slice(0, 200);
      const dados = body?.dados;
      if (!MODELOS_DE_CONTRATO.includes(modelo)) {
        return { status: 400, body: { error: 'Modelo de contrato desconhecido.' } };
      }
      if (!titulo || !dados || typeof dados !== 'object') {
        return { status: 400, body: { error: 'Contrato sem dados para registrar.' } };
      }
      const texto = JSON.stringify(dados);
      if (texto.length > 20000) {
        return { status: 413, body: { error: 'Os dados deste contrato nao cabem no historico.' } };
      }
      const agora = new Date().toISOString();
      // A identidade do contrato: mesmo modelo, mesma contratada, mesma data de
      // fecho. Sem CNPJ nao da para dizer que dois sao o mesmo, e ai cada
      // geracao vira uma linha - que e o certo, e nao um palpite.
      const cnpj = String((dados as Record<string, unknown>).cnpj ?? '').replace(/\D/g, '');
      const fecho = String((dados as Record<string, unknown>).dataAssinatura ?? '');
      const chave = cnpj ? `${modelo}|${cnpj}|${fecho}` : `${modelo}|${agora}`;
      const r = await db.execute({
        sql: `INSERT INTO contratos_gerados
                (modelo, titulo, chave, dados, autor_id, autor_nome, autor_email,
                 criado_em, atualizado_em)
              VALUES (?,?,?,?,?,?,?,?,?)
              ON CONFLICT(chave) DO UPDATE SET
                titulo = excluded.titulo,
                dados = excluded.dados,
                autor_id = excluded.autor_id,
                autor_nome = excluded.autor_nome,
                autor_email = excluded.autor_email,
                atualizado_em = excluded.atualizado_em
              RETURNING id, criado_em, atualizado_em`,
        args: [
          modelo, titulo, chave, texto,
          autorId ?? null, autorNome ?? 'alguém do time', usuario?.email ?? null,
          agora, agora,
        ],
      });
      const linha = r.rows[0];
      return {
        status: 200,
        body: {
          ok: true,
          id: Number(linha?.id ?? 0),
          criado_em: String(linha?.criado_em ?? agora),
          atualizado_em: String(linha?.atualizado_em ?? agora),
        },
      };
    }

    if (action === 'delete_comment') {
      // A mesma regra da conversa da tarefa: só o autor apaga o próprio
      // comentário, qualquer que seja o papel. A tela já escondia a lixeira dos
      // alheios, mas quem decide é aqui - esconder na tela não impede o pedido.
      const alvo = await db.execute({
        sql: `SELECT autor_id FROM oportunidade_eventos WHERE id = ? AND tipo = 'comentario'`,
        args: [body.id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Comentário não encontrado.' } };
      if (String(alvo.rows[0].autor_id ?? '') !== usuario.id) {
        return { status: 403, body: { error: 'Só quem escreveu pode apagar este comentário.' } };
      }
      // As respostas vão junto, e depois o comentário.
      await db.execute({ sql: `DELETE FROM oportunidade_eventos WHERE parent_id = ? AND tipo = 'comentario'`, args: [body.id] });
      await db.execute({ sql: `DELETE FROM oportunidade_eventos WHERE id = ? AND tipo = 'comentario'`, args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'upload_file') {
      const { oportunidade_id, status_id, arquivo } = body;
      const now = new Date().toISOString();
      await db.execute({
        sql: `INSERT INTO oportunidade_etapa_arquivos (oportunidade_id, status_id, nome, tipo, tamanho, base64, categoria, criado_em)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [oportunidade_id, status_id, arquivo.nome, arquivo.tipo, arquivo.tamanho, arquivo.base64, arquivo.categoria ?? null, now],
      });
      await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_id, autor_nome)
              VALUES (?, 'arquivo', ?, ?, ?, ?, ?)`,
        args: [oportunidade_id, status_id, `Arquivo: ${arquivo.nome}`, now, autorId, autorNome],
      });
      await marcarEdicao(db, 'oportunidades', oportunidade_id, autorId, autorNome, now);
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_stage_file') {
      await db.execute({ sql: 'DELETE FROM oportunidade_etapa_arquivos WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'get_file_base64') {
      const f = await db.execute({ sql: 'SELECT base64, nome FROM oportunidade_etapa_arquivos WHERE id = ?', args: [body.id] });
      if (!f.rows[0]) return { status: 404, body: { error: 'Not found' } };
      return { status: 200, body: f.rows[0] };
    }

    if (action === 'get_form_file_base64') {
      const f = await db.execute({ sql: 'SELECT base64, nome FROM oportunidade_arquivos WHERE id = ?', args: [body.id] });
      if (!f.rows[0]) return { status: 404, body: { error: 'Not found' } };
      return { status: 200, body: f.rows[0] };
    }

    if (action === 'rename_form_file') {
      await db.execute({ sql: 'UPDATE oportunidade_arquivos SET nome = ? WHERE id = ?', args: [body.nome, body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'rename_file') {
      await db.execute({ sql: 'UPDATE oportunidade_etapa_arquivos SET nome = ? WHERE id = ?', args: [body.nome, body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_file') {
      await db.execute({ sql: 'DELETE FROM oportunidade_etapa_arquivos WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_form_file') {
      await db.execute({ sql: 'DELETE FROM oportunidade_arquivos WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'update_arquivo_categoria') {
      const table = body.is_stage ? 'oportunidade_etapa_arquivos' : 'oportunidade_arquivos';
      await db.execute({ sql: `UPDATE ${table} SET categoria = ? WHERE id = ?`, args: [body.categoria ?? null, body.id] });
      return { status: 200, body: { ok: true } };
    }

    // Pendências (checklist)
    if (action === 'add_pendencias') {
      const { oportunidade_id, status_id, itens } = body;
      const now = new Date().toISOString();
      const lista = (Array.isArray(itens) ? itens : [])
        .map((it: any) => ({ descricao: String(it?.descricao ?? '').trim(), categoria: it?.categoria ?? null }))
        .filter((it: any) => it.descricao);
      for (const it of lista) {
        await db.execute({
          sql: `INSERT INTO oportunidade_pendencias (oportunidade_id, descricao, categoria, resolvida, status_id, criado_em, criado_por_id, criado_por_nome)
                VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
          args: [oportunidade_id, it.descricao, it.categoria, status_id ?? null, now, autorId, autorNome],
        });
      }
      // Resumo na timeline (histórico)
      if (lista.length > 0) {
        const resumo = lista.map((it: any) => `• ${it.categoria ? `[${it.categoria}] ` : ''}${it.descricao}`).join('\n');
        await db.execute({
          sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_id, autor_nome)
                VALUES (?, 'comentario', ?, ?, ?, ?, ?)`,
          args: [oportunidade_id, status_id ?? null, `Pendências registradas:\n${resumo}`, now, autorId, autorNome],
        });
      }
      return { status: 200, body: { ok: true, count: lista.length } };
    }

    if (action === 'toggle_pendencia') {
      const resolvida = body.resolvida ? 1 : 0;
      await db.execute({
        sql: `UPDATE oportunidade_pendencias SET resolvida = ?, resolvido_em = ?, resolvido_por_id = ?, resolvido_por_nome = ? WHERE id = ?`,
        args: [
          resolvida,
          resolvida ? new Date().toISOString() : null,
          resolvida ? autorId : null,
          resolvida ? autorNome : null,
          body.id,
        ],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'update_pendencia') {
      await db.execute({
        sql: `UPDATE oportunidade_pendencias SET descricao = COALESCE(?, descricao), categoria = ? WHERE id = ?`,
        args: [body.descricao != null ? String(body.descricao).trim() : null, body.categoria ?? null, body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_pendencia') {
      await db.execute({ sql: 'DELETE FROM oportunidade_pendencias WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    // ── Etapas de tarefa ────────────────────────────────────────────────────
    // A tarefa guarda o nome da etapa, não o id: renomear e excluir precisam
    // levar as tarefas junto, e é isso que as ações abaixo fazem.
    if (action === 'create_tarefa_status') {
      const nome = String(body.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'A etapa precisa de um nome.' } };
      const repetida = await db.execute({
        sql: 'SELECT id FROM tarefa_status_configs WHERE ativo = 1 AND nome = ?',
        args: [nome],
      });
      if (repetida.rows[0]) return { status: 400, body: { error: 'Já existe uma etapa com esse nome.' } };
      const max = await db.execute('SELECT MAX(ordem) as m FROM tarefa_status_configs');
      const ordem = Number(max.rows[0]?.m ?? 0) + 1;
      const descricao = String(body.descricao ?? '').trim() || null;
      // Etapa nova nasce sem avisar ninguem: quem a cria escolhe depois quais
      // papeis ela chama, e um aviso que ninguem pediu e pior que nenhum.
      const notificar = JSON.stringify(
        Array.isArray(body.notificar_papeis) ? body.notificar_papeis : [],
      );
      const r = await db.execute({
        sql: `INSERT INTO tarefa_status_configs
                (nome, cor, ordem, ativo, descricao, notificar_papeis)
              VALUES (?,?,?,1,?,?)`,
        args: [nome, body.cor ?? '#6E6F69', ordem, descricao, notificar],
      });
      return {
        status: 200,
        body: {
          status: {
            id: Number(r.lastInsertRowid), nome, cor: body.cor ?? '#6E6F69',
            ordem, ativo: 1, is_entrada: 0, is_conclusao: 0, descricao,
            papeis: [], notificar_papeis: [], mover_papeis: [],
          },
        },
      };
    }

    if (action === 'update_tarefa_status') {
      const nome = String(body.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'A etapa precisa de um nome.' } };
      const atual = await db.execute({
        sql: 'SELECT nome FROM tarefa_status_configs WHERE id = ?', args: [body.id],
      });
      if (!atual.rows[0]) return { status: 404, body: { error: 'Etapa não encontrada.' } };
      const antigo = String(atual.rows[0].nome);
      const repetida = await db.execute({
        sql: 'SELECT id FROM tarefa_status_configs WHERE ativo = 1 AND nome = ? AND id <> ?',
        args: [nome, body.id],
      });
      if (repetida.rows[0]) return { status: 400, body: { error: 'Já existe uma etapa com esse nome.' } };
      await db.execute({
        sql: `UPDATE tarefa_status_configs
              SET nome = ?, cor = ?, descricao = ?, notificar_papeis = ?
                  ${Array.isArray(body.mover_papeis) ? ', mover_papeis = ?' : ''}
              WHERE id = ?`,
        args: [nome, body.cor ?? '#6E6F69', String(body.descricao ?? '').trim() || null,
          JSON.stringify(Array.isArray(body.notificar_papeis) ? body.notificar_papeis : []),
          // Só quando vem no corpo: uma aba aberta antes deste campo existir
          // renomearia a etapa e, de quebra, a destravaria.
          ...(Array.isArray(body.mover_papeis) ? [JSON.stringify(body.mover_papeis.map(String))] : []),
          body.id],
      });
      // As tarefas apontam pelo nome: sem isto, renomear as deixaria órfãs de
      // uma coluna que não existe mais.
      if (nome !== antigo) {
        await db.execute({
          sql: 'UPDATE projeto_tarefas SET status = ? WHERE status = ?',
          args: [nome, antigo],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    // Excluir leva as tarefas para outra etapa. Sem destino não passa: some com
    // a coluna e as tarefas ficariam invisíveis no quadro.
    if (action === 'delete_tarefa_status') {
      const alvo = await db.execute({
        sql: 'SELECT nome FROM tarefa_status_configs WHERE id = ?', args: [body.id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Etapa não encontrada.' } };
      const restantes = await db.execute({
        sql: 'SELECT COUNT(*) as c FROM tarefa_status_configs WHERE ativo = 1 AND id <> ?',
        args: [body.id],
      });
      if (Number(restantes.rows[0].c) === 0) {
        return { status: 400, body: { error: 'O quadro precisa de ao menos uma etapa.' } };
      }
      const nome = String(alvo.rows[0].nome);
      const comTarefas = await db.execute({
        sql: 'SELECT COUNT(*) as c FROM projeto_tarefas WHERE status = ?', args: [nome],
      });
      const quantas = Number(comTarefas.rows[0].c);
      if (quantas > 0) {
        const destino = String(body.destino ?? '').trim();
        if (!destino) return { status: 400, body: { error: 'Escolha para onde vão as tarefas desta etapa.', count: quantas } };
        await db.execute({
          sql: 'UPDATE projeto_tarefas SET status = ? WHERE status = ?',
          args: [destino, nome],
        });
      }
      await db.execute({ sql: 'UPDATE tarefa_status_configs SET ativo = 0 WHERE id = ?', args: [body.id] });
      // A inscrição morre com a etapa: reaproveitar o id numa etapa futura faria
      // gente receber aviso de coisa que nunca pediu.
      await db.execute({ sql: 'DELETE FROM tarefa_status_notificacoes WHERE status_id = ?', args: [body.id] });
      return { status: 200, body: { ok: true, movidas: quantas } };
    }

    if (action === 'reorder_tarefa_statuses') {
      for (let i = 0; i < (body.ids as number[]).length; i++) {
        await db.execute({
          sql: 'UPDATE tarefa_status_configs SET ordem = ? WHERE id = ?',
          args: [i + 1, body.ids[i]],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    // Entrada é exclusiva - marcar uma desmarca as outras. `id` nulo volta ao
    // padrão, que é a primeira etapa da ordem.
    if (action === 'set_entrada_tarefa_status') {
      await db.execute('UPDATE tarefa_status_configs SET is_entrada = 0');
      if (body.id != null) {
        await db.execute({
          sql: 'UPDATE tarefa_status_configs SET is_entrada = 1 WHERE id = ?', args: [body.id],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    // Conversão: a etapa que significa "feito", e a única que entra no
    // percentual da entrega. Exclusiva, como a estrela do funil - o caminho que
    // fecha sem entregar valor é "desconsiderada", logo abaixo.
    if (action === 'set_conversao_tarefa_status') {
      await db.execute('UPDATE tarefa_status_configs SET is_conclusao = 0');
      if (body.id != null) {
        await db.execute({
          sql: 'UPDATE tarefa_status_configs SET is_conclusao = 1, is_excluded = 0 WHERE id = ?',
          args: [body.id],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    // Desconsiderada: a tarefa continua lá, mas sai da conta da entrega. Uma
    // etapa não pode ser as duas coisas - contar e não contar ao mesmo tempo
    // não quer dizer nada - então marcar uma desmarca a outra.
    if (action === 'toggle_desconsiderada_tarefa_status') {
      const cur = await db.execute({
        sql: 'SELECT is_excluded FROM tarefa_status_configs WHERE id = ?', args: [body.id],
      });
      if (!cur.rows[0]) return { status: 404, body: { error: 'Etapa não encontrada.' } };
      const era = Number(cur.rows[0].is_excluded);
      await db.execute({
        sql: `UPDATE tarefa_status_configs
              SET is_excluded = ?, is_conclusao = CASE WHEN ? = 1 THEN 0 ELSE is_conclusao END
              WHERE id = ?`,
        args: [era ? 0 : 1, era ? 0 : 1, body.id],
      });
      return { status: 200, body: { ok: true, is_excluded: era ? 0 : 1 } };
    }

    // Etapa pontual: a coluna nasce recolhida no quadro, mesmo com tarefas.
    if (action === 'toggle_collapsed_tarefa_status') {
      const cur = await db.execute({
        sql: 'SELECT always_collapsed FROM tarefa_status_configs WHERE id = ?', args: [body.id],
      });
      if (!cur.rows[0]) return { status: 404, body: { error: 'Etapa não encontrada.' } };
      const era = Number(cur.rows[0].always_collapsed);
      await db.execute({
        sql: 'UPDATE tarefa_status_configs SET always_collapsed = ? WHERE id = ?',
        args: [era ? 0 : 1, body.id],
      });
      return { status: 200, body: { ok: true, always_collapsed: era ? 0 : 1 } };
    }

    // ── Etiquetas de tarefa ─────────────────────────────────────────────────
    // A regra de fluxo vem do mesmo formulário que o resto da etiqueta.
    // A tarefa guarda a etiqueta pelo nome, numa lista JSON. Renomear e excluir
    // precisam reescrever essas listas, e é o que `reescreverEtiqueta` faz.
    if (action === 'create_tarefa_etiqueta') {
      const nome = String(body.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'A etiqueta precisa de um nome.' } };
      const repetida = await db.execute({
        sql: 'SELECT id FROM tarefa_etiquetas WHERE ativo = 1 AND nome = ?', args: [nome],
      });
      if (repetida.rows[0]) return { status: 400, body: { error: 'Já existe uma etiqueta com esse nome.' } };
      const max = await db.execute('SELECT MAX(ordem) as m FROM tarefa_etiquetas');
      const ordem = Number(max.rows[0]?.m ?? 0) + 1;
      const cor = String(body.cor ?? '#6E6F69');
      const descricao = String(body.descricao ?? '').trim() || null;
      const regra = regraDoCorpo(body);
      const r = await db.execute({
        sql: `INSERT INTO tarefa_etiquetas
                (nome, cor, descricao, ordem, ativo, bloqueia, papeis,
                 exige_comentario, mover_para, atribuir_para, pendencia)
              VALUES (?,?,?,?,1,?,?,?,?,?,?)`,
        args: [nome, cor, descricao, ordem, body.bloqueia ? 1 : 0,
          JSON.stringify(Array.isArray(body.papeis) ? body.papeis : []),
          regra.exige_comentario, regra.mover_para, regra.atribuir_para, regra.pendencia],
      });
      return {
        status: 200,
        body: {
          etiqueta: {
            id: Number(r.lastInsertRowid), nome, cor, descricao, ordem,
            ativo: 1, bloqueia: body.bloqueia ? 1 : 0,
            papeis: Array.isArray(body.papeis) ? body.papeis : [],
            ...regra,
          },
        },
      };
    }

    if (action === 'update_tarefa_etiqueta') {
      const nome = String(body.nome ?? '').trim();
      if (!nome) return { status: 400, body: { error: 'A etiqueta precisa de um nome.' } };
      const atual = await db.execute({
        sql: 'SELECT nome FROM tarefa_etiquetas WHERE id = ?', args: [body.id],
      });
      if (!atual.rows[0]) return { status: 404, body: { error: 'Etiqueta não encontrada.' } };
      const antigo = String(atual.rows[0].nome);
      const repetida = await db.execute({
        sql: 'SELECT id FROM tarefa_etiquetas WHERE ativo = 1 AND nome = ? AND id <> ?',
        args: [nome, body.id],
      });
      if (repetida.rows[0]) return { status: 400, body: { error: 'Já existe uma etiqueta com esse nome.' } };
      const regra = regraDoCorpo(body);
      await db.execute({
        sql: `UPDATE tarefa_etiquetas
              SET nome = ?, cor = ?, descricao = ?, papeis = ?,
                  exige_comentario = ?, mover_para = ?, atribuir_para = ?,
                  -- Quem não manda a pendência não está mexendo nela.
                  pendencia = COALESCE(?, pendencia)
              WHERE id = ?`,
        args: [nome, String(body.cor ?? '#6E6F69'), String(body.descricao ?? '').trim() || null,
          JSON.stringify(Array.isArray(body.papeis) ? body.papeis : []),
          regra.exige_comentario, regra.mover_para, regra.atribuir_para, regra.pendencia, body.id],
      });
      const tocadas = nome !== antigo ? await reescreverEtiqueta(db, antigo, nome) : 0;
      return { status: 200, body: { ok: true, tocadas } };
    }

    // Excluir tira a etiqueta das tarefas que a carregam. Não há destino a
    // escolher: etiqueta é classificação, e uma tarefa sem ela continua inteira.
    if (action === 'delete_tarefa_etiqueta') {
      const alvo = await db.execute({
        sql: 'SELECT nome FROM tarefa_etiquetas WHERE id = ?', args: [body.id],
      });
      if (!alvo.rows[0]) return { status: 404, body: { error: 'Etiqueta não encontrada.' } };
      const tocadas = await reescreverEtiqueta(db, String(alvo.rows[0].nome), null);
      await db.execute({ sql: 'UPDATE tarefa_etiquetas SET ativo = 0 WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true, tocadas } };
    }

    // Liga e desliga a regra de papel. Vale para a lista inteira: cada etiqueta
    // diz quem a vê, e esta chave diz se isso é para valer.
    if (action === 'set_etiquetas_por_papel') {
      await db.execute({
        sql: `INSERT INTO app_config (chave, valor) VALUES (?, ?)
              ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
        args: [CHAVE_ETIQUETA_POR_PAPEL, body.ligado ? '1' : '0'],
      });
      return { status: 200, body: { ok: true, porPapel: !!body.ligado } };
    }

    if (action === 'reorder_tarefa_etiquetas') {
      for (let i = 0; i < (body.ids as number[]).length; i++) {
        await db.execute({
          sql: 'UPDATE tarefa_etiquetas SET ordem = ? WHERE id = ?', args: [i + 1, body.ids[i]],
        });
      }
      return { status: 200, body: { ok: true } };
    }

    if (action === 'toggle_bloqueio_tarefa_etiqueta') {
      const cur = await db.execute({
        sql: 'SELECT bloqueia FROM tarefa_etiquetas WHERE id = ?', args: [body.id],
      });
      if (!cur.rows[0]) return { status: 404, body: { error: 'Etiqueta não encontrada.' } };
      const era = Number(cur.rows[0].bloqueia);
      await db.execute({
        sql: 'UPDATE tarefa_etiquetas SET bloqueia = ? WHERE id = ?', args: [era ? 0 : 1, body.id],
      });
      return { status: 200, body: { ok: true, bloqueia: era ? 0 : 1 } };
    }

    // Status CRUD
    if (action === 'create_status') {
      const max = await db.execute('SELECT MAX(ordem) as m FROM status_configs');
      const ordem = Number(max.rows[0]?.m ?? 0) + 1;
      const descricao = String(body.descricao ?? '').trim() || null;
      const r = await db.execute({
        sql: 'INSERT INTO status_configs (nome, cor, ordem, ativo, descricao) VALUES (?, ?, ?, 1, ?)',
        args: [body.nome, body.cor, ordem, descricao],
      });
      const newId = Number(r.lastInsertRowid);
      return { status: 200, body: { status: { id: newId, nome: body.nome, cor: body.cor, ordem, ativo: 1, descricao, notificacoes: [] } } };
    }

    if (action === 'update_status') {
      await db.execute({
        sql: 'UPDATE status_configs SET nome = ?, cor = ?, descricao = ? WHERE id = ?',
        args: [body.nome, body.cor, String(body.descricao ?? '').trim() || null, body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_status') {
      await db.execute({ sql: 'UPDATE status_configs SET ativo = 0 WHERE id = ?', args: [body.id] });
      await healOrphanedCards(db);
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_status_with_move') {
      const { id, move_to_id } = body;
      const now = new Date().toISOString();
      const sc = await db.execute({ sql: 'SELECT nome FROM status_configs WHERE id = ?', args: [move_to_id] });
      const targetNome = String(sc.rows[0]?.nome ?? '');
      // As oportunidades que estão nesta etapa
      const cards = await db.execute({
        sql: `SELECT s.id FROM oportunidades s
              INNER JOIN (
                SELECT e.oportunidade_id FROM oportunidade_eventos e
                WHERE e.tipo = 'status_change' AND e.status_id = ?
                  AND e.id = (
                    SELECT MAX(e2.id) FROM oportunidade_eventos e2
                    WHERE e2.oportunidade_id = e.oportunidade_id AND e2.tipo = 'status_change'
                  )
              ) curr ON curr.oportunidade_id = s.id
              WHERE s.deleted_at IS NULL`,
        args: [id],
      });
      for (const row of cards.rows) {
        await db.execute({
          sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_id, autor_nome)
                VALUES (?, 'status_change', ?, ?, ?, ?, ?)`,
          args: [row.id, move_to_id, `Movido para ${targetNome}`, now, autorId, autorNome],
        });
      }
      await db.execute({ sql: 'UPDATE status_configs SET ativo = 0 WHERE id = ?', args: [id] });
      return { status: 200, body: { ok: true, moved: cards.rows.length } };
    }

    if (action === 'set_conversion_status') {
      const { id } = body; // id = null clears the flag from all
      await db.execute('UPDATE status_configs SET is_conversion = 0');
      if (id != null) {
        await db.execute({ sql: 'UPDATE status_configs SET is_conversion = 1 WHERE id = ?', args: [id] });
      }
      return { status: 200, body: { ok: true } };
    }

    // Etapa de entrada: a que recebe as oportunidades do formulário público.
    // Exclusiva - marcar uma desmarca as outras. id = null volta ao padrão
    // (primeira etapa ativa por ordem).
    if (action === 'set_entrada_status') {
      const { id } = body;
      await db.execute('UPDATE status_configs SET is_entrada = 0');
      if (id != null) {
        await db.execute({ sql: 'UPDATE status_configs SET is_entrada = 1 WHERE id = ?', args: [id] });
      }
      return { status: 200, body: { ok: true } };
    }

    if (action === 'toggle_excluded_status') {
      const { id } = body;
      const cur = await db.execute({ sql: 'SELECT is_excluded FROM status_configs WHERE id = ?', args: [id] });
      const wasExcluded = Number(cur.rows[0]?.is_excluded ?? 0);
      await db.execute({ sql: 'UPDATE status_configs SET is_excluded = ? WHERE id = ?', args: [wasExcluded ? 0 : 1, id] });
      return { status: 200, body: { ok: true, is_excluded: wasExcluded ? 0 : 1 } };
    }

    // Etapa pontual: fica recolhida no kanban mesmo com cards dentro
    if (action === 'toggle_always_collapsed') {
      const { id } = body;
      const cur = await db.execute({ sql: 'SELECT always_collapsed FROM status_configs WHERE id = ?', args: [id] });
      const was = Number(cur.rows[0]?.always_collapsed ?? 0);
      await db.execute({ sql: 'UPDATE status_configs SET always_collapsed = ? WHERE id = ?', args: [was ? 0 : 1, id] });
      return { status: 200, body: { ok: true, always_collapsed: was ? 0 : 1 } };
    }

    if (action === 'toggle_requires_pendencia') {
      const { id } = body;
      const cur = await db.execute({ sql: 'SELECT requires_pendencia FROM status_configs WHERE id = ?', args: [id] });
      const was = Number(cur.rows[0]?.requires_pendencia ?? 0);
      await db.execute({ sql: 'UPDATE status_configs SET requires_pendencia = ? WHERE id = ?', args: [was ? 0 : 1, id] });
      return { status: 200, body: { ok: true, requires_pendencia: was ? 0 : 1 } };
    }

    if (action === 'reorder_statuses') {
      for (let i = 0; i < (body.ids as number[]).length; i++) {
        await db.execute({ sql: 'UPDATE status_configs SET ordem = ? WHERE id = ?', args: [i + 1, body.ids[i]] });
      }
      return { status: 200, body: { ok: true } };
    }

    // Credencial da Anthropic - salva criptografada no banco (cofre de integrações)
    if (action === 'save_anthropic_key') {
      const key = String(body?.key ?? '').trim();
      const model = String(body?.model ?? '').trim() || DEFAULT_ANTHROPIC_MODEL;
      if (key) {
        // Valida a chave nova antes de salvar - só persiste se a conexão funcionar.
        const test = await validateAnthropicKey(key);
        if (!test.ok) return { status: 400, body: { error: test.error ?? 'Chave inválida.' } };
        await saveIntegrationCredential(db, ANTHROPIC_KEY, key, { model, validated_at: new Date().toISOString() });
        return { status: 200, body: { ok: true, model, connected: true } };
      }
      // Sem chave nova: precisa já existir uma credencial salva para trocar só o modelo
      const cred = await getIntegrationCredential(db, ANTHROPIC_KEY);
      if (!cred?.value) return { status: 400, body: { error: 'Informe a chave da API.' } };
      const test = await validateAnthropicKey(cred.value);
      await updateIntegrationMeta(db, ANTHROPIC_KEY, { ...cred.meta, model, validated_at: new Date().toISOString() });
      return { status: 200, body: { ok: true, model, connected: test.ok } };
    }

    if (action === 'save_fireflies_key') {
      const key = String(body?.key ?? '').trim();
      if (!key) return { status: 400, body: { error: 'Informe a chave da API.' } };
      const teste = await validateFirefliesKey(key);
      if (!teste.ok) return { status: 400, body: { error: teste.error ?? 'Chave inválida.' } };
      await saveIntegrationCredential(db, FIREFLIES_KEY, key, {
        conta: teste.conta ?? null,
        validated_at: new Date().toISOString(),
      });
      return { status: 200, body: { ok: true, connected: true, conta: teste.conta ?? null } };
    }

    // O segredo, a autorização e as contas do LinkedIn. Ver `_linkedin.ts`.
    if (action === 'save_linkedin_app' || action === 'linkedin_conectar' || action === 'linkedin_escolher'
      || action === 'linkedin_sincronizar' || action === 'remove_linkedin') {
      return acaoDoLinkedin(db, action, body);
    }

    if (action === 'save_aws_key') {
      const accessKeyId = String(body?.access_key_id ?? '').trim();
      const secretAccessKey = String(body?.secret_access_key ?? '').trim();
      if (!accessKeyId || !secretAccessKey) {
        return { status: 400, body: { error: 'Informe o Access Key ID e a Secret Access Key.' } };
      }
      // Só grava o que funciona: a chave é testada contra a AWS antes.
      const teste = await validarChaveAws({ accessKeyId, secretAccessKey });
      if (!teste.ok) return { status: 400, body: { error: teste.error ?? 'Chave inválida.' } };
      await saveIntegrationCredential(db, AWS_PRECOS_KEY, secretAccessKey, {
        accessKeyId,
        validated_at: new Date().toISOString(),
      });
      return {
        status: 200,
        body: { ok: true, connected: true, access_key_id: `${accessKeyId.slice(0, 4)}...${accessKeyId.slice(-4)}` },
      };
    }

    // Grava a Evolution só se ela responder: endereço, instância e chave são
    // conferidos contra o servidor antes. Sem chave nova, vale a que já está
    // no cofre - dá para trocar o endereço ou a instância sem colar de novo.
    if (action === 'save_evolution') {
      const url = normalizarUrl(String(body?.url ?? ''));
      const instancia = String(body?.instancia ?? '').trim();
      const chaveNova = String(body?.apikey ?? '').trim();
      if (!url) return { status: 400, body: { error: 'Informe o endereço do servidor, com http:// ou https://.' } };
      if (!instancia) return { status: 400, body: { error: 'Informe o nome da instância.' } };
      const atual = chaveNova ? null : await getIntegrationCredential(db, EVOLUTION_KEY).catch(() => null);
      const apikey = chaveNova || atual?.value || '';
      if (!apikey) return { status: 400, body: { error: 'Informe a chave da API.' } };
      const cfg: ConfigEvolution = { url, instancia, apikey };
      const estado = await estadoDaInstancia(cfg);
      if (!estado.ok) return { status: 400, body: { error: estado.erro } };
      await saveIntegrationCredential(db, EVOLUTION_KEY, apikey, {
        url, instancia, validated_at: new Date().toISOString(),
      });
      const perfil = estado.estado === 'open' ? await perfilDaInstancia(cfg) : { numero: null, nome: null };
      return {
        status: 200,
        body: {
          ok: true, has_key: true, valida: true, connected: estado.estado === 'open', estado: estado.estado,
          numero: perfil.numero, perfil: perfil.nome, url, instancia,
          updated_at: new Date().toISOString(),
        },
      };
    }

    // Um e-mail do cliente passa a entrar no hub do projeto. O primeiro
    // acesso liga o hub: o painel de chamados passa a pedir o e-mail, e o
    // token dele nasce aqui se ainda não existia.
    if (action === 'incluir_cliente_acesso') {
      const projetoId = String(body?.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'Projeto ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const email = normalizarEmail(body?.email);
      if (!emailValido(email)) return { status: 400, body: { error: 'Confira o e-mail.' } };
      const nome = String(body?.nome ?? '').trim().slice(0, 80) || null;
      const projeto = await db.execute({
        sql: 'SELECT chamados_token FROM projetos WHERE id = ? AND ativo = 1', args: [projetoId],
      });
      if (!projeto.rows[0]) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      const agora = new Date().toISOString();
      let token = projeto.rows[0].chamados_token != null ? String(projeto.rows[0].chamados_token) : '';
      if (!token) {
        token = randomUUID().replace(/-/g, '');
        await db.execute({
          sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
                WHERE id = ? AND chamados_token IS NULL`,
          args: [token, agora, usuario?.nome ?? null, projetoId],
        });
        const gravado = await db.execute({ sql: 'SELECT chamados_token FROM projetos WHERE id = ?', args: [projetoId] });
        token = String(gravado.rows[0]?.chamados_token ?? token);
      }
      const r = await db.execute({
        sql: `INSERT INTO cliente_acessos (projeto_id, email, nome, criado_em, criado_por_nome)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT (projeto_id, email) DO NOTHING
              RETURNING id`,
        args: [projetoId, email, nome, agora, usuario?.nome ?? null],
      });
      if (!r.rows[0]) return { status: 409, body: { error: 'Esse e-mail já tem acesso a este projeto.' } };
      return {
        status: 200,
        body: { id: Number(r.rows[0].id), email, criado_em: agora, link: `${enderecoDoPortal()}/chamados/${token}` },
      };
    }

    // Liga ou desliga o quadro do cliente no projeto. Desligar fecha a aba do
    // quadro no pedido seguinte de quem estiver dentro; os chamados não mudam.
    if (action === 'definir_quadro_cliente') {
      const projetoId = String(body?.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'Projeto ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const ligado = body?.quadro === true;
      const agora = new Date().toISOString();
      const r = await db.execute({
        sql: 'UPDATE projetos SET quadro_cliente = ? WHERE id = ? AND ativo = 1',
        args: [ligado ? 1 : 0, projetoId],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      // O quadro mora no painel de chamados: sem painel ainda, ele nasce aqui.
      if (ligado) {
        await db.execute({
          sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
                WHERE id = ? AND chamados_token IS NULL`,
          args: [randomUUID().replace(/-/g, ''), agora, usuario?.nome ?? null, projetoId],
        });
      }
      return { status: 200, body: { ok: true, quadro: ligado } };
    }

    // Liga ou desliga a visão executiva no link do cliente, e escolhe como ela
    // separa as entregas em abas. Desligar guarda a separação, para religar
    // sem refazer; sem `agrupar`, é uma tabela só.
    if (action === 'definir_visao_executiva') {
      const projetoId = String(body?.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'Projeto ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const ativa = body?.ativa === true;
      const agrupar = body?.agrupar ?? null;
      const rotulo = body?.rotulo ?? 'Empresa';
      if (agrupar != null && !CAMPOS_DE_GRUPO.includes(agrupar)) {
        return { status: 400, body: { error: 'Separação inválida.' } };
      }
      if (!ROTULOS_DE_GRUPO.includes(rotulo)) return { status: 400, body: { error: 'Nome de aba inválido.' } };
      const valor = JSON.stringify({ ativa, agrupar, rotulo });
      const r = await db.execute({
        sql: 'UPDATE projetos SET visao_executiva = ? WHERE id = ? AND ativo = 1',
        args: [valor, projetoId],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Projeto não encontrado.' } };
      // A visão mora no painel de chamados: sem painel ainda, ele nasce aqui,
      // como faz o quadro.
      if (ativa) {
        await db.execute({
          sql: `UPDATE projetos SET chamados_token = ?, chamados_ativado_em = ?, chamados_ativado_por = ?
                WHERE id = ? AND chamados_token IS NULL`,
          args: [randomUUID().replace(/-/g, ''), new Date().toISOString(), usuario?.nome ?? null, projetoId],
        });
      }
      return { status: 200, body: { ok: true, visao: lerConfigDaVisao(valor) } };
    }

    // Tira um e-mail do hub. A porta fecha no pedido seguinte da pessoa: o
    // acesso é conferido a cada leitura, e não guardado na sessão.
    if (action === 'remover_cliente_acesso') {
      const projetoId = String(body?.projeto_id ?? '');
      const id = Number(body?.id);
      if (!projetoId || !Number.isInteger(id)) return { status: 400, body: { error: 'Acesso inválido.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      await db.execute({ sql: 'DELETE FROM cliente_acessos WHERE id = ? AND projeto_id = ?', args: [id, projetoId] });
      return { status: 200, body: { ok: true } };
    }

    // Esconde ou mostra uma tarefa no quadro do cliente.
    if (action === 'ocultar_tarefa_do_cliente') {
      const id = Number(body?.id);
      if (!Number.isInteger(id) || id <= 0) return { status: 400, body: { error: 'Tarefa inválida.' } };
      { const barrado = await guardaDaEquipe(db, usuario, id, 'tarefa'); if (barrado) return barrado; }
      const r = await db.execute({
        sql: 'UPDATE projeto_tarefas SET oculta_cliente = ? WHERE id = ?',
        args: [body?.oculta ? 1 : 0, id],
      });
      if (!r.rowsAffected) return { status: 404, body: { error: 'Tarefa não encontrada.' } };
      return { status: 200, body: { ok: true } };
    }

    // O grupo do WhatsApp do projeto. Sem grupo, o projeto deixa de avisar.
    if (action === 'salvar_projeto_whatsapp') {
      const projetoId = String(body?.projeto_id ?? '');
      if (!projetoId) return { status: 400, body: { error: 'Projeto ausente.' } };
      { const barrado = await guardaDaEquipe(db, usuario, projetoId); if (barrado) return barrado; }
      const grupoId = String(body?.grupo_id ?? '').trim();
      if (!grupoId) {
        await db.execute({ sql: 'DELETE FROM projeto_whatsapp WHERE projeto_id = ?', args: [projetoId] });
        return { status: 200, body: { ok: true } };
      }
      if (!/@g\.us$/.test(grupoId)) return { status: 400, body: { error: 'Grupo inválido.' } };
      await db.execute({
        sql: `INSERT INTO projeto_whatsapp (projeto_id, grupo_id, grupo_nome, atualizado_em) VALUES (?, ?, ?, ?)
              ON CONFLICT (projeto_id) DO UPDATE SET grupo_id = excluded.grupo_id,
                grupo_nome = excluded.grupo_nome, atualizado_em = excluded.atualizado_em`,
        args: [projetoId, grupoId, String(body?.grupo_nome ?? '').slice(0, 120) || null, new Date().toISOString()],
      });
      return { status: 200, body: { ok: true } };
    }

    // O QR para parear o número na instância, quando ela está desconectada.
    if (action === 'evolution_conectar') {
      const cfg = await configEvolution(db);
      if (!cfg) return { status: 400, body: { error: 'Salve a integração antes de conectar o número.' } };
      const r = await qrDaInstancia(cfg);
      if (!r.ok) return { status: 400, body: { error: r.erro } };
      return { status: 200, body: { ok: true, qr: r.qr, codigo: r.codigo, conectado: r.conectado } };
    }

    // Uma mensagem de teste para um número ou grupo: é a prova de que o envio
    // funciona de ponta a ponta.
    if (action === 'evolution_teste') {
      const cfg = await configEvolution(db);
      if (!cfg) return { status: 400, body: { error: 'Salve a integração antes de testar.' } };
      const destino = normalizarDestino(String(body?.destino ?? ''));
      if (!destino) return { status: 400, body: { error: 'Informe um número com DDD, ou o id de um grupo.' } };
      const r = await enviarTexto(cfg, destino,
        'Mensagem de teste do Portal Sheep. Se ela chegou, a integração com o WhatsApp está funcionando.');
      if (!r.ok) return { status: 400, body: { error: r.erro } };
      return { status: 200, body: { ok: true, destino } };
    }

    if (action === 'remove_evolution') {
      await removeIntegrationCredential(db, EVOLUTION_KEY);
      return { status: 200, body: { ok: true } };
    }

    if (action === 'remove_aws_key') {
      await removeIntegrationCredential(db, AWS_PRECOS_KEY);
      return { status: 200, body: { ok: true } };
    }

    // ── Cartesia: a voz principal da narração ────────────────────────────────
    if (action === 'save_cartesia_key') {
      const key = String(body?.key ?? '').trim();
      if (!key) return { status: 400, body: { error: 'Informe a chave da API.' } };
      const teste = await validateCartesiaKey(key, VOZES.cartesia.id);
      if (!teste.ok) return { status: 400, body: { error: teste.error ?? 'Chave inválida.' } };
      await saveIntegrationCredential(db, CARTESIA_KEY, key, { validated_at: new Date().toISOString() });
      return { status: 200, body: { ok: true, connected: true } };
    }

    if (action === 'remove_cartesia_key') {
      await removeIntegrationCredential(db, CARTESIA_KEY);
      return { status: 200, body: { ok: true } };
    }

    // ── GitHub: o hub de apresentações ────────────────────────────────────────
    if (action === 'save_github_hub_key') {
      const key = String(body?.key ?? '').trim();
      if (!key) return { status: 400, body: { error: 'Informe o token.' } };
      const teste = await validarTokenDoHub(key);
      if (!teste.ok) return { status: 400, body: { error: teste.error ?? 'Token inválido.' } };
      await saveIntegrationCredential(db, GITHUB_HUB_KEY, key, { validated_at: new Date().toISOString() });
      return { status: 200, body: { ok: true, connected: true } };
    }

    if (action === 'remove_github_hub_key') {
      await removeIntegrationCredential(db, GITHUB_HUB_KEY);
      return { status: 200, body: { ok: true } };
    }

    /**
     * Publica a apresentação narrada de uma proposta no hub da casa.
     *
     * É um commit no repositório do hub, e o Cloudflare publica sozinho em
     * cerca de um minuto. Publicar de novo reescreve o mesmo endereço.
     */
    if (action === 'publicar_no_hub') {
      const id = Number(body?.id);
      if (!Number.isFinite(id) || id <= 0) return { status: 400, body: { error: 'id inválido.' } };
      const cred = await getIntegrationCredential(db, GITHUB_HUB_KEY).catch(() => null);
      if (!cred?.value) {
        return { status: 400, body: { error: 'Conecte o GitHub do hub em Configurações > Integrações para publicar.' } };
      }
      try {
        const r = await publicarNoHub(db, cred.value, id);
        if (!r.ok) return { status: r.status, body: { error: r.erro } };
        return { status: 200, body: { ok: true, url: r.url, com_voz: r.comVoz, trechos: r.trechos } };
      } catch (e: any) {
        console.error('[publicar_no_hub]', e?.message ?? e);
        return { status: 502, body: { error: 'O GitHub recusou a publicação. Confira o token em Configurações > Integrações.' } };
      }
    }

    /**
     * Um trecho da narração de uma apresentação, na voz da casa.
     *
     * Um trecho por pedido: a tela manda vários em paralelo, e um que falhe
     * não derruba os outros. O que já está gravado volta na hora, sem chamar
     * o serviço de voz.
     */
    if (action === 'narrar_trecho') {
      const r = await narrarTrecho(db, String(body?.texto ?? ''));
      if (!r.ok) return { status: r.status, body: { error: r.erro } };
      return { status: 200, body: { chave: r.chave, duracao: r.duracao, nova: r.nova, voz: r.voz } };
    }

    if (action === 'remove_fireflies_key') {
      await removeIntegrationCredential(db, FIREFLIES_KEY);
      return { status: 200, body: { ok: true } };
    }

    if (action === 'remove_anthropic_key') {
      await removeIntegrationCredential(db, ANTHROPIC_KEY);
      return { status: 200, body: { ok: true } };
    }

    // Grava a análise validada no histórico. Chamado pelo "Validar e salvar" da
    // etapa Parecer; criado_por_nome é o analista que validou.
    // Anexos da análise: sobem em PEDAÇOS depois que a análise já tem id.
    // Um pedaço por requisição (o body da função não aguenta o arquivo inteiro);
    // o finalize remonta, grava a linha e limpa os pedaços.
    // Importação em lote de diretrizes (ex.: metodologia que o analista mantinha
    // num markdown próprio). Já vem revisada pelo operador na tela; aqui só
    // validamos e gravamos, pulando o que já existe ativo com o mesmo texto.
    // Notificações de nova oportunidade
    if (action === 'add_nova_oportunidade_notif') {
      const r = await db.execute({
        sql: 'INSERT OR IGNORE INTO nova_oportunidade_notificacoes (usuario_id) VALUES (?)',
        args: [body.usuario_id],
      });
      const [notif, cadastro] = await Promise.all([
        inscritoCriado(db, Number(r.lastInsertRowid), body.usuario_id),
        db.execute({ sql: 'SELECT dados FROM usuarios_cadastro WHERE usuario_id = ?', args: [body.usuario_id] }),
      ]);
      return { status: 200, body: { notificacao: { ...notif, tem_celular: !!destinoDoCadastro(cadastro.rows[0]?.dados) } } };
    }

    if (action === 'remove_nova_oportunidade_notif') {
      await db.execute({ sql: 'DELETE FROM nova_oportunidade_notificacoes WHERE id = ?', args: [body.id] });
      return { status: 200, body: { ok: true } };
    }

    // Notificações do pipeline de cadastro - por etapa
    // Notificações do pipeline de cadastro - na submissão do formulário
    // Inscritos nas notificações por etapa
    if (action === 'add_notificacao') {
      const r = await db.execute({
        sql: 'INSERT OR IGNORE INTO status_notificacoes (status_id, usuario_id) VALUES (?, ?)',
        args: [body.status_id, body.usuario_id],
      });
      const notif = { ...await inscritoCriado(db, Number(r.lastInsertRowid), body.usuario_id), status_id: body.status_id };
      return { status: 200, body: { notificacao: notif } };
    }

    if (action === 'remove_notificacao') {
      await db.execute({
        sql: 'DELETE FROM status_notificacoes WHERE id = ?',
        args: [body.id],
      });
      return { status: 200, body: { ok: true } };
    }

    if (action === 'patch_submission') {
      const allowed = ['liquidez', 'previsao_execucao', 'data_execucao'];
      const field = body.field as string;
      if (!allowed.includes(field)) return { status: 400, body: { error: 'Field not allowed' } };
      await db.execute({
        sql: `UPDATE oportunidades SET ${field} = ? WHERE id = ?`,
        args: [body.value ?? null, body.id],
      });
      await marcarEdicao(db, 'oportunidades', String(body.id), autorId, autorNome, new Date().toISOString());
      return { status: 200, body: { ok: true } };
    }

    if (action === 'create_submission') {
      const { status_id } = body;
      const empresa = String(body?.empresa ?? '').trim();
      if (!empresa) return { status: 400, body: { error: 'O nome da empresa é obrigatório.' } };
      const id = randomUUID();
      const now = new Date().toISOString();

      await db.execute({
        sql: `INSERT INTO oportunidades
              (id, created_at, empresa, cnpj, contato_nome, contato_cargo, contato_email,
               contato_telefone, origem, interesse, valor_estimado, parcelas,
               responsavel_id,
               proxima_acao, proxima_acao_em, observacoes,
               cidade, estado, pais, indicado_por, parceria, segmento, briefing,
               temperatura, tipo_projeto, parceria_percentual, indicacao_percentual,
               data_execucao,
               criado_por_id, criado_por_nome)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        args: [
          id, now, empresa,
          texto(body?.cnpj), texto(body?.contato_nome), texto(body?.contato_cargo),
          texto(body?.contato_email), texto(body?.contato_telefone),
          texto(body?.origem), texto(body?.interesse),
          numero(body?.valor_estimado), numero(body?.parcelas),
          texto(body?.responsavel_id),
          texto(body?.proxima_acao), texto(body?.proxima_acao_em), texto(body?.observacoes),
          texto(body?.cidade), texto(body?.estado), texto(body?.pais),
          texto(body?.indicado_por), marca(body?.parceria), texto(body?.segmento),
          texto(body?.briefing),
          texto(body?.temperatura), texto(body?.tipo_projeto),
          // Sem parceria não há percentual: guardar um número solto ali deixaria
          // a conta viva depois de a marca ser desmarcada.
          marca(body?.parceria) ? numero(body?.parceria_percentual) : null,
          // O mesmo vale para a comissão: ela é de quem indicou, e sem
          // indicação não há de quem ser.
          texto(body?.indicado_por) ? numero(body?.indicacao_percentual) : null,
          // Quando a oportunidade já entra vendida, a data do fechamento vem
          // junto: é ela que põe o valor no mês certo do painel.
          texto(body?.data_execucao),
          autorId, autorNome,
        ],
      });

      let currentStatusId: number | null = null;
      let jaEncerrada = false;
      if (status_id) {
        const sc = await db.execute({
          sql: 'SELECT nome, is_conversion, is_excluded FROM status_configs WHERE id = ?', args: [status_id],
        });
        const nome = String(sc.rows[0]?.nome ?? '');
        jaEncerrada = !!Number(sc.rows[0]?.is_conversion) || !!Number(sc.rows[0]?.is_excluded);
        await db.execute({
          sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, status_id, descricao, criado_em, autor_id, autor_nome)
                VALUES (?, 'status_change', ?, ?, ?, ?, ?)`,
          args: [id, status_id, `Movido para ${nome}`, now, autorId, autorNome],
        });
        currentStatusId = Number(status_id);
      }

      // Lançada já vendida ou já perdida, é registro do passado: não há o que
      // atender. O teto é para o WhatsApp lento não segurar quem cadastrou.
      if (!jaEncerrada) {
        let relogio: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          avisarOportunidadeNova(db, [{
            id, empresa, contato: texto(body?.contato_nome), origem: texto(body?.origem), interesse: texto(body?.interesse),
            cargo: texto(body?.contato_cargo), email: texto(body?.contato_email),
            telefone: texto(body?.contato_telefone), briefing: texto(body?.briefing) ?? texto(body?.observacoes),
          }], { id: autorId, nome: autorNome }),
          new Promise<void>(r => { relogio = setTimeout(r, 4000); }),
        ]);
        clearTimeout(relogio);
      }

      // Devolve o card montado: a tela põe a oportunidade no funil sem recarregar a
      // listagem inteira só para ver aparecer o que ela acabou de criar.
      return {
        status: 200,
        body: {
          submission: {
            id, created_at: now,
            empresa,
            cnpj: texto(body?.cnpj),
            contato_nome: texto(body?.contato_nome),
            contato_cargo: texto(body?.contato_cargo),
            contato_email: texto(body?.contato_email),
            contato_telefone: texto(body?.contato_telefone),
            origem: texto(body?.origem),
            interesse: texto(body?.interesse),
            valor_estimado: numero(body?.valor_estimado),
            parcelas: numero(body?.parcelas),
            responsavel_id: texto(body?.responsavel_id),
            responsavel_nome: texto(body?.responsavel_nome),
            proxima_acao: texto(body?.proxima_acao),
            proxima_acao_em: texto(body?.proxima_acao_em),
            cidade: texto(body?.cidade),
            estado: texto(body?.estado),
            pais: texto(body?.pais),
            indicado_por: texto(body?.indicado_por),
            parceria: marca(body?.parceria),
            segmento: texto(body?.segmento),
            briefing: texto(body?.briefing),
            temperatura: texto(body?.temperatura),
            tipo_projeto: texto(body?.tipo_projeto),
            parceria_percentual: marca(body?.parceria) ? numero(body?.parceria_percentual) : null,
            indicacao_percentual: texto(body?.indicado_por) ? numero(body?.indicacao_percentual) : null,
            data_execucao: texto(body?.data_execucao),
            arquivo_count: 0,
            comentario_count: 0,
            pendencia_aberta_count: 0,
            pendencia_total_count: 0,
            current_status_id: currentStatusId,
            status_since: status_id ? now : null,
          },
        },
      };
    }

    if (action === 'update_submission') {
      const subId = String(body?.id ?? '');
      if (!subId) return { status: 400, body: { error: 'id ausente.' } };
      const now = new Date().toISOString();

      // Só entra no SET o campo que veio no corpo: a ficha do painel manda o
      // que foi editado, e reescrever a linha inteira apagaria o que ela não
      // carrega - o motivo da perda, por exemplo, que é gravado noutro gesto.
      const CAMPOS: Record<string, (v: unknown) => unknown> = {
        empresa: v => String(v ?? '').trim() || null,
        cnpj: texto,
        contato_nome: texto,
        contato_cargo: texto,
        contato_email: texto,
        contato_telefone: texto,
        origem: texto,
        interesse: texto,
        valor_estimado: numero,
        parcelas: numero,
        responsavel_id: texto,
        proxima_acao: texto,
        proxima_acao_em: texto,
        observacoes: texto,
        motivo_perda: texto,
        cidade: texto,
        estado: texto,
        pais: texto,
        indicado_por: texto,
        parceria: marca,
        segmento: texto,
        briefing: texto,
        temperatura: texto,
        tipo_projeto: texto,
        parceria_percentual: numero,
        indicacao_percentual: numero,
      };
      const sets: string[] = [];
      const args: unknown[] = [];
      for (const [campo, normalizar] of Object.entries(CAMPOS)) {
        if (body[campo] === undefined) continue;
        sets.push(`${campo}=?`);
        args.push(normalizar(body[campo]));
      }
      // Desmarcou a parceria: o percentual vai junto. Guardá-lo escondido faria
      // a conta voltar sozinha se alguém remarcasse a flag meses depois, com um
      // número que ninguém escolheu de novo.
      if (body.parceria !== undefined && !marca(body.parceria) && !sets.includes('parceria_percentual=?')) {
        sets.push('parceria_percentual=?');
        args.push(null);
      }
      // Apagou quem indicou: a comissão vai junto, pelo mesmo motivo.
      if (body.indicado_por !== undefined && !texto(body.indicado_por)
          && !sets.includes('indicacao_percentual=?')) {
        sets.push('indicacao_percentual=?');
        args.push(null);
      }
      if (sets.length === 0) return { status: 400, body: { error: 'Nada para gravar.' } };
      await db.execute({
        sql: `UPDATE oportunidades SET ${sets.join(', ')} WHERE id=?`,
        args: [...args, subId] as never,
      });
      await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, descricao, criado_em, autor_id, autor_nome)
              VALUES (?, 'edicao', 'Dados editados', ?, ?, ?)`,
        args: [subId, now, autorId, autorNome],
      });
      await marcarEdicao(db, 'oportunidades', subId, autorId, autorNome, now);
      return { status: 200, body: { ok: true } };
    }

    if (action === 'delete_submission') {
      const now = new Date().toISOString();
      await db.execute({
        sql: 'UPDATE oportunidades SET deleted_at = ? WHERE id = ?',
        args: [now, body.id],
      });
      await db.execute({
        sql: `INSERT INTO oportunidade_eventos (oportunidade_id, tipo, descricao, criado_em, autor_id, autor_nome)
              VALUES (?, 'edicao', 'Oportunidade excluída', ?, ?, ?)`,
        args: [body.id, now, autorId, autorNome],
      });
      await marcarEdicao(db, 'oportunidades', String(body.id), autorId, autorNome, now);
      return { status: 200, body: { ok: true } };
    }

    // ── Aceite operacoes CRUD ────────────────────────────────────────────────────

  }

  return { status: 405, body: { error: 'Method not allowed' } };
}
