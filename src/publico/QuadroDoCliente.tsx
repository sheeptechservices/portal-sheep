// ─────────────────────────────────────────────────────────────────────────────
//  O quadro do cliente: o projeto dele, trabalhado como o time trabalha.
//
//  É a tela de Tarefas de dentro num projeto só: o mesmo card, as mesmas
//  colunas com o mesmo arraste e a mesma ficha de tarefa, com a
//  descrição, o passo a passo, a conversa e o histórico. O cliente cria tarefa
//  e comenta em qualquer uma; editar, mover e excluir, só a que ele criou - a
//  do time ele lê e conversa. O que ele faz entra no histórico com o e-mail
//  dele.
//
//  Quem decide o que ele alcança é o servidor (`api/_hub-cliente.ts`): cada
//  pedido passa por uma porta que só conhece as ações de tarefa e confere o
//  projeto. Esta tela desenha e pede; não decide nada de acesso.
//
//  Carrega sob demanda, separada do painel de chamados: a maioria dos clientes
//  só tem chamados, e não deveria baixar a ficha de tarefa para abri-los.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  IconAgrupar, IconAjustes, IconAlert, IconArrowRight, IconCalendario, IconChamado, IconCheck, IconDuplicar, IconInbox,
  IconOrdenar, IconPlus, IconPrioridadeAlta, IconRecentes, IconSearch, IconTrash, IconUndo, IconUser, IconX,
} from '../components/icons';
import FilterDropdown from '../components/FilterDropdown';
import { FiltrosDoPainel } from '../components/FiltrosDoPainel';
import FiltroPeriodo, { dentroDoPeriodo } from '../components/FiltroPeriodo';
import { SeletorLista } from '../components/SeletorLista';
import { ContaAnimada } from '../components/ContaAnimada';
import { SkeletonCards } from '../components/Skeleton';
import { ConfirmarExclusao, Dialogo } from '../components/Dialogo';
import { DatePicker } from '../components/DatePicker';
import { AcaoDaBarra, BarraDeSelecao, CaixaDeMarcar, CaixaDoGrupo } from '../components/BarraDeSelecao';
import { semTextoNoShift, useSelecao } from '../lib/useSelecao';
import { dia, prazoEmComum } from '../lib/datas';
import { ProvedorDeAvisos } from '../components/Avisos';
import { useToast } from '../lib/toast';
import { COR_PRIORIDADE, ICONE_PRIORIDADE, PRIORIDADES, PRIORIDADE_PADRAO, posicaoDaPrioridade } from '../lib/prioridades';
import { contemTermo, numeroNaBusca } from '../lib/texto';
import { entregasDa } from '../lib/entregasDaTarefa';
import { comecarArraste, terminarArraste, useMovimentoDosCartoes, useVagaDaColuna } from '../lib/arrasteDoQuadro';
import { CartaoDaTarefa, RegraDoRetornoNoQuadro, retornoAceso } from '../admin/CartaoDaTarefa';
import { regraDoRetorno } from '../lib/retornos';
import {
  Avatar, AvatarVazio, FormularioTarefa, TITULO_PADRAO, indexar, indexarEtiquetas, tarefaGravada, veioDeChamado,
  type EtapaTarefa, type EtiquetaTarefa, type Pessoa, type Rascunho,
} from '../admin/FormularioTarefa';
import type { Projeto, Tarefa } from '../admin/ProjetosPage';
import { buscarComSessao, type ResumoDoQuadro } from './HubDoCliente';

const HUB = '/api/projeto-publico?modo=hub';
const ATUALIZAR_MS = 60_000;

/** A tarefa como o quadro do cliente a recebe: a de dentro, mais o que só
 *  importa aqui. */
interface TarefaDoQuadro extends Tarefa {
  /** O número do chamado, quando ela nasceu de um. */
  chamado: number | null;
  /** O chamado que quem entrou abriu, a tarefa que ele criou ou a de que ele
   *  cuida: o "Minhas tarefas". */
  meu: boolean;
  /** Criada por quem entrou: só essa ele pode excluir. */
  minha: boolean;
  /** Também é de outro projeto: ele lê e conversa, e só o time edita. */
  compartilhada: boolean;
}

/** Ele mexe na tarefa? Só na que criou, e que é só deste projeto. Na do time
 *  ele lê e comenta. */
const editavel = (t: TarefaDoQuadro) => t.minha && !t.compartilhada;

interface DadosDoQuadro {
  voce: { id: string; email: string };
  projeto: { id: string; nome: string; entregas: { id: number; titulo: string }[] };
  etapas: EtapaTarefa[];
  etiquetas: EtiquetaTarefa[];
  pessoas: Pessoa[];
  tarefas: TarefaDoQuadro[];
}

const AGRUPAMENTOS = [
  { valor: 'etapa', label: 'Etapa' },
  { valor: 'responsavel', label: 'Responsável' },
  { valor: 'prioridade', label: 'Prioridade' },
  { valor: 'entrega', label: 'Entrega' },
] as const;
const ORDENS = [
  { valor: 'prioridade', label: 'Prioridade' },
  { valor: 'prazo', label: 'Prazo' },
  { valor: 'titulo', label: 'Título' },
] as const;
const ORIGENS = [
  { value: 'chamado', label: 'Chamados' },
  { value: 'time', label: 'Do time' },
  { value: 'voce', label: 'Criadas por você' },
];
/** O campo que o arraste troca em cada agrupamento. Por responsável e por
 *  entrega o card não se arrasta: soltar noutra coluna seria trocar quem cuida
 *  ou a que marco a tarefa serve, e isso se escolhe na ficha, não arrastando -
 *  como na tela de dentro. */
const CAMPO_ARRASTAVEL: Record<string, 'status' | 'prioridade' | null> = {
  etapa: 'status', prioridade: 'prioridade', responsavel: null, entrega: null,
};
const SEM_RESPONSAVEL = '__sem__';
/** A coluna e a opção do filtro da tarefa que não serve a nenhuma entrega. */
const SEM_ENTREGA = '__sem_entrega__';
const COR_NEUTRA = 'var(--gray2)';
/** Carência antes de uma coluna recolhida voltar a recolher, e tempo parado em
 *  cima antes de ela abrir: os mesmos da tela de Tarefas. */
const RECOLHER_APOS_MS = 2000;
const INTENCAO_MS = 200;

/** A seleção, como o quadro a recebe: o gesto mora em `useSelecao`, o mesmo
 *  da tela de Tarefas de dentro. */
interface SelecaoDoQuadro {
  selecao: Set<number>;
  onMarcar: (t: TarefaDoQuadro, intervalo: boolean) => void;
  onClicar: (t: TarefaDoQuadro, e: MouseEvent) => void;
  /** A caixa do cabeçalho da coluna: todas dela, ou nenhuma. */
  onAlternarGrupo: (ts: TarefaDoQuadro[]) => void;
}

interface Grupo {
  chave: string;
  rotulo: string;
  cor: string;
  recolhida: boolean;
  /** Etapa fora da conta: o prazo não cobra. */
  desconsiderada: boolean;
  /** É uma etapa: dá para criar tarefa já nela. */
  etapa: boolean;
  tarefas: TarefaDoQuadro[];
}

/** O dia de hoje, no fuso de quem olha, no formato do prazo. */
function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function origemDe(t: TarefaDoQuadro): string {
  if (t.chamado != null) return 'chamado';
  return t.minha ? 'voce' : 'time';
}

export interface PropsDoQuadro {
  token: string;
  /** Sobe a cada clique em "Criar tarefa", que mora no cabeçalho da página. */
  pedidoDeTarefa: number;
  /** A sessão caiu ou o acesso saiu da ficha: volta para a entrada. */
  onSemAcesso: () => void;
  /** O que está aberto e atrasado, para a faixa do alto. */
  onResumo?: (r: ResumoDoQuadro) => void;
}

/** Com os balões de aviso: a ficha avisa o que gravou, e fora do portal
 *  ninguém mais os desenha. */
export default function QuadroComAvisos(props: PropsDoQuadro) {
  return (
    <ProvedorDeAvisos>
      <QuadroDoCliente {...props} />
    </ProvedorDeAvisos>
  );
}

function QuadroDoCliente({ token, pedidoDeTarefa, onSemAcesso, onResumo }: PropsDoQuadro) {
  const { toast } = useToast();
  const [dados, setDados] = useState<DadosDoQuadro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState<TarefaDoQuadro | null>(null);
  const [excluindoLote, setExcluindoLote] = useState(false);

  const [busca, setBusca] = useState('');
  const [soMeus, setSoMeus] = useState(false);
  const [soRetornadas, setSoRetornadas] = useState(false);
  const [soChamados, setSoChamados] = useState(false);
  const [recentes, setRecentes] = useState(false);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [fEtapa, setFEtapa] = useState<string[]>([]);
  const [fQuem, setFQuem] = useState<string[]>([]);
  const [fOrigem, setFOrigem] = useState<string[]>([]);
  const [fPrioridade, setFPrioridade] = useState<string[]>([]);
  const [fEtiqueta, setFEtiqueta] = useState<string[]>([]);
  const [fEntrega, setFEntrega] = useState<string[]>([]);
  const [fPrazo, setFPrazo] = useState<{ de: string; ate: string }>({ de: '', ate: '' });
  const [agrupamento, setAgrupamento] = useState<string>('etapa');
  const [ordem, setOrdem] = useState<string>('prioridade');

  const base = `${HUB}&token=${encodeURIComponent(token)}`;

  /** O `api` que a ficha recebe: o mesmo contrato do portal de dentro, com o
   *  pedido indo pela porta do quadro. */
  const api = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const extra = path.startsWith('?') ? `&${path.slice(1)}` : path;
    const r = await buscarComSessao(`${base}&acao=api${extra}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => null);
    if (r.status === 401 || d?.semQuadro) { onSemAcesso(); return null; }
    return d;
  }, [base, onSemAcesso]);

  /** Conta as mudanças pintadas na tela. A leitura que sai antes de uma delas
   *  já nasceu velha, e aplicá-la desfaria o gesto na cara de quem fez. */
  const mudancas = useRef(0);

  const carregar = useCallback(async () => {
    const marca = mudancas.current;
    try {
      const r = await buscarComSessao(`${base}&acao=tarefas`);
      const d = await r.json().catch(() => null);
      if (r.status === 401 || d?.semQuadro) { onSemAcesso(); return; }
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível abrir o quadro.'); return; }
      if (marca !== mudancas.current) return;
      setDados(d as DadosDoQuadro);
      setErro(null);
    } catch {
      setErro('A conexão falhou. Tente recarregar a página.');
    }
  }, [base, onSemAcesso]);

  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) void carregar(); }, ATUALIZAR_MS);
    const aoVoltar = () => { if (!document.hidden) void carregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar); };
  }, [carregar]);

  /** Junta rajadas: mover três cards em sequência relê o quadro uma vez. */
  const reconciliarRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconciliar = useCallback(() => {
    if (reconciliarRef.current) clearTimeout(reconciliarRef.current);
    reconciliarRef.current = setTimeout(() => { reconciliarRef.current = null; void carregar(); }, 450);
  }, [carregar]);
  useEffect(() => () => { if (reconciliarRef.current) clearTimeout(reconciliarRef.current); }, []);

  const etapas = dados?.etapas ?? [];
  const pessoas = dados?.pessoas ?? [];
  const et = useMemo(() => indexar(etapas), [etapas]);
  const regraRetorno = useMemo(() => regraDoRetorno(etapas), [etapas]);
  const etq = useMemo(() => indexarEtiquetas(dados?.etiquetas ?? []), [dados?.etiquetas]);
  const entrada = etapas.find(e => Number(e.is_entrada) === 1)?.nome ?? etapas[0]?.nome ?? '';
  const hoje = hojeIso();

  // O resumo da faixa: o que ainda está na mesa, e quanto disso passou do prazo.
  useEffect(() => {
    if (!dados || !onResumo) return;
    const abertas = dados.tarefas.filter(t => !et.fecha(t.status) && !et.desconsidera(t.status));
    onResumo({ abertos: abertas.length, atrasados: abertas.filter(t => !!t.prazo && t.prazo < hoje).length });
  }, [dados, et, hoje, onResumo]);

  // ── Pintar no gesto ─────────────────────────────────────────────────────
  const pintar = useCallback((id: number, campos: Partial<TarefaDoQuadro>) => {
    mudancas.current++;
    setDados(d => (d ? { ...d, tarefas: d.tarefas.map(t => (t.id === id ? { ...t, ...campos } : t)) } : d));
  }, []);
  const inserir = useCallback((t: TarefaDoQuadro) => {
    mudancas.current++;
    setDados(d => (d ? { ...d, tarefas: [...d.tarefas.filter(x => x.id !== t.id), t] } : d));
  }, []);
  const tirar = useCallback((id: number) => {
    mudancas.current++;
    setDados(d => (d ? { ...d, tarefas: d.tarefas.filter(t => t.id !== id) } : d));
  }, []);

  /** A tarefa nova, como ela entra na coluna antes da releitura. */
  const tarefaNovaDoQuadro = useCallback((r: Rascunho, resposta: Record<string, any>): TarefaDoQuadro => ({
    ...tarefaGravada(r, resposta, pessoas),
    chamado: null, meu: true, minha: true, compartilhada: false,
  }), [pessoas]);

  /** Devolve `false` quando não gravou: a ficha continua tratando a alteração
   *  como pendente e tenta de novo. */
  async function salvar(r: Rascunho): Promise<boolean> {
    if (!dados) return false;
    if (!r.titulo.trim()) { toast('error', 'Falta o título', 'A tarefa precisa de um título.'); return false; }
    const antes = dados;
    if (r.id) {
      const dono = pessoas.find(p => p.id === r.responsaveis[0]);
      pintar(r.id, {
        titulo: r.titulo, descricao: r.descricao, status: r.status, prioridade: r.prioridade,
        complexidade: r.complexidade || null, prazo: r.prazo || null, etiquetas: r.etiquetas,
        entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
        responsaveis: r.responsaveis, responsavel_id: r.responsaveis[0] ?? null,
        responsavel_nome: dono?.nome ?? null, responsavel_foto: dono?.foto_url ?? null,
      });
    }
    setSalvando(true);
    // Rascunho sem id com a criação em curso: espera o id e grava por cima, em
    // vez de criar uma segunda tarefa com o mesmo conteúdo.
    const jaCriada = !r.id && criando.current ? await criando.current : null;
    const alvo = r.id ?? jaCriada ?? undefined;
    const resposta = await api('', 'POST', {
      action: 'salvar_tarefa', ...r, id: alvo, projeto_id: dados.projeto.id,
      entrega_id: r.entrega_id ? Number(r.entrega_id) : null,
    }).finally(() => setSalvando(false));
    if (!resposta || resposta.error) {
      setDados(antes);
      if (resposta) toast('error', 'Não foi possível salvar', resposta.error);
      return false;
    }
    // A regra de uma etiqueta pode ter mudado a etapa e quem cuida na própria
    // gravação: a tela repinta com o que de fato ficou.
    if (alvo) {
      const donos: string[] = resposta.responsaveis ?? r.responsaveis;
      const dono = pessoas.find(p => p.id === donos[0]);
      pintar(alvo, {
        status: String(resposta.status ?? r.status), responsaveis: donos, responsavel_id: donos[0] ?? null,
        responsavel_nome: dono?.nome ?? null, responsavel_foto: dono?.foto_url ?? null,
      });
    }
    if (!alvo && resposta.id) {
      inserir(tarefaNovaDoQuadro(r, resposta));
      setForm(f => (f && !f.id ? { ...f, id: Number(resposta.id) } : f));
      toast('success', 'Tarefa criada');
    }
    // A explicação da etiqueta já virou comentário: mantê-la no rascunho a
    // reenviaria na gravação seguinte.
    if (r.comentario_etiqueta) setForm(f => (f ? { ...f, comentario_etiqueta: '' } : f));
    reconciliar();
    return true;
  }

  /** O estado em que a tarefa nova nasceu: fechar sem mexer nela a desfaz. */
  const nasceuAssim = useRef<string | null>(null);
  /** A criação em curso, enquanto o id não voltou. */
  const criando = useRef<Promise<number | null> | null>(null);

  /** "Criar tarefa" cria de verdade, como na tela de dentro: daqui em diante
   *  tudo o que se digita grava sozinho. A ficha abre no clique, e a criação
   *  corre por baixo. */
  function novaTarefa(status?: string) {
    if (!dados) return;
    const inicial: Rascunho = {
      projeto_id: dados.projeto.id, entrega_id: '', titulo: TITULO_PADRAO, descricao: '',
      status: status || entrada, prioridade: PRIORIDADE_PADRAO, complexidade: '',
      responsaveis: [], prazo: '', etiquetas: [],
    };
    nasceuAssim.current = JSON.stringify(inicial);
    setForm(inicial);
    criando.current = api('', 'POST', { action: 'salvar_tarefa', ...inicial, entrega_id: null })
      .then(r => {
        if (!r || r.error) {
          if (r) toast('error', 'Não foi possível criar', r.error);
          setForm(f => (f && !f.id ? null : f));
          return null;
        }
        const id = Number(r.id);
        inserir(tarefaNovaDoQuadro({ ...inicial, id }, r));
        setForm(f => (f && !f.id ? { ...f, id } : f));
        reconciliar();
        return id;
      });
  }

  // O botão "Criar tarefa" mora no cabeçalho da página; ele avisa por aqui.
  const pedidoAtendido = useRef(pedidoDeTarefa);
  useEffect(() => {
    if (!dados || pedidoDeTarefa === pedidoAtendido.current) return;
    pedidoAtendido.current = pedidoDeTarefa;
    novaTarefa();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoDeTarefa, !!dados]);

  /** Fechar a ficha. A tarefa nova que ninguém tocou não fica: abrir e desistir
   *  não deveria deixar "Sem título" no quadro do time. */
  async function fecharTarefa() {
    const atual = form;
    setForm(null);
    if (!atual || nasceuAssim.current === null) return;
    const intacta = JSON.stringify({ ...atual, id: undefined }) === nasceuAssim.current;
    nasceuAssim.current = null;
    if (!intacta) return;
    const id = atual.id ?? (criando.current ? await criando.current : null);
    if (!id) return;
    tirar(id);
    await api('', 'POST', { action: 'excluir_tarefa', id });
  }

  function abrir(t: TarefaDoQuadro) {
    nasceuAssim.current = null;
    setForm({
      id: t.id, projeto_id: t.projeto_id, projetos: [],
      entrega_id: t.entrega_id ? String(t.entrega_id) : '',
      entregas: (t.entregas ?? []).filter(id => id !== t.entrega_id).map(String),
      titulo: t.titulo, descricao: t.descricao ?? '', status: t.status,
      prioridade: t.prioridade ?? PRIORIDADE_PADRAO, complexidade: t.complexidade ?? '',
      responsaveis: t.responsaveis ?? [], prazo: t.prazo ?? '', etiquetas: t.etiquetas,
    });
  }

  /** Move o card de coluna. Pinta no gesto e volta atrás se o servidor recusar. */
  async function mover(t: TarefaDoQuadro, campo: 'status' | 'prioridade', valor: string) {
    pintar(t.id, { [campo]: valor });
    const r = await api('', 'POST', {
      action: 'salvar_tarefa', id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status, prioridade: t.prioridade,
      complexidade: t.complexidade ?? '', responsaveis: t.responsaveis ?? [], prazo: t.prazo,
      etiquetas: t.etiquetas, [campo]: valor,
    });
    if (!r || r.error) {
      pintar(t.id, { [campo]: t[campo] });
      if (r) toast('error', 'Não foi possível mover', r.error);
      return;
    }
    reconciliar();
  }

  async function excluir(t: TarefaDoQuadro) {
    setExcluindo(null);
    setForm(f => (f?.id === t.id ? null : f));
    const antes = dados;
    tirar(t.id);
    const r = await api('', 'POST', { action: 'excluir_tarefa', id: t.id });
    if (!r || r.error) {
      setDados(antes);
      if (r) toast('error', 'Não foi possível excluir', r.error);
      return;
    }
    toast('success', 'Tarefa excluída');
    reconciliar();
  }

  /** Cria uma cópia da tarefa, igual em tudo e com " (cópia)" no título, como
   *  na tela de dentro. A cópia é dele: entra no quadro dele, e ele pode
   *  excluí-la. Etiqueta que saiu da configuração não vai junto - o servidor
   *  recusaria a cópia inteira por ela. */
  async function duplicar(t: TarefaDoQuadro) {
    if (!dados) return;
    const ativas = new Set(dados.etiquetas.map(e => e.nome));
    const copia: Rascunho = {
      projeto_id: dados.projeto.id,
      entrega_id: t.entrega_id ? String(t.entrega_id) : '',
      entregas: (t.entregas ?? []).filter(id => id !== t.entrega_id).map(String),
      titulo: `${t.titulo} (cópia)`, descricao: t.descricao ?? '', status: t.status,
      prioridade: t.prioridade || PRIORIDADE_PADRAO, complexidade: t.complexidade ?? '',
      responsaveis: t.responsaveis ?? [], prazo: t.prazo ?? '', etiquetas: t.etiquetas.filter(e => ativas.has(e)),
    };
    const r = await api('', 'POST', {
      action: 'salvar_tarefa', ...copia, entrega_id: copia.entrega_id ? Number(copia.entrega_id) : null,
    });
    if (!r || r.error) {
      if (r) toast('error', 'Não foi possível duplicar', r.error);
      return;
    }
    // A cópia entra na coluna com o id que acabou de voltar, sem reler o quadro.
    inserir(tarefaNovaDoQuadro(copia, r));
    toast('success', 'Tarefa duplicada');
    reconciliar();
  }

  // ── Filtros e grupos ────────────────────────────────────────────────────
  const opcoes = useMemo(() => {
    const usadas = new Set((dados?.tarefas ?? []).flatMap(t => t.etiquetas));
    return {
      etapa: etapas.map(e => ({ value: e.nome, label: e.nome })),
      quem: pessoas.map(p => ({ value: p.id, label: p.nome })),
      prioridade: PRIORIDADES.map(p => ({ value: p as string, label: p as string })),
      etiqueta: [...usadas].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(e => ({ value: e, label: e })),
      // Na ordem da ficha do projeto, e a "sem entrega" por último.
      entrega: [
        ...(dados?.projeto.entregas ?? []).map(e => ({ value: String(e.id), label: e.titulo })),
        { value: SEM_ENTREGA, label: 'Sem entrega' },
      ],
    };
  }, [dados?.tarefas, dados?.projeto.entregas, etapas, pessoas]);

  const temFiltro = fEtapa.length > 0 || fQuem.length > 0 || fOrigem.length > 0 || fPrioridade.length > 0
    || fEtiqueta.length > 0 || fEntrega.length > 0 || !!fPrazo.de || !!fPrazo.ate;
  const contagemDeFiltros = [fEtapa.length, fQuem.length, fOrigem.length, fPrioridade.length, fEtiqueta.length,
    fEntrega.length, fPrazo.de || fPrazo.ate ? 1 : 0].filter(n => n > 0).length;
  const filtrando = temFiltro || !!busca.trim() || soMeus || soRetornadas || soChamados;
  const limparFiltros = () => {
    setFEtapa([]); setFQuem([]); setFOrigem([]); setFPrioridade([]); setFEtiqueta([]); setFEntrega([]);
    setFPrazo({ de: '', ate: '' }); setBusca(''); setSoMeus(false);
    setSoRetornadas(false); setSoChamados(false);
  };

  const filtradas = useMemo(() => (dados?.tarefas ?? []).filter(t => {
    // "#12" é o número: o da tarefa ou o do chamado, que é o que o cliente vê.
    const numero = numeroNaBusca(busca);
    if (numero != null) { if (t.id !== numero && t.chamado !== numero) return false; }
    else if (busca.trim() && !contemTermo(t.titulo, busca) && !contemTermo(`#${t.id}`, busca)
      && !(t.chamado != null && contemTermo(`#${t.chamado}`, busca))) return false;
    if (soMeus && !t.meu) return false;
    if (soRetornadas && !retornoAceso(t, regraRetorno)) return false;
    if (soChamados && !veioDeChamado(t)) return false;
    if (fEtapa.length && !fEtapa.includes(t.status)) return false;
    if (fQuem.length && !(t.responsaveis ?? []).some(id => fQuem.includes(id))) return false;
    if (fOrigem.length && !fOrigem.includes(origemDe(t))) return false;
    if (fPrioridade.length && !fPrioridade.includes(t.prioridade || PRIORIDADE_PADRAO)) return false;
    if (fEtiqueta.length && !t.etiquetas.some(e => fEtiqueta.includes(e))) return false;
    if (fEntrega.length) {
      // A tarefa serve a mais de uma entrega e entra se uma delas foi escolhida.
      const dela = entregasDa(t);
      if (!dela.some(id => fEntrega.includes(String(id))) && !(dela.length === 0 && fEntrega.includes(SEM_ENTREGA))) return false;
    }
    if ((fPrazo.de || fPrazo.ate) && !dentroDoPeriodo(t.prazo, fPrazo.de, fPrazo.ate)) return false;
    return true;
  }), [dados?.tarefas, busca, soMeus, soRetornadas, soChamados, regraRetorno, fEtapa, fQuem, fOrigem, fPrioridade, fEtiqueta, fEntrega, fPrazo]);

  const ordenadas = useMemo(() => {
    const lista = [...filtradas];
    if (recentes) return lista.sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
    const semPrazo = '9999-12-31';
    if (ordem === 'prazo') return lista.sort((a, b) => (a.prazo ?? semPrazo).localeCompare(b.prazo ?? semPrazo));
    if (ordem === 'titulo') return lista.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    // Prioridade, e o prazo desempata, como na tela de dentro.
    return lista.sort((a, b) => posicaoDaPrioridade(a.prioridade || PRIORIDADE_PADRAO)
      - posicaoDaPrioridade(b.prioridade || PRIORIDADE_PADRAO)
      || (a.prazo ?? semPrazo).localeCompare(b.prazo ?? semPrazo));
  }, [filtradas, recentes, ordem]);

  const grupos = useMemo((): Grupo[] => {
    if (agrupamento === 'responsavel') {
      const lista: Grupo[] = pessoas.map(p => ({
        chave: p.id, rotulo: p.nome, cor: COR_NEUTRA, recolhida: false, desconsiderada: false, etapa: false,
        tarefas: ordenadas.filter(t => (t.responsaveis ?? []).includes(p.id)),
      })).filter(g => g.tarefas.length > 0);
      const sem = ordenadas.filter(t => (t.responsaveis ?? []).length === 0);
      if (sem.length) {
        lista.push({ chave: SEM_RESPONSAVEL, rotulo: 'Sem responsável', cor: COR_NEUTRA, recolhida: false,
          desconsiderada: false, etapa: false, tarefas: sem });
      }
      return lista;
    }
    if (agrupamento === 'entrega') {
      // Uma coluna por entrega, na ordem da ficha do projeto. A tarefa que serve
      // a mais de uma aparece em cada uma - é a mesma tarefa vista de dois
      // marcos, como na ficha. Entrega sem tarefa no recorte não vira coluna.
      const lista: Grupo[] = (dados?.projeto.entregas ?? []).map(e => ({
        chave: String(e.id), rotulo: e.titulo, cor: COR_NEUTRA, recolhida: false, desconsiderada: false, etapa: false,
        tarefas: ordenadas.filter(t => entregasDa(t).includes(e.id)),
      })).filter(g => g.tarefas.length > 0);
      const sem = ordenadas.filter(t => entregasDa(t).length === 0);
      if (sem.length) {
        lista.push({ chave: SEM_ENTREGA, rotulo: 'Sem entrega', cor: COR_NEUTRA, recolhida: false,
          desconsiderada: false, etapa: false, tarefas: sem });
      }
      return lista;
    }
    if (agrupamento === 'prioridade') {
      return PRIORIDADES.map(p => ({
        chave: p as string, rotulo: p as string, cor: COR_NEUTRA, recolhida: false, desconsiderada: false, etapa: false,
        tarefas: ordenadas.filter(t => (t.prioridade || PRIORIDADE_PADRAO) === p),
      }));
    }
    return etapas.map(e => ({
      chave: e.nome, rotulo: e.nome, cor: e.cor, recolhida: Number(e.always_collapsed) === 1,
      desconsiderada: Number(e.is_excluded) === 1, etapa: true,
      tarefas: ordenadas.filter(t => t.status === e.nome),
    }));
  }, [agrupamento, ordenadas, etapas, pessoas, dados?.projeto.entregas]);

  // ── Seleção de várias tarefas ─────────────────────────────────────────────
  //
  // O gesto da tela de Tarefas de dentro: caixa do card, Ctrl ou Shift com
  // clique, clique simples quando já há alguma marcada, e Esc para limpar.

  /** As tarefas na ordem da tela, coluna por coluna: é nela que o Shift acha
   *  o intervalo. */
  const visiveis = useMemo(() => grupos.flatMap(g => g.tarefas), [grupos]);
  const sel = useSelecao(visiveis, { ocupado: !!form || !!excluindo || excluindoLote });
  const { selecao, selecionadas, marcar, limpar: limparSelecao } = sel;
  const selecaoDoQuadro: SelecaoDoQuadro = {
    selecao, onMarcar: marcar, onAlternarGrupo: sel.alternarGrupo,
    onClicar: (t, e) => sel.clicar(t, e, abrir),
  };
  /** Das marcadas, as que ele pode excluir (as que criou) e as que pode
   *  editar (as que criou, só deste projeto). */
  const minhasMarcadas = selecionadas.filter(t => t.minha);
  const editaveisMarcadas = selecionadas.filter(editavel);
  const nTarefas = (n: number) => (n === 1 ? '1 tarefa' : `${n} tarefas`);

  /** Muda o mesmo campo em todas as marcadas. Pinta antes, grava todas ao
   *  mesmo tempo e desfaz só as que o servidor recusou. A tarefa que também é
   *  do time fica como está: nela ele só comenta. */
  async function alterarSelecionadas(
    pintura: Partial<TarefaDoQuadro>, corpo: Record<string, unknown>, feito: (n: number) => string,
  ) {
    const chaves = Object.keys(pintura) as (keyof TarefaDoQuadro)[];
    const editaveis = selecionadas.filter(editavel);
    const deFora = selecionadas.length - editaveis.length;
    const alvo = editaveis.filter(t =>
      chaves.some(k => JSON.stringify(t[k] ?? null) !== JSON.stringify(pintura[k] ?? null)));
    if (alvo.length === 0) {
      if (deFora) toast('info', 'Nada mudou', 'As tarefas marcadas são do time: nelas você comenta, e só edita as que criou.');
      return;
    }
    const antes = new Map(alvo.map(t => [t.id, t]));
    mudancas.current++;
    setDados(d => (d ? { ...d, tarefas: d.tarefas.map(x => (antes.has(x.id) ? { ...x, ...pintura } : x)) } : d));
    const respostas = await Promise.all(alvo.map(t => api('', 'POST', {
      action: 'salvar_tarefa', id: t.id, projeto_id: t.projeto_id, entrega_id: t.entrega_id,
      titulo: t.titulo, descricao: t.descricao, status: t.status, prioridade: t.prioridade,
      complexidade: t.complexidade ?? '', responsaveis: t.responsaveis ?? [], prazo: t.prazo,
      etiquetas: t.etiquetas, ...corpo,
    }).catch(() => null)));
    const falhas = alvo.filter((_, i) => !respostas[i] || respostas[i].error);
    if (falhas.length > 0) {
      // Volta só o campo mudado, e só nas recusadas.
      const voltar = new Map(falhas.map(t => [t.id, t]));
      setDados(d => (d ? {
        ...d,
        tarefas: d.tarefas.map(x => {
          const original = voltar.get(x.id);
          if (!original) return x;
          const desfeito = { ...x };
          for (const k of chaves) (desfeito as Record<string, unknown>)[k] = original[k];
          return desfeito;
        }),
      } : d));
      toast('error',
        falhas.length === alvo.length ? 'Nada mudou' : `${falhas.length} de ${alvo.length} não mudaram`,
        respostas.find(r => r?.error)?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = alvo.length - falhas.length;
    if (certas > 0) {
      toast('success', feito(certas),
        deFora ? `${nTarefas(deFora)} do time ficaram como estavam: nelas você só comenta.` : undefined);
    }
    reconciliar();
  }

  /** Exclui as marcadas que ele criou; as do time ficam. */
  async function excluirSelecionadas() {
    const alvo = minhasMarcadas;
    setExcluindoLote(false);
    if (alvo.length === 0) return;
    const ids = new Set(alvo.map(t => t.id));
    setForm(f => (f?.id != null && ids.has(f.id) ? null : f));
    const antes = dados;
    mudancas.current++;
    setDados(d => (d ? { ...d, tarefas: d.tarefas.filter(x => !ids.has(x.id)) } : d));
    limparSelecao();
    const respostas = await Promise.all(alvo.map(t =>
      api('', 'POST', { action: 'excluir_tarefa', id: t.id }).catch(() => null)));
    const falhas = new Set(alvo.filter((_, i) => !respostas[i] || respostas[i].error).map(t => t.id));
    if (falhas.size > 0) {
      const voltam = (antes?.tarefas ?? []).filter(t => falhas.has(t.id));
      setDados(d => (d ? { ...d, tarefas: [...d.tarefas.filter(x => !falhas.has(x.id)), ...voltam] } : d));
      toast('error',
        falhas.size === alvo.length ? 'Nada foi excluído' : `${falhas.size} de ${alvo.length} não foram excluídas`,
        respostas.find(r => r?.error)?.error ?? 'O servidor não respondeu. Tente de novo.');
    }
    const certas = alvo.length - falhas.size;
    if (certas > 0) toast('success', certas === 1 ? 'Tarefa excluída' : `${certas} tarefas excluídas`);
    reconciliar();
  }

  const aberta = form?.id != null ? dados?.tarefas.find(t => t.id === form.id) : undefined;
  /** O projeto como a ficha o lê: só as entregas dele, e nada do que é do time. */
  const projetoDaFicha = useMemo(() => (dados ? [{
    id: dados.projeto.id, nome: dados.projeto.nome, cliente_nome: null,
    entregas: dados.projeto.entregas, equipe: [], reunioes: [], drives: [],
  } as unknown as Projeto] : []), [dados]);

  if (erro && !dados) return <p className="ff-vazio ff-erro"><IconAlert size={13} /> {erro}</p>;

  return (
    <RegraDoRetornoNoQuadro.Provider value={regraRetorno}>
      {/* A busca à vista e os atalhos na mesma linha; os filtros finos ficam
          atrás de "Todos os filtros", como na tela de Tarefas. */}
      <div className="painel-principal-barra">
        <label className="painel-busca painel-busca-larga">
          <IconSearch size={14} />
          <input value={busca} aria-label="Buscar tarefas" placeholder="Buscar tarefas"
            onChange={e => setBusca(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
          {busca && (
            <button type="button" className="painel-busca-limpar surge" aria-label="Limpar a busca" onClick={() => setBusca('')}>
              <IconX size={12} />
            </button>
          )}
        </label>
        <div className="painel-principal-ferramentas">
          <button type="button" className={`botao-fantasma${soMeus ? ' ativo' : ''}`} aria-pressed={soMeus}
            onClick={() => setSoMeus(v => !v)} title="Os chamados que você abriu, as tarefas que você criou e as que estão com você">
            <IconUser size={15} />
            Minhas tarefas
          </button>
          <button type="button" className={`botao-fantasma${recentes ? ' ativo' : ''}`} aria-pressed={recentes}
            onClick={() => setRecentes(v => !v)}>
            <IconRecentes size={15} />
            Recentes
          </button>
          <button type="button" className={`botao-fantasma${soRetornadas ? ' ativo' : ''}`} aria-pressed={soRetornadas}
            onClick={() => setSoRetornadas(v => !v)}
            title="As tarefas que voltaram da revisão ou de concluída e ainda não foram entregues de novo">
            <IconUndo size={15} />
            Retornadas
          </button>
          <button type="button" className={`botao-fantasma${soChamados ? ' ativo' : ''}`} aria-pressed={soChamados}
            onClick={() => setSoChamados(v => !v)} title="As tarefas que nasceram de um chamado">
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
        </div>
      </div>

      <FiltrosDoPainel aberto={filtrosAbertos} onFechar={() => setFiltrosAbertos(false)}
        temFiltro={temFiltro} onLimpar={limparFiltros} total={filtradas.length} singular="tarefa" plural="tarefas">
        <FilterDropdown label="Etapa" values={fEtapa} options={opcoes.etapa} onChange={setFEtapa} />
        <FilterDropdown label="Responsável" values={fQuem} options={opcoes.quem} onChange={setFQuem} />
        <FilterDropdown label="Origem" values={fOrigem} options={ORIGENS} onChange={setFOrigem} />
        <FilterDropdown label="Prioridade" values={fPrioridade} options={opcoes.prioridade} onChange={setFPrioridade} />
        <FilterDropdown label="Etiqueta" values={fEtiqueta} options={opcoes.etiqueta} onChange={setFEtiqueta} />
        <FilterDropdown label="Entrega" values={fEntrega} options={opcoes.entrega} onChange={setFEntrega} />
        <FiltroPeriodo label="Prazo" de={fPrazo.de} ate={fPrazo.ate} onChange={(de, ate) => setFPrazo({ de, ate })} />
      </FiltrosDoPainel>

      <div className="painel-principal-corpo visao-quadro troca">
        {!dados ? (
          <SkeletonCards cards={8} />
        ) : filtradas.length === 0 && filtrando ? (
          <div className="admin-empty">
            <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={34} /></p>
            <p>{filtrando ? 'Nenhuma tarefa para esse filtro' : 'Nenhuma tarefa ainda'}</p>
            {filtrando && (
              <button type="button" className="admin-toolbar-limpar" style={{ marginTop: 10 }} onClick={limparFiltros}>
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            <p className="quadro-titulo">
              Todo o quadro
              <span>(<ContaAnimada valor={filtradas.length} /> {filtradas.length === 1 ? 'tarefa' : 'tarefas'})</span>
            </p>
            <Quadro grupos={grupos} pessoas={pessoas} et={et} corDaEtiqueta={etq.cor}
              campo={CAMPO_ARRASTAVEL[agrupamento] ?? null} abertaId={form?.id ?? null}
              onAbrir={abrir} onMover={(t, campo, valor) => void mover(t, campo, valor)}
              onCriarNaEtapa={agrupamento === 'etapa' ? novaTarefa : undefined}
              selecao={selecaoDoQuadro}
              onMoverSelecao={(campo, valor) => void alterarSelecionadas(
                { [campo]: valor }, { [campo]: valor }, n => `${nTarefas(n)} em "${valor}"`)}
              onDuplicar={t => void duplicar(t)}
              onExcluir={setExcluindo} />
          </>
        )}
      </div>

      {/* A barra da seleção, a mesma da tela de Tarefas de dentro. */}
      {selecionadas.length > 0 && (
        <BarraDeSelecao total={selecionadas.length} singular="tarefa selecionada"
          plural="tarefas selecionadas" onLimpar={limparSelecao}>
          {selecionadas.length < visiveis.length && (
            <AcaoDaBarra rotulo={`Selecionar todas (${visiveis.length})`} icone={<IconCheck size={13} />}
              onClick={sel.marcarTodas} />
          )}
          {/* Editar em lote vale para as tarefas dele: com só as do time
              marcadas, a barra fica com marcar e limpar. */}
          {editaveisMarcadas.length > 0 && <>
          <AcaoDaBarra rotulo="Etapa" icone={<IconArrowRight size={13} />}
            opcoes={etapas.map(e => ({
              valor: e.nome, label: e.nome,
              icone: <span className="kanban-dot" style={{ background: et.cor(e.nome) }} />,
            }))}
            onEscolher={v => void alterarSelecionadas({ status: v }, { status: v }, n => `${nTarefas(n)} em "${v}"`)} />
          <AcaoDaBarra rotulo="Prioridade" icone={<IconPrioridadeAlta size={13} />}
            opcoes={PRIORIDADES.map(p => ({
              valor: p, label: p,
              icone: <span style={{ display: 'inline-flex', color: COR_PRIORIDADE[p] }}>
                {ICONE_PRIORIDADE[p]?.({ size: 13 })}
              </span>,
            }))}
            onEscolher={v => void alterarSelecionadas(
              { prioridade: v }, { prioridade: v }, n => `${nTarefas(n)} com prioridade ${v}`)} />
          <AcaoDaBarra rotulo="Responsável" icone={<IconUser size={13} />}
            opcoes={[
              { valor: '', label: 'Sem responsável', icone: <AvatarVazio size={18} /> },
              ...pessoas.map(p => ({
                valor: p.id, label: p.nome, icone: <Avatar nome={p.nome} foto={p.foto_url} size={18} />,
              })),
            ]}
            onEscolher={v => {
              // Troca o dono, e não acrescenta: o mesmo que escolher uma
              // pessoa só no campo da tarefa.
              const dono = pessoas.find(p => p.id === v);
              const lista = dono ? [dono.id] : [];
              void alterarSelecionadas({
                responsaveis: lista, responsavel_id: dono?.id ?? null,
                responsavel_nome: dono?.nome ?? null, responsavel_foto: dono?.foto_url ?? null,
              }, { responsaveis: lista }, n => (dono
                ? `${nTarefas(n)} com ${dono.nome}` : `${nTarefas(n)} sem responsável`));
            }} />
          <DatePicker allowPast value={prazoEmComum(selecionadas)}
            acao={{ rotulo: 'Prazo', icone: <IconCalendario size={13} />, semData: 'Sem prazo' }}
            onChange={v => void alterarSelecionadas(
              { prazo: v || null }, { prazo: v || null },
              n => (v ? `${nTarefas(n)} com prazo em ${dia(v)}` : `${nTarefas(n)} sem prazo`))} />
          </>}
          {/* Excluir, só as que ele criou: com alguma delas marcada, o botão
              aparece, e as do time ficam fora da exclusão. */}
          {minhasMarcadas.length > 0 && (
            <AcaoDaBarra rotulo="Excluir" icone={<IconTrash size={13} />} perigo
              onClick={() => setExcluindoLote(true)} />
          )}
        </BarraDeSelecao>
      )}

      {excluindoLote && minhasMarcadas.length > 0 && (
        <Dialogo
          titulo={minhasMarcadas.length === 1 ? 'Excluir tarefa' : `Excluir ${minhasMarcadas.length} tarefas`}
          descricao={<>
            {minhasMarcadas.length === 1
              ? <>Tem certeza que deseja excluir "<strong>{minhasMarcadas[0].titulo}</strong>"?</>
              : <>As <strong>{minhasMarcadas.length} tarefas</strong> que você criou saem do quadro junto com a
                conversa, os anexos e o histórico de cada uma.</>}
            {selecionadas.length > minhasMarcadas.length
              ? <> {selecionadas.length - minhasMarcadas.length === 1
                ? 'A outra marcada é do time e fica.'
                : `As outras ${selecionadas.length - minhasMarcadas.length} marcadas são do time e ficam.`}</>
              : null} Esta ação não pode ser desfeita.
          </>}
          rotuloOk={minhasMarcadas.length === 1 ? 'Excluir' : `Excluir ${minhasMarcadas.length}`}
          onFechar={() => setExcluindoLote(false)}
          onConfirmar={() => void excluirSelecionadas()} />
      )}

      {form && dados && (
        <FormularioTarefa
          externo
          rascunho={form}
          projetos={projetoDaFicha}
          etapas={etapas}
          etiquetas={dados.etiquetas}
          etiquetaPorPapel={false}
          usuarioId={dados.voce.id}
          etq={etq}
          pessoas={pessoas}
          salvando={salvando}
          somenteLeitura={!!aberta && !editavel(aberta)}
          podeComentar
          api={api}
          onMudar={setForm}
          onFechar={() => void fecharTarefa()}
          onConversaMudou={reconciliar}
          onSalvar={() => salvar(form)}
          onExcluir={aberta?.minha ? () => setExcluindo(aberta) : undefined}
          onDuplicar={aberta ? () => void duplicar(aberta) : undefined}
        />
      )}
      {excluindo && (
        <ConfirmarExclusao titulo={excluindo.titulo}
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => void excluir(excluindo)} />
      )}
    </RegraDoRetornoNoQuadro.Provider>
  );
}

// ── Quadro ──────────────────────────────────────────────────────────────────

function Quadro({ grupos, pessoas, et, corDaEtiqueta, campo, abertaId, onAbrir, onMover, onCriarNaEtapa,
  selecao, onMoverSelecao, onDuplicar, onExcluir }: {
  grupos: Grupo[];
  pessoas: Pessoa[];
  et: ReturnType<typeof indexar>;
  corDaEtiqueta: (e: string) => string;
  /** O que o arraste troca no agrupamento de agora; nulo, o card não se arrasta. */
  campo: 'status' | 'prioridade' | null;
  abertaId: number | null;
  onAbrir: (t: TarefaDoQuadro) => void;
  onMover: (t: TarefaDoQuadro, campo: 'status' | 'prioridade', valor: string) => void;
  onCriarNaEtapa?: (status: string) => void;
  selecao: SelecaoDoQuadro;
  /** Arrastar um card marcado leva todos os marcados para a coluna. */
  onMoverSelecao: (campo: 'status' | 'prioridade', valor: string) => void;
  onDuplicar: (t: TarefaDoQuadro) => void;
  onExcluir: (t: TarefaDoQuadro) => void;
}) {
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const loteArrastado = arrastando != null && selecao.selecao.has(arrastando) && selecao.selecao.size > 1;
  return (
    <div className={`kanban-board${selecao.selecao.size ? ' selecionando' : ''}`}>
      {grupos.map(grupo => (
        <Coluna key={grupo.chave} grupo={grupo} pessoas={pessoas} et={et} corDaEtiqueta={corDaEtiqueta}
          arrastavel={campo !== null} arrastando={arrastando} isOver={sobre === grupo.chave} abertaId={abertaId}
          onAbrir={onAbrir} selecao={selecao} loteArrastado={loteArrastado}
          onDuplicar={onDuplicar} onExcluir={onExcluir}
          onDragOver={() => setSobre(grupo.chave)}
          onDragLeave={() => setSobre(x => (x === grupo.chave ? null : x))}
          onDrop={() => {
            setSobre(null);
            const t = grupos.flatMap(g => g.tarefas).find(x => x.id === arrastando);
            setArrastando(null);
            if (!t || !campo) return;
            if (loteArrastado) { onMoverSelecao(campo, grupo.chave); return; }
            if (t[campo] !== grupo.chave) onMover(t, campo, grupo.chave);
          }}
          onArrastar={setArrastando}
          onSoltar={() => { setArrastando(null); setSobre(null); }}
          onCriarNaEtapa={grupo.etapa ? onCriarNaEtapa : undefined} />
      ))}
    </div>
  );
}

/** Uma coluna, no comportamento da tela de Tarefas: recebe o arraste abrindo
 *  vaga, e vazia (ou etapa pontual) recolhe numa faixa que abre com o mouse
 *  parado em cima. */
function Coluna({ grupo, pessoas, et, corDaEtiqueta, arrastavel, arrastando, isOver, abertaId, onAbrir,
  onDragOver, onDragLeave, onDrop, onArrastar, onSoltar, onCriarNaEtapa, selecao, loteArrastado, onDuplicar,
  onExcluir }: {
  grupo: Grupo;
  pessoas: Pessoa[];
  et: ReturnType<typeof indexar>;
  corDaEtiqueta: (e: string) => string;
  arrastavel: boolean;
  arrastando: number | null;
  isOver: boolean;
  abertaId: number | null;
  onAbrir: (t: TarefaDoQuadro) => void;
  onDragOver: () => void;
  onDragLeave: () => void;
  onDrop: () => void;
  onArrastar: (id: number) => void;
  onSoltar: () => void;
  onCriarNaEtapa?: (status: string) => void;
  selecao: SelecaoDoQuadro;
  /** O card arrastado está marcado junto com outros: todos eles vão. */
  loteArrastado: boolean;
  onDuplicar: (t: TarefaDoQuadro) => void;
  onExcluir: (t: TarefaDoQuadro) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const corpo = useRef<HTMLDivElement>(null);
  const vagaCol = useVagaDaColuna(corpo, grupo.chave, arrastavel && arrastando !== null && isOver);
  useMovimentoDosCartoes(corpo, arrastando !== null);
  const [noFim, setNoFim] = useState(true);
  const conferirFim = useCallback(() => {
    const el = corpo.current;
    if (el) setNoFim(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  }, []);
  useEffect(conferirFim, [conferirFim, grupo.tarefas.length, aberta]);
  const abrirTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fecharTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limparAbrir = () => { if (abrirTimer.current) { clearTimeout(abrirTimer.current); abrirTimer.current = null; } };
  const limparFechar = () => { if (fecharTimer.current) { clearTimeout(fecharTimer.current); fecharTimer.current = null; } };
  useEffect(() => () => { limparAbrir(); limparFechar(); }, []);

  const tarefas = grupo.tarefas;
  const recolhivel = tarefas.length === 0 || grupo.recolhida;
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
    isOver ? 'drag-over' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} style={{ ['--col-color' as string]: grupo.cor }}
      onDragOver={e => {
        if (!arrastavel || arrastando === null) return;
        e.preventDefault();
        onDragOver();
        vagaCol.sobre(e.clientY);
        if (recolhivel) segurarAberta();
      }}
      onDragLeave={() => { onDragLeave(); if (recolhivel) agendarFechar(); }}
      onDrop={e => { e.preventDefault(); if (recolhivel) agendarFechar(); onDrop(); }}
      {...(recolhivel ? { onMouseEnter: entrou, onMouseLeave: saiu } : {})}>
      {recolhivel && (
        <div className="kanban-rail" aria-hidden="true">
          <span className="kanban-dot" style={{ background: grupo.cor }} />
          {tarefas.length > 0 && <span className="kanban-rail-count">{tarefas.length}</span>}
        </div>
      )}
      <div className="kanban-column-header">
        <div className="kanban-column-title">
          <span className="kanban-dot" style={{ background: grupo.cor }} />
          {grupo.rotulo}
        </div>
        <span className="kanban-conta-bolha"><ContaAnimada valor={tarefas.length} /></span>
        {/* Marca a coluna inteira, como na tela de dentro. */}
        {tarefas.length > 0 && (
          <CaixaDoGrupo total={tarefas.length} nome={grupo.rotulo}
            marcadas={tarefas.filter(t => selecao.selecao.has(t.id)).length}
            onAlternar={() => selecao.onAlternarGrupo(tarefas)} />
        )}
        {/* Criar já na coluna: a tarefa nasce na etapa de onde foi pedida. */}
        {onCriarNaEtapa && (
          <button type="button" className="kanban-column-fixar" title={`Nova tarefa em "${grupo.rotulo}"`}
            aria-label={`Nova tarefa em ${grupo.rotulo}`}
            onClick={e => { e.stopPropagation(); onCriarNaEtapa(grupo.chave); }}>
            <IconPlus size={12} />
          </button>
        )}
      </div>
      <div ref={corpo} onScroll={conferirFim}
        className={`kanban-column-body${noFim ? ' no-fim' : ''}${vagaCol.corpoComVaga?.classe ?? ''}`}
        style={vagaCol.corpoComVaga?.estilo}>
        {vagaCol.vaga}
        {tarefas.map((t, i) => {
          const marcada = selecao.selecao.has(t.id);
          return (
            <CartaoDaTarefa key={t.id}
              t={t}
              contexto={t.chamado != null ? `Chamado #${t.chamado}` : null}
              pessoas={pessoas}
              corDaEtiqueta={corDaEtiqueta}
              concluida={et.fecha(t.status)}
              prazoSemCobranca={grupo.desconsiderada}
              marcada={marcada}
              aberta={abertaId === t.id}
              podeArrastar={arrastavel && editavel(t)}
              onDragStart={e => { comecarArraste(e, grupo.chave, onSoltar); onArrastar(t.id); }}
              onDragEnd={terminarArraste}
              onMouseDown={semTextoNoShift}
              onClick={e => selecao.onClicar(t, e)}
              style={{
                // O pego se apaga pela classe do arraste; aqui só os outros
                // marcados que vão junto com ele.
                opacity: loteArrastado && marcada && arrastando !== t.id ? 0.45 : 1,
                ...vagaCol.estiloDoCard(i),
              }}
              acoes={<>
                <CaixaDeMarcar marcada={marcada} rotulo={t.titulo}
                  onMarcar={intervalo => selecao.onMarcar(t, intervalo)} />
                <button type="button" className="kanban-card-acao" title="Duplicar tarefa"
                  aria-label={`Duplicar "${t.titulo}"`}
                  onClick={e => { e.stopPropagation(); onDuplicar(t); }}>
                  <IconDuplicar size={12} />
                </button>
                {t.minha && (
                  <button type="button" className="kanban-card-acao perigo" title="Excluir tarefa"
                    aria-label={`Excluir "${t.titulo}"`}
                    onClick={e => { e.stopPropagation(); onExcluir(t); }}>
                    <IconTrash size={12} />
                  </button>
                )}
              </>} />
          );
        })}
        {tarefas.length === 0 && (
          <div className="kanban-empty-slot">{arrastavel ? 'Arraste tarefas aqui' : 'Nada aqui'}</div>
        )}
      </div>
    </div>
  );
}
