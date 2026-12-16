// ─────────────────────────────────────────────────────────────────────────────
//  O recado do mural preso na tela.
//
//  Uma janelinha que fica por cima de qualquer página do portal, para o recado
//  que se consulta o dia inteiro: ela se arrasta pelo cabeçalho, muda de
//  tamanho pelo canto e recolhe quando atrapalha. Com uma ficha aberta ela
//  passa para a frente da gaveta - é nessa hora que se copia do recado.
//
//  Um recado por vez: fixar outro troca o que estava. O que está fixado, o
//  lugar e o tamanho ficam guardados no navegador, por pessoa, e não no
//  servidor: a posição serve àquela tela, e num celular ela cobriria tudo.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { createPortal } from 'react-dom';
import { TextoDoComentario } from '../components/Atividade';
import { instante } from '../lib/datas';
import { textoSemMarcas } from '../lib/marcacao';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { IconAlfinete, IconChevronRight, IconMural, IconX } from '../components/icons';

/** O lugar é contado da direita, que é de onde o conteúdo do portal cresce:
 *  trocar de monitor não joga a janelinha para o meio da página. */
export interface Fixado {
  id: number;
  direita: number;
  topo: number;
  largura: number;
  /** Nulo: a altura é a do texto, até o teto. */
  altura: number | null;
  recolhido: boolean;
}

const PARTIDA = { direita: 24, topo: 96, largura: 340, altura: null, recolhido: false };
const LARGURA_MIN = 240;
const ALTURA_MIN = 80;
const BORDA = 8;
/** O cabeçalho, que precisa caber inteiro para a janelinha poder voltar. */
const CABECA = 48;

const entre = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/** Traz a janelinha para dentro da tela: quem a deixou no canto de um monitor
 *  grande ainda a encontra no notebook. A medida guardada não muda. */
function caber(f: Fixado): Fixado {
  const largura = entre(f.largura, LARGURA_MIN, window.innerWidth - BORDA * 2);
  // No celular o pé da tela é da barra de navegação, que cobriria o cabeçalho.
  const pe = window.innerWidth <= 768 ? 84 : BORDA;
  const topo = entre(f.topo, BORDA, window.innerHeight - CABECA - pe);
  return {
    ...f, largura, topo,
    direita: entre(f.direita, BORDA, window.innerWidth - largura - BORDA),
    altura: f.altura == null ? null : entre(f.altura, ALTURA_MIN, window.innerHeight - topo - CABECA - BORDA),
  };
}

const chave = (eu: string) => `portal-sheep:recado-fixado:${eu}`;

function ler(eu: string): Fixado | null {
  try {
    const g = JSON.parse(localStorage.getItem(chave(eu)) ?? 'null');
    if (!g || !Number.isInteger(g.id)) return null;
    const n = (v: unknown, padrao: number) => (typeof v === 'number' && Number.isFinite(v) ? v : padrao);
    return {
      id: g.id,
      direita: n(g.direita, PARTIDA.direita),
      topo: n(g.topo, PARTIDA.topo),
      largura: n(g.largura, PARTIDA.largura),
      altura: typeof g.altura === 'number' && Number.isFinite(g.altura) ? g.altura : null,
      recolhido: !!g.recolhido,
    };
  } catch {
    return null;
  }
}

/** O recado preso na tela por quem está olhando, e como mudá-lo. */
export function useRecadoFixado(eu: string | null) {
  const [fixado, setFixado] = useState<Fixado | null>(null);
  useEffect(() => { setFixado(eu ? ler(eu) : null); }, [eu]);
  const guardar = useCallback((f: Fixado | null) => {
    setFixado(f);
    if (!eu) return;
    try {
      if (f) localStorage.setItem(chave(eu), JSON.stringify(f));
      else localStorage.removeItem(chave(eu));
    } catch { /* sem armazenamento: vale só até recarregar */ }
  }, [eu]);
  /** Prende um recado. Trocar por outro mantém o lugar e o tamanho. */
  const fixar = useCallback((id: number) => {
    guardar({ ...PARTIDA, ...(fixado ?? {}), id, recolhido: false });
  }, [fixado, guardar]);
  return { fixado, fixar, guardar };
}

export function RecadoFixado({ fixado, texto, autor, quando, novo, eu, soltando, onMudar, onMarcar, onAbrirNoMural, onSoltar }: {
  fixado: Fixado;
  texto: string;
  autor: string;
  /** A última mão no recado: a edição, ou a criação. */
  quando: string;
  /** Mudou (ou chegou) e quem está olhando ainda não abriu no mural. */
  novo: boolean;
  eu: string | null;
  /** O mural pediu para soltar: a janelinha sai com a animação dela. */
  soltando: boolean;
  onMudar: (f: Fixado) => void;
  onMarcar?: (linha: number) => void;
  onAbrirNoMural: () => void;
  onSoltar: () => void;
}) {
  const { saindo, fechar } = useSaidaSuave(onSoltar);
  useEffect(() => { if (soltando) fechar(); }, [soltando, fechar]);

  /** A medida durante o arrasto: só vai para o armazenamento ao soltar. */
  const [movendo, setMovendo] = useState<Fixado | null>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const [, redesenhar] = useState(0);
  useEffect(() => {
    const aoMudarATela = () => redesenhar(n => n + 1);
    window.addEventListener('resize', aoMudarATela);
    return () => window.removeEventListener('resize', aoMudarATela);
  }, []);
  const f = caber(movendo ?? fixado);

  /** Arrastar, para mover ou para dimensionar: o ponteiro fica preso à peça,
   *  então passar por cima de um quadro não solta nem arrasta nada dele. */
  function arrastar(e: React.PointerEvent<HTMLElement>, calcular: (dx: number, dy: number) => Fixado) {
    if (e.button !== 0) return;
    const alvo = e.currentTarget;
    const { clientX, clientY, pointerId } = e;
    let ultimo: Fixado | null = null;
    alvo.setPointerCapture(pointerId);
    const mover = (m: PointerEvent) => {
      const dx = m.clientX - clientX, dy = m.clientY - clientY;
      // Um clique treme um ou dois pixels, e isso não é arrastar.
      if (!ultimo && Math.abs(dx) + Math.abs(dy) < 4) return;
      ultimo = caber(calcular(dx, dy));
      setMovendo(ultimo);
    };
    const soltar = () => {
      alvo.removeEventListener('pointermove', mover);
      alvo.removeEventListener('pointerup', soltar);
      alvo.removeEventListener('pointercancel', soltar);
      setMovendo(null);
      if (ultimo) onMudar(ultimo);
    };
    alvo.addEventListener('pointermove', mover);
    alvo.addEventListener('pointerup', soltar);
    alvo.addEventListener('pointercancel', soltar);
  }

  const moverPor = (dx: number, dy: number): Fixado => ({ ...f, direita: f.direita - dx, topo: f.topo + dy });
  /** O canto é o de baixo à direita: a borda esquerda fica onde está. */
  const esticarPor = (dx: number, dy: number, altura: number): Fixado => {
    const largura = entre(f.largura + dx, LARGURA_MIN, f.largura + f.direita - BORDA);
    return { ...f, largura, direita: f.direita - (largura - f.largura), altura: altura + dy };
  };

  /** O teclado também move e dimensiona: o arrasto não pode ser o único jeito. */
  const setas = (e: React.KeyboardEvent, aplicar: (dx: number, dy: number) => Fixado) => {
    if (e.target !== e.currentTarget) return;
    const d = ({ ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] } as Record<string, number[]>)[e.key];
    if (!d) return;
    e.preventDefault();
    onMudar(caber(aplicar(d[0], d[1])));
  };
  const alturaAgora = () => corpo.current?.offsetHeight ?? ALTURA_MIN;

  const primeiraLinha = texto.split('\n').map(textoSemMarcas).find(Boolean)
    ?.replace(/@\[([^\]]+)\]\([^)]+\)/g, '@$1') ?? 'Recado';

  return createPortal(
    <section className={`recado-fixado${movendo ? ' movendo' : ''}${saindo ? ' saindo' : ''}`}
      aria-label={`Recado fixado de ${autor}`}
      style={{ right: f.direita, top: f.topo, width: f.largura }}>
      <div className="recado-fixado-topo" tabIndex={0} role="group"
        aria-label="Mover o recado fixado com as setas" title="Arraste para mover"
        onPointerDown={e => { if (!(e.target as Element).closest('button')) arrastar(e, moverPor); }}
        onKeyDown={e => setas(e, moverPor)}>
        <span className="recado-fixado-ico"><IconAlfinete size={14} /></span>
        {/* Recolhido, o que identifica a janelinha é o recado, e não quem o
            escreveu. */}
        <span className="recado-fixado-quem troca" key={f.recolhido ? 'linha' : 'autor'}>
          {f.recolhido ? <strong>{primeiraLinha}</strong> : (
            <>
              <strong>{autor}</strong>
              <span>{instante(quando)}</span>
            </>
          )}
        </span>
        {novo && <span className="mural-nota-nova surge" title="Mudou desde a última vez que você abriu o mural">nova</span>}
        <button type="button" className="mural-nota-acao" aria-expanded={!f.recolhido}
          title={f.recolhido ? 'Expandir' : 'Recolher'} aria-label={f.recolhido ? 'Expandir o recado' : 'Recolher o recado'}
          onClick={() => onMudar({ ...fixado, recolhido: !fixado.recolhido })}>
          <span className={`entrega-seta${f.recolhido ? '' : ' aberta'}`}><IconChevronRight size={13} /></span>
        </button>
        <button type="button" className="mural-nota-acao" title="Abrir no mural" aria-label="Abrir o recado no mural"
          onClick={onAbrirNoMural}>
          <IconMural size={14} />
        </button>
        <button type="button" className="mural-nota-acao" title="Desafixar da tela" aria-label="Desafixar o recado da tela"
          onClick={fechar}>
          <IconX size={13} />
        </button>
      </div>

      <div className={`revelar${f.recolhido ? '' : ' aberto'}`} aria-hidden={f.recolhido}>
        <div>
          <div className="recado-fixado-corpo" ref={corpo}
            style={{ height: f.altura ?? undefined, maxHeight: `calc(100vh - ${f.topo + CABECA + BORDA}px)` }}>
            <TextoDoComentario texto={texto} eu={eu} onMarcar={onMarcar} />
          </div>
          <button type="button" className="recado-fixado-canto" tabIndex={f.recolhido ? -1 : 0}
            title="Arraste para mudar o tamanho" aria-label="Mudar o tamanho do recado fixado com as setas"
            onPointerDown={e => { const a = alturaAgora(); arrastar(e, (dx, dy) => esticarPor(dx, dy, a)); }}
            onKeyDown={e => { const a = alturaAgora(); setas(e, (dx, dy) => esticarPor(dx, dy, a)); }} />
        </div>
      </div>
    </section>,
    document.body,
  );
}
