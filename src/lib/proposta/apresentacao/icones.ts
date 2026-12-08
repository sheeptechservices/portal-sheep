// ─────────────────────────────────────────────────────────────────────────────
//  Os ícones das apresentações, os mesmos do kit `sheep-presentations`.
//
//  Vivem à parte dos ícones do portal (`components/icons.tsx`) porque são
//  desenho do deck, que sai como um arquivo só para o cliente: o motor usa
//  este mesmo mapa no navegador (`ic()`), para os botões que ele troca.
//  Gerado por `scripts/apresentacao-icones.py` a partir de `kit/build.py`.
// ─────────────────────────────────────────────────────────────────────────────

export const ICONES: Record<string, string> = {
  "shield": "<path d=\"M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z\"/><path d=\"M9 12l2 2 4-4\"/>",
  "radar": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><path d=\"M12 12l6-6\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
  "key": "<circle cx=\"8\" cy=\"15\" r=\"4\"/><path d=\"M10.8 12.2L20 3\"/><path d=\"M16 7l3 3\"/><path d=\"M14 9l2 2\"/>",
  "phone": "<rect x=\"6\" y=\"2.5\" width=\"12\" height=\"19\" rx=\"2.5\"/><path d=\"M11 18h2\"/>",
  "wallet": "<path d=\"M3 7a2 2 0 012-2h13v4\"/><path d=\"M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z\"/><circle cx=\"16\" cy=\"14.5\" r=\"1.2\"/>",
  "target": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1.5\"/>",
  "handshake": "<path d=\"M11 17l2 2a1.5 1.5 0 002-2\"/><path d=\"M14 14l2.5 2.5a1.5 1.5 0 002-2L13 9l-2 2a1.5 1.5 0 01-2-2l3-3h3l5 5\"/><path d=\"M3 11l4-4 4 1\"/><path d=\"M5 13l4 4\"/>",
  "file": "<path d=\"M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z\"/><path d=\"M14 3v5h5\"/><path d=\"M9 13h6M9 17h4\"/>",
  "stamp": "<path d=\"M5 21h14\"/><path d=\"M6 17h12v-3a2 2 0 00-2-2h-2l1-6a3 3 0 10-6 0l1 6H8a2 2 0 00-2 2z\"/>",
  "mail": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M3 7l9 6 9-6\"/>",
  "gavel": "<path d=\"M14 4l6 6\"/><path d=\"M11 7l6 6\"/><path d=\"M12.5 5.5l-4 4 6 6 4-4z\"/><path d=\"M8.5 13.5L3 19l2 2 5.5-5.5\"/>",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
  "steth": "<path d=\"M5 3v5a5 5 0 0010 0V3\"/><path d=\"M10 13v2a5 5 0 0010 0v-1\"/><circle cx=\"20\" cy=\"12\" r=\"2\"/>",
  "users": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20a6.5 6.5 0 0113 0\"/><path d=\"M16 4.6a3.5 3.5 0 010 6.8\"/><path d=\"M18 14a6.5 6.5 0 013.5 6\"/>",
  "check": "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>",
  "hourglass": "<path d=\"M6 3h12M6 21h12\"/><path d=\"M7 3c0 5 10 5 10 9s-10 4-10 9\"/><path d=\"M17 3c0 5-10 5-10 9s10 4 10 9\"/>",
  "cal": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M3 10h18M8 3v4M16 3v4\"/>",
  "gift": "<rect x=\"3\" y=\"8\" width=\"18\" height=\"4\"/><path d=\"M5 12v9h14v-9M12 8v13\"/><path d=\"M12 8C10 4 6.5 4.5 7 6.5S12 8 12 8zM12 8c2-4 5.5-3.5 5-1.5S12 8 12 8z\"/>",
  "lock": "<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V8a4 4 0 018 0v3\"/>",
  "info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v5M12 8h.01\"/>",
  "bell": "<path d=\"M6 16V11a6 6 0 0112 0v5l2 2H4z\"/><path d=\"M10 20a2 2 0 004 0\"/>",
  "msg": "<path d=\"M21 12a8 8 0 01-11.6 7.1L4 20l1.2-4.6A8 8 0 1121 12z\"/>",
  "arrow": "<path d=\"M4 12h15M14 6l6 6-6 6\"/>",
  "bolt": "<path d=\"M13 2L4 14h7l-1 8 9-12h-7z\"/>",
  "left": "<path d=\"M15 18l-6-6 6-6\"/>",
  "right": "<path d=\"M9 18l6-6-6-6\"/>",
  "full": "<path d=\"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5\"/>",
  "vol": "<path d=\"M4 9h4l5-4v14l-5-4H4z\"/><path d=\"M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12\"/>",
  "mute": "<path d=\"M4 9h4l5-4v14l-5-4H4z\"/><path d=\"M17 9.5l5 5M22 9.5l-5 5\"/>",
  "x": "<path d=\"M6 6l12 12M18 6L6 18\"/>",
  "shrink": "<path d=\"M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5\"/>",
  "chart": "<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\"/>",
  "spark": "<path d=\"M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z\"/><path d=\"M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z\"/>",
  "layers": "<path d=\"M12 3l9 5-9 5-9-5z\"/><path d=\"M3 13l9 5 9-5\"/>",
  "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18\"/>",
  "pin": "<path d=\"M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z\"/><circle cx=\"12\" cy=\"9.5\" r=\"2.5\"/>",
  "code": "<path d=\"M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16\"/>",
  "quote": "<path d=\"M9 7H5v6h4l-2 4M19 7h-4v6h4l-2 4\"/>",
  "rocket": "<path d=\"M5 15c-1.5 1.5-2 4-2 6 2 0 4.5-.5 6-2\"/><path d=\"M9 19l-4-4c2-6 7-11 15-12-1 8-6 13-11 16z\"/><circle cx=\"15\" cy=\"9\" r=\"1.5\"/>",
  "insta": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M17.5 6.5h.01\"/>",
  "linkedin": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"3\"/><path d=\"M8 10v7M8 7v.01M12 17v-4a2 2 0 014 0v4M12 10v7\"/>",
  "flow": "<rect x=\"3\" y=\"4\" width=\"6\" height=\"5\"/><rect x=\"15\" y=\"15\" width=\"6\" height=\"5\"/><path d=\"M6 9v4a2 2 0 002 2h7\"/>",
  "cash": "<rect x=\"2\" y=\"6\" width=\"20\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2.5\"/><path d=\"M6 12h.01M18 12h.01\"/>",
  "cart": "<circle cx=\"9\" cy=\"20\" r=\"1.5\"/><circle cx=\"18\" cy=\"20\" r=\"1.5\"/><path d=\"M2 3h3l2.5 12h11L21 7H6\"/>",
  "drop": "<path d=\"M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z\"/>",
  "pick": "<path d=\"M14 4c4 0 7 2 7 2l-8 8-3-3 4-7z\"/><path d=\"M10 11l-7 9 1 1 9-7\"/>",
  "db": "<ellipse cx=\"12\" cy=\"5.5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6\"/><path d=\"M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6\"/>",
  "server": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"13\" width=\"18\" height=\"7\" rx=\"1.5\"/><path d=\"M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6\"/>",
  "eye": "<path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "swap": "<path d=\"M4 8h14l-4-4M20 16H6l4 4\"/>",
  "play": "<path d=\"M7 4l13 8-13 8z\" fill=\"currentColor\"/>",
  "pause": "<path d=\"M8 5v14M16 5v14\"/>",
};

/** O ícone em SVG de traço, herdando a cor do texto. */
export function ic(nome: string, tamanho = 16, traco = 2): string {
  return `<svg class="ic" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${traco}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nome] ?? ''}</svg>`;
}
