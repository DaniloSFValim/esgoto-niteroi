/* Cartão da rua para compartilhar (WhatsApp, Instagram): imagem 1080 × 1350 desenhada no navegador,
   no mesmo idioma visual da página (papel milimetrado, linha de esgoto cheia ou tracejada). */

export type DadosCartao = {
  logradouro: string;
  situacao: 'executado' | 'previsto';
  linha1: string; // ex.: "120 m de rede coletora · 5 ligações"
  linha2: string; // ex.: "Bairro Fonseca · Bacia Barreto"
  link: string;
};

const W = 1080, H = 1350;

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number) {
  const palavras = texto.split(/\s+/);
  const linhas: string[] = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width > largura && atual) { linhas.push(atual); atual = p; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

let brasao: Promise<HTMLImageElement> | null = null;
const carregarBrasao = () => (brasao ??= new Promise((ok, erro) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = erro;
  img.src = '/brasao.png';
}));

export async function desenharCartao(d: DadosCartao): Promise<Blob> {
  await document.fonts.ready;
  const tela = document.createElement('canvas');
  tela.width = W; tela.height = H;
  const ctx = tela.getContext('2d')!;
  // cores fixas do modo claro: a imagem sai igual em qualquer aparelho
  // planta azul, como a abertura da página: obra executada em amarelo, prevista em branco tracejado
  const papel = '#143f78', tinta = '#ffffff', tinta2 = '#c6d2e6', petroleo = '#ffffff', exec = '#ffd23f';

  ctx.fillStyle = papel;
  ctx.fillRect(0, 0, W, H);
  // papel milimetrado
  for (let x = 0; x <= W; x += 24) {
    ctx.fillStyle = x % 120 === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, 0, 1, H);
  }
  for (let y = 0; y <= H; y += 24) {
    ctx.fillStyle = y % 120 === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, y, W, 1);
  }
  ctx.fillStyle = exec;
  ctx.fillRect(0, 0, W, 14);

  const M = 84;
  try {
    const img = await carregarBrasao();
    ctx.drawImage(img, M, 72, 64, 80);
  } catch { /* sem brasão, segue */ }
  ctx.fillStyle = tinta;
  ctx.font = '700 34px "Archivo Variable", "Arial Narrow", sans-serif';
  ctx.fillText('Prefeitura de Niterói', M + 88, 110);
  ctx.fillStyle = tinta2;
  ctx.font = '400 26px "Public Sans Variable", sans-serif';
  ctx.fillText('Secretaria de Conservação e Serviços Públicos', M + 88, 146);

  // selo da situação
  const selo = d.situacao === 'executado' ? 'REDE DE ESGOTO INSTALADA' : 'REDE DE ESGOTO PREVISTA PARA 2027';
  ctx.font = '700 28px "Public Sans Variable", sans-serif';
  const ls = ctx.measureText(selo).width + 40;
  ctx.fillStyle = d.situacao === 'executado' ? exec : papel;
  ctx.strokeStyle = d.situacao === 'executado' ? exec : '#ffffff'; ctx.lineWidth = 3;
  ctx.fillRect(M, 300, ls, 56);
  if (d.situacao === 'previsto') { ctx.setLineDash([12, 8]); ctx.strokeRect(M, 300, ls, 56); ctx.setLineDash([]); }
  ctx.fillStyle = d.situacao === 'executado' ? '#143f78' : '#ffffff';
  ctx.fillText(selo, M + 20, 338);

  // nome da rua, grande
  let tam = 112;
  ctx.font = `800 ${tam}px "Archivo Variable", "Arial Narrow", sans-serif`;
  let linhas = quebrar(ctx, d.logradouro, W - 2 * M);
  while (linhas.length > 3 && tam > 64) {
    tam -= 8;
    ctx.font = `800 ${tam}px "Archivo Variable", "Arial Narrow", sans-serif`;
    linhas = quebrar(ctx, d.logradouro, W - 2 * M);
  }
  ctx.fillStyle = petroleo;
  let y = 400 + tam;
  for (const l of linhas.slice(0, 4)) { ctx.fillText(l, M, y); y += tam * 1.02; }

  // linha de esgoto com poços de visita
  y += 40;
  const x0 = M, x1 = W - M;
  ctx.strokeStyle = d.situacao === 'executado' ? exec : '#ffffff'; ctx.lineWidth = 12; ctx.lineCap = 'butt';
  if (d.situacao === 'previsto') ctx.setLineDash([36, 22]);
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i <= 4; i++) {
    const cx = x0 + ((x1 - x0) / 4) * i;
    ctx.beginPath(); ctx.arc(cx, y, 18, 0, Math.PI * 2);
    ctx.fillStyle = d.situacao === 'executado' ? exec : papel; ctx.fill();
    ctx.lineWidth = 5; ctx.strokeStyle = d.situacao === 'executado' ? papel : '#ffffff'; ctx.stroke();
  }

  y += 100;
  ctx.fillStyle = tinta;
  ctx.font = '600 44px "Public Sans Variable", sans-serif';
  for (const l of quebrar(ctx, d.linha1, W - 2 * M).slice(0, 2)) { ctx.fillText(l, M, y); y += 58; }
  ctx.fillStyle = tinta2;
  ctx.font = '400 36px "Public Sans Variable", sans-serif';
  for (const l of quebrar(ctx, d.linha2, W - 2 * M).slice(0, 2)) { ctx.fillText(l, M, y); y += 50; }

  // rodapé
  ctx.fillStyle = exec;
  ctx.fillRect(0, H - 150, W, 150);
  ctx.fillStyle = '#143f78';
  ctx.font = '700 36px "Archivo Variable", "Arial Narrow", sans-serif';
  ctx.fillText('Veja a sua rua:', M, H - 88);
  ctx.font = '400 32px "Public Sans Variable", sans-serif';
  ctx.fillText(d.link.replace(/^https?:\/\//, ''), M, H - 44);

  return new Promise((ok, erro) => tela.toBlob((b) => (b ? ok(b) : erro(new Error('falha ao gerar a imagem'))), 'image/png'));
}

/** Compartilha pelo menu do celular; no computador, baixa a imagem. */
export async function compartilharCartao(d: DadosCartao) {
  const blob = await desenharCartao(d);
  const nome = `esgoto-${d.logradouro.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`;
  const arquivo = new File([blob], nome, { type: 'image/png' });
  const texto = `${d.logradouro}: ${d.situacao === 'executado' ? 'rede de esgoto instalada' : 'rede de esgoto prevista para 2027'}. Veja a sua rua: ${d.link}`;
  if (navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo], text: texto }); return 'compartilhado'; } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'baixado';
}
