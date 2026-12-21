/**
 * A página inicial em partes: cada link do menu (Mapa, Sua rua, Andamento, 2027) mostra só a sua parte.
 * O endereço guarda a parte (#rua, #andamento...), então o botão Voltar e os links compartilhados funcionam.
 * Sem JavaScript, tudo aparece em sequência, como antes.
 */
const reduzir = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let partes: HTMLElement[] = [];

function idDaParte(hash: string) {
  const alvo = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
  const parte = alvo?.closest<HTMLElement>('[data-parte]');
  if (parte) return parte.id;
  // link de busca de rua compartilhado (?rua=...) abre na parte "Sua rua"
  if (new URLSearchParams(location.search).has('rua') && document.getElementById('rua')?.hasAttribute('data-parte')) return 'rua';
  return partes[0]?.id ?? '';
}

function aplicar(id: string, rolar: boolean) {
  const trocar = () => {
    for (const p of partes) {
      const ativa = p.id === id;
      p.classList.toggle('parte--ativa', ativa);
      p.inert = !ativa;
    }
    document.querySelectorAll<HTMLAnchorElement>('.topo__nav a[href^="#"]').forEach((a) => a.setAttribute('aria-current', String(a.hash === `#${id}`)));
    if (rolar) window.scrollTo({ top: 0, behavior: 'auto' });
    window.dispatchEvent(new CustomEvent('parte', { detail: id }));
  };
  const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
  if (rolar && vt && !reduzir()) vt.call(document, trocar); else trocar();
}

export function parteAtual() { return partes.find((p) => p.classList.contains('parte--ativa'))?.id ?? ''; }

/** Leva a uma parte (ex.: a lista de ruas ou o calendário pedem o mapa). */
export function irParaParte(id: string) {
  if (!partes.length || parteAtual() === id) return;
  history.pushState(history.state, '', `${location.pathname}${location.search}#${id}`);
  aplicar(id, false);
}

export function iniciarPartes() {
  partes = [...document.querySelectorAll<HTMLElement>('[data-parte]')];
  if (!partes.length) return;
  document.body.classList.add('em-partes');
  // no fim de cada parte, um convite para a próxima
  partes.forEach((p, i) => {
    const prox = partes[i + 1];
    if (p.id === 'mapa') return;
    const nome = prox ? document.querySelector<HTMLAnchorElement>(`.topo__nav a[href="#${prox.id}"]`)?.textContent ?? '' : 'Todos os números';
    const div = document.createElement('div');
    div.className = 'parte__seguir';
    // a última parte leva à página de números (tabelas, lista de ruas e o relatório em PDF)
    div.innerHTML = `<a href="${prox ? `#${prox.id}` : '/numeros'}"><small>${prox ? 'Continuar' : 'Tabelas, ruas e relatório em PDF'}</small><strong>${nome}</strong></a>`;
    p.append(div);
  });
  aplicar(idDaParte(location.hash), false);
  window.addEventListener('hashchange', () => aplicar(idDaParte(location.hash), true));
}
