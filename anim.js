// Movimento do app (GSAP). Regras: traço antes do preenchimento, uma coisa puxa o olhar por vez, sem quicar.
// O app anima mesmo com "reduzir movimento" ligado no aparelho (pedido do dono do app).
const Anim = (() => {
  const $ = s => document.querySelector(s);
  const todos = (s, raiz = document) => [...raiz.querySelectorAll(s)];
  const ligada = () => !!window.gsap;
  const NIVEL = { 'tela-config': 0, 'tela-login': 0, 'tela-cadastro': 1, 'tela-primeiro': 1, 'tela-inicio': 1, 'tela-produtor': 2 };
  const LIMPAR = 'transform,opacity';
  let anterior = null, abriu = !document.getElementById('abertura'), entrouEm = 0, tlTela = null, abaAnterior = null;

  /** Do ponto inicial até o lugar certo; pode ser chamada de novo no meio sem deixar nada apagado. */
  const vai = (alvo, ini, opc) => gsap.fromTo(alvo, ini, { x: 0, y: 0, opacity: 1, ease: 'power3.out', clearProps: LIMPAR, overwrite: true, ...opc });

  if (ligada()) gsap.config({ nullTargetWarn: false }); // lista vazia não é erro
  if (ligada()) gsap.registerPlugin(...[window.DrawSVGPlugin, window.SplitText].filter(Boolean));

  // ---------- abertura ----------
  function abertura() {
    const tela = document.getElementById('abertura');
    if (!tela) return;
    let saindo = false;
    const fim = () => {
      tela.remove();
    };
    const sair = () => {
      if (saindo) return; saindo = true;
      abriu = true;
      entrar(anterior, 1, .35); // a tela de baixo entra enquanto a cortina sobe
      if (!ligada()) return fim();
      tela.style.pointerEvents = 'none';
      gsap.timeline({ onComplete: fim })
        .to(tela.querySelector('.ab-meio'), { y: -60, opacity: 0, duration: .35, ease: 'power2.in' })
        .to(tela, { yPercent: -100, duration: .65, ease: 'power3.inOut' }, .12);
    };
    const carregado = new Promise(ok => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ok) : ok());
    tela.addEventListener('click', () => carregado.then(sair));
    tela.classList.add('pronta');
    if (!ligada() || !window.DrawSVGPlugin) { setTimeout(() => carregado.then(sair), 1500); return; }

    const arcos = todos('.ab-arcos path', tela);
    arcos.forEach(p => gsap.set(p, { stroke: '#8fdd3c', strokeWidth: 2, fillOpacity: 0 }));
    const lema = tela.querySelector('.ab-lema');
    const palavras = window.SplitText ? new SplitText(lema, { type: 'words' }).words : [lema];
    // os três arcos se desenham grandes no meio e depois sobem para o lugar deles no logo
    const tl = gsap.timeline({ paused: true, onComplete: () => setTimeout(() => carregado.then(sair), 350) }).timeScale(1.2);
    carregado.then(() => requestAnimationFrame(() => requestAnimationFrame(() => tl.play())));
    setTimeout(sair, 6000); // aba em segundo plano: não espera a animação
    tl.set('.ab-arcos', { x: -78, y: 62, scale: 1.35, transformOrigin: '50% 50%' })
      .from('.ab-sulcos path', { xPercent: 105, duration: .9, ease: 'power3.out', stagger: .12 }, 0)
      .from(arcos, { drawSVG: '0%', duration: .8, ease: 'power2.inOut', stagger: .12 }, .1)
      .to(arcos, { fillOpacity: 1, duration: .35, ease: 'power1.out', stagger: .08 }, .8)
      .to(arcos, { strokeOpacity: 0, duration: .3 }, 1.15)
      .to('.ab-arcos', { x: 0, y: 0, scale: 1, duration: .6, ease: 'power3.inOut' }, 1.15)
      .from('.ab-pipe path', { x: -60, opacity: 0, duration: .5, ease: 'power3.out', stagger: .05 }, 1.5)
      .from('.ab-pro path', { x: 60, opacity: 0, duration: .5, ease: 'power3.out', stagger: .07 }, 1.6)
      .from(palavras, { y: 18, opacity: 0, duration: .4, ease: 'power2.out', stagger: .08 }, 2.05);
  }

  // ---------- telas ----------
  /** Chamado pelo app a cada mostrar(id); só anima quando a tela muda de verdade. */
  function tela(id) {
    if (id === anterior) return;
    const sentido = (NIVEL[id] ?? 3) >= (NIVEL[anterior] ?? 3) ? 1 : -1;
    anterior = id;
    abaAnterior = null;
    // espera o app terminar de desenhar a tela (roda antes de o navegador pintar)
    if (abriu) queueMicrotask(() => entrar(id, sentido));
  }

  function entrar(id, sentido, atraso = 0) {
    const el = id && document.getElementById(id);
    if (!ligada() || !el || el.hidden) return;
    if (tlTela) tlTela.progress(1).kill();
    entrouEm = performance.now() + atraso * 1000;
    const tl = tlTela = gsap.timeline({ delay: atraso, defaults: { ease: 'power3.out', clearProps: LIMPAR } });
    if (el.classList.contains('entrada')) {
      const form = el.querySelector('form');
      tl.from(form, { y: 70, opacity: 0, duration: .6 }, 0)
        .from([...form.children], { y: 22, opacity: 0, duration: .4, stagger: .06 }, .15)
        .from(todos(':scope > button, :scope > .link, :scope > .rodape', el), { opacity: 0, duration: .4 }, .5);
      return;
    }
    const barra = el.querySelector('.barra'), main = el.querySelector('main');
    if (barra) tl.from([...barra.children], { y: -22, opacity: 0, duration: .45, stagger: .08 }, 0);
    const abas = el.querySelector('.abas');
    if (abas) tl.from(todos('button', abas), { y: 16, opacity: 0, duration: .35, stagger: .04 }, .1);
    if (main) {
      tl.from(main, { x: 90 * sentido, opacity: 0, duration: .55 }, .05)
        .from(blocos(main), { y: 34, opacity: 0, duration: .5, stagger: .07 }, .15);
    }
    tl.from(todos(':scope > .fab, :scope > .fab-foto:not([hidden])', el), { y: 110, opacity: 0, duration: .55 }, .3);
    itens(todos('.lista > li', el));
  }

  /** Blocos do conteúdo (as listas ficam de fora: os itens delas entram um a um). */
  function blocos(caixa) {
    const painel = caixa.querySelector(':scope > [data-painel]:not([hidden])');
    return [...(painel || caixa).children].filter(c => !c.hidden && !c.classList.contains('lista') && c.offsetParent !== null);
  }

  /** Itens de lista em cascata. Se a lista for redesenhada no meio, continua de onde estava. */
  function itens(els) {
    const vistos = els.filter(li => li.offsetParent !== null).slice(0, 12);
    if (!ligada() || !vistos.length) return;
    const passou = (performance.now() - entrouEm) / 1000;
    if (passou > 1.2) return;
    const t = vai(vistos, { x: 60, opacity: 0 }, { duration: .5, stagger: .08, delay: .2 + Math.max(0, -passou) });
    if (passou > .05) t.totalTime(passou);
  }

  /** O app redesenha listas quando os dados chegam: se a tela acabou de abrir, os itens entram animados. */
  function lista(ul) {
    if (ul && !ul.closest('[hidden]')) itens([...ul.children]);
  }

  // ---------- abas da ficha ----------
  function aba() {
    const barra = $('#tela-produtor .abas'), sel = barra && barra.querySelector('[aria-selected=true]');
    if (!ligada() || !sel) return;
    let risco = barra.querySelector('.abas-risco');
    if (!risco) { risco = barra.appendChild(Object.assign(document.createElement('i'), { className: 'abas-risco', ariaHidden: 'true' })); }
    const nome = sel.dataset.aba, ordem = todos('button', barra).map(b => b.dataset.aba);
    const destino = { x: sel.offsetLeft, scaleX: sel.offsetWidth / 100 };
    if (abaAnterior === null || abaAnterior === nome) gsap.set(risco, destino);
    else {
      const sentido = ordem.indexOf(nome) > ordem.indexOf(abaAnterior) ? 1 : -1;
      gsap.to(risco, { ...destino, duration: .45, ease: 'power3.inOut', overwrite: true });
      const painel = $('#tela-produtor [data-painel="' + nome + '"]');
      vai(painel, { x: 80 * sentido, opacity: 0 }, { duration: .45 });
      vai(blocos($('#tela-produtor main')), { y: 30, opacity: 0 }, { duration: .45, stagger: .07, delay: .08 });
      vai(todos('.lista > li', painel).slice(0, 12), { x: 60 * sentido, opacity: 0 }, { duration: .45, stagger: .07, delay: .12 });
    }
    abaAnterior = nome;
  }

  // ---------- janelas: abrem subindo, com o conteúdo em cascata (o fechar é pelo CSS) ----------
  function janela(d) {
    gsap.killTweensOf(d);
    gsap.set(d, { clearProps: LIMPAR });
    if (!d.open) return;
    const caixa = d.querySelector('form') || d;
    vai(d, { y: 90, scale: .9, opacity: 0 }, { scale: 1, duration: .5, ease: 'power4.out' });
    vai([...caixa.children].filter(c => !c.hidden), { y: 24, opacity: 0 }, { duration: .4, stagger: .045, delay: .1 });
  }

  function ligarJanelas() {
    if (!ligada()) return;
    const olho = new MutationObserver(ms => ms.forEach(m => janela(m.target)));
    todos('dialog').forEach(d => olho.observe(d, { attributes: true, attributeFilter: ['open'] }));
  }
  document.addEventListener('DOMContentLoaded', ligarJanelas);

  abertura();
  return { ligada, tela, lista, aba };
})();
