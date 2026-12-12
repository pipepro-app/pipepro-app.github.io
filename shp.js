/*
 * Pipe Pro · leitura de shapefile (.zip) no próprio aparelho, sem bibliotecas e sem sinal.
 * Lê .zip (stored/deflate), .shp (polígonos), .dbf (atributos), .prj (projeção) e .cpg (codificação).
 * Converte UTM/Transversa de Mercator e graus para latitude/longitude em SIRGAS 2000 (= WGS 84 na prática do campo),
 * corrigindo o datum de SAD 69 e Córrego Alegre. Também calcula área, simplifica contornos e remonta um .zip enxuto.
 */
(function (raiz) {
  'use strict';

  // ---------------------------------------------------------------- zip
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  /** Lista as entradas do .zip. Cada entrada sabe se descompactar sob demanda (ler). */
  function abrirZip(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let fim = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (u32(b, i) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw erro('zip_invalido', 'O arquivo não é um .zip válido.');
    const total = u16(b, fim + 10);
    let p = u32(b, fim + 16);
    if (p === 0xffffffff) throw erro('zip64', 'Este .zip é grande demais (ZIP64). Compacte só os arquivos do shapefile.');
    const entradas = [];
    for (let k = 0; k < total; k++) {
      if (u32(b, p) !== 0x02014b50) throw erro('zip_invalido', 'O índice do .zip está corrompido.');
      const flag = u16(b, p + 8), metodo = u16(b, p + 10);
      const comp = u32(b, p + 20), tam = u32(b, p + 24);
      const nn = u16(b, p + 28), ne = u16(b, p + 30), nc = u16(b, p + 32);
      const local = u32(b, p + 42);
      const nomeBytes = b.subarray(p + 46, p + 46 + nn);
      const nome = new TextDecoder(flag & 0x800 ? 'utf-8' : 'windows-1252').decode(nomeBytes);
      p += 46 + nn + ne + nc;
      if (nome.endsWith('/')) continue;
      entradas.push({
        nome, metodo, tam, comp,
        ler: async function () {
          const ini = local + 30 + u16(b, local + 26) + u16(b, local + 28);
          const dados = b.subarray(ini, ini + comp);
          if (metodo === 0) return dados;
          if (metodo !== 8) throw erro('zip_metodo', 'O .zip usa uma compressão que o app não lê (' + metodo + '). Compacte de novo pelo Windows ou celular.');
          return inflar(dados);
        }
      });
    }
    return entradas;
  }

  async function inflar(dados) {
    if (typeof DecompressionStream === 'undefined') throw erro('navegador_antigo', 'Este navegador não abre .zip. Atualize o Chrome/Safari do celular.');
    const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  async function deflar(dados) {
    if (typeof CompressionStream === 'undefined') return null;
    const s = new Blob([dados]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  /** Monta um .zip com os arquivos dados ([{nome, dados}]), comprimindo quando o navegador permite. */
  async function montarZip(arquivos) {
    const partes = [], central = [];
    let pos = 0;
    const enc = new TextEncoder();
    for (const a of arquivos) {
      const nome = enc.encode(a.nome);
      const crc = crc32(a.dados);
      const z = await deflar(a.dados);
      const usa = z && z.length < a.dados.length;
      const corpo = usa ? z : a.dados, metodo = usa ? 8 : 0;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, metodo, true);
      h.setUint32(14, crc, true); h.setUint32(18, corpo.length, true); h.setUint32(22, a.dados.length, true); h.setUint16(26, nome.length, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, metodo, true);
      c.setUint32(16, crc, true); c.setUint32(20, corpo.length, true); c.setUint32(24, a.dados.length, true); c.setUint16(28, nome.length, true); c.setUint32(42, pos, true);
      partes.push(new Uint8Array(h.buffer), nome, corpo);
      central.push(new Uint8Array(c.buffer), nome);
      pos += 30 + nome.length + corpo.length;
    }
    const tamCentral = central.reduce((s, x) => s + x.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, arquivos.length, true); e.setUint16(10, arquivos.length, true);
    e.setUint32(12, tamCentral, true); e.setUint32(16, pos, true);
    const todas = partes.concat(central, [new Uint8Array(e.buffer)]);
    const out = new Uint8Array(todas.reduce((s, x) => s + x.length, 0));
    let o = 0; todas.forEach(x => { out.set(x, o); o += x.length; });
    return out;
  }

  // ---------------------------------------------------------------- camadas
  const TIPOS = { 1: 'ponto', 3: 'linha', 5: 'poligono', 8: 'pontos', 11: 'ponto', 13: 'linha', 15: 'poligono', 18: 'pontos', 21: 'ponto', 23: 'linha', 25: 'poligono', 28: 'pontos' };

  /**
   * Agrupa as entradas do .zip em camadas (um .shp com seus irmãos .dbf/.prj/.cpg/.shx).
   * Camadas com o mesmo nome em pastas diferentes (ex.: Boundary.shp do AgGPS, uma pasta por talhão) viram um grupo só.
   */
  async function listarCamadas(entradas) {
    const porBase = {};
    entradas.forEach(e => {
      const m = e.nome.match(/^(.*)\.(shp|shx|dbf|prj|cpg)$/i);
      if (!m || /(^|\/)__MACOSX\//.test(e.nome)) return;
      const base = m[1];
      (porBase[base] = porBase[base] || {})[m[2].toLowerCase()] = e;
    });
    const camadas = [];
    for (const base of Object.keys(porBase)) {
      const a = porBase[base];
      if (!a.shp) continue;
      const cab = await a.shp.ler();
      if (cab.length < 100) continue;
      const tipo = new DataView(cab.buffer, cab.byteOffset, 100).getInt32(32, true);
      const partes = base.split('/');
      camadas.push({ base, nome: partes[partes.length - 1], pasta: partes.length > 1 ? partes[partes.length - 2] : '', tipo: TIPOS[tipo] || 'outro', arquivos: a, shp: cab });
    }
    const grupos = {};
    camadas.forEach(c => { const k = c.tipo + '|' + c.nome.toLowerCase(); (grupos[k] = grupos[k] || { nome: c.nome, tipo: c.tipo, camadas: [] }).camadas.push(c); });
    return Object.values(grupos).sort((x, y) => (y.tipo === 'poligono') - (x.tipo === 'poligono') || sugestao(y) - sugestao(x) || x.nome.localeCompare(y.nome));
  }
  // camadas com cara de talhão vêm primeiro
  const sugestao = g => /talh|parcel|bound|limite|plantio|gleba|quadra|lote|area|área|field/i.test(g.nome) ? 1 : 0;

  // ---------------------------------------------------------------- shp
  /** Lê os polígonos de um .shp: devolve, por registro, a lista de anéis em coordenadas do arquivo. */
  function lerShp(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const out = [];
    let p = 100;
    while (p + 8 <= b.length) {
      const tam = v.getInt32(p + 4, false) * 2;
      const ini = p + 8;
      p = ini + tam;
      if (tam < 4 || p > b.length) break;
      const tipo = v.getInt32(ini, true);
      if (tipo === 0) { out.push(null); continue; }
      if (TIPOS[tipo] !== 'poligono') { out.push(null); continue; }
      const nPartes = v.getInt32(ini + 36, true), nPontos = v.getInt32(ini + 40, true);
      const partes = [];
      for (let i = 0; i < nPartes; i++) partes.push(v.getInt32(ini + 44 + i * 4, true));
      const base = ini + 44 + nPartes * 4;
      const aneis = [];
      for (let i = 0; i < nPartes; i++) {
        const a = partes[i], z = i + 1 < nPartes ? partes[i + 1] : nPontos;
        const anel = [];
        for (let k = a; k < z; k++) anel.push([v.getFloat64(base + k * 16, true), v.getFloat64(base + k * 16 + 8, true)]);
        if (anel.length >= 4) aneis.push(anel);
      }
      out.push(aneis.length ? aneis : null);
    }
    return out;
  }

  // ---------------------------------------------------------------- dbf
  function lerDbf(b, cpg) {
    if (!b || b.length < 32) return { campos: [], linhas: [] };
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const n = v.getUint32(4, true), cab = v.getUint16(8, true), tamReg = v.getUint16(10, true);
    const campos = [];
    for (let p = 32; p + 32 <= cab && b[p] !== 0x0d; p += 32) {
      let k = 0; while (k < 11 && b[p + k]) k++;
      campos.push({ bytes: b.subarray(p, p + k), tipo: String.fromCharCode(b[p + 11]), tam: b[p + 16], dec: b[p + 17] });
    }
    const corpo = b.subarray(cab, Math.min(b.length, cab + n * tamReg));
    let dec = decodificador(cpg, b[29]);
    if (dec === 'auto') { try { new TextDecoder('utf-8', { fatal: true }).decode(corpo); dec = 'utf-8'; } catch (e) { dec = 'windows-1252'; } }
    const td = new TextDecoder(dec);
    campos.forEach(c => { c.nome = td.decode(c.bytes).trim(); });
    const linhas = [];
    for (let r = 0; r < n; r++) {
      const ini = cab + r * tamReg;
      if (ini + tamReg > b.length) break;
      const o = {};
      let p = ini + 1;
      campos.forEach(c => {
        const t = td.decode(b.subarray(p, p + c.tam)).replace(/\0/g, '').trim();
        p += c.tam;
        if (c.tipo === 'N' || c.tipo === 'F') { const x = Number(t.replace(',', '.')); o[c.nome] = t === '' || isNaN(x) ? null : x; }
        else if (c.tipo === 'L') o[c.nome] = /^[YyTtSs]/.test(t) ? true : /^[NnFf]/.test(t) ? false : null;
        else if (c.tipo === 'D') o[c.nome] = /^\d{8}$/.test(t) ? t.slice(0, 4) + '-' + t.slice(4, 6) + '-' + t.slice(6) : t;
        else o[c.nome] = t;
      });
      linhas.push(b[ini] === 0x2a ? null : o); // '*' = apagado
    }
    return { campos: campos.map(c => c.nome), linhas };
  }
  function decodificador(cpg, ldid) {
    const c = String(cpg || '').trim().toLowerCase();
    if (/utf-?8/.test(c)) return 'utf-8';
    if (/1252|8859-?1|latin/.test(c)) return 'windows-1252';
    if (/850|437/.test(c)) return 'windows-1252';
    if (ldid === 0x57 || ldid === 0x03) return 'windows-1252';
    return 'auto';
  }

  // ---------------------------------------------------------------- projeção
  const ELIPS = {
    GRS80: [6378137, 298.257222101], WGS84: [6378137, 298.257223563],
    SAD69: [6378160, 298.25], INTL1924: [6378388, 297]
  };
  // Parâmetros de transformação para SIRGAS 2000 (IBGE, R.PR 1/2005): dX, dY, dZ em metros
  const DATUNS = {
    SIRGAS2000: { elips: 'GRS80', d: [0, 0, 0], nome: 'SIRGAS 2000' },
    WGS84: { elips: 'WGS84', d: [0, 0, 0], nome: 'WGS 84' },
    SAD69: { elips: 'SAD69', d: [-67.35, 3.88, -38.22], nome: 'SAD 69' },
    CORREGO: { elips: 'INTL1924', d: [-205.57, 168.77, -4.12], nome: 'Córrego Alegre' }
  };

  function datumDoTexto(t) {
    t = String(t || '').toUpperCase();
    if (/SIRGAS/.test(t)) return 'SIRGAS2000';
    if (/SAD[ _]?(19)?69|SOUTH_AMERICAN_19?69|SOUTH AMERICAN 19?69/.test(t)) return 'SAD69';
    if (/CORREGO|CÓRREGO/.test(t)) return 'CORREGO';
    return 'WGS84';
  }

  /**
   * Descobre a projeção pelo .prj; sem .prj, pelos números (graus ou não).
   * Devolve {tipo:'geo'|'tm'|'pedir', datum, nome, ...parâmetros}.
   */
  function detectarProjecao(prj, bbox) {
    const t = String(prj || '');
    if (!t.trim()) {
      const graus = bbox && Math.abs(bbox[0]) <= 180 && Math.abs(bbox[2]) <= 180 && Math.abs(bbox[1]) <= 90 && Math.abs(bbox[3]) <= 90;
      return graus ? { tipo: 'geo', datum: 'WGS84', nome: 'Sem .prj: coordenadas em graus (WGS 84)', semPrj: true }
        : { tipo: 'pedir', datum: 'SIRGAS2000', nome: 'Sem .prj: escolha o fuso UTM', semPrj: true };
    }
    const datum = datumDoTexto((t.match(/DATUM\["([^"]+)"/i) || [])[1] || t);
    const sph = t.match(/SPHEROID\["[^"]*",\s*([\d.]+),\s*([\d.]+)/i);
    const elipsoide = sph ? [Number(sph[1]), Number(sph[2])] : ELIPS[DATUNS[datum].elips];
    if (!/^\s*PROJCS|^\s*PROJCRS/i.test(t)) return { tipo: 'geo', datum, elipsoide, nome: nomeProj(t) || DATUNS[datum].nome + ' (graus)' };
    const proj = (t.match(/PROJECTION\["([^"]+)"/i) || [])[1] || '';
    if (!/transverse_mercator|transverse mercator/i.test(proj)) {
      throw erro('projecao', 'Projeção "' + (proj || nomeProj(t)) + '" ainda não é lida pelo app. Exporte o shapefile em SIRGAS 2000 UTM ou em graus (EPSG 4674/4326).');
    }
    const par = n => { const m = t.match(new RegExp('PARAMETER\\["' + n + '",\\s*(-?[\\d.eE+-]+)', 'i')); return m ? Number(m[1]) : null; };
    const unid = (t.match(/UNIT\["[^"]*",\s*([\d.]+)\]\s*(,\s*AXIS[^\]]*\]\s*)*(,\s*AUTHORITY[^\]]*\]\s*)?\]\s*$/i) || [])[1];
    return {
      tipo: 'tm', datum, elipsoide, nome: nomeProj(t),
      lon0: par('central_meridian') ?? par('longitude_of_center') ?? 0,
      lat0: par('latitude_of_origin') ?? 0,
      k0: par('scale_factor') ?? 1,
      fe: par('false_easting') ?? 0,
      fn: par('false_northing') ?? 0,
      metro: unid ? Number(unid) : 1
    };
  }
  const nomeProj = t => ((t.match(/^\s*PROJCS\["([^"]+)"/i) || t.match(/^\s*GEOGCS\["([^"]+)"/i) || [])[1] || '').replace(/_/g, ' ');

  /** Projeção UTM escolhida à mão (quando falta o .prj). */
  function projecaoUtm(fuso, sul, datum) {
    const d = DATUNS[datum] || DATUNS.SIRGAS2000;
    return { tipo: 'tm', datum: datum || 'SIRGAS2000', elipsoide: ELIPS[d.elips], nome: d.nome + ' / UTM ' + fuso + (sul ? 'S' : 'N') + ' (escolhido)',
      lon0: -183 + 6 * fuso, lat0: 0, k0: 0.9996, fe: 500000, fn: sul ? 10000000 : 0, metro: 1 };
  }

  const RAD = Math.PI / 180;
  /** Função que leva [x, y] do arquivo para [lon, lat] em SIRGAS 2000. */
  function transformador(p) {
    const datum = DATUNS[p.datum] || DATUNS.WGS84;
    const [a, rf] = p.elipsoide || ELIPS[datum.elips];
    const desloca = datum.d.some(Boolean) ? molodensky(a, 1 / rf, datum.d) : null;
    if (p.tipo === 'geo') return desloca ? (c => desloca(c[0], c[1])) : (c => [c[0], c[1]]);
    if (p.tipo !== 'tm') throw erro('projecao', 'Projeção não definida.');
    const inv = tmInversa(a, 1 / rf, p);
    return desloca ? (c => { const g = inv(c[0], c[1]); return desloca(g[0], g[1]); }) : (c => inv(c[0], c[1]));
  }

  // Transversa de Mercator inversa (Snyder, USGS PP 1395, eq. 8-18 a 8-25)
  function tmInversa(a, f, p) {
    const e2 = f * (2 - f), ep2 = e2 / (1 - e2);
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const m = phi => a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * phi - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
      + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi) - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
    const M0 = m(p.lat0 * RAD), lon0 = p.lon0 * RAD, k0 = p.k0, u = p.metro || 1;
    return function (x, y) {
      x = x * u - p.fe; y = y * u - p.fn;
      const M = M0 + y / k0;
      const mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
      const f1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
        + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
      const s = Math.sin(f1), c = Math.cos(f1), tg = Math.tan(f1);
      const C1 = ep2 * c * c, T1 = tg * tg, N1 = a / Math.sqrt(1 - e2 * s * s), R1 = a * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5);
      const D = x / (N1 * k0);
      const lat = f1 - (N1 * tg / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24
        + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
      const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c;
      return [lon / RAD, lat / RAD];
    };
  }

  // Mudança de datum por 3 parâmetros, via coordenadas geocêntricas
  function molodensky(a1, f1, d) {
    const [a2, rf2] = ELIPS.GRS80, f2 = 1 / rf2;
    const e21 = f1 * (2 - f1), e22 = f2 * (2 - f2);
    return function (lon, lat) {
      const la = lat * RAD, lo = lon * RAD;
      const N = a1 / Math.sqrt(1 - e21 * Math.sin(la) ** 2);
      const X = N * Math.cos(la) * Math.cos(lo) + d[0], Y = N * Math.cos(la) * Math.sin(lo) + d[1], Z = N * (1 - e21) * Math.sin(la) + d[2];
      const p = Math.hypot(X, Y);
      let lat2 = Math.atan2(Z, p * (1 - e22));
      for (let i = 0; i < 6; i++) { const N2 = a2 / Math.sqrt(1 - e22 * Math.sin(lat2) ** 2); lat2 = Math.atan2(Z + e22 * N2 * Math.sin(lat2), p); }
      return [Math.atan2(Y, X) / RAD, lat2 / RAD];
    };
  }

  // ---------------------------------------------------------------- geometria
  const areaAssinada = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return s / 2; };
  function dentroAnel(pt, r) {
    let d = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }

  /** Anéis do shapefile (externos no sentido horário) → lista de polígonos [externo, ...buracos]. */
  function montarPoligonos(aneis) {
    const ext = [], bur = [];
    aneis.forEach(r => (areaAssinada(r) < 0 ? ext : bur).push(r)); // com a fórmula acima, horário (externo no shapefile) dá área negativa
    if (!ext.length) return bur.map(r => [r]); // arquivo com orientação trocada: trata todos como externos
    const pols = ext.map(r => [r]);
    bur.forEach(h => {
      const dono = pols.find(p => dentroAnel(h[0], p[0]));
      if (dono) dono.push(h); else pols.push([h]);
    });
    return pols;
  }

  // Plano local em metros, centrado na fazenda (erro desprezível na escala de uma propriedade)
  function planoLocal(lat0) {
    const a = 6378137, e2 = 0.00669438002290, s = Math.sin(lat0 * RAD);
    const N = a / Math.sqrt(1 - e2 * s * s), M = a * (1 - e2) / Math.pow(1 - e2 * s * s, 1.5);
    const kx = N * Math.cos(lat0 * RAD) * RAD, ky = M * RAD;
    return { ida: c => [c[0] * kx, c[1] * ky], volta: c => [c[0] / kx, c[1] / ky] };
  }

  function areaHa(pols, plano) {
    let s = 0;
    pols.forEach(p => p.forEach((r, i) => { const v = Math.abs(areaAssinada(r.map(plano.ida))); s += i ? -v : v; }));
    return s / 10000;
  }

  // Douglas-Peucker em metros
  function simplificar(anel, tol) {
    if (anel.length <= 5) return anel;
    const manter = new Uint8Array(anel.length); manter[0] = manter[anel.length - 1] = 1;
    const pilha = [[0, anel.length - 1]];
    while (pilha.length) {
      const [i, j] = pilha.pop();
      const [x1, y1] = anel[i], [x2, y2] = anel[j];
      const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
      let maior = -1, k = -1;
      for (let m = i + 1; m < j; m++) {
        const [x, y] = anel[m];
        let d;
        if (L === 0) d = (x - x1) ** 2 + (y - y1) ** 2;
        else { const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)); d = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2; }
        if (d > maior) { maior = d; k = m; }
      }
      if (maior > tol * tol) { manter[k] = 1; pilha.push([i, k], [k, j]); }
    }
    const r = anel.filter((_, i) => manter[i]);
    return r.length >= 4 ? r : anel;
  }

  /** Ponto para o rótulo: dentro do polígono, no meio da faixa mais larga da linha que passa pelo centro. */
  function pontoInterno(anel) {
    let ymin = Infinity, ymax = -Infinity;
    anel.forEach(c => { ymin = Math.min(ymin, c[1]); ymax = Math.max(ymax, c[1]); });
    let melhor = null, largura = -1;
    [0.5, 0.4, 0.6, 0.3, 0.7].forEach(f => {
      const y = ymin + (ymax - ymin) * f, xs = [];
      for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
        const [xi, yi] = anel[i], [xj, yj] = anel[j];
        if ((yi > y) !== (yj > y)) xs.push(xi + (y - yi) * (xj - xi) / (yj - yi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > largura) { largura = xs[k + 1] - xs[k]; melhor = [(xs[k] + xs[k + 1]) / 2, y]; }
    });
    return melhor || anel[0];
  }

  const arred = n => Math.round(n * 1e6) / 1e6;

  /**
   * Converte os polígonos de um registro (em lon/lat) para GeoJSON compacto, simplificado até caber em `limite` caracteres.
   */
  function geometria(pols, plano, limite) {
    let tol = 0.3, txt = '';
    for (let tent = 0; tent < 12; tent++) {
      const coords = pols.map(p => p.map(r => {
        const s = simplificar(r.map(plano.ida), tol).map(plano.volta).map(c => [arred(c[0]), arred(c[1])]);
        s[s.length - 1] = s[0].slice();
        return s.reverse(); // GeoJSON: externo anti-horário
      }));
      const g = coords.length === 1 ? { type: 'Polygon', coordinates: coords[0] } : { type: 'MultiPolygon', coordinates: coords };
      txt = JSON.stringify(g);
      if (txt.length <= limite) return { contorno: txt, tolerancia: tol };
      tol *= 2;
    }
    throw erro('contorno_grande', 'Um talhão tem contorno grande demais mesmo simplificado.');
  }

  /**
   * Lê um grupo de camadas e devolve os talhões prontos (lon/lat, área, contorno).
   * opcoes: {projecao (de detectarProjecao/projecaoUtm), campoNome, campoCultura}
   */
  async function lerGrupo(grupo, opcoes) {
    const feicoes = [];
    let bbox = [Infinity, Infinity, -Infinity, -Infinity], prj = '', campos = new Set();
    for (const c of grupo.camadas) {
      const shp = c.shp;
      const cpg = c.arquivos.cpg ? new TextDecoder().decode(await c.arquivos.cpg.ler()) : '';
      const dbf = c.arquivos.dbf ? lerDbf(await c.arquivos.dbf.ler(), cpg) : { campos: [], linhas: [] };
      if (!prj && c.arquivos.prj) prj = new TextDecoder().decode(await c.arquivos.prj.ler());
      dbf.campos.forEach(x => campos.add(x));
      lerShp(shp).forEach((aneis, i) => {
        if (!aneis || dbf.linhas[i] === null) return;
        aneis.forEach(r => r.forEach(([x, y]) => { bbox = [Math.min(bbox[0], x), Math.min(bbox[1], y), Math.max(bbox[2], x), Math.max(bbox[3], y)]; }));
        feicoes.push({ aneis, atributos: dbf.linhas[i] || {}, pasta: c.pasta, indice: feicoes.length + 1 });
      });
    }
    return { feicoes, bbox, prj, campos: [...campos], multiplas: grupo.camadas.length > 1 };
  }

  function montarTalhoes(lido, opcoes) {
    const tr = transformador(opcoes.projecao);
    const convertidos = lido.feicoes.map(f => ({ ...f, pols: montarPoligonos(f.aneis.map(r => r.map(tr))) }));
    const todos = convertidos.flatMap(f => f.pols.flatMap(p => p[0]));
    if (!todos.length) throw erro('sem_poligonos', 'A camada não tem polígonos.');
    const lats = todos.map(c => c[1]), lons = todos.map(c => c[0]);
    const caixa = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    if (caixa[0] < -180 || caixa[2] > 180 || caixa[1] < -90 || caixa[3] > 90 || !caixa.every(isFinite)) {
      throw erro('coordenadas', 'As coordenadas não fazem sentido com esta projeção. Confira o fuso UTM ou o .prj.');
    }
    const plano = planoLocal((caixa[1] + caixa[3]) / 2);
    const nomes = {};
    const talhoes = convertidos.map((f, i) => {
      let nome = opcoes.campoNome === '__pasta' ? f.pasta : opcoes.campoNome === '__numero' || !opcoes.campoNome ? '' : f.atributos[opcoes.campoNome];
      nome = String(nome ?? '').trim() || 'Talhão ' + (i + 1);
      nomes[nome] = (nomes[nome] || 0) + 1;
      const maior = f.pols.reduce((m, p) => Math.abs(areaAssinada(p[0].map(plano.ida))) > Math.abs(areaAssinada(m[0].map(plano.ida))) ? p : m, f.pols[0]);
      const centro = plano.volta(pontoInterno(maior[0].map(plano.ida)));
      const g = geometria(f.pols, plano, opcoes.limite || 45000);
      return {
        nome: nome.slice(0, 80),
        cultura: opcoes.campoCultura ? String(f.atributos[opcoes.campoCultura] ?? '').trim().slice(0, 40) : '',
        area_ha: Math.round(areaHa(f.pols, plano) * 100) / 100,
        lat: arred(centro[1]), lng: arred(centro[0]),
        contorno: g.contorno,
        atributos: f.atributos
      };
    });
    // nomes repetidos ganham sufixo, para o agrônomo saber qual é qual
    const vistos = {};
    talhoes.forEach(t => { if (nomes[t.nome] > 1) { vistos[t.nome] = (vistos[t.nome] || 0) + 1; t.nome = (t.nome + ' (' + vistos[t.nome] + ')').slice(0, 80); } });
    return { talhoes, caixa, area_total: Math.round(talhoes.reduce((s, t) => s + t.area_ha, 0) * 100) / 100 };
  }

  /** Sugere o campo do nome: o primeiro que parece nome de talhão e varia entre os registros. */
  function sugerirCampo(lido, re) {
    const distintos = c => new Set(lido.feicoes.map(f => String(f.atributos[c] ?? '').trim()).filter(Boolean)).size;
    let melhor = '', n = Math.min(1, lido.feicoes.length - 1);
    lido.campos.forEach(c => { if (re.test(c)) { const d = distintos(c); if (d > n) { melhor = c; n = d; } } });
    return melhor;
  }
  const RE_NOME = /^(talh|nome|name|descr|parcel|gleba|quadra|lote|bloco|field|id_?talh)/i;
  const RE_CULT = /cult|crop|safra/i;

  /** Ponto (lon, lat) dentro de um contorno GeoJSON? (usado para achar o talhão pelo GPS) */
  function pontoNoContorno(lon, lat, g) {
    const pols = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return pols.some(p => dentroAnel([lon, lat], p[0]) && !p.slice(1).some(h => dentroAnel([lon, lat], h)));
  }

  function erro(codigo, msg) { const e = new Error(msg); e.codigo = codigo; return e; }

  raiz.PipeShp = {
    abrirZip, listarCamadas, lerShp, lerDbf, detectarProjecao, projecaoUtm, transformador, lerGrupo, montarTalhoes,
    sugerirCampo, RE_NOME, RE_CULT, pontoNoContorno, montarZip, crc32, areaHa, planoLocal, DATUNS
  };
})(typeof window !== 'undefined' ? window : globalThis);
