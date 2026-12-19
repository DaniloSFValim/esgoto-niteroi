const nf = (max = 0, min = 0) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: max, minimumFractionDigits: min });

export const inteiro = (v: number | null | undefined) => (v == null ? '–' : nf(0).format(v));
export const decimal = (v: number, casas = 1) => nf(casas, casas).format(v);
export const metros = (v: number | null | undefined) => (v == null ? '–' : `${nf(0).format(v)} m`);
export const km = (m: number, casas = 1) => `${decimal(m / 1000, casas)} km`;

/** R$ 54,7 milhões, R$ 950 mil, R$ 12.345 */
export function reais(v: number | null | undefined, curto = true): string {
  if (v == null) return '–';
  if (!curto) return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
  if (v >= 1e6) return `R$ ${decimal(v / 1e6, 1)} mi`;
  if (v >= 1e3) return `R$ ${nf(0).format(v / 1e3)} mil`;
  return `R$ ${nf(0).format(v)}`;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesCurto = (aaaamm: string) => MESES[Number(aaaamm.slice(5, 7)) - 1];
export const mesLongo = (aaaamm: string) => `${MESES_LONGOS[Number(aaaamm.slice(5, 7)) - 1]} de ${aaaamm.slice(0, 4)}`;
export const dataBr = (iso: string) => iso.split('-').reverse().join('/');

export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function esc(s: string | number | null | undefined): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
