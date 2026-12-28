// ─────────────────────────────────────────────────────────────────────────────
//  O motivo de uma etiqueta de bloqueio, na ficha da tarefa.
//
//  É um comentário só, preso à etiqueta: sem respostas, um por vez, e só quem
//  escreveu edita e exclui. Fica à vista ao lado dela enquanto ela estiver na
//  tarefa, e não entra na conversa. O texto e os anexos aparecem para o
//  cliente na visão executiva, então publicar, editar e excluir passam por uma
//  confirmação que diz isso. Combinado com a 3SA em 11/12/2026: a cobrança
//  precisa saber o que falta, e de quem.
//
//  A caixa de escrita é a da conversa (`Escrever`), sem marcação de pessoas, e
//  a prévia dos anexos é a mesma janela dos comentários.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';
import {
  Escrever, type AnexoDoComentario, type AnexoPendente,
} from '../components/Atividade';
import { Dialogo } from '../components/Dialogo';
import { PreviaArquivo } from '../components/PreviaArquivo';
import { TextoRico } from '../components/TextoRico';
import { IconAlertOctagon, IconClip, IconDownload, IconEdit, IconEye, IconTrash } from '../components/icons';
import { quando, tamanho as fmtTamanho } from '../lib/datas';
import { useToast } from '../lib/toast';
import { Avatar } from './FormularioTarefa';

export interface MotivoGravado {
  texto: string;
  autor_id: string | null;
  autor_nome: string | null;
  foto_url: string | null;
  criado_em: string | null;
  editado_em: string | null;
  anexos: AnexoDoComentario[];
}

type Pergunta = 'enviar' | 'editar' | 'excluir';

/** O que cada confirmação diz. O cliente vê tudo: é isso que se confirma. */
const PERGUNTA: Record<Pergunta, { titulo: string; descricao: string; ok: string; perigo: boolean }> = {
  enviar: {
    titulo: 'Enviar o motivo do bloqueio?',
    descricao: 'O cliente vê este texto e os anexos na visão executiva, como o motivo de a entrega estar parada.',
    ok: 'Enviar', perigo: false,
  },
  editar: {
    titulo: 'Salvar a edição do motivo?',
    descricao: 'O cliente passa a ver o texto e os anexos como ficaram, na visão executiva.',
    ok: 'Salvar', perigo: false,
  },
  excluir: {
    titulo: 'Excluir o motivo do bloqueio?',
    descricao: 'O texto e os anexos saem também da visão executiva do cliente. A etiqueta continua na tarefa, sem motivo.',
    ok: 'Excluir', perigo: true,
  },
};

export function MotivoDoBloqueio({ tarefaId, etiqueta, motivo, usuarioId, podeEscrever, obrigatorio, api, onMudou }: {
  tarefaId: number | undefined;
  etiqueta: string;
  /** O que o servidor tem. Nulo: ainda sem motivo. */
  motivo: MotivoGravado | null;
  usuarioId: string | undefined;
  /** Quem só lê a tarefa vê o motivo, sem a caixa de escrever. */
  podeEscrever: boolean;
  /** A etiqueta acabou de entrar: sem motivo, a tarefa não grava. */
  obrigatorio: boolean;
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
  onMudou: (motivo: MotivoGravado | null) => void;
}) {
  const { toast } = useToast();
  const [editando, setEditando] = useState(false);
  const [pergunta, setPergunta] = useState<{ tipo: Pergunta; responder: (sim: boolean) => void } | null>(null);
  /** O anexo aberto na prévia, pela posição na lista do motivo. */
  const [vendo, setVendo] = useState<number | null>(null);
  const meu = !!usuarioId && !!motivo && motivo.autor_id === usuarioId;

  const perguntar = (tipo: Pergunta) => new Promise<boolean>(responder => setPergunta({ tipo, responder }));

  /** Cada anexo sobe sozinho, todos ao mesmo tempo, pela área de espera dos
   *  comentários: num pedido só, alguns prints passavam do limite da Vercel. */
  async function subir(anexos: AnexoPendente[]): Promise<{ ids: string[] } | { erro: string }> {
    const subidos = await Promise.all(anexos.map(a => api('', 'POST', {
      action: 'subir_anexo_comentario', nome: a.nome, tipo: a.tipo, base64: a.base64,
    }).catch(() => null)));
    const falhou = subidos.findIndex(r => !r?.ok || !r.id);
    if (falhou >= 0) return { erro: subidos[falhou]?.error ?? `"${anexos[falhou].nome}" não subiu. Tente de novo.` };
    return { ids: subidos.map(r => String(r.id)) };
  }

  async function publicar(texto: string, anexos: AnexoPendente[]): Promise<string | null | false> {
    if (!tarefaId) return 'A tarefa ainda está sendo criada. Tente de novo em um instante.';
    if (!texto.trim()) return 'Escreva o motivo do bloqueio.';
    if (!await perguntar('enviar')) return false;
    const subida = await subir(anexos);
    if ('erro' in subida) return subida.erro;
    const r = await api('', 'POST', {
      action: 'publicar_motivo_bloqueio', tarefa_id: tarefaId, etiqueta, texto, anexos_ids: subida.ids,
    });
    if (!r || r.error) return r?.error ?? 'O motivo não chegou ao servidor. Tente de novo.';
    onMudou(r.motivo ?? null);
    return null;
  }

  async function salvar(texto: string, novos: AnexoPendente[], removidos: number[]): Promise<string | null | false> {
    if (!tarefaId || !motivo) return 'Este motivo já não existe.';
    if (!texto.trim()) return 'O motivo não pode ficar vazio. Para tirá-lo, exclua.';
    if (!await perguntar('editar')) return false;
    const subida = await subir(novos);
    if ('erro' in subida) return subida.erro;
    const r = await api('', 'POST', {
      action: 'editar_motivo_bloqueio', tarefa_id: tarefaId, etiqueta, texto,
      anexos_ids: subida.ids, remover_anexos: removidos,
    });
    if (!r || r.error) return r?.error ?? 'A edição não chegou ao servidor. Tente de novo.';
    onMudou(r.motivo ?? null);
    setEditando(false);
    return null;
  }

  /** Some no gesto e volta se o servidor recusar. */
  async function excluir() {
    if (!tarefaId || !motivo || !await perguntar('excluir')) return;
    const antes = motivo;
    onMudou(null);
    const r = await api('', 'POST', { action: 'excluir_motivo_bloqueio', tarefa_id: tarefaId, etiqueta });
    if (!r || r.error) {
      onMudou(antes);
      toast('error', 'Não foi possível excluir o motivo', r?.error ?? 'Tente de novo.');
    }
  }

  async function baixar(a: AnexoDoComentario) {
    const r = await api(`?action=tarefa_motivo_anexo_base64&id=${a.id}`);
    if (!r?.base64) return;
    const link = document.createElement('a');
    link.href = `data:${r.tipo};base64,${r.base64}`;
    link.download = r.nome;
    link.click();
  }

  const anexos = motivo?.anexos ?? [];
  const aberto = vendo != null ? anexos[vendo] : null;

  return (
    <div className="motivo-bloqueio surge">
      <span className="motivo-bloqueio-rotulo">
        <IconAlertOctagon size={12} /> Motivo do bloqueio: {etiqueta}{obrigatorio && !motivo && ' *'}
      </span>

      {motivo && !editando && (
        <div className="ativ-comentario motivo-bloqueio-fala troca">
          <Avatar nome={motivo.autor_nome ?? 'Alguém'} foto={motivo.foto_url} size={24} />
          <div className="ativ-corpo">
            <p className="ativ-cabeca">
              <strong>{motivo.autor_nome ?? 'Alguém'}</strong>
              {motivo.criado_em && <span>{quando(motivo.criado_em)}</span>}
              {motivo.editado_em && <span>editado</span>}
              {/* Só o autor edita e exclui, como na conversa: os botões não
                  aparecem onde o servidor recusaria. */}
              {meu && podeEscrever && (
                <>
                  <button type="button" className="ativ-apagar ativ-editar" title="Editar motivo"
                    aria-label="Editar motivo" onClick={() => setEditando(true)}>
                    <IconEdit size={12} />
                  </button>
                  <button type="button" className="ativ-apagar" title="Excluir motivo"
                    aria-label="Excluir motivo" onClick={() => void excluir()}>
                    <IconTrash size={12} />
                  </button>
                </>
              )}
            </p>
            <TextoRico texto={motivo.texto} className="motivo-bloqueio-texto" />
            {anexos.length > 0 && (
              <ul className="ativ-anexos">
                {anexos.map((a, i) => (
                  <li key={a.id}>
                    <IconClip size={12} />
                    <span className="ativ-anexo-nome">{a.nome}</span>
                    <span className="ativ-anexo-peso">{fmtTamanho(a.tamanho)}</span>
                    <button type="button" aria-label={`Visualizar ${a.nome}`} title="Visualizar"
                      onClick={() => setVendo(i)}>
                      <IconEye size={12} />
                    </button>
                    <button type="button" aria-label={`Baixar ${a.nome}`} title="Baixar"
                      onClick={() => void baixar(a)}>
                      <IconDownload size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Editar é a mesma área trocando de cara, como na conversa: o texto vira
          a caixa, já com os anexos, e dá para tirar e pôr outros. */}
      {motivo && editando && (
        <div className="troca">
          <Escrever pessoas={[]} autoFoco rotuloEnvio="Salvar" enterQuebraLinha permiteAnexo
            inicial={motivo.texto} anexosExistentes={motivo.anexos} rotulo={`Motivo do bloqueio: ${etiqueta}`}
            onEnviar={(t, novos, removidos) => salvar(t, novos, removidos)}
            onCancelar={() => setEditando(false)} />
        </div>
      )}

      {!motivo && (podeEscrever ? (
        <>
          <Escrever pessoas={[]} rotuloEnvio="Enviar" enterQuebraLinha permiteAnexo
            rotulo={`Motivo do bloqueio: ${etiqueta}`}
            placeholder="O que falta para seguir, e de quem. O cliente vê este texto e os anexos."
            onEnviar={(t, a) => publicar(t, a)} />
          {obrigatorio && (
            <p className="form-error" style={{ margin: 0 }}>A tarefa só volta a gravar depois de enviar o motivo.</p>
          )}
        </>
      ) : (
        <p className="form-hint" style={{ margin: 0 }}>Sem o motivo registrado.</p>
      ))}

      {pergunta && (
        <Dialogo titulo={PERGUNTA[pergunta.tipo].titulo} descricao={PERGUNTA[pergunta.tipo].descricao}
          rotuloOk={PERGUNTA[pergunta.tipo].ok} perigo={PERGUNTA[pergunta.tipo].perigo}
          onFechar={() => { pergunta.responder(false); setPergunta(null); }}
          onConfirmar={() => { pergunta.responder(true); setPergunta(null); }} />
      )}

      {aberto && vendo != null && (
        <PreviaArquivo
          arquivo={{ nome: aberto.nome, chave: aberto.id }}
          onCarregar={() => api(`?action=tarefa_motivo_anexo_base64&id=${aberto.id}`)}
          onBaixar={() => void baixar(aberto)}
          onFechar={() => setVendo(null)}
          navegacao={anexos.length > 1 ? {
            posicao: vendo + 1, total: anexos.length,
            onAnterior: () => setVendo(v => (v == null ? v : (v - 1 + anexos.length) % anexos.length)),
            onProximo: () => setVendo(v => (v == null ? v : (v + 1) % anexos.length)),
          } : undefined}
        />
      )}
    </div>
  );
}
