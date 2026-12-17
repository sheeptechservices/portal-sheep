// ─────────────────────────────────────────────────────────────────────────────
//  A contagem de avisos por ler, na própria aba do navegador.
//
//  O balão do menu só serve a quem já está olhando o portal. Quem está em outra
//  aba vê daqui só o título e o ícone, e a aba fixada mostra só o ícone: por isso
//  o número vai nos dois lugares, "(3) Portal Sheep" e um selo no carneiro.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';

/** A base do desenho: o PNG maior, que encolhe melhor que o de 32. */
const ICONE = '/icon-192.png';
const LADO = 64;

const semContagem = (titulo: string) => titulo.replace(/^\(\d+\+?\) /, '');

let base: Promise<HTMLImageElement> | null = null;
function carneiro(): Promise<HTMLImageElement> {
  base ??= new Promise<HTMLImageElement>((certo, errado) => {
    const img = new Image();
    img.onload = () => certo(img);
    // A falha não fica guardada: a próxima contagem tenta de novo.
    img.onerror = () => { base = null; errado(new Error('ícone da aba')); };
    img.src = ICONE;
  });
  return base;
}

/** O carneiro com o selo. O navegador mostra isto com 16 pixels, então o selo
 *  toma mais de metade do desenho: menor que isso, o número não se lê. */
async function comSelo(conta: number): Promise<string | null> {
  const img = await carneiro();
  const tela = document.createElement('canvas');
  tela.width = LADO;
  tela.height = LADO;
  const c = tela.getContext('2d');
  if (!c) return null;
  c.drawImage(img, 0, 0, LADO, LADO);

  const texto = conta > 99 ? '99+' : String(conta);
  const altura = 42;
  const largura = [altura, 54, LADO][texto.length - 1];
  const x = LADO - largura;
  const y = LADO - altura;
  const selo = (folga: number) => {
    c.beginPath();
    c.roundRect(x - folga, y - folga, largura + folga * 2, altura + folga * 2, (altura + folga * 2) / 2);
    c.fill();
  };
  // As cores são as do balão do menu, lidas dos tokens. O fio em volta é
  // recortado, e não pintado: a barra de abas tem a cor do tema de cada um.
  const token = getComputedStyle(document.documentElement);
  c.globalCompositeOperation = 'destination-out';
  selo(4);
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = token.getPropertyValue('--red').trim();
  selo(0);
  c.fillStyle = token.getPropertyValue('--on-red').trim();
  c.font = `700 ${texto.length > 2 ? 30 : 36}px Inter, Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(texto, x + largura / 2, y + altura / 2 + 2);
  return tela.toDataURL('image/png');
}

/** Põe a contagem no título e no ícone da aba, e devolve os dois como eram
 *  quando ela zera ou quando a pessoa sai do portal. */
export function useAvisoNaAba(conta: number) {
  useEffect(() => {
    if (conta <= 0) return;
    let vale = true;
    // Os ícones da página saem enquanto o selo está de pé: com os três à mostra,
    // quem escolhe qual usar é o navegador.
    let originais: HTMLLinkElement[] = [];
    let link: HTMLLinkElement | null = null;

    // O título é escrito por mais de um lugar do portal. Vigiar a marca é o que
    // mantém a contagem quando outro o reescreve por cima.
    const prefixo = `(${conta > 99 ? '99+' : conta}) `;
    const titular = () => {
      const certo = prefixo + semContagem(document.title);
      if (document.title !== certo) document.title = certo;
    };
    titular();
    const vigia = new MutationObserver(titular);
    const marca = document.querySelector('title');
    if (marca) vigia.observe(marca, { childList: true, characterData: true, subtree: true });

    comSelo(conta).then(desenho => {
      if (!vale || !desenho) return;
      originais = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.href = desenho;
      for (const o of originais) o.remove();
      document.head.append(link);
    }).catch(() => { /* sem o ícone, o título ainda conta */ });

    return () => {
      vale = false;
      vigia.disconnect();
      document.title = semContagem(document.title);
      if (link) { link.remove(); document.head.append(...originais); }
    };
  }, [conta]);
}
