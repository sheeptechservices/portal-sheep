// ─────────────────────────────────────────────────────────────────────────────
//  O botão de ícone com uma lista curta: o Agrupar e o Ordenar da barra das
//  telas de quadro. Mora em `components` porque a tela de Tarefas e o quadro do
//  cliente usam o mesmo, e os dois devem se comportar igual.
// ─────────────────────────────────────────────────────────────────────────────
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDropdownDismiss } from '../lib/useDropdownDismiss';

export function SeletorLista({ valor, onChange, opcoes, icone: Icone, rotulo }: {
  valor: string;
  onChange: (v: string) => void;
  opcoes: readonly { valor: string; label: string }[];
  icone: (p: { size?: number }) => JSX.Element;
  rotulo: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  useDropdownDismiss(aberto, [triggerRef, dropRef], () => setAberto(false));

  function abrir() {
    const r = triggerRef.current!.getBoundingClientRect();
    // Ancorado pela direita: o botão fica no fim da barra, e abrir para a
    // direita jogaria a lista para fora da tela.
    setPos({ top: r.bottom + 4, left: Math.max(8, r.right - 180) });
    setAberto(a => !a);
  }

  return (
    <>
      <button ref={triggerRef} type="button" className="admin-toolbar-btn" onClick={abrir}
        title={rotulo} aria-label={rotulo} aria-expanded={aberto}>
        <Icone size={14} />
      </button>
      {aberto && createPortal(
        <div ref={dropRef} className="status-select-dropdown"
          style={{ top: pos.top, left: pos.left, width: 180, zIndex: 10050 }}>
          {opcoes.map(o => (
            <div key={o.valor} className={`status-select-option${valor === o.valor ? ' active' : ''}`}
              onClick={() => { onChange(o.valor); setAberto(false); }}>
              {o.label}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
