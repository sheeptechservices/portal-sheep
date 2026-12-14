import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconX } from './icons';
import { ancorar, LISTA_FECHADA, type PosicaoDaLista } from '../lib/ancorar';
import { chaveDoNome, limparPontosFocais, MAX_PONTOS_FOCAIS } from '../lib/pontosFocais';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';

/**
 * Um ou mais nomes, cada um num chip, com o campo de escrever ao lado deles.
 *
 * Enter, vírgula ou sair do campo fecham o nome; Backspace no campo vazio tira
 * o último. A lista que abre sugere quem já é ponto focal em outra entrega do
 * projeto, para a mesma pessoa não nascer com duas grafias.
 */
export function CampoPontosFocais({ id, valor, sugestoes, onChange }: {
  id?: string;
  valor: string[];
  sugestoes: string[];
  onChange: (v: string[]) => void;
}) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<PosicaoDaLista>(LISTA_FECHADA);
  const caixaRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  useDropdownDismiss(aberto, [caixaRef, dropRef], () => setAberto(false));

  const cheio = valor.length >= MAX_PONTOS_FOCAIS;
  const escolhidos = new Set(valor.map(chaveDoNome));
  const q = chaveDoNome(texto);
  const combinam = sugestoes
    .filter(s => !escolhidos.has(chaveDoNome(s)) && (!q || chaveDoNome(s).includes(q)))
    .slice(0, 8);

  function abrir() {
    if (!caixaRef.current) return;
    setPos(ancorar(caixaRef.current, Math.min(combinam.length, 6), 200));
    setAberto(true);
  }

  /** Soma os nomes, com a grafia que o projeto já usa quando ela existe. */
  function somar(nomes: string[]) {
    const daCasa = nomes.map(n => sugestoes.find(s => chaveDoNome(s) === chaveDoNome(n)) ?? n);
    const novo = limparPontosFocais([...valor, ...daCasa]);
    if (novo.length !== valor.length) onChange(novo);
    setTexto('');
  }

  return (
    <div ref={caixaRef} className="campo-nomes" onClick={() => campoRef.current?.focus()}>
      {valor.map(nome => (
        <span key={nome} className="campo-nomes-chip surge">
          <span>{nome}</span>
          <button type="button" aria-label={`Tirar ${nome}`} title={`Tirar ${nome}`}
            onClick={e => { e.stopPropagation(); onChange(valor.filter(x => x !== nome)); }}>
            <IconX size={10} />
          </button>
        </span>
      ))}
      {!cheio && (
        <input id={id} ref={campoRef} value={texto} autoComplete="off"
          placeholder={valor.length ? 'Mais alguém' : 'Nome de quem responde no cliente'}
          onFocus={abrir}
          // Com o foco já aqui, o clique alterna a lista, como em todo dropdown.
          onMouseDown={() => {
            if (document.activeElement !== campoRef.current) return;
            if (aberto) setAberto(false); else abrir();
          }}
          onChange={e => {
            const partes = e.target.value.split(/[,;\n]/);
            if (partes.length > 1) somar(partes); else setTexto(e.target.value);
            abrir();
          }}
          onBlur={() => { if (texto.trim()) somar([texto]); setAberto(false); }}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); if (texto.trim()) somar([texto]); }
            else if (e.key === 'Backspace' && !texto && valor.length) onChange(valor.slice(0, -1));
            else if (e.key === 'Escape' && aberto) { e.stopPropagation(); setAberto(false); }
          }} />
      )}
      {aberto && !cheio && combinam.length > 0 && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width }}>
          {combinam.map(s => (
            <div key={s} className="status-select-option"
              // No mousedown, e sem tirar o foco do campo: dá para somar outro em seguida.
              onMouseDown={e => { e.preventDefault(); somar([s]); }}>
              <span>{s}</span>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
