import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { Item } from '../lib/tipos';
import type { NovoItem } from '../lib/store';
import { fmtAno, imagemParaIcone, validarNome } from '../lib/util';

export type Preset = { coluna?: number; inicio?: number; fim?: number; mostrarDuracao?: boolean; ancora?: { ref: number; lado: 'antes' | 'depois' } };

type Era = 'AEC' | 'EC';
const paraCampos = (y?: number): { n: string; era: Era } =>
  y == null ? { n: '', era: 'AEC' } : { n: String(Math.abs(y)), era: y < 0 ? 'AEC' : 'EC' };
const paraAno = (n: string, era: Era): number | null => {
  const v = parseInt(n, 10);
  if (!Number.isFinite(v) || v < 1) return null;
  return era === 'AEC' ? -v : v;
};

export function FormItem({ item, preset, itens, ocupada, onSalvar, onRepetir, onExcluir, onFechar }: {
  item?: Item; preset?: Preset; itens: Item[]; ocupada: (coluna: number, ano: number, ignorar?: number) => boolean;
  onSalvar: (v: NovoItem, id?: number) => void; onRepetir: (id: number, coluna: number, inicio: number) => void;
  onExcluir: (id: number) => void; onFechar: () => void;
}) {
  const [modo, setModo] = useState<'novo' | 'repetir'>('novo');
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const [reps, setReps] = useState(item?.repeticoes ?? []);
  const base = item ?? { ...preset };
  const [nome, setNome] = useState(item?.nome ?? '');
  const [ref, setRef] = useState(item?.ref ?? '');
  const ini = paraCampos(base.inicio);
  const fi = paraCampos(base.fim);
  const [iniN, setIniN] = useState(ini.n);
  const [iniEra, setIniEra] = useState<Era>(ini.era);
  const [fimN, setFimN] = useState(fi.n);
  const [fimEra, setFimEra] = useState<Era>(fi.n ? fi.era : ini.era);
  const [semData, setSemData] = useState(!!(item?.ancora ?? preset?.ancora));
  const [lado, setLado] = useState<'antes' | 'depois'>((item?.ancora ?? preset?.ancora)?.lado ?? 'depois');
  const [refId, setRefId] = useState<number | null>((item?.ancora ?? preset?.ancora)?.ref ?? null);
  const [buscaRef, setBuscaRef] = useState('');
  const [duracao, setDuracao] = useState(!!base.mostrarDuracao);
  const coluna = item?.coluna ?? preset?.coluna ?? 0;
  const [links, setLinks] = useState<number[]>(item?.links ?? []);
  const [imagem, setImagem] = useState<string | undefined>(item?.imagem);
  const [busca, setBusca] = useState('');
  const [tentou, setTentou] = useState(false);
  const [foco, setFoco] = useState(false);
  const arq = useRef<HTMLInputElement>(null);

  const inicio = paraAno(iniN, iniEra);
  const fim = fimN.trim() ? paraAno(fimN, fimEra) : null;
  const erros = {
    nome: validarNome(nome),
    inicio: semData ? null : inicio == null ? 'Informe o ano de início.' : ocupada(coluna, inicio, item?.id) ? 'Já existe um item nesse ano, nesta coluna.' : null,
    ancora: semData && refId == null ? 'Escolha o item de referência.' : null,
    fim: semData ? null : fimN.trim() && fim == null ? 'Ano inválido.' : fim != null && inicio != null && fim < inicio ? 'O fim não pode ser antes do início.' : null,
  };
  const ok = !erros.nome && !erros.inicio && !erros.fim && !erros.ancora;
  const refItem = refId != null ? itens.find(i => i.id === refId) : undefined;
  const sugestoesRef = useMemo(() => {
    const q = buscaRef.trim().toLowerCase();
    return itens.filter(i => i.id !== item?.id && !i.ancora?.ref).filter(i => !q || i.nome.toLowerCase().includes(q)).slice(0, 6);
  }, [buscaRef, itens, item]);

  const sugestoes = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return itens
      .filter(i => i.id !== item?.id && !links.includes(i.id))
      .filter(i => !q || i.nome.toLowerCase().includes(q) || fmtAno(i.inicio).toLowerCase().includes(q))
      .slice(0, 6);
  }, [busca, itens, links, item]);

  const porId = useMemo(() => new Map(itens.map(i => [i.id, i])), [itens]);

  const repetir = modo === 'repetir' && !item;
  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    setTentou(true);
    if (repetir) {
      if (escolhido != null && inicio != null && !ocupada(coluna, inicio)) onRepetir(escolhido, coluna, inicio);
      return;
    }
    if (!ok || (!semData && inicio == null)) return;
    onSalvar({
      nome: nome.trim().replace(/\s+/g, ' '),
      ref: ref.trim() || undefined,
      inicio: semData ? refItem!.inicio : inicio!, fim: semData ? undefined : fim ?? undefined,
      ancora: semData ? { ref: refId!, lado } : undefined,
      mostrarDuracao: !semData && fim != null && duracao ? true : undefined,
      links, imagem, coluna, repeticoes: reps.length ? reps : undefined,
    }, item?.id);
  };

  const palavras = nome.trim() ? nome.trim().split(/\s+/).length : 0;

  return (
    <motion.div className="fundo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={e => { if (e.target === e.currentTarget) onFechar(); }}>
      <motion.form className="modal" onSubmit={salvar}
        initial={{ opacity: 0, y: 28, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
        <div className="modal-topo">
          <h2>{item ? 'Editar item' : 'Novo item'}{item && <small>#{item.id}</small>}</h2>
          <button type="button" className="fechar" onClick={onFechar} aria-label="Fechar">×</button>
        </div>

        {!item && itens.length > 0 && (
          <div className="abas">
            <button type="button" className={modo === 'novo' ? 'on' : ''} onClick={() => setModo('novo')}>Novo item</button>
            <button type="button" className={modo === 'repetir' ? 'on' : ''} onClick={() => setModo('repetir')}>Repetir existente</button>
          </div>
        )}

        {repetir ? (
          <div className="modal-corpo" key="repetir">
            <div className="campo">
              <span>Qual item repetir aqui? <b>*</b></span>
              <input autoFocus value={busca} onChange={e => { setBusca(e.target.value); setEscolhido(null); }} placeholder="Buscar item…" />
              <ul className="sugestoes">
                {itens.filter(i => !busca.trim() || i.nome.toLowerCase().includes(busca.trim().toLowerCase())).slice(0, 8).map(s => (
                  <li key={s.id}><button type="button" className={escolhido === s.id ? 'marcado' : ''} onClick={() => setEscolhido(s.id)}>
                    <span>{s.nome}</span><small>{fmtAno(s.inicio)}</small>
                  </button></li>
                ))}
              </ul>
              {tentou && escolhido == null && <p className="erro">Escolha um item.</p>}
            </div>
            <div className="campo">
              <span>Ano desta linha <b>*</b></span>
              <div className="ano-campo">
                <input inputMode="numeric" value={iniN} onChange={e => setIniN(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Ano" />
                <Era valor={iniEra} onChange={setIniEra} />
              </div>
              {tentou && erros.inicio && <p className="erro">{erros.inicio}</p>}
              <p className="dica">A cópia aparece com anel tracejado e uma curva até o item original.</p>
            </div>
          </div>
        ) : (
        <div className="modal-corpo" key="novo">
          <div className="linha-img">
            <button type="button" className="img-escolher" onClick={() => arq.current?.click()} aria-label="Escolher imagem">
              {imagem ? <img src={imagem} alt="" /> : <span>＋<br />ícone</span>}
            </button>
            <input ref={arq} type="file" accept="image/*" hidden onChange={async e => {
              const f = e.target.files?.[0];
              if (f) try { setImagem(await imagemParaIcone(f)); } catch { /* ignora */ }
              e.target.value = '';
            }} />
            <div className="img-info">
              <label>Imagem <i>(opcional)</i></label>
              <p>Vira o ícone do item na tabela.</p>
              {imagem && <button type="button" className="link" onClick={() => setImagem(undefined)}>remover imagem</button>}
            </div>
          </div>

          <label className="campo">
            <span>Nome <b>*</b><em className={erros.nome && nome ? 'ruim' : ''}>{palavras}/3 palavras · {nome.trim().length}/14 letras</em></span>
            <input autoFocus value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Dilúvio global" />
            {tentou && erros.nome && <p className="erro">{erros.nome}</p>}
            {!tentou && nome && erros.nome && <p className="erro">{erros.nome}</p>}
          </label>

          <label className="campo">
            <span>Referência bíblica <i>(opcional)</i></span>
            <input value={ref} onChange={e => setRef(e.target.value)} placeholder="Ex.: Gênesis 7:11, 12" />
          </label>

          <label className="check">
            <input type="checkbox" checked={semData} onChange={e => setSemData(e.target.checked)} />
            <span>Sem data <i>(fica entre outros itens, numa linha própria)</i></span>
          </label>

          {semData ? (
            <div className="campo">
              <span>Posição <b>*</b></span>
              <div className="era lado">
                <button type="button" className={lado === 'antes' ? 'on' : ''} onClick={() => setLado('antes')}>Antes de</button>
                <button type="button" className={lado === 'depois' ? 'on' : ''} onClick={() => setLado('depois')}>Depois de</button>
              </div>
              {refItem && <div className="chips"><button type="button" className="chip" onClick={() => setRefId(null)}>{refItem.nome} <b>×</b></button></div>}
              {!refItem && (
                <>
                  <input value={buscaRef} onChange={e => setBuscaRef(e.target.value)} placeholder="Buscar item de referência…" />
                  <ul className="sugestoes">
                    {sugestoesRef.map(s => (
                      <li key={s.id}><button type="button" onClick={() => { setRefId(s.id); setBuscaRef(''); }}><span>{s.nome}</span><small>{fmtAno(s.inicio)}</small></button></li>
                    ))}
                  </ul>
                </>
              )}
              {tentou && erros.ancora && <p className="erro">{erros.ancora}</p>}
            </div>
          ) : (<>
          <div className="duas">
            <div className="campo">
              <span>Início <b>*</b></span>
              <div className="ano-campo">
                <input inputMode="numeric" value={iniN} onChange={e => setIniN(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Ano" />
                <Era valor={iniEra} onChange={setIniEra} />
              </div>
              {tentou && erros.inicio && <p className="erro">{erros.inicio}</p>}
            </div>
            <div className="campo">
              <span>Fim <i>(opcional)</i></span>
              <div className="ano-campo">
                <input inputMode="numeric" value={fimN} onChange={e => setFimN(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Ano" />
                <Era valor={fimEra} onChange={setFimEra} />
              </div>
              {erros.fim && <p className="erro">{erros.fim}</p>}
            </div>
          </div>

</>)}

          {!semData && <motion.label className={`check${fim == null ? ' off' : ''}`} animate={{ opacity: fim == null ? 0.45 : 1 }}>
            <input type="checkbox" disabled={fim == null} checked={duracao && fim != null} onChange={e => setDuracao(e.target.checked)} />
            <span>Mostrar a duração na tabela <i>(barra vertical do início ao fim)</i></span>
          </motion.label>}

          <div className="campo">
            <span>Ligações <i>(opcional)</i></span>
            <div className="chips">
              {links.map(id => {
                const o = porId.get(id);
                return o && (
                  <motion.button key={id} type="button" className="chip" layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    onClick={() => setLinks(l => l.filter(x => x !== id))}>{o.nome} <b>×</b></motion.button>
                );
              })}
            </div>
            <input value={busca} onChange={e => setBusca(e.target.value)} onFocus={() => setFoco(true)} onBlur={() => setTimeout(() => setFoco(false), 150)} placeholder="Buscar item para ligar…" />
            {(busca || foco) && (
              <ul className="sugestoes">
                {sugestoes.length === 0 && <li className="nada">Nenhum item encontrado.</li>}
                {sugestoes.map(s => (
                  <li key={s.id}><button type="button" onClick={() => { setLinks(l => [...l, s.id]); setBusca(''); }}>
                    <span>{s.nome}</span><small>{fmtAno(s.inicio)}</small>
                  </button></li>
                ))}
              </ul>
            )}
          </div>

          {item && reps.length > 0 && (
            <div className="campo">
              <span>Repetições <i>(cópias deste item na tabela)</i></span>
              <div className="chips">
                {reps.map((r, k) => (
                  <button key={k} type="button" className="chip" onClick={() => setReps(l => l.filter((_, j) => j !== k))}>
                    {fmtAno(r.inicio)} · coluna {r.coluna + 1} <b>×</b>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        )}

        <div className="modal-pe">
          {item && <button type="button" className="btn perigo" onClick={() => { if (confirm(`Excluir "${item.nome}"?`)) onExcluir(item.id); }}>Excluir</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onFechar}>Cancelar</button>
          <motion.button type="submit" className="btn" whileTap={{ scale: 0.96 }}>{item ? 'Salvar' : repetir ? 'Repetir aqui' : 'Adicionar'}</motion.button>
        </div>
      </motion.form>
    </motion.div>
  );
}

function Era({ valor, onChange }: { valor: Era; onChange: (e: Era) => void }) {
  return (
    <div className="era">
      {(['AEC', 'EC'] as const).map(e => (
        <button key={e} type="button" className={valor === e ? 'on' : ''} onClick={() => onChange(e)}>
          {e}
        </button>
      ))}
    </div>
  );
}
