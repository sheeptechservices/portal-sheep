// ─────────────────────────────────────────────────────────────────────────────
//  O link velho da página de acompanhamento (`/p/<token>`).
//
//  A página saiu do ar quando o painel de chamados ganhou o board: o cliente
//  acompanha o projeto por lá. Quem ainda tem o link velho é levado ao painel
//  do mesmo projeto. Sem projeto (link errado, projeto desativado), a tela diz
//  que a página saiu do ar e onde pedir o link novo.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react';

export default function LinkAntigo({ token }: { token: string }) {
  const [semDestino, setSemDestino] = useState(false);

  useEffect(() => {
    document.title = 'Acompanhamento | Sheep Technology';
    fetch(`/api/projeto-publico?modo=antigo&token=${encodeURIComponent(token)}`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: { chamados?: string } | null) => {
        if (d?.chamados && /^[0-9a-f]{32}$/.test(d.chamados)) window.location.replace(`/chamados/${d.chamados}`);
        else setSemDestino(true);
      })
      .catch(() => setSemDestino(true));
  }, [token]);

  return (
    <div className="chm-pagina">
      <div className="chm-centro hub-centro-entrada">
        <img src="/logo-sheep.png" alt="Sheep Technology" className="brand-logo hub-logo" />
        {!semDestino ? (
          <div className="dux-spinner-row"><span className="dux-spinner sm" /></div>
        ) : (
          <section className="hub-entrada surge" aria-label="Página fora do ar">
            <p className="hub-entrada-rotulo">Acompanhamento</p>
            <h2 className="hub-entrada-titulo">Esta página saiu do ar</h2>
            <p className="hub-entrada-texto">
              O acompanhamento do projeto agora é pelo painel de chamados. Peça o link novo ao time da Sheep.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
