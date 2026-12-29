// ─────────────────────────────────────────────────────────────────────────────
//  A visão executiva do projeto, no painel do cliente.
//
//  Pedida pelo cliente como leitura de diretoria: as entregas do projeto em
//  uma tela, separadas em abas quando o projeto escolhe (por empresa, área,
//  frente ou módulo, na ficha do projeto), com quanto já foi
//  feito, o status e quando chega, com os números por status em cima.
//
//  O servidor decide tudo (`api/_visao-executiva.ts`): estado e percentual
//  saem da mesma regra do painel de dentro. Esta tela só agrupa e desenha.
// ─────────────────────────────────────────────────────────────────────────────
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  IconBuilding, IconCalendario, IconChart, IconClip, IconClipboard, IconDoc, IconDownload, IconEye, IconImage,
  IconOvelha, IconRelogio as IconClock, IconSearch, IconSpinner, IconUser, IconX,
} from '../components/icons';
import { PreviaArquivo } from '../components/PreviaArquivo';
import { semAcento } from '../lib/texto';
import FilterDropdown from '../components/FilterDropdown';
import { exportarRelatorioDaVisao } from '../lib/relatorioDaVisao';
import { ContaAnimada } from '../components/ContaAnimada';
import { DicaTopo, useDicaRica } from '../components/DicaRica';
import { ThOrdem, type OrdemDaTabela } from '../components/ThOrdem';
import { COR_ENTREGA, ICONE_ENTREGA } from '../lib/etapasEntrega';
import { dia, tamanho as fmtTamanho } from '../lib/datas';
import { buscarComSessao } from './HubDoCliente';
import { TextoRico } from '../components/TextoRico';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';

interface Entrega {
  id: number;
  titulo: string;
  /** O resumo, para a linha da tabela. */
  descricao: string;
  /** O texto inteiro, com as marcas do campo rico, para a gaveta. */
  descricao_completa: string;
  /** A aba da entrega; vazio quando o projeto não separa ou ela não tem. */
  grupo: string;
  /** O marcador e o submarcador que não viraram aba, juntos. */
  detalhe: string;
  status: string;
  prazo: string | null;
  progresso: number;
  /** O número da fila que o cliente deu, dentro da área. Nulo: sem número. */
  prioridade: number | null;
  /** Quem responde pela entrega do lado do cliente. */
  pontos_focais: string[];
  tarefas: { total: number; feitas: number };
  /** Com quem a entrega está e por quê. Nulo na validada; ausente na resposta
   *  guardada de antes do campo. */
  pendencia?: Pendencia | null;
}

type Lado = 'cliente' | 'time' | 'terceiros';
interface AnexoDoMotivo { id: number; nome: string; tipo: string; tamanho: number }
interface Pendencia {
  com: Lado[];
  motivos: {
    de: Lado; tipo: 'validacao' | 'bloqueio'; texto: string; desde: string | null;
    /** Ausente na resposta guardada de antes dos anexos. */
    anexos?: AnexoDoMotivo[];
  }[];
}

/** Cada lado, pelo nome: o do cliente, que vem com a visão, e o da Sheep.
 *  Sem o "com" na frente: o título da coluna já pergunta com quem está. */
type RotulosDosLados = Record<Lado, { rotulo: string; dica: string; Icone: typeof IconUser }>;
const rotulosDosLados = (cliente: string): RotulosDosLados => ({
  cliente: { rotulo: cliente, dica: `Aguardando ${cliente}`, Icone: IconUser },
  terceiros: { rotulo: 'Terceiros', dica: 'Aguardando parceiro ou fornecedor', Icone: IconBuilding },
  time: { rotulo: 'Sheep', dica: 'Com a Sheep', Icone: IconOvelha },
});
/** Os rótulos com o nome do cliente desta visão, para as peças de baixo. */
const LadosDaVisao = createContext<RotulosDosLados>(rotulosDosLados('Cliente'));
const useLados = () => useContext(LadosDaVisao);
/** O lado na ordem de quem cobra primeiro, para ordenar a coluna. */
const ORDEM_DO_LADO: Lado[] = ['cliente', 'terceiros', 'time'];

/** O que dizer de cada motivo. A validação é sempre a mesma frase; o bloqueio
 *  é o texto que o time escreveu, e o que nasceu antes da regra diz isso. */
const textoDoMotivo = (m: Pendencia['motivos'][number]) => (m.tipo === 'validacao'
  ? 'Testar e validar a entrega. Ela chega a 100% com o aceite de vocês.'
  : m.texto || 'Bloqueada, sem o motivo registrado.');

/** O status de cada linha, com o nome dos cartões de cima no singular. A
 *  triagem conta como planejamento, como no cartão. Marco e cor vêm da lista
 *  de entregas do portal (`etapasEntrega`). */
const STATUS_DA_LINHA: Record<string, { rotulo: string; marco: string }> = {
  'Triagem': { rotulo: 'Planejamento', marco: 'Planejada' },
  'Planejada': { rotulo: 'Planejamento', marco: 'Planejada' },
  'Em andamento': { rotulo: 'Fazendo', marco: 'Em andamento' },
  'Entregue': { rotulo: 'Entregue', marco: 'Entregue' },
  'Validada': { rotulo: 'Validada', marco: 'Validada' },
  'Bloqueada': { rotulo: 'Bloqueada', marco: 'Bloqueada' },
  'Cancelada': { rotulo: 'Cancelada', marco: 'Cancelada' },
};

/** O que cada cartão quer dizer, na dica que abre com o ponteiro em cima. Em
 *  linguagem de quem acompanha, não de quem executa. */
const SIGNIFICADO: Record<string, string> = {
  'Entregas': 'Todas as entregas desta visão que seguem de pé. As canceladas ficam de fora, porque não vão ser feitas.',
  'Planejada': 'Ainda não começou: está sendo detalhada ou aguardando a vez na fila do time.',
  'Em andamento': 'O time está trabalhando nela: pelo menos uma tarefa já saiu do planejamento.',
  'Entregue': 'O time concluiu e está disponível para vocês testarem. Fica em até 99% até a validação de vocês.',
  'Validada': 'Entregue e validada por vocês. Concluída de ponta a ponta, e só aqui a entrega chega a 100%.',
  'Bloqueada': 'Parada, esperando algo para seguir: uma informação, um acesso ou uma decisão.',
};

/** O que cada cartão recorta: o cartão Planejamento conta a triagem junto. */
const STATUS_DO_CARTAO: Record<string, string[]> = {
  'Planejada': ['Planejada', 'Triagem'],
  'Em andamento': ['Em andamento'],
  'Entregue': ['Entregue'],
  'Validada': ['Validada'],
  'Bloqueada': ['Bloqueada'],
};

/** O filtro de status, na ordem do fluxo e com os nomes da tabela. As chaves
 *  são as dos cartões, que recortam do mesmo jeito. */
const FILTRO_DE_STATUS: [string, string][] = [
  ['Planejada', 'Planejamento'], ['Em andamento', 'Fazendo'], ['Bloqueada', 'Bloqueada'],
  ['Entregue', 'Entregue'], ['Validada', 'Validada'],
];

/** As colunas que ordenam. `num` é a ordem da casa, a de partida. */
type Coluna = 'num' | 'titulo' | 'descricao' | 'focal' | 'prioridade' | 'progresso' | 'status' | 'com' | 'prazo';
const ORDEM_PADRAO: OrdemDaTabela<Coluna> = { col: 'num', dir: 'asc' };
/** O status na ordem do fluxo, e não do alfabeto. */
const FLUXO = ['Triagem', 'Planejada', 'Em andamento', 'Bloqueada', 'Entregue', 'Validada', 'Cancelada'];

/** A aba das entregas sem o campo que separa. */
const OUTROS = 'Outras entregas';
/** A aba de todas as entregas juntas, a primeira. A chave não é um nome de
 *  marcador possível, para não se confundir com um marcador chamado "Todas". */
const TODAS = '__todas__';

/** Como o projeto separa as entregas, escolhido na ficha. Nulo é uma tabela só. */
type Rotulo = 'Empresa' | 'Área' | 'Frente' | 'Módulo';
interface Agrupamento { agrupar: 'marcador' | 'submarcador'; rotulo: Rotulo }

/** No Mac a soma é com Cmd; o lembrete diz a tecla certa. */
const ehMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const PLURAL: Record<Rotulo, string> ={ 'Empresa': 'Empresas', 'Área': 'Áreas', 'Frente': 'Frentes', 'Módulo': 'Módulos' };

/** `onSemAcesso`: a sessão caiu ou o e-mail saiu da ficha. O painel relê e
 *  volta a pedir a entrada. */
export function VisaoExecutiva({ token, onSemAcesso }: { token: string; onSemAcesso: () => void }) {
  const [entregas, setEntregas] = useState<Entrega[] | null>(null);
  const [agrupamento, setAgrupamento] = useState<Agrupamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizado, setAtualizado] = useState<string | null>(null);
  /** O nome do cliente, para os chips de com quem está. */
  const [cliente, setCliente] = useState<string | null>(null);
  const [projetoNome, setProjetoNome] = useState('');
  /** O gestor do projeto, que assina o PDF como "Preparado por". */
  const [gestor, setGestor] = useState<string | null>(null);
  /** A logo salva no cadastro do cliente, para a capa do PDF. */
  const [logoDoCadastro, setLogoDoCadastro] = useState<string | null>(null);
  /** O relatório está sendo montado: o botão gira até a impressão abrir. */
  const [exportando, setExportando] = useState(false);
  const LADO = useMemo(() => rotulosDosLados(cliente || 'Cliente'), [cliente]);
  /** As empresas (ou áreas, frentes) marcadas nas abas. Vazio é "Todas". O
   *  clique escolhe uma só; Ctrl+clique soma várias. Fica lembrado por
   *  projeto, neste navegador. */
  const [gruposEscolhidos, setGruposEscolhidos] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(`ve-grupos:${token}`) ?? '[]');
      return Array.isArray(v) ? v.map(String) : [];
    } catch { return []; }
  });

  const carregar = useCallback(async () => {
    try {
      const r = await buscarComSessao(`/api/projeto-publico?modo=chamados&token=${token}&visao=executiva`);
      const d = await r.json().catch(() => null);
      if (r.status === 401 && d?.login) { onSemAcesso(); return; }
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível abrir a visão executiva.'); return; }
      setEntregas(d.entregas ?? []);
      setAgrupamento(d.agrupamento ?? null);
      setAtualizado(d.atualizado_em ?? null);
      setCliente(d.projeto?.cliente || d.projeto?.nome || null);
      setProjetoNome(d.projeto?.nome ?? '');
      setGestor(d.projeto?.gestor ?? null);
      setLogoDoCadastro(d.projeto?.logo ?? null);
      setErro(null);
    } catch {
      setErro('A conexão falhou. Tente recarregar a página.');
    }
  }, [token, onSemAcesso]);

  const [ordem, setOrdem] = useState<OrdemDaTabela<Coluna>>(ORDEM_PADRAO);
  const [busca, setBusca] = useState('');
  /** Os cartões acesos: os status que a tabela mostra. Vazio é tudo. Um
   *  clique acende, outro apaga, dá para somar vários, e Entregas desfaz. */
  const [recorte, setRecorte] = useState<string[]>([]);
  const recortar = (st: string) => setRecorte(r => (r.includes(st) ? r.filter(x => x !== st) : [...r, st]));
  /** Com quem está, no filtro ao lado da busca. Vazio é todos. */
  const [lados, setLados] = useState<string[]>([]);
  /** A entrega aberta no modal, pelo id: a leitura de fundo troca os dados e o
   *  modal mostra a versão nova da mesma entrega. */
  const [abertaId, setAbertaId] = useState<number | null>(null);
  /** A mesma coluna inverte; outra começa pelo lado que se procura primeiro
   *  nela: o mais urgente, o mais adiantado, o prazo mais perto, de A a Z. */
  const ordenarPor = (col: Coluna) => setOrdem(o => (o.col === col
    ? { col, dir: o.dir === 'asc' ? 'desc' : 'asc' }
    : { col, dir: col === 'progresso' ? 'desc' : 'asc' }));

  useEffect(() => { void carregar(); }, [carregar]);
  // O andamento muda por dentro: confere de tempo em tempo, com a aba à vista.
  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) void carregar(); }, 120_000);
    return () => window.clearInterval(t);
  }, [carregar]);

  // As abas, só no projeto que escolheu separar: cada valor na ordem em que
  // aparece, e o que não tem no fim. Com um grupo só, não há aba.
  const grupos = useMemo(() => {
    if (!agrupamento) return [];
    const nomes: string[] = [];
    for (const e of entregas ?? []) {
      const g = e.grupo || OUTROS;
      if (!nomes.includes(g)) nomes.push(g);
    }
    return [...nomes.filter(n => n !== OUTROS), ...nomes.filter(n => n === OUTROS)];
  }, [entregas, agrupamento]);
  // A de partida é "Todas": o retrato do projeto inteiro antes do recorte. A
  // marcada que sumiu (o marcador mudou de nome) sai da conta sozinha.
  const marcados = gruposEscolhidos.filter(g => grupos.includes(g));
  const abas = grupos.length > 1 ? [TODAS, ...grupos] : [];
  const guardar = (lista: string[]) => {
    setGruposEscolhidos(lista);
    try { localStorage.setItem(`ve-grupos:${token}`, JSON.stringify(lista)); } catch { /* vale só nesta visita */ }
  };
  // "Todas" limpa a seleção. O clique simples fica só com a aba clicada, e
  // clicar de novo na única acesa volta para "Todas". Com Ctrl (ou Cmd, no
  // Mac) ou Shift, a aba entra e sai da seleção, somando várias.
  const escolher = (g: string, somar: boolean) => guardar(g === TODAS ? []
    : somar ? (marcados.includes(g) ? marcados.filter(x => x !== g) : [...marcados, g])
    : marcados.length === 1 && marcados[0] === g ? [] : [g]);
  const acesa = (g: string) => (g === TODAS ? marcados.length === 0 : marcados.includes(g));

  // Conta simples sobre poucas dezenas de linhas: sem memo, que pediria uma
  // dependência estável para a lista de marcadas.
  const doGrupo = (entregas ?? []).filter(e => grupos.length < 2 || marcados.length === 0 || marcados.includes(e.grupo || OUTROS));

  if (erro) return <p className="ve-erro surge">{erro}</p>;
  if (!entregas) return <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>;
  if (!entregas.length) {
    return <p className="ve-erro surge">Este projeto ainda não tem entregas cadastradas.</p>;
  }

  // Os cartões contam pelo status da entrega, o mesmo do painel de dentro, e
  // somam o total. A cancelada não chega aqui: o servidor a deixa de fora, e
  // ela não conta nos cartões, nas abas nem na tabela. A tabela mostra os
  // outros status, e o cartão aceso a recorta.
  const doStatus = (st: string) => doGrupo.filter(e => STATUS_DO_CARTAO[st].includes(e.status)).length;
  // O número da linha é a posição na ordem da casa, e acompanha a entrega
  // quando outra coluna manda: "3" continua sendo a terceira prioridade.
  const posicao = new Map(doGrupo.map((e, i) => [e.id, i + 1]));
  // O filtro de status é o mesmo recorte dos cartões: marcar num lugar acende
  // o outro. O de com quem está soma por cima, e a validada, que não espera
  // ninguém, sai quando ele está ligado.
  const base = doGrupo
    .filter(e => !recorte.length || recorte.some(st => STATUS_DO_CARTAO[st].includes(e.status)))
    .filter(e => !lados.length || (e.pendencia?.com ?? []).some(l => lados.includes(l)));
  const filtrando = recorte.length > 0 || lados.length > 0;
  // As opções dos dois filtros, com quantas entregas cada uma tem no grupo.
  const opcoesDeStatus = FILTRO_DE_STATUS.map(([st, rotulo]) => ({ value: st, label: `${rotulo} (${doStatus(st)})` }));
  const opcoesDeLado = ORDEM_DO_LADO
    .map(l => ({ l, n: doGrupo.filter(e => e.pendencia?.com.includes(l)).length }))
    .filter(({ l, n }) => n > 0 || lados.includes(l))
    .map(({ l, n }) => ({ value: l, label: `${LADO[l].rotulo} (${n})` }));
  // A chave de cada coluna. Nulo é o que não existe (sem prazo, sem
  // prioridade, sem descrição) e vai para o fim nos dois sentidos.
  const chave: Record<Coluna, (e: Entrega) => string | number | null> = {
    num: e => posicao.get(e.id) ?? 0,
    titulo: e => e.titulo.toLocaleLowerCase('pt-BR'),
    descricao: e => e.descricao ? e.descricao.toLocaleLowerCase('pt-BR') : null,
    focal: e => focaisDe(e).join(', ').toLocaleLowerCase('pt-BR') || null,
    prioridade: e => e.prioridade,
    progresso: e => e.progresso,
    status: e => { const i = FLUXO.indexOf(e.status); return i < 0 ? FLUXO.length : i; },
    // O primeiro lado manda: o que está com vocês vem antes do resto.
    com: e => (e.pendencia?.com.length ? ORDEM_DO_LADO.indexOf(e.pendencia.com[0]) : null),
    prazo: e => e.prazo,
  };
  // A busca recorta só a tabela: os cartões e as abas continuam dizendo o
  // tamanho do grupo. Procura no título (onde mora o código, PRC-004), na
  // descrição, na empresa e na área, no status e na prioridade, sem acento.
  const q = semAcento(busca.trim());
  const achadas = !q ? base : base.filter(e => semAcento([
    e.titulo, e.descricao, e.grupo, e.detalhe, ...focaisDe(e),
    (STATUS_DA_LINHA[e.status] ?? STATUS_DA_LINHA['Planejada']).rotulo,
    // "com vocês" acha o que espera o cliente; o motivo também conta.
    ...(e.pendencia?.com ?? []).flatMap(l => [LADO[l].rotulo, LADO[l].dica]),
    ...(e.pendencia?.motivos ?? []).map(textoDoMotivo),
  ].join(' ')).includes(q));
  const aberta = abertaId != null ? doGrupo.find(e => e.id === abertaId) ?? (entregas.find(e => e.id === abertaId) ?? null) : null;
  const sinal = ordem.dir === 'asc' ? 1 : -1;
  const ordenadas = [...achadas].sort((a, b) => {
    const va = chave[ordem.col](a), vb = chave[ordem.col](b);
    if ((va == null) !== (vb == null)) return va == null ? 1 : -1;
    const comp = va == null || vb == null ? 0
      : typeof va === 'number' && typeof vb === 'number' ? va - vb
      : String(va).localeCompare(String(vb), 'pt-BR');
    return comp * sinal || (posicao.get(a.id) ?? 0) - (posicao.get(b.id) ?? 0);
  });
  // A coluna de ponto focal só existe no projeto que usa o campo: sem nenhum
  // nome, seria uma coluna inteira de traços.
  const comFocal = entregas.some(e => focaisDe(e).length > 0);
  // A coluna de com quem está só some na resposta guardada de antes do campo.
  const comPendencia = entregas.some(e => e.pendencia !== undefined);
  const quantasEm = (g: string) => g === TODAS ? entregas.length : entregas.filter(e => (e.grupo || OUTROS) === g).length;
  // Em "Todas", as linhas se misturam: o nome do grupo vai sob o título, para
  // saber de quem é cada entrega.
  const misturadas = abas.length > 0 && marcados.length !== 1;
  const detalheDe = (e: Entrega) => misturadas
    ? [e.grupo || OUTROS, e.detalhe].filter(Boolean).join(' · ')
    : e.detalhe;

  /** O recorte de agora por extenso, para a capa dizer o que o PDF mostra. */
  async function exportarPdf() {
    if (exportando) return;
    setExportando(true);
    const recorteTexto = [
      abas.length ? `${agrupamento?.rotulo ?? 'Frente'}: ${marcados.length ? marcados.join(', ') : 'todas'}` : '',
      recorte.length ? `Status: ${FILTRO_DE_STATUS.filter(([st]) => recorte.includes(st)).map(([, r]) => r).join(', ')}` : '',
      lados.length ? `Com quem está: ${ORDEM_DO_LADO.filter(l => lados.includes(l)).map(l => LADO[l].rotulo).join(', ')}` : '',
      q ? `Busca: "${busca.trim()}"` : '',
    ].filter(Boolean);
    try {
      await exportarRelatorioDaVisao({
        projeto: projetoNome, cliente, gestor, logoDoCadastro, recorte: recorteTexto,
        agruparPor: abas.length && marcados.length !== 1 ? (agrupamento?.rotulo ?? null) : null,
        lados: { cliente: LADO.cliente.rotulo, terceiros: LADO.terceiros.rotulo, time: LADO.time.rotulo },
        entregas: ordenadas,
      });
    } finally {
      setExportando(false);
    }
  }

  return (
    <LadosDaVisao.Provider value={LADO}>
    <div className="ve">
      {/* As abas dividem a largura entre si, sem ícone: o mesmo desenho em
          todas não dizia nada. O número ao lado é quantas entregas há ali. */}
      {abas.length > 0 && (
        <div className="ve-grupos" role="group" aria-label={PLURAL[agrupamento?.rotulo ?? 'Frente']}>
          {abas.map(g => (
            <button key={g} type="button" aria-pressed={acesa(g)}
              title={g === TODAS ? 'Todas as entregas'
                : `Ver só ${g}. Ctrl+clique ${acesa(g) ? 'tira da seleção' : 'soma à seleção'}`}
              className={`ve-grupo${acesa(g) ? ' ativo' : ''}`}
              onClick={ev => escolher(g, ev.ctrlKey || ev.metaKey || ev.shiftKey)}>
              <span className="ve-grupo-nome">{g === TODAS ? 'Todas' : g}</span>
              <span className="ve-grupo-conta">{quantasEm(g)}</span>
            </button>
          ))}
        </div>
      )}
      {abas.length > 2 && (
        <p className="ve-grupos-dica">
          <kbd>{ehMac ? 'Cmd' : 'Ctrl'}</kbd> + clique para ver mais de {agrupamento?.rotulo === 'Módulo' ? 'um' : 'uma'}{' '}
          {(agrupamento?.rotulo ?? 'Frente').toLocaleLowerCase('pt-BR')} ao mesmo tempo
        </p>
      )}

      {/* A cabeça do grupo e os quatro números. A chave remonta a entrada ao
          trocar de aba, como uma lista que responde a um filtro. */}
      <div className="ve-cabeca lista-anima" key={`cabeca-${marcados.join('|')}`}>
        <div className="ve-numeros">
          {/* Os cartões são o filtro mais rápido da tabela: um clique recorta,
              outro desfaz, e Entregas volta a mostrar tudo. */}
          <Numero icone={<IconClipboard size={18} />} valor={doGrupo.length} rotulo="Entregas" significado={SIGNIFICADO['Entregas']}
            ativo={false} onClick={() => setRecorte([])} />
          {([
            ['Planejada', 'Planejamento'], ['Em andamento', 'Fazendo'], ['Entregue', 'Entregues'],
            ['Validada', 'Validadas'], ['Bloqueada', 'Bloqueadas'],
          ] as const).map(([st, rotulo]) => (
            <Numero key={st} status={st} valor={doStatus(st)} rotulo={rotulo} significado={SIGNIFICADO[st]}
              percentual={doGrupo.length ? Math.round((doStatus(st) / doGrupo.length) * 100) : 0}
              ativo={recorte.includes(st)} onClick={() => recortar(st)} />
          ))}
        </div>
      </div>

      <div className="chm-painel ve-painel">
        {/* A mesma busca da fila de chamados: Escape ou o X limpam. */}
        <div className="painel-principal-barra ve-barra">
          <label className="painel-busca painel-busca-larga">
            <IconSearch size={14} />
            <input value={busca} aria-label="Buscar entregas" placeholder={comFocal ? 'Buscar por título, empresa ou ponto focal' : 'Buscar por código, título, empresa ou status'}
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
            {busca && (
              <button type="button" className="painel-busca-limpar surge" aria-label="Limpar a busca" onClick={() => setBusca('')}>
                <IconX size={12} />
              </button>
            )}
          </label>
          {/* Os filtros da casa, de várias escolhas, ao lado da busca. */}
          <div className="ve-filtros">
            <FilterDropdown label="Status" values={recorte} options={opcoesDeStatus} onChange={setRecorte} />
            {comPendencia && (
              <FilterDropdown label="Com quem está" values={lados} options={opcoesDeLado} onChange={setLados} />
            )}
          </div>
          {/* O relatório em PDF do que está na tela, no modelo da casa. */}
          <button type="button" className="filter-dropdown-btn ve-exportar" disabled={exportando || !ordenadas.length}
            onClick={() => void exportarPdf()} title="Exportar o status destas entregas em PDF">
            {exportando ? <IconSpinner size={13} /> : <IconDownload size={13} />}
            <span className="filter-dropdown-btn-texto">Exportar PDF</span>
          </button>
          {(q || filtrando) && (
            <span className="ve-busca-conta surge">
              {ordenadas.length} de {doGrupo.length} {doGrupo.length === 1 ? 'entrega' : 'entregas'}
            </span>
          )}
        </div>
        <div className="ve-tabela-caixa">
          <table className={`ve-tabela${comFocal ? ' com-focal' : ''}${comPendencia ? ' com-pendencia' : ''}`}>
            <thead>
              <tr>
                <ThOrdem col="num" ordem={ordem} onOrdenar={ordenarPor}>#</ThOrdem>
                <ThOrdem col="titulo" ordem={ordem} onOrdenar={ordenarPor}>Entrega</ThOrdem>
                <ThOrdem col="descricao" ordem={ordem} onOrdenar={ordenarPor}>Descrição</ThOrdem>
                {comFocal && <ThOrdem col="focal" ordem={ordem} onOrdenar={ordenarPor}>Ponto focal</ThOrdem>}
                <ThOrdem col="prioridade" ordem={ordem} onOrdenar={ordenarPor}>Priorização</ThOrdem>
                <ThOrdem col="progresso" ordem={ordem} onOrdenar={ordenarPor}>Progresso</ThOrdem>
                <ThOrdem col="status" ordem={ordem} onOrdenar={ordenarPor}>Status</ThOrdem>
                {comPendencia && <ThOrdem col="com" ordem={ordem} onOrdenar={ordenarPor}>Com quem está</ThOrdem>}
                <ThOrdem col="prazo" ordem={ordem} onOrdenar={ordenarPor}>Entrega prevista</ThOrdem>
              </tr>
            </thead>
            {/* A chave é a assinatura do resultado e da ordem: trocar de aba ou
                de coluna remonta as linhas, e a entrada toca. */}
            <tbody className="lista-anima" key={`${ordem.col}-${ordem.dir}|${ordenadas.map(e => e.id).join(',')}`}>
              {ordenadas.map(e => {
                return (
                  // A linha inteira abre o modal com o texto completo; pelo
                  // teclado, Enter ou Espaço.
                  <tr key={e.id} className="ve-linha" tabIndex={0} aria-label={`Abrir ${e.titulo}`}
                    onClick={() => setAbertaId(e.id)}
                    onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setAbertaId(e.id); } }}>
                    <td className="ve-col-num">{posicao.get(e.id)}</td>
                    <td className="ve-col-titulo">
                      <b>{e.titulo}</b>
                      {detalheDe(e) && <small>{detalheDe(e)}</small>}
                    </td>
                    <td className="ve-col-descricao">
                      {e.descricao ? <span title={e.descricao}>{e.descricao}</span> : <span className="ve-vazio">Sem descrição</span>}
                    </td>
                    {comFocal && <td className="ve-col-focal"><Focal e={e} /></td>}
                    <td><Prioridade e={e} /></td>
                    <td><Progresso e={e} /></td>
                    <td><Status e={e} /></td>
                    {comPendencia && <td className="ve-col-com"><ComQuem e={e} /></td>}
                    <td className={`ve-col-prazo${atrasada(e) ? ' atrasada' : ''}`}><Prazo e={e} /></td>
                  </tr>
                );
              })}
              {!ordenadas.length && (
                <tr className="ve-sem-resultado">
                  <td colSpan={7 + (comFocal ? 1 : 0) + (comPendencia ? 1 : 0)}>
                    {q ? <>Nenhuma entrega encontrada para "{busca.trim()}".</> : 'Nenhuma entrega com esses filtros aqui.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {atualizado && (
        <p className="ve-atualizado">Atualizado {new Date(atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
      )}

      {aberta && <ModalDaEntrega e={aberta} token={token} onFechar={() => setAbertaId(null)} />}
    </div>
    </LadosDaVisao.Provider>
  );
}

// ── As peças de uma entrega, as mesmas na tabela e no modal ─────────────────

/** Passou do prazo e ainda não foi entregue nem cancelada. */
function atrasada(e: Entrega): boolean {
  return !!e.prazo && !['Entregue', 'Validada', 'Cancelada'].includes(e.status)
    && e.prazo < new Date().toISOString().slice(0, 10);
}

/** O status da entrega, no chip com o marco e a cor da lista de entregas. A
 *  dica diz o que ele quer dizer, com o mesmo texto do cartão de cima, para o
 *  cliente não precisar subir até lá para entender a linha. */
function Status({ e }: { e: Entrega }) {
  const st = STATUS_DA_LINHA[e.status] ?? STATUS_DA_LINHA['Planejada'];
  const Marco = ICONE_ENTREGA[st.marco];
  const { gatilho, dica } = useDicaRica<HTMLSpanElement>(() => (
    <>
      <DicaTopo rotulo="Status" valor={st.rotulo} />
      <p className="ve-dica-texto">{SIGNIFICADO[st.marco]}</p>
    </>
  ), { largura: 280 });
  return (
    // Focável, para a dica abrir também pelo teclado; o clique segue para a
    // linha, que abre a entrega.
    <span className="ve-status ve-status-dica" tabIndex={0} {...gatilho}
      style={{ '--mc': COR_ENTREGA[st.marco] } as CSSProperties}>
      {dica}
      <Marco size={14} /> {st.rotulo}
    </span>
  );
}

/** O número da fila que o cliente deu à entrega, no chip da lista de entregas
 *  do portal. Ele vale dentro da empresa ou área: em "Todas" há mais de um 1,
 *  e a dica diz de quem é. */
function Prioridade({ e }: { e: Entrega }) {
  if (e.prioridade == null) return <span className="ve-vazio" title="Ainda não priorizada">-</span>;
  const onde = e.grupo || e.detalhe.split(' · ')[0];
  return (
    <span className="entrega-prioridade ve-prioridade" title={onde ? `Priorização ${e.prioridade} em ${onde}` : `Priorização ${e.prioridade}`}>
      {e.prioridade}
    </span>
  );
}

/** Os nomes, com a lista garantida: a resposta guardada de antes do campo não
 *  o traz. */
const focaisDe = (e: Entrega) => e.pontos_focais ?? [];

/** Quem responde pela entrega no cliente, um nome por linha. */
function Focal({ e }: { e: Entrega }) {
  const nomes = focaisDe(e);
  if (!nomes.length) return <span className="ve-vazio" title="Ponto focal ainda não definido">-</span>;
  return <>{nomes.map(n => <span key={n} className="ve-focal">{n}</span>)}</>;
}

function Progresso({ e }: { e: Entrega }) {
  return (
    <div className="ve-progresso" title={`${e.tarefas.feitas} de ${e.tarefas.total} tarefas concluídas`}>
      <span className="ve-progresso-trilho"><i style={{ width: `${e.progresso}%` }} /></span>
      <span className="ve-progresso-valor">{e.progresso}%</span>
    </div>
  );
}

/** Com quem a entrega está, num chip por lado, e o porquê na dica: o motivo
 *  que o time escreveu ao travar, ou o pedido de validação. Combinado com a
 *  3SA em 11/12/2026, para a cobrança saber a quem ir. */
function ComQuem({ e }: { e: Entrega }) {
  const LADO = useLados();
  const p = e.pendencia;
  const { gatilho, dica } = useDicaRica<HTMLSpanElement>(() => p && (
    <>
      <DicaTopo rotulo="Com quem está" valor={p.com.map(l => LADO[l].dica).join(' e ')} />
      <MotivosDaPendencia p={p} />
    </>
  ), { largura: 300 });
  if (!p) return <span className="ve-vazio" title="Validada: não espera ninguém">-</span>;
  return (
    // Focável, para a dica abrir também pelo teclado; o clique segue para a
    // linha, que abre a entrega.
    <span className="ve-com-lista" tabIndex={0} {...gatilho}>
      {dica}
      {p.com.map(l => {
        const { Icone, rotulo } = LADO[l];
        return <span key={l} className={`ve-com ve-com-${l}`}><Icone size={13} /> {rotulo}</span>;
      })}
    </span>
  );
}

/** Os motivos, um por linha, com o dia em que foram escritos. A mesma lista
 *  na dica da tabela e no modal da entrega. Os anexos, com a prévia, só no
 *  modal (`onVer`): na dica eles viram uma contagem, porque ela fecha ao sair
 *  com o ponteiro e não serve de lugar para abrir arquivo. */
function MotivosDaPendencia({ p, onVer, onBaixar }: {
  p: Pendencia;
  onVer?: (lista: AnexoDoMotivo[], indice: number) => void;
  onBaixar?: (a: AnexoDoMotivo) => void;
}) {
  const LADO = useLados();
  return (
    <ul className="ve-motivos">
      {p.motivos.length ? p.motivos.map((m, i) => {
        const anexos = m.anexos ?? [];
        return (
          <li key={i}>
            <span className="ve-motivo-de">{LADO[m.de].dica}</span>
            {/* O motivo é escrito no campo rico da ficha, com as marcas leves:
                quem mostra traduz, senão os ** ficariam à vista. */}
            {m.tipo === 'bloqueio' && m.texto
              ? <TextoRico texto={m.texto} className="ve-motivo-texto" />
              : <span className="ve-motivo-texto">{textoDoMotivo(m)}</span>}
            {m.desde && <span className="ve-motivo-desde">Desde {dia(m.desde)}</span>}
            {anexos.length > 0 && (onVer ? (
              <ul className="ativ-anexos ve-motivo-anexos">
                {anexos.map((a, j) => (
                  <li key={a.id}>
                    <IconClip size={12} />
                    <span className="ativ-anexo-nome">{a.nome}</span>
                    <span className="ativ-anexo-peso">{fmtTamanho(a.tamanho)}</span>
                    <button type="button" aria-label={`Visualizar ${a.nome}`} title="Visualizar"
                      onClick={() => onVer(anexos, j)}>
                      <IconEye size={12} />
                    </button>
                    {onBaixar && (
                      <button type="button" aria-label={`Baixar ${a.nome}`} title="Baixar"
                        onClick={() => onBaixar(a)}>
                        <IconDownload size={12} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="ve-motivo-desde">
                <IconClip size={11} /> {anexos.length} {anexos.length === 1 ? 'anexo' : 'anexos'}. Abra a entrega para ver.
              </span>
            ))}
          </li>
        );
      }) : (
        <li><span className="ve-motivo-texto">O time está trabalhando nela.</span></li>
      )}
    </ul>
  );
}

function Prazo({ e }: { e: Entrega }) {
  return e.prazo
    ? <><IconCalendario size={14} /> {dia(e.prazo)}</>
    : <span className="ve-vazio" title="Ainda sem data prevista">-</span>;
}

/** O prazo dito em dias, embaixo da data: é como se cobra. A entregue e a
 *  validada não contam atraso, porque já saíram da mão do time. */
function notaDoPrazo(e: Entrega): string {
  if (!e.prazo) return 'Ainda sem data prevista';
  if (['Entregue', 'Validada'].includes(e.status)) return e.status === 'Validada' ? 'Validada' : 'Entregue, aguardando a validação';
  const hoje = new Date();
  const hojeDia = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const [a, m, d] = e.prazo.split('-').map(Number);
  const faltam = Math.round((Date.UTC(a, m - 1, d) - hojeDia) / 86_400_000);
  if (faltam === 0) return 'Prevista para hoje';
  if (faltam > 0) return faltam === 1 ? 'Falta 1 dia' : `Faltam ${faltam} dias`;
  return -faltam === 1 ? '1 dia de atraso' : `${-faltam} dias de atraso`;
}

/** Um motivo de espera no modal, como aviso: na cor do lado, com o texto,
 *  desde quando e os anexos em cartões que abrem a prévia. */
function AvisoDoMotivo({ m, onVer, onBaixar }: {
  m: Pendencia['motivos'][number];
  onVer: (lista: AnexoDoMotivo[], indice: number) => void;
  onBaixar: (a: AnexoDoMotivo) => void;
}) {
  const LADO = useLados();
  const { Icone } = LADO[m.de];
  const anexos = m.anexos ?? [];
  return (
    <div className={`ve-aviso ve-aviso-${m.de}`}>
      <p className="ve-aviso-cabeca">
        <Icone size={14} /> {LADO[m.de].dica}
        {m.tipo === 'bloqueio' && <span className="ve-aviso-tipo">Bloqueio</span>}
        {m.tipo === 'validacao' && <span className="ve-aviso-tipo">Validação</span>}
        {m.desde && <span className="ve-aviso-desde">Desde {dia(m.desde)}</span>}
      </p>
      {/* O motivo é escrito no campo rico da ficha: quem mostra traduz as marcas. */}
      {m.tipo === 'bloqueio' && m.texto
        ? <TextoRico texto={m.texto} className="ve-aviso-texto" />
        : <p className="ve-aviso-texto">{textoDoMotivo(m)}</p>}
      {anexos.length > 0 && (
        <ul className="ve-aviso-anexos">
          {anexos.map((a, j) => {
            const Tipo = a.tipo.startsWith('image/') ? IconImage : IconDoc;
            return (
              <li key={a.id}>
                <button type="button" className="ve-anexo-abrir" onClick={() => onVer(anexos, j)}
                  aria-label={`Visualizar ${a.nome}`} title="Visualizar">
                  <span className="ve-anexo-icone"><Tipo size={16} /></span>
                  <span className="ve-anexo-texto">
                    <span className="ve-anexo-nome">{a.nome}</span>
                    <span className="ve-anexo-peso">{fmtTamanho(a.tamanho)}</span>
                  </span>
                  <IconEye size={13} />
                </button>
                <button type="button" className="ve-anexo-baixar" onClick={() => onBaixar(a)}
                  aria-label={`Baixar ${a.nome}`} title="Baixar">
                  <IconDownload size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * A entrega inteira, no modal do meio da tela (a casca `.modal-central` da
 * casa, a mesma da entrega aberta no portal): o título e a descrição
 * completos, que a tabela corta, e o resumo de status, prioridade, progresso e
 * prazo. Só de ler: o cliente acompanha, e quem muda é o time.
 */
function ModalDaEntrega({ e, token, onFechar }: { e: Entrega; token: string; onFechar: () => void }) {
  const LADO = useLados();
  const { saindo, fechar } = useSaidaSuave(onFechar);
  const fundo = useFecharNoFundo(fechar);
  /** O anexo de motivo aberto na prévia, com os irmãos do mesmo motivo. */
  const [vendo, setVendo] = useState<{ lista: AnexoDoMotivo[]; indice: number } | null>(null);
  const anexoAberto = vendo ? vendo.lista[vendo.indice] : null;
  const carregarAnexo = async (a: AnexoDoMotivo) => {
    const r = await buscarComSessao(`/api/projeto-publico?modo=chamados&token=${token}&visao=executiva&anexo_motivo=${a.id}`);
    return r.ok ? r.json().catch(() => null) : null;
  };
  const baixarAnexo = async (a: AnexoDoMotivo) => {
    const r = await carregarAnexo(a);
    if (!r?.base64) return;
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  };
  // O Escape da prévia é dela: com ela aberta, ele não fecha a entrega junto.
  const previaAberta = useRef(false);
  previaAberta.current = !!vendo;

  useEffect(() => {
    const aoTeclar = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !previaAberta.current) fechar(); };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [fechar]);

  const onde = [e.grupo, e.detalhe].filter(Boolean).join(' · ');

  return createPortal(
    <div className={`admin-modal-overlay${saindo ? ' saindo' : ''}`} {...fundo}>
      <div className="modal-central ve-modal" role="dialog" aria-modal="true" aria-label={e.titulo}
        onClick={ev => ev.stopPropagation()}>

        <div className="ve-modal-topo">
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="painel-rotulo">{onde ? `Entrega · ${onde}` : 'Entrega'}</p>
            <h2 className="ve-modal-titulo">{e.titulo}</h2>
          </div>
          <button type="button" className="rodape-icone" onClick={fechar} title="Fechar" aria-label="Fechar">
            <IconX size={14} />
          </button>
        </div>

        {/* A leitura de relance, logo abaixo do título: em que pé está, com
            quem e quando chega. O resto do modal detalha cada uma. */}
        <div className="ve-modal-faixa">
          <Status e={e} />
          {e.pendencia?.com.map(l => {
            const { Icone, rotulo } = LADO[l];
            return <span key={l} className={`ve-com ve-com-${l}`}><Icone size={13} /> {rotulo}</span>;
          })}
          {e.prazo && (
            <span className={`ve-modal-faixa-prazo${atrasada(e) ? ' atrasada' : ''}`}>
              <IconCalendario size={13} /> {dia(e.prazo)}
            </span>
          )}
        </div>

        <div className="ve-modal-corpo">
          <section className="ve-modal-bloco">
            <h3 className="ve-modal-secao"><IconChart size={13} /> Andamento</h3>
            <div className="ve-modal-fatos">
              <div className="ve-fato">
                <span className="ve-fato-rotulo">Progresso</span>
                <span className="ve-fato-valor">{e.progresso}%</span>
                <span className="ve-progresso-trilho ve-fato-trilho"><i style={{ width: `${e.progresso}%` }} /></span>
                <span className="ve-fato-nota">
                  {e.tarefas.total
                    ? `${e.tarefas.feitas} de ${e.tarefas.total} ${e.tarefas.total === 1 ? 'tarefa concluída' : 'tarefas concluídas'}`
                    : 'Sem tarefas ainda'}
                  {/* Com tudo feito e 99% na barra, a nota diz o que falta. */}
                  {e.status === 'Entregue' && '. Chega a 100% com a validação de vocês.'}
                </span>
              </div>
              <div className={`ve-fato${atrasada(e) ? ' atrasada' : ''}`}>
                <span className="ve-fato-rotulo">Entrega prevista</span>
                <span className="ve-fato-valor">{e.prazo ? dia(e.prazo) : '-'}</span>
                <span className="ve-fato-nota">{notaDoPrazo(e)}</span>
              </div>
              <div className="ve-fato">
                <span className="ve-fato-rotulo">Priorização</span>
                <span className="ve-fato-valor">{e.prioridade != null ? `${e.prioridade}º` : '-'}</span>
                <span className="ve-fato-nota">
                  {e.prioridade != null
                    ? (onde ? `Na fila de ${e.grupo || e.detalhe.split(' · ')[0]}` : 'Na fila do projeto')
                    : 'Ainda não priorizada'}
                </span>
              </div>
              <div className="ve-fato">
                <span className="ve-fato-rotulo">{focaisDe(e).length > 1 ? 'Pontos focais' : 'Ponto focal'}</span>
                {focaisDe(e).length
                  ? focaisDe(e).map(n => <span key={n} className="ve-fato-nome"><IconUser size={13} /> {n}</span>)
                  : <span className="ve-fato-valor">-</span>}
                <span className="ve-fato-nota">
                  {focaisDe(e).length ? 'Quem responde por ela do lado de vocês' : 'Ainda não definido'}
                </span>
              </div>
            </div>
          </section>

          {/* Com quem está, à vista, sem precisar passar o mouse: um aviso por
              motivo, na cor do lado, com o texto, desde quando e os anexos. */}
          {e.pendencia && (
            <section className="ve-modal-bloco">
              <h3 className="ve-modal-secao"><IconClock size={13} /> Com quem está</h3>
              {e.pendencia.motivos.length ? e.pendencia.motivos.map((m, i) => (
                <AvisoDoMotivo key={i} m={m} onVer={(lista, indice) => setVendo({ lista, indice })}
                  onBaixar={a => void baixarAnexo(a)} />
              )) : (
                <div className="ve-aviso ve-aviso-time">
                  <p className="ve-aviso-cabeca"><IconOvelha size={14} /> {LADO.time.dica}</p>
                  <p className="ve-aviso-texto">O time da Sheep está trabalhando nela.</p>
                </div>
              )}
            </section>
          )}

          <section className="ve-modal-bloco">
            <h3 className="ve-modal-secao"><IconDoc size={13} /> Descrição</h3>
            {e.descricao_completa
              ? <TextoRico texto={e.descricao_completa} className="ve-modal-texto" />
              : <p className="ve-vazio" style={{ margin: 0 }}>Sem descrição.</p>}
          </section>
        </div>
      </div>

      {/* A mesma prévia dos anexos do portal, acima do modal da entrega. */}
      {vendo && anexoAberto && (
        <PreviaArquivo
          arquivo={{ nome: anexoAberto.nome, chave: anexoAberto.id }}
          onCarregar={() => carregarAnexo(anexoAberto)}
          onBaixar={() => void baixarAnexo(anexoAberto)}
          onFechar={() => setVendo(null)}
          camada={10060}
          navegacao={vendo.lista.length > 1 ? {
            posicao: vendo.indice + 1, total: vendo.lista.length,
            onAnterior: () => setVendo(v => (v ? { ...v, indice: (v.indice - 1 + v.lista.length) % v.lista.length } : v)),
            onProximo: () => setVendo(v => (v ? { ...v, indice: (v.indice + 1) % v.lista.length } : v)),
          } : undefined}
        />
      )}
    </div>,
    document.body,
  );
}

/** Um cartão de número. Com `status`, ele leva o marco e a cor daquela etapa
 *  de entrega, os mesmos da lista de entregas do portal (`etapasEntrega`). */
function Numero({ icone, status, valor, percentual, rotulo, significado, ativo, onClick }: {
  icone?: ReactNode; status?: string; valor: number; rotulo: string;
  /** O que o status quer dizer, na dica rica da casa: abre com o ponteiro em
   *  cima ou com o foco do teclado, e fecha no Escape. */
  significado: string;
  /** A parte do total de entregas, ao lado do número. Só nos cartões de status:
   *  o de Entregas é o próprio total. */
  percentual?: number;
  ativo: boolean; onClick: () => void;
}) {
  const Marco = status ? ICONE_ENTREGA[status] : null;
  const { gatilho, dica } = useDicaRica<HTMLButtonElement>(() => (
    <>
      <DicaTopo rotulo={rotulo} valor={valor} nota={percentual != null ? `${percentual}% do total` : undefined} />
      <p className="ve-dica-texto">{significado}</p>
      <p className="dica-rodape">
        {!status ? 'Clique para mostrar todas na tabela.'
          : ativo ? 'Clique de novo para tirar da seleção.' : 'Clique para somar à seleção da tabela.'}
      </p>
    </>
  ), { largura: 280 });
  return (
    <button type="button" className={`painel-numero ve-numero chm-numero-cartao${ativo ? ' ativo' : ''}`}
      aria-pressed={ativo} aria-description={significado} onClick={onClick} {...gatilho}>
      {dica}
      {Marco ? (
        <span className="marco-bolha ve-numero-marco" style={{ '--mc': COR_ENTREGA[status!] } as CSSProperties}>
          <Marco size={14} />
        </span>
      ) : <span className="ve-numero-icone">{icone}</span>}
      <span className="painel-numero-linha">
        <span className="painel-numero-valor"><ContaAnimada valor={valor} /></span>
        {percentual != null && <span className="chm-numero-parte"><ContaAnimada valor={`${percentual}%`} /></span>}
      </span>
      <span className="painel-numero-rotulo">{rotulo}</span>
    </button>
  );
}

