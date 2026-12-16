// ─────────────────────────────────────────────────────────────────────────────
//  Baixar o cadastro de várias pessoas numa planilha só, pela tela de Usuários.
//
//  Só o administrador chega aqui: o botão não aparece para mais ninguém, e o
//  servidor recusa o resto. Ninguém vem marcado de partida - o arquivo leva CPF
//  e conta bancária, e quem baixa diz de quem precisa.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { AbasPilula } from '../components/FaixaDaPagina';
import { Dialogo } from '../components/Dialogo';
import { tempoRelativo } from '../lib/datas';
import type { FormatoDosCadastros } from '../lib/cadastro';
import { Avatar } from './FormularioTarefa';

export interface PessoaParaExportar {
  id: string;
  nome: string;
  email: string;
  foto_url: string | null;
  ativo: boolean;
  /** Quando a pessoa mexeu no cadastro pela última vez. Nulo é "nunca". */
  cadastro_em: string | null;
}

const FORMATOS: { id: FormatoDosCadastros; rotulo: string }[] = [
  { id: 'xlsx', rotulo: 'Excel' }, { id: 'csv', rotulo: 'CSV' },
];

export function ExportarCadastros({ pessoas, onExportar, onFechar }: {
  pessoas: PessoaParaExportar[];
  onExportar: (ids: string[], formato: FormatoDosCadastros) => void;
  onFechar: () => void;
}) {
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set());
  const [formato, setFormato] = useState<FormatoDosCadastros>('xlsx');
  // Pela ordem da tela, e não pela do clique: a planilha sai na mesma ordem.
  const ids = pessoas.filter(p => marcadas.has(p.id)).map(p => p.id);
  const todas = pessoas.length > 0 && ids.length === pessoas.length;

  // "Algumas" só existe pela propriedade do campo, e não no HTML.
  const geral = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (geral.current) geral.current.indeterminate = ids.length > 0 && !todas;
  }, [ids.length, todas]);

  const alternar = (id: string) => setMarcadas(s => {
    const nova = new Set(s);
    if (!nova.delete(id)) nova.add(id);
    return nova;
  });

  return (
    <Dialogo
      titulo="Exportar cadastros"
      descricao="Uma linha por pessoa, com o que ela preencheu no Perfil. O arquivo leva CPF, endereço e dados bancários, e fica registrado que você baixou."
      rotuloOk={ids.length === 0 ? 'Baixar' : `Baixar ${ids.length} ${ids.length === 1 ? 'cadastro' : 'cadastros'}`}
      perigo={false} ocupado={ids.length === 0} largura={480}
      onFechar={onFechar} onConfirmar={() => onExportar(ids, formato)}>
      <div className="exportar-cadastros">
        <div className="exportar-cabeca">
          <label className="exportar-todos">
            <input ref={geral} type="checkbox" className="form-checkbox" checked={todas}
              onChange={() => setMarcadas(todas ? new Set() : new Set(pessoas.map(p => p.id)))} />
            Selecionar todos
            <span className="exportar-conta">{ids.length} de {pessoas.length}</span>
          </label>
          <AbasPilula rotulo="Formato do arquivo" abas={FORMATOS} ativa={formato} onTrocar={setFormato} />
        </div>
        <ul className="exportar-lista">
          {pessoas.map(p => (
            <li key={p.id}>
              <label className="exportar-linha">
                <input type="checkbox" className="form-checkbox" checked={marcadas.has(p.id)}
                  onChange={() => alternar(p.id)} />
                <Avatar nome={p.nome} foto={p.foto_url} size={26} />
                <span className="exportar-pessoa">
                  <span className="exportar-nome">{p.nome}</span>
                  <span className="exportar-email">{p.email}</span>
                </span>
                <span className="exportar-situacao">
                  {p.cadastro_em ? `Atualizado ${tempoRelativo(p.cadastro_em)}` : 'Não preencheu'}
                  {!p.ativo && <span>Sem acesso</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Dialogo>
  );
}
