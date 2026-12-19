import { esc, mesCurto, mesLongo, semAcento } from './formato';

/** Cronograma de 2027 da concessionária, resumido por bacia. */
export type Cron = { bacia: string; servico: string; mes: string; quantidade: number | null }[];
export type Bacia2027 = { bacia: string; rede: number; ligacoes: number; porMes: number[]; ativos: string[]; ruas: string[] };

/** "Toque-Toque" (painel) e "Toque Toque" (planilha) são a mesma bacia. */
export const chaveBacia = (b: string) => semAcento(b).replace(/[-\s]+/g, ' ').trim();

export function resumirBacias(meses: string[], cron: Cron, logradouros: { bacia: string; logradouro: string; possivel_repeticao_de: string | null }[]): Bacia2027[] {
  const bacias = [...new Set(cron.map((c) => c.bacia))];
  return bacias.map((b) => {
    const da = cron.filter((c) => c.bacia === b);
    const porMes = meses.map((m) => da.filter((c) => c.servico === 'rede' && c.mes === m).reduce((a, c) => a + (c.quantidade ?? 0), 0));
    return {
      bacia: b,
      rede: porMes.reduce((a, x) => a + x, 0),
      ligacoes: da.filter((c) => c.servico === 'ligacoes').reduce((a, c) => a + (c.quantidade ?? 0), 0),
      porMes,
      ativos: meses.filter((_, i) => porMes[i] > 0),
      ruas: logradouros.filter((l) => l.bacia === b && !l.possivel_repeticao_de).map((l) => l.logradouro),
    };
  }).filter((x) => x.rede > 0);
}

/** "de janeiro a setembro" */
export const periodo = (ativos: string[]) => (ativos.length ? `de ${mesLongo(ativos[0]).split(' de ')[0]} a ${mesLongo(ativos.at(-1)!).split(' de ')[0]}` : '');

/** Faixa de 12 meses: cada mês com obra é preenchido, mais forte quanto mais rede no mês. */
export function faixaMeses(meses: string[], porMes: number[], teto: number, rotulos = false) {
  return `<span class="faixa${rotulos ? ' faixa--rotulos' : ''}" aria-hidden="true">${meses.map((m, i) => {
    const v = porMes[i];
    const forca = v > 0 ? 0.35 + 0.65 * (v / teto) : 0;
    return `<span class="faixa__mes${v > 0 ? ' faixa__mes--obra' : ''}" style="--forca:${forca.toFixed(2)}">${rotulos ? esc(mesCurto(m).charAt(0).toUpperCase()) : ''}</span>`;
  }).join('')}</span>`;
}
