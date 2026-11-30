// ─────────────────────────────────────────────────────────────────────────────
//  Os balões de aviso do canto da tela: o desenho e a fila.
//
//  O contrato e o gancho moram em `lib/toast`. Aqui fica quem desenha os balões,
//  que morava no `AdminApp` e saiu quando o quadro do cliente passou a abrir a
//  ficha de tarefa: ela avisa o que gravou e o que deu errado, e fora do portal
//  ninguém desenhava esses avisos.
//
//  O `AdminApp` monta a própria fila e usa só o `ToastContainer`; a página que
//  vive fora dele usa o `ProvedorDeAvisos`, que traz a fila junto.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconAlert, IconBalao, IconCheck, IconX } from './icons';
import { ToastContext, type ToastItem } from '../lib/toast';

/** O selo de cada tipo de aviso. A cor vem da folha (`.toast-success` etc.),
 *  pelos tokens: verde, vermelho e o limão da marca para o informativo. */
const TOAST_ICONE: Record<ToastItem['type'], typeof IconCheck> = {
  success: IconCheck,
  error: IconAlert,
  info: IconBalao,
};

/** Quanto o aviso fica na tela. A barra do pé conta o mesmo tempo. */
const TOAST_DURACAO = 4000;

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const [exiting, setExiting] = useState(false);
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const Icone = TOAST_ICONE[item.type];

  function leave() {
    setExiting(true);
    setTimeout(() => onDismiss(item.id), 320);
  }

  // Com o ponteiro em cima o aviso espera; saindo, o tempo recomeça inteiro -
  // e a barra do pé volta cheia junto, para contar a mesma coisa.
  useEffect(() => {
    if (hovered) { if (timerRef.current) clearTimeout(timerRef.current); return; }
    timerRef.current = setTimeout(leave, TOAST_DURACAO);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [hovered]);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`toast-balao toast-${item.type}${exiting ? ' saindo' : ''}${hovered ? ' parado' : ''}`}
      role={item.type === 'error' ? 'alert' : 'status'}
      style={{ ['--toast-duracao' as string]: `${TOAST_DURACAO}ms` }}
    >
      <span className="toast-ico" aria-hidden="true"><Icone size={14} /></span>
      <div className="toast-texto">
        <p className="toast-title">{item.title}</p>
        {item.message && <p className="toast-message">{item.message}</p>}
      </div>
      <button type="button" className="toast-close" onClick={leave} aria-label="Fechar aviso">
        <IconX size={12} />
      </button>
      <span className="toast-tempo" aria-hidden="true" />
    </div>
  );
}

export function ToastContainer({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (!items.length) return null;
  return createPortal(
    <div className="toast-cais">
      {items.map(t => (
        <div key={t.id} style={{ pointerEvents: 'auto' }}>
          <Toast item={t} onDismiss={onDismiss} />
        </div>
      ))}
    </div>,
    document.body
  );
}

/** A fila e o desenho juntos, para a página que vive fora do portal. */
export function ProvedorDeAvisos({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<ToastItem[]>([]);
  const toast = useCallback((type: ToastItem['type'], title: string, message?: string) => {
    const id = Math.random().toString(36).slice(2);
    setItens(prev => [...prev, { id, type, title, message }]);
  }, []);
  const valor = useMemo(() => ({ toast }), [toast]);
  return (
    <ToastContext.Provider value={valor}>
      {children}
      <ToastContainer items={itens} onDismiss={id => setItens(prev => prev.filter(t => t.id !== id))} />
    </ToastContext.Provider>
  );
}
