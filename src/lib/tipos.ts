export type Item = {
  id: number;
  nome: string; // obrigatório, até 3 palavras e 14 letras
  ref?: string; // referência bíblica
  inicio: number; // ano: negativo = AEC, positivo = EC
  fim?: number;
  ancora?: { ref: number; lado: 'antes' | 'depois' }; // sem data: fica numa linha própria logo antes/depois deste item (inicio é calculado)
  mostrarDuracao?: boolean; // desenha a barra de duração na tabela
  links: number[]; // ids de itens ligados (sempre simétrico)
  imagem?: string; // data URL (ícone enviado pelo usuário)
  coluna: number; // índice da coluna (0 = primeira)
  repeticoes?: { coluna: number; inicio: number }[]; // o item aparece de novo (anel tracejado) nestas células
};

export type Dados = { colunas: number; itens: Item[]; proximoId: number };
