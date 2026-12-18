import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import '../styles/app.css';
import { useCronologia } from '../lib/store';
import type { Item } from '../lib/tipos';
import { coresPorGrupo, escurecer, fmtAno, fmtPeriodo, resolverImagem } from '../lib/util';
import { FormItem, type Preset } from './FormItem';

const CELL = 132;
const AXIS = 108;
const HEADER = 68;
const ZIGZAG = [0, 16, 24, 16, 0, -16, -24, -16]; // trilha sinuosa, como no Duolingo

type Pos = { cx: number; cy: number; size: number; label: boolean };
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
  const [novaColuna, setNovaColuna] = useState<string | null>(null);
  const saida = useRef<number>(0);

  /* ---------- linhas (anos) e cores ---------- */
  const anos = useMemo(() => {
    const s = new Set<number>();
    itens.forEach(i => { s.add(i.inicio); if (i.mostrarDuracao && i.fim != null) s.add(i.fim); });
    return [...s].sort((a, b) => a - b);
  }, [itens]);
  const linhaDe = useMemo(() => new Map(anos.map((a, k) => [a, k])), [anos]);
  const colDe = useMemo(() => new Map(colunas.map((c, k) => [c.id, k])), [colunas]);
  const cores = useMemo(() => coresPorGrupo(itens), [itens]);
  const porId = useMemo(() => new Map(itens.map(i => [i.id, i])), [itens]);

  /* ---------- posição de cada item (várias no mesmo quadrado se dividem) ---------- */
  const pos = useMemo(() => {
    const m = new Map<number, Pos>();
    const celulas = new Map<string, Item[]>();
    itens.forEach(i => {
      const k = `${colDe.get(i.coluna) ?? 0}:${linhaDe.get(i.inicio) ?? 0}`;
      celulas.set(k, [...(celulas.get(k) || []), i]);
    });
    celulas.forEach((lista, k) => {
      const [c, r] = k.split(':').map(Number);
      const n = lista.length;
      const g = Math.ceil(Math.sqrt(n));
      const size = n === 1 ? 70 : n === 2 ? 56 : g === 2 ? 46 : g === 3 ? 34 : 26;
      lista.forEach((it, s) => {
        let cx: number, cy: number;
        if (n === 1) { cx = c * CELL + CELL / 2 + ZIGZAG[r % ZIGZAG.length]; cy = r * CELL + CELL * 0.4; }
        else if (n === 2) { cx = c * CELL + CELL * (s ? 0.73 : 0.27); cy = r * CELL + CELL * 0.42; }
        else { cx = c * CELL + CELL * (((s % g) + 0.5) / g); cy = r * CELL + CELL * (((Math.floor(s / g)) + 0.5) / g); }
        m.set(it.id, { cx, cy, size, label: n <= 2 });
      });
    });
    return m;
  }, [itens, colDe, linhaDe]);

  /* ---------- barras de duração (com faixas quando se sobrepõem) ---------- */
  const barras = useMemo(() => {
    const out: { item: Item; col: number; r0: number; r1: number; lane: number; lanes: number }[] = [];
    colunas.forEach((c, col) => {
      const lista = itens
        .filter(i => i.coluna === c.id && i.mostrarDuracao && i.fim != null && (linhaDe.get(i.fim!) ?? 0) > (linhaDe.get(i.inicio) ?? 0))
        .map(i => ({ item: i, col, r0: linhaDe.get(i.inicio)!, r1: linhaDe.get(i.fim!)!, lane: 0, lanes: 1 }))
        .sort((a, b) => a.r0 - b.r0);
      const fim: number[] = [];
      lista.forEach(b => {
        let l = fim.findIndex(f => f < b.r0);
        if (l < 0) { l = fim.length; fim.push(0); }
        fim[l] = b.r1; b.lane = l;
      });
      lista.forEach(b => { b.lanes = Math.max(1, fim.length); });
      out.push(...lista);
    });
    return out;
  }, [itens, colunas, linhaDe]);

  /* ---------- pares ligados ---------- */
  const pares = useMemo(() => {
    const out: [number, number][] = [];
    itens.forEach(i => i.links.forEach(l => { if (i.id < l && porId.has(l)) out.push([i.id, l]); }));
    return out;
  }, [itens, porId]);

  /* ---------- trilha pontilhada de cada coluna ---------- */
  const trilhas = useMemo(() => colunas.map((c, col) => {
    const ps = itens.filter(i => i.coluna === c.id)
      .sort((a, b) => a.inicio - b.inicio || a.id - b.id)
      .map(i => pos.get(i.id)!).filter(Boolean);
    const unicos = ps.filter((p, k) => k === 0 || p.cy !== ps[k - 1].cy);
    let d = '';
    unicos.forEach((p, k) => {
      if (k === 0) { d = `M ${p.cx} ${p.cy}`; return; }
      const a = unicos[k - 1], my = (a.cy + p.cy) / 2;
      d += ` C ${a.cx} ${my}, ${p.cx} ${my}, ${p.cx} ${p.cy}`;
    });
    return { col, d };
  }), [colunas, itens, pos]);

  /* ---------- hover: realça ligações e traz para perto o que está fora da tela ---------- */
  const relacionados = useMemo(() => new Set(hover != null ? porId.get(hover)?.links ?? [] : []), [hover, porId]);

  const entrar = useCallback((id: number) => {
    window.clearTimeout(saida.current);
    setHover(id);
    const sc = scroller.current, x = porId.get(id), px = pos.get(id);
    if (!sc || !x || !px) return;
    const vis = {
      t: sc.scrollTop, b: sc.scrollTop + sc.clientHeight - HEADER,
      l: sc.scrollLeft, r: sc.scrollLeft + sc.clientWidth - AXIS,
    };
    const fora = x.links.map(l => porId.get(l)).filter((o): o is Item => !!o && !!pos.get(o.id)).filter(o => {
      const p = pos.get(o.id)!;
      return p.cy < vis.t + 24 || p.cy > vis.b - 24 || p.cx < vis.l + 24 || p.cx > vis.r - 24;
    });
    const acima = fora.filter(o => o.inicio < x.inicio).sort((a, b) => b.inicio - a.inicio);
    const abaixo = fora.filter(o => o.inicio >= x.inicio).sort((a, b) => a.inicio - b.inicio);
    const lado = (k: number, n: number) => (k - (n - 1) / 2) * 0; // empilhados na mesma vertical
    setFantasmas([
      ...acima.map((o, k) => ({ id: o.id, x: px.cx + lado(k, acima.length), y: px.cy - (k + 1) * 118 })),
      ...abaixo.map((o, k) => ({ id: o.id, x: px.cx + lado(k, abaixo.length), y: px.cy + (k + 1) * 118 })),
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
    sc.scrollTo({ top: p.cy - (sc.clientHeight - HEADER) / 2, left: p.cx - (sc.clientWidth - AXIS) / 2, behavior: 'smooth' });
  }, [pos]);

  /* ---------- clicar e segurar para selecionar várias linhas ---------- */
  const arrasto = useRef<{ col: number; r0: number; r1: number; ativo: boolean; timer: number; x: number; y: number; toque: boolean } | null>(null);

  const abrirSelecao = useCallback((col: number, r0: number, r1: number) => {
    const a = Math.min(r0, r1), b = Math.max(r0, r1);
    setEditor({ preset: { coluna: colunas[col].id, inicio: anos[a], ...(b > a ? { fim: anos[b], mostrarDuracao: true } : {}) } });
  }, [anos, colunas]);

  const linhaNoPonto = (clientY: number) => {
    const r = area.current!.getBoundingClientRect();
    return Math.max(0, Math.min(anos.length - 1, Math.floor((clientY - r.top) / CELL)));
  };

  const aoPressionar = (e: React.PointerEvent, col: number, row: number) => {
    if (e.button !== 0 || editor) return;
    const a = { col, r0: row, r1: row, ativo: false, timer: 0, x: e.clientX, y: e.clientY, toque: e.pointerType === 'touch' };
    arrasto.current = a;
    const ativar = () => { if (arrasto.current === a) { a.ativo = true; setSel({ col, r0: row, r1: row }); } };
    a.timer = window.setTimeout(ativar, 220);
    const mover = (ev: PointerEvent) => {
      if (!a.ativo) {
        const dist = Math.hypot(ev.clientX - a.x, ev.clientY - a.y);
        if (a.toque && dist > 10) fim(true);
        else if (!a.toque && dist > 6) { window.clearTimeout(a.timer); ativar(); }
        if (!a.ativo) return;
      }
      a.r1 = linhaNoPonto(ev.clientY);
      setSel({ col, r0: a.r0, r1: a.r1 });
      const sc = scroller.current!, r = sc.getBoundingClientRect();
      if (ev.clientY > r.bottom - 48) sc.scrollTop += 18;
      else if (ev.clientY < r.top + HEADER + 36) sc.scrollTop -= 18;
    };
    const soltar = (ev: PointerEvent) => {
      const ehMais = (ev.target as HTMLElement | null)?.closest?.('[data-add]');
      const ativo = a.ativo;
      fim(false);
      if (ativo) abrirSelecao(col, a.r0, a.r1);
      else if (ehMais) abrirSelecao(col, row, row);
    };
    const fim = (cancelar: boolean) => {
      window.clearTimeout(a.timer);
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelarTudo);
      arrasto.current = null;
      setSel(null);
      void cancelar;
    };
    const cancelarTudo = () => fim(true);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelarTudo);
  };

  useEffect(() => {
    const bloquear = (e: TouchEvent) => { if (arrasto.current?.ativo) e.preventDefault(); };
    window.addEventListener('touchmove', bloquear, { passive: false });
    return () => window.removeEventListener('touchmove', bloquear);
  }, []);

  /* ---------- tamanhos ---------- */
  const largura = colunas.length * CELL;
  const altura = Math.max(anos.length, 1) * CELL;
  const ativoCor = (id: number) => cores.get(id) ?? '#b4bccd';
  const vazio = itens.length === 0;

  const faixaSel = sel ? { a: Math.min(sel.r0, sel.r1), b: Math.max(sel.r0, sel.r1) } : null;

  return (
    <div className="app">
      <header className="barra">
        <div className="marca"><span className="marca-ponto" />Bible Study <small>cronologia</small></div>
        <div className="barra-acoes">
          <button className="btn ghost" onClick={() => { if (confirm('Voltar aos dados de exemplo? Suas alterações serão perdidas.')) restaurarExemplo(); }}>Restaurar exemplo</button>
          <motion.button className="btn" whileTap={{ scale: 0.96 }} onClick={() => setEditor({ preset: { coluna: colunas[0]?.id } })}>+ Novo item</motion.button>
        </div>
      </header>

      <div className="rolagem" ref={scroller}>
        {/* cabeçalho fixo */}
        <div className="cabecalho" style={{ height: HEADER }}>
          <div className="canto" style={{ width: AXIS }}>Ano</div>
          {colunas.map(c => (
            <motion.div key={c.id} className="col-titulo" style={{ width: CELL }} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
              <span>{c.nome}</span>
            </motion.div>
          ))}
          <div className="col-nova" style={{ width: 188 }}>
            <AnimatePresence mode="wait" initial={false}>
              {novaColuna === null ? (
                <motion.button key="b" className="btn-coluna" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setNovaColuna('')}>+ coluna</motion.button>
              ) : (
                <motion.form key="f" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                  onSubmit={e => { e.preventDefault(); if (novaColuna.trim()) adicionarColuna(novaColuna); setNovaColuna(null); }}>
                  <input autoFocus value={novaColuna} maxLength={24} placeholder="Nome da coluna" onChange={e => setNovaColuna(e.target.value)} onBlur={() => { if (!novaColuna.trim()) setNovaColuna(null); }} />
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="corpo" style={{ height: altura }}>
          {/* eixo dos anos */}
          <div className="eixo" style={{ width: AXIS, height: altura }}>
            {anos.map((a, k) => (
              <div key={a} className="ano" style={{ top: k * CELL, height: CELL }}>
                <strong>{a < 0 ? -a : a}</strong><span>{a < 0 ? 'AEC' : 'EC'}</span>
                {k > 0 && <em>+{a - anos[k - 1]} anos</em>}
              </div>
            ))}
          </div>

          <div className="grade" ref={area} style={{ width: largura, height: altura }} onPointerLeave={() => undefined}>
            {/* quadrados */}
            {anos.map((a, r) => colunas.map((c, col) => {
              const dentro = faixaSel && sel!.col === col && r >= faixaSel.a && r <= faixaSel.b;
              const ocupado = itens.some(i => i.coluna === c.id && i.inicio === a);
              return (
                <div key={`${a}-${c.id}`} className={`celula${dentro ? ' sel' : ''}`} style={{ left: col * CELL, top: r * CELL, width: CELL, height: CELL }}
                  onPointerDown={e => aoPressionar(e, col, r)}>
                  <button data-add className={`mais${ocupado ? ' canto-mais' : ''}`} tabIndex={-1} aria-label={`Adicionar item em ${fmtAno(a)}`}>+</button>
                </div>
              );
            }))}

            {/* camada de desenho */}
            <svg className="desenho" width={largura} height={altura}>
              {trilhas.map(t => t.d && <path key={t.col} d={t.d} className="trilha" />)}
              {/* barras de duração */}
              {barras.map(b => {
                const w = b.lanes === 1 ? 26 : Math.max(10, Math.min(18, (CELL - 40) / b.lanes));
                const cx = b.lanes === 1 ? (pos.get(b.item.id)?.cx ?? b.col * CELL + CELL / 2) : b.col * CELL + CELL / 2 + (b.lane - (b.lanes - 1) / 2) * (w + 4);
                const y0 = (pos.get(b.item.id)?.cy ?? b.r0 * CELL), y1 = b.r1 * CELL + CELL * 0.4;
                const cor = ativoCor(b.item.id);
                const apagado = hover != null && hover !== b.item.id && !relacionados.has(b.item.id);
                return (
                  <motion.g key={`b${b.item.id}`} initial={{ opacity: 0 }} animate={{ opacity: apagado ? 0.18 : 1 }}
                    onPointerEnter={() => entrar(b.item.id)} onPointerLeave={sair} onClick={() => setEditor({ item: b.item })} style={{ cursor: 'pointer' }}>
                    <motion.rect x={cx - w / 2} width={w} rx={w / 2} fill={cor} fillOpacity={0.22} stroke={cor} strokeOpacity={0.55} strokeWidth={1.5}
                      initial={{ y: y0, height: 0 }} animate={{ y: y0, height: y1 - y0 }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
                    <circle cx={cx} cy={y1} r={5} fill="#fff" stroke={cor} strokeWidth={3} />
                  </motion.g>
                );
              })}
              {/* ligações */}
              {pares.map(([a, b]) => {
                const pa = pos.get(a), pb = pos.get(b);
                if (!pa || !pb) return null;
                const ativa = hover === a || hover === b;
                const dy = pb.cy - pa.cy;
                const d = Math.abs(dy) < 2
                  ? `M ${pa.cx} ${pa.cy} Q ${(pa.cx + pb.cx) / 2} ${pa.cy - 46} ${pb.cx} ${pb.cy}`
                  : `M ${pa.cx} ${pa.cy} C ${pa.cx} ${pa.cy + dy / 2}, ${pb.cx} ${pb.cy - dy / 2}, ${pb.cx} ${pb.cy}`;
                return (
                  <motion.path key={`${a}-${b}-${ativa}`} d={d} fill="none" stroke={ativoCor(a)} strokeLinecap="round"
                    strokeWidth={ativa ? 3.5 : 1.4}
                    initial={ativa ? { pathLength: 0, opacity: 0 } : false}
                    animate={{ pathLength: 1, opacity: hover == null ? 0.5 : ativa ? 1 : 0.06 }}
                    transition={{ duration: ativa ? 0.55 : 0.25, ease: 'easeOut' }}
                    style={ativa ? { filter: `drop-shadow(0 0 4px ${ativoCor(a)}88)` } : undefined} />
                );
              })}
              {/* ligações até os itens trazidos para perto */}
              {fantasmas.map(f => {
                const px = hover != null ? pos.get(hover) : null;
                if (!px) return null;
                return (
                  <motion.line key={`fl${f.id}`} x1={px.cx} y1={px.cy} x2={f.x} y2={f.y} stroke={ativoCor(f.id)} strokeWidth={3} strokeLinecap="round" strokeDasharray="1 7"
                    initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} />
                );
              })}
            </svg>

            {/* itens */}
            {itens.map(it => {
              const p = pos.get(it.id);
              if (!p) return null;
              const apagado = hover != null && hover !== it.id && !relacionados.has(it.id);
              return (
                <No key={it.id} item={it} p={p} cor={ativoCor(it.id)} apagado={apagado} destaque={hover === it.id}
                  onEnter={() => entrar(it.id)} onLeave={sair} onClick={() => setEditor({ item: it })} />
              );
            })}

            {/* itens trazidos para perto */}
            <AnimatePresence>
              {fantasmas.map(f => {
                const it = porId.get(f.id), px = hover != null ? pos.get(hover) : null;
                if (!it || !px) return null;
                return (
                  <motion.div key={`f${f.id}`} className="fantasma" style={{ left: 0, top: 0 }}
                    initial={{ x: px.cx, y: px.cy, scale: 0.2, opacity: 0 }}
                    animate={{ x: f.x, y: f.y, scale: 1, opacity: 1 }}
                    exit={{ x: px.cx, y: px.cy, scale: 0.2, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                    onPointerEnter={() => { window.clearTimeout(saida.current); }} onPointerLeave={sair}>
                    <No item={it} p={{ cx: 0, cy: 0, size: 62, label: true }} cor={ativoCor(f.id)} fantasma
                      onEnter={() => window.clearTimeout(saida.current)} onLeave={sair} onClick={() => irPara(f.id)}
                      sub={`${it.inicio < (porId.get(hover!)?.inicio ?? 0) ? '↑' : '↓'} ${fmtAno(it.inicio)}`} />
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* cartão de informações do item sob o mouse */}
            <AnimatePresence>
              {hover != null && porId.get(hover) && pos.get(hover) && (() => {
                const it = porId.get(hover)!, p = pos.get(hover)!;
                const esquerda = p.cx > largura - 240;
                return (
                  <motion.div key="cartao" className="cartao" style={{ left: p.cx + (esquerda ? -p.size / 2 - 12 : p.size / 2 + 12), top: p.cy - 18, translateX: esquerda ? '-100%' : 0 }}
                    initial={{ opacity: 0, x: esquerda ? 8 : -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                    <b>{it.nome}</b>
                    <span>{fmtPeriodo(it)}</span>
                    {it.ref && <i>{it.ref}</i>}
                  </motion.div>
                );
              })()}
            </AnimatePresence>
          </div>
        </div>

        {vazio && (
          <div className="vazio">
            <p>Nenhum item ainda.</p>
            <button className="btn" onClick={() => setEditor({ preset: { coluna: colunas[0]?.id } })}>+ Adicionar o primeiro</button>
          </div>
        )}
      </div>

      <AnimatePresence>
        {editor && (
          <FormItem key={editor.item?.id ?? 'novo'} item={editor.item} preset={editor.preset} colunas={colunas} itens={itens}
            onSalvar={(v, id) => { salvarItem(v, id); setEditor(null); }}
            onExcluir={id => { excluirItem(id); setEditor(null); }}
            onFechar={() => setEditor(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- item no formato de "nó" do caminho ---------- */
function No({ item, p, cor, apagado, destaque, fantasma, sub, onEnter, onLeave, onClick }: {
  item: Item; p: Pos; cor: string; apagado?: boolean; destaque?: boolean; fantasma?: boolean; sub?: string;
  onEnter: () => void; onLeave: () => void; onClick: () => void;
}) {
  const img = resolverImagem(item.imagem);
  const style = fantasma
    ? { width: p.size, height: p.size, marginLeft: -p.size / 2, marginTop: -p.size / 2 }
    : { left: p.cx, top: p.cy, width: p.size, height: p.size, marginLeft: -p.size / 2, marginTop: -p.size / 2 };
  return (
    <motion.div className={`no${fantasma ? ' no-fantasma' : ''}`} style={style}
      initial={fantasma ? false : { scale: 0, opacity: 0 }}
      animate={{ scale: destaque ? 1.12 : 1, opacity: apagado ? 0.2 : 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
      whileTap={{ scale: 0.94 }}
      onPointerDown={e => e.stopPropagation()}
      onPointerEnter={onEnter} onPointerLeave={onLeave} onClick={onClick}>
      <div className="no-disco" style={{ borderColor: cor, boxShadow: `0 ${Math.max(3, p.size / 14)}px 0 ${escurecer(cor)}, 0 8px 18px ${cor}33`, background: img ? '#fff' : cor }}>
        {img ? <img src={img} alt="" draggable={false} /> : <span>{item.nome.slice(0, 1).toUpperCase()}</span>}
      </div>
      {p.label && (
        <div className="no-nome">
          {item.nome}
          {sub && <small>{sub}</small>}
        </div>
      )}
    </motion.div>
  );
}
