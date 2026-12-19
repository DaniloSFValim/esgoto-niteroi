export type Totais = { rede_m: number | null; recalque_m: number | null; ligacoes: number | null; elevatorias: number | null };

export type ItemAno1 = {
  tipo: string; bacia: string | null; bairro_informado: string | null; bairro: string | null; logradouro: string;
  rede_m: number | null; recalque_m: number | null; ligacoes: number | null; elevatorias: number | null;
};

export type Regiao = {
  nome: string; bacia: string; situacao: 'Concluído' | 'Em andamento';
  rede_m: number | null; elevatorias: number | null; recalque_m: number | null; ligacoes: number | null; obs: string;
};

export type Servico = 'rede' | 'ligacoes' | 'recalque' | 'elevatorias';

export type Celula = { bacia: string; servico: Servico; mes: string; quantidade: number | null; valor: number | null };

export type Painel = {
  fonte: string; link: string; atualizado_em: string; lido_em: string; fim_previsto: string;
  executado: Totais; previsto_programa: Totais;
  por_bacia: { bacia: string; rede_m: number; ligacoes: number; recalque_m: number | null; mensal: { mes: string; executado_m: number }[] }[];
  mensal: { mes: string; previsto_m: number; executado_m: number | null }[];
};

export type Dados = {
  relatorio: { concessionaria: string; gerado_em: string };
  ano1: {
    periodo: string;
    resumo: Record<string, Totais>;
    regioes: Regiao[];
    itens: ItemAno1[];
    financeiro: { grupo: string; rede: number; recalque: number; ligacoes: number; elevatorias: number }[];
    financeiro_total: number;
    rede_fora_do_mapa_m: number;
  };
  ano2: {
    periodo: string; meses: string[]; cronograma: Celula[]; premissas: Record<Servico, string>;
    logradouros: { bacia: string; logradouro: string; possivel_repeticao_de: string | null }[];
  };
  /** Rede instalada por mês em 2027, quando a concessionária informar: { mes: '2027-01', rede_m: 4100 } */
  realizado_2027: { mes: string; rede_m: number }[];
  observacoes: string[];
};
