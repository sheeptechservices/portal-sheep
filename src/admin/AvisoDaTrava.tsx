// ─────────────────────────────────────────────────────────────────────────────
//  O bloqueio de etapa, com a saída: quem no projeto pode mover.
//
//  É uma caixa, e não um balão: o balão some em segundos, e aqui há nomes para
//  ler e alguém para procurar. O card já voltou para o lugar dele quando ela
//  abre; fechar não desfaz nem confirma nada.
// ─────────────────────────────────────────────────────────────────────────────
import { Dialogo } from '../components/Dialogo';
import { regraDaEtapa, type Trava } from '../lib/moverEtapa';
import { Avatar } from './FormularioTarefa';

/** O que foi barrado. Mais de uma trava quando o lote mistura projetos. */
export interface Barrado {
  travas: Trava[];
  /** O título, quando não é o de mover uma tarefa só. */
  titulo?: string;
}

export function AvisoDaTrava({ barrado, onFechar }: { barrado: Barrado; onFechar: () => void }) {
  // Uma vez por projeto: cinco tarefas do mesmo projeto têm a mesma resposta.
  const travas = [...new Map(barrado.travas.map(t => [t.projetoId, t])).values()];
  if (!travas.length) return null;
  return (
    <Dialogo
      titulo={barrado.titulo ?? `Você não move para "${travas[0].etapa}"`}
      descricao={`${regraDaEtapa(travas[0])}. O papel é o de cada pessoa na equipe do projeto.`}
      rotuloOk="Entendi" soOk perigo={false} largura={380}
      onFechar={onFechar} onConfirmar={onFechar}>
      <div className="trava-projetos">
        {travas.map(t => (
          <div key={t.projetoId}>
            <p className="trava-rotulo">{t.projeto ? `Quem pode em ${t.projeto}` : 'Quem pode neste projeto'}</p>
            {t.quem.length > 0 ? (
              <ul className="trava-quem">
                {t.quem.map(m => (
                  <li key={m.id}>
                    <Avatar nome={m.nome} foto={m.foto_url} size={26} />
                    <span className="trava-nome">{m.nome}</span>
                    <span className="trava-papel">{m.papel}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="trava-ninguem">
                Ninguém da equipe tem esse papel hoje. Peça a um Master ou Admin, que sempre movem.
              </p>
            )}
          </div>
        ))}
      </div>
    </Dialogo>
  );
}
