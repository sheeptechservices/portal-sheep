// O recado entre o balão do cadastro e o Perfil, que moram longe um do outro: o
// Perfil conta que gravou, e o balão pede que o Perfil role até um bloco.
import type { IdDoPasso } from './cadastroCompleto';

const GRAVADO = 'cadastro-gravado';
const IR_PARA = 'cadastro-ir-para';

/** O bloco pedido. Fica guardado porque o Perfil pode nem estar aberto ainda:
 *  ele o pega quando termina de carregar. */
let pedido: IdDoPasso | null = null;

export const avisarCadastroGravado = () => { window.dispatchEvent(new Event(GRAVADO)); };

export function aoGravarCadastro(f: () => void): () => void {
  window.addEventListener(GRAVADO, f);
  return () => window.removeEventListener(GRAVADO, f);
}

export function pedirBlocoDoCadastro(id: IdDoPasso): void {
  pedido = id;
  window.dispatchEvent(new Event(IR_PARA));
}

export function aoPedirBloco(f: () => void): () => void {
  window.addEventListener(IR_PARA, f);
  return () => window.removeEventListener(IR_PARA, f);
}

export function pegarBlocoPedido(): IdDoPasso | null {
  const p = pedido;
  pedido = null;
  return p;
}
