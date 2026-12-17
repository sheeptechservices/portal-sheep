// ─────────────────────────────────────────────────────────────────────────────
//  Tarefas.
//
//  O trabalho miúdo dos projetos, opcionalmente pendurado numa entrega. É daqui
//  que saem o andamento e o percentual de cada entrega: uma tarefa em curso põe
//  a entrega "Em andamento", uma tarefa com etiqueta de impedimento a põe
//  "Bloqueada", e a fração concluída vira o percentual. A regra mora no servidor
//  (`statusDeduzido`); esta tela só mostra o resultado.
//
//  Três visões da mesma lista: quadro para mover, lista para ler, tabela para
//  comparar. A carga é a da tela de Projetos no modo do quadro (`quadro=1`):
//  as tarefas vêm junto, já cortadas por equipe para quem é membro, mas sem a
//  descrição (desce quando a ficha abre) e sem o arquivo - a etapa que fecha e
//  as que vêm depois dela. O arquivo só cresce, e desce aos poucos, quando a
//  coluna dele abre, já filtrado e ordenado pelo servidor com a mesma regra da
//  tela (`lib/filtroDeTarefas`). A contagem de cada coluna dele vem pronta.
// ─────────────────────────────────────────────────────────────────────────────
import { VirarChamado, type DadosDoChamado } from './VirarChamado';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { iniciais, useAuth, useToast } from './AdminApp';
import {
  AcaoCopiarLink, AcaoDuplicar, CartaoDaTarefa, Complexidade, Prazo, Prioridade, RegraDoRetornoNoQuadro, SeloDeChamado, SeloDeRetorno,
  etiquetasSemChamado,
} from './CartaoDaTarefa';
import { regraDoRetorno } from '../lib/retornos';
import {
  IconAgrupar, IconAlert, IconArrowRight, IconCalendario, IconChamado, IconCheck, IconChevronDown, IconInbox,
  IconPrioridadeAlta, IconRecolher,
  IconAjustes, IconDownload, IconNovaTarefa, IconOrdenar, IconPlus, IconRecentes, IconUndo,
  IconSearch, IconTrash, IconUser, IconX,
} from '../components/icons';
import { SelectSistema } from '../components/SelectSistema';
import { DatePicker } from '../components/DatePicker';
import { dia, prazoEmComum } from '../lib/datas';
import FilterDropdown from '../components/FilterDropdown';
import { FiltrosDoPainel } from '../components/FiltrosDoPainel';
import { SeletorLista } from '../components/SeletorLista';
import FiltroPeriodo from '../components/FiltroPeriodo';
import { SkeletonCards, SkeletonTabela } from '../components/Skeleton';
import { AbasPilula, FaixaDaPagina } from '../components/FaixaDaPagina';
import { PROJETO_GERAL } from '../lib/projetoGeral';
import { travaDeEtapas, type TravaDeEtapa } from '../lib/moverEtapa';
import { AvisoDaTrava, type Barrado } from './AvisoDaTrava';
import { comecarArraste, terminarArraste, useMovimentoDosCartoes, useVagaDaColuna } from '../lib/arrasteDoQuadro';
import { useSubpagina } from '../lib/subpagina';
import { esquecerFicha, lerRota, navegar, useFichaNaRota } from '../lib/rotas';
import { ContaAnimada } from '../components/ContaAnimada';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import {
  exportar, type ComentarioExport, type Formato as FormatoExport, type Pacote as PacoteExport,
  type SubtarefaExport, passosEmOrdem,
} from '../lib/exportarTarefas';
// Só tipos: um valor vindo daqui fecharia um ciclo com ProjetosPage, que
// importa o formulário de tarefa.
import type { Projeto, Tarefa } from './ProjetosPage';
import { entregasDa } from '../lib/entregasDaTarefa';
import {
  COR_PRIORIDADE, ICONE_PRIORIDADE, PRIORIDADES, PRIORIDADE_PADRAO,
} from '../lib/prioridades';
import { COMPLEXIDADES } from '../lib/complexidades';
// O formulário e o vocabulário de tarefa moram fora desta tela: o relatório de
// Gestão abre o mesmo modal, e duas cópias divergiriam no primeiro campo novo.
import {
  AVISO_DO_CHAMADO, AVISO_DOS_CHAMADOS, Avatar, AvatarVazio, ChipEtiqueta, ConfirmarExclusao, ETAPAS_PADRAO,
  FormularioTarefa, veioDeChamado,
  entregasDoRascunho, etiquetasParaOPapel, indexar, indexarEtiquetas, tarefaGravada, TITULO_PADRAO, type EtapaTarefa,
  type Etapario, type EtiquetaTarefa, type Etiquetario, type Pessoa, type Rascunho,
} from './FormularioTarefa';
import { DonosDaTarefa } from '../components/DonosDaTarefa';
import { SinaisDaTarefa } from '../components/SinaisDaTarefa';
import { AcaoDaBarra, BarraDeSelecao, CaixaDeMarcar, CaixaDoGrupo } from '../components/BarraDeSelecao';
import { semTextoNoShift, useSelecao } from '../lib/useSelecao';
import { Dialogo } from '../components/Dialogo';
import { nomesDosDonos } from '../lib/donosDaTarefa';
import { numeroNaBusca } from '../lib/texto';
import {
  casaComOFiltro, compararTarefas, filtroLigado, type ContextoDoFiltro, type FiltroDeTarefas,
} from '../lib/filtroDeTarefas';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
export { ETAPAS_PADRAO, etiquetasParaOPapel, type EtapaTarefa, type EtiquetaTarefa } from './FormularioTarefa';


/** A tarefa com o projeto ao lado. `projeto` é o principal - o dono da entrega
 *  e da ordem no quadro -, e `projetosDela` são todos, para o filtro achar a
 *  tarefa por qualquer um e a linha mostrar onde mais ela vale. */
type TarefaComProjeto = Tarefa & { projeto: Projeto; projetosDela: Projeto[] };


const VAZIO: Omit<Rascunho, 'status'> = {
  projeto_id: '', entrega_id: '', titulo: '', descricao: '',
  prioridade: PRIORIDADE_PADRAO, complexidade: '', responsaveis: [], prazo: '', etiquetas: [],
};

/** Os quatro formatos, na ordem em que se usa: planilha, planilha de verdade,
 *  documento e contexto para IA. */
const FORMATOS = [
  { valor: 'csv', label: 'CSV (planilha)' },
  { valor: 'xlsx', label: 'Excel (.xlsx)' },
  { valor: 'pdf', label: 'PDF (impressão)' },
  { valor: 'md', label: 'Markdown (contexto para IA)' },
] as const;

/** Prioridade é a primeira porque é a padrão: a tela abre com o mais urgente
 *  na frente, e o prazo desempata dentro de cada prioridade. */
const ORDENS = [
  { valor: 'prioridade', label: 'Prioridade' },
  { valor: 'prazo', label: 'Prazo' },
  { valor: 'projeto', label: 'Projeto' },
  { valor: 'titulo', label: 'Título' },
] as const;

const AGRUPAMENTOS = [
  { valor: 'status', label: 'Status' },
  { valor: 'projeto', label: 'Projeto' },
  { valor: 'cliente', label: 'Cliente' },
  { valor: 'prioridade', label: 'Prioridade' },
] as const;

/** Um bloco da tela: a coluna do quadro, a seção da lista, a faixa da tabela.
 *  As três visões leem a mesma divisão, então trocar o agrupamento troca as
 *  três de uma vez. */
interface Grupo {
  chave: string;
  rotulo: string;
  cor: string;
  /** Desenho ao lado do rótulo, quando a dimensão tem um. */
  icone?: React.ReactNode;
  /** Só existem no agrupamento por status, e vêm da configuração da etapa. */
  etapaId?: number;
  /** O que a etapa quer dizer, escrito em Configurações. Vira a dica do
   *  cabeçalho da coluna: ler o critério onde ele é aplicado poupa a viagem
   *  até a tela de configuração. */
  descricao?: string | null;
  recolhida?: boolean;
  desconsiderada?: boolean;
  tarefas: TarefaComProjeto[];
  /** Quantas o bloco tem de fato. Só difere de `tarefas.length` no arquivo,
   *  onde a tela tem as páginas que já desceram e o servidor tem o resto. */
  total?: number;
  /** A coluna do arquivo: há mais no servidor, como pedir a próxima página, e
   *  uma marca que muda quando uma página termina de chegar. */
  arquivo?: { temMais: boolean; onMais: () => void; versao: string };
  /** A assinatura do bloco para a animação da lista. No arquivo é o recorte, e
   *  não os ids: cada página que chega mudaria os ids e reanimaria tudo. */
  assinatura?: string;
}

/** Arrastar só faz sentido quando o bloco é um campo da própria tarefa. Mudar
 *  de cliente ou de projeto arrastando seria mexer no cadastro por engano. */
const CAMPO_ARRASTAVEL: Record<string, 'status' | 'prioridade' | null> = {
  status: 'status', prioridade: 'prioridade', projeto: null, cliente: null,
};

const SEM_CLIENTE = 'Sem cliente';

/** As colunas de status e de prioridade vêm sempre inteiras, mesmo vazias: a
 *  ausência de tarefa numa etapa é informação, e sumir com a coluna esconde
 *  isso. Projeto e cliente só rendem bloco quando têm tarefa. */
function montarGrupos(
  tarefas: TarefaComProjeto[], criterio: string, etapas: EtapaTarefa[],
): Grupo[] {
  const junta = (chaveDe: (t: TarefaComProjeto) => string) => {
    const mapa = new Map<string, TarefaComProjeto[]>();
    for (const t of tarefas) {
      const k = chaveDe(t);
      const lista = mapa.get(k) ?? [];
      lista.push(t);
      mapa.set(k, lista);
    }
    return mapa;
  };

  if (criterio === 'prioridade') {
    const mapa = junta(t => t.prioridade || PRIORIDADE_PADRAO);
    return PRIORIDADES.map(p => ({
      chave: p,
      rotulo: p,
      cor: COR_PRIORIDADE[p] ?? '#6E6F69',
      icone: ICONE_PRIORIDADE[p]?.({ size: 13 }),
      tarefas: mapa.get(p) ?? [],
    }));
  }

  if (criterio === 'projeto' || criterio === 'cliente') {
    const mapa = junta(t => (criterio === 'projeto'
      ? t.projeto.nome
      : t.projeto.cliente_nome || SEM_CLIENTE));
    return [...mapa.entries()]
      // Sem cliente vai para o fim: é a ausência de um valor, não um valor.
      .sort((a, b) => (a[0] === SEM_CLIENTE ? 1 : b[0] === SEM_CLIENTE ? -1
        : a[0].localeCompare(b[0], 'pt-BR')))
      .map(([nome, lista]) => ({
        chave: nome, rotulo: nome, cor: 'var(--gray2)', tarefas: lista,
      }));
  }

  const mapa = junta(t => t.status);
  const grupos: Grupo[] = etapas.map(e => ({
    chave: e.nome,
    rotulo: e.nome,
    cor: e.cor,
    etapaId: e.id,
    descricao: e.descricao ?? null,
    recolhida: !!e.always_collapsed,
    desconsiderada: !!e.is_excluded,
    tarefas: mapa.get(e.nome) ?? [],
  }));
  // Tarefa numa etapa que deixou de existir continua visível, num bloco à parte
  // - senão ela sumiria da tela sem ter sido apagada.
  for (const [nome, lista] of mapa) {
    if (!etapas.some(e => e.nome === nome)) {
      grupos.push({ chave: nome, rotulo: nome, cor: '#6E6F69', tarefas: lista });
    }
  }
  return grupos;
}

// ── A lista na memória ──────────────────────────────────────────────────────

/** Toda tarefa de todo projeto visível, já com o projeto ao lado: a tela é
 *  transversal, e sem isso cada card teria que procurar o dono.
 *
 *  Uma linha por tarefa, e não uma por projeto dela: a tarefa que vale para
 *  dois projetos aparece na lista de cada um deles na tela de Projetos, mas
 *  aqui, onde a lista é transversal, ela é uma só. */
function tarefasDosProjetos(projetos: Projeto[]): TarefaComProjeto[] {
  const porId = new Map(projetos.map(p => [p.id, p]));
  const unicas = new Map<number, TarefaComProjeto>();
  for (const p of projetos) {
    for (const tarefa of p.tarefas ?? []) {
      if (unicas.has(tarefa.id)) continue;
      const ids = tarefa.projetos?.length ? tarefa.projetos : [tarefa.projeto_id];
      const dela = ids.map(id => porId.get(id)).filter((x): x is Projeto => !!x);
      unicas.set(tarefa.id, {
        ...tarefa,
        // O principal, quando esta pessoa o enxerga: senão, o projeto por onde
        // a tarefa chegou até ela.
        projeto: porId.get(tarefa.projeto_id) ?? p,
        projetosDela: dela.length ? dela : [p],
      });
    }
  }
  return [...unicas.values()];
}

/** Põe na lista as tarefas que desceram depois da carga (uma página do
 *  arquivo, a tarefa de um link). A que já está na tela fica como está: a
 *  versão da tela pode ter um gesto que o servidor ainda não gravou. */
function juntarTarefas(ps: Projeto[], novas: Tarefa[]): Projeto[] {
  const ja = new Set(ps.flatMap(p => (p.tarefas ?? []).map(t => t.id)));
  const entram = novas.filter(t => !ja.has(t.id));
  if (entram.length === 0) return ps;
  return ps.map(p => {
    const dele = entram.filter(t => (t.projetos?.length ? t.projetos : [t.projeto_id]).includes(p.id));
    return dele.length ? { ...p, tarefas: [...(p.tarefas ?? []), ...dele] } : p;
  });
}

/** Tira da lista as páginas do arquivo, menos a tarefa aberta na ficha. */
function semArquivo(ps: Projeto[], arquivo: Set<string>, manter: number | null): Projeto[] {
  if (!ps.some(p => (p.tarefas ?? []).some(t => arquivo.has(t.status) && t.id !== manter))) return ps;
  return ps.map(p => ({
    ...p, tarefas: (p.tarefas ?? []).filter(t => !arquivo.has(t.status) || t.id === manter),
  }));
}

/** A carga nova do servidor, com as páginas do arquivo que já estavam na tela.
 *  A carga não traz o arquivo, e sem isto cada recarga esvaziaria a coluna que
 *  a pessoa acabou de rolar. A tarefa que voltou do arquivo vem na carga, e a
 *  versão dela é a que vale. */
function comArquivoDaMemoria(servidor: Projeto[], memoria: Projeto[], arquivo: Set<string>): Projeto[] {
  const doServidor = new Set(servidor.flatMap(p => (p.tarefas ?? []).map(t => t.id)));
  const guardadas = new Map(memoria.map(p => [
    p.id, (p.tarefas ?? []).filter(t => arquivo.has(t.status) && !doServidor.has(t.id)),
  ]));
  return servidor.map(p => {
    const g = guardadas.get(p.id);
    return g?.length ? { ...p, tarefas: [...(p.tarefas ?? []), ...g] } : p;
  });
}

/** O resumo do arquivo que vem na carga: as etapas dele, quantas tarefas há
 *  em cada uma, e os valores que elas usam (para os filtros). */
interface ResumoDoArquivo {
  etapas: string[];
  totais: Record<string, number>;
  usos: {
    projetos: string[]; responsaveis: string[]; etiquetas: string[];
    entregas: number[]; complexidades: string[];
  };
}

/** O tamanho da página do arquivo: o que enche uma coluna e mais um pouco. */
const PAGINA_DO_ARQUIVO = 40;

// ── Peças ───────────────────────────────────────────────────────────────────

/** Dias até o prazo. Negativo é atraso. */
function diasPara(iso: string | null): number | null {
  if (!iso) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - hoje.getTime()) / 86400000);
}

const semAcento = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');


function ChipStatus({ status, cor }: { status: string; cor: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700,
      color: cor, background: `${cor}1F`, padding: '2px 9px',
      borderRadius: 'var(--radius-pill)', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: cor, flexShrink: 0 }} />
      {status}
    </span>
  );
}

// Prazo, complexidade e prioridade moram com o card único (`CartaoDaTarefa`):
// a lista e a tabela daqui usam as mesmas peças que o quadro.

/** O dia de hoje como o mockup escreve: "13 nov 2026". */
function hojePorExtenso(): string {
  return new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    .replace(/\./g, '').replace(/ de /g, ' ');
}

/** As caras de quem esta com trabalho aberto, uma sobre a outra, com o resto
 *  numa bolinha "+N" no fim. */
function FileiraDeCaras({ pessoas }: { pessoas: Pessoa[] }) {
  const mostra = pessoas.slice(0, 4);
  const resto = pessoas.length - mostra.length;
  return (
    <span className="fileira-caras" style={{ ['--cara' as string]: '22px' }}>
      {mostra.map(p => (
        <span key={p.id} className="fileira-cara"><Avatar nome={p.nome} foto={p.foto_url} size={22} /></span>
      ))}
      {resto > 0 && <span className="fileira-cara fileira-mais">+{resto}</span>}
    </span>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────

/** De onde a tela abre já estreitada. Vem da contagem de tarefas de uma entrega,
 *  na tela de Projetos: o `nonce` faz a mesma entrega reabrir o filtro quando
 *  se volta a ela depois de tê-lo limpado. */
/** Como a tela chega filtrada de outro lugar: estreitada numa entrega (vindo
 *  de Projetos) ou só com as tarefas de quem abriu (vindo do diário). */
export type FiltroInicialTarefas =
  | { projeto: string; entrega: number; nonce: number; minhas?: undefined }
  | { minhas: true; nonce: number; projeto?: undefined; entrega?: undefined };

export default function TarefasPage({ token, filtroInicial, onFiltroAplicado, abrir, onAbriu, criar, onCriou, soFicha, onFechouFicha }: {
  token: string;
  /** Só a ficha, por cima de outra tela: a camada de fichas do AdminApp monta a
   *  tela assim para abrir uma tarefa sem trocar a tela de fundo. Não desenha o
   *  quadro nem mexe no endereço (os ganchos de rota só agem na tela deles). */
  soFicha?: boolean;
  /** A ficha fechou, ou a tarefa não existe: a camada some. */
  onFechouFicha?: () => void;
  filtroInicial?: FiltroInicialTarefas;
  onFiltroAplicado?: () => void;
  /** A tarefa que a busca rápida escolheu. O `nonce` faz a mesma tarefa reabrir
   *  quando se busca por ela de novo depois de ter fechado a gaveta. */
  abrir?: { id: string; nonce: number };
  onAbriu?: () => void;
  /** Pedido de tarefa nova vindo de outra tela (o painel). Vale uma vez. */
  criar?: number;
  onCriou?: () => void;
}) {
  const { pode, usuario, onSessionExpired } = useAuth();
  const { toast } = useToast();

  const [projetos, setProjetos] = useState<Projeto[]>([]);
  // O título de cada entrega, de todos os projetos: a tarefa que serve a dois
  // projetos pode estar numa entrega de cada um, e o nome dela não mora no
  // projeto principal.
  const tituloDeEntrega = useMemo(() => new Map(
    projetos.flatMap(p => (p.entregas ?? []).map(e => [e.id, e.titulo] as const))), [projetos]);
  const [etapas, setEtapas] = useState<EtapaTarefa[]>(ETAPAS_PADRAO);
  const [etiquetas, setEtiquetas] = useState<EtiquetaTarefa[]>([]);
  const [etiquetaPorPapel, setEtiquetaPorPapel] = useState(false);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [carregando, setCarregando] = useState(true);
  /** O arquivo do quadro, como a carga o descreve. Vazio até ela chegar. */
  const [resumoArquivo, setResumoArquivo] = useState<ResumoDoArquivo | null>(null);
  // Pelo conteúdo, e não pelo resumo: cada recarga traz um resumo novo com as
  // mesmas etapas, e um conjunto novo a cada uma refaria tudo o que depende dele.
  const nomesDoArquivo = (resumoArquivo?.etapas ?? []).join('|');
  const arquivo = useMemo(() => new Set(nomesDoArquivo ? nomesDoArquivo.split('|') : []), [nomesDoArquivo]);
  /** Quantas o arquivo tem em cada etapa no recorte ligado, e de que recorte
   *  é a conta. Sem recorte vale a do resumo da carga. */
  const [totaisDoRecorte, setTotaisDoRecorte] = useState<{ chave: string; totais: Record<string, number> } | null>(null);
  /** As páginas de cada etapa do arquivo: o cursor da próxima (nulo quando
   *  acabou) e se uma está a caminho. Etapa ausente: nenhuma pedida ainda. */
  const [paginas, setPaginas] = useState<Record<string, {
    proximo: string | null; carregando: boolean; falhouEm?: number;
  }>>({});
  /** As tarefas como estavam quando a conta do arquivo foi feita. A diferença
   *  entre elas e a tela é o que os gestos daqui mudaram desde então - é o que
   *  move o número da coluna no gesto, sem esperar a conta nova. */
  const [contadas, setContadas] = useState<Map<number, TarefaComProjeto>>(new Map());
  /** As tarefas cuja descrição casa com a busca. A carga vem sem descrição, e
   *  quem procura dentro dela é o servidor. */
  const [achadasNaDescricao, setAchadasNaDescricao] = useState<{ q: string; ids: Set<number> } | null>(null);
  /** A ficha aberta numa tarefa que veio sem descrição: o texto está a
   *  caminho, e a gravação não pode mandá-lo vazio por cima do de verdade. */
  const [descricaoPendente, setDescricaoPendente] = useState<number | null>(null);
  const descricaoPendenteRef = useRef<number | null>(null);
  descricaoPendenteRef.current = descricaoPendente;
  const [form, setForm] = useState<Rascunho | null>(null);
  const [excluindo, setExcluindo] = useState<TarefaComProjeto | null>(null);
  // A visao mora fora da tela: o menu lateral acende e abre cada uma.
  const [view, setView] = useSubpagina<'quadro' | 'lista' | 'tabela'>('tarefas', 'quadro');

  const [fProjeto, setFProjeto] = useState<string[]>([]);
  const [fStatus, setFStatus] = useState<string[]>([]);
  const [fResponsavel, setFResponsavel] = useState<string[]>([]);
  const [fEtiqueta, setFEtiqueta] = useState<string[]>([]);
  const [fComplexidade, setFComplexidade] = useState<string[]>([]);
  // Guardado por id: dois projetos podem ter entregas de mesmo nome.
  const [fEntrega, setFEntrega] = useState<string[]>([]);
  /** O período do prazo, de um dia a outro. Vazio nas duas pontas: sem filtro. */
  const [fPrazo, setFPrazo] = useState({ de: '', ate: '' });
  const [busca, setBusca] = useState('');
  const [ordem, setOrdem] = useState<string>('prioridade');
  // "Minhas tarefas": so as que tem quem abriu a tela entre os donos.
  const [soMinhas, setSoMinhas] = useState(false);
  // "Recentes": a ordem de quem procura o que acabou de entrar. Liga e desliga
  // por cima da ordem escolhida, sem perde-la.
  const [recentes, setRecentes] = useState(false);
  // "Retornadas": só as que voltaram para trás depois de entregues e ainda não
  // foram entregues de novo - o selo aceso no card.
  const [soRetornadas, setSoRetornadas] = useState(false);
  /** Só as tarefas que nasceram de um chamado do cliente. */
  const [soChamados, setSoChamados] = useState(false);
  // Os filtros finos moram recolhidos sob a busca, como no mockup.
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [agrupamento, setAgrupamento] = useState<string>('status');

  const et = useMemo(() => indexar(etapas), [etapas]);
  const etq = useMemo(() => indexarEtiquetas(etiquetas), [etiquetas]);
  const regraRetorno = useMemo(() => regraDoRetorno(etapas), [etapas]);
  /** Para quais etapas esta pessoa não move, pelo papel dela em cada projeto. */
  const travaDaEtapa = useMemo(
    () => travaDeEtapas(etapas, projetos, usuario, PROJETO_GERAL), [etapas, projetos, usuario]);
  /** O que acabou de ser barrado: abre a caixa que diz quem pode mover. */
  const [barrado, setBarrado] = useState<Barrado | null>(null);
  const entrada = etapas.find(e => Number(e.is_entrada) === 1)?.nome ?? etapas[0]?.nome ?? '';

  const podeEditar = pode('tarefas:editar');
  const podeExcluir = pode('tarefas:excluir');

  /** O recorte da tela, na forma da regra que a tela e o servidor dividem. */
  const filtro = useMemo<FiltroDeTarefas>(() => ({
    minhasDe: soMinhas && usuario ? usuario.id : null,
    retornadas: soRetornadas,
    chamados: soChamados,
    projetos: fProjeto,
    status: fStatus,
    responsaveis: fResponsavel,
    etiquetas: fEtiqueta,
    complexidades: fComplexidade,
    entregas: fEntrega,
    prazoDe: fPrazo.de,
    prazoAte: fPrazo.ate,
    busca,
  }), [soMinhas, usuario, soRetornadas, soChamados, fProjeto, fStatus, fResponsavel, fEtiqueta, fComplexidade,
    fEntrega, fPrazo, busca]);
  /** A busca que vai ao servidor espera a digitação parar: uma ida por letra
   *  jogaria fora uma página do arquivo a cada tecla. A da tela é na hora. */
  const [buscaParada, setBuscaParada] = useState(busca);
  useEffect(() => {
    const id = window.setTimeout(() => setBuscaParada(busca), 250);
    return () => window.clearTimeout(id);
  }, [busca]);
  const filtroDoServidor = useMemo(() => ({ ...filtro, busca: buscaParada }), [filtro, buscaParada]);
  /** O recorte que vai ao servidor, em texto. Nulo sem recorte: aí a conta do
   *  arquivo é a que veio na carga. */
  const chaveDoFiltro = filtroLigado(filtroDoServidor) ? JSON.stringify(filtroDoServidor) : null;
  const chaveDoFiltroRef = useRef(chaveDoFiltro);
  chaveDoFiltroRef.current = chaveDoFiltro;
  /** As páginas do arquivo dependem do recorte e da ordem: mudou um dos dois,
   *  as que já desceram eram de outra fila. */
  const chaveDasPaginas = JSON.stringify([chaveDoFiltro, ordem, recentes]);
  const chaveDasPaginasRef = useRef(chaveDasPaginas);
  chaveDasPaginasRef.current = chaveDasPaginas;

  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`/api/admin-data${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { onSessionExpired(); return null; }
    return res.json().catch(() => null);
  }, [token, onSessionExpired]);

  // O estado de agora, para o que volta do servidor depois de uma ida: a
  // resposta se junta ao que a tela tem quando ela chega, e não ao que tinha
  // quando saiu.
  const projetosRef = useRef(projetos);
  projetosRef.current = projetos;
  const arquivoRef = useRef(arquivo);
  arquivoRef.current = arquivo;

  /** Quantas o arquivo tem em cada etapa, no recorte dado. */
  const contarArquivo = useCallback((chave: string) => api(
    `?action=tarefas_sob_demanda&contar=1&limite=0&f=${encodeURIComponent(chave)}`), [api]);

  /** Uma tarefa inteira, com a descrição, direto do servidor: para a ficha que
   *  abre, a cópia e o link de uma tarefa que não veio na carga. */
  const buscarTarefa = useCallback(async (id: number): Promise<Tarefa | null> => {
    const r = await api(`?action=tarefas_sob_demanda&escopo=todas&descricao=1&limite=1&ids=${id}`);
    return (r?.tarefas?.[0] as Tarefa | undefined) ?? null;
  }, [api]);

  const carregar = useCallback(async () => {
    try {
      // A carga da tela de Projetos no modo do quadro: as tarefas vêm junto dos
      // projetos, e é dali que saem os nomes de projeto e de entrega daqui.
      const [p, u, e, tags] = await Promise.all([
        api('?action=projetos&quadro=1'),
        api('?action=usuarios_notificaveis'),
        api('?action=tarefa_status_configs'),
        api('?action=tarefa_etiquetas'),
      ]);
      const lista: Projeto[] = p?.projetos ?? [];
      setProjetos(lista);
      setResumoArquivo(p?.arquivo ?? null);
      setContadas(new Map(tarefasDosProjetos(lista).map(t => [t.id, t])));
      setPessoas(u?.usuarios ?? []);
      if (e?.statuses?.length) setEtapas(e.statuses);
      setEtiquetas(tags?.etiquetas ?? []);
      setEtiquetaPorPapel(!!tags?.porPapel);
    } catch {
      toast('error', 'Não foi possível carregar', 'A lista de tarefas não veio. Tente de novo.');
    } finally {
      setCarregando(false);
    }
  }, [api, toast]);

  useEffect(() => { void carregar(); }, [carregar]);

  /** Só a listagem, depois de uma ação. Etapas, etiquetas e usuários não mudam
   *  porque uma tarefa mudou de coluna, e refazer as quatro chamadas era
   *  metade da espera. */
  /** Conta as mudanças pintadas na tela. A resposta que sai daqui é uma foto do
   *  servidor no instante do pedido: se alguém mexeu enquanto ela vinha, ela já
   *  nasceu velha, e aplicá-la desfaria o gesto na cara da pessoa. */
  /** Enquanto a gravação automática está em curso. O painel mostra "Gravando…"
   *  em vez de um botão. */
  const [salvando, setSalvando] = useState(false);

  const mudancasRef = useRef(0);

  const recarregar = useCallback(async () => {
    const marca = mudancasRef.current;
    const chave = chaveDoFiltroRef.current;
    const [p, conta] = await Promise.all([
      api('?action=projetos&quadro=1'),
      // Com recorte ligado, a conta do arquivo é a do recorte, e ela também
      // muda com o gesto que pediu esta recarga.
      chave ? contarArquivo(chave) : Promise.resolve(null),
    ]);
    if (marca !== mudancasRef.current) return;
    if (!p?.projetos) return;
    const novos = comArquivoDaMemoria(p.projetos, projetosRef.current, arquivoRef.current);
    setProjetos(novos);
    if (p.arquivo) setResumoArquivo(p.arquivo);
    if (chave && conta?.totais && chave === chaveDoFiltroRef.current) setTotaisDoRecorte({ chave, totais: conta.totais });
    // As contas acabaram de ser feitas sobre o que está gravado, e o que está
    // gravado é o que a tela tem: a diferença volta a zero.
    setContadas(new Map(tarefasDosProjetos(novos).map(t => [t.id, t])));
  }, [api, contarArquivo]);

  // A aba fica aberta o dia inteiro, e o quadro muda pelas mãos do time. Sem
  // isto ele mostra o estado do momento em que foi aberto e só se atualiza
  // depois de uma ação sua. Volta a olhar a aba e ele se reconcilia.
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === 'visible') void recarregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [recarregar]);

  /** Junta rajadas: mover três cards em sequência reconcilia uma vez. */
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

  /** Pinta a mudança na tarefa antes de o servidor responder. */
  /** Põe na tela a tarefa que acabou de nascer, com o id que veio do servidor. */
  const inserirTarefa = useCallback((nova: Tarefa) => {
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => (p.id !== nova.projeto_id
      ? p : { ...p, tarefas: [...(p.tarefas ?? []), nova] })));
  }, []);

  /** Põe a tarefa nos projetos dela e a tira dos outros, já com o que foi
   *  editado junto.
   *
   *  O nome do projeto que o card mostra vem do balde em que a tarefa está, e
   *  não de um campo dela - por isso pintar por cima não basta quando a lista de
   *  projetos muda: o card continuaria embaixo do projeto antigo, ou faltaria no
   *  novo. */
  const recolocarTarefa = useCallback((id: number, ondeFica: string[], mudancas: Partial<Tarefa>) => {
    mudancasRef.current++;
    setProjetos(ps => {
      const atual = ps.flatMap(p => p.tarefas ?? []).find(t => t.id === id);
      if (!atual) return ps;
      const nova = { ...atual, ...mudancas };
      return ps.map(p => ({
        ...p,
        tarefas: ondeFica.includes(p.id)
          ? [...(p.tarefas ?? []).filter(t => t.id !== id), nova]
          : (p.tarefas ?? []).filter(t => t.id !== id),
      }));
    });
  }, []);

  const pintarTarefa = useCallback((id: number, mudancas: Partial<Tarefa>) => {
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      tarefas: (p.tarefas ?? []).map(t => (t.id === id ? { ...t, ...mudancas } : t)),
    })));
  }, []);

  // A tarefa que a busca rápida escolheu. Guarda o id e espera a listagem: o
  // alvo chega com a página recém-montada, e abrir a gaveta antes de a tarefa
  // existir seria abrir uma gaveta vazia.
  const [alvoDaBusca, setAlvoDaBusca] = useState<number | null>(null);
  useEffect(() => {
    if (abrir) setAlvoDaBusca(Number(abrir.id));
  }, [abrir?.nonce]);
  // A gaveta no endereço (`/tarefas/996`): um link colado abre pelo mesmo
  // caminho da busca, esperando a listagem; o voltar do navegador fecha.
  useFichaNaRota('tarefas', form?.id != null ? String(form.id) : null,
    id => { if (Number(id) > 0) setAlvoDaBusca(Number(id)); else esquecerFicha('tarefas'); },
    () => void fecharTarefa());

  // "Nova tarefa" pedida de outra tela: espera a carga, porque a tarefa nasce
  // na etapa de entrada, que vem dela, e entao abre a gaveta uma vez.
  useEffect(() => {
    if (!criar || carregando) return;
    onCriou?.();
    if (podeEditar && projetos.length > 0) novaTarefa();
  }, [criar, carregando]);

  // Chegou de uma entrega: entra com o projeto e a entrega já escolhidos, e a
  // tabela aberta, que é onde os detalhes cabem lado a lado. Chegou do diário:
  // entra com "Minhas tarefas" ligado e o resto dos filtros limpo, para não
  // esconder nenhuma das dela atrás de um filtro esquecido; a visão fica a que
  // a pessoa já usa.
  useEffect(() => {
    if (!filtroInicial) return;
    setFProjeto([]);
    setFStatus([]);
    setFResponsavel([]);
    setFEtiqueta([]);
    if (filtroInicial.minhas) {
      setFEntrega([]);
      setFComplexidade([]);
      setFPrazo({ de: '', ate: '' });
      setBusca('');
      setSoMinhas(true);
    } else {
      setFEntrega([String(filtroInicial.entrega)]);
      setView('tabela');
    }
    onFiltroAplicado?.();
  }, [filtroInicial?.nonce]);

  const tarefas = useMemo(() => tarefasDosProjetos(projetos), [projetos]);

  /** A busca, como a regra compartilhada a lê. A descrição de quem veio sem
   *  ela casa pela lista que o servidor achou - e só para a busca de agora:
   *  a lista de uma busca anterior não responde pela nova. */
  const contextoDoFiltro = useMemo<ContextoDoFiltro<TarefaComProjeto>>(() => {
    const q = semAcento(busca.trim());
    const achadas = achadasNaDescricao?.q === q ? achadasNaDescricao.ids : null;
    return {
      projetosDe: t => t.projetosDela.map(p => p.nome),
      pessoas,
      tituloDeEntrega: id => tituloDeEntrega.get(id),
      regraRetorno,
      descricaoCasa: t => !!achadas?.has(t.id),
    };
  }, [busca, achadasNaDescricao, pessoas, tituloDeEntrega, regraRetorno]);
  const casa = useCallback((t: TarefaComProjeto) => casaComOFiltro(t, filtro, contextoDoFiltro),
    [filtro, contextoDoFiltro]);

  // O servidor procura a busca dentro da descrição, que a tela não tem. Vale
  // para todas as tarefas, do arquivo também: a página do arquivo que veio
  // por causa da descrição tem de continuar na tela.
  useEffect(() => {
    const q = buscaParada.trim();
    if (!q || numeroNaBusca(q) != null) { setAchadasNaDescricao(null); return; }
    let vivo = true;
    void api(`?action=tarefas_sob_demanda&escopo=todas&so_ids=1&f=${encodeURIComponent(JSON.stringify({ busca: q }))}`)
      .then(r => {
        if (vivo && Array.isArray(r?.ids)) {
          setAchadasNaDescricao({ q: semAcento(q), ids: new Set(r.ids.map(Number)) });
        }
      });
    return () => { vivo = false; };
  }, [buscaParada, api]);

  /** O que casa com o recorte, na ordem da tela. A ordem é a mesma regra que o
   *  servidor usa nas páginas do arquivo: a página que chega encaixa no fim. */
  const filtradas = useMemo(() => tarefas.filter(casa)
    .sort(compararTarefas<TarefaComProjeto>(ordem, recentes, t => t.projeto.nome)),
  [tarefas, casa, ordem, recentes]);

  // ── O arquivo ─────────────────────────────────────────────────────────────

  /** Mudou o recorte ou a ordem: as páginas que desceram eram de outra fila e
   *  saem da tela (menos a tarefa aberta na ficha), e a conta do arquivo é
   *  refeita para o recorte novo. As colunas abertas pedem a primeira página
   *  de novo sozinhas. */
  const formId = form?.id ?? null;
  const formIdRef = useRef(formId);
  formIdRef.current = formId;
  const paginasRef = useRef(paginas);
  paginasRef.current = paginas;
  /** O recorte de que são as páginas na tela. Nulo antes da carga. */
  const chaveProcessada = useRef<string | null>(null);
  useEffect(() => {
    if (carregando || arquivo.size === 0) return;
    if (chaveProcessada.current === chaveDasPaginas) return;
    const mudou = chaveProcessada.current !== null;
    chaveProcessada.current = chaveDasPaginas;
    // A tela depois de tirar as páginas é a referência da conta: um gesto que
    // vier depois entra pela diferença. E as páginas que saem saem da
    // referência também - senão a diferença as contaria como tarefas apagadas.
    const ficam = mudou ? semArquivo(projetosRef.current, arquivo, formIdRef.current) : projetosRef.current;
    if (mudou) {
      setProjetos(ps => semArquivo(ps, arquivo, formIdRef.current));
      setPaginas({});
      paginasRef.current = {};
    }
    setContadas(new Map(tarefasDosProjetos(ficam).map(t => [t.id, t])));
    const chave = chaveDoFiltro;
    if (!chave) return;
    // Chegou depois de o recorte mudar de novo: é a conta de outro recorte.
    void contarArquivo(chave).then(r => {
      if (r?.totais && chave === chaveDoFiltroRef.current) setTotaisDoRecorte({ chave, totais: r.totais });
    });
  }, [chaveDasPaginas, carregando, arquivo, contarArquivo]);

  /** A próxima página de uma etapa do arquivo. Pedida pela coluna quando o fim
   *  dela aparece; uma de cada vez, e nenhuma depois da última. */
  const carregarPagina = useCallback(async (etapa: string) => {
    const estado = paginasRef.current[etapa];
    if (estado?.carregando || (estado && estado.proximo == null)) return;
    // Recusada há pouco: espera antes de pedir de novo. O fim da coluna à vista
    // pede a cada render, e sem a pausa uma falha viraria uma rajada.
    if (estado?.falhouEm && Date.now() - estado.falhouEm < 4000) return;
    const chave = chaveDasPaginasRef.current;
    const cursor = estado?.proximo ?? '0';
    setPaginas(p => ({ ...p, [etapa]: { proximo: cursor, carregando: true } }));
    paginasRef.current = { ...paginasRef.current, [etapa]: { proximo: cursor, carregando: true } };
    const params = new URLSearchParams({
      action: 'tarefas_sob_demanda', etapa, cursor, limite: String(PAGINA_DO_ARQUIVO),
      ordem, recentes: recentes ? '1' : '0', f: chaveDoFiltroRef.current ?? '{}',
    });
    const r = await api(`?${params.toString()}`);
    // O recorte mudou no caminho: a página é de uma fila que não está mais na tela.
    if (chave !== chaveDasPaginasRef.current) return;
    if (!Array.isArray(r?.tarefas)) {
      setPaginas(p => ({ ...p, [etapa]: { proximo: cursor, carregando: false, falhouEm: Date.now() } }));
      toast('error', 'Não foi possível carregar', `As tarefas de "${etapa}" não vieram. Role de novo para tentar.`);
      return;
    }
    const novas = r.tarefas as Tarefa[];
    setProjetos(ps => juntarTarefas(ps, novas));
    // Desceram como o servidor as contou: entram na referência da conta, para
    // não serem somadas de novo pela diferença.
    setContadas(c => {
      const m = new Map(c);
      for (const t of tarefasDosProjetos(juntarTarefas(projetosRef.current, novas))) {
        if (!m.has(t.id) && novas.some(n => n.id === t.id)) m.set(t.id, t);
      }
      return m;
    });
    setPaginas(p => ({ ...p, [etapa]: { proximo: r.proximo ?? null, carregando: false } }));
  }, [api, ordem, recentes, toast]);

  /** Quantas cada etapa do arquivo tem: a conta do servidor (do recorte, ou a
   *  da carga sem recorte) mais o que os gestos daqui mudaram desde ela. Nunca
   *  menos do que já está desenhado. */
  const totaisDoArquivo = useMemo(() => {
    const base = chaveDoFiltro
      ? (totaisDoRecorte?.chave === chaveDoFiltro ? totaisDoRecorte.totais : null)
      : resumoArquivo?.totais ?? null;
    const diferenca: Record<string, number> = {};
    const soma = (t: TarefaComProjeto | undefined, d: number) => {
      if (t && arquivo.has(t.status) && casa(t)) diferenca[t.status] = (diferenca[t.status] ?? 0) + d;
    };
    const agora = new Map(tarefas.map(t => [t.id, t]));
    for (const [id, antes] of contadas) {
      const depois = agora.get(id);
      if (depois === antes) continue;
      soma(antes, -1);
      soma(depois, 1);
    }
    for (const t of tarefas) if (!contadas.has(t.id)) soma(t, 1);
    const totais: Record<string, number> = {};
    for (const etapa of arquivo) {
      const naTela = filtradas.filter(t => t.status === etapa).length;
      totais[etapa] = base?.[etapa] == null ? naTela : Math.max(base[etapa] + (diferenca[etapa] ?? 0), naTela);
    }
    return totais;
  }, [chaveDoFiltro, totaisDoRecorte, resumoArquivo, arquivo, casa, tarefas, contadas, filtradas]);

  /** O que vai para a tela. Fora do agrupamento por status, o arquivo fica de
   *  fora: ele mora nas colunas dele, e espalhado por projeto ou prioridade
   *  apareceria só a parte que já desceu, contada pela metade. */
  const naTela = useMemo(() => (agrupamento === 'status'
    ? filtradas : filtradas.filter(t => !arquivo.has(t.status))), [filtradas, agrupamento, arquivo]);

  const grupos = useMemo(() => montarGrupos(naTela, agrupamento, etapas).map(g => {
    if (agrupamento !== 'status' || !arquivo.has(g.chave)) return g;
    const pag = paginas[g.chave];
    return {
      ...g,
      total: totaisDoArquivo[g.chave] ?? g.tarefas.length,
      arquivo: {
        temMais: !pag || pag.carregando || pag.proximo != null,
        onMais: () => void carregarPagina(g.chave),
        versao: `${pag?.proximo ?? '-'}|${pag?.carregando ? 1 : 0}|${pag?.falhouEm ?? 0}`,
      },
      assinatura: chaveDasPaginas,
    };
  }), [naTela, agrupamento, etapas, arquivo, paginas, totaisDoArquivo, carregarPagina, chaveDasPaginas]);

  /** Quantas o recorte tem, com o arquivo inteiro e não só o que desceu. */
  const totalDoRecorte = grupos.reduce((n, g) => n + (g.total ?? g.tarefas.length), 0);

  // Os cartões contam o que está na tela: mexer num filtro e ver o número
  // parado faria duvidar de qual dos dois está certo.
  const resumo = useMemo(() => {
    const fecha = (t: TarefaComProjeto) => et.fecha(t.status);
    const foraDaConta = (t: TarefaComProjeto) => et.desconsidera(t.status);
    const abertas = filtradas.filter(t => !fecha(t) && !foraDaConta(t));
    return {
      total: filtradas.length,
      abertas: abertas.length,
      feitas: filtradas.filter(fecha).length,
      atrasadas: abertas.filter(t => {
        const d = diasPara(t.prazo);
        return d !== null && d < 0;
      }).length,
      travadas: abertas.filter(t => t.etiquetas.some(e => etq.trava(e))).length,
    };
  }, [filtradas, et, etq]);

  /** Quem esta com trabalho aberto no recorte: as caras da faixa do alto. */
  const equipe = useMemo(() => {
    const ids = new Set(filtradas
      .filter(t => !et.fecha(t.status) && !et.desconsidera(t.status))
      .flatMap(t => t.responsaveis ?? []));
    return pessoas.filter(p => ids.has(p.id));
  }, [filtradas, pessoas, et]);

  const nomesConclusivos = etapas.filter(e => Number(e.is_conclusao) === 1).map(e => e.nome);
  const filtrandoFeitas = nomesConclusivos.length > 0
    && nomesConclusivos.every(n => fStatus.includes(n));
  const nomesBloqueio = etiquetas.filter(e => e.bloqueia).map(e => e.nome);
  const filtrandoTravadas = nomesBloqueio.length > 0
    && nomesBloqueio.every(e => fEtiqueta.includes(e));

  const opcoes = useMemo(() => {
    const uniq = (vs: (string | null)[]) =>
      [...new Set(vs.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    // O que está na tela mais o que o arquivo usa, que vem resumido na carga:
    // a etiqueta que só sobrou em tarefa concluída continua filtrável.
    const usos = resumoArquivo?.usos;
    const projetosEmUso = [
      ...tarefas.flatMap(t => t.projetosDela),
      ...projetos.filter(p => usos?.projetos.includes(p.id)),
    ];
    const complexidadesEmUso = new Set([
      ...tarefas.map(t => t.complexidade ?? ''), ...(usos?.complexidades ?? []),
    ]);
    return {
      // O cliente na segunda linha: a casa tem dois projetos com o mesmo nome, e
      // numa lista de nomes soltos eles sao a mesma linha duas vezes. O filtro
      // casa por nome, entao nome repetido em dois clientes mostra os dois - e
      // e isso que ele vai filtrar.
      projeto: uniq(projetosEmUso.map(p => p.nome)).map(v => ({
        value: v,
        label: v,
        sub: [...new Set(projetosEmUso
          .filter(p => p.nome === v)
          .map(p => p.cliente_nome)
          .filter((c): c is string => !!c))].join(', ') || null,
      })),
      status: uniq([
        ...tarefas.map(t => t.status),
        ...Object.entries(resumoArquivo?.totais ?? {}).filter(([, n]) => n > 0).map(([e]) => e),
      ]).map(v => ({ value: v, label: v })),
      responsavel: uniq([
        ...tarefas.flatMap(t => nomesDosDonos(t, pessoas)),
        ...nomesDosDonos({ responsaveis: usos?.responsaveis ?? [] }, pessoas),
      ]).map(v => ({ value: v, label: v })),
      etiqueta: uniq([...tarefas.flatMap(t => t.etiquetas), ...(usos?.etiquetas ?? [])])
        .map(v => ({ value: v, label: v })),
      // Na ordem da escala, e não na de chegada. "Sem complexidade" só entra
      // quando existe alguma tarefa assim - que é quase sempre, no começo.
      complexidade: [
        ...COMPLEXIDADES.filter(c => complexidadesEmUso.has(c))
          .map(c => ({ value: c as string, label: c as string })),
        ...(complexidadesEmUso.has('') ? [{ value: '', label: 'Sem complexidade' }] : []),
      ],
      // A opção guarda o id e mostra o título: nomes se repetem entre projetos.
      entrega: [...new Map([...tarefas.flatMap(t => entregasDa(t)), ...(usos?.entregas ?? [])]
        .map(id => [String(id), tituloDeEntrega.get(id) ?? '']))
        .entries()]
        .filter(([, label]) => label)
        .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
        .map(([value, label]) => ({ value, label })),
    };
  }, [tarefas, projetos, resumoArquivo, pessoas, tituloDeEntrega]);

  const contagemDeFiltros = fProjeto.length + fStatus.length + fResponsavel.length
    + fEtiqueta.length + fEntrega.length + fComplexidade.length + (fPrazo.de || fPrazo.ate ? 1 : 0);
  const temFiltro = fProjeto.length + fStatus.length + fResponsavel.length
    + fEtiqueta.length + fEntrega.length + fComplexidade.length > 0 || !!busca.trim()
    || !!(fPrazo.de || fPrazo.ate);

  function limparFiltros() {
    setFProjeto([]); setFStatus([]); setFResponsavel([]); setFEtiqueta([]); setFEntrega([]);
    setFComplexidade([]);
    setFPrazo({ de: '', ate: '' });
    setBusca('');
  }

  /** Devolve `false` quando não gravou. O painel usa isso para continuar
   *  tratando o rascunho como não gravado e tentar de novo - senão uma recusa
   *  do servidor deixaria a tela achando que salvou. */
  async function salvar(r: Rascunho): Promise<boolean> {
    if (!r.projeto_id) { toast('error', 'Falta o projeto', 'Escolha a que projeto a tarefa pertence.'); return false; }
    if (!r.titulo.trim()) { toast('error', 'Falta o título', 'A tarefa precisa de um título.'); return false; }
    // O painel não fecha ao gravar: quem está escrevendo continua escrevendo, e
    // a gravação acontece por baixo. O que aparece na lista é pintado na hora;
    // se o servidor recusar, ela volta ao que era.
    const antes = projetos;
    // A descrição ainda a caminho não vai: o rascunho a tem vazia só porque o
    // texto não chegou, e gravar isso apagaria o de verdade.
    const semDescricao = r.id != null && descricaoPendenteRef.current === r.id;
    const { descricao: _descricao, ...semTexto } = r;
    const corpo = semDescricao ? semTexto : r;
    if (r.id) {
      const dono = pessoas.find(x => x.id === r.responsaveis[0]);
      const campos = {
        titulo: r.titulo, ...(semDescricao ? {} : { descricao: r.descricao }), status: r.status,
        prioridade: r.prioridade, complexidade: r.complexidade || null,
        prazo: r.prazo || null, etiquetas: r.etiquetas,
        entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
        entregas: entregasDoRascunho(r),
        responsaveis: r.responsaveis,
        responsavel_id: r.responsaveis[0] ?? null,
        responsavel_nome: dono?.nome ?? null,
        responsavel_foto: dono?.foto_url ?? null,
        projetos: [r.projeto_id, ...(r.projetos ?? [])],
      };
      // Em que projetos ela está sendo vista agora. Mudou a lista, não é pintar:
      // é tirar de um balde e pôr no outro.
      const ondeEsta = projetos.filter(p => (p.tarefas ?? []).some(t => t.id === r.id)).map(p => p.id);
      const ondeFica = campos.projetos;
      const mesmos = ondeEsta.length === ondeFica.length && ondeEsta.every(id => ondeFica.includes(id));
      if (mesmos) pintarTarefa(r.id, campos);
      else recolocarTarefa(r.id, ondeFica, campos);
    }
    setSalvando(true);
    // Rascunho sem id com uma criação em curso: espera o id e grava por cima,
    // em vez de criar uma segunda tarefa com o mesmo conteúdo.
    const jaCriada = !r.id && criando.current ? await criando.current : null;
    const alvo = r.id ?? jaCriada ?? undefined;
    const resposta = await api('', 'POST', {
      action: 'salvar_tarefa', ...corpo, id: alvo,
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
    // `alvo`, e não `r.id`: a tarefa criada há instantes já tem id, mas o
    // rascunho que disparou esta gravação ainda não o carregava.
    if (alvo) {
      const dono = pessoas.find(x => x.id === resposta?.responsavel_id);
      pintarTarefa(alvo, {
        titulo: r.titulo,
        status: String(resposta?.status ?? r.status),
        responsavel_id: resposta?.responsavel_id ?? null,
        responsavel_nome: dono?.nome ?? null,
        responsavel_foto: dono?.foto_url ?? null,
      });
    }
    // Tarefa nova: o id nasce no servidor, então ela entra na coluna agora -
    // montada do que a pessoa escreveu, sem recarregar a listagem inteira.
    if (!alvo && resposta?.id) {
      inserirTarefa(tarefaGravada(r, resposta, pessoas));
      // O painel continua aberto e passa a editar a tarefa que acabou de
      // nascer: sem o id, a gravação seguinte criaria outra.
      setForm(f => (f && !f.id ? { ...f, id: Number(resposta.id) } : f));
      toast('success', 'Tarefa criada');
    }
    // A explicação da etiqueta já virou comentário: mantê-la no rascunho a
    // reenviaria na gravação seguinte.
    if (r.comentario_etiqueta) setForm(f => (f ? { ...f, comentario_etiqueta: '' } : f));
    reconciliar();
    return true;
  }

  /** Move a tarefa de coluna. O campo depende do agrupamento: no quadro por
   *  status arrastar troca o status, no quadro por prioridade troca a
   *  prioridade. A pintura é otimista - arrastar tem que responder na hora - e a
   *  recarga em seguida traz a entrega já reavaliada. */
  async function mover(t: TarefaComProjeto, campo: 'status' | 'prioridade', valor: string) {
    const trava = campo === 'status' ? travaDaEtapa(t.projeto_id, valor) : null;
    if (trava) { setBarrado({ travas: [trava] }); return; }
    setProjetos(ps => ps.map(p => ({
      ...p,
      tarefas: (p.tarefas ?? []).map(x => (x.id === t.id ? { ...x, [campo]: valor } : x)),
    })));
    const r = await api('', 'POST', {
      action: 'salvar_tarefa', id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status, prioridade: t.prioridade,
      // A lista inteira de donos: só com o primeiro, arrastar o card tirava os
      // outros da tarefa.
      responsaveis: t.responsaveis ?? [], prazo: t.prazo, etiquetas: t.etiquetas,
      [campo]: valor,
    });
    if (r?.error) {
      // Desfaz só o campo movido: `t` carrega o projeto junto e devolvê-lo
      // inteiro sujaria a tarefa com um campo que não é dela.
      pintarTarefa(t.id, { [campo]: t[campo] });
      toast('error', 'Não foi possível mover', r.error);
      return;
    }
    reconciliar();
  }

  async function excluir(t: Tarefa) {
    setExcluindo(null);
    // Fecha o painel se a tarefa apagada for a que está aberta: deixá-lo no ar
    // mostrando uma tarefa que não existe mais convida a salvar de volta.
    setForm(f => (f?.id === t.id ? null : f));
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).filter(x => x.id !== t.id),
    })));
    const r = await api('', 'POST', { action: 'excluir_tarefa', id: t.id });
    if (r?.error) { setProjetos(antes); toast('error', 'Não foi possível excluir', r.error); return; }
    toast('success', 'Tarefa excluída');
    reconciliar();
  }

  // ── Seleção de várias tarefas ─────────────────────────────────────────────
  //
  // O gesto é o de toda tela de cards da casa, e mora em `useSelecao`: caixa
  // do card, Ctrl ou Shift com clique, clique simples quando já há alguma
  // marcada, e Esc para limpar.

  const podeSelecionar = podeEditar || podeExcluir;
  const [excluindoLote, setExcluindoLote] = useState(false);

  /** As tarefas na ordem em que estão na tela - coluna por coluna no quadro,
   *  grupo por grupo na lista. É nela que o Shift acha o intervalo. */
  const visiveis = useMemo(() => grupos.flatMap(g => g.tarefas), [grupos]);
  const sel = useSelecao(visiveis, {
    ativo: podeSelecionar,
    ocupado: !!form || !!excluindo || excluindoLote || !!barrado,
  });
  const { selecao, selecionadas, marcar, limpar: limparSelecao } = sel;
  const clicarTarefa = (t: TarefaComProjeto, e: React.MouseEvent) => sel.clicar(t, e, abrirEdicao);

  /** Muda o mesmo campo em todas as marcadas. Pinta antes, grava todas ao
   *  mesmo tempo, e devolve só as que o servidor recusou - as outras ficam.
   *  Cada uma passa pela mesma gravação da tarefa sozinha, então o diário, o
   *  aviso da etapa e o carimbo de conclusão saem iguais aos de um arraste. */
  async function alterarSelecionadas(
    pintura: Partial<Tarefa>, corpo: Record<string, unknown>, feito: (n: number) => string,
  ) {
    const chaves = Object.keys(pintura) as (keyof Tarefa)[];
    // A que já está como pedido não vai ao servidor: arrastar cinco cards para
    // a coluna onde dois já moram grava três, e o aviso conta três.
    const pedidas = selecionadas.filter(t =>
      chaves.some(k => JSON.stringify(t[k] ?? null) !== JSON.stringify(pintura[k] ?? null)));
    // As que o papel da pessoa não deixa ir ficam onde estão, sem piscar na
    // outra coluna: o papel é por projeto, e o lote pode misturar vários.
    const travaDe = (t: TarefaComProjeto) =>
      (pintura.status ? travaDaEtapa(t.projeto_id, pintura.status) : null);
    const travas = pedidas.flatMap(t => travaDe(t) ?? []);
    const alvo = pedidas.filter(t => !travaDe(t));
    if (travas.length) {
      setBarrado({ travas, titulo: alvo.length ? `${travas.length} de ${pedidas.length} não mudaram` : undefined });
    }
    if (alvo.length === 0) return;
    const antes = new Map(alvo.map(t => [t.id, t]));
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      tarefas: (p.tarefas ?? []).map(x => (antes.has(x.id) ? { ...x, ...pintura } : x)),
    })));
    const respostas = await Promise.all(alvo.map(t => api('', 'POST', {
      action: 'salvar_tarefa', id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status, prioridade: t.prioridade,
      responsaveis: t.responsaveis ?? [], prazo: t.prazo, etiquetas: t.etiquetas,
      ...corpo,
    }).catch(() => null)));
    const falhas = alvo.filter((_, i) => !respostas[i] || respostas[i].error);
    if (falhas.length > 0) {
      // Volta só o que mudou, e só nas recusadas: o resto da tarefa pode ter
      // sido editado por outra mão enquanto a gravação ia e voltava.
      const voltar = new Map(falhas.map(t => [t.id, t]));
      setProjetos(ps => ps.map(p => ({
        ...p,
        tarefas: (p.tarefas ?? []).map(x => {
          const original = voltar.get(x.id);
          if (!original) return x;
          const desfeito = { ...x };
          for (const k of chaves) (desfeito as Record<string, unknown>)[k] = original[k];
          return desfeito;
        }),
      })));
      const motivo = respostas.find(r => r?.error)?.error;
      toast('error',
        falhas.length === alvo.length ? 'Nada mudou' : `${falhas.length} de ${alvo.length} não mudaram`,
        motivo ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = alvo.length - falhas.length;
    if (certas > 0) toast('success', feito(certas));
    reconciliar();
  }

  /**
   * Soma ou tira responsáveis nas marcadas, cada uma com a lista dela: pôr uma
   * pessoa mantém quem já estava, e tirar mantém os outros. Pinta antes, grava
   * todas ao mesmo tempo e devolve só as recusadas, como `alterarSelecionadas`.
   */
  async function alterarResponsaveis(calcular: (atual: string[]) => string[], feito: (n: number) => string) {
    const novas = new Map<number, string[]>();
    for (const t of selecionadas) {
      const atual = t.responsaveis ?? (t.responsavel_id ? [t.responsavel_id] : []);
      const lista = calcular(atual);
      if (JSON.stringify(lista) !== JSON.stringify(atual)) novas.set(t.id, lista);
    }
    const alvo = selecionadas.filter(t => novas.has(t.id));
    if (alvo.length === 0) return;
    // O dono principal é o primeiro da lista, como na gravação da tarefa.
    const pintura = (lista: string[]) => {
      const dono = pessoas.find(p => p.id === lista[0]);
      return {
        responsaveis: lista, responsavel_id: dono?.id ?? null,
        responsavel_nome: dono?.nome ?? null, responsavel_foto: dono?.foto_url ?? null,
      };
    };
    const antes = new Map(alvo.map(t => [t.id, t]));
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p,
      tarefas: (p.tarefas ?? []).map(x => (novas.has(x.id) ? { ...x, ...pintura(novas.get(x.id)!) } : x)),
    })));
    const respostas = await Promise.all(alvo.map(t => api('', 'POST', {
      action: 'salvar_tarefa', id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status, prioridade: t.prioridade,
      responsaveis: novas.get(t.id), prazo: t.prazo, etiquetas: t.etiquetas,
    }).catch(() => null)));
    const falhas = alvo.filter((_, i) => !respostas[i] || respostas[i].error);
    if (falhas.length > 0) {
      setProjetos(ps => ps.map(p => ({
        ...p,
        tarefas: (p.tarefas ?? []).map(x => {
          const original = falhas.find(f => f.id === x.id) && antes.get(x.id);
          return original ? { ...x, ...pintura(original.responsaveis ?? []) } : x;
        }),
      })));
      const motivo = respostas.find(r => r?.error)?.error;
      toast('error',
        falhas.length === alvo.length ? 'Nada mudou' : `${falhas.length} de ${alvo.length} não mudaram`,
        motivo ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = alvo.length - falhas.length;
    if (certas > 0) toast('success', feito(certas));
    reconciliar();
  }

  async function excluirSelecionadas() {
    const alvo = selecionadas;
    setExcluindoLote(false);
    if (alvo.length === 0) return;
    const ids = new Set(alvo.map(t => t.id));
    // A gaveta aberta numa das apagadas fecha junto, como no excluir de uma.
    setForm(f => (f?.id != null && ids.has(f.id) ? null : f));
    const antes = projetos;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).filter(x => !ids.has(x.id)),
    })));
    limparSelecao();
    const respostas = await Promise.all(alvo.map(t =>
      api('', 'POST', { action: 'excluir_tarefa', id: t.id }).catch(() => null)));
    const falhas = new Set(alvo.filter((_, i) => !respostas[i] || respostas[i].error).map(t => t.id));
    if (falhas.size > 0) {
      // As recusadas voltam para o projeto de onde saíram; as outras já foram.
      setProjetos(ps => ps.map(p => {
        const original = antes.find(a => a.id === p.id)?.tarefas ?? [];
        const voltam = original.filter(t => falhas.has(t.id) && !(p.tarefas ?? []).some(x => x.id === t.id));
        return voltam.length ? { ...p, tarefas: [...(p.tarefas ?? []), ...voltam] } : p;
      }));
      toast('error',
        falhas.size === alvo.length ? 'Nada foi excluído' : `${falhas.size} de ${alvo.length} não foram excluídas`,
        respostas.find(r => r?.error)?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = alvo.length - falhas.size;
    if (certas > 0) toast('success', certas === 1 ? 'Tarefa excluída' : `${certas} tarefas excluídas`);
    reconciliar();
  }

  const nTarefas = (n: number) => (n === 1 ? '1 tarefa' : `${n} tarefas`);
  const selecaoProps = podeSelecionar ? {
    selecao, onMarcar: marcar, onClicar: clicarTarefa, onAlternarGrupo: sel.alternarGrupo,
  } : undefined;

  /** Marca ou desmarca a etapa como recolhida por padrão, direto do quadro.
   *  Pinta na hora e grava: é ajuste de um clique, e esperar a resposta para a
   *  coluna reagir faria o botão parecer travado. */
  async function fixarRecolhida(etapaId: number) {
    setEtapas(es => es.map(e => (e.id === etapaId
      ? { ...e, always_collapsed: e.always_collapsed ? 0 : 1 } : e)));
    const r = await api('', 'POST', { action: 'toggle_collapsed_tarefa_status', id: etapaId });
    if (r?.error) {
      setEtapas(es => es.map(e => (e.id === etapaId
        ? { ...e, always_collapsed: e.always_collapsed ? 0 : 1 } : e)));
      toast('error', 'Não foi possível mudar a etapa', r.error);
    }
  }

  /** Monta o pacote de exportação a partir do que está na tela. Sai o recorte
   *  filtrado, e não a base inteira: quem acabou de filtrar não quer o resto.
   *  Projeto entra com o diretório dele - ficha, equipe e entregas -, porque
   *  tarefa fora do contexto do projeto não serve nem para planilha nem para
   *  alimentar uma IA. */
  function montarPacote(
    lista: TarefaComProjeto[],
    conversas: Map<number, ComentarioExport[]>,
    passos: Map<number, SubtarefaExport[]>,
  ): PacoteExport {
    const porProjeto = new Map<string, TarefaComProjeto[]>();
    for (const t of lista) {
      const lista = porProjeto.get(t.projeto.id);
      if (lista) lista.push(t); else porProjeto.set(t.projeto.id, [t]);
    }
    const recorte = [
      fProjeto.length && `projeto: ${fProjeto.join(', ')}`,
      fStatus.length && `etapa: ${fStatus.join(', ')}`,
      fResponsavel.length && `responsável: ${fResponsavel.join(', ')}`,
      fEtiqueta.length && `etiqueta: ${fEtiqueta.join(', ')}`,
      busca.trim() && `busca: "${busca.trim()}"`,
    ].filter(Boolean).join(' · ');

    return {
      gerado_em: new Date(),
      filtro: recorte || null,
      projetos: [...porProjeto.entries()].map(([id, tarefas]) => {
        const p = projetos.find(x => x.id === id)!;
        const gestor = p.equipe.find(m => m.papel === 'Gestor');
        return {
          codigo: p.codigo ?? null,
          nome: p.nome,
          cliente: p.cliente_nome ?? null,
          descricao: p.descricao ?? null,
          status: p.status,
          prioridade: p.prioridade ?? null,
          gestor: gestor?.nome ?? null,
          data_inicio: p.data_inicio ?? null,
          previsao_entrega: p.previsao_entrega ?? null,
          equipe: p.equipe.map(m => ({ nome: m.nome, papel: m.papel })),
          entregas: (p.entregas ?? []).map(e => ({
            titulo: e.titulo, status: e.status, prazo: e.prazo,
            marcador: e.marcador, submarcador: e.submarcador,
          })),
          tarefas: tarefas.map(t => ({
            titulo: t.titulo,
            descricao: t.descricao ?? null,
            status: t.status,
            prioridade: t.prioridade ?? null,
            complexidade: t.complexidade ?? null,
            responsavel_nome: nomesDosDonos(t, pessoas).join(', ') || null,
            prazo: t.prazo ?? null,
            etiquetas: t.etiquetas ?? [],
            concluida_em: t.concluida_em ?? null,
            // A caixa do arquivo é a mesma coluna do quadro: quem decide se a
            // tarefa está concluída é a etapa dela, e não o carimbo - uma
            // arrastada para "Concluída" antes de o carimbo existir não tem um.
            feita: et.fecha(t.status),
            entrega_titulo: (p.entregas ?? []).find(e => e.id === t.entrega_id)?.titulo ?? null,
            subtarefas: passos.get(t.id) ?? [],
            comentarios: conversas.get(t.id) ?? [],
          })),
        };
      }),
    };
  }

  /** A conversa de todas as tarefas do recorte, numa chamada só. O card carrega
   *  a dele quando é aberto; aqui seria uma requisição por tarefa. Se a busca
   *  falhar, a exportação continua sem os comentários: perder o arquivo inteiro
   *  por causa deles seria pior do que entregá-lo incompleto. */
  async function buscarConversas(ids: number[]): Promise<Map<number, ComentarioExport[]>> {
    const mapa = new Map<number, ComentarioExport[]>();
    if (ids.length === 0) return mapa;
    try {
      const dados = await api(`?action=tarefas_comentarios&ids=${ids.join(',')}`);
      for (const c of (dados?.comentarios ?? []) as any[]) {
        const id = Number(c.tarefa_id);
        const lista = mapa.get(id) ?? [];
        lista.push({
          id: Number(c.id),
          pai: c.pai_id == null ? null : Number(c.pai_id),
          autor: String(c.usuario_nome ?? 'Alguém'),
          em: String(c.criado_em ?? ''),
          texto: String(c.texto ?? ''),
          resposta: c.pai_id != null,
          // O servidor manda os nomes numa string só, separados por barra: uma
          // linha por anexo faria a conversa vir multiplicada.
          anexos: String(c.anexos ?? '').split('|').filter(Boolean),
        });
        mapa.set(id, lista);
      }
    } catch { /* segue sem a conversa */ }
    return mapa;
  }

  /** O checklist de todas as tarefas do recorte, numa chamada só. Mesmo acordo
   *  da conversa: se a busca falhar, o arquivo sai sem os passos em vez de não
   *  sair. */
  async function buscarPassos(ids: number[]): Promise<Map<number, SubtarefaExport[]>> {
    const mapa = new Map<number, SubtarefaExport[]>();
    if (ids.length === 0) return mapa;
    try {
      const dados = await api(`?action=tarefas_subtarefas&ids=${ids.join(',')}`);
      const porTarefa = new Map<number, any[]>();
      for (const p of (dados?.subtarefas ?? []) as any[]) {
        const id = Number(p.tarefa_id);
        porTarefa.set(id, [...(porTarefa.get(id) ?? []), p]);
      }
      for (const [id, linhas] of porTarefa) mapa.set(id, passosEmOrdem(linhas));
    } catch { /* segue sem o checklist */ }
    return mapa;
  }

  async function exportarComo(formato: FormatoExport) {
    if (totalDoRecorte === 0 && filtradas.length === 0) {
      toast('error', 'Nada para exportar', 'O recorte atual não tem nenhuma tarefa.');
      return;
    }
    // O arquivo sai inteiro, e não só as páginas que desceram, e com a
    // descrição de tudo - que a tela não tem. As duas buscas vão juntas.
    const foraDoArquivo = filtradas.filter(t => !arquivo.has(t.status));
    const doArquivo = new URLSearchParams({
      action: 'tarefas_sob_demanda', descricao: '1', limite: 'tudo',
      ordem, recentes: recentes ? '1' : '0', f: JSON.stringify(filtro),
    });
    const [daqui, dele] = await Promise.all([
      foraDoArquivo.length
        ? api(`?action=tarefas_sob_demanda&escopo=todas&descricao=1&limite=tudo&ids=${foraDoArquivo.map(t => t.id).join(',')}`)
        : Promise.resolve({ tarefas: [] }),
      arquivo.size ? api(`?${doArquivo.toString()}`) : Promise.resolve({ tarefas: [] }),
    ]);
    if (!Array.isArray(daqui?.tarefas) || !Array.isArray(dele?.tarefas)) {
      toast('error', 'Não foi possível exportar', 'As tarefas não vieram do servidor. Tente de novo.');
      return;
    }
    const texto = new Map((daqui.tarefas as Tarefa[]).map(t => [t.id, t.descricao ?? null]));
    const lista = [
      ...foraDoArquivo.map(t => ({ ...t, descricao: texto.get(t.id) ?? t.descricao ?? null })),
      ...tarefasDosProjetos(juntarTarefas(projetos.map(p => ({ ...p, tarefas: [] })), dele.tarefas as Tarefa[])),
    ].sort(compararTarefas<TarefaComProjeto>(ordem, recentes, t => t.projeto.nome));
    const ids = lista.map(t => t.id);
    const [conversas, passos] = await Promise.all([
      buscarConversas(ids), buscarPassos(ids),
    ]);
    exportar(formato, montarPacote(lista, conversas, passos));
    if (formato === 'pdf') {
      toast('info', 'Escolha "Salvar como PDF"', 'O PDF sai pela caixa de impressão do navegador.');
    }
  }

  /** Rascunho de tarefa nova. Nasce com quem está criando como responsável: é
   *  quem vai tocar a tarefa na maioria das vezes, e deixar o campo vazio
   *  produzia uma fila de tarefas sem dono que ninguém revisava depois. Continua
   *  sendo um padrão, não uma regra - o campo está aberto para trocar ou para
   *  deixar sem responsável antes de salvar. */
  const tarefaNova = (): Rascunho => ({
    ...VAZIO,
    status: entrada,
    projeto_id: projetos[0]?.id ?? '',
    responsaveis: usuario?.id ? [usuario.id] : [],
  });

  /** O estado em que a tarefa foi criada. Serve para saber, ao fechar, se
   *  alguém chegou a mexer nela. */
  const nasceuAssim = useRef<string | null>(null);

  /** A criação em curso, enquanto o id não voltou. Quem precisar do id espera
   *  por ela em vez de criar uma segunda tarefa. */
  const criando = useRef<Promise<number | null> | null>(null);

  /** "Nova tarefa" cria de verdade, e não abre um formulário em branco: daqui em
   *  diante tudo o que se digita grava sozinho, e um rascunho que só existe na
   *  tela seria a única coisa do sistema que ainda dependeria de alguém apertar
   *  um botão.
   *
   *  O painel abre no clique, e a criação corre por baixo: esperar a ida e a
   *  volta para abrir punha meio segundo de nada entre o clique e o cursor no
   *  campo do título. */
  function novaTarefa(status?: string) {
    // Vindo do "+" de uma coluna, a tarefa nasce naquela etapa: quem pede uma
    // tarefa dali já disse em que ponto do fluxo ela entra, e abrir na etapa de
    // entrada obrigaria a corrigir logo em seguida.
    const etapa = status || entrada;
    const partida = tarefaNova();
    // O projeto de partida é só o primeiro da lista. Se nele a etapa pedida não
    // é desta pessoa, a tarefa nasce no primeiro em que é.
    const naPartida = etapa === entrada ? null : travaDaEtapa(partida.projeto_id, etapa);
    const projetoId = naPartida ? projetos.find(p => !travaDaEtapa(p.id, etapa))?.id : partida.projeto_id;
    if (projetoId === undefined) {
      if (naPartida) setBarrado({ travas: [naPartida], titulo: `Você não cria em "${etapa}"` });
      return;
    }
    const base = { ...partida, projeto_id: projetoId, titulo: TITULO_PADRAO, status: etapa };
    nasceuAssim.current = JSON.stringify(base);
    setForm(base);
    criando.current = api('', 'POST', { action: 'salvar_tarefa', ...base, entrega_id: null })
      .then(r => {
        if (r?.error) { toast('error', 'Não foi possível criar', r.error); return null; }
        const id = Number(r.id);
        inserirTarefa(tarefaGravada({ ...base, id }, r, pessoas));
        // O id chega depois da abertura: sem ele no rascunho, a gravação
        // seguinte criaria outra tarefa.
        setForm(f => (f && !f.id ? { ...f, id } : f));
        reconciliar();
        return id;
      });
  }

  /** Fechar o painel. A tarefa que ninguém tocou não fica: abrir e desistir não
   *  deveria deixar "Sem título" no quadro de todo mundo. Qualquer alteração,
   *  por menor que seja, já a torna trabalho de alguém - e aí ela permanece. */
  async function fecharTarefa() {
    const atual = form;
    setForm(null);
    setDescricaoPendente(null);
    descricaoPendenteRef.current = null;
    if (!atual || nasceuAssim.current === null) return;
    const intacta = JSON.stringify({ ...atual, id: undefined }) === nasceuAssim.current;
    nasceuAssim.current = null;
    if (!intacta) return;
    // Fechou antes de o id chegar: espera, senão a tarefa nasceria logo depois
    // e ficaria no quadro justamente por ter sido abandonada.
    const id = atual.id ?? (criando.current ? await criando.current : null);
    if (!id) return;
    mudancasRef.current++;
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).filter(x => x.id !== id),
    })));
    await api('', 'POST', { action: 'excluir_tarefa', id });
  }

  /** Cria uma cópia da tarefa, igual em tudo: mesma etapa, mesmo responsável,
   *  mesmo prazo, mesmas etiquetas - e a mesma data de conclusão, quando há uma,
   *  para a cópia nascer na mesma coluna e no mesmo dia da original. Só o título
   *  ganha " (cópia)", senão ficam duas linhas idênticas no quadro. */
  async function duplicar(t: Tarefa) {
    // A cópia leva a descrição, e a tarefa do quadro veio sem ela: busca antes.
    // Sem o texto, a cópia não sai - sairia pela metade sem ninguém notar.
    const descricao = typeof t.descricao === 'string' ? t.descricao : (await buscarTarefa(t.id))?.descricao;
    if (descricao === undefined) {
      toast('error', 'Não foi possível duplicar', 'A tarefa original não veio do servidor. Tente de novo.');
      return;
    }
    // Numa etapa que não é desta pessoa, a cópia nasce na de entrada, aberta.
    const etapa = travaDaEtapa(t.projeto_id, t.status) ? entrada : t.status;
    const concluidaEm = etapa === t.status ? t.concluida_em : null;
    const r = await api('', 'POST', {
      action: 'salvar_tarefa',
      projeto_id: t.projeto_id, projetos: t.projetos ?? [t.projeto_id],
      entrega_id: t.entrega_id,
      titulo: `${t.titulo} (cópia)`, descricao,
      status: etapa, prioridade: t.prioridade, complexidade: t.complexidade ?? '',
      responsaveis: t.responsaveis, responsavel_id: t.responsavel_id, entregas: t.entregas,
      prazo: t.prazo, etiquetas: t.etiquetas,
      concluida_em: concluidaEm,
    });
    if (r?.error) { toast('error', 'Não foi possível duplicar', r.error); return; }
    // A cópia entra na coluna com o id que acabou de voltar, e não depois de
    // uma listagem inteira.
    if (r?.id) {
      inserirTarefa({
        ...t, id: Number(r.id), titulo: `${t.titulo} (cópia)`, descricao,
        status: etapa, concluida_em: concluidaEm,
        ordem: Number(r.ordem ?? t.ordem),
        criado_em: String(r.criado_em ?? new Date().toISOString()),
        comentarios: 0, anexos: 0,
      });
    }
    toast('success', 'Tarefa duplicada', etapa === t.status ? undefined : `A cópia nasceu em "${etapa}".`);
    reconciliar();
  }

  /** A tarefa que está sendo transformada em chamado (o diálogo aberto). */
  const [virando, setVirando] = useState<Tarefa | null>(null);
  /** As etiquetas de uma tarefa, no quadro e na ficha aberta, de uma vez. */
  function trocarEtiquetas(id: number, etiquetas: string[]) {
    setProjetos(ps => ps.map(p => ({
      ...p, tarefas: (p.tarefas ?? []).map(x => (x.id === id ? { ...x, etiquetas } : x)),
    })));
    setForm(f => (f && f.id === id ? { ...f, etiquetas } : f));
  }
  /** Transforma a tarefa em chamado: as etiquetas de chamado entram na hora, e
   *  saem se o servidor recusar. O número só ele sabe, e vem no aviso. */
  async function virarChamado(t: Tarefa, dados: DadosDoChamado) {
    const antes = t.etiquetas ?? [];
    const tipo = dados.tipo === 'bug' ? 'Bug' : 'Melhoria';
    const novas = [...antes];
    for (const e of ['Cliente', 'Chamado', tipo]) if (!novas.includes(e)) novas.push(e);
    mudancasRef.current++;
    trocarEtiquetas(t.id, novas);
    const r = await api('', 'POST', { action: 'tarefa_virar_chamado', tarefa_id: t.id, ...dados });
    if (!r?.ok) {
      trocarEtiquetas(t.id, antes);
      toast('error', 'A tarefa não virou chamado', r?.error ?? 'O servidor não respondeu. Tente de novo.');
      return;
    }
    if (Array.isArray(r.etiquetas)) trocarEtiquetas(t.id, r.etiquetas);
    toast('success', `Virou o chamado nº ${r.numero}`, 'O cliente já acompanha pelo painel de chamados do projeto.');
    reconciliar();
  }

  /** A ficha abre no clique, e a descrição - que a carga do quadro não traz -
   *  desce em seguida. Enquanto ela não chega, o campo mostra o giro e a
   *  gravação não a manda (ver `salvar`). */
  function abrirEdicao(t: Tarefa) {
    const semTexto = typeof t.descricao !== 'string';
    setForm({
      id: t.id, projeto_id: t.projeto_id,
      // O campo "Também em" mostra os outros, sem o principal.
      projetos: (t.projetos ?? []).filter(id => id !== t.projeto_id),
      entrega_id: t.entrega_id ? String(t.entrega_id) : '',
      entregas: entregasDa(t).slice(1).map(String),
      titulo: t.titulo, descricao: t.descricao ?? '', status: t.status,
      prioridade: t.prioridade ?? PRIORIDADE_PADRAO, complexidade: t.complexidade ?? '',
      responsaveis: t.responsaveis ?? [],
      prazo: t.prazo ?? '', etiquetas: t.etiquetas,
    });
    setDescricaoPendente(semTexto ? t.id : null);
    descricaoPendenteRef.current = semTexto ? t.id : null;
    if (!semTexto) return;
    void buscarTarefa(t.id).then(cheia => {
      // Outra ficha abriu, ou esta fechou, enquanto o texto vinha.
      if (descricaoPendenteRef.current !== t.id) return;
      if (!cheia) {
        // Sem o texto a descrição continua travada: liberar o campo vazio
        // deixaria gravar o nada por cima do que está no banco.
        toast('error', 'A descrição não veio', 'Feche a tarefa e abra de novo para editar a descrição.');
        return;
      }
      const texto = cheia.descricao ?? '';
      setForm(f => (f?.id === t.id ? { ...f, descricao: texto } : f));
      // Fica guardada na lista, para a próxima abertura não buscar de novo.
      setProjetos(ps => ps.map(p => ({
        ...p, tarefas: (p.tarefas ?? []).map(x => (x.id === t.id ? { ...x, descricao: texto } : x)),
      })));
      setDescricaoPendente(null);
      descricaoPendenteRef.current = null;
    });
  }

  /** Quantas vezes uma tarefa tomou o lugar de outra na ficha aberta. */
  const [vezDaFicha, setVezDaFicha] = useState(0);
  /** Abre a tarefa relacionada no lugar desta. O que estava na pausa da
   *  digitação a ficha que sai grava sozinha. */
  async function abrirRelacionada(id: number) {
    // Por cima de outra tela, quem diz qual é a ficha é o endereço.
    if (soFicha) {
      const r = lerRota();
      navegar({ ...r, params: { ...r.params, ficha: `tarefa.${id}` } }, 'replace');
      return;
    }
    let t = tarefas.find(x => x.id === id);
    if (!t) {
      // Do arquivo, que não vem na carga: pede ao servidor, como o link faz.
      const achada = await buscarTarefa(id);
      const juntos = achada ? juntarTarefas(projetosRef.current, [achada]) : null;
      const dela = juntos ? tarefasDosProjetos(juntos).find(x => x.id === id) : undefined;
      if (juntos && dela) {
        setProjetos(juntos);
        setContadas(c => new Map(c).set(id, dela));
        t = dela;
      }
    }
    if (!t) {
      toast('error', 'Tarefa não encontrada', 'Ela foi excluída, ou é de um projeto que você não vê.');
      return;
    }
    nasceuAssim.current = null;
    setVezDaFicha(n => n + 1);
    abrirEdicao(t);
  }
  // Fechou de vez: a próxima abre com a entrada de sempre.
  useEffect(() => { if (!form) setVezDaFicha(0); }, [form]);

  // Só a ficha: quando ela fecha, a camada inteira vai junto.
  const fichaJaAbriu = useRef(false);
  useEffect(() => {
    if (!soFicha) return;
    if (form) { fichaJaAbriu.current = true; return; }
    if (fichaJaAbriu.current) onFechouFicha?.();
  }, [form, soFicha]);

  // A gaveta da tarefa que veio da busca, assim que ela aparece na listagem.
  // Os filtros são limpos junto: achar pelo nome e cair numa tela que esconde
  // justamente aquela tarefa seria o mesmo que não ter achado.
  /** O link que foi pedido ao servidor, e se a resposta ainda está a caminho. */
  const alvoBuscado = useRef<{ id: number; buscando: boolean } | null>(null);
  useEffect(() => {
    if (alvoDaBusca == null) return;
    const t = tarefas.find(x => x.id === alvoDaBusca);
    if (!t) {
      if (carregando) return;
      // A listagem já chegou e a tarefa não está nela: o link aponta para uma
      // tarefa excluída, para um projeto que esta pessoa não enxerga - ou só
      // para uma do arquivo, que não vem na carga. Pede ao servidor antes de
      // dizer que não existe.
      const naoAchou = () => {
        setAlvoDaBusca(null);
        onAbriu?.();
        esquecerFicha('tarefas');
        toast('error', 'Tarefa não encontrada',
          'O link aponta para uma tarefa que não existe mais ou que você não pode ver.');
        if (soFicha) onFechouFicha?.();
      };
      const pedido = alvoBuscado.current;
      if (pedido?.id === alvoDaBusca) {
        // A resposta já veio e não trouxe a tarefa; a caminho, espera.
        if (!pedido.buscando) naoAchou();
        return;
      }
      const id = alvoDaBusca;
      alvoBuscado.current = { id, buscando: true };
      void buscarTarefa(id).then(achada => {
        alvoBuscado.current = { id, buscando: false };
        const juntos = achada ? juntarTarefas(projetosRef.current, [achada]) : null;
        const dela = juntos && tarefasDosProjetos(juntos).find(x => x.id === id);
        if (!juntos || !dela) { naoAchou(); return; }
        setProjetos(juntos);
        // Veio como o servidor a conta: entra na referência da conta do arquivo.
        setContadas(c => new Map(c).set(id, dela));
      });
      return;
    }
    alvoBuscado.current = null;
    setAlvoDaBusca(null);
    setFProjeto([]);
    setFStatus([]);
    setFResponsavel([]);
    setFEtiqueta([]);
    setFEntrega([]);
    abrirEdicao(t);
    onAbriu?.();
  }, [alvoDaBusca, tarefas, carregando]);

  if (!pode('tarefas:ver')) {
    return (
      <div className="admin-content-wrap">
        <div className="perfil-vazio">
          <IconAlert size={16} />
          <p className="perfil-vazio-titulo">Sem acesso</p>
          <p className="perfil-vazio-desc">Seu perfil não enxerga as tarefas.</p>
        </div>
      </div>
    );
  }

  // A ficha da tarefa: ao lado do quadro em janela larga, como no mockup, e
  // na gaveta por cima nas estreitas, onde nao ha lado para ela.
  const fichaDaTarefa = form && (
        // A chave troca quando uma relacionada abre no lugar: a ficha guarda o que
        // já gravou, e herdar isso da anterior gravaria a nova sem ninguém mexer.
        <FormularioTarefa key={vezDaFicha}
          rascunho={form}
          projetos={projetos}
          etapas={etapas}
          etiquetas={etiquetas}
          etiquetaPorPapel={etiquetaPorPapel}
          usuarioId={usuario?.id}
          etq={etq}
          pessoas={pessoas}
          salvando={salvando}
          descricaoCarregando={descricaoPendente != null && descricaoPendente === form.id}
          somenteLeitura={!podeEditar}
          podeComentar={pode('tarefas:comentar')}
          travaDaEtapa={travaDaEtapa}
          api={api}
          onMudar={setForm}
          onFechar={() => void fecharTarefa()}
          onConversaMudou={reconciliar}
          onAbrirTarefa={id => void abrirRelacionada(id)}
          onRelacionou={() => { nasceuAssim.current = null; }}
          semEntrada={soFicha || vezDaFicha > 0}
          onSalvar={() => salvar(form)}
          onExcluir={podeExcluir && form.id ? () => {
            const alvo = tarefas.find(x => x.id === form.id);
            if (alvo) setExcluindo(alvo);
          } : undefined}
          onDuplicar={podeEditar && form.id ? () => {
            const alvo = tarefas.find(x => x.id === form.id);
            if (alvo) void duplicar(alvo);
          } : undefined}
          onVirarChamado={podeEditar && form.id && form.projeto_id && !veioDeChamado(form) ? () => {
            const alvo = tarefas.find(x => x.id === form.id);
            if (alvo) setVirando(alvo);
          } : undefined}
          // Criar entrega é editar projeto: sem essa permissão o seletor não
          // oferece, em vez de oferecer e o servidor recusar.
          onEntregaCriada={pode('projetos:editar') ? (projetoId, entrega) => {
            mudancasRef.current++;
            setProjetos(ps => ps.map(x => (x.id === projetoId
              ? { ...x, entregas: [...(x.entregas ?? []), entrega] } : x)));
          } : undefined}
        />
  );

  // Por cima de outra tela, só a ficha e o que nasce dela.
  if (soFicha) {
    return (
      <>
        {fichaDaTarefa}
        {excluindo && (
          <ConfirmarExclusao titulo={excluindo.titulo}
            aviso={veioDeChamado(excluindo) ? AVISO_DO_CHAMADO : undefined}
            onCancelar={() => setExcluindo(null)}
            onConfirmar={() => void excluir(excluindo)} />
        )}
        {virando && (
          <VirarChamado titulo={virando.titulo} onFechar={() => setVirando(null)}
            onConfirmar={dados => { const t = virando; setVirando(null); void virarChamado(t, dados); }} />
        )}
        {barrado && <AvisoDaTrava barrado={barrado} onFechar={() => setBarrado(null)} />}
      </>
    );
  }

  return (
    // O selo de retorno dos cards, da lista e da tabela sai das etapas daqui.
    <RegraDoRetornoNoQuadro.Provider value={regraRetorno}>
    <div className="admin-content-wrap pagina-cristal pagina-tarefas">
      {/* A faixa do alto, no desenho do mockup: a area e o nome da tela, o dia
          de hoje, quem esta com trabalho aberto e quanto ainda esta na mesa. */}
      <FaixaDaPagina
        secao="Operação"
        titulo="Tarefas"
        itens={[
          { rotulo: 'Hoje', valor: hojePorExtenso() },
          ...(carregando ? [] : [
            {
              rotulo: 'Equipe nas tarefas',
              valor: equipe.length ? <FileiraDeCaras pessoas={equipe} /> : '-',
              dica: equipe.map(p => p.nome).join(', ') || 'Ninguém com tarefa aberta no recorte',
            },
            {
              rotulo: 'Em aberto',
              valor: resumo.abertas,
              nota: resumo.atrasadas ? `${resumo.atrasadas} atrasada${resumo.atrasadas === 1 ? '' : 's'}` : undefined,
              tom: resumo.atrasadas ? 'ruim' as const : undefined,
              dica: 'Tarefas ainda na mesa, e quantas delas passaram do prazo',
            },
          ]),
        ]}
      />

      <div className="tarefas-area">
      <section className="painel-principal">
        <div className="painel-principal-cabeca">
          <AbasPilula
            rotulo="Visão das tarefas"
            ativa={view}
            onTrocar={setView}
            abas={[
              { id: 'quadro', rotulo: 'Quadro' },
              { id: 'lista', rotulo: 'Lista' },
              { id: 'tabela', rotulo: 'Tabela' },
            ]}
          />
          {podeEditar && projetos.length > 0 && (
            <button type="button" className="botao-contorno" style={{ marginLeft: 'auto' }}
              onClick={() => void novaTarefa()}>
              <IconNovaTarefa size={15} />
              Criar tarefa
            </button>
          )}
        </div>

        {/* A busca a vista e os atalhos de todo dia na mesma linha; os filtros
            finos ficam atras de "Todos os filtros". */}
        <div className="painel-principal-barra">
          <label className="painel-busca painel-busca-larga">
            <IconSearch size={14} />
            <input value={busca} aria-label="Buscar tarefas"
              onChange={e => setBusca(e.target.value)}
              placeholder="Buscar tarefas"
              onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
            {busca && (
              <button type="button" className="painel-busca-limpar surge" aria-label="Limpar a busca"
                onClick={() => setBusca('')}>
                <IconX size={12} />
              </button>
            )}
          </label>
          <div className="painel-principal-ferramentas">
            {usuario && (
              <button type="button" className={`botao-fantasma${soMinhas ? ' ativo' : ''}`}
                aria-pressed={soMinhas} onClick={() => setSoMinhas(v => !v)}>
                <IconUser size={15} />
                Minhas tarefas
              </button>
            )}
            <button type="button" className={`botao-fantasma${recentes ? ' ativo' : ''}`}
              aria-pressed={recentes} onClick={() => setRecentes(v => !v)}>
              <IconRecentes size={15} />
              Recentes
            </button>
            <button type="button" className={`botao-fantasma${soRetornadas ? ' ativo' : ''}`}
              aria-pressed={soRetornadas} onClick={() => setSoRetornadas(v => !v)}
              title="As tarefas que voltaram da revisão ou de concluída e ainda não foram entregues de novo">
              <IconUndo size={15} />
              Retornadas
            </button>
            <button type="button" className={`botao-fantasma${soChamados ? ' ativo' : ''}`}
              aria-pressed={soChamados} onClick={() => setSoChamados(v => !v)}
              title="As tarefas que nasceram de um chamado do cliente">
              <IconChamado size={15} />
              Chamados
            </button>
            <button type="button" className={`botao-fantasma${filtrosAbertos || contagemDeFiltros ? ' ativo' : ''}`}
              aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(v => !v)}>
              <IconAjustes size={15} />
              Todos os filtros
              {contagemDeFiltros > 0 && <span className="botao-fantasma-conta surge">{contagemDeFiltros}</span>}
            </button>
            <span className="painel-principal-divisor" aria-hidden="true" />
            <SeletorLista valor={agrupamento} onChange={setAgrupamento} opcoes={AGRUPAMENTOS}
              icone={IconAgrupar} rotulo="Agrupar tarefas" />
            <SeletorLista valor={ordem} onChange={v => { setOrdem(v); setRecentes(false); }} opcoes={ORDENS}
              icone={IconOrdenar} rotulo="Ordenar tarefas" />
            {/* Exporta o que está filtrado. O `.md` existe para virar contexto
                de uma IA; os outros três, para planilha e para mandar adiante. */}
            <SeletorLista valor="" onChange={v => void exportarComo(v as FormatoExport)}
              opcoes={FORMATOS} icone={IconDownload} rotulo="Exportar" />
          </div>
        </div>

        {/* Os filtros finos nascem sob a barra e empurram o conteudo (no
            celular, sobem numa folha). */}
        <FiltrosDoPainel aberto={filtrosAbertos} onFechar={() => setFiltrosAbertos(false)}
          temFiltro={temFiltro} onLimpar={limparFiltros}
          total={totalDoRecorte} singular="tarefa" plural="tarefas">
          <FilterDropdown label="Projeto" values={fProjeto} options={opcoes.projeto} onChange={setFProjeto} />
          <FilterDropdown label="Status" values={fStatus} options={opcoes.status} onChange={setFStatus} />
          <FilterDropdown label="Responsável" values={fResponsavel} options={opcoes.responsavel} onChange={setFResponsavel} />
          <FilterDropdown label="Entrega" values={fEntrega} options={opcoes.entrega} onChange={setFEntrega} />
          <FilterDropdown label="Etiqueta" values={fEtiqueta} options={opcoes.etiqueta} onChange={setFEtiqueta} />
          <FilterDropdown label="Complexidade" values={fComplexidade} options={opcoes.complexidade}
            onChange={setFComplexidade} />
          <FiltroPeriodo label="Prazo" de={fPrazo.de} ate={fPrazo.ate}
            onChange={(de, ate) => setFPrazo({ de, ate })} />
        </FiltrosDoPainel>

        <div className={`painel-principal-corpo visao-${view} troca`} key={view}>
      {carregando ? (
        // O esqueleto imita a visão aberta: quadro vira cartões, o resto vira
        // linhas. Um giro no meio da tela não diria nada disso.
        view === 'quadro'
          ? <SkeletonCards cards={8} />
          : <SkeletonTabela linhas={7} colunas={[1, 4, 2, 2, 2, 2, 1, 1]} />
      ) : totalDoRecorte === 0 ? (
        <div className="admin-empty">
          <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={34} /></p>
          {/* Os atalhos da barra também recortam: com eles ligados e nada à
              vista, "nenhuma tarefa ainda" seria mentira. */}
          <p>{temFiltro || soMinhas || soRetornadas || soChamados ? 'Nenhuma tarefa para esse filtro' : 'Nenhuma tarefa ainda'}</p>
          {(temFiltro || soMinhas || soRetornadas || soChamados) && (
            <button
              style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: 'var(--gray2)', background: 'none', border: 'none', cursor: 'pointer' }}
              onClick={() => { limparFiltros(); setSoMinhas(false); setSoRetornadas(false); setSoChamados(false); }}>
              Limpar filtros
            </button>
          )}
        </div>
      ) : view === 'quadro' ? (
        <>
        <p className="quadro-titulo">
          Todas as tarefas
          <span>(<ContaAnimada valor={totalDoRecorte} /> {totalDoRecorte === 1 ? 'tarefa' : 'tarefas'})</span>
          {/* Fora do agrupamento por status o arquivo não aparece: dizer onde
              ele está evita que a conta menor pareça tarefa sumida. */}
          {agrupamento !== 'status' && arquivo.size > 0 && (
            <span className="quadro-titulo-nota surge">
              {[...arquivo].join(' e ')} ficam no agrupamento por status
            </span>
          )}
        </p>
        <Quadro travaDaEtapa={travaDaEtapa} grupos={grupos} pessoas={pessoas} agrupamento={agrupamento} et={et} etq={etq} podeEditar={podeEditar}
          abertaId={form?.id ?? null}
          onAbrir={abrirEdicao} onMover={mover}
          onCriarNaEtapa={podeEditar ? novaTarefa : undefined}
          onFixarRecolhida={pode('configuracoes:etapas') ? fixarRecolhida : undefined}
          onExcluir={podeExcluir ? setExcluindo : undefined}
          onDuplicar={podeEditar ? (x => void duplicar(x)) : undefined}
          onVirarChamado={podeEditar ? setVirando : undefined}
          selecao={selecaoProps}
          onMoverSelecao={(campo, valor) => void alterarSelecionadas(
            { [campo]: valor }, { [campo]: valor }, n => `${nTarefas(n)} em "${valor}"`)} />
        </>
      ) : view === 'lista' ? (
        <Lista grupos={grupos} pessoas={pessoas} et={et} etq={etq} podeExcluir={podeExcluir}
          abertaId={form?.id ?? null}
          onAbrir={abrirEdicao} onExcluir={setExcluindo} selecao={selecaoProps} />
      ) : (
        <Tabela grupos={grupos} pessoas={pessoas} et={et} etq={etq} podeExcluir={podeExcluir}
          onAbrir={abrirEdicao} onExcluir={setExcluindo} selecao={selecaoProps}
          onMarcarTodas={podeSelecionar ? (todas => (todas ? sel.marcarTodas() : limparSelecao())) : undefined} />
      )}
        </div>
      </section>
      </div>

      {/* O que se faz com todas as marcadas de uma vez. Cada ação só aparece
          para quem pode fazê-la com uma tarefa sozinha. */}
      {barrado && <AvisoDaTrava barrado={barrado} onFechar={() => setBarrado(null)} />}
      {podeSelecionar && (
        <BarraDeSelecao total={selecionadas.length} singular="tarefa selecionada"
          plural="tarefas selecionadas" onLimpar={limparSelecao}>
          {selecionadas.length < visiveis.length && (
            <AcaoDaBarra rotulo={`Selecionar todas (${visiveis.length})`} icone={<IconCheck size={13} />}
              onClick={sel.marcarTodas} />
          )}
          {podeEditar && (
            <AcaoDaBarra rotulo="Etapa" icone={<IconArrowRight size={13} />}
              opcoes={etapas.map(e => ({
                valor: e.nome, label: e.nome,
                icone: <span className="kanban-dot" style={{ background: et.cor(e.nome) }} />,
              }))}
              onEscolher={v => void alterarSelecionadas(
                { status: v }, { status: v }, n => `${nTarefas(n)} em "${v}"`)} />
          )}
          {podeEditar && (
            <AcaoDaBarra rotulo="Prioridade" icone={<IconPrioridadeAlta size={13} />}
              opcoes={PRIORIDADES.map(p => ({
                valor: p, label: p,
                icone: <span style={{ display: 'inline-flex', color: COR_PRIORIDADE[p] }}>
                  {ICONE_PRIORIDADE[p]?.({ size: 13 })}
                </span>,
              }))}
              onEscolher={v => void alterarSelecionadas(
                { prioridade: v }, { prioridade: v }, n => `${nTarefas(n)} com prioridade ${v}`)} />
          )}
          {podeEditar && (
            <AcaoDaBarra rotulo="Responsáveis" icone={<IconUser size={13} />} multipla
              opcoes={[
                { valor: '', label: 'Sem responsável', icone: <AvatarVazio size={18} /> },
                // Cada pessoa diz se já está em todas as marcadas, em algumas
                // ou em nenhuma: o clique põe em todas, ou tira de todas quando
                // ela já estava em todas. A lista fica aberta para somar várias.
                ...pessoas.map(p => {
                  const em = selecionadas.filter(t => (t.responsaveis ?? (t.responsavel_id ? [t.responsavel_id] : [])).includes(p.id)).length;
                  return {
                    valor: p.id, label: p.nome, icone: <Avatar nome={p.nome} foto={p.foto_url} size={18} />,
                    marca: (em === 0 ? 'nenhuma' : em === selecionadas.length ? 'todas' : 'algumas') as 'todas' | 'algumas' | 'nenhuma',
                  };
                }),
              ]}
              onEscolher={v => {
                if (!v) {
                  void alterarResponsaveis(() => [], n => `${nTarefas(n)} sem responsável`);
                  return;
                }
                const pessoa = pessoas.find(p => p.id === v);
                if (!pessoa) return;
                const emTodas = selecionadas.every(t => (t.responsaveis ?? (t.responsavel_id ? [t.responsavel_id] : [])).includes(v));
                void alterarResponsaveis(
                  atual => (emTodas ? atual.filter(x => x !== v) : atual.includes(v) ? atual : [...atual, v]),
                  n => (emTodas ? `${pessoa.nome} saiu de ${nTarefas(n)}` : `${pessoa.nome} entrou em ${nTarefas(n)}`));
              }} />
          )}
          {podeEditar && (
            <DatePicker allowPast value={prazoEmComum(selecionadas)}
              acao={{ rotulo: 'Prazo', icone: <IconCalendario size={13} />, semData: 'Sem prazo' }}
              onChange={v => void alterarSelecionadas(
                { prazo: v || null }, { prazo: v || null },
                n => (v ? `${nTarefas(n)} com prazo em ${dia(v)}` : `${nTarefas(n)} sem prazo`))} />
          )}
          {podeExcluir && (
            <AcaoDaBarra rotulo="Excluir" icone={<IconTrash size={13} />} perigo
              onClick={() => setExcluindoLote(true)} />
          )}
        </BarraDeSelecao>
      )}

      {excluindoLote && selecionadas.length > 0 && (
        <Dialogo
          titulo={selecionadas.length === 1 ? 'Excluir tarefa' : `Excluir ${selecionadas.length} tarefas`}
          descricao={selecionadas.length === 1
            ? <>Tem certeza que deseja excluir "<strong>{selecionadas[0].titulo}</strong>"?{veioDeChamado(selecionadas[0]) ? <> {AVISO_DO_CHAMADO}</> : null} Esta ação não pode ser desfeita.</>
            : <>As <strong>{selecionadas.length} tarefas</strong> selecionadas saem do quadro junto com a conversa,
              os anexos e o diário de cada uma.{selecionadas.some(veioDeChamado) ? <> {AVISO_DOS_CHAMADOS}</> : null} Esta
              ação não pode ser desfeita.</>}
          rotuloOk={selecionadas.length === 1 ? 'Excluir' : `Excluir ${selecionadas.length}`}
          onFechar={() => setExcluindoLote(false)}
          onConfirmar={() => void excluirSelecionadas()} />
      )}

      {fichaDaTarefa}

      {excluindo && (
        <ConfirmarExclusao titulo={excluindo.titulo}
          aviso={veioDeChamado(excluindo) ? AVISO_DO_CHAMADO : undefined}
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => void excluir(excluindo)} />
      )}
      {virando && (
        <VirarChamado titulo={virando.titulo} onFechar={() => setVirando(null)}
          onConfirmar={dados => { const t = virando; setVirando(null); void virarChamado(t, dados); }} />
      )}
    </div>
    </RegraDoRetornoNoQuadro.Provider>
  );
}

// ── Seleção ─────────────────────────────────────────────────────────────────

/** O que as três visões recebem para marcar tarefas. Ausente para quem não
 *  pode mexer em nenhuma: aí o clique só abre, como sempre foi. */
interface Selecao {
  selecao: Set<number>;
  onMarcar: (t: TarefaComProjeto, intervalo: boolean) => void;
  onClicar: (t: TarefaComProjeto, e: React.MouseEvent) => void;
  /** A caixa do cabeçalho da coluna ou do grupo: todas dele, ou nenhuma. */
  onAlternarGrupo: (ts: TarefaComProjeto[]) => void;
}

/** A caixa do cabeçalho, presa a um grupo de tarefas. */
function CaixaDoGrupoDeTarefas({ grupo, sel }: { grupo: Grupo; sel: Selecao }) {
  if (grupo.tarefas.length === 0) return null;
  return (
    <CaixaDoGrupo total={grupo.tarefas.length} nome={grupo.rotulo}
      marcadas={grupo.tarefas.filter(t => sel.selecao.has(t.id)).length}
      onAlternar={() => sel.onAlternarGrupo(grupo.tarefas)} />
  );
}

/** A caixa da casa, presa a uma tarefa. */
function CaixaDaTarefa({ t, sel }: { t: TarefaComProjeto; sel: Selecao }) {
  return (
    <CaixaDeMarcar marcada={sel.selecao.has(t.id)} rotulo={t.titulo}
      onMarcar={intervalo => sel.onMarcar(t, intervalo)} />
  );
}

// ── O fim do arquivo ────────────────────────────────────────────────────────

/** O giro no fim de um bloco do arquivo, que é também quem pede a próxima
 *  página: quando ele entra na área visível (com folga, para a página chegar
 *  antes de a rolagem bater no fim), chama `onVer`.
 *
 *  O observador é um só, da montagem ao fim: refeito a cada desenho, ele era
 *  desligado antes de avisar enquanto o número da coluna animava, e a
 *  primeira página não vinha. Quando uma página termina de chegar (`versao`
 *  muda), o giro é observado de novo: se desceu mas continua à vista - coluna
 *  curta, tela alta -, o observador não avisaria sozinho (para ele nada
 *  mudou), e a coluna pararia no meio. Pedido repetido não sai: quem carrega
 *  ignora enquanto uma página está a caminho. */
function MaisDoArquivo({ onVer, raiz, versao }: {
  onVer: () => void;
  /** A caixa que rola, quando não é a página (o corpo da coluna do quadro). */
  raiz?: React.RefObject<HTMLElement>;
  /** Muda a cada página que chega. */
  versao: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const aoVer = useRef(onVer);
  aoVer.current = onVer;
  const observador = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      vistos => { if (vistos.some(v => v.isIntersecting)) aoVer.current(); },
      { root: raiz?.current ?? null, rootMargin: '240px' },
    );
    io.observe(el);
    observador.current = io;
    return () => { io.disconnect(); observador.current = null; };
  }, [raiz]);
  useEffect(() => {
    const el = ref.current;
    const io = observador.current;
    if (!el || !io) return;
    io.unobserve(el);
    io.observe(el);
  }, [versao]);
  return (
    <div ref={ref} className="dux-spinner-row" aria-label="Carregando mais tarefas">
      <span className="dux-spinner sm" />
    </div>
  );
}

// ── Quadro ──────────────────────────────────────────────────────────────────

/** Carência antes de uma etapa recolhida voltar a recolher (ms). */
const RECOLHER_APOS_MS = 2000;
/** Tempo parado sobre a faixa antes de ela abrir - só atravessar o quadro com o
 *  mouse não deve disparar a expansão. */
const INTENCAO_MS = 200;

/** Uma coluna do quadro. Recolhe quando está vazia (padrão de todo board da
 *  casa) ou quando a etapa foi marcada como pontual em Configurações, e volta a
 *  abrir com intenção: mouse parado em cima, ou uma tarefa arrastada até ela. */
function Coluna({ grupo, pessoas, et, etq, podeEditar, arrastando, loteArrastado, isOver, onAbrir, onDragOver,
  onDragLeave, onDrop, onArrastar, onSoltar, onCriarNaEtapa, onFixarRecolhida, onExcluir, onDuplicar, onVirarChamado, selecao,
  abertaId, recusa }: {
  /** O card arrastado não pode vir para cá: a coluna se apaga e não abre vaga.
   *  Soltar ainda é aceito, porque é ele que traz o aviso com o motivo. */
  recusa: boolean;
  abertaId?: number | null;
  grupo: Grupo;
  pessoas: Pessoa[];
  et: Etapario;
  etq: Etiquetario;
  podeEditar: boolean;
  arrastando: number | null;
  /** O card arrastado está marcado junto com outros: todos eles vão. */
  loteArrastado: boolean;
  isOver: boolean;
  onAbrir: (t: Tarefa) => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onArrastar: (id: number) => void;
  onSoltar: () => void;
  /** Cria uma tarefa já nesta etapa. Só no agrupamento por status: nas outras
   *  dimensões a coluna não é uma etapa, e "criar aqui" não teria significado. */
  onCriarNaEtapa?: (status: string) => void;
  /** Ausente para quem não configura etapas, e fora do agrupamento por status. */
  onFixarRecolhida?: (etapaId: number) => void;
  /** Ausentes para quem não pode excluir / criar tarefa. */
  onExcluir?: (t: TarefaComProjeto) => void;
  onDuplicar?: (t: TarefaComProjeto) => void;
  /** Transformar em chamado: só na tarefa de projeto que ainda não é um. */
  onVirarChamado?: (t: TarefaComProjeto) => void;
  selecao?: Selecao;
}) {
  const [aberta, setAberta] = useState(false);
  /** O corpo esmaece no pé enquanto há card abaixo. A barra de rolagem da
   *  coluna é escondida, então sem este sinal o card cortado no fim lê como
   *  defeito da tela em vez de "role para ver o resto". */
  const corpo = useRef<HTMLDivElement>(null);
  // O quadro responde ao arraste: a coluna que recebe abre vaga na altura do
  // ponteiro, e quem muda de lugar ao soltar desliza até a posição nova.
  const vagaCol = useVagaDaColuna(corpo, grupo.chave, podeEditar && arrastando !== null && isOver && !recusa);
  useMovimentoDosCartoes(corpo, arrastando !== null);
  const [noFim, setNoFim] = useState(true);
  const conferirFim = useCallback(() => {
    const el = corpo.current;
    if (!el) return;
    setNoFim(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  }, []);
  // Confere ao montar e a cada mudança na lista: card que entra ou sai muda o
  // que há para rolar.
  useEffect(conferirFim, [conferirFim, grupo.tarefas.length, aberta, grupo.arquivo?.temMais]);
  const abrirTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fecharTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limparAbrir = () => { if (abrirTimer.current) { clearTimeout(abrirTimer.current); abrirTimer.current = null; } };
  const limparFechar = () => { if (fecharTimer.current) { clearTimeout(fecharTimer.current); fecharTimer.current = null; } };
  useEffect(() => () => { limparAbrir(); limparFechar(); }, []);

  const tarefas = grupo.tarefas;
  /** Quantas a etapa tem: no arquivo, mais do que as que já desceram. */
  const total = grupo.total ?? tarefas.length;
  const recolhivel = total === 0 || !!grupo.recolhida;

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
    isOver && !recusa ? 'drag-over' : '',
    recusa ? 'recusa-o-card' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      style={{ ['--col-color' as string]: grupo.cor }}
      onDragOver={e => {
        if (!podeEditar || arrastando === null) return;
        e.preventDefault();
        onDragOver();
        if (recusa) return;
        vagaCol.sobre(e.clientY);
        if (recolhivel) segurarAberta();
      }}
      onDragLeave={() => { onDragLeave(); if (recolhivel) agendarFechar(); }}
      onDrop={e => { e.preventDefault(); if (recolhivel) agendarFechar(); onDrop(); }}
      {...(recolhivel ? { onMouseEnter: entrou, onMouseLeave: saiu } : {})}
    >
      {recolhivel && (
        <div className="kanban-rail" aria-hidden="true">
          <span className="kanban-dot" style={{ background: grupo.cor }} />
          {total > 0 && <span className="kanban-rail-count">{total}</span>}
        </div>
      )}

      <div className="kanban-column-header">
        <div className="kanban-column-title" title={grupo.descricao ?? undefined}>
          {grupo.icone
            ? <span style={{ display: 'inline-flex', color: grupo.cor }}>{grupo.icone}</span>
            : <span className="kanban-dot" style={{ background: grupo.cor }} />}
          {grupo.rotulo}
        </div>
        {/* O subtotal colado no titulo: e a contagem daquela etapa, e no canto
            direito ele lia como um numero solto da coluna. */}
        <span className="kanban-conta-bolha"><ContaAnimada valor={total} /></span>
        {/* Marca a coluna inteira: o pedido comum é "todas desta etapa", e
            clicar card a card é o que a seleção existe para evitar. */}
        {selecao && <CaixaDoGrupoDeTarefas grupo={grupo} sel={selecao} />}
        {/* Manter a etapa recolhida é decisão sobre o quadro, e agora se toma
            olhando para ele. Só aparece no agrupamento por status: nas outras
            dimensões a coluna não é uma etapa configurável. */}
        {onFixarRecolhida && grupo.etapaId != null && (
          <button
            type="button"
            className="kanban-column-fixar"
            aria-pressed={!!grupo.recolhida}
            title={grupo.recolhida
              ? 'Etapa recolhida por padrão. Clique para mantê-la aberta.'
              : 'Manter esta etapa recolhida, mesmo com tarefas dentro'}
            aria-label={grupo.recolhida ? 'Manter a etapa aberta' : 'Manter a etapa recolhida'}
            onClick={e => { e.stopPropagation(); onFixarRecolhida(grupo.etapaId!); }}
          >
            <IconRecolher size={12} aberta={!grupo.recolhida} />
          </button>
        )}
        {/* Criar já na coluna. O quadro é onde se decide em que ponto do fluxo a
            tarefa entra, e ter de abrir o painel para corrigir a etapa logo
            depois de criar era um passo a mais em todo cadastro. */}
        {onCriarNaEtapa && grupo.etapaId != null && (
          <button
            type="button"
            className="kanban-column-fixar"
            title={`Nova tarefa em "${grupo.rotulo}"`}
            aria-label={`Nova tarefa em ${grupo.rotulo}`}
            onClick={e => { e.stopPropagation(); onCriarNaEtapa(grupo.chave); }}
          >
            <IconPlus size={12} />
          </button>
        )}
      </div>

      <div ref={corpo} onScroll={conferirFim}
        className={`kanban-column-body${noFim ? ' no-fim' : ''}${vagaCol.corpoComVaga?.classe ?? ''}`}
        style={vagaCol.corpoComVaga?.estilo}>
        {vagaCol.vaga}
        {tarefas.map((t, i) => {
          const marcada = !!selecao?.selecao.has(t.id);
          return (
          <CartaoDaTarefa key={t.id}
            t={t}
            contexto={t.projetosDela.map(p => p.nome).join(' · ')}
            pessoas={pessoas}
            corDaEtiqueta={etq.cor}
            concluida={et.fecha(t.status)}
            prazoSemCobranca={!!grupo.desconsiderada}
            marcada={marcada}
            aberta={abertaId === t.id}
            podeArrastar={podeEditar}
            onDragStart={e => { comecarArraste(e, grupo.chave, onSoltar); onArrastar(t.id); }}
            onDragEnd={terminarArraste}
            onMouseDown={semTextoNoShift}
            onClick={e => (selecao ? selecao.onClicar(t, e) : onAbrir(t))}
            style={{
              // O cartão pego se apaga pela classe do arraste; aqui só os
              // outros marcados que vão junto com ele.
              opacity: loteArrastado && marcada && arrastando !== t.id ? 0.45 : 1,
              ...vagaCol.estiloDoCard(i),
            }}
            acoes={<>
              {selecao && <CaixaDaTarefa t={t} sel={selecao} />}
              {/* O link é leitura: quem só vê o quadro também copia. */}
              <AcaoCopiarLink t={t} />
              {onDuplicar && <AcaoDuplicar t={t} onDuplicar={() => onDuplicar(t)} />}
              {onVirarChamado && t.projeto_id && !veioDeChamado(t) && (
                <button
                  type="button"
                  className="kanban-card-acao"
                  title="Transformar em chamado"
                  aria-label={`Transformar "${t.titulo}" em chamado`}
                  onClick={e => { e.stopPropagation(); onVirarChamado(t); }}
                >
                  <IconChamado size={12} />
                </button>
              )}
              {onExcluir && (
                <button
                  type="button"
                  className="kanban-card-acao perigo"
                  title="Excluir tarefa"
                  aria-label={`Excluir "${t.titulo}"`}
                  onClick={e => { e.stopPropagation(); onExcluir(t); }}
                >
                  <IconTrash size={12} />
                </button>
              )}
            </>}
          />
          );
        })}
        {/* O fim da coluna do arquivo: aparecendo, pede a próxima página. Só
            com a coluna à vista - recolhida, ela não pede nada. */}
        {grupo.arquivo?.temMais && (!recolhivel || aberta) && (
          <MaisDoArquivo raiz={corpo} onVer={grupo.arquivo.onMais} versao={grupo.arquivo.versao} />
        )}
        {total === 0 && (
          // Agrupado por cliente ou projeto o cartão não se arrasta, então o
          // convite mudaria de sentido.
          <div className="kanban-empty-slot">
            {podeEditar ? 'Arraste tarefas aqui' : 'Nada aqui'}
          </div>
        )}
      </div>
    </div>
  );
}

function Quadro({ abertaId, grupos, pessoas, agrupamento, et, etq, podeEditar, onAbrir, onMover, onCriarNaEtapa,
  onFixarRecolhida, onExcluir, onDuplicar, onVirarChamado, selecao, onMoverSelecao, travaDaEtapa }: {
  travaDaEtapa: TravaDeEtapa;
  /** A tarefa aberta na ficha ao lado: o card dela acende. */
  abertaId?: number | null;
  grupos: Grupo[];
  pessoas: Pessoa[];
  agrupamento: string;
  et: Etapario;
  etq: Etiquetario;
  podeEditar: boolean;
  onAbrir: (t: Tarefa) => void;
  onMover: (t: TarefaComProjeto, campo: 'status' | 'prioridade', valor: string) => void;
  /** Cria uma tarefa já na etapa da coluna. Ausente para quem não edita. */
  onCriarNaEtapa?: (status: string) => void;
  onFixarRecolhida?: (etapaId: number) => void;
  onExcluir?: (t: TarefaComProjeto) => void;
  onDuplicar?: (t: TarefaComProjeto) => void;
  /** Transformar em chamado: só na tarefa de projeto que ainda não é um. */
  onVirarChamado?: (t: TarefaComProjeto) => void;
  selecao?: Selecao;
  /** Arrastar um card marcado leva todos os marcados para a coluna. */
  onMoverSelecao?: (campo: 'status' | 'prioridade', valor: string) => void;
}) {
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  // Agrupado por cliente ou por projeto o quadro é só leitura: soltar um cartão
  // noutra coluna significaria trocar o dono da tarefa, que não é gesto de
  // arrastar.
  const campo = CAMPO_ARRASTAVEL[agrupamento] ?? null;
  const arrastavel = podeEditar && campo !== null;
  const loteArrastado = arrastando != null && !!selecao?.selecao.has(arrastando)
    && selecao.selecao.size > 1 && !!onMoverSelecao;
  /** O que está na mão: o card, ou o lote todo. A coluna só recusa quando
   *  nenhum deles pode ir para lá. */
  const naMao = arrastando == null || campo !== 'status' ? []
    : grupos.flatMap(g => g.tarefas).filter(t => (loteArrastado ? selecao!.selecao.has(t.id) : t.id === arrastando));

  return (
    <div className={`kanban-board${selecao?.selecao.size ? ' selecionando' : ''}`}>
      {grupos.map(grupo => (
        <Coluna
          key={grupo.chave}
          grupo={grupo}
          pessoas={pessoas}
          et={et}
          etq={etq}
          podeEditar={arrastavel}
          arrastando={arrastando}
          loteArrastado={loteArrastado}
          isOver={sobre === grupo.chave}
          recusa={naMao.length > 0
            && naMao.every(t => t.status !== grupo.chave && !!travaDaEtapa(t.projeto_id, grupo.chave))}
          onAbrir={onAbrir}
          onDragOver={() => setSobre(grupo.chave)}
          onDragLeave={() => setSobre(x => (x === grupo.chave ? null : x))}
          onDrop={() => {
            setSobre(null);
            const t = grupos.flatMap(g => g.tarefas).find(x => x.id === arrastando);
            setArrastando(null);
            if (!t || !campo) return;
            if (loteArrastado) { onMoverSelecao!(campo, grupo.chave); return; }
            if (t[campo] !== grupo.chave) onMover(t, campo, grupo.chave);
          }}
          onArrastar={setArrastando}
          onSoltar={() => { setArrastando(null); setSobre(null); }}
          onCriarNaEtapa={onCriarNaEtapa}
          onFixarRecolhida={onFixarRecolhida}
          onExcluir={onExcluir}
          onDuplicar={onDuplicar}
          onVirarChamado={onVirarChamado}
          selecao={selecao}
          abertaId={abertaId}
        />
      ))}
    </div>
  );
}

// ── Lista ───────────────────────────────────────────────────────────────────

function Lista({ grupos, pessoas, et, etq, podeExcluir, onAbrir, onExcluir, selecao, abertaId }: {
  abertaId?: number | null;
  grupos: Grupo[];
  pessoas: Pessoa[];
  et: Etapario;
  etq: Etiquetario;
  podeExcluir: boolean;
  onAbrir: (t: Tarefa) => void;
  onExcluir: (t: TarefaComProjeto) => void;
  selecao?: Selecao;
}) {
  // Bloco vazio não vira seção aqui: na lista ele seria um título solto, sem o
  // alvo de arraste que justifica a coluna vazia do quadro.
  const cheios = grupos.filter(g => (g.total ?? g.tarefas.length) > 0);

  return (
    <div className={`backlog${selecao?.selecao.size ? ' selecionando' : ''}`}>
      {cheios.map(grupo => (
        <section key={grupo.chave} className="backlog-grupo">
          <div className="backlog-grupo-cabeca">
            {selecao && <CaixaDoGrupoDeTarefas grupo={grupo} sel={selecao} />}
            <span className="backlog-grupo-selo" style={{ ['--cor' as string]: grupo.cor }}>
              {grupo.icone ?? <span className="kanban-dot" style={{ background: grupo.cor }} />}
            </span>
            <span className="backlog-grupo-nome">{grupo.rotulo}</span>
            <span className="backlog-grupo-qtd">
              (<ContaAnimada valor={grupo.total ?? grupo.tarefas.length} />{' '}
              {(grupo.total ?? grupo.tarefas.length) === 1 ? 'tarefa' : 'tarefas'})
            </span>
          </div>
          <div className="backlog-colunas" aria-hidden="true">
            <span /><span>Tarefa</span><span>Projeto</span><span>Equipe</span><span>Prazo</span><span>Prioridade</span><span />
          </div>
          {/* A `key` e a assinatura do bloco: quando a busca ou o filtro muda o
              resultado, as linhas remontam e a entrada toca. */}
          <div className="lista-anima" key={grupo.assinatura ?? grupo.tarefas.map(t => t.id).join(',')}>
            {grupo.tarefas.map(t => (
              <div key={t.id} role="button" tabIndex={0}
                className={`backlog-linha${selecao?.selecao.has(t.id) || abertaId === t.id ? ' selecionado' : ''}${et.fecha(t.status) ? ' concluida' : ''}`}
                onMouseDown={semTextoNoShift}
                onClick={e => (selecao ? selecao.onClicar(t, e) : onAbrir(t))}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onAbrir(t); } }}>
                <span className="backlog-linha-marca">
                  {selecao && <CaixaDaTarefa t={t} sel={selecao} />}
                  <span className="kanban-dot" title={t.status} style={{ background: et.cor(t.status) }} />
                </span>
                <span className="backlog-linha-titulo">
                  <span className="backlog-linha-texto">{t.titulo}</span>
                  <SeloDeRetorno t={t} />
                  <SeloDeChamado t={t} />
                  {etiquetasSemChamado(t.etiquetas).map(e => <ChipEtiqueta key={e} etiqueta={e} cor={etq.cor(e)} />)}
                  <SinaisDaTarefa t={t} />
                </span>
                <span className="backlog-linha-sub">{t.projetosDela.map(p => p.nome).join(' · ')}</span>
                <span><DonosDaTarefa ids={t.responsaveis} pessoas={pessoas} size={20} /></span>
                <span><Prazo iso={t.prazo} concluida={et.fecha(t.status) || !!grupo.desconsiderada} /></span>
                <span className="backlog-linha-prio">
                  <Prioridade valor={t.prioridade} />
                  {t.prioridade || PRIORIDADE_PADRAO}
                </span>
                <span>
                  {podeExcluir && (
                    <button type="button" className="kanban-card-acao perigo backlog-linha-excluir"
                      title="Excluir tarefa" aria-label={`Excluir ${t.titulo}`}
                      onClick={e => { e.stopPropagation(); onExcluir(t); }}>
                      <IconTrash size={13} />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
          {grupo.arquivo?.temMais && <MaisDoArquivo onVer={grupo.arquivo.onMais} versao={grupo.arquivo.versao} />}
        </section>
      ))}
    </div>
  );
}

// ── Tabela ──────────────────────────────────────────────────────────────────

function Tabela({ grupos, pessoas, et, etq, podeExcluir, onAbrir, onExcluir, selecao, onMarcarTodas }: {
  grupos: Grupo[];
  pessoas: Pessoa[];
  et: Etapario;
  etq: Etiquetario;
  podeExcluir: boolean;
  onAbrir: (t: Tarefa) => void;
  onExcluir: (t: TarefaComProjeto) => void;
  selecao?: Selecao;
  /** A caixa do cabeçalho: marca todas as linhas da tabela, ou nenhuma. */
  onMarcarTodas?: (todas: boolean) => void;
}) {
  const cheios = grupos.filter(g => (g.total ?? g.tarefas.length) > 0);
  // A caixa de marcar todas conta as linhas que estão na tela: o resto do
  // arquivo nem desceu, e não dá para marcar o que não se vê.
  const total = cheios.reduce((n, g) => n + g.tarefas.length, 0);
  const marcadas = selecao
    ? cheios.reduce((n, g) => n + g.tarefas.filter(t => selecao.selecao.has(t.id)).length, 0)
    : 0;
  // "Algumas" não é estado de um checkbox em HTML: só existe pela propriedade,
  // e ela só se escreve por código.
  const caixaTodas = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (caixaTodas.current) caixaTodas.current.indeterminate = marcadas > 0 && marcadas < total;
  }, [marcadas, total]);
  const colunas = selecao ? 10 : 9;

  return (
    <div className="admin-table-wrap">
      <table className="admin-table sem-quebra largura-fixa" style={{ minWidth: selecao ? 1246 : 1210 }}>
        <thead>
          <tr>
            {selecao && (
              <th style={{ width: 36 }}>
                <input ref={caixaTodas} type="checkbox" className="form-checkbox"
                  checked={total > 0 && marcadas === total}
                  aria-label={marcadas === total ? 'Desmarcar todas' : 'Selecionar todas'}
                  onChange={() => onMarcarTodas?.(marcadas !== total)} />
              </th>
            )}
            <th style={{ width: 40 }} aria-label="Prioridade" />
            <th style={{ width: 320 }}>Tarefa</th>
            <th style={{ width: 180 }}>Projeto</th>
            <th style={{ width: 170 }}>Entrega</th>
            <th style={{ width: 140 }}>Status</th>
            <th style={{ width: 130 }}>Complexidade</th>
            <th style={{ width: 170 }}>Responsável</th>
            <th style={{ width: 110 }}>Prazo</th>
            <th style={{ width: 70 }}>Ações</th>
          </tr>
        </thead>
        {cheios.map(grupo => (
          // Um tbody por grupo: a faixa é o cabeçalho do próprio corpo, então
          // ela não se perde ao rolar nem vira uma linha clicável a mais.
          <tbody key={grupo.chave}>
            <tr className="linha-grupo">
              {/* Na coluna das caixas, alinhada com as das linhas. */}
              {selecao && <td><CaixaDoGrupoDeTarefas grupo={grupo} sel={selecao} /></td>}
              <td colSpan={selecao ? colunas - 1 : colunas}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  {grupo.icone
                    ? <span style={{ display: 'inline-flex', color: grupo.cor }}>{grupo.icone}</span>
                    : <span className="kanban-dot" style={{ background: grupo.cor }} />}
                  {grupo.rotulo}
                  <span style={{ fontWeight: 600, color: 'var(--gray2)' }}>
                    ({grupo.total ?? grupo.tarefas.length})
                  </span>
                </span>
              </td>
            </tr>
            {grupo.tarefas.map(t => {
              const entrega = t.projeto.entregas?.find(e => e.id === t.entrega_id);
              return (
                <tr key={t.id} tabIndex={0}
                  className={selecao?.selecao.has(t.id) ? 'selecionado' : undefined}
                  onMouseDown={semTextoNoShift}
                  onClick={e => (selecao ? selecao.onClicar(t, e) : onAbrir(t))}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onAbrir(t); } }}
                  style={{ cursor: 'pointer' }}>
                  {selecao && (
                    <td>
                      <input type="checkbox" className="form-checkbox" checked={selecao.selecao.has(t.id)}
                        aria-label={`Selecionar "${t.titulo}"`}
                        onClick={e => { e.stopPropagation(); selecao.onMarcar(t, e.shiftKey); }}
                        onChange={() => { /* o clique já marcou */ }} />
                    </td>
                  )}
                  <td><Prioridade valor={t.prioridade} /></td>
                  <td>
                    <span style={{ fontWeight: 600, color: 'var(--black)' }}>{t.titulo}</span>
                    <SeloDeRetorno t={t} />
                    <SeloDeChamado t={t} />
                    {etiquetasSemChamado(t.etiquetas).length > 0 && (
                      <span style={{ display: 'inline-flex', gap: 4, marginLeft: 6 }}>
                        {etiquetasSemChamado(t.etiquetas).map(e => <ChipEtiqueta key={e} etiqueta={e} cor={etq.cor(e)} />)}
                      </span>
                    )}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--gray)' }}>
                    {t.projetosDela.map(p => p.nome).join(' · ')}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--gray2)' }}>{entrega?.titulo ?? '-'}</td>
                  <td><ChipStatus status={t.status} cor={et.cor(t.status)} /></td>
                  <td><Complexidade valor={t.complexidade} /></td>
                  <td style={{ fontSize: 12, color: 'var(--gray)' }}>
                    {t.responsaveis?.length ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <DonosDaTarefa ids={t.responsaveis} pessoas={pessoas} size={20} />
                        {nomesDosDonos(t, pessoas).join(', ')}
                      </span>
                    ) : <span style={{ color: 'var(--gray2)' }}>Sem responsável</span>}
                  </td>
                  <td><Prazo iso={t.prazo} concluida={et.fecha(t.status) || !!grupo.desconsiderada} /></td>
                  <td>
                    {podeExcluir && (
                      <button type="button" className="admin-toolbar-btn perigo" title="Excluir tarefa"
                        aria-label={`Excluir ${t.titulo}`}
                        onClick={e => { e.stopPropagation(); onExcluir(t); }}>
                        <IconTrash size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {grupo.arquivo?.temMais && (
              <tr>
                <td colSpan={colunas}><MaisDoArquivo onVer={grupo.arquivo.onMais} versao={grupo.arquivo.versao} /></td>
              </tr>
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}

// ── Etiquetas ───────────────────────────────────────────────────────────────

/** Escolha múltipla, no gatilho compacto da casa. Não fecha ao escolher:
 *  etiqueta quase sempre vem em conjunto. */

