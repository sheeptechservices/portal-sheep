import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconAlert, IconCheckCircle, IconDownload, IconDoc, IconSpinner, IconX } from '../components/icons';
import { TextoRico } from '../components/TextoRico';
import { Dialogo } from '../components/Dialogo';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
import { textoEmHtml } from '../lib/marcacao';
import { escHtml, imprimirHtml } from '../lib/exportarTarefas';
import { instante } from '../lib/datas';
import {
  FINALIDADES, NOME_DO_TERMO, VARIAVEIS, textoDoTermo,
  type Finalidade, type Termo,
} from '../lib/privacidade';

// ─────────────────────────────────────────────────────────────────────────────
//  A privacidade de quem é da casa: o aceite na entrada do portal, a leitura de
//  cada termo e o bloco de termos do Perfil.
//
//  O que vale está em `src/lib/privacidade.ts` (os textos e as versões) e em
//  `api/_privacidade.ts` (o histórico de aceites). Aqui é só a tela.
// ─────────────────────────────────────────────────────────────────────────────

export interface DecisaoDePrivacidade { aceito: boolean; versao: string; em: string; retirado_em: string | null }
export interface EstadoDePrivacidade {
  finalidades: Record<Finalidade, DecisaoDePrivacidade | null>;
  pendentes: Finalidade[];
  versoes: Record<Termo, string>;
}

type Api = (corpo: Record<string, unknown>) => Promise<any>;

/** Grava as decisões e devolve o estado novo, ou o erro do servidor. */
export async function decidirPrivacidade(api: Api, decisoes: Partial<Record<Finalidade, boolean>>):
  Promise<{ ok: true; estado: EstadoDePrivacidade } | { ok: false; erro: string }> {
  const r = await api({ action: 'privacidade_decidir', decisoes }).catch(() => null);
  if (!r?.ok) return { ok: false, erro: r?.error ?? 'O servidor não respondeu. Tente de novo.' };
  return { ok: true, estado: r.privacidade };
}

/** Baixa o termo em PDF, pela impressão do navegador, na versão pedida. */
export function baixarTermo(termo: Termo, versao?: string) {
  const t = textoDoTermo(termo, versao);
  imprimirHtml(`${NOME_DO_TERMO[termo]} - versão ${t.versao}`, `
@page { size: A4; margin: 20mm 18mm; }
body { margin:0; font-family: Calibri, 'Segoe UI', system-ui, sans-serif; color:#000; font-size:10.5pt; line-height:1.5; }
h1 { font-size:16pt; margin:0 0 1mm; }
.sub { margin:0 0 7mm; font-size:9pt; color:#555; }
p { margin:0 0 3mm; }
ul { margin:0 0 3mm; padding-left:6mm; }
li { margin-bottom:1.5mm; }
`, `<h1>${escHtml(t.titulo)}</h1>`
    + `<p class="sub">Versão ${escHtml(t.versao)}, vigente a partir de ${escHtml(t.vigencia)} · ${escHtml(VARIAVEIS.razaoSocial)}, CNPJ ${escHtml(VARIAVEIS.cnpj)}</p>`
    + textoEmHtml(t.texto));
}

/**
 * Um termo para ler, no modal do meio da tela, com o botão de baixar. Abre por
 * cima de qualquer coisa, inclusive do aceite da entrada.
 */
export function LeituraDoTermo({ termo, versao, onFechar }: { termo: Termo; versao?: string; onFechar: () => void }) {
  const { saindo, fechar } = useSaidaSuave(onFechar);
  const fundo = useFecharNoFundo(fechar);
  const t = textoDoTermo(termo, versao);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); } };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [fechar]);
  return createPortal(
    <div className={`admin-modal-overlay${saindo ? ' saindo' : ''}`} style={{ zIndex: 10060 }} {...fundo}>
      <div className="modal-central priv-leitura" role="dialog" aria-modal="true" aria-label={t.titulo}
        onClick={e => e.stopPropagation()}>
        <div className="priv-topo">
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="painel-rotulo">Versão {t.versao} · vigente a partir de {t.vigencia}</p>
            <h2 className="priv-titulo">{t.titulo}</h2>
          </div>
          <button type="button" className="rodape-icone" onClick={() => baixarTermo(termo, t.versao)}
            title="Baixar em PDF" aria-label="Baixar em PDF">
            <IconDownload size={14} />
          </button>
          <button type="button" className="rodape-icone" onClick={fechar} title="Fechar" aria-label="Fechar">
            <IconX size={14} />
          </button>
        </div>
        <div className="priv-corpo">
          <TextoRico texto={t.texto} className="priv-texto" />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A linha de uma finalidade: a caixa de marcar, o texto dela e o termo para
 *  ler. A caixa é um `<input type="checkbox">` da casa, como o documento pede. */
function LinhaDaFinalidade({ id, marcada, travada, versaoNova, onMarcar, onLer, rodape }: {
  id: Finalidade; marcada: boolean; travada?: boolean; versaoNova?: boolean;
  onMarcar: (v: boolean) => void; onLer: () => void; rodape?: ReactNode;
}) {
  const f = FINALIDADES.find(x => x.id === id)!;
  return (
    <div className={`priv-linha${marcada ? ' marcada' : ''}`}>
      <label className="priv-caixa">
        <input type="checkbox" className="form-checkbox" checked={marcada} disabled={travada}
          onChange={e => onMarcar(e.target.checked)} />
        <span className="priv-caixa-textos">
          <span className="priv-caixa-nome">
            {f.nome}
            {f.obrigatoria ? <span className="priv-etiqueta">Obrigatório</span> : <span className="priv-etiqueta leve">Opcional</span>}
            {versaoNova && <span className="priv-etiqueta nova">Versão nova</span>}
          </span>
          <span className="priv-caixa-texto">{f.caixa}</span>
          {rodape}
        </span>
      </label>
      <button type="button" className="priv-ler" onClick={onLer}>
        <IconDoc size={13} /> {f.termo === 'aviso' ? 'Ler o aviso' : 'Ler o termo'}
      </button>
    </div>
  );
}

/**
 * O aceite na entrada do portal. Abre antes de qualquer tela quando há termo
 * pendente: o Aviso nunca aceito, ou um termo que mudou de versão. Só pergunta
 * o que está pendente, e nada vem marcado. Não fecha sem decidir: sem o Aviso
 * aceito, a saída é sair do portal.
 */
export function AceiteDePrivacidade({ estado, api, onConcluido, onSair }: {
  estado: EstadoDePrivacidade;
  api: Api;
  onConcluido: (novo: EstadoDePrivacidade) => void;
  onSair: () => void;
}) {
  const pendentes = FINALIDADES.filter(f => estado.pendentes.includes(f.id));
  const [marcadas, setMarcadas] = useState<Partial<Record<Finalidade, boolean>>>({});
  const [lendo, setLendo] = useState<Termo | null>(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [saindo, setSaindo] = useState(false);
  const precisaCiencia = estado.pendentes.includes('ciencia');
  const pode = !precisaCiencia || !!marcadas.ciencia;
  const primeiraVez = !estado.finalidades.ciencia;

  async function continuar() {
    if (!pode || gravando) return;
    setGravando(true);
    setErro(null);
    // O que ficou desmarcado também vai: recusar é uma decisão, e entra no
    // histórico como tal.
    const decisoes = Object.fromEntries(pendentes.map(f => [f.id, !!marcadas[f.id]]));
    const r = await decidirPrivacidade(api, decisoes);
    if (!r.ok) { setGravando(false); setErro(r.erro); return; }
    // A saída anima antes de o portal aparecer por baixo.
    setSaindo(true);
    window.setTimeout(() => onConcluido(r.estado), 180);
  }

  return createPortal(
    <div className={`admin-modal-overlay priv-fundo${saindo ? ' saindo' : ''}`} style={{ zIndex: 10050 }}>
      <div className="modal-central priv-aceite" role="dialog" aria-modal="true" aria-labelledby="priv-aceite-titulo">
        <div className="priv-topo">
          <div style={{ flex: 1, minWidth: 0 }}>
            <p className="painel-rotulo">Privacidade</p>
            <h2 className="priv-titulo" id="priv-aceite-titulo">
              {primeiraVez ? 'Antes de começar' : 'Os termos mudaram'}
            </h2>
          </div>
        </div>
        <div className="priv-corpo">
          <p className="priv-intro">
            {primeiraVez
              ? 'O portal guarda os dados do seu cadastro. Leia o Aviso de Privacidade e escolha o que você autoriza. Os usos opcionais podem ser recusados sem nenhum prejuízo ao contrato, e você muda de ideia quando quiser, no seu Perfil.'
              : 'Um termo que você já tinha visto ganhou uma versão nova. Leia e confirme o que vale a partir de agora. Os usos opcionais seguem opcionais.'}
          </p>
          <div className="priv-lista">
            {pendentes.map(f => {
              const antes = estado.finalidades[f.id];
              const nova = !!antes && antes.versao !== estado.versoes[f.termo];
              const mudou = nova ? textoDoTermo(f.termo).mudou?.[f.id] : undefined;
              // Nada vem marcado, nem o que a pessoa já tinha autorizado: sem
              // este aviso, um "Continuar" apressado apagaria os dados dela.
              const perde = nova && antes.aceito && !f.obrigatoria;
              return (
                <LinhaDaFinalidade key={f.id} id={f.id} marcada={!!marcadas[f.id]} versaoNova={nova}
                  onMarcar={v => setMarcadas(m => ({ ...m, [f.id]: v }))}
                  onLer={() => setLendo(f.termo)}
                  rodape={(mudou || perde) && (
                    <>
                      {mudou && <span className="priv-mudou">{mudou}</span>}
                      {perde && (
                        <div className={`revelar${marcadas[f.id] ? '' : ' aberto'}`}>
                          <div>
                            <span className="priv-perde">
                              <IconAlert size={13} />
                              <span>Você já tinha autorizado. Se continuar sem marcar, a autorização é retirada e os dados deste uso são apagados.</span>
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  )} />
              );
            })}
          </div>
          {erro && <p className="form-error surge" role="alert" style={{ marginTop: 12 }}>{erro}</p>}
        </div>
        <div className="priv-rodape">
          <button type="button" className="btn btn-secondary" onClick={onSair}>Sair do portal</button>
          <button type="button" className="btn btn-primary" disabled={!pode || gravando}
            title={!pode ? 'Marque a ciência do Aviso de Privacidade para continuar' : undefined}
            onClick={() => void continuar()}>
            {gravando && <IconSpinner size={13} />} Continuar
          </button>
        </div>
      </div>
      {lendo && <LeituraDoTermo termo={lendo} onFechar={() => setLendo(null)} />}
    </div>,
    document.body,
  );
}

/**
 * O bloco 5 do cadastro, no Perfil: o que a pessoa aceitou, em que versão e
 * quando, a leitura de cada termo e as caixas dos usos opcionais, para marcar
 * ou desmarcar a qualquer momento. Desmarcar apaga os dados daquele uso, e por
 * isso pede confirmação. Marcar grava no gesto e volta atrás se o servidor
 * recusar.
 */
export function BlocoDeTermos({ estado, api, onMudou, toast }: {
  estado: EstadoDePrivacidade;
  api: Api;
  onMudou: (novo: EstadoDePrivacidade) => void;
  toast: (tipo: 'success' | 'error' | 'info', titulo: string, texto?: string) => void;
}) {
  const [lendo, setLendo] = useState<{ termo: Termo; versao?: string } | null>(null);
  const [retirando, setRetirando] = useState<Finalidade | null>(null);

  async function decidir(f: Finalidade, v: boolean) {
    const antes = estado;
    const agora = new Date().toISOString();
    const versao = estado.versoes[FINALIDADES.find(x => x.id === f)!.termo];
    onMudou({
      ...estado,
      finalidades: { ...estado.finalidades, [f]: { aceito: v, versao, em: agora, retirado_em: v ? null : agora } },
    });
    const r = await decidirPrivacidade(api, { [f]: v });
    if (!r.ok) { onMudou(antes); toast('error', 'A autorização não mudou', r.erro); return; }
    onMudou(r.estado);
    if (!v) toast('success', 'Autorização retirada', 'Os dados desse uso foram apagados.');
  }

  return (
    <div className="priv-lista">
      {FINALIDADES.map(f => {
        const d = estado.finalidades[f.id];
        const marcada = !!d?.aceito;
        return (
          <LinhaDaFinalidade key={f.id} id={f.id} marcada={marcada} travada={f.obrigatoria && marcada}
            versaoNova={!!d && d.versao !== estado.versoes[f.termo]}
            onMarcar={v => { if (!v && !f.obrigatoria) setRetirando(f.id); else if (v) void decidir(f.id, true); }}
            onLer={() => setLendo({ termo: f.termo, versao: d?.aceito ? d.versao : undefined })}
            rodape={d && (
              <span className="priv-registro">
                {d.aceito
                  ? <><IconCheckCircle size={11} /> Aceito em {instante(d.em)}, versão {d.versao}</>
                  : d.retirado_em ? `Retirado em ${instante(d.retirado_em)}` : `Recusado em ${instante(d.em)}`}
              </span>
            )} />
        );
      })}
      <p className="form-hint" style={{ margin: '4px 0 0' }}>
        Pedidos e dúvidas sobre privacidade: <a href={`mailto:${VARIAVEIS.emailPrivacidade}`}>{VARIAVEIS.emailPrivacidade}</a>.
        Responsável: {VARIAVEIS.encarregado}.
      </p>
      {lendo && <LeituraDoTermo termo={lendo.termo} versao={lendo.versao} onFechar={() => setLendo(null)} />}
      {retirando && (
        <Dialogo
          titulo="Retirar a autorização?"
          descricao={`Os dados de "${FINALIDADES.find(x => x.id === retirando)!.nome}" são apagados agora, e o bloco some do cadastro. Você pode autorizar de novo quando quiser.`}
          rotuloOk="Retirar e apagar"
          perigo
          onFechar={() => setRetirando(null)}
          onConfirmar={() => { const f = retirando; setRetirando(null); void decidir(f, false); }}
        />
      )}
    </div>
  );
}
