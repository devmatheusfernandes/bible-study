import { useCallback, useEffect, useState } from 'react';
import mock from '../data/mock.json';
import type { Dados, Item } from './tipos';
import { resolverAncoras } from './util';

const CHAVE = 'bible-study:cronologia:v2';

const exemplo = (): Dados => ({
  colunas: mock.colunas,
  itens: mock.itens as Item[],
  proximoId: Math.max(...mock.itens.map(i => i.id)) + 1,
});

function carregar(): Dados {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) return JSON.parse(bruto) as Dados;
  } catch { /* usa o exemplo */ }
  return exemplo();
}

export type NovoItem = Omit<Item, 'id'>;

export function useCronologia() {
  const [dados, setDados] = useState<Dados>(carregar);

  useEffect(() => {
    try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch { /* cota cheia */ }
  }, [dados]);

  /** Mantém as ligações simétricas: se A liga B, B liga A. */
  const salvarItem = useCallback((novo: NovoItem, id?: number) => {
    setDados(d => {
      const meuId = id ?? d.proximoId;
      const links = [...new Set(novo.links)].filter(l => l !== meuId && d.itens.some(i => i.id === l));
      const eu: Item = { ...novo, id: meuId, links };
      const outros = d.itens.filter(i => i.id !== meuId).map(i => {
        const tem = i.links.includes(meuId), deve = links.includes(i.id);
        if (tem === deve) return i;
        return { ...i, links: deve ? [...i.links, meuId] : i.links.filter(l => l !== meuId) };
      });
      return { ...d, itens: resolverAncoras([...outros, eu].sort((a, b) => a.id - b.id)), proximoId: id ? d.proximoId : d.proximoId + 1 };
    });
  }, []);

  const excluirItem = useCallback((id: number) => {
    setDados(d => ({ ...d, itens: resolverAncoras(d.itens.filter(i => i.id !== id).map(i => ({ ...i, links: i.links.filter(l => l !== id) }))) }));
  }, []);

  const adicionarRepeticao = useCallback((id: number, coluna: number, inicio: number) => {
    setDados(d => ({ ...d, itens: d.itens.map(i => i.id === id ? { ...i, repeticoes: [...(i.repeticoes ?? []), { coluna, inicio }] } : i) }));
  }, []);

  const adicionarColuna = useCallback(() => setDados(d => ({ ...d, colunas: d.colunas + 1 })), []);

  const restaurarExemplo = useCallback(() => setDados(exemplo()), []);

  return { dados, salvarItem, excluirItem, adicionarRepeticao, adicionarColuna, restaurarExemplo };
}
