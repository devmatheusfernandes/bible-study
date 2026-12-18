import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import '../styles/app.css';
import { useCronologia } from '../lib/store';
import type { Item } from '../lib/tipos';
import { coresPorGrupo, fmtAno, fmtPeriodo } from '../lib/util';
import { FormItem, type Preset } from './FormItem';

const CELL = 128; // todas as células são quadradas
const AXIS = 96;
const NO = 56; // diâmetro do item
const SALTO = 112; // distância dos itens trazidos para perto no hover

type Pos = { cx: number; cy: number };
type Sel = { col: number; r0: number; r1: number };
type Editor = { item?: Item; preset?: Preset } | null;

export default function Cronologia() {
  const { dados, salvarItem, excluirItem, adicionarColuna, restaurarExemplo } = useCronologia();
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
    itens.forEach(i => { s.add(i.inicio); if (i.mostrarDuracao && i.fim != null) s.add(i.fim); });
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
    itens.forEach(i => m.set(`${i.coluna}:${linhaDe.get(i.inicio)}`, i));
    return m;
  }, [itens, linhaDe]);

  const pos = useMemo(() => {
    const m = new Map<number, Pos>();
    itens.forEach(i => m.set(i.id, { cx: i.coluna * CELL + CELL / 2, cy: (linhaDe.get(i.inicio) ?? 0) * CELL + CELL * 0.42 }));
    return m;
  }, [itens, linhaDe]);

  const barras = useMemo(() => itens
    .filter(i => i.mostrarDuracao && i.fim != null && (linhaDe.get(i.fim) ?? 0) > (linhaDe.get(i.inicio) ?? 0))
    .map(i => ({ item: i, y1: linhaDe.get(i.fim!)! * CELL + CELL * 0.42 })), [itens, linhaDe]);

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
    setFantasmas([
      ...acima.map((o, k) => ({ id: o.id, x: px.cx, y: px.cy - (k + 1) * SALTO })),
      ...abaixo.map((o, k) => ({ id: o.id, x: px.cx, y: px.cy + (k + 1) * SALTO })),
    ]);
  }, [pos, porId]);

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
      let k = Math.max(0, Math.min(anos.length - 1, Math.floor((y - r.top) / CELL)));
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
    itens.some(i => i.coluna === coluna && i.inicio === ano && i.id !== ignorar), [itens]);

  /* ---------- medidas ---------- */
  const largura = colunas * CELL;
  const altura = linhas * CELL;
  const faixa = sel ? { a: Math.min(sel.r0, sel.r1), b: Math.max(sel.r0, sel.r1) } : null;

  return (
    <div className="app">
      <div className="rolagem" ref={scroller}>
        <div className="corpo" style={{ height: altura }}>
          {/* eixo dos anos */}
          <div className="eixo" style={{ width: AXIS, height: altura }}>
            {anos.map((a, k) => (
              <div key={a} className="ano" style={{ top: k * CELL, height: CELL }}>
                <strong>{Math.abs(a)}</strong><span>{a < 0 ? 'AEC' : 'EC'}</span>
              </div>
            ))}
            <div className="ano novo" style={{ top: anos.length * CELL, height: CELL }}><span>novo ano</span></div>
          </div>

          <div className="grade" ref={area} style={{ width: largura, height: altura }}>
            {/* células */}
            {Array.from({ length: linhas }, (_, r) => Array.from({ length: colunas }, (_, c) => {
              const ocupado = celulas.has(`${c}:${r}`);
              const dentro = faixa && sel!.col === c && r >= faixa.a && r <= faixa.b;
              return (
                <div key={`${r}-${c}`} className={`celula${dentro ? ' sel' : ''}${r === anos.length ? ' nova' : ''}`}
                  style={{ left: c * CELL, top: r * CELL, width: CELL, height: CELL }}
                  onPointerDown={ocupado ? undefined : e => aoPressionar(e, c, r)}>
                  {!ocupado && <button data-add className="mais" tabIndex={-1} aria-label="Adicionar item">+</button>}
                </div>
              );
            }))}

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
                if (!pa || !pb) return null;
                const ativa = hover === a || hover === b;
                const dy = pb.cy - pa.cy;
                const d = Math.abs(dy) < 2
                  ? `M ${pa.cx} ${pa.cy} Q ${(pa.cx + pb.cx) / 2} ${pa.cy - 40} ${pb.cx} ${pb.cy}`
                  : `M ${pa.cx} ${pa.cy} C ${pa.cx} ${pa.cy + dy / 2}, ${pb.cx} ${pb.cy - dy / 2}, ${pb.cx} ${pb.cy}`;
                return (
                  <motion.path key={`${a}-${b}-${ativa}`} d={d} fill="none" stroke={cor(a)} strokeLinecap="round"
                    strokeWidth={ativa ? 3 : 1.25}
                    initial={ativa ? { pathLength: 0, opacity: 0 } : false}
                    animate={{ pathLength: 1, opacity: hover == null ? 0.55 : ativa ? 1 : 0.07 }}
                    transition={{ duration: ativa ? 0.5 : 0.25, ease: 'easeOut' }} />
                );
              })}

              {fantasmas.map(f => {
                const px = hover != null ? pos.get(hover) : null;
                if (!px) return null;
                return (
                  <motion.line key={`fl${f.id}`} x1={px.cx} y1={px.cy} x2={f.x} y2={f.y} stroke={cor(f.id)} strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 6"
                    initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.4 }} />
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
                    <No item={it} x={0} y={0} cor={cor(f.id)} fantasma sub={`${antes ? '↑' : '↓'} ${fmtAno(it.inicio)}`}
                      onEnter={() => window.clearTimeout(saida.current)} onLeave={sair} onClick={() => irPara(f.id)} />
                  </motion.div>
                );
              })}
            </AnimatePresence>

            <AnimatePresence>
              {hover != null && porId.get(hover) && pos.get(hover) && (() => {
                const it = porId.get(hover)!, p = pos.get(hover)!;
                const esquerda = p.cx > largura - 220;
                return (
                  <motion.div key="cartao" className="cartao"
                    style={{ left: p.cx + (esquerda ? -NO / 2 - 10 : NO / 2 + 10), top: p.cy - 20, translateX: esquerda ? '-100%' : 0 }}
                    initial={{ opacity: 0, x: esquerda ? 6 : -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                    <b>{it.nome}</b>
                    <span>{fmtPeriodo(it)}</span>
                    {it.ref && <i>{it.ref}</i>}
                  </motion.div>
                );
              })()}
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
            onExcluir={id => { excluirItem(id); setEditor(null); }}
            onFechar={() => setEditor(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- item: círculo flat com a cor do grupo ---------- */
function No({ item, x, y, cor, apagado, destaque, fantasma, sub, onEnter, onLeave, onClick }: {
  item: Item; x: number; y: number; cor: string; apagado?: boolean; destaque?: boolean; fantasma?: boolean; sub?: string;
  onEnter: () => void; onLeave: () => void; onClick: () => void;
}) {
  const style = { left: x, top: y, width: NO, height: NO, marginLeft: -NO / 2, marginTop: -NO / 2 };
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
      <div className="no-nome">
        {item.nome}
        {sub && <small>{sub}</small>}
      </div>
    </motion.div>
  );
}
