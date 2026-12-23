/*
 * Pipe Pro · linhas de cota e movimento.
 * A cota desenha o valor medido sobre a faixa de tolerância, como num desenho técnico.
 * O movimento usa GSAP (lib/gsap.min.js); sem ele, tudo aparece parado.
 */
'use strict';
const Cota = (() => {
  const L = 300, M = 16;
  const nf = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const anima = () => Anim.ligada();
  const ancora = x => x < 34 ? 'start' : x > L - 34 ? 'end' : 'middle';

  /** a e b: limites aceitos; centro: referência; pontos: [{v, ok}]. */
  function svg({ a, b, centro, pontos, rotA, rotB }) {
    const meia = Math.max((b - a) / 2, 1e-9);
    const alcance = Math.max(meia * 2.2, ...pontos.map(p => Math.abs(p.v - centro) * 1.1));
    const X = v => +(M + (Math.max(-alcance, Math.min(alcance, v - centro)) + alcance) / (2 * alcance) * (L - 2 * M)).toFixed(1);
    const xa = X(a), xb = X(b), um = pontos.length === 1;
    const fora = pontos.filter(p => !p.ok).length;
    const dito = um ? 'Medido ' + nf(pontos[0].v) + ', aceito de ' + rotA + ' a ' + rotB : pontos.length + ' passadas, ' + fora + ' fora da tolerância';
    return `<svg class="cota" viewBox="0 0 ${L} 46" role="img" aria-label="${dito}">
<rect class="faixa-ok" x="${xa}" y="18" width="${(xb - xa).toFixed(1)}" height="12"/>
<path class="eixo" pathLength="1" d="M${M} 24H${L - M}"/>
<path class="ext" pathLength="1" d="M${xa} 16V34M${xb} 16V34"/>
<path class="seta" d="M${xa} 24l7-2.6v5.2zM${xb} 24l-7-2.6v5.2z"/>
<text class="lim" x="${xa}" y="44" text-anchor="middle">${rotA}</text>
<text class="lim" x="${xb}" y="44" text-anchor="middle">${rotB}</text>
${pontos.map(p => { const x = X(p.v); return `<g class="marca-v ${p.ok ? 'ok' : 'fora'}" data-x="${x}" transform="translate(${x} 0)"><path d="M0 13V31"/>${um ? `<text y="10" text-anchor="${ancora(x)}">${nf(p.v)}</text>` : ''}</g>`; }).join('')}
</svg>`;
  }

  /** Cota de um item da calibração. it = linha de CALIB, m = medição avaliada, tol = número. */
  function item(it, m, tol) {
    if (!it || !m || m.ok === '' || !isFinite(tol)) return '';
    const v = Number(m.depois !== '' && m.depois !== undefined ? m.depois : m.antes);
    if (!isFinite(v)) return '';
    const un = it[2], pontos = [{ v, ok: m.ok === true }];
    if (it[3] === 'abs') return svg({ a: -tol, b: tol, centro: 0, pontos, rotA: '−' + nf(tol), rotB: '+' + nf(tol) + ' ' + un });
    if (it[3] === 'pct') {
      const alvo = Number(m.alvo), d = alvo * tol / 100;
      if (!(alvo > 0)) return '';
      return svg({ a: alvo - d, b: alvo + d, centro: alvo, pontos, rotA: nf(alvo - d), rotB: nf(alvo + d) });
    }
    return '';
  }

  /** Todas as passadas num eixo só: o desvio de cada uma contra ± a tolerância. */
  function passadas(lista, tol) {
    if (!lista.length || !isFinite(tol)) return '';
    return svg({ a: -tol, b: tol, centro: 0, pontos: lista.map(p => ({ v: Number(p.desvio_cm), ok: p.ok !== false })), rotA: '−' + nf(tol), rotB: '+' + nf(tol) + ' cm' });
  }

  /** Troca o desenho da caixa; o ponteiro anda do lugar antigo ao novo e as linhas se desenham na primeira vez. */
  function por(caixa, html) {
    if (!caixa || (caixa._cota || '') === html) return;
    const antes = [...caixa.querySelectorAll('.marca-v')].map(g => Number(g.dataset.x));
    caixa._cota = html;
    caixa.innerHTML = html;
    if (!html || !anima()) return;
    caixa.querySelectorAll('.marca-v').forEach((g, i) => gsap.from(g, { x: antes[i] ?? L / 2, duration: .35, ease: 'power2.out' }));
    if (!antes.length) gsap.fromTo(caixa.querySelectorAll('.eixo, .ext'), { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .45, ease: 'power2.inOut', clearProps: 'all' });
  }

  return { svg, item, passadas, por };
})();
