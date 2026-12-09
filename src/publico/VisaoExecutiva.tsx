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
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { IconCalendario, IconClipboard, IconSearch, IconX } from '../components/icons';
import { semAcento } from '../lib/texto';
import { ContaAnimada } from '../components/ContaAnimada';
import { ThOrdem, type OrdemDaTabela } from '../components/ThOrdem';
import { posicaoDaPrioridade } from '../lib/ordemDePrioridade';
import { ICONE_PRIORIDADE } from '../lib/prioridades';
import { COR_ENTREGA, ICONE_ENTREGA } from '../lib/etapasEntrega';
import { dia } from '../lib/datas';
import { buscarComSessao } from './HubDoCliente';

interface Entrega {
  id: number;
  titulo: string;
  descricao: string;
  /** A aba da entrega; vazio quando o projeto não separa ou ela não tem. */
  grupo: string;
  /** O marcador e o submarcador que não viraram aba, juntos. */
  detalhe: string;
  status: string;
  prazo: string | null;
  progresso: number;
  prioridade: string | null;
  tarefas: { total: number; feitas: number };
}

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

/** O que cada cartão recorta: o cartão Planejamento conta a triagem junto. */
const STATUS_DO_CARTAO: Record<string, string[]> = {
  'Planejada': ['Planejada', 'Triagem'],
  'Em andamento': ['Em andamento'],
  'Entregue': ['Entregue'],
  'Validada': ['Validada'],
  'Cancelada': ['Cancelada'],
  'Bloqueada': ['Bloqueada'],
};

/** As colunas que ordenam. `num` é a ordem da casa, a de partida. */
type Coluna = 'num' | 'titulo' | 'descricao' | 'prioridade' | 'progresso' | 'status' | 'prazo';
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

const PLURAL: Record<Rotulo, string> = { 'Empresa': 'Empresas', 'Área': 'Áreas', 'Frente': 'Frentes', 'Módulo': 'Módulos' };

export function VisaoExecutiva({ token }: { token: string }) {
  const [entregas, setEntregas] = useState<Entrega[] | null>(null);
  const [agrupamento, setAgrupamento] = useState<Agrupamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizado, setAtualizado] = useState<string | null>(null);
  const [grupoEscolhido, setGrupoEscolhido] = useState<string | null>(() => {
    try { return localStorage.getItem(`ve-grupo:${token}`); } catch { return null; }
  });

  const carregar = useCallback(async () => {
    try {
      const r = await buscarComSessao(`/api/projeto-publico?modo=chamados&token=${token}&visao=executiva`);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível abrir a visão executiva.'); return; }
      setEntregas(d.entregas ?? []);
      setAgrupamento(d.agrupamento ?? null);
      setAtualizado(d.atualizado_em ?? null);
      setErro(null);
    } catch {
      setErro('A conexão falhou. Tente recarregar a página.');
    }
  }, [token]);

  const [ordem, setOrdem] = useState<OrdemDaTabela<Coluna>>(ORDEM_PADRAO);
  const [busca, setBusca] = useState('');
  /** O cartão aceso: o status que a tabela mostra. Nulo é tudo o que está
   *  vivo. Um clique acende, outro apaga, e o cartão Entregas desfaz. */
  const [recorte, setRecorte] = useState<string | null>(null);
  const recortar = (st: string) => setRecorte(r => (r === st ? null : st));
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
  // A de partida é "Todas": o retrato do projeto inteiro antes do recorte.
  const grupo = grupoEscolhido && grupos.includes(grupoEscolhido) ? grupoEscolhido : TODAS;
  const abas = grupos.length > 1 ? [TODAS, ...grupos] : [];
  const escolher = (g: string) => {
    setGrupoEscolhido(g);
    try { localStorage.setItem(`ve-grupo:${token}`, g); } catch { /* vale só nesta visita */ }
  };

  const doGrupo = useMemo(
    () => (entregas ?? []).filter(e => grupos.length < 2 || grupo === TODAS || (e.grupo || OUTROS) === grupo),
    [entregas, grupos, grupo],
  );

  if (erro) return <p className="ve-erro surge">{erro}</p>;
  if (!entregas) return <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>;
  if (!entregas.length) {
    return <p className="ve-erro surge">Este projeto ainda não tem entregas cadastradas.</p>;
  }

  // Os cartões contam pelo status da entrega, o mesmo do painel de dentro, e
  // somam o total: a cancelada entra na conta, mas sai da tabela, porque não
  // vai ser feita. Só aparece nela quem acende o cartão Canceladas.
  const doStatus = (st: string) => doGrupo.filter(e => STATUS_DO_CARTAO[st].includes(e.status)).length;
  const vivas = doGrupo.filter(e => e.status !== 'Cancelada');
  const canceladas = doGrupo.filter(e => e.status === 'Cancelada');
  // O número da linha é a posição na ordem da casa, e acompanha a entrega
  // quando outra coluna manda: "3" continua sendo a terceira prioridade. A
  // cancelada vem depois de todas as vivas.
  const posicao = new Map([...vivas, ...canceladas].map((e, i) => [e.id, i + 1]));
  // A base da tabela: as vivas, ou o status do cartão aceso.
  const base = recorte ? doGrupo.filter(e => STATUS_DO_CARTAO[recorte].includes(e.status)) : vivas;
  // A chave de cada coluna. Nulo é o que não existe (sem prazo, sem
  // prioridade, sem descrição) e vai para o fim nos dois sentidos.
  const chave: Record<Coluna, (e: Entrega) => string | number | null> = {
    num: e => posicao.get(e.id) ?? 0,
    titulo: e => e.titulo.toLocaleLowerCase('pt-BR'),
    descricao: e => e.descricao ? e.descricao.toLocaleLowerCase('pt-BR') : null,
    prioridade: e => e.prioridade ? posicaoDaPrioridade(e.prioridade) : null,
    progresso: e => e.progresso,
    status: e => { const i = FLUXO.indexOf(e.status); return i < 0 ? FLUXO.length : i; },
    prazo: e => e.prazo,
  };
  // A busca recorta só a tabela: os cartões e as abas continuam dizendo o
  // tamanho do grupo. Procura no título (onde mora o código, PRC-004), na
  // descrição, na empresa e na área, no status e na prioridade, sem acento.
  const q = semAcento(busca.trim());
  const achadas = !q ? base : base.filter(e => semAcento([
    e.titulo, e.descricao, e.grupo, e.detalhe, e.prioridade ?? '',
    (STATUS_DA_LINHA[e.status] ?? STATUS_DA_LINHA['Planejada']).rotulo,
  ].join(' ')).includes(q));
  const sinal = ordem.dir === 'asc' ? 1 : -1;
  const ordenadas = [...achadas].sort((a, b) => {
    const va = chave[ordem.col](a), vb = chave[ordem.col](b);
    if ((va == null) !== (vb == null)) return va == null ? 1 : -1;
    const comp = va == null || vb == null ? 0
      : typeof va === 'number' && typeof vb === 'number' ? va - vb
      : String(va).localeCompare(String(vb), 'pt-BR');
    return comp * sinal || (posicao.get(a.id) ?? 0) - (posicao.get(b.id) ?? 0);
  });
  const quantasEm = (g: string) => g === TODAS ? entregas.length : entregas.filter(e => (e.grupo || OUTROS) === g).length;
  // Em "Todas", as linhas se misturam: o nome do grupo vai sob o título, para
  // saber de quem é cada entrega.
  const misturadas = abas.length > 0 && grupo === TODAS;
  const detalheDe = (e: Entrega) => misturadas
    ? [e.grupo || OUTROS, e.detalhe].filter(Boolean).join(' · ')
    : e.detalhe;

  return (
    <div className="ve">
      {/* As abas dividem a largura entre si, sem ícone: o mesmo desenho em
          todas não dizia nada. O número ao lado é quantas entregas há ali. */}
      {abas.length > 0 && (
        <div className="ve-grupos" role="tablist" aria-label={PLURAL[agrupamento?.rotulo ?? 'Frente']}>
          {abas.map(g => (
            <button key={g} type="button" role="tab" aria-selected={g === grupo} title={g === TODAS ? 'Todas as entregas' : g}
              className={`ve-grupo${g === grupo ? ' ativo' : ''}`} onClick={() => escolher(g)}>
              <span className="ve-grupo-nome">{g === TODAS ? 'Todas' : g}</span>
              <span className="ve-grupo-conta">{quantasEm(g)}</span>
            </button>
          ))}
        </div>
      )}

      {/* A cabeça do grupo e os quatro números. A chave remonta a entrada ao
          trocar de aba, como uma lista que responde a um filtro. */}
      <div className="ve-cabeca lista-anima" key={`cabeca-${grupo}`}>
        <div className="ve-numeros">
          {/* Os cartões são o filtro mais rápido da tabela: um clique recorta,
              outro desfaz, e Entregas volta a mostrar tudo. */}
          <Numero icone={<IconClipboard size={18} />} valor={doGrupo.length} rotulo="Entregas"
            ativo={false} onClick={() => setRecorte(null)} />
          {([
            ['Planejada', 'Planejamento'], ['Em andamento', 'Fazendo'], ['Entregue', 'Entregues'],
            ['Validada', 'Validadas'], ['Cancelada', 'Canceladas'], ['Bloqueada', 'Bloqueadas'],
          ] as const).map(([st, rotulo]) => (
            <Numero key={st} status={st} valor={doStatus(st)} rotulo={rotulo}
              ativo={recorte === st} onClick={() => recortar(st)} />
          ))}
        </div>
      </div>

      <div className="chm-painel ve-painel">
        {/* A mesma busca da fila de chamados: Escape ou o X limpam. */}
        <div className="painel-principal-barra ve-barra">
          <label className="painel-busca painel-busca-larga">
            <IconSearch size={14} />
            <input value={busca} aria-label="Buscar entregas" placeholder="Buscar por código, título, empresa ou status"
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => { if (e.key === 'Escape') setBusca(''); }} />
            {busca && (
              <button type="button" className="painel-busca-limpar surge" aria-label="Limpar a busca" onClick={() => setBusca('')}>
                <IconX size={12} />
              </button>
            )}
          </label>
          {q && (
            <span className="ve-busca-conta surge">
              {ordenadas.length} de {base.length} {base.length === 1 ? 'entrega' : 'entregas'}
            </span>
          )}
        </div>
        <div className="ve-tabela-caixa">
          <table className="ve-tabela">
            <thead>
              <tr>
                <ThOrdem col="num" ordem={ordem} onOrdenar={ordenarPor}>#</ThOrdem>
                <ThOrdem col="titulo" ordem={ordem} onOrdenar={ordenarPor}>Entrega</ThOrdem>
                <ThOrdem col="descricao" ordem={ordem} onOrdenar={ordenarPor}>Descrição</ThOrdem>
                <ThOrdem col="prioridade" ordem={ordem} onOrdenar={ordenarPor}>Prioridade</ThOrdem>
                <ThOrdem col="progresso" ordem={ordem} onOrdenar={ordenarPor}>Progresso</ThOrdem>
                <ThOrdem col="status" ordem={ordem} onOrdenar={ordenarPor}>Status</ThOrdem>
                <ThOrdem col="prazo" ordem={ordem} onOrdenar={ordenarPor}>Entrega prevista</ThOrdem>
              </tr>
            </thead>
            {/* A chave é a assinatura do resultado e da ordem: trocar de aba ou
                de coluna remonta as linhas, e a entrada toca. */}
            <tbody className="lista-anima" key={`${ordem.col}-${ordem.dir}|${ordenadas.map(e => e.id).join(',')}`}>
              {ordenadas.map(e => {
                const st = STATUS_DA_LINHA[e.status] ?? STATUS_DA_LINHA['Planejada'];
                const Marco = ICONE_ENTREGA[st.marco];
                const Pi = e.prioridade ? ICONE_PRIORIDADE[e.prioridade] : null;
                const atrasada = !!e.prazo && !['Entregue', 'Validada'].includes(e.status) && e.prazo < new Date().toISOString().slice(0, 10);
                return (
                  <tr key={e.id}>
                    <td className="ve-col-num">{posicao.get(e.id)}</td>
                    <td className="ve-col-titulo">
                      <b>{e.titulo}</b>
                      {detalheDe(e) && <small>{detalheDe(e)}</small>}
                    </td>
                    <td className="ve-col-descricao">
                      {e.descricao ? <span title={e.descricao}>{e.descricao}</span> : <span className="ve-vazio">Sem descrição</span>}
                    </td>
                    <td>
                      {e.prioridade && Pi
                        ? <span className={`ve-prioridade p-${e.prioridade.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}`}><Pi size={13} /> {e.prioridade}</span>
                        : <span className="ve-vazio">-</span>}
                    </td>
                    <td>
                      <div className="ve-progresso" title={`${e.tarefas.feitas} de ${e.tarefas.total} tarefas concluídas`}>
                        <span className="ve-progresso-trilho"><i style={{ width: `${e.progresso}%` }} /></span>
                        <span className="ve-progresso-valor">{e.progresso}%</span>
                      </div>
                    </td>
                    <td>
                      <span className="ve-status" style={{ '--mc': COR_ENTREGA[st.marco] } as CSSProperties}>
                        <Marco size={14} /> {st.rotulo}
                      </span>
                    </td>
                    <td className={`ve-col-prazo${atrasada ? ' atrasada' : ''}`}>
                      {e.prazo ? <><IconCalendario size={14} /> {dia(e.prazo)}</> : <span className="ve-vazio">A definir</span>}
                    </td>
                  </tr>
                );
              })}
              {!ordenadas.length && (
                <tr className="ve-sem-resultado">
                  <td colSpan={7}>
                    {q ? <>Nenhuma entrega encontrada para "{busca.trim()}".</> : 'Nenhuma entrega com esse status aqui.'}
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
    </div>
  );
}

/** Um cartão de número. Com `status`, ele leva o marco e a cor daquela etapa
 *  de entrega, os mesmos da lista de entregas do portal (`etapasEntrega`). */
function Numero({ icone, status, valor, rotulo, ativo, onClick }: {
  icone?: ReactNode; status?: string; valor: number; rotulo: string;
  ativo: boolean; onClick: () => void;
}) {
  const Marco = status ? ICONE_ENTREGA[status] : null;
  return (
    <button type="button" className={`painel-numero ve-numero chm-numero-cartao${ativo ? ' ativo' : ''}`}
      aria-pressed={ativo} onClick={onClick}>
      {Marco ? (
        <span className="marco-bolha ve-numero-marco" style={{ '--mc': COR_ENTREGA[status!] } as CSSProperties}>
          <Marco size={14} />
        </span>
      ) : <span className="ve-numero-icone">{icone}</span>}
      <span className="painel-numero-valor"><ContaAnimada valor={valor} /></span>
      <span className="painel-numero-rotulo">{rotulo}</span>
    </button>
  );
}

