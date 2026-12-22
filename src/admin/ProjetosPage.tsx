import {
  createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { iniciais, useAuth, useToast } from './AdminApp';
import {
  IconAlert, IconArrowLeft, IconArrowRight, IconBuilding, IconClip, IconClipboard, IconDoc, IconDownload,
  IconFunil,
  IconImage, IconInbox,
  IconChevronDown, IconChevronRight, IconChevronUp, IconChevronUpDown,
  IconChamado, IconDrive, IconEdit, IconEye, IconEyeOff, IconGitHub, IconLink, IconMarcoAndamento,
  IconMarcoBloqueado, IconSpinner,
  IconAgrupar, IconArrastar, IconCalendario, IconCheck, IconExternal, IconOrdenar, IconSearch,
  IconMarcoCancelado, IconMarcoConcluido, IconMarcoPlanejado, IconMarcoValidado,
  IconPlay, IconPlus, IconPrioridadeAlta, IconPrioridadeBaixa, IconPrioridadeMaxima,
  IconRecolher,
  IconPrioridadeMedia, IconTrash,
  IconTriangulo, IconUser, IconVisaoLista, IconVisaoQuadro, IconDashboard,
  IconX, IconZip,
} from '../components/icons';
import { AcaoDaBarra, BarraDeSelecao, CaixaDeMarcar, CaixaDoGrupo } from '../components/BarraDeSelecao';
import { semTextoNoShift, useSelecao } from '../lib/useSelecao';
import FilterDropdown from '../components/FilterDropdown';
import { FiltrosDoPainel } from '../components/FiltrosDoPainel';
import FiltroPeriodo, { dentroDoPeriodo } from '../components/FiltroPeriodo';
import { PLANNING_FUNIL, PROJETO_GERAL } from '../lib/projetoGeral';
import { logoDoCliente } from '../lib/marcas';
import { LogoDoCliente } from '../components/LogoDoCliente';
import { MarcoDeStatus } from '../components/MarcoDeStatus';
import { DESCRICAO_PAPEL, PAPEIS_EQUIPE, porNivelDeContato } from '../lib/papeisDeEquipe';
import { equipeDePartida } from '../lib/equipeDePartida';
import { SkeletonCards, SkeletonTabela } from '../components/Skeleton';
import { CartaoKpi, CartoesKpiEsqueleto } from '../components/CartaoKpi';
import { Abas, AbaPainel } from '../components/Abas';
import { SegSwitch } from '../components/SegSwitch';
import { Chave } from '../components/Chave';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import { SeletorVinculo, Chip, ChipReuniao } from '../components/VinculoReuniao';
import {
  ComNegrito, ReuniaoModal, lerAcoes, lerDados, lerTopicos, type TopicoReuniao,
} from '../components/ReuniaoModal';
import { EntregaModal } from '../components/EntregaModal';
import { PilulaDeStatus } from '../components/PilulaDeStatus';
import { CampoTexto } from '../components/CampoTexto';
import { TextoRico } from '../components/TextoRico';
import type { Transcricao } from '../components/BotaoTranscricao';
import { Dialogo } from '../components/Dialogo';
import {
  exportar as exportarPacote, type ComentarioExport,
  type Pacote as PacoteExport, type SubtarefaExport, passosEmOrdem,
} from '../lib/exportarTarefas';
import { dia as fmtData, diaCurto as fmtDataCurta, prazoEmComum, tamanho as fmtTamanho, tempoRelativo } from '../lib/datas';
import { ancorar, LISTA_FECHADA, type PosicaoDaLista } from '../lib/ancorar';
import { contemTermo, numeroNaBusca } from '../lib/texto';
import { arquivosColados } from '../lib/colarArquivos';
import {
  DIMENSOES, chavesDe, comparadorDe, marcaDaLinha as marcaFora, type Dimensao,
} from '../lib/agrupamento';
// Reexportadas: moraram aqui e metade do sistema as importa deste arquivo. A
// definição saiu para a lib porque o formulário de tarefa, compartilhado com a
// tela de Tarefas, também precisa delas - e importá-las daqui fecharia um ciclo.
export {
  COR_PRIORIDADE, ICONE_PRIORIDADE, PRIORIDADES, PRIORIDADE_PADRAO,
} from '../lib/prioridades';
export { useFecharNoFundo } from '../lib/useFecharNoFundo';
export type { Reuniao } from '../components/SecaoReunioes';
import {
  COR_PRIORIDADE, DESCRICAO_PRIORIDADE, ICONE_PRIORIDADE, PRIORIDADES, PRIORIDADE_PADRAO, porUrgencia,
} from '../lib/prioridades';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
// O quadro e o calendário das entregas moram em `components`, numa
// implementação só, para as telas que os mostram não divergirem.
import {
  CalendarioEntregas, QuadroEntregas, SwitcherVisao, type ItemVisao, type Visao,
} from '../components/VisoesEntregas';
import { useRevelar } from '../lib/useRevelar';
import { Donut, type FatiaDonut } from '../components/Donut';
// O mesmo formulário da tela de Tarefas: o quadro da semana abre a tarefa aqui,
// e uma cópia local divergiria dela no primeiro campo novo.
import {
  AvatarVazio,
  AVISO_DO_CHAMADO, AVISO_DOS_CHAMADOS, ConfirmarExclusao, entregasDoRascunho, FormularioTarefa, indexarEtiquetas,
  tarefaGravada, TITULO_PADRAO, veioDeChamado,
  type EtapaTarefa, type Etiquetario, type EtiquetaTarefa, type Rascunho as RascunhoTarefa,
} from './FormularioTarefa';
import { LinhasDeAcesso, senhaDoAcesso } from './LinhasDeAcesso';
import { travaDeEtapas, type TravaDeEtapa } from '../lib/moverEtapa';
import { AvisoDaTrava, type Barrado } from './AvisoDaTrava';
import { PreviaArquivo } from '../components/PreviaArquivo';
import { SelectSistema } from '../components/SelectSistema';
import { CorpoRecolhivel, TituloRecolhivel, useSecaoRecolhivel } from '../components/SecaoRecolhivel';
import { CampoBusca } from '../components/CampoBusca';
import { DatePicker } from '../components/DatePicker';
import { BotaoTelaCheia } from '../components/BotaoTelaCheia';
import { COR_STATUS_PROJETO } from '../lib/statusDoProjeto';
import { useTelaCheia } from '../lib/useTelaCheia';
import { COR_ENTREGA, ICONE_ENTREGA } from '../lib/etapasEntrega';
import { DonosDaTarefa } from '../components/DonosDaTarefa';
import { AcaoCopiarLink, AcaoDuplicar, CartaoDaTarefa, RegraDoRetornoNoQuadro } from './CartaoDaTarefa';
import { regraDoRetorno, type Retorno } from '../lib/retornos';
import { SeletorPessoas } from '../components/SeletorPessoas';
import { CampoPontosFocais } from '../components/CampoPontosFocais';
import { chaveDoNome, limparContatoFocal, nomesDistintos, type ContatoFocal } from '../lib/pontosFocais';
import {
  CamposDeContatoFocal, contatosPorNome, PontosFocaisComContato, type RascunhoDeContato,
} from '../components/ContatosFocais';
import {
  SecaoReunioes, type Reuniao, type ReuniaoFF,
} from '../components/SecaoReunioes';
import { ContaAnimada } from '../components/ContaAnimada';
import { AbasPilula, FaixaDaPagina } from '../components/FaixaDaPagina';
import { entregasDa } from '../lib/entregasDaTarefa';
import { comecarArraste, terminarArraste, useMovimentoDosCartoes, useVagaDaColuna } from '../lib/arrasteDoQuadro';
import { useSubpagina } from '../lib/subpagina';
import { esquecerFicha, lerRota, linkDe, navegar, rotaAtual, useFichaNaRota, useParametroNaRota } from '../lib/rotas';
import { IconFiltros } from '../components/icons';
import { useDicaRica } from '../components/DicaRica';
import { ConteudoDaDicaDoProjeto, corDoProjeto } from '../components/DicaDoProjeto';

// ─────────────────────────────────────────────────────────────────────────────
//  Projetos - o cadastro dos projetos da casa e o acompanhamento de cada um.
//
//  Duas abas sobre a mesma lista, porque são duas perguntas diferentes:
//    Geral    → "quais projetos existem?"   cadastro, edição e exclusão.
//    Planning → "o que cada um faz esta semana?"  a reunião de planejamento.
//
//  A segunda não é leitura: é a tela em que a semana é montada com o time, e o
//  que se combina ali fica gravado por projeto e por semana.
// ─────────────────────────────────────────────────────────────────────────────

export const STATUS_PROJETO = ['Em andamento', 'Pausado', 'Concluído', 'Cancelado'] as const;

/** Cor de cada status. A tabela mora em `lib/statusDoProjeto`, que a busca
 *  rápida também lê. */
const COR_STATUS = COR_STATUS_PROJETO;

/** Como a lista de entregas pode ser ordenada. A prioridade é o padrão: é a
 *  fila combinada com o cliente, e é por ela que a lista deve ser lida - tanto
 *  na visão geral quanto dentro de cada grupo. A de criação fica como escolha,
 *  para quem quiser ver a sequência em que elas foram cadastradas. */
const ORDENS_ENTREGA = [
  { valor: 'prioridade', label: 'Prioridade' },
  { valor: 'criacao', label: 'Ordem de criação' },
  { valor: 'titulo', label: 'Título (A a Z)' },
  { valor: 'prazo', label: 'Prazo mais próximo' },
  { valor: 'status', label: 'Etapa' },
] as const;

/** Estados possíveis de uma entrega, para exibição. Só dois são escolhidos por
 *  alguém: ver `RESOLUCAO_ENTREGA`. */
export const STATUS_ENTREGA = [
  'Triagem', 'Planejada', 'Em andamento', 'Bloqueada', 'Entregue', 'Validada', 'Cancelada',
] as const;
/** Antes de virar plano: a entrega chegou e alguém ainda vai decidir o que
 *  fazer com ela. É escolhida à mão, como as resoluções, e por isso não se
 *  desfaz sozinha quando uma tarefa começa a andar. */
export const ENTREGA_TRIAGEM = 'Triagem';
/** Saiu da nossa mão. Ainda não é o fim: o cliente pode pedir ajuste. */
export const ENTREGA_ENTREGUE = 'Entregue';
/** O cliente deu o aceite. É este que conta como pronto. */
export const ENTREGA_VALIDADA = 'Validada';
export const ENTREGA_CANCELADA = 'Cancelada';
/** Cada estado é provado pela sua própria evidência: o comprovante do que foi
 *  enviado não serve de aceite do cliente, e vice-versa. */
export const PROVA_DA_ETAPA: Record<string, string> = {
  [ENTREGA_ENTREGUE]: 'Entrega',
  [ENTREGA_VALIDADA]: 'Validação',
};

/** O que uma pessoa decide. "Em andamento" e "Bloqueada" saem das tarefas da
 *  entrega - respectivamente, ter tarefa em curso e ter tarefa com etiqueta de
 *  bloqueio - e por isso não estão aqui. "Planejada" é o estado de partida e o
 *  destino de quem reabre uma entrega resolvida. */
export const RESOLUCAO_ENTREGA = [ENTREGA_ENTREGUE, ENTREGA_VALIDADA, ENTREGA_CANCELADA] as const;
export const ENTREGA_PLANEJADA = 'Planejada';
/** O que uma pessoa consegue escolher no marco: a triagem, que vem antes do
 *  plano, e as três resoluções. */
export const ESCOLHAS_DO_MARCO = [ENTREGA_TRIAGEM, ...RESOLUCAO_ENTREGA] as const;

/** Com que etiqueta o arquivo entra. A classificação fina é feita na linha
 *  do anexo, depois de ver o que subiu. */
const ETIQUETA_PADRAO = 'Documento';

const ETIQUETAS = ['Proposta', 'Contrato', 'Documento', 'Slide', 'Planilha', 'Outro'] as const;

/** Papéis da equipe. Gestor vem primeiro porque é o que a aba de gestão destaca. */
export { PAPEIS_EQUIPE } from '../lib/papeisDeEquipe';

/** Tipos de projeto da casa. Lista fechada de propósito: campo livre viraria
 *  "BI", "bi" e "Business Intelligence" na mesma base, e o filtro não fecharia. */
export const TIPOS_PROJETO = ['BI', 'IA', 'SaaS', 'Automação', 'Integração', 'App', 'Site', 'Consultoria', 'Outro'] as const;


/** Anexo grande vira base64 ainda maior (~33% a mais) e o corpo do POST estoura.
 *  8 MB é o teto confortável para o limite de 20 MB do endpoint. */
const LIMITE_ANEXO = 8 * 1024 * 1024;

interface Pessoa { id: string; nome: string; email: string; foto_url: string | null }
interface Membro extends Pessoa { papel: string; ativo?: boolean }

export interface Arquivo {
  id: number;
  projeto_id: string;
  etiqueta: string;
  nome: string;
  tipo: string;
  tamanho: number;
  criado_em: string;
  criado_por_nome: string | null;
}

export interface Evidencia {
  id: number;
  entrega_id: number;
  nome: string;
  tipo: string;
  tamanho: number;
  /** O que o arquivo prova. */
  comentario: string | null;
  /** Qual afirmação ele sustenta: "Entrega" ou "Validação". */
  etapa: string;
  criado_em: string;
  criado_por_nome: string | null;
}

/** Um anexo da entrega: o que ela carrega de material, sem ser prova de nada.
 *  O conteúdo não vem na listagem - ele desce quando alguém pede o arquivo. */
export interface ArquivoDaEntrega {
  id: number;
  entrega_id: number;
  nome: string;
  tipo: string;
  tamanho: number;
  criado_em: string;
  criado_por_nome: string | null;
}

export interface Entrega {
  id: number;
  projeto_id: string;
  titulo: string;
  descricao: string | null;
  /** Onde a entrega vive: o primeiro nível (empresa, frente, produto) e o
   *  segundo (a área dentro dele). Era um campo só, "categoria" - e entrega de
   *  duas naturezas virava texto colado com hífen no meio, que nenhum
   *  agrupamento sabia separar. */
  marcador: string | null;
  submarcador: string | null;
  status: string;
  prazo: string | null;
  /** A fila da area do cliente: 1 e o que vem primeiro. Nao e unica - cada area
   *  monta a sua, entao duas entregas de areas diferentes podem ser 1 ao mesmo
   *  tempo. Nulo e "ainda nao priorizada". */
  prioridade: number | null;
  responsaveis: string[];
  /** Quem responde pela entrega do lado do cliente: nomes, e não usuários. É a
   *  coluna de ponto focal da visão executiva. */
  pontos_focais: string[];
  /** Saíram da tela em favor dos anexos, mas continuam na coluna: uma tela que
   *  não conhece mais o campo não pode apagar o que foi guardado antes dela. */
  links: { label: string; url: string }[];
  ordem: number;
  evidencias: Evidencia[];
  /** O documento, a imagem, a planilha que a entrega carrega. Sem o conteúdo:
   *  ele desce quando alguém pede aquele arquivo. */
  arquivos: ArquivoDaEntrega[];
  /** Vêm do servidor, deduzidos das tarefas ligadas a esta entrega. O `status`
   *  acima já chega deduzido junto - só resolução manual sobrevive à dedução. */
  tarefas_total: number;
  tarefas_feitas: number;
  /** Fração concluída das tarefas desta entrega, já calculada pelo servidor. */
  progresso: number;
}

/** Tarefa do projeto. Mora aqui, e não na tela de Tarefas, porque é dado de
 *  projeto: chega na mesma carga e é dela que sai o andamento das entregas. */
export interface Tarefa {
  id: number;
  /** O projeto principal: o primeiro da lista. É dele a entrega da tarefa e a
   *  ordem dela no quadro. */
  projeto_id: string;
  /** Todos os projetos a que a tarefa pertence, com o principal na frente. A
   *  mesma tarefa aparece na lista de cada um deles - é uma só, vista de dois
   *  lugares, e não uma cópia em cada. */
  projetos?: string[];
  /** A entrega principal. Nulo quando a tarefa não pende de nenhum marco. */
  entrega_id: number | null;
  /** Todas as entregas a que a tarefa serve, com a principal na frente. Ela
   *  conta no progresso de cada uma. Ausente em tarefa antiga: aí é só a
   *  principal (ver `entregasDa`). */
  entregas?: number[];
  titulo: string;
  /** Ausente na carga da tela de Tarefas, que viaja sem o texto: ele desce
   *  quando a ficha abre. Ausente não é vazia - não grave por cima. */
  descricao?: string | null;
  status: string;
  prioridade: string;
  /** Quanto trabalho ela dá: Difícil, Moderada ou Simples. Vazia enquanto
   *  ninguém dimensionou - e vazia é resposta. */
  complexidade?: string | null;
  /** Quem cuida da tarefa. Lista, porque trabalho a quatro mãos é o normal e
   *  não a exceção - e é o mesmo formato que a entrega já usa. */
  responsaveis: string[];
  /** O primeiro da lista, espelhado pelo servidor na coluna antiga. Fica de pé
   *  para uma volta atrás do código não perder o dono; a lista é quem manda. */
  responsavel_id: string | null;
  responsavel_nome: string | null;
  responsavel_email: string | null;
  responsavel_foto: string | null;
  prazo: string | null;
  etiquetas: string[];
  ordem: number;
  concluida_em: string | null;
  criado_em: string;
  /** Quantos comentários a conversa tem. Só o número: o conteúdo desce quando
   *  o card abre. */
  comentarios?: number;
  /** Quantos arquivos vieram pendurados nesses comentários. */
  anexos?: number;
  /** Quantas vezes ela voltou para trás depois de entregue (ver
   *  `src/lib/retornos.ts`). Ausente quando nunca voltou. */
  retornos?: number;
  /** A volta mais recente: de onde, para onde, quando e quem. É ela que o selo
   *  do card conta. */
  ultimo_retorno?: Retorno | null;
  /** As datas do último ano em que ela foi entregue e em que voltou: a taxa de
   *  retorno do painel. */
  entregues_em?: string[];
  retornos_em?: string[];
}

/** Entrega ainda sem id, montada no cadastro de um projeto novo. */
export interface EntregaPendente {
  titulo: string;
  descricao: string;
  marcador: string;
  submarcador: string;
  status: string;
  prazo: string;
  /** Ver `Entrega.prioridade`. Vazio no formulário vira nulo. */
  prioridade: number | null;
  responsaveis: string[];
  /** Ver `Entrega.pontos_focais`. */
  pontos_focais: string[];
  /** O contato de quem está em `pontos_focais`, quando o formulário o mostrou.
   *  Vai para o projeto, e não para a entrega: vale em todas as dela. */
  contatos_focais?: ContatoFocal[];
}

/** Um acesso do projeto: o login do portal entregue, do painel do cliente, do
 *  ambiente de homologação.
 *
 *  A senha não vem junto: a listagem diz apenas se existe uma, e o conteúdo
 *  desce por ação própria quando alguém pede para ver ou copiar. Ela também
 *  não sai para o cliente - é acesso da equipe, não do cliente. */
export interface AcessoDoProjeto {
  id: number;
  rotulo: string;
  usuario: string | null;
  url: string | null;
  tem_senha: boolean;
}

export interface Projeto {
  id: string;
  codigo: string | null;
  nome: string;
  descricao: string | null;
  cliente_id: string | null;
  cliente_nome: string | null;
  tipo: string | null;
  /** Os endereços do projeto, com nome e URL. Vêm prontos do servidor, que
   *  resolve os formatos antigos - a lista de strings e o campo único. */
  repositorios: LinkDoProjeto[];
  drives: LinkDoProjeto[];
  /** Endereço do que foi entregue. É o único link do projeto que o cliente vê. */
  link_portal: string | null;
  objetivo: string | null;
  status: string;
  prioridade: string;
  data_inicio: string | null;
  previsao_entrega: string | null;
  progresso: number;
  observacoes: string | null;
  equipe: Membro[];
  arquivos: Arquivo[];
  /** Da reunião mais recente para a mais antiga. */
  reunioes: Reuniao[];
  /** Na ordem em que foram criadas. */
  entregas: Entrega[];
  /** Todas as do projeto, presas a uma entrega ou soltas. */
  tarefas: Tarefa[];
  /** Os logins que a equipe usa neste projeto. Sem as senhas. */
  acessos: AcessoDoProjeto[];
  /** O WhatsApp e o e-mail dos pontos focais, um por pessoa no projeto. */
  contatos_focais?: ContatoFocal[];
  criado_em: string;
  /** Link do painel de chamados do cliente. Nulo com o painel desligado. */
  chamados_token?: string | null;
  /** Posição do projeto na reunião de planning, arrumada arrastando as
   *  divisórias. Nula é "ainda não ordenado". */
  planning_ordem?: number | null;
}

interface Cliente { id: string; nome: string }

/** Anexo ainda não enviado. Projeto novo só ganha id depois de salvo, então os
 *  arquivos ficam aqui até existir a que anexá-los. */
interface AnexoPendente {
  etiqueta: string; nome: string; tipo: string; tamanho: number; base64: string;
}

const VAZIO = {
  nome: '', descricao: '', cliente_id: '', tipo: '',
  repositorios: [] as LinkDoProjeto[],
  drives: [] as LinkDoProjeto[],
  link_portal: '',
  entregas: [] as EntregaPendente[],
  status: 'Em andamento' as string, prioridade: PRIORIDADE_PADRAO as string,
  equipe: [] as { usuario_id: string; papel: string }[],
  data_inicio: '', previsao_entrega: '', observacoes: '',
  // Sem controle no formulário: o progresso passa a ser automático. Continua no
  // rascunho porque o update grava a coluna - se saísse daqui, toda edição
  // devolveria 0 ao banco e apagaria o andamento.
  progresso: 0,
};

type Rascunho = typeof VAZIO;

/** As entregas que todo projeto novo já nasce tendo. São as três cerimônias por
 *  que todo projeto da casa passa, e deixá-las prontas poupa recadastrá-las uma
 *  a uma e evita que cada projeto invente um nome diferente para a mesma coisa.
 *  São entregas comuns depois de criadas: dá para renomear, adiar ou apagar
 *  antes mesmo de salvar. */
const MARCADOR_DE_PARTIDA = 'Ritos';

const ENTREGAS_DE_PARTIDA = [
  {
    titulo: 'Kickoff',
    descricao: 'Reunião de abertura com o cliente: alinhamento de escopo, prazos, '
      + 'responsáveis de cada lado e canais de comunicação.',
  },
  {
    titulo: 'Levantamento de Requisitos',
    descricao: 'Coleta e registro do que o sistema precisa fazer, fechada com o '
      + 'documento de requisitos aprovado pelo cliente.',
  },
  {
    titulo: 'Signoff',
    descricao: 'Aceite formal do cliente sobre o que foi entregue, encerrando o '
      + 'escopo acordado.',
  },
  {
    // Depois do aceite, e não antes: perguntar como foi enquanto o escopo ainda
    // está aberto mede uma coisa que ainda vai mudar.
    titulo: 'Pesquisa de Satisfação',
    descricao: 'Envio e apuração da pesquisa de satisfação com o cliente depois '
      + 'da entrega, com o resultado anexado como evidência.',
  },
];

/** Uma lista nova a cada projeto: devolver sempre o mesmo array deixaria dois
 *  formulários abertos mexendo na mesma lista. */
function entregasDePartida(): EntregaPendente[] {
  return ENTREGAS_DE_PARTIDA.map(e => ({
    titulo: e.titulo,
    descricao: e.descricao,
    marcador: MARCADOR_DE_PARTIDA,
    submarcador: '',
    status: ENTREGA_PLANEJADA,
    prazo: '', prioridade: null, responsaveis: [], pontos_focais: [], links: [],
  }));
}

/** O nome com que o projeto nasce. Ele é criado no clique, e nome vazio não
 *  passa pela gravação - este fica no campo, já selecionado, para a primeira
 *  tecla o trocar. */
/** O mesmo texto da tarefa, e de propósito: as duas gavetas nascem iguais, com
 *  o nome de partida marcado, e a primeira tecla substitui em vez de escrever
 *  depois dele. Dois textos diferentes para o mesmo gesto fariam a segunda
 *  gaveta parecer outra coisa. */
export const NOME_PADRAO = 'Sem título';

/** O rascunho de um projeto recém-nascido. Só entra aqui o que é verdade sem
 *  perguntar a ninguém: a equipe de sempre e os ritos da casa. Cliente, tipo e
 *  datas ficam vazios de propósito - chutá-los poria no quadro de todo mundo um
 *  projeto dizendo coisas que ninguém decidiu.
 *
 *  O formulário abre exatamente com isto, e é isto que vai para o banco no
 *  clique: se os dois divergissem, a primeira gravação automática devolveria
 *  campos vazios por cima do que acabou de ser criado. */
function rascunhoDePartida(usuarioId?: string, pessoas: Pessoa[] = []): Rascunho {
  return {
    ...VAZIO,
    nome: NOME_PADRAO,
    equipe: equipeDePartida(pessoas, usuarioId),
    entregas: entregasDePartida(),
  };
}

/** Dias até a entrega. Negativo é atraso. */
function diasPara(v: string | null): number | null {
  if (!v) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${v}T00:00:00`).getTime() - hoje.getTime()) / 86400000);
}

/** O gestor sai da própria equipe, não de uma coluna separada: um só lugar
 *  define quem faz o quê no projeto. */
const gestorDe = (p: Projeto) => p.equipe.find(m => m.papel === 'Gestor') ?? null;

/** Fração de entregas concluídas. O servidor guarda o mesmo número em
 *  `progresso`; calcular aqui evita a tela mostrar valor velho entre a gravação
 *  de uma entrega e o recarregamento. */
/** Conteúdo do arquivo em base64, sem o prefixo `data:`. Serve tanto ao anexo
 *  do projeto quanto à evidência de entrega. */
function lerBase64(f: File): Promise<string> {
  return new Promise(resolve => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
    fr.readAsDataURL(f);
  });
}

/** Anel de progresso, no lugar da barra: ocupa a largura de um ícone e a fatia
 *  preenchida se lê de relance, que é o que uma linha de tabela pede. */
function AnelProgresso({ valor, size = 15 }: { valor: number; size?: number }) {
  const v = Math.min(100, Math.max(0, valor));
  const r = 7;
  const volta = 2 * Math.PI * r;
  const cor = v === 100 ? COR_ENTREGA[ENTREGA_VALIDADA] : 'var(--gray)';
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true"
      style={{ flexShrink: 0 }}>
      <circle cx="9" cy="9" r={r} stroke="var(--gray3)" strokeWidth="2.4" />
      <circle cx="9" cy="9" r={r} stroke={cor} strokeWidth="2.4" strokeLinecap="round"
        className="anel-enche"
        style={{ ['--anel' as string]: `${(v / 100) * volta}`, ['--volta' as string]: `${volta}` }}
        strokeDasharray={`${(v / 100) * volta} ${volta}`} transform="rotate(-90 9 9)" />
    </svg>
  );
}

/** Valor pelo qual cada coluna ordena. Texto sai como texto, escala sai como
 *  posição na escala - ordenar prioridade em ordem alfabética colocaria "Baixa"
 *  antes de "Urgente", que é o contrário do que se quer ver. */
const CHAVE_ORDEM: Record<string, (p: Projeto) => string | number> = {
  projeto: p => p.nome.toLocaleLowerCase('pt-BR'),
  cliente: p => p.cliente_nome?.toLocaleLowerCase('pt-BR') ?? '\uffff',
  prioridade: p => PRIORIDADES.indexOf((p.prioridade ?? PRIORIDADE_PADRAO) as typeof PRIORIDADES[number]),
  gestor: p => gestorDe(p)?.nome.toLocaleLowerCase('pt-BR') ?? '\uffff',
  // Sem data vai para o fim: projeto sem prazo não disputa urgência.
  entrega: p => p.previsao_entrega ?? '9999-99-99',
  progresso: p => progressoDe(p),
  status: p => STATUS_PROJETO.indexOf(p.status as typeof STATUS_PROJETO[number]),
};

function progressoDe(p: Projeto): number {
  // Só a validada conta como pronta: entregue e ainda sem o aceite é trabalho
  // que pode voltar. Cancelada sai da conta: deixou de ser trabalho a fazer.
  const valem = (p.entregas ?? []).filter(e => e.status !== ENTREGA_CANCELADA);
  if (!valem.length) return 0;
  return Math.round((valem.filter(e => e.status === ENTREGA_VALIDADA).length / valem.length) * 100);
}

function ChipStatus({ status }: { status: string }) {
  const cor = COR_STATUS[status] ?? 'var(--gray)';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700,
      color: cor, background: `${cor}14`, padding: '3px 9px', borderRadius: 'var(--radius-pill)',
      whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cor }} />
      {status}
    </span>
  );
}

function Barra({ valor }: { valor: number }) {
  const v = Math.min(100, Math.max(0, valor));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 130 }}>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--gray3)', overflow: 'hidden' }}>
        <div className="barra-cresce" style={{
          width: `${v}%`, height: '100%', borderRadius: 3,
          background: 'var(--yellow)', transition: 'width var(--transition)',
        }} />
      </div>
      <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gray)', minWidth: 32, textAlign: 'right' }}>
        <ContaAnimada valor={`${v}%`} />
      </span>
    </div>
  );
}

function Avatar({ nome, foto, size = 22 }: { nome: string; foto?: string | null; size?: number }) {
  // URL do Google expira e volta 403. Quando a imagem falha, o avatar cai nas
  // iniciais em vez de deixar o quadrado quebrado na tela.
  const [falhou, setFalhou] = useState(false);

  if (foto && !falhou) {
    return (
      <img
        src={foto}
        alt=""
        // Sem isto o Google recusa a imagem servida de outra origem.
        referrerPolicy="no-referrer"
        onError={() => setFalhou(true)}
        title={nome}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
      />
    );
  }

  return (
    <span style={{
      width: size, height: size, borderRadius: '50%', background: 'var(--yellow)',
      color: 'var(--on-yellow)', fontSize: size * 0.43, fontWeight: 800,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}>{iniciais(nome)}</span>
  );
}

/** Só aparece dentro de linha de tabela, onde o nome é dado secundário: 12px,
 *  como as outras colunas. Herdando os 13px da tabela ele pesava mais que o
 *  nome do projeto ao lado. */
function Gestor({ nome, email, foto }: { nome: string | null; email: string | null; foto?: string | null }) {
  if (!nome) return <span style={{ fontSize: 12, color: 'var(--gray2)' }}>Sem gestor</span>;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12 }}
      title={email ?? undefined}>
      <Avatar nome={nome} foto={foto} size={20} />{nome}
    </span>
  );
}

// ── Anexos ──────────────────────────────────────────────────────────────────

/** Cor e desenho pelo tipo do arquivo. As classes `pdf`, `img` e `zip` já
 *  existem para a lista de anexos do Funil. */
function iconeArquivo(nome: string, tipo: string) {
  const ext = nome.slice(nome.lastIndexOf('.')).toLowerCase();
  if (tipo === 'application/pdf' || ext === '.pdf') return { classe: 'pdf', icone: <IconDoc size={15} /> };
  if (tipo === 'application/zip' || ext === '.zip') return { classe: 'zip', icone: <IconZip size={15} /> };
  if (tipo.startsWith('image/')) return { classe: 'img', icone: <IconImage size={15} /> };
  return { classe: '', icone: <IconClip size={15} /> };
}

/** Gatilho compacto para trocar a classificação dentro de uma linha, no mesmo
 *  desenho que o Funil usa nos anexos. Serve a etiqueta do arquivo e ao papel
 *  da pessoa: as duas listas são curtas e moram do lado direito da linha. */
function SeletorCompacto({ valor, opcoes, titulo, icones, descricoes, onChange }: {
  valor: string;
  opcoes: readonly string[];
  titulo: string;
  /** Desenho por opção. Sem isto o seletor mostra só o texto. */
  icones?: Record<string, (p: { size?: number }) => JSX.Element>;
  /** O que a opção quer dizer, como na régua de urgência: o nome sozinho deixa
   *  a escolha no gosto de cada um. */
  descricoes?: Record<string, string>;
  onChange: (v: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  function abrir() {
    // Com descrição cada linha ocupa duas: sem contar isso, a lista abria
    // medindo metade da altura que ia ter.
    // Com descrição, cada linha ocupa duas e a caixa precisa de largura para a
    // frase caber: sem isso ela nasce do tamanho do gatilho, que é um chip.
    setPos(ancorar(triggerRef.current!, opcoes.length * (descricoes ? 2 : 1),
      descricoes ? 250 : undefined));
    setAberto(a => !a);
  }
  useDropdownDismiss(aberto, [triggerRef, dropRef], () => setAberto(false));

  return (
    <>
      <button ref={triggerRef} type="button" className="anexo-cat-trigger" title={titulo} onClick={abrir}>
        {icones?.[valor]?.({ size: 13 })}
        <span>{valor}</span>
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10000 }}>
          {opcoes.map(o => (
            <div key={o} className={`status-select-option${o === valor ? ' active' : ''}`}
              onClick={() => { onChange(o); setAberto(false); }}>
              {icones?.[o]?.({ size: 13 })}
              <span style={{ minWidth: 0 }}>
                {o}
                {descricoes?.[o] && (
                  <span className="select-opcao-descricao">{descricoes[o]}</span>
                )}
              </span>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

/**
 * Os anexos de uma entrega.
 *
 * Substituiu o campo de referências, que era uma lista de links: link some,
 * muda de dono e depende de quem tem acesso à pasta do outro lado. O arquivo
 * que importa fica aqui, junto do marco a que ele pertence.
 *
 * A seção só aparece quando há o que mostrar ou quem possa anexar: entrega
 * vazia lida por quem não edita não ganha um cabeçalho anunciando o nada.
 */
function AnexosDaEntrega({ entregaId, arquivos, somenteLeitura, onAnexar, onRemover, onVer, onBaixar }: {
  entregaId: number;
  arquivos: ArquivoDaEntrega[];
  somenteLeitura: boolean;
  onAnexar: (entregaId: number, arquivos: FileList) => void;
  onRemover: (a: ArquivoDaEntrega) => void;
  onVer: (a: ArquivoDaEntrega) => void;
  onBaixar: (a: ArquivoDaEntrega) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  if (arquivos.length === 0 && somenteLeitura) return null;

  return (
    <div style={{ marginTop: 10 }}>
      <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em',
        textTransform: 'uppercase', color: 'var(--gray2)', margin: '0 0 5px' }}>
        Anexos
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {arquivos.map(a => (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
            <span style={{ color: 'var(--gray2)' }}><IconClip size={12} /></span>
            <span style={{ flex: 1, minWidth: 0, color: 'var(--black)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.nome}>
              {a.nome}
            </span>
            <span style={{ color: 'var(--gray2)', fontSize: 10.5 }}>{fmtTamanho(a.tamanho)}</span>
            <button type="button" className="file-eye-btn" title="Visualizar"
              aria-label={`Visualizar ${a.nome}`} onClick={() => onVer(a)}>
              <IconEye size={13} />
            </button>
            <button type="button" className="admin-file-download" title="Baixar"
              aria-label={`Baixar ${a.nome}`} onClick={() => onBaixar(a)}>
              <IconDownload size={12} />
            </button>
            {!somenteLeitura && (
              <button type="button" className="file-delete-btn" title="Remover anexo"
                aria-label={`Remover ${a.nome}`} onClick={() => onRemover(a)}>
                <IconTrash size={12} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!somenteLeitura && (
        <>
          <button type="button" className="entrega-anexar" style={{ marginTop: 6 }}
            onClick={() => entrada.current?.click()}
            title={`Anexar arquivo · máx. ${fmtTamanho(LIMITE_ANEXO)}`}>
            <IconPlus size={12} /> Anexar arquivo
          </button>
          <input ref={entrada} type="file" multiple hidden
            onChange={ev => {
              if (ev.target.files?.length) onAnexar(entregaId, ev.target.files);
              ev.target.value = '';
            }} />
        </>
      )}
    </div>
  );
}

function LinhaAnexo({ nome, tamanho, tipo, etiqueta, somenteLeitura, onEtiqueta, onBaixar, onVer, onRemover }: {
  nome: string; tamanho: number; tipo: string; etiqueta: string;
  somenteLeitura: boolean;
  onEtiqueta: (v: string) => void;
  /** Ausentes no anexo que ainda não subiu: não há de onde baixar nem o que ver. */
  onBaixar?: () => void;
  onVer?: () => void;
  onRemover: () => void;
}) {
  const { classe, icone } = iconeArquivo(nome, tipo);
  return (
    <div className="admin-file-item">
      <div className={`detail-file-icon ${classe}`}>{icone}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--black)', margin: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={nome}>
          {nome}
        </p>
        <p style={{ fontSize: 11, color: 'var(--gray2)', margin: '1px 0 0' }}>
          {fmtTamanho(tamanho)}{onBaixar ? '' : ' · ainda não enviado'}
        </p>
      </div>
      {somenteLeitura
        ? <span className="anexo-cat-trigger" style={{ cursor: 'default' }}>{etiqueta}</span>
        : <SeletorCompacto valor={etiqueta} opcoes={ETIQUETAS} titulo="Etiqueta" onChange={onEtiqueta} />}
      {onVer && (
        <button type="button" className="file-eye-btn" title="Visualizar"
          aria-label={`Visualizar ${nome}`} onClick={onVer}>
          <IconEye size={13} />
        </button>
      )}
      {onBaixar && (
        <button type="button" className="admin-file-download" title="Baixar"
          aria-label={`Baixar ${nome}`} onClick={onBaixar}>
          <IconDownload size={13} />
        </button>
      )}
      {!somenteLeitura && (
        <button type="button" className="file-delete-btn" title="Remover anexo"
          aria-label={`Remover ${nome}`} onClick={onRemover}>
          <IconTrash size={13} />
        </button>
      )}
    </div>
  );
}

/** Campo de endereço com o atalho de abrir ao lado. O botão só aparece com o
 *  campo preenchido: convidar para um link vazio é oferecer uma aba em branco. */
function CampoEndereco({ rotulo, valor, placeholder, dica, somenteLeitura, onChange }: {
  rotulo: string;
  valor: string;
  placeholder: string;
  /** Linha de apoio abaixo do campo, para quando o rótulo não basta. */
  dica?: string;
  somenteLeitura: boolean;
  onChange: (v: string) => void;
}) {
  const limpo = valor.trim();
  const abrir = () => window.open(limpo, '_blank', 'noopener,noreferrer');

  return (
    <div className="form-group">
      <label className="form-label">{rotulo}</label>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {somenteLeitura ? (
          // Em leitura o endereço é o próprio link: quem vê uma URL na tela
          // tenta clicar nela, e não no botão ao lado.
          limpo ? (
            <a className="campo-endereco-link" href={limpo}
              target="_blank" rel="noopener noreferrer" title={limpo}>
              {limpo}
            </a>
          ) : (
            <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: 'var(--gray2)' }}>
              Não informado
            </span>
          )
        ) : (
          <input className="form-input" style={{ flex: 1, minWidth: 0 }} value={valor}
            onChange={e => onChange(e.target.value)} placeholder={placeholder} />
        )}
        {limpo && (
          <button type="button" className="secao-add" style={{ width: 34, height: 34 }}
            onClick={abrir} title={`Abrir ${rotulo.toLocaleLowerCase('pt-BR')} numa aba nova`}
            aria-label={`Abrir ${rotulo} numa aba nova`}>
            <IconExternal size={14} />
          </button>
        )}
      </span>
      {dica && <p className="form-hint" style={{ marginTop: 4 }}>{dica}</p>}
    </div>
  );
}

/** Quantos repositórios cabem num projeto. O mesmo número está no servidor, que
 *  é quem recusa o terceiro: aqui ele só decide quando o botão de somar some.
 *
 *  Pasta do Drive não tem teto: um projeto tem quantas o cliente tiver. */
const MAX_REPOSITORIOS = 2;

/** Um endereço do projeto: o nome que se lê e o endereço que se abre. */
export interface LinkDoProjeto { nome: string; url: string }

/** O nome que um endereço ganha quando ninguém escreveu um. A mesma dedução do
 *  servidor, repetida aqui para o chip nascer nomeado antes de a gravação ir e
 *  voltar. */
function nomeDoEndereco(url: string): string {
  const limpo = url.trim();
  const gh = /github\.com\/([^/?#]+)\/([^/?#]+)/i.exec(limpo);
  if (gh) return `${gh[1]}/${gh[2].replace(/\.git$/i, '')}`;
  try { return new URL(limpo).hostname.replace(/^www\./, ''); } catch { return limpo.slice(0, 60); }
}

/**
 * Os endereços do projeto, em chips: a marca do serviço e o nome do que está
 * do outro lado.
 *
 * Chip, e não campo de texto empilhado, porque uma URL do Drive tem setenta
 * caracteres de id opaco: lida em linha ela não diz nada, e três delas juntas
 * viram um bloco ilegível. O que identifica a pasta é o nome que alguém deu.
 *
 * Do GitHub o nome é deduzido da própria URL - `owner/repo` está lá, e é assim
 * que o repositório é chamado em voz alta. Do Drive não dá: a pasta é um id, e
 * por isso ali o nome é digitado.
 */
function ChipsDeEndereco({ rotulo, valores, marca, exemplo, dica, teto, somenteLeitura, onChange }: {
  rotulo: string;
  valores: LinkDoProjeto[];
  marca: 'github' | 'drive';
  exemplo: string;
  dica?: string;
  /** Sem teto quando não vem: o botão de somar fica para sempre. */
  teto?: number;
  somenteLeitura: boolean;
  onChange: (v: LinkDoProjeto[]) => void;
}) {
  const [somando, setSomando] = useState(false);
  const [url, setUrl] = useState('');
  const [nome, setNome] = useState('');
  const campoUrl = useRef<HTMLInputElement>(null);
  // O cursor vai para o endereço quando o bloco abre, e não na montagem: o
  // formulário fica montado o tempo todo - é o que dá à animação de onde sair -
  // e `autoFocus` ali roubaria o cursor assim que a ficha do projeto abrisse.
  useEffect(() => { if (somando) campoUrl.current?.focus(); }, [somando]);
  const fecharForm = () => { setSomando(false); setUrl(''); setNome(''); };
  const Marca = marca === 'github' ? IconGitHub : IconDrive;
  const cabeMais = teto == null || valores.length < teto;

  function somar() {
    const limpo = url.trim();
    if (!limpo) return;
    onChange([...valores, { url: limpo, nome: nome.trim() || nomeDoEndereco(limpo) }]);
    fecharForm();
  }

  return (
    <div className="form-group">
      <label className="form-label">{rotulo}</label>
      <div className="link-chips">
        {valores.map((v, i) => (
          // `.surge` em cada chip, e não `.lista-anima` no contêiner: os chips
          // que já estavam têm chave estável, então só o que acabou de nascer
          // anima. Com a classe no contêiner, somar um faria todos piscarem.
          <span className="link-chip surge" key={`${v.url}-${i}`}>
            <a href={v.url} target="_blank" rel="noopener noreferrer" title={v.url}>
              <Marca size={13} />
              <span>{v.nome || nomeDoEndereco(v.url)}</span>
            </a>
            {!somenteLeitura && (
              <button type="button" aria-label={`Tirar ${v.nome}`} title="Tirar"
                onClick={() => onChange(valores.filter((_, j) => j !== i))}>
                <IconX size={11} />
              </button>
            )}
          </span>
        ))}
        {valores.length === 0 && somenteLeitura && (
          <span className="link-chips-vazio">Não informado</span>
        )}
        {!somenteLeitura && cabeMais && !somando && (
          <button type="button" className="link-chip-add" onClick={() => setSomando(true)}>
            <IconPlus size={11} /> Adicionar
          </button>
        )}
      </div>

      {/* O formulário de somar é um gesto, e não um campo da ficha - por isso
          nasce fechado. Abre e fecha com `.revelar`, que anima a altura: ele
          empurra a dica e o resto da ficha para baixo, e um corte ali faria a
          página saltar.

          Fica montado o tempo todo, e não condicionado ao `somando`: é dele que
          a animação tira a altura de destino, e montado só enquanto aberto o
          bloco animaria de nada para nada. Quem esvazia o rascunho é o
          `fecharForm`, e não a desmontagem. */}
      {!somenteLeitura && (
        <div className={`revelar${somando ? ' aberto' : ''}`}>
          <div>
            <div className="link-chip-form">
              <input ref={campoUrl} className="form-input" value={url} placeholder={exemplo}
                onChange={e => setUrl(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') { e.preventDefault(); fecharForm(); }
                  if (e.key === 'Enter') { e.preventDefault(); somar(); }
                }} />
              <input className="form-input" value={nome}
                placeholder={marca === 'github' ? 'Nome (sai da URL se ficar vazio)' : 'Nome da pasta'}
                onChange={e => setNome(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') { e.preventDefault(); fecharForm(); }
                  if (e.key === 'Enter') { e.preventDefault(); somar(); }
                }} />
              <button type="button" className="btn btn-primary btn-sm" disabled={!url.trim()}
                onClick={somar}>
                <IconPlus size={11} /> Adicionar
              </button>
              <button type="button" className="campo-acao" onClick={fecharForm}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {dica && <p className="form-hint" style={{ marginTop: 4 }}>{dica}</p>}
    </div>
  );
}

// ── Marcador e submarcador da entrega ───────────────────────────────────────

/** Campo livre que reaproveita o que já foi escrito. Lista fechada engessaria a
 *  casa; campo solto viraria "BI", "bi" e "B.I." na mesma base. A sugestão
 *  puxa a grafia existente sem impedir um marcador novo. */
function CampoMarcador({ valor, sugestoes, exemplo, onChange }: {
  valor: string;
  sugestoes: string[];
  /** O que se escreve ali, como exemplo. */
  exemplo: string;
  onChange: (v: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const campoRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const q = valor.trim().toLocaleLowerCase('pt-BR');
  const combinam = sugestoes.filter(c =>
    c.toLocaleLowerCase('pt-BR') !== q && (!q || c.toLocaleLowerCase('pt-BR').includes(q)));

  function abrir() {
    if (!campoRef.current) return;
    setPos(ancorar(campoRef.current, Math.min(combinam.length, 6), 200));
    setAberto(a => !a);
  }
  useDropdownDismiss(aberto, [campoRef, dropRef], () => setAberto(false));

  return (
    <>
      <input ref={campoRef} className="form-input" value={valor}
        onChange={e => { onChange(e.target.value); abrir(); }}
        onFocus={abrir}
        placeholder={exemplo}
        onKeyDown={e => { if (e.key === 'Escape') setAberto(false); }} />
      {aberto && combinam.length > 0 && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10000 }}>
          {combinam.slice(0, 8).map(c => (
            <div key={c} className="status-select-option"
              onMouseDown={e => { e.preventDefault(); onChange(c); setAberto(false); }}>
              <span>{c}</span>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

// ── Fechar clicando no fundo ────────────────────────────────────────────────

// ── Largura do painel ───────────────────────────────────────────────────────

// ── Prévia de arquivo ───────────────────────────────────────────────────────

/** Mostra a evidência sem sair do portal, no mesmo modal que o Funil usa para
 *  os anexos. Imagem e PDF abrem aqui; o resto oferece o download, porque o
 *  navegador não sabe desenhar. */
/** Cabeçalho que ordena ao clique. Reusa o `.sortable-th` do Funil; a seta vem
 *  de `icons.tsx`, que já tem os três estados desenhados. */
function ThOrdenavel({ coluna, atual, dir, onOrdenar, children, ...resto }: {
  coluna: string;
  atual: string | null;
  dir: 'asc' | 'desc';
  onOrdenar: (c: string) => void;
  children: React.ReactNode;
} & React.ThHTMLAttributes<HTMLTableCellElement>) {
  const ativa = atual === coluna;
  return (
    <th {...resto} className={`sortable-th${ativa ? ' sorted' : ''}`}
      aria-sort={ativa ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      onClick={() => onOrdenar(coluna)}>
      {children}
      <span className="sort-arrow" style={{ display: 'inline-flex', verticalAlign: 'middle' }}>
        {ativa
          ? (dir === 'asc' ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />)
          : <IconChevronUpDown size={12} />}
      </span>
    </th>
  );
}

// ── Células editáveis da listagem ───────────────────────────────────────────

/** Gatilho discreto de uma célula: parece texto até o mouse chegar. Numa tabela
 *  de nove colunas, nove controles desenhados viram um formulário. */
function CelulaEditavel({ titulo, onAbrir, children, refBotao }: {
  titulo: string;
  onAbrir: () => void;
  children: React.ReactNode;
  refBotao?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={refBotao} type="button" className="celula-editavel" title={titulo} aria-label={titulo}
      onClick={e => { e.stopPropagation(); onAbrir(); }}
      onKeyDown={e => e.stopPropagation()}>
      {children}
    </button>
  );
}

/** Lista suspensa presa a uma célula. Some ao escolher, ao clicar fora e ao rolar. */
function ListaDaCelula({ aberto, ancora, itens, onFechar }: {
  aberto: boolean;
  ancora: React.RefObject<HTMLButtonElement | null>;
  itens: { chave: string; conteudo: React.ReactNode; ativo?: boolean; ao: () => void }[];
  onFechar: () => void;
}) {
  const dropRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);

  useEffect(() => {
    if (aberto && ancora.current) setPos(ancorar(ancora.current, itens.length, 200));
  }, [aberto, itens.length]);

  useDropdownDismiss(aberto, [ancora, dropRef], onFechar);
  if (!aberto) return null;

  return createPortal(
    <div ref={dropRef} className="status-select-dropdown"
      style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10000 }}>
      {itens.map(i => (
        <div key={i.chave} className={`status-select-option${i.ativo ? ' active' : ''}`}
          onClick={e => { e.stopPropagation(); i.ao(); onFechar(); }}>
          {i.conteudo}
        </div>
      ))}
    </div>,
    document.body,
  );
}

function CelulaPrioridade({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  return (
    <>
      <CelulaEditavel refBotao={botao} titulo={`Prioridade: ${valor}`} onAbrir={() => setAberto(a => !a)}>
        {ICONE_PRIORIDADE[valor]?.({ size: 15 })}
      </CelulaEditavel>
      <ListaDaCelula aberto={aberto} ancora={botao} onFechar={() => setAberto(false)}
        itens={PRIORIDADES.map(p => ({
          chave: p,
          ativo: p === valor,
          ao: () => onChange(p),
          // A mesma leitura do campo de prioridade: o nome, e embaixo o que
          // ele quer dizer. A marca sobe para o topo, ao lado do nome.
          conteudo: (
            <>
              <span style={{ display: 'inline-flex', marginTop: 1 }}>
                {ICONE_PRIORIDADE[p]({ size: 14 })}
              </span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block' }}>{p}</span>
                <span className="select-opcao-descricao">{DESCRICAO_PRIORIDADE[p]}</span>
              </span>
            </>
          ),
        }))} />
    </>
  );
}

function CelulaGestor({ gestor, pessoas, onChange }: {
  gestor: Membro | null;
  pessoas: Pessoa[];
  onChange: (usuarioId: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  return (
    <>
      <CelulaEditavel refBotao={botao} titulo={gestor ? `Gestor: ${gestor.nome}` : 'Definir gestor'}
        onAbrir={() => setAberto(a => !a)}>
        <Gestor nome={gestor?.nome ?? null} email={gestor?.email ?? null} foto={gestor?.foto_url} />
      </CelulaEditavel>
      <ListaDaCelula aberto={aberto} ancora={botao} onFechar={() => setAberto(false)}
        itens={[
          { chave: '', ativo: !gestor, ao: () => onChange(''),
            conteudo: <span style={{ color: 'var(--gray2)' }}>Sem gestor</span> },
          ...pessoas.map(p => ({
            chave: p.id,
            ativo: p.id === gestor?.id,
            ao: () => onChange(p.id),
            conteudo: (
              <>
                <Avatar nome={p.nome} foto={p.foto_url} size={20} />
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome}</span>
              </>
            ),
          })),
        ]} />
    </>
  );
}

/** Data que vira campo só enquanto está sendo trocada: fora disso a linha
 *  continua sendo texto, e o `DatePicker` inteiro em nove linhas pesaria. */
function CelulaData({ valor, atrasado, onChange }: {
  valor: string | null;
  atrasado: boolean;
  onChange: (v: string) => void;
}) {
  const [editando, setEditando] = useState(false);

  if (editando) {
    return (
      <span style={{ display: 'block', width: 150 }}
        onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
        <DatePicker compact allowPast value={valor ?? ''}
          onChange={v => { onChange(v); setEditando(false); }} />
      </span>
    );
  }

  return (
    <CelulaEditavel titulo="Trocar o fim previsto" onAbrir={() => setEditando(true)}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5,
        fontSize: 12, color: atrasado ? 'var(--red)' : 'var(--gray)' }}>
        <IconCalendario size={13} />
        {fmtData(valor)}
      </span>
    </CelulaEditavel>
  );
}

// ── Entregas do projeto ─────────────────────────────────────────────────────

/** Carência antes de uma coluna recolhida voltar a recolher (ms). */
const RECOLHER_APOS_MS = 2000;
/** Tempo parado sobre o traço antes de ele abrir: atravessar o quadro com o
 *  ponteiro não deve disparar a expansão. */
const INTENCAO_MS = 200;

/** Uma coluna do quadro de tarefas do painel.
 *
 *  Recolhe quando está vazia - padrão de todo quadro da casa - ou quando a
 *  etapa foi marcada como pontual pelo botão do próprio cabeçalho. Fechada, ela
 *  é um traço com a bolinha da cor e a contagem; abre parando o ponteiro em
 *  cima, e na hora quando um card está sendo arrastado, porque aí a coluna
 *  precisa estar pronta para receber. */
/**
 * As cores das etiquetas de tarefa, para quem desenha um card.
 *
 * Por contexto, e não por prop: o card do quadro mora quatro níveis abaixo da
 * página - folha da Planning, seção de tarefas, quadro, coluna -, e passar a
 * cor de mão em mão obrigaria cada um desses componentes a conhecer uma coisa
 * que não é dele. É o mesmo arranjo da semana da Planning.
 */
const EtiquetarioCtx = createContext<Etiquetario | null>(null);

/** O que os quadros de tarefa fazem com várias tarefas de uma vez. Vem de cima
 *  por contexto, e não por prop: o quadro mora quatro camadas abaixo de quem
 *  grava - ficha, entrega, Planning -, e passar à mão por todas elas era abrir
 *  quatro portas para cada ação nova. Sem provedor, o quadro não oferece a
 *  seleção. */
interface AcoesEmMassa {
  podeEditar: boolean;
  podeExcluir: boolean;
  /** Há uma gaveta ou um diálogo por cima: o Esc é de quem está aberto. */
  ocupado: boolean;
  alterar: (ts: Tarefa[], campos: Record<string, unknown>, feito: (n: number) => string) => void;
  /** Campos diferentes em cada tarefa, calculados a partir dela: somar e tirar
   *  responsáveis mantém quem já estava em cada uma. */
  alterarCada: (ts: Tarefa[], calcular: (t: Tarefa) => Record<string, unknown>, feito: (n: number) => string) => void;
  /** Pede a confirmação; quem confirma é o diálogo da página. */
  excluir: (ts: Tarefa[]) => void;
  /** De uma tarefa só, no próprio card. Vem pelo mesmo contexto pelo mesmo
   *  motivo: o card mora quatro camadas abaixo de quem grava. */
  duplicar: (t: Tarefa) => void;
  /** Para quais etapas esta pessoa não move, pelo papel dela em cada projeto. */
  travaDaEtapa: TravaDeEtapa;
}
const AcoesEmMassaCtx = createContext<AcoesEmMassa | null>(null);

const nTarefas = (n: number) => (n === 1 ? '1 tarefa' : `${n} tarefas`);

function ColunaDoQuadro({ recusa, etapa, tarefas, pessoas, podeEditar, arrastando, loteArrastado, onAbrir, onCriar,
  onExcluir, onSoltarAqui, onArrastar, onFimDoArraste, onFixarRecolhida, entregaDe, selecao }: {
  /** O card arrastado não pode vir para cá, como na tela de Tarefas. */
  recusa: boolean;
  etapa: EtapaTarefa;
  tarefas: Tarefa[];
  pessoas: Pessoa[];
  podeEditar: boolean;
  /** De que entrega é a tarefa, quando o quadro mistura várias. Dentro de uma
   *  entrega só, some: repetir o mesmo nome em todo card não informa nada. */
  entregaDe?: (t: Tarefa) => string | null;
  arrastando: number | null;
  /** O card arrastado está marcado junto com outros: todos eles vão. */
  loteArrastado: boolean;
  onAbrir: (t: Tarefa) => void;
  onCriar: () => void;
  onExcluir: (t: Tarefa) => void;
  onSoltarAqui: () => void;
  onArrastar: (id: number) => void;
  onFimDoArraste: () => void;
  /** Ausente para quem não configura etapas. */
  onFixarRecolhida?: (etapaId: number) => void;
  /** Ausente quando o quadro não oferece seleção. */
  selecao?: {
    selecao: Set<number>;
    onMarcar: (t: Tarefa, intervalo: boolean) => void;
    onClicar: (t: Tarefa, e: React.MouseEvent) => void;
    onAlternarGrupo: (ts: Tarefa[]) => void;
  };
}) {
  const etiquetario = useContext(EtiquetarioCtx);
  const acoes = useContext(AcoesEmMassaCtx);
  const [aberta, setAberta] = useState(false);
  const [sobre, setSobre] = useState(false);
  // O mesmo movimento de arraste da tela de Tarefas e do Funil: a coluna que
  // recebe abre vaga na altura do ponteiro, e quem muda de lugar ao soltar
  // desliza até a posição nova (ver `lib/arrasteDoQuadro`).
  const corpo = useRef<HTMLDivElement>(null);
  const vagaCol = useVagaDaColuna(corpo, etapa.nome, podeEditar && arrastando !== null && sobre && !recusa);
  useMovimentoDosCartoes(corpo, arrastando !== null);
  const abrirTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fecharTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limparAbrir = () => {
    if (abrirTimer.current) { clearTimeout(abrirTimer.current); abrirTimer.current = null; }
  };
  const limparFechar = () => {
    if (fecharTimer.current) { clearTimeout(fecharTimer.current); fecharTimer.current = null; }
  };
  useEffect(() => () => { limparAbrir(); limparFechar(); }, []);

  const recolhivel = tarefas.length === 0 || Number(etapa.always_collapsed) === 1;

  function agendarFechar() {
    limparFechar();
    fecharTimer.current = setTimeout(() => setAberta(false), RECOLHER_APOS_MS);
  }
  function entrou() {
    limparFechar();
    if (aberta) return;
    limparAbrir();
    abrirTimer.current = setTimeout(() => setAberta(true), INTENCAO_MS);
  }
  function saiu() { limparAbrir(); agendarFechar(); }
  // O arraste não espera intenção: a coluna abre na hora para receber a tarefa.
  function segurarAberta() { limparAbrir(); limparFechar(); setAberta(true); }

  const classes = [
    'kanban-column',
    recolhivel ? 'kanban-column-collapsible' : '',
    recolhivel && aberta ? 'is-open' : '',
    recolhivel && arrastando !== null ? 'drop-ready' : '',
    sobre && !recusa ? 'drag-over' : '',
    recusa ? 'recusa-o-card' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={classes}
      style={{ ['--col-color' as string]: etapa.cor }}
      onDragOver={ev => {
        if (!podeEditar || arrastando === null) return;
        ev.preventDefault();
        setSobre(true);
        if (recusa) return;
        vagaCol.sobre(ev.clientY);
        if (recolhivel) segurarAberta();
      }}
      onDragLeave={() => { setSobre(false); if (recolhivel) agendarFechar(); }}
      onDrop={ev => {
        ev.preventDefault();
        setSobre(false);
        if (recolhivel) agendarFechar();
        onSoltarAqui();
      }}
      {...(recolhivel ? { onMouseEnter: entrou, onMouseLeave: saiu } : {})}>

      {recolhivel && (
        <div className="kanban-rail" aria-hidden="true">
          <span className="kanban-dot" style={{ background: etapa.cor }} />
          {tarefas.length > 0 && <span className="kanban-rail-count">{tarefas.length}</span>}
        </div>
      )}

      <div className="kanban-column-header">
        {/* A descrição da etapa vira a dica, como no quadro grande. */}
        <div className="kanban-column-title" title={etapa.descricao ?? undefined}>
          <span className="kanban-dot" style={{ background: etapa.cor }} />
          {etapa.nome}
        </div>
        {/* O subtotal colado no titulo, como na tela de Tarefas. */}
        <span className="kanban-conta-bolha"><ContaAnimada valor={tarefas.length} /></span>
        {/* Marca a coluna inteira, como na tela de Tarefas. */}
        {selecao && tarefas.length > 0 && (
          <CaixaDoGrupo total={tarefas.length} nome={etapa.nome}
            marcadas={tarefas.filter(t => selecao.selecao.has(t.id)).length}
            onAlternar={() => selecao.onAlternarGrupo(tarefas)} />
        )}
        {/* Manter a etapa recolhida é decisão sobre o quadro, e se toma olhando
            para ele. É a mesma marca da tela de Tarefas: a etapa marcada aqui
            fica recolhida lá também. Na mesma ordem de lá - marca, contagem e
            o mais -, senão a mesma cabeça de coluna se leria de dois jeitos. */}
        {onFixarRecolhida && (
          <button type="button" className="kanban-column-fixar"
            aria-pressed={Number(etapa.always_collapsed) === 1}
            title={Number(etapa.always_collapsed) === 1
              ? 'Etapa recolhida por padrão. Clique para mantê-la aberta.'
              : 'Manter esta etapa recolhida, mesmo com tarefas dentro'}
            aria-label={Number(etapa.always_collapsed) === 1
              ? 'Manter a etapa aberta' : 'Manter a etapa recolhida'}
            onClick={ev => { ev.stopPropagation(); onFixarRecolhida(etapa.id); }}>
            <IconRecolher size={12} aberta={Number(etapa.always_collapsed) !== 1} />
          </button>
        )}
        {podeEditar && (
          <button type="button" className="kanban-column-fixar"
            title={`Nova tarefa em "${etapa.nome}"`}
            aria-label={`Nova tarefa em ${etapa.nome}`}
            onClick={ev => { ev.stopPropagation(); onCriar(); }}>
            <IconPlus size={12} />
          </button>
        )}
      </div>

      <div ref={corpo} className={`kanban-column-body${vagaCol.corpoComVaga?.classe ?? ''}`}
        style={vagaCol.corpoComVaga?.estilo}>
        {vagaCol.vaga}
        {tarefas.map((x, i) => {
          const marcada = !!selecao?.selecao.has(x.id);
          return (
          // Abrir a tarefa é leitura, e não edição: quem não pode editar
          // continua podendo ler o que foi combinado - o formulário abre em
          // modo de leitura sozinho. O que a permissão barra é arrastar,
          // criar e excluir, que são os gestos que mudam alguma coisa.
          // O card é o mesmo da tela de Tarefas (`CartaoDaTarefa`): a linha de
          // cima traz a entrega no lugar do projeto, que aqui já se sabe qual é.
          <CartaoDaTarefa key={x.id}
            t={x}
            contexto={entregaDe?.(x)}
            pessoas={pessoas}
            corDaEtiqueta={etiquetario?.cor}
            concluida={!!x.concluida_em}
            marcada={marcada}
            podeArrastar={podeEditar}
            onDragStart={e => { comecarArraste(e, etapa.nome, onFimDoArraste); onArrastar(x.id); }}
            onDragEnd={terminarArraste}
            onMouseDown={semTextoNoShift}
            onClick={e => (selecao ? selecao.onClicar(x, e) : onAbrir(x))}
            style={{
              // O cartão pego se apaga pela classe do arraste; aqui só os
              // outros marcados que vão junto com ele.
              opacity: loteArrastado && marcada && arrastando !== x.id ? 0.45 : 1,
              ...vagaCol.estiloDoCard(i),
            }}
            acoes={<>
              {selecao && (
                <CaixaDeMarcar marcada={marcada} rotulo={x.titulo}
                  onMarcar={intervalo => selecao.onMarcar(x, intervalo)} />
              )}
              {/* O link é leitura: quem só vê o quadro também copia. */}
              <AcaoCopiarLink t={x} />
              {podeEditar && acoes?.podeEditar && (
                <AcaoDuplicar t={x} onDuplicar={() => acoes.duplicar(x)} />
              )}
              {podeEditar && (
                <button type="button" className="kanban-card-acao perigo"
                  title="Excluir tarefa" aria-label={`Excluir "${x.titulo}"`}
                  onClick={ev => { ev.stopPropagation(); onExcluir(x); }}>
                  <IconTrash size={12} />
                </button>
              )}
            </>}
          />
          );
        })}
      </div>
    </div>
  );
}

/** Tarefas em quadro, dentro do painel. Serve a uma entrega e ao projeto
 *  inteiro: é a mesma leitura, e o que muda é quem entrega a lista.
 *
 *  Mesmo quadro da tela de Tarefas, em tamanho de painel: as mesmas colunas, na
 *  mesma ordem do fluxo, com as mesmas cores, o mesmo arraste e as mesmas
 *  colunas recolhíveis. Duas leituras diferentes da mesma coisa fariam a pessoa
 *  reaprender o que ela já sabe.
 *
 *  Todas as etapas aparecem, inclusive as vazias - fechadas num traço, que é
 *  onde o card cabe quando alguém arrasta. O quadro rola de lado dentro do
 *  próprio bloco, e nunca empurra a largura do painel.
 *
 *  Quem abre o quadro é a seção de tarefas, que nasce fechada: a entrega aberta
 *  responde primeiro sobre ela mesma.
 *
 *  Dentro da coluna manda a urgência: a coluna já diz em que ponto do fluxo a
 *  tarefa está, e a prioridade diz por qual começar. No empate fica a ordem que
 *  já vinha, que é a de criação - ninguém reordena tarefa à mão, então não há
 *  decisão de pessoa para esta ordenação atropelar. */
function QuadroDeTarefas(props: Parameters<typeof QuadroDeTarefasSemRegra>[0]) {
  // O selo de retorno dos cards sai das etapas deste quadro.
  const regra = useMemo(() => regraDoRetorno(props.etapas), [props.etapas]);
  return (
    <RegraDoRetornoNoQuadro.Provider value={regra}>
      <QuadroDeTarefasSemRegra {...props} />
    </RegraDoRetornoNoQuadro.Provider>
  );
}

function QuadroDeTarefasSemRegra({ tarefas, etapas, pessoas, podeEditar, onAbrir, onCriar, onExcluir,
  onMover, onFixarRecolhida, entregaDe, alto }: {
  tarefas: Tarefa[];
  etapas: EtapaTarefa[];
  pessoas: Pessoa[];
  podeEditar: boolean;
  /** De que entrega é cada tarefa. Só no quadro do projeto inteiro. */
  entregaDe?: (t: Tarefa) => string | null;
  /** Coluna alta, para quando o quadro é a tela e não um bloco dentro dela. */
  alto?: boolean;
  onAbrir: (t: Tarefa) => void;
  /** Nasce já na coluna em que foi pedida. */
  onCriar: (status: string) => void;
  onExcluir: (t: Tarefa) => void;
  onMover: (t: Tarefa, status: string) => void;
  onFixarRecolhida?: (etapaId: number) => void;
}) {
  const [arrastando, setArrastando] = useState<number | null>(null);

  // A ordem padrão de toda lista de tarefas: prioridade, e o prazo dentro dela.
  const daColuna = (nome: string) =>
    tarefas.filter(x => x.status === nome).sort(porUrgencia);

  // A seleção de várias tarefas, a mesma da tela de Tarefas. A ordem é a das
  // colunas, da esquerda para a direita: é nela que o Shift conta o intervalo.
  const acoes = useContext(AcoesEmMassaCtx);
  const naOrdem = useMemo(
    () => etapas.flatMap(et => tarefas.filter(x => x.status === et.nome).sort(porUrgencia)),
    [etapas, tarefas],
  );
  // O quadro em leitura - a ficha aberta só para ver - não oferece a seleção:
  // ela só existe para mudar alguma coisa.
  const podeSelecionar = !!acoes && podeEditar && (acoes.podeEditar || acoes.podeExcluir);
  const sel = useSelecao(naOrdem, { ativo: podeSelecionar, ocupado: acoes?.ocupado });
  const selecao = podeSelecionar ? {
    selecao: sel.selecao,
    onMarcar: sel.marcar,
    onClicar: (t: Tarefa, e: React.MouseEvent) => sel.clicar(t, e, onAbrir),
    onAlternarGrupo: sel.alternarGrupo,
  } : undefined;
  const loteArrastado = arrastando != null && sel.selecao.has(arrastando) && sel.selecao.size > 1;
  const etapaDe = (nome: string) => etapas.find(e => e.nome === nome);
  /** O que está na mão: o card, ou o lote todo. A coluna só recusa quando
   *  nenhum deles pode ir para lá. */
  const naMao = arrastando == null ? []
    : loteArrastado ? sel.selecionadas : tarefas.filter(t => t.id === arrastando);

  return (
    <div className={`kanban-board painel-kanban${alto ? ' painel-kanban-alto' : ''}${sel.selecao.size ? ' selecionando' : ''}`}>
      {etapas.map(et => (
        <ColunaDoQuadro key={et.id}
          recusa={!!acoes && naMao.length > 0
            && naMao.every(t => t.status !== et.nome && !!acoes.travaDaEtapa(t.projeto_id, et.nome))}
          etapa={et}
          tarefas={daColuna(et.nome)}
          pessoas={pessoas}
          podeEditar={podeEditar}
          arrastando={arrastando}
          loteArrastado={loteArrastado}
          selecao={selecao}
          onAbrir={onAbrir}
          entregaDe={entregaDe}
          onCriar={() => onCriar(et.nome)}
          onExcluir={onExcluir}
          onArrastar={setArrastando}
          onFimDoArraste={() => setArrastando(null)}
          onSoltarAqui={() => {
            const alvo = tarefas.find(x => x.id === arrastando);
            setArrastando(null);
            // Arrastar um card marcado leva todos os marcados.
            if (alvo && loteArrastado && acoes) {
              acoes.alterar(sel.selecionadas, { status: et.nome }, n => `${nTarefas(n)} em "${et.nome}"`);
              return;
            }
            if (alvo && alvo.status !== et.nome) onMover(alvo, et.nome);
          }}
          onFixarRecolhida={onFixarRecolhida} />
      ))}

      {acoes && podeSelecionar && (
        <BarraDeSelecao total={sel.selecionadas.length} singular="tarefa selecionada"
          plural="tarefas selecionadas" onLimpar={sel.limpar}>
          {sel.selecionadas.length < naOrdem.length && (
            <AcaoDaBarra rotulo={`Selecionar todas (${naOrdem.length})`} icone={<IconCheck size={13} />}
              onClick={sel.marcarTodas} />
          )}
          {acoes.podeEditar && (
            <AcaoDaBarra rotulo="Etapa" icone={<IconArrowRight size={13} />}
              opcoes={etapas.map(e => ({
                valor: e.nome, label: e.nome,
                icone: <span className="kanban-dot" style={{ background: e.cor }} />,
              }))}
              onEscolher={v => acoes.alterar(sel.selecionadas, { status: v },
                n => `${nTarefas(n)} em "${etapaDe(v)?.nome ?? v}"`)} />
          )}
          {acoes.podeEditar && (
            <AcaoDaBarra rotulo="Prioridade" icone={<IconPrioridadeAlta size={13} />}
              opcoes={PRIORIDADES.map(nivel => ({
                valor: nivel, label: nivel,
                icone: <span style={{ display: 'inline-flex', color: COR_PRIORIDADE[nivel] }}>
                  {ICONE_PRIORIDADE[nivel]?.({ size: 13 })}
                </span>,
              }))}
              onEscolher={v => acoes.alterar(sel.selecionadas, { prioridade: v },
                n => `${nTarefas(n)} com prioridade ${v}`)} />
          )}
          {acoes.podeEditar && (
            <AcaoDaBarra rotulo="Responsáveis" icone={<IconUser size={13} />} multipla
              opcoes={[
                { valor: '', label: 'Sem responsável', icone: <AvatarVazio size={18} /> },
                // Cada pessoa diz se já está em todas as marcadas, em algumas
                // ou em nenhuma: o clique põe em todas, ou tira de todas quando
                // ela já estava em todas. A lista fica aberta para somar várias.
                ...pessoas.map(x => {
                  const em = sel.selecionadas.filter(t => donosDe(t).includes(x.id)).length;
                  return {
                    valor: x.id, label: x.nome, icone: <Avatar nome={x.nome} foto={x.foto_url} size={18} />,
                    marca: (em === 0 ? 'nenhuma' : em === sel.selecionadas.length ? 'todas' : 'algumas') as 'todas' | 'algumas' | 'nenhuma',
                  };
                }),
              ]}
              onEscolher={v => {
                if (!v) {
                  acoes.alterar(sel.selecionadas, { responsaveis: [], responsavel_id: null }, n => `${nTarefas(n)} sem responsável`);
                  return;
                }
                const pessoa = pessoas.find(x => x.id === v);
                if (!pessoa) return;
                const emTodas = sel.selecionadas.every(t => donosDe(t).includes(v));
                acoes.alterarCada(sel.selecionadas, t => {
                  const atual = donosDe(t);
                  const lista = emTodas ? atual.filter(x => x !== v) : atual.includes(v) ? atual : [...atual, v];
                  return { responsaveis: lista, responsavel_id: lista[0] ?? null };
                }, n => (emTodas ? `${pessoa.nome} saiu de ${nTarefas(n)}` : `${pessoa.nome} entrou em ${nTarefas(n)}`));
              }} />
          )}
          {acoes.podeEditar && (
            <DatePicker allowPast value={prazoEmComum(sel.selecionadas)}
              acao={{ rotulo: 'Prazo', icone: <IconCalendario size={13} />, semData: 'Sem prazo' }}
              onChange={v => acoes.alterar(sel.selecionadas, { prazo: v || null },
                n => (v ? `${nTarefas(n)} com prazo em ${fmtData(v)}` : `${nTarefas(n)} sem prazo`))} />
          )}
          {acoes.podeExcluir && (
            <AcaoDaBarra rotulo="Excluir" icone={<IconTrash size={13} />} perigo
              onClick={() => acoes.excluir(sel.selecionadas)} />
          )}
        </BarraDeSelecao>
      )}
    </div>
  );
}

/**
 * A aba Tarefas da ficha do projeto: o mesmo quadro da tela de Tarefas, com as
 * tarefas deste projeto e de nenhum outro.
 *
 * Existe porque a pergunta "o que está acontecendo neste projeto" era respondida
 * em três lugares - uma entrega de cada vez, aqui dentro, ou na tela de Tarefas
 * com o filtro certo aplicado. O quadro do projeto inteiro é a resposta direta,
 * e o card diz de que entrega cada tarefa é, que é o que a lista por entrega
 * dava de graça e um quadro misturado perderia.
 *
 * A tarefa criada por aqui nasce sem entrega: é tarefa do projeto, e pendurá-la
 * numa entrega por chute daria à entrega um andamento que ninguém pediu. Quem
 * quer a tarefa dentro de uma entrega cria pelo quadro dela, na aba Geral.
 */
function TarefasDoProjeto({ projeto, etapas, pessoas, podeEditar, onAbrir, onCriar, onExcluir,
  onMover, onFixarRecolhida, onExportar, recolhivel = false }: {
  /** Na Planning a seção recolhe pelo título. Na ficha ela é a aba inteira, e
   *  recolher deixaria a aba vazia. */
  recolhivel?: boolean;
  projeto: Projeto;
  etapas: EtapaTarefa[];
  pessoas: Pessoa[];
  podeEditar: boolean;
  onAbrir: (t: Tarefa) => void;
  onCriar: (status: string) => void;
  onExcluir: (t: Tarefa) => void;
  onMover: (t: Tarefa, status: string) => void;
  onFixarRecolhida?: (etapaId: number) => void;
  /** Leva a ficha do projeto e estas tarefas para um arquivo de markdown. Só a
   *  Planning passa: na ficha do projeto o botão não existe. */
  onExportar?: (tarefas: Tarefa[], etapas: string[]) => Promise<void> | void;
}) {
  const todas = projeto.tarefas ?? [];
  const tituloDaEntrega = new Map((projeto.entregas ?? []).map(e => [e.id, e.titulo]));
  const secao = useSecaoRecolhivel('planning-tarefas', recolhivel);

  // Os mesmos filtros da tela de Tarefas, com o mesmo desenho, só que dentro
  // deste projeto: com trinta tarefas no quadro, "o que é do Rafael" e "o que é
  // desta entrega" são as duas perguntas de quem abre a aba.
  const [fResponsavel, setFResponsavel] = useState<string[]>([]);
  const [fEntrega, setFEntrega] = useState<string[]>([]);
  const [fEtiqueta, setFEtiqueta] = useState<string[]>([]);
  const [fPrioridade, setFPrioridade] = useState<string[]>([]);
  /** O período do prazo, de um dia a outro. Vazio nas duas pontas: sem filtro. */
  const [fPrazo, setFPrazo] = useState({ de: '', ate: '' });
  const [busca, setBusca] = useState('');
  const temFiltro = fResponsavel.length > 0 || fEntrega.length > 0
    || fEtiqueta.length > 0 || fPrioridade.length > 0 || busca.trim() !== ''
    || !!(fPrazo.de || fPrazo.ate);
  /** A escolha das etapas, aberta. Nula: ninguém pediu a exportação ainda. */
  const [exportando, setExportando] = useState<string[] | null>(null);
  /** O arquivo sendo montado: a conversa e o checklist de cada tarefa vêm do
   *  servidor antes de ele sair. */
  const [montando, setMontando] = useState(false);

  /** As opções vêm do que existe nas tarefas, e não de listas fixas: filtro que
   *  oferece valor sem resultado é ruído. O valor é o id, e o nome é só o
   *  rótulo - duas pessoas ou duas entregas podem ter o mesmo nome. */
  const opcoes = useMemo(() => {
    const porNome = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'pt-BR');
    const donos = [...new Set(todas.flatMap(t => t.responsaveis ?? []))]
      .map(id => ({ value: id, label: pessoas.find(p => p.id === id)?.nome ?? '' }))
      .filter(o => o.label)
      .sort(porNome);
    const titulos = new Map((projeto.entregas ?? []).map(e => [e.id, e.titulo]));
    const entregas = [...new Set(todas.flatMap(t => entregasDa(t)))]
      .map(id => ({ value: String(id), label: titulos.get(id) ?? '' }))
      .filter(o => o.label)
      .sort(porNome);
    const etiquetas = [...new Set(todas.flatMap(t => t.etiquetas ?? []))]
      .map(nome => ({ value: nome, label: nome }))
      .sort(porNome);
    // A prioridade vem da escala da casa, e não do que está nas tarefas: a
    // ordem dela quer dizer alguma coisa, e por nome ela sairia embaralhada.
    const prioridades = PRIORIDADES
      .filter(nivel => todas.some(t => (t.prioridade ?? PRIORIDADE_PADRAO) === nivel))
      .map(nivel => ({ value: nivel as string, label: nivel as string }));
    return { responsavel: donos, entrega: entregas, etiqueta: etiquetas, prioridade: prioridades };
  }, [todas, pessoas, projeto.entregas]);

  const tarefas = useMemo(() => todas.filter(t =>
    // Basta um dos donos casar: quem filtra por uma pessoa quer as tarefas
    // dela, inclusive as que ela divide com outra.
    (fResponsavel.length === 0 || (t.responsaveis ?? []).some(id => fResponsavel.includes(id))) &&
    (fEntrega.length === 0 || entregasDa(t).some(id => fEntrega.includes(String(id)))) &&
    (fEtiqueta.length === 0 || (t.etiquetas ?? []).some(e => fEtiqueta.includes(e))) &&
    (fPrioridade.length === 0 || fPrioridade.includes(t.prioridade ?? PRIORIDADE_PADRAO)) &&
    dentroDoPeriodo(t.prazo, fPrazo.de, fPrazo.ate) &&
    // A busca alcança o título, o descritivo e o nome da entrega: é por esses
    // três que se procura uma tarefa em voz alta. "#1014" é o número dela.
    (numeroNaBusca(busca) != null ? t.id === numeroNaBusca(busca)
      : contemTermo(t.titulo, busca) || contemTermo(t.descricao, busca)
        || entregasDa(t).some(id => contemTermo(tituloDaEntrega.get(id), busca)))
  ), [todas, fResponsavel, fEntrega, fEtiqueta, fPrioridade, fPrazo, busca, tituloDaEntrega]);

  return (
    <section>
      <div className="admin-section-head">
        <p className="admin-section-title">
          <TituloRecolhivel ativo={recolhivel} aberta={secao.aberta} onAlternar={secao.alternar}>
          Tarefas
          {/* A mesma bolha do cabeçalho das colunas, logo abaixo: é o mesmo
              subtotal, e dois desenhos para a mesma coisa na mesma tela se leem
              como duas coisas. Com filtro, ela diz quantas sobraram de quantas. */}
          <span className="kanban-conta-bolha">
            <span>{temFiltro ? `${tarefas.length}/${todas.length}` : todas.length}</span>
          </span>
          </TituloRecolhivel>
        </p>
        {/* Com tarefa na tela o quadro se explica sozinho: contar quantas estão
            em aberto e ensinar a arrastar era dizer em texto o que as colunas
            já mostram. A frase fica só para o quadro vazio, onde não há coluna
            com conteúdo que aponte para o mais. */}
        {todas.length === 0 && (
          <p className="form-hint">
            Nenhuma tarefa ainda. O mais dentro de uma coluna cria a primeira.
          </p>
        )}
      </div>

      <CorpoRecolhivel ativo={recolhivel} aberta={secao.aberta}>
      {/* A barra existe com tarefa para filtrar, e tambem sem nenhuma quando ha
          o que exportar: a ficha do projeto e as entregas vao no arquivo mesmo
          sem tarefa escolhida. */}
      {(todas.length > 0 || !!onExportar) && (
        <div className="admin-toolbar painel-kanban-filtros">
          {todas.length > 0 && <>
          <span className="admin-toolbar-label">Filtrar</span>
          <FilterDropdown label="Responsável" values={fResponsavel} options={opcoes.responsavel}
            onChange={setFResponsavel} />
          <FilterDropdown label="Entrega" values={fEntrega} options={opcoes.entrega}
            onChange={setFEntrega} />
          {opcoes.etiqueta.length > 0 && (
            <FilterDropdown label="Etiqueta" values={fEtiqueta} options={opcoes.etiqueta}
              onChange={setFEtiqueta} />
          )}
          <FilterDropdown label="Prioridade" values={fPrioridade} options={opcoes.prioridade}
            onChange={setFPrioridade} />
          <FiltroPeriodo label="Prazo" de={fPrazo.de} ate={fPrazo.ate}
            onChange={(de, ate) => setFPrazo({ de, ate })} />
          {temFiltro && (
            <button type="button" className="admin-toolbar-limpar surge"
              onClick={() => {
                setFResponsavel([]); setFEntrega([]); setFEtiqueta([]); setFPrioridade([]); setBusca('');
                setFPrazo({ de: '', ate: '' });
              }}>
              Limpar
            </button>
          )}
          {/* A busca depois dos filtros: eles estreitam o conjunto, e ela varre
              o que sobrou. O rótulo é o mesmo "Filtrar" do começo da barra -
              são duas ferramentas da mesma linha, e uma delas sem nome leria
              como um campo solto que sobrou ali. */}
          <span className="admin-toolbar-label para-a-direita">Buscar</span>
          <CampoBusca className="painel-kanban-busca" valor={busca} onMudar={setBusca}
            placeholder="Buscar por título, descritivo ou entrega" rotulo="Buscar tarefa" />
          </>}
          {/* O projeto e as tarefas num arquivo só, escrito para uma IA ler:
              é o contexto inteiro do projeto, e colá-lo a mão de card em card
              é o que esta tela existe para evitar. */}
          {onExportar && (
            <button type="button"
              className={`admin-toolbar-btn${todas.length === 0 ? ' para-a-direita' : ''}`}
              title="Exportar em markdown: o projeto e as tarefas, para dar de contexto a uma IA"
              aria-label="Exportar em markdown"
              disabled={montando}
              onClick={() => setExportando(etapas.map(e => e.nome))}>
              {montando ? <IconSpinner size={15} /> : <IconDownload size={15} />}
            </button>
          )}
        </div>
      )}

      {/* Quais etapas entram no arquivo. Todas por padrão: o pedido comum é o
          projeto inteiro, e quem quer só o que está em curso tira as outras. */}
      {exportando && onExportar && (
        <Dialogo
          titulo="Exportar para markdown"
          descricao={<>
            Sai a ficha do projeto e as tarefas <b>que estão na tela</b> (os filtros e a
            busca valem), nas etapas escolhidas. Cada tarefa vai inteira: descritivo,
            checklist e conversa.
          </>}
          perigo={false}
          rotuloOk="Baixar markdown"
          // Sem rótulo de espera: aqui `ocupado` é trava, e não demora. O
          // arquivo se monta depois que a caixa fecha, e quem gira é o botão
          // da barra.
          ocupado={exportando.length === 0}
          largura={460}
          onFechar={() => setExportando(null)}
          onConfirmar={() => {
            const escolhidas = exportando;
            setExportando(null);
            setMontando(true);
            void Promise.resolve(onExportar(tarefas.filter(t => escolhidas.includes(t.status)), escolhidas))
              .finally(() => setMontando(false));
          }}>
          <div className="exportar-etapas">
            <label className="exportar-etapa exportar-etapa-todas">
              <input type="checkbox" className="form-checkbox"
                checked={exportando.length === etapas.length}
                // Marcar com algumas escolhidas marca todas; desmarcar esvazia,
                // e aí o botão trava - exportar nada não é um pedido.
                onChange={() => setExportando(exportando.length === etapas.length
                  ? [] : etapas.map(e => e.nome))} />
              <span>Todas as etapas</span>
              <span className="exportar-etapa-conta">{tarefas.length}</span>
            </label>
            {etapas.map(et => {
              const quantas = tarefas.filter(t => t.status === et.nome).length;
              const marcada = exportando.includes(et.nome);
              return (
                <label key={et.id} className="exportar-etapa">
                  <input type="checkbox" className="form-checkbox" checked={marcada}
                    onChange={() => setExportando(e => (marcada
                      ? (e ?? []).filter(x => x !== et.nome)
                      : [...(e ?? []), et.nome]))} />
                  <span className="exportar-etapa-cor" style={{ background: et.cor }} aria-hidden="true" />
                  <span>{et.nome}</span>
                  <span className="exportar-etapa-conta">{quantas}</span>
                </label>
              );
            })}
            {exportando.length === 0 && (
              <p className="form-hint surge">Escolha ao menos uma etapa.</p>
            )}
          </div>
        </Dialogo>
      )}

      <QuadroDeTarefas
        alto
        tarefas={tarefas}
        etapas={etapas}
        pessoas={pessoas}
        podeEditar={podeEditar}
        entregaDe={t => (t.entrega_id ? tituloDaEntrega.get(t.entrega_id) ?? null : null)}
        onAbrir={onAbrir}
        onCriar={onCriar}
        onExcluir={onExcluir}
        onMover={onMover}
        onFixarRecolhida={onFixarRecolhida} />
      </CorpoRecolhivel>
    </section>
  );
}

function ChipEntrega({ status }: { status: string }) {
  const cor = COR_ENTREGA[status] ?? 'var(--gray2)';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700,
      color: cor, background: `${cor}14`, padding: '2px 8px',
      borderRadius: 'var(--radius-pill)', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cor }} />
      {status}
    </span>
  );
}

/** Editor de uma entrega. O mesmo componente serve a entrega já gravada e à que
 *  ainda está sendo montada num projeto novo. O status fica de fora: ele é
 *  resolvido no marco da linha ou deduzido das tarefas. */
function EditorEntrega({
  inicial, pessoas, marcadores, submarcadores, focais, contatos: contatos0, salvando, onSalvar, onCancelar,
}: {
  inicial?: Entrega | EntregaPendente;
  pessoas: Pessoa[];
  /** Categorias já usadas, para a grafia não se multiplicar. */
  marcadores: string[];
  submarcadores: string[];
  /** Quem já é ponto focal em outra entrega deste projeto. */
  focais: string[];
  /** O contato guardado de cada ponto focal do projeto. */
  contatos: ContatoFocal[];
  salvando: boolean;
  onSalvar: (e: EntregaPendente) => void;
  onCancelar: () => void;
}) {
  const [titulo, setTitulo] = useState(inicial?.titulo ?? '');
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [marcador, setMarcador] = useState(inicial?.marcador ?? '');
  const [submarcador, setSubmarcador] = useState(inicial?.submarcador ?? '');
  const status = inicial?.status ?? ENTREGA_PLANEJADA;
  const [prazo, setPrazo] = useState(inicial?.prazo ?? '');
  // Texto, e nao numero: o campo precisa poder ficar vazio enquanto se digita, e
  // vazio vira nulo na gravacao.
  const [prioridade, setPrioridade] = useState(
    inicial?.prioridade == null ? '' : String(inicial.prioridade),
  );
  const [responsaveis, setResponsaveis] = useState<string[]>(inicial?.responsaveis ?? []);
  const [pontosFocais, setPontosFocais] = useState<string[]>(inicial?.pontos_focais ?? []);
  // O de todo o projeto, e não só os desta entrega: tirar um nome e devolvê-lo
  // traz o contato de volta, e um nome novo que já é ponto focal em outra
  // entrega chega com o dele.
  const [contatos, setContatos] = useState<Record<string, RascunhoDeContato>>(() => Object.fromEntries(
    contatos0.map(c => [chaveDoNome(c.nome), { whatsapp: c.whatsapp ?? '', email: c.email ?? '' }])));
  const [erros, setErros] = useState<Record<string, string>>({});

  function salvar() {
    if (!titulo.trim()) {
      setErros({ titulo: 'Informe o título da entrega.' });
      return;
    }
    const contatosFocais: ContatoFocal[] = [];
    for (const nome of pontosFocais) {
      const r = limparContatoFocal({ nome, ...contatos[chaveDoNome(nome)] });
      if (!r.ok) { setErros({ contatos: r.erro }); return; }
      contatosFocais.push(r.contato);
    }
    // Sem `links`: o campo saiu da tela, e o servidor só reescreve a coluna
    // quando ela vem no corpo.
    const posicao = Number(prioridade);
    onSalvar({ titulo: titulo.trim(), descricao,
      marcador: marcador.trim(), submarcador: submarcador.trim(),
      status, prazo,
      prioridade: prioridade.trim() && Number.isFinite(posicao) && posicao >= 1
        ? Math.round(posicao)
        : null,
      responsaveis, pontos_focais: pontosFocais, contatos_focais: contatosFocais });
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 10,
      border: '1.5px solid var(--gray3)', borderRadius: 'var(--radius-md)', padding: 12,
    }}>
      <div className="form-group">
        <label className="form-label">Título *</label>
        <input className={`form-input${erros.titulo ? ' error' : ''}`} value={titulo} autoFocus
          onChange={e => { setTitulo(e.target.value); setErros({}); }}
          placeholder="Funil de oportunidades no ar" />
        {erros.titulo && <p className="form-error">{erros.titulo}</p>}
      </div>

      {/* Status não é campo de formulário: ou é resolução, tomada no marco da
          linha, ou vem das tarefas. */}
      {/* Os dois níveis lado a lado, e o prazo na linha de baixo: marcador e
          submarcador se leem juntos, e separá-los faria escolher um sem ver o
          outro. */}
      <div className="campos-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="form-group">
          <label className="form-label">Marcador</label>
          <CampoMarcador valor={marcador} sugestoes={marcadores}
            exemplo="Empresa, frente, produto" onChange={setMarcador} />
        </div>
        <div className="form-group">
          <label className="form-label">Submarcador</label>
          <CampoMarcador valor={submarcador} sugestoes={submarcadores}
            exemplo="Área dentro do marcador" onChange={setSubmarcador} />
        </div>
      </div>

      {/* Prazo e responsáveis na mesma linha: são as duas perguntas do
          compromisso - para quando e com quem. A data tem largura fixa porque
          não cresce com o conteúdo; quem fica com a sobra é a lista de
          pessoas, que cresce. */}
      <div className="campos-2" style={{ display: 'grid',
        gridTemplateColumns: '220px 120px minmax(0, 1fr)', gap: 10 }}>
        <div className="form-group">
          <label className="form-label">Prazo</label>
          <DatePicker compact allowPast value={prazo} onChange={setPrazo} />
        </div>
        {/* A fila que o cliente definiu para a area: 1 e o que vem primeiro. Se
            repete entre areas de proposito - cada uma prioriza a sua. */}
        <div className="form-group">
          <label className="form-label" htmlFor="entrega-prioridade">Prioridade</label>
          <input id="entrega-prioridade" className="form-input" type="number" min={1} max={999}
            inputMode="numeric" value={prioridade} placeholder="1"
            title="A ordem dentro da area do cliente. Vazio: ainda nao priorizada."
            onChange={e => setPrioridade(e.target.value.replace(/[^0-9]/g, ''))} />
        </div>
        <div className="form-group">
          <label className="form-label">Responsáveis</label>
          <SeletorPessoas pessoas={pessoas} valor={responsaveis} onChange={setResponsaveis}
            vazio="Escolher responsáveis" />
        </div>
      </div>

      {/* Do outro lado do balcão: os responsáveis são do time, e estes são do
          cliente. Linha própria porque a lista de nomes cresce. */}
      <div className="form-group">
        <label className="form-label" htmlFor="entrega-focais">Pontos focais</label>
        <CampoPontosFocais id="entrega-focais" valor={pontosFocais} sugestoes={focais}
          onChange={setPontosFocais}
          // O contato acompanha a pessoa: com o nome corrigido, o WhatsApp e o
          // e-mail já preenchidos seguem no nome novo. O nome antigo continua
          // com o dele, que outra entrega pode estar usando.
          onRenomear={(antigo, novo) => setContatos(c => {
            const deAntes = c[chaveDoNome(antigo)];
            if (!deAntes || c[chaveDoNome(novo)]?.whatsapp || c[chaveDoNome(novo)]?.email) return c;
            return { ...c, [chaveDoNome(novo)]: deAntes };
          })} />
        <CamposDeContatoFocal nomes={pontosFocais} valor={contatos}
          onChange={v => { setContatos(v); setErros({}); }} />
        {erros.contatos && <p className="form-error">{erros.contatos}</p>}
        <p className="form-hint" style={{ marginTop: 4 }}>
          Quem responde por esta entrega no cliente. Aparece na visão executiva. O
          contato fica guardado no projeto e vale em todas as entregas da pessoa.
        </p>
      </div>

      <div className="form-group">
        <label className="form-label">Descritivo</label>
        {/* O campo da casa, e não uma textarea crua: o descritivo é lido depois
            na ficha da entrega, e texto que será lido
            merece negrito, itálico e lista - Ctrl+B, Ctrl+I, Ctrl+U e "- ". */}
        <CampoTexto valor={descricao} onMudar={setDescricao} linhas={3}
          ariaLabel="Descritivo da entrega"
          placeholder="O que precisa estar pronto para esta entrega ser dada como feita" />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="modal-acao" onClick={onCancelar}>Cancelar</button>
        <button type="button" className="modal-acao-primaria" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar entrega'}
        </button>
      </div>
    </div>
  );
}

/** Lista de entregas. Num projeto já criado cada mudança grava na hora; num
 *  projeto novo elas ficam em memória até o projeto existir. */
/** A prioridade da entrega, editada na propria linha.
 *
 *  E o numero que o cliente manda por planilha e muda de semana em semana:
 *  abrir a ficha da entrega para trocar um digito e caro demais para um gesto
 *  tao repetido. Clicar troca o chip pelo campo, no mesmo lugar e do mesmo
 *  tamanho - e a `.troca` da casa, so opacidade, porque a peca nao nasce nem
 *  some, muda de cara.
 *
 *  Enter grava, Escape desiste, e sair do campo grava tambem: quem digita e
 *  clica na proxima linha nao esta cancelando, esta seguindo. Campo vazio grava
 *  nulo, que e "ainda nao priorizada".
 *
 *  Sem prioridade, o chip so aparece quando o mouse entra na linha: uma lista de
 *  oitenta entregas sem fila nao precisa de oitenta lugares vazios pedindo
 *  numero. Quem le pelo teclado chega nele pelo Tab, que e o que o `:focus`
 *  tambem revela. */
function PrioridadeDaEntrega({ entrega, somenteLeitura, onDefinir }: {
  entrega: Entrega;
  somenteLeitura: boolean;
  onDefinir: (prioridade: number | null) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState('');
  /** O mesmo texto, para o `onBlur` ler. Sair do campo no mesmo quadro em que a
   *  ultima tecla entrou fazia a gravacao ver o valor anterior, e o numero
   *  recem-digitado se perdia. */
  const digitado = useRef('');
  const campo = useRef<HTMLInputElement>(null);

  // O foco vai para o campo quando ele nasce, e o texto ja entra marcado: a
  // primeira tecla troca o numero, em vez de escrever ao lado dele.
  useEffect(() => { if (editando) { campo.current?.focus(); campo.current?.select(); } }, [editando]);

  function gravar() {
    if (!editando) return;
    setEditando(false);
    const valor = digitado.current;
    const numero = Number(valor);
    const novo = valor.trim() && Number.isFinite(numero) && numero >= 1 ? Math.round(numero) : null;
    if (novo !== entrega.prioridade) onDefinir(novo);
  }

  if (somenteLeitura) {
    return entrega.prioridade != null ? (
      <span className="entrega-prioridade" title={`Prioridade ${entrega.prioridade} dentro da área`}>
        {entrega.prioridade}
      </span>
    ) : null;
  }

  if (editando) {
    return (
      <input
        ref={campo}
        className="entrega-prioridade entrega-prioridade-campo troca"
        type="text"
        inputMode="numeric"
        maxLength={3}
        value={texto}
        aria-label={`Prioridade de ${entrega.titulo}`}
        onClick={ev => ev.stopPropagation()}
        onChange={ev => {
          const limpo = ev.target.value.replace(/[^0-9]/g, '');
          digitado.current = limpo;
          setTexto(limpo);
        }}
        onBlur={gravar}
        onKeyDown={ev => {
          if (ev.key === 'Enter') { ev.preventDefault(); gravar(); }
          if (ev.key === 'Escape') { ev.preventDefault(); setEditando(false); }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`entrega-prioridade entrega-prioridade-botao troca${entrega.prioridade == null ? ' vazia' : ''}`}
      title={entrega.prioridade == null
        ? 'Definir a prioridade desta entrega na fila da área'
        : `Prioridade ${entrega.prioridade} dentro da área. Clique para trocar.`}
      aria-label={entrega.prioridade == null
        ? `Definir a prioridade de ${entrega.titulo}`
        : `Prioridade ${entrega.prioridade} de ${entrega.titulo}`}
      onClick={ev => {
        ev.stopPropagation();
        const atual = entrega.prioridade == null ? '' : String(entrega.prioridade);
        digitado.current = atual;
        setTexto(atual);
        setEditando(true);
      }}
    >
      {entrega.prioridade ?? <IconPlus size={10} />}
    </button>
  );
}

function SecaoEntregas({
  entregas, pendentes, tarefas, onVerTarefasDaEntrega, onCriarTarefa, onAbrirTarefa,
  onExcluirTarefa, onMoverTarefa, onFixarRecolhida, podeEditarTarefa, etapasTarefa,
  pessoas, marcadores, submarcadores,
  salvando, somenteLeitura,
  reunioes, focada, onVincular, onAbrirReuniao,
  onSalvarEntrega, onExcluirEntrega, onAlterarPendentes,
  onSubirEvidencia, onBaixarEvidencia, onVerEvidencia,
  onAnexarNaEntrega, onRemoverAnexoDaEntrega, onVerAnexoDaEntrega, onBaixarAnexoDaEntrega,
  naPlanning = false, contatosFocais = [],
}: {
  /** O contato dos pontos focais, guardado no projeto. */
  contatosFocais?: ContatoFocal[];
  /** Na folha da Planning, e não na ficha: o projeto já existe, então entrega
   *  nova grava na hora mesmo sendo a primeira, e o título segue o das outras
   *  seções da folha. */
  naPlanning?: boolean;
  /** Já gravadas. Vazio enquanto o projeto não existe. */
  entregas: Entrega[];
  /** As do projeto, para vincular a entrega às que a trataram. */
  reunioes: Reuniao[];
  /** Entrega que a tela deve abrir e destacar, vinda do chip de uma reunião. */
  focada?: number | null;
  onVincular: (reuniaoId: number, tipo: 'entrega', alvoId: number, ligar: boolean) => void;
  onAbrirReuniao: (reuniaoId: number) => void;
  /** Todas as do projeto. Cada entrega filtra as suas pelo `entrega_id`. */
  tarefas: Tarefa[];
  /** Abre a tela de Tarefas estreitada nesta entrega. */
  onVerTarefasDaEntrega?: (entregaId: number) => void;
  /** Cria uma tarefa já ligada a esta entrega, na coluna pedida, e abre o
   *  painel dela. */
  onCriarTarefa: (entregaId: number, status?: string) => void;
  /** Abre a tarefa no mesmo painel da tela de Tarefas. */
  onAbrirTarefa: (t: Tarefa) => void;
  /** Pede a exclusão: quem confirma é o diálogo da página. */
  onExcluirTarefa: (t: Tarefa) => void;
  /** Arrastou de uma coluna para outra. */
  onMoverTarefa: (t: Tarefa, status: string) => void;
  /** As colunas do quadro, na ordem do fluxo. */
  etapasTarefa: EtapaTarefa[];
  /** Marca a etapa como recolhida por padrão. Ausente para quem não configura
   *  etapas: é ajuste do quadro de todo mundo, e não desta entrega. */
  onFixarRecolhida?: (etapaId: number) => void;
  /** Sem isto a lista continua à vista, só que sem criar, abrir nem excluir. */
  podeEditarTarefa: boolean;
  /** Em memória, no cadastro de um projeto novo. */
  pendentes: EntregaPendente[];
  pessoas: Pessoa[];
  /** Categorias já usadas em qualquer projeto: a grafia vem de lá. */
  marcadores: string[];
  submarcadores: string[];
  salvando: boolean;
  /** Filtrar, agrupar, buscar, baixar e pré-visualizar seguem valendo. O que
   *  sai é criar, editar, concluir e excluir. */
  somenteLeitura: boolean;
  onSalvarEntrega: (dados: EntregaPendente, id?: number) => Promise<void>;
  onExcluirEntrega: (e: Entrega) => void;
  onAlterarPendentes: (v: EntregaPendente[]) => void;
  onSubirEvidencia: (e: Entrega, arquivos: FileList | null, comentario?: string, etapa?: string) => Promise<void>;
  onBaixarEvidencia: (ev: Evidencia) => void;
  onVerEvidencia: (ev: Evidencia) => void;
  onAnexarNaEntrega: (entregaId: number, arquivos: FileList) => void;
  onRemoverAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
  onVerAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
  onBaixarAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
}) {
  /** Entregas com a seção de tarefas aberta. Fechada por padrão: a lista é o
   *  segundo passo de quem abriu a entrega, e não a primeira coisa que ela diz.
   */
  const [tarefasAbertas, setTarefasAbertas] = useState<number[]>([]);
  const abrirTarefas = (id: number) =>
    setTarefasAbertas(a => (a.includes(id) ? a : [...a, id]));
  const alternarTarefas = (id: number) =>
    setTarefasAbertas(a => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]));

  const [editando, setEditando] = useState<number | 'novo' | null>(null);
  const [editandoPendente, setEditandoPendente] = useState<number | null>(null);
  const editorNovo = useRevelar(editando === 'novo' || editandoPendente === -1);
  // Fechadas por padrão: a lista serve para varrer o projeto de relance, e o
  // detalhe de cada uma só interessa quando se olha para ela.
  const [abertas, setAbertas] = useState<number[]>([]);
  // O detalhe só é montado depois da primeira abertura, e daí em diante fica.
  // Sem isso um projeto com muitas entregas construiria todos os detalhes de
  // uma vez, e a lista fechada é justamente o caso comum.
  const [jaAbertas, setJaAbertas] = useState<number[]>([]);

  function alternar(id: number) {
    setJaAbertas(j => (j.includes(id) ? j : [...j, id]));
    setAbertas(a => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]));
  }
  /** Entrega que alguém tentou concluir sem prova: o diálogo pede o arquivo. */
  /** Entrega cuja mudança de estado espera a prova, e para onde ela vai. */
  const [concluindo, setConcluindo] = useState<{ entrega: Entrega; alvo: string } | null>(null);
  /** Excluir leva as evidências junto e não tem desfazer: confirma antes. */
  const [excluindoEntrega, setExcluindoEntrega] = useState<Entrega | null>(null);

  /** Troca só o status, preservando o resto da entrega - `salvar_entrega`
   *  regrava a linha inteira. */
  function comStatus(e: Entrega, status: string): EntregaPendente {
    return {
      titulo: e.titulo, descricao: e.descricao ?? '',
      marcador: e.marcador ?? '', submarcador: e.submarcador ?? '', status,
      prazo: e.prazo ?? '', prioridade: e.prioridade, responsaveis: e.responsaveis,
      pontos_focais: e.pontos_focais ?? [],
    };
  }

  /** Troca só a prioridade, preservando o resto - `salvar_entrega` regrava a
   *  linha inteira, como no `comStatus`. */
  function comPrioridade(e: Entrega, prioridade: number | null): EntregaPendente {
    return { ...comStatus(e, e.status), prioridade };
  }

  async function escolherStatus(e: Entrega, status: string) {
    // Cada estado pede a prova da sua etapa, e sempre: reentregar produz um
    // comprovante novo, revalidar produz um aceite novo. Um não substitui o
    // outro, então os dois passam pelo diálogo.
    if (PROVA_DA_ETAPA[status]) {
      setConcluindo({ entrega: e, alvo: status });
      return;
    }
    await onSalvarEntrega(comStatus(e, status), e.id);
  }

  const gravado = naPlanning || entregas.length > 0;
  const total = entregas.length + pendentes.length;

  /** Os pontos focais já escritos neste projeto, para o campo sugerir. Só os
   *  daqui: são pessoas do cliente, e as de outro não servem. */
  const focais = useMemo(() => nomesDistintos([...entregas, ...pendentes].flatMap(e => e.pontos_focais ?? [])),
    [entregas, pendentes]);
  // Projeto novo ainda não tem onde guardar: o contato mora nas pendentes até
  // o projeto ser gravado.
  const contatos = useMemo(() => [...contatosFocais, ...pendentes.flatMap(e => e.contatos_focais ?? [])],
    [contatosFocais, pendentes]);
  const contatoDe = useMemo(() => contatosPorNome(contatos), [contatos]);

  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<string>('prioridade');
  // Dois níveis, escolhidos na tela: o grupo maior e o que se reparte dentro
  // dele. A ficha do projeto abre por etapa: a primeira pergunta de quem
  // abre um projeto é em que pé cada entrega está. A Planning
  // segue sem grupo.
  const [maior, setMaior] = useState<Dimensao>(naPlanning ? 'nenhum' : 'status');
  const [menor, setMenor] = useState<Dimensao>('nenhum');

  const visiveis = useMemo(() => {
    const q = busca.trim().toLocaleLowerCase('pt-BR');
    const filtradas = q
      ? entregas.filter(e =>
          e.titulo.toLocaleLowerCase('pt-BR').includes(q)
          || (e.descricao ?? '').toLocaleLowerCase('pt-BR').includes(q)
          || (e.pontos_focais ?? []).some(n => n.toLocaleLowerCase('pt-BR').includes(q)))
      : entregas;

    const posicao = (e: Entrega) => STATUS_ENTREGA.indexOf(e.status as typeof STATUS_ENTREGA[number]);
    const copia = [...filtradas];
    if (ordem === 'titulo') copia.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    // Entrega sem prazo vai para o fim: ela não compete por urgência.
    // Sem prioridade vai para o fim: a entrega que o cliente ainda nao colocou
    // na fila nao se mistura com a primeira dela.
    if (ordem === 'prioridade') {
      copia.sort((a, b) => (a.prioridade ?? 9999) - (b.prioridade ?? 9999) || a.ordem - b.ordem);
    }
    if (ordem === 'prazo') copia.sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999'));
    if (ordem === 'status') copia.sort((a, b) => posicao(a) - posicao(b) || a.ordem - b.ordem);
    return copia;
  }, [entregas, busca, ordem]);

  /** O resultado visível, como uma linha só. Muda quando a busca, a ordem ou o
   *  próprio conjunto muda, e serve de `key` da lista: a troca de chave remonta
   *  os itens, e é isso que faz a animação de entrada tocar de novo. Digitar uma
   *  letra que não altera o resultado não reanima nada. */
  const assinatura = visiveis.map(e => e.id).join(',');

  /** O que o cabeçalho do grupo não está dizendo: repetir "Alldax" em toda
   *  linha de um bloco chamado "Alldax" é ruído. */
  const marcaDaLinha = (e: Entrega) => marcaFora(e, [maior, menor]);

  /** A lista já filtrada e ordenada, repartida em blocos. Sem agrupamento é um
   *  bloco só, sem título, e o desenho da lista não muda. */
  /** Quem responde pela entrega, por nome. É o que o agrupamento por
   *  responsável usa como título de bloco. */
  const donosDe = useCallback((e: Entrega) => e.responsaveis
    .map(id => pessoas.find(p => p.id === id)?.nome)
    .filter((n): n is string => !!n), [pessoas]);

  /** Reparte uma lista por uma dimensão. Entrega de dois responsáveis aparece
   *  nos dois blocos: ela é de ambos, e esconder uma cópia faria o time procurar
   *  o que é dele e não achar. */
  const repartir = useCallback((lista: Entrega[], dim: Dimensao) => {
    const chaves = (e: Entrega) => chavesDe(e, dim, () => donosDe(e));
    return [...new Set(lista.flatMap(chaves))]
      .sort(comparadorDe(dim, STATUS_ENTREGA))
      .map(titulo => ({ titulo, itens: lista.filter(e => chaves(e).includes(titulo)) }));
  }, [donosDe]);

  const blocos = useMemo(() => {
    // Com dois níveis quem reparte é `secoes`, logo abaixo: aqui a lista sai
    // inteira, como se não houvesse agrupamento.
    if (maior === 'nenhum' || menor !== 'nenhum') return [{ titulo: '', itens: visiveis }];
    return repartir(visiveis, maior);
  }, [visiveis, maior, menor, repartir]);

  /** Com os dois níveis escolhidos, a lista é repartida duas vezes: o maior
   *  vira seção e o menor, os blocos dentro dela. Com um nível só existe uma
   *  seção sem título, e o desenho é o de sempre. */
  const secoes = useMemo(() => {
    if (maior === 'nenhum' || menor === 'nenhum') return [{ titulo: '', blocos }];
    return repartir(visiveis, maior).map(secao => ({
      titulo: secao.titulo,
      blocos: repartir(secao.itens, menor),
    }));
  }, [maior, menor, blocos, visiveis, repartir]);

  /** Lista é a padrão: é a leitura que responde "o que está acontecendo". */
  const [visao, setVisao] = useState<Visao>('lista');
  /** Entrega que acabou de ser aberta pelo quadro ou pelo calendário. */
  const [realcada, setRealcada] = useState<number | null>(null);
  const linhaRealcada = useRef<HTMLDivElement | null>(null);

  /** As visíveis no formato enxuto que o quadro e o calendário pedem. Os
   *  responsáveis são ids no painel, e viram nome e foto aqui. */
  const paraVisao: ItemVisao[] = visiveis.map(e => ({
    id: e.id,
    titulo: e.titulo,
    marcador: e.marcador ?? null,
    submarcador: e.submarcador ?? null,
    status: e.status,
    prazo: e.prazo,
    progresso: e.status === ENTREGA_VALIDADA ? 100 : (e.progresso ?? 0),
    donos: e.responsaveis
      .map(id => pessoas.find(p => p.id === id))
      .filter((p): p is Pessoa => !!p)
      .map(p => ({ nome: p.nome, foto: p.foto_url ?? null })),
  }));

  /** As colunas do quadro, na ordem do fluxo, todas mesmo vazias: coluna que
   *  some esconde que não há nada travado. */
  const situacoesDoQuadro = [...STATUS_ENTREGA];

  /** Clicar num cartão ou numa marca leva de volta à lista, com a entrega
   *  aberta e piscando: o detalhe mora lá, e mantê-lo em três lugares seria
   *  manter três. */
  const verNaLista = (id: number) => {
    setVisao('lista');
    setAbertas(a => (a.includes(id) ? a : [...a, id]));
    setJaAbertas(a => (a.includes(id) ? a : [...a, id]));
    setRealcada(id);
    setTimeout(() => setRealcada(r => (r === id ? null : r)), 2200);
  };

  // Vindo do chip de uma reunião ou da busca rápida: abre a entrega pedida,
  // rola até ela e pisca. Com a ficha já aberta, ela pode estar em outra visão,
  // fora da busca ou num grupo recolhido, e o destaque cairia no escuro.
  useEffect(() => {
    if (focada == null) return;
    setVisao('lista');
    setBusca('');
    setRecolhidos(new Set());
    setAbertas(a => (a.includes(focada) ? a : [...a, focada]));
    setJaAbertas(j => (j.includes(focada) ? j : [...j, focada]));
    setRealcada(focada);
    // Os grupos e o detalhe ainda estão abrindo, e a linha desce com eles: a
    // rolagem certa é a de depois. Mira o título, e não o bloco inteiro - num
    // descritivo longo o meio do bloco deixaria o título fora da tela.
    const rolar = setTimeout(() => {
      linhaRealcada.current?.querySelector('.entrega-linha')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 350);
    const t = setTimeout(() => setRealcada(r => (r === focada ? null : r)), 2200);
    return () => { clearTimeout(rolar); clearTimeout(t); };
  }, [focada]);

  /** Grupos recolhidos. Guardado por título: com a lista longa, fechar o que
   *  não interessa é o que faz o agrupamento valer a pena. Trocar o critério
   *  reabre tudo, senão a pessoa mudaria de eixo e veria uma lista vazia. */
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  useEffect(() => { setRecolhidos(new Set()); }, [maior, menor]);

  /** Na Planning a seção inteira recolhe pelo título. Na ficha ela fica aberta:
   *  é um campo obrigatório do formulário do projeto. */
  const secao = useSecaoRecolhivel('planning-entregas', naPlanning);

  return (
    <section className={naPlanning ? 'pl-secao pl-entregas' : undefined}>
      <div className="admin-section-head">
        {naPlanning ? (
          <p className="pl-secao-titulo">
            <TituloRecolhivel aberta={secao.aberta} onAlternar={secao.alternar}>
            Entregas
            {total > 0 && (
              <span className="kanban-conta-bolha">
                <span>{busca.trim() ? `${visiveis.length}/${total}` : total}</span>
              </span>
            )}
            </TituloRecolhivel>
          </p>
        ) : (
          <p className="admin-section-title">
            Entregas *
            {total > 0 && (
              <span style={{ marginLeft: 6, fontWeight: 600 }}>
                ({busca.trim() ? `${visiveis.length} de ${total}` : total})
              </span>
            )}
          </p>
        )}
        {/* No alto fica só a escolha de como olhar - lista, quadro ou
            calendário -, que é a decisão que muda a seção inteira. O que opera
            sobre o que está à vista desceu para a linha da busca. Com a seção
            recolhida não há o que olhar, e a escolha some junto. */}
        <span className={`secao-recolhe-junto${secao.aberta ? '' : ' recolhido'}`}>
          <SwitcherVisao valor={visao} onChange={setVisao} />
        </span>
      </div>

      <CorpoRecolhivel ativo={naPlanning} aberta={secao.aberta}>
      {/* A busca fica à vista, e não atrás de um botão: num projeto com dezenas
          de entregas, procurar uma é o primeiro gesto de quem abre a seção. O
          switcher divide a faixa com ela - procurar e escolher como olhar são o
          mesmo momento. */}
      <div className="secao-busca">
        <span className="secao-busca-campo">
          <IconSearch size={13} />
          <input value={busca} aria-label="Buscar entrega"
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar por título ou descritivo"
            onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
          {busca && (
            <button type="button" aria-label="Limpar a busca" onClick={() => setBusca('')}>
              <IconX size={12} />
            </button>
          )}
        </span>
        <SeletorLista valor={ordem} onChange={setOrdem} opcoes={ORDENS_ENTREGA}
          icone={IconOrdenar} rotulo="Ordenar entregas" />
        <SeletorAgrupamento maior={maior} menor={menor}
          onMudar={(ma, me) => { setMaior(ma); setMenor(me); }} />
        {/* Ordenar e agrupar continuam em leitura. Só o acrescentar sai, junto
            com o resto do que grava. */}
        {!somenteLeitura && (
          <button type="button" className="secao-add"
            onClick={() => (gravado ? setEditando('novo') : setEditandoPendente(-1))}
            title="Adicionar entrega" aria-label="Adicionar entrega">
            <IconPlus size={14} />
          </button>
        )}
      </div>

      {/* Abre e fecha com altura: o formulário empurra a lista inteira para
          baixo, e aparecer de estalo faz a página saltar debaixo do olho. */}
      {editorNovo.montado && (
        <div className={`revelar${editorNovo.aberto ? ' aberto' : ''}`}>
          <div>
            <EditorEntrega
              pessoas={pessoas}
              marcadores={marcadores}
              submarcadores={submarcadores}
              focais={focais}
              contatos={contatos}
              salvando={salvando}
              onSalvar={dados => {
                if (gravado || entregas.length) void onSalvarEntrega(dados);
                else onAlterarPendentes([...pendentes, dados]);
                setEditando(null); setEditandoPendente(null);
              }}
              onCancelar={() => { setEditando(null); setEditandoPendente(null); }}
            />
          </div>
        </div>
      )}

      {total === 0 && editando === null && editandoPendente === null && (
        <p style={{ fontSize: 12, color: 'var(--gray2)', margin: 0 }}>
          {naPlanning ? 'Nenhuma entrega neste projeto.' : 'Nenhuma entrega. O projeto precisa de ao menos uma.'}
        </p>
      )}

      {total > 0 && visiveis.length === 0 && pendentes.length === 0 && (
        <p style={{ fontSize: 12, color: 'var(--gray2)', margin: 0 }}>
          Nenhuma entrega com "{busca.trim()}".
        </p>
      )}

      {visao === 'quadro' && (
        <QuadroEntregas itens={paraVisao} situacoes={situacoesDoQuadro}
          cores={COR_ENTREGA} icones={ICONE_ENTREGA} onAbrir={verNaLista} />
      )}
      {visao === 'calendario' && (
        <CalendarioEntregas itens={paraVisao} cores={COR_ENTREGA}
          fechados={[ENTREGA_VALIDADA, ENTREGA_CANCELADA]} onAbrir={verNaLista} />
      )}

      {visao === 'lista' && secoes.map(secao => {
      const chaveSecao = `sec:${secao.titulo}`;
      const secaoFechada = recolhidos.has(chaveSecao);
      const blocosDaSecao = secao.blocos.map(bloco => {
      // A chave do recolhido carrega a seção: "Comercial" existe na Alldax e na
      // Tax All, e sem o prefixo fechar um fecharia o outro.
      const chaveBloco = `${secao.titulo}/${bloco.titulo}`;
      const fechado = recolhidos.has(chaveBloco);
      return (
      // A árvore só existe havendo cabeçalho: sem agrupamento não há de onde
      // os ramos sairem.
      <div key={bloco.titulo} className={bloco.titulo ? 'grupo-arvore' : undefined}
        style={{ marginBottom: bloco.titulo ? 12 : 0 }}>
      {bloco.titulo && (
        <button type="button" className={`grupo-cabeca${fechado ? '' : ' aberto'}`}
          aria-expanded={!fechado}
          onClick={() => setRecolhidos(r => {
            const n = new Set(r);
            if (n.has(chaveBloco)) n.delete(chaveBloco); else n.add(chaveBloco);
            return n;
          })}>
          <span className="grupo-seta" aria-hidden="true" />
          {bloco.titulo}
          <span className="grupo-conta">{bloco.itens.length}</span>
        </button>
      )}
      <div className={`revelar${fechado ? '' : ' aberto'}`}>
       <div>
        {/* Com um editor aberto a chave congela: a remontagem que faz a
            animação tocar apagaria o rascunho de quem está digitando se uma
            atualização de fundo mudasse a lista no meio da edição. */}
        <div className="admin-file-list lista-anima"
          key={editando === null ? assinatura : 'editando'}>
        {bloco.itens.map(e => (
          editando === e.id ? (
            <EditorEntrega key={e.id} inicial={e} pessoas={pessoas}
              marcadores={marcadores} submarcadores={submarcadores} focais={focais}
              contatos={contatos} salvando={salvando}
              onSalvar={dados => { void onSalvarEntrega(dados, e.id); setEditando(null); }}
              onCancelar={() => setEditando(null)} />
          ) : (() => {
            const aberta = abertas.includes(e.id);
            const daEntrega = tarefas.filter(x => entregasDa(x).includes(e.id));
            const feita = e.status === ENTREGA_VALIDADA;
            const cor = COR_ENTREGA[e.status] ?? 'var(--gray2)';
            return (
              <div key={e.id}
                className={`admin-file-item${realcada === e.id ? ' realcada' : ''}`}
                // Depois de vir do quadro ou do calendario, a linha rola ate o
                // meio e pisca uma vez: sem isso a pessoa cai numa lista de
                // dezenas e procura de novo o que ja tinha achado.
                ref={el => {
                  if (realcada !== e.id || !el) return;
                  linhaRealcada.current = el;
                  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
                }}
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0, padding: '8px 12px' }}>

                {/* Linha fechada: marco, título e o essencial à direita. */}
                <div className="entrega-linha" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  {somenteLeitura ? (
                    <span className="marco-bolha" title={`Etapa: ${e.status}`}
                      style={{ '--mc': COR_ENTREGA[e.status] } as React.CSSProperties}>
                      {(ICONE_ENTREGA[e.status] ?? IconMarcoPlanejado)({ size: 14 })}
                    </span>
                  ) : (
                    <MarcoEntrega status={e.status} onEscolher={st => void escolherStatus(e, st)} />
                  )}

                  <button type="button" onClick={() => alternar(e.id)} aria-expanded={aberta}
                    style={{
                      flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7,
                      background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                      fontFamily: 'inherit', textAlign: 'left',
                    }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--black)',
                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.titulo}
                    </span>
                    <span className={`entrega-seta${aberta ? ' aberta' : ''}`}>
                      <IconChevronRight size={12} />
                    </span>
                  </button>

                  {/* A fila que o cliente definiu para a area desta entrega,
                      trocada na propria linha. */}
                  <PrioridadeDaEntrega entrega={e} somenteLeitura={somenteLeitura}
                    onDefinir={n => onSalvarEntrega(comPrioridade(e, n), e.id)} />

                  {marcaDaLinha(e) && (
                    <span className="entrega-marca" title="Marcador e submarcador">
                      {marcaDaLinha(e)}
                    </span>
                  )}

                  <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
                    fontSize: 11.5, color: 'var(--gray2)' }}>
                    {e.prazo && <span>{fmtData(e.prazo)}</span>}
                    {/* Quem responde pela entrega, colado na contagem de
                        tarefas: as duas respondem a mesma pergunta - quanto
                        falta e com quem falo sobre isso. O detalhe aberto
                        repete as fotos com o nome, e aqui elas sao so o
                        lembrete. */}
                    {e.responsaveis.length > 0 && (
                      <span style={{ display: 'flex', gap: 3 }}>
                        {e.responsaveis.map(id => {
                          const p = pessoas.find(x => x.id === id);
                          return (
                            <span key={id} title={p?.nome ?? 'Usuário removido'}>
                              <Avatar nome={p?.nome ?? '?'} foto={p?.foto_url} size={18} />
                            </span>
                          );
                        })}
                      </span>
                    )}
                    {/* A contagem abre a entrega, que é onde as tarefas moram.
                        Antes ela abria um balão só de leitura: duas maneiras de
                        ver a mesma lista, e só uma delas deixava mexer. */}
                    <button type="button" className="entrega-conta" aria-expanded={aberta}
                      title={daEntrega.length === 0
                        ? 'Nenhuma tarefa nesta entrega'
                        : `${daEntrega.length} tarefa(s) nesta entrega`}
                      onClick={ev => {
                        ev.stopPropagation();
                        // A contagem é sobre tarefas: abrir a entrega por ela e
                        // ainda ter de abrir a seção seria pedir dois cliques
                        // para uma pergunta só.
                        if (!aberta) abrirTarefas(e.id);
                        alternar(e.id);
                      }}>
                      <IconClipboard size={12} />
                      {daEntrega.length}
                    </button>
                    {/* Validada vale 100 mesmo com tarefa em aberto: o aceite do
                        cliente é o que encerra. Fora disso, quem manda é a
                        fração de tarefas concluídas que o servidor calculou. */}
                    <span style={{ fontWeight: 700, color: feita ? cor : 'var(--gray2)', minWidth: 30, textAlign: 'right' }}>
                      {feita ? 100 : (e.progresso ?? 0)}%
                    </span>
                  </span>
                </div>

                <div className={`entrega-detalhe${aberta ? ' aberta' : ''}`}>
                  <div>
                   {jaAbertas.includes(e.id) && (
                    <>
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--gray3)',
                      display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <ChipEntrega status={e.status} />
                          {/* As reuniões em que esta entrega foi tratada. O
                              mesmo vínculo do outro lado, criado daqui. Ligar e
                              desligar é edição: quem só lê vê os chips abaixo,
                              sem o gatilho. */}
                          {!somenteLeitura && (
                          <SeletorVinculo
                            rotulo="Reuniões que trataram desta entrega"
                            acao="Vincular reunião"
                            vazio="O projeto ainda não tem reuniões."
                            opcoes={reunioes.map(r => ({
                              id: r.id, nome: r.assunto, nota: fmtData(r.data),
                            }))}
                            escolhidos={reunioes.filter(r => (r.entregas ?? []).includes(e.id)).map(r => r.id)}
                            onAlternar={(reuniaoId, ligar) => onVincular(reuniaoId, 'entrega', e.id, ligar)}
                          />
                          )}
                        </span>

                        {reunioes.some(r => (r.entregas ?? []).includes(e.id)) && (
                          <div className="vinculo-chips" style={{ marginTop: 8 }}>
                            {reunioes.filter(r => (r.entregas ?? []).includes(e.id)).map(r => (
                              <ChipReuniao key={r.id}
                                assunto={r.assunto}
                                data={fmtDataCurta(r.data)}
                                fireflies={!!r.fireflies_id}
                                titulo="Ver na aba de reuniões"
                                onAbrir={() => onAbrirReuniao(r.id)}
                                onSoltar={somenteLeitura
                                  ? undefined
                                  : () => onVincular(r.id, 'entrega', e.id, false)}
                              />
                            ))}
                          </div>
                        )}

                        {e.descricao && (
                          <div style={{ marginTop: 8 }}>
                            <TextoRico texto={e.descricao} className="texto-rico-menor" />
                          </div>
                        )}

                        {e.responsaveis.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
                            {e.responsaveis.map(id => {
                              const p = pessoas.find(x => x.id === id);
                              return (
                                <span key={id} title={p?.nome ?? 'Usuário removido'}>
                                  <Avatar nome={p?.nome ?? '?'} foto={p?.foto_url} size={20} />
                                </span>
                              );
                            })}
                          </div>
                        )}

                        <PontosFocaisComContato nomes={e.pontos_focais ?? []} contatos={contatoDe} />

                        <AnexosDaEntrega
                          entregaId={e.id}
                          arquivos={e.arquivos ?? []}
                          somenteLeitura={somenteLeitura}
                          onAnexar={onAnexarNaEntrega}
                          onRemover={onRemoverAnexoDaEntrega}
                          onVer={onVerAnexoDaEntrega}
                          onBaixar={onBaixarAnexoDaEntrega} />

                        {/* A evidência entra pelo diálogo de conclusão e por
                            nenhum outro caminho, então a seção só existe em
                            entrega concluída - onde ela obrigatoriamente tem. */}
                        {/* Uma seção por etapa: a prova do envio e o aceite do
                            cliente são afirmações diferentes e ficam separadas.
                            Aparecem assim que existem, mesmo antes de a entrega
                            chegar ao estado que elas sustentam. */}
                        {e.evidencias.length > 0 && ['Entrega', 'Validação'].map(et => {
                          const daEtapa = e.evidencias.filter(v => v.etapa === et);
                          if (!daEtapa.length) return null;
                          return (
                          <div key={et} style={{ marginTop: 10 }}>
                            <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em',
                              textTransform: 'uppercase', color: 'var(--gray2)', margin: '0 0 5px' }}>
                              {et === 'Entrega' ? 'Comprovante de entrega' : 'Aceite do cliente'}
                            </p>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {daEtapa.map(ev => (
                                <div key={ev.id}>
                                  {/* Sem excluir: a prova de uma entrega concluída
                                      não se apaga. Trocar exige reabrir a entrega e
                                      concluí-la de novo com o arquivo novo. */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
                                    <span style={{ color: 'var(--gray2)' }}><IconClip size={12} /></span>
                                    <span style={{ flex: 1, minWidth: 0, color: 'var(--black)',
                                      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                      title={ev.nome}>
                                      {ev.nome}
                                    </span>
                                    <span style={{ color: 'var(--gray2)', fontSize: 10.5 }}>{fmtTamanho(ev.tamanho)}</span>
                                    <button type="button" className="file-eye-btn" title="Visualizar"
                                      aria-label={`Visualizar ${ev.nome}`} onClick={() => onVerEvidencia(ev)}>
                                      <IconEye size={13} />
                                    </button>
                                    <button type="button" className="admin-file-download" title="Baixar"
                                      aria-label={`Baixar ${ev.nome}`} onClick={() => onBaixarEvidencia(ev)}>
                                      <IconDownload size={12} />
                                    </button>
                                  </div>
                                  {ev.comentario && (
                                    <p style={{ fontSize: 11.5, color: 'var(--gray)', margin: '3px 0 0 19px',
                                      whiteSpace: 'pre-wrap' }}>
                                      {ev.comentario}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                          );
                        })}
                      </div>

                      {!somenteLeitura && (
                        <>
                          <button type="button" className="admin-file-download" title="Editar entrega"
                            aria-label={`Editar ${e.titulo}`} onClick={() => setEditando(e.id)}>
                            <IconEdit size={13} />
                          </button>
                          <button type="button" className="file-delete-btn" title="Excluir entrega"
                            aria-label={`Excluir ${e.titulo}`} onClick={() => setExcluindoEntrega(e)}>
                            <IconTrash size={13} />
                          </button>
                        </>
                      )}
                    </div>

                    {/* As tarefas desta entrega, no pé do chip e em toda a
                        largura dele. Encaixadas ao lado do resto elas ficavam
                        espremidas numa coluna, e uma lista de linhas inteiras
                        não se lê num canto. A pergunta "o que falta aqui"
                        nasce com o projeto aberto, e sair para a tela de
                        Tarefas obrigaria a refazer o caminho de volta: criar,
                        abrir e excluir acontecem daqui. */}
                    <div className="entrega-tarefas-bloco">
                      <div className="entrega-tarefas-cabeca">
                        {/* A seção nasce fechada: a entrega aberta responde
                            primeiro sobre ela mesma, e o quadro de tarefas é o
                            segundo passo de quem quiser descer. Aberta, ela
                            fica assim enquanto o painel estiver aberto. */}
                        <button type="button" aria-expanded={tarefasAbertas.includes(e.id)}
                          className={`grupo-cabeca${tarefasAbertas.includes(e.id) ? ' aberto' : ''}`}
                          onClick={() => alternarTarefas(e.id)}>
                          <span className="grupo-seta" aria-hidden="true" />
                          Tarefas
                          <span className="grupo-conta">{daEntrega.length}</span>
                        </button>
                        {onVerTarefasDaEntrega && (
                          <button type="button" className="entrega-tarefas-link"
                            onClick={() => onVerTarefasDaEntrega(e.id)}>
                            Abrir em Tarefas
                            <IconArrowRight size={12} />
                          </button>
                        )}
                      </div>

                      <div className={`revelar${tarefasAbertas.includes(e.id) ? ' aberto' : ''}`}>
                        <div>
                          <QuadroDeTarefas
                            tarefas={daEntrega}
                            etapas={etapasTarefa}
                            pessoas={pessoas}
                            podeEditar={!somenteLeitura && podeEditarTarefa}
                            onAbrir={onAbrirTarefa}
                            onCriar={status => onCriarTarefa(e.id, status)}
                            onExcluir={onExcluirTarefa}
                            onMover={onMoverTarefa}
                            onFixarRecolhida={onFixarRecolhida} />
                        </div>
                      </div>
                    </div>
                    </>
                   )}
                  </div>
                </div>
              </div>
            );
          })()
        ))}
        </div>
       </div>
      </div>
      </div>
      );
      });

      // Sem seção, os blocos saem soltos, exatamente como antes. Com seção, eles
      // entram recuados sob o cabeçalho do marcador, que recolhe o conjunto.
      return secao.titulo ? (
        <div key={secao.titulo} className="grupo-arvore" style={{ marginBottom: 14 }}>
          <button type="button" className={`grupo-cabeca secao-cabeca${secaoFechada ? '' : ' aberto'}`}
            aria-expanded={!secaoFechada}
            onClick={() => setRecolhidos(r => {
              const n = new Set(r);
              if (n.has(chaveSecao)) n.delete(chaveSecao); else n.add(chaveSecao);
              return n;
            })}>
            <span className="grupo-seta" aria-hidden="true" />
            {secao.titulo}
            <span className="grupo-conta">
              {secao.blocos.reduce((n, b) => n + b.itens.length, 0)}
            </span>
          </button>
          <div className={`revelar${secaoFechada ? '' : ' aberto'}`}>
            <div className="secao-dentro">{blocosDaSecao}</div>
          </div>
        </div>
      ) : <Fragment key="sem-secao">{blocosDaSecao}</Fragment>;
      })}

      <div className="admin-file-list">
        {pendentes.map((e, i) => (
          editandoPendente === i ? (
            <EditorEntrega key={`pend-${i}`} inicial={e} pessoas={pessoas}
              marcadores={marcadores} submarcadores={submarcadores} focais={focais}
              contatos={contatos} salvando={salvando}
              onSalvar={dados => {
                onAlterarPendentes(pendentes.map((x, j) => (j === i ? dados : x)));
                setEditandoPendente(null);
              }}
              onCancelar={() => setEditandoPendente(null)} />
          ) : (
            <div key={`pend-${i}`} className="admin-file-item" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--black)' }}>{e.titulo}</span>
                  <ChipEntrega status={e.status} />
                  {e.prazo && <span style={{ fontSize: 11, color: 'var(--gray2)' }}>{fmtData(e.prazo)}</span>}
                </div>
                {e.descricao && (
                  <div style={{ marginTop: 4 }}>
                    <TextoRico texto={e.descricao} className="texto-rico-menor" />
                  </div>
                )}
                <p style={{ fontSize: 11, color: 'var(--gray2)', margin: '6px 0 0' }}>
                  A evidência pode ser anexada depois de o projeto ser criado.
                </p>
              </div>
              <button type="button" className="admin-file-download" title="Editar entrega"
                aria-label={`Editar ${e.titulo}`} onClick={() => setEditandoPendente(i)}>
                <IconEdit size={13} />
              </button>
              <button type="button" className="file-delete-btn" title="Remover entrega"
                aria-label={`Remover ${e.titulo}`}
                onClick={() => onAlterarPendentes(pendentes.filter((_, j) => j !== i))}>
                <IconTrash size={13} />
              </button>
            </div>
          )
        ))}
      </div>
      </CorpoRecolhivel>

      {excluindoEntrega && (
        <Dialogo
          titulo="Excluir entrega"
          descricao={<>
            Tem certeza que deseja excluir "<strong>{excluindoEntrega.titulo}</strong>"?
            {excluindoEntrega.evidencias.length > 0 && (
              <>
                {' '}As {excluindoEntrega.evidencias.length === 1
                  ? 'evidência anexada vai junto'
                  : `${excluindoEntrega.evidencias.length} evidências anexadas vão junto`}.
              </>
            )}
          </>}
          rotuloOk="Excluir" ocupado={salvando}
          onFechar={() => setExcluindoEntrega(null)}
          onConfirmar={() => { const alvo = excluindoEntrega; setExcluindoEntrega(null); onExcluirEntrega(alvo); }}
        />
      )}

      {concluindo && (
        <DialogoEvidencia
          entrega={concluindo.entrega}
          alvo={concluindo.alvo}
          salvando={salvando}
          onFechar={() => setConcluindo(null)}
          onConcluir={async (arquivos, comentario) => {
            await onSubirEvidencia(concluindo.entrega, arquivos, comentario, PROVA_DA_ETAPA[concluindo.alvo]);
            await onSalvarEntrega(comStatus(concluindo.entrega, concluindo.alvo), concluindo.entrega.id);
            setConcluindo(null);
          }}
        />
      )}
    </section>
  );
}

/** Ícone-botão do cabeçalho que abre uma lista curta de critérios. Serve à
 *  ordenação e ao agrupamento, que só diferem no ícone e nas opções. */
/** O agrupamento das entregas: o grupo maior e, dentro dele, o menor. Um
 *  dropdown só, com duas listas - a hierarquia é uma decisão inteira, e partir
 *  em dois botões faria escolher metade dela de cada vez.
 *
 *  Sem grupo maior não há dentro do quê: a segunda lista fica apagada. E a
 *  dimensão já usada no maior sai da segunda - repartir por marcador dentro de
 *  marcador não divide nada. */
function SeletorAgrupamento({ maior, menor, onMudar }: {
  maior: Dimensao;
  menor: Dimensao;
  onMudar: (maior: Dimensao, menor: Dimensao) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const nome = (d: Dimensao) => DIMENSOES.find(x => x.valor === d)?.label ?? '';
  const resumo = maior === 'nenhum' ? 'sem agrupamento'
    : menor === 'nenhum' ? nome(maior) : `${nome(maior)} › ${nome(menor)}`;

  function abrir() {
    // Duas listas mais os dois rótulos: a altura conta as linhas das duas.
    setPos(ancorar(triggerRef.current!, DIMENSOES.length * 2 + 2, 230));
    setAberto(a => !a);
  }
  useDropdownDismiss(aberto, [triggerRef, dropRef], () => setAberto(false));

  const linha = (d: { valor: Dimensao; label: string }, atual: Dimensao, escolher: () => void,
    desabilitada = false) => (
    <button key={d.valor} type="button" disabled={desabilitada}
      className={`agrupar-opcao${d.valor === atual && !desabilitada ? ' marcada' : ''}`}
      onClick={escolher}>
      <span>{d.label}</span>
      {d.valor === atual && !desabilitada && (
        <span className="agrupar-marca"><IconCheck size={12} /></span>
      )}
    </button>
  );

  return (
    <>
      <button ref={triggerRef} type="button" className="secao-add" onClick={abrir}
        title={`Agrupar entregas: ${resumo}`} aria-label={`Agrupar entregas. Atual: ${resumo}`}>
        <IconAgrupar size={13} />
      </button>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown agrupar-lista"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10050 }}>
          <p className="agrupar-titulo">Grupo maior</p>
          {DIMENSOES.map(d => linha(d, maior, () => {
            // Trocar o maior derruba o menor quando os dois virariam o mesmo, e
            // desligar o maior desliga os dois.
            onMudar(d.valor, d.valor === 'nenhum' || d.valor === menor ? 'nenhum' : menor);
          }))}
          <p className="agrupar-titulo">Dentro dele</p>
          {DIMENSOES.map(d => linha(
            d, menor,
            () => onMudar(maior, d.valor),
            maior === 'nenhum' || (d.valor !== 'nenhum' && d.valor === maior),
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

function SeletorLista({ valor, opcoes, icone: Icone, rotulo, onChange }: {
  valor: string;
  opcoes: readonly { valor: string; label: string }[];
  icone: (p: { size?: number }) => JSX.Element;
  rotulo: string;
  onChange: (v: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const atual = opcoes.find(o => o.valor === valor);

  function abrir() {
    setPos(ancorar(triggerRef.current!, opcoes.length, 190));
    setAberto(a => !a);
  }
  useDropdownDismiss(aberto, [triggerRef, dropRef], () => setAberto(false));

  return (
    <>
      <button ref={triggerRef} type="button" className="secao-add" onClick={abrir}
        title={`${rotulo}: ${atual?.label}`} aria-label={`${rotulo}. Atual: ${atual?.label}`}>
        <Icone size={13} />
      </button>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10000 }}>
          {opcoes.map(o => (
            <div key={o.valor} className={`status-select-option${o.valor === valor ? ' active' : ''}`}
              onClick={() => { onChange(o.valor); setAberto(false); }}>
              <span>{o.label}</span>
              {o.valor === valor && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none"
                  style={{ marginLeft: 'auto', color: 'var(--yellow-tinta)' }}>
                  <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.2"
                    strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

/** O marco à esquerda da entrega é o próprio seletor de status: clicar nele
 *  abre a lista, e o desenho escolhido fica ali. A peça é a `MarcoDeStatus`;
 *  aqui ficam as escolhas da entrega. */
function MarcoEntrega({ status, onEscolher }: {
  status: string;
  onEscolher: (v: string) => void;
}) {
  // Estado escolhido a mão ganha uma linha a mais, para desfazer: sem ela, quem
  // pôs a entrega em triagem não teria como devolvê-la ao automático.
  const naMao = ESCOLHAS_DO_MARCO.includes(status as typeof ESCOLHAS_DO_MARCO[number]);
  const opcoes = [
    ...ESCOLHAS_DO_MARCO.map(valor => ({ valor })),
    ...(naMao ? [{ valor: ENTREGA_PLANEJADA, rotulo: 'Reabrir', nota: 'volta ao estado automático' }] : []),
  ];
  return (
    <MarcoDeStatus status={status} opcoes={opcoes} cores={COR_ENTREGA} icones={ICONE_ENTREGA}
      nome="Etapa da entrega" onEscolher={onEscolher} />
  );
}

/** Portão da conclusão. Aparece quando alguém escolhe "Concluída" numa entrega
 *  sem prova anexada: em vez de recusar com um erro, o diálogo pede o arquivo
 *  que falta e conclui em seguida. */
function DialogoEvidencia({ entrega, alvo, salvando, onConcluir, onFechar }: {
  entrega: Entrega;
  /** Estado de destino: muda o texto, o botão e a cor da ação. */
  alvo: string;
  salvando: boolean;
  onConcluir: (arquivos: FileList, comentario: string) => Promise<void>;
  onFechar: () => void;
}) {
  const [escolhidos, setEscolhidos] = useState<FileList | null>(null);
  const [comentario, setComentario] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const nomes = Array.from(escolhidos ?? []);

  /* O print da conversa com o cliente, colado com Ctrl+V, entra junto dos que
     já estavam escolhidos - é a prova mais comum, e abrir o explorador para
     achar um recorte que acabou de ser feito é volta à toa. O ouvinte fica no
     documento enquanto o diálogo vive: ele é modal, e o foco pode estar no
     botão e não no comentário. Texto colado no comentário segue sendo texto. */
  useEffect(() => {
    const aoColar = (e: ClipboardEvent) => {
      const colados = arquivosColados(e.clipboardData);
      if (!colados.length) return;
      e.preventDefault();
      setEscolhidos(atual => {
        // FileList não se monta à mão; o DataTransfer é o que devolve uma.
        const juntos = new DataTransfer();
        for (const f of [...Array.from(atual ?? []), ...colados]) juntos.items.add(f);
        return juntos.files;
      });
    };
    document.addEventListener('paste', aoColar);
    return () => document.removeEventListener('paste', aoColar);
  }, []);

  return (
    <Dialogo
      titulo={alvo === ENTREGA_ENTREGUE ? 'Marcar como entregue' : 'Marcar como validada'}
      descricao={alvo === ENTREGA_ENTREGUE
        ? <>"<strong>{entrega.titulo}</strong>" só é dada como entregue com a prova do que foi enviado ao cliente.</>
        : <>"<strong>{entrega.titulo}</strong>" só é dada como validada com o aceite do cliente anexado.</>}
      rotuloOk={alvo === ENTREGA_ENTREGUE ? 'Anexar e entregar' : 'Anexar e validar'}
      ocupado={!escolhidos?.length || salvando} ocupadoRotulo={salvando ? 'Salvando…' : undefined}
      corOk={COR_ENTREGA[alvo]}
      largura={400}
      onFechar={onFechar}
      onConfirmar={() => escolhidos && void onConcluir(escolhidos, comentario.trim())}
    >

        <input ref={input} type="file" multiple hidden
          onChange={e => setEscolhidos(e.target.files)} />

        <button type="button" className="secao-add"
          style={{ width: '100%', height: 38, gap: 7, borderRadius: 'var(--radius-md)',
            fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600 }}
          onClick={() => input.current?.click()}>
          <IconPlus size={14} />
          {nomes.length ? 'Trocar arquivo' : 'Escolher evidência'}
        </button>
        <p style={{ fontSize: 11, color: 'var(--gray2)', margin: '6px 0 0', textAlign: 'center' }}>
          ou cole um print com Ctrl+V
        </p>

        {nomes.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
            {nomes.map((f, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}>
                <span style={{ color: 'var(--gray2)' }}><IconClip size={12} /></span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                <span style={{ color: 'var(--gray2)', fontSize: 11 }}>{fmtTamanho(f.size)}</span>
              </div>
            ))}
          </div>
        )}

        <textarea className="form-input" rows={3} value={comentario}
          onChange={e => setComentario(e.target.value)}
          placeholder={alvo === ENTREGA_ENTREGUE
            ? 'Comentário: o que foi enviado, e por onde'
            : 'Comentário: quem validou, e quando'}
          style={{ marginTop: 10, fontSize: 13 }} />

    </Dialogo>
  );
}

// ── Status como pílula ───────────────────────────────────────────────────────

// ── Equipe do projeto ────────────────────────────────────────────────────────

function SecaoEquipe({ titulo, pessoas, valor, somenteLeitura, onChange }: {
  /** O título entra aqui, e não na seção acima, porque o botão de acrescentar
   *  mora ao lado dele e depende do estado deste componente. */
  titulo: string;
  pessoas: Pessoa[];
  valor: { usuario_id: string; papel: string }[];
  somenteLeitura: boolean;
  onChange: (v: { usuario_id: string; papel: string }[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const botaoRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  // Quem já está no time sai da lista: a chave da tabela é (projeto, usuário),
  // então a mesma pessoa não entra duas vezes.
  const disponiveis = pessoas.filter(p => !valor.some(m => m.usuario_id === p.id));

  function abrir() {
    // Linha de pessoa é mais alta que a de texto: conta 44px por item. E mais
    // larga, por causa do email, daí a largura mínima maior.
    setPos(ancorar(botaoRef.current!, Math.ceil(disponiveis.length * 44 / 36), 240));
    setAberto(a => !a);
  }
  useDropdownDismiss(aberto, [botaoRef, dropRef], () => setAberto(false));

  // Entra como Dev e o papel se ajusta na própria linha. Perguntar o papel
  // antes de saber quem é a pessoa invertia a ordem natural.
  function adicionar(id: string) {
    onChange([...valor, { usuario_id: id, papel: 'Dev' }]);
    setAberto(false);
  }

  return (
    <div>
      <div className="admin-section-head">
        <p className="admin-section-title">{titulo}</p>
        {!somenteLeitura && (
          <button ref={botaoRef} type="button" className="secao-add" onClick={abrir}
            disabled={disponiveis.length === 0}
            title={disponiveis.length ? 'Adicionar pessoa à equipe' : 'Todos já estão no time'}
            aria-label={disponiveis.length ? 'Adicionar pessoa à equipe' : 'Todos já estão no time'}>
            <IconPlus size={14} />
          </button>
        )}
      </div>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, zIndex: 10000 }}>
          {disponiveis.map(p => (
            <div key={p.id} className="status-select-option" onClick={() => adicionar(p.id)}>
              <Avatar nome={p.nome} foto={p.foto_url} size={20} />
              <span style={{ minWidth: 0, overflow: 'hidden' }}>
                <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.nome}
                </span>
                <span style={{ display: 'block', fontSize: 10.5, color: 'var(--gray2)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.email}
                </span>
              </span>
            </div>
          ))}
        </div>,
        document.body,
      )}

      {valor.length === 0 ? (
        <p style={{ fontSize: 12, color: 'var(--gray2)', margin: 0 }}>Ninguém na equipe ainda.</p>
      ) : (
        <div className="equipe-niveis">
          {/* O aviso não é decoração: em lista escalonada a leitura automática é
              "quem manda em quem", e aqui a ordem é outra. */}
          <p className="equipe-legenda">Do mais próximo ao mais distante do cliente</p>
          {porNivelDeContato(valor, m => m.papel).map(nivel => (
            <div key={nivel.rotulo} className="equipe-nivel">
              <p className="equipe-nivel-rotulo">
                {nivel.rotulo}
                <span>{nivel.membros.length}</span>
              </p>
              <div className="admin-file-list">
          {nivel.membros.map(m => {
            const p = pessoas.find(x => x.id === m.usuario_id);
            const nome = p?.nome ?? 'Usuário removido';
            return (
              <div key={m.usuario_id} className="admin-file-item">
                {/* O avatar ocupa o lugar do quadradinho de tipo do anexo, no
                    mesmo tamanho, para as duas listas alinharem. */}
                <Avatar nome={nome} foto={p?.foto_url} size={32} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--black)', margin: 0,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={nome}>
                    {nome}
                  </p>
                  <p style={{ fontSize: 11, color: 'var(--gray2)', margin: '1px 0 0',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p?.email ?? 'Sem acesso ao portal'}
                  </p>
                </div>
                {somenteLeitura ? (
                  <span className="anexo-cat-trigger" style={{ cursor: 'default' }}>{m.papel}</span>
                ) : (
                  <>
                    <SeletorCompacto
                      valor={m.papel}
                      opcoes={PAPEIS_EQUIPE}
                      descricoes={DESCRICAO_PAPEL}
                      titulo="Papel na equipe"
                      onChange={v => onChange(valor.map(x => x.usuario_id === m.usuario_id ? { ...x, papel: v } : x))}
                    />
                    <button type="button" className="file-delete-btn" title="Remover da equipe"
                      aria-label={`Remover ${nome} da equipe`}
                      onClick={() => onChange(valor.filter(x => x.usuario_id !== m.usuario_id))}>
                      <IconX size={13} />
                    </button>
                  </>
                )}
              </div>
            );
          })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


// ── Aba Planning ────────────────────────────────────────────────────────────
//
//  A reunião de planejamento da semana, e não um relatório: a tela existe para
//  ser percorrida em voz alta com o time, um projeto de cada vez.
//
//  A navegação é a de uma agenda de divisórias - as abas empilhadas na borda
//  esquerda, uma por projeto, e a folha do escolhido encostada nelas. Era uma
//  revista de rolagem contínua, com todos os projetos um abaixo do outro; numa
//  reunião isso obrigava a procurar onde se estava a cada troca de assunto, e
//  não dizia quantos ainda faltavam.
//
//  Cada folha tem três coisas, nesta ordem, que é a da conversa:
//
//   1. A SEMANA - o backlog do projeto ao lado dos cinco dias úteis. Os devs
//      puxam do backlog o que entra em cada dia, e o gesto grava o prazo.
//   2. O COMBINADO - destaques e reuniões da semana, escritos ali na hora e
//      gravados por projeto e por semana, para a planning seguinte poder abrir
//      a anterior.
//   3. OS PONTOS DE ATENÇÃO - o que está fora do lugar, que é o assunto que
//      sobra depois de a semana estar montada.

/** Semana é o passo do acompanhamento: define o que é leitura velha, o recorte
 *  da atividade recente e a janela do que está planejado. */
const DIAS_DA_SEMANA = 7;

/** A segunda-feira da semana de uma data, ou a desta semana. A semana da casa
 *  começa na segunda, e é ela que o quadro mostra - não uma janela móvel de
 *  sete dias, que na quarta arrastaria metade da semana passada junto. */
function segundaDaSemana(base?: Date): Date {
  const d = base ? new Date(base) : new Date();
  d.setHours(0, 0, 0, 0);
  // `getDay` põe domingo em 0; aqui o domingo fecha a semana que começou na
  // segunda anterior, e não abre uma nova.
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Entre a segunda desta semana e hoje, no fuso de quem lê. */
/** O dia de um carimbo, no fuso de quem lê.
 *
 *  O servidor grava `concluida_em` em UTC: às 22h de Brasília ele já está no
 *  dia seguinte, e recortar os dez primeiros caracteres punha o card na coluna
 *  de amanhã. Campo de data pura - prazo, data de reunião - já é local e passa
 *  direto: convertê-lo jogaria o dia para trás. */
const diaLocal = (iso: string | undefined | null): string => {
  if (!iso) return '';
  if (!iso.includes('T')) return iso.slice(0, 10);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : iso10(d);
};

/** O domingo que fecha a semana dos cinco dias úteis recebidos. */
function domingoDepoisDe(dias: string[]): string {
  const d = new Date(`${dias[dias.length - 1]}T12:00:00`);
  d.setDate(d.getDate() + 2);
  return iso10(d);
}

/** Dentro da semana cujos dias úteis são estes - o fim de semana incluído, que
 *  é quando parte do trabalho acaba sendo concluída. */
const dentroDaSemana = (iso: string | undefined | null, dias: string[]) => {
  if (!iso || dias.length === 0) return false;
  const dia = diaLocal(iso);
  return dia >= dias[0] && dia <= domingoDepoisDe(dias);
};

/** A data local em texto. Montada a partir dos componentes, e não por
 *  `toISOString`, que converte para UTC: a leste de Greenwich a meia-noite
 *  local cai no dia anterior em UTC, e o dia inteiro sairia deslocado. */
const iso10 = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const hojeIso = () => iso10(new Date());

/** Segunda a sexta da semana pedida, em ISO. É a régua do quadro: as colunas,
 *  o que conta como "da semana" e o que sobra para o rodapé do fim de semana. */
function diasUteisDaSemana(segunda: Date): string[] {
  const s = segundaDaSemana(segunda);
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(s);
    d.setDate(d.getDate() + i);
    return iso10(d);
  });
}

/** Pessoa com foto. Nome sozinho obriga a lembrar quem é; a foto resolve isso
 *  antes da leitura. Quando o registro só guardou o nome - leituras antigas,
 *  antes de o id ser gravado - as iniciais entram no lugar. */
function PessoaFoto({ nome, id, equipe, tamanho = 20 }: {
  nome: string | null | undefined;
  id?: string | null;
  /** Onde procurar a foto: a equipe do projeto já vem com ela. */
  equipe: Membro[];
  tamanho?: number;
}) {
  if (!nome) return null;
  const achado = equipe.find(m => (id && m.id === id) || m.nome === nome);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <Avatar nome={nome} foto={achado?.foto_url} size={tamanho} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {nome}
      </span>
    </span>
  );
}

/**
 * A folha de um projeto na Planning: o que a sala olha enquanto fala dele.
 *
 * A ordem é a da reunião, e não a do banco: primeiro o quadro da semana, que é
 * o que se monta ali na hora, e depois as entregas do projeto.
 */
function FolhaDaPlanning({ projeto: p, semana, dias, pessoas,
  podeEditarTarefa, podeExcluirTarefa, etapas, etapaDeEntrada, etapaDeConclusao, onAbrir,
  onAbrirTarefa, onSalvarTarefa, onExcluirTarefa, onCriarTarefa, entregas,
  onExportar }: {
  projeto: Projeto;
  /** A seção de entregas do projeto, montada pela página, que é quem tem os
   *  gestos de gravar entrega, evidência e anexo. */
  entregas: React.ReactNode;
  /** A segunda-feira da semana em foco. */
  semana: Date;
  dias: string[];
  pessoas: Pessoa[];
  /** Puxar tarefa para a semana é `tarefas:editar`. */
  podeEditarTarefa: boolean;
  podeExcluirTarefa: boolean;
  etapas: EtapaTarefa[];
  onExcluirTarefa: (t: Tarefa) => void;
  etapaDeEntrada: string;
  etapaDeConclusao: string;
  onAbrir: (p: Projeto) => void;
  onAbrirTarefa: (t: Tarefa, p: Projeto) => void;
  onSalvarTarefa: (t: Tarefa, mudancas: Record<string, unknown>) => void;
  onCriarTarefa: (status: string) => void;
  /** Baixa a ficha do projeto e as tarefas escolhidas em markdown. */
  onExportar?: (tarefas: Tarefa[], etapas: string[]) => Promise<void> | void;
}) {
  const gestor = p.equipe.find(m => m.papel === 'Gestor');
  const ehGeral = p.id === PROJETO_GERAL;

  return (
    <div className="pl-folha troca" key={`${p.id}|${iso10(semana)}`}>
      <header className="pl-cabeca">
        {/* A Geral não é projeto: sem ficha para abrir, sem cliente e sem time. O
            que ela diz no alto é para que serve. */}
        {ehGeral ? (
          <div className="pl-quem">
            <h2>{p.nome}</h2>
            <p className="pl-meta">Demandas da casa que não são de um projeto</p>
          </div>
        ) : (
        <div className="pl-quem">
          <h2>
            <button type="button" onClick={() => onAbrir(p)} title="Abrir a ficha do projeto">
              {p.nome}
            </button>
          </h2>
          <p className="pl-meta">
            {p.cliente_nome ?? 'Sem cliente'}
            <span className="nt-sep">·</span>
            {gestor
              ? <PessoaFoto nome={gestor.nome} id={gestor.id} equipe={p.equipe} tamanho={17} />
              : <span className="nt-vazio">Sem gestor</span>}
            {/* O resto do time em pilha, ao lado do gestor: na planning eles
                sao a conferencia de quem esta na sala, e a pilha diz isso sem
                ocupar uma linha propria no pe da folha. */}
            {p.equipe.some(m => m.id !== gestor?.id) && (
              <>
                <span className="nt-sep">·</span>
                <DonosDaTarefa ids={p.equipe.filter(m => m.id !== gestor?.id).map(m => m.id)}
                  pessoas={p.equipe} size={20} />
              </>
            )}
          </p>
        </div>
        )}

        {/* Só o progresso. As contagens de tarefas saíram: quem está na
            reunião tem o quadro da semana logo abaixo, com as mesmas tarefas
            à vista, e quatro números repetindo o que se vê ali eram peso sem
            resposta nova. O progresso fica, porque ele é das entregas e não
            está desenhado em lugar nenhum da folha.
            A Geral não tem entrega, e aí não sobra número nenhum. */}
        {!ehGeral && (
          <div className="pl-numeros">
            <span className="pl-numero pl-numero-progresso" title="Entregas validadas">
              <strong><ContaAnimada valor={`${progressoDe(p)}%`} /></strong>
              <span className="nt-progresso-barra"><span style={{ width: `${progressoDe(p)}%` }} /></span>
            </span>
          </div>
        )}
      </header>

      {/* O quadro do projeto, nas etapas do quadro de tarefas - o mesmo da ficha,
          com a mesma busca e os mesmos filtros. Eram as colunas dos cinco dias,
          e o que a sala pergunta olhando para a semana e em que pe esta cada
          tarefa, que e o que a etapa responde. Arrastar aqui muda a etapa. */}
      <section className="pl-secao pl-secao-quadro">
        <TarefasDoProjeto
          recolhivel
          projeto={p}
          etapas={etapas}
          pessoas={pessoas}
          podeEditar={podeEditarTarefa}
          onAbrir={x => onAbrirTarefa(x, p)}
          onCriar={status => onCriarTarefa(status)}
          onExcluir={onExcluirTarefa}
          onExportar={onExportar}
          onMover={(t, status) => onSalvarTarefa(t, { status })} />
      </section>

      {/* As entregas do projeto, a mesma seção da ficha, com tudo o que ela
          faz: a planning decide a semana olhando para o que o projeto tem de
          entregar, e sair para a ficha a cada pergunta partiria a reunião. */}
      {entregas}

    </div>
  );
}

// ── A folha do Funil ────────────────────────────────────────────────────────

/** Uma oportunidade, no recorte que a folha do Funil desenha. Vem da mesma
 *  leitura do quadro do Funil (`board`). */
export interface OportunidadeDoFunil {
  id: string;
  empresa: string | null;
  contato_nome: string | null;
  interesse: string | null;
  valor_estimado: number | null;
  parcelas: number | null;
  responsavel_nome: string | null;
  responsavel_foto: string | null;
  proxima_acao: string | null;
  proxima_acao_em: string | null;
  created_at: string;
  current_status_id: number | null;
  status_since: string | null;
}

/** Uma etapa do funil. `is_conversion` é a de ganho e `is_excluded` a de perda. */
export interface EtapaDoFunil {
  id: number;
  nome: string;
  cor: string;
  ordem: number;
  descricao?: string | null;
  is_conversion?: number | null;
  is_excluded?: number | null;
}

/** As duas reuniões da Planning: a dos projetos e a do comercial. */
type SecaoDaPlanning = 'projetos' | 'comercial';

/** O que a página leu do funil. `carregando` enquanto a leitura vai; `erro`
 *  quando ela não veio. */
export interface FunilDaPlanning {
  carregando: boolean;
  erro?: string;
  etapas: EtapaDoFunil[];
  oportunidades: OportunidadeDoFunil[];
}

const valorEmReais = (v: number | null | undefined) => (v == null ? '-'
  : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));

/** As contas da semana sobre o funil, que servem à folha e ao número da aba. */
function contasDoFunil(funil: FunilDaPlanning, dias: string[]) {
  const inicio = dias[0];
  const fim = domingoDepoisDe(dias);
  const hoje = hojeIso();
  const fechada = new Set(funil.etapas
    .filter(e => Number(e.is_conversion) === 1 || Number(e.is_excluded) === 1).map(e => Number(e.id)));
  const ganho = new Set(funil.etapas.filter(e => Number(e.is_conversion) === 1).map(e => Number(e.id)));
  // A data da próxima ação é só dia, sem hora: compara como texto. O resto é
  // carimbo com hora, e vira o dia local antes de comparar.
  const naSemana = (dia: string | null | undefined) => !!dia && dia >= inicio && dia <= fim;
  const abertas = funil.oportunidades.filter(o => !fechada.has(Number(o.current_status_id)));
  return {
    fechada,
    abertas,
    novas: funil.oportunidades.filter(o => naSemana(diaLocal(o.created_at))).length,
    acoesNaSemana: abertas.filter(o => naSemana(o.proxima_acao_em)).length,
    atrasadas: abertas.filter(o => !!o.proxima_acao_em && o.proxima_acao_em < hoje).length,
    ganhas: funil.oportunidades
      .filter(o => ganho.has(Number(o.current_status_id)) && naSemana(diaLocal(o.status_since))).length,
    valorAberto: abertas.reduce((soma, o) => soma + (Number(o.valor_estimado) || 0), 0),
    /** Chegou à etapa de ganho ou de perda nesta semana: é o resultado que a
     *  sala confere, e o que ficou para trás já foi conferido antes. */
    fechouNaSemana: (o: OportunidadeDoFunil) => naSemana(diaLocal(o.status_since)),
  };
}

/**
 * A folha do Funil na Planning: a reunião comercial da semana.
 *
 * O quadro é o do Funil, só para ler: as etapas abertas com todas as
 * oportunidades, e as de ganho e perda só com o que chegou lá nesta semana.
 * Mexer num card é trabalho do Funil, e o clique leva até lá com ele aberto -
 * duas telas movendo o mesmo card seriam dois lugares para desencontrar.
 */
function FolhaDoFunil({ semana, dias, funil, onAbrirOportunidade }: {
  semana: Date;
  dias: string[];
  funil: FunilDaPlanning;
  onAbrirOportunidade?: (id: string) => void;
}) {
  const contas = contasDoFunil(funil, dias);
  const hoje = hojeIso();
  const etapas = [...funil.etapas].sort((a, b) => a.ordem - b.ordem);
  const secaoFunil = useSecaoRecolhivel('planning-funil');

  return (
    <div className="pl-folha troca" key={`funil|${iso10(semana)}`}>
      <header className="pl-cabeca">
        <div className="pl-quem">
          <h2>Funil</h2>
          <p className="pl-meta">
            As oportunidades comerciais, {valorEmReais(contas.valorAberto)} em aberto
          </p>
        </div>
        <div className="pl-numeros">
          <span className="pl-numero"><strong><ContaAnimada valor={contas.abertas.length} /></strong><small>em aberto</small></span>
          <span className="pl-numero"><strong><ContaAnimada valor={contas.novas} /></strong><small>novas</small></span>
          <span className="pl-numero"><strong><ContaAnimada valor={contas.acoesNaSemana} /></strong><small>ações na semana</small></span>
          <span className={`pl-numero${contas.atrasadas ? ' alerta' : ''}`}>
            <strong><ContaAnimada valor={contas.atrasadas} /></strong><small>ações atrasadas</small>
          </span>
          <span className="pl-numero"><strong><ContaAnimada valor={contas.ganhas} /></strong><small>ganhas</small></span>
        </div>
      </header>

      <section className="pl-secao">
        <p className="pl-secao-titulo">
          <TituloRecolhivel aberta={secaoFunil.aberta} onAlternar={secaoFunil.alternar}>
          O funil
          <span className="kanban-conta-bolha"><ContaAnimada valor={contas.abertas.length} /></span>
          </TituloRecolhivel>
        </p>
        <CorpoRecolhivel aberta={secaoFunil.aberta}>
        {funil.carregando && funil.oportunidades.length === 0 ? (
          <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
        ) : funil.erro ? (
          <p className="nt-vazio">{funil.erro}</p>
        ) : (
          <div className="kanban-board painel-kanban pl-funil">
            {etapas.map(etapa => {
              const fechada = contas.fechada.has(Number(etapa.id));
              const cards = funil.oportunidades
                .filter(o => Number(o.current_status_id) === Number(etapa.id)
                  && (!fechada || contas.fechouNaSemana(o)))
                // A ação mais próxima na frente, e sem ação no fim: é a ordem em
                // que a sala passa pelos cards.
                .sort((a, b) => (a.proxima_acao_em || '9999-12-31').localeCompare(b.proxima_acao_em || '9999-12-31'));
              return (
                <div key={etapa.id} className="kanban-column" style={{ ['--col-color' as string]: etapa.cor }}>
                  <div className="kanban-column-header">
                    <div className="kanban-column-title" title={etapa.descricao ?? undefined}>
                      <span className="kanban-dot" style={{ background: etapa.cor }} />
                      {etapa.nome}
                    </div>
                    <span className="kanban-conta-bolha"><ContaAnimada valor={cards.length} /></span>
                  </div>
                  {fechada && <p className="pl-funil-nota">Só as desta semana</p>}
                  <div className="kanban-column-body">
                    {cards.map(o => {
                      const atrasada = !!o.proxima_acao_em && o.proxima_acao_em < hoje && !fechada;
                      return (
                        <button key={o.id} type="button" className="kanban-card pl-funil-card"
                          style={{ ['--col-color' as string]: etapa.cor }}
                          title={onAbrirOportunidade ? 'Abrir no Funil' : undefined}
                          disabled={!onAbrirOportunidade}
                          onClick={() => onAbrirOportunidade?.(o.id)}>
                          <p className="kanban-card-title">{o.empresa ?? '-'}</p>
                          {(o.contato_nome || o.interesse) && (
                            <p className="kanban-card-sub">
                              {[o.contato_nome, o.interesse].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <div className="kanban-card-meta">
                            <span className="kanban-card-value">
                              {valorEmReais(o.valor_estimado)}
                              {o.parcelas != null && o.parcelas > 0 && (
                                <span className="kanban-card-parcelas">
                                  {o.parcelas === 1 ? 'à vista' : `${o.parcelas}x`}
                                </span>
                              )}
                            </span>
                            {o.responsavel_nome && (
                              <span className="kanban-card-meta-fim" title={o.responsavel_nome}>
                                <Avatar nome={o.responsavel_nome} foto={o.responsavel_foto} size={20} />
                              </span>
                            )}
                          </div>
                          {o.proxima_acao && (
                            <p className={`oportunidade-proxima${atrasada ? ' atrasada' : ''}`}>
                              <IconCalendario size={11} />
                              <span>{o.proxima_acao}</span>
                              {o.proxima_acao_em && <em>{fmtData(o.proxima_acao_em).slice(0, 5)}</em>}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </CorpoRecolhivel>
      </section>
    </div>
  );
}

/** O que a seção de acessos precisa saber fazer. Um objeto só, e não três
 *  props soltas: as funções andam juntas e nenhuma faz sentido sozinha. */
interface AcessosDoProjeto {
  salvar: (dados: {
    id?: number; rotulo: string; usuario: string; url: string;
    /** Ausente quando a edição não mexeu na senha: mandar vazio apagaria a que
     *  está gravada, e quem edita o rótulo não tem a senha em mãos. */
    senha?: string;
  }, lista: AcessoDoProjeto[]) => Promise<number | null>;
  /** A lista de agora vai junto: é dela que sai a pintura, e é para ela que a
   *  tela volta se o servidor recusar. */
  excluir: (a: AcessoDoProjeto, lista: AcessoDoProjeto[]) => void;
  /** A senha decifrada, uma de cada vez. Nulo quando o servidor recusou. */
  senha: (a: AcessoDoProjeto) => Promise<string | null>;
}

const ACESSO_EM_BRANCO = { rotulo: '', usuario: '', url: '', senha: '' };

/**
 * Os acessos do projeto: o login do portal entregue, do painel do cliente, do
 * ambiente de homologação.
 *
 * Não é o Cofre da casa, e não quer ser: lá moram as senhas da empresa, atrás
 * de um código por e-mail, porque uma sessão esquecida aberta não pode ser a
 * única coisa entre quem senta na máquina e as senhas todas. Aqui é o acesso
 * daquele projeto, ao lado do resto da ficha, para quem já enxerga o projeto -
 * pedir um código de e-mail para ler o login de homologação que o time usa dez
 * vezes por dia seria trocar o trabalho pela cerimônia.
 *
 * Duas regras continuam valendo, e são as que importam:
 *
 *  1. A senha nunca está na tela por padrão. Ela desce do servidor quando
 *     alguém pede para ver ou para copiar, vive na linha que a pediu e some em
 *     meio minuto - ou junto com a gaveta, o que vier primeiro.
 *  2. Nada disto chega ao cliente. É acesso da equipe.
 */
/** Quem chama a API da casa: caminho, método e corpo. */
type ApiDaPagina = (path: string, method?: string, body?: unknown) => Promise<any>;

/** Os responsáveis de uma tarefa: a lista, ou o dono principal quando a lista
 *  ainda não veio. */
const donosDe = (t: { responsaveis?: string[] | null; responsavel_id?: string | null }) =>
  t.responsaveis ?? (t.responsavel_id ? [t.responsavel_id] : []);

/** O grupo escolhido vale "nenhum" quando o projeto não avisa ninguém. */
const SEM_GRUPO = 'nenhum';

/**
 * O grupo do WhatsApp do cliente: quando um chamado deste projeto é concluído,
 * o número da casa avisa ali. A escolha grava sozinha, no gesto, e volta atrás
 * se o servidor recusar. Sem a Evolution conectada, a seção só diz onde ligar.
 */
function SecaoAvisoWhatsapp({ projetoId, somenteLeitura, api }: {
  projetoId: string;
  somenteLeitura: boolean;
  api: ApiDaPagina;
}) {
  const { toast } = useToast();
  const [estado, setEstado] = useState<{ evolution: boolean; grupoId: string | null; grupoNome: string | null } | null>(null);
  const [grupos, setGrupos] = useState<{ id: string; nome: string; membros: number | null }[] | null>(null);
  const [erroGrupos, setErroGrupos] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    api(`?action=projeto_whatsapp&projeto_id=${encodeURIComponent(projetoId)}`).then(d => {
      if (!vivo || !d || d.error) return;
      setEstado({ evolution: !!d.evolution, grupoId: d.grupo_id ?? null, grupoNome: d.grupo_nome ?? null });
      // A lista de grupos só vem para quem pode trocar: ela custa uma ida ao
      // WhatsApp, e quem só lê não escolhe nada.
      if (d.evolution && !somenteLeitura) {
        api('?action=evolution_grupos').then(g => {
          if (!vivo) return;
          if (!g || g.error) { setErroGrupos(g?.error ?? 'A lista de grupos não veio.'); return; }
          setGrupos(g.grupos ?? []);
        }).catch(() => { if (vivo) setErroGrupos('A lista de grupos não veio.'); });
      }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [projetoId, somenteLeitura, api]);

  async function escolher(valor: string) {
    if (!estado) return;
    const antes = estado;
    const grupo = grupos?.find(g => g.id === valor) ?? null;
    setEstado({ ...estado, grupoId: grupo?.id ?? null, grupoNome: grupo?.nome ?? null });
    const r = await api('', 'POST', {
      action: 'salvar_projeto_whatsapp', projeto_id: projetoId,
      grupo_id: grupo?.id ?? null, grupo_nome: grupo?.nome ?? null,
    }).catch(() => null);
    if (!r?.ok) {
      setEstado(antes);
      toast('error', 'O grupo não foi gravado', r?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
  }

  // O grupo gravado entra na lista mesmo que o número tenha saído dele: a
  // escolha continua visível, e dá para trocar.
  const opcoes = [
    { valor: SEM_GRUPO, label: 'Não avisar' },
    ...(grupos ?? []).map(g => ({ valor: g.id, label: g.nome, descricao: g.membros ? `${g.membros} participantes` : undefined })),
    ...(estado?.grupoId && grupos && !grupos.some(g => g.id === estado.grupoId)
      ? [{ valor: estado.grupoId, label: estado.grupoNome ?? 'Grupo gravado', descricao: 'O número da casa não está mais nele' }]
      : []),
  ];

  return (
    <section>
      <p className="admin-section-title">Aviso no WhatsApp</p>
      {!estado ? (
        <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
      ) : !estado.evolution ? (
        <p className="form-hint troca">
          Para avisar o grupo do cliente quando um chamado é concluído, conecte o WhatsApp da casa em
          Configurações &gt; Integrações &gt; Evolution API.
        </p>
      ) : somenteLeitura ? (
        <p className="aviso-whatsapp-leitura troca">
          {estado.grupoNome ? <>Avisa o grupo <strong>{estado.grupoNome}</strong> quando um chamado é concluído.</>
            : 'Este projeto não avisa nenhum grupo.'}
        </p>
      ) : (
        <div className="form-group troca">
          <label className="form-label">Grupo do cliente</label>
          {grupos ? (
            <SelectSistema valor={estado.grupoId ?? SEM_GRUPO} opcoes={opcoes}
              onChange={v => void escolher(v === SEM_GRUPO ? '' : v)} />
          ) : erroGrupos ? (
            <p className="form-error">{erroGrupos}</p>
          ) : (
            <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
          )}
          <p className="form-hint">
            Quando um chamado deste projeto é concluído, o número da casa avisa este grupo, com o
            número, o título e o link do painel. O número precisa estar no grupo.
          </p>
        </div>
      )}
    </section>
  );
}

/** A visão executiva no link do cliente (`projetos.visao_executiva`): ligada
 *  ou não, e como separa as entregas em abas. Nasce desligada. */
const ROTULOS_DA_VISAO = ['Empresa', 'Área', 'Frente', 'Módulo'] as const;
type RotuloDaVisao = typeof ROTULOS_DA_VISAO[number];
interface VisaoExecutivaDoProjeto { ativa: boolean; agrupar: 'marcador' | 'submarcador' | null; rotulo: RotuloDaVisao }
const VISAO_DESLIGADA: VisaoExecutivaDoProjeto = { ativa: false, agrupar: null, rotulo: 'Empresa' };

interface AcessoDoCliente {
  id: number; email: string; nome: string | null; criado_em: string;
  criado_por_nome: string | null; ultimo_acesso_em: string | null;
  /** Ainda indo para o servidor: a linha já aparece, sem o botão de tirar. */
  gravando?: boolean;
}

/**
 * O que o cliente acessa do projeto: um link só, e nele as visões que a ficha
 * liga, cada uma com a configuração logo embaixo dela.
 *
 * - Chamados: sempre no link. O painel nasce deles e abre sem login.
 * - Board: opcional. Ligado, o cliente trabalha no quadro como alguém do
 *   time, com e-mail e código; só entra quem está na lista daqui.
 * - Visão executiva: opcional. Ligada, a leitura de diretoria das entregas,
 *   numa tabela só ou separada em abas (por empresa, área, frente, módulo).
 *   Pede a mesma entrada do board, com a mesma lista de e-mails.
 *
 * Desligar uma visão guarda a configuração dela, para religar sem refazer.
 *
 * Grava no gesto: a escolha e as linhas mudam na hora, e voltam atrás se o
 * servidor recusar.
 */
function SecaoAcessoDoCliente({ projetoId, somenteLeitura, api }: {
  projetoId: string;
  somenteLeitura: boolean;
  api: ApiDaPagina;
}) {
  const { toast } = useToast();
  const [acessos, setAcessos] = useState<AcessoDoCliente[] | null>(null);
  const [quadro, setQuadro] = useState(false);
  const [visao, setVisao] = useState<VisaoExecutivaDoProjeto>(VISAO_DESLIGADA);
  const [link, setLink] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    api(`?action=cliente_acessos&projeto_id=${encodeURIComponent(projetoId)}`).then(d => {
      if (!vivo || !d || d.error) return;
      setAcessos(d.acessos ?? []);
      setQuadro(d.quadro === true);
      setVisao(d.visao ?? VISAO_DESLIGADA);
      setLink(d.link ?? null);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [projetoId, api]);

  // Ligar uma visão no projeto que ainda não tinha painel cria o painel, e o
  // endereço só existe depois: ele vem numa leitura de fundo.
  function buscarLinkSeFaltar() {
    if (link) return;
    void api(`?action=cliente_acessos&projeto_id=${encodeURIComponent(projetoId)}`)
      .then(d => { if (d?.link) setLink(d.link); }).catch(() => {});
  }

  async function ligarQuadro(ligar: boolean) {
    if (ligar === quadro) return;
    setQuadro(ligar);
    const r = await api('', 'POST', { action: 'definir_quadro_cliente', projeto_id: projetoId, quadro: ligar }).catch(() => null);
    if (!r?.ok) {
      setQuadro(!ligar);
      toast('error', ligar ? 'O board não foi ligado' : 'O board não foi desligado', r?.error ?? 'O servidor não respondeu. Tente de novo.');
      return;
    }
    if (ligar) buscarLinkSeFaltar();
  }

  // A visão executiva: ligar, desligar e separar pintam na hora e voltam atrás
  // se o servidor recusar.
  async function definirVisao(nova: VisaoExecutivaDoProjeto) {
    const antes = visao;
    if (JSON.stringify(antes) === JSON.stringify(nova)) return;
    setVisao(nova);
    const r = await api('', 'POST', { action: 'definir_visao_executiva', projeto_id: projetoId, ...nova }).catch(() => null);
    if (!r?.ok) {
      setVisao(antes);
      toast('error', 'A visão executiva não foi alterada', r?.error ?? 'O servidor não respondeu. Tente de novo.');
      return;
    }
    if (nova.ativa) buscarLinkSeFaltar();
  }

  const emailLimpo = email.trim().toLowerCase();
  const emailOk = /^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(emailLimpo);
  const repetido = !!acessos?.some(a => a.email === emailLimpo);

  async function incluir() {
    if (!emailOk || repetido || !acessos) return;
    const temporario = -Date.now();
    const linha: AcessoDoCliente = {
      id: temporario, email: emailLimpo, nome: nome.trim() || null, criado_em: new Date().toISOString(),
      criado_por_nome: null, ultimo_acesso_em: null, gravando: true,
    };
    setAcessos(l => [...(l ?? []), linha].sort((a, b) => a.email.localeCompare(b.email)));
    setEmail('');
    setNome('');
    const r = await api('', 'POST', {
      action: 'incluir_cliente_acesso', projeto_id: projetoId, email: linha.email, nome: linha.nome,
    }).catch(() => null);
    if (!r?.id) {
      setAcessos(l => (l ?? []).filter(a => a.id !== temporario));
      setEmail(linha.email);
      setNome(linha.nome ?? '');
      toast('error', 'O acesso não foi gravado', r?.error ?? 'O servidor não respondeu. Tente de novo.');
      return;
    }
    setAcessos(l => (l ?? []).map(a => (a.id === temporario ? { ...a, id: Number(r.id), gravando: false } : a)));
    if (r.link) setLink(String(r.link));
  }

  async function remover(a: AcessoDoCliente) {
    const antes = acessos;
    setAcessos(l => (l ?? []).filter(x => x.id !== a.id));
    const r = await api('', 'POST', { action: 'remover_cliente_acesso', projeto_id: projetoId, id: a.id }).catch(() => null);
    if (!r?.ok) {
      setAcessos(antes);
      toast('error', 'O acesso não foi tirado', r?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
  }

  function copiar() {
    if (!link) return;
    void navigator.clipboard?.writeText(link).then(() => {
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    }).catch(() => {});
  }

  const ativo = (acessos?.length ?? 0) > 0;

  return (
    <section>
      <p className="admin-section-title">Acompanhamento do cliente</p>
      {!acessos ? (
        <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
      ) : (
        <div className="troca">
          {link ? (
            <div className="acesso-cliente-link" style={{ marginTop: 0 }}>
              <span className="acesso-cliente-link-rotulo">Endereço para mandar ao cliente</span>
              <span className="acesso-cliente-link-valor">
                <a href={link} target="_blank" rel="noopener noreferrer">{link.replace(/^https?:\/\//, '')}</a>
                <button type="button" className="rodape-icone" onClick={copiar}
                  aria-label="Copiar o endereço" title={copiado ? 'Copiado' : 'Copiar'}>
                  <span className="troca" key={copiado ? 'ok' : 'copiar'}>
                    {copiado ? <IconCheck size={13} /> : <IconClipboard size={13} />}
                  </span>
                </button>
              </span>
            </div>
          ) : (
            <p className="form-hint" style={{ marginTop: 0 }}>
              O endereço do painel aparece aqui quando os chamados ou uma das visões abaixo forem ligados.
            </p>
          )}

          <p className="acesso-cliente-subtitulo">O que o cliente vê neste link</p>
          <div className="acesso-visoes">

            {/* Chamados: a base do link, sem chave. */}
            <div className="acesso-visao ligada">
              <div className="acesso-visao-cabeca">
                <span className="acesso-visao-icone"><IconChamado size={16} /></span>
                <span className="acesso-visao-textos">
                  <strong>Chamados</strong>
                  <span>Abre e acompanha os chamados, sem login.</span>
                </span>
                <span className="acesso-visao-fixa">Sempre no link</span>
              </div>
            </div>

            {/* Board: com ele, a lista de quem entra. */}
            <div className={`acesso-visao${quadro ? ' ligada' : ''}`}>
              <div className="acesso-visao-cabeca">
                <span className="acesso-visao-icone"><IconVisaoQuadro size={16} /></span>
                <span className="acesso-visao-textos">
                  <strong>Board</strong>
                  <span>O quadro de tarefas do projeto. Pede e-mail e código.</span>
                </span>
                {somenteLeitura
                  ? <span className="acesso-visao-fixa">{quadro ? 'Ligado' : 'Desligado'}</span>
                  : <Chave ligada={quadro} onChange={v => void ligarQuadro(v)} nome="Board no link do cliente" />}
              </div>
              <div className={`revelar${quadro ? ' aberto' : ''}`}>
                <div>
                  <div className="acesso-visao-corpo">
                    <p className="form-hint" style={{ marginTop: 0 }}>
                      Quem entra vê as tarefas inteiras, com a conversa e os anexos, e comenta em qualquer uma;
                      cria tarefa, e edita, move e exclui só as que criou. A tarefa marcada para não aparecer
                      no quadro do cliente fica de fora.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Visão executiva: com ela, a separação em abas. */}
            <div className={`acesso-visao${visao.ativa ? ' ligada' : ''}`}>
              <div className="acesso-visao-cabeca">
                <span className="acesso-visao-icone"><IconDashboard size={16} /></span>
                <span className="acesso-visao-textos">
                  <strong>Visão executiva</strong>
                  <span>As entregas com status, progresso e prazo, em leitura de diretoria. Pede e-mail e código.</span>
                </span>
                {somenteLeitura
                  ? <span className="acesso-visao-fixa">{visao.ativa ? 'Ligada' : 'Desligada'}</span>
                  : <Chave ligada={visao.ativa} onChange={v => void definirVisao({ ...visao, ativa: v })}
                      nome="Visão executiva no link do cliente" />}
              </div>
              <div className={`revelar${visao.ativa ? ' aberto' : ''}`}>
                <div>
                  <div className="acesso-visao-corpo">
                    <p className="acesso-visao-campo">Separar as entregas em abas</p>
                    {somenteLeitura ? (
                      <p className="form-hint" style={{ marginTop: 0 }}>
                        {visao.agrupar ? `Por ${visao.agrupar}, uma aba por ${visao.rotulo.toLowerCase()}` : 'Não separa: uma tabela só'}
                      </p>
                    ) : (
                      <SegSwitch<'nao' | 'marcador' | 'submarcador'> valor={visao.agrupar ?? 'nao'} pequeno
                        onChange={v => void definirVisao({ ...visao, agrupar: v === 'nao' ? null : v })}
                        opcoes={[
                          { valor: 'nao', label: 'Não separar' },
                          { valor: 'marcador', label: 'Por marcador' },
                          { valor: 'submarcador', label: 'Por submarcador' },
                        ]} />
                    )}
                    <div className={`revelar${visao.agrupar && !somenteLeitura ? ' aberto' : ''}`}>
                      <div>
                        <p className="acesso-visao-campo" style={{ marginTop: 12 }}>Cada aba é uma</p>
                        <SegSwitch<RotuloDaVisao> valor={visao.rotulo} pequeno
                          onChange={v => void definirVisao({ ...visao, rotulo: v })}
                          opcoes={ROTULOS_DA_VISAO.map(r => ({ valor: r, label: r }))} />
                      </div>
                    </div>
                    <p className="form-hint troca" key={visao.agrupar ?? 'nao'} style={{ marginTop: 10, marginBottom: 0 }}>
                      {visao.agrupar
                        ? `As entregas viram abas pelo ${visao.agrupar} delas, com os números e a tabela de cada uma. A que não tiver ${visao.agrupar} fica em "Outras entregas". Use quando o projeto atende várias empresas ou frentes.`
                        : 'Todas as entregas numa tabela só, com os números por status em cima. É o que serve à maioria dos projetos.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quem entra: uma lista só, que vale para o board e para a visão
              executiva. Montada sempre, e aberta só com uma das duas ligada;
              com as duas desligadas ela fica guardada e não abre nada. */}
          <div className={`revelar${quadro || visao.ativa ? ' aberto' : ''}`}>
            <div>
              <p className="acesso-cliente-subtitulo">Quem entra com e-mail</p>
              <p className="form-hint" style={{ marginTop: 0 }}>
                Vale para o board e para a visão executiva: a pessoa digita o e-mail, recebe um código e entra.
                Os chamados seguem abertos a quem tem o link.
              </p>
              {!ativo && <p className="form-hint" style={{ marginTop: 0 }}>Ninguém ainda: cadastre os e-mails de quem do cliente vai acompanhar.</p>}
              {ativo && (
                <ul className="acesso-cliente-lista">
                  {acessos.map(a => (
                    <li key={a.id > 0 ? a.id : a.email} className="acesso-cliente-linha surge">
                      <span className="acesso-cliente-textos">
                        <strong>{a.nome ?? a.email}</strong>
                        {a.nome && <span>{a.email}</span>}
                      </span>
                      <span className="acesso-cliente-visto">
                        {a.gravando ? <IconSpinner size={12} />
                          : a.ultimo_acesso_em ? `Entrou ${tempoRelativo(a.ultimo_acesso_em)}` : 'Ainda não entrou'}
                      </span>
                      {!somenteLeitura && !a.gravando && (
                        <button type="button" className="acesso-cliente-tirar" onClick={() => void remover(a)}
                          aria-label={`Tirar o acesso de ${a.email}`} title="Tirar o acesso">
                          <IconX size={12} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!somenteLeitura && (
                <form className="acesso-cliente-form" onSubmit={e => { e.preventDefault(); void incluir(); }}>
                  <input className="form-input" type="email" value={email} placeholder="email@cliente.com.br"
                    aria-label="E-mail de quem do cliente vai acompanhar" onChange={e => setEmail(e.target.value)} />
                  <input className="form-input" value={nome} placeholder="Nome (opcional)" maxLength={80}
                    aria-label="Nome da pessoa" onChange={e => setNome(e.target.value)} />
                  <button type="submit" className="btn btn-secondary" disabled={!emailOk || repetido}>
                    <IconPlus size={13} /> Dar acesso
                  </button>
                </form>
              )}
              {repetido && <p className="form-hint surge">Esse e-mail já tem acesso.</p>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function SecaoAcessos({ acessos, somenteLeitura, acoes }: {
  acessos: AcessoDoProjeto[];
  somenteLeitura: boolean;
  acoes: AcessosDoProjeto;
}) {
  /** Qual linha está sendo escrita: o id de uma existente, a nova, ou nada. */
  const [editando, setEditando] = useState<number | 'nova' | null>(null);
  const [campos, setCampos] = useState(ACESSO_EM_BRANCO);
  const [gravando, setGravando] = useState(false);
  const editor = useRevelar(editando !== null);
  /** O foco vai para o primeiro campo quando o bloco abre, e não na montagem:
   *  `autoFocus` dispara um quadro antes de o `.revelar` abrir, e a página
   *  saltava até um campo de altura zero. */
  const primeiro = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (editor.aberto) primeiro.current?.focus(); }, [editor.aberto]);

  function abrirEdicao(a: AcessoDoProjeto) {
    setEditando(a.id);
    // A senha não vem: quem edita o rótulo não precisa dela, e o campo em
    // branco quer dizer "deixa a que está lá".
    setCampos({ rotulo: a.rotulo, usuario: a.usuario ?? '', url: a.url ?? '', senha: '' });
  }

  async function gravar() {
    if (!campos.rotulo.trim() || gravando) return;
    setGravando(true);
    const id = await acoes.salvar({
      id: editando === 'nova' ? undefined : editando ?? undefined,
      rotulo: campos.rotulo.trim(),
      usuario: campos.usuario.trim(),
      url: campos.url.trim(),
      // Senha em branco na edição é "não mexer"; na linha nova é acesso sem
      // senha gravada, que é caso normal - nem todo acesso tem uma.
      ...(campos.senha || editando === 'nova' ? { senha: campos.senha } : {}),
    }, acessos);
    setGravando(false);
    if (id === null) return;
    setEditando(null);
    setCampos(ACESSO_EM_BRANCO);
  }

  return (
    <section>
      <p className="admin-section-title">Acessos</p>
      <p className="acessos-dica">
        Login e senha do que a equipe usa neste projeto. A senha fica cifrada, e
        nada daqui chega ao cliente.
      </p>

      {acessos.length === 0 && editando === null && (
        <p className="nt-vazio">Nenhum acesso guardado.</p>
      )}

      <LinhasDeAcesso acessos={acessos} pedirSenha={acoes.senha}
        onEditar={somenteLeitura ? undefined : abrirEdicao}
        onExcluir={somenteLeitura ? undefined : a => acoes.excluir(a, acessos)} />

      {!somenteLeitura && (
        <>
          {editor.montado && (
            <div className={`revelar${editor.aberto ? ' aberto' : ''}`}>
              <div>
                <div className="acesso-editor">
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="form-group">
                      <label className="form-label">Nome do acesso *</label>
                      <input className="form-input" ref={primeiro} value={campos.rotulo}
                        placeholder="Portal de homologação"
                        onChange={e => setCampos(c => ({ ...c, rotulo: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Usuário</label>
                      <input className="form-input" value={campos.usuario} autoComplete="off"
                        placeholder="equipe@sheeptechnology.com.br"
                        onChange={e => setCampos(c => ({ ...c, usuario: e.target.value }))} />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="form-group">
                      <label className="form-label">Senha</label>
                      <input className="form-input" type="password" value={campos.senha}
                        autoComplete="new-password"
                        placeholder={editando === 'nova' ? '' : 'Em branco: mantém a atual'}
                        onChange={e => setCampos(c => ({ ...c, senha: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Endereço</label>
                      <input className="form-input" value={campos.url}
                        placeholder="https://portal.cliente.com.br/admin"
                        onChange={e => setCampos(c => ({ ...c, url: e.target.value }))} />
                    </div>
                  </div>
                  <div className="acesso-editor-acoes">
                    <button type="button" className="btn btn-secondary"
                      onClick={() => { setEditando(null); setCampos(ACESSO_EM_BRANCO); }}>
                      Cancelar
                    </button>
                    <button type="button" className="btn btn-primary"
                      disabled={!campos.rotulo.trim() || gravando}
                      onClick={() => void gravar()}>
                      {gravando && <IconSpinner size={13} />}
                      {gravando ? 'Gravando' : 'Gravar'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
          {editando === null && (
            <button type="button" className="checklist-add"
              onClick={() => { setEditando('nova'); setCampos(ACESSO_EM_BRANCO); }}>
              <IconPlus size={12} />
              {acessos.length ? 'Outro acesso' : 'Adicionar acesso'}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** As folhas presas no alto da Planning, fora do arraste e da numeração. */
const FOLHAS_FIXAS = new Set([PROJETO_GERAL, PLANNING_FUNIL]);

/**
 * As abas laterais da Planning, no desenho das divisórias de uma agenda: uma
 * aba por projeto, empilhadas na borda esquerda, e a folha do projeto escolhido
 * encostada nelas.
 *
 * É navegação de reunião, e não índice de relatório: a sala percorre um projeto
 * de cada vez, e o que interessa é saber em qual se está e quantos faltam. Por
 * isso a aba ativa se funde com a folha, como a divisória que se puxa para
 * frente - e as outras ficam recuadas, atrás dela.
 *
 * A ordem é a da sala, e se arruma arrastando: clicar escolhe o projeto, clicar
 * e arrastar muda o lugar dele. É o mesmo gesto das etapas em Configurações, com
 * a mesma linha amarela dizendo onde a divisória vai cair.
 */
/** A marca do cliente na divisória da planning, no lugar onde a Geral leva a da
 *  casa. Segue a mesma regra do seletor de cliente: logo de uma cor só é máscara
 *  pintada na cor da marca, e as demais entram como imagem, escurecidas quando
 *  foram desenhadas em branco. Cliente sem logo cadastrada mostra a urgência, que
 *  era o que ocupava este lugar antes.
 *
 *  A altura é fixa e a largura tem teto: a tabela óptica das marcas vai de selo
 *  quadrado a assinatura larga, e sem o teto a assinatura comeria o nome do
 *  projeto ao lado. */
function LogoDaAba({ cliente, prioridade }: { cliente: string | null | undefined; prioridade: string }) {
  const marca = logoDoCliente(cliente);
  if (!marca) {
    return (
      <span className="pl-aba-prio" style={{ color: COR_PRIORIDADE[prioridade] ?? 'var(--gray2)' }}
        title={`Prioridade: ${prioridade}`} aria-label={`Prioridade ${prioridade}`}>
        {ICONE_PRIORIDADE[prioridade]?.({ size: 14 })}
      </span>
    );
  }
  const nome = cliente ?? 'Cliente';
  const altura = 16;
  if (marca.cor && marca.proporcao) {
    return (
      <span className="pl-aba-prio">
        <span className="marca-tingida" role="img" aria-label={nome} title={nome}
          style={{
            height: altura,
            width: Math.min(40, Math.round(altura * marca.proporcao)),
            ['--marca' as string]: `url(${marca.src})`,
            ['--marca-cor' as string]: marca.cor,
            ['--marca-cor-escura' as string]: marca.corEscura,
          }} />
      </span>
    );
  }
  return (
    <span className="pl-aba-prio">
      <img className="pl-aba-logo" src={marca.src} alt={nome} title={nome}
        data-escurecer={marca.escurecer ? '' : undefined}
        data-detalhe={marca.detalhe ? '' : undefined}
        style={{ height: altura }} />
    </span>
  );
}

function AbasDeCaderno({ lista, ativo, podeReordenar, onEscolher, onReordenar }: {
  lista: Projeto[];
  ativo: string | null;
  /** Mudar a ordem é `projetos:editar`: quem só olha a reunião não a reorganiza. */
  podeReordenar: boolean;
  onEscolher: (id: string) => void;
  /** A lista inteira de ids, na ordem nova. */
  onReordenar: (ids: string[]) => void;
}) {
  const abas = useRef<Array<HTMLDivElement | null>>([]);
  /** As mesmas abas, por id: a posição na lista muda justamente no gesto que
   *  precisa achar cada uma de novo. */
  const porId = useRef(new Map<string, HTMLDivElement>());
  const nav = useRef<HTMLElement>(null);

  /** Onde esta a divisoria puxada para frente. Medida do botao de verdade, e nao
   *  calculada por posicao na lista: nome de projeto quebra, a aba cresce, e
   *  uma conta por altura fixa deixaria a marca torta - o mesmo motivo do traco
   *  das abas do sistema. */
  const [marca, setMarca] = useState<{ x: number; y: number; w: number; h: number; deitada: boolean } | null>(null);
  /** A marca so anima depois da primeira medida. Sem isso ela nasceria no canto
   *  e deslizaria ate a aba ativa ao abrir a tela, que e movimento sem gesto.
   *
   *  Liga na segunda medida, e nao num quadro de animacao: o transition vale
   *  pelo estilo de depois da mudanca, entao a classe e a posicao nova chegando
   *  juntas ja deslizam - e nao depende de o navegador estar pintando a aba. */
  const [pronta, setPronta] = useState(false);
  const jaMediu = useRef(false);
  const chave = lista.map(p => p.id).join('|');

  /** A divisória que está sendo levada, e onde ela cairia se soltasse agora. */
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<{ id: string; pos: 'antes' | 'depois' } | null>(null);

  /** Onde cada aba estava antes de a ordem mudar. É o ponto de partida do
   *  deslize: sem ele as divisórias pulariam para o lugar novo, e numa lista de
   *  nove ninguém veria qual trocou com qual. */
  const antes = useRef<Map<string, DOMRect> | null>(null);

  // Antes da pintura: medida depois, a marca apareceria uma vez no lugar errado.
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    function medir() {
      const i = lista.findIndex(p => p.id === ativo);
      const b = abas.current[i];
      if (!b || !el) return;
      setMarca({
        x: b.offsetLeft,
        y: b.offsetTop,
        w: b.offsetWidth,
        h: b.offsetHeight,
        // Abaixo de 1000px as divisorias viram abas de cima, e a marca passa a
        // cobrir o fio de cima da folha em vez do da esquerda.
        deitada: getComputedStyle(el).flexDirection === 'row',
      });
      if (jaMediu.current) setPronta(true);
      jaMediu.current = true;
    }
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, chave]);

  // O deslize das divisórias quando a ordem muda: cada uma nasce onde estava,
  // deslocada, e volta a zero no tempo de movimento da casa. Posição inversa e
  // não animação de layout, porque é o transform que o navegador anda sem
  // refazer a lista a cada quadro.
  useLayoutEffect(() => {
    const velhas = antes.current;
    antes.current = null;
    if (!velhas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [id, el] of porId.current) {
      const de = velhas.get(id);
      if (!de) continue;
      const para = el.getBoundingClientRect();
      const dx = de.left - para.left;
      const dy = de.top - para.top;
      if (!dx && !dy) continue;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      // Lê o layout para o navegador registrar o ponto de partida antes de o
      // transform voltar a zero; sem isso as duas escritas viram uma só.
      void el.offsetHeight;
      el.style.transition = 'transform var(--transition-spring)';
      el.style.transform = '';
      const limpar = () => { el.style.transition = ''; el.removeEventListener('transitionend', limpar); };
      el.addEventListener('transitionend', limpar);
    }
  }, [chave]);

  /** Guarda onde cada aba está e manda a ordem nova. */
  const reordenar = (ids: string[]) => {
    if (ids.join('|') === chave) return;
    antes.current = new Map([...porId.current].map(([id, el]) => [id, el.getBoundingClientRect()]));
    onReordenar(ids);
  };

  const soltar = (alvoId: string) => {
    const origem = arrastando;
    const pos = sobre?.pos ?? 'antes';
    setArrastando(null);
    setSobre(null);
    if (!origem || origem === alvoId) return;
    const ids = lista.map(p => p.id).filter(id => id !== origem);
    const para = ids.indexOf(alvoId);
    ids.splice(pos === 'antes' ? para : para + 1, 0, origem);
    reordenar(ids);
  };

  /** Seta sobe e desce entre as abas, como em toda lista de abas do sistema.
   *  Com Alt, a seta leva a aba junto: arrastar não pode ser o único jeito de
   *  arrumar a ordem. */
  const porTecla = (e: React.KeyboardEvent, i: number) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onEscolher(lista[i].id);
      return;
    }
    const passo = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    if (e.altKey) {
      if (!podeReordenar) return;
      const destino = i + passo;
      if (destino < 0 || destino >= lista.length) return;
      // As folhas presas ficam no alto: nem saem de lá, nem deixam outra tomar o lugar.
      if (FOLHAS_FIXAS.has(lista[i].id) || FOLHAS_FIXAS.has(lista[destino].id)) return;
      const ids = lista.map(p => p.id);
      [ids[i], ids[destino]] = [ids[destino], ids[i]];
      reordenar(ids);
      return;
    }
    const alvo = (i + passo + lista.length) % lista.length;
    abas.current[alvo]?.focus();
    onEscolher(lista[alvo].id);
  };

  return (
    <nav ref={nav} className={`pl-abas${arrastando ? ' reordenando' : ''}`} role="tablist"
      aria-orientation="vertical" aria-label="Projetos da planning">
      {/* A divisoria puxada para frente e uma peca so, que desliza ate a aba
          escolhida - e nao um fundo que apaga numa aba e acende na outra. Com o
          corte seco, trocar de projeto numa lista de nove nao dizia de onde para
          onde a sala tinha ido. Um pixel a mais do lado da folha cobre o fio
          dela, que e o que funde a aba com a folha. */}
      {marca && (
        <span
          aria-hidden="true"
          className={`pl-aba-marca${pronta ? ' pronta' : ''}${marca.deitada ? ' deitada' : ''}`}
          style={{
            transform: `translate(${marca.x}px, ${marca.y}px)`,
            width: marca.w + (marca.deitada ? 0 : 1),
            height: marca.h + (marca.deitada ? 1 : 0),
          }} />
      )}
      {lista.map((p, i) => {
        const prioridade = p.prioridade ?? PRIORIDADE_PADRAO;
        const alvo = sobre?.id === p.id && arrastando !== p.id ? sobre.pos : null;
        const ehGeral = p.id === PROJETO_GERAL;
        const ehFunil = p.id === PLANNING_FUNIL;
        // Geral e Funil ficam presas no alto: não arrastam, não recebem quem é
        // arrastado e não entram na numeração, que é a dos projetos.
        const ehFixa = FOLHAS_FIXAS.has(p.id);
        const arrastavel = podeReordenar && !ehFixa;
        const numero = lista.slice(0, i + 1).filter(x => !FOLHAS_FIXAS.has(x.id)).length;
        return (
          // Div com papel de aba, e não botão: o Firefox não começa arraste num
          // `button`, e aqui a mesma peça precisa ser clicada e arrastada.
          <div
            key={p.id}
            ref={el => {
              abas.current[i] = el;
              if (el) porId.current.set(p.id, el); else porId.current.delete(p.id);
            }}
            role="tab"
            aria-selected={ativo === p.id}
            tabIndex={ativo === p.id ? 0 : -1}
            draggable={arrastavel}
            title={arrastavel ? 'Clique para abrir, arraste para mudar a ordem' : undefined}
            className={[
              'pl-aba',
              ehFixa ? 'pl-aba-fixa' : '',
              ativo === p.id ? 'ativa' : '',
              arrastando === p.id ? 'levada' : '',
              alvo ? `cai-${alvo}` : '',
            ].filter(Boolean).join(' ')}
            onClick={() => onEscolher(p.id)}
            onKeyDown={e => porTecla(e, i)}
            onDragStart={e => {
              e.dataTransfer.effectAllowed = 'move';
              // Sem carga o Firefox nem começa o arraste.
              e.dataTransfer.setData('text/plain', p.id);
              setArrastando(p.id);
            }}
            onDragEnd={() => { setArrastando(null); setSobre(null); }}
            onDragOver={e => {
              // Sobre as folhas presas nada cai: o lugar delas é o do alto.
              if (!arrastando || ehFixa) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const r = e.currentTarget.getBoundingClientRect();
              const deitada = marca?.deitada ?? false;
              const pos = (deitada ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2)
                ? 'antes' : 'depois';
              if (sobre?.id !== p.id || sobre.pos !== pos) setSobre({ id: p.id, pos });
            }}
            onDragLeave={e => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setSobre(x => (x?.id === p.id ? null : x));
            }}
            onDrop={e => { e.preventDefault(); soltar(p.id); }}
          >
            {/* O número dá lugar ao punho no hover: é onde a mão procura o que
                arrastar, e dois ícones lado a lado apertariam o nome. */}
            {/* A Geral nao ocupa a coluna do numero: ela nao tem numero nem
                icone aqui, e a coluna vazia empurrava a marca e o nome para a
                direita, desalinhados de quem le a lista de cima a baixo. */}
            {!ehGeral && (
            <span className="pl-aba-num">
              {ehFixa ? (
                <span className="pl-aba-num-texto" aria-hidden="true">
                  {ehFunil ? <IconFunil size={13} /> : null}
                </span>
              ) : (
                <span className="pl-aba-num-texto">{String(numero).padStart(2, '0')}</span>
              )}
              {arrastavel && (
                <span className="pl-aba-punho" aria-hidden="true"><IconArrastar size={13} /></span>
              )}
            </span>
            )}
            {/* A marca do cliente, que é como o projeto é chamado em voz alta na
                planning. Cliente sem logo cadastrada cai na urgência, no desenho
                de barras da casa: o lugar nunca fica vazio. As folhas presas não
                têm cliente, e ali o espaço fica em branco para o nome delas
                alinhar com o dos projetos. */}
            {ehGeral ? (
              // A assinatura da casa, a mesma do login: a Geral e da Sheep, e na
              // coluna das marcas isso se le sem precisar de rotulo.
              <span className="pl-aba-prio">
                <img className="pl-aba-marca-sheep" src="/logo-lockup.png" alt="Sheep Technology" />
              </span>
            ) : ehFixa ? <span className="pl-aba-prio" aria-hidden="true" style={{ width: 14 }} /> : (
              <LogoDaAba cliente={p.cliente_nome} prioridade={prioridade} />
            )}
            <span className="pl-aba-texto">
              <strong>{p.nome}</strong>
              <small>
                {ehGeral ? 'Demandas da casa' : ehFunil ? 'Oportunidades comerciais' : p.cliente_nome ?? 'Sem cliente'}
              </small>
            </span>
          </div>
        );
      })}
    </nav>
  );
}

/**
 * A semana em foco na Planning.
 *
 * Mora no cabeçalho da página, no lugar em que a aba Geral tem o "Novo
 * projeto": é o controle da página inteira - troca a semana de todos os
 * projetos de uma vez.
 *
 * Três peças: as setas redondas, uma de cada lado, para andar de uma em uma, e
 * o chip do meio com o número da semana, as datas e a situação dela. Clicar no
 * chip abre a lista das semanas do mês, com o mês navegável - é o caminho para
 * saltar três semanas sem clicar três vezes, e para voltar a esta de qualquer
 * lugar.
 */
type SituacaoDaSemana = 'atual' | 'planejada' | 'encerrada';

const ROTULO_DA_SITUACAO: Record<SituacaoDaSemana, string> = {
  atual: 'Atual',
  planejada: 'Planejada',
  encerrada: 'Encerrada',
};

/** Em que ponto do tempo uma semana está, pela segunda-feira dela. */
function situacaoDaSemana(segunda: Date): SituacaoDaSemana {
  const alvo = iso10(segundaDaSemana(segunda));
  const hoje = iso10(segundaDaSemana());
  return alvo === hoje ? 'atual' : alvo > hoje ? 'planejada' : 'encerrada';
}

/** O número ISO da semana: a primeira do ano é a que tem a primeira quinta.
 *  É o "Sem 37" que a casa usa quando fala de sprint. */
function numeroDaSemana(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const diaDaSemana = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - diaDaSemana);
  const inicioDoAno = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - inicioDoAno.getTime()) / 86400000 + 1) / 7);
}

/** "07/09 - 13/09": segunda a domingo, sem o ano, que é quase sempre o mesmo. */
function intervaloDaSemana(segunda: Date): string {
  const inicio = segundaDaSemana(segunda);
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + 6);
  const curto = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${curto(inicio)} - ${curto(fim)}`;
}

/** As semanas de um mês: as que começam nele. A que atravessa a virada fica no
 *  mês da segunda-feira dela, para nenhuma semana aparecer em dois meses. */
function semanasDoMes(mes: Date): Date[] {
  const semanas: Date[] = [];
  const d = new Date(mes.getFullYear(), mes.getMonth(), 1);
  while (d.getDay() !== 1) d.setDate(d.getDate() + 1);
  while (d.getMonth() === mes.getMonth()) {
    semanas.push(new Date(d));
    d.setDate(d.getDate() + 7);
  }
  return semanas;
}

const LARGURA_DA_LISTA = 250;

function SeletorDeSemana({ semana, onMudar }: {
  semana: Date;
  onMudar: (d: Date) => void;
}) {
  const [aberto, setAberto] = useState(false);
  /** O mês que a lista mostra. Nasce no mês da semana em foco a cada abertura,
   *  e as setas da lista andam só nele, sem mexer na semana. */
  const [mes, setMes] = useState(() => new Date(semana.getFullYear(), semana.getMonth(), 1));
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const gatilho = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  useDropdownDismiss(aberto, [gatilho, lista], () => setAberto(false));

  const situacao = situacaoDaSemana(semana);
  const focoIso = iso10(segundaDaSemana(semana));

  const andar = (passo: number) => {
    const d = new Date(semana);
    d.setDate(d.getDate() + passo * 7);
    onMudar(d);
  };

  /** Mede o chip e abre a lista centrada embaixo dele. O gatilho alterna, como
   *  todo dropdown da casa: o segundo clique fecha. */
  const alternar = () => {
    if (aberto) { setAberto(false); return; }
    const r = gatilho.current!.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, r.left + r.width / 2 - LARGURA_DA_LISTA / 2),
      window.innerWidth - LARGURA_DA_LISTA - 8,
    );
    setPos({ top: r.bottom + 8, left });
    const inicio = segundaDaSemana(semana);
    setMes(new Date(inicio.getFullYear(), inicio.getMonth(), 1));
    setAberto(true);
  };

  const escolher = (d: Date) => {
    onMudar(d);
    setAberto(false);
    gatilho.current?.focus();
  };

  const andarMes = (passo: number) =>
    setMes(m => new Date(m.getFullYear(), m.getMonth() + passo, 1));

  const nomeDoMes = mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    .replace(' de ', ' ')
    .replace(/^./, c => c.toUpperCase());

  return (
    <div className="pl-barra">
      <div className="pl-semana">
        <button type="button" className="pl-seta" aria-label="Semana anterior" title="Semana anterior"
          onClick={() => andar(-1)}>
          <IconChevronRight size={14} />
        </button>

        <button
          ref={gatilho}
          type="button"
          className={`pl-semana-chip ${situacao}${aberto ? ' aberto' : ''}`}
          aria-haspopup="listbox"
          aria-expanded={aberto}
          onClick={alternar}
          onKeyDown={e => { if (e.key === 'Escape') setAberto(false); }}
        >
          <span className="pl-semana-ponto" aria-hidden="true" />
          {/* A troca de semana muda o texto no lugar: `.troca` só mexe na
              opacidade, e o chip não pula de posição. */}
          <span className="pl-semana-texto troca" key={focoIso}>
            <small>Sem {numeroDaSemana(segundaDaSemana(semana))}</small>
            <span className="pl-semana-sep" aria-hidden="true">·</span>
            {intervaloDaSemana(semana)}
          </span>
          <span className="pl-semana-situacao">{ROTULO_DA_SITUACAO[situacao]}</span>
          <span className="pl-semana-seta" aria-hidden="true"><IconChevronDown size={13} /></span>
        </button>

        <button type="button" className="pl-seta" aria-label="Próxima semana" title="Próxima semana"
          onClick={() => andar(1)}>
          <IconChevronRight size={14} />
        </button>
      </div>

      {aberto && createPortal(
        <div
          ref={lista}
          className="pl-semana-lista surge"
          role="listbox"
          aria-label="Semanas do mês"
          style={{ top: pos.top, left: pos.left, width: LARGURA_DA_LISTA }}
          onKeyDown={e => { if (e.key === 'Escape') { setAberto(false); gatilho.current?.focus(); } }}
        >
          <div className="pl-semana-mes">
            <button type="button" className="pl-semana-mes-seta" aria-label="Mês anterior"
              onClick={() => andarMes(-1)}>
              <IconChevronRight size={12} />
            </button>
            <span className="troca" key={iso10(mes)}>{nomeDoMes}</span>
            <button type="button" className="pl-semana-mes-seta" aria-label="Próximo mês"
              onClick={() => andarMes(1)}>
              <IconChevronRight size={12} />
            </button>
          </div>

          <div className="pl-semana-opcoes lista-anima" key={iso10(mes)}>
            {semanasDoMes(mes).map(s => {
              const sit = situacaoDaSemana(s);
              const escolhida = iso10(s) === focoIso;
              return (
                <button
                  key={iso10(s)}
                  type="button"
                  role="option"
                  aria-selected={escolhida}
                  className={`pl-semana-opcao ${sit}${escolhida ? ' escolhida' : ''}`}
                  title={`Semana ${numeroDaSemana(s)}`}
                  onClick={() => escolher(s)}
                >
                  <span className="pl-semana-ponto" aria-hidden="true" />
                  <span className="pl-semana-opcao-datas">{intervaloDaSemana(s)}</span>
                  <span className="pl-semana-situacao">{ROTULO_DA_SITUACAO[sit]}</span>
                  <span className="pl-semana-visto" aria-hidden="true">
                    {escolhida && <IconCheck size={12} />}
                  </span>
                </button>
              );
            })}
          </div>

          {/* O atalho de volta mora na lista, e só quando a semana em foco não
              é esta: de outro mês, a semana atual não aparece nas opções. */}
          {situacao !== 'atual' && (
            <button type="button" className="pl-semana-voltar" onClick={() => escolher(segundaDaSemana())}>
              <IconArrowLeft size={12} />
              Voltar para esta semana
            </button>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/**
 * Aba Planning: a reunião de planejamento da semana, projeto por projeto.
 *
 * A tela é feita para ser percorrida em voz alta com o time: escolhe-se o
 * projeto na divisória lateral, e os devs puxam do backlog o que entra na
 * semana.
 *
 * Só projetos em andamento: planning é sobre o que está correndo, e uma lista
 * com os pausados obrigaria a escolher entre eles a cada segunda-feira.
 */
function AbaPlanning({
  projetos, pessoas, semana, onReordenar,
  onExportar,
  onAbrir, onSalvarTarefa, onAbrirTarefa, onCriarTarefa, onExcluirTarefa,
  etapas, etapaDeEntrada, etapaDeConclusao, podeEditar, podeEditarTarefa, podeExcluirTarefa,
  entregasDe, funil, secao, onAbrirOportunidade,
}: {
  /** Monta a seção de entregas de um projeto. */
  entregasDe: (p: Projeto) => React.ReactNode;
  projetos: Projeto[];
  pessoas: Pessoa[];
  semana: Date;
  /** A ordem nova das divisórias, com todos os ids. */
  onReordenar: (ids: string[]) => void;
  /** Cria uma tarefa no projeto, com prazo no dia ou sem prazo, e abre o painel. */
  onCriarTarefa: (p: Projeto, status: string) => void;
  onAbrir: (p: Projeto) => void;
  onSalvarTarefa: (t: Tarefa, mudancas: Record<string, unknown>) => void;
  onAbrirTarefa: (t: Tarefa, p: Projeto) => void;
  /** Pede a exclusão: quem confirma é o diálogo da página. */
  onExcluirTarefa: (t: Tarefa) => void;
  etapas: EtapaTarefa[];
  etapaDeEntrada: string;
  etapaDeConclusao: string;
  /** Arrumar as divisórias é `projetos:editar`. */
  podeEditar: boolean;
  podeEditarTarefa: boolean;
  podeExcluirTarefa: boolean;
  /** As oportunidades para a folha do Funil. Nulo para quem não vê o funil - e
   *  aí a aba não aparece. */
  funil: FunilDaPlanning | null;
  /** Qual reunião está na tela: os projetos, com as divisórias, ou o
   *  comercial, com a folha do funil. */
  secao: SecaoDaPlanning;
  /** Leva à tela do Funil com a oportunidade aberta. */
  onAbrirOportunidade?: (id: string) => void;
  /** Baixa a folha aberta em markdown: a ficha do projeto e as tarefas das
   *  etapas escolhidas, com tudo o que cada uma tem. */
  onExportar?: (projeto: Projeto, tarefas: Tarefa[], etapas: string[]) => Promise<void>;
}) {
  const dias = useMemo(() => diasUteisDaSemana(semana), [semana]);

  // A ordem da reunião é a que a sala arrumou arrastando as divisórias. Projeto
  // que ainda não foi posto em lugar nenhum - um recém-criado, por exemplo -
  // entra depois dos arrumados, pela prioridade, que é a decisão que a casa já
  // tomou sobre o que importa mais.
  const lista = useMemo(() => {
    const urgencia = (p: Projeto) => {
      const i = PRIORIDADES.indexOf((p.prioridade ?? PRIORIDADE_PADRAO) as typeof PRIORIDADES[number]);
      return i < 0 ? PRIORIDADES.length : i;
    };
    const posicao = (p: Projeto) => (p.planning_ordem == null ? null : Number(p.planning_ordem));
    const ordenados = projetos
      .filter(p => p.id !== PROJETO_GERAL && p.status === 'Em andamento')
      .sort((a, b) => {
        const pa = posicao(a);
        const pb = posicao(b);
        if (pa != null && pb != null && pa !== pb) return pa - pb;
        if (pa != null && pb == null) return -1;
        if (pa == null && pb != null) return 1;
        return urgencia(a) - urgencia(b);
      });
    // A Geral abre a reunião, presa no alto e fora do arraste: o que é da casa
    // inteira vem antes de passar projeto por projeto. O Funil não entra aqui:
    // ele é a outra reunião, a do comercial, com a folha dele.
    const geral = projetos.find(p => p.id === PROJETO_GERAL);
    return [...(geral ? [geral] : []), ...ordenados];
  }, [projetos]);

  const [ativo, setAtivo] = useState<string | null>(null);
  // O projeto escolhido, ou o primeiro da lista. Guardado por id e não por
  // posição: a lista se reordena quando alguém muda uma prioridade, e a folha
  // não pode trocar de projeto por causa disso.
  const atual = lista.find(p => p.id === ativo) ?? lista[0] ?? null;

  // O comercial: a folha do funil sozinha, em largura inteira. Não há
  // divisória a escolher - é uma reunião só, sobre o funil inteiro.
  if (secao === 'comercial' && funil) {
    return (
      <div className="pl-sheet pl-sheet-inteira">
        <FolhaDoFunil
          semana={semana}
          dias={dias}
          funil={funil}
          onAbrirOportunidade={onAbrirOportunidade} />
      </div>
    );
  }

  if (lista.length === 0) {
    return (
      <div className="admin-empty" style={{ padding: '48px 0' }}>
        <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={30} /></p>
        <p>Nenhum projeto em andamento para planejar.</p>
      </div>
    );
  }

  return (
    <>
      <div className="pl-pagina">
        <AbasDeCaderno lista={lista} ativo={atual?.id ?? null}
          podeReordenar={podeEditar} onEscolher={setAtivo}
          // Antes de mudar a ordem, a folha aberta fica presa pelo id. Sem
          // clique nenhum ela e "a primeira da lista", e arrastar outro projeto
          // para o topo trocaria o projeto aberto sem ninguem ter escolhido.
          onReordenar={ids => {
            if (!ativo && atual) setAtivo(atual.id);
            onReordenar(ids.filter(id => id !== PROJETO_GERAL && id !== PLANNING_FUNIL));
          }} />

        <div className="pl-sheet" role="tabpanel">
          {atual && (
            <FolhaDaPlanning
              projeto={atual}
              semana={semana}
              dias={dias}
              pessoas={pessoas}
              podeEditarTarefa={podeEditarTarefa}
              podeExcluirTarefa={podeExcluirTarefa}
              etapas={etapas}
              etapaDeEntrada={etapaDeEntrada}
              etapaDeConclusao={etapaDeConclusao}
              onAbrir={onAbrir}
              onAbrirTarefa={onAbrirTarefa}
              onSalvarTarefa={onSalvarTarefa}
              onExcluirTarefa={onExcluirTarefa}
              onCriarTarefa={status => onCriarTarefa(atual, status)}
              onExportar={onExportar && ((tarefas, etapasEscolhidas) =>
                onExportar(atual, tarefas, etapasEscolhidas))}
              entregas={atual.id === PROJETO_GERAL ? null : entregasDe(atual)} />
          )}
        </div>
      </div>
    </>
  );
}

// ── Formulário ───────────────────────────────────────────────────────────────

function FormularioProjeto({
  editando, base, pessoas, clientes, salvando, abertura, onFechar, onSalvar, semEntrada,
  onCriarTarefa, onAbrirTarefa, onExcluirTarefa, onMoverTarefa,
  onFixarRecolhida, podeEditarTarefa, etapasTarefa, onBaixarAnexo, onVerAnexo, onEtiquetar,
  marcadores, submarcadores, onExcluir, somenteLeitura, onVerTarefasDaEntrega,
  onRegistrarReuniao, onVincularReuniao,
  onBuscarReunioesFireflies, onBuscarGravacaoFireflies, onBuscarTranscricaoFireflies,
  onAnexarReuniaoFireflies,
  onExcluirReuniao,
  onChamados, onSalvarEntrega, onExcluirEntrega, onSubirEvidencia, onBaixarEvidencia, onVerEvidencia,
  onAnexarNaEntrega, onRemoverAnexoDaEntrega, onVerAnexoDaEntrega, onBaixarAnexoDaEntrega,
  acessos, api,
}: {
  /** A API da página, para as seções que gravam sozinhas (o grupo do WhatsApp). */
  api?: ApiDaPagina;
  /** Toma o lugar da moldura de espera, que já entrou: ver FichaCarregando. */
  semEntrada?: boolean;
  editando: Projeto | null;
  /** Com que rascunho o painel abre enquanto o projeto ainda não voltou do
   *  servidor. É o mesmo objeto que foi gravado no clique. */
  base?: Rascunho;
  /** Em que aba a ficha abre, e que reunião já vem aberta. Vem do inbox, que
   *  acabou de atrelar uma - quem abre pela lista não pede nada disto. */
  abertura?: { aba?: 'reunioes'; reuniao?: number; entrega?: number } | null;
  pessoas: Pessoa[];
  clientes: Cliente[];
  salvando: boolean;
  /** Sai para a tela de Tarefas, estreitada numa entrega deste projeto. */
  onVerTarefasDaEntrega?: (entregaId: number) => void;
  /** Cria uma tarefa dentro da entrega, do próprio painel do projeto. */
  /** Cria uma tarefa neste projeto e abre o painel dela. Sem entrega quando
   *  `entregaId` é nulo, que é o caso da aba Tarefas. */
  onCriarTarefa: (p: Projeto, entregaId: number | null, status?: string) => void;
  onAbrirTarefa: (t: Tarefa) => void;
  onExcluirTarefa: (t: Tarefa) => void;
  onMoverTarefa: (t: Tarefa, status: string) => void;
  onFixarRecolhida?: (etapaId: number) => void;
  podeEditarTarefa: boolean;
  etapasTarefa: EtapaTarefa[];
  /** `intacto` diz que ninguém mexeu no projeto desde que ele nasceu: abrir e
   *  desistir não deveria deixar "Projeto sem nome" no quadro da casa. */
  onFechar: (intacto: boolean) => void;
  onSalvar: (r: Rascunho, anexos: AnexoPendente[], removidos: number[]) => Promise<void>;
  onBaixarAnexo: (a: Arquivo) => void;
  onVerAnexo: (a: Arquivo) => void;
  onEtiquetar: (a: Arquivo, etiqueta: string) => Promise<void>;
  onRegistrarReuniao: (
    p: Projeto,
    r: { data: string; assunto: string; notas: string; participantes: string[] },
  ) => Promise<void>;
  onVincularReuniao: (reuniaoId: number, tipo: 'entrega', alvoId: number, ligar: boolean) => void;
  onBuscarReunioesFireflies: (busca: string) => Promise<{ reunioes?: ReuniaoFF[]; error?: string }>;
  onBuscarGravacaoFireflies: (firefliesId: string) => Promise<{ video?: string | null; audio?: string | null; error?: string }>;
  onBuscarTranscricaoFireflies: (firefliesId: string) => Promise<Transcricao | null>;
  onAnexarReuniaoFireflies: (p: Projeto, firefliesIds: string[]) => Promise<void>;
  onExcluirReuniao: (r: Reuniao) => void;
  /** Categorias de entrega já usadas, para sugerir no cadastro. */
  marcadores: string[];
  submarcadores: string[];
  /** Quem tem acesso ao projeto mas não à edição: enxerga tudo, e ainda filtra,
   *  agrupa, busca, baixa e pré-visualiza. Só não grava. */
  somenteLeitura: boolean;
  onExcluir: (p: Projeto) => void;
  /** Liga ou desliga o painel de chamados do cliente. Devolve o token novo,
   *  `null` ao desligar, ou `undefined` quando a gravação falhou. */
  onChamados: (p: Projeto, ligar: boolean) => Promise<string | null | undefined>;
  /** Guardar, tirar e abrir os acessos deste projeto. Ausente enquanto ele
   *  ainda não existe: não há a que prender um login. */
  acessos?: AcessosDoProjeto;
  onSalvarEntrega: (p: Projeto, dados: EntregaPendente, id?: number) => Promise<void>;
  onExcluirEntrega: (e: Entrega) => void;
  onSubirEvidencia: (e: Entrega, arquivos: FileList | null, comentario?: string, etapa?: string) => Promise<void>;
  onBaixarEvidencia: (ev: Evidencia) => void;
  onVerEvidencia: (ev: Evidencia) => void;
  onAnexarNaEntrega: (entregaId: number, arquivos: FileList) => void;
  onRemoverAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
  onVerAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
  onBaixarAnexoDaEntrega: (a: ArquivoDaEntrega) => void;
}) {
  const [r, setR] = useState<Rascunho>(() => editando ? {
    nome: editando.nome, descricao: editando.descricao ?? '',
    cliente_id: editando.cliente_id ?? '',
    tipo: editando.tipo ?? '',
    repositorios: editando.repositorios ?? [],
    drives: editando.drives ?? [],
    link_portal: editando.link_portal ?? '',
    // As entregas de um projeto existente são gravadas uma a uma, fora do
    // rascunho: aqui a lista fica vazia de propósito.
    entregas: [] as EntregaPendente[],
    status: editando.status, prioridade: editando.prioridade ?? PRIORIDADE_PADRAO,
    equipe: editando.equipe.map(m => ({ usuario_id: m.id, papel: m.papel })),
    data_inicio: editando.data_inicio ?? '', previsao_entrega: editando.previsao_entrega ?? '',
    progresso: editando.progresso ?? 0, observacoes: editando.observacoes ?? '',
  } : (base ?? { ...VAZIO, entregas: entregasDePartida() }));
  const [novos, setNovos] = useState<AnexoPendente[]>([]);
  const [removidos, setRemovidos] = useState<number[]>([]);
  const [erroAnexo, setErroAnexo] = useState('');
  const inputArquivo = useRef<HTMLInputElement>(null);

  // O que ainda falta preencher. Vive junto com o rascunho, e não num "tentar
  // salvar" que não existe mais: sem botão de gravar não há o instante em que
  // conferir tudo faria sentido. E nada disto impede a gravação - o projeto
  // existe desde o clique, e travá-lo por um campo vazio perderia o que já foi
  // escrito.
  const faltando: Record<string, string> = {};
  if (!r.nome.trim()) faltando.nome = 'Informe o nome do projeto.';
  if (!r.cliente_id) faltando.cliente_id = 'Escolha o cliente.';
  if (!r.tipo) faltando.tipo = 'Escolha o tipo do projeto.';
  if (!r.prioridade) faltando.prioridade = 'Escolha a prioridade.';
  if (!r.data_inicio) faltando.data_inicio = 'Informe a data de início.';
  if (!r.previsao_entrega) faltando.previsao_entrega = 'Informe o fim previsto.';
  if (r.equipe.length === 0) faltando.equipe = 'Adicione ao menos uma pessoa à equipe.';

  // O vermelho só aparece no campo em que a pessoa mexeu. O projeto novo abre
  // com metade dos campos em branco de propósito, e pintar todos de vermelho na
  // abertura seria acusar quem acabou de chegar. O que falta continua dito, uma
  // vez só e sem alarde, no rodapé.
  // O mesmo que falta, dito em uma linha no rodapé. Nome curto: o rodapé é
  // estreito, e "Informe a data de início" repetido sete vezes não cabe.
  const CURTO: Record<string, string> = {
    nome: 'nome', cliente_id: 'cliente', tipo: 'tipo', prioridade: 'prioridade',
    data_inicio: 'início', previsao_entrega: 'fim previsto', equipe: 'equipe',
  };
  const pendencias = Object.keys(faltando).map(k => CURTO[k]).filter(Boolean);

  const [tocados, setTocados] = useState<Record<string, boolean>>({});
  const erros: Record<string, string> = {};
  for (const [k, v] of Object.entries(faltando)) if (tocados[k]) erros[k] = v;

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => {
    setR(p => ({ ...p, [k]: v }));
    setTocados(x => (x[k as string] ? x : { ...x, [k as string]: true }));
  };
  // `editando` é um retrato de quando o modal abriu: sem guardar a troca aqui,
  // o arquivo reetiquetado só mudaria de grupo depois de fechar e reabrir.
  const [copiado, setCopiado] = useState(false);
  // O painel de chamados: o token vem do projeto e é atualizado aqui para o
  // botão reagir na hora, sem esperar a listagem recarregar.
  const [tokenChamados, setTokenChamados] = useState<string | null>(editando?.chamados_token ?? null);
  useEffect(() => { setTokenChamados(editando?.chamados_token ?? null); }, [editando?.chamados_token]);
  const [ligandoChamados, setLigandoChamados] = useState(false);
  const [copiadoChamados, setCopiadoChamados] = useState(false);
  const linkChamados = tokenChamados ? `${window.location.origin}/chamados/${tokenChamados}` : null;
  const { saindo, fechar } = useSaidaSuave(() => onFechar(intactoRef.current));
  // Tela cheia: a janela do projeto ocupa a tela toda, com uma folga curta
  // nas bordas - é para o quadro da aba Tarefas caber com as colunas lado a
  // lado. A escolha fica neste navegador: quem gosta dela abre sempre assim.
  const { cheia: telaCheia, alternar: alternarTelaCheia } = useTelaCheia('projeto');
  const fundo = useFecharNoFundo(fechar);

  /** Link que abre este projeto direto, para quem já tem acesso ao portal. É o
   *  rota da ficha (`/projetos/<id>`), como as outras telas. */
  /** Copia um endereço, com o `prompt` como plano B: sem HTTPS ou com a
   *  permissão negada, a área de transferência não existe. */
  async function copiar(url: string, marcar: (v: boolean) => void, rotulo: string) {
    try {
      await navigator.clipboard.writeText(url);
      marcar(true);
      window.setTimeout(() => marcar(false), 2000);
    } catch {
      window.prompt(rotulo, url);
    }
  }

  async function alternarChamados() {
    if (!editando) return;
    setLigandoChamados(true);
    try {
      const r = await onChamados(editando, !tokenChamados);
      if (r === undefined) return;
      setTokenChamados(r);
      // Ligou agora: o link já vai para a área de transferência, que é o
      // passo seguinte - mandar para o cliente.
      if (r) void copiar(`${window.location.origin}/chamados/${r}`, setCopiadoChamados,
        'Copie o link do painel de chamados:');
    } finally {
      setLigandoChamados(false);
    }
  }

  async function copiarLink() {
    if (!editando) return;
    const url = linkDe({ pagina: 'projetos', item: editando.id });
    await copiar(url, setCopiado, 'Copie o link do projeto:');
  }

  // Projeto novo não tem tarefa nem reunião a que se prender, então só existe
  // "Geral" até ele ser criado.
  const [abaModal, setAbaModal] = useState<'geral' | 'tarefas' | 'reunioes'>(
    abertura?.aba ?? 'geral');
  // A aba no endereço (`/projetos/<id>?aba=reunioes`), só com a ficha de um
  // projeto que já existe: o novo só tem "Geral".
  useParametroNaRota('projetos', 'aba', abaModal,
    v => setAbaModal(v === 'tarefas' || v === 'reunioes' ? v : 'geral'),
    { padrao: 'geral', ativo: !!editando });
  /** Entrega para onde a tela deve ir, vinda do chip de uma reunião. */
  const [entregaFocada, setEntregaFocada] = useState<number | null>(null);
  /** E o caminho inverso: a reunião que o chip da entrega quer mostrar - ou a
   *  que o inbox acabou de atrelar, quando a ficha abriu por ele. */
  const [reuniaoFocada, setReuniaoFocada] = useState<number | null>(abertura?.reuniao ?? null);

  // O pedido de abertura também chega com a ficha já montada: quem estava com
  // um projeto aberto e vinculou uma reunião pelo inbox continua na mesma
  // instância do painel, e o estado inicial acima não roda de novo. Sem isto, a
  // ficha trocava de projeto mas ficava na aba Geral.
  useEffect(() => {
    if (!abertura) return;
    if (abertura.aba) setAbaModal(abertura.aba);
    if (abertura.reuniao) setReuniaoFocada(abertura.reuniao);
    const entrega = abertura.entrega;
    if (!entrega) return;
    // As entregas moram na aba Geral. O foco passa por nulo para a mesma entrega,
    // buscada de novo com a ficha aberta, voltar a ser realçada.
    setAbaModal('geral');
    setEntregaFocada(null);
    const quadro = requestAnimationFrame(() => setEntregaFocada(entrega));
    return () => cancelAnimationFrame(quadro);
  }, [abertura]);
  /** A reunião aberta no modal central. Quem clica no chip dentro da entrega
   *  quer ver a conversa, e não ser levado para outra aba para procurá-la. */
  const [reuniaoAberta, setReuniaoAberta] = useState<Reuniao | null>(null);
  /** E a entrega aberta pelo chip de dentro de uma reunião, pelo mesmo motivo. */
  const [entregaAberta, setEntregaAberta] = useState<Entrega | null>(null);
  const [reetiquetados, setReetiquetados] = useState<Record<number, string>>({});
  const jaAnexados = (editando?.arquivos ?? [])
    .filter(a => !removidos.includes(a.id))
    .map(a => (reetiquetados[a.id] ? { ...a, etiqueta: reetiquetados[a.id] } : a));

  /** Grava sozinho, um tempo depois da última tecla. Não existe mais botão de
   *  salvar: o projeto já está no banco desde o clique, e cada alteração é uma
   *  atualização dele.
   *
   *  Os anexos vão na mesma viagem e saem da fila quando chegam - mandar a lista
   *  inteira a cada gravação subiria o mesmo arquivo de novo a cada tecla. */
  const assinatura = JSON.stringify([r, novos.map(a => `${a.nome}:${a.tamanho}`), removidos]);
  const ultimoGravado = useRef(assinatura);
  const removidosEnviados = useRef<number[]>([]);
  const podeGravar = !somenteLeitura && !!r.nome.trim();

  async function gravar() {
    const anexos = novos;
    const fora = removidos.filter(id => !removidosEnviados.current.includes(id));
    removidosEnviados.current = [...removidosEnviados.current, ...fora];
    await onSalvar(r, anexos, fora);
    // Só os que subiram nesta viagem: quem escolheu outro arquivo enquanto ela
    // corria continua na fila.
    setNovos(p => p.filter(a => !anexos.includes(a)));
  }

  // As entregas de partida viraram linhas do projeto no instante em que ele
  // nasceu. Deixá-las também no rascunho as mostraria duas vezes: uma vinda do
  // servidor e outra ainda pendente.
  const idGravado = editando?.id ?? null;
  useEffect(() => {
    if (!idGravado) return;
    setR(x => {
      if (x.entregas.length === 0) return x;
      const limpo = { ...x, entregas: [] };
      // Tirar da lista o que já é do servidor não é alteração de ninguém: marcar
      // aqui evita uma gravação que só devolveria ao banco o que ele mandou.
      if (novos.length === 0) {
        ultimoGravado.current = JSON.stringify([limpo, [], removidos]);
      }
      return limpo;
    });
  }, [idGravado]);

  useEffect(() => {
    if (!podeGravar || assinatura === ultimoGravado.current) return;
    const t = window.setTimeout(() => { ultimoGravado.current = assinatura; void gravar(); }, 700);
    return () => window.clearTimeout(t);
  }, [assinatura, podeGravar]);

  /** Ninguém mexeu desde que o projeto nasceu. O painel usa isto para decidir se
   *  fecha deixando ou apagando o que foi criado no clique. As entregas saem da
   *  conta depois que o servidor as devolve: elas continuam lá, só não no
   *  rascunho. */
  const molde = base ? { ...base, entregas: idGravado ? [] : base.entregas } : null;
  const intacto = !!molde && novos.length === 0
    && JSON.stringify(r) === JSON.stringify(molde);
  const intactoRef = useRef(intacto);
  intactoRef.current = intacto;

  /** Fecha gravando o que ainda não foi: a pausa de 700ms pode não ter vencido,
   *  e sair de um painel sem botão de salvar não pode custar a última frase. */
  function fecharGravando() {
    if (podeGravar && assinatura !== ultimoGravado.current) {
      ultimoGravado.current = assinatura;
      void gravar();
    }
    fechar();
  }
  // Escape fecha o projeto gravando o que mudou, como todo diálogo. Não quando
  // há algo aberto por cima - uma lista, o calendário, a tarefa aberta de
  // dentro do projeto -: aí o Escape é daquele. O fundo do próprio projeto
  // conta como um modal aberto.
  const fecharGravandoRef = useRef(fecharGravando);
  fecharGravandoRef.current = fecharGravando;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.status-select-dropdown, .datepicker-caixa, .filter-dropdown-list')) return;
      if (document.querySelectorAll('.admin-modal-overlay').length > 1) return;
      fecharGravandoRef.current();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  async function escolherArquivos(lista: FileList | null) {
    if (!lista?.length) return;
    setErroAnexo('');
    const aceitos: AnexoPendente[] = [];
    for (const f of Array.from(lista)) {
      if (f.size > LIMITE_ANEXO) {
        setErroAnexo(`"${f.name}" tem ${fmtTamanho(f.size)} e o limite é ${fmtTamanho(LIMITE_ANEXO)}.`);
        continue;
      }
      const base64 = await lerBase64(f);
      aceitos.push({ etiqueta: ETIQUETA_PADRAO, nome: f.name, tipo: f.type || 'application/octet-stream', tamanho: f.size, base64 });
    }
    setNovos(p => [...p, ...aceitos]);
    if (inputArquivo.current) inputArquivo.current.value = '';
  }


  // O projeto abre num diálogo no centro da tela, como a tarefa, e não mais
  // numa gaveta de lado. Por dentro é a peça da casa (`.painel-gaveta`:
  // cabeçalho e rodapé parados, corpo rolando entre os dois); mais largo que o
  // da tarefa porque a aba Tarefas mostra o quadro do projeto.
  return createPortal(
    <div className={`admin-modal-overlay tarefa-central-fundo${semEntrada ? ' sem-entrada' : ''}${saindo ? ' saindo' : ''}`} {...fundo}>
      <div className={`admin-modal painel-gaveta tarefa-central projeto-central${telaCheia ? ' tela-cheia' : ''}`}
        role="dialog" aria-modal="true"
        onClick={e => e.stopPropagation()}>


        {/* `com-abas` só quando há abas: a linha que separa cabeçalho e corpo
            passa a ser a linha delas, em vez de haver uma logo abaixo da
            outra. Em projeto novo não há abas, e sem o recuo de baixo a pílula
            de situação encostava na borda. */}
        <div className={`admin-modal-header${editando ? ' com-abas' : ''}`}
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            {/* `flex: 1` porque sem ele o bloco encolhe para o tamanho natural
                de um input e o nome corta muito antes da borda. */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="painel-rotulo">
                {editando ? `Projeto ${editando.codigo ?? ''}`.trim() : 'Novo projeto'}
              </p>
              {/* O nome é editado onde ele é lido. Ligado ao rascunho, e não ao
                  projeto gravado: enquanto não se salva, o cabeçalho mostra o
                  que está sendo escrito. */}
              {somenteLeitura ? (
                <h3 className="painel-titulo">{r.nome || 'Sem nome'}</h3>
              ) : (
                <>
                  <input
                    className={`painel-titulo painel-titulo-campo${erros.nome ? ' erro' : ''}`}
                    value={r.nome}
                    autoFocus={r.nome === NOME_PADRAO}
                    onFocus={e => { if (e.target.value === NOME_PADRAO) e.target.select(); }}
                    placeholder="Nome do projeto"
                    aria-label="Nome do projeto"
                    aria-invalid={!!erros.nome}
                    title={r.nome}
                    onChange={e => set('nome', e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  />
                  {erros.nome && <p className="form-error" style={{ marginTop: 2 }}>{erros.nome}</p>}
                </>
              )}
            </div>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {editando && (
                <>
                  {/* O painel de chamados do cliente: todo projeto tem o dele,
                      e ele não se desliga. O chip é fixo - clicar abre o
                      painel numa aba nova, e o ícone ao lado copia o link para
                      mandar ao cliente. O botão de criar só aparece no projeto
                      que, por algum motivo, ainda não ganhou o link. */}
                  {tokenChamados && linkChamados ? (
                    <span className="ao-vivo-caixa">
                      <a className="ao-vivo ao-vivo-fixo" href={linkChamados}
                        target="_blank" rel="noopener noreferrer"
                        title="Abrir o painel de chamados do cliente numa aba nova"
                        aria-label="Abrir o painel de chamados do cliente numa aba nova">
                        <IconChamado size={13} />
                        <span className="ao-vivo-texto">Chamados</span>
                        <IconExternal size={11} />
                      </a>
                      <span className="ao-vivo-fio" aria-hidden="true" />
                      <button type="button" className="ao-vivo-icone"
                        title={copiadoChamados ? 'Link copiado' : 'Copiar o link do painel de chamados'}
                        aria-label="Copiar o link do painel de chamados"
                        onClick={() => void copiar(linkChamados, setCopiadoChamados,
                          'Copie o link do painel de chamados:')}>
                        {copiadoChamados ? <IconCheck size={13} /> : <IconLink size={13} />}
                      </button>
                    </span>
                  ) : (
                    <button type="button"
                      className={`secao-add${ligandoChamados ? ' publicando' : ''}`}
                      style={ligandoChamados ? undefined : { width: 30, height: 30 }}
                      disabled={ligandoChamados || somenteLeitura}
                      title="Criar o painel de chamados do cliente"
                      aria-label="Criar o painel de chamados do cliente"
                      onClick={() => void alternarChamados()}>
                      {ligandoChamados ? (
                        <>
                          <span className="dux-spinner sm na-cor" aria-hidden="true" />
                          <span aria-hidden="true">Criando</span>
                        </>
                      ) : <IconChamado size={15} />}
                    </button>
                  )}
                  <button type="button" className="secao-add" style={{ width: 30, height: 30 }}
                    title={copiado ? 'Link copiado' : 'Copiar link do projeto'}
                    aria-label="Copiar link para compartilhar o projeto"
                    onClick={() => void copiarLink()}>
                    {copiado ? <IconCheck size={15} /> : <IconLink size={15} />}
                  </button>
                </>
              )}
              {/* Fica fora do `editando`: o projeto novo também abre largo. */}
              <BotaoTelaCheia cheia={telaCheia} onAlternar={alternarTelaCheia} />
              <button className="admin-modal-close" aria-label="Fechar" onClick={fecharGravando}><IconX size={16} /></button>
            </span>
          </div>
          <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {somenteLeitura
              ? <ChipStatus status={r.status} />
              : (
                <PilulaDeStatus valor={r.status} rotulo="Status"
                  opcoes={STATUS_PROJETO.map(s => ({ chave: s, nome: s, cor: COR_STATUS[s] }))}
                  onEscolher={o => set('status', String(o.chave))} />
              )}
          </div>

          {editando && (
            <Abas
              valor={abaModal}
              onChange={setAbaModal}
              style={{ marginBottom: 0, marginTop: 6 }}
              opcoes={[
                { valor: 'geral', label: 'Geral' },
                { valor: 'tarefas', label: 'Tarefas' },
                { valor: 'reunioes', label: 'Reuniões' },
              ]}
            />
          )}
        </div>

        {/* A classe da animação vai no próprio corpo, e não num invólucro:
            `display: contents` num invólucro não gera caixa, e sem caixa não há
            o que animar - e uma caixa de verdade quebraria a rolagem daqui. A
            chave repete a entrada a cada aba, e de quebra devolve a rolagem ao
            topo, que é onde a aba nova começa. */}
        {/* O corpo não é mais um `fieldset` travado inteiro. Ele desligava tudo
            o que estivesse dentro, inclusive o que é leitura: quem só podia ver
            não conseguia abrir um chip de entrega, buscar, agrupar, ordenar nem
            trocar de visão. Ver um projeto é navegar por ele.
            Quem trava agora são os `fieldset` de campo, logo abaixo, e cada
            seção esconde os próprios botões de editar pelo `somenteLeitura`. */}
        {/* Na aba do quadro o corpo deixa de rolar e vira moldura: quem rola
            passa a ser cada coluna, como na tela de Tarefas. Sem isso o quadro
            tinha uma altura chutada e sobrava faixa morta embaixo dele. */}
        <div className={`admin-modal-body aba-painel${abaModal === 'tarefas' ? ' corpo-do-quadro' : ''}`}
          key={abaModal}>

          {editando && abaModal === 'tarefas' && (
            <TarefasDoProjeto
              projeto={editando}
              etapas={etapasTarefa}
              pessoas={pessoas}
              podeEditar={!somenteLeitura && podeEditarTarefa}
              onAbrir={onAbrirTarefa}
              // Sem entrega: é tarefa do projeto.
              onCriar={status => onCriarTarefa(editando, null, status)}
              onExcluir={onExcluirTarefa}
              onMover={onMoverTarefa}
              onFixarRecolhida={onFixarRecolhida} />
          )}

          {editando && abaModal === 'reunioes' && (
            <SecaoReunioes
              somenteLeitura={somenteLeitura}
              registros={editando.reunioes ?? []}
              pessoas={pessoas}
              equipe={editando.equipe}
              entregas={editando.entregas ?? []}
              focada={reuniaoFocada}
              onVincular={(reuniaoId, tipo, alvo, ligar) =>
                onVincularReuniao(reuniaoId, tipo, alvo, ligar)}
              // Clicar no chip volta para a aba Geral e abre a entrega: é lá
              // que a entrega mora, e o vínculo só vale se levar a ela.
              // O chip abre a entrega ali mesmo: etapa, andamento, tarefas e
            // as reuniões que trataram dela.
            onAbrirEntrega={id => {
              const e = (editando?.entregas ?? []).find(x => x.id === id);
              if (e) setEntregaAberta(e);
            }}
              salvando={salvando}
              onRegistrar={reg => onRegistrarReuniao(editando, reg)}
              onBuscarFireflies={onBuscarReunioesFireflies}
              onBuscarGravacao={onBuscarGravacaoFireflies}
          onBuscarTranscricao={onBuscarTranscricaoFireflies}
              onAnexarFireflies={ids => onAnexarReuniaoFireflies(editando, ids)}
              onExcluir={onExcluirReuniao}
            />
          )}

          <div style={{ display: abaModal === 'geral' ? 'block' : 'none' }}>

          {/* `fieldset` desabilitado, e não uma coleção de `disabled`
              espalhados: ele desliga todo controle de formulário que estiver
              dentro, inclusive os que forem acrescentados depois, e tira todos
              da ordem de tabulação de uma vez. */}
          <fieldset className="painel-leitura campos-travaveis" disabled={somenteLeitura}>

          <section>
            <p className="admin-section-title">Identificação</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Descrição</label>
                <textarea className="form-input" rows={2} value={r.descricao} readOnly={somenteLeitura}
                  onChange={e => set('descricao', e.target.value)}
                  placeholder="Em poucas linhas, do que se trata o projeto" />
              </div>
              <div className="form-group">
                <label className="form-label">Cliente *</label>
                <SelectSistema
                  valor={r.cliente_id}
                  onChange={v => set('cliente_id', v)}
                  placeholder="Escolher cliente"
                  opcoes={clientes.map(c => ({ valor: c.id, label: c.nome, logo: logoDoCliente(c.nome) }))}
                />
                {erros.cliente_id && <p className="form-error">{erros.cliente_id}</p>}
              </div>
              {/* Lado a lado, como as datas: são duas listas curtas de
                  classificação e ocupar uma linha cada desperdiçava altura. */}
              <div className="campos-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">Tipo *</label>
                  <SelectSistema
                    valor={r.tipo}
                    onChange={v => set('tipo', v)}
                    opcoes={[{ valor: '', label: 'Escolher tipo' }, ...TIPOS_PROJETO.map(t => ({ valor: t as string, label: t }))]}
                  />
                  {erros.tipo && <p className="form-error">{erros.tipo}</p>}
                </div>
                <div className="form-group">
                  <label className="form-label">Prioridade *</label>
                  <SelectSistema
                    valor={r.prioridade}
                    onChange={v => set('prioridade', v)}
                    opcoes={PRIORIDADES.map(x => ({
                      valor: x as string,
                      label: x,
                      icone: ICONE_PRIORIDADE[x]({ size: 15 }),
                      descricao: DESCRICAO_PRIORIDADE[x],
                    }))}
                  />
                  {erros.prioridade && <p className="form-error">{erros.prioridade}</p>}
                </div>
              </div>
              <CampoEndereco rotulo="Link de acesso" valor={r.link_portal}
                placeholder="https://portal.cliente.com.br/"
                dica="Endereço do que foi entregue."
                somenteLeitura={somenteLeitura} onChange={v => set('link_portal', v)} />
              <ChipsDeEndereco
                rotulo="Repositórios no GitHub"
                valores={r.repositorios}
                marca="github"
                teto={MAX_REPOSITORIOS}
                exemplo="https://github.com/sheeptechservices/portal-sheep"
                somenteLeitura={somenteLeitura}
                onChange={v => set('repositorios', v)} />
              <ChipsDeEndereco
                rotulo="Pastas no Drive"
                valores={r.drives}
                marca="drive"
                exemplo="https://drive.google.com/drive/folders/..."
                somenteLeitura={somenteLeitura}
                onChange={v => set('drives', v)} />
            </div>
          </section>

          </fieldset>

          {/* Os acessos logo abaixo do link: o endereço do que foi entregue e o
              login de quem entra nele são a mesma pergunta.

              Fora do `fieldset`, e só com projeto gravado: cada acesso grava
              sozinho, por ação própria, e não junto com o resto da ficha - a
              senha passa pela cifra do servidor, e não por este formulário. */}
          {editando && acessos && (
            <SecaoAcessos acessos={editando.acessos ?? []} somenteLeitura={somenteLeitura}
              acoes={acessos} />
          )}

          {/* O grupo do cliente no WhatsApp, avisado a cada chamado concluído.
              Grava sozinho, como os acessos, e só com projeto gravado. */}
          {editando && api && (
            <SecaoAvisoWhatsapp projetoId={editando.id} somenteLeitura={somenteLeitura} api={api} />
          )}

          {/* Quem do cliente entra no hub: o quadro só de ler e o painel de
              chamados com e-mail. Grava sozinho, como o aviso do WhatsApp. */}
          {editando && api && (
            <SecaoAcessoDoCliente projetoId={editando.id} somenteLeitura={somenteLeitura} api={api} />
          )}

          <fieldset className="painel-leitura campos-travaveis" disabled={somenteLeitura}>

          <section>
            <p className="admin-section-title">Prazo</p>
            <div className="campos-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Data de início *</label>
                <DatePicker compact allowPast disabled={somenteLeitura} value={r.data_inicio}
                  onChange={v => set('data_inicio', v)} error={erros.data_inicio} />
              </div>
              <div className="form-group">
                <label className="form-label">Fim previsto *</label>
                <DatePicker compact allowPast disabled={somenteLeitura} value={r.previsao_entrega}
                  onChange={v => set('previsao_entrega', v)} error={erros.previsao_entrega} />
              </div>
            </div>
          </section>

          <section>
            <SecaoEquipe titulo="Equipe *" pessoas={pessoas} valor={r.equipe}
              somenteLeitura={somenteLeitura} onChange={v => set('equipe', v)} />
            {erros.equipe && <p className="form-error" style={{ marginTop: 6 }}>{erros.equipe}</p>}
          </section>

          </fieldset>

          {/* Fora do `fieldset`: abrir uma entrega, ver a prova anexada, buscar,
              agrupar e trocar de visão é leitura, e continua valendo para quem
              só olha. O que edita, a seção esconde sozinha. */}
          <SecaoEntregas
            somenteLeitura={somenteLeitura}
            entregas={editando?.entregas ?? []}
            contatosFocais={editando?.contatos_focais ?? []}
            reunioes={editando?.reunioes ?? []}
            focada={entregaFocada}
            onVincular={onVincularReuniao}
            // O chip abre a reunião ali mesmo: gravação, índice e resumos.
            onAbrirReuniao={id => {
              const r = (editando?.reunioes ?? []).find(x => x.id === id);
              if (r) setReuniaoAberta(r);
            }}
            pendentes={r.entregas}
            tarefas={editando?.tarefas ?? []}
            onVerTarefasDaEntrega={onVerTarefasDaEntrega}
            // Sem projeto gravado não há entrega gravada, e a lista nem aparece.
            onCriarTarefa={(entregaId, status) =>
              editando && onCriarTarefa(editando, entregaId, status)}
            onAbrirTarefa={onAbrirTarefa}
            onExcluirTarefa={onExcluirTarefa}
            onMoverTarefa={onMoverTarefa}
            onFixarRecolhida={onFixarRecolhida}
            podeEditarTarefa={podeEditarTarefa}
            etapasTarefa={etapasTarefa}
            pessoas={pessoas}
            marcadores={marcadores}
            submarcadores={submarcadores}
            salvando={salvando}
            onSalvarEntrega={(dados, id) => onSalvarEntrega(editando!, dados, id)}
            onExcluirEntrega={onExcluirEntrega}
            onAlterarPendentes={v => set('entregas', v)}
            onSubirEvidencia={onSubirEvidencia}
            onBaixarEvidencia={onBaixarEvidencia}
            onVerEvidencia={onVerEvidencia}
            onAnexarNaEntrega={onAnexarNaEntrega}
            onRemoverAnexoDaEntrega={onRemoverAnexoDaEntrega}
            onVerAnexoDaEntrega={onVerAnexoDaEntrega}
            onBaixarAnexoDaEntrega={onBaixarAnexoDaEntrega}
          />

          <fieldset className="painel-leitura campos-travaveis" disabled={somenteLeitura}>

          <section>
            <p className="admin-section-title">Observações</p>
            <div className="form-group">
              <textarea className="form-input" rows={2} value={r.observacoes} readOnly={somenteLeitura}
                onChange={e => set('observacoes', e.target.value)}
                placeholder="Riscos, dependências, combinados" />
            </div>
          </section>

          <section>
            <div className="admin-section-head">
              <p className="admin-section-title">Anexos</p>
              {!somenteLeitura && (
                <button type="button" className="secao-add"
                  onClick={() => inputArquivo.current?.click()}
                  title={`Adicionar arquivo · máx. ${fmtTamanho(LIMITE_ANEXO)}`}
                  aria-label="Adicionar arquivo">
                  <IconPlus size={14} />
                </button>
              )}
            </div>
            <input ref={inputArquivo} type="file" multiple hidden
              onChange={e => void escolherArquivos(e.target.files)} />
            {erroAnexo && (
              <p style={{ fontSize: 11.5, color: '#B45309', margin: '0 0 8px' }}>{erroAnexo}</p>
            )}

            {jaAnexados.length === 0 && novos.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--gray2)', margin: 0 }}>Nenhum anexo.</p>
            ) : (
              // Agrupado por etiqueta, na ordem fixa de `ETIQUETAS`: a ordem por
              // chegada faria os grupos dançarem a cada arquivo novo.
              ETIQUETAS.map(et => {
                const salvos = jaAnexados.filter(a => a.etiqueta === et);
                const pendentes = novos
                  .map((a, i) => ({ a, i }))
                  .filter(({ a }) => a.etiqueta === et);
                const total = salvos.length + pendentes.length;
                if (total === 0) return null;
                return (
                  <div key={et} style={{ marginBottom: 12 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--gray2)',
                      textTransform: 'uppercase', letterSpacing: '.04em', margin: '0 0 6px' }}>
                      {et}<span style={{ marginLeft: 6, fontWeight: 600 }}>({total})</span>
                    </p>
                    <div className="admin-file-list">
                      {salvos.map(a => (
                        <LinhaAnexo key={a.id} nome={a.nome} tamanho={a.tamanho} tipo={a.tipo}
                          etiqueta={a.etiqueta} somenteLeitura={somenteLeitura}
                          onEtiqueta={v => {
                            setReetiquetados(r => ({ ...r, [a.id]: v }));
                            void onEtiquetar(a, v);
                          }}
                          onVer={() => onVerAnexo(a)}
                          onBaixar={() => onBaixarAnexo(a)}
                          onRemover={() => setRemovidos(p => [...p, a.id])} />
                      ))}
                      {pendentes.map(({ a, i }) => (
                        <LinhaAnexo key={`novo-${i}`} nome={a.nome} tamanho={a.tamanho} tipo={a.tipo}
                          etiqueta={a.etiqueta} somenteLeitura={somenteLeitura}
                          onEtiqueta={v => setNovos(p => p.map((x, j) => (j === i ? { ...x, etiqueta: v } : x)))}
                          onRemover={() => setNovos(p => p.filter((_, j) => j !== i))} />
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </section>

          </fieldset>

          </div>

        </div>

        {/* Mesmo rodapé do painel de tarefa: ações sobre a coisa inteira à
            esquerda, longe do botão que se aperta o tempo todo. */}
        <div className="painel-rodape">
          <span className="painel-rodape-lado">
            {editando && !somenteLeitura && (
              <button type="button" className="rodape-icone perigo"
                title="Excluir projeto" aria-label="Excluir projeto"
                disabled={salvando} onClick={() => onExcluir(editando)}>
                <IconTrash size={15} />
              </button>
            )}
          </span>
          {/* Sem Salvar: o projeto já está gravado. Fica o aviso do que está
              acontecendo e, em repouso, o que ainda falta preencher - dito uma
              vez, no lugar de sete campos vermelhos. */}
          {!somenteLeitura && (
            <span className="painel-estado" aria-live="polite">
              {!r.nome.trim() ? 'O projeto precisa de um nome'
                : salvando ? 'Gravando…'
                  : assinatura !== ultimoGravado.current ? 'Alterações não gravadas'
                    : pendencias.length > 0 ? `Falta preencher: ${pendencias.join(', ')}`
                      : ''}
            </span>
          )}
          <button type="button" className="delete-confirm-cancel" onClick={fecharGravando}>
            Fechar
          </button>
        </div>

      </div>

      {/* A reunião aberta pelo chip de uma entrega. Fora do painel porque é
          modal central: ela cobre a tela, e não a gaveta. */}
      {reuniaoAberta && (
        <ReuniaoModal
          reuniao={reuniaoAberta}
          buscarGravacao={onBuscarGravacaoFireflies}
          buscarTranscricao={onBuscarTranscricaoFireflies}
          onFechar={() => setReuniaoAberta(null)}
        />
      )}

      {entregaAberta && (() => {
        const Marca = ICONE_ENTREGA[entregaAberta.status] ?? IconMarcoPlanejado;
        const cor = COR_ENTREGA[entregaAberta.status] ?? 'var(--gray2)';
        const daEntrega = (editando?.tarefas ?? []).filter(t => entregasDa(t).includes(entregaAberta.id));
        return (
          <EntregaModal
            entrega={entregaAberta}
            contatos={editando?.contatos_focais ?? []}
            cor={cor}
            icone={<Marca size={14} />}
            avatares={entregaAberta.responsaveis.length > 0 ? (
              <>
                {entregaAberta.responsaveis.map(id => {
                  const p = pessoas.find(x => x.id === id);
                  return (
                    <span key={id} title={p?.nome ?? 'Usuário removido'}>
                      <Avatar nome={p?.nome ?? '?'} foto={p?.foto_url} size={20} />
                    </span>
                  );
                })}
              </>
            ) : undefined}
            tarefas={daEntrega.map(t => ({
              id: t.id,
              titulo: t.titulo,
              status: t.status,
              cor: etapasTarefa.find(x => x.nome === t.status)?.cor ?? 'var(--gray2)',
              feita: !!t.concluida_em,
            }))}
            reunioes={(editando?.reunioes ?? [])
              .filter(r => (r.entregas ?? []).includes(entregaAberta.id))
              .map(r => ({
                id: r.id, assunto: r.assunto, data: r.data, fireflies: !!r.fireflies_id,
              }))}
            // De uma para a outra sem passar pela lista: a entrega abre a
            // reunião, e a reunião abre a entrega.
            onAbrirReuniao={id => {
              const r = (editando?.reunioes ?? []).find(x => x.id === id);
              if (r) { setEntregaAberta(null); setReuniaoAberta(r); }
            }}
            onAbrirTarefa={id => {
              const t = (editando?.tarefas ?? []).find(x => x.id === id);
              if (t) { setEntregaAberta(null); onAbrirTarefa(t); }
            }}
            onFechar={() => setEntregaAberta(null)}
          />
        );
      })()}
    </div>,
    document.body,
  );
}

// ── Página ───────────────────────────────────────────────────────────────────

type Aba = 'geral' | 'planning';

/** O selo do projeto: a inicial na cor dele, a mesma do menu e do painel. */
function SeloDoProjeto({ p, tamanho = 28 }: { p: Projeto; tamanho?: number }) {
  return (
    <span className={`projeto-selo cor-projeto-${corDoProjeto(p.id)}`}
      style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.43 }}>
      {p.nome.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** O nome do projeto na lista: selo, nome e descricao, com a dica das
 *  entregas ao passar o mouse - a mesma do painel. */
function NomeDoProjeto({ p, fecha }: { p: Projeto; fecha: (st: string) => boolean }) {
  const { gatilho, dica } = useDicaRica<HTMLSpanElement>(
    () => <ConteudoDaDicaDoProjeto p={p} fecha={fecha} />, { largura: 320 });
  return (
    <span className="projeto-celula-nome" {...gatilho}>
      {dica}
      <SeloDoProjeto p={p} />
      <span className="projeto-celula-textos">
        <span className="projeto-celula-titulo">{p.nome}</span>
        <span className="projeto-celula-sub">
          {[p.codigo, p.descricao].filter(Boolean).join(' | ') || (p.cliente_nome ?? 'Sem descrição')}
        </span>
      </span>
    </span>
  );
}

/** O card do quadro de projetos: selo e nome, o cliente, a entrega da vez, o
 *  progresso que cresce ao entrar e o pe com a equipe e o prazo. A dica das
 *  entregas abre com o ponteiro em cima. */
function CartaoDoProjeto({ p, fecha, podeEditar, onAbrir }: {
  p: Projeto;
  fecha: (st: string) => boolean;
  podeEditar: boolean;
  onAbrir: () => void;
}) {
  const { gatilho, dica, aberta } = useDicaRica<HTMLDivElement>(
    () => <ConteudoDaDicaDoProjeto p={p} fecha={fecha} />, { largura: 320 });
  const atual = [...(p.entregas ?? [])].sort((a, b) => a.ordem - b.ordem)
    .find(e => e.status !== ENTREGA_VALIDADA && e.status !== ENTREGA_CANCELADA && e.status !== 'Entregue');
  const dias = diasPara(p.previsao_entrega);
  const vivo = p.status !== 'Concluído' && p.status !== 'Cancelado';
  const atrasado = dias !== null && dias < 0 && vivo;
  const pct = progressoDe(p);
  return (
    <div className={`kanban-card projeto-cartao cor-projeto-${corDoProjeto(p.id)}${aberta ? ' dica-aberta' : ''}`}
      onClick={onAbrir} style={{ cursor: podeEditar ? 'pointer' : 'default', position: 'relative' }}
      {...gatilho}>
      {dica}
      <div className="projeto-cartao-topo">
        <SeloDoProjeto p={p} tamanho={24} />
        <span className="projeto-cartao-nome">{p.nome}</span>
      </div>
      <p className="projeto-cartao-cliente">{[p.cliente_nome, p.codigo].filter(Boolean).join(' | ') || 'Sem cliente'}</p>
      {atual && (
        <p className="projeto-cartao-entrega">
          <span className="dica-legenda-ponto" style={{ background: COR_ENTREGA[atual.status] ?? 'var(--gray2)' }} />
          {atual.titulo}
        </p>
      )}
      <div className="projeto-cartao-progresso">
        <span className="projeto-trilho"><span className="projeto-barra" style={{ width: `${pct}%` }} /></span>
        <span className="projeto-pct"><ContaAnimada valor={`${pct}%`} /></span>
      </div>
      <div className="projeto-cartao-rodape">
        <span className="fileira-caras">
          {p.equipe.slice(0, 4).map(m => (
            <span key={m.id} className="fileira-cara" title={`${m.nome} - ${m.papel}`}>
              <Avatar nome={m.nome} foto={m.foto_url} size={20} />
            </span>
          ))}
          {p.equipe.length > 4 && <span className="fileira-cara fileira-mais">+{p.equipe.length - 4}</span>}
        </span>
        {p.previsao_entrega && (
          <span className={`projeto-cartao-prazo${atrasado ? ' atrasado' : ''}`}
            title={atrasado ? `${Math.abs(dias!)} dia(s) de atraso` : undefined}>
            <IconCalendario size={12} />
            {fmtData(p.previsao_entrega)}
          </span>
        )}
      </div>
    </div>
  );
}

export default function ProjetosPage({ token, onVerTarefasDaEntrega, abrir, onAbriu, onAbrirOportunidade, soFicha, onFechouFicha }: {
  token: string;
  /** Só a ficha, por cima de outra tela: ver o mesmo em TarefasPage. */
  soFicha?: boolean;
  /** A ficha fechou, ou o projeto não existe: a camada some. */
  onFechouFicha?: () => void;
  /** Leva à tela do Funil com a oportunidade aberta: é de lá que um card é
   *  mexido, e a folha do Funil na Planning só o mostra. */
  onAbrirOportunidade?: (id: string) => void;
  /** Entregue pelo painel: leva à tela de Tarefas já filtrada numa entrega. */
  onVerTarefasDaEntrega?: (projetoId: string, entregaId: number) => void;
  /** O projeto que a busca rápida escolheu. O `nonce` faz o mesmo projeto
   *  reabrir quando se busca por ele de novo depois de ter fechado a ficha.
   *
   *  `aba` e `reuniao` vêm do inbox, quando ele acaba de atrelar uma reunião:
   *  a ficha abre na aba de Reuniões, com aquela aberta. `entrega` vem da busca
   *  rápida: a ficha abre na lista de entregas, com ela aberta e realçada. */
  abrir?: { id: string; nonce: number; aba?: 'reunioes'; reuniao?: number; entrega?: number };
  onAbriu?: () => void;
}) {
  const { pode, usuario, onSessionExpired } = useAuth();
  const { toast } = useToast();

  /**
   * As abas que esta pessoa alcança, pela matriz de permissões.
   *
   * A Geral é a lista de projetos e a Planning é a reunião da semana: são
   * duas áreas, e nem todo mundo cuida das duas. Quem não tem nenhuma das duas
   * marcas fica com a Geral - a página já se abriu para ela, e uma tela sem aba
   * nenhuma seria uma porta que leva a lugar nenhum.
   */
  const abasVisiveis = useMemo(() => {
    const lista: { valor: Aba; label: string }[] = [];
    if (pode('projetos:geral')) lista.push({ valor: 'geral', label: 'Geral' });
    if (pode('projetos:planning')) lista.push({ valor: 'planning', label: 'Planning' });
    return lista.length ? lista : [{ valor: 'geral' as Aba, label: 'Geral' }];
  }, [pode]);

  // A aba mora fora da tela: o menu lateral acende e abre cada uma.
  const [aba, setAba] = useSubpagina<Aba>('projetos', () => abasVisiveis[0].valor);
  // A aba escolhida some quando a permissão muda debaixo de quem está olhando.
  useEffect(() => {
    if (!abasVisiveis.some(x => x.valor === aba)) setAba(abasVisiveis[0].valor);
  }, [abasVisiveis, aba]);
  const [projetos, setProjetos] = useState<Projeto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  /** As etapas de tarefa, de Configurações > Etapas. Só o relatório usa: é o
   *  seletor do modal e o destino de uma tarefa reaberta no quadro. */
  const [etapasTarefa, setEtapasTarefa] = useState<EtapaTarefa[]>([]);
  const [etiquetasTarefa, setEtiquetasTarefa] = useState<EtiquetaTarefa[]>([]);
  const [etiquetaPorPapel, setEtiquetaPorPapel] = useState(false);
  /** Tarefa aberta pelo quadro da semana, em rascunho: é o que o formulário
   *  compartilhado edita, e ele é o mesmo da tela de Tarefas. */
  const [rascunhoTarefa, setRascunhoTarefa] = useState<RascunhoTarefa | null>(null);
  /** Tarefa esperando confirmação para ser excluída, aberta pelo painel. */
  const [excluindoTarefa, setExcluindoTarefa] = useState<Tarefa | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState<{ editando: Projeto | null; base?: Rascunho } | null>(null);
  /** A ficha que a busca rápida pediu. Espera a lista chegar: o alvo pode
   *  aterrissar antes dela, e abrir uma ficha vazia seria pior do que esperar
   *  um instante. */
  const [alvoDaBusca, setAlvoDaBusca] = useState<string | null>(null);
  /** Com o que a ficha deve abrir, quando quem pediu sabe mais que o id: a aba
   *  e a reunião que o inbox acabou de atrelar. */
  const [aberturaPedida, setAberturaPedida] =
    useState<{ aba?: 'reunioes'; reuniao?: number; entrega?: number } | null>(null);
  /** O projeto que acabou de nascer do clique em "Novo projeto", enquanto o
   *  painel dele está aberto. A promessa existe porque a primeira gravação
   *  automática pode sair antes de o servidor dizer que id ele deu. */
  const nascendo = useRef<{ promessa: Promise<string | null>; id: string | null } | null>(null);
  /** Id recém-nascido esperando aparecer na listagem para o painel trocar de
   *  "novo" para "editando" - sem remontar, que o que já foi digitado fica. */
  const [idNascido, setIdNascido] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState<Projeto | null>(null);
  /** Arquivo aberto em prévia, sem sair do portal. `fonte` diz de onde buscar
   *  o conteúdo: anexo do projeto e evidência de entrega vivem em tabelas
   *  diferentes, com ações próprias. */
  const [previa, setPrevia] = useState<
    { fonte: 'anexo'; item: Arquivo }
    | { fonte: 'evidencia'; item: Evidencia }
    | { fonte: 'entrega_arquivo'; item: ArquivoDaEntrega }
    | null
  >(null);
  /** A segunda-feira da semana em foco na Planning. Uma data, e não um texto:
   *  andar de semana é somar sete dias, e o texto sai dela. */
  const [semanaDaPlanning, setSemanaDaPlanning] = useState(() => segundaDaSemana());
  const [view, setView] = useState<'quadro' | 'lista'>('lista');
  // A visão no endereço (`/projetos?visao=quadro`), na aba Geral, que é onde ela existe.
  useParametroNaRota('projetos', 'visao', view, v => setView(v === 'quadro' ? 'quadro' : 'lista'),
    { padrao: 'lista', ativo: aba === 'geral' });
  // A fileira de filtros mora recolhida no cabecalho do painel.
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [fStatus, setFStatus] = useState<string[]>([]);
  const [fCliente, setFCliente] = useState<string[]>([]);
  const [fGestor, setFGestor] = useState<string[]>([]);
  const [fTipo, setFTipo] = useState<string[]>([]);
  /** A busca da lista. Sempre à vista, como na tela de Tarefas e na página do
   *  cliente: com a casa inteira cadastrada, procurar um projeto é o primeiro
   *  gesto de quem abre a tela. */
  const [busca, setBusca] = useState('');

  const podeCriar = pode('projetos:criar');
  const podeEditar = pode('projetos:editar');
  /** Para onde volta uma tarefa reaberta no quadro da semana. */
  const etapaDeEntrada = etapasTarefa.find(e => Number(e.is_entrada) === 1)?.nome
    ?? etapasTarefa[0]?.nome ?? '';
  /** A etapa de conversão, para onde vai a tarefa marcada como feita. Vem de
   *  Configurações > Etapas: é a mesma que faz a entrega contar progresso. */
  const travaDaEtapa = useMemo(
    () => travaDeEtapas(etapasTarefa, projetos, usuario, PROJETO_GERAL), [etapasTarefa, projetos, usuario]);
  /** O que acabou de ser barrado: abre a caixa que diz quem pode mover. */
  const [barrado, setBarrado] = useState<Barrado | null>(null);
  const etapaDeConclusao = etapasTarefa.find(e => Number(e.is_conclusao) === 1)?.nome ?? '';


  const podeExcluir = pode('projetos:excluir');


  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`/api/admin-data${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { onSessionExpired(); return null; }
    return res.json();
  }, [token, onSessionExpired]);

  /** O resumo do Fireflies de cada reunião já lido, por id de reunião.
   *
   *  Ele não vem mais na listagem: é o item mais pesado que existe por lá - um
   *  terço de tudo - e só quem abre o projeto o lê. Como a listagem volta a
   *  cada reconciliação sem ele, o que já foi lido é reaplicado aqui, senão o
   *  resumo sumiria da tela na primeira ação seguinte. */
  const dadosRef = useRef(new Map<number, string>());
  const comOsResumos = useCallback((lista: Projeto[]) => (dadosRef.current.size === 0 ? lista
    : lista.map(p => ({
      ...p,
      reunioes: (p.reunioes ?? []).map(r => {
        const d = dadosRef.current.get(r.id);
        return d ? { ...r, dados: d } : r;
      }),
    }))), []);

  /** A carga inteira, com esqueleto. Só na entrada da tela: depois de uma ação
   *  quem recarrega é `recarregar`, sem trocar a tela pelo esqueleto. */
  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [p, u, e, tags] = await Promise.all([
        api('?action=projetos'),
        api('?action=usuarios_notificaveis'),
        api('?action=tarefa_status_configs'),
        api('?action=tarefa_etiquetas'),
      ]);
      setProjetos(comOsResumos(p?.projetos ?? []));
      setClientes(p?.clientes ?? []);
      setPessoas(u?.usuarios ?? []);
      setEtapasTarefa(e?.statuses ?? []);
      setEtiquetasTarefa(tags?.etiquetas ?? []);
      setEtiquetaPorPapel(!!tags?.porPapel);
    } catch {
      toast('error', 'Não foi possível carregar', 'A lista de projetos não veio. Tente de novo.');
    } finally {
      setCarregando(false);
    }
  }, [api, toast]);

  useEffect(() => { void carregar(); }, [carregar]);

  // As oportunidades da folha do Funil, pela mesma leitura do quadro do Funil.
  // Só com a Planning à vista e só para quem vê o funil: para os outros a aba
  // nem existe. Cada volta à Planning relê, porque o comercial anda entre uma
  // reunião e outra; enquanto relê, a folha mostra o que já tinha.
  const veFunil = pode('oportunidades:ver');
  const [funil, setFunil] = useState<FunilDaPlanning>({ carregando: true, etapas: [], oportunidades: [] });
  /** Qual das duas reuniões está na tela. Guardada no navegador de quem usa: o
   *  comercial abre a Planning no comercial, e o time de projetos, nos projetos. */
  const [secaoPlanning, setSecaoPlanning] = useState<SecaoDaPlanning>(() => {
    try {
      const guardada = localStorage.getItem('planning:secao');
      return guardada === 'comercial' ? guardada : 'projetos';
    } catch { return 'projetos'; }
  });
  const mudarSecaoPlanning = useCallback((s: SecaoDaPlanning) => {
    setSecaoPlanning(s);
    try { localStorage.setItem('planning:secao', s); } catch { /* sem armazenamento, só não lembra */ }
  }, []);
  useEffect(() => {
    // Só a ficha, por cima de outra tela: a Planning nem está à vista.
    if (soFicha || aba !== 'planning' || !veFunil) return;
    let vivo = true;
    setFunil(f => ({ ...f, carregando: true, erro: undefined }));
    api('?action=board')
      .then(r => {
        if (!vivo) return;
        if (!r || r.error) {
          setFunil(f => ({ ...f, carregando: false, erro: r?.error ?? 'O funil não veio. Tente de novo.' }));
          return;
        }
        setFunil({ carregando: false, etapas: r.statuses ?? [], oportunidades: r.submissions ?? [] });
      })
      .catch(() => { if (vivo) setFunil(f => ({ ...f, carregando: false, erro: 'O funil não veio. Tente de novo.' })); });
    return () => { vivo = false; };
  }, [aba, api, veFunil]);

  /**
   * A folha da Planning num arquivo de markdown, para dar de contexto a uma IA.
   *
   * Sai tudo o que a tela tem sobre o projeto: a ficha, as entregas e as
   * tarefas escolhidas - cada uma com descritivo, checklist e conversa. É o que alguém teria de abrir card por
   * card e copiar à mão.
   *
   * O checklist e a conversa não estão no quadro: eles descem numa chamada só
   * para todas as tarefas, como na tela de Tarefas. Falhando, o arquivo sai sem
   * eles em vez de não sair.
   */
  const exportarPlanning = useCallback(async (
    projeto: Projeto, tarefas: Tarefa[], etapasEscolhidas: string[],
  ) => {
    const ids = tarefas.map(t => t.id);
    const vazio = { comentarios: new Map<number, ComentarioExport[]>(), passos: new Map<number, SubtarefaExport[]>() };
    const detalhes = ids.length === 0 ? vazio : await (async () => {
      const [cs, ps] = await Promise.all([
        api(`?action=tarefas_comentarios&ids=${ids.join(',')}`).catch(() => null),
        api(`?action=tarefas_subtarefas&ids=${ids.join(',')}`).catch(() => null),
      ]);
      const comentarios = new Map<number, ComentarioExport[]>();
      for (const c of (cs?.comentarios ?? []) as any[]) {
        const id = Number(c.tarefa_id);
        const lista = comentarios.get(id) ?? [];
        lista.push({
          id: Number(c.id),
          pai: c.pai_id == null ? null : Number(c.pai_id),
          autor: String(c.usuario_nome ?? 'Alguém'),
          em: String(c.criado_em ?? ''),
          texto: String(c.texto ?? ''),
          resposta: c.pai_id != null,
          anexos: String(c.anexos ?? '').split('|').filter(Boolean),
        });
        comentarios.set(id, lista);
      }
      const passos = new Map<number, SubtarefaExport[]>();
      const linhasDe = new Map<number, any[]>();
      for (const x of (ps?.subtarefas ?? []) as any[]) {
        const id = Number(x.tarefa_id);
        linhasDe.set(id, [...(linhasDe.get(id) ?? []), x]);
      }
      for (const [id, linhas] of linhasDe) passos.set(id, passosEmOrdem(linhas));
      return { comentarios, passos };
    })();

    const nomeDe = (id: string) => pessoas.find(x => x.id === id)?.nome ?? id;
    const gestor = projeto.equipe.find(m => m.papel === 'Gestor');
    const entregas = projeto.entregas ?? [];
    const pacote: PacoteExport = {
      gerado_em: new Date(),
      filtro: `Planning · ${projeto.nome} · etapas: ${etapasEscolhidas.join(', ')}`,
      projetos: [{
        codigo: projeto.codigo ?? null,
        nome: projeto.nome,
        cliente: projeto.cliente_nome ?? null,
        descricao: projeto.descricao ?? null,
        status: projeto.status,
        prioridade: projeto.prioridade ?? null,
        gestor: gestor?.nome ?? null,
        data_inicio: projeto.data_inicio ?? null,
        previsao_entrega: projeto.previsao_entrega ?? null,
        equipe: projeto.equipe.map(m => ({ nome: m.nome, papel: m.papel })),
        entregas: entregas.map(e => ({
          titulo: e.titulo, status: e.status, prazo: e.prazo,
          marcador: e.marcador, submarcador: e.submarcador,
        })),
        tarefas: tarefas.map(t => ({
          titulo: t.titulo,
          descricao: t.descricao ?? null,
          status: t.status,
          prioridade: t.prioridade ?? null,
          complexidade: t.complexidade ?? null,
          responsavel_nome: (t.responsaveis ?? []).map(nomeDe).join(', ') || null,
          prazo: t.prazo ?? null,
          etiquetas: t.etiquetas ?? [],
          concluida_em: t.concluida_em ?? null,
          feita: t.status === etapaDeConclusao,
          entrega_titulo: entregas.find(e => e.id === t.entrega_id)?.titulo ?? null,
          subtarefas: detalhes.passos.get(t.id) ?? [],
          comentarios: detalhes.comentarios.get(t.id) ?? [],
        })),
      }],
    };
    exportarPacote('md', pacote);
    toast('success', 'Markdown baixado', `${projeto.nome}: ${tarefas.length} tarefas.`);
  }, [api, pessoas, etapaDeConclusao, toast]);

  /** Arruma a ordem das divisórias. Pinta na hora - a divisória já está no
   *  lugar novo quando o dedo sai do mouse - e desfaz se o servidor recusar. */
  const reordenarPlanning = useCallback((ids: string[]) => {
    const antes = projetos;
    const posicao = new Map(ids.map((id, i) => [id, i + 1]));
    setProjetos(ps => ps.map(p => (posicao.has(p.id) ? { ...p, planning_ordem: posicao.get(p.id)! } : p)));
    mudancasRef.current++;
    void api('', 'POST', { action: 'ordenar_planning', ids }).then(r => {
      if (!r?.error) return;
      setProjetos(antes);
      toast('error', 'Não foi possível mudar a ordem', r.error);
    });
  }, [api, projetos, toast]);

  // Abriu um projeto, chegam os resumos das reuniões dele - uma vez por
  // projeto, e não a cada recarregamento da listagem.
  const projetoAberto = form?.editando?.id ?? null;
  const pedidosRef = useRef(new Set<string>());
  useEffect(() => {
    if (!projetoAberto || pedidosRef.current.has(projetoAberto)) return;
    pedidosRef.current.add(projetoAberto);
    void (async () => {
      const r = await api(`?action=reunioes_dados&projeto_id=${encodeURIComponent(projetoAberto)}`);
      const vindos: { id: number; dados: string }[] = r?.dados ?? [];
      if (vindos.length === 0) return;
      for (const d of vindos) dadosRef.current.set(Number(d.id), String(d.dados));
      setProjetos(ps => comOsResumos(ps));
    })();
  }, [api, comOsResumos, projetoAberto]);

  /** Reconcilia a tela com o servidor depois de uma ação, sem esqueleto e sem
   *  prender ninguém: a mudança já foi pintada, isto só traz o que o servidor
   *  deduz sozinho - status e progresso da entrega, principalmente.
   *
   *  Puxa apenas a listagem: etapas, etiquetas e usuários não mudam por causa
   *  de uma tarefa arrastada, e refazer as quatro chamadas era metade da
   *  demora. */
  /** Conta as mudanças pintadas na tela. A resposta que sai daqui é uma foto do
   *  servidor no instante do pedido: se alguém mexeu enquanto ela vinha, ela já
   *  nasceu velha, e aplicá-la desfaria o gesto na cara da pessoa. */
  const mudancasRef = useRef(0);

  const recarregar = useCallback(async () => {
    const marca = mudancasRef.current;
    const p = await api('?action=projetos');
    if (marca !== mudancasRef.current) return;
    if (p?.projetos) { setProjetos(comOsResumos(p.projetos)); setClientes(p.clientes ?? []); }
  }, [api, comOsResumos]);

  // A aba fica aberta o dia inteiro, e o projeto muda pelas mãos de outras
  // pessoas. Sem isto o painel mostra o estado do momento em que foi aberto e
  // só se atualiza depois de uma ação sua. Volta a olhar a aba e ele se
  // reconcilia - sem esqueleto, que a tela já tem conteúdo.
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') void recarregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [recarregar]);

  /** Junta rajadas: arrastar três cards seguidos reconcilia uma vez, e não três
   *  vezes com a listagem inteira no meio do caminho. */
  const reconciliarRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconciliar = useCallback(() => {
    if (reconciliarRef.current) clearTimeout(reconciliarRef.current);
    reconciliarRef.current = setTimeout(() => {
      reconciliarRef.current = null;
      void recarregar();
    }, 450);
  }, [recarregar]);
  useEffect(() => () => {
    if (reconciliarRef.current) clearTimeout(reconciliarRef.current);
  }, []);

  /** Põe na tela a tarefa que acabou de nascer. O servidor devolve o id e a
   *  posição; o resto é o que a pessoa acabou de escrever. */
  const inserirTarefa = useCallback((nova: Tarefa) => {
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => (p.id !== nova.projeto_id
      ? p : { ...p, tarefas: [...(p.tarefas ?? []), nova] })));
  }, []);

  /** Pinta a mudança na tarefa antes de o servidor responder. */
  const pintarTarefa = useCallback((id: number, mudancas: Partial<Tarefa>) => {
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      tarefas: (p.tarefas ?? []).map(t => (t.id === id ? { ...t, ...mudancas } : t)),
    })));
  }, []);

  const etq = useMemo(() => indexarEtiquetas(etiquetasTarefa), [etiquetasTarefa]);

  /** Abre a tarefa do quadro no mesmo formulário da tela de Tarefas. */
  /** Exclui a tarefa aberta no painel. Some da tela na hora e volta se o
   *  servidor recusar - mesma regra do resto do relatório. */
  const excluirTarefa = useCallback(async (t: Tarefa) => {
    setExcluindoTarefa(null);
    setRascunhoTarefa(null);
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).filter(x => x.id !== t.id),
    })));
    const r = await api('', 'POST', { action: 'excluir_tarefa', id: t.id });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível excluir', r.error); return; }
    toast('success', 'Tarefa excluída');
    reconciliar();
  }, [api, projetos, reconciliar, toast]);

  /** Cópia da tarefa, a partir do relatório. Mesma regra da tela de Tarefas:
   *  igual em tudo, inclusive etapa e data de conclusão. */
  const duplicarTarefa = useCallback(async (t: Tarefa) => {
    // Numa etapa que não é desta pessoa, a cópia nasce na de entrada, aberta.
    const etapa = travaDaEtapa(t.projeto_id, t.status) ? etapaDeEntrada : t.status;
    const concluidaEm = etapa === t.status ? t.concluida_em : null;
    const r = await api('', 'POST', {
      action: 'salvar_tarefa',
      projeto_id: t.projeto_id, projetos: t.projetos ?? [t.projeto_id],
      entrega_id: t.entrega_id,
      titulo: `${t.titulo} (cópia)`, descricao: t.descricao,
      status: etapa, prioridade: t.prioridade, complexidade: t.complexidade ?? '',
      responsaveis: t.responsaveis, responsavel_id: t.responsavel_id, entregas: t.entregas,
      prazo: t.prazo, etiquetas: t.etiquetas,
      concluida_em: concluidaEm,
    });
    if (r?.error) { toast('error', 'Não foi possível duplicar', r.error); return; }
    // A cópia entra na lista com o id que o servidor acabou de devolver.
    if (r?.id) {
      inserirTarefa({
        ...t, id: Number(r.id), titulo: `${t.titulo} (cópia)`,
        status: etapa, concluida_em: concluidaEm,
        ordem: Number(r.ordem ?? t.ordem),
        criado_em: String(r.criado_em ?? new Date().toISOString()),
        comentarios: 0, anexos: 0,
      });
    }
    toast('success', 'Tarefa duplicada', etapa === t.status ? undefined : `A cópia nasceu em "${etapa}".`);
    reconciliar();
  }, [api, etapaDeEntrada, inserirTarefa, reconciliar, toast, travaDaEtapa]);

  /** A tarefa que acabou de nascer do "+" de uma entrega, enquanto o id não
   *  volta. A gravação automática do painel pode sair antes dele, e sem esta
   *  espera ela criaria uma segunda tarefa com o mesmo conteúdo. */
  const criandoTarefa = useRef<Promise<number | null> | null>(null);

  /** Cria a tarefa dentro da entrega e abre o painel dela na mesma batida. Ela
   *  nasce como na tela de Tarefas: título de partida, etapa de entrada e quem
   *  clicou como responsável. */
  /** Cria a tarefa já gravada e abre o painel dela. `entregaId` nulo é tarefa
   *  do projeto, sem entrega - o que a aba Tarefas cria. */
  const criarTarefaNoProjeto = useCallback((
    p: Projeto, entregaId: number | null, status?: string, prazo?: string | null,
  ) => {
    const trava = status && status !== etapaDeEntrada ? travaDaEtapa(p.id, status) : null;
    if (trava) { setBarrado({ travas: [trava], titulo: `Você não cria em "${trava.etapa}"` }); return; }
    const base: RascunhoTarefa = {
      projeto_id: p.id, entrega_id: entregaId == null ? '' : String(entregaId), titulo: TITULO_PADRAO,
      descricao: '', status: status || etapaDeEntrada, prioridade: PRIORIDADE_PADRAO,
      // O prazo vem da coluna da Planning em que o mais foi clicado: a tarefa
      // nasce no dia em que a sala a pôs, e o painel abre com ele preenchido.
      responsaveis: usuario?.id ? [usuario.id] : [], prazo: prazo ?? '', etiquetas: [],
    };
    setRascunhoTarefa(base);
    criandoTarefa.current = api('', 'POST', {
      action: 'salvar_tarefa', ...base, entrega_id: entregaId ?? '',
    }).then(r => {
      if (r?.error) { toast('error', 'Não foi possível criar', r.error); return null; }
      const id = Number(r.id);
      inserirTarefa(tarefaGravada(base, r, pessoas));
      // O id chega depois da abertura: sem ele no rascunho, a gravação seguinte
      // criaria outra tarefa.
      setRascunhoTarefa(f => (f && !f.id ? { ...f, id } : f));
      reconciliar();
      return id;
    });
  }, [api, etapaDeEntrada, inserirTarefa, pessoas, reconciliar, toast, travaDaEtapa, usuario]);

  const abrirTarefa = useCallback((t: Tarefa) => setRascunhoTarefa({
    id: t.id, projeto_id: t.projeto_id,
    projetos: (t.projetos ?? []).filter(id => id !== t.projeto_id),
    entrega_id: t.entrega_id ? String(t.entrega_id) : '',
    entregas: entregasDa(t).slice(1).map(String),
    titulo: t.titulo, descricao: t.descricao ?? '', status: t.status,
    prioridade: t.prioridade ?? PRIORIDADE_PADRAO, complexidade: t.complexidade ?? '',
    responsaveis: t.responsaveis ?? [],
    prazo: t.prazo ?? '', etiquetas: t.etiquetas,
  }), []);

  /** Quantas vezes uma tarefa tomou o lugar de outra na ficha aberta. */
  const [vezDaTarefa, setVezDaTarefa] = useState(0);
  /** Abre a tarefa relacionada no lugar da que está aberta. Aqui todas as
   *  tarefas já vieram na carga, então não há o que pedir ao servidor. */
  const abrirRelacionada = useCallback((id: number) => {
    const t = projetos.flatMap(p => p.tarefas ?? []).find(x => x.id === id);
    if (!t) {
      toast('error', 'Tarefa não encontrada', 'Ela foi excluída, ou é de um projeto que você não vê.');
      return;
    }
    setVezDaTarefa(n => n + 1);
    abrirTarefa(t);
  }, [projetos, abrirTarefa, toast]);
  // Fechou de vez: a próxima abre com a entrada de sempre.
  useEffect(() => { if (!rascunhoTarefa) setVezDaTarefa(0); }, [rascunhoTarefa]);

  /** Grava o rascunho inteiro, como faz a tela de Tarefas. Diferente do arraste
   *  no quadro, aqui a pessoa apertou "Salvar": vale o formulário todo. */
  /** Devolve `false` quando não gravou - o painel precisa saber para não dar a
   *  alteração por gravada. */
  const salvarRascunho = useCallback(async (rascunho: RascunhoTarefa): Promise<boolean> => {
    if (!rascunho.titulo.trim()) { toast('error', 'Falta o título', 'A tarefa precisa de um título.'); return false; }
    // Rascunho sem id com uma criação em curso: espera o id e grava por cima,
    // em vez de criar uma segunda tarefa com o mesmo conteúdo.
    const jaCriada = !rascunho.id && criandoTarefa.current ? await criandoTarefa.current : null;
    const r = jaCriada ? { ...rascunho, id: jaCriada } : rascunho;
    // O painel não fecha ao gravar: quem está escrevendo continua escrevendo, e
    // a gravação acontece por baixo. A mudança já aparece na lista; se o
    // servidor recusar, ela volta ao que era.
    const antes = projetos;
    if (r.id) {
      const dono = pessoas.find(x => x.id === r.responsaveis[0]);
      pintarTarefa(r.id, {
        titulo: r.titulo, descricao: r.descricao, status: r.status,
        prioridade: r.prioridade, prazo: r.prazo || null, etiquetas: r.etiquetas,
        entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
        entregas: entregasDoRascunho(r),
        responsaveis: r.responsaveis,
        responsavel_id: r.responsaveis[0] ?? null,
        responsavel_nome: dono?.nome ?? null,
        responsavel_foto: dono?.foto_url ?? null,
      });
    }
    setSalvando(true);
    const resposta = await api('', 'POST', {
      action: 'salvar_tarefa', ...r,
      entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
    }).finally(() => setSalvando(false));
    if (resposta?.error) {
      setProjetos(antes);
      toast('error', 'Não foi possível salvar', resposta.error);
      return false;
    }
    // A regra de uma etiqueta pode ter mudado a etapa e o responsável na
    // gravação. O servidor devolve os dois, e a tela repinta com o que de fato
    // ficou - senão o card mostraria o que foi pedido, e não o que valeu.
    if (r.id) {
      const dono = pessoas.find(x => x.id === resposta?.responsavel_id);
      pintarTarefa(r.id, {
        status: String(resposta?.status ?? r.status),
        responsavel_id: resposta?.responsavel_id ?? null,
        responsavel_nome: dono?.nome ?? null,
        responsavel_foto: dono?.foto_url ?? null,
      });
    }
    // Tarefa nova: o id nasce lá, então ela só entra na lista agora - mas com o
    // que a tela já tem em mãos, e não com a listagem inteira de volta.
    if (!r.id && resposta?.id) {
      inserirTarefa(tarefaGravada(r, resposta, pessoas));
      // O painel continua aberto e passa a editar a tarefa que acabou de
      // nascer: sem o id, a gravação seguinte criaria outra.
      setRascunhoTarefa(f => (f && !f.id ? { ...f, id: Number(resposta.id) } : f));
      toast('success', 'Tarefa criada');
    }
    if (r.comentario_etiqueta) setRascunhoTarefa(f => (f ? { ...f, comentario_etiqueta: '' } : f));
    reconciliar();
    return true;
  }, [api, inserirTarefa, pessoas, pintarTarefa, projetos, reconciliar, toast]);
  /** Grava uma mudança pontual numa tarefa, a partir do relatório. Manda a
   *  tarefa inteira e sobrescreve o que mudou: a ação do servidor grava todos
   *  os campos, e um corpo parcial apagaria o resto. */
  const salvarTarefa = useCallback(async (t: Tarefa, mudancas: Record<string, unknown>): Promise<boolean> => {
    // Pinta antes de perguntar: arrastar um card tem de responder no gesto, e
    // o servidor não decide nada aqui que a tela não saiba prever. O nome do
    // responsável anda junto do id, senão o card mostraria a foto antiga.
    const naTela: Partial<Tarefa> = { ...mudancas } as Partial<Tarefa>;
    if ('responsavel_id' in mudancas) {
      const dono = pessoas.find(x => x.id === mudancas.responsavel_id);
      naTela.responsavel_nome = dono?.nome ?? null;
      naTela.responsavel_foto = dono?.foto_url ?? null;
    }
    pintarTarefa(t.id, naTela);

    const r = await api('', 'POST', {
      action: 'salvar_tarefa',
      id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status,
      // A lista inteira de donos: só com o primeiro, arrastar o card tirava os
      // outros da tarefa.
      prioridade: t.prioridade, responsaveis: t.responsaveis ?? [],
      prazo: t.prazo, etiquetas: t.etiquetas, concluida_em: t.concluida_em,
      ...mudancas,
    });
    if (!r || r.error) {
      pintarTarefa(t.id, t);  // desfaz: a tela volta ao que era antes do gesto
      toast('error', 'Não foi possível salvar', r?.error ?? 'O servidor não respondeu. Tente de novo.');
      return false;
    }
    // Status e progresso da entrega o servidor deduz das tarefas; é o que a
    // reconciliação vem buscar, já com a tela pintada.
    reconciliar();
    return true;
  }, [api, pessoas, pintarTarefa, reconciliar, toast]);

  /** Marca ou desmarca a etapa como recolhida por padrão, direto do quadro da
   *  entrega. É a mesma marca da tela de Tarefas - a etapa vale para o quadro
   *  todo, e não para esta entrega. Pinta na hora e grava: esperar a resposta
   *  para a coluna reagir faria o botão parecer travado. */
  const fixarEtapaRecolhida = useCallback(async (etapaId: number) => {
    const virar = (es: EtapaTarefa[]) => es.map(e => (e.id === etapaId
      ? { ...e, always_collapsed: e.always_collapsed ? 0 : 1 } : e));
    setEtapasTarefa(virar);
    const r = await api('', 'POST', { action: 'toggle_collapsed_tarefa_status', id: etapaId });
    if (r?.error) {
      setEtapasTarefa(virar);
      toast('error', 'Não foi possível mudar a etapa', r.error);
    }
  }, [api, toast]);

  /** Arrastou o card de uma coluna para outra dentro da entrega. Cair na etapa
   *  de conversão conclui a tarefa, e sair dela reabre: é a mesma regra do
   *  quadro grande, e um card em "Concluída" que não contasse como concluída
   *  faria a entrega mentir sobre o próprio progresso. */
  const moverTarefaDeEtapa = useCallback((t: Tarefa, status: string) => {
    const trava = travaDaEtapa(t.projeto_id, status);
    if (trava) { setBarrado({ travas: [trava] }); return; }
    const mudancas: Record<string, unknown> = { status };
    if (etapaDeConclusao && status === etapaDeConclusao && !t.concluida_em) {
      mudancas.concluida_em = new Date().toISOString();
    }
    if (etapaDeConclusao && status !== etapaDeConclusao && t.concluida_em) {
      mudancas.concluida_em = null;
    }
    void salvarTarefa(t, mudancas);
  }, [etapaDeConclusao, salvarTarefa, travaDaEtapa]);

  /** O mesmo campo em várias tarefas, a partir da barra de seleção de um
   *  quadro. Cada uma passa pela gravação de uma tarefa sozinha - pinta antes e
   *  volta se recusada -, todas ao mesmo tempo. A que já está como pedido não
   *  vai ao servidor. */
  const alterarTarefas = useCallback(async (
    ts: Tarefa[], campos: Record<string, unknown>, feito: (n: number) => string,
  ) => {
    const chaves = Object.keys(campos);
    const pedidas = ts.filter(t => chaves.some(k =>
      JSON.stringify((t as unknown as Record<string, unknown>)[k] ?? null) !== JSON.stringify(campos[k] ?? null)));
    // As que o papel da pessoa não deixa ir ficam onde estão, com um aviso só.
    const travaDe = (t: Tarefa) =>
      (typeof campos.status === 'string' ? travaDaEtapa(t.projeto_id, campos.status) : null);
    const travas = pedidas.flatMap(t => travaDe(t) ?? []);
    const alvo = pedidas.filter(t => !travaDe(t));
    if (travas.length) {
      setBarrado({ travas, titulo: alvo.length ? `${travas.length} de ${pedidas.length} não mudaram` : undefined });
    }
    if (alvo.length === 0) return;
    const certas = await Promise.all(alvo.map(t => {
      const mudancas: Record<string, unknown> = { ...campos };
      // A mesma regra do arraste de um card: cair na etapa de conversão
      // conclui, e sair dela reabre.
      if (typeof campos.status === 'string' && etapaDeConclusao) {
        if (campos.status === etapaDeConclusao && !t.concluida_em) mudancas.concluida_em = new Date().toISOString();
        if (campos.status !== etapaDeConclusao && t.concluida_em) mudancas.concluida_em = null;
      }
      return salvarTarefa(t, mudancas);
    }));
    const n = certas.filter(Boolean).length;
    if (n > 0) toast('success', feito(n));
  }, [etapaDeConclusao, salvarTarefa, toast, travaDaEtapa]);

  /** O mesmo gesto em várias tarefas, com o valor de cada uma calculado a
   *  partir dela. A que não muda não vai ao servidor. */
  const alterarCadaTarefa = useCallback(async (
    ts: Tarefa[], calcular: (t: Tarefa) => Record<string, unknown>, feito: (n: number) => string,
  ) => {
    const pares = ts.map(t => [t, calcular(t)] as const).filter(([t, c]) => Object.keys(c).some(k =>
      JSON.stringify((t as unknown as Record<string, unknown>)[k] ?? null) !== JSON.stringify(c[k] ?? null)));
    if (pares.length === 0) return;
    const certas = await Promise.all(pares.map(([t, c]) => salvarTarefa(t, c)));
    const n = certas.filter(Boolean).length;
    if (n > 0) toast('success', feito(n));
  }, [salvarTarefa, toast]);

  /** As tarefas à espera da confirmação de exclusão em lote. */
  const [excluindoVarias, setExcluindoVarias] = useState<Tarefa[] | null>(null);

  const excluirTarefas = useCallback(async (ts: Tarefa[]) => {
    setExcluindoVarias(null);
    if (ts.length === 0) return;
    const ids = new Set(ts.map(t => t.id));
    // A tarefa aberta numa das apagadas fecha junto, como no excluir de uma.
    setRascunhoTarefa(r => (r?.id != null && ids.has(r.id) ? null : r));
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).filter(x => !ids.has(x.id)),
    })));
    const respostas = await Promise.all(ts.map(t =>
      api('', 'POST', { action: 'excluir_tarefa', id: t.id }).catch(() => null)));
    const falhas = new Set(ts.filter((_, i) => !respostas[i] || respostas[i].error).map(t => t.id));
    if (falhas.size > 0) {
      // As recusadas voltam para o projeto de onde saíram; as outras já foram.
      setProjetos(ps => ps.map(p => {
        const original = antes.find(a => a.id === p.id)?.tarefas ?? [];
        const voltam = original.filter(t => falhas.has(t.id) && !(p.tarefas ?? []).some(x => x.id === t.id));
        return voltam.length ? { ...p, tarefas: [...(p.tarefas ?? []), ...voltam] } : p;
      }));
      toast('error',
        falhas.size === ts.length ? 'Nada foi excluído' : `${falhas.size} de ${ts.length} não foram excluídas`,
        respostas.find(r => r?.error)?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = ts.length - falhas.size;
    if (certas > 0) toast('success', certas === 1 ? 'Tarefa excluída' : `${certas} tarefas excluídas`);
    reconciliar();
  }, [api, projetos, reconciliar, toast]);

  const acoesEmMassa = useMemo<AcoesEmMassa>(() => ({
    podeEditar: pode('tarefas:editar'),
    podeExcluir: pode('tarefas:excluir'),
    ocupado: !!rascunhoTarefa || !!excluindoTarefa || !!excluindoVarias || !!barrado,
    alterar: (ts, campos, feito) => void alterarTarefas(ts, campos, feito),
    alterarCada: (ts, calcular, feito) => void alterarCadaTarefa(ts, calcular, feito),
    excluir: ts => setExcluindoVarias(ts),
    duplicar: t => void duplicarTarefa(t),
    travaDaEtapa,
  }), [travaDaEtapa, barrado, duplicarTarefa, pode, rascunhoTarefa, excluindoTarefa, excluindoVarias, alterarTarefas, alterarCadaTarefa]);

  // A ficha no endereço (`/projetos/<id>`): o link abre pelo mesmo caminho da
  // busca, esperando a lista; o voltar do navegador fecha. Fechar pelo voltar
  // não apaga o projeto novo: quem voltou não desistiu de nada.
  useFichaNaRota('projetos', form?.editando?.id ?? null, id => setAlvoDaBusca(id), () => void fecharProjeto(false));
  // A tarefa aberta por cima da ficha (`?tarefa=996`): é passo no histórico, e
  // o voltar fecha só ela, deixando o projeto aberto embaixo.
  useParametroNaRota('projetos', 'tarefa', rascunhoTarefa?.id != null ? String(rascunhoTarefa.id) : null, v => {
    if (!v) { setRascunhoTarefa(null); return; }
    const t = projetos.flatMap(x => x.tarefas ?? []).find(x => String(x.id) === v);
    if (t) abrirTarefa(t);
  }, { passo: true, ativo: !!form?.editando });

  /** Abre o painel na mesma batida do clique e cria o projeto atrás dele. Não
   *  há mais "Criar projeto": esperar a ida ao servidor para só então mostrar o
   *  formulário é o que fazia a criação parecer lenta. */
  function novoProjeto() {
    const base = rascunhoDePartida(usuario?.id, pessoas);
    setForm({ editando: null, base });
    const promessa = api('', 'POST', { action: 'create_projeto', ...base }).then(r => {
      if (r?.error) { toast('error', 'Não foi possível criar', r.error); return null; }
      const id = String(r.id);
      if (nascendo.current) nascendo.current.id = id;
      setIdNascido(id);
      void recarregar();
      return id;
    });
    nascendo.current = { promessa, id: null };
  }

  // O id chega depois da abertura. Quando o projeto aparece na listagem, o
  // painel troca de "novo" para "editando" no lugar, sem remontar: o que já foi
  // digitado continua lá, e as entregas, as reuniões e a publicação
  // passam a existir.
  useEffect(() => {
    if (!idNascido) return;
    const p = projetos.find(x => x.id === idNascido);
    if (!p) return;
    setIdNascido(null);
    setForm(f => (f && !f.editando ? { ...f, editando: p } : f));
  }, [idNascido, projetos]);

  // O alvo da busca rápida chega antes da listagem: a página acabou de montar,
  // e os projetos ainda estão vindo. Guardar o id e esperar é o que faz a ficha
  // abrir com o projeto dentro, em vez de abrir vazia e piscar depois.
  useEffect(() => {
    if (!abrir) return;
    setAlvoDaBusca(abrir.id);
    setAberturaPedida(abrir.aba || abrir.reuniao || abrir.entrega
      ? { aba: abrir.aba, reuniao: abrir.reuniao, entrega: abrir.entrega } : null);
    // Vindo com reunião, a listagem que está na tela é de antes de ela existir:
    // a ficha abriria sem a reunião que o clique acabou de criar. Recarregar
    // aqui, e só aqui, evita pagar a leitura inteira em toda abertura de ficha.
    if (abrir.reuniao) void carregar();
  }, [abrir?.nonce]);

  useEffect(() => {
    if (!alvoDaBusca) return;
    // O código também serve (`/projetos/SHP-001`), como servia no link antigo.
    const p = projetos.find(x => x.id === alvoDaBusca) ?? projetos.find(x => x.codigo === alvoDaBusca);
    if (!p) {
      // A lista chegou e o projeto não está nela: link de projeto excluído, ou
      // de um que esta pessoa não enxerga. Esperar calado deixaria a tela parada.
      if (!carregando && projetos.length > 0 && (soFicha || rotaAtual().item === alvoDaBusca)) {
        setAlvoDaBusca(null);
        esquecerFicha('projetos');
        toast('error', 'Projeto não encontrado', 'O link aponta para um projeto que não existe mais ou que você não pode ver.');
        if (soFicha) onFechouFicha?.();
      }
      return;
    }
    // Aberto pelo código, o endereço passa a dizer o id: é ele que a ficha escreve.
    if (p.id !== alvoDaBusca && rotaAtual().item === alvoDaBusca) navegar({ ...lerRota(), item: p.id }, 'replace');
    // Com reunião pedida, a ficha só abre quando ela já está na lista - do
    // contrário a aba de Reuniões abriria sem a reunião do clique, e o "espere
    // um instante" viraria "não aconteceu nada".
    if (aberturaPedida?.reuniao && !(p.reunioes ?? []).some(r => r.id === aberturaPedida.reuniao)) return;
    setAlvoDaBusca(null);
    // Só troca quando precisa: gravar a aba que já está na tela poria um
    // `/geral` à toa no endereço.
    // Por cima de outra tela, a aba da tela de Projetos fica como estava.
    if (!soFicha && aba !== 'geral') setAba('geral');
    setForm({ editando: p });
    onAbriu?.();
  }, [alvoDaBusca, projetos, aberturaPedida]);

  // Só a ficha: quando ela fecha, a camada inteira vai junto.
  const fichaJaAbriu = useRef(false);
  useEffect(() => {
    if (!soFicha) return;
    if (form) { fichaJaAbriu.current = true; return; }
    if (fichaJaAbriu.current) onFechouFicha?.();
  }, [form, soFicha]);

  /** Fecha o painel. O projeto que ninguém tocou não fica: abrir e desistir não
   *  deveria deixar "Projeto sem nome" no quadro da casa. Qualquer alteração,
   *  por menor que seja, já o torna trabalho de alguém - e aí ele permanece. */
  async function fecharProjeto(intacto: boolean) {
    setForm(null);
    // O pedido de abertura vale para a ficha que acabou de fechar, e nao para a
    // proxima: sem zerar, reabrir qualquer projeto cairia na aba de Reunioes.
    setAberturaPedida(null);
    const novo = nascendo.current;
    nascendo.current = null;
    if (!novo || !intacto) return;
    // Fechou antes de o id chegar: espera, senão o projeto nasceria logo depois
    // e ficaria no quadro justamente por ter sido abandonado.
    const id = novo.id ?? await novo.promessa;
    if (!id) return;
    mudancasRef.current++;
    setProjetos(ps => ps.filter(p => p.id !== id));
    await api('', 'POST', { action: 'delete_projeto', id });
  }

  /** Grava o projeto aberto. Chamada pelo próprio painel a cada pausa na
   *  digitação: não fecha nada, não comemora nada e não prende ninguém - o
   *  gesto já foi pintado, e o que sai daqui é só o banco acompanhando.
   *
   *  `progresso` e `entregas` não vão junto de propósito: o progresso é deduzido
   *  no servidor, e mandar o número do rascunho o devolveria velho; as entregas
   *  já viraram linhas do projeto no instante em que ele nasceu. */
  async function salvar(r: Rascunho, anexos: AnexoPendente[], removidos: number[]) {
    const novo = nascendo.current;
    let alvo = form?.editando?.id ?? novo?.id ?? (novo ? await novo.promessa : null);
    if (!alvo) {
      // A criação do clique não vingou - a rede caiu, o servidor recusou. Perder
      // o que está sendo escrito seria o pior desfecho de um painel que grava
      // sozinho, então a criação acontece agora, com o que já está na tela.
      const resp = await api('', 'POST', {
        action: 'create_projeto', ...r,
        entregas: r.entregas.length > 0 ? r.entregas : entregasDePartida(),
      });
      if (resp?.error || !resp?.id) {
        toast('error', 'Não foi possível salvar', resp?.error ?? 'Tente de novo em instantes.');
        return;
      }
      alvo = String(resp.id);
      nascendo.current = { promessa: Promise.resolve(alvo), id: alvo };
      setIdNascido(alvo);
      // O que acabou de ser criado já leva tudo o que estava na tela: seguir
      // para o update logo em seguida seria gravar duas vezes a mesma coisa.
      await recarregar();
      return;
    }
    const { entregas: _entregas, progresso: _progresso, ...campos } = r;
    setSalvando(true);
    try {
      const resposta = await api('', 'POST', { action: 'update_projeto', id: alvo, ...campos });
      if (resposta?.error) { toast('error', 'Não foi possível salvar', resposta.error); return; }
      // Os anexos vão juntos. Um de cada vez, três arquivos custavam três idas
      // e voltas em fila, com o formulário parado na tela o tempo todo.
      if (anexos.length > 0 || removidos.length > 0) {
        await Promise.all([
          ...removidos.map(id => api('', 'POST', { action: 'delete_projeto_arquivo', id })),
          ...anexos.map(a => api('', 'POST', { action: 'add_projeto_arquivo', projeto_id: alvo, ...a })),
        ]);
      }
      mudancasRef.current++;
      // A lista atrás do painel acompanha na hora: ver o nome antigo no cartão
      // de trás é justamente o atraso que esta mudança veio tirar.
      const cliente = clientes.find(c => c.id === campos.cliente_id);
      setProjetos(ps => ps.map(p => (p.id === alvo ? {
        ...p,
        nome: campos.nome, descricao: campos.descricao,
        cliente_id: campos.cliente_id || null, cliente_nome: cliente?.nome ?? null,
        tipo: campos.tipo || null, status: campos.status, prioridade: campos.prioridade,
        data_inicio: campos.data_inicio || null,
        previsao_entrega: campos.previsao_entrega || null,
        observacoes: campos.observacoes, repositorios: campos.repositorios,
        drives: campos.drives, link_portal: campos.link_portal,
      } : p)));
      reconciliar();
    } finally {
      setSalvando(false);
    }
  }


  async function alternarChamadosDoProjeto(p: Projeto, ligar: boolean) {
    const r = await api('', 'POST', {
      action: ligar ? 'ativar_chamados_projeto' : 'desativar_chamados_projeto', id: p.id,
    });
    if (r?.error) {
      toast('error', ligar ? 'Não foi possível criar o painel' : 'Não foi possível desligar o painel', r.error);
      return undefined;
    }
    const token: string | null = r?.token ?? null;
    mudancasRef.current++;
    setProjetos(ps => ps.map(x => (x.id === p.id ? { ...x, chamados_token: token } : x)));
    toast('success', ligar ? 'Painel de chamados criado' : 'Painel de chamados desligado',
      ligar ? 'O link foi copiado para a área de transferência.' : 'O link antigo deixou de funcionar.');
    return token;
  }

  async function salvarEntrega(p: Projeto, dados: EntregaPendente, id?: number) {
    // Entrega que já existe muda na tela primeiro: trocar o status de uma linha
    // é o gesto mais repetido do painel, e ele esperava a listagem inteira
    // voltar do servidor para mudar de cor. Entrega nova não dá para adiantar -
    // o id nasce lá.
    const antes = id ? p.entregas.find(e => e.id === id) : null;
    // O contato vai para o projeto, e não para a linha da entrega.
    const { contatos_focais: contatosNovos, ...daEntrega } = dados;
    const contatosAntes = p.contatos_focais ?? [];
    if (contatosNovos?.length) {
      const mexidos = new Set(contatosNovos.map(c => chaveDoNome(c.nome)));
      mudancasRef.current++;
      setProjetos(ps => ps.map(x => (x.id !== p.id ? x : {
        ...x,
        contatos_focais: [
          ...(x.contatos_focais ?? []).filter(c => !mexidos.has(chaveDoNome(c.nome))),
          ...contatosNovos.filter(c => c.whatsapp || c.email),
        ],
      })));
    }
    if (antes) {
      mudancasRef.current++;
      setProjetos(ps => ps.map(x => (x.id !== p.id ? x : {
        ...x,
        entregas: x.entregas.map(e => (e.id === id ? { ...e, ...daEntrega } as Entrega : e)),
      })));
    }
    const r = await api('', 'POST', { action: 'salvar_entrega', projeto_id: p.id, id, ...dados });
    if (r?.error) {
      setProjetos(ps => ps.map(x => (x.id !== p.id ? x : {
        ...x,
        contatos_focais: contatosAntes,
        entregas: antes ? x.entregas.map(e => (e.id === id ? antes : e)) : x.entregas,
      })));
      toast('error', 'Não deu', r.error);
      return;
    }
    // Entrega nova entra na lista com o id que acabou de voltar. O que ela
    // ainda não tem - contagem de tarefas e progresso - nasce zerado, que é o
    // que uma entrega recém-criada de fato tem.
    if (!id && r?.id) {
      mudancasRef.current++;
      const nova: Entrega = {
        ...daEntrega, id: Number(r.id), projeto_id: p.id,
        descricao: dados.descricao || null,
        marcador: dados.marcador || null,
        submarcador: dados.submarcador || null,
        prazo: dados.prazo || null,
        prioridade: dados.prioridade ?? null,
        status: String(r.status ?? 'Planejada'),
        ordem: Number(r.ordem ?? 0),
        evidencias: [],
        arquivos: [],
        // O campo saiu da tela e a entrega nova nasce sem ele; a coluna
        // continua guardando o que foi escrito antes de ele sair.
        links: [],
        tarefas_total: 0, tarefas_feitas: 0, progresso: 0,
      };
      setProjetos(ps => ps.map(x => (x.id === p.id ? { ...x, entregas: [...x.entregas, nova] } : x)));
    }
    reconciliar();
  }

  async function excluirEntrega(e: Entrega) {
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => (p.id !== e.projeto_id ? p : {
      ...p, entregas: p.entregas.filter(x => x.id !== e.id),
    })));
    const r = await api('', 'POST', { action: 'excluir_entrega', id: e.id });
    if (r?.error) { setProjetos(antes); toast('error', 'Não deu', r.error); return; }
    reconciliar();
  }

  async function subirEvidencia(e: Entrega, arquivos: FileList | null, comentario?: string, etapa?: string) {
    // Só o primeiro arquivo do lote substitui a prova antiga; os demais entram
    // ao lado dele, senão cada um apagaria o anterior.
    let primeiro = true;
    const envios: Promise<unknown>[] = [];
    for (const f of Array.from(arquivos ?? [])) {
      if (f.size > LIMITE_ANEXO) {
        toast('error', 'Arquivo grande demais',
          `"${f.name}" tem ${fmtTamanho(f.size)} e o limite é ${fmtTamanho(LIMITE_ANEXO)}.`);
        continue;
      }
      // A leitura do arquivo é sequencial de propósito - `substituir` só vale
      // para o primeiro, e o primeiro tem de chegar antes dos outros. O envio,
      // esse vai em paralelo: três provas custavam três voltas em fila.
      const corpo = {
        action: 'add_entrega_evidencia', entrega_id: e.id, nome: f.name,
        tipo: f.type || 'application/octet-stream', tamanho: f.size,
        base64: await lerBase64(f), comentario, etapa, substituir: primeiro,
      };
      if (primeiro) await api('', 'POST', corpo);
      else envios.push(api('', 'POST', corpo));
      primeiro = false;
    }
    await Promise.all(envios);
    // A prova vira id e carimbo no servidor, então quem a traz é a listagem -
    // mas sem prender a tela: ela chega em seguida, com o painel já aberto.
    void recarregar();
  }

  /** Anexa um ou vários de uma vez. Os envios vão em paralelo: três arquivos
   *  são três pedidos ao mesmo tempo, e não três idas em fila. */
  async function anexarNaEntrega(entregaId: number, escolhidos: FileList) {
    const lista = [...escolhidos];
    const grandes = lista.filter(f => f.size > LIMITE_ANEXO);
    if (grandes.length) {
      toast('error', 'Arquivo grande demais',
        `${grandes[0].name} passa de ${fmtTamanho(LIMITE_ANEXO)}.`);
      return;
    }
    const envios = lista.map(async f => {
      const base64 = await lerBase64(f);
      return api('', 'POST', {
        action: 'add_entrega_arquivo',
        entrega_id: entregaId, nome: f.name, tipo: f.type, tamanho: f.size, base64,
      });
    });
    const respostas = await Promise.all(envios);
    const ruim = respostas.find(r => r?.error);
    if (ruim) { toast('error', 'Não foi possível anexar', ruim.error); void recarregar(); return; }
    // O servidor devolve id e carimbo; o resto a tela já tem. Assim o anexo
    // aparece no gesto, sem esperar a listagem inteira voltar.
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      entregas: (p.entregas ?? []).map(e => (e.id !== entregaId ? e : {
        ...e,
        arquivos: [...(e.arquivos ?? []), ...respostas.map(r => r as ArquivoDaEntrega)],
      })),
    })));
    toast('success', lista.length > 1 ? 'Anexos guardados' : 'Anexo guardado');
  }

  /** Some da tela na hora e volta se o servidor recusar. */
  async function removerAnexoDaEntrega(a: ArquivoDaEntrega) {
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      entregas: (p.entregas ?? []).map(e => (e.id !== a.entrega_id ? e : {
        ...e, arquivos: (e.arquivos ?? []).filter(x => x.id !== a.id),
      })),
    })));
    const r = await api('', 'POST', { action: 'excluir_entrega_arquivo', id: a.id });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível remover', r.error); return; }
    toast('success', 'Anexo removido');
  }

  async function baixarAnexoDaEntrega(a: ArquivoDaEntrega) {
    const r = await api(`?action=entrega_arquivo_base64&id=${a.id}`);
    if (!r?.base64) { toast('error', 'Não deu', 'O anexo não veio.'); return; }
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  }

  /** Os acessos de um projeto, ligados ao servidor. Presos ao projeto aberto,
   *  que é o único que a gaveta mostra.
   *
   *  A lista pinta na hora e a senha nunca entra nela: sobe cifrada na gravação
   *  e só desce quando alguém pede, uma de cada vez. A lista de antes vem de
   *  quem chamou - é a seção que a tem à mão, e assim nada aqui precisa
   *  adivinhar o estado do outro lado. */
  const acoesDeAcesso = useCallback((projetoId: string): AcessosDoProjeto => ({
    salvar: async (dados, lista) => {
      const r = await api('', 'POST', {
        action: 'salvar_projeto_acesso', projeto_id: projetoId, ...dados,
      });
      if (!r?.id) {
        toast('error', 'Não foi possível gravar o acesso', r?.error ?? 'Tente de novo.');
        return null;
      }
      const id = Number(r.id);
      const linha: AcessoDoProjeto = {
        id,
        rotulo: dados.rotulo,
        usuario: dados.usuario || null,
        url: dados.url || null,
        // Senha ausente na edição quer dizer "a de antes continua lá".
        tem_senha: dados.senha === undefined
          ? lista.find(a => a.id === id)?.tem_senha ?? false
          : !!dados.senha,
      };
      setProjetos(ps => ps.map(x => (x.id === projetoId
        ? {
          ...x,
          acessos: lista.some(a => a.id === id)
            ? lista.map(a => (a.id === id ? linha : a))
            : [...lista, linha],
        }
        : x)));
      return id;
    },
    excluir: (acesso, lista) => {
      setProjetos(ps => ps.map(x => (x.id === projetoId
        ? { ...x, acessos: lista.filter(a => a.id !== acesso.id) } : x)));
      void api('', 'POST', { action: 'excluir_projeto_acesso', id: acesso.id })
        .then(r => { if (r?.error) throw new Error(String(r.error)); })
        .catch(() => {
          setProjetos(ps => ps.map(x => (x.id === projetoId ? { ...x, acessos: lista } : x)));
          toast('error', 'Não foi possível remover', `"${acesso.rotulo}" continua guardado.`);
        });
    },
    senha: acesso => senhaDoAcesso(api, toast, acesso),
  }), [api, toast]);

  async function baixarEvidencia(ev: Evidencia) {
    const r = await api(`?action=entrega_evidencia_base64&id=${ev.id}`);
    if (!r?.base64) { toast('error', 'Não deu', 'A evidência não veio.'); return; }
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  }



  async function registrarReuniao(
    p: Projeto,
    reg: { data: string; assunto: string; notas: string; participantes: string[] },
  ) {
    const r = await api('', 'POST', { action: 'registrar_reuniao_projeto', projeto_id: p.id, ...reg });
    if (r?.error) { toast('error', 'Não foi possível registrar', r.error); return; }
    if (r?.id) {
      mudancasRef.current++;
      // A mais recente na frente: a lista vem por data, da última para a
      // primeira, e a que acabou de ser registrada é a última que houve.
      const nova: Reuniao = {
        ...reg, id: Number(r.id), projeto_id: p.id,
        criado_por_nome: r.criado_por_nome ?? null, entregas: [],
      };
      setProjetos(ps => ps.map(x => (
        x.id === p.id ? { ...x, reunioes: [nova, ...(x.reunioes ?? [])] } : x)));
    }
    toast('success', 'Reunião registrada');
  }

  /** A lista de reuniões da conta do Fireflies, filtrada por texto. A chave da
   *  API não sai do cofre: quem fala com eles é o servidor. */
  async function buscarReunioesFireflies(busca: string) {
    const r = await api(`?action=fireflies_reunioes&busca=${encodeURIComponent(busca)}`);
    return r ?? { error: 'Sessão expirada.' };
  }

  /** Liga ou desliga uma reunião de uma entrega. A tela muda na hora e volta
   *  se o servidor recusar: o vínculo é uma marca, e esperar a ida e a volta
   *  para vê-la faria a caixa parecer travada. */
  async function vincularReuniao(
    reuniaoId: number, tipo: 'entrega', alvoId: number, ligar: boolean,
  ) {
    const antes = projetos;
    mudancasRef.current++;
    const campo = 'entregas';
    setProjetos(ps => ps.map(p => ({
      ...p,
      reunioes: (p.reunioes ?? []).map(r => {
        if (r.id !== reuniaoId) return r;
        const atual = (r[campo] as number[] | undefined) ?? [];
        return {
          ...r,
          [campo]: ligar ? [...atual, alvoId] : atual.filter(x => x !== alvoId),
        };
      }),
    })));
    const resp = await api('', 'POST', {
      action: 'vincular_reuniao', reuniao_id: reuniaoId, tipo, alvo_id: alvoId, ligar,
    });
    if (resp?.error) {
      setProjetos(antes);
      toast('error', 'Não foi possível vincular', resp.error);
      return;
    }
    reconciliar();
  }

  /** O endereço da gravação, buscado só quando alguém vai assistir: a URL vem
   *  assinada pela CDN do Fireflies e expira em poucos dias. */
  /** A transcrição inteira, buscada no clique de baixar. */
  async function buscarTranscricaoFireflies(firefliesId: string) {
    const r = await api(`?action=fireflies_transcricao&id=${encodeURIComponent(firefliesId)}`);
    return r ?? { error: 'Sessão expirada.' };
  }

  async function buscarGravacaoFireflies(firefliesId: string) {
    const r = await api(`?action=fireflies_gravacao&id=${encodeURIComponent(firefliesId)}`);
    return r ?? { error: 'Sessão expirada.' };
  }

  /** Puxa a reunião do Fireflies para dentro do projeto. O resumo vira a nota e
   *  o link fica guardado; a transcrição inteira continua morando lá. */
  async function anexarReuniaoFireflies(p: Projeto, firefliesIds: string[]) {
    const r = await api('', 'POST', {
      action: 'anexar_reuniao_fireflies', projeto_id: p.id, fireflies_ids: firefliesIds,
    });
    if (r?.error) { toast('error', 'Não foi possível anexar', r.error); return; }
    const n = Number(r?.anexadas ?? firefliesIds.length);
    toast('success', n > 1 ? `${n} reuniões anexadas` : 'Reunião anexada',
      r?.falhas ? `${r.falhas} não vieram: o Fireflies recusou.`
        : 'Puxadas do Fireflies, com o resumo e o link.');
    // O conteúdo da reunião é montado no servidor a partir do Fireflies, então
    // quem o traz é a listagem. Sem `await`: a caixa de busca já pode fechar.
    void recarregar();
  }

  async function excluirReuniao(r: Reuniao) {
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => (
      p.id === r.projeto_id ? { ...p, reunioes: p.reunioes.filter(x => x.id !== r.id) } : p
    )));
    const resp = await api('', 'POST', { action: 'excluir_reuniao_projeto', id: r.id });
    if (resp?.error) { setProjetos(antes); toast('error', 'Não foi possível excluir', resp.error); }
  }

  /** Reetiqueta na hora e grava. Sem o otimismo o arquivo demoraria a pular de
   *  grupo, e o efeito da troca ficaria invisível. */
  async function etiquetarAnexo(a: Arquivo, etiqueta: string) {
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      arquivos: p.arquivos.map(x => (x.id === a.id ? { ...x, etiqueta } : x)),
    })));
    const r = await api('', 'POST', { action: 'etiquetar_projeto_arquivo', id: a.id, etiqueta });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível etiquetar', r.error); }
  }

  async function baixarAnexo(a: Arquivo) {
    const r = await api(`?action=projeto_arquivo_base64&id=${a.id}`);
    if (!r?.base64) { toast('error', 'Não deu', 'O anexo não veio.'); return; }
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  }

  async function excluir(p: Projeto) {
    setExcluindo(null);
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.filter(x => x.id !== p.id));
    const r = await api('', 'POST', { action: 'delete_projeto', id: p.id });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível excluir', r.error); return; }
    toast('success', 'Projeto excluído');
  }

  /** Muda só um campo, sem abrir o formulário. Usado na aba de gestão. */
  /** Ajuste de um campo só, direto da listagem. O update no servidor mexe
   *  apenas no que recebe, então mandar o campo isolado é suficiente - e
   *  reenviar a linha inteira arriscaria sobrescrever o que outra pessoa
   *  acabou de mudar. */
  async function definirGestor(p: Projeto, usuarioId: string) {
    const antes = projetos;
    mudancasRef.current++;
    // Otimista na equipe: quem era gestor vira Dev, o novo assume. É o mesmo
    // que o servidor faz, para a linha não esperar o recarregamento.
    setProjetos(ps => ps.map(x => {
      if (x.id !== p.id) return x;
      const pessoa = pessoas.find(u => u.id === usuarioId);
      const semGestor = x.equipe.map(m => (m.papel === 'Gestor' ? { ...m, papel: 'Dev' } : m));
      if (!pessoa) return { ...x, equipe: semGestor };
      const jaEsta = semGestor.some(m => m.id === usuarioId);
      return {
        ...x,
        equipe: jaEsta
          ? semGestor.map(m => (m.id === usuarioId ? { ...m, papel: 'Gestor' } : m))
          : [...semGestor, { ...pessoa, papel: 'Gestor' }],
      };
    }));
    const r = await api('', 'POST', { action: 'definir_gestor_projeto', projeto_id: p.id, usuario_id: usuarioId });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível trocar o gestor', r.error); }
  }

  /** Ajuste de um campo, direto da listagem. Pinta na hora e desfaz se o
   *  servidor recusar - sem isto, quem não tem permissão de editar via a
   *  célula mudar na tela enquanto o servidor devolvia 403 em silêncio. */
  async function ajustar(p: Projeto, campo: 'status' | 'prioridade' | 'previsao_entrega', valor: string) {
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(x => (x.id === p.id ? { ...x, [campo]: valor } as Projeto : x)));
    const r = await api('', 'POST', { action: 'update_projeto', id: p.id, [campo]: valor });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível salvar', r.error); }
  }

  /** Marcadores e submarcadores já escritos, de todos os projetos. Sugerir só
   *  os do projeto aberto faria a mesma área nascer com grafia diferente em
   *  cada projeto novo. */
  const usados = useCallback((campo: 'marcador' | 'submarcador') => [...new Set(
    projetos.flatMap(p => p.entregas ?? [])
      .map(e => (e[campo] ?? '').trim())
      .filter(Boolean),
  )].sort((a, b) => a.localeCompare(b, 'pt-BR')), [projetos]);
  const marcadoresDeEntrega = useMemo(() => usados('marcador'), [usados]);
  const submarcadoresDeEntrega = useMemo(() => usados('submarcador'), [usados]);

  /** Opções vêm do que existe, não de uma lista fixa: filtro que oferece valor
   *  sem resultado é ruído. */
  /** Os projetos de verdade, sem a Geral: é o que a aba Geral lista, conta e
   *  filtra. A Geral só existe na Planning e nas tarefas. */
  const daCasa = useMemo(() => projetos.filter(p => p.id !== PROJETO_GERAL), [projetos]);

  const opcoes = useMemo(() => {
    const uniq = (vs: (string | null)[]) =>
      [...new Set(vs.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return {
      status: uniq(daCasa.map(p => p.status)).map(v => ({ value: v, label: v })),
      cliente: uniq(daCasa.map(p => p.cliente_nome)).map(v => ({ value: v, label: v })),
      gestor: uniq(daCasa.map(p => gestorDe(p)?.nome ?? null)).map(v => ({ value: v, label: v })),
      tipo: uniq(daCasa.map(p => p.tipo)).map(v => ({ value: v, label: v })),
    };
  }, [daCasa]);

  // Sem coluna escolhida vale a ordem do servidor, do mais novo para o mais
  // velho - é a que responde "o que entrou por último".
  const [ordemCol, setOrdemCol] = useState<string | null>(null);
  const [ordemDir, setOrdemDir] = useState<'asc' | 'desc'>('asc');

  function ordenarPor(col: string) {
    if (ordemCol !== col) { setOrdemCol(col); setOrdemDir('asc'); return; }
    // Terceiro clique desliga: volta para a ordem natural da lista.
    if (ordemDir === 'asc') { setOrdemDir('desc'); return; }
    setOrdemCol(null);
  }

  const filtrados = useMemo(() => {
    // O que se digita procura em nome, código, cliente e descrição: é por um
    // desses quatro que alguém se lembra de um projeto.
    const q = busca.trim().toLocaleLowerCase('pt-BR');
    return daCasa.filter(p =>
      (fStatus.length === 0 || fStatus.includes(p.status)) &&
      (fCliente.length === 0 || (p.cliente_nome && fCliente.includes(p.cliente_nome))) &&
      (fGestor.length === 0 || fGestor.includes(gestorDe(p)?.nome ?? '')) &&
      (fTipo.length === 0 || (p.tipo && fTipo.includes(p.tipo))) &&
      (!q || [p.nome, p.codigo, p.cliente_nome, p.descricao].some(v =>
        (v ?? '').toLocaleLowerCase('pt-BR').includes(q)))
    );
  }, [daCasa, fStatus, fCliente, fGestor, fTipo, busca]);

  const ordenados = useMemo(() => {
    if (!ordemCol) return filtrados;
    const chave = CHAVE_ORDEM[ordemCol];
    if (!chave) return filtrados;
    const sinal = ordemDir === 'asc' ? 1 : -1;
    return [...filtrados].sort((a, b) => {
      const x = chave(a);
      const y = chave(b);
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * sinal;
      return String(x).localeCompare(String(y), 'pt-BR') * sinal;
    });
  }, [filtrados, ordemCol, ordemDir]);

  const temFiltro = fStatus.length + fCliente.length + fGestor.length + fTipo.length > 0
    || busca.trim().length > 0;
  const limparFiltros = () => {
    setFStatus([]); setFCliente([]); setFGestor([]); setFTipo([]); setBusca('');
  };

  // O resumo conta o que está em tela: com filtro aplicado, número que ignora
  // o filtro vira contradição visível.
  // Os cartões contam o que está na tela: mexer num filtro e ver o número
  // parado faria duvidar de qual dos dois está certo.
  const resumo = useMemo(() => {
    const vivos = filtrados.filter(p => p.status !== 'Concluído' && p.status !== 'Cancelado');
    return {
      total: filtrados.length,
      andamento: filtrados.filter(p => p.status === 'Em andamento').length,
      atrasados: vivos.filter(p => {
        const d = diasPara(p.previsao_entrega);
        return d !== null && d < 0;
      }).length,
      progresso: vivos.length
        ? Math.round(vivos.reduce((soma, p) => soma + progressoDe(p), 0) / vivos.length)
        : 0,
    };
  }, [filtrados]);

  if (!pode('projetos:ver')) {
    return (
      <div className="admin-content-wrap">
        <div className="perfil-vazio">
          <IconAlert size={16} />
          <p className="perfil-vazio-titulo">Sem acesso</p>
          <p className="perfil-vazio-desc">Seu perfil não enxerga os projetos.</p>
        </div>
      </div>
    );
  }

  const filtrosLigados = fStatus.length + fCliente.length + fGestor.length + fTipo.length;
  const fechaTarefa = (st: string) => st === etapaDeConclusao;

  // As visoes da tela: o esqueleto, o vazio, o quadro, a lista e a planning.
  // Ficam numa constante porque a da Geral mora dentro do painel e a Planning
  // nao: o painel embrulha uma e deixa a outra solta.
  const conteudoDaAba = (
carregando ? (
        // O esqueleto imita a visão que está aberta: quadro vira cartões,
        // lista vira linhas. Um giro no meio da tela não diria nada disso.
        aba === 'geral' && view === 'quadro'
          ? <SkeletonCards cards={6} />
          : <SkeletonTabela linhas={6} colunas={aba === 'geral' ? [4, 2, 1, 2, 2, 1, 1, 2, 1] : [3, 2, 2, 2, 2, 2]} />
      ) : filtrados.length === 0 ? (
        <div className="admin-empty">
          <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={34} /></p>
          <p>{temFiltro ? 'Nenhum projeto para essa busca' : 'Nenhum projeto encontrado'}</p>
          {temFiltro && (
            <button
              style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: 'var(--gray2)',
                background: 'none', border: 'none', cursor: 'pointer' }}
              onClick={limparFiltros}>
              Limpar busca e filtros
            </button>
          )}
          {!temFiltro && podeCriar && (
            <p style={{ fontSize: 12.5, color: 'var(--gray2)', marginTop: 4 }}>
              Cadastre o primeiro em "Novo projeto".
            </p>
          )}
        </div>
      ) : aba === 'geral' && view === 'quadro' ? (
        <div className="kanban-board">
          {STATUS_PROJETO.map(st => {
            const daColuna = filtrados.filter(p => p.status === st);
            const cor = COR_STATUS[st];
            return (
              <div key={st} className="kanban-column">
                <div className="kanban-column-header">
                  <div className="kanban-column-title" title={st}>
                    <span className="kanban-dot" style={{ background: cor }} />
                    {st}
                  </div>
                  <span className="kanban-conta-bolha"><ContaAnimada valor={daColuna.length} /></span>
                </div>
                <div className="kanban-column-body">
                  {daColuna.map(p => (
                    <CartaoDoProjeto key={p.id} p={p} fecha={fechaTarefa}
                      podeEditar={podeEditar} onAbrir={() => setForm({ editando: p })} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : aba === 'geral' ? (
        <div className="admin-table-wrap">
          <table className="admin-table sem-quebra largura-fixa">
            <thead>
              <tr>
                {/* A coluna do projeto tomava o espaço que sobrava. Presa em
                    32%, o resto da linha respira e o nome corta com reticências. */}
                {([
                  // Sem largura: o projeto fica com o que sobra das outras, e a
                  // tabela cabe na janela com o menu aberto ou fechado.
                  ['projeto', 'Projeto', undefined],
                  ['prioridade', 'Prioridade', 70],
                  ['cliente', 'Cliente', 150],
                  ['gestor', 'Gestor', 160],
                  ['entrega', 'Entrega', 120],
                  ['progresso', 'Progresso', 95],
                  // 160px: a pílula mais larga ("Em andamento") pede 128, e a
                  // célula come 32 de recuo. Com 130 ela transbordava, e o corte
                  // da célula desenhava um "..." ao lado de um chip inteiro.
                  ['status', 'Status', 176],
                ] as [string, string, string | number | undefined][]).map(([col, rotulo, largura]) => (
                  <ThOrdenavel key={col} coluna={col} atual={ordemCol} dir={ordemDir}
                    onOrdenar={ordenarPor} style={{ width: largura }}>
                    {rotulo}
                  </ThOrdenavel>
                ))}
                {/* Ações não ordena: não é dado do projeto. */}
                <th style={{ width: 70 }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map(p => (
                <tr key={p.id}
                  onClick={() => setForm({ editando: p })}
                  tabIndex={0}
                  onKeyDown={e => {
                    // Linha clicavel tambem precisa abrir pelo teclado.
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setForm({ editando: p });
                    }
                  }}
                  style={{ cursor: 'pointer' }}>
                  <td>
                    <NomeDoProjeto p={p} fecha={fechaTarefa} />
                  </td>

                  <td>
                    {/* Só o ícone: a escala se lê pela altura das barras, e o
                        nome do nível fica na dica. */}
                    {podeEditar ? (
                      <CelulaPrioridade valor={p.prioridade ?? PRIORIDADE_PADRAO}
                        onChange={v => void ajustar(p, 'prioridade', v)} />
                    ) : (
                      <span title={`Prioridade: ${p.prioridade ?? PRIORIDADE_PADRAO}`}>
                        {ICONE_PRIORIDADE[p.prioridade ?? PRIORIDADE_PADRAO]?.({ size: 15 })}
                      </span>
                    )}
                  </td>

                  <td style={{ color: 'var(--gray)', fontSize: 12 }}
                    title={p.cliente_nome ?? undefined}>
                    <span style={{ display: 'block', overflow: 'hidden',
                      textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.cliente_nome || '-'}
                    </span>
                  </td>

                  <td>
                    {podeEditar ? (
                      <CelulaGestor gestor={gestorDe(p)} pessoas={pessoas}
                        onChange={id => void definirGestor(p, id)} />
                    ) : (
                      <Gestor nome={gestorDe(p)?.nome ?? null} email={gestorDe(p)?.email ?? null}
                        foto={gestorDe(p)?.foto_url} />
                    )}
                  </td>

                  <td>
                    {(() => {
                      const dias = diasPara(p.previsao_entrega);
                      const atrasado = dias !== null && dias < 0
                        && p.status !== 'Concluído' && p.status !== 'Cancelado';
                      if (!podeEditar) {
                        return (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5,
                            fontSize: 12, color: atrasado ? 'var(--red)' : 'var(--gray)' }}
                            title={atrasado ? `${Math.abs(dias!)} dia(s) de atraso` : undefined}>
                            <IconCalendario size={13} />
                            {fmtData(p.previsao_entrega)}
                          </span>
                        );
                      }
                      return (
                        <CelulaData valor={p.previsao_entrega} atrasado={atrasado}
                          onChange={v => void ajustar(p, 'previsao_entrega', v)} />
                      );
                    })()}
                  </td>

                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6,
                      fontSize: 12, fontWeight: 600, color: 'var(--gray)' }}
                      title={`${p.entregas.filter(e => e.status === ENTREGA_VALIDADA).length} de ${p.entregas.length} entrega(s) validada(s)`}>
                      <AnelProgresso valor={progressoDe(p)} />
                      <ContaAnimada valor={`${progressoDe(p)}%`} />
                    </span>
                  </td>

                  <td>
                    {podeEditar ? (
                      // O controle vive dentro de uma linha clicavel: o clique e o
                      // Enter param aqui, senao abririam o modal de edicao junto.
                      <span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                        <PilulaDeStatus valor={p.status} rotulo="Status" compacta
                          opcoes={STATUS_PROJETO.map(s => ({ chave: s, nome: s, cor: COR_STATUS[s] }))}
                          onEscolher={o => void ajustar(p, 'status', String(o.chave))} />
                      </span>
                    ) : <ChipStatus status={p.status} />}
                  </td>
                  <td>
                    {podeExcluir && (
                      <button className="admin-toolbar-btn perigo" title="Excluir projeto"
                        onClick={e => { e.stopPropagation(); setExcluindo(p); }}>
                        <IconTrash size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <AbaPlanning
          projetos={projetos}
          pessoas={pessoas}
          semana={semanaDaPlanning}
          onExportar={exportarPlanning}
          onReordenar={reordenarPlanning}
          onCriarTarefa={(p, status) => criarTarefaNoProjeto(p, null, status)}
          onSalvarTarefa={salvarTarefa}
          onAbrirTarefa={abrirTarefa}
          onExcluirTarefa={setExcluindoTarefa}
          etapas={etapasTarefa}
          etapaDeEntrada={etapaDeEntrada}
          etapaDeConclusao={etapaDeConclusao}
          podeEditar={podeEditar}
          podeEditarTarefa={pode('tarefas:editar')}
          podeExcluirTarefa={pode('tarefas:excluir')}
          onAbrir={p => setForm({ editando: p })}
          funil={veFunil ? funil : null}
          secao={veFunil || secaoPlanning !== 'comercial' ? secaoPlanning : 'projetos'}
          onAbrirOportunidade={onAbrirOportunidade}
          // A mesma seção da ficha, ligada aos mesmos gestos da página: o que
          // se faz numa entrega aqui é o que se faria abrindo o projeto.
          entregasDe={p => (
            <SecaoEntregas
              naPlanning
              somenteLeitura={!podeEditar}
              entregas={p.entregas ?? []}
              contatosFocais={p.contatos_focais ?? []}
              reunioes={p.reunioes ?? []}
              onVincular={vincularReuniao}
              // A reunião mora na ficha: o chip abre o projeto já na aba de
              // reuniões, com ela aberta.
              onAbrirReuniao={id => {
                setAberturaPedida({ aba: 'reunioes', reuniao: id });
                setForm({ editando: p });
              }}
              pendentes={[]}
              onAlterarPendentes={() => {}}
              tarefas={p.tarefas ?? []}
              onVerTarefasDaEntrega={onVerTarefasDaEntrega
                ? entregaId => onVerTarefasDaEntrega(p.id, entregaId)
                : undefined}
              onCriarTarefa={(entregaId, status) => criarTarefaNoProjeto(p, entregaId, status)}
              onAbrirTarefa={abrirTarefa}
              onExcluirTarefa={setExcluindoTarefa}
              onMoverTarefa={moverTarefaDeEtapa}
              onFixarRecolhida={pode('configuracoes:etapas') ? fixarEtapaRecolhida : undefined}
              podeEditarTarefa={pode('tarefas:editar')}
              etapasTarefa={etapasTarefa}
              pessoas={pessoas}
              marcadores={marcadoresDeEntrega}
              submarcadores={submarcadoresDeEntrega}
              salvando={salvando}
              onSalvarEntrega={(dados, id) => salvarEntrega(p, dados, id)}
              onExcluirEntrega={excluirEntrega}
              onSubirEvidencia={subirEvidencia}
              onBaixarEvidencia={baixarEvidencia}
              onVerEvidencia={ev => setPrevia({ fonte: 'evidencia', item: ev })}
              onAnexarNaEntrega={anexarNaEntrega}
              onRemoverAnexoDaEntrega={removerAnexoDaEntrega}
              onVerAnexoDaEntrega={a => setPrevia({ fonte: 'entrega_arquivo', item: a })}
              onBaixarAnexoDaEntrega={baixarAnexoDaEntrega}
            />
          )}
        />
      )
  );

  // O que mora por cima da tela: a ficha do projeto, a tarefa aberta dela, os
  // diálogos. No modo "só a ficha", é só isto que se desenha.
  const camadas = (
    <>
        {form && (
          <FormularioProjeto
            semEntrada={soFicha}
            // Versão viva da lista, e não o retrato de quando o modal abriu: o
            // retrato de abertura não mostraria o que acabou de ser gravado.
            editando={form.editando ? projetos.find(p => p.id === form.editando!.id) ?? form.editando : null}
            base={form.base}
            abertura={aberturaPedida}
            onVerTarefasDaEntrega={form.editando && onVerTarefasDaEntrega
              ? entregaId => onVerTarefasDaEntrega(form.editando!.id, entregaId)
              : undefined}
            onCriarTarefa={criarTarefaNoProjeto}
            onAbrirTarefa={abrirTarefa}
            onExcluirTarefa={setExcluindoTarefa}
            onMoverTarefa={moverTarefaDeEtapa}
            onFixarRecolhida={pode('configuracoes:etapas') ? fixarEtapaRecolhida : undefined}
            podeEditarTarefa={pode('tarefas:editar')}
            etapasTarefa={etapasTarefa}
            pessoas={pessoas}
            clientes={clientes}
            salvando={salvando}
            onFechar={intacto => void fecharProjeto(intacto)}
            onSalvar={salvar}
            onBaixarAnexo={a => void baixarAnexo(a)}
            marcadores={marcadoresDeEntrega}
            submarcadores={submarcadoresDeEntrega}
            somenteLeitura={!podeEditar}
            onExcluir={setExcluindo}
            onEtiquetar={etiquetarAnexo}
            onRegistrarReuniao={registrarReuniao}
            onVincularReuniao={vincularReuniao}
            onBuscarReunioesFireflies={buscarReunioesFireflies}
            onBuscarGravacaoFireflies={buscarGravacaoFireflies}
            onBuscarTranscricaoFireflies={buscarTranscricaoFireflies}
            onAnexarReuniaoFireflies={anexarReuniaoFireflies}
            onExcluirReuniao={excluirReuniao}
            onChamados={alternarChamadosDoProjeto}
            // Quem está na equipe vê os acessos e revela a senha, mesmo sem
            // editar o projeto: o login é do trabalho, e quem executa e quem
            // testa precisam dele. Quem não edita recebe a seção em leitura, sem
            // guardar, mexer nem remover - o servidor confere as duas coisas.
            acessos={form.editando ? acoesDeAcesso(form.editando.id) : undefined}
            api={api}
            onSalvarEntrega={salvarEntrega}
            onExcluirEntrega={excluirEntrega}
            onSubirEvidencia={subirEvidencia}
            onBaixarEvidencia={baixarEvidencia}
            onVerEvidencia={ev => setPrevia({ fonte: 'evidencia', item: ev })}
            onAnexarNaEntrega={anexarNaEntrega}
            onRemoverAnexoDaEntrega={removerAnexoDaEntrega}
            onVerAnexoDaEntrega={a => setPrevia({ fonte: 'entrega_arquivo', item: a })}
            onBaixarAnexoDaEntrega={baixarAnexoDaEntrega}
            onVerAnexo={a => setPrevia({ fonte: 'anexo', item: a })}
          />
        )}

        {rascunhoTarefa && (
          // A chave troca quando uma relacionada abre no lugar: ver TarefasPage.
          <FormularioTarefa key={vezDaTarefa} semEntrada={vezDaTarefa > 0}
            onAbrirTarefa={abrirRelacionada}
            rascunho={rascunhoTarefa}
            projetos={projetos}
            etapas={etapasTarefa}
            etiquetas={etiquetasTarefa}
            etiquetaPorPapel={etiquetaPorPapel}
            usuarioId={usuario?.id}
            etq={etq}
            pessoas={pessoas}
            salvando={salvando}
            somenteLeitura={!pode('tarefas:editar')}
            podeComentar={pode('tarefas:comentar')}
            travaDaEtapa={travaDaEtapa}
            api={api}
            onMudar={setRascunhoTarefa}
            onFechar={() => setRascunhoTarefa(null)}
            onConversaMudou={reconciliar}
            onSalvar={() => salvarRascunho(rascunhoTarefa)}
            onExcluir={pode('tarefas:excluir') && rascunhoTarefa.id ? () => {
              const alvo = projetos.flatMap(p => p.tarefas ?? []).find(x => x.id === rascunhoTarefa.id);
              if (alvo) setExcluindoTarefa(alvo);
            } : undefined}
            onDuplicar={pode('tarefas:editar') && rascunhoTarefa.id ? () => {
              const alvo = projetos.flatMap(p => p.tarefas ?? []).find(x => x.id === rascunhoTarefa.id);
              if (alvo) void duplicarTarefa(alvo);
            } : undefined}
            // Criar entrega é editar projeto: sem essa permissão o seletor não
            // oferece, em vez de oferecer e o servidor recusar.
            onEntregaCriada={podeEditar ? (projetoId, entrega) => {
              mudancasRef.current++;
              setProjetos(ps => ps.map(x => (x.id === projetoId
                ? { ...x, entregas: [...(x.entregas ?? []), entrega] } : x)));
            } : undefined}
          />
        )}

        {barrado && <AvisoDaTrava barrado={barrado} onFechar={() => setBarrado(null)} />}

        {excluindoTarefa && (
          <ConfirmarExclusao
            titulo={excluindoTarefa.titulo}
            aviso={veioDeChamado(excluindoTarefa) ? AVISO_DO_CHAMADO : undefined}
            onCancelar={() => setExcluindoTarefa(null)}
            onConfirmar={() => void excluirTarefa(excluindoTarefa)}
          />
        )}

        {excluindoVarias && (excluindoVarias.length === 1 ? (
          <ConfirmarExclusao
            titulo={excluindoVarias[0].titulo}
            aviso={veioDeChamado(excluindoVarias[0]) ? AVISO_DO_CHAMADO : undefined}
            onCancelar={() => setExcluindoVarias(null)}
            onConfirmar={() => void excluirTarefas(excluindoVarias)}
          />
        ) : (
          <Dialogo
            titulo={`Excluir ${excluindoVarias.length} tarefas`}
            descricao={<>As <strong>{excluindoVarias.length} tarefas</strong> selecionadas saem do quadro junto com
              a conversa, os anexos e o diário de cada uma.{excluindoVarias.some(veioDeChamado) ? <> {AVISO_DOS_CHAMADOS}</> : null} Esta ação não pode ser desfeita.</>}
            rotuloOk={`Excluir ${excluindoVarias.length}`}
            onFechar={() => setExcluindoVarias(null)}
            onConfirmar={() => void excluirTarefas(excluindoVarias)} />
        ))}

        {previa && (
          <PreviaArquivo
            arquivo={{
              nome: previa.item.nome,
              comentario: previa.fonte === 'evidencia' ? previa.item.comentario : null,
              chave: `${previa.fonte}:${previa.item.id}`,
            }}
            onCarregar={() => api(previa.fonte === 'evidencia'
              ? `?action=entrega_evidencia_base64&id=${previa.item.id}`
              : previa.fonte === 'entrega_arquivo'
                ? `?action=entrega_arquivo_base64&id=${previa.item.id}`
                : `?action=projeto_arquivo_base64&id=${previa.item.id}`)}
            onBaixar={() => (previa.fonte === 'evidencia'
              ? void baixarEvidencia(previa.item)
              : previa.fonte === 'entrega_arquivo'
                ? void baixarAnexoDaEntrega(previa.item)
                : void baixarAnexo(previa.item))}
            onFechar={() => setPrevia(null)}
          />
        )}

        {excluindo && (
          <ConfirmarExclusao titulo={excluindo.nome} oQue="projeto" zIndex={1100}
            onCancelar={() => setExcluindo(null)} onConfirmar={() => void excluir(excluindo)} />
        )}
    </>
  );

  if (soFicha) {
    return (
      <EtiquetarioCtx.Provider value={etq}>
      <AcoesEmMassaCtx.Provider value={acoesEmMassa}>
        {camadas}
      </AcoesEmMassaCtx.Provider>
      </EtiquetarioCtx.Provider>
    );
  }

  return (
    <EtiquetarioCtx.Provider value={etq}>
    <AcoesEmMassaCtx.Provider value={acoesEmMassa}>
    <div className="admin-content-wrap pagina-cristal pagina-projetos">
      {/* A faixa do alto: a area e o nome da tela, a escolha entre o cadastro
          e a reuniao de planning, os numeros da carteira e a acao da aba. As
          abas so aparecem quando a matriz libera as duas: uma sozinha nao e
          escolha. */}
      <FaixaDaPagina
        secao="Operação"
        titulo="Projetos"
        apos={abasVisiveis.length > 1 && (
          <AbasPilula rotulo="Seção de projetos" ativa={aba} onTrocar={setAba}
            abas={abasVisiveis.map(a => ({ id: a.valor, rotulo: a.label }))} />
        )}
        itens={aba === 'geral' && !carregando && daCasa.length > 0 ? [
          {
            rotulo: 'Em andamento',
            valor: resumo.andamento,
            dica: 'Clique para ver só os em andamento',
            ativo: fStatus.includes('Em andamento'),
            onClick: () => setFStatus(f => f.includes('Em andamento')
              ? f.filter(x => x !== 'Em andamento') : [...f, 'Em andamento']),
          },
          {
            rotulo: 'Atrasados',
            valor: resumo.atrasados,
            nota: resumo.atrasados ? 'entrega vencida' : undefined,
            tom: resumo.atrasados ? 'ruim' as const : undefined,
          },
          {
            rotulo: 'Progresso médio',
            valor: `${resumo.progresso}%`,
            animar: true,
            dica: 'Das entregas validadas, nos projetos ainda abertos',
          },
        ] : []}
        acoes={aba === 'geral' ? (podeCriar && (
          <button className="btn btn-primary" onClick={novoProjeto}>
            <IconPlus size={15} />
            Novo projeto
          </button>
        )) : (
          <>
            <SeletorDeSemana semana={semanaDaPlanning} onMudar={setSemanaDaPlanning} />
            {/* As duas reuniões da mesma semana: projeto por projeto e a do
                comercial, que só quem vê o funil alcança. */}
            {veFunil && (
              <div className="pl-secoes">
                {/* Em pílula, como toda escolha de face de tela no sistema. */}
                <AbasPilula rotulo="Reunião da semana" ativa={secaoPlanning} onTrocar={mudarSecaoPlanning}
                  abas={[
                    { id: 'projetos', rotulo: 'Projetos' },
                    { id: 'comercial', rotulo: 'Comercial' },
                  ]} />
              </div>
            )}
          </>
        )}
      />

      {/* O cabeçalho fica de fora: o título é o mesmo nas duas abas, e vê-lo
          reanimar a cada troca daria a impressão de que a página inteira
          recarregou. */}
      <AbaPainel key={aba} // O mesmo vao da pagina: aqui dentro os blocos sao os mesmos - cartoes,
        // filtros, busca e lista -, e um vao proprio deixava esta tela mais
        // solta que as outras.
        style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minHeight: 0 }}>
      {aba === 'geral' ? (
        <section className="painel-principal">
          <div className="painel-principal-cabeca">
            <AbasPilula rotulo="Visão dos projetos" ativa={view} onTrocar={setView}
              abas={[
                { id: 'lista', rotulo: 'Lista', conta: carregando ? undefined : filtrados.length },
                { id: 'quadro', rotulo: 'Quadro' },
              ]} />
            <div className="painel-principal-ferramentas">
              <label className="painel-busca">
                <IconSearch size={14} />
                <input value={busca} aria-label="Buscar projeto"
                  onChange={e => setBusca(e.target.value)}
                  placeholder="Buscar projeto ou cliente"
                  onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
                {busca && (
                  <button type="button" className="painel-busca-limpar surge" aria-label="Limpar a busca"
                    onClick={() => setBusca('')}>
                    <IconX size={12} />
                  </button>
                )}
              </label>
              <button type="button"
                className={`botao-fantasma${filtrosAbertos || filtrosLigados ? ' ativo' : ''}`}
                aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(v => !v)}>
                <IconFiltros size={15} />
                Filtros
                {filtrosLigados > 0 && <span className="botao-fantasma-conta surge">{filtrosLigados}</span>}
              </button>
            </div>
          </div>
          {/* Os filtros finos nascem sob o cabecalho e empurram a lista (no
              celular, sobem numa folha). */}
          <FiltrosDoPainel aberto={filtrosAbertos} onFechar={() => setFiltrosAbertos(false)}
            temFiltro={temFiltro} onLimpar={limparFiltros}
            total={filtrados.length} singular="projeto" plural="projetos">
            <FilterDropdown label="Status" values={fStatus} options={opcoes.status} onChange={setFStatus} />
            <FilterDropdown label="Cliente" values={fCliente} options={opcoes.cliente} onChange={setFCliente} />
            <FilterDropdown label="Gestor" values={fGestor} options={opcoes.gestor} onChange={setFGestor} />
            <FilterDropdown label="Tipo" values={fTipo} options={opcoes.tipo} onChange={setFTipo} />
          </FiltrosDoPainel>
          <div className={`painel-principal-corpo visao-projetos-${view} troca`} key={view}>
            {conteudoDaAba}
          </div>
        </section>
      ) : conteudoDaAba}
      </AbaPainel>

      {camadas}
    </div>
    </AcoesEmMassaCtx.Provider>
    </EtiquetarioCtx.Provider>
  );
}
