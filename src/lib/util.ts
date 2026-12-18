import type { Item } from './tipos';

export const fmtAno = (y: number) => (y < 0 ? `${-y} AEC` : `${y} EC`);

export const fmtPeriodo = (i: Item) =>
  i.fim != null && i.fim !== i.inicio ? `${fmtAno(i.inicio)} – ${fmtAno(i.fim)}` : fmtAno(i.inicio);

export function validarNome(n: string): string | null {
  const t = n.trim();
  if (!t) return 'Informe um nome.';
  if (t.split(/\s+/).length > 3) return 'No máximo 3 palavras.';
  if (t.length > 14) return 'No máximo 14 letras.';
  return null;
}

export function resolverImagem(src?: string): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('data:') || /^https?:/.test(src)) return src;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/${src.replace(/^\//, '')}`;
}

/* ---------- cores ---------- */
export const PALETA = [
  '#58cc02', '#1cb0f6', '#ff9600', '#ce82ff', '#ff4b4b',
  '#00cd9c', '#ffc800', '#ff86d0', '#6c7cff', '#a0d911',
];
export const NEUTRO = '#b4bccd';

export function escurecer(hex: string, f = 0.22): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.round(v * (1 - f)));
  const r = c((n >> 16) & 255), g = c((n >> 8) & 255), b = c(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Itens ligados entre si (direta ou indiretamente) dividem a mesma cor. */
export function coresPorGrupo(itens: Item[]): Map<number, string> {
  const pai = new Map<number, number>();
  const raiz = (x: number): number => {
    while (pai.get(x) !== x) { pai.set(x, pai.get(pai.get(x)!)!); x = pai.get(x)!; }
    return x;
  };
  itens.forEach(i => pai.set(i.id, i.id));
  const ids = new Set(itens.map(i => i.id));
  itens.forEach(i => i.links.forEach(l => { if (ids.has(l)) pai.set(raiz(i.id), raiz(l)); }));
  const grupos = new Map<number, number[]>();
  itens.forEach(i => { const r = raiz(i.id); grupos.set(r, [...(grupos.get(r) || []), i.id]); });
  const ordenados = [...grupos.values()].filter(g => g.length > 1).map(g => Math.min(...g)).sort((a, b) => a - b);
  const cor = new Map<number, string>();
  grupos.forEach(g => {
    const k = g.length > 1 ? ordenados.indexOf(Math.min(...g)) : -1;
    g.forEach(id => cor.set(id, k < 0 ? NEUTRO : PALETA[k % PALETA.length]));
  });
  return cor;
}

/** Reduz uma imagem enviada para um ícone pequeno (data URL). */
export function imagemParaIcone(arq: File, lado = 160): Promise<string> {
  return new Promise((ok, erro) => {
    const url = URL.createObjectURL(arq);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = lado;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, lado, lado);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/webp', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); erro(new Error('Imagem inválida')); };
    img.src = url;
  });
}
