import type { Item } from './tipos';

export type Fantasma = { id: number; x: number; y: number; de: number; acima: boolean };

const SLOT = 96; // largura de cada folha da árvore
const NIVEL = 128; // distância vertical entre gerações
const MAX_NIVEIS = 4;
const MAX_NOS = 18;

/**
 * Monta a "árvore de foco" do item sob o mouse: os itens ligados a ele, e os ligados a esses, etc.
 * Os mais recentes ficam em árvore abaixo (descendentes) e os mais antigos acima (ancestrais),
 * como numa genealogia. É só uma cópia visual — os itens originais continuam onde estão.
 */
export function arvoreDeFoco(raiz: Item, porId: Map<number, Item>, px: { cx: number; cy: number }, minX: number, maxX: number): Fantasma[] {
  const visto = new Set<number>([raiz.id]);
  const out: Fantasma[] = [];
  let total = 0;

  for (const dir of [1, -1] as const) {
    const filhos = new Map<number, number[]>([[raiz.id, []]]);
    const nivel = new Map<number, number>([[raiz.id, 0]]);
    const fila = [raiz.id];
    while (fila.length) {
      const u = porId.get(fila.shift()!)!;
      if (nivel.get(u.id)! >= MAX_NIVEIS) continue;
      const vizinhos = u.links.map(l => porId.get(l))
        .filter((o): o is Item => !!o && !visto.has(o.id) && (dir === 1 ? o.inicio >= u.inicio : o.inicio < u.inicio))
        .sort((a, b) => (dir === 1 ? a.inicio - b.inicio : b.inicio - a.inicio) || a.id - b.id);
      for (const v of vizinhos) {
        if (total >= MAX_NOS) break;
        visto.add(v.id); total++;
        nivel.set(v.id, nivel.get(u.id)! + 1);
        filhos.set(v.id, []); filhos.get(u.id)!.push(v.id);
        fila.push(v.id);
      }
    }
    if (!filhos.get(raiz.id)!.length) continue;

    const x = new Map<number, number>();
    let folha = 0;
    const colocar = (id: number) => {
      const f = filhos.get(id)!;
      if (!f.length) { x.set(id, folha++); return; }
      f.forEach(colocar);
      x.set(id, (x.get(f[0])! + x.get(f[f.length - 1])!) / 2);
    };
    colocar(raiz.id);
    const pai = new Map<number, number>();
    filhos.forEach((fs, p) => fs.forEach(c => pai.set(c, p)));
    nivel.forEach((n, id) => {
      if (id === raiz.id) return;
      out.push({
        id, de: pai.get(id)!, acima: dir === -1,
        x: Math.max(minX, Math.min(maxX, px.cx + (x.get(id)! - x.get(raiz.id)!) * SLOT)),
        y: px.cy + dir * n * NIVEL,
      });
    });
  }
  return out;
}
