export type Coluna = { id: string; nome: string };

export type Item = {
  id: number;
  nome: string; // obrigatório, até 3 palavras e 14 letras
  ref?: string; // referência bíblica
  inicio: number; // ano: negativo = AEC, positivo = EC
  fim?: number;
  mostrarDuracao?: boolean; // desenha a barra de duração na tabela
  links: number[]; // ids de itens ligados (sempre simétrico)
  imagem?: string; // 'icons/x.svg' (relativo ao site) ou data URL
  coluna: string;
};

export type Dados = { colunas: Coluna[]; itens: Item[]; proximoId: number };
