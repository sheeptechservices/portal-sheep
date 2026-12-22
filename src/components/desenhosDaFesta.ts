// ─────────────────────────────────────────────────────────────────────────────
//  Os desenhos das datas festivas (ver src/lib/festas.ts).
//
//  Não são ícones de interface: são ilustração, e por isso moram aqui e não em
//  `icons.tsx`. Seguem a mão da casa mesmo assim - traço, sem preenchimento,
//  na cor herdada (`currentColor`) - com a espessura variando entre o contorno
//  e o detalhe, que é o que deixa o desenho fino em vez de pesado.
//
//  Duas famílias:
//  - `DESENHO_DA_LOGO`: o que pousa no carneiro, nas coordenadas da imagem da
//    assinatura (`/logo-sheep.png`, 350 x 100). A cabeça fica entre x 5 e 20,
//    o chifre em espiral tem centro em (30, 27) e as duas bolinhas da cauda
//    estão em (71, 44) e (90, 55). O símbolo (`/logo.png`, 424 x 320) é o mesmo
//    carneiro 4,556 vezes maior, e usa o mesmo desenho com essa escala.
//  - `VINHETA`: a ilustração grande do canto da tela, num quadro de 200 x 200.
//
//  Texto SVG pronto, montado uma vez ao carregar: são desenhos fixos, e gerar
//  os raios e as agulhas por conta sai mais curto que escrevê-los à mão.
// ─────────────────────────────────────────────────────────────────────────────
import type { Festa } from '../lib/festas';

// Os fogos do Ano Novo, desenhados por conta: raios que cedem à gravidade,
// rastro de pontos que somem na ponta, um anel de traços curtos por dentro,
// o rastro tracejado da subida e faíscas de quatro pontas. Tudo de traço, com
// a espessura variando entre o raio principal e o detalhe.
function fogos(): string {
  const f = (n: number) => n.toFixed(1);
  // Uma explosão: n raios, comprimentos alternados, a ponta caindo um pouco.
  const explosao = (cx: number, cy: number, n: number, curto: number, longo: number, queda: number, giro = 0) => {
    let d = '', pontos = '';
    for (let i = 0; i < n; i++) {
      const a = giro + i * 2 * Math.PI / n;
      const len = i % 3 === 0 ? longo : i % 3 === 1 ? curto : (curto + longo) / 2;
      const r1 = 7 + (i % 2) * 2;
      const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
      const peso = (len / longo) ** 2 * queda;
      const x2 = cx + Math.cos(a) * len, y2 = cy + Math.sin(a) * len + peso;
      const mx = cx + Math.cos(a) * len * .55, my = cy + Math.sin(a) * len * .55 + peso * .15;
      d += `M${f(x1)} ${f(y1)}Q${f(mx)} ${f(my)} ${f(x2)} ${f(y2)}`;
      // O rastro: três pontos depois da ponta, menores e mais apagados.
      for (let k = 1; k <= 3; k++) {
        const t = len + k * 3.6, pk = (t / longo) ** 2 * queda * 1.15;
        pontos += `<circle cx="${f(cx + Math.cos(a) * t)}" cy="${f(cy + Math.sin(a) * t + pk)}" r="${f(1.05 - k * .22)}" opacity="${f(1 - k * .28)}"/>`;
      }
    }
    let anel = '';
    for (let i = 0; i < n; i += 2) {
      const a = giro + (i + .5) * 2 * Math.PI / n;
      anel += `M${f(cx + Math.cos(a) * 3)} ${f(cy + Math.sin(a) * 3)}L${f(cx + Math.cos(a) * 5)} ${f(cy + Math.sin(a) * 5)}`;
    }
    return `<path d="${d}"/><path d="${anel}" stroke-width=".8" opacity=".8"/><g fill="currentColor" stroke="none">${pontos}</g>`;
  };
  // O chorão: raios longos que dobram para baixo, como fogo que se desfaz.
  const chorao = (cx: number, cy: number, n: number, len: number) => {
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = -Math.PI + i * Math.PI / (n - 1);
      const x1 = cx + Math.cos(a) * 5, y1 = cy + Math.sin(a) * 5;
      const x2 = cx + Math.cos(a) * len, y2 = cy + Math.sin(a) * len * .6 + len * .9;
      const mx = cx + Math.cos(a) * len * .9, my = cy + Math.sin(a) * len * .9;
      d += `M${f(x1)} ${f(y1)}Q${f(mx)} ${f(my)} ${f(x2)} ${f(y2)}`;
    }
    return `<path d="${d}" stroke-width=".9" opacity=".85"/>`;
  };
  const faisca = (x: number, y: number, r: number, atraso: number) => `<g class="pisca" style="animation-delay:${atraso}s"><path d="M${x - r} ${y}Q${x} ${y} ${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}z" stroke-width=".8"/></g>`;
  return `
    ${explosao(128, 66, 30, 30, 50, 7, .1)}
    ${explosao(54, 112, 20, 18, 28, 5, .35)}
    ${chorao(170, 132, 11, 22)}
    <path d="M128 200c-3-30 4-62 0-118" stroke-dasharray="1.5 5" stroke-width=".9" opacity=".7"/>
    <path d="M54 200c2-24-3-46 0-76" stroke-dasharray="1.5 5" stroke-width=".9" opacity=".7"/>
    <path d="M170 200c-2-20 2-40 0-62" stroke-dasharray="1.5 5" stroke-width=".9" opacity=".6"/>
    ${faisca(84, 34, 4, 0)}${faisca(180, 52, 3, .6)}${faisca(28, 70, 3, 1.1)}${faisca(98, 150, 3.4, .3)}${faisca(150, 18, 2.6, .9)}`;
}

// Peças de desenho reaproveitadas pelas vinhetas.
const fx = (n: number) => n.toFixed(1);
// Um ramo: a haste é uma curva, e as agulhas (ou folhas) saem dos dois lados
// seguindo a direção dela em cada ponto.
type Ponto = [number, number];
function ramo(p0: Ponto, p1: Ponto, p2: Ponto, p3: Ponto, n: number, tam: number, angulo: number, folha = false) {
  const ponto = (t: number): Ponto => {
    const u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
  };
  let d = `M${p0[0]} ${p0[1]}C${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]}`, extra = '';
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1), [x, y] = ponto(t), [x2, y2] = ponto(Math.min(1, t + .01));
    const dir = Math.atan2(y2 - y, x2 - x), l = tam * (1 - t * .45);
    for (const lado of [-1, 1]) {
      const a = dir + lado * angulo;
      const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
      if (folha) {
        const mx = (x + ex) / 2, my = (y + ey) / 2, nx = -Math.sin(a) * l * .28, ny = Math.cos(a) * l * .28;
        extra += `M${fx(x)} ${fx(y)}Q${fx(mx + nx)} ${fx(my + ny)} ${fx(ex)} ${fx(ey)}Q${fx(mx - nx)} ${fx(my - ny)} ${fx(x)} ${fx(y)}`;
      } else extra += `M${fx(x)} ${fx(y)}L${fx(ex)} ${fx(ey)}`;
    }
  }
  return `<path d="${d}"/><path d="${extra}" stroke-width=".85"/>`;
}
function floco(cx: number, cy: number, r: number) {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3, c = Math.cos(a), sn = Math.sin(a);
    d += `M${fx(cx)} ${fx(cy)}L${fx(cx + c * r)} ${fx(cy + sn * r)}`;
    const bx = cx + c * r * .58, by = cy + sn * r * .58;
    for (const lado of [-1, 1]) { const b = a + lado * .7; d += `M${fx(bx)} ${fx(by)}L${fx(bx + Math.cos(b) * r * .3)} ${fx(by + Math.sin(b) * r * .3)}`; }
  }
  return `<path d="${d}" stroke-width=".9"/>`;
}
function estrela(cx: number, cy: number, r: number, pontas = 5) {
  let d = '';
  for (let i = 0; i < pontas * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / pontas, rr = i % 2 ? r * .42 : r;
    d += `${i ? 'L' : 'M'}${fx(cx + Math.cos(a) * rr)} ${fx(cy + Math.sin(a) * rr)}`;
  }
  return `<path d="${d}z" stroke-width=".9"/>`;
}
function pontosEmArco(cx: number, cy: number, raioX: number, y: number, de: number, ate: number, passo: number, r: number) {
  let g = '';
  for (let x = de; x <= ate; x += passo) { const k = (x - cx) / raioX; g += `<circle cx="${fx(x)}" cy="${fx(y + 4 * (1 - k * k))}" r="${r}"/>`; }
  return `<g fill="currentColor" stroke="none">${g}</g>`;
}
function zigue(x0: number, x1: number, y: number, alt: number, passo: number) {
  let d = `M${x0} ${y}`;
  for (let x = x0 + passo, k = 1; x <= x1; x += passo, k++) d += `L${x} ${k % 2 ? y - alt : y}`;
  return `<path d="${d}" stroke-width=".9"/>`;
}
const EGG = (cx: number, top: number, w: number, h: number) => `M${cx} ${top}c${w * .55} 0 ${w} ${h * .5} ${w} ${h * .72}a${w} ${w} 0 01${-w * 2} 0c0-${h * .22} ${w * .45}-${h * .72} ${w}-${h * .72}z`;

export const VINHETA: Record<Festa, string> = {
  natal: `
    <path d="M70 0v39M131 0v66" stroke-width=".9"/>
    <path d="M66 6c2.4-3.4 5.6-3.4 8 0M127 10c2.4-3.4 5.6-3.4 8 0" stroke-width=".8"/>
    <rect x="63" y="39" width="14" height="9" rx="2"/><path d="M66.5 39.5v8M70 39.5v8M73.5 39.5v8" stroke-width=".6" opacity=".7"/>
    <circle cx="70" cy="85" r="37"/>
    <path d="M34.3 74c22 9 49.4 9 71.4 0M33.4 96c22.5 9 50.6 9 73.2 0" stroke-width=".9"/>
    ${zigue(40, 100, 70, 5, 5)}
    ${pontosEmArco(70, 85, 36, 83.5, 38, 102, 6.4, 1.15)}
    <path d="M44 112c4 6 10 10 17 12M47 106c3 5 7 8 12 10" stroke-width=".7" opacity=".7"/>
    <path d="M49 63a29 29 0 0 1 12-9" stroke-width=".8" opacity=".55"/>
    <rect x="125" y="66" width="12" height="8" rx="2"/><path d="M128 66.5v7M131 66.5v7M134 66.5v7" stroke-width=".6" opacity=".7"/>
    <circle cx="131" cy="100" r="26"/>
    ${floco(131, 100, 15)}
    <circle cx="131" cy="100" r="3" stroke-width=".8"/>
    <path d="M113 86a22 22 0 0 1 9-6" stroke-width=".8" opacity=".55"/>
    ${ramo([0, 198], [28, 186], [52, 172], [84, 150], 14, 9, .85)}
    ${ramo([30, 186], [40, 196], [52, 198], [66, 200], 6, 6, .9)}
    <circle cx="80" cy="160" r="2.8"/><circle cx="86.5" cy="156" r="2.8"/><circle cx="82" cy="153.5" r="2.4"/>
    ${estrela(172, 34, 7)}${estrela(22, 52, 4)}${estrela(184, 150, 3.4)}`,
  anonovo: fogos(),
  pascoa: `
    <path d="${EGG(80, 34, 40, 96)}"/>
    <path d="M47 64c6-4 12-4 18 0s12 4 18 0 12-4 18 0 10 4 13 2" stroke-width=".9"/>
    ${zigue(41, 119, 92, 7, 6.5)}
    ${zigue(41, 119, 100, 7, 6.5)}
    ${pontosEmArco(80, 110, 40, 113, 46, 114, 6.8, 1.3)}
    <path d="M52 128c9 5 19 7 28 7s19-2 28-7" stroke-width=".9"/>
    <circle cx="80" cy="50" r="2.4"/><circle cx="68" cy="56" r="1.6"/><circle cx="92" cy="56" r="1.6"/>
    <path d="${EGG(152, 78, 26, 62)}"/>
    <path d="M129 104h46M127.4 116h49.2M129 128h46" stroke-width=".9"/>
    ${[136, 146, 156, 166].map(x => `<circle cx="${x}" cy="110" r="1.6"/>`).join('')}
    ${[141, 151, 161].map(x => `<path d="M${x - 3} 122l3-3 3 3-3 3z" stroke-width=".8"/>`).join('')}
    ${ramo([10, 200], [20, 180], [34, 168], [54, 160], 5, 11, .75, true)}
    <path d="M100 200c-2-8 0-14 4-18M106 200c0-6 3-11 7-13M94 200c-1-5-4-9-8-11M168 200c-1-7 1-12 5-15M174 200c1-5 4-8 8-9" stroke-width=".9"/>
    ${estrela(178, 40, 3.6, 4)}${estrela(24, 120, 3, 4)}`,
  junina: `
    <path d="M100 0v18" stroke-width=".9"/>
    <path d="M86 18h28l12 36-26 42-26-42z"/>
    <path d="M93 18q-8 36 7 78M107 18q8 36-7 78M100 18v78" stroke-width=".8"/>
    <path d="M79 36h42M74.5 54h51M84 72h32" stroke-width=".8"/>
    <path d="M96 96h8v5h-8z" stroke-width=".9"/>
    <path d="M100 103c-3 3-4 7-1 11 1-2 3-3 4-5 1 3 0 5-1 7 3-2 4-6 2-9-1-2-3-3-4-4z" stroke-width=".9"/>
    <path d="M40 26a17 17 0 1 0 14 26 13 13 0 1 1-14-26z"/>
    ${estrela(62, 22, 3.4, 4)}${estrela(22, 64, 2.6, 4)}${estrela(70, 50, 2.2, 4)}
    <path d="M124 190l52-16M124 174l52 16" stroke-width="1.6"/>
    <path d="M128 186.8l1.2 3.6M172 186.8l-1.2 3.6" stroke-width=".8"/>
    <path d="M150 176c-12-6-14-18-4-34 2 8 8 10 12 18 3 7 0 13-8 16z"/>
    <path d="M150 176c-6-3-7-9-2-17 1 4 4 6 5 9 1 4-1 7-3 8z" stroke-width=".9"/>
    <g fill="currentColor" stroke="none"><circle cx="142" cy="132" r="1.2"/><circle cx="160" cy="126" r="1"/><circle cx="152" cy="118" r=".9"/><circle cx="166" cy="140" r="1.1"/></g>`,
  programador: `
    <rect x="22" y="34" width="156" height="118" rx="8"/>
    <path d="M22 52h156" stroke-width=".9"/>
    <circle cx="33" cy="43" r="2.4"/><circle cx="42" cy="43" r="2.4"/><circle cx="51" cy="43" r="2.4"/>
    <g fill="currentColor" stroke="none" font-family="ui-monospace, Consolas, monospace" font-size="8.6">
      <text x="32" y="70">$ git commit -m "dia 256"</text>
      <text x="32" y="83" opacity=".7">[main 0x100] obrigado, time</text>
      <text x="32" y="99">$ npm run deploy</text>
      <text x="32" y="112" opacity=".7">pronto em 2,56s</text>
      <text x="32" y="128">$</text>
    </g>
    <path d="M42 128h7" stroke-width="1.4" class="pisca"/>`,
};

const raios = (cx: number, cy: number, r1: number, r2: number, n: number, giro = 0) => Array.from({ length: n }, (_, i) => {
  const a = giro + i * 2 * Math.PI / n;
  return `M${(cx + Math.cos(a) * r1).toFixed(1)} ${(cy + Math.sin(a) * r1).toFixed(1)}L${(cx + Math.cos(a) * r2).toFixed(1)} ${(cy + Math.sin(a) * r2).toFixed(1)}`;
}).join('');
export const DESENHO_DA_LOGO: Record<Festa, string> = {
  natal: `
    <g class="cai"><g transform="translate(13 19.5) rotate(-28)">
      <path d="M-11 0h22" stroke-width="5.5" class="claro"/>
      <path d="M-8.5 -3C-7 -14 0 -21 7 -21c3.5 0 6 2 7 5"/>
      <path d="M7.5 -3c.4 -4 1 -8 2.5 -11"/>
      <g class="balanca"><circle cx="15" cy="-12.5" r="3" class="claro" stroke-width="3"/></g>
    </g></g>
    <g class="cai"><rect x="68" y="33.6" width="6" height="3.6" rx="1"/><path d="M71 33.6c0-2.6 2.2-3.6 3.6-2.4"/></g>
    <g class="cai"><rect x="87" y="44.6" width="6" height="3.6" rx="1"/><path d="M90 44.6c0-2.6 2.2-3.6 3.6-2.4"/></g>`,
  anonovo: `
    <g class="cai"><g transform="translate(13 19.5) rotate(-28)">
      <path d="M-8 0L1 -20 9 0"/><path d="M-4.6 -7.5l8.6 3M-1.8 -13.6l5.4 2"/>
      <g class="pisca"><circle cx="1" cy="-22.5" r="2.2"/></g>
    </g></g>
    <g class="cai pisca"><path d="${raios(71, 44, 10, 14.5, 8, .2)}"/></g>
    <g class="cai pisca" style="animation-delay:.5s"><path d="${raios(90, 55, 10, 14.5, 8, .6)}"/></g>`,
  pascoa: `
    <g class="cai"><g class="balanca">
      <path d="M8.5 23C3 12 2 -2 6.5 -6c4.5 2 6 14 6 26"/><path d="M8.6 15.5C6.6 9 6.4 2.4 7.4 -1"/>
      <path d="M14 20C12.5 8 14.5 -5 19.5 -8c3.6 3 3 15-1.8 25"/><path d="M15.8 13c-.4-6 .6-11.5 2.6-15"/>
    </g></g>
    <g class="cai"><path d="M65.4 44l2.2-2.2 2.2 2.2 2.2-2.2 2.2 2.2 2.2-2.2"/></g>
    <g class="cai"><path d="M84.4 55l2.2-2.2 2.2 2.2 2.2-2.2 2.2 2.2 2.2-2.2"/></g>`,
  junina: `
    <g class="cai"><g transform="translate(13 19.5) rotate(-28)">
      <path d="M-15 0q15 4 30 0"/><path d="M-7 -.4C-7 -11 7 -11 7 -.4"/><path d="M-6.6 -3.6h13.2" class="claro" stroke-width="2.6"/>
    </g></g>
    <g class="cai"><path d="M38 19q16 16 31 16.5" stroke-width="2"/>
      ${[[43.5, 24.6], [49.5, 29], [55.6, 32.2], [61.8, 34.2]].map(([x, y]) => `<path d="M${x - 2.4} ${y}h4.8v5.4l-2.4-1.6-2.4 1.6z" stroke-width="2.2"/>`).join('')}</g>`,
  programador: `
    <g class="cai"><circle cx="11.5" cy="27" r="4.2"/><path d="M15.7 26.2L22.5 23"/></g>
    <g class="cai"><path d="M46 21l-4 3.6 4 3.6M56 21l4 3.6-4 3.6M52.4 19.4l-2.8 10.4"/></g>
    <g class="cai pisca"><path d="M64 25h6"/></g>`,
};

