// ─────────────────────────────────────────────────────────────────────────────
//  As tarefas relacionadas, na ficha da tarefa.
//
//  Uma relação é dos dois lados: quem relaciona a 10 com a 20 vê a 20 na ficha
//  da 10 e a 10 na ficha da 20. O desenho é o dos outros vínculos da ficha (as
//  reuniões e as pastas do Drive): chips que abrem, com o X de desvincular.
//
//  Há dois jeitos de relacionar: pela lista do botão, e colando o link de uma
//  tarefa em qualquer campo de texto da ficha - aí a ficha reconhece e pergunta.
// ─────────────────────────────────────────────────────────────────────────────
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FocusEvent, type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { IconClipboard, IconLink, IconSearch } from '../components/icons';
import { Dialogo } from '../components/Dialogo';
import { Chip } from '../components/VinculoReuniao';
import { tarefasNoTexto } from '../lib/linkDaTarefa';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';
import { useToast } from '../lib/toast';

type Api = (path: string, method?: string, body?: unknown) => Promise<any>;

export interface TarefaRelacionada {
  id: number;
  titulo: string;
  status: string;
  projeto_id: string;
  projeto_nome: string | null;
}

/** Tarefas pelo servidor, com a mesma porta da tela de Tarefas: só vem o que
 *  esta pessoa enxerga. */
async function buscar(api: Api, nomeDoProjeto: (id: string) => string | null, pedido: {
  ids?: number[]; texto?: string; projeto?: string;
}): Promise<TarefaRelacionada[]> {
  const p = new URLSearchParams({ action: 'tarefas_sob_demanda', limite: '20', escopo: 'todas' });
  if (pedido.ids) p.set('ids', pedido.ids.join(','));
  else if (pedido.texto) p.set('f', JSON.stringify({ busca: pedido.texto }));
  else {
    // Sem busca, as abertas do mesmo projeto: é de lá que vem quase toda relação.
    p.set('escopo', 'abertas');
    if (pedido.projeto) p.set('f', JSON.stringify({ projetos: [pedido.projeto] }));
  }
  const r = await api(`?${p}`).catch(() => null);
  return ((r?.tarefas ?? []) as Record<string, unknown>[]).map(t => ({
    id: Number(t.id), titulo: String(t.titulo ?? ''), status: String(t.status ?? ''),
    projeto_id: String(t.projeto_id ?? ''), projeto_nome: nomeDoProjeto(String(t.projeto_id ?? '')),
  }));
}

/** O texto de um campo, seja ele um `input` ou o editor com formatação. */
const textoDoCampo = (el: EventTarget | null): string => {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
  return el instanceof HTMLElement && el.isContentEditable ? el.innerText : '';
};

/** Quanto se espera depois da última tecla para ler um link digitado: no meio
 *  do número, "/tarefas/99" ainda é outra tarefa. */
const PAUSA_DA_DIGITACAO = 900;

/**
 * As relações de uma tarefa, e o reconhecimento de link nos campos dela.
 *
 * `observador` vai no contêiner da ficha: escuta a colagem e a digitação de
 * todos os campos de uma vez, e campo novo já nasce reconhecendo link.
 */
export function useTarefasRelacionadas({ tarefaId, api, ativo, podeEditar, nomeDoProjeto, onRelacionou }: {
  /** Nulo na tarefa que ainda não existe: a pergunta espera ela nascer. */
  tarefaId: number | null;
  api?: Api;
  /** Falso no quadro do cliente: a relação pode apontar para outro projeto. */
  ativo: boolean;
  podeEditar: boolean;
  nomeDoProjeto: (id: string) => string | null;
  onRelacionou?: () => void;
}) {
  const { toast } = useToast();
  const [lista, setLista] = useState<TarefaRelacionada[]>([]);
  /** As achadas em link, esperando a resposta. Uma pergunta por vez. */
  const [achadas, setAchadas] = useState<TarefaRelacionada[]>([]);
  const vivo = useRef({ tarefaId, lista, achadas, api, nomeDoProjeto, onRelacionou });
  vivo.current = { tarefaId, lista, achadas, api, nomeDoProjeto, onRelacionou };

  useEffect(() => {
    setLista([]);
    if (!ativo || !api || tarefaId == null) return;
    let montado = true;
    void api(`?action=tarefa_relacionadas&id=${tarefaId}`).then(r => {
      if (!montado || !Array.isArray(r?.tarefas)) return;
      const vindas = r.tarefas as TarefaRelacionada[];
      // Soma ao que já entrou por gesto enquanto a leitura vinha.
      setLista(l => [...vindas, ...l.filter(x => !vindas.some(y => y.id === x.id))]);
    }).catch(() => { /* sem a lista, a seção fica como vazia */ });
    return () => { montado = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefaId, ativo]);

  /** Liga ou desliga no gesto; recusado, volta ao que era e explica. */
  const alternar = useCallback(async (t: TarefaRelacionada, ligar: boolean) => {
    const { tarefaId: id, api: chamar } = vivo.current;
    if (id == null || !chamar) return;
    const por = (l: TarefaRelacionada[]) => (l.some(x => x.id === t.id) ? l : [...l, t]);
    const tirar = (l: TarefaRelacionada[]) => l.filter(x => x.id !== t.id);
    setLista(ligar ? por : tirar);
    const r = await chamar('', 'POST', { action: 'relacionar_tarefas', tarefa_id: id, outra_id: t.id, ligar })
      .catch(() => null);
    if (r?.ok) { if (ligar) vivo.current.onRelacionou?.(); return; }
    if (vivo.current.tarefaId === id) setLista(ligar ? tirar : por);
    toast('error', ligar ? 'A tarefa não foi relacionada' : 'A relação não foi desfeita',
      r?.error ?? 'O servidor não respondeu. Tente de novo.');
  }, [toast]);

  // ── O link num campo de texto ─────────────────────────────────────────────

  /** As que já foram perguntadas, ou que já estavam no campo quando ele ganhou
   *  o cursor: continuar escrevendo ao lado de um link antigo não pergunta. */
  const sabidas = useRef(new Set<number>());
  const espera = useRef(0);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  const reconhecer = useCallback(async (ids: number[]) => {
    const { tarefaId: id, lista: l, achadas: f, api: chamar, nomeDoProjeto: nome } = vivo.current;
    const novas = ids.filter(x => x !== id && !l.some(t => t.id === x) && !f.some(t => t.id === x));
    if (!novas.length || !chamar) return;
    novas.forEach(x => sabidas.current.add(x));
    // A que não volta não existe, ou é de um projeto que a pessoa não vê.
    const tarefas = await buscar(chamar, nome, { ids: novas });
    setAchadas(atual => [...atual, ...tarefas.filter(t => !atual.some(x => x.id === t.id))]);
  }, []);

  /** Só os campos da própria ficha: a busca da lista de tarefas e os diálogos
   *  moram em portal, e o evento deles também passa por aqui. */
  const daFicha = (e: { currentTarget: Element; target: EventTarget }) =>
    e.target instanceof Node && e.currentTarget.contains(e.target);
  const observador = ativo && podeEditar && api ? {
    onPasteCapture: (e: ClipboardEvent<HTMLElement>) => {
      if (daFicha(e)) void reconhecer(tarefasNoTexto(e.clipboardData.getData('text/plain')));
    },
    onFocusCapture: (e: FocusEvent<HTMLElement>) => {
      if (daFicha(e)) tarefasNoTexto(textoDoCampo(e.target)).forEach(x => sabidas.current.add(x));
    },
    onInput: (e: FormEvent<HTMLElement>) => {
      if (!daFicha(e)) return;
      const campo = e.target;
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(() => {
        void reconhecer(tarefasNoTexto(textoDoCampo(campo)).filter(x => !sabidas.current.has(x)));
      }, PAUSA_DA_DIGITACAO);
    },
  } : {};

  const t = tarefaId != null ? achadas[0] : undefined;
  const proxima = () => setAchadas(a => a.slice(1));
  const pergunta = t && (
    <Dialogo key={t.id} perigo={false}
      titulo="Relacionar tarefa?"
      descricao={<>
        Você escreveu o link da tarefa <strong>#{t.id} {t.titulo}</strong>
        {t.projeto_nome ? ` (${t.projeto_nome})` : ''}. Quer deixá-la relacionada a esta?
      </>}
      rotuloOk="Relacionar" rotuloCancelar="Agora não"
      onFechar={proxima}
      onConfirmar={() => { proxima(); void alternar(t, true); }} />
  );

  return { lista, alternar, observador, pergunta };
}

/** A seção da ficha. Sem nenhuma relação ela continua ali para quem edita, só
 *  com o botão; para quem só lê, some. */
export function SecaoRelacionadas({
  tarefaId, lista, projetoId, corDaEtapa, api, podeEditar, nomeDoProjeto, onAlternar, onAbrir,
}: {
  tarefaId: number;
  lista: TarefaRelacionada[];
  /** O projeto desta tarefa: a relacionada de outro diz de qual ela é. */
  projetoId: string;
  corDaEtapa: (status: string) => string | undefined;
  api: Api;
  podeEditar: boolean;
  nomeDoProjeto: (id: string) => string | null;
  onAlternar: (t: TarefaRelacionada, ligar: boolean) => void;
  onAbrir?: (id: number) => void;
}) {
  if (!lista.length && !podeEditar) return null;
  return (
    <section className="bloco-relacionadas">
      <div className="admin-section-head">
        <p className="admin-section-title">
          Tarefas relacionadas
          {lista.length > 0 && <span style={{ marginLeft: 6, fontWeight: 600 }}>({lista.length})</span>}
        </p>
        {podeEditar && (
          <SeletorDeTarefas tarefaId={tarefaId} escolhidas={lista} api={api}
            projeto={nomeDoProjeto(projetoId)} nomeDoProjeto={nomeDoProjeto} onAlternar={onAlternar} />
        )}
      </div>
      {lista.length > 0 && (
        <div className="vinculo-chips">
          {lista.map(t => (
            <Chip key={t.id}
              icone={<IconClipboard size={12} />}
              cor={corDaEtapa(t.status)}
              nome={`#${t.id} ${t.titulo}`}
              nota={[t.status, t.projeto_id !== projetoId ? t.projeto_nome : null].filter(Boolean).join(' · ')}
              titulo={`Abrir "${t.titulo}"`}
              onAbrir={onAbrir ? () => onAbrir(t.id) : undefined}
              onSoltar={podeEditar ? () => onAlternar(t, false) : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}

const LARGURA = 340;
/** O teto de altura da `.vinculo-lista`, para saber se ela cabe embaixo. */
const ALTURA = 260;

/** O botão e a lista que ele abre: a mesma moldura do seletor de reuniões, com
 *  a busca no servidor - as tarefas da casa não cabem numa lista só. */
function SeletorDeTarefas({ tarefaId, escolhidas, api, projeto, nomeDoProjeto, onAlternar }: {
  tarefaId: number;
  escolhidas: TarefaRelacionada[];
  api: Api;
  projeto: string | null;
  nomeDoProjeto: (id: string) => string | null;
  onAlternar: (t: TarefaRelacionada, ligar: boolean) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  /** Nulo enquanto a primeira resposta não veio. */
  const [opcoes, setOpcoes] = useState<TarefaRelacionada[] | null>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number }>({ top: 0, left: 0 });
  const gatilho = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  useDropdownDismiss(aberto, [gatilho, caixa], () => setAberto(false));

  // Antes da pintura: medido depois, o menu aparece uma vez no canto da tela.
  // Sem espaço embaixo, abre para cima, colado no gatilho.
  useLayoutEffect(() => {
    if (!aberto) return;
    const r = gatilho.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(r.right - LARGURA, window.innerWidth - LARGURA - 8));
    setPos(r.bottom + 5 + ALTURA <= window.innerHeight - 8
      ? { top: r.bottom + 5, left }
      : { bottom: window.innerHeight - r.top + 5, left });
  }, [aberto]);
  useEffect(() => { if (aberto) campo.current?.focus(); else setBusca(''); }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    const texto = busca.trim();
    const espera = window.setTimeout(() => {
      // O link colado na busca acha a tarefa dele.
      const doLink = tarefasNoTexto(texto);
      const pedido = doLink.length ? { ids: doLink } : texto ? { texto } : { projeto: projeto ?? undefined };
      void buscar(api, nomeDoProjeto, pedido).then(r => { if (vale) setOpcoes(r.filter(t => t.id !== tarefaId)); });
    }, texto ? 250 : 0);
    return () => { vale = false; window.clearTimeout(espera); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, busca, tarefaId]);

  return (
    <>
      <button type="button" ref={gatilho} className="vinculo-gatilho"
        aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
        <IconLink size={12} />
        Relacionar tarefa
      </button>
      {aberto && createPortal(
        <div ref={caixa} className="vinculo-lista surge" style={{ ...pos, width: LARGURA }}>
          <p className="vinculo-rotulo">Tarefas relacionadas a esta</p>
          <label className="vinculo-busca">
            <IconSearch size={12} />
            <input ref={campo} className="form-input" value={busca}
              placeholder="Título, #número ou link" aria-label="Buscar tarefa para relacionar"
              onChange={e => setBusca(e.target.value)}
              onKeyDown={e => {
                if (e.key !== 'Escape') return;
                // O primeiro Escape desfaz a busca, o segundo fecha a lista. Sem
                // passar adiante: o Escape da ficha fecharia a tarefa junto.
                e.preventDefault();
                e.stopPropagation();
                if (busca) setBusca(''); else setAberto(false);
              }} />
          </label>
          {opcoes === null ? (
            <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
          ) : opcoes.length === 0 ? (
            <p className="vinculo-vazio">
              {busca.trim() ? 'Nenhuma tarefa encontrada.' : 'Busque pelo título ou pelo número.'}
            </p>
          ) : (
            <div className="lista-anima" key={opcoes.map(o => o.id).join(',')}>
              {opcoes.map(o => {
                const marcada = escolhidas.some(x => x.id === o.id);
                return (
                  <label key={o.id} className="vinculo-opcao">
                    <input type="checkbox" className="form-checkbox" checked={marcada}
                      onChange={() => onAlternar(o, !marcada)} />
                    <span>
                      #{o.id} {o.titulo}
                      <span className="vinculo-nota">{[o.status, o.projeto_nome].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
