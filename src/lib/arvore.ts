import type { Item } from './tipos';

export const SLOT = 116; // largura reservada para cada folha
export const NIVEL = 150; // distância vertical entre gerações
const TOPO = 92;
const MARGEM = 56;

export type Pos = { cx: number; cy: number };

/**
 * Organiza os itens ligados em árvore (de cima para baixo, como numa genealogia).
 * Cada grupo de itens ligados vira uma árvore: a raiz é o item mais antigo,
 * os filhos são os itens ligados a ele, e assim por diante.
 * Itens sem nenhuma ligação ficam em fileiras no final.
 */
export function layoutArvore(itens: Item[]) {
  const porId = new Map(itens.map(i => [i.id, i]));
  const grau = (i: Item) => i.links.filter(l => porId.has(l)).length;
  // a raiz é o item mais antigo; no empate, o que tem mais ligações
  const ordem = [...itens].sort((a, b) => a.inicio - b.inicio || grau(b) - grau(a) || a.id - b.id);
  const visto = new Set<number>();
  const filhos = new Map<number, number[]>();
  const nivel = new Map<number, number>();
  const raizes: number[] = [];

  for (const r of ordem) {
    if (visto.has(r.id) || !r.links.some(l => porId.has(l))) continue;
    raizes.push(r.id); visto.add(r.id); nivel.set(r.id, 0); filhos.set(r.id, []);
    const fila = [r.id];
    while (fila.length) {
      const u = fila.shift()!;
      const vizinhos = porId.get(u)!.links.map(l => porId.get(l)).filter((v): v is Item => !!v)
        .sort((a, b) => a.inicio - b.inicio || a.id - b.id);
      for (const v of vizinhos) {
        if (visto.has(v.id)) continue;
        visto.add(v.id); nivel.set(v.id, nivel.get(u)! + 1); filhos.set(v.id, []);
        filhos.get(u)!.push(v.id); fila.push(v.id);
      }
    }
  }

  const x = new Map<number, number>();
  let folha = 0;
  const colocar = (id: number) => {
    const f = filhos.get(id)!;
    if (!f.length) { x.set(id, folha++); return; }
    f.forEach(colocar);
    x.set(id, (x.get(f[0])! + x.get(f[f.length - 1])!) / 2);
  };
  raizes.forEach((r, k) => { if (k) folha += 0.5; colocar(r); });

  const pos = new Map<number, Pos>();
  let maxNivel = -1;
  nivel.forEach((n, id) => { maxNivel = Math.max(maxNivel, n); pos.set(id, { cx: MARGEM + x.get(id)! * SLOT + SLOT / 2, cy: TOPO + n * NIVEL }); });

  const soltos = ordem.filter(i => !visto.has(i.id));
  const colunas = Math.max(5, Math.ceil(folha));
  const y0 = TOPO + (maxNivel + 1) * NIVEL + (maxNivel >= 0 ? 20 : 0);
  soltos.forEach((i, k) => pos.set(i.id, { cx: MARGEM + (k % colunas) * SLOT + SLOT / 2, cy: y0 + Math.floor(k / colunas) * NIVEL * 0.9 }));

  const linhasSoltos = Math.ceil(soltos.length / colunas);
  return {
    pos,
    largura: MARGEM * 2 + Math.max(colunas, Math.ceil(folha)) * SLOT,
    altura: y0 + Math.max(0, linhasSoltos - 1) * NIVEL * 0.9 + NIVEL,
  };
}
