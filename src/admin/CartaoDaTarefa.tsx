// ─────────────────────────────────────────────────────────────────────────────
//  O card de tarefa, um só para todo quadro.
//
//  A tela de Tarefas, a Planning, a aba Tarefas da ficha do projeto e o quadro
//  dentro de uma entrega mostram a mesma coisa: uma tarefa numa coluna de
//  etapa. Cada um montava o próprio card, e a mesma tarefa aparecia com três
//  caras: a prioridade num canto ou no outro, a lixeira no pé ou pairando, o
//  prazo com ou sem ícone. Aqui fica a peça única, e cada quadro só diz o que
//  muda nele: o contexto da linha de cima (os projetos na tela de Tarefas, a
//  entrega dentro de um projeto) e as ações que oferece.
//
//  O arraste, o clique e a seleção continuam com quem monta o quadro: são dele
//  as regras de quem pode mover e para onde.
// ─────────────────────────────────────────────────────────────────────────────
import type { CSSProperties, DragEvent, MouseEvent, ReactNode } from 'react';
import { createContext, useContext, useState } from 'react';
import { ICONE_COMPLEXIDADE } from '../lib/complexidades';
import { IconChamado, IconCheck, IconDuplicar, IconLink, IconUndo } from '../components/icons';
import { copiarLinkDaTarefa } from '../lib/linkDaTarefa';
import { textoDoRetorno, type RegraDoRetorno, type Retorno } from '../lib/retornos';
import { DonosDaTarefa, type PessoaConhecida } from '../components/DonosDaTarefa';
import { SinaisDaTarefa } from '../components/SinaisDaTarefa';
import { Prazo, Prioridade } from '../components/MarcasDoCartao';
import { ChipEtiqueta, veioDeChamado } from './FormularioTarefa';
import { nomeCurto } from '../lib/nomes';
import { nomeDoDono } from '../lib/donosDaTarefa';
import { retornoAcesoDe } from '../lib/filtroDeTarefas';

// O prazo e a prioridade moram em `components`, onde o quadro do cliente também
// os alcança; quem já os importava daqui continua importando.
export { Prazo, Prioridade };

/** A complexidade na linha: o caminho em degraus, na cor do nível, e a palavra.
 *  Some quando ninguém dimensionou a tarefa - um "sem complexidade" em cada card
 *  seria uma coluna de nada. */
export function Complexidade({ valor }: { valor?: string | null }) {
  const Icone = ICONE_COMPLEXIDADE[String(valor ?? '')];
  if (!Icone) return null;
  return (
    <span className="chip-complexidade" title={`Complexidade: ${valor}`}>
      <Icone size={13} />
      {valor}
    </span>
  );
}

/** O que o card precisa da tarefa. Os dois quadros têm tipos próprios de
 *  tarefa, e os dois cabem aqui. */
export interface TarefaDoCartao {
  id: number;
  titulo: string;
  prioridade?: string | null;
  complexidade?: string | null;
  prazo: string | null;
  etiquetas?: string[];
  responsaveis?: string[];
  comentarios?: number;
  anexos?: number;
  /** A etapa: é ela que diz se o selo de retorno ainda está aceso. */
  status?: string;
  retornos?: number;
  ultimo_retorno?: Retorno | null;
}

/** A regra de retorno do quadro em que o card está. Vem por contexto, e não
 *  por propriedade: o quadro já conhece as etapas, e passar a regra de mão em
 *  mão até cada card atravessaria colunas e grupos que não a usam. */
export const RegraDoRetornoNoQuadro = createContext<RegraDoRetorno | null>(null);

/** A tarefa voltou para trás depois de entregue e ainda não foi entregue de
 *  novo: o selo fica aceso. Voltou para a revisão (ou fechou), ele apaga. */
export function retornoAceso(t: TarefaDoCartao, regra: RegraDoRetorno | null): boolean {
  return retornoAcesoDe(t, regra);
}

/** O selo "Retornou", com o número de vezes quando passou de uma. A dica conta
 *  de onde para onde, quando e quem devolveu. */
export function SeloDeRetorno({ t }: { t: TarefaDoCartao }) {
  const regra = useContext(RegraDoRetornoNoQuadro);
  if (!retornoAceso(t, regra)) return null;
  const vezes = t.retornos ?? 1;
  const texto = textoDoRetorno(t.ultimo_retorno!, vezes);
  return (
    <span className="selo-retorno surge" title={texto} aria-label={texto}>
      <IconUndo size={12} />
      {vezes > 1 ? `Retornou ${vezes}x` : 'Retornou'}
    </span>
  );
}

/** O selo "Chamado": a tarefa nasceu de um chamado do cliente (a etiqueta
 *  Chamado, que o painel e o abrir_chamado põem). Fica na linha de cima, ao
 *  lado do "Retornou", para a origem se ler sem caçar a etiqueta no meio das
 *  outras. */
export function SeloDeChamado({ t }: { t: TarefaDoCartao }) {
  if (!veioDeChamado(t)) return null;
  return (
    <span className="selo-chamado" title="Veio de um chamado do cliente" aria-label="Veio de um chamado do cliente">
      <IconChamado size={12} />
      Chamado
    </span>
  );
}

/** As etiquetas para mostrar ao lado do título: a Chamado já está no selo, e
 *  repeti-la como etiqueta seria dizer a mesma coisa duas vezes. */
export const etiquetasSemChamado = (etiquetas: string[] | null | undefined) =>
  (etiquetas ?? []).filter(e => e !== 'Chamado');

/** Copiar o link, nas ações que pairam no card. O ícone vira a marca de feito
 *  por dois segundos, como na ficha da tarefa. */
export function AcaoCopiarLink({ t }: { t: TarefaDoCartao }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button type="button" className="kanban-card-acao"
      title={copiado ? 'Link copiado' : 'Copiar link da tarefa'}
      aria-label={`Copiar o link de "${t.titulo}"`}
      onClick={async e => {
        e.stopPropagation();
        if (!await copiarLinkDaTarefa(t.id)) return;
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2000);
      }}>
      {copiado ? <IconCheck size={12} /> : <IconLink size={12} />}
    </button>
  );
}

/** Duplicar, nas ações que pairam no card. */
export function AcaoDuplicar({ t, onDuplicar }: { t: TarefaDoCartao; onDuplicar: () => void }) {
  return (
    <button type="button" className="kanban-card-acao"
      title="Duplicar tarefa" aria-label={`Duplicar "${t.titulo}"`}
      onClick={e => { e.stopPropagation(); onDuplicar(); }}>
      <IconDuplicar size={12} />
    </button>
  );
}

export function CartaoDaTarefa({
  t, contexto, pessoas, corDaEtiqueta, concluida, prazoSemCobranca, marcada, aberta, acoes,
  podeArrastar, onDragStart, onDragEnd, onMouseDown, onClick, style,
}: {
  t: TarefaDoCartao;
  /** A letra miúda ao lado da chave: de onde a tarefa é. Os projetos na tela de
   *  Tarefas, a entrega dentro de um projeto. Ausente, a linha fica só com a
   *  prioridade e a chave. */
  contexto?: string | null;
  pessoas: PessoaConhecida[];
  corDaEtiqueta?: (etiqueta: string) => string | undefined;
  /** Em etapa que fecha: o título risca e o prazo não cobra. */
  concluida: boolean;
  /** Etapa desconsiderada: a tarefa saiu da conta, e o prazo não cobra. */
  prazoSemCobranca?: boolean;
  marcada?: boolean;
  /** A tarefa aberta na ficha: o card acende. */
  aberta?: boolean;
  /** Os botões que pairam no canto com o ponteiro em cima (marcar, duplicar,
   *  excluir). Cada quadro oferece os seus. */
  acoes?: ReactNode;
  podeArrastar: boolean;
  onDragStart?: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onMouseDown?: (e: MouseEvent<HTMLDivElement>) => void;
  onClick: (e: MouseEvent<HTMLDivElement>) => void;
  /** O que o arraste aplica: a vaga que se abre e o apagado do lote. */
  style?: CSSProperties;
}) {
  const donos = t.responsaveis ?? [];
  const etiquetas = etiquetasSemChamado(t.etiquetas);
  return (
    <div
      className={`kanban-card tarefa-cartao${marcada ? ' selecionado' : ''}${aberta ? ' aberta' : ''}${concluida ? ' concluida' : ''}`}
      data-flip={t.id}
      draggable={podeArrastar}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onMouseDown={onMouseDown}
      onClick={onClick}
      style={style}>
      {/* A linha de cima: a prioridade em ícone, a chave e de onde ela é. */}
      <div className="tarefa-cartao-topo">
        <Prioridade valor={t.prioridade} />
        <span className="tarefa-cartao-chave">#{t.id}</span>
        <SeloDeRetorno t={t} />
        <SeloDeChamado t={t} />
        {contexto && <span className="tarefa-cartao-projeto" title={contexto}>{contexto}</span>}
      </div>
      {/* Aparecem com o ponteiro no card, por cima do canto. Sempre visíveis
          seriam uma lixeira por cartão numa coluna cheia. */}
      {acoes && <span className="kanban-card-acoes">{acoes}</span>}
      <p className="tarefa-cartao-titulo">{t.titulo}</p>
      {etiquetas.length > 0 && (
        <div className="tarefa-cartao-etiquetas">
          {etiquetas.map(e => <ChipEtiqueta key={e} etiqueta={e} cor={corDaEtiqueta?.(e)} />)}
        </div>
      )}
      {/* O pé: quem faz, com o nome quando é uma pessoa só, e o que a tarefa
          carrega. O prazo fica no canto, e quebra para a linha de baixo em vez
          de vazar quando não cabe. */}
      <div className="tarefa-cartao-rodape">
        <DonosDaTarefa ids={donos} pessoas={pessoas} size={20} />
        {donos.length === 1 && (
          <span className="tarefa-cartao-dono">
            {nomeCurto(nomeDoDono(donos[0], pessoas) ?? '')}
          </span>
        )}
        <Complexidade valor={t.complexidade} />
        <SinaisDaTarefa t={t} />
        <span className="tarefa-cartao-prazo">
          <Prazo iso={t.prazo} concluida={concluida || !!prazoSemCobranca} />
        </span>
      </div>
    </div>
  );
}
