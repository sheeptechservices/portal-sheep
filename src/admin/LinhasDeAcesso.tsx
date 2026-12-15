// ─────────────────────────────────────────────────────────────────────────────
//  As linhas de acesso de um projeto: nome, usuário e senha escondida.
//
//  Aparecem em dois lugares, e o desenho é um só: na ficha do projeto, onde se
//  guardam e se removem, e na ficha da tarefa, onde só se consultam. A regra da
//  senha mora aqui para valer igual nos dois: ela nunca vem na listagem, desce
//  quando alguém pede e some sozinha.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { IconClipboard, IconEdit, IconEye, IconEyeOff, IconSpinner, IconTrash } from '../components/icons';
import { useToast } from '../lib/toast';
import type { AcessoDoProjeto } from './ProjetosPage';

type Api = (path: string, method?: string, body?: unknown) => Promise<any>;

/** A senha decifrada de um acesso. Nula quando o servidor recusou, e aí o aviso
 *  já foi dado. */
export async function senhaDoAcesso(
  api: Api, toast: ReturnType<typeof useToast>['toast'], acesso: AcessoDoProjeto,
): Promise<string | null> {
  const r = await api(`?action=projeto_acesso_senha&id=${acesso.id}`).catch(() => null);
  if (typeof r?.senha !== 'string') {
    toast('error', 'Não foi possível abrir a senha', r?.error ?? 'Tente de novo.');
    return null;
  }
  return r.senha as string;
}

export function LinhasDeAcesso({ acessos, pedirSenha, notaDe, onEditar, onExcluir }: {
  acessos: AcessoDoProjeto[];
  pedirSenha: (a: AcessoDoProjeto) => Promise<string | null>;
  /** O que vai no fim da linha: de qual projeto é o acesso, quando há mais de um. */
  notaDe?: (a: AcessoDoProjeto) => string | null;
  /** Ausentes para quem só consulta. */
  onEditar?: (a: AcessoDoProjeto) => void;
  onExcluir?: (a: AcessoDoProjeto) => void;
}) {
  const { toast } = useToast();
  /** As senhas que alguém pediu para ver, por id. Somem com a gaveta. */
  const [abertas, setAbertas] = useState<Record<number, string>>({});
  /** Qual linha espera o servidor devolver a senha. */
  const [pedindo, setPedindo] = useState<number | null>(null);

  /** A senha aberta se fecha sozinha. Meio minuto é o tempo de ler e digitar em
   *  outro lugar; deixá-la até a gaveta fechar seria deixá-la à vista por cima
   *  do ombro de quem passa. */
  useEffect(() => {
    if (Object.keys(abertas).length === 0) return;
    const t = window.setTimeout(() => setAbertas({}), 30_000);
    return () => window.clearTimeout(t);
  }, [abertas]);

  /** Mostra ou esconde. Esconder é local; mostrar custa uma ida ao servidor,
   *  que é o que mantém a senha fora da listagem. */
  async function ver(a: AcessoDoProjeto) {
    if (abertas[a.id] !== undefined) {
      setAbertas(x => { const y = { ...x }; delete y[a.id]; return y; });
      return;
    }
    setPedindo(a.id);
    const senha = await pedirSenha(a);
    setPedindo(null);
    if (senha === null) return;
    setAbertas(x => ({ ...x, [a.id]: senha }));
  }

  /** Copia sem mostrar: a senha vai para a área de transferência e não passa
   *  pela tela. */
  async function copiar(a: AcessoDoProjeto, valor: string | null, oQue: string) {
    const conteudo = valor ?? await pedirSenha(a);
    if (conteudo === null) return;
    try {
      await navigator.clipboard.writeText(conteudo);
      toast('success', oQue, a.rotulo);
    } catch {
      toast('error', 'O navegador não deixou copiar', 'Mostre o campo e copie à mão.');
    }
  }

  return (
    <div className="acessos-lista">
      {acessos.map(a => {
        const nota = notaDe?.(a);
        return (
          <div key={a.id} className="acesso-linha">
            <span className="acesso-nome">
              {a.url
                ? <a href={a.url} target="_blank" rel="noopener noreferrer" title={a.url}>{a.rotulo}</a>
                : a.rotulo}
            </span>
            <span className="acesso-campo" title={a.usuario ?? undefined}>
              <span className="acesso-valor">
                {a.usuario || <span className="acesso-sem">sem usuário</span>}
              </span>
              {!!a.usuario && (
                <button type="button" className="acesso-botao" title="Copiar o usuário"
                  aria-label={`Copiar o usuário de ${a.rotulo}`}
                  onClick={() => void copiar(a, a.usuario, 'Usuário copiado')}>
                  <IconClipboard size={12} />
                </button>
              )}
            </span>
            <span className="acesso-campo">
              {!a.tem_senha ? (
                <span className="acesso-valor"><span className="acesso-sem">sem senha</span></span>
              ) : (
                <>
                  {/* A senha revelada troca de lugar com os pontinhos, e não
                      nasce embaixo deles: é a mesma informação, no mesmo lugar,
                      mudando de cara. */}
                  <span className="acesso-valor troca"
                    key={abertas[a.id] === undefined ? 'oculta' : 'aberta'}>
                    {abertas[a.id] === undefined ? '••••••••' : (abertas[a.id] || 'em branco')}
                  </span>
                  <button type="button" className="acesso-botao"
                    title={abertas[a.id] === undefined ? 'Mostrar a senha' : 'Esconder a senha'}
                    aria-label={`Mostrar a senha de ${a.rotulo}`}
                    disabled={pedindo === a.id}
                    onClick={() => void ver(a)}>
                    {pedindo === a.id
                      ? <IconSpinner size={12} />
                      : abertas[a.id] === undefined ? <IconEye size={12} /> : <IconEyeOff size={12} />}
                  </button>
                  <button type="button" className="acesso-botao" title="Copiar a senha"
                    aria-label={`Copiar a senha de ${a.rotulo}`}
                    onClick={() => void copiar(a, abertas[a.id] ?? null, 'Senha copiada')}>
                    <IconClipboard size={12} />
                  </button>
                </>
              )}
            </span>
            {nota && <span className="acesso-nota" title={nota}>{nota}</span>}
            {(onEditar || onExcluir) && (
              <span className="acesso-acoes">
                {onEditar && (
                  <button type="button" className="acesso-botao" title="Editar este acesso"
                    aria-label={`Editar ${a.rotulo}`} onClick={() => onEditar(a)}>
                    <IconEdit size={12} />
                  </button>
                )}
                {onExcluir && (
                  <button type="button" className="acesso-botao" title="Remover este acesso"
                    aria-label={`Remover ${a.rotulo}`} onClick={() => onExcluir(a)}>
                    <IconTrash size={12} />
                  </button>
                )}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
