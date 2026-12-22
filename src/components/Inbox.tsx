// ─────────────────────────────────────────────────────────────────────────────
//  O inbox do topo.
//
//  Três coisas chegam ao portal sem que ninguém aqui dentro tenha pedido: a
//  reunião que o Fireflies gravou e ainda não virou nota de projeto, o pedido
//  que o cliente abriu pela página pública, e o chamado que alguém do time
//  escreveu. As três moram em telas diferentes, e antes disto a única forma de
//  saber que chegaram era abrir as três.
//
//  A gaveta não guarda aviso nenhum: ela pede ao servidor, que monta a lista a
//  partir das próprias tabelas. O que fica gravado é só quem já leu o quê - ver
//  `inbox_lidos`, no handler.
//
//  O balão vermelho conta o que ainda não foi lido, e some quando a conta zera:
//  bolinha em cima de caixa vazia é aviso que ninguém pode atender.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconBalao, IconCheck, IconComentario, IconEstrela, IconFunil, IconInbox, IconJoinha, IconMegafone, IconMural, IconPlay,
  IconReply, IconUndo, IconVisaoQuadro, IconX,
} from './icons';
import { Dialogo } from './Dialogo';
import { SelectSistema } from './SelectSistema';
import { SegSwitch } from './SegSwitch';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import { ancorarAoLado, ancorarCaixa } from '../lib/ancorar';
import { instante, tempoRelativo } from '../lib/datas';
import { useToast } from '../lib/toast';
import { useAvisoNaAba } from '../lib/avisoNaAba';
import { avisarLeads } from '../lib/leadNoFunil';

/** Um aviso, no formato que o servidor manda para todas as fontes. */
export interface ItemDoInbox {
  chave: string;
  tipo: 'chamado' | 'pedido' | 'reuniao' | 'mencao' | 'resposta' | 'joinha' | 'etapa' | 'retorno' | 'vitrine' | 'mural' | 'lead';
  titulo: string;
  descricao: string;
  etiqueta: string;
  quando: string;
  lido: boolean;
  /** O que já aconteceu com o assunto: reunião atrelada, chamado resolvido. */
  situacao?: string;
  alvo?: string;
}

/** Um projeto a que a reunião pode ser atrelada. */
export interface ProjetoDoInbox {
  id: string;
  nome: string;
  /** De quem é o projeto. Nulo no projeto interno, que não tem cliente. */
  cliente?: string | null;
}

/** Uma oportunidade do funil a que a reunião pode ir. */
export interface OportunidadeDoInbox {
  id: string;
  /** A empresa: é o nome do card no funil. */
  nome: string;
  contato?: string | null;
}

/** Para onde a reunião vai: um projeto, ou uma oportunidade do funil - a
 *  reunião de venda, antes de haver projeto. */
export type DestinoDaReuniao = { tipo: 'projeto' | 'oportunidade'; id: string };

/** A medida da gaveta, escrita uma vez: o CSS desenha com ela e o ancoramento
 *  reserva o espaço dela na janela. Em dois lugares, as duas divergem no dia em
 *  que uma mudar. */
const INBOX_LARGURA = 380;
const INBOX_ALTURA = 440;

/** O desenho e a palavra de cada fonte. O ícone é o que diferencia as linhas de
 *  relance - sem ele, três avisos seguidos viram um parágrafo só. */
const FONTES = {
  chamado: { icone: IconMegafone, nome: 'Chamado do time' },
  pedido: { icone: IconBalao, nome: 'Pedido de cliente' },
  reuniao: { icone: IconPlay, nome: 'Reunião no Fireflies' },
  mencao: { icone: IconComentario, nome: 'Menção em tarefa' },
  resposta: { icone: IconReply, nome: 'Resposta em tarefa' },
  joinha: { icone: IconJoinha, nome: 'Joinha em tarefa' },
  etapa: { icone: IconVisaoQuadro, nome: 'Tarefa mudou de etapa' },
  retorno: { icone: IconUndo, nome: 'Tarefa retornou' },
  vitrine: { icone: IconEstrela, nome: 'Interesse na vitrine' },
  mural: { icone: IconMural, nome: 'Marcação no mural' },
  lead: { icone: IconFunil, nome: 'LinkedIn' },
} as const;

/** De quanto em quanto tempo a gaveta pergunta de novo, com a aba à vista. Uma
 *  menção é aviso para agora: sem essa volta, o balão só acenderia na próxima
 *  vez que a página fosse recarregada. */
const RELEITURA_MS = 60_000;
/** Com a aba escondida, a volta é mais espaçada: a bolinha na aba avisa quem está
 *  em outra, e para isso cinco minutos bastam - e a aba que volta à vista lê
 *  na hora. Eram dois minutos, e aba esquecida aberta a noite inteira contava
 *  como gente olhando. */
const RELEITURA_ESCONDIDA_MS = 5 * 60_000;

export function Inbox({ listar, marcarLido, limpar, vincularReuniao, onIr, noMenu }: {
  /** Mora no menu lateral: o gatilho e um item do menu, e a gaveta abre ao lado. */
  noMenu?: boolean;
  /** `leve` deixa o Fireflies de fora: é a leitura repetida em segundo plano,
   *  que não pode custar uma ida a uma API de fora a cada minuto. */
  listar: (leve?: boolean) => Promise<{
    itens?: ItemDoInbox[];
    naoLidos?: number;
    /** Os projetos a que uma reunião pode ser atrelada, já filtrados por quem
     *  pergunta. Vêm com a lista para a caixa de vincular abrir cheia. */
    projetos?: ProjetoDoInbox[];
    /** As oportunidades do funil, para quem pode prender reunião nelas. */
    oportunidades?: OportunidadeDoInbox[];
    error?: string;
  }>;
  /** Marca uma ou várias. A tela manda as chaves que está mostrando. */
  marcarLido: (chaves: string[]) => Promise<{ error?: string } | null>;
  /** Tira da gaveta - a única coisa que faz um aviso sumir. */
  limpar: (chaves: string[]) => Promise<{ error?: string } | null>;
  /** Atrela a reunião do Fireflies ao projeto ou à oportunidade escolhida. */
  vincularReuniao: (firefliesId: string, destino: DestinoDaReuniao) => Promise<{ error?: string } | null>;
  /** Leva ao lugar onde o aviso se resolve. */
  onIr: (item: ItemDoInbox) => void;
}) {
  const { toast } = useToast();
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<ItemDoInbox[] | null>(null);
  const [projetos, setProjetos] = useState<ProjetoDoInbox[]>([]);
  const [oportunidades, setOportunidades] = useState<OportunidadeDoInbox[]>([]);
  /** Se a reunião vai para um projeto ou para uma oportunidade. */
  const [tipoDoDestino, setTipoDoDestino] = useState<DestinoDaReuniao['tipo']>('projeto');
  /** A reunião que está sendo atrelada, e o projeto escolhido para ela. */
  const [atrelando, setAtrelando] = useState<ItemDoInbox | null>(null);
  const [projetoEscolhido, setProjetoEscolhido] = useState('');
  const [atrelado, setAtrelado] = useState(false);
  const [erro, setErro] = useState('');
  const gatilho = useRef<HTMLButtonElement>(null);
  const gaveta = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  /**
   * O que esta tela já fez e o servidor ainda pode não ter contado de volta.
   *
   * A gaveta relê sozinha - a cada minuto, ao abrir e quando a aba volta -, e
   * uma leitura que saiu antes da gravação chegar trazia o aviso de volta como
   * não lido, ou trazia de volta o que tinha sido limpo: o gesto parecia não ter
   * acontecido. Estas duas listas ficam por cima de tudo o que chega, até o
   * próprio servidor dizer a mesma coisa - e aí saem daqui.
   */
  const lidosDaqui = useRef(new Set<string>());
  const limposDaqui = useRef(new Set<string>());

  /** A lista do servidor com o que esta tela já fez por cima. */
  const comOGestoLocal = useCallback((lista: ItemDoInbox[]) => lista
    .filter(i => !limposDaqui.current.has(i.chave))
    .map(i => (lidosDaqui.current.has(i.chave) ? { ...i, lido: true } : i)), []);

  const buscar = useCallback(async (leve = false) => {
    try {
      const r = await listar(leve);
      if (r?.error) { if (!leve) setErro(r.error); return; }
      setErro('');
      const crus = r?.itens ?? [];
      avisarLeads(crus.flatMap(i => (i.tipo === 'lead' && i.alvo ? [i.alvo] : [])));
      // O que o servidor já confirmou sai das listas locais: elas existem só
      // para cobrir a ida e a volta, e guardá-las para sempre seria esconder
      // um aviso que voltou a valer.
      const chaves = new Set(crus.map(i => i.chave));
      for (const chave of [...limposDaqui.current]) {
        if (!chaves.has(chave)) limposDaqui.current.delete(chave);
      }
      for (const i of crus) {
        if (i.lido) lidosDaqui.current.delete(i.chave);
      }
      const chegaram = comOGestoLocal(crus);
      // A leitura leve não traz as reuniões do Fireflies: as que a última
      // leitura inteira trouxe continuam na gaveta, em vez de sumirem a cada
      // minuto e voltarem na próxima abertura.
      setItens(atual => (!leve ? chegaram : comOGestoLocal([
        ...chegaram,
        ...(atual ?? []).filter(i => i.tipo === 'reuniao'),
      ].sort((a, b) => (a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0)))));
      if (!leve) {
        setProjetos(r?.projetos ?? []);
        setOportunidades(r?.oportunidades ?? []);
      }
    } catch {
      if (!leve) setErro('Não foi possível carregar os avisos.');
    }
  }, [listar, comOGestoLocal]);

  // A primeira leitura acontece com a casca, e não na abertura: é ela que
  // acende o balão, e um balão que só aparece depois do clique não avisa nada.
  useEffect(() => { void buscar(); }, [buscar]);

  // Depois, de tempos em tempos, e logo que a aba volta a ficar à vista: quem
  // volta a ela quer o balão certo na hora. Escondida ela continua perguntando,
  // porque é aí que a bolinha na aba serve.
  useEffect(() => {
    let volta = 0;
    const agendar = () => {
      window.clearTimeout(volta);
      volta = window.setTimeout(() => { void buscar(true); agendar(); },
        document.visibilityState === 'visible' ? RELEITURA_MS : RELEITURA_ESCONDIDA_MS);
    };
    const trocou = () => {
      if (document.visibilityState === 'visible') void buscar(true);
      agendar();
    };
    agendar();
    document.addEventListener('visibilitychange', trocou);
    return () => {
      window.clearTimeout(volta);
      document.removeEventListener('visibilitychange', trocou);
    };
  }, [buscar]);

  // Reabrir busca de novo. A gaveta fica aberta enquanto se lê, e o que chegou
  // nesse meio tempo entra na próxima abertura.
  useEffect(() => { if (aberto) void buscar(); }, [aberto, buscar]);

  useDropdownDismiss(aberto, [gatilho, gaveta], () => setAberto(false));

  // A gaveta desce do gatilho e fica presa dentro da janela - no topo, onde o
  // botão vive, isso a encosta no canto direito, que é de onde ela sai.
  useEffect(() => {
    if (!aberto || !gatilho.current) return;
    const el = gatilho.current;
    const medir = () => setPos((noMenu ? ancorarAoLado : ancorarCaixa)(el, INBOX_LARGURA, INBOX_ALTURA));
    medir();
    if (!noMenu) return;
    // No menu, a gaveta acompanha o gatilho. O menu recolhe para o trilho de
    // ícones quando o ponteiro sai dele, e o item encolhe junto: sem isto a
    // gaveta ficava parada onde o menu aberto terminava, solta no meio da
    // tela. Medindo a cada mudança de tamanho do item, ela desliza com o
    // menu e continua encostada nele, aberto ou recolhido.
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    window.addEventListener('resize', medir);
    return () => { observador.disconnect(); window.removeEventListener('resize', medir); };
  }, [aberto, noMenu]);

  const naoLidos = (itens ?? []).filter(i => !i.lido).length;
  useAvisoNaAba(naoLidos > 0);

  /** Pinta na hora e manda depois: marcar como lido é gesto de leitura, e
   *  esperar a volta do servidor para apagar um negrito não se justifica.
   *
   *  O gesto entra na lista local antes de a tela mudar: assim uma releitura que
   *  chegue no meio do caminho não o desfaz. Recusado, ele sai de lá e a linha
   *  volta a ficar por ler. */
  const marcar = useCallback(async (chaves: string[]) => {
    if (!chaves.length) return;
    for (const chave of chaves) lidosDaqui.current.add(chave);
    setItens(atual => (atual ?? []).map(i => (chaves.includes(i.chave) ? { ...i, lido: true } : i)));
    const r = await marcarLido(chaves);
    if (r?.error) {
      for (const chave of chaves) lidosDaqui.current.delete(chave);
      setItens(atual => (atual ?? []).map(i => (chaves.includes(i.chave) ? { ...i, lido: false } : i)));
      toast('error', 'Não foi possível marcar como lido', r.error);
    }
  }, [marcarLido, toast]);

  /**
   * Tira da gaveta. Some na hora e volta se o servidor recusar.
   *
   * É o único jeito de um aviso sair do inbox: atrelar a reunião e resolver o
   * chamado mudam a linha, não a tiram. Quem decide quando o aviso acabou é
   * quem está olhando.
   */
  const limparAvisos = useCallback(async (chaves: string[]) => {
    if (!chaves.length) return;
    const guardados = (itens ?? []).filter(i => chaves.includes(i.chave));
    for (const chave of chaves) limposDaqui.current.add(chave);
    setItens(atual => (atual ?? []).filter(i => !chaves.includes(i.chave)));
    const r = await limpar(chaves);
    if (r?.error) {
      // Recusado, os avisos voltam para o lugar deles, na ordem da data.
      for (const chave of chaves) limposDaqui.current.delete(chave);
      setItens(atual => [...(atual ?? []), ...guardados]
        .sort((a, b) => (a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0)));
      toast('error', 'Não foi possível limpar', r.error);
    }
  }, [itens, limpar, toast]);

  return (
    <>
      {noMenu ? (
        <button ref={gatilho} type="button" className={`nav-leaf nav-porta${aberto ? ' aberta' : ''}`}
          onClick={() => setAberto(a => !a)}
          aria-expanded={aberto}
          aria-label={naoLidos ? `Notificações, ${naoLidos} por ler` : 'Notificações'}>
          <span className="nav-leaf-ico">
            <IconInbox size={15} />
            {naoLidos > 0 && <span className="nav-porta-ponto" aria-hidden="true" />}
          </span>
          <span className="nav-leaf-texto">Notificações</span>
          {naoLidos > 0 && (
            <span key={naoLidos} className="nav-leaf-conta alerta">{naoLidos > 99 ? '99+' : naoLidos}</span>
          )}
        </button>
      ) : (
      <button ref={gatilho} type="button" className="topo-icone inbox-gatilho"
        onClick={() => setAberto(a => !a)}
        aria-expanded={aberto}
        aria-label={naoLidos ? `Inbox, ${naoLidos} por ler` : 'Inbox'}
        title={naoLidos ? `${naoLidos} aviso${naoLidos === 1 ? '' : 's'} por ler` : 'Inbox'}>
        <IconInbox size={16} />
        {naoLidos > 0 && (
          <span className="inbox-balao surge" aria-hidden="true">
            {naoLidos > 9 ? '9+' : naoLidos}
          </span>
        )}
      </button>
      )}

      {aberto && createPortal(
        <div ref={gaveta} className="inbox-gaveta" role="dialog" aria-label="Inbox"
          style={{ top: pos.top, left: pos.left }}>
          <div className="inbox-topo">
            <p className="inbox-titulo">Inbox</p>
            {/* Cada botão some quando não tem o que fazer: botão que não faz
                nada é promessa quebrada. */}
            <span className="inbox-acoes">
              {naoLidos > 0 && (
                <button type="button" className="inbox-tudo troca"
                  onClick={() => { void marcar((itens ?? []).filter(i => !i.lido).map(i => i.chave)); }}>
                  <IconCheck size={12} /> Marcar todas como lidas
                </button>
              )}
              {!!itens?.length && (
                <button type="button" className="inbox-tudo troca"
                  onClick={() => { void limparAvisos((itens ?? []).map(i => i.chave)); }}>
                  <IconX size={12} /> Limpar todas
                </button>
              )}
            </span>
          </div>

          <div className="inbox-lista">
            {erro ? (
              <p className="inbox-vazio">{erro}</p>
            ) : itens == null ? (
              <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
            ) : !itens.length ? (
              <div className="admin-empty" style={{ padding: '28px 0' }}>
                <p style={{ color: 'var(--gray2)', marginBottom: 6 }}><IconInbox size={26} /></p>
                <p>Nada novo por aqui.</p>
                {/* A lista do que cai aqui saiu: quem abre a gaveta vazia quer
                    saber se perdeu algo, não a enumeração das sete origens. */}
                <p className="inbox-vazio-nota">
                  O que chegar aparece aqui e fica até você limpar.
                </p>
              </div>
            ) : (
              <ul className="inbox-itens lista-anima" key={itens.length}>
                {itens.map(item => {
                  const fonte = FONTES[item.tipo];
                  const Icone = fonte.icone;
                  return (
                    <li key={item.chave} className={`inbox-item${item.lido ? ' lido' : ''}`}>
                      {/* A linha inteira é o gatilho: o alvo do clique é o aviso
                          que se estava lendo, e não um botão a mais no fim dele.

                          E ela fecha a gaveta ao levar - a gaveta cobre
                          justamente o canto onde a ficha vai abrir, e ficar em
                          cima dela faria o clique parecer que não fez nada. */}
                      <button type="button" className="inbox-item-alvo"
                        onClick={() => {
                          void marcar([item.chave]);
                          setAberto(false);
                          // A reunião não tem tela para onde levar: ela vira
                          // nota de projeto, e a escolha do projeto é a
                          // pergunta. A caixa abre aqui mesmo.
                          if (item.tipo === 'reuniao') {
                            setProjetoEscolhido('');
                            // Projeto primeiro, que é o destino mais comum;
                            // sem projeto a escolher, a caixa já abre no funil.
                            setTipoDoDestino(projetos.length || !oportunidades.length ? 'projeto' : 'oportunidade');
                            setAtrelando(item);
                            return;
                          }
                          onIr(item);
                        }}>
                        <span className="inbox-item-icone"><Icone size={14} /></span>
                        <span className="inbox-item-texto">
                          <span className="inbox-item-titulo">{item.titulo}</span>
                          <span className="inbox-item-desc">{item.descricao}</span>
                          <span className="inbox-item-rodape">
                            {fonte.nome}
                            {item.etiqueta && <> · {item.etiqueta}</>}
                            {/* O que já aconteceu com ele: a reunião foi
                                atrelada, o chamado foi resolvido. O aviso fica
                                na gaveta contando isso até alguém limpá-lo. */}
                            {item.situacao && (
                              <span className="inbox-item-situacao">{item.situacao}</span>
                            )}
                            <span className="inbox-item-quando" title={instante(item.quando)}>
                              {tempoRelativo(item.quando)}
                            </span>
                          </span>
                        </span>
                      </button>
                      <span className="inbox-item-acoes">
                        {!item.lido && (
                          <button type="button" className="inbox-marcar"
                            title="Marcar como lido" aria-label={`Marcar "${item.titulo}" como lido`}
                            onClick={() => { void marcar([item.chave]); }}>
                            <IconCheck size={12} />
                          </button>
                        )}
                        <button type="button" className="inbox-marcar inbox-limpar"
                          title="Limpar" aria-label={`Limpar "${item.titulo}"`}
                          onClick={() => { void limparAvisos([item.chave]); }}>
                          <IconX size={12} />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* Vincular a reunião a um projeto ou a uma oportunidade: a pergunta é
          uma só, então ela vem na caixa da casa em vez de uma tela nova. O
          seletor de destino só aparece quando os dois lados existem para quem
          pergunta; sem nada para escolher, a caixa diz isso em vez de oferecer
          um seletor vazio. */}
      {atrelando && (() => {
        const naOportunidade = tipoDoDestino === 'oportunidade';
        const opcoes = naOportunidade
          ? oportunidades.map(o => ({ valor: o.id, label: o.nome, descricao: o.contato ?? 'Sem contato' }))
          // O cliente vai na segunda linha da opção: dois projetos com o
          // mesmo nome só se distinguem por ele.
          : projetos.map(p => ({ valor: p.id, label: p.nome, descricao: p.cliente ?? 'Sem cliente' }));
        return (
          <Dialogo
            titulo="Vincular reunião"
            descricao={naOportunidade
              ? <><strong>{atrelando.titulo}</strong> entra nas reuniões da oportunidade escolhida, com o resumo e a transcrição do Fireflies.</>
              : <><strong>{atrelando.titulo}</strong> vira nota no diário do projeto escolhido, com o resumo do Fireflies.</>}
            rotuloOk="Vincular"
            perigo={false}
            ocupado={atrelado}
            ocupadoRotulo="Vinculando"
            largura={440}
            onFechar={() => setAtrelando(null)}
            onConfirmar={() => {
              if (!projetoEscolhido || atrelado) return;
              setAtrelado(true);
              void (async () => {
                const r = await vincularReuniao(atrelando.chave.replace(/^reuniao:/, ''),
                  { tipo: tipoDoDestino, id: projetoEscolhido });
                setAtrelado(false);
                if (r?.error) { toast('error', 'Não consegui vincular', r.error); return; }
                const nome = naOportunidade
                  ? oportunidades.find(o => o.id === projetoEscolhido)?.nome ?? 'a oportunidade'
                  : projetos.find(p => p.id === projetoEscolhido)?.nome ?? 'o projeto';
                toast('success', 'Reunião vinculada', `${atrelando.titulo} entrou em ${nome}`);
                setAtrelando(null);
                // A lista volta do servidor com ela ainda lá, agora marcada como
                // vinculada: o aviso vira registro do que se fez, e quem o tira
                // da gaveta é quem limpa.
                void buscar();
              })();
            }}
          >
            {projetos.length > 0 && oportunidades.length > 0 && (
              <div className="inbox-campo">
                <span className="form-label">Vincular a</span>
                <SegSwitch full valor={tipoDoDestino}
                  onChange={v => { setTipoDoDestino(v); setProjetoEscolhido(''); }}
                  opcoes={[
                    { valor: 'projeto', label: 'Projeto' },
                    { valor: 'oportunidade', label: 'Oportunidade' },
                  ]} />
              </div>
            )}
            {opcoes.length ? (
              <label className="inbox-campo troca" key={tipoDoDestino}>
                <span className="form-label">{naOportunidade ? 'Oportunidade' : 'Projeto'}</span>
                <SelectSistema valor={projetoEscolhido} onChange={setProjetoEscolhido}
                  placeholder={naOportunidade ? 'Escolha a oportunidade' : 'Escolha o projeto'}
                  opcoes={opcoes} />
              </label>
            ) : (
              <p className="inbox-vazio" style={{ padding: '12px 0 0' }}>
                {naOportunidade ? 'Nenhuma oportunidade para vincular.' : 'Nenhum projeto ativo para vincular.'}
              </p>
            )}
          </Dialogo>
        );
      })()}
    </>
  );
}
