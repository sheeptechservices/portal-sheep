// ─────────────────────────────────────────────────────────────────────────────
//  O aviso de notificação por ler, na própria aba do navegador.
//
//  O balão do menu só serve a quem já está olhando o portal. Quem está em outra
//  aba vê daqui só o ícone, e é nele que entra a bolinha vermelha. Sem número de
//  propósito: ela diz que há novidade, e quantas são o menu conta.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect } from 'react';

/** A base do desenho: o PNG maior, que encolhe melhor que o de 32. */
const ICONE = '/icon-192.png';
const LADO = 64;
/** O navegador mostra o ícone com 16 pixels: este raio dá uma bolinha de 6. */
const RAIO = 12;
/** O fio vazio em volta, que a separa do desenho. */
const FOLGA = 4;

let desenho: Promise<string> | null = null;

/** O carneiro com a bolinha no canto. É sempre o mesmo, então é feito uma vez. */
function comBolinha(): Promise<string> {
  desenho ??= (async () => {
    const img = new Image();
    // `onload`, e não `decode()`: este espera o próximo quadro da página, que
    // não vem com a aba escondida.
    await new Promise((certo, errado) => {
      img.onload = certo;
      img.onerror = errado;
      img.src = ICONE;
    });
    const tela = document.createElement('canvas');
    tela.width = LADO;
    tela.height = LADO;
    const c = tela.getContext('2d');
    if (!c) throw new Error('ícone da aba');
    c.drawImage(img, 0, 0, LADO, LADO);
    const bola = (raio: number) => {
      c.beginPath();
      c.arc(LADO - RAIO, RAIO, raio, 0, Math.PI * 2);
      c.fill();
    };
    // O fio é recortado, e não pintado: a barra de abas tem a cor do tema de
    // cada um. O vermelho é o do balão do menu, lido do token.
    c.globalCompositeOperation = 'destination-out';
    bola(RAIO + FOLGA);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--red').trim();
    bola(RAIO);
    return tela.toDataURL('image/png');
  })();
  // A falha não fica guardada: o próximo aviso tenta de novo.
  desenho.catch(() => { desenho = null; });
  return desenho;
}

/** Põe a bolinha no ícone da aba enquanto houver aviso por ler, e devolve o
 *  ícone de sempre quando não há mais ou quando a pessoa sai do portal. */
export function useAvisoNaAba(temAviso: boolean) {
  useEffect(() => {
    if (!temAviso) return;
    let vale = true;
    // Os ícones da página saem enquanto a bolinha está de pé: com todos à
    // mostra, quem escolhe qual usar é o navegador.
    let originais: HTMLLinkElement[] = [];
    let link: HTMLLinkElement | null = null;
    comBolinha().then(href => {
      if (!vale) return;
      originais = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
      link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.href = href;
      for (const o of originais) o.remove();
      document.head.append(link);
    }).catch(() => { /* fica o ícone de sempre */ });

    return () => {
      vale = false;
      if (link) { link.remove(); document.head.append(...originais); }
    };
  }, [temAviso]);
}
