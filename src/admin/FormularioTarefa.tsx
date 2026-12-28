// ─────────────────────────────────────────────────────────────────────────────
//  Tarefa: tipos, etiquetas e o formulário.
//
//  Mora fora das telas porque duas o abrem: a de Tarefas, onde a tarefa nasce,
//  e o relatório de Gestão, onde ela é aberta a partir do quadro da semana. Um
//  formulário só - dois divergiriam no primeiro campo novo.
//
//  Não importa nada de ProjetosPage em tempo de execução, só tipos: as duas
//  telas importam este arquivo, e um valor vindo de lá fecharia o ciclo.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChamadoDaTarefa } from './ChamadoDaTarefa';
import { AtividadeDaTarefa } from './AtividadeDaTarefa';
import { createPortal } from 'react-dom';
import { useToast } from '../lib/toast';
import { iniciais } from '../lib/nomes';
import {
  IconAlert, IconAlertOctagon, IconAlfinete, IconArrastar, IconChamado, IconCheck, IconChevronDown, IconClipboard, IconDrive, IconDuplicar, IconLink,
  IconPlus, IconSpinner, IconTrash, IconUser, IconX,
} from '../components/icons';
import { SelectSistema } from '../components/SelectSistema';
import { SeletorPessoas } from '../components/SeletorPessoas';
import { DatePicker } from '../components/DatePicker';
import { BotaoTelaCheia } from '../components/BotaoTelaCheia';
import { useTelaCheia } from '../lib/useTelaCheia';
import { useRevelar } from '../lib/useRevelar';
import { lojaFixadas, useTarefasFixadas } from '../lib/tarefasFixadas';
import { copiarLinkDaTarefa } from '../lib/linkDaTarefa';
import { markdownDaTarefa, passosEmOrdem, type ComentarioExport } from '../lib/exportarTarefas';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import { ancorar } from '../lib/ancorar';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { TextoRico } from '../components/TextoRico';
import { CampoTexto } from '../components/CampoTexto';
import { SeletorProjetos } from '../components/SeletorProjetos';
import { PilulaDeStatus } from '../components/PilulaDeStatus';
import { mesmaOrdem, moverNaLista } from '../lib/reordenar';
import { EditorRico } from '../components/EditorRico';
import { Chip, ChipReuniao } from '../components/VinculoReuniao';
import { Chave } from '../components/Chave';
import { ReuniaoModal } from '../components/ReuniaoModal';
import { LinhasDeAcesso, senhaDoAcesso } from './LinhasDeAcesso';
import { SecaoRelacionadas, useTarefasRelacionadas } from './TarefasRelacionadas';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
import type { TravaDeEtapa } from '../lib/moverEtapa';
import { AvisoDaTrava, type Barrado } from './AvisoDaTrava';
import { linkDe } from '../lib/rotas';
import { diaCurto as fmtDataCurta } from '../lib/datas';
// Reexportada: ela morava aqui e as telas a importam deste arquivo. O desenho
// saiu para os componentes quando as outras telas passaram a usar a mesma caixa.
export { ConfirmarExclusao } from '../components/Dialogo';
import { DESCRICAO_PRIORIDADE, ICONE_PRIORIDADE, PRIORIDADES } from '../lib/prioridades';
import {
  COMPLEXIDADES, DESCRICAO_COMPLEXIDADE, ICONE_COMPLEXIDADE,
} from '../lib/complexidades';
import type { Entrega, Projeto, Reuniao, Tarefa } from './ProjetosPage';
import { PROJETO_GERAL } from '../lib/projetoGeral';

/** A data da reunião no chip: dia e mês, que é o que cabe ali e o que basta
 *  para situar a conversa. */
// ── Etapas e etiquetas ────────────────────────────────────────────────────────

/** Uma coluna do quadro. Nome, cor e ordem saem de Configurações > Etapas.
 *  `is_entrada` é onde a tarefa nasce e `is_conclusao` é o que conta como
 *  trabalho terminado - o mesmo par que a entrega lê para saber o andamento. */
export interface EtapaTarefa {
  id: number;
  nome: string;
  cor: string;
  /** Papéis da equipe avisados quando uma tarefa chega nesta etapa. Vazio é
   *  "não avisa ninguém". Quem vê a etapa é todo mundo. */
  notificar_papeis?: string[];
  /** Papéis que podem mover tarefa para esta etapa. Vazio é "todo mundo". */
  mover_papeis?: string[];
  /** O que a etapa quer dizer, escrito em Configurações. Vira a dica na hora
   *  de escolher. */
  descricao?: string | null;
  ordem: number;
  is_entrada: number;
  /** A etapa de conversão: o que conta como feito no percentual da entrega. */
  is_conclusao: number;
  /** Desconsiderada: a tarefa some da conta da entrega, sem sair do quadro. */
  is_excluded: number;
  /** Etapa pontual: a coluna nasce recolhida, mesmo com tarefas. */
  always_collapsed: number;
}

/** Vale enquanto a lista não chegou do servidor, e é a mesma com que o sistema
 *  nasceu - assim o quadro não pisca com outro formato no primeiro quadro. */
export const ETAPAS_PADRAO: EtapaTarefa[] = [
  { id: -1, nome: 'A fazer', cor: '#6E6F69', ordem: 1, is_entrada: 1, is_conclusao: 0, is_excluded: 0, always_collapsed: 0 },
  { id: -2, nome: 'Em andamento', cor: '#B58300', ordem: 2, is_entrada: 0, is_conclusao: 0, is_excluded: 0, always_collapsed: 0 },
  { id: -3, nome: 'Em revisão', cor: '#7C3AED', ordem: 3, is_entrada: 0, is_conclusao: 0, is_excluded: 0, always_collapsed: 0 },
  { id: -4, nome: 'Concluída', cor: '#23A455', ordem: 4, is_entrada: 0, is_conclusao: 1, is_excluded: 0, always_collapsed: 0 },
];

/** As duas perguntas que as visões fazem sobre uma etapa, resolvidas uma vez só.
 *  Uma tarefa numa etapa que foi excluída ainda existe: cai no cinza e não
 *  conta como concluída, que é o mais próximo da verdade. */
export function indexar(etapas: EtapaTarefa[]) {
  const mapa = new Map(etapas.map(e => [e.nome, e]));
  return {
    cor: (nome: string) => mapa.get(nome)?.cor ?? '#6E6F69',
    fecha: (nome: string) => Number(mapa.get(nome)?.is_conclusao ?? 0) === 1,
    desconsidera: (nome: string) => Number(mapa.get(nome)?.is_excluded ?? 0) === 1,
  };
}

export type Etapario = ReturnType<typeof indexar>;

/** As duas perguntas que as visões fazem sobre uma etiqueta. Etiqueta que saiu
 *  da configuração e ainda está numa tarefa cai no cinza e não trava nada. */
export function indexarEtiquetas(etiquetas: EtiquetaTarefa[]) {
  const mapa = new Map(etiquetas.map(e => [e.nome, e]));
  return {
    lista: etiquetas,
    cor: (nome: string) => mapa.get(nome)?.cor ?? '#6E6F69',
    trava: (nome: string) => Number(mapa.get(nome)?.bloqueia ?? 0) === 1,
  };
}

export type Etiquetario = ReturnType<typeof indexarEtiquetas>;

/** Uma etiqueta de tarefa, como vem de Configurações > Etapas > Tarefas.
 *  `bloqueia` é a única que muda o comportamento do sistema: enquanto uma tarefa
 *  aberta a carrega, a entrega a que ela pende aparece como bloqueada. */
export interface EtiquetaTarefa {
  id: number;
  nome: string;
  cor: string;
  descricao: string | null;
  ordem: number;
  bloqueia: number;
  /** Papéis da equipe que enxergam a etiqueta. Vazio é "todo mundo", e só vale
   *  quando a regra está ligada em Configurações. */
  papeis: string[];
  /** A regra de fluxo, configurada em Configurações > Etapas > Tarefas. Quem
   *  aplica a etiqueta não escolhe nada disso: já vem decidido. */
  exige_comentario?: number;
  mover_para?: string | null;
  atribuir_para?: string | null;
}

/** Quais etiquetas oferecer a quem está editando a tarefa.
 *
 *  A regra é sobre o papel de quem edita **naquele projeto**, e não sobre o
 *  papel dele no sistema: a mesma pessoa pode ser QA num projeto e Dev noutro.
 *  Quem não está na equipe - o gestor da casa olhando de fora - continua vendo
 *  tudo, senão a lista viria vazia justo para quem organiza o trabalho.
 *
 *  Isto governa o que a tela oferece, não o que o servidor aceita: etiqueta já
 *  aplicada continua na tarefa e continua aparecendo nas visões. */
export function etiquetasParaOPapel(
  todas: EtiquetaTarefa[], porPapel: boolean, projeto: Projeto | undefined, usuarioId: string | undefined,
): EtiquetaTarefa[] {
  if (!porPapel || !projeto || !usuarioId) return todas;
  const papel = projeto.equipe.find(m => m.id === usuarioId)?.papel;
  if (!papel) return todas;
  return todas.filter(e => e.papeis.length === 0 || e.papeis.includes(papel));
}

// ── Rascunho ──────────────────────────────────────────────────────────────────

export interface Pessoa { id: string; nome: string; email: string; foto_url: string | null }

/** Rascunho de tarefa, antes de virar linha. */
/** Um passo da tarefa. Sem id enquanto a tarefa não existe: aí ele vive no
 *  rascunho e nasce junto com ela. */
export interface Subtarefa {
  id?: number;
  titulo: string;
  feita: number;
  /** O passo de cima, quando este é subitem dele. Um nível só: subitem não
   *  tem filho. Nulo, ou ausente, é passo de primeiro nível. */
  pai_id?: number | null;
}

/** A lista na ordem da tela: cada passo seguido dos subitens dele. O servidor
 *  manda pela ordem gravada, e o subitem escrito por último teria a maior ordem
 *  da tarefa - sem agrupar, ele cairia no fim da lista, longe do passo dele. O
 *  subitem cujo passo de cima sumiu sobe para o primeiro nível. */
function emOrdem(lista: Subtarefa[]): Subtarefa[] {
  const ids = new Set(lista.map(x => x.id));
  const doPai = (id: number | undefined) => lista.filter(x => x.pai_id != null && x.pai_id === id);
  return lista
    .filter(x => x.pai_id == null || !ids.has(x.pai_id))
    .flatMap(x => [
      x.pai_id != null ? { ...x, pai_id: null } : x,
      ...(x.id != null ? doPai(x.id) : []),
    ]);
}

/** O título com que uma tarefa nasce, antes de alguém escrever o dela. O
 *  servidor exige um título, e a tarefa existe desde o clique em "Nova tarefa" -
 *  então ela precisa de um enquanto ninguém digitou. */
export const TITULO_PADRAO = 'Sem título';

/** As entregas do rascunho, com a principal na frente, como números. */
export function entregasDoRascunho(r: Pick<Rascunho, 'entrega_id' | 'entregas'>): number[] {
  return [...new Set([r.entrega_id, ...(r.entregas ?? [])].filter(Boolean).map(Number))];
}

export interface Rascunho {
  id?: number;
  /** A lista montada antes de a tarefa existir. Depois de criada, cada item
   *  grava sozinho e esta lista deixa de ser usada. */
  subtarefas?: Subtarefa[];
  /** A explicação que uma etiqueta com regra exige. Vive no rascunho para
   *  viajar junto na gravação; o servidor a transforma em comentário da tarefa
   *  e não guarda nada aqui. A etiqueta que bloqueia não usa esta: ela tem o
   *  motivo próprio, abaixo. */
  comentario_etiqueta?: string;
  /** O motivo de cada etiqueta de bloqueio, pelo nome dela, só o que a ficha
   *  escreveu ou trocou. Mora na etiqueta, e não na conversa: a ficha o mostra
   *  ao lado dela e a visão executiva o dá ao cliente como o porquê. */
  motivos_bloqueio?: Record<string, string>;
  projeto_id: string;
  /** Os outros projetos a que a tarefa também pertence, sem o principal. */
  projetos?: string[];
  /** A entrega principal: a que aparece no card. */
  entrega_id: string;
  /** As outras entregas a que a tarefa também serve, sem a principal. Cada uma
   *  pode ser de qualquer um dos projetos da tarefa, e a tarefa conta no
   *  progresso de todas. */
  entregas?: string[];
  titulo: string;
  descricao: string;
  status: string;
  prioridade: string;
  /** Difícil, Moderada, Simples - ou vazio, que é "ainda não dimensionada". */
  complexidade?: string;
  responsaveis: string[];
  prazo: string;
  etiquetas: string[];
}

/** A tarefa como ela fica depois de gravada: o rascunho que a pessoa preencheu
 *  mais o que só o servidor decide - o id da tarefa nova, a posição na coluna e
 *  o carimbo de conclusão. É com ela que a tarefa aparece na tela no mesmo
 *  gesto, em vez de esperar a listagem inteira voltar do servidor. */
export function tarefaGravada(
  r: Rascunho,
  resposta: {
    id?: number; ordem?: number; criado_em?: string; concluida_em?: string | null;
    status?: string; responsaveis?: string[]; responsavel_id?: string | null;
    projetos?: string[];
  },
  pessoas: Pessoa[],
): Tarefa {
  // A lista que voltou vence a do rascunho: a regra de uma etiqueta pode ter
  // trocado o dono na própria gravação.
  const donos = resposta.responsaveis ?? r.responsaveis;
  const dono = pessoas.find(p => p.id === donos[0]);
  return {
    id: Number(resposta.id),
    projeto_id: r.projeto_id,
    // A lista que voltou vence: quem gravou sem mandá-la fica com a de antes.
    projetos: resposta.projetos ?? [r.projeto_id, ...(r.projetos ?? [])],
    entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
    entregas: entregasDoRascunho(r),
    titulo: r.titulo,
    descricao: r.descricao || null,
    status: resposta.status ?? r.status,
    prioridade: r.prioridade,
    complexidade: r.complexidade || null,
    responsaveis: donos,
    responsavel_id: donos[0] ?? null,
    // O nome e a foto a tela já tem: o servidor recebe só o id de quem cuida.
    responsavel_nome: dono?.nome ?? null,
    responsavel_email: dono?.email ?? null,
    responsavel_foto: dono?.foto_url ?? null,
    prazo: r.prazo || null,
    etiquetas: r.etiquetas,
    ordem: resposta.ordem ?? 0,
    concluida_em: resposta.concluida_em ?? null,
    criado_em: resposta.criado_em ?? new Date().toISOString(),
    comentarios: 0,
    anexos: 0,
  };
}

/** Um comentário como o servidor o devolve, no recorte que a ficha em markdown
 *  usa. O tipo completo mora em `components/Atividade`, que é quem desenha a
 *  conversa; aqui só se lê o que vai para o texto. */
interface ComentarioCru {
  id: number;
  pai_id: number | null;
  usuario_nome: string;
  texto: string;
  criado_em: string;
  anexos?: { nome: string }[];
}

// ── Checklist ─────────────────────────────────────────────────────────────────

/** O passo a passo já lido de cada tarefa, guardado enquanto a aba viver.
 *
 *  Mesma razão do cache da conversa: reabrir uma tarefa mostrava um vazio de
 *  meio segundo até a lista chegar, e a lista quase sempre é a mesma. Aqui ela
 *  aparece na hora e se corrige por baixo quando o servidor responde. */
const passosLidos = new Map<number, Subtarefa[]>();

/** O passo a passo da tarefa, abaixo da descrição.
 *
 *  Na tarefa que já existe, cada item grava sozinho: marcar um passo é um gesto
 *  completo, e guardá-lo esperando o "Salvar" faria o trabalho de meia hora
 *  depender de alguém lembrar de apertar um botão. Na tarefa que ainda não
 *  nasceu não há onde gravar, então a lista fica no rascunho e vai junto na
 *  criação. */
function Checklist({ tarefaId, api, rascunho, desabilitado, onMudarRascunho }: {
  /** Ausente enquanto a tarefa não foi criada. */
  tarefaId?: number;
  api?: (path: string, method?: string, body?: unknown) => Promise<any>;
  /** A lista do rascunho, usada só antes de a tarefa existir. */
  rascunho: Subtarefa[];
  desabilitado?: boolean;
  onMudarRascunho: (itens: Subtarefa[]) => void;
}) {
  const gravado = tarefaId != null && !!api;
  const [itens, setItens] = useState<Subtarefa[]>(
    () => (gravado ? passosLidos.get(tarefaId!) ?? [] : rascunho));
  const [novo, setNovo] = useState('');
  /** O passo que está recebendo um subitem, e o texto dele. */
  const [subDe, setSubDe] = useState<Subtarefa | null>(null);
  const [novoSub, setNovoSub] = useState('');
  /** O campo de acrescentar só existe depois do "+". Em repouso a lista termina
   *  no último passo, e não numa caixa vazia esperando alguém. */
  const [escrevendo, setEscrevendo] = useState(false);
  /** Qual passo está sendo reescrito, pela posição na lista, e o texto em
   *  andamento. Um de cada vez: dois campos abertos na mesma lista não têm para
   *  que servir. */
  const [reescrevendo, setReescrevendo] = useState<number | null>(null);
  const [texto, setTexto] = useState('');
  /** A edição ainda está de pé. O Enter e o Escape fecham o campo, e o `blur`
   *  que vem logo atrás encontraria a marca já baixada - sem isto, o mesmo
   *  texto iria duas vezes, ou o Escape gravaria o que acabou de descartar. */
  const emEdicao = useRef(false);

  /** Chave provisória do passo que ainda está nascendo, apontando para a
   *  promessa do id verdadeiro. Marcar ou tirar um passo recém-escrito espera
   *  esse id em vez de recusar o gesto. */
  const nascendo = useRef(new Map<number, Promise<number | null>>());
  const proximaChave = useRef(-1);
  /** De que tarefa era a lista que está na tela. */
  const tarefaAnterior = useRef<number | undefined>(undefined);

  // A lista da tarefa que já existe vem do servidor; a da tarefa nova é o
  // próprio rascunho, que o painel já carrega. Já lida antes: abre com o que
  // estava e se atualiza por baixo.
  useEffect(() => {
    if (!gravado) { setItens(rascunho); return; }
    const guardado = passosLidos.get(tarefaId!);
    // A tarefa que acabou de nascer traz a lista do rascunho na tela, e ainda
    // não tem cache: zerar aqui piscaria um vazio no lugar do que a pessoa
    // acabou de escrever. Trocar de tarefa, sim, começa do zero.
    const acabouDeNascer = tarefaAnterior.current == null;
    tarefaAnterior.current = tarefaId;
    if (guardado) setItens(guardado);
    else if (!acabouDeNascer) setItens([]);
    let vivo = true;
    void api!(`?action=tarefa_subtarefas&id=${tarefaId}`).then(r => {
      const lista = emOrdem((r?.subtarefas ?? []) as Subtarefa[]);
      passosLidos.set(tarefaId!, lista);
      // Um passo escrito enquanto a leitura vinha não pode sumir por causa
      // dela: a resposta é velha em relação ao que acabou de ser digitado.
      if (vivo && nascendo.current.size === 0) setItens(lista);
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefaId, gravado]);

  /** Guarda a lista que a tela mostra, para a próxima abertura já nascer com
   *  ela. */
  function lembrar(novos: Subtarefa[]) {
    if (gravado) passosLidos.set(tarefaId!, novos);
  }

  /** Aplica na tela e grava. Sem tarefa, o rascunho é o destino. */
  function aplicar(novos: Subtarefa[], gravar?: () => Promise<any>) {
    const antes = itens;
    setItens(novos);
    lembrar(novos);
    if (!gravado) { onMudarRascunho(novos); return; }
    void gravar?.().then(r => {
      if (r?.error) { setItens(antes); lembrar(antes); }
    });
  }

  /** O id verdadeiro do passo. Para o que acabou de ser escrito, é a espera da
   *  resposta que o criou - e não uma recusa. */
  async function idDoPasso(item: Subtarefa): Promise<number | null> {
    const chave = item.id;
    if (chave == null) return null;
    if (chave > 0) return chave;
    return (await nascendo.current.get(chave)) ?? null;
  }

  /** Abre o passo para reescrita, com o texto que já está nele. */
  function abrirTexto(item: Subtarefa, i: number) {
    emEdicao.current = true;
    setTexto(item.titulo);
    setReescrevendo(i);
  }

  function fecharTexto() {
    emEdicao.current = false;
    setReescrevendo(null);
  }

  /** Grava o texto novo do passo. Texto vazio ou igual ao que já estava não
   *  vira gravação: fechar sem mudar nada não é uma edição, e apagar tudo é
   *  desistir, não excluir - para tirar o passo existe o botão ao lado. */
  function renomear(item: Subtarefa, i: number) {
    if (!emEdicao.current) return;
    fecharTexto();
    const titulo = texto.trim();
    if (!titulo || titulo === item.titulo) return;
    aplicar(
      itens.map((x, j) => (j === i ? { ...x, titulo } : x)),
      async () => {
        const id = await idDoPasso(item);
        if (!id) return { error: 'O passo não chegou a ser gravado.' };
        return api!('', 'POST', { action: 'atualizar_tarefa_subtarefa', id, titulo });
      },
    );
  }

  /** Acrescenta um passo. Com `pai`, ele entra como subitem daquele passo, logo
   *  depois dos subitens que ele já tem; sem, vai para o fim da lista. */
  function adicionar(pai?: Subtarefa) {
    const titulo = (pai ? novoSub : novo).trim();
    if (!titulo) return;
    if (pai) setNovoSub(''); else setNovo('');
    if (!gravado) { aplicar([...itens, { titulo, feita: 0 }]); return; }
    // O passo entra no gesto, com uma chave provisória, e o id do servidor a
    // substitui quando chega. Esperar a resposta para só então mostrar fazia
    // quem escreve uma lista de dez passos esperar dez vezes.
    const chave = proximaChave.current--;
    const provisorio: Subtarefa = { id: chave, titulo, feita: 0, pai_id: pai?.id ?? null };
    setItens(atual => {
      let n: Subtarefa[];
      if (pai) {
        // Depois do último subitem do passo, ou do próprio passo se for o
        // primeiro: é ali que o olho procura o que acabou de escrever.
        const ip = atual.findIndex(x => x.id === pai.id);
        let fim = ip;
        while (fim + 1 < atual.length && atual[fim + 1].pai_id === pai.id) fim++;
        n = [...atual.slice(0, fim + 1), provisorio, ...atual.slice(fim + 1)];
        // Subitem novo num passo marcado como feito: o passo deixa de estar
        // completo, como quando se desmarca um subitem.
        if (Number(pai.feita) === 1) n = n.map(x => (x.id === pai.id ? { ...x, feita: 0 } : x));
      } else {
        n = [...atual, provisorio];
      }
      lembrar(n);
      return n;
    });
    if (pai && Number(pai.feita) === 1) {
      void idDoPasso(pai).then(id => id && api!('', 'POST', { action: 'atualizar_tarefa_subtarefa', id, feita: false }));
    }
    const promessa = (async () => {
      // O passo de cima pode ter acabado de nascer: o subitem espera o id dele.
      const paiId = pai ? await idDoPasso(pai) : null;
      if (pai && !paiId) return { error: 'O passo de cima não chegou a ser gravado.' };
      return api!('', 'POST', {
        action: 'add_tarefa_subtarefa', tarefa_id: tarefaId, titulo, pai_id: paiId,
      });
    })().then(r => {
      nascendo.current.delete(chave);
      if (r?.error || !r?.subtarefa) {
        // Não vingou: o passo sai da lista de onde tinha acabado de entrar.
        setItens(atual => { const n = atual.filter(x => x.id !== chave); lembrar(n); return n; });
        return null;
      }
      const real = Number(r.subtarefa.id);
      setItens(atual => {
        // Os subitens escritos enquanto este passo nascia apontam para a chave
        // provisória: passam a apontar para o id de verdade.
        const n = atual.map(x => (x.id === chave
          ? (r.subtarefa as Subtarefa)
          : x.pai_id === chave ? { ...x, pai_id: real } : x));
        lembrar(n);
        return n;
      });
      return real;
    });
    nascendo.current.set(chave, promessa);
  }

  /** Marca ou desmarca, com a regra do passo e dos subitens dele: marcar o
   *  passo marca todos os subitens; marcar o último subitem que faltava marca
   *  o passo; desmarcar um subitem desmarca o passo. Cada linha que mudou grava
   *  sozinha, todas ao mesmo tempo. */
  function marcar(item: Subtarefa, feita: number) {
    let novos = itens.map(x => (x === item ? { ...x, feita } : x));
    if (item.pai_id == null && item.id != null) {
      novos = novos.map(x => (x.pai_id != null && x.pai_id === item.id ? { ...x, feita } : x));
    } else if (item.pai_id != null) {
      const irmaos = novos.filter(x => x.pai_id === item.pai_id);
      const todos = irmaos.every(x => Number(x.feita) === 1) ? 1 : 0;
      novos = novos.map(x => (x.id === item.pai_id ? { ...x, feita: todos } : x));
    }
    const mudaram = novos.filter((x, j) => Number(x.feita) !== Number(itens[j].feita));
    aplicar(novos, async () => {
      const ids = await Promise.all(mudaram.map(idDoPasso));
      if (ids.some(id => !id)) return { error: 'O passo não chegou a ser gravado.' };
      const respostas = await Promise.all(mudaram.map((x, k) => api!('', 'POST', {
        action: 'atualizar_tarefa_subtarefa', id: ids[k], feita: Number(x.feita) === 1,
      })));
      return respostas.find(r => r?.error) ?? { ok: true };
    });
  }

  /**
   * O passo que está sendo arrastado e onde ele cairia.
   *
   * A ordem muda na tela no momento em que se solta, e a gravação vai por
   * baixo com a lista inteira de ids: é uma foto do que ficou, e não "o passo X
   * desceu uma linha" - dois arrastos seguidos se atropelariam.
   */
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [alvo, setAlvo] = useState<{ i: number; lado: 'antes' | 'depois' } | null>(null);

  function soltar(destino: number) {
    const origem = arrastando;
    const lado = alvo?.lado ?? 'antes';
    setArrastando(null);
    setAlvo(null);
    if (origem == null || origem === destino) return;
    const o = itens[origem], d = itens[destino];
    const nivel = o.pai_id ?? null;
    // Só entre irmãos: o passo troca de lugar com passos, e o subitem com os
    // subitens do mesmo passo. Levar um subitem para outro passo é outra
    // decisão, e não um arrasto.
    if ((d.pai_id ?? null) !== nivel) return;
    let novos: Subtarefa[];
    if (nivel == null) {
      // O passo leva os subitens dele junto.
      const tops = itens.filter(x => x.pai_id == null);
      const movidos = moverNaLista(tops, tops.indexOf(o), tops.indexOf(d), lado);
      novos = movidos.flatMap(t => [t, ...itens.filter(x => x.pai_id != null && x.pai_id === t.id)]);
    } else {
      const irmaos = itens.filter(x => x.pai_id === nivel);
      const movidos = moverNaLista(irmaos, irmaos.indexOf(o), irmaos.indexOf(d), lado);
      let k = 0;
      novos = itens.map(x => (x.pai_id === nivel ? movidos[k++] : x));
    }
    if (mesmaOrdem(novos, itens)) return;
    aplicar(novos, async () => {
      const ids = await Promise.all(novos.map(idDoPasso));
      // Um passo escrito há instantes ainda pode não ter id. Recusar aqui
      // devolve a lista à ordem de antes, em vez de gravar uma ordem furada.
      if (ids.some(id => !id)) return { error: 'Um passo ainda está sendo gravado. Tente de novo.' };
      return api!('', 'POST', {
        action: 'reordenar_tarefa_subtarefas', tarefa_id: tarefaId, ids,
      });
    });
  }

  const feitas = itens.filter(i => Number(i.feita) === 1).length;

  return (
    <div className="form-group">
      <label className="form-label">
        Checklist
        {itens.length > 0 && (
          <span className="checklist-conta">{feitas} de {itens.length}</span>
        )}
      </label>

      {itens.length > 0 && (
        <div className="checklist">
          {itens.flatMap((item, i) => {
            // Arrastar sai do caminho de quem está escrevendo: com o campo
            // aberto, selecionar o texto com o mouse viraria um arrasto.
            const podeArrastar = !desabilitado && reescrevendo !== i;
            const sub = item.pai_id != null;
            const filhos = !sub && item.id != null ? itens.filter(x => x.pai_id === item.id) : [];
            // O campo do subitem nasce depois do último subitem do passo.
            const fimDoBloco = !(i + 1 < itens.length && itens[i + 1].pai_id != null
              && itens[i + 1].pai_id === (item.pai_id ?? item.id));
            const passoDoBloco = sub ? itens.find(x => x.id === item.pai_id) : item;
            // A linha e o campo do subitem são irmãos na mesma lista, cada um
            // com a sua chave: quando um subitem entra, o React só insere a
            // linha nova antes do campo, e o campo continua o mesmo, com o
            // foco, em vez de ser recriado a cada Enter.
            return [
            <div key={item.id ?? `novo-${i}`}
              className={`checklist-item${sub ? ' sub' : ''}${Number(item.feita) === 1 ? ' feito' : ''}`
                + `${arrastando === i ? ' arrastando' : ''}`
                + `${alvo?.i === i && arrastando !== i ? ` solta-${alvo.lado}` : ''}`}
              draggable={podeArrastar}
              onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; setArrastando(i); }}
              onDragEnd={() => { setArrastando(null); setAlvo(null); }}
              onDragOver={e => {
                if (arrastando === null) return;
                // Só acende onde o passo pode cair: entre os irmãos dele.
                if ((itens[arrastando]?.pai_id ?? null) !== (item.pai_id ?? null)) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setAlvo({ i, lado: e.clientY < r.top + r.height / 2 ? 'antes' : 'depois' });
              }}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setAlvo(a => (a?.i === i ? null : a));
                }
              }}
              onDrop={e => { e.preventDefault(); soltar(i); }}>
              {/* O punho aparece na linha sob o cursor, como o "x" de tirar: ele
                  diz que a linha se arrasta, sem pôr seis pontos em cada passo
                  de uma lista parada. */}
              {podeArrastar && (
                <span className="checklist-punho" aria-hidden="true" title="Arraste para reordenar">
                  <IconArrastar size={12} />
                </span>
              )}
              {/* A marca ficou sozinha no rótulo: com o texto dentro dele,
                  clicar na palavra marcava o passo, e é justamente ali que
                  agora se clica para reescrever. */}
              <label className="checklist-marca" title="Marcar como feito">
                <input type="checkbox" className="form-checkbox"
                  checked={Number(item.feita) === 1}
                  disabled={desabilitado}
                  aria-label={`Marcar "${item.titulo}" como feito`}
                  onChange={e => marcar(item, e.target.checked ? 1 : 0)} />
              </label>
              {/* O texto é lido e escrito no mesmo lugar, então a troca é só de
                  opacidade: um deslocamento aqui leria como se o passo tivesse
                  pulado de linha. */}
              {reescrevendo === i && !desabilitado ? (
                <input className="checklist-texto-campo troca" value={texto} autoFocus
                  aria-label="Texto do passo"
                  onChange={e => setTexto(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); renomear(item, i); }
                    if (e.key === 'Escape') { e.preventDefault(); fecharTexto(); }
                  }}
                  onBlur={() => renomear(item, i)} />
              ) : desabilitado ? (
                <span className="checklist-texto troca">{item.titulo}</span>
              ) : (
                <button type="button" className="checklist-texto troca"
                  title="Clique para editar" onClick={() => abrirTexto(item, i)}>
                  {item.titulo}
                </button>
              )}
              {/* Quanto do passo já andou, contado pelos subitens dele. */}
              {filhos.length > 0 && (
                <span className="checklist-sub-conta">
                  {filhos.filter(x => Number(x.feita) === 1).length}/{filhos.length}
                </span>
              )}
              {/* Subitem só no passo de primeiro nível, e só na tarefa que já
                  existe: antes disso não há passo com id para pendurar nada. */}
              {!desabilitado && gravado && !sub && (
                <button type="button" className="checklist-tirar checklist-novo-sub"
                  aria-label={`Adicionar subitem em "${item.titulo}"`} title="Adicionar subitem"
                  onClick={() => { setNovoSub(''); setSubDe(item); }}>
                  <IconPlus size={11} />
                </button>
              )}
              {!desabilitado && (
                <button type="button" className="checklist-tirar"
                  aria-label={`Tirar "${item.titulo}"`}
                  title={filhos.length ? 'Tirar da lista, com os subitens' : 'Tirar da lista'}
                  onClick={() => aplicar(
                    itens.filter((x, j) => j !== i && !(item.id != null && x.pai_id === item.id)),
                    async () => {
                      const id = await idDoPasso(item);
                      if (!id) return { error: 'O passo não chegou a ser gravado.' };
                      return api!('', 'POST', { action: 'excluir_tarefa_subtarefa', id });
                    },
                  )}>
                  <IconX size={11} />
                </button>
              )}
            </div>,
            // O campo do subitem, recuado no lugar onde ele vai entrar. Enter
            // acrescenta e o campo continua, como no "Outro passo".
            fimDoBloco && passoDoBloco && subDe?.id === passoDoBloco.id && !desabilitado ? (
              <input key={`sub-${passoDoBloco.id}`} className="checklist-novo sub surge" value={novoSub} autoFocus
                placeholder="Subitem"
                aria-label={`Subitem de "${passoDoBloco.titulo}"`}
                onChange={e => setNovoSub(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); adicionar(passoDoBloco); }
                  if (e.key === 'Escape') { setNovoSub(''); setSubDe(null); }
                }}
                onBlur={() => { adicionar(passoDoBloco); setSubDe(null); }} />
            ) : null,
            ];
          })}
        </div>
      )}

      {!desabilitado && (escrevendo ? (
        // Enter adiciona e o campo continua ali: quem escreve uma lista escreve
        // vários itens seguidos, e ter de clicar de novo a cada um quebraria o
        // ritmo. Sair com o campo vazio recolhe de volta no "+".
        <input className="checklist-novo troca" value={novo} autoFocus
          placeholder="O que precisa ser feito"
          onChange={e => setNovo(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); adicionar(); }
            if (e.key === 'Escape') { setNovo(''); setEscrevendo(false); }
          }}
          onBlur={() => { adicionar(); setEscrevendo(false); }} />
      ) : (
        <button type="button" className="checklist-add troca" onClick={() => setEscrevendo(true)}>
          <IconPlus size={12} />
          {itens.length ? 'Outro passo' : 'Adicionar um passo'}
        </button>
      ))}
    </div>
  );
}

// ── Avatar ────────────────────────────────────────────────────────────────────

export function Avatar({ nome, foto, size = 22 }: { nome: string; foto?: string | null; size?: number }) {
  const [falhou, setFalhou] = useState(false);
  if (foto && !falhou) {
    return (
      // `lazy` e `async`: numa lista longa - a fila de chamados, o quadro de
      // tarefas - sao dezenas de fotos remotas, e busca-las e decodifica-las
      // todas de uma vez trava a rolagem enquanto elas chegam.
      <img src={foto} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
        onError={() => setFalhou(true)} title={nome}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
    );
  }
  return (
    <span title={nome} style={{
      width: size, height: size, borderRadius: '50%', background: 'var(--yellow)',
      color: 'var(--on-yellow)', fontSize: size * 0.43, fontWeight: 800,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}>{iniciais(nome)}</span>
  );
}

/** O lugar do avatar quando não há ninguém. Existe para a linha "Sem
 *  responsável" ficar alinhada com as outras: sem ela o rótulo encosta na
 *  borda e a lista parece desalinhada. */
export function AvatarVazio({ size = 20 }: { size?: number }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', background: 'var(--gray4)',
      color: 'var(--gray2)', display: 'inline-flex', alignItems: 'center',
      justifyContent: 'center', flexShrink: 0,
    }}>
      <IconUser size={Math.round(size * 0.6)} />
    </span>
  );
}

/** Altura da lista de etiquetas: cabe o conjunto inteiro, até um teto. Rolar
 *  para achar a última é atrito num campo que se usa muito. */
const alturaDaLista = (n: number) => Math.min(8 + n * 38, 420);

export function ChipEtiqueta({ etiqueta, cor = '#6E6F69' }: { etiqueta: string; cor?: string }) {
  return (
    <span className="chip-etiqueta" style={{
      fontSize: 10, fontWeight: 700, letterSpacing: '.03em',
      color: cor, background: `${cor}1F`, padding: '2px 7px',
      borderRadius: 'var(--radius-pill)', whiteSpace: 'nowrap',
    }}>{etiqueta}</span>
  );
}

// ── Seleção de etiquetas ──────────────────────────────────────────────────────

export function SeletorEtiquetas({ valor, opcoes, etq, onChange, desabilitado }: {
  valor: string[];
  opcoes: EtiquetaTarefa[];
  etq: Etiquetario;
  onChange: (v: string[]) => void;
  desabilitado?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  /** Onde a lista cabe em relação ao campo. Abre para cima quando não há espaço
   *  embaixo, e acompanha a largura do campo. */
  const medir = useCallback(() => {
    const r = triggerRef.current!.getBoundingClientRect();
    const altura = alturaDaLista(opcoes.length);
    const paraCima = window.innerHeight - r.bottom - 8 < altura && r.top > altura;
    return {
      top: paraCima ? r.top - altura - 4 : r.bottom + 4,
      left: r.left,
      width: Math.max(r.width, 300),
    };
  }, [opcoes.length]);

  // Este dropdown não usa o `useDropdownDismiss` do resto do sistema de
  // propósito. Lá, qualquer rolagem fecha - o que é certo para um seletor que
  // fecha ao escolher. Aqui escolher é para acontecer várias vezes, e marcar uma
  // etiqueta mexe na altura do campo, o que faz o corpo do modal rolar sozinho:
  // com aquela regra, a lista fechava no primeiro clique e o campo parecia
  // aceitar uma etiqueta só. Aqui a rolagem recoloca a lista em vez de fechá-la.
  useEffect(() => {
    if (!aberto) return;
    const dentro = (alvo: Node | null) => !!alvo
      && (triggerRef.current?.contains(alvo) || dropRef.current?.contains(alvo));
    const aoClicar = (e: MouseEvent) => { if (!dentro(e.target as Node)) setAberto(false); };
    const recolocar = (e?: Event) => {
      // Rolagem de dentro da própria lista não move o campo.
      if (e && dropRef.current?.contains(e.target as Node)) return;
      setPos(medir());
    };
    document.addEventListener('mousedown', aoClicar);
    window.addEventListener('scroll', recolocar, true);
    window.addEventListener('resize', recolocar);
    return () => {
      document.removeEventListener('mousedown', aoClicar);
      window.removeEventListener('scroll', recolocar, true);
      window.removeEventListener('resize', recolocar);
    };
  }, [aberto, medir]);

  // Marcar uma etiqueta muda a altura do campo. Com a lista aberta para cima,
  // ela descolaria do campo a cada escolha se não recolocasse aqui.
  useEffect(() => {
    if (aberto) setPos(medir());
  }, [valor.length, aberto, medir]);

  function abrir() {
    setPos(medir());
    setAberto(a => !a);
  }

  return (
    <>
      <button ref={triggerRef} type="button" className="liquidez-trigger" onClick={abrir}
        disabled={desabilitado} aria-expanded={aberto}
        style={{
          width: '100%', justifyContent: 'space-between', margin: 0,
          minHeight: 'var(--campo-altura)',
          padding: '5px 14px', borderRadius: 'var(--radius-md)',
          fontFamily: "'Inter', sans-serif", fontSize: 14, fontWeight: 500,
          // O mesmo fundo que o `SelectSistema` pinta: sem isto o campo herdava
          // o cinza do gatilho e lia como desabilitado ao lado dos outros.
          background: 'var(--white)',
          borderColor: aberto ? 'var(--yellow)' : undefined,
          boxShadow: aberto ? '0 0 0 3px var(--yd)' : undefined,
        }}>
        {valor.length === 0
          ? <span style={{ color: 'var(--gray2)' }}>Sem etiqueta</span>
          : <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {valor.map(e => <ChipEtiqueta key={e} etiqueta={e} cor={etq.cor(e)} />)}
            </span>}
        <span aria-hidden="true" style={{
          display: 'inline-flex', flexShrink: 0, color: 'var(--gray2)',
          transform: aberto ? 'rotate(180deg)' : 'none',
          transition: 'transform var(--transition)',
        }}>
          <IconChevronDown size={13} />
        </span>
      </button>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          role="listbox" aria-multiselectable="true"
          style={{ top: pos.top, left: pos.left, width: pos.width,
            maxHeight: alturaDaLista(opcoes.length), zIndex: 10002 }}>
          {opcoes.map(e => {
            const ativo = valor.includes(e.nome);
            const trava = Number(e.bloqueia) === 1;
            return (
              <div key={e.nome} className={`status-select-option${ativo ? ' active' : ''}`}
                role="option" aria-selected={ativo}
                onClick={() => onChange(ativo ? valor.filter(x => x !== e.nome) : [...valor, e.nome])}>
                {/* O chip fica do tamanho do texto: numa coluna esticada ele
                    virava uma tarja da largura da lista. */}
                <span style={{ flexShrink: 0 }}><ChipEtiqueta etiqueta={e.nome} cor={e.cor} /></span>
                {/* O nome sozinho não separa "análise comercial" de "fora de
                    escopo": a nota é o que decide qual das duas usar. */}
                <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: 500,
                  color: 'var(--gray2)', overflow: 'hidden', textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap' }}>
                  {e.descricao ?? ''}{trava ? ' Trava a entrega.' : ''}
                </span>
                <span aria-hidden="true" style={{
                  display: 'inline-flex', flexShrink: 0,
                  color: 'var(--yellow-tinta)', visibility: ativo ? 'visible' : 'hidden',
                }}>
                  <IconCheck size={13} />
                </span>
              </div>
            );
          })}
          {opcoes.length === 0 && (
            <p style={{ padding: '10px 12px', fontSize: 12, color: 'var(--gray2)' }}>
              Nenhuma etiqueta configurada. Elas ficam em Configurações, na aba Etapas.
            </p>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}

/** A tarefa nasceu de um chamado do painel do cliente: a etiqueta Chamado é
 *  posta por quem a cria (o painel e o abrir_chamado). Excluir a tarefa tira o
 *  chamado do painel, e a confirmação avisa. */
// A regra mora com o filtro das tarefas, que o servidor também aplica.
import { veioDeChamado } from '../lib/filtroDeTarefas';
export { veioDeChamado };
export const AVISO_DO_CHAMADO = 'O chamado do cliente que gerou esta tarefa também sai do painel de chamados dele.';
export const AVISO_DOS_CHAMADOS = 'Os chamados de cliente que geraram alguma delas também saem do painel de chamados.';

// ── O formulário ──────────────────────────────────────────────────────────────

export function FormularioTarefa({ rascunho, projetos, etapas, etiquetas, etiquetaPorPapel,
  usuarioId, etq, pessoas, salvando, descricaoCarregando, somenteLeitura, podeComentar, api,
  onMudar, onFechar, onSalvar, onExcluir, onDuplicar, onVirarChamado, onEntregaCriada, onConversaMudou,
  onAbrirTarefa, onRelacionou, embutida, semEntrada, travaDaEtapa,
  externo }: {
  /** A ficha aberta pelo cliente, no quadro do projeto dele: a mesma tarefa,
   *  sem o que é do time - o link, o alfinete e a cópia em markdown, a escolha
   *  de projeto, a resposta ao chamado, a chave do quadro do cliente e as
   *  reuniões e pastas do projeto. */
  externo?: boolean;
  /** A ficha toma o lugar da moldura de espera (`FichaCarregando`), que já
   *  entrou: entrar de novo seria a mesma caixa pulando duas vezes. */
  semEntrada?: boolean;
  /** Painel de detalhe ao lado do quadro, dentro da pagina, em vez da gaveta
   *  por cima dela: e o desenho do mockup na tela de Tarefas em janela larga. */
  embutida?: boolean;
  /** Para quais etapas esta pessoa não move, pelo papel dela no projeto. */
  travaDaEtapa?: TravaDeEtapa;
  /** Comentário entrou ou saiu, para o cartão atualizar as contagens dele. */
  onConversaMudou?: () => void;
  /** Abre outra tarefa no lugar desta: o chip de uma relacionada. */
  onAbrirTarefa?: (id: number) => void;
  /** Uma relação entrou: a tarefa recém-criada deixa de estar intacta. */
  onRelacionou?: () => void;
  /** Recebe a entrega que acabou de nascer pelo seletor, para a tela a pôr na
   *  lista do projeto. Ausente para quem não edita projeto - e aí o seletor não
   *  oferece criar, porque o servidor recusaria. */
  onEntregaCriada?: (projetoId: string, entrega: Entrega) => void;
  rascunho: Rascunho;
  projetos: Projeto[];
  etapas: EtapaTarefa[];
  etiquetas: EtiquetaTarefa[];
  etiquetaPorPapel: boolean;
  usuarioId: string | undefined;
  etq: Etiquetario;
  pessoas: Pessoa[];
  salvando: boolean;
  /** A descrição ainda está a caminho: a tela de Tarefas abre a ficha antes
   *  de o texto chegar. Enquanto isso o campo mostra o giro e não se edita. */
  descricaoCarregando?: boolean;
  somenteLeitura: boolean;
  /** Sem isto o diário e a conversa não aparecem: tarefa que ainda não existe
   *  não tem histórico, e a tela que não passa `api` não sabe buscá-lo. */
  podeComentar?: boolean;
  api?: (path: string, method?: string, body?: unknown) => Promise<any>;
  onMudar: (r: Rascunho) => void;
  onFechar: () => void;
  /** Grava o rascunho. Devolve `false` quando o servidor recusou, para o painel
   *  continuar tratando a alteração como pendente. */
  onSalvar: () => void | Promise<boolean | void>;
  /** Ausente para quem não pode excluir, e em tarefa que ainda não existe. */
  onExcluir?: () => void;
  /** Cria uma cópia da tarefa. Ausente para quem não pode criar. */
  onDuplicar?: () => void;
  /** Transformar a tarefa em chamado do cliente: só quando ela ainda não é um. */
  onVirarChamado?: () => void;
}) {
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => onMudar({ ...rascunho, [k]: v });
  const projeto = projetos.find(p => p.id === rascunho.projeto_id);
  /** Os projetos da tarefa, com o principal na frente. É o valor do campo de
   *  escolha múltipla, e a ordem dele é que diz qual é o principal. */
  const escolhidos = [rascunho.projeto_id, ...(rascunho.projetos ?? [])].filter(Boolean);
  /** O rascunho de agora, para o que termina depois de uma ida ao servidor não
   *  gravar por cima do que se digitou enquanto ela ia e voltava. */
  const rascunhoVivo = useRef(rascunho);
  rascunhoVivo.current = rascunho;

  /** Feedback do botão de copiar o link: o ícone vira um certo por dois
   *  segundos, que é como a ficha do projeto responde ao mesmo gesto. */
  const [copiado, setCopiado] = useState(false);
  const fixadas = useTarefasFixadas();
  const fixada = !!rascunho.id && fixadas.some(f => f.id === rascunho.id);

  /** Link que abre esta tarefa direto, o mesmo que o card copia. */
  async function copiarLink() {
    if (!rascunho.id || !await copiarLinkDaTarefa(Number(rascunho.id))) return;
    setCopiado(true);
    window.setTimeout(() => setCopiado(false), 2000);
  }

  const [copiandoMd, setCopiandoMd] = useState(false);
  const [copiadoMd, setCopiadoMd] = useState(false);

  /** A tarefa inteira em markdown, para colar num chat com uma IA.
   *
   *  A conversa e o checklist são lidos na hora: eles não moram no rascunho, e
   *  o que se cola tem de ser o que está lá agora, não o que a tela leu quando
   *  abriu. As duas leituras vão juntas - uma fila de dois pedidos faria
   *  esperar o dobro por nada.
   *
   *  As respostas descem logo abaixo da fala que responderam, e não no fim da
   *  lista: é a ordem em que a conversa se lê, e é dela que sai o contexto. */
  async function copiarMarkdown() {
    if (!rascunho.id || !api || copiandoMd) return;
    setCopiandoMd(true);
    try {
      const [atividade, passos] = await Promise.all([
        api(`?action=tarefa_atividade&id=${rascunho.id}`),
        api(`?action=tarefa_subtarefas&id=${rascunho.id}`),
      ]);
      const crus = (atividade?.comentarios ?? []) as ComentarioCru[];
      const achatar = (c: ComentarioCru, resposta: boolean): ComentarioExport => ({
        autor: c.usuario_nome, em: c.criado_em, texto: c.texto ?? '', resposta,
        anexos: (c.anexos ?? []).map(a => a.nome),
      });
      const conversa: ComentarioExport[] = [];
      for (const c of crus.filter(x => x.pai_id == null)) {
        conversa.push(achatar(c, false));
        for (const r of crus.filter(x => x.pai_id === c.id)) conversa.push(achatar(r, true));
      }
      const entrega = (projeto?.entregas ?? []).find(e => String(e.id) === rascunho.entrega_id);
      const texto = markdownDaTarefa({
        titulo: rascunho.titulo || TITULO_PADRAO,
        descricao: rascunho.descricao,
        status: rascunho.status,
        prioridade: rascunho.prioridade,
        responsavel_nome: rascunho.responsaveis
          .map(id => pessoas.find(p => p.id === id)?.nome).filter(Boolean).join(', ') || null,
        prazo: rascunho.prazo || null,
        etiquetas: rascunho.etiquetas,
        concluida_em: null,
        entrega_titulo: entrega?.titulo ?? null,
        subtarefas: passosEmOrdem((passos?.subtarefas ?? []) as Subtarefa[]),
        comentarios: conversa,
        projeto: projeto?.nome ?? '',
        codigo: projeto?.codigo ?? null,
        cliente: projeto?.cliente_nome ?? null,
        link: linkDe({ pagina: 'tarefas', item: String(rascunho.id) }),
      });
      await navigator.clipboard.writeText(texto);
      setCopiadoMd(true);
      window.setTimeout(() => setCopiadoMd(false), 2000);
    } catch {
      // Sem área de transferência não adianta oferecer o texto num `prompt`: a
      // ficha inteira não cabe numa caixinha de uma linha.
      toast('error', 'Não foi possível copiar a tarefa',
        'O navegador negou a área de transferência, ou a leitura falhou.');
    } finally {
      setCopiandoMd(false);
    }
  }

  /** Cria a entrega pelo seletor e já a põe na tarefa. Espera o id: a tarefa
   *  grava sozinha logo depois, e sem o id de verdade ela gravaria a ligação a
   *  uma entrega que não existe.
   *
   *  Sem nome digitado, a entrega nasce como "Sem título", que é título válido
   *  na casa e se troca na ficha do projeto. Antes o clique com o campo em
   *  branco só devolvia o foco, e como o foco já estava lá ele parecia morto. */
  async function criarEntrega(pedido: string): Promise<boolean> {
    if (!api || !projeto || !onEntregaCriada) return false;
    const titulo = pedido.trim() || TITULO_PADRAO;
    const r = await api('', 'POST', {
      action: 'salvar_entrega', projeto_id: projeto.id, titulo,
      descricao: '', marcador: '', submarcador: '', status: 'Planejada', prazo: '', responsaveis: [],
    });
    if (!r?.id) {
      toast('error', 'Não foi possível criar a entrega', r?.error ?? 'Tente de novo.');
      return false;
    }
    toast('success', 'Entrega criada', `"${titulo}" entrou em ${projeto.nome}.`);
    onEntregaCriada(projeto.id, {
      id: Number(r.id), projeto_id: projeto.id, titulo, descricao: null,
      marcador: null, submarcador: null, status: String(r.status ?? 'Planejada'),
      prazo: null, prioridade: null, responsaveis: [], pontos_focais: [], links: [], ordem: Number(r.ordem ?? 0),
      evidencias: [], arquivos: [], tarefas_total: 0, tarefas_feitas: 0, progresso: 0,
    });
    const vivo = rascunhoVivo.current;
    onMudar(vivo.entrega_id
      ? { ...vivo, entregas: [...(vivo.entregas ?? []), String(r.id)] }
      : { ...vivo, entrega_id: String(r.id) });
    return true;
  }
  /** As reuniões da entrega a que esta tarefa pertence. Tarefa solta não herda
   *  nada: não há entrega de onde. */
  const reunioesDaEntrega = rascunho.entrega_id
    ? (projeto?.reunioes ?? []).filter(r =>
        (r.entregas ?? []).some(id => entregasDoRascunho(rascunho).includes(id)))
    : [];
  /** As pastas do Drive dos projetos da tarefa: é onde moram os documentos que
   *  ela consulta, e abrir a ficha do projeto só para achar o link é um desvio.
   *  Com mais de um projeto, a mesma pasta cadastrada nos dois aparece uma vez,
   *  e a nota do chip diz de qual projeto ela é. */
  const pastasDoDrive = (() => {
    const vistas = new Set<string>();
    return escolhidos.flatMap(id => {
      const dele = projetos.find(p => p.id === id);
      return (dele?.drives ?? []).filter(d => {
        if (!d.url || vistas.has(d.url)) return false;
        vistas.add(d.url);
        return true;
      }).map(d => ({ ...d, projeto: escolhidos.length > 1 ? dele?.nome ?? null : null }));
    });
  })();
  /** Os acessos dos projetos da tarefa: quem executa e quem testa precisam do
   *  login, e ir buscá-lo na ficha do projeto é o mesmo desvio das pastas. */
  const acessosDoProjeto = escolhidos
    .filter((id, i) => escolhidos.indexOf(id) === i)
    .flatMap(id => projetos.find(p => p.id === id)?.acessos ?? []);
  const projetoDoAcesso = (a: { id: number }) => (escolhidos.length > 1
    ? projetos.find(p => p.acessos?.some(x => x.id === a.id))?.nome ?? null : null);
  const { toast } = useToast();
  const nomeDoProjeto = (id: string) => projetos.find(p => p.id === id)?.nome ?? null;
  const relacionadas = useTarefasRelacionadas({
    tarefaId: rascunho.id ?? null, api, ativo: !externo, podeEditar: !somenteLeitura, nomeDoProjeto, onRelacionou,
  });

  /** Fixa ou desafixa no gesto; recusado, o alfinete volta e o toast explica. */
  async function alternarFixada() {
    if (!rascunho.id || !api) return;
    const etapa = etapas.find(e => e.nome === rascunho.status);
    const erro = await lojaFixadas.alternar(api, {
      id: rascunho.id, titulo: rascunho.titulo || TITULO_PADRAO, status: rascunho.status,
      cor: etapa?.cor ?? null, projeto: projeto?.nome ?? null, concluida: false,
    }, !fixada);
    if (erro) toast('error', fixada ? 'A tarefa não foi desafixada' : 'A tarefa não foi fixada', erro);
  }

  // A tarefa fixada acompanha a ficha no menu: título e etapa novos aparecem
  // lá sem esperar a próxima leitura.
  useEffect(() => {
    if (!rascunho.id) return;
    const etapa = etapas.find(e => e.nome === rascunho.status);
    lojaFixadas.atualizar(rascunho.id, {
      titulo: rascunho.titulo || TITULO_PADRAO, status: rascunho.status, cor: etapa?.cor ?? null,
    });
  }, [rascunho.id, rascunho.titulo, rascunho.status, etapas]);
  const { saindo, fechar } = useSaidaSuave(onFechar);
  // Tela cheia do diálogo central: para a descrição longa e a conversa
  // respirarem. A escolha é da tarefa, separada da do projeto.
  const { cheia: telaCheia, alternar: alternarTelaCheia } = useTelaCheia('tarefa');
  // Fechar clicando no fundo passa pela mesma porta do botão Fechar: era o
  // caminho que perdia o que estava na pausa da digitação.
  const fundo = useFecharNoFundo(() => fecharGravando());
  // Mesma gaveta do painel de projeto, com largura e modo tela cheia próprios.
  const trava = rascunho.etiquetas.some(e => etq.trava(e));
  useEffect(() => {
    // Escape fecha a tarefa (gravando o que mudou), como todo diálogo. Não
    // quando há algo aberto por cima dela - uma lista suspensa, outro modal
    // -: aí o Escape é daquele. No diálogo, o fundo da própria tarefa já
    // conta como um modal aberto.
    const proprios = embutida ? 0 : 1;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.status-select-dropdown, .datepicker-caixa')) return;
      if (document.querySelectorAll('.admin-modal-overlay').length > proprios) return;
      fecharGravandoRef.current();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [embutida]);
  const fecharGravandoRef = useRef<() => void>(() => {});

  /** As etiquetas que a tarefa já tinha quando o painel abriu. Regra é sobre
   *  pôr a etiqueta, não sobre carregá-la: reabrir uma tarefa que já é "pm: bug"
   *  não cobra explicação de novo. */
  //
  // Estado, e não ref: depois que a gravação leva o comentário, as etiquetas
  // dela passam a ser "já tinha" e o campo precisa sumir no mesmo render. Com
  // ref, a tela seguia cobrando a explicação de uma etiqueta que o servidor já
  // dava por posta, e o campo vazio travava toda gravação seguinte.
  const [jaTinha, setJaTinha] = useState<string[]>(rascunho.etiquetas);
  useEffect(() => { setJaTinha(rascunho.etiquetas); }, [rascunho.id]);

  const bloqueia = (nome: string) => !!etiquetas.find(e => e.nome === nome)?.bloqueia;
  /** As que acabaram de entrar e pedem comentário para a conversa. A que
   *  bloqueia não entra aqui: o porquê dela é o motivo, preso à etiqueta. */
  const pedemComentario = rascunho.etiquetas.filter(nome => (
    !jaTinha.includes(nome) && !bloqueia(nome) && !!etiquetas.find(e => e.nome === nome)?.exige_comentario
  ));
  /** O comentário ou o motivo está sendo escrito. A gravação da pausa espera:
   *  ela levaria a frase pela metade. Sair do campo grava. */
  const [escrevendoMotivo, setEscrevendoMotivo] = useState(false);
  /** As etiquetas do campo enquanto ele recolhe: sem isto o rótulo ficaria
   *  vazio na saída. */
  const ultimasQuePedem = useRef(pedemComentario);
  if (pedemComentario.length) ultimasQuePedem.current = pedemComentario;
  const campoDoMotivo = useRevelar(pedemComentario.length > 0 && !somenteLeitura);

  /** As etiquetas de bloqueio da tarefa, cada uma com o motivo dela. O motivo
   *  mora na etiqueta, e não na conversa: fica à vista aqui, ao lado dela,
   *  enquanto ela estiver na tarefa, e a visão executiva o dá ao cliente. */
  const bloqueiosNaTarefa = rascunho.etiquetas.filter(bloqueia);
  /** O que o servidor já tem, pela etiqueta. Fora do rascunho de propósito: a
   *  chegada dele não é alteração, e não pode disparar gravação. */
  const [motivosGravados, setMotivosGravados] = useState<Record<string, { texto: string; autor_nome: string | null; criado_em: string | null }>>({});
  useEffect(() => {
    setMotivosGravados({});
    if (!api || !rascunho.id) return;
    let vale = true;
    void api(`?action=tarefa_motivos_bloqueio&id=${rascunho.id}`).then(r => {
      if (vale && r?.motivos) setMotivosGravados(r.motivos);
    });
    return () => { vale = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rascunho.id]);
  const motivoAtual = (nome: string) => rascunho.motivos_bloqueio?.[nome] ?? motivosGravados[nome]?.texto ?? '';
  /** O motivo que falta: o da etiqueta que acabou de entrar, e o que alguém
   *  apagou de uma que já estava. Segura a gravação, como o servidor. */
  const semMotivo = bloqueiosNaTarefa.filter(nome => !motivoAtual(nome).trim()
    && (!jaTinha.includes(nome) || rascunho.motivos_bloqueio?.[nome] !== undefined));
  const blocoDosMotivos = useRevelar(bloqueiosNaTarefa.length > 0);
  /** As etiquetas do bloco enquanto ele recolhe. */
  const ultimosBloqueios = useRef(bloqueiosNaTarefa);
  if (bloqueiosNaTarefa.length) ultimosBloqueios.current = bloqueiosNaTarefa;
  /** A descrição em modo de escrita. Fora dele, o texto aparece formatado - é o
   *  que faz a marcação valer a pena para quem lê. */
  const [editandoDesc, setEditandoDesc] = useState(false);
  /** A reunião aberta pelo chip: gravação, índice e resumos, num modal central.
   *  Ver a conversa é o que se quer ali - trocar de tela para procurá-la era o
   *  caminho longo para a mesma coisa. */
  const [reuniaoAberta, setReuniaoAberta] = useState<Reuniao | null>(null);
  /** A etapa que a pessoa tentou e não pode: abre a caixa que diz quem pode. */
  const [barrado, setBarrado] = useState<Barrado | null>(null);

  /** O painel grava sozinho, sem botão.
   *
   *  O que se digita numa tarefa é trabalho, e trabalho não deveria depender de
   *  alguém lembrar de apertar um botão antes de fechar a aba. A gravação sai
   *  depois de uma pausa na digitação, e não a cada tecla: assim uma frase
   *  inteira vira uma gravação, e não trinta.
   *
   *  A comparação ignora o `id` de propósito - ele aparece justamente por causa
   *  da primeira gravação, e sem isso a chegada dele dispararia outra. */
  const impresso = JSON.stringify({ ...rascunho, id: undefined });
  const ultimoGravado = useRef(impresso);

  /** A descrição que chega depois de a ficha abrir é o ponto de partida, e não
   *  uma alteração: sem isto a chegada dela gravaria a tarefa de novo. Só ela
   *  entra no que conta como gravado - o que se mexeu enquanto ela vinha
   *  continua pendente. Vem antes da gravação automática, que é o efeito que
   *  compara. */
  const descricaoVinha = useRef(!!descricaoCarregando);
  // A referência muda fora do render; o rodapé ("Alterações não gravadas") é
  // calculado nele, e precisa de um render novo para ler o ajuste.
  const [, reler] = useState(0);
  useEffect(() => {
    if (descricaoVinha.current && !descricaoCarregando && ultimoGravado.current) {
      const gravado = JSON.parse(ultimoGravado.current);
      ultimoGravado.current = JSON.stringify({ ...gravado, descricao: rascunho.descricao });
      reler(n => n + 1);
    }
    descricaoVinha.current = !!descricaoCarregando;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descricaoCarregando]);
  const podeGravar = !somenteLeitura
    && !!rascunho.titulo.trim()
    // A etiqueta que pede explicação segura a gravação: o servidor recusaria, e
    // recusar sozinho, sem ninguém ter apertado nada, seria um erro do nada.
    && !(pedemComentario.length > 0 && !(rascunho.comentario_etiqueta ?? '').trim())
    && semMotivo.length === 0;

  /** Grava, e só considera gravado o que o servidor aceitou.
   *
   *  A marca é posta antes da ida - senão duas pausas seguidas mandariam a mesma
   *  coisa duas vezes - e desfeita se a resposta recusar: assim a alteração
   *  volta a contar como pendente, e a pausa seguinte (ou o fechar) tenta de
   *  novo em vez de dar por gravado o que não foi. */
  async function gravar() {
    const marca = impresso;
    // As etiquetas que esta gravação leva: aceita, elas passam a ser as que a
    // tarefa já tinha, e o servidor não cobra o comentário delas de novo.
    const levadas = rascunho.etiquetas;
    const motivosLevados = rascunho.motivos_bloqueio ?? {};
    ultimoGravado.current = marca;
    const ok = await onSalvar();
    if (ok === false && ultimoGravado.current === marca) ultimoGravado.current = '';
    else {
      setJaTinha(antes => [...new Set([...antes, ...levadas])]);
      // O que foi passa a ser o gravado; a etiqueta que saiu levou o motivo
      // junto no servidor, e aqui também, para voltar pedindo um novo.
      setMotivosGravados(antes => {
        const proximo: typeof antes = {};
        for (const nome of levadas) {
          if (motivosLevados[nome] !== undefined) proximo[nome] = { texto: motivosLevados[nome], autor_nome: null, criado_em: null };
          else if (antes[nome]) proximo[nome] = antes[nome];
        }
        return proximo;
      });
    }
  }

  useEffect(() => {
    if (!podeGravar || escrevendoMotivo || impresso === ultimoGravado.current) return;
    const t = window.setTimeout(() => { void gravar(); }, 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [impresso, podeGravar, escrevendoMotivo]);

  /** O estado vivo do rascunho, para a saída de emergência abaixo poder gravar
   *  de fora do render. Guarda os valores, e não a conclusão: se guardasse um
   *  "está sujo" calculado no render, ele continuaria verdadeiro depois de o
   *  fechar já ter gravado, e a mesma alteração iria duas vezes. */
  const agora = useRef({ impresso, podeGravar, gravar });
  agora.current = { impresso, podeGravar, gravar };

  /** As saídas que não passam por botão nenhum.
   *
   *  O painel pode sumir sem que ninguém tenha clicado em Fechar: a página é
   *  recarregada, a aba é fechada, o computador dorme, ou o próprio pai
   *  desmonta o painel. Em qualquer um desses casos, o que estava na pausa da
   *  digitação ia junto. Aqui ele é despachado antes.
   *
   *  `visibilitychange` é o gancho que o navegador garante ao fechar a aba; o
   *  desmonte cobre o resto. */
  useEffect(() => {
    const despachar = () => {
      const e = agora.current;
      if (e.podeGravar && e.impresso !== ultimoGravado.current) void e.gravar();
    };
    const aoEsconder = () => { if (document.visibilityState === 'hidden') despachar(); };
    document.addEventListener('visibilitychange', aoEsconder);
    window.addEventListener('pagehide', despachar);
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder);
      window.removeEventListener('pagehide', despachar);
      despachar();
    };
  }, []);

  /** Despacha agora o que estava esperando a pausa. Sair de um campo é o fim
   *  de um pensamento, e o que ficou escrito não deveria depender de mais nada
   *  acontecer depois. Gravar duas vezes não acontece: `gravar` marca o que
   *  mandou antes de ir, e o fechar em seguida encontra tudo já gravado. */
  function gravarPendente() {
    if (podeGravar && impresso !== ultimoGravado.current) void gravar();
  }

  /** Fechar com alteração ainda na pausa grava na hora: a pausa é uma
   *  conveniência para não gravar letra a letra, não uma licença para perder o
   *  que foi escrito. */
  function fecharGravando() {
    if (impresso !== ultimoGravado.current) {
      if (podeGravar) void gravar();
      // Fechar com alteração que não pode ser gravada perdia tudo em silêncio.
      // Não dá para gravar - o servidor recusaria -, mas dá para dizer, e dizer
      // o motivo, que é o que a pessoa precisa para decidir se volta.
      else {
        toast('error', 'Alterações não gravadas',
          !rascunho.titulo.trim()
            ? 'A tarefa precisa de um título, e o que você escreveu agora não foi gravado.'
            : semMotivo.length
              ? `A etiqueta "${semMotivo[0]}" pede o motivo do bloqueio.`
              : `A etiqueta "${pedemComentario[0]}" pede um comentário explicando o porquê.`);
      }
    }
    fechar();
  }

  fecharGravandoRef.current = fecharGravando;

  // A lista muda com o projeto escolhido: é lá que a pessoa tem um papel.
  const etiquetasVisiveis = etiquetasParaOPapel(etiquetas, etiquetaPorPapel, projeto, usuarioId);
  const escondidas = etiquetas.length - etiquetasVisiveis.length;

  const miolo = (
    <>
        {/* Grudento: rolando a conversa lá embaixo, o título da tarefa e o
            botão de salvar continuam à vista. */}
        <div className="admin-modal-header">
          {/* `flex: 1` porque sem ele o bloco encolhe para o tamanho natural de
              um input (~20 caracteres) e o título corta muito antes da borda,
              deixando um vão até os botões. */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="painel-rotulo">
              {/* O número é o mesmo do link copiado: é por ele que a tarefa é
                  citada em conversa, então fica à vista nas duas formas da ficha. */}
              {rascunho.id ? `Tarefa #${rascunho.id}` : 'Nova tarefa'}
            </p>
            {/* O título é editado onde ele é lido, e não num campo lá embaixo.
                Cresce em várias linhas quando é comprido: cortar com reticências
                o texto que a pessoa está escrevendo esconde o que ela digitou. */}
            {somenteLeitura ? (
              <h3 className="painel-titulo">{rascunho.titulo || 'Sem título'}</h3>
            ) : (
              <input
                className="painel-titulo painel-titulo-campo"
                value={rascunho.titulo}
                // Nasce em foco e com o texto marcado quando ainda é o título
                // de partida: a primeira tecla substitui, em vez de escrever
                // depois de "Sem título".
                autoFocus={rascunho.titulo === TITULO_PADRAO}
                onFocus={e => { if (e.target.value === TITULO_PADRAO) e.target.select(); }}
                placeholder="Título da tarefa"
                aria-label="Título da tarefa"
                title={rascunho.titulo}
                onChange={e => set('titulo', e.target.value)}
                // Enter sai do campo, que é o que a mão espera depois de
                // escrever o nome de uma coisa.
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
            )}
            <div style={{ marginTop: 6 }}>
              {/* Todas as etapas, para todo mundo: o quadro mostra a coluna a
                  quem abre a tarefa de qualquer jeito, e uma lista que escondia
                  etapas fazia o seletor mentir sobre para onde ela podia ir. A
                  que o papel da pessoa não alcança fica à vista, com cadeado. */}
              <PilulaDeStatus
                valor={rascunho.status}
                opcoes={etapas.map(e => ({
                  chave: e.nome, nome: e.nome, cor: e.cor, descricao: e.descricao,
                  trava: travaDaEtapa?.(rascunho.projeto_id, e.nome)?.texto,
                }))}
                desabilitado={somenteLeitura}
                onTravada={o => {
                  const trava = travaDaEtapa?.(rascunho.projeto_id, String(o.chave));
                  if (trava) setBarrado({ travas: [trava] });
                }}
                onEscolher={o => set('status', String(o.chave))} />
            </div>
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {/* Só depois de existir: tarefa que ainda não foi gravada não tem
                id, e o link apontaria para lugar nenhum. */}
            {!!rascunho.id && !externo && (
              <button type="button" className="secao-add" style={{ width: 30, height: 30 }}
                title={copiado ? 'Link copiado' : 'Copiar link da tarefa'}
                aria-label="Copiar link para compartilhar a tarefa"
                onClick={() => void copiarLink()}>
                {copiado ? <IconCheck size={15} /> : <IconLink size={15} />}
              </button>
            )}
            {/* Fixar prende a tarefa na seção Fixadas do menu, só para quem
                fixou. Também só depois de existir: sem id não há o que prender. */}
            {!!rascunho.id && !!api && !externo && (
              <button type="button" className={`secao-add tarefa-fixar${fixada ? ' fixada' : ''}`}
                style={{ width: 30, height: 30 }} aria-pressed={fixada}
                title={fixada ? 'Desafixar do menu' : 'Fixar no menu, para ter a tarefa à mão'}
                aria-label={fixada ? 'Desafixar a tarefa do menu' : 'Fixar a tarefa no menu'}
                onClick={() => void alternarFixada()}>
                <IconAlfinete size={15} />
              </button>
            )}
            {/* Ao lado do link, e pelo mesmo motivo: os dois tiram a tarefa
                daqui. Um leva a pessoa de volta, o outro leva a tarefa junto -
                a ficha inteira em markdown, para colar num chat com uma IA sem
                ter de recontar o que já está escrito aqui. É gesto do time: no
                board do cliente ele não aparece. */}
            {!!rascunho.id && !!api && !externo && (
              <button type="button" className="secao-add" style={{ width: 30, height: 30 }}
                disabled={copiandoMd}
                title={copiadoMd
                  ? 'Tarefa copiada'
                  : 'Copiar a tarefa em markdown, com checklist e comentários'}
                aria-label="Copiar a tarefa inteira em markdown"
                onClick={() => void copiarMarkdown()}>
                {copiandoMd
                  ? <IconSpinner size={15} />
                  : copiadoMd ? <IconCheck size={15} /> : <IconClipboard size={15} />}
              </button>
            )}
            {/* Só no diálogo do centro: a ficha embutida ao lado do quadro já
                tem o tamanho que a coluna dela dá. */}
            {!embutida && <BotaoTelaCheia cheia={telaCheia} onAlternar={alternarTelaCheia} />}
            <button type="button" className="admin-modal-close" aria-label="Fechar"
              onClick={fecharGravando}>
              <IconX size={16} />
            </button>
          </span>
        </div>

        <div className="admin-modal-body">

          {/* De onde a tarefa veio, quando veio de um chamado do cliente: quem
              pediu e cada reabertura, acima do enunciado. */}
          {rascunho.id != null && api && !externo && (
            <ChamadoDaTarefa key={veioDeChamado(rascunho) ? 'chamado' : 'tarefa'} tarefaId={rascunho.id} api={api} />
          )}

          <div className="form-group bloco-descricao">
            {embutida && <p className="detalhe-secao">Descrição</p>}
            <label className="form-label">Descrição</label>
            {/* Em repouso o texto aparece formatado; clicar devolve o campo. A
                marcação continua sendo texto puro no banco - é ela que sai em
                exportação, relatório e prompt de IA sem ninguém ter de desmontar
                HTML. */}
            {/* `editandoDesc` entra no cálculo por causa do cursor, e não só
                por causa do clique na caixa de leitura: sem isso, a descrição
                que começa vazia mostrava o campo, e a primeira letra digitada
                já a deixava "não vazia" - a condição virava falsa, o campo
                sumia no meio da frase e o resto do que se escrevia caía fora
                da tela. */}
            {descricaoCarregando ? (
              // O texto ainda vem do servidor. O giro no lugar dele, e nada de
              // campo: escrever agora seria escrever por cima do que vem.
              <div className="form-input texto-rico-caixa">
                <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
              </div>
            ) : !somenteLeitura && (editandoDesc || !rascunho.descricao.trim()) ? (
              /* Cresce com o texto até 260px. Altura fixa escondia o que já
                 estava escrito - quem abria uma tarefa de dez linhas via três, e
                 rolava dentro de uma caixa dentro de um painel que também rola.
                 O teto existe pelo motivo oposto: descrição longa não pode
                 empurrar o resto do formulário para fora da tela. */
              <EditorRico
                className="form-input troca"
                valor={rascunho.descricao}
                autoFocus={editandoDesc}
                ariaLabel="Descrição da tarefa"
                placeholder="O que precisa ser feito"
                onMudar={v => set('descricao', v)}
                onFoco={() => setEditandoDesc(true)}
                onBlur={() => { setEditandoDesc(false); gravarPendente(); }}
              />
            ) : (
              <div className="form-input texto-rico-caixa troca"
                role={somenteLeitura ? undefined : 'button'}
                tabIndex={somenteLeitura ? undefined : 0}
                title={somenteLeitura ? undefined : 'Clique para editar'}
                onClick={() => { if (!somenteLeitura) setEditandoDesc(true); }}
                onKeyDown={e => {
                  if (somenteLeitura) return;
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditandoDesc(true); }
                }}>
                {rascunho.descricao.trim()
                  ? <TextoRico texto={rascunho.descricao} />
                  : <span className="texto-rico-vazio">Sem descrição</span>}
              </div>
            )}
          </div>

          {/* O passo a passo, logo abaixo do que a tarefa é: um é o enunciado,
              o outro é o caminho. */}
          <div className="bloco-checklist">
          <Checklist
            tarefaId={rascunho.id}
            api={api}
            rascunho={rascunho.subtarefas ?? []}
            desabilitado={somenteLeitura}
            onMudarRascunho={v => set('subtarefas', v)}
          />
          </div>

          {/* `minmax(0, 1fr)` e não `1fr`: item de grade não encolhe abaixo do
              próprio conteúdo por padrão, e o rótulo comprido de uma entrega
              esticava a coluna para fora do modal. */}
          <div className="bloco-detalhes">
          {embutida && <p className="detalhe-secao">Detalhes</p>}
          <div className="campos-2" style={{ display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            {/* Um campo só, de escolha múltipla: a tarefa que serve mais de um
                projeto aparece no quadro de cada um deles.

                O primeiro escolhido é o principal - é dele a entrega, a ordem
                no quadro e a contagem do progresso -, e por isso ele leva a
                marca na lista. Tirar o principal promove o seguinte, e a
                entrega, que era do projeto que saiu, se desfaz junto: entrega
                de um projeto pendurada em tarefa de outro sujaria o progresso
                de uma entrega que não é dela. */}
            {/* O cliente está no quadro de um projeto só: não há o que escolher. */}
            {!externo && <div className="form-group" style={{ minWidth: 0 }}>
              <label className="form-label">
                {escolhidos.length > 1 ? 'Projetos *' : 'Projeto *'}
              </label>
              <SeletorProjetos
                projetos={projetos.map(p => ({
                  id: p.id, nome: p.nome,
                  // O cliente embaixo do nome: dois projetos chamados "SDR IA"
                  // só se distinguem por ele, e a busca alcança essa linha.
                  cliente: p.id === PROJETO_GERAL ? 'Demandas da casa' : p.cliente_nome ?? 'Sem cliente',
                }))}
                valor={escolhidos}
                vazio="Escolher projeto"
                desabilitado={somenteLeitura}
                onChange={v => {
                  // Ficam as entregas dos projetos que continuam na tarefa: a
                  // de um projeto que saiu sujaria o progresso dele.
                  const permitidas = new Set(v.flatMap(id =>
                    (projetos.find(p => p.id === id)?.entregas ?? []).map(e => String(e.id))));
                  const ficam = [rascunho.entrega_id, ...(rascunho.entregas ?? [])]
                    .filter(id => id && permitidas.has(id));
                  // A etapa de agora pode ser só de alguns papéis do projeto
                  // novo: aí a tarefa chega nele pela de entrada, que é livre.
                  const novo = v[0] ?? '';
                  const trava = novo !== rascunho.projeto_id ? travaDaEtapa?.(novo, rascunho.status) : null;
                  const entrada = (etapas.find(e => Number(e.is_entrada) === 1) ?? etapas[0])?.nome;
                  const volta = !!trava && !!entrada && entrada !== rascunho.status;
                  if (volta) toast('info', `A tarefa foi para "${entrada}"`, trava?.texto);
                  onMudar({
                    ...rascunho,
                    ...(volta ? { status: entrada } : {}),
                    projeto_id: novo,
                    projetos: v.slice(1),
                    entrega_id: ficam[0] ?? '',
                    entregas: ficam.slice(1),
                  });
                }} />
            </div>}
            <div className="form-group" style={{ minWidth: 0 }}>
              {/* Escolha múltipla, como a de projetos: a tarefa pode servir a
                  mais de uma entrega, de qualquer um dos projetos dela, e conta
                  no progresso de todas. A primeira escolhida é a principal - a
                  que aparece no card. */}
              <label className="form-label">
                {entregasDoRascunho(rascunho).length > 1 ? 'Entregas' : 'Entrega'}
              </label>
              <SeletorProjetos
                projetos={escolhidos.flatMap(id => {
                  const dele = projetos.find(p => p.id === id);
                  return (dele?.entregas ?? []).map(e => ({
                    id: String(e.id), nome: e.titulo,
                    // Com mais de um projeto, a linha de baixo diz de qual é.
                    cliente: escolhidos.length > 1 ? dele?.nome ?? null : null,
                  }));
                })}
                valor={entregasDoRascunho(rascunho).map(String)}
                vazio="Sem entrega"
                desabilitado={somenteLeitura}
                textos={{
                  buscar: 'Buscar entrega',
                  nada: 'Nenhuma entrega com esse nome.',
                  principal: 'Entrega principal: é a que aparece no card',
                }}
                // A entrega que falta nasce daqui, sem sair da tarefa. A Geral não
                // tem entrega: ela não é projeto.
                criar={onEntregaCriada && api && projeto && projeto.id !== PROJETO_GERAL
                  ? { rotulo: 'Criar entrega', onCriar: () => void criarEntrega('') }
                  : undefined}
                onChange={v => onMudar({ ...rascunho, entrega_id: v[0] ?? '', entregas: v.slice(1) })} />
            </div>
          </div>
          {/* Três campos desde que a etapa subiu para o cabeçalho, em fila que
              quebra, e não em grade: numa grade de duas colunas o terceiro campo
              cai sozinho e deixa um buraco do lado, e a largura da janela ainda
              forçava duas colunas mesmo com espaço para as três. Aqui quem sobra
              estica e ocupa a linha inteira. */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <div className="form-group" style={{ flex: '1 1 190px', minWidth: 0 }}>
              <label className="form-label">Prioridade</label>
              {/* Com o desenho da prioridade, como no cadastro de projeto: as
                  quatro se reconhecem pelo ícone antes da palavra. */}
              <SelectSistema valor={rascunho.prioridade} onChange={v => set('prioridade', v)} desabilitado={somenteLeitura}
                opcoes={PRIORIDADES.map(x => ({
                  valor: x as string,
                  label: x,
                  icone: ICONE_PRIORIDADE[x]?.({ size: 15 }),
                  descricao: DESCRICAO_PRIORIDADE[x],
                }))} />
            </div>
            {/* Ao lado da prioridade porque as duas se leem juntas na hora de
                escolher o que fazer: uma diz quando, a outra diz quanto custa.
                Sem padrão - a tarefa que ninguém dimensionou fica sem marca, em
                vez de nascer "Moderada" por acaso. */}
            <div className="form-group" style={{ flex: '1 1 190px', minWidth: 0 }}>
              <label className="form-label">Complexidade</label>
              <SelectSistema valor={rascunho.complexidade ?? ''} desabilitado={somenteLeitura}
                onChange={v => set('complexidade', v)}
                opcoes={[
                  // O vazio leva um espaçador do tamanho do ícone: sem ele, o
                  // texto desta linha começa antes do das outras, e a coluna de
                  // nomes sai torta.
                  {
                    valor: '', label: 'Sem complexidade',
                    icone: <span aria-hidden="true" style={{ width: 15, display: 'inline-block' }} />,
                  },
                  ...COMPLEXIDADES.map(x => ({
                    valor: x as string,
                    label: x,
                    icone: ICONE_COMPLEXIDADE[x]?.({ size: 15 }),
                    descricao: DESCRICAO_COMPLEXIDADE[x],
                  })),
                ]} />
            </div>
            <div className="form-group" style={{ flex: '1 1 190px', minWidth: 0 }}>
              <label className="form-label">
                {rascunho.responsaveis.length > 1 ? 'Responsáveis' : 'Responsável'}
              </label>
              {/* O mesmo seletor das entregas: uma tarefa pode ser de mais de
                  uma pessoa, e escolher um por vez obrigava a inventar um dono
                  "principal" que ninguém tinha combinado. */}
              <SeletorPessoas
                pessoas={pessoas}
                valor={rascunho.responsaveis}
                onChange={v => set('responsaveis', v)}
                vazio="Sem responsável"
                desabilitado={somenteLeitura} />
            </div>
            <div className="form-group" style={{ flex: '1 1 190px', minWidth: 0 }}>
              <label className="form-label">Prazo</label>
              <DatePicker compact allowPast value={rascunho.prazo} onChange={v => set('prazo', v)}
                disabled={somenteLeitura} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Etiquetas</label>
            <SeletorEtiquetas valor={rascunho.etiquetas} opcoes={etiquetasVisiveis} etq={etq}
              desabilitado={somenteLeitura} onChange={v => set('etiquetas', v)} />

            {/* A etiqueta que pede explicação cobra na hora de pôr, e não
                depois: o campo nasce aqui, colado nela, e o que se escreve vira
                comentário da tarefa. */}
            {/* Abre e recolhe com `.revelar`: o campo some depois que a
                gravação leva o motivo, e sumir de estalo leria como se o texto
                tivesse sido apagado. */}
            {/* O motivo de cada etiqueta de bloqueio, preso a ela: nasce quando
                a etiqueta entra, fica à vista e editável enquanto ela estiver
                na tarefa, e sai com ela. Não vai para a conversa. */}
            {blocoDosMotivos.montado && (
              <div className={`revelar${blocoDosMotivos.aberto ? ' aberto' : ''}`}>
                <div style={{ overflow: 'hidden' }}>
                  {ultimosBloqueios.current.map(nome => {
                    const texto = motivoAtual(nome);
                    const falta = semMotivo.includes(nome);
                    const gravado = motivosGravados[nome];
                    return (
                      <div key={nome} className="motivo-bloqueio surge">
                        <span className="motivo-bloqueio-rotulo">
                          <IconAlertOctagon size={12} /> Motivo do bloqueio: {nome}{!somenteLeitura && ' *'}
                        </span>
                        {somenteLeitura ? (
                          texto
                            ? <TextoRico texto={texto} className="motivo-bloqueio-texto" />
                            : <p className="form-hint" style={{ margin: 0 }}>Sem o motivo registrado.</p>
                        ) : (
                          // A pausa não grava enquanto o motivo é escrito; sair
                          // do campo grava, com a frase inteira.
                          <div onFocus={() => setEscrevendoMotivo(true)}
                            onBlur={() => { setEscrevendoMotivo(false); gravarPendente(); }}>
                            <CampoTexto valor={texto} linhas={2} alturaMaxima={180}
                              ariaLabel={`Motivo do bloqueio: ${nome}`}
                              placeholder="O que falta para seguir, e de quem. O cliente lê este texto."
                              onMudar={v => set('motivos_bloqueio', { ...(rascunho.motivos_bloqueio ?? {}), [nome]: v })} />
                          </div>
                        )}
                        {falta ? (
                          <p className="form-error" style={{ margin: 0 }}>
                            A tarefa só volta a gravar com o motivo.
                          </p>
                        ) : !somenteLeitura && (
                          <p className="form-hint" style={{ margin: 0 }}>
                            {gravado?.autor_nome && gravado.criado_em
                              ? `Escrito por ${gravado.autor_nome} em ${fmtDataCurta(gravado.criado_em.slice(0, 10))}. `
                              : ''}
                            Aparece para o cliente na visão executiva. Grava quando você sair do campo.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {campoDoMotivo.montado && (() => {
              const quais = ultimasQuePedem.current;
              const vazio = !(rascunho.comentario_etiqueta ?? '').trim();
              return (
                <div className={`revelar${campoDoMotivo.aberto ? ' aberto' : ''}`}>
                  <div style={{ overflow: 'hidden' }}>
                    <div style={{ paddingTop: 8 }}>
                      <label className="form-label" htmlFor="comentario-etiqueta">
                        {quais.length > 1
                          ? `${quais.join(' e ')} pedem uma explicação *`
                          : `${quais[0]} pede uma explicação *`}
                      </label>
                      <textarea id="comentario-etiqueta" className="form-input" rows={2}
                        value={rascunho.comentario_etiqueta ?? ''}
                        onChange={e => set('comentario_etiqueta', e.target.value)}
                        // A pausa não grava enquanto o motivo é escrito; sair
                        // do campo grava, com a frase inteira.
                        onFocus={() => setEscrevendoMotivo(true)}
                        onBlur={() => { setEscrevendoMotivo(false); gravarPendente(); }}
                        placeholder="O que aconteceu, em uma ou duas linhas" />
                      {vazio ? (
                        <p className="form-error" style={{ marginTop: 4 }}>
                          A tarefa só volta a gravar depois desta explicação.
                        </p>
                      ) : (
                        <p className="form-hint" style={{ marginTop: 4 }}>
                          Grava quando você sair do campo. Entra na conversa da tarefa, com o seu nome.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
            {escondidas > 0 && (
              <p style={{ fontSize: 11, color: 'var(--gray2)', margin: '6px 0 0' }}>
                {escondidas} etiqueta(s) fora da lista: elas pertencem a outros papéis da equipe
                deste projeto.
              </p>
            )}
            {trava && (
              <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5,
                color: 'var(--red)', margin: '8px 0 0' }}>
                <IconAlert size={13} />
                Enquanto esta tarefa estiver aberta, a entrega ligada a ela aparece como bloqueada.
              </p>
            )}
            {rascunho.id != null && api && !externo && (
              <NoQuadroDoCliente tarefaId={rascunho.id} api={api} somenteLeitura={!!somenteLeitura} />
            )}
          </div>
          </div>

          {/* As reuniões vêm da entrega, e não da tarefa: é na entrega que a
              conversa acontece, e a tarefa é um pedaço dela. Aqui só se lê -
              vincular é do lado da entrega ou da própria reunião. */}
          {reunioesDaEntrega.length > 0 && !externo && (
            <section className="bloco-reunioes">
              <div className="admin-section-head">
                <p className="admin-section-title">
                  Reuniões da entrega
                  <span style={{ marginLeft: 6, fontWeight: 600 }}>({reunioesDaEntrega.length})</span>
                </p>
              </div>
              <div className="vinculo-chips">
                {reunioesDaEntrega.map(r => (
                  <ChipReuniao key={r.id}
                    assunto={r.assunto}
                    data={fmtDataCurta(r.data)}
                    fireflies={!!r.fireflies_id}
                    titulo={`Abrir "${r.assunto}"`}
                    onAbrir={() => setReuniaoAberta(r)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* As pastas vêm do projeto, como as reuniões vêm da entrega: aqui só
              se abrem, e cadastrar é na ficha do projeto. */}
          {pastasDoDrive.length > 0 && !externo && (
            <section className="bloco-drive">
              <div className="admin-section-head">
                <p className="admin-section-title">
                  Pastas no Drive
                  <span style={{ marginLeft: 6, fontWeight: 600 }}>({pastasDoDrive.length})</span>
                </p>
              </div>
              <div className="vinculo-chips">
                {pastasDoDrive.map(d => (
                  <Chip key={d.url}
                    icone={<IconDrive size={12} />}
                    nome={d.nome || 'Pasta do Drive'}
                    nota={d.projeto}
                    titulo={`Abrir "${d.nome || 'Pasta do Drive'}" no Drive`}
                    onAbrir={() => window.open(d.url, '_blank', 'noopener,noreferrer')}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Os acessos também vêm do projeto: aqui se consultam, e guardar,
              mexer e remover é na ficha dele. Nunca no quadro do cliente. */}
          {acessosDoProjeto.length > 0 && api && !externo && (
            <section className="bloco-acessos">
              <div className="admin-section-head">
                <p className="admin-section-title">
                  Acessos
                  <span style={{ marginLeft: 6, fontWeight: 600 }}>({acessosDoProjeto.length})</span>
                </p>
              </div>
              <LinhasDeAcesso acessos={acessosDoProjeto} notaDe={projetoDoAcesso}
                pedirSenha={a => senhaDoAcesso(api, toast, a)} />
            </section>
          )}

          {/* Só em tarefa que já existe, como o diário: a relação aponta para o
              número dela. */}
          {rascunho.id != null && api && !externo && (
            <SecaoRelacionadas tarefaId={rascunho.id} lista={relacionadas.lista} projetoId={rascunho.projeto_id}
              corDaEtapa={s => etapas.find(e => e.nome === s)?.cor} api={api} podeEditar={!somenteLeitura}
              nomeDoProjeto={nomeDoProjeto}
              onAlternar={(t, ligar) => void relacionadas.alternar(t, ligar)} onAbrir={onAbrirTarefa} />
          )}

          {/* Só em tarefa que já existe: diário de tarefa não gravada não é
              nada, e o comentário não teria onde pendurar. */}
          {rascunho.id != null && api && (
            <div className="bloco-atividade">
            {embutida && <p className="detalhe-secao">Comentários e atividade</p>}
            <AtividadeDaTarefa
              tarefaId={rascunho.id}
              pessoas={pessoas}
              usuarioId={usuarioId}
              podeComentar={!!podeComentar}
              api={api}
              onConversaMudou={onConversaMudou}
            />
            </div>
          )}
        </div>

        <div className="painel-rodape">
          {/* Longe de Salvar de propósito: excluir e duplicar são ações sobre a
              tarefa inteira, e ficar ao lado do botão que se aperta o tempo
              todo convida ao clique errado. */}
          <span className="painel-rodape-lado">
            {rascunho.id != null && onExcluir && (
              <button type="button" className="rodape-icone perigo"
                title="Excluir tarefa" aria-label="Excluir tarefa" onClick={onExcluir}>
                <IconTrash size={15} />
              </button>
            )}
            {rascunho.id != null && onDuplicar && (
              <button type="button" className="rodape-icone"
                title="Duplicar tarefa" aria-label="Duplicar tarefa"
                disabled={salvando} onClick={onDuplicar}>
                <IconDuplicar size={15} />
              </button>
            )}
            {rascunho.id != null && onVirarChamado && (
              <button type="button" className="rodape-icone surge"
                title="Transformar em chamado" aria-label="Transformar em chamado"
                disabled={salvando} onClick={onVirarChamado}>
                <IconChamado size={15} />
              </button>
            )}
          </span>
          {/* Sem Salvar: a tarefa já está gravada. O que fica é o aviso do que
              acabou de acontecer - e ele diz a verdade, inclusive quando ainda
              falta alguma coisa para poder gravar. */}
          {!somenteLeitura && (
            <span className="painel-estado" aria-live="polite">
              {/* Só fala quando há o que dizer: a gravação acontecendo e a
                  alteração que ainda não foi. Em repouso o rodapé fica calado -
                  "tudo gravado" é o estado normal, e anunciar o normal a cada
                  pausa é ruído. */}
              {!rascunho.titulo.trim() ? ''
                : salvando ? 'Gravando…'
                  : impresso !== ultimoGravado.current ? 'Alterações não gravadas'
                    : ''}
            </span>
          )}
          <button type="button" className="delete-confirm-cancel" onClick={fecharGravando}>
            Fechar
          </button>
        </div>

    </>
  );
  const reuniaoModal = (
    <>
      {/* O link de outra tarefa escrito num campo daqui: relacionar ou não. */}
      {relacionadas.pergunta}
      {barrado && <AvisoDaTrava barrado={barrado} onFechar={() => setBarrado(null)} />}
      {/* A reunião aberta pelo chip. Fora da gaveta porque é modal central: ela
          cobre a tela, e não o painel. */}
      {reuniaoAberta && api && (
        <ReuniaoModal
          reuniao={reuniaoAberta}
          buscarGravacao={async id => (
            await api(`?action=fireflies_gravacao&id=${encodeURIComponent(id)}`)
              ?? { error: 'Sessão expirada.' }
          )}
          buscarTranscricao={async id => (
            await api(`?action=fireflies_transcricao&id=${encodeURIComponent(id)}`)
              ?? { error: 'Sessão expirada.' }
          )}
          onFechar={() => setReuniaoAberta(null)}
        />
      )}
    </>
  );

  // Ao lado do quadro: a mesma ficha, sem fundo escuro nem gaveta por cima. O
  // quadro continua a vista e clicavel - abrir outra tarefa troca a ficha.
  if (embutida) {
    return (
      <aside className={`tarefa-detalhe${saindo ? ' saindo' : ''}`} aria-label="Detalhe da tarefa">
        <div className="tarefa-detalhe-folha" {...relacionadas.observador}>
          {miolo}
        </div>
        {reuniaoModal}
      </aside>
    );
  }

  // A tarefa abre num diálogo no centro da tela, e não numa gaveta de lado:
  // é uma ficha para ler e escrever, e no centro ela tem a atenção inteira.
  // Por dentro é a mesma peça (cabeçalho e rodapé parados, corpo rolando), e
  // sai encolhendo de leve, como todo diálogo centrado.
  return createPortal(
    <div className={`admin-modal-overlay tarefa-central-fundo${semEntrada ? ' sem-entrada' : ''}${saindo ? ' saindo' : ''}`}
      style={{ zIndex: 10000 }} {...fundo}>
      <div className={`admin-modal painel-gaveta tarefa-central${telaCheia ? ' tela-cheia' : ''}`}
        role="dialog" aria-modal="true"
        {...relacionadas.observador}
        onClick={e => e.stopPropagation()}>

        {miolo}
      </div>

{reuniaoModal}
    </div>,
    document.body,
  );
}

/**
 * Se a tarefa aparece no quadro do cliente. Só existe em projeto com o quadro
 * do cliente ligado na ficha, e não na tarefa de chamado: essa o cliente
 * acompanha pelo próprio chamado. Grava no gesto e volta atrás se o servidor
 * recusar.
 */
function NoQuadroDoCliente({ tarefaId, api, somenteLeitura }: {
  tarefaId: number;
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
  somenteLeitura: boolean;
}) {
  const { toast } = useToast();
  const [estado, setEstado] = useState<{ oculta: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    setEstado(null);
    api(`?action=tarefa_visivel_cliente&id=${tarefaId}`).then(d => {
      if (vivo && d && !d.error && d.hub && !d.chamado) setEstado({ oculta: !!d.oculta });
    }).catch(() => {});
    return () => { vivo = false; };
  }, [tarefaId, api]);
  if (!estado) return null;
  async function mudar(visivel: boolean) {
    const antes = estado;
    setEstado({ oculta: !visivel });
    const r = await api('', 'POST', { action: 'ocultar_tarefa_do_cliente', id: tarefaId, oculta: !visivel }).catch(() => null);
    if (!r?.ok) {
      setEstado(antes);
      toast('error', 'A mudança não foi gravada', r?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
  }
  return (
    <div className="no-quadro-do-cliente surge">
      {somenteLeitura ? (
        <p className="form-hint">{estado.oculta ? 'Escondida do quadro do cliente.' : 'Aparece no quadro do cliente.'}</p>
      ) : (
        <Chave ligada={!estado.oculta} onChange={v => void mudar(v)} rotulo="Aparece no quadro do cliente"
          dica="Quem entra no quadro vê a tarefa inteira, com a conversa e os anexos, e pode comentar nela" />
      )}
    </div>
  );
}
