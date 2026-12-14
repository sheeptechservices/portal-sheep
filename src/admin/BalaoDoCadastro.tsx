// ─────────────────────────────────────────────────────────────────────────────
//  O balão do cadastro incompleto, ao lado do menu.
//
//  Uma lista do que falta, com cada passo levando ao bloco dele no Perfil. Não
//  tem botão de fechar: some quando o cadastro fica completo, e só então. O que
//  dá para fazer é recolher - o título com o percentual continua à vista -,
//  porque um balão que tampa a tela o dia inteiro atrapalharia o trabalho. Na
//  próxima vez que o portal abrir, ele volta aberto.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconArrowRight, IconCheckCircle, IconChevronDown, IconMarcoPlanejado } from '../components/icons';
import { ContaAnimada } from '../components/ContaAnimada';
import { aoGravarCadastro, pedirBlocoDoCadastro } from '../lib/avisoDoCadastro';
import type { EstadoDoCadastro, IdDoPasso } from '../lib/cadastroCompleto';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { CORTE_CELULAR } from '../lib/useCelular';

const CHAVE_RECOLHIDO = 'sheep_balao_cadastro_recolhido';
/** Quanto a lista toda marcada fica na tela antes de o balão sair. */
const DESPEDIDA_MS = 4000;

export function BalaoDoCadastro({ token, onAbrirPerfil }: { token: string; onAbrirPerfil: () => void }) {
  const [estado, setEstado] = useState<EstadoDoCadastro | null>(null);
  /** Já se viu incompleto nesta visita: só aí faz sentido comemorar o fim. Quem
   *  chega com tudo pronto não vê balão nenhum. */
  const [faltava, setFaltava] = useState(false);
  const [saiu, setSaiu] = useState(false);

  const ler = useCallback(async () => {
    try {
      const r = await fetch('/api/admin-data?action=cadastro_situacao', { headers: { 'x-admin-session': token } });
      if (!r.ok) return;
      const d = await r.json() as EstadoDoCadastro;
      if (!Array.isArray(d?.passos)) return;
      setEstado(d);
      // Tirar um arquivo depois de completar traz o balão de volta.
      if (!d.completo) { setFaltava(true); setSaiu(false); }
    } catch { /* sem resposta, sem balão: a próxima leitura tenta de novo */ }
  }, [token]);

  useEffect(() => { void ler(); return aoGravarCadastro(() => void ler()); }, [ler]);

  if (!estado || !faltava || saiu) return null;
  return <Balao estado={estado} onAbrirPerfil={onAbrirPerfil} onSair={() => setSaiu(true)} />;
}

function Balao({ estado, onAbrirPerfil, onSair }: {
  estado: EstadoDoCadastro; onAbrirPerfil: () => void; onSair: () => void;
}) {
  const [recolhido, setRecolhido] = useState(() => {
    // No celular nasce recolhido: aberto, tomaria metade da tela.
    try { return sessionStorage.getItem(CHAVE_RECOLHIDO) === '1' || window.matchMedia(CORTE_CELULAR).matches; } catch { return false; }
  });
  const { saindo, fechar } = useSaidaSuave(onSair, 220);
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;

  // Completou: mostra tudo marcado por um instante e sai sozinho.
  useEffect(() => {
    if (!estado.completo) return;
    const t = window.setTimeout(() => fecharRef.current(), DESPEDIDA_MS);
    return () => window.clearTimeout(t);
  }, [estado.completo]);

  function alternar() {
    setRecolhido(v => {
      try { sessionStorage.setItem(CHAVE_RECOLHIDO, v ? '0' : '1'); } catch { /* vale só até recarregar */ }
      return !v;
    });
  }
  function irPara(id: IdDoPasso) {
    pedirBlocoDoCadastro(id);
    onAbrirPerfil();
  }

  const primeiro = estado.passos.find(p => p.faltam > 0);
  return (
    <aside className={`balao-cadastro${recolhido ? ' recolhido' : ''}${saindo ? ' saindo' : ''}`} aria-label="Complete seu cadastro">
      <button type="button" className="balao-cadastro-topo" aria-expanded={!recolhido} onClick={alternar}
        title={recolhido ? 'Ver o que falta' : 'Recolher'}>
        <span className="balao-cadastro-titulo">
          <strong>{estado.completo ? 'Cadastro completo' : 'Complete seu cadastro'}</strong>
          <span className="balao-cadastro-valor"><ContaAnimada valor={`${estado.percentual}%`} /></span>
          <span className={`balao-cadastro-seta${recolhido ? ' virada' : ''}`} aria-hidden="true"><IconChevronDown size={13} /></span>
        </span>
        <span className="balao-cadastro-barra" aria-hidden="true"><span style={{ width: `${estado.percentual}%` }} /></span>
      </button>

      <div className={`revelar${recolhido ? '' : ' aberto'}`}>
        <div>
          <div className="balao-cadastro-corpo">
            <p className="balao-cadastro-nota">
              {estado.completo
                ? 'Obrigado! Está tudo certo com os seus dados.'
                : 'Precisamos destes dados para o seu contrato e os pagamentos.'}
            </p>
            <ul className="balao-cadastro-lista">
              {estado.passos.map(p => {
                const feito = p.faltam === 0;
                return (
                  <li key={p.id}>
                    <button type="button" className={`balao-cadastro-passo${feito ? ' feito' : ''}`}
                      tabIndex={recolhido ? -1 : 0} onClick={() => irPara(p.id)}
                      aria-label={`${p.titulo}: ${feito ? 'concluído' : 'pendente'}. Abrir no Perfil`}>
                      <span className="balao-cadastro-marca">
                        {feito ? <IconCheckCircle size={16} /> : <IconMarcoPlanejado size={16} />}
                      </span>
                      <span className="balao-cadastro-nome">{p.titulo}</span>
                      {!feito && (
                        <span className="balao-cadastro-falta">
                          {p.arquivo ? 'enviar' : p.faltam === p.total ? 'preencher' : p.faltam === 1 ? 'falta 1' : `faltam ${p.faltam}`}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            {primeiro && (
              <button type="button" className="btn btn-primary btn-sm balao-cadastro-ir"
                tabIndex={recolhido ? -1 : 0} onClick={() => irPara(primeiro.id)}>
                Completar agora <IconArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
