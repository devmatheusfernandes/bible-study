import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import '../styles/app.css';
import { useCronologia } from '../lib/store';
import type { Item } from '../lib/tipos';
import { coresPorGrupo, fmtAno } from '../lib/util';
import { FormItem, type Preset } from './FormItem';

/* medidas: no desktop são fixas; no celular encolhem para as colunas caberem na tela
   (se mesmo assim não couberem, só a grade rola na horizontal e o eixo dos anos fica fixo) */
let CELL = 128; // largura da célula (no desktop são quadradas)
let RH = 128; // altura da linha
let AXIS = 96;
let NO = 72; // tamanho do item (quadrado arredondado)
let SALTO = 124; // distância dos itens trazidos para perto no hover
let ABERTURA = 100; // espaço lateral entre itens trazidos para perto
let CY = 54; // centro do item dentro da célula
let LBL = 36; // distância do centro do item ao fim do nome
let ARCO = 54;
let GAP = 40;
let NOVA = 56;
let FONTE = 12.5;
const POR_LINHA = 5;

function medir(vw: number, colunas: number) {
  const movel = vw <= 700;
  AXIS = movel ? 0 : 96; // no celular os anos ficam sobre a grade, sem coluna própria
  NOVA = movel ? 20 : 56;
  CELL = movel ? Math.max(40, Math.min(128, Math.floor((vw - AXIS - NOVA) / colunas))) : 128;
  RH = movel ? Math.round(CELL * 1.75) : 128;
  const k = CELL / 128;
  const razao = CELL >= 128 ? 0.5625 : CELL <= 60 ? 0.8 : 0.5625 + (0.8 - 0.5625) * ((128 - CELL) / 68);
  NO = Math.round(CELL * razao);
  FONTE = movel ? 10 : 12.5;
  const H = movel ? Math.round(FONTE * 2.1) : 16; // altura do nome (até 2 linhas no celular)
  CY = Math.max(NO / 2 + 2, Math.round((RH - NO - 4 - H) / 2 + NO / 2));
  LBL = movel ? H + 8 : 36;
  ARCO = Math.round(54 * Math.max(0.5, k));
  GAP = movel ? 8 : 40;
  SALTO = Math.round(124 * Math.max(0.55, k));
  ABERTURA = Math.max(NO + 6, Math.round(100 * Math.max(0.55, k)));
}

type Pos = { cx: number; cy: number };
type Sel = { col: number; r0: number; r1: number };
type Editor = { item?: Item; preset?: Preset } | null;

type Cron = ReturnType<typeof useCronologia>;

export default function Cronologia() {
  const cron = useCronologia();
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => {
    const f = () => setVw(window.innerWidth);
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  medir(vw, cron.dados.colunas);
  // as medidas mudam: recomeça o desenho com os novos tamanhos
  return <Interno key={`${CELL}-${AXIS}`} cron={cron} />;
}

function Interno({ cron }: { cron: Cron }) {
  const { dados, salvarItem, excluirItem, adicionarRepeticao, adicionarColuna, restaurarExemplo } = cron;
  const { colunas, itens } = dados;

  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [fantasmas, setFantasmas] = useState<{ id: number; x: number; y: number }[]>([]);
  const [sel, setSel] = useState<Sel | null>(null);
  const saida = useRef(0);

  /* ---------- linhas = anos presentes nos dados (+ uma linha vazia para um ano novo) ---------- */
  const anos = useMemo(() => {
    const s = new Set<number>();
    itens.forEach(i => { s.add(i.inicio); if (i.mostrarDuracao && i.fim != null) s.add(i.fim); i.repeticoes?.forEach(r => s.add(r.inicio)); });
    return [...s].sort((a, b) => a - b);
  }, [itens]);
  const linhas = anos.length + 1; // a última é a linha "novo ano"
  const linhaDe = useMemo(() => new Map(anos.map((a, k) => [a, k])), [anos]);
  const cores = useMemo(() => coresPorGrupo(itens), [itens]);
  const porId = useMemo(() => new Map(itens.map(i => [i.id, i])), [itens]);
  const cor = (id: number) => cores.get(id) ?? '#9aa3b2';

  /* ---------- um item por célula ---------- */
  const celulas = useMemo(() => {
    const m = new Map<string, Item>();
    itens.forEach(i => {
      m.set(`${i.coluna}:${linhaDe.get(i.inicio)}`, i);
      i.repeticoes?.forEach(r => m.set(`${r.coluna}:${linhaDe.get(r.inicio)}`, i));
    });
    return m;
  }, [itens, linhaDe]);

  /* ---------- ramos: quando um item tem vários filhos numa linha à frente, ele se repete (anel tracejado)
     numa linha extra logo acima deles, e os filhos saem dessa cópia em árvore ---------- */
  const { topo, ramos } = useMemo(() => {
    const linhaItem = (i: Item) => linhaDe.get(i.inicio) ?? 0;
    const porLinha = new Map<number, number>();
    itens.forEach(i => porLinha.set(linhaItem(i), (porLinha.get(linhaItem(i)) ?? 0) + 1));
    const brutos: { pai: Item; filhos: Item[]; linha: number }[] = [];
    itens.forEach(p => {
      const grupos = new Map<number, Item[]>();
      p.links.map(l => porId.get(l)).filter((o): o is Item => !!o && linhaItem(o) > linhaItem(p))
        .forEach(o => grupos.set(linhaItem(o), [...(grupos.get(linhaItem(o)) ?? []), o]));
      grupos.forEach((fs, linha) => {
        const colado = linha === linhaItem(p) + 1 && porLinha.get(linhaItem(p)) === 1; // já está logo acima, sozinho
        if (fs.length >= 2 && !colado) brutos.push({ pai: p, filhos: fs, linha });
      });
    });
    const comRamo = new Set(brutos.map(b => b.linha));
    const topo: number[] = [];
    let y = 0;
    for (let r = 0; r <= anos.length; r++) { if (comRamo.has(r)) y += RH; topo.push(y); y += RH; }
    const ramos = brutos.map(b => ({
      ...b,
      x: b.filhos.reduce((t, f) => t + f.coluna * CELL + CELL / 2, 0) / b.filhos.length,
      y: topo[b.linha] - RH + CY,
    }));
    // cópias da mesma linha extra não podem ficar uma em cima da outra
    const porRamoLinha = new Map<number, typeof ramos>();
    ramos.forEach(r => porRamoLinha.set(r.linha, [...(porRamoLinha.get(r.linha) ?? []), r]));
    porRamoLinha.forEach(lista => {
      lista.sort((a, b) => a.x - b.x);
      const antes = lista.reduce((t, r) => t + r.x, 0);
      lista.forEach((r, k) => { if (k) r.x = Math.max(r.x, lista[k - 1].x + NO + GAP); });
      const desvio = (antes - lista.reduce((t, r) => t + r.x, 0)) / lista.length; // mantém o conjunto centrado sobre os filhos
      lista.forEach(r => { r.x += desvio; });
    });
    return { topo, ramos };
  }, [itens, linhaDe, porId, anos.length]);

  const pos = useMemo(() => {
    const m = new Map<number, Pos>();
    itens.forEach(i => m.set(i.id, { cx: i.coluna * CELL + CELL / 2, cy: topo[linhaDe.get(i.inicio) ?? 0] + CY }));
    return m;
  }, [itens, linhaDe, topo]);

  // pares de itens cuja ligação passa pela cópia (ramo), e não direto
  const cobertos = useMemo(() => {
    const k = new Set<string>();
    ramos.forEach(r => r.filhos.forEach(f => k.add(`${Math.min(r.pai.id, f.id)}-${Math.max(r.pai.id, f.id)}`)));
    return k;
  }, [ramos]);

  // repetições: o mesmo item aparece de novo em outra célula (anel tracejado)
  const copias = useMemo(() => itens.flatMap(i => (i.repeticoes ?? []).map((r, k) => ({
    item: i, k, x: r.coluna * CELL + CELL / 2, y: topo[linhaDe.get(r.inicio) ?? 0] + CY,
  }))), [itens, linhaDe, topo]);

  const barras = useMemo(() => itens
    .filter(i => i.mostrarDuracao && i.fim != null && (linhaDe.get(i.fim) ?? 0) > (linhaDe.get(i.inicio) ?? 0))
    .map(i => ({ item: i, y1: topo[linhaDe.get(i.fim!)!] + CY })), [itens, linhaDe, topo]);

  const pares = useMemo(() => {
    const out: [number, number][] = [];
    itens.forEach(i => i.links.forEach(l => { if (i.id < l && porId.has(l)) out.push([i.id, l]); }));
    return out;
  }, [itens, porId]);

  /* trilha fina que acompanha os itens de cada coluna, de cima para baixo */
  const trilhas = useMemo(() => Array.from({ length: colunas }, (_, col) => {
    const ps = itens.filter(i => i.coluna === col).sort((a, b) => a.inicio - b.inicio).map(i => pos.get(i.id)!);
    return ps.map((p, k) => (k ? `M ${ps[k - 1].cx} ${ps[k - 1].cy} L ${p.cx} ${p.cy}` : '')).join(' ');
  }), [colunas, itens, pos]);

  /* ---------- hover ---------- */
  const relacionados = useMemo(() => new Set(hover != null ? porId.get(hover)?.links ?? [] : []), [hover, porId]);

  const entrar = useCallback((id: number) => {
    window.clearTimeout(saida.current);
    setHover(id);
    const sc = scroller.current, x = porId.get(id), px = pos.get(id);
    if (!sc || !x || !px) return;
    const v = { t: sc.scrollTop, b: sc.scrollTop + sc.clientHeight, l: sc.scrollLeft, r: sc.scrollLeft + sc.clientWidth - AXIS };
    const fora = x.links.map(l => porId.get(l)).filter((o): o is Item => !!o && pos.has(o.id)).filter(o => {
      const p = pos.get(o.id)!;
      return p.cy < v.t + 20 || p.cy > v.b - 20 || p.cx < v.l + 20 || p.cx > v.r - 20;
    });
    const acima = fora.filter(o => o.inicio < x.inicio).sort((a, b) => b.inicio - a.inicio);
    const abaixo = fora.filter(o => o.inicio >= x.inicio).sort((a, b) => a.inicio - b.inicio);
    const espalhar = (lista: Item[], dir: 1 | -1) => lista.map((o, k) => {
      const linha = Math.floor(k / POR_LINHA), idx = k % POR_LINHA, n = Math.min(POR_LINHA, lista.length - linha * POR_LINHA);
      const gx = px.cx + (idx - (n - 1) / 2) * ABERTURA;
      return { id: o.id, x: Math.max(NO / 2 + 8, Math.min(colunas * CELL - NO / 2 - 8, gx)), y: px.cy + dir * (linha + 1) * SALTO };
    });
    setFantasmas([...espalhar(acima, -1), ...espalhar(abaixo, 1)]);
  }, [pos, porId, colunas]);

  const sair = useCallback(() => {
    window.clearTimeout(saida.current);
    saida.current = window.setTimeout(() => { setHover(null); setFantasmas([]); }, 140);
  }, []);

  const irPara = useCallback((id: number) => {
    const p = pos.get(id), sc = scroller.current;
    if (!p || !sc) return;
    setHover(null); setFantasmas([]);
    sc.scrollTo({ top: p.cy - sc.clientHeight / 2, left: p.cx - (sc.clientWidth - AXIS) / 2, behavior: 'smooth' });
  }, [pos]);

  /* ---------- clicar na célula = novo item; clicar e segurar + arrastar = duração ---------- */
  const arrasto = useRef<{ ativo: boolean } | null>(null);

  const abrir = useCallback((col: number, r0: number, r1: number) => {
    const a = Math.min(r0, r1), b = Math.max(r0, r1);
    setEditor({ preset: { coluna: col, ...(a < anos.length ? { inicio: anos[a] } : {}), ...(b > a ? { fim: anos[b], mostrarDuracao: true } : {}) } });
  }, [anos]);

  const aoPressionar = (e: React.PointerEvent, col: number, row: number) => {
    if (e.button !== 0 || editor) return;
    const pode = row < anos.length; // a linha "novo ano" não tem duração
    const a = { ativo: false, r1: row, x: e.clientX, y: e.clientY, toque: e.pointerType === 'touch', timer: 0 };
    arrasto.current = a;

    const linhaNoPonto = (y: number) => {
      const r = area.current!.getBoundingClientRect();
      const yy = y - r.top;
      let k = Math.max(0, Math.min(anos.length - 1, topo.findIndex(t => yy < t + RH)));
      if (k < 0 || Number.isNaN(k)) k = anos.length - 1;
      // não atravessa células já ocupadas
      if (k > row) for (let j = row + 1; j <= k; j++) if (celulas.has(`${col}:${j}`)) { k = j - 1; break; }
      if (k < row) for (let j = row - 1; j >= k; j--) if (celulas.has(`${col}:${j}`)) { k = j + 1; break; }
      return k;
    };
    const ativar = () => { if (arrasto.current === a && pode) { a.ativo = true; setSel({ col, r0: row, r1: row }); } };
    a.timer = window.setTimeout(ativar, 220);

    const mover = (ev: PointerEvent) => {
      if (!a.ativo) {
        const dist = Math.hypot(ev.clientX - a.x, ev.clientY - a.y);
        if (a.toque && dist > 10) return encerrar();
        if (!a.toque && dist > 6) { window.clearTimeout(a.timer); ativar(); }
        if (!a.ativo) return;
      }
      a.r1 = linhaNoPonto(ev.clientY);
      setSel({ col, r0: row, r1: a.r1 });
      const sc = scroller.current!, r = sc.getBoundingClientRect();
      if (ev.clientY > r.bottom - 48) sc.scrollTop += 18;
      else if (ev.clientY < r.top + 48) sc.scrollTop -= 18;
    };
    const soltar = (ev: PointerEvent) => {
      const noMais = (ev.target as HTMLElement | null)?.closest?.('[data-add]');
      const foi = a.ativo;
      encerrar();
      if (foi) abrir(col, row, a.r1);
      else if (noMais) abrir(col, row, row);
    };
    const encerrar = () => {
      window.clearTimeout(a.timer);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', encerrar);
      arrasto.current = null;
      setSel(null);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', encerrar);
  };

  useEffect(() => {
    const bloquear = (e: TouchEvent) => { if (arrasto.current?.ativo) e.preventDefault(); };
    window.addEventListener('touchmove', bloquear, { passive: false });
    return () => window.removeEventListener('touchmove', bloquear);
  }, []);

  const ocupada = useCallback((coluna: number, ano: number, ignorar?: number) =>
    itens.some(i => (i.coluna === coluna && i.inicio === ano && i.id !== ignorar) || i.repeticoes?.some(r => r.coluna === coluna && r.inicio === ano)), [itens]);

  /* ---------- medidas ---------- */
  const largura = colunas * CELL;
  const altura = topo[anos.length] + RH;
  const faixa = sel ? { a: Math.min(sel.r0, sel.r1), b: Math.max(sel.r0, sel.r1) } : null;

  return (
    <div className="app" style={{ ["--fonte" as string]: `${FONTE}px`, ["--eixo" as string]: `${AXIS}px`, ["--nova" as string]: `${NOVA}px` }}>
      <div className="rolagem" ref={scroller}>
        <div className="corpo" style={{ height: altura }}>
          {/* eixo dos anos */}
          <div className="eixo" style={{ width: AXIS, height: altura }}>
            {anos.map((a, k) => (
              <div key={a} className="ano" style={{ top: topo[k], height: RH }}>
                {Number.isInteger(a)
                  ? <><strong>{Math.abs(a)}</strong><span>{a < 0 ? 'AEC' : 'EC'}</span></>
                  : <span className="sem-data">sem data</span>}
              </div>
            ))}
            <div className="ano novo" style={{ top: topo[anos.length], height: RH }}><span>novo ano</span></div>
          </div>

          <div className="grade" ref={area} style={{ width: largura, height: altura }}>
            {/* células */}
            {Array.from({ length: linhas }, (_, r) => Array.from({ length: colunas }, (_, c) => {
              const ocupado = celulas.has(`${c}:${r}`);
              const dentro = faixa && sel!.col === c && r >= faixa.a && r <= faixa.b;
              return (
                <div key={`${r}-${c}`} className={`celula${dentro ? ' sel' : ''}${r === anos.length ? ' nova' : ''}`}
                  style={{ left: c * CELL, top: topo[r], width: CELL, height: RH }}
                  onPointerDown={ocupado ? undefined : e => aoPressionar(e, c, r)}>
                  {!ocupado && <button data-add className="mais" tabIndex={-1} aria-label="Adicionar item">+</button>}
                </div>
              );
            }))}

            {/* linhas extras dos ramos: só estrutura, sem "+" */}
            {[...new Set(ramos.map(r => r.linha))].map(l => Array.from({ length: colunas }, (_, c) => (
              <div key={`rm${l}-${c}`} className="celula ramo" style={{ left: c * CELL, top: topo[l] - RH, width: CELL, height: RH }} />
            )))}

            <svg className="desenho" width={largura} height={altura}>
              {trilhas.map((d, c) => d && <path key={c} d={d} className="trilha" />)}

              {barras.map(({ item: it, y1 }) => {
                const p = pos.get(it.id)!, w = 18, c = cor(it.id);
                const apagado = hover != null && hover !== it.id && !relacionados.has(it.id);
                return (
                  <motion.g key={`b${it.id}`} initial={{ opacity: 0 }} animate={{ opacity: apagado ? 0.15 : 1 }}
                    onPointerEnter={() => entrar(it.id)} onPointerLeave={sair} onClick={() => setEditor({ item: it })}>
                    <motion.rect x={p.cx - w / 2} width={w} rx={w / 2} fill={c} fillOpacity={0.16}
                      initial={{ y: p.cy, height: 0 }} animate={{ y: p.cy, height: y1 - p.cy }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
                    <circle cx={p.cx} cy={y1} r={4} fill={c} />
                  </motion.g>
                );
              })}

              {pares.map(([a, b]) => {
                const pa = pos.get(a), pb = pos.get(b);
                if (!pa || !pb || cobertos.has(`${a}-${b}`)) return null;
                const ativa = hover === a || hover === b;
                // linhas diferentes: sai de baixo do nome do item de cima e chega no topo do de baixo
                const [de, para] = pa.cy <= pb.cy ? [pa, pb] : [pb, pa];
                const d = para.cy - de.cy < 2
                  ? `M ${pa.cx} ${pa.cy} C ${pa.cx} ${pa.cy - ARCO}, ${pb.cx} ${pb.cy - ARCO}, ${pb.cx} ${pb.cy}`
                  : (() => {
                    const y0 = de.cy + NO / 2 + LBL, y1 = para.cy - NO / 2 - 4, m = (y0 + y1) / 2;
                    return `M ${de.cx} ${y0} C ${de.cx} ${m}, ${para.cx} ${m}, ${para.cx} ${y1}`;
                  })();
                return (
                  <motion.path key={`${a}-${b}-${ativa}`} d={d} fill="none" stroke={cor(a)} strokeLinecap="round"
                    strokeWidth={ativa ? 2 : 1.25}
                    initial={ativa ? { pathLength: 0, opacity: 0 } : false}
                    animate={{ pathLength: 1, opacity: hover == null ? 0.55 : ativa ? 1 : 0.07 }}
                    transition={{ duration: ativa ? 0.5 : 0.25, ease: 'easeOut' }} />
                );
              })}

              {copias.map(c => {
                const po = pos.get(c.item.id);
                if (!po) return null;
                const liga = hover === c.item.id;
                const abaixo = c.y > po.cy + 2;
                const mesma = Math.abs(c.y - po.cy) <= 2;
                const y0 = abaixo ? po.cy + NO / 2 + LBL : po.cy - NO / 2;
                const y1 = abaixo ? c.y - NO / 2 - 6 : c.y + NO / 2 + LBL;
                const d = mesma
                  ? `M ${po.cx} ${po.cy - NO / 2} C ${po.cx} ${po.cy - NO / 2 - ARCO}, ${c.x} ${po.cy - NO / 2 - ARCO}, ${c.x} ${po.cy - NO / 2}`
                  : `M ${po.cx} ${y0} C ${po.cx} ${(y0 + y1) / 2}, ${c.x} ${(y0 + y1) / 2}, ${c.x} ${y1}`;
                return (
                  <motion.path key={`cc${c.item.id}-${c.k}-${liga}`} d={d} fill="none" stroke={cor(c.item.id)} strokeLinecap="round" strokeWidth={liga ? 2 : 1.25}
                    initial={liga ? { pathLength: 0, opacity: 0 } : false}
                    animate={{ pathLength: 1, opacity: hover == null ? 0.55 : liga ? 1 : 0.07 }} transition={{ duration: 0.5 }} />
                );
              })}

              {ramos.map(rm => {
                const pp = pos.get(rm.pai.id);
                if (!pp) return null;
                const c = cor(rm.pai.id);
                const curva = (x0: number, y0: number, x1: number, y1: number) => `M ${x0} ${y0} C ${x0} ${(y0 + y1) / 2}, ${x1} ${(y0 + y1) / 2}, ${x1} ${y1}`;
                const op = (ativa: boolean) => (hover == null ? 0.55 : ativa ? 1 : 0.07);
                const liga = hover === rm.pai.id;
                return [
                  <motion.path key={`ro${rm.pai.id}-${rm.linha}-${liga}`} fill="none" stroke={c} strokeLinecap="round" strokeWidth={liga ? 2 : 1.25}
                    d={curva(pp.cx, pp.cy + NO / 2 + LBL, rm.x, rm.y - NO / 2 - 6)}
                    initial={liga ? { pathLength: 0, opacity: 0 } : false} animate={{ pathLength: 1, opacity: op(liga) }} transition={{ duration: 0.5 }} />,
                  ...rm.filhos.map(f => {
                    const pf = pos.get(f.id);
                    if (!pf) return null;
                    const ativa = liga || hover === f.id;
                    return (
                      <motion.path key={`rf${rm.pai.id}-${f.id}-${ativa}`} fill="none" stroke={c} strokeLinecap="round" strokeWidth={ativa ? 2 : 1.25}
                        d={curva(rm.x, rm.y + NO / 2 + LBL, pf.cx, pf.cy - NO / 2 - 4)}
                        initial={ativa ? { pathLength: 0, opacity: 0 } : false} animate={{ pathLength: 1, opacity: op(ativa) }} transition={{ duration: 0.5 }} />
                    );
                  }),
                ];
              })}

              {fantasmas.map(f => {
                const px = hover != null ? pos.get(hover) : null;
                if (!px) return null;
                const baixo = f.y > px.cy, d0 = baixo ? 1 : -1;
                const y0 = px.cy + d0 * NO / 2, y1 = f.y - d0 * (NO / 2 + 6), m = (y0 + y1) / 2;
                return (
                  <motion.path key={`fl${f.id}`} d={`M ${px.cx} ${y0} C ${px.cx} ${m}, ${f.x} ${m}, ${f.x} ${y1}`} fill="none"
                    stroke={cor(f.id)} strokeWidth={1.75} strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.45, ease: 'easeOut' }} />
                );
              })}
            </svg>

            {itens.map(it => {
              const p = pos.get(it.id);
              if (!p) return null;
              const apagado = hover != null && hover !== it.id && !relacionados.has(it.id);
              return (
                <No key={it.id} item={it} x={p.cx} y={p.cy} cor={cor(it.id)} apagado={apagado} destaque={hover === it.id}
                  onEnter={() => entrar(it.id)} onLeave={sair} onClick={() => setEditor({ item: it })} />
              );
            })}

            {copias.map(c => (
              <No key={`rp${c.item.id}-${c.k}`} item={c.item} x={c.x} y={c.y} cor={cor(c.item.id)} fantasma
                apagado={hover != null && hover !== c.item.id && !relacionados.has(c.item.id)} destaque={hover === c.item.id}
                onEnter={() => entrar(c.item.id)} onLeave={sair} onClick={() => setEditor({ item: c.item })} />
            ))}

            {ramos.map(rm => (
              <No key={`cp${rm.pai.id}-${rm.linha}`} item={rm.pai} x={rm.x} y={rm.y} cor={cor(rm.pai.id)} fantasma
                apagado={hover != null && hover !== rm.pai.id && !relacionados.has(rm.pai.id)} destaque={hover === rm.pai.id}
                onEnter={() => entrar(rm.pai.id)} onLeave={sair} onClick={() => setEditor({ item: rm.pai })} />
            ))}

            {/* itens que estão fora da tela vêm para perto do item sob o mouse */}
            <AnimatePresence>
              {fantasmas.map(f => {
                const it = porId.get(f.id), px = hover != null ? pos.get(hover) : null;
                if (!it || !px) return null;
                const antes = it.inicio < (porId.get(hover!)?.inicio ?? 0);
                return (
                  <motion.div key={`f${f.id}`} className="fantasma"
                    initial={{ x: px.cx, y: px.cy, scale: 0.3, opacity: 0 }}
                    animate={{ x: f.x, y: f.y, scale: 1, opacity: 1 }}
                    exit={{ x: px.cx, y: px.cy, scale: 0.3, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 230, damping: 22 }}>
                    <No item={it} x={0} y={0} cor={cor(f.id)} fantasma acima={antes} sub={`${antes ? '↑' : '↓'} ${fmtAno(it.inicio)}`}
                      onEnter={() => window.clearTimeout(saida.current)} onLeave={sair} onClick={() => irPara(f.id)} />
                  </motion.div>
                );
              })}
            </AnimatePresence>

          </div>

          {/* nova coluna */}
          <button className="nova-coluna" style={{ height: altura }} onClick={adicionarColuna} aria-label="Adicionar coluna" title="Adicionar coluna">+</button>
        </div>
      </div>

      <button className="restaurar" onClick={() => { if (confirm('Voltar aos dados de exemplo? Suas alterações serão perdidas.')) restaurarExemplo(); }}>Restaurar exemplo</button>

      <AnimatePresence>
        {editor && (
          <FormItem key={editor.item?.id ?? 'novo'} item={editor.item} preset={editor.preset} itens={itens} ocupada={ocupada}
            onSalvar={(v, id) => { salvarItem(v, id); setEditor(null); }}
            onRepetir={(id, coluna, inicio) => { adicionarRepeticao(id, coluna, inicio); setEditor(null); }}
            onExcluir={id => { excluirItem(id); setEditor(null); }}
            onFechar={() => setEditor(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- item: círculo flat com a cor do grupo ---------- */
function No({ item, x, y, cor, apagado, destaque, fantasma, acima, sub, onEnter, onLeave, onClick }: {
  item: Item; x: number; y: number; cor: string; apagado?: boolean; destaque?: boolean; fantasma?: boolean; acima?: boolean; sub?: string;
  onEnter: () => void; onLeave: () => void; onClick: () => void;
}) {
  const style = { left: x, top: y, width: NO, height: NO, marginLeft: -NO / 2, marginTop: -NO / 2, ['--larg' as string]: `${Math.max(CELL - 4, NO)}px` };
  return (
    <motion.div className={`no${fantasma ? ' no-fantasma' : ''}`} style={style}
      initial={fantasma ? false : { scale: 0, opacity: 0 }}
      animate={{ scale: destaque ? 1.1 : 1, opacity: apagado ? 0.18 : 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      whileTap={{ scale: 0.95 }}
      onPointerDown={e => e.stopPropagation()}
      onPointerEnter={onEnter} onPointerLeave={onLeave} onClick={onClick}>
      <div className="no-disco" style={item.imagem ? { borderColor: cor } : { background: cor, borderColor: cor }}>
        {item.imagem ? <img src={item.imagem} alt="" draggable={false} /> : <span>{item.nome.slice(0, 1).toUpperCase()}</span>}
      </div>
      <div className={`no-nome${acima ? ' acima' : ''}`}>
        {item.nome}
        {sub && <small>{sub}</small>}
      </div>
    </motion.div>
  );
}
