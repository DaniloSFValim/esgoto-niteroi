import './style.css';
import { acumulado, barrasHorizontais, barrasMensais, desenharTubo, tetoBonito, type Serie } from './graficos';
import { dataBr, decimal, esc, inteiro, km, mesLongo, metros, reais, semAcento } from './formato';
import type { Dados, Servico } from './tipos';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const SERVICOS: { id: Servico; nome: string; fmt: (v: number) => string; eixo: (v: number) => string }[] = [
  { id: 'rede', nome: 'Rede coletora', fmt: metros, eixo: (v) => (v >= 1000 ? `${decimal(v / 1000, v % 1000 ? 1 : 0)} km` : `${inteiro(v)} m`) },
  { id: 'ligacoes', nome: 'Ligações', fmt: (v) => `${inteiro(v)} ligações`, eixo: inteiro },
  { id: 'recalque', nome: 'Linha de recalque', fmt: metros, eixo: (v) => `${inteiro(v)} m` },
  { id: 'elevatorias', nome: 'Elevatórias', fmt: (v) => `${inteiro(v)} ${v === 1 ? 'elevatória' : 'elevatórias'}`, eixo: (v) => (Number.isInteger(v) ? inteiro(v) : '') },
];

function numeros(alvo: HTMLElement, itens: { valor: string; unidade?: string; rotulo: string }[], previsto = false) {
  alvo.classList.toggle('numeros--previsto', previsto);
  alvo.innerHTML = itens
    .map((i) => `<div><dd>${esc(i.valor)}${i.unidade ? `<small>${esc(i.unidade)}</small>` : ''}</dd><dt>${esc(i.rotulo)}</dt></div>`)
    .join('');
  // dt antes de dd no DOM, como pede a lista de definição; a ordem visual vem do CSS
  alvo.querySelectorAll('div').forEach((d) => d.prepend(d.querySelector('dt')!));
}

function escolha(alvo: HTMLElement, opcoes: { id: string; nome: string }[], atual: string, aoMudar: (id: string) => void) {
  alvo.replaceChildren();
  const botoes = opcoes.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.textContent = o.nome;
    b.dataset.id = o.id;
    alvo.appendChild(b);
    return b;
  });
  const marcar = (id: string) => botoes.forEach((b) => {
    const sim = b.dataset.id === id;
    b.setAttribute('aria-checked', String(sim));
    b.tabIndex = sim ? 0 : -1;
  });
  botoes.forEach((b, i) => {
    b.addEventListener('click', () => { marcar(b.dataset.id!); aoMudar(b.dataset.id!); });
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const prox = botoes[(i + d + botoes.length) % botoes.length];
      prox.focus();
      prox.click();
    });
  });
  marcar(atual);
}

async function iniciar() {
  const d: Dados = await fetch('/dados/universalizacao.json').then((r) => r.json());
  const r = d.relatorio;
  const total1 = d.ano1.resumo['TOTAL'];
  const cron = d.ano2.cronograma;
  const soma2 = (s: Servico, campo: 'quantidade' | 'valor' = 'quantidade') =>
    cron.filter((c) => c.servico === s).reduce((a, c) => a + (c[campo] ?? 0), 0);
  const valor2027 = cron.reduce((a, c) => a + (c.valor ?? 0), 0);

  /* ---------- abertura */
  desenharTubo($('tubo'), total1.rede_m!, soma2('rede'));

  /* ---------- primeiro ano */
  $('ano1-periodo').textContent = `${d.ano1.periodo}, segundo o ${r.oficio}.`;
  numeros($('numeros-ano1'), [
    { valor: decimal(total1.rede_m! / 1000), unidade: 'km', rotulo: 'de rede coletora de esgoto' },
    { valor: inteiro(total1.ligacoes), rotulo: 'ligações de imóveis à rede' },
    { valor: inteiro(total1.elevatorias), rotulo: 'estações elevatórias' },
    { valor: decimal(total1.recalque_m! / 1000), unidade: 'km', rotulo: 'de linha de recalque' },
    { valor: `R$ ${decimal(d.ano1.financeiro_total / 1e6)}`, unidade: 'milhões', rotulo: 'valor estimado pela concessionária' },
  ]);

  $('tabela-regioes').innerHTML = `
    <thead><tr><th>Região</th><th>Bacia</th><th>Situação</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th><th class="n">Recalque</th></tr></thead>
    <tbody>${d.ano1.regioes.map((g) => `<tr>
      <td>${esc(g.nome)}${g.obs ? `<span class="obs">${esc(g.obs)}</span>` : ''}</td><td>${esc(g.bacia)}</td>
      <td><span class="selo ${g.situacao === 'Concluído' ? 'selo--feito' : 'selo--andamento'}">${esc(g.situacao)}</span></td>
      <td class="n">${metros(g.rede_m)}</td><td class="n">${inteiro(g.ligacoes)}</td><td class="n">${inteiro(g.elevatorias)}</td><td class="n">${metros(g.recalque_m)}</td></tr>`).join('')}</tbody>
    <caption>As regiões são recortes dentro das bacias; seus números não somam o total do ano.</caption>`;

  const fin = d.ano1.financeiro
    .map((f) => ({ ...f, total: f.rede + f.recalque + f.ligacoes + f.elevatorias }))
    .sort((a, b) => b.total - a.total);
  $('fin-ano1-texto').textContent = `${reais(d.ano1.financeiro_total)} no total. É uma estimativa da concessionária (quantidade executada vezes um preço fixo por serviço), não o custo apurado da obra. Condomínios e comunidades aparecem separados das bacias, como na planilha original.`;
  barrasHorizontais($('fin-ano1'), fin.map((f) => ({
    nome: f.grupo, valor: f.total,
    dica: `<strong>${esc(f.grupo)}</strong><div>Rede: ${esc(reais(f.rede))}</div><div>Ligações: ${esc(reais(f.ligacoes))}</div><div>Elevatórias: ${esc(reais(f.elevatorias))}</div><div>Recalque: ${esc(reais(f.recalque))}</div>`,
  })), (v) => reais(v));

  /* ---------- mapa */
  $('fora-mapa').textContent = `${km(d.ano1.rede_fora_do_mapa_m, 2)} de rede foram informados sem um bairro oficial (por exemplo, "Comunidades" ou "Condomínio") e não aparecem no mapa, mas estão na lista de ruas e nos totais.`;
  import('./mapa').then((m) => m.montarMapa($('mapa-tela'), $('legenda-mapa'), $('ranking-bairros'))).catch(() => {
    $('mapa-tela').innerHTML = '<p style="padding:1rem">Não foi possível carregar o mapa. A lista ao lado e a busca de ruas continuam disponíveis.</p>';
  });

  /* ---------- 2027 */
  numeros($('numeros-ano2'), [
    { valor: decimal(soma2('rede') / 1000), unidade: 'km', rotulo: 'de rede coletora' },
    { valor: inteiro(soma2('ligacoes')), rotulo: 'ligações' },
    { valor: inteiro(soma2('elevatorias')), rotulo: 'estações elevatórias' },
    { valor: decimal(soma2('recalque') / 1000), unidade: 'km', rotulo: 'de linha de recalque' },
    { valor: `R$ ${decimal(valor2027 / 1e6)}`, unidade: 'milhões', rotulo: 'valor estimado pela concessionária' },
  ], true);

  const bacias = [...new Set(cron.map((c) => c.bacia))];
  const meses = d.ano2.meses;
  const desenhar2027 = (s: Servico) => {
    const def = SERVICOS.find((x) => x.id === s)!;
    const serie: Serie[] = meses.map((m) => {
      const doMes = cron.filter((c) => c.servico === s && c.mes === m);
      return { mes: m, valor: doMes.reduce((a, c) => a + (c.quantidade ?? 0), 0), detalhe: doMes.map((c) => ({ nome: c.bacia, valor: c.quantidade ?? 0 })) };
    });
    barrasMensais($('grafico-mensal'), serie, {
      unidade: def.eixo, titulo: `${def.nome} prevista por mês em 2027, todas as bacias`,
      legenda: `${def.nome}, total previsto por mês em todas as bacias (${def.fmt(soma2(s))} no ano). Produtividade assumida pela concessionária: ${d.ano2.premissas[s]}. Passe o cursor ou o foco sobre um mês para ver cada bacia.`,
    });
    const porBacia = bacias.map((b) => ({ b, serie: meses.map((m) => ({ mes: m, valor: cron.find((c) => c.servico === s && c.mes === m && c.bacia === b)?.quantidade ?? 0 })) }));
    const teto = tetoBonito(Math.max(...porBacia.flatMap((p) => p.serie.map((x) => x.valor))));
    const mult = $('multiplos');
    mult.replaceChildren();
    for (const p of porBacia.sort((a, b) => b.serie.reduce((s1, x) => s1 + x.valor, 0) - a.serie.reduce((s1, x) => s1 + x.valor, 0))) {
      const tot = p.serie.reduce((a, x) => a + x.valor, 0);
      const ativos = p.serie.filter((x) => x.valor > 0);
      const wrap = document.createElement('div');
      wrap.innerHTML = `<h4>${esc(p.b)}</h4><p>${esc(def.fmt(tot))}${ativos.length ? `, de ${esc(mesLongo(ativos[0].mes).split(' de ')[0])} a ${esc(mesLongo(ativos.at(-1)!.mes).split(' de ')[0])}` : ''}</p>`;
      const fig = document.createElement('figure');
      fig.className = 'grafico';
      wrap.appendChild(fig);
      mult.appendChild(wrap);
      barrasMensais(fig, p.serie, { unidade: def.eixo, titulo: `${def.nome} prevista por mês, bacia ${p.b}`, teto, compacto: true });
    }
  };
  escolha($('escolha-servico'), SERVICOS, 'rede', (id) => desenhar2027(id as Servico));
  desenhar2027('rede');

  const nLog = (b: string) => d.ano2.logradouros.filter((l) => l.bacia === b && !l.possivel_repeticao_de).length;
  const linhaBacia = (b: string) => {
    const q = (s: Servico) => cron.filter((c) => c.bacia === b && c.servico === s).reduce((a, c) => a + (c.quantidade ?? 0), 0);
    const v = cron.filter((c) => c.bacia === b).reduce((a, c) => a + (c.valor ?? 0), 0);
    return { b, rede: q('rede'), lig: q('ligacoes'), elev: q('elevatorias'), rec: q('recalque'), v, n: nLog(b) };
  };
  const linhas = bacias.map(linhaBacia).sort((a, b) => b.v - a.v);
  const tot = linhas.reduce((a, l) => ({ rede: a.rede + l.rede, lig: a.lig + l.lig, elev: a.elev + l.elev, rec: a.rec + l.rec, v: a.v + l.v, n: a.n + l.n }), { rede: 0, lig: 0, elev: 0, rec: 0, v: 0, n: 0 });
  $('tabela-bacias-2027').innerHTML = `
    <thead><tr><th>Bacia</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th><th class="n">Recalque</th><th class="n">Logradouros</th><th class="n">Valor estimado</th></tr></thead>
    <tbody>${linhas.map((l) => `<tr><td>${esc(l.b)}</td><td class="n">${metros(l.rede)}</td><td class="n">${inteiro(l.lig)}</td><td class="n">${inteiro(l.elev)}</td><td class="n">${metros(l.rec)}</td><td class="n">${inteiro(l.n)}</td><td class="n">${reais(l.v)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="n">${metros(tot.rede)}</td><td class="n">${inteiro(tot.lig)}</td><td class="n">${inteiro(tot.elev)}</td><td class="n">${metros(tot.rec)}</td><td class="n">${inteiro(tot.n)}</td><td class="n">${reais(tot.v)}</td></tr></tfoot>
    <caption>Logradouros: nomes distintos na lista da concessionária, sem contar grafias repetidas. Valor estimado: quantidade vezes preço unitário fixo, informado pela concessionária.</caption>`;

  /* ---------- acompanhamento */
  const prevMes = meses.map((m) => cron.filter((c) => c.servico === 'rede' && c.mes === m).reduce((a, c) => a + (c.quantidade ?? 0), 0));
  const realMes = meses.map((m) => d.realizado_2027.find((x) => x.mes === m)?.rede_m ?? null);
  acumulado($('grafico-acomp'), meses, prevMes, realMes);
  $('acomp-aviso').textContent = d.realizado_2027.length
    ? `Realizado atualizado até ${mesLongo(d.realizado_2027.at(-1)!.mes)}, conforme relatório da concessionária.`
    : 'A linha do realizado aparece aqui a partir do primeiro relatório de execução de 2027 enviado pela concessionária.';

  /* ---------- ruas */
  const sel = $<HTMLSelectElement>('filtro-bacia');
  [...new Set([...d.ano1.itens.map((i) => i.bacia), ...d.ano2.logradouros.map((l) => l.bacia)].filter(Boolean) as string[])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .forEach((b) => sel.add(new Option(b, b)));
  let lista: 'ano1' | 'ano2' = 'ano1';
  const busca = $<HTMLInputElement>('busca');
  const renderRuas = () => {
    const q = semAcento(busca.value.trim());
    const b = sel.value;
    const tabela = $('tabela-ruas');
    if (lista === 'ano1') {
      const itens = d.ano1.itens.filter((i) => (!b || i.bacia === b) && (!q || semAcento(`${i.logradouro} ${i.bairro_informado ?? ''} ${i.bacia ?? ''}`).includes(q)))
        .sort((x, y) => x.logradouro.localeCompare(y.logradouro, 'pt-BR'));
      $('ruas-contagem').textContent = `${itens.length} ${itens.length === 1 ? 'item executado' : 'itens executados'} no primeiro ano.`;
      tabela.innerHTML = `<thead><tr><th>Logradouro</th><th>Tipo</th><th>Bairro informado</th><th>Bacia</th><th class="n">Rede</th><th class="n">Ligações</th></tr></thead>
        <tbody>${itens.map((i) => `<tr><td>${esc(i.logradouro)}</td><td>${esc(i.tipo)}</td><td>${esc(i.bairro_informado ?? '–')}</td><td>${esc(i.bacia ?? '–')}</td><td class="n">${metros(i.rede_m)}</td><td class="n">${inteiro(i.ligacoes)}</td></tr>`).join('')}</tbody>`;
    } else {
      const itens = d.ano2.logradouros.filter((l) => (!b || l.bacia === b) && (!q || semAcento(`${l.logradouro} ${l.bacia}`).includes(q)))
        .sort((x, y) => x.logradouro.localeCompare(y.logradouro, 'pt-BR'));
      $('ruas-contagem').textContent = `${itens.length} ${itens.length === 1 ? 'logradouro previsto' : 'logradouros previstos'} para 2027. A concessionária não informou quantidade por logradouro.`;
      tabela.innerHTML = `<thead><tr><th>Logradouro</th><th>Bacia</th><th>Observação</th></tr></thead>
        <tbody>${itens.map((l) => `<tr><td>${esc(l.logradouro)}</td><td>${esc(l.bacia)}</td><td>${l.possivel_repeticao_de ? `Parece ser o mesmo que "${esc(l.possivel_repeticao_de)}"` : ''}</td></tr>`).join('')}</tbody>`;
    }
    if (!tabela.querySelector('tbody tr')) tabela.querySelector('tbody')!.innerHTML = '<tr><td colspan="6">Nenhum resultado. Tente só parte do nome, sem "Rua" ou "Travessa", ou escolha "Todas" as bacias.</td></tr>';
  };
  escolha($('escolha-lista'), [{ id: 'ano1', nome: 'Feitos no primeiro ano' }, { id: 'ano2', nome: 'Previstos para 2027' }], 'ano1', (id) => { lista = id as 'ano1' | 'ano2'; renderRuas(); });
  busca.addEventListener('input', renderRuas);
  sel.addEventListener('change', renderRuas);
  renderRuas();

  /* ---------- dados */
  $('fonte').textContent = `Fonte: ${r.concessionaria}, ${r.oficio}, de ${dataBr(r.data)}, em resposta ao ${r.referencia}, e planilhas anexas (Anexos 2 e 4). Dados atualizados em ${dataBr(r.gerado_em)}.`;
  $('rodape-oficio').textContent = `${r.oficio} (${dataBr(r.data)})`;
  $('observacoes').innerHTML = d.observacoes.map((o) => `<li>${esc(o)}</li>`).join('');
}

iniciar().catch(() => {
  $('conteudo').insertAdjacentHTML('afterbegin', '<p class="aviso" style="margin:1rem">Não foi possível carregar os dados. Recarregue a página; se o problema continuar, baixe os arquivos em "Dados abertos".</p>');
});
