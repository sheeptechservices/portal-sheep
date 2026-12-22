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
 *
 * Clicar no nome de um chip abre o nome para editar ali mesmo: Enter ou sair
 * gravam, Esc desiste. Vazio desiste também - tirar alguém é o X. Um nome que
 * já está na lista junta os dois chips num só.
 */
export function CampoPontosFocais({ id, valor, sugestoes, onChange, onRenomear }: {
  id?: string;
  valor: string[];
  sugestoes: string[];
  onChange: (v: string[]) => void;
  /** Avisa a troca de nome, para quem guarda algo pelo nome (o contato) levar
   *  junto. Chega depois do `onChange`. */
  onRenomear?: (antigo: string, novo: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState('');

  function editar(nome: string) {
    setEditando(nome);
    setRascunho(nome);
    setAberto(false);
  }

  /** Grava o nome editado no lugar do antigo, na mesma posição da lista. */
  function renomear() {
    const antigo = editando;
    setEditando(null);
    if (antigo === null) return;
    const [novo] = limparPontosFocais([rascunho]);
    if (!novo || novo === antigo) return;
    const outro = valor.find(x => x !== antigo && chaveDoNome(x) === chaveDoNome(novo));
    // Já estava na lista com essa grafia: os dois viram um só, o que já existia.
    const lista = outro ? valor.filter(x => x !== antigo) : valor.map(x => (x === antigo ? novo : x));
    onChange(limparPontosFocais(lista));
    onRenomear?.(antigo, outro ?? novo);
  }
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
        <span key={nome} className={`campo-nomes-chip surge${editando === nome ? ' editando' : ''}`}>
          {editando === nome ? (
            // O campo nasce no clique, e não fica montado escondido: o foco e a
            // seleção vêm na montagem, e a primeira tecla já substitui o nome.
            <input autoFocus onFocus={e => e.currentTarget.select()} className="campo-nomes-editar troca" value={rascunho}
              aria-label={`Nome de ${nome}`} size={Math.max(rascunho.length, 4)} autoComplete="off"
              onClick={e => e.stopPropagation()}
              onChange={e => setRascunho(e.target.value)}
              onBlur={renomear}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); renomear(); }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEditando(null); }
              }} />
          ) : (
            <button type="button" className="campo-nomes-nome troca" title={`Editar o nome de ${nome}`}
              onClick={e => { e.stopPropagation(); editar(nome); }}>
              {nome}
            </button>
          )}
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
