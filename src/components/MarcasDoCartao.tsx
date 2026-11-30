// ─────────────────────────────────────────────────────────────────────────────
//  O prazo e a prioridade do card de tarefa, uma peça só para todo quadro.
//
//  Moram fora de `admin` porque o quadro do cliente (`src/publico`) desenha o
//  mesmo card, e nada de lá importa de `admin`: quem abre o link do cliente não
//  baixa o código do portal. O card interno (`CartaoDaTarefa`) usa estas mesmas.
// ─────────────────────────────────────────────────────────────────────────────
import { ICONE_PRIORIDADE, PRIORIDADE_PADRAO } from '../lib/prioridades';
import { dia as fmtData } from '../lib/datas';
import { IconCalendario } from './icons';

/** Dias até o prazo. Negativo é atraso. */
function diasPara(iso: string | null): number | null {
  if (!iso) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - hoje.getTime()) / 86400000);
}

/** Prazo em texto, vermelho quando venceu e a tarefa não terminou. */
export function Prazo({ iso, concluida }: { iso: string | null; concluida: boolean }) {
  if (!iso) return null;
  const dias = diasPara(iso);
  const atrasado = dias !== null && dias < 0 && !concluida;
  return (
    <span
      title={atrasado ? `${Math.abs(dias)} dia(s) de atraso` : undefined}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, whiteSpace: 'nowrap',
        color: atrasado ? 'var(--red)' : 'var(--gray2)', fontWeight: atrasado ? 700 : 500,
      }}>
      <IconCalendario size={12} />
      {fmtData(iso)}
    </span>
  );
}

/** A prioridade em ícone, com o nome na dica. */
export function Prioridade({ valor }: { valor?: string | null }) {
  const nivel = valor || PRIORIDADE_PADRAO;
  const Icone = ICONE_PRIORIDADE[nivel];
  if (!Icone) return null;
  return (
    <span title={`Prioridade: ${nivel}`} style={{ display: 'inline-flex', color: 'var(--gray)' }}>
      <Icone size={14} />
    </span>
  );
}
