import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth, useToast, iniciais } from './AdminApp';
import { IconCheck, IconCheckCircle, IconDownload, IconLink, IconSave, IconX } from '../components/icons';
import { rotuloPapel } from './papeis';
import { tempoRelativo } from '../lib/datas';
import { OUTRO_BANCO } from '../lib/bancos';
import { useSaidaSuave } from '../lib/useSaidaSuave';
import { useFecharNoFundo } from '../lib/useFecharNoFundo';
import { linkDe } from '../lib/rotas';
import {
  ARQUIVOS_DO_CADASTRO, SECOES, exportarFicha, paraTela, valorLegivel,
  type ArquivoDoCadastro, type Cadastro, type CampoCadastro, type FormatoFicha,
} from '../lib/cadastro';
import { FINALIDADES } from '../lib/privacidade';
import { instante } from '../lib/datas';
import { baixarPartes, pesoDoArquivo, salvarArquivo } from '../lib/proposta/arquivo';
import { SelectSistema } from '../components/SelectSistema';
import { DatePicker } from '../components/DatePicker';
import type { EstadoDePrivacidade } from './Privacidade';

// ─────────────────────────────────────────────────────────────────────────────
//  A ficha cadastral de uma pessoa, aberta pela tela de Usuários: o que ela
//  preencheu no próprio Perfil, para ler, exportar e mandar o link adiante.
//  Só leitura - quem corrige o cadastro é a própria pessoa, no Perfil.
//
//  O link copiado é `/usuarios/<id>`: abre o portal na tela de Usuários com esta
//  ficha aberta, e só para quem já alcança a tela (o servidor recusa o resto).
// ─────────────────────────────────────────────────────────────────────────────

export interface PessoaResumo {
  id: string;
  nome: string;
  email: string;
  foto_url: string | null;
  papel: string;
}

interface Resposta {
  usuario: PessoaResumo;
  cadastro: Record<string, string>;
  atualizado_em: string | null;
  privacidade: EstadoDePrivacidade;
  arquivos: ArquivoDoCadastro[];
  alocacao: Alocacao;
  alocacao_atualizada_em: string | null;
  alocacao_atualizada_por: string | null;
  projetos: string[];
}

/** O bloco de alocação, que só a Sheep preenche (o bloco 4 do documento de
 *  LGPD). Fica fora do cadastro da pessoa: a gravação do Perfil nunca o toca. */
interface Alocacao {
  projeto?: string; data_inicio?: string; data_termino?: string;
  valor_hora?: string; vigencia?: string; situacao?: string;
}
const SITUACOES = ['Ativo', 'Inativo', 'Encerrado'];

/** Os campos que só existem com a resposta "sim" ao lado. */
function campoVisivel(c: Cadastro, campo: CampoCadastro) {
  if (campo.startsWith('res_')) return c.residencial_diferente === 'sim';
  if (campo.startsWith('brinde_') && campo !== 'brinde_diferente') return c.brinde_diferente === 'sim';
  if (campo.startsWith('banco_outro')) return c.banco === OUTRO_BANCO;
  if (campo === 'presente_gostos') return c.presente_preferencia === 'sheep';
  return true;
}

export function FichaCadastral({ token, pessoa, onFechar }: {
  token: string;
  /** O que a lista já sabe, para o cabeçalho nascer pronto enquanto a ficha chega. */
  pessoa: PessoaResumo;
  onFechar: () => void;
}) {
  const { onSessionExpired } = useAuth();
  const { toast } = useToast();
  const { saindo, fechar } = useSaidaSuave(onFechar);
  const fundo = useFecharNoFundo(fechar);
  const [ficha, setFicha] = useState<{
    cadastro: Cadastro; atualizadoEm: string | null; privacidade: EstadoDePrivacidade | null;
    arquivos: ArquivoDoCadastro[]; projetos: string[];
  } | null>(null);
  const [alocacao, setAlocacao] = useState<Alocacao>({});
  const [alocacaoSalva, setAlocacaoSalva] = useState<Alocacao>({});
  const [alocacaoEm, setAlocacaoEm] = useState<{ em: string | null; por: string | null }>({ em: null, por: null });
  const [erro, setErro] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [semFoto, setSemFoto] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/admin-data?action=usuario_cadastro&id=${encodeURIComponent(pessoa.id)}`,
      { headers: { 'x-admin-session': token } })
      .then(async r => {
        if (r.status === 401) { onSessionExpired(); return; }
        const d: Resposta & { error?: string } = await r.json().catch(() => ({}) as never);
        if (!vivo) return;
        if (!r.ok) { setErro(d?.error ?? 'A ficha não veio. Tente de novo.'); return; }
        setFicha({
          cadastro: paraTela(d.cadastro), atualizadoEm: d.atualizado_em, privacidade: d.privacidade ?? null,
          arquivos: d.arquivos ?? [], projetos: d.projetos ?? [],
        });
        setAlocacao(d.alocacao ?? {});
        setAlocacaoSalva(d.alocacao ?? {});
        setAlocacaoEm({ em: d.alocacao_atualizada_em ?? null, por: d.alocacao_atualizada_por ?? null });
      })
      .catch(() => { if (vivo) setErro('A ficha não veio. Tente de novo.'); });
    return () => { vivo = false; };
  }, [token, pessoa.id, onSessionExpired]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [fechar]);

  async function copiarLink() {
    const url = linkDe({ pagina: 'usuarios', item: pessoa.id });
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
      toast('success', 'Link copiado', 'Abre esta ficha para quem tem acesso à tela de Usuários.');
    } catch {
      toast('error', 'O navegador não deixou copiar', url);
    }
  }

  async function baixarArquivo(a: ArquivoDoCadastro) {
    try {
      const base64 = await baixarPartes(ordem => fetch(
        `/api/admin-data?action=arquivo_cadastro_parte&usuario_id=${encodeURIComponent(pessoa.id)}&tipo=${a.tipo}&ordem=${ordem}`,
        { headers: { 'x-admin-session': token } },
      ).then(r => r.json()), a.partes);
      salvarArquivo(base64, a.mime, a.nome);
    } catch (e) {
      toast('error', 'O arquivo não desceu', e instanceof Error ? e.message : undefined);
    }
  }

  const alocacaoMudou = JSON.stringify(alocacao) !== JSON.stringify(alocacaoSalva);
  /** Grava a alocação: pinta como gravada no gesto, e volta se o servidor recusar. */
  async function gravarAlocacao() {
    if (!alocacaoMudou) return;
    const antes = alocacaoSalva;
    const antesEm = alocacaoEm;
    setAlocacaoSalva(alocacao);
    setAlocacaoEm({ em: new Date().toISOString(), por: null });
    const r = await fetch('/api/admin-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-session': token },
      body: JSON.stringify({ action: 'salvar_alocacao', usuario_id: pessoa.id, dados: alocacao }),
    }).then(x => { if (x.status === 401) onSessionExpired(); return x.json().catch(() => null); }).catch(() => null);
    if (!r?.ok) {
      setAlocacaoSalva(antes);
      setAlocacaoEm(antesEm);
      toast('error', 'A alocação não foi gravada', r?.error ?? 'Tente de novo.');
      return;
    }
    setAlocacaoEm({ em: r.atualizado_em, por: null });
  }
  const mudarAlocacao = (k: keyof Alocacao) => (v: string) => setAlocacao(a => ({ ...a, [k]: v }));

  function exportar(formato: FormatoFicha) {
    if (!ficha) return;
    exportarFicha(formato, { nome: pessoa.nome, email: pessoa.email, papel: rotuloPapel(pessoa.papel) },
      ficha.cadastro, ficha.atualizadoEm);
  }

  // Os blocos que valem para esta pessoa: os opcionais só com a autorização.
  const autorizado = (f?: string) => !f || !!ficha?.privacidade?.finalidades[f as keyof EstadoDePrivacidade['finalidades']]?.aceito;
  const secoes = SECOES.filter(s => autorizado(s.finalidade))
    .map(s => ({ ...s, campos: ficha ? s.campos.filter(([c]) => campoVisivel(ficha.cadastro, c)) : s.campos }));
  const preenchidos = ficha
    ? secoes.flatMap(s => s.campos).filter(([c]) => ficha.cadastro[c].trim()).length
    : 0;
  const total = secoes.reduce((n, s) => n + s.campos.length, 0);

  return createPortal(
    <div className={`admin-modal-overlay tarefa-central-fundo${saindo ? ' saindo' : ''}`} {...fundo}>
      <div className="admin-modal painel-gaveta tarefa-central ficha-central"
        role="dialog" aria-modal="true" aria-label={`Ficha cadastral de ${pessoa.nome}`}
        onClick={e => e.stopPropagation()}>

        <div className="admin-modal-header">
          <div className="ficha-cabeca">
            <span className="ficha-avatar">
              {pessoa.foto_url && !semFoto
                ? <img src={pessoa.foto_url} alt="" referrerPolicy="no-referrer" onError={() => setSemFoto(true)} />
                : iniciais(pessoa.nome)}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <p className="painel-rotulo">Ficha cadastral</p>
              <h3 className="ficha-nome">{ficha?.cadastro.nome_completo || pessoa.nome}</h3>
              <p className="ficha-sub">
                {pessoa.email}
                <span className="perfil-chip">{rotuloPapel(pessoa.papel)}</span>
              </p>
            </div>
          </div>
          <button type="button" className="admin-modal-close" aria-label="Fechar" onClick={fechar}>
            <IconX size={16} />
          </button>
        </div>

        <div className="admin-modal-body">
          {erro ? (
            <p className="ficha-aviso troca">{erro}</p>
          ) : !ficha ? (
            <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
          ) : (
            <div className="ficha-conteudo troca">
              <div className="ficha-situacao">
                <span>
                  {ficha.atualizadoEm
                    ? <>Atualizada pela pessoa {tempoRelativo(ficha.atualizadoEm)}</>
                    : <>Esta pessoa ainda não preencheu o cadastro no Perfil.</>}
                </span>
                <span className="ficha-situacao-conta">{preenchidos} de {total} campos</span>
              </div>
              {secoes.map(s => (
                <section key={s.titulo} className="ficha-secao">
                  <h4 className="ficha-secao-titulo">{s.titulo}</h4>
                  <dl className="ficha-campos">
                    {s.campos.map(([campo, rotulo]) => {
                      const valor = valorLegivel(ficha.cadastro, campo);
                      return (
                        <div key={campo} className="ficha-campo">
                          <dt>{rotulo}</dt>
                          <dd className={valor ? undefined : 'vazio'}>{valor || 'Não informado'}</dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              ))}

              <section className="ficha-secao">
                <h4 className="ficha-secao-titulo">Documentos</h4>
                {ficha.arquivos.length ? (
                  <ul className="ficha-arquivos">
                    {ficha.arquivos.map(a => (
                      <li key={a.tipo} className="ficha-arquivo">
                        <span className="ficha-arquivo-tipo">{ARQUIVOS_DO_CADASTRO[a.tipo].nome}</span>
                        <span className="ficha-arquivo-nome" title={a.nome}>{a.nome}</span>
                        <span className="ficha-arquivo-peso">{pesoDoArquivo(a.tamanho)}</span>
                        <button type="button" className="rodape-icone" title="Baixar" aria-label={`Baixar ${a.nome}`}
                          onClick={() => void baixarArquivo(a)}><IconDownload size={13} /></button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="ficha-vazio">Nenhum documento enviado ainda.</p>}
              </section>

              <section className="ficha-secao">
                <h4 className="ficha-secao-titulo">Termos e autorizações</h4>
                <ul className="ficha-termos">
                  {FINALIDADES.map(f => {
                    const d = ficha.privacidade?.finalidades[f.id];
                    return (
                      <li key={f.id} className={`ficha-termo${d?.aceito ? ' aceito' : ''}`}>
                        <span className="ficha-termo-nome">{f.nome}</span>
                        <span className="ficha-termo-estado">
                          {!d ? 'Ainda não decidiu'
                            : d.aceito ? <><IconCheckCircle size={12} /> Aceito em {instante(d.em)}, versão {d.versao}</>
                            : d.retirado_em ? `Retirado em ${instante(d.retirado_em)}` : `Recusado em ${instante(d.em)}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* A alocação: só a Sheep preenche e vê. A pessoa não a enxerga
                  no Perfil. */}
              <section className="ficha-secao">
                <h4 className="ficha-secao-titulo">Alocação <span className="ficha-so-sheep">só a Sheep vê</span></h4>
                <div className="ficha-alocacao">
                  <label className="form-group ficha-alocacao-largo">
                    <span className="form-label">Cliente ou projeto</span>
                    <SelectSistema valor={alocacao.projeto ?? ''} onChange={mudarAlocacao('projeto')} placeholder="Escolha"
                      opcoes={[...new Set([...(alocacao.projeto ? [alocacao.projeto] : []), ...ficha.projetos])].map(v => ({ valor: v, label: v }))} />
                  </label>
                  <label className="form-group">
                    <span className="form-label">Situação</span>
                    <SelectSistema valor={alocacao.situacao ?? ''} onChange={mudarAlocacao('situacao')} placeholder="Escolha"
                      opcoes={SITUACOES.map(v => ({ valor: v, label: v }))} />
                  </label>
                  <div className="form-group">
                    <span className="form-label">Data de início</span>
                    <DatePicker compact allowPast value={alocacao.data_inicio ?? ''} onChange={mudarAlocacao('data_inicio')} />
                  </div>
                  <div className="form-group">
                    <span className="form-label">Término previsto</span>
                    <DatePicker compact allowPast value={alocacao.data_termino ?? ''} onChange={mudarAlocacao('data_termino')} />
                  </div>
                  <label className="form-group">
                    <span className="form-label">Valor por hora (R$)</span>
                    <input className="form-input" inputMode="decimal" value={alocacao.valor_hora ?? ''} placeholder="85,00"
                      onChange={e => mudarAlocacao('valor_hora')(e.target.value.replace(/[^\d,]/g, ''))} />
                  </label>
                  <div className="form-group">
                    <span className="form-label">Vigência do contrato</span>
                    <DatePicker compact allowPast value={alocacao.vigencia ?? ''} onChange={mudarAlocacao('vigencia')} />
                  </div>
                </div>
                <div className="ficha-alocacao-acoes">
                  <span className="ficha-alocacao-quando">
                    {alocacaoEm.em ? `Gravada ${tempoRelativo(alocacaoEm.em)}${alocacaoEm.por ? ` por ${alocacaoEm.por}` : ''}` : 'Ainda não preenchida'}
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!alocacaoMudou}
                    onClick={() => setAlocacao(alocacaoSalva)}>Desfazer</button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={!alocacaoMudou}
                    onClick={() => void gravarAlocacao()}><IconSave size={13} /> Gravar alocação</button>
                </div>
              </section>
            </div>
          )}
        </div>

        <div className="painel-rodape ficha-rodape">
          <button type="button" className={`btn btn-secondary btn-sm${copiado ? ' ficha-copiado' : ''}`}
            onClick={() => void copiarLink()}>
            {copiado ? <IconCheck size={13} /> : <IconLink size={13} />} Copiar link
          </button>
          <span className="ficha-rodape-rotulo">Exportar</span>
          {([['pdf', 'PDF'], ['xlsx', 'Excel'], ['csv', 'CSV']] as const).map(([f, rotulo]) => (
            <button key={f} type="button" className="btn btn-secondary btn-sm" disabled={!ficha}
              onClick={() => exportar(f)}>
              <IconDownload size={13} /> {rotulo}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
