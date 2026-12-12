/**
 * Pipe Pro · gerador de PDF mínimo, sem bibliotecas (funciona sem sinal).
 * Página A4 em pontos, origem no canto de cima à esquerda (y cresce para baixo).
 * Fontes Helvetica e Helvetica-Bold (embutidas em todo leitor de PDF), com acentos do português.
 * Imagens: JPEG (o celular já gera JPEG pelo canvas).
 */
const PipePdf = (() => {
  const A4 = [595.28, 841.89];

  // Larguras (milésimos do corpo) dos caracteres 32 a 126
  const L_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const L_NEG = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const EXTRA = { 0x80: 556, 0x85: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0xA0: 278, 0xAA: 370, 0xB0: 400, 0xB1: 584, 0xB2: 333, 0xB3: 333, 0xB7: 278, 0xBA: 365, 0xD7: 584, 0xF7: 584 };
  // Unicode → WinAnsiEncoding (o que não cabe vira o caractere base ou "?")
  const WIN = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, 'Œ': 0x8C, 'œ': 0x9C };
  const TROCA = { '≤': '<=', '≥': '>=', '−': '-', '‐': '-', ' ': ' ', ' ': ' ', '\t': ' ', '\r': '' };

  /** Texto → bytes WinAnsi (como caracteres de 0 a 255). */
  function winAnsi(txt) {
    let s = '';
    for (const ch of String(txt ?? '')) {
      if (TROCA[ch] !== undefined) { s += TROCA[ch]; continue; }
      const c = ch.codePointAt(0);
      if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) s += ch;
      else if (WIN[ch]) s += String.fromCharCode(WIN[ch]);
      else if (c === 10) s += ' ';
      else { const b = ch.normalize('NFD')[0]; s += b && b.charCodeAt(0) >= 32 && b.charCodeAt(0) < 127 ? b : '?'; }
    }
    return s;
  }
  function larguraByte(c, negrito) {
    const t = negrito ? L_NEG : L_REG;
    if (c >= 32 && c <= 126) return t[c - 32];
    if (EXTRA[c]) return negrito && (c === 0x91 || c === 0x92) ? 278 : negrito && (c === 0x93 || c === 0x94) ? 500 : EXTRA[c];
    const base = String.fromCharCode(c).normalize('NFD').charCodeAt(0);
    return base >= 32 && base <= 126 ? t[base - 32] : 556;
  }
  /** Largura do texto em pontos. */
  function largura(txt, tam, negrito) {
    const s = winAnsi(txt);
    let w = 0;
    for (let i = 0; i < s.length; i++) w += larguraByte(s.charCodeAt(i), negrito);
    return w * tam / 1000;
  }
  /** Quebra em linhas que cabem em `max` pontos (respeita as quebras de linha do texto). */
  function quebrar(txt, max, tam, negrito) {
    const linhas = [];
    String(txt ?? '').replace(/\r/g, '').split('\n').forEach(par => {
      const palavras = par.split(/ +/).filter(p => p !== '');
      if (!palavras.length) { linhas.push(''); return; }
      let atual = '';
      palavras.forEach(p => {
        const tenta = atual ? atual + ' ' + p : p;
        if (largura(tenta, tam, negrito) <= max) { atual = tenta; return; }
        if (atual) linhas.push(atual);
        // palavra maior que a linha: corta em pedaços
        while (largura(p, tam, negrito) > max) {
          let n = p.length;
          while (n > 1 && largura(p.slice(0, n), tam, negrito) > max) n--;
          linhas.push(p.slice(0, n));
          p = p.slice(n);
        }
        atual = p;
      });
      linhas.push(atual);
    });
    return linhas;
  }

  const num = n => { const r = Math.round(n * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
  const cor = hex => { const h = String(hex).replace('#', ''); return [0, 2, 4].map(i => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(' '); };
  const textoPdf = s => '(' + winAnsi(s).replace(/[\\()]/g, m => '\\' + m) + ')';
  const K = 0.5523;

  class Doc {
    constructor(opcoes = {}) {
      [this.W, this.H] = opcoes.tamanho || A4;
      this.paginas = [];
      this.imagens = [];
      this.info = opcoes.info || {};
      this.novaPagina();
    }
    novaPagina() { this.pag = { ops: [] }; this.paginas.push(this.pag); return this.paginas.length; }
    irPara(n) { this.pag = this.paginas[n - 1]; }
    op(s) { this.pag.ops.push(s); }
    y(v) { return num(this.H - v); }
    estilo(o) {
      let s = '';
      if (o.preench) s += cor(o.preench) + ' rg ';
      if (o.borda) s += cor(o.borda) + ' RG ' + num(o.espessura ?? 0.5) + ' w ';
      if (o.tracejado) s += '[' + o.tracejado.join(' ') + '] 0 d ';
      return s;
    }
    pintar(o, parOuImpar) { return o.preench && o.borda ? (parOuImpar ? 'B*' : 'B') : o.preench ? (parOuImpar ? 'f*' : 'f') : 'S'; }

    /** Texto com a linha de base em y. alinhar: esq | centro | dir. */
    texto(x, y, txt, o = {}) {
      const tam = o.tam || 10, neg = !!o.negrito;
      let px = x;
      if (o.alinhar === 'centro') px = x - largura(txt, tam, neg) / 2;
      if (o.alinhar === 'dir') px = x - largura(txt, tam, neg);
      this.op(`BT ${cor(o.cor || '#1d2433')} rg /${neg ? 'F2' : 'F1'} ${num(tam)} Tf 1 0 0 1 ${num(px)} ${this.y(y)} Tm ${textoPdf(txt)} Tj ET`);
    }
    /** Parágrafo quebrado em linhas; devolve a altura usada. */
    paragrafo(x, y, txt, max, o = {}) {
      const tam = o.tam || 10, entre = o.entrelinha || tam * 1.35;
      const linhas = quebrar(txt, max, tam, o.negrito);
      linhas.forEach((l, i) => this.texto(x, y + tam + i * entre, l, o));
      return linhas.length * entre;
    }
    retangulo(x, y, w, h, o = {}) {
      const r = o.raio || 0;
      if (!r) { this.op(`q ${this.estilo(o)}${num(x)} ${this.y(y + h)} ${num(w)} ${num(h)} re ${this.pintar(o)} Q`); return; }
      const k = r * K, a = x, b = y, c = x + w, d = y + h;
      const Y = v => this.y(v), N = num;
      this.op(`q ${this.estilo(o)}${N(a + r)} ${Y(b)} m ${N(c - r)} ${Y(b)} l ${N(c - r + k)} ${Y(b)} ${N(c)} ${Y(b + r - k)} ${N(c)} ${Y(b + r)} c ` +
        `${N(c)} ${Y(d - r)} l ${N(c)} ${Y(d - r + k)} ${N(c - r + k)} ${Y(d)} ${N(c - r)} ${Y(d)} c ${N(a + r)} ${Y(d)} l ` +
        `${N(a + r - k)} ${Y(d)} ${N(a)} ${Y(d - r + k)} ${N(a)} ${Y(d - r)} c ${N(a)} ${Y(b + r)} l ${N(a)} ${Y(b + r - k)} ${N(a + r - k)} ${Y(b)} ${N(a + r)} ${Y(b)} c h ${this.pintar(o)} Q`);
    }
    linha(x1, y1, x2, y2, o = {}) {
      this.op(`q ${this.estilo({ borda: o.cor || '#c9d1dc', espessura: o.espessura, tracejado: o.tracejado })}${num(x1)} ${this.y(y1)} m ${num(x2)} ${this.y(y2)} l S Q`);
    }
    /** Polígonos: lista de anéis [[x, y], ...]; buracos ficam vazados (par ou ímpar). */
    poligono(aneis, o = {}) {
      const d = aneis.filter(a => a.length > 2).map(a => a.map(([x, y], i) => `${num(x)} ${this.y(y)} ${i ? 'l' : 'm'}`).join(' ') + ' h').join(' ');
      if (d) this.op(`q 1 j ${this.estilo(o)}${d} ${this.pintar(o, true)} Q`);
    }
    circulo(cx, cy, r, o = {}) {
      const k = r * K, Y = v => this.y(v), N = num;
      this.op(`q ${this.estilo(o)}${N(cx + r)} ${Y(cy)} m ${N(cx + r)} ${Y(cy + k)} ${N(cx + k)} ${Y(cy + r)} ${N(cx)} ${Y(cy + r)} c ` +
        `${N(cx - k)} ${Y(cy + r)} ${N(cx - r)} ${Y(cy + k)} ${N(cx - r)} ${Y(cy)} c ${N(cx - r)} ${Y(cy - k)} ${N(cx - k)} ${Y(cy - r)} ${N(cx)} ${Y(cy - r)} c ` +
        `${N(cx + k)} ${Y(cy - r)} ${N(cx + r)} ${Y(cy - k)} ${N(cx + r)} ${Y(cy)} c h ${this.pintar(o)} Q`);
    }
    /** Registra um JPEG (bytes) e devolve o nome para usar em imagem(). */
    jpeg(bytes, largPx, altPx) {
      const nome = 'Im' + (this.imagens.length + 1);
      this.imagens.push({ nome, bytes, w: largPx, h: altPx });
      return nome;
    }
    imagem(nome, x, y, w, h) { this.op(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${this.y(y + h)} cm /${nome} Do Q`); }

    /** Monta o arquivo. Devolve Uint8Array. */
    async gerar() {
      const partes = [];
      let pos = 0;
      const offs = [];
      const bytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
      const add = x => { const b = typeof x === 'string' ? bytes(x) : x; partes.push(b); pos += b.length; };
      const obj = (n, ...corpo) => { offs[n] = pos; add(n + ' 0 obj\n'); corpo.forEach(add); add('\nendobj\n'); };
      const comprimir = async s => {
        const b = bytes(s);
        if (typeof CompressionStream === 'undefined') return { b, filtro: '' };
        const z = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
        return { b: z, filtro: ' /Filter /FlateDecode' };
      };
      const nImg = this.imagens.length, nPag = this.paginas.length;
      const primeiraImg = 6, primeiraPag = primeiraImg + nImg;
      add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, `<< /Type /Pages /Count ${nPag} /Kids [${this.paginas.map((_, i) => (primeiraPag + 2 * i + 1) + ' 0 R').join(' ')}] >>`);
      obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const d = new Date(), p2 = n => String(n).padStart(2, '0');
      const data = `D:${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
      obj(5, `<< /Producer (pipePRO) /Creator (pipePRO) /CreationDate (${data})${this.info.titulo ? ' /Title ' + textoPdf(this.info.titulo) : ''}${this.info.autor ? ' /Author ' + textoPdf(this.info.autor) : ''} >>`);
      this.imagens.forEach((im, i) => {
        obj(primeiraImg + i, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`, im.bytes, '\nendstream');
      });
      const xobj = nImg ? ` /XObject << ${this.imagens.map((im, i) => `/${im.nome} ${primeiraImg + i} 0 R`).join(' ')} >>` : '';
      for (let i = 0; i < nPag; i++) {
        const c = await comprimir(this.paginas[i].ops.join('\n'));
        const nc = primeiraPag + 2 * i;
        obj(nc, `<< /Length ${c.b.length}${c.filtro} >>\nstream\n`, c.b, '\nendstream');
        obj(nc + 1, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(this.W)} ${num(this.H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${nc} 0 R >>`);
      }
      const total = primeiraPag + 2 * nPag;
      const xref = pos;
      let tab = `xref\n0 ${total}\n0000000000 65535 f \n`;
      for (let n = 1; n < total; n++) tab += String(offs[n]).padStart(10, '0') + ' 00000 n \n';
      add(tab + `trailer\n<< /Size ${total} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      const out = new Uint8Array(pos);
      let o = 0;
      partes.forEach(b => { out.set(b, o); o += b.length; });
      return out;
    }
  }

  return { Doc, largura, quebrar, winAnsi, A4 };
})();
if (typeof module !== 'undefined') module.exports = PipePdf;
