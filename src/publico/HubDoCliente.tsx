// ─────────────────────────────────────────────────────────────────────────────
//  O hub do cliente: a entrada por e-mail, o quadro só de ler e a lista de
//  projetos de quem entrou (`/cliente`).
//
//  O cliente não é usuário do portal. Ele entra com o e-mail que a casa
//  cadastrou na ficha do projeto e um código de seis dígitos que chega nele, e
//  a sessão que nasce daí vale só para o hub (`x-cliente-sessao`). Quem decide
//  o que ele vê é o servidor (`api/_hub-cliente.ts`): esta tela só desenha o
//  que chegou, e o que não pode ser visto nem chega.
//
//  Como o painel de chamados, mora fora de `src/admin` e nada daqui importa de
//  lá: quem abre o hub não baixa o código do portal.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAgrupar, IconAjustes, IconAlert, IconChamado, IconChevronRight, IconInbox, IconOrdenar, IconRecentes,
  IconSearch, IconSpinner, IconUser, IconX,
} from '../components/icons';
import FilterDropdown from '../components/FilterDropdown';
import { FiltrosDoPainel } from '../components/FiltrosDoPainel';
import FiltroPeriodo, { dentroDoPeriodo } from '../components/FiltroPeriodo';
import { SeletorLista } from '../components/SeletorLista';
import { ContaAnimada } from '../components/ContaAnimada';
import { SkeletonCards, SkeletonTabela } from '../components/Skeleton';
import { Prazo, Prioridade } from '../components/MarcasDoCartao';
import { PRIORIDADES, PRIORIDADE_PADRAO, posicaoDaPrioridade } from '../lib/prioridades';
import { contemTermo } from '../lib/texto';
import { dia } from '../lib/datas';
import { marcaDoCliente } from '../lib/marcas';
import { useMarcas } from '../lib/useMarcas';

// ── A sessão ────────────────────────────────────────────────────────────────
//  Uma só para todos os projetos do mesmo e-mail, e separada da do portal de
//  dentro (`dux_admin_token`): são portas diferentes.
const CHAVE_SESSAO = 'sheep_cliente_sessao';

export function sessaoDoCliente(): string | null {
  try { return localStorage.getItem(CHAVE_SESSAO); } catch { return null; }
}
function gravarSessao(token: string) {
  try { localStorage.setItem(CHAVE_SESSAO, token); } catch { /* sem armazenamento: vale até fechar a aba */ }
}
function apagarSessao() {
  try { localStorage.removeItem(CHAVE_SESSAO); } catch { /* nada a apagar */ }
}

/** O `fetch` do cliente: com a sessão no cabeçalho, quando houver. */
export function buscarComSessao(url: string, init: RequestInit = {}): Promise<Response> {
  const sessao = sessaoDoCliente();
  return fetch(url, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(sessao ? { 'x-cliente-sessao': sessao } : {}) },
  });
}

const HUB = '/api/projeto-publico?modo=hub';

export interface ProjetoDoHub { token: string; nome: string; cliente: string | null }

// ── A entrada ───────────────────────────────────────────────────────────────
/**
 * O e-mail e depois o código, no mesmo cartão. A segunda etapa troca a
 * primeira no lugar (`.troca`), sem pular de posição. O código vale dez
 * minutos; pedir outro mata o anterior.
 */
export function EntradaDoCliente({ projeto, onEntrou }: {
  /** O projeto do link, quando a pessoa veio por ele: o cartão diz onde ela
   *  está entrando. Sem ele, é a entrada geral do hub. */
  projeto?: { nome: string; cliente: string | null } | null;
  onEntrou: (r: { email: string; projetos: ProjetoDoHub[] }) => void;
}) {
  const [etapa, setEtapa] = useState<'email' | 'codigo'>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const campoCodigo = useRef<HTMLInputElement>(null);
  const campoEmail = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (etapa === 'codigo' ? campoCodigo : campoEmail).current?.focus();
  }, [etapa]);

  async function pedirCodigo() {
    const limpo = email.trim();
    if (!/^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$/.test(limpo)) { setErro('Confira o e-mail.'); return; }
    setIndo(true);
    setErro(null);
    try {
      const r = await fetch(`${HUB}&acao=codigo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: limpo }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível mandar o código. Tente de novo.'); return; }
      setAviso(`Se ${limpo} tiver acesso, o código chega em instantes. Ele vale ${d?.minutos ?? 10} minutos.`);
      setCodigo('');
      setEtapa('codigo');
    } catch {
      setErro('A conexão falhou. Tente de novo.');
    } finally {
      setIndo(false);
    }
  }

  async function entrar(valor = codigo) {
    const digitos = valor.replace(/\D/g, '');
    if (digitos.length !== 6) { setErro('Digite os seis dígitos do código.'); return; }
    setIndo(true);
    setErro(null);
    try {
      const r = await fetch(`${HUB}&acao=entrar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), codigo: digitos }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setErro(d?.error ?? 'Não foi possível entrar. Tente de novo.');
        if (d?.vencido) setCodigo('');
        return;
      }
      gravarSessao(String(d.sessao));
      onEntrou({ email: String(d.email), projetos: (d.projetos ?? []) as ProjetoDoHub[] });
    } catch {
      setErro('A conexão falhou. Tente de novo.');
    } finally {
      setIndo(false);
    }
  }

  return (
    <section className="hub-entrada surge" aria-label="Entrar no acompanhamento">
      <p className="hub-entrada-rotulo">Acompanhamento do projeto</p>
      <h2 className="hub-entrada-titulo">{projeto?.nome ?? 'Entre com o seu e-mail'}</h2>
      <div className="troca" key={etapa}>
        {etapa === 'email' ? (
          <form className="hub-entrada-form" onSubmit={e => { e.preventDefault(); void pedirCodigo(); }}>
            <p className="hub-entrada-texto">
              Use o e-mail que a Sheep cadastrou para você. Mandamos um código de acesso para ele, sem senha.
            </p>
            <label className="form-label" htmlFor="hub-email">Seu e-mail</label>
            <input ref={campoEmail} id="hub-email" className="form-input" type="email" autoComplete="email"
              inputMode="email" value={email} placeholder="nome@empresa.com.br"
              onChange={e => { setEmail(e.target.value); setErro(null); }} />
            <button type="submit" className="btn btn-primary hub-entrada-botao" disabled={indo || !email.trim()}>
              {indo && <IconSpinner size={13} />} Receber código
            </button>
          </form>
        ) : (
          <form className="hub-entrada-form" onSubmit={e => { e.preventDefault(); void entrar(); }}>
            {aviso && <p className="hub-entrada-texto">{aviso}</p>}
            <label className="form-label" htmlFor="hub-codigo">Código de acesso</label>
            <input ref={campoCodigo} id="hub-codigo" className="form-input hub-codigo" inputMode="numeric"
              autoComplete="one-time-code" maxLength={6} value={codigo} placeholder="000000"
              onChange={e => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCodigo(v);
                setErro(null);
                // Os seis dígitos completos já entram: colar o código do
                // e-mail é o gesto mais comum, e o botão ali seria um passo a mais.
                if (v.length === 6 && !indo) void entrar(v);
              }} />
            <button type="submit" className="btn btn-primary hub-entrada-botao" disabled={indo || codigo.length !== 6}>
              {indo && <IconSpinner size={13} />} Entrar
            </button>
            <div className="hub-entrada-links">
              <button type="button" className="admin-toolbar-limpar" disabled={indo}
                onClick={() => { setEtapa('email'); setErro(null); }}>Trocar e-mail</button>
              <button type="button" className="admin-toolbar-limpar" disabled={indo}
                onClick={() => void pedirCodigo()}>Mandar outro código</button>
            </div>
          </form>
        )}
      </div>
      {erro && <p className="hub-entrada-erro surge" role="alert"><IconAlert size={13} /> {erro}</p>}
    </section>
  );
}

// ── O quadro ────────────────────────────────────────────────────────────────
//  No molde da tela de Tarefas de dentro: a mesma barra (busca, atalhos, "Todos
//  os filtros", agrupar e ordenar), as mesmas colunas e o mesmo card, nas
//  visões Quadro e Lista. O que é do time e não do cliente não chega aqui: o
//  servidor já corta (`api/_hub-cliente.ts`), e a tela só desenha o que veio.
interface CardDoQuadro {
  titulo: string;
  etapa: string;
  prazo: string | null;
  prioridade: string | null;
  /** O dia em que nasceu, para "Recentes". */
  criado: string | null;
  responsaveis: { nome: string; foto_url: string | null }[];
  /** O número do chamado, quando o card veio de um. Só esses abrem. */
  chamado: number | null;
  /** O chamado foi aberto por quem entrou. */
  meu?: boolean;
}
interface EtapaDoCliente { nome: string; cor: string; concluida: boolean; recolhida?: boolean }
interface DadosDoQuadro {
  etapas: EtapaDoCliente[];
  cards: CardDoQuadro[];
}

export type VisaoDoQuadro = 'quadro' | 'lista';

const ATUALIZAR_MS = 60_000;

const AGRUPAMENTOS_DO_QUADRO = [
  { valor: 'etapa', label: 'Etapa' },
  { valor: 'responsavel', label: 'Responsável' },
  { valor: 'prioridade', label: 'Prioridade' },
] as const;
const ORDENS_DO_QUADRO = [
  { valor: 'prioridade', label: 'Prioridade' },
  { valor: 'prazo', label: 'Prazo' },
  { valor: 'titulo', label: 'Título' },
] as const;
const ORIGENS = [
  { value: 'chamado', label: 'Chamados' },
  { value: 'time', label: 'Do time' },
];
const SEM_RESPONSAVEL = 'Sem responsável';
const COR_NEUTRA = 'var(--gray2)';

const iniciaisDe = (nome: string) => nome.trim().split(/\s+/).filter(Boolean)
  .map((p, i, l) => (i === 0 || i === l.length - 1 ? p[0] : '')).join('').toUpperCase().slice(0, 2) || '?';

/** O rosto de quem é da casa: a foto, ou as iniciais no amarelo da marca. */
export function Rosto({ nome, foto, tamanho = 22 }: { nome: string; foto: string | null; tamanho?: number }) {
  const [falhou, setFalhou] = useState(false);
  const medida = { width: tamanho, height: tamanho };
  if (foto && !falhou) {
    return <img className="hub-rosto" src={foto} alt="" title={nome} referrerPolicy="no-referrer" loading="lazy"
      decoding="async" style={medida} onError={() => setFalhou(true)} />;
  }
  return (
    <span className="hub-rosto hub-rosto-vazio" title={nome} aria-hidden="true"
      style={{ ...medida, fontSize: Math.round(tamanho * 0.43) }}>{iniciaisDe(nome)}</span>
  );
}

/** A pilha de rostos do card, a mesma do card de dentro (`tarefa-donos`). */
function DonosDoCard({ pessoas, tamanho = 20 }: { pessoas: { nome: string; foto_url: string | null }[]; tamanho?: number }) {
  if (pessoas.length === 0) return null;
  const mostrados = pessoas.slice(0, 3);
  const sobra = pessoas.length - mostrados.length;
  return (
    <span className="tarefa-donos" title={pessoas.map(p => p.nome).join(', ')} style={{ ['--cara' as string]: `${tamanho}px` }}>
      {mostrados.map(p => <span key={p.nome}><Rosto nome={p.nome} foto={p.foto_url} tamanho={tamanho} /></span>)}
      {sobra > 0 && <span className="tarefa-donos-mais" style={{ width: tamanho, height: tamanho }}>+{sobra}</span>}
    </span>
  );
}

/** As caras da equipe, uma sobre a outra, como na faixa da tela de Tarefas. */
export function FileiraDeRostos({ pessoas }: { pessoas: { nome: string; foto_url: string | null }[] }) {
  const mostra = pessoas.slice(0, 4);
  const resto = pessoas.length - mostra.length;
  return (
    <span className="fileira-caras" style={{ ['--cara' as string]: '22px' }}>
      {mostra.map(p => <span key={p.nome} className="fileira-cara"><Rosto nome={p.nome} foto={p.foto_url} /></span>)}
      {resto > 0 && <span className="fileira-cara fileira-mais">+{resto}</span>}
    </span>
  );
}

/** O primeiro nome e o último, como no card de dentro. */
const nomeCurto = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return p.length <= 1 ? (p[0] ?? '') : `${p[0]} ${p[p.length - 1]}`;
};

/** Um bloco da tela: a coluna do quadro, a seção da lista. */
interface GrupoDoQuadro {
  chave: string;
  rotulo: string;
  cor: string;
  recolhida: boolean;
  cards: CardDoQuadro[];
}

/** Carência antes de uma coluna recolhida voltar a recolher, e tempo parado em
 *  cima antes de ela abrir: os mesmos da tela de Tarefas. */
const RECOLHER_APOS_MS = 2000;
const INTENCAO_MS = 200;

/** O card, no desenho do card de tarefa de dentro. O de chamado abre o chamado
 *  na aba ao lado; o do time não abre: dele só chega o que está no card. */
function CartaoDoCliente({ c, concluida, onAbrirChamado }: {
  c: CardDoQuadro;
  concluida: boolean;
  onAbrirChamado: (numero: number) => void;
}) {
  const abre = c.chamado != null;
  const abrir = () => { if (c.chamado != null) onAbrirChamado(c.chamado); };
  return (
    <div className={`kanban-card tarefa-cartao hub-cartao${concluida ? ' concluida' : ''}${abre ? ' hub-cartao-abre' : ''}`}
      {...(abre ? {
        role: 'button', tabIndex: 0, onClick: abrir,
        onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } },
        'aria-label': `Abrir o chamado ${c.chamado}: ${c.titulo}`,
      } : {})}>
      <div className="tarefa-cartao-topo">
        <Prioridade valor={c.prioridade} />
        {abre && <span className="tarefa-cartao-chave hub-cartao-chamado"><IconChamado size={11} /> Chamado #{c.chamado}</span>}
      </div>
      <p className="tarefa-cartao-titulo">{c.titulo}</p>
      <div className="tarefa-cartao-rodape">
        <DonosDoCard pessoas={c.responsaveis} />
        {c.responsaveis.length === 1 && <span className="tarefa-cartao-dono">{nomeCurto(c.responsaveis[0].nome)}</span>}
        <span className="tarefa-cartao-prazo"><Prazo iso={c.prazo} concluida={concluida} /></span>
      </div>
    </div>
  );
}

/** Uma coluna, no comportamento da tela de Tarefas: vazia (ou etapa pontual)
 *  ela recolhe numa faixa, e abre com o mouse parado em cima. */
function ColunaDoCliente({ grupo, fecha, onAbrirChamado }: {
  grupo: GrupoDoQuadro;
  fecha: (etapa: string) => boolean;
  onAbrirChamado: (n: number) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const corpo = useRef<HTMLDivElement>(null);
  const [noFim, setNoFim] = useState(true);
  const conferirFim = useCallback(() => {
    const el = corpo.current;
    if (el) setNoFim(el.scrollTop + el.clientHeight >= el.scrollHeight - 2);
  }, []);
  useEffect(conferirFim, [conferirFim, grupo.cards.length, aberta]);
  const abrirTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fecharTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limpar = () => {
    if (abrirTimer.current) clearTimeout(abrirTimer.current);
    if (fecharTimer.current) clearTimeout(fecharTimer.current);
    abrirTimer.current = null; fecharTimer.current = null;
  };
  useEffect(() => limpar, []);
  const recolhivel = grupo.cards.length === 0 || grupo.recolhida;
  const entrou = () => {
    if (fecharTimer.current) { clearTimeout(fecharTimer.current); fecharTimer.current = null; }
    if (aberta) return;
    abrirTimer.current = setTimeout(() => setAberta(true), INTENCAO_MS);
  };
  const saiu = () => {
    if (abrirTimer.current) { clearTimeout(abrirTimer.current); abrirTimer.current = null; }
    fecharTimer.current = setTimeout(() => setAberta(false), RECOLHER_APOS_MS);
  };
  const classes = ['kanban-column', recolhivel ? 'kanban-column-collapsible' : '', recolhivel && aberta ? 'is-open' : '']
    .filter(Boolean).join(' ');
  return (
    <div className={classes} style={{ ['--col-color' as string]: grupo.cor }}
      {...(recolhivel ? { onMouseEnter: entrou, onMouseLeave: saiu } : {})}>
      {recolhivel && (
        <div className="kanban-rail" aria-hidden="true">
          <span className="kanban-dot" style={{ background: grupo.cor }} />
          {grupo.cards.length > 0 && <span className="kanban-rail-count">{grupo.cards.length}</span>}
        </div>
      )}
      <div className="kanban-column-header">
        <div className="kanban-column-title">
          <span className="kanban-dot" style={{ background: grupo.cor }} />
          {grupo.rotulo}
        </div>
        <span className="kanban-conta-bolha"><ContaAnimada valor={grupo.cards.length} /></span>
      </div>
      {/* A chave é a assinatura do que a coluna mostra: o filtro que muda o
          resultado remonta os cards e a entrada toca; a atualização de fundo
          que não muda nada não reanima. */}
      <div ref={corpo} onScroll={conferirFim} className={`kanban-column-body lista-anima${noFim ? ' no-fim' : ''}`}
        key={grupo.cards.map(c => c.chamado ?? c.titulo).join('|')}>
        {grupo.cards.map((c, i) => (
          <CartaoDoCliente key={c.chamado != null ? `c${c.chamado}` : `t${i}-${c.titulo}`} c={c}
            concluida={fecha(c.etapa)} onAbrirChamado={onAbrirChamado} />
        ))}
        {grupo.cards.length === 0 && <div className="kanban-empty-slot">Nada aqui</div>}
      </div>
    </div>
  );
}

/** A visão em lista, a mesma da tela de Tarefas, sem o que é do time. */
function ListaDoCliente({ grupos, fecha, corDaEtapa, onAbrirChamado }: {
  grupos: GrupoDoQuadro[];
  fecha: (etapa: string) => boolean;
  corDaEtapa: (etapa: string) => string;
  onAbrirChamado: (n: number) => void;
}) {
  const cheios = grupos.filter(g => g.cards.length > 0);
  return (
    <div className="backlog hub-lista">
      {cheios.map(grupo => (
        <section key={grupo.chave} className="backlog-grupo">
          <div className="backlog-grupo-cabeca">
            <span className="backlog-grupo-selo" style={{ ['--cor' as string]: grupo.cor }}>
              <span className="kanban-dot" style={{ background: grupo.cor }} />
            </span>
            <span className="backlog-grupo-nome">{grupo.rotulo}</span>
            <span className="backlog-grupo-qtd">
              (<ContaAnimada valor={grupo.cards.length} /> {grupo.cards.length === 1 ? 'item' : 'itens'})
            </span>
          </div>
          <div className="backlog-colunas" aria-hidden="true">
            <span /><span>Título</span><span>Origem</span><span>Equipe</span><span>Prazo</span><span>Prioridade</span><span />
          </div>
          <div className="lista-anima" key={grupo.cards.map(c => c.chamado ?? c.titulo).join('|')}>
            {grupo.cards.map((c, i) => {
              const abre = c.chamado != null;
              const abrir = () => { if (c.chamado != null) onAbrirChamado(c.chamado); };
              const concluida = fecha(c.etapa);
              return (
                <div key={abre ? `c${c.chamado}` : `t${i}-${c.titulo}`}
                  className={`backlog-linha${concluida ? ' concluida' : ''}${abre ? '' : ' hub-linha-fixa'}`}
                  {...(abre ? {
                    role: 'button', tabIndex: 0, onClick: abrir,
                    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); abrir(); } },
                  } : {})}>
                  <span className="backlog-linha-marca">
                    <span className="kanban-dot" title={c.etapa} style={{ background: corDaEtapa(c.etapa) }} />
                  </span>
                  <span className="backlog-linha-titulo">
                    <span className="backlog-linha-texto">{c.titulo}</span>
                  </span>
                  <span className="backlog-linha-sub">{abre ? `Chamado #${c.chamado}` : 'Do time'}</span>
                  <span><DonosDoCard pessoas={c.responsaveis} /></span>
                  <span><Prazo iso={c.prazo} concluida={concluida} /></span>
                  <span className="backlog-linha-prio">
                    <Prioridade valor={c.prioridade} />
                    {c.prioridade ?? PRIORIDADE_PADRAO}
                  </span>
                  <span />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** O dia de hoje, no fuso de quem olha, no formato do prazo. */
function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** O resumo do quadro, para a faixa do alto. */
export interface ResumoDoQuadro { abertos: number; atrasados: number }

/**
 * O quadro do projeto, só de ler, nas visões Quadro e Lista. As colunas são as
 * etapas do time (ou quem cuida, ou a prioridade); o card de chamado abre o
 * chamado na outra aba, e o card do time não abre.
 */
export function QuadroDoCliente({ token, visao, onAbrirChamado, onSemAcesso, onResumo }: {
  token: string;
  visao: VisaoDoQuadro;
  onAbrirChamado: (numero: number) => void;
  /** A sessão caiu ou o acesso saiu da ficha: volta para a entrada. */
  onSemAcesso: () => void;
  /** O que está aberto e atrasado, para a faixa do alto. */
  onResumo?: (r: ResumoDoQuadro) => void;
}) {
  const [dados, setDados] = useState<DadosDoQuadro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [soMeus, setSoMeus] = useState(false);
  const [recentes, setRecentes] = useState(false);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [fEtapa, setFEtapa] = useState<string[]>([]);
  const [fQuem, setFQuem] = useState<string[]>([]);
  const [fOrigem, setFOrigem] = useState<string[]>([]);
  const [fPrioridade, setFPrioridade] = useState<string[]>([]);
  const [fPrazo, setFPrazo] = useState<{ de: string; ate: string }>({ de: '', ate: '' });
  const [agrupamento, setAgrupamento] = useState<string>('etapa');
  const [ordem, setOrdem] = useState<string>('prioridade');

  const carregar = useCallback(async () => {
    try {
      const r = await buscarComSessao(`${HUB}&acao=quadro&token=${encodeURIComponent(token)}`);
      const d = await r.json().catch(() => null);
      if (r.status === 401 || r.status === 404) { onSemAcesso(); return; }
      if (!r.ok) { setErro(d?.error ?? 'Não foi possível abrir o quadro.'); return; }
      setDados(d as DadosDoQuadro);
      setErro(null);
    } catch {
      setErro('A conexão falhou. Tente recarregar a página.');
    }
  }, [token, onSemAcesso]);

  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const t = window.setInterval(() => { if (!document.hidden) void carregar(); }, ATUALIZAR_MS);
    const aoVoltar = () => { if (!document.hidden) void carregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar); };
  }, [carregar]);

  const hoje = hojeIso();
  const fecha = useMemo(() => {
    const concluidas = new Set((dados?.etapas ?? []).filter(e => e.concluida).map(e => e.nome));
    return (etapa: string) => concluidas.has(etapa);
  }, [dados?.etapas]);
  const corDaEtapa = useMemo(() => {
    const cores = new Map((dados?.etapas ?? []).map(e => [e.nome, e.cor]));
    return (etapa: string) => cores.get(etapa) ?? COR_NEUTRA;
  }, [dados?.etapas]);

  // O resumo da faixa: o que ainda está na mesa, e quanto disso passou do prazo.
  useEffect(() => {
    if (!dados || !onResumo) return;
    const abertos = dados.cards.filter(c => !fecha(c.etapa));
    onResumo({ abertos: abertos.length, atrasados: abertos.filter(c => !!c.prazo && c.prazo < hoje).length });
  }, [dados, fecha, hoje, onResumo]);

  const opcoes = useMemo(() => {
    const nomes = new Set<string>();
    for (const c of dados?.cards ?? []) for (const p of c.responsaveis) nomes.add(p.nome);
    return {
      etapa: (dados?.etapas ?? []).map(e => ({ value: e.nome, label: e.nome })),
      quem: [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR')).map(n => ({ value: n, label: n })),
      prioridade: PRIORIDADES.map(p => ({ value: p, label: p })),
    };
  }, [dados]);

  const temFiltro = fEtapa.length > 0 || fQuem.length > 0 || fOrigem.length > 0 || fPrioridade.length > 0
    || !!fPrazo.de || !!fPrazo.ate;
  const contagemDeFiltros = [fEtapa.length, fQuem.length, fOrigem.length, fPrioridade.length, fPrazo.de || fPrazo.ate ? 1 : 0]
    .filter(n => n > 0).length;
  const filtrando = temFiltro || !!busca.trim() || soMeus;
  const limparFiltros = () => {
    setFEtapa([]); setFQuem([]); setFOrigem([]); setFPrioridade([]); setFPrazo({ de: '', ate: '' });
    setBusca(''); setSoMeus(false);
  };

  const filtrados = useMemo(() => (dados?.cards ?? []).filter(c => {
    if (busca.trim() && !contemTermo(c.titulo, busca) && !(c.chamado != null && contemTermo(`#${c.chamado}`, busca))) return false;
    if (soMeus && !c.meu) return false;
    if (fEtapa.length && !fEtapa.includes(c.etapa)) return false;
    if (fQuem.length && !c.responsaveis.some(p => fQuem.includes(p.nome))) return false;
    if (fOrigem.length && !fOrigem.includes(c.chamado != null ? 'chamado' : 'time')) return false;
    if (fPrioridade.length && !fPrioridade.includes(c.prioridade ?? PRIORIDADE_PADRAO)) return false;
    if ((fPrazo.de || fPrazo.ate) && !dentroDoPeriodo(c.prazo, fPrazo.de, fPrazo.ate)) return false;
    return true;
  }), [dados?.cards, busca, soMeus, fEtapa, fQuem, fOrigem, fPrioridade, fPrazo]);

  const ordenados = useMemo(() => {
    const lista = [...filtrados];
    if (recentes) return lista.sort((a, b) => String(b.criado ?? '').localeCompare(String(a.criado ?? '')));
    const semPrazo = '9999-12-31';
    if (ordem === 'prazo') return lista.sort((a, b) => (a.prazo ?? semPrazo).localeCompare(b.prazo ?? semPrazo));
    if (ordem === 'titulo') return lista.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    // Prioridade, e o prazo desempata, como na tela de dentro.
    return lista.sort((a, b) => posicaoDaPrioridade(a.prioridade ?? PRIORIDADE_PADRAO) - posicaoDaPrioridade(b.prioridade ?? PRIORIDADE_PADRAO)
      || (a.prazo ?? semPrazo).localeCompare(b.prazo ?? semPrazo));
  }, [filtrados, recentes, ordem]);

  const grupos = useMemo((): GrupoDoQuadro[] => {
    const etapas = dados?.etapas ?? [];
    if (agrupamento === 'responsavel') {
      const nomes = opcoes.quem.map(o => o.value);
      const lista: GrupoDoQuadro[] = nomes.map(n => ({
        chave: n, rotulo: n, cor: COR_NEUTRA, recolhida: false,
        cards: ordenados.filter(c => c.responsaveis.some(p => p.nome === n)),
      }));
      const sem = ordenados.filter(c => c.responsaveis.length === 0);
      if (sem.length) lista.push({ chave: SEM_RESPONSAVEL, rotulo: SEM_RESPONSAVEL, cor: COR_NEUTRA, recolhida: false, cards: sem });
      // O card riscado e o prazo que não cobra seguem a etapa de cada card.
      return lista;
    }
    if (agrupamento === 'prioridade') {
      return PRIORIDADES.map(p => ({
        chave: p, rotulo: p, cor: COR_NEUTRA, recolhida: false,
        cards: ordenados.filter(c => (c.prioridade ?? PRIORIDADE_PADRAO) === p),
      }));
    }
    return etapas.map(e => ({
      chave: e.nome, rotulo: e.nome, cor: e.cor, recolhida: !!e.recolhida,
      cards: ordenados.filter(c => c.etapa === e.nome),
    }));
  }, [dados?.etapas, agrupamento, ordenados, opcoes.quem]);

  if (erro && !dados) return <p className="ff-vazio ff-erro"><IconAlert size={13} /> {erro}</p>;

  return (
    <>
      {/* A busca à vista e os atalhos na mesma linha; os filtros finos ficam
          atrás de "Todos os filtros", como na tela de Tarefas. */}
      <div className="painel-principal-barra">
        <label className="painel-busca painel-busca-larga">
          <IconSearch size={14} />
          <input value={busca} aria-label="Buscar no quadro" placeholder="Buscar pelo título ou nº do chamado"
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
            onClick={() => setSoMeus(v => !v)} title="Os chamados que você abriu">
            <IconUser size={15} />
            Meus chamados
          </button>
          <button type="button" className={`botao-fantasma${recentes ? ' ativo' : ''}`} aria-pressed={recentes}
            onClick={() => setRecentes(v => !v)}>
            <IconRecentes size={15} />
            Recentes
          </button>
          <button type="button" className={`botao-fantasma${filtrosAbertos || contagemDeFiltros ? ' ativo' : ''}`}
            aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos(v => !v)}>
            <IconAjustes size={15} />
            Todos os filtros
            {contagemDeFiltros > 0 && <span className="botao-fantasma-conta surge">{contagemDeFiltros}</span>}
          </button>
          <span className="painel-principal-divisor" aria-hidden="true" />
          <SeletorLista valor={agrupamento} onChange={setAgrupamento} opcoes={AGRUPAMENTOS_DO_QUADRO}
            icone={IconAgrupar} rotulo="Agrupar" />
          <SeletorLista valor={ordem} onChange={v => { setOrdem(v); setRecentes(false); }} opcoes={ORDENS_DO_QUADRO}
            icone={IconOrdenar} rotulo="Ordenar" />
        </div>
      </div>

      <FiltrosDoPainel aberto={filtrosAbertos} onFechar={() => setFiltrosAbertos(false)}
        temFiltro={temFiltro} onLimpar={limparFiltros} total={filtrados.length} singular="item" plural="itens">
        <FilterDropdown label="Etapa" values={fEtapa} options={opcoes.etapa} onChange={setFEtapa} />
        <FilterDropdown label="Responsável" values={fQuem} options={opcoes.quem} onChange={setFQuem} />
        <FilterDropdown label="Origem" values={fOrigem} options={ORIGENS} onChange={setFOrigem} />
        <FilterDropdown label="Prioridade" values={fPrioridade} options={opcoes.prioridade} onChange={setFPrioridade} />
        <FiltroPeriodo label="Prazo" de={fPrazo.de} ate={fPrazo.ate} onChange={(de, ate) => setFPrazo({ de, ate })} />
      </FiltrosDoPainel>

      <div className={`painel-principal-corpo visao-${visao} troca`} key={visao}>
        {!dados ? (
          visao === 'quadro' ? <SkeletonCards cards={8} /> : <SkeletonTabela linhas={7} colunas={[1, 4, 2, 2, 2, 2, 1]} />
        ) : filtrados.length === 0 ? (
          <div className="admin-empty">
            <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={34} /></p>
            <p>{filtrando ? 'Nada para esse filtro' : 'Nada no quadro ainda'}</p>
            {filtrando && (
              <button type="button" className="admin-toolbar-limpar" style={{ marginTop: 10 }} onClick={limparFiltros}>
                Limpar filtros
              </button>
            )}
          </div>
        ) : visao === 'quadro' ? (
          <>
            <p className="quadro-titulo">
              Todo o quadro
              <span>(<ContaAnimada valor={filtrados.length} /> {filtrados.length === 1 ? 'item' : 'itens'})</span>
            </p>
            <div className="kanban-board">
              {grupos.map(g => (
                <ColunaDoCliente key={g.chave} grupo={g} fecha={fecha} onAbrirChamado={onAbrirChamado} />
              ))}
            </div>
          </>
        ) : (
          <ListaDoCliente grupos={grupos} fecha={fecha} corDaEtapa={corDaEtapa} onAbrirChamado={onAbrirChamado} />
        )}
      </div>
    </>
  );
}

// ── /cliente ────────────────────────────────────────────────────────────────
/**
 * A entrada geral do hub: o endereço que serve para qualquer projeto. Sem
 * sessão, pede o e-mail; com ela, mostra os projetos daquele e-mail, e com um
 * só vai direto para ele.
 */
export default function PortalDoCliente() {
  // Pinta de novo quando chega a logo que o cliente ganhou pelo portal.
  useMarcas();
  const [estado, setEstado] = useState<
    { fase: 'conferindo' } | { fase: 'entrada' } | { fase: 'lista'; email: string; projetos: ProjetoDoHub[] }
  >({ fase: sessaoDoCliente() ? 'conferindo' : 'entrada' });

  const abrir = (p: ProjetoDoHub) => { window.location.href = `/chamados/${p.token}`; };
  const mostrar = useCallback((email: string, projetos: ProjetoDoHub[], direto: boolean) => {
    if (direto && projetos.length === 1) { abrir(projetos[0]); return; }
    setEstado({ fase: 'lista', email, projetos });
  }, []);

  useEffect(() => {
    document.title = 'Acompanhamento | Sheep Technology';
    if (estado.fase !== 'conferindo') return;
    buscarComSessao(`${HUB}&acao=projetos`).then(async r => {
      const d = await r.json().catch(() => null);
      if (!r.ok) { apagarSessao(); setEstado({ fase: 'entrada' }); return; }
      mostrar(String(d.email), (d.projetos ?? []) as ProjetoDoHub[], true);
    }).catch(() => setEstado({ fase: 'entrada' }));
  }, [estado.fase, mostrar]);

  return (
    <div className="chm-pagina">
      <div className="chm-centro hub-centro-entrada">
        <img src="/logo-sheep.png" alt="Sheep Technology" className="brand-logo hub-logo" />
        {estado.fase === 'conferindo' && <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>}
        {estado.fase === 'entrada' && <EntradaDoCliente onEntrou={r => mostrar(r.email, r.projetos, true)} />}
        {estado.fase === 'lista' && (
          <section className="hub-entrada surge" aria-label="Seus projetos">
            <p className="hub-entrada-rotulo">Acompanhamento</p>
            <h2 className="hub-entrada-titulo">Seus projetos</h2>
            {estado.projetos.length === 0 ? (
              <p className="hub-entrada-texto">Este e-mail não tem mais acesso a nenhum projeto.</p>
            ) : (
              <ul className="hub-projetos lista-anima">
                {estado.projetos.map(p => {
                  const marca = marcaDoCliente(p.cliente);
                  return (
                    <li key={p.token}>
                      <button type="button" className="hub-projeto" onClick={() => abrir(p)}>
                        <span className="hub-projeto-textos">
                          <strong>{p.nome}</strong>
                          {p.cliente && <span>{marca?.nome ?? p.cliente}</span>}
                        </span>
                        <IconChevronRight size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
