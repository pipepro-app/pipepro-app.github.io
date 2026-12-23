{
'use strict';
// ---------- estado guardado no aparelho ----------
const guardar = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
const pegar = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : JSON.parse(v); } catch (e) { return padrao; } };

const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
// Endereço do App da Web publicado (Apps Script "Pipe Pro API", implantação de 11/12/2026).
// Ao criar uma implantação NOVA o endereço muda; ao editar a existente ("Gerenciar implantações" > lápis > Nova versão) ele continua o mesmo.
const API_PUBLICADA = 'https://script.google.com/macros/s/AKfycbyB1m-yuLdxI7Bszkbej-3gBXykCKzyH4bB0q09Aj89yQALcfHZxkqtTvucsMQqFYXmvA/exec';
let api = pegar('pp_api', '') || (local ? '/api' : API_PUBLICADA);
let sess = pegar('pp_sessao', null);
if (sess?.usuario && 'crea' in sess.usuario) { delete sess.usuario.crea; guardar('pp_sessao', sess); } // CREA saiu do app (0.7.1)
let fila = [];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = n => String(n).padStart(2, '0');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const aparelho = () => (navigator.userAgentData?.platform || navigator.platform || '') + ' · ' + (navigator.userAgent.match(/(Android [\d.]+|iPhone OS [\d_]+|Windows NT [\d.]+|Mac OS X [\d_]+)/)?.[0] || 'navegador');

// ---------- chamada à API (Apps Script) ----------
class ErroApi extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }
async function chamar(acao, dados = {}, urlTeste) {
  let r;
  try {
    r = await fetch(urlTeste || api, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ acao, token: sess?.token, ...dados }),
      redirect: 'follow'
    });
  } catch (e) {
    throw new ErroApi('sem_rede', 'Sem conexão com o servidor.');
  }
  let j;
  try { j = await r.json(); } catch (e) { throw new ErroApi('resposta_invalida', 'O servidor respondeu algo inesperado. Confira o endereço da API.'); }
  if (!j.ok) {
    if (j.erro === 'sessao_invalida') { encerrar(j.mensagem); }
    throw new ErroApi(j.erro, j.mensagem || 'Erro.');
  }
  return j;
}

// ---------- telas ----------
function mostrar(id) {
  document.querySelectorAll('.tela').forEach(t => { t.hidden = t.id !== id; });
  if (id !== 'tela-cal' && id !== 'tela-obs') pararGps();
  const foco = { 'tela-login': 'login-email', 'tela-primeiro': 'pa-email', 'tela-cadastro': 'cad-nome', 'tela-config': 'cfg-url' }[id];
  if (foco && !$(foco).value) $(foco).focus();
  Anim.tela(id);
}

function iniciar() {
  if (!api) { mostrar('tela-config'); return; }
  if (sess?.token) { abrirInicio(); return; } // o login não vence: só sai em Sair ou se o servidor recusar
  sess = null; guardar('pp_sessao', null);
  mostrar('tela-login');
}

function encerrar(motivo) {
  sess = null;
  dadosCarregados = false;
  guardar('pp_sessao', null);
  mostrar('tela-login');
  if (motivo) $('msg-login').textContent = motivo;
}

function entrou(r) {
  sess = { token: r.token, expira_em: r.expira_em, usuario: r.usuario };
  guardar('pp_sessao', sess);
  ['login-senha', 'pa-senha', 'pa-senha2', 'cad-senha'].forEach(id => { $(id).value = ''; });
  abrirInicio();
}

async function enviarForm(form, msg, fn) {
  const btn = form.querySelector('button[type=submit]');
  msg.textContent = ''; msg.classList.remove('ok');
  btn.disabled = true;
  try { await fn(); }
  catch (e) { msg.textContent = e.message; }
  finally { btn.disabled = false; }
}

$('f-config').addEventListener('submit', e => {
  e.preventDefault();
  const url = $('cfg-url').value.trim();
  enviarForm(e.target, $('msg-config'), async () => {
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url) && !local) throw new Error('O endereço precisa começar com https://script.google.com/ e terminar em /exec.');
    await chamar('ping', {}, url);
    api = url; guardar('pp_api', url);
    mostrar('tela-login');
  });
});

$('f-login').addEventListener('submit', e => {
  e.preventDefault();
  enviarForm(e.target, $('msg-login'), async () => {
    const email = $('login-email').value.trim();
    const senha = $('login-senha').value;
    if (!email || !senha) throw new Error('Preencha e-mail e senha.');
    try {
      entrou(await chamar('login', { email, senha, aparelho: aparelho() }));
    } catch (x) {
      if (x.codigo === 'primeiro_acesso') { $('pa-email').value = email; mostrar('tela-primeiro'); $('pa-senha').focus(); return; }
      throw x;
    }
  });
});

$('ir-primeiro').addEventListener('click', () => { $('pa-email').value = $('login-email').value; mostrar('tela-primeiro'); });
$('voltar-login').addEventListener('click', () => mostrar('tela-login'));
$('ir-cadastro').addEventListener('click', () => { $('cad-email').value = $('login-email').value; mostrar('tela-cadastro'); });
$('cad-voltar').addEventListener('click', () => { $('login-email').value ||= $('cad-email').value; mostrar('tela-login'); });

$('f-cadastro').addEventListener('submit', e => {
  e.preventDefault();
  enviarForm(e.target, $('msg-cadastro'), async () => {
    const nome = $('cad-nome').value.trim(), email = $('cad-email').value.trim(), senha = $('cad-senha').value;
    if (nome.length < 3) throw new Error('Informe o seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Confira o e-mail.');
    if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    entrou(await chamar('cadastrar', { nome, email, senha, aparelho: aparelho() }));
  });
});

$('f-primeiro').addEventListener('submit', e => {
  e.preventDefault();
  enviarForm(e.target, $('msg-primeiro'), async () => {
    const email = $('pa-email').value.trim();
    const senha = $('pa-senha').value, senha2 = $('pa-senha2').value;
    if (!email) throw new Error('Informe o e-mail.');
    if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    if (senha !== senha2) throw new Error('As duas senhas não são iguais.');
    entrou(await chamar('primeiroAcesso', { email, senha, aparelho: aparelho() }));
  });
});


// modo claro ou escuro: fica guardado neste aparelho (index.html aplica antes de desenhar a página)
function mostrarTema() {
  const claro = document.documentElement.dataset.tema === 'claro';
  $('btn-tema').innerHTML = (claro
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>Escuro'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>Claro');
  $('btn-tema').setAttribute('aria-label', claro ? 'Mudar para o modo escuro' : 'Mudar para o modo claro');
}
$('btn-tema').addEventListener('click', () => {
  const claro = document.documentElement.dataset.tema !== 'claro';
  if (claro) document.documentElement.dataset.tema = 'claro'; else delete document.documentElement.dataset.tema;
  try { localStorage.setItem('pp_tema', claro ? 'claro' : 'escuro'); } catch (e) { /* sem espaço: vale só até fechar */ }
  mostrarTema();
});
mostrarTema();
$('btn-sair').addEventListener('click', async () => {
  if (fila.length && !window.confirm?.('Há ' + fila.length + ' envio(s) ainda não enviados. Se sair agora, eles ficam guardados e sobem quando você entrar de novo neste aparelho. Sair?')) return;
  try { await chamar('sair'); } catch (e) { }
  encerrar();
});

// ---------- dados guardados no aparelho ----------
// Pesos usados para mostrar as notas sem sinal. Os valores da aba Config substituem estes na primeira sincronização.
const CFG_PADRAO = {
  tec_piloto_rtk: 25, tec_piloto_outro: 12, tec_monitor_plantio: 15, tec_corte_secao: 15, tec_taxa_variavel: 15, tec_telemetria: 15, tec_sensores: 15,
  pot_area: 25, pot_produtividade: 25, pot_solo_relevo: 20, pot_frota: 15, pot_abertura: 15,
  faixas_tecnologia: '0:Básico;30:Inicial;55:Intermediário;80:Avançado', faixas_potencial: '0:Baixo;40:Médio;70:Alto',
  tol_rolagem_cm: 2.5, tol_offset_antena_cm: 1, tol_passe_a_passe_cm: 2.5, tol_sementes_m_pct: 5, tol_espac_aceitaveis_pct: 90, tol_adubo_pct: 5
};
let cfg = { ...CFG_PADRAO, ...(pegar('pp_cfg', null) || {}) };
let cfgLida = false;
const BASE_VAZIA = () => ({ produtores: [], fazendas: [], perfis: [], arquivos: [], talhoes: [], culturas: [], equipamentos: [], calibracoes: [], observacoes: [], fotos: [], relatorios: [], visitas: [] });
let base = BASE_VAZIA();
let geo = {}; // contorno de cada talhão (fica no IndexedDB: pode passar do limite do localStorage)
let erros = [];
let prodAtual = null;
let abaAtual = 'dados';

const chaveDados = () => 'pp_dados_' + sess.usuario.id;
const chaveFila = () => 'pp_fila_' + sess.usuario.id;
const chaveErros = () => 'pp_erros_' + sess.usuario.id;
const chaveGeo = () => 'geo_' + sess.usuario.id;

// IndexedDB mínimo (chave → valor) para contornos e .zip esperando sinal
const idb = (() => {
  let p;
  const abrir = () => p || (p = new Promise((ok, falha) => {
    const r = indexedDB.open('pipepro', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  }));
  const tx = async (modo, fn) => {
    const db = await abrir();
    return new Promise((ok, falha) => {
      const t = db.transaction('kv', modo), r = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = () => falha(t.error);
    });
  };
  return { pegar: k => tx('readonly', s => s.get(k)), guardar: (k, v) => tx('readwrite', s => s.put(v, k)), apagar: k => tx('readwrite', s => s.delete(k)), chaves: () => tx('readonly', s => s.getAllKeys()) };
})();
const contornoDe = t => t.contorno || geo[t.id] || '';

// Cada ação da fila guarda um registro; editar o mesmo registro de novo substitui o item.
const REG = { salvarProdutor: 'produtor', salvarFazenda: 'fazenda', salvarPerfil: 'perfil', salvarPropriedade: 'propriedade', salvarEquipamento: 'equipamento', salvarCalibracao: 'calibracao', salvarObservacao: 'observacao', salvarFoto: 'foto', salvarRelatorio: 'relatorio', salvarVisita: 'visita', apagarVisita: 'visita', apagarArquivo: 'arquivo', apagarTalhao: 'talhao', apagarProdutor: 'produtor', salvarCulturas: 'culturas' };
const LISTA = { salvarProdutor: 'produtores', salvarFazenda: 'fazendas', salvarPerfil: 'perfis', salvarEquipamento: 'equipamentos', salvarCalibracao: 'calibracoes', salvarObservacao: 'observacoes', salvarFoto: 'fotos', salvarRelatorio: 'relatorios', salvarVisita: 'visitas' };
const regDe = item => item?.dados?.[REG[item.acao]];
const nomeReg = r => r?.nome || r?.nome_arquivo || r?.titulo || r?.apelido || (r?.texto ? String(r.texto).slice(0, 30) : '') || (r?.ref_tipo ? 'foto' : '') || (r?.checklist ? 'visita de ' + diaBR(diaDe(r.dia)) : '') || (r?.tipo && r?.equipamento_id ? 'calibração' : '');

function enfileirar(acao, registro) {
  const item = { acao, dados: { [REG[acao]]: registro }, criado_em: new Date().toISOString() };
  const i = fila.findIndex(f => f.acao === acao && regDe(f)?.id === registro.id);
  if (i >= 0) fila[i] = item; else fila.push(item);
  guardar(chaveFila(), fila);
  redesenhar();
  // junta toques seguidos (vários itens marcados de uma vez) numa chamada só
  clearTimeout(tEnvio);
  tEnvio = setTimeout(sincronizar, 250);
}
let tEnvio = 0;

/** Tira de todas as listas o cliente e o que é dele. */
function semProdutor(l, id) {
  Object.keys(l).forEach(k => { l[k] = (l[k] || []).filter(x => (k === 'produtores' ? x.id : x.produtor_id) !== id); });
}
/** Desde a 0.23.0 é uma safra por ano: vale só a época 1 (a 2 e a 3, da 0.21.0, ficam na planilha sem aparecer). */
const umaPorAno = c => String(c.epoca) === '1';
/** Um envio de culturas ({talhão: cultura} de uma safra e época) como lista de registros. */
const culturasDe = r => Object.entries(r.itens || {}).map(([t, c]) => ({ id: t + '|' + r.safra + '|' + r.epoca, produtor_id: r.produtor_id, fazenda_id: r.fazenda_id, talhao_id: t, safra: r.safra, epoca: r.epoca, cultura: c, _pend: true }));
function juntarCulturas(lista, novas) {
  const ids = new Set(novas.map(x => x.id));
  return (lista || []).filter(x => !ids.has(x.id)).concat(novas.filter(x => x.cultura));
}
/** O que vem do servidor, com o que ainda está na fila por cima (marcado _pend). */
function visao() {
  const v = { produtores: [...base.produtores], fazendas: [...base.fazendas], perfis: [...base.perfis], arquivos: [...(base.arquivos || [])], talhoes: [...(base.talhoes || [])], culturas: (base.culturas || []).filter(umaPorAno),
    equipamentos: [...(base.equipamentos || [])], calibracoes: [...(base.calibracoes || [])], observacoes: [...(base.observacoes || [])], fotos: [...(base.fotos || [])], relatorios: [...(base.relatorios || [])], visitas: [...(base.visitas || [])] };
  fila.forEach(f => {
    if (f.acao === 'salvarPropriedade') { // desde a 0.9.0 o envio se soma aos shapefiles da fazenda (antes substituía)
      const r = regDe(f), fica = x => r.adicionar || x.fazenda_id !== r.fazenda_id;
      const total = r.talhoes.reduce((s, t) => s + (Number(t.area_ha) || 0), 0);
      v.arquivos = v.arquivos.filter(fica).concat({ ...r, talhoes: undefined, n_talhoes: r.talhoes.length, area_total_ha: Math.round(total * 100) / 100, enviado_em: f.criado_em, _pend: true });
      v.talhoes = v.talhoes.filter(fica).concat(r.talhoes.map(x => ({ ...x, fazenda_id: r.fazenda_id, produtor_id: r.produtor_id, arquivo_id: r.id, _pend: true })));
      return;
    }
    if (f.acao === 'salvarCulturas') { v.culturas = juntarCulturas(v.culturas, culturasDe(regDe(f)).filter(umaPorAno)); return; }
    if (f.acao === 'apagarProdutor') { semProdutor(v, regDe(f).id); return; }
    if (f.acao === 'apagarTalhao') { const id = regDe(f).id; v.talhoes = v.talhoes.filter(x => x.id !== id); return; }
    if (f.acao === 'apagarVisita') { const id = regDe(f).id; v.visitas = v.visitas.filter(x => x.id !== id); return; }
    if (f.acao === 'apagarArquivo') { const id = regDe(f).id; v.arquivos = v.arquivos.filter(x => x.id !== id); v.talhoes = v.talhoes.filter(x => x.arquivo_id !== id); return; }
    const reg = regDe(f), l = v[LISTA[f.acao]];
    if (!reg || !l) return;
    const i = l.findIndex(x => x.id === reg.id);
    const novo = { ...(i >= 0 ? l[i] : {}), ...reg, _pend: true };
    if (i >= 0) l[i] = novo; else l.push(novo);
  });
  return v;
}
const temPendencia = prodId => fila.some(f => { const r = regDe(f); return r && (r.id === prodId || r.produtor_id === prodId); });

const numero = s => { s = String(s ?? '').trim(); if (!s) return NaN; return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); };
const ha = n => (Math.round(n * 100) / 100).toLocaleString('pt-BR') + ' ha';
const dataBR = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('pt-BR'); };
const pill = pend => pend ? '<span class="pill pend">' + (semSinal() ? 'Aguarda sinal' : 'Enviando…') + '</span>' : '<span class="pill">Salvo</span>';
// Sem sinal de verdade: o celular diz que está offline, ou a última tentativa não alcançou o servidor.
const semSinal = () => !navigator.onLine || falhaRede;

function abrirInicio() {
  const u = sess.usuario;
  $('ola').textContent = 'Olá, ' + (u.nome || u.email).split(' ')[0];
  $('papel').textContent = u.papel === 'admin' ? 'Administrador' : 'Agrônomo';
  $('tit-lista').textContent = 'Produtores';
  ocultos = new Set(pegar('pp_ocultos_' + u.id, []));
  filtro = { quais: 'todos', agr: '', ...pegar('pp_filtro_' + u.id, {}) };
  if (filtro.quais === 'irrigacao') filtro.quais = 'todos'; // filtro que só existiu na 0.18.0
  base = { ...BASE_VAZIA(), ...(pegar(chaveDados(), null) || { produtores: pegar('pp_prod_' + u.id, []) }) };
  geo = {};
  idb.pegar(chaveGeo()).then(g => { if (g && sess && sess.usuario.id === u.id) { geo = g; redesenhar(); } }).catch(() => { });
  minis = {};
  idb.pegar(chaveMini()).then(m => { if (m && sess && sess.usuario.id === u.id) { minis = m; redesenhar(); } }).catch(() => { });
  fila = pegar(chaveFila(), []);
  erros = pegar(chaveErros(), []);
  ultimaLista = 0; // ao abrir, baixa a lista toda uma vez
  dadosCarregados = true;
  prodAtual = null;
  history.replaceState({ tela: 'tela-inicio' }, '');
  mostrar('tela-inicio');
  redesenhar();
  sincronizar();
}

function redesenhar() {
  if (!sess) return;
  desenhar();
  if (prodAtual && !$('tela-produtor').hidden) desenharProdutor();
}

function avisos() {
  let txt = '';
  if (fila.length) txt = semSinal()
    ? fila.length + (fila.length === 1 ? ' envio esperando' : ' envios esperando') + ' sinal. Sobem sozinhos quando o celular conectar.'
    : 'Enviando ' + fila.length + (fila.length === 1 ? ' registro…' : ' registros…');
  if (erros.length) txt += (txt ? ' ' : '') + 'O servidor recusou: ' + erros.map(e => e.msg).join(' / ') + ' (toque para dispensar)';
  document.querySelectorAll('[data-aviso-fila]').forEach(p => { p.textContent = txt; p.hidden = !txt; p.classList.toggle('erro', erros.length > 0); });
}
document.querySelectorAll('[data-aviso-fila]').forEach(p => p.addEventListener('click', () => {
  if (!erros.length) return;
  erros = []; guardar(chaveErros(), erros); avisos();
}));

// Filtro da lista e clientes ocultados à mão: ficam guardados neste aparelho, por usuário. Ocultar não apaga nada.
let ocultos = new Set(), filtro = { quais: 'todos', agr: '' };
const meuProd = p => !p.agronomo_id || p.agronomo_id === sess.usuario.id; // sem agrônomo: acabou de ser cadastrado aqui
const OLHO_LISTA = '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>';
const comAgr = quais => quais !== 'meus' && quais !== 'ocultos'; // nestes dois o agrônomo não se aplica: escolher um volta para todos
function mudarFiltro(novo) {
  filtro = { ...filtro, ...novo };
  guardar('pp_filtro_' + sess.usuario.id, filtro);
  desenhar();
}
$('filtros').addEventListener('click', e => { const b = e.target.closest('[data-quais]'); if (b) mudarFiltro({ quais: b.dataset.quais }); });
$('filtro-agr').addEventListener('change', e => mudarFiltro({ agr: e.target.value, quais: comAgr(filtro.quais) ? filtro.quais : 'todos' }));

function desenhar() {
  const termo = $('busca').value.trim().toLowerCase();
  const v = visao();
  const abertas = {};
  v.visitas.forEach(x => {
    if (concluida(x)) return;
    abertas[x.produtor_id] = (abertas[x.produtor_id] || 0) + 1;
  });
  const nOc = v.produtores.filter(p => ocultos.has(p.id)).length;
  const agrs = [...new Map(v.produtores.filter(p => p.agronomo_id && p.agronomo_nome).map(p => [p.agronomo_id, p.agronomo_nome])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  // filtro guardado que não serve mais (nenhum oculto, agrônomo sem clientes) volta para todos
  const quais = filtro.quais === 'ocultos' && !nOc ? 'todos' : filtro.quais;
  const agr = comAgr(quais) && agrs.some(a => a[0] === filtro.agr) ? filtro.agr : '';
  $('filtros').innerHTML = [['todos', 'Todos'], ['meus', 'Meus'], ['abertas', 'Visita aberta'], ...(nOc ? [['ocultos', 'Ocultos (' + nOc + ')']] : [])]
    .map(([k, n]) => `<button type="button" data-quais="${k}" aria-pressed="${k === quais}">${n}</button>`).join('');
  $('filtro-agr').innerHTML = '<option value="">Todos os agrônomos</option>' + agrs.map(([id, n]) => `<option value="${esc(id)}"${id === agr ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const vis = v.produtores
    .filter(p => ocultos.has(p.id) === (quais === 'ocultos') && (quais !== 'meus' || meuProd(p)) && (quais !== 'abertas' || abertas[p.id]) && (!agr || p.agronomo_id === agr))
    .filter(p => !termo || [p.nome, p.municipio, p.agronomo_nome].filter(Boolean).join(' ').toLowerCase().includes(termo))
    .map(p => ({ p, pend: temPendencia(p.id) }))
    .sort((a, b) => (b.pend - a.pend) || String(a.p.nome).localeCompare(String(b.p.nome), 'pt-BR'));
  const ultimo = {};
  v.perfis.forEach(x => { if (!ultimo[x.produtor_id] || new Date(x.data) > new Date(ultimo[x.produtor_id].data)) ultimo[x.produtor_id] = x; });
  $('lista').innerHTML = vis.map(({ p, pend }) => {
    const na = abertas[p.id], oc = ocultos.has(p.id);
    const pf = ultimo[p.id];
    const notas = pf ? ` · Tec ${esc(pf.nota_tecnologia)} · Pot ${esc(pf.nota_potencial)}` : ' · sem avaliação';
    return `<li data-id="${esc(p.id)}" tabindex="0" role="button" class="com-olho"><div>
    <div class="lin"><b>${esc(p.nome)}</b><span class="pills">${na ? `<span class="pill aberta">${na === 1 ? 'Visita aberta' : na + ' visitas abertas'}</span>` : ''}${pill(pend)}</span></div>
    <small>${esc([p.municipio, p.uf].filter(Boolean).join(' / ') || 'Município não informado')}${p.agronomo_nome ? ' · ' + esc(p.agronomo_nome) : ''}${notas}</small></div>
    <button type="button" class="olho" data-olho="${esc(p.id)}" title="${oc ? 'Mostrar na lista' : 'Ocultar da lista'}" aria-label="${esc((oc ? 'Mostrar ' : 'Ocultar ') + p.nome)}"><svg viewBox="0 0 24 24" aria-hidden="true">${OLHO_LISTA}${oc ? '' : '<path d="M4 4l16 16"/>'}</svg></button></li>`;
  }).join('');
  const n = vis.length;
  Anim.lista($('lista'));
  $('n-prod').textContent = n ? n + (n === 1 ? ' produtor' : ' produtores') : '';
  $('vazio').hidden = n > 0;
  $('vazio').innerHTML = !v.produtores.length ? 'Nenhum produtor ainda. Toque em <b>Novo produtor</b> na primeira visita.'
    : termo ? 'Nenhum produtor encontrado neste filtro.' + (nOc && quais !== 'ocultos' ? ' Veja também em <b>Ocultos</b>.' : '')
    : quais === 'abertas' ? 'Nenhuma visita em aberto.' : 'Nenhum produtor neste filtro.';
  avisos();
}

let sincronizando = false, deNovo = false, dadosCarregados = false, falhaRede = false, temLote = true, ocupado = false;
// A lista completa (com os contornos dos talhões) é pesada: baixa ao abrir o app e depois no máximo a cada 3 min.
// Entre uma e outra, cada envio devolve só o registro salvo, que entra direto nos dados do celular.
let ultimaLista = 0;
const LISTA_A_CADA = 3 * 60e3;
const LOTE_BYTES = 1.5e6, LOTE_ITENS = 20; // fotos e PDFs vão em base64: lotes de até ~1,5 MB (cada lote prende o servidor menos tempo)

/** Envia a fila e atualiza os dados. Com sinal, sobe na hora: vários registros e a lista nova numa chamada só. */
async function sincronizar() {
  if (!sess || !dadosCarregados || !navigator.onLine) return;
  if (sincronizando) { deNovo = true; return; } // roda de novo quando a atual terminar
  sincronizando = true;
  deNovo = false;
  avisos();
  try {
    if (temLote) await sincronizarLote();
    if (!temLote) await sincronizarUmPorUm();
    falhaRede = false; ocupado = false;
  } catch (e) {
    if (e.codigo === 'sem_rede') falhaRede = true;
    ocupado = e.codigo === 'ocupado' || /bloqueio|lock/i.test(e.message || ''); // outro envio grava agora: tenta logo de novo
    if (e.codigo !== 'sem_rede' && e.codigo !== 'sessao_invalida' && e.codigo !== 'acao_desconhecida' && !ocupado) console.warn(e);
  } finally {
    sincronizando = false;
    redesenhar();
    // sinal fraco no campo: enquanto houver envio pendente, tenta de novo (10 s se a rede falhou, 30 s nos outros casos)
    clearTimeout(novaTentativa);
    if (deNovo) setTimeout(sincronizar, 0);
    else if (sess && fila.length) novaTentativa = setTimeout(sincronizar, ocupado ? 3000 : falhaRede ? 10000 : 30000);
  }
}

function tirouDaFila(item) {
  if (item.acao === 'salvarPropriedade') idb.apagar('zip_' + regDe(item).id).catch(() => { });
  if (item.acao === 'salvarRelatorio') idb.apagar('pdf_' + regDe(item).id).catch(() => { });
}
function recusado(item, msg) {
  erros.push({ acao: item.acao, nome: nomeReg(regDe(item)), msg });
  guardar(chaveErros(), erros);
}

async function sincronizarLote() {
  for (;;) {
    const itens = [], dados = [];
    let tam = 0;
    for (const item of fila) {
      if (itens.length >= LOTE_ITENS) break;
      const d = await comAnexo(item);
      const n = JSON.stringify(d).length;
      if (itens.length && tam + n > LOTE_BYTES) break;
      itens.push(item); dados.push({ acao: item.acao, dados: d }); tam += n;
    }
    const ultimo = itens.length === fila.length; // último lote: pode trazer a lista atualizada
    const listar = ultimo && (Date.now() - ultimaLista > LISTA_A_CADA || itens.some(i => i.acao === 'salvarPropriedade'));
    if (!itens.length && !listar && cfgLida) return; // nada a enviar e a lista é recente
    let r;
    try {
      r = await chamar('lote', { itens: dados, listar, config: ultimo && !cfgLida });
    } catch (e) {
      if (e.codigo === 'acao_desconhecida') { temLote = false; return; } // servidor antigo: manda um por um
      throw e;
    }
    let parou = false, faltou = false;
    itens.forEach((item, i) => {
      const res = r.resultados[i] || {};
      if (!res.ok && res.erro === 'acao_desconhecida') { parou = true; return; } // fica na fila até o servidor ter a função
      if (!res.ok) recusado(item, res.mensagem);
      else if (!r.tudo && !mesclar(item, res)) faltou = true;
      // tira da fila só o que foi enviado (se o registro foi editado durante o envio, a versão nova continua)
      const j = fila.indexOf(item);
      if (j >= 0) fila.splice(j, 1);
      tirouDaFila(item);
    });
    guardar(chaveFila(), fila);
    if (!r.tudo && faltou) r.tudo = await chamar('listarTudo'); // servidor antigo (não devolve o registro) ou shapefile
    if (r.tudo) aplicarTudo(r.tudo);
    else if (itens.length) { guardar(chaveDados(), base); idb.guardar(chaveMini(), minis).catch(() => { }); }
    if (r.config) aplicarConfig(r.config);
    if (r.tudo || parou || !itens.length) return;
    redesenhar();
  }
}

async function sincronizarUmPorUm() {
  while (fila.length) {
    const item = fila[0];
    try {
      await chamar(item.acao, await comAnexo(item));
    } catch (e) {
      // sem sinal, sessão vencida ou servidor ainda sem esta função (app atualizado antes do script): fica na fila
      if (e.codigo === 'sem_rede' || e.codigo === 'sessao_invalida' || e.codigo === 'acao_desconhecida') throw e;
      // erro de validação: sai da fila para não travar as outras, e o aviso mostra o motivo
      recusado(item, e.message);
    }
    const j = fila.indexOf(item);
    if (j >= 0) fila.splice(j, 1);
    guardar(chaveFila(), fila);
    tirouDaFila(item);
  }
  aplicarTudo(await chamar('listarTudo'));
  if (!cfgLida) aplicarConfig(await chamar('config'));
}

/** Põe nos dados do celular o registro que o servidor acabou de salvar. Devolve false se precisa da lista toda. */
function mesclar(item, res) {
  const id = regDe(item)?.id;
  if (item.acao === 'apagarProdutor') { semProdutor(base, id); return true; }
  if (item.acao === 'salvarCulturas') { if (!res.culturas) return false; base.culturas = juntarCulturas(base.culturas, res.culturas); return true; }
  if (item.acao === 'apagarTalhao') { base.talhoes = base.talhoes.filter(x => x.id !== id); return true; }
  if (item.acao === 'apagarVisita') { base.visitas = base.visitas.filter(x => x.id !== id); return true; }
  if (item.acao === 'apagarArquivo') { base.arquivos = base.arquivos.filter(x => x.id !== id); base.talhoes = base.talhoes.filter(x => x.arquivo_id !== id); return true; }
  const k = REG[item.acao], l = LISTA[item.acao];
  let rec = res[k];
  if (!rec || !l) return false;
  if (k === 'foto') { if (rec.miniatura) minis[rec.id] = rec.miniatura; const { miniatura, ...resto } = rec; rec = resto; }
  if (k === 'produtor') rec = { ...(base.produtores.find(x => x.id === rec.id) || {}), ...rec };
  const lista = base[l] = [...(base[l] || [])];
  const i = lista.findIndex(x => x.id === rec.id);
  if (i >= 0) lista[i] = rec; else lista.push(rec);
  return true;
}

function aplicarTudo(r) {
  ultimaLista = Date.now();
  const novoGeo = {};
  const talhoes = (r.talhoes || []).map(x => { novoGeo[x.id] = x.contorno; const { contorno, ...resto } = x; return resto; });
  const novasMinis = {};
  const fotos = (r.fotos || []).map(x => { if (x.miniatura) novasMinis[x.id] = x.miniatura; const { miniatura, ...resto } = x; return resto; });
  base = { produtores: r.produtores, fazendas: r.fazendas, perfis: r.perfis, arquivos: r.arquivos || [], talhoes, culturas: r.culturas || [], equipamentos: r.equipamentos || [], calibracoes: r.calibracoes || [],
    observacoes: r.observacoes || [], fotos, relatorios: r.relatorios || [], visitas: r.visitas || [] };
  minis = novasMinis;
  idb.guardar(chaveMini(), minis).catch(() => { });
  geo = novoGeo;
  guardar(chaveDados(), base);
  idb.guardar(chaveGeo(), geo).catch(() => { });
  limparFotosGuardadas();
}

function aplicarConfig(c) {
  cfg = { ...CFG_PADRAO, ...c.config };
  guardar('pp_cfg', c.config);
  if (c.marcas?.length) { marcasMonitor = c.marcas; guardar('pp_marcas', c.marcas); }
  cfgLida = true;
}
let novaTentativa = 0;

/**
 * As fotos tiradas neste celular ficam guardadas depois de enviadas, para o relatório sair com boa qualidade sem sinal.
 * Some a cópia de foto com mais de 60 dias, ou que não é de nenhum registro (nunca a que ainda espera na fila de alguém).
 */
async function limparFotosGuardadas() {
  try {
    const naFila = new Set();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith('pp_fila_')) (pegar(k, []) || []).forEach(f => { if (f.acao === 'salvarFoto') naFila.add(regDe(f)?.id); });
    }
    const limite = Date.now() - 60 * 864e5;
    const porId = Object.fromEntries(base.fotos.map(f => [f.id, f]));
    for (const k of await idb.chaves()) {
      if (!String(k).startsWith('foto_')) continue;
      const id = k.slice(5), f = porId[id];
      if (naFila.has(id)) continue;
      if (!f || new Date(f.tirada_em || f.criado_em).getTime() < limite) await idb.apagar(k);
    }
  } catch (e) { console.warn(e); }
}

/** Na hora de enviar, junta o .zip guardado no IndexedDB ao pedido. */
async function comAnexo(item) {
  if (item.acao === 'salvarRelatorio' && item.dados.relatorio.pdf_ref) {
    const b = await idb.pegar('pdf_' + item.dados.relatorio.id).catch(() => null);
    const { pdf_ref, ...rel } = item.dados.relatorio;
    return { relatorio: b ? { ...rel, pdf_base64: b } : rel };
  }
  if (item.acao === 'salvarFoto' && item.dados.foto.foto_ref) {
    const b = await idb.pegar('foto_' + item.dados.foto.id).catch(() => null);
    const { foto_ref, ...foto } = item.dados.foto;
    return { foto: b ? { ...foto, foto_base64: b } : foto };
  }
  if (item.acao !== 'salvarPropriedade' || !item.dados.propriedade.zip_ref) return item.dados;
  const zip = await idb.pegar('zip_' + item.dados.propriedade.id).catch(() => null);
  const { zip_ref, ...prop } = item.dados.propriedade;
  return { propriedade: zip ? { ...prop, zip_base64: zip } : prop };
}

// ---------- navegação (o botão voltar do celular também funciona) ----------
function abrirProdutor(id, aba) {
  prodAtual = id;
  abaAtual = aba || 'dados';
  history.pushState({ tela: 'tela-produtor', id }, '');
  mostrar('tela-produtor');
  desenharProdutor();
  scrollTo(0, 0);
}
addEventListener('popstate', e => {
  if (!sess) return;
  const st = e.state || {};
  if (st.tela === 'tela-produtor' && st.id) { prodAtual = st.id; mostrar('tela-produtor'); desenharProdutor(); }
  else if (st.tela === 'tela-perfil' || st.tela === 'tela-shp' || st.tela === 'tela-cal' || st.tela === 'tela-obs' || st.tela === 'tela-rel' || st.tela === 'tela-vis') history.back(); // não reabre formulários pelo "avançar"
  else { prodAtual = null; mostrar('tela-inicio'); desenhar(); }
});
document.querySelectorAll('[data-voltar]').forEach(b => b.addEventListener('click', () => {
  if (b.closest('#tela-perfil') && fichaMexida && !window.confirm?.('Descartar esta avaliação?')) return;
  if (b.closest('#tela-shp')) importacao = null;
  if (b.closest('#tela-cal') && calMexida && !window.confirm?.('Descartar esta calibração?')) return;
  if (b.closest('#tela-obs') && obsMexida && !window.confirm?.('Descartar esta observação?')) return;
  if (b.closest('#tela-vis') && visMexida && !window.confirm?.('Descartar as mudanças desta visita?')) return;
  history.back();
}));

// ---------- lista de produtores ----------
const campos = { nome: 'p-nome', telefone: 'p-tel', email: 'p-email', municipio: 'p-mun', uf: 'p-uf' };
let editando = null;
function abrirDialogo(p) {
  editando = p || null;
  $('dlg-tit').textContent = p ? 'Editar produtor' : 'Novo produtor';
  Object.entries(campos).forEach(([k, id]) => { $(id).value = p?.[k] ?? ''; });
  $('msg-prod').textContent = '';
  $('prod-excluir').hidden = !p;
  $('dlg-prod').showModal();
  $('p-nome').focus();
}
$('btn-novo').addEventListener('click', () => abrirDialogo(null));
$('prod-cancelar').addEventListener('click', () => $('dlg-prod').close());
$('prod-excluir').addEventListener('click', () => {
  const p = editando;
  if (!p) return;
  const v = visao(), conta = (l, um, varios) => { const n = v[l].filter(x => x.produtor_id === p.id).length; return n ? n + ' ' + (n === 1 ? um : varios) : ''; };
  const tem = [conta('fazendas', 'fazenda', 'fazendas'), conta('visitas', 'visita', 'visitas'), conta('calibracoes', 'calibração', 'calibrações'), conta('observacoes', 'observação', 'observações'), conta('relatorios', 'relatório', 'relatórios')].filter(Boolean).join(', ');
  if (!window.confirm?.('Excluir o cliente "' + p.nome + '"' + (tem ? ', com ' + tem : '') + '? Ele some do app para toda a equipe. Os arquivos continuam no Drive, e só o administrador consegue trazer o cliente de volta.')) return;
  $('dlg-prod').close();
  // o que ainda não subiu deste cliente vai antes na fila, então nada se perde
  enfileirar('apagarProdutor', { id: p.id, nome: p.nome });
});
// ocultar ou mostrar um cliente na lista deste usuário
$('lista').addEventListener('click', e => {
  const b = e.target.closest('[data-olho]');
  if (!b) return;
  e.stopImmediatePropagation();
  const id = b.dataset.olho;
  if (!ocultos.delete(id)) ocultos.add(id);
  guardar('pp_ocultos_' + sess.usuario.id, [...ocultos]);
  desenhar();
});
$('lista').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) abrirProdutor(li.dataset.id); });
$('lista').addEventListener('keydown', e => { if (!e.target.closest('[data-olho]') && (e.key === 'Enter' || e.key === ' ')) { const li = e.target.closest('li[data-id]'); if (li) { e.preventDefault(); abrirProdutor(li.dataset.id); } } });

$('f-prod').addEventListener('submit', e => {
  e.preventDefault();
  const p = { id: editando?.id || uuid() };
  Object.entries(campos).forEach(([k, id]) => { p[k] = $(id).value.trim(); });
  p.uf = p.uf.toUpperCase();
  if (!p.nome) { $('msg-prod').textContent = 'Informe o nome do produtor.'; return; }
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) { $('msg-prod').textContent = 'E-mail inválido.'; return; }
  $('dlg-prod').close();
  if (!editando) { filtro = { quais: 'todos', agr: '' }; guardar('pp_filtro_' + sess.usuario.id, filtro); $('busca').value = ''; } // o novo sempre aparece
  enfileirar('salvarProdutor', p);
});

$('busca').addEventListener('input', desenhar);

// ---------- ficha do produtor ----------
const PILOTO_TXT = { nenhum: 'não usa', barra: 'só barra de luz', sem_rtk: 'sem RTK', rtk: 'com RTK' };

let saindoFicha = false;
function desenharProdutor() {
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) { // excluído: volta para a lista uma vez só, mesmo se a tela for redesenhada antes de fechar
    if (!saindoFicha) { saindoFicha = true; setTimeout(() => { saindoFicha = false; }, 800); history.back(); }
    return;
  }
  $('pr-nome').textContent = p.nome;
  $('pr-sub').textContent = [[p.municipio, p.uf].filter(Boolean).join(' / '), p.agronomo_nome].filter(Boolean).join(' · ') || 'Município não informado';
  $('btn-cam').hidden = abaAtual !== 'dados' && abaAtual !== 'galeria';
  document.querySelectorAll('#tela-produtor [data-aba]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === abaAtual)));
  document.querySelectorAll('#tela-produtor [data-painel]').forEach(d => { d.hidden = d.dataset.painel !== abaAtual; });
  queueMicrotask(Anim.aba);

  const tel = p.telefone ? `<a href="tel:${esc(String(p.telefone).replace(/[^\d+]/g, ''))}">${esc(p.telefone)}</a>` : '';
  const mail = p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '';
  $('pr-dados').innerHTML = [['Telefone', tel], ['E-mail', mail], ['Município', esc([p.municipio, p.uf].filter(Boolean).join(' / '))]]
    .map(([k, x]) => `<dt>${k}</dt><dd>${x || '–'}</dd>`).join('') + (p._pend ? '<dt></dt><dd>' + pill(true) + '</dd>' : '');

  const faz = v.fazendas.filter(f => f.produtor_id === p.id).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  $('lista-faz').innerHTML = faz.map(f => {
    const t = numero(f.area_total_ha), i = numero(f.area_irrigada_ha);
    const areas = [isNaN(t) ? '' : 'total ' + ha(t), isNaN(i) ? '' : 'irrigada ' + ha(i)].filter(Boolean).join(' · ');
    return `<li data-faz="${esc(f.id)}" tabindex="0" role="button"><div class="lin"><b>${esc(f.nome)}</b>${pill(f._pend)}</div>
      <small>${esc([f.municipio, areas].filter(Boolean).join(' · ') || 'Sem área informada')}</small></li>`;
  }).join('');
  $('n-faz').textContent = faz.length ? String(faz.length) : '';
  $('vazio-faz').hidden = faz.length > 0;

  const perfis = v.perfis.filter(x => x.produtor_id === p.id).sort((a, b) => new Date(b.data) - new Date(a.data));
  const at = perfis[0];
  $('btn-avaliar').textContent = at ? 'Nova avaliação' : 'Fazer a avaliação da 1ª visita';
  if (!at) {
    $('perfil-atual').innerHTML = '<div class="cartao breve"><b>Sem avaliação ainda</b><p>Na primeira visita, responda o roteiro: culturas, frota, tecnologia embarcada e potencial. O app calcula as duas notas na hora, mesmo sem sinal.</p></div>';
  } else {
    const r = at.respostas || {};
    const fr = r.frota || {};
    const frota = FROTA.filter(([k]) => fr[k] > 0).map(([k, nome]) => fr[k] + ' ' + nome.toLowerCase()).join(', ');
    const tem = TEC.filter(([k]) => r[k]).map(([, nome]) => nome.toLowerCase()).join(', ');
    const piloto = PILOTO_TXT[r.piloto] ? [PILOTO_TXT[r.piloto], r.piloto_marca, r.sinal].filter(Boolean).join(' · ') : '';
    const det = [['Culturas', (r.culturas || []).join(', ')], ['Frota', frota], ['Piloto', piloto], ['Tem', tem], ['Obs.', r.observacao]]
      .filter(([, x]) => x).map(([k, x]) => `<p><b>${k}:</b> ${esc(x)}</p>`).join('');
    $('perfil-atual').innerHTML = `<div class="perfil-cab"><h2>Perfil atual</h2><span class="cont">${esc(dataBR(at.data))} ${pill(at._pend)}</span></div>
      <div class="notas">${caixaNota('Tecnologia', at.nota_tecnologia, at.nivel_tecnologia)}${caixaNota('Potencial', at.nota_potencial, at.classe_potencial)}</div>
      ${det ? `<div class="cartao perfil-det">${det}</div>` : '<div class="perfil-det"></div>'}`;
  }
  desenharPropriedade(p, v);
  desenharCalibracoes(p, v);
  desenharGaleria(p, v);
  desenharObservacoes(p, v);
  desenharVisitas(p, v);
  $('perfil-hist').innerHTML = perfis.length > 1 ? `<div class="hist"><h3>Avaliações anteriores</h3><ul class="lista">${perfis.slice(1).map(x =>
    `<li><span>${esc(dataBR(x.data))}</span><span class="num">Tec ${esc(x.nota_tecnologia)} · Pot ${esc(x.nota_potencial)}</span></li>`).join('')}</ul></div>` : '';
  avisos();
}

function caixaNota(nome, nota, faixa) {
  const n = Math.max(0, Math.min(100, Number(nota) || 0));
  return `<div><small>${nome}</small><b>${esc(nota)}</b><span>${esc(faixa || '')}</span><div class="barra-n"><i style="width:${n}%"></i></div></div>`;
}

document.querySelectorAll('#tela-produtor [data-aba]').forEach(b => b.addEventListener('click', () => { abaAtual = b.dataset.aba; desenharProdutor(); b.scrollIntoView({ inline: 'center', block: 'nearest' }); }));
$('pr-editar').addEventListener('click', () => { const p = visao().produtores.find(x => x.id === prodAtual); if (p) abrirDialogo(p); });

// fazendas
let fazEditando = null;
function abrirFazenda(f) {
  fazEditando = f || null;
  $('faz-tit').textContent = f ? 'Editar fazenda' : 'Nova fazenda';
  $('fz-nome').value = f?.nome ?? '';
  $('fz-mun').value = f?.municipio ?? (f ? '' : (visao().produtores.find(x => x.id === prodAtual)?.municipio || ''));
  $('fz-total').value = f?.area_total_ha ?? '';
  $('fz-irr').value = f?.area_irrigada_ha ?? '';
  $('msg-faz').textContent = '';
  $('dlg-faz').showModal();
  $('fz-nome').focus();
}
$('btn-faz').addEventListener('click', () => abrirFazenda(null));
$('faz-cancelar').addEventListener('click', () => $('dlg-faz').close());
const abrirFazItem = li => { const f = visao().fazendas.find(x => x.id === li.dataset.faz); if (f) abrirFazenda(f); };
$('lista-faz').addEventListener('click', e => { const li = e.target.closest('li[data-faz]'); if (li) abrirFazItem(li); });
$('lista-faz').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-faz]'); if (li) { e.preventDefault(); abrirFazItem(li); } } });
$('f-faz').addEventListener('submit', e => {
  e.preventDefault();
  const f = { id: fazEditando?.id || uuid(), produtor_id: prodAtual, nome: $('fz-nome').value.trim(), municipio: $('fz-mun').value.trim(),
    area_total_ha: $('fz-total').value.trim(), area_irrigada_ha: $('fz-irr').value.trim() };
  const t = numero(f.area_total_ha), i = numero(f.area_irrigada_ha);
  const msg = !f.nome ? 'Informe o nome da fazenda.'
    : (f.area_total_ha && !(t >= 0)) || (f.area_irrigada_ha && !(i >= 0)) ? 'Confira as áreas: use só números (ex.: 1250,5).'
    : t >= 0 && i > t ? 'A área irrigada não pode ser maior que a área total.' : '';
  if (msg) { $('msg-faz').textContent = msg; return; }
  $('dlg-faz').close();
  enfileirar('salvarFazenda', f);
});

// ---------- avaliação da 1ª visita ----------
const CULTURAS = ['Soja', 'Milho', 'Arroz', 'Feijão', 'Algodão', 'Cana', 'Trigo', 'Sorgo', 'Pastagem'];
const FROTA = [['tratores', 'Tratores'], ['semeadoras', 'Semeadoras'], ['pulverizadores', 'Pulverizadores'], ['colhedoras', 'Colhedoras']];
const PILOTOS = [['nenhum', 'Não usa', ''], ['barra', 'Só barra de luz', ''], ['sem_rtk', 'Piloto sem RTK', 'tec_piloto_outro'], ['rtk', 'Piloto com RTK', 'tec_piloto_rtk']];
const MARCAS = ['Trimble', 'John Deere', 'Topcon', 'IntelliView', 'Outra'];
const SINAIS = ['RTK (base ou rede)', 'Satélite pago (RTX, StarFire, TopNET)', 'Gratuito (SBAS / EGNOS)', 'Não sabe'];
const TEC = [['monitor_plantio', 'Monitor de plantio'], ['corte_secao', 'Corte de seção / linha'], ['taxa_variavel', 'Taxa variável'], ['telemetria', 'Telemetria e mapas de colheita'], ['sensores', 'Drone, estação meteorológica, sensores']];
const POT = [
  ['area', 'Área total e área irrigável', '', ['Até 300 ha', '300 a 1.000 ha', '1.000 a 3.000 ha']], // a última faixa vale o peso todo (acima de 3.000 também marca ela)
  ['produtividade', 'Produtividade', 'comparada à média da região', ['Abaixo da média', 'Na média', 'Acima da média', 'Mais de 20% acima']],
  ['solo_relevo', 'Solo e relevo', 'para sistematização da área', ['Pouco favorável', 'Regular', 'Favorável', 'Muito favorável']],
  ['frota', 'Frota e infraestrutura', '', ['Insuficiente', 'Básica', 'Boa', 'Completa e moderna']],
  ['abertura', 'Abertura a novas tecnologias', '', ['Resistente', 'Cautelosa', 'Interessada', 'Busca novidades']]
];

function faixa(nota, texto) {
  let nome = '';
  String(texto || '').split(';').forEach(parte => { const i = parte.indexOf(':'); if (i > 0 && nota >= Number(parte.slice(0, i))) nome = parte.slice(i + 1).trim(); });
  return nome;
}
// Mesma conta do servidor (calcularNotas_ no Code.gs).
function calcularNotas(r, c) {
  const n = (v, p) => { const x = Number(String(v).replace(',', '.')); return isFinite(x) && String(v) !== '' ? x : p; };
  let tec = 0;
  if (r.piloto === 'rtk') tec += n(c.tec_piloto_rtk, 25); else if (r.piloto === 'sem_rtk') tec += n(c.tec_piloto_outro, 12);
  TEC.forEach(([k]) => { if (r[k]) tec += n(c['tec_' + k], 15); });
  let pot = 0;
  POT.forEach(([k, , , niveis]) => { const max = niveis.length - 1; pot += n(c['pot_' + k], 0) * Math.min(Number(r['pot_' + k]) || 0, max) / max; });
  tec = Math.max(0, Math.min(100, Math.round(tec)));
  pot = Math.max(0, Math.min(100, Math.round(pot)));
  return { nota_tecnologia: tec, nivel_tecnologia: faixa(tec, c.faixas_tecnologia), nota_potencial: pot, classe_potencial: faixa(pot, c.faixas_potencial) };
}

function montarFicha() {
  $('pf-culturas').innerHTML = CULTURAS.map(c => `<label><input type="checkbox" name="cultura" value="${esc(c)}"><span>${esc(c)}</span></label>`).join('');
  $('pf-frota').innerHTML = FROTA.map(([k, nome]) => `<div><label for="pf-fr-${k}">${nome}</label><input id="pf-fr-${k}" type="number" inputmode="numeric" min="0" max="999" step="1"></div>`).join('');
  $('pf-marca').innerHTML = MARCAS.map(m => `<option>${esc(m)}</option>`).join('');
  $('pf-sinal').innerHTML = SINAIS.map(m => `<option>${esc(m)}</option>`).join('');
  pontosFicha();
}
// Os pontos ao lado de cada item vêm da aba Config (ou do padrão, sem sinal).
function pontosFicha() {
  const marcado = n => [...document.querySelectorAll(`#f-perfil input[name="${n}"]:checked`)].map(i => i.value);
  const pil = marcado('piloto')[0], tecs = new Set(marcado('tec')), pots = {};
  POT.forEach(([k]) => { pots[k] = marcado('pot_' + k)[0]; });
  $('pf-piloto').innerHTML = PILOTOS.map(([v, nome, ch]) => `<label><input type="radio" name="piloto" value="${v}"${pil === v ? ' checked' : ''}><span>${nome}<em>${ch ? '+' + esc(cfg[ch]) + ' pts' : '0 pts'}</em></span></label>`).join('');
  $('pf-tec').innerHTML = TEC.map(([k, nome]) => `<label><input type="checkbox" name="tec" value="${k}"${tecs.has(k) ? ' checked' : ''}><span><b>${nome}</b><em>+${esc(cfg['tec_' + k])} pts</em></span></label>`).join('');
  $('pf-pot').innerHTML = POT.map(([k, nome, sub, niveis]) => `<div class="pot" role="radiogroup" aria-label="${esc(nome)}"><b>${nome}<em>até ${esc(cfg['pot_' + k])} pts</em></b>${sub ? `<small>${sub}</small>` : ''}<small data-sug="${k}" hidden></small>
    <div class="niveis">${niveis.map((t, i) => `<label><input type="radio" name="pot_${k}" value="${i}"${pots[k] === String(i) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></div>`).join('');
}

let fichaMexida = false;
function abrirAvaliacao() {
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) return;
  const ant = v.perfis.filter(x => x.produtor_id === p.id).sort((a, b) => new Date(b.data) - new Date(a.data))[0];
  const r = ant?.respostas || {};
  pontosFicha();
  const f = $('f-perfil');
  f.reset();
  f.querySelectorAll('input[name=cultura]').forEach(i => { i.checked = (r.culturas || []).includes(i.value); });
  $('pf-outras').value = (r.culturas || []).filter(c => !CULTURAS.includes(c)).join(', ');
  FROTA.forEach(([k]) => { $('pf-fr-' + k).value = r.frota?.[k] || ''; });
  f.querySelectorAll('input[name=piloto]').forEach(i => { i.checked = i.value === r.piloto; });
  $('pf-marca').value = MARCAS.includes(r.piloto_marca) ? r.piloto_marca : MARCAS[0];
  $('pf-sinal').value = SINAIS.includes(r.sinal) ? r.sinal : SINAIS[0];
  f.querySelectorAll('input[name=tec]').forEach(i => { i.checked = !!r[i.value]; });
  POT.forEach(([k, , , niveis]) => f.querySelectorAll(`input[name=pot_${k}]`).forEach(i => { i.checked = r['pot_' + k] !== undefined && String(Math.min(Number(r['pot_' + k]), niveis.length - 1)) === i.value; }));
  $('pf-obs').value = '';
  // sugestão de área a partir das fazendas cadastradas
  const area = v.fazendas.filter(x => x.produtor_id === p.id).reduce((s, x) => s + (numero(x.area_total_ha) || 0), 0);
  const sug = $('pf-pot').querySelector('[data-sug=area]');
  if (area > 0) {
    const nivel = area < 300 ? 0 : area < 1000 ? 1 : 2;
    sug.textContent = 'Fazendas cadastradas somam ' + ha(area) + '.';
    sug.hidden = false;
    if (r.pot_area === undefined) f.querySelector(`input[name=pot_area][value="${nivel}"]`).checked = true;
  }
  $('pf-quem').textContent = p.nome + (ant ? ' · respostas da última avaliação já marcadas' : ' · 1ª visita');
  $('msg-perfil').textContent = '';
  fichaMexida = false;
  atualizarFicha();
  history.pushState({ tela: 'tela-perfil' }, '');
  mostrar('tela-perfil');
  scrollTo(0, 0);
}
$('btn-avaliar').addEventListener('click', abrirAvaliacao);

function lerFicha() {
  const f = $('f-perfil');
  const val = n => f.querySelector(`input[name="${n}"]:checked`)?.value;
  const r = { piloto: val('piloto') || '' };
  if (r.piloto === 'sem_rtk' || r.piloto === 'rtk') { r.piloto_marca = $('pf-marca').value; r.sinal = $('pf-sinal').value; }
  TEC.forEach(([k]) => { r[k] = !!f.querySelector(`input[name=tec][value="${k}"]`)?.checked; });
  POT.forEach(([k]) => { const x = val('pot_' + k); r['pot_' + k] = x === undefined ? '' : Number(x); });
  const outras = $('pf-outras').value.split(',').map(s => s.trim()).filter(Boolean);
  r.culturas = [...new Set([...f.querySelectorAll('input[name=cultura]:checked')].map(i => i.value).concat(outras))];
  r.frota = {};
  FROTA.forEach(([k]) => { r.frota[k] = Math.max(0, Math.min(999, Math.round(Number($('pf-fr-' + k).value) || 0))); });
  r.observacao = $('pf-obs').value.trim();
  return r;
}

function atualizarFicha() {
  const r = lerFicha();
  $('pf-piloto-det').hidden = !(r.piloto === 'sem_rtk' || r.piloto === 'rtk');
  const n = calcularNotas(r, cfg);
  const faltam = POT.filter(([k]) => r['pot_' + k] === '').length;
  $('pl-tec').textContent = r.piloto ? n.nota_tecnologia : '–';
  $('pl-tec-n').textContent = r.piloto ? n.nivel_tecnologia : 'responda o piloto';
  $('pl-pot').textContent = faltam === POT.length ? '–' : n.nota_potencial;
  $('pl-pot-n').textContent = faltam ? (faltam === 1 ? 'falta 1 item' : 'faltam ' + faltam + ' itens') : n.classe_potencial;
}
$('f-perfil').addEventListener('input', () => { fichaMexida = true; atualizarFicha(); });
$('f-perfil').addEventListener('change', atualizarFicha);

$('f-perfil').addEventListener('submit', e => {
  e.preventDefault();
  const r = lerFicha();
  const falta = !r.piloto ? $('pf-piloto') : $('pf-pot').querySelector('.pot:not(:has(input:checked))');
  if (falta) {
    $('msg-perfil').textContent = !r.piloto ? 'Responda se o produtor usa piloto automático.' : 'Responda todos os itens do potencial.';
    falta.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const perfil = { id: uuid(), produtor_id: prodAtual, data: new Date().toISOString(), agronomo_id: sess.usuario.id, respostas: r, ...calcularNotas(r, cfg) };
  fichaMexida = false;
  abaAtual = 'perfil';
  enfileirar('salvarPerfil', perfil);
  history.back();
});

montarFicha();

// ---------- propriedade: talhões do shapefile ----------
let fazProp = null;      // fazenda escolhida na aba Propriedade
let talhaoSel = null;    // talhão destacado no mapa
let importacao = null;   // estado da tela de importação
let pontoEu = null;      // posição do celular marcada no mapa ("Onde estou?")

const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';

/**
 * Desenha talhões num SVG (Web Mercator). Com sinal, põe a imagem de satélite por baixo.
 * talhoes: [{id, nome, contorno (GeoJSON texto), lat, lng}]
 */
function desenharMapa(caixa, talhoes, opcoes = {}) {
  const geos = talhoes.map(t => { try { return { t, g: JSON.parse(contornoDe(t)) }; } catch (e) { return null; } }).filter(x => x && x.g && x.g.coordinates);
  if (!geos.length) { caixa.innerHTML = '<p class="vazio pouco">Sem contornos para mostrar.</p>'; return; }
  const X = lon => (lon + 180) / 360;
  const Y = lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const aneis = g => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
  geos.forEach(({ g }) => aneis(g).forEach(r => r.forEach(([lo, la]) => { const x = X(lo), y = Y(la); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); })));
  const largura = Math.max(caixa.clientWidth || 360, 280) * Math.min(devicePixelRatio || 1, 2);
  const dx = Math.max(x1 - x0, 1e-7), dy = Math.max(y1 - y0, 1e-7);
  const z = Math.max(3, Math.min(18, Math.floor(Math.log2(largura / (Math.max(dx, dy * 1.2) * 256)))));
  const esc256 = 256 * 2 ** z;
  const folga = 0.05 * Math.max(dx, dy) * esc256;
  const w = dx * esc256 + 2 * folga, h = dy * esc256 + 2 * folga;
  const vh = Math.max(h, w * 0.6), vw = Math.max(w, vh / 1.4); // mapa nem achatado nem comprido demais, com tudo dentro
  const vx = (x0 + x1) / 2 * esc256 - vw / 2, topo = (y0 + y1) / 2 * esc256 - vh / 2;
  const px = ([lo, la]) => (X(lo) * esc256 - vx).toFixed(1) + ' ' + (Y(la) * esc256 - topo).toFixed(1);
  let tiles = '';
  const comSatelite = opcoes.satelite !== false && navigator.onLine;
  if (comSatelite) {
    const n = 2 ** z;
    for (let ty = Math.floor(topo / 256); ty <= Math.floor((topo + vh) / 256); ty++) {
      for (let tx = Math.floor(vx / 256); tx <= Math.floor((vx + vw) / 256); tx++) {
        if (ty < 0 || ty >= n) continue;
        tiles += `<image href="${SAT}${z}/${ty}/${((tx % n) + n) % n}" x="${tx * 256 - vx}" y="${ty * 256 - topo}" width="256.5" height="256.5"/>`;
      }
    }
  }
  const fonte = Math.max(10, Math.min(vw / 26, 28));
  const caminhos = geos.map(({ t, g }) => {
    const d = aneis(g).map(r => 'M' + r.map(px).join('L') + 'Z').join('');
    return `<path data-t="${esc(t.id)}" class="${t.id === opcoes.selecionado ? 'sel' : ''}" d="${d}"/>`;
  }).join('');
  // rótulo do tamanho do talhão: some quando não cabe
  const rotulos = geos.map(({ t, g }) => {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    aneis(g).forEach(r => r.forEach(([lo, la]) => { const x = X(lo), y = Y(la); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }));
    const nome = String(t.nome).slice(0, 18);
    const f = Math.min(fonte, (a1 - a0) * esc256 / (0.62 * Math.max(nome.length, 2)), (b1 - b0) * esc256 * 0.45);
    if (f < fonte * 0.3 && t.id !== opcoes.selecionado) return '';
    const [a, b] = px([Number(t.lng), Number(t.lat)]).split(' ');
    return `<text x="${a}" y="${b}" style="font-size:${Math.max(f, fonte * 0.3).toFixed(1)}px" class="${t.id === opcoes.selecionado ? 'sel' : ''}">${esc(nome)}</text>`;
  }).join('');
  let eu = '';
  if (opcoes.ponto) { const [a, b] = px([opcoes.ponto.lng, opcoes.ponto.lat]).split(' '); eu = `<g class="eu"><circle cx="${a}" cy="${b}" r="${(fonte * 0.45).toFixed(1)}"/></g>`; }
  caixa.style.aspectRatio = (vw / vh).toFixed(3);
  caixa.innerHTML = `<svg viewBox="0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}" role="img" aria-label="Mapa dos talhões" style="--f:${fonte.toFixed(1)}px">
    <g class="sat">${tiles}</g><g class="talh">${caminhos}</g><g class="rot">${rotulos}</g>${eu}</svg>
    ${comSatelite ? '<span class="credito">Imagem: Esri, Maxar, Earthstar Geographics</span>' : '<span class="credito">Sem sinal: só os contornos</span>'}`;
  if (opcoes.aoTocar) caixa.querySelector('svg').addEventListener('click', e => { const p = e.target.closest('path[data-t]'); if (p) opcoes.aoTocar(p.dataset.t); });
}

function itemTalhao(t, sel, apagavel, cult) {
  const extra = [cult === undefined && t.cultura, ha(Number(t.area_ha) || 0)].filter(Boolean).join(' · ');
  return `<li data-t="${esc(t.id)}" class="${sel ? 'sel' : ''}" tabindex="0" role="button"><div class="lin"><b>${esc(t.nome)}</b><span class="num">${esc(extra)}</span></div>
    ${cult !== undefined ? `<button type="button" class="cult${cult ? ' tem' : ''}" data-cultura="${esc(t.id)}" aria-label="Cultura do talhão ${esc(t.nome)}">${esc(cult || '+ Cultura')}</button>` : ''}
    ${apagavel ? `<button type="button" class="link perigo apagar-t" data-apagar-talhao="${esc(t.id)}">Apagar este talhão</button>` : ''}</li>`;
}
// ---------- cultura do talhão por safra ----------
/** Safra em andamento: vira em julho (de jul/2026 a jun/2027 é 2026/27). */
const safraDe = ano => ano + '/' + p2((ano + 1) % 100);
const anoSafra = (d = new Date()) => d.getFullYear() - (d.getMonth() < 6 ? 1 : 0);
let safraSel = safraDe(anoSafra());
const culturaEm = (v, id, safra = safraSel) => v.culturas.find(c => c.talhao_id === id && c.safra === safra)?.cultura || '';
/** Da próxima safra até 5 atrás, mais as que já têm registro. */
function safrasPara(v, ts) {
  const ids = new Set(ts.map(t => t.id)), a = anoSafra(), l = new Set([safraSel]);
  for (let i = 1; i >= -5; i--) l.add(safraDe(a + i));
  v.culturas.forEach(c => { if (ids.has(c.talhao_id)) l.add(c.safra); });
  return [...l].sort().reverse();
}
/** "Soja 320 ha · Milho 80 ha · sem cultura 40 ha", da maior área para a menor. */
function resumoCulturas(v, ts) {
  const soma = new Map();
  let sem = 0;
  ts.forEach(t => { const c = culturaEm(v, t.id), a = Number(t.area_ha) || 0; if (c) soma.set(c, (soma.get(c) || 0) + a); else sem += a; });
  if (!soma.size) return 'Nenhuma cultura marcada nesta safra.';
  return [...soma].sort((a, b) => b[1] - a[1]).map(([c, a]) => c + ' ' + ha(a)).concat(sem ? ['sem cultura ' + ha(sem)] : []).join(' · ');
}
let cultTela = null; // { t, faz, ts }
function abrirCultura(t, faz, ts) {
  const v = visao(), atual = culturaEm(v, t.id);
  cultTela = { t, faz, ts };
  $('cult-tit').textContent = nomeTalhao(t);
  $('cult-sub').textContent = 'Safra ' + safraSel + ' · ' + ha(Number(t.area_ha) || 0);
  const daLista = CULTURAS.includes(atual);
  $('cult-lista').innerHTML = CULTURAS.map(c => `<label><input type="radio" name="cult" value="${esc(c)}"${c === atual ? ' checked' : ''}><span>${esc(c)}</span></label>`).join('');
  $('cult-outra').value = daLista ? '' : atual;
  const vazios = ts.filter(x => x.id !== t.id && !culturaEm(v, x.id)).length;
  $('cult-todos').checked = false;
  $('cult-todos-l').hidden = !vazios;
  $('cult-todos-t').textContent = vazios === 1 ? 'Usar também no outro talhão sem cultura' : 'Usar também nos outros ' + vazios + ' talhões sem cultura';
  const hist = v.culturas.filter(c => c.talhao_id === t.id && c.safra !== safraSel).sort((a, b) => b.safra.localeCompare(a.safra));
  $('cult-hist').innerHTML = (hist.length ? '<b>Outras safras</b>' + hist.map(c => `<span>${esc(c.safra)}: ${esc(c.cultura)}</span>`).join('') : '')
    + (t.cultura ? `<span>No shapefile: ${esc(t.cultura)}</span>` : '');
  $('cult-tirar').hidden = !atual;
  $('msg-cult').textContent = '';
  $('dlg-cult').showModal();
}
function gravarCultura(cultura) {
  const { t, faz, ts } = cultTela, v = visao();
  const itens = { [t.id]: cultura };
  if (cultura && $('cult-todos').checked) ts.forEach(x => { if (x.id !== t.id && !culturaEm(v, x.id)) itens[x.id] = cultura; });
  const id = faz.id + '|' + safraSel + '|1';
  // vários talhões seguidos da mesma safra vão num envio só
  const antes = regDe(fila.find(f => f.acao === 'salvarCulturas' && regDe(f).id === id))?.itens || {};
  $('dlg-cult').close();
  enfileirar('salvarCulturas', { id, nome: 'culturas da safra ' + safraSel, produtor_id: faz.produtor_id, fazenda_id: faz.id, safra: safraSel, epoca: '1', itens: { ...antes, ...itens } });
}
$('cult-outra').addEventListener('input', () => { if ($('cult-outra').value.trim()) document.querySelectorAll('#cult-lista input').forEach(i => { i.checked = false; }); });
$('cult-lista').addEventListener('change', () => { $('cult-outra').value = ''; });
$('cult-cancelar').addEventListener('click', () => $('dlg-cult').close());
$('cult-tirar').addEventListener('click', () => gravarCultura(''));
$('f-cult').addEventListener('submit', e => {
  e.preventDefault();
  const digitada = $('cult-outra').value.trim().slice(0, 40);
  const c = digitada ? CULTURAS.find(x => x.toLowerCase() === digitada.toLowerCase()) || digitada : document.querySelector('#cult-lista input:checked')?.value;
  if (!c) { $('msg-cult').textContent = 'Escolha a cultura ou escreva em "Outra".'; return; }
  gravarCultura(c);
});
const ordemNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR', { numeric: true });

function desenharPropriedade(p, v) {
  const faz = v.fazendas.filter(f => f.produtor_id === p.id).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  if (!faz.some(f => f.id === fazProp)) fazProp = faz[0]?.id || null;
  $('prop-fazendas').innerHTML = faz.length > 1 ? faz.map(f => `<button type="button" data-faz="${esc(f.id)}" aria-pressed="${f.id === fazProp}">${esc(f.nome)}</button>`).join('') : '';
  $('prop-fazendas').hidden = faz.length < 2;
  $('btn-shp').hidden = !faz.length;
  if (!faz.length) {
    $('prop-conteudo').innerHTML = '<div class="cartao breve"><b>Cadastre uma fazenda primeiro</b><p>Os talhões ficam ligados a uma fazenda. Cadastre em <b>Dados</b> e volte aqui para enviar o shapefile.</p><button type="button" class="btn-linha" id="prop-ir-dados">+ Cadastrar fazenda</button></div>';
    $('prop-ir-dados').onclick = () => { abaAtual = 'dados'; desenharProdutor(); abrirFazenda(null); };
    return;
  }
  const f = faz.find(x => x.id === fazProp);
  const arqs = v.arquivos.filter(x => x.fazenda_id === f.id).sort((a, b) => new Date(a.enviado_em || 0) - new Date(b.enviado_em || 0));
  const ts = v.talhoes.filter(x => x.fazenda_id === f.id).sort(ordemNome);
  $('btn-shp').textContent = ts.length ? '+ Adicionar outro shapefile (.zip)' : 'Enviar shapefile (.zip)';
  if (!ts.length) {
    $('prop-conteudo').innerHTML = `<div class="cartao breve"><b>${esc(f.nome)}: sem talhões</b><p>Envie o .zip do shapefile com os talhões desta fazenda. O app desenha o mapa, calcula a área de cada talhão e guarda o arquivo original no Drive.</p></div>`;
    return;
  }
  const total = ts.reduce((s, x) => s + (Number(x.area_ha) || 0), 0);
  const nDe = a => ts.filter(x => x.arquivo_id === a.id).length || Number(a.n_talhoes) || 0;
  $('prop-conteudo').innerHTML = `<div class="perfil-cab"><h2>${esc(f.nome)}</h2><span class="cont">${pill(arqs.some(a => a._pend) || ts.some(x => x._pend) || v.culturas.some(c => c._pend && c.fazenda_id === f.id))}</span></div>
    <div class="mapa" id="prop-mapa"></div>
    <button type="button" class="btn-s onde" id="prop-onde">Onde estou?</button>
    <p class="resumo"><b>${ts.length} ${ts.length === 1 ? 'talhão' : 'talhões'} · ${ha(total)}</b></p>
    ${arqs.length ? `<div class="cab-lista"><h2>Shapefiles</h2><span class="cont">${arqs.length}</span></div>
    <ul class="lista arquivos" id="prop-arqs">${arqs.map(a => `<li><div class="lin"><b>${esc(a.nome_arquivo || 'shapefile')}</b>${a._pend ? pill(true) : ''}</div>
      <small>${esc([nDe(a) + (nDe(a) === 1 ? ' talhão' : ' talhões'), a.area_total_ha !== '' && a.area_total_ha !== undefined ? ha(Number(a.area_total_ha) || 0) : '', a.enviado_em ? dataBR(a.enviado_em) : ''].filter(Boolean).join(' · '))}${a.drive_url_zip ? ` · <a href="${esc(a.drive_url_zip)}" target="_blank" rel="noopener">no Drive</a>` : ''}</small>
      <button type="button" class="link perigo" data-apagar-arq="${esc(a.id)}">Apagar este shapefile</button></li>`).join('')}</ul>` : ''}
    <div class="cab-lista"><h2>Talhões</h2><span class="cont">${ts.length}</span></div>
    <div class="safra"><label for="safra-ano">Safra</label><select id="safra-ano">${safrasPara(v, ts).map(s => `<option${s === safraSel ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <p class="safra-res">${esc(resumoCulturas(v, ts))}</p>
    <ul class="lista talhoes" id="prop-lista">${ts.map(x => itemTalhao(x, x.id === talhaoSel, true, culturaEm(v, x.id))).join('')}</ul>
    <p class="nota">Escolha a safra e toque em <b>+ Cultura</b> para marcar o que está plantado. Toque num talhão (na lista ou no mapa) para destacar e, se quiser, apagar só ele.</p>`;
  $('safra-ano').onchange = e => { safraSel = e.target.value; desenharProdutor(); };
  if ($('prop-arqs')) $('prop-arqs').onclick = e => { const b = e.target.closest('[data-apagar-arq]'); if (b) apagarShapefile(arqs.find(a => a.id === b.dataset.apagarArq)); };
  const redesenharMapa = () => desenharMapa($('prop-mapa'), ts, { selecionado: talhaoSel, aoTocar: selecionar, ponto: pontoEu });
  $('prop-onde').onclick = ondeEstou;
  const selecionar = id => {
    talhaoSel = talhaoSel === id ? null : id;
    redesenharMapa();
    document.querySelectorAll('#prop-lista li').forEach(li => li.classList.toggle('sel', li.dataset.t === talhaoSel));
    document.querySelector('#prop-lista li.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  requestAnimationFrame(redesenharMapa);
  $('prop-lista').onclick = e => {
    const ap = e.target.closest('[data-apagar-talhao]');
    if (ap) { apagarTalhao(ts.find(x => x.id === ap.dataset.apagarTalhao)); return; }
    const cu = e.target.closest('[data-cultura]');
    if (cu) { abrirCultura(ts.find(x => x.id === cu.dataset.cultura), f, ts); return; }
    const li = e.target.closest('li[data-t]'); if (li) { selecionar(li.dataset.t); $('prop-mapa').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
}
/** Tira um talhão só. Se ele ainda espera sinal dentro de um shapefile novo, sai desse envio. */
function apagarTalhao(t) {
  if (!t || !window.confirm?.('Apagar o talhão "' + t.nome + '"? Calibrações e observações já feitas nele continuam salvas.')) return;
  talhaoSel = null;
  const item = fila.find(f => f.acao === 'salvarPropriedade' && regDe(f)?.id === t.arquivo_id);
  if (item) {
    const prop = regDe(item);
    prop.talhoes = prop.talhoes.filter(x => x.id !== t.id);
    if (!prop.talhoes.length) { fila.splice(fila.indexOf(item), 1); idb.apagar('zip_' + prop.id).catch(() => { }); }
    guardar(chaveFila(), fila);
    redesenhar();
    return;
  }
  enfileirar('apagarTalhao', { id: t.id, produtor_id: t.produtor_id || prodAtual });
}
/** Tira um shapefile e os talhões dele. Se ainda não subiu, só sai da fila. */
function apagarShapefile(a) {
  if (!a) return;
  if (!window.confirm?.('Apagar o shapefile "' + (a.nome_arquivo || 'sem nome') + '" e os talhões dele? Calibrações e observações já feitas nesses talhões continuam salvas.')) return;
  const i = fila.findIndex(f => f.acao === 'salvarPropriedade' && regDe(f)?.id === a.id);
  if (i >= 0) {
    fila.splice(i, 1);
    guardar(chaveFila(), fila);
    idb.apagar('zip_' + a.id).catch(() => { });
    redesenhar();
    return;
  }
  talhaoSel = null;
  enfileirar('apagarArquivo', { id: a.id, produtor_id: a.produtor_id || prodAtual, fazenda_id: a.fazenda_id });
}
/** Marca a posição do celular no mapa e destaca o talhão onde ele está. */
function ondeEstou() {
  const msg = $('msg-prop'), b = $('prop-onde');
  if (!navigator.geolocation) { msg.textContent = 'Este aparelho não informa a localização.'; return; }
  b.disabled = true; b.textContent = 'Procurando…';
  navigator.geolocation.getCurrentPosition(p => {
    pontoEu = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) };
    const v = visao(), t = talhaoEm(pontoEu.lat, pontoEu.lng, prodAtual, v);
    if (t) { fazProp = t.fazenda_id; talhaoSel = t.id; }
    desenharProdutor();
    $('msg-prop').classList.add('ok');
    $('msg-prop').textContent = (t ? 'Você está em: ' + nomeTalhao(t) + (v.fazendas.length > 1 ? ' (' + (v.fazendas.find(f => f.id === t.fazenda_id)?.nome || '') + ')' : '') : 'Você está fora dos talhões cadastrados') + ' · ±' + pontoEu.precisao + ' m';
  }, e => {
    b.disabled = false; b.textContent = 'Onde estou?';
    msg.classList.remove('ok');
    msg.textContent = e.code === 1 ? 'Localização bloqueada: permita o acesso à localização para o app.' : 'Não consegui a localização agora. Tente de novo a céu aberto.';
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
}
$('prop-fazendas').addEventListener('click', e => { const b = e.target.closest('button[data-faz]'); if (b) { fazProp = b.dataset.faz; talhaoSel = null; desenharProdutor(); } });
$('btn-shp').addEventListener('click', () => { $('msg-prop').textContent = ''; $('msg-prop').classList.remove('ok'); $('shp-arquivo').value = ''; $('shp-arquivo').click(); });

// ---------- importação ----------
const FUSOS = [18, 19, 20, 21, 22, 23, 24, 25];
const UF_FUSO = { AC: 19, AM: 20, RR: 20, RO: 20, PA: 22, AP: 22, MT: 21, MS: 21, GO: 22, DF: 23, TO: 22, MA: 23, PI: 23, CE: 24, RN: 25, PB: 25, PE: 24, AL: 24, SE: 24, BA: 24, MG: 23, ES: 24, RJ: 23, SP: 23, PR: 22, SC: 22, RS: 22 };
$('shp-fuso').innerHTML = FUSOS.map(n => `<option value="${n}">${n} Sul</option>`).join('');
$('shp-datum').innerHTML = Object.entries(PipeShp.DATUNS).map(([k, d]) => `<option value="${k}">${d.nome}</option>`).join('');

$('shp-arquivo').addEventListener('change', async () => {
  const arq = $('shp-arquivo').files[0];
  if (!arq) return;
  const msg = $('msg-prop');
  if (arq.size > 150 * 1024 * 1024) { msg.textContent = 'O arquivo passa de 150 MB. Envie só as camadas dos talhões.'; return; }
  msg.textContent = 'Lendo o arquivo…';
  try {
    const ent = PipeShp.abrirZip(await arq.arrayBuffer());
    const grupos = await PipeShp.listarCamadas(ent);
    const pol = grupos.filter(g => g.tipo === 'poligono');
    if (!pol.length) {
      const outros = grupos.map(g => g.nome + ' (' + g.tipo + ')').slice(0, 6).join(', ');
      msg.textContent = grupos.length ? 'Esse .zip não tem camada de polígonos. Achei: ' + outros + '. Os talhões precisam ser polígonos.' : 'Não achei shapefile (.shp) nesse .zip.';
      return;
    }
    msg.textContent = '';
    const p = visao().produtores.find(x => x.id === prodAtual);
    const f = visao().fazendas.find(x => x.id === fazProp);
    importacao = { nomeArquivo: arq.name, grupos: pol, lidos: new Map(), fazenda: f, produtor: p };
    $('shp-quem').textContent = f.nome + ' · ' + arq.name;
    $('shp-camada').innerHTML = pol.map((g, i) => `<option value="${i}">${esc(g.nome)}${g.camadas.length > 1 ? ' (' + g.camadas.length + ' arquivos, um por pasta)' : ''}</option>`).join('');
    $('shp-fuso').value = String(UF_FUSO[String(p?.uf || '').toUpperCase()] || 22);
    $('shp-datum').value = 'SIRGAS2000';
    $('msg-shp').textContent = '';
    history.pushState({ tela: 'tela-shp' }, '');
    mostrar('tela-shp');
    scrollTo(0, 0);
    await trocarCamada();
  } catch (e) {
    console.warn(e);
    msg.textContent = e.codigo ? e.message : 'Não consegui ler esse arquivo: ' + e.message;
  }
});

async function trocarCamada() {
  const imp = importacao;
  const i = Number($('shp-camada').value);
  if (!imp.lidos.has(i)) imp.lidos.set(i, await PipeShp.lerGrupo(imp.grupos[i]));
  const lido = imp.lidos.get(i);
  const opc = (sel, extras) => extras.concat(lido.campos.map(c => [c, c])).map(([v, n]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const nomeSug = lido.multiplas ? '__pasta' : PipeShp.sugerirCampo(lido, PipeShp.RE_NOME) || '__numero';
  $('shp-nome').innerHTML = opc(nomeSug, (lido.multiplas ? [['__pasta', 'Nome da pasta']] : []).concat([['__numero', 'Numerar (Talhão 1, 2…)']]));
  $('shp-cultura').innerHTML = opc(PipeShp.sugerirCampo(lido, PipeShp.RE_CULT), [['', 'Não informar']]);
  try { imp.proj = PipeShp.detectarProjecao(lido.prj, lido.bbox); imp.erroProj = null; } catch (e) { imp.proj = null; imp.erroProj = e.message; }
  $('shp-utm').hidden = !(imp.proj && imp.proj.tipo === 'pedir');
  previa();
}

function previa() {
  const imp = importacao;
  const lido = imp.lidos.get(Number($('shp-camada').value));
  const msg = $('msg-shp');
  msg.textContent = '';
  imp.resultado = null;
  let proj = imp.proj;
  if (proj && proj.tipo === 'pedir') proj = PipeShp.projecaoUtm(Number($('shp-fuso').value), true, $('shp-datum').value);
  $('shp-proj').textContent = imp.erroProj || ('Projeção: ' + (proj ? proj.nome : '') + (proj && proj.datum && /SAD69|CORREGO/.test(proj.datum) ? ' (convertida para SIRGAS 2000)' : ''));
  if (!proj) { $('shp-mapa').innerHTML = ''; $('shp-lista').innerHTML = ''; $('shp-resumo').textContent = ''; $('shp-salvar').disabled = true; return; }
  try {
    imp.resultado = PipeShp.montarTalhoes(lido, { projecao: proj, campoNome: $('shp-nome').value, campoCultura: $('shp-cultura').value });
    imp.projNome = proj.nome;
  } catch (e) {
    msg.textContent = e.message;
    $('shp-salvar').disabled = true;
    return;
  }
  const r = imp.resultado;
  r.talhoes.forEach(t => { t.id = t.id || uuid(); });
  $('shp-salvar').disabled = false;
  const ts = [...r.talhoes].sort(ordemNome);
  desenharMapa($('shp-mapa'), ts, {});
  $('shp-resumo').innerHTML = `<b>${ts.length} ${ts.length === 1 ? 'talhão' : 'talhões'} · ${ha(r.area_total)}</b>`;
  const areaFaz = numero(imp.fazenda.area_total_ha);
  // os talhões novos se somam aos dos shapefiles que a fazenda já tem
  const jaTem = visao().talhoes.filter(t => t.fazenda_id === imp.fazenda.id).reduce((s, t) => s + (Number(t.area_ha) || 0), 0);
  imp.areaNova = Math.round((jaTem + r.area_total) * 100) / 100;
  const difere = !(areaFaz > 0) || Math.abs(areaFaz - imp.areaNova) / imp.areaNova > 0.02;
  $('shp-area-faz').hidden = !difere;
  $('shp-usar-area').checked = !(areaFaz > 0);
  $('shp-usar-area-txt').textContent = (areaFaz > 0 ? `Atualizar a área total da fazenda de ${ha(areaFaz)} para ${ha(imp.areaNova)}` : `Usar ${ha(imp.areaNova)} como área total da fazenda`) + (jaTem ? ' (somando os shapefiles que ela já tem)' : '');
  const max = 60;
  $('shp-lista').innerHTML = ts.slice(0, max).map(t => itemTalhao(t, false)).join('') + (ts.length > max ? `<li class="mais">e mais ${ts.length - max} talhões</li>` : '');
}
$('shp-camada').addEventListener('change', () => trocarCamada().catch(e => { $('msg-shp').textContent = e.message; }));
['shp-nome', 'shp-cultura', 'shp-fuso', 'shp-datum'].forEach(id => $(id).addEventListener('change', previa));

const paraBase64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

$('f-shp').addEventListener('submit', async e => {
  e.preventDefault();
  const imp = importacao;
  if (!imp || !imp.resultado) return;
  const botao = $('shp-salvar');
  botao.disabled = true;
  try {
    const grupo = imp.grupos[Number($('shp-camada').value)];
    const id = uuid();
    // guarda só a camada usada, num .zip enxuto, para subir ao Drive quando houver sinal
    const arquivos = [];
    for (const c of grupo.camadas) for (const [ext, ent] of Object.entries(c.arquivos)) arquivos.push({ nome: c.base + '.' + ext, dados: await ent.ler() });
    const zip = await PipeShp.montarZip(arquivos);
    let zipRef = false;
    if (zip.length <= 12 * 1024 * 1024) { await idb.guardar('zip_' + id, paraBase64(zip)); zipRef = true; }
    const prop = {
      id, fazenda_id: imp.fazenda.id, produtor_id: imp.fazenda.produtor_id,
      nome_arquivo: imp.nomeArquivo.replace(/\.zip$/i, '') + (imp.grupos.length > 1 ? ' - ' + grupo.nome : '') + '.zip',
      camada: grupo.nome, projecao: imp.projNome, zip_ref: zipRef, adicionar: true,
      talhoes: imp.resultado.talhoes.map(t => ({ id: t.id, nome: t.nome, cultura: t.cultura, area_ha: t.area_ha, lat: t.lat, lng: t.lng, contorno: t.contorno, atributos: t.atributos }))
    };
    if (!$('shp-area-faz').hidden && $('shp-usar-area').checked) {
      enfileirar('salvarFazenda', { ...semExtras(imp.fazenda), area_total_ha: String(imp.areaNova ?? imp.resultado.area_total) });
    }
    enfileirar('salvarPropriedade', prop);
    fazProp = imp.fazenda.id;
    talhaoSel = null;
    abaAtual = 'propriedade';
    importacao = null;
    history.back();
    if (!zipRef) setTimeout(() => { $('msg-prop').textContent = 'Os talhões foram salvos, mas o .zip passou de 12 MB e não vai para o Drive.'; }, 300);
  } catch (x) {
    $('msg-shp').textContent = 'Não consegui salvar: ' + x.message;
  } finally {
    botao.disabled = false;
  }
});
const semExtras = f => { const { _pend, ...r } = f; return r; };

// ---------- localização do celular e talhão automático ----------
let gpsParar = null;
/** Acompanha o GPS enquanto a tela está aberta e devolve a melhor posição (menor erro) dos últimos 2 minutos. */
function seguirGps(cb) {
  pararGps();
  if (!navigator.geolocation) { cb({ erro: 'Este aparelho não informa a localização.' }); return; }
  let melhor = null;
  const id = navigator.geolocation.watchPosition(p => {
    const x = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.max(1, Math.round(p.coords.accuracy)), em: Date.now() };
    if (!melhor || x.precisao <= melhor.precisao || x.em - melhor.em > 120000) melhor = x;
    cb(melhor);
  }, e => cb(melhor || { erro: e.code === 1 ? 'Localização bloqueada: permita o acesso à localização para o app nas configurações do celular.' : 'Procurando sinal de GPS…' }),
  { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
  gpsParar = () => navigator.geolocation.clearWatch(id);
}
function pararGps() { if (gpsParar) { gpsParar(); gpsParar = null; } }

const fazendasDe = (prodId, v) => v.fazendas.filter(f => f.produtor_id === prodId).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
const talhoesDe = (prodId, v) => { const fz = new Set(fazendasDe(prodId, v).map(f => f.id)); return v.talhoes.filter(t => fz.has(t.fazenda_id)); };
/** Talhão do produtor que contém o ponto (ou null). */
function talhaoEm(lat, lng, prodId, v) {
  for (const t of talhoesDe(prodId, v)) {
    try { if (PipeShp.pontoNoContorno(lng, lat, JSON.parse(contornoDe(t)))) return t; } catch (e) { }
  }
  return null;
}
const nomeTalhao = t => (/^\d/.test(t.nome) ? 'Talhão ' : '') + t.nome;
const fmtCoord = g => g.lat.toFixed(5) + ', ' + g.lng.toFixed(5);
const arred = (n, c) => Math.round(n * 10 ** c) / 10 ** c;

// bloco "onde": GPS, fazenda e talhão (tela de calibração e de observação)
const ondeTela = {};
function iniciarLocal(pre) {
  const v = visao();
  const faz = fazendasDe(prodAtual, v);
  $(pre + '-faz').innerHTML = '<option value="">Não informar</option>' + faz.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('');
  $(pre + '-faz').value = faz.some(f => f.id === fazProp) ? fazProp : faz[0]?.id || '';
  talhoesLocal(pre);
  ondeTela[pre] = { gps: null, manual: false };
  const el = $(pre + '-gps');
  el.textContent = 'Procurando sua localização…';
  el.className = 'gps busca';
  seguirGps(g => atualizarLocal(pre, g));
}
function talhoesLocal(pre) {
  const ts = visao().talhoes.filter(t => t.fazenda_id === $(pre + '-faz').value).sort(ordemNome);
  $(pre + '-talhao').innerHTML = '<option value="">Não informar</option>' + ts.map(t => `<option value="${esc(t.id)}">${esc(t.nome)}</option>`).join('');
  $(pre + '-talhao').disabled = !ts.length;
}
function atualizarLocal(pre, g) {
  const L = ondeTela[pre], el = $(pre + '-gps');
  if (!L) return;
  if (g.erro) { el.textContent = g.erro; el.className = 'gps fraco'; return; }
  L.gps = g;
  const v = visao();
  const t = talhaoEm(g.lat, g.lng, prodAtual, v);
  if (t && !L.manual) { $(pre + '-faz').value = t.fazenda_id; talhoesLocal(pre); $(pre + '-talhao').value = t.id; }
  const onde = t ? ' · ' + nomeTalhao(t) + ' (detectado)' : talhoesDe(prodAtual, v).length ? ' · fora dos talhões cadastrados' : '';
  el.textContent = fmtCoord(g) + ' · ±' + g.precisao + ' m' + onde;
  el.className = 'gps' + (g.precisao > 30 ? ' fraco' : ' bom');
}
function dadosLocal(pre) {
  const g = ondeTela[pre]?.gps;
  return { fazenda_id: $(pre + '-faz').value, talhao_id: $(pre + '-talhao').value, lat: g ? arred(g.lat, 6) : '', lng: g ? arred(g.lng, 6) : '', precisao_m: g ? g.precisao : '' };
}
['cal', 'obs'].forEach(pre => {
  $(pre + '-faz').addEventListener('change', () => { ondeTela[pre] && (ondeTela[pre].manual = true); talhoesLocal(pre); });
  $(pre + '-talhao').addEventListener('change', () => { ondeTela[pre] && (ondeTela[pre].manual = true); });
});

// ---------- fotos ----------
// Cada foto é reduzida no celular (lado maior 1600 px) e ganha uma miniatura que fica na planilha.
// A foto inteira espera sinal no IndexedDB e sobe para o Drive na fila, depois do registro a que pertence.
const MAX_FOTOS = 10;
const fotosTela = {};
let minis = {}; // miniaturas das fotos já enviadas (IndexedDB)
const chaveMini = () => 'mini_' + sess.usuario.id;
const miniDe = f => f.miniatura || minis[f.id] || '';

async function abrirImagem(arquivo) {
  if (window.createImageBitmap) { try { return await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch (e) { } }
  const url = URL.createObjectURL(arquivo);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
function telaReduzida(img, lado) {
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
  const k = Math.min(1, lado / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const reduzir = (img, lado, qualidade) => telaReduzida(img, lado).toDataURL('image/jpeg', qualidade);
function iniciarFotos(pre) { fotosTela[pre] = []; desenharFotosTela(pre); }
function desenharFotosTela(pre) {
  const l = fotosTela[pre] || [];
  $(pre + '-fotos').innerHTML = l.map(f => `<div class="mini-foto"><img src="${esc(f.mini)}" alt="Foto nova"><button type="button" class="tirar" data-tirar="${esc(f.id)}" aria-label="Tirar esta foto">×</button></div>`).join('');
  document.querySelector(`[data-add-foto="${pre}"]`).hidden = l.length >= MAX_FOTOS;
}
document.querySelectorAll('[data-add-foto]').forEach(b => b.addEventListener('click', () => { const i = $(b.dataset.addFoto + '-foto-in'); i.value = ''; i.click(); }));
['cal', 'obs', 'vis'].forEach(pre => {
  $(pre + '-foto-in').addEventListener('change', async e => {
    const msg = $('msg-' + pre);
    const arqs = [...e.target.files].slice(0, MAX_FOTOS - fotosTela[pre].length);
    msg.textContent = arqs.length ? 'Preparando ' + (arqs.length === 1 ? 'a foto…' : arqs.length + ' fotos…') : '';
    msg.classList.add('ok');
    for (const a of arqs) {
      try {
        const img = await abrirImagem(a);
        let mini = reduzir(img, 240, 0.6);
        if (mini.length > 38000) mini = reduzir(img, 160, 0.5);
        fotosTela[pre].push({ id: uuid(), full: reduzir(img, 1600, 0.8), mini, tirada_em: new Date(a.lastModified || Date.now()).toISOString() });
        img.close?.();
      } catch (x) { console.warn(x); msg.classList.remove('ok'); msg.textContent = 'Não consegui abrir uma das imagens (' + a.name + ').'; }
    }
    if (msg.classList.contains('ok')) msg.textContent = '';
    msg.classList.remove('ok');
    if (pre === 'cal') calMexida = true; else if (pre === 'obs') obsMexida = true; else visMexida = true;
    desenharFotosTela(pre);
  });
  $(pre + '-fotos').addEventListener('click', e => {
    const b = e.target.closest('[data-tirar]');
    if (b) { fotosTela[pre] = fotosTela[pre].filter(f => f.id !== b.dataset.tirar); desenharFotosTela(pre); }
  });
});
/** Guarda as fotos da tela no aparelho e põe na fila, ligadas ao registro. Devolve quantas não couberam. */
async function salvarFotos(pre, refTipo, refId, loc, lista = fotosTela[pre] || [], prodId = prodAtual) {
  let falhou = 0;
  if (lista === fotosTela[pre]) fotosTela[pre] = [];
  for (const f of lista) {
    try { await idb.guardar('foto_' + f.id, f.full.slice(f.full.indexOf(',') + 1)); }
    catch (e) { falhou++; continue; }
    enfileirar('salvarFoto', { id: f.id, produtor_id: prodId, ref_tipo: refTipo, ref_id: refId, miniatura: f.mini, tirada_em: f.tirada_em, lat: loc.lat ?? '', lng: loc.lng ?? '', precisao_m: loc.precisao_m ?? '', foto_ref: true });
  }
  return falhou;
}
/** Posição do celular para as fotos da visita: espera no máximo alguns segundos; sem GPS, a foto vai sem local. */
const posicaoRapida = () => new Promise(ok => {
  if (!navigator.geolocation) return ok({});
  const t = setTimeout(() => ok({}), 6000);
  navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); ok({ lat: arred(p.coords.latitude, 6), lng: arred(p.coords.longitude, 6), precisao_m: Math.round(p.coords.accuracy) }); },
    () => { clearTimeout(t); ok({}); }, { enableHighAccuracy: true, maximumAge: 120000, timeout: 6000 });
});
const miniaturas = fotos => fotos.length ? `<div class="minis">${fotos.map(f => `<button type="button" class="mini-foto" data-foto="${esc(f.id)}" aria-label="Ver foto">${miniDe(f) ? `<img src="${esc(miniDe(f))}" alt="" loading="lazy">` : '<span>foto</span>'}</button>`).join('')}</div>` : '';
let fotoVendo = '', fotoCheia = null; // fotoCheia: { id, b64 } da foto aberta, em tamanho grande
/** Aba Galeria: as fotos do botão da câmera, da mais nova para a mais antiga, separadas por dia. */
function desenharGaleria(p, v) {
  const fotos = v.fotos.filter(f => f.ref_tipo === 'produtor' && f.ref_id === p.id).sort((a, b) => new Date(b.tirada_em) - new Date(a.tirada_em));
  const dias = new Map();
  fotos.forEach(f => { const d = dataBR(f.tirada_em); if (!dias.has(d)) dias.set(d, []); dias.get(d).push(f); });
  $('galeria').innerHTML = [...dias].map(([d, l]) => `<h3 class="gal-dia">${esc(d)}</h3><div class="minis">${l.map(f => {
    const h = horaBR(f.tirada_em), m = miniDe(f);
    return `<button type="button" class="mini-foto" data-foto="${esc(f.id)}" aria-label="Ver foto de ${esc(d + ' ' + h)}">${m ? `<img src="${esc(m)}" alt="" loading="lazy">` : 'Foto'}<span>${esc(h)}${f._pend ? ' · ' + (semSinal() ? 'aguarda sinal' : 'enviando') : ''}</span></button>`;
  }).join('')}</div>`).join('');
  $('n-gal').textContent = fotos.length ? String(fotos.length) : '';
  $('vazio-gal').hidden = fotos.length > 0;
}
async function verFoto(id) {
  const f = visao().fotos.find(x => x.id === id);
  if (!f) return;
  fotoVendo = id; fotoCheia = null; fotoMsg('');
  const cheia = await idb.pegar('foto_' + f.id).catch(() => null);
  if (fotoVendo !== id) return;
  if (cheia) fotoCheia = { id, b64: cheia };
  $('foto-img').src = cheia ? 'data:image/jpeg;base64,' + cheia : miniDe(f);
  $('foto-leg').textContent = [dataBR(f.tirada_em) + ' ' + horaBR(f.tirada_em), f.lat !== '' && f.lat !== undefined ? fmtCoord({ lat: Number(f.lat), lng: Number(f.lng) }) : '', f._pend ? 'aguarda sinal para subir ao Drive' : ''].filter(Boolean).join(' · ');
  $('foto-drive').hidden = !f.drive_url;
  if (f.drive_url) $('foto-drive').href = f.drive_url;
  if (!$('dlg-foto').open) $('dlg-foto').showModal();
  // foto tirada em outro celular: mostra a miniatura e troca pela grande quando ela chegar do Drive
  if (cheia || !f.drive_url || semSinal()) return;
  try {
    const b = (await chamar('baixarFotos', { ids: [id] })).fotos?.[0]?.foto_base64;
    if (!b) return;
    idb.guardar('foto_' + id, b).catch(() => { });
    if (fotoVendo === id && $('dlg-foto').open) { fotoCheia = { id, b64: b }; $('foto-img').src = 'data:image/jpeg;base64,' + b; }
  } catch (e) { console.warn(e); } // fica a miniatura
}
document.addEventListener('click', e => { const b = e.target.closest('[data-foto]'); if (b) verFoto(b.dataset.foto); });
$('foto-fechar').addEventListener('click', () => $('dlg-foto').close());
function fotoMsg(txt, bom) { $('msg-foto').textContent = txt; $('msg-foto').classList.toggle('ok', !!bom); }
/** Salva a foto aberta no aparelho. No iPhone abre o menu do sistema ("Salvar Imagem" vai para Fotos); nos outros, baixa o arquivo. */
$('foto-salvar').addEventListener('click', async () => {
  const v = visao(), f = v.fotos.find(x => x.id === fotoVendo);
  if (!f) return;
  if (fotoCheia?.id !== f.id) {
    if (semSinal() || !f.drive_url) { fotoMsg('Esta foto foi tirada em outro aparelho. Conecte à internet para salvar.'); return; }
    const id = f.id;
    fotoMsg('Baixando a foto…', true); $('foto-salvar').disabled = true;
    try {
      const b = (await chamar('baixarFotos', { ids: [id] })).fotos?.[0]?.foto_base64;
      if (!b) throw new Error('foto não encontrada no Drive');
      idb.guardar('foto_' + id, b).catch(() => { });
      if (fotoVendo !== id) return;
      fotoCheia = { id, b64: b };
    } catch (e) { if (fotoVendo === id) fotoMsg('Não consegui baixar a foto: ' + e.message); return; }
    finally { $('foto-salvar').disabled = false; }
  }
  const q = new Date(f.tirada_em), dono = v.produtores.find(p => p.id === f.produtor_id)?.nome || '';
  const quando = isNaN(q) ? '' : q.getFullYear() + '-' + p2(q.getMonth() + 1) + '-' + p2(q.getDate()) + ' ' + horaBR(q);
  const nome = ['Foto', dono, quando].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '-') + '.jpg';
  const arq = new File([Uint8Array.from(atob(fotoCheia.b64), c => c.charCodeAt(0))], nome, { type: 'image/jpeg' });
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (iphone && navigator.canShare?.({ files: [arq] })) {
    try { await navigator.share({ files: [arq] }); fotoMsg(''); }
    catch (e) { if (e.name !== 'AbortError') fotoMsg('Toque de novo em Salvar no aparelho.', true); }
    return;
  }
  const url = URL.createObjectURL(arq), a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  fotoMsg('Foto salva nos downloads do aparelho.', true);
});

// ---------- foto avulsa: botão da câmera na ficha ----------
// Tira a foto, espera o GPS, escreve data, hora e coordenadas na imagem e manda para o Drive (Clientes / produtor / Fotos).
// Sem coordenadas a foto não é enviada: o aviso oferece procurar o GPS de novo.
const CAM_ERRO_BOM = 30, CAM_ESPERA = 10000, CAM_LIMITE = 25000;
let cam = null; // { prod, img, quando, gps, erro, desde, relogio, gpsId, semGps }
let camSome = 0;
function camMsg(txt, cls, some) {
  clearTimeout(camSome);
  $('cam-msg').textContent = txt;
  $('cam-msg').className = 'cam-msg' + (cls ? ' ' + cls : '');
  $('cam-msg').hidden = !txt;
  if (some) camSome = setTimeout(() => { $('cam-msg').hidden = true; }, some);
}
function camSemGps(c) { if (c.gpsId !== undefined) navigator.geolocation.clearWatch(c.gpsId); c.gpsId = undefined; }
function camFim(c) { clearInterval(c.relogio); camSemGps(c); c.img?.close?.(); c.img = null; if (cam === c) cam = null; }
// acompanha o GPS por conta própria: continua mesmo se a pessoa mudar de tela enquanto espera
function camGps(c) {
  camSemGps(c);
  if (!navigator.geolocation) { c.erro = 'Este aparelho não informa a localização.'; return; }
  c.gpsId = navigator.geolocation.watchPosition(p => {
    const g = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.max(1, Math.round(p.coords.accuracy)) };
    if (!c.gps || g.precisao <= c.gps.precisao) c.gps = g;
  }, e => { c.erro = e.code === 1 ? 'Localização bloqueada: permita o acesso à localização nas configurações do celular.' : ''; }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
$('btn-cam').addEventListener('click', () => {
  if (cam?.img) { // a anterior ainda espera o GPS
    if (!cam.semGps) return;
    if (!window.confirm?.('A foto anterior ainda não foi enviada. Descartar e tirar outra?')) return;
  }
  if (cam) camFim(cam);
  camMsg('');
  cam = { prod: prodAtual };
  $('cam-in').value = '';
  $('cam-in').click();
  camGps(cam); // o GPS já vai procurando enquanto a câmera está aberta
});
$('cam-in').addEventListener('cancel', () => { if (cam && !cam.img) camFim(cam); });
$('cam-in').addEventListener('change', async e => {
  const a = e.target.files[0], c = cam;
  if (!a || !c) return;
  // foto antiga da galeria receberia as coordenadas de agora: não vale como registro do local
  const quando = a.lastModified || Date.now();
  if (Date.now() - quando > 10 * 60e3) { camFim(c); return camMsg('Esta imagem é de ' + dataBR(quando) + '. Tire a foto na hora, com a câmera.', 'erro', 9000); }
  camMsg('Preparando a foto…');
  try { c.img = await abrirImagem(a); } catch (x) { console.warn(x); camFim(c); return camMsg('Não consegui abrir a foto. Tire de novo.', 'erro', 9000); }
  c.quando = new Date(quando);
  camEsperar(c);
});
function camEsperar(c) {
  c.semGps = false;
  c.desde = Date.now();
  c.relogio = setInterval(() => camPasso(c), 400);
  camPasso(c);
}
function camPasso(c) {
  const t = Date.now() - c.desde;
  if (c.gps && (c.gps.precisao <= CAM_ERRO_BOM || t > CAM_ESPERA)) { clearInterval(c.relogio); camEnviar(c); return; }
  if (!c.gps && (c.erro || t > CAM_LIMITE)) {
    clearInterval(c.relogio);
    c.semGps = true;
    camMsg((c.erro || 'Não encontrei o GPS. Vá para um lugar aberto.') + ' Toque aqui para tentar de novo.', 'erro');
    return;
  }
  camMsg(c.gps ? 'Melhorando a localização… ±' + c.gps.precisao + ' m' : 'Procurando a localização…');
}
$('cam-msg').addEventListener('click', () => {
  if (cam?.semGps) { cam.erro = ''; camGps(cam); camEsperar(cam); } else if (!cam) camMsg('');
});
/** Escreve data, hora, coordenadas e produtor numa faixa no pé da foto. */
function carimbar(img, linhas) {
  const c = telaReduzida(img, 1600), x = c.getContext('2d');
  const tam = Math.max(16, Math.round(Math.min(c.width, c.height) / 28)), alt = Math.round(tam * 1.35), m = Math.round(tam * 0.7);
  const h = linhas.length * alt + m * 1.4;
  x.fillStyle = 'rgba(2,11,38,.72)'; x.fillRect(0, c.height - h, c.width, h);
  x.fillStyle = '#8fdd3c'; x.fillRect(0, c.height - h, c.width, Math.max(3, tam / 8));
  x.fillStyle = '#fff'; x.textBaseline = 'top';
  linhas.forEach((l, i) => { x.font = (i < 2 ? '700 ' : '500 ') + tam + 'px Barlow, system-ui, sans-serif'; x.fillText(l, m, c.height - h + m + i * alt, c.width - 2 * m); });
  return c;
}
async function camEnviar(c) {
  const v = visao(), g = c.gps, loc = { lat: arred(g.lat, 6), lng: arred(g.lng, 6), precisao_m: g.precisao };
  const p = v.produtores.find(x => x.id === c.prod), t = talhaoEm(g.lat, g.lng, c.prod, v);
  const tela = carimbar(c.img, [
    c.quando.toLocaleDateString('pt-BR') + ' ' + c.quando.toLocaleTimeString('pt-BR'),
    'Lat ' + loc.lat.toFixed(6) + '  Long ' + loc.lng.toFixed(6) + '  (±' + g.precisao + ' m)',
    [p?.nome, t ? nomeTalhao(t) : ''].filter(Boolean).join(' · ')
  ]);
  let mini = reduzir(tela, 240, 0.6);
  if (mini.length > 38000) mini = reduzir(tela, 160, 0.5);
  const id = uuid();
  const falhou = await salvarFotos('cam', 'produtor', c.prod, loc, [{ id, full: tela.toDataURL('image/jpeg', 0.82), mini, tirada_em: c.quando.toISOString() }], c.prod);
  camFim(c); // já está na fila: dá para tirar outra
  if (falhou) return camMsg('A foto não coube na memória do celular. Libere espaço e tire de novo.', 'erro', 9000);
  const acompanhar = () => {
    if (cam || !sess) { clearInterval(rel); return; } // outra foto assumiu o aviso
    const f = visao().fotos.find(x => x.id === id);
    if (f?._pend && !semSinal()) return camMsg('Enviando para o Drive…');
    clearInterval(rel);
    if (f?._pend) camMsg('Foto guardada. Sobe para o Drive quando tiver sinal.', '', 6000);
    else if (f) camMsg('Foto salva no Drive.', 'ok', 5000);
    else camMsg('O servidor não aceitou a foto. Tire de novo.', 'erro', 9000);
  };
  const rel = setInterval(acompanhar, 500);
  acompanhar();
}

// ---------- observações ----------
const CATEGORIAS_OBS = ['Geral', 'Lavoura', 'Solo', 'Irrigação', 'Máquinas', 'Recomendação'];
let obsMexida = false;
$('obs-cats').innerHTML = CATEGORIAS_OBS.map(c => `<label><input type="radio" name="obs-cat" value="${esc(c)}"><span>${esc(c)}</span></label>`).join('');

function desenharObservacoes(p, v) {
  const obs = v.observacoes.filter(o => o.produtor_id === p.id).sort((a, b) => new Date(b.data) - new Date(a.data));
  const nomeT = id => v.talhoes.find(t => t.id === id)?.nome, nomeF = id => v.fazendas.find(f => f.id === id)?.nome;
  $('lista-obs').innerHTML = obs.map(o => {
    const onde = [nomeF(o.fazenda_id), nomeT(o.talhao_id)].filter(Boolean).join(' · ');
    return `<li><div class="lin"><span class="cat">${esc(o.categoria || 'Geral')}</span><span class="cont">${esc(dataBR(o.data))}${o._pend ? ' ' + pill(true) : ''}</span></div>
      <p class="texto">${esc(o.texto)}</p>${onde ? `<small>${esc(onde)}</small>` : ''}${miniaturas(v.fotos.filter(f => f.ref_tipo === 'observacao' && f.ref_id === o.id))}</li>`;
  }).join('');
  $('vazio-obs').hidden = obs.length > 0;
}

function abrirObservacao() {
  const p = visao().produtores.find(x => x.id === prodAtual);
  if (!p) return;
  $('f-obs').reset();
  document.querySelector('input[name=obs-cat][value="Geral"]').checked = true;
  $('obs-quem').textContent = p.nome;
  $('msg-obs').textContent = '';
  iniciarLocal('obs');
  iniciarFotos('obs');
  obsMexida = false;
  history.pushState({ tela: 'tela-obs' }, '');
  mostrar('tela-obs');
  scrollTo(0, 0);
  $('obs-texto').focus();
}
$('btn-obs').addEventListener('click', abrirObservacao);
$('f-obs').addEventListener('input', () => { obsMexida = true; });
$('f-obs').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = $('obs-texto').value.trim();
  if (!texto) { $('msg-obs').textContent = 'Escreva a observação.'; $('obs-texto').focus(); return; }
  const botao = e.target.querySelector('button[type=submit]');
  botao.disabled = true;
  try {
    const loc = dadosLocal('obs');
    const id = uuid();
    enfileirar('salvarObservacao', { id, produtor_id: prodAtual, agronomo_id: sess.usuario.id, data: new Date().toISOString(),
      categoria: document.querySelector('input[name=obs-cat]:checked')?.value || 'Geral', texto, ...loc });
    const falhou = await salvarFotos('obs', 'observacao', id, loc);
    obsMexida = false;
    abaAtual = 'obs';
    history.back();
    if (falhou) setTimeout(() => alert?.('A observação foi salva, mas ' + falhou + ' foto(s) não couberam na memória do celular.'), 300);
  } finally { botao.disabled = false; }
});

// ---------- ver a senha enquanto digita ----------
const OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const OLHO_RISCADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7c2 0 3.7.7 5.1 1.6M22 12s-3.6 7-10 7c-2 0-3.7-.7-5.1-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
document.querySelectorAll('input[type=password]').forEach(inp => {
  const caixa = document.createElement('div');
  caixa.className = 'senha-caixa';
  inp.before(caixa);
  caixa.append(inp);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ver-senha';
  const pintar = () => {
    const vendo = inp.type === 'text';
    b.innerHTML = vendo ? OLHO_RISCADO : OLHO;
    b.setAttribute('aria-label', vendo ? 'Ocultar senha' : 'Mostrar senha');
    b.setAttribute('aria-pressed', String(vendo));
  };
  b.addEventListener('click', () => {
    inp.type = inp.type === 'password' ? 'text' : 'password';
    pintar();
    inp.focus({ preventScroll: true });
  });
  // volta a esconder ao enviar, para a senha não ficar à vista
  inp.form?.addEventListener('submit', () => { inp.type = 'password'; pintar(); });
  pintar();
  caixa.append(b);
});

// ---------- visitas: lista do que fazer (checklist) ----------
// O agrônomo abre a visita com o que pretende fazer, marca no campo o que fez, e a lista entra no relatório.
const SUGESTOES_PADRAO = 'Avaliar o perfil do produtor;Calibrar o piloto automático;Calibrar a semeadora;Medir a precisão das passadas;Vistoriar os talhões;Verificar a irrigação;Tirar fotos da lavoura;Passar as recomendações ao produtor';
const ITEM_INSTALACAO = 'Instalação de sistema de irrigação';
const ehInstalacao = t => /instala.*irriga/i.test(String(t || ''));
const sugestoesChecklist = () => {
  const l = String(cfg.checklist_sugestoes || SUGESTOES_PADRAO).split(';').map(s => s.trim()).filter(Boolean);
  return l.some(ehInstalacao) ? l : [...l, ITEM_INSTALACAO];
};
const progresso = vis => { const l = vis.checklist || []; return [l.filter(x => x.feito).length, l.length]; };
const concluida = vis => vis.status === 'concluida';
const ordemVisita = (a, b) => (diaDe(b.dia) || '').localeCompare(diaDe(a.dia) || '') || new Date(b.criado_em || 0) - new Date(a.criado_em || 0);
let visEditando = null, visItens = [], visMexida = false;

function desenharVisitas(p, v) {
  const vs = v.visitas.filter(x => x.produtor_id === p.id).sort(ordemVisita);
  const abertas = vs.filter(x => !concluida(x)), feitas = vs.filter(concluida);
  const nomeF = id => v.fazendas.find(f => f.id === id)?.nome || '';
  const relDe = id => v.relatorios.filter(r => r.visita_id === id).sort((a, b) => new Date(b.data) - new Date(a.data))[0];
  $('vis-abertas').innerHTML = abertas.map(x => {
    const [f, n] = progresso(x);
    return `<div class="cartao visita" data-vis="${esc(x.id)}">
      <div class="lin"><div><small class="cat">Visita em aberto</small><b>${esc(diaBR(diaDe(x.dia)))}${nomeF(x.fazenda_id) ? ' · ' + esc(nomeF(x.fazenda_id)) : ''}</b></div>${x._pend ? pill(true) : ''}</div>
      ${x.objetivo ? `<p class="obj">${esc(x.objetivo)}</p>` : ''}
      ${n ? `<div class="prog"><span>${f} de ${n} ${n === 1 ? 'item feito' : 'itens feitos'}</span><div class="barra-n"><i style="width:${(f / n * 100).toFixed(0)}%"></i></div></div>
      <ul class="check-lista">${x.checklist.map(it => `<li><label><input type="checkbox" data-item="${esc(it.id)}"${it.feito ? ' checked' : ''}><span>${esc(it.texto)}</span></label>${it.nota ? `<small>${esc(it.nota)}</small>` : ''}${tipoCalItem(it.texto) !== null ? `<button type="button" class="btn-cal-item" data-cal-item="${esc(it.id)}">${it.feito ? '+ Outra calibração' : 'Anotar calibração'}</button>` : ''}</li>`).join('')}</ul>`
      : '<p class="nota">Sem itens na lista. Toque em Editar para montar.</p>'}
      ${miniaturas(fotosDaVisita(x.id, v))}
      <div class="vis-bts"><button type="button" class="btn-s" data-vis-editar>Editar</button><button type="button" class="btn-s" data-vis-foto>+ Foto</button><button type="button" class="btn-s concluir" data-vis-fim>Concluir</button>
      <button type="button" class="btn-g" data-vis-concluir>Concluir e gerar relatório</button></div>
    </div>`;
  }).join('');
  $('lista-vis').innerHTML = feitas.map(x => {
    const [f, n] = progresso(x), r = relDe(x.id);
    return `<li data-vis="${esc(x.id)}" tabindex="0" role="button"><div class="lin"><b>${esc(diaBR(diaDe(x.dia)))}${nomeF(x.fazenda_id) ? ' · ' + esc(nomeF(x.fazenda_id)) : ''}</b>${x._pend ? pill(true) : '<span class="pill">Concluída</span>'}</div>
      <small>${esc([n ? f + ' de ' + n + ' itens feitos' : 'sem lista', fotosDaVisita(x.id, v).length ? fotosDaVisita(x.id, v).length + ' foto(s)' : '', x.objetivo].filter(Boolean).join(' · '))}</small>
      ${r ? (r.pdf_url ? `<a class="link-rel" href="${esc(r.pdf_url)}" target="_blank" rel="noopener">Relatório no Drive</a>` : '<small>Relatório aguardando sinal</small>') : ''}</li>`;
  }).join('');
  $('vis-cab').hidden = !feitas.length;
  $('n-vis').textContent = feitas.length ? String(feitas.length) : '';
  $('vazio-vis').hidden = vs.length > 0;
}
const fotosDaVisita = (id, v = visao()) => v.fotos.filter(f => f.ref_tipo === 'visita' && f.ref_id === id).sort((a, b) => new Date(a.tirada_em) - new Date(b.tirada_em));
/** Item da lista que é calibração: devolve o tipo ('' = escolher na tela), ou null se não for. */
const tipoCalItem = txt => /calibr|passadas/i.test(txt) ? (/piloto/i.test(txt) && /semead|plantad/i.test(txt) ? '' : /piloto/i.test(txt) ? 'piloto' : /semead|plantad/i.test(txt) ? 'semeadora' : /passada/i.test(txt) ? 'passadas' : '') : null;
const calsDaVisita = (visId, v = visao()) => v.calibracoes.filter(c => c.visita_id === visId);
const salvarVisitaJa = vis => enfileirar('salvarVisita', { ...semExtras(vis), checklist: vis.checklist || [] });
$('vis-abertas').addEventListener('change', e => {
  const cx = e.target.closest('input[data-item]'), card = e.target.closest('[data-vis]');
  if (!cx || !card) return;
  const vis = visao().visitas.find(x => x.id === card.dataset.vis);
  if (!vis) return;
  const item = vis.checklist.find(it => it.id === cx.dataset.item);
  // marcar um item de calibração abre a calibração para anotar os fatores; ele fica feito quando ela for salva
  if (cx.checked && item && tipoCalItem(item.texto) !== null) { cx.checked = false; abrirCalibracao({ tipo: tipoCalItem(item.texto), visita: vis, itemId: item.id }); return; }
  salvarVisitaJa({ ...vis, checklist: vis.checklist.map(it => it.id === cx.dataset.item ? { ...it, feito: cx.checked } : it) });
});
$('vis-abertas').addEventListener('click', e => {
  const card = e.target.closest('[data-vis]');
  if (!card) return;
  const vis = visao().visitas.find(x => x.id === card.dataset.vis);
  if (!vis) return;
  const bc = e.target.closest('[data-cal-item]');
  if (bc) { const item = vis.checklist.find(it => it.id === bc.dataset.calItem); if (item) abrirCalibracao({ tipo: tipoCalItem(item.texto), visita: vis, itemId: item.id }); return; }
  if (e.target.closest('[data-vis-editar]')) abrirVisita(vis);
  if (e.target.closest('[data-vis-foto]')) { abrirVisita(vis); const i = $('vis-foto-in'); i.value = ''; i.click(); } // abre a visita já com a câmera/galeria
  const fim = e.target.closest('[data-vis-fim]'), comRel = e.target.closest('[data-vis-concluir]');
  if (fim || comRel) {
    if (!podeConcluir(vis)) return;
    salvarVisitaJa({ ...vis, status: 'concluida' });
    if (comRel) abrirRelatorio(vis.id);
  }
});
const abrirVisItem = li => { const vis = visao().visitas.find(x => x.id === li.dataset.vis); if (vis) abrirVisita(vis); };
$('lista-vis').addEventListener('click', e => { if (e.target.closest('a')) return; const li = e.target.closest('li[data-vis]'); if (li) abrirVisItem(li); });
$('lista-vis').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-vis]'); if (li) { e.preventDefault(); abrirVisItem(li); } } });

/** Itens de calibração da visita que ainda não têm calibração anotada (do tipo pedido, ligada a esta visita). */
function calibracoesFaltando(vis) {
  const cals = vis.id ? calsDaVisita(vis.id) : [];
  return (vis.checklist || []).filter(it => { const t = tipoCalItem(it.texto); return t !== null && !cals.some(c => !t || c.tipo === t); });
}
function podeConcluir(vis) {
  const falta = calibracoesFaltando(vis);
  if (falta.length) {
    window.alert?.('Para concluir a visita, anote antes a calibração de: ' + falta.map(it => '"' + it.texto + '"').join(', ') + '. Toque em "Anotar calibração" no item da lista.');
    return false;
  }
  const lista = vis.checklist;
  const [f, n] = progresso({ checklist: lista || [] });
  return !(n > f) || !!window.confirm?.('Ainda ' + (n - f === 1 ? 'falta 1 item' : 'faltam ' + (n - f) + ' itens') + ' da lista. Concluir assim mesmo? Os itens não feitos aparecem como pendentes no relatório.');
}

// tela da visita
function abrirVisita(vis) {
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) return;
  visEditando = vis || null;
  visItens = (vis?.checklist || []).map(x => ({ ...x }));
  $('vis-tit').textContent = vis ? (concluida(vis) ? 'Visita concluída' : 'Visita em aberto') : 'Nova visita';
  $('vis-quem').textContent = p.nome;
  $('vis-dia').value = diaDe(vis?.dia) || diaLocal(new Date());
  const faz = fazendasDe(prodAtual, v);
  $('vis-faz').innerHTML = '<option value="">Não informar</option>' + faz.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('');
  $('vis-faz').value = vis ? (vis.fazenda_id || '') : (faz.length === 1 ? faz[0].id : faz.some(f => f.id === fazProp) ? fazProp : '');
  $('vis-obj').value = vis?.objetivo || '';
  $('vis-novo').value = '';
  $('msg-vis').textContent = '';
  $('vis-rel').hidden = !vis;
  $('vis-reabrir').hidden = !vis || !concluida(vis);
  $('vis-concluir').hidden = !!vis && concluida(vis);
  $('vis-excluir').hidden = !vis;
  iniciarFotos('vis');
  $('vis-fotos-salvas').innerHTML = vis ? miniaturas(fotosDaVisita(vis.id, v)) : '';
  desenharItens();
  visMexida = false;
  history.pushState({ tela: 'tela-vis' }, '');
  mostrar('tela-vis');
  scrollTo(0, 0);
}
function desenharItens() {
  const usados = new Set(visItens.map(x => x.texto.toLowerCase()));
  $('vis-sug').innerHTML = sugestoesChecklist().filter(s => !usados.has(s.toLowerCase())).map(s => `<button type="button" data-sug="${esc(s)}">+ ${esc(s)}</button>`).join('');
  $('vis-itens').innerHTML = visItens.map(it => `<li data-i="${esc(it.id)}"><div class="item-lin"><label><input type="checkbox"${it.feito ? ' checked' : ''}><span>${esc(it.texto)}</span></label>
    <button type="button" class="tirar-item" aria-label="Tirar ${esc(it.texto)} da lista">×</button></div>
    ${it.feito ? `<input class="nota-item" maxlength="500" placeholder="Anotação (opcional): o que foi feito, valores…" value="${esc(it.nota || '')}" aria-label="Anotação de ${esc(it.texto)}">` : ''}</li>`).join('');
  $('vis-vazio').hidden = visItens.length > 0;
  const [f, n] = progresso({ checklist: visItens });
  $('vis-prog').textContent = n ? f + ' de ' + n + (n === 1 ? ' item feito' : ' itens feitos') : '';
}
function addItem(texto) {
  texto = String(texto || '').trim().slice(0, 200);
  if (!texto) return;
  if (visItens.some(x => x.texto.toLowerCase() === texto.toLowerCase())) { $('msg-vis').textContent = 'Este item já está na lista.'; return; }
  if (visItens.length >= 60) { $('msg-vis').textContent = 'A lista chegou a 60 itens.'; return; }
  $('msg-vis').textContent = '';
  visItens.push({ id: uuid(), texto, feito: false, nota: '' });
  visMexida = true;
  desenharItens();
}
$('vis-sug').addEventListener('click', e => { const b = e.target.closest('[data-sug]'); if (b) addItem(b.dataset.sug); });
$('vis-add').addEventListener('click', () => { addItem($('vis-novo').value); $('vis-novo').value = ''; $('vis-novo').focus(); });
$('vis-novo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('vis-add').click(); } });
$('vis-itens').addEventListener('click', e => {
  const b = e.target.closest('.tirar-item');
  if (!b) return;
  visItens = visItens.filter(x => x.id !== b.closest('li').dataset.i);
  visMexida = true;
  desenharItens();
});
$('vis-itens').addEventListener('change', e => {
  if (e.target.type !== 'checkbox') return;
  const it = visItens.find(x => x.id === e.target.closest('li').dataset.i);
  it.feito = e.target.checked;
  visMexida = true;
  desenharItens();
});
$('vis-itens').addEventListener('input', e => {
  if (!e.target.classList.contains('nota-item')) return;
  visItens.find(x => x.id === e.target.closest('li').dataset.i).nota = e.target.value;
  visMexida = true;
});
$('f-vis').addEventListener('input', e => { if (e.target.id !== 'vis-novo') visMexida = true; });
function lerVisita(status) {
  const dia = $('vis-dia').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { $('msg-vis').textContent = 'Informe o dia da visita.'; return null; }
  const pendente = $('vis-novo').value.trim();
  if (pendente) { addItem(pendente); $('vis-novo').value = ''; } // escreveu e não tocou em Adicionar
  return { ...(visEditando ? semExtras(visEditando) : {}), id: visEditando?.id || uuid(), produtor_id: prodAtual, agronomo_id: visEditando?.agronomo_id || sess.usuario.id,
    dia, fazenda_id: $('vis-faz').value, objetivo: $('vis-obj').value.trim(), status: status || visEditando?.status || 'aberta',
    checklist: visItens.map(x => ({ id: x.id, texto: x.texto, feito: !!x.feito, nota: x.feito ? String(x.nota || '').trim() : '' })) };
}
/** Põe a visita na fila e, logo depois, as fotos novas dela (com o local do celular, se ele der em poucos segundos). */
function gravarVisita(vis) {
  enfileirar('salvarVisita', vis);
  const novas = fotosTela.vis || [];
  fotosTela.vis = [];
  if (!novas.length) return;
  const prodId = vis.produtor_id;
  posicaoRapida().then(loc => salvarFotos('vis', 'visita', vis.id, loc, novas, prodId)).then(falhou => {
    if (falhou) alert?.('A visita foi salva, mas ' + falhou + ' foto(s) não couberam na memória do celular.');
  });
}
$('f-vis').addEventListener('submit', e => {
  e.preventDefault();
  const vis = lerVisita();
  if (!vis) return;
  gravarVisita(vis);
  visMexida = false;
  abaAtual = 'visitas';
  history.back();
});
$('vis-concluir').addEventListener('click', () => {
  const vis = lerVisita('concluida');
  if (!vis || !podeConcluir({ ...vis, id: vis.id || visEditando?.id })) return;
  gravarVisita(vis);
  visMexida = false;
  abaAtual = 'visitas';
  history.back();
});
$('vis-excluir').addEventListener('click', () => {
  const vis = visEditando;
  if (!vis || !window.confirm?.('Excluir esta visita? Ela some do app. Relatórios e fotos que já foram para o Drive continuam lá.')) return;
  fotosTela.vis = [];
  enfileirar('apagarVisita', { id: vis.id, produtor_id: vis.produtor_id });
  visMexida = false;
  abaAtual = 'visitas';
  history.back();
});
$('vis-reabrir').addEventListener('click', () => {
  const vis = lerVisita('aberta');
  if (!vis) return;
  gravarVisita(vis);
  visMexida = false;
  abaAtual = 'visitas';
  history.back();
});
$('vis-rel').addEventListener('click', () => {
  const vis = lerVisita();
  if (!vis) return;
  gravarVisita(vis);
  visMexida = false;
  abaAtual = 'visitas';
  addEventListener('popstate', () => setTimeout(() => abrirRelatorio(vis.id)), { once: true }); // abre depois de voltar para a ficha
  history.back();
});
$('btn-visita').addEventListener('click', () => abrirVisita(null));

// ---------- relatório da visita (PDF feito no celular) ----------
// O PDF sai na hora, mesmo sem sinal: dá para mandar pelo WhatsApp ali mesmo.
// Ele espera no IndexedDB (pdf_<id>) e sobe pela fila para Clientes / produtor / Relatórios no Drive.
const COR_PDF = { navy: '#020b26', azul: '#16357a', verde: '#8fdd3c', verdeEsc: '#3f7d16', texto: '#1d2433', mut: '#5d6878', linha: '#d5dbe4', zebra: '#f4f6f9',
  fora: '#b42318', foraFundo: '#fdecea', ok: '#23753a', okFundo: '#e4f4e6', laranja: '#c96a12' };
const PARTES_REL = [['plano', 'Plano da visita', 'objetivo e checklist'], ['mapa', 'Mapa', 'talhões e pontos da visita'], ['culturas', 'Culturas', 'talhões de cada cultura na safra'], ['calibracoes', 'Calibrações', 'medições e resultado'],
  ['observacoes', 'Observações', 'texto e local'], ['fotos', 'Fotos', 'da visita, calibrações e observações']];
const diaLocal = d => { const x = new Date(d); return isNaN(x) ? '' : x.getFullYear() + '-' + p2(x.getMonth() + 1) + '-' + p2(x.getDate()); };
const diaBR = s => s ? s.split('-').reverse().join('/') : '';
const diaDe = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : diaLocal(s); // "2026-12-12" ou data completa
const horaBR = d => { const x = new Date(d); return isNaN(x) ? '' : p2(x.getHours()) + 'h' + p2(x.getMinutes()); };
const temCoord = r => r && r.lat !== '' && r.lat !== null && r.lat !== undefined && isFinite(Number(r.lat)) && isFinite(Number(r.lng));
const tolTexto = t => String(t || '').replace(/≤\s*/, 'até ').replace(/≥\s*/, 'mín. ');
const deBase64 = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const tamanhoTxt = n => n > 1048576 ? (n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

/** Tudo o que entra no relatório: registros do período, numerados em ordem (C1, C2… O1, O2…). */
function dadosRelatorio(prodId, de, ate, fazId, v, visId) {
  const p = v.produtores.find(x => x.id === prodId);
  const noPeriodo = r => { const d = diaLocal(r.data); return d && d >= de && d <= ate && (!fazId || r.fazenda_id === fazId); };
  const ordem = (a, b) => new Date(a.data) - new Date(b.data);
  const cals = v.calibracoes.filter(c => c.produtor_id === prodId && (noPeriodo(c) || (visId && c.visita_id === visId)))
    .sort((a, b) => TIPOS_CAL.findIndex(t => t[0] === a.tipo) - TIPOS_CAL.findIndex(t => t[0] === b.tipo) || ordem(a, b)).map((c, i) => ({ ...c, rotulo: 'C' + (i + 1) }));
  const obs = v.observacoes.filter(o => o.produtor_id === prodId && noPeriodo(o)).sort(ordem).map((o, i) => ({ ...o, rotulo: 'O' + (i + 1) }));
  const fotosDe = (tipo, id) => v.fotos.filter(f => f.ref_tipo === tipo && f.ref_id === id).sort((a, b) => new Date(a.tirada_em) - new Date(b.tirada_em));
  const perfil = v.perfis.filter(x => x.produtor_id === prodId && diaLocal(x.data) <= ate).sort((a, b) => new Date(b.data) - new Date(a.data))[0] || null;
  const fazendas = fazendasDe(prodId, v).filter(f => !fazId || f.id === fazId);
  const usadas = new Set([...cals, ...obs].map(r => r.fazenda_id).filter(Boolean));
  const nFotos = cals.reduce((s, c) => s + fotosDe('calibracao', c.id).length, 0) + obs.reduce((s, o) => s + fotosDe('observacao', o.id).length, 0);
  const visita = visId ? v.visitas.find(x => x.id === visId) || null : null;
  const fotosVisita = visita ? fotosDe('visita', visita.id) : [];
  return { p, de, ate, fazId, cals, obs, fotosDe, perfil, fazendas, usadas, nFotos: nFotos + fotosVisita.length, v, visita, fotosVisita,
    talhoesVisitados: new Set([...cals, ...obs].map(r => r.talhao_id).filter(Boolean)) };
}

/** Fazendas que entram na parte de culturas: as mesmas do mapa. */
const fazendasCultura = R => R.fazendas.filter(f => !R.usadas.size || R.usadas.has(f.id) || R.fazId);
/** Safras com cultura marcada nos talhões dessas fazendas, da mais nova para a mais antiga. */
function safrasRel(R) {
  const fz = new Set(fazendasCultura(R).map(f => f.id)), ids = new Set(R.v.talhoes.filter(t => fz.has(t.fazenda_id)).map(t => t.id));
  return [...new Set(R.v.culturas.filter(c => ids.has(c.talhao_id)).map(c => c.safra))].sort().reverse();
}

/** Foto em tamanho bom para o PDF (até 1100 px). Usa a guardada no celular; se não tiver, a baixada; por último a miniatura. */
async function fotoParaPdf(f, baixadas) {
  let b64 = await idb.pegar('foto_' + f.id).catch(() => null);
  if (b64 && typeof b64 === 'object') b64 = b64.b64;
  const fonte = b64 || baixadas[f.id];
  const url = fonte ? 'data:image/jpeg;base64,' + fonte : miniDe(f);
  if (!url) return null;
  try {
    const img = await abrirImagem(await (await fetch(url)).blob());
    const c = telaReduzida(img, 1100);
    img.close?.();
    const du = c.toDataURL('image/jpeg', 0.72);
    return { bytes: deBase64(du.slice(du.indexOf(',') + 1)), w: c.width, h: c.height, miniatura: !fonte };
  } catch (e) { console.warn(e); return null; }
}
async function prepararFotos(lista, aviso) {
  const baixadas = {};
  const faltam = [];
  for (const f of lista) if (!f._pend && f.drive_id !== '' && !(await idb.pegar('foto_' + f.id).catch(() => null))) faltam.push(f.id);
  if (faltam.length && navigator.onLine) {
    for (let i = 0; i < faltam.length; i += 4) {
      aviso('Baixando fotos do Drive… ' + Math.min(i + 4, faltam.length) + ' de ' + faltam.length);
      try {
        const r = await chamar('baixarFotos', { ids: faltam.slice(i, i + 4) });
        (r.fotos || []).forEach(x => { if (x.foto_base64) { baixadas[x.id] = x.foto_base64; idb.guardar('foto_' + x.id, x.foto_base64).catch(() => { }); } });
      } catch (e) { if (e.codigo === 'sem_rede') break; }
    }
  }
  const prontas = {};
  for (let i = 0; i < lista.length; i++) {
    aviso('Preparando fotos… ' + (i + 1) + ' de ' + lista.length);
    const x = await fotoParaPdf(lista[i], baixadas);
    if (x) prontas[lista[i].id] = x;
  }
  return prontas;
}
async function logoParaPdf() {
  const img = await abrirImagem(await (await fetch('img/logo-relatorio.png')).blob()); // logo pipeBR, branca: vai sobre o azul do cabeçalho
  const c = document.createElement('canvas');
  c.width = (img.width || img.naturalWidth) * 2; c.height = (img.height || img.naturalHeight) * 2;
  const g = c.getContext('2d');
  g.fillStyle = COR_PDF.navy; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const du = c.toDataURL('image/jpeg', 0.92);
  return { bytes: deBase64(du.slice(du.indexOf(',') + 1)), w: c.width, h: c.height };
}

/** Mapa vetorial dos talhões no PDF, com os pontos da visita. Devolve a altura usada. */
function mapaPdf(doc, x, y, w, hMax, talhoes, destaque, marcas) {
  const geos = talhoes.map(t => { try { return { t, g: JSON.parse(contornoDe(t)) }; } catch (e) { return null; } }).filter(q => q && q.g && q.g.coordinates);
  if (!geos.length) return 0;
  const X = lon => (lon + 180) / 360;
  const Y = lat => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const aneis = g => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  geos.forEach(({ g }) => aneis(g).forEach(r => r.forEach(([lo, la]) => { const a = X(lo), b = Y(la); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); })));
  const dx = Math.max(x1 - x0, 1e-9), dy = Math.max(y1 - y0, 1e-9), pad = 12;
  const s = Math.min((w - 2 * pad) / dx, (hMax - 2 * pad) / dy);
  const h = dy * s + 2 * pad, ox = x + (w - dx * s) / 2, oy = y + pad;
  const P = ([lo, la]) => [ox + (X(lo) - x0) * s, oy + (Y(la) - y0) * s];
  doc.retangulo(x, y, w, h, { preench: '#fbfcfa', borda: COR_PDF.linha });
  geos.forEach(({ t, g }) => doc.poligono(aneis(g).map(r => r.map(P)), { preench: destaque.has(t.id) ? '#c4e89c' : '#edf1e8', borda: destaque.has(t.id) ? '#3f7d16' : '#8aa178', espessura: destaque.has(t.id) ? 0.8 : 0.4 }));
  geos.forEach(({ t, g }) => {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    aneis(g).forEach(r => r.forEach(c => { const [a, b] = P(c); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }));
    const nome = String(t.nome).slice(0, 18), neg = destaque.has(t.id);
    const tam = Math.min(7.5, (a1 - a0) * 0.85 / Math.max(0.01, PipePdf.largura(nome, 1, neg)), (b1 - b0) * 0.5);
    if (tam < 3.2) return;
    const [cx, cy] = isFinite(Number(t.lng)) && Number(t.lng) ? P([Number(t.lng), Number(t.lat)]) : [(a0 + a1) / 2, (b0 + b1) / 2];
    doc.texto(cx, cy + tam * 0.35, nome, { tam, negrito: neg, cor: neg ? COR_PDF.navy : '#5a6b4c', alinhar: 'centro' });
  });
  const usados = [];
  marcas.forEach(m => {
    let [cx, cy] = P([Number(m.lng), Number(m.lat)]);
    if (cx < x + 4 || cx > x + w - 4 || cy < y + 4 || cy > y + h - 4) return; // fora do mapa (ex.: registrado na sede)
    while (usados.some(([a, b]) => Math.hypot(a - cx, b - cy) < 12)) cx += 13;
    usados.push([cx, cy]);
    doc.circulo(cx, cy, 7, { preench: m.cor, borda: '#ffffff', espessura: 1.2 });
    doc.texto(cx, cy + 2.4, m.rotulo, { tam: m.rotulo.length > 2 ? 5.6 : 6.5, negrito: true, cor: '#ffffff', alinhar: 'centro' });
  });
  // escala e norte
  const yc = y0 + dy / 2, latc = Math.atan(Math.sinh(Math.PI * (1 - 2 * yc))) * 180 / Math.PI;
  const mPorPt = 40075016.686 * Math.cos(latc * Math.PI / 180) / s;
  const alvo = mPorPt * 70, pot = 10 ** Math.floor(Math.log10(alvo));
  const passo = [1, 2, 5, 10].map(k => k * pot).filter(k => k <= alvo).pop() || pot;
  const comp = passo / mPorPt, ex = x + 10, ey = y + h - 12;
  doc.retangulo(ex - 4, ey - 12, comp + 8, 18, { preench: '#ffffff' });
  doc.retangulo(ex, ey, comp, 3, { preench: COR_PDF.texto });
  doc.texto(ex, ey - 3, passo >= 1000 ? fmtN(passo / 1000) + ' km' : fmtN(passo) + ' m', { tam: 6.5, cor: COR_PDF.texto });
  const nx = x + w - 16, ny = y + 10;
  doc.poligono([[[nx, ny], [nx + 5, ny + 13], [nx, ny + 10], [nx - 5, ny + 13]]], { preench: COR_PDF.texto });
  doc.texto(nx, ny + 22, 'N', { tam: 7, negrito: true, alinhar: 'centro', cor: COR_PDF.texto });
  return h;
}

/** Monta o PDF inteiro. R: dadosRelatorio; partes: o que entra; fotos: { id: {bytes,w,h} }. */
function montarRelatorio(R, partes, fotos, logo, consideracoes) {
  const u = sess.usuario, C = COR_PDF;
  const doc = new PipePdf.Doc({ info: { titulo: 'Relatório de visita técnica · ' + R.p.nome, autor: u.nome || '' } });
  const M = 40, LW = doc.W - 2 * M, TOPO = 80, FUNDO = doc.H - 52;
  const logoImg = logo ? doc.jpeg(logo.bytes, logo.w, logo.h) : null;
  const imgs = {};
  let y = TOPO;
  const cabecalho = () => {
    doc.retangulo(0, 0, doc.W, 58, { preench: C.navy });
    doc.retangulo(0, 58, doc.W, 3, { preench: C.verde });
    if (logoImg) doc.imagem(logoImg, M, 12, 34 * logo.w / logo.h, 34);
    else doc.texto(M, 36, 'pipePRO', { tam: 18, negrito: true, cor: '#ffffff' });
    doc.texto(doc.W - M, 28, 'Relatório de visita técnica', { tam: 11, negrito: true, cor: '#ffffff', alinhar: 'dir' });
    doc.texto(doc.W - M, 42, R.p.nome, { tam: 8.5, cor: '#b8c4d9', alinhar: 'dir' });
    y = TOPO;
  };
  const precisa = h => { if (y + h > FUNDO) { doc.novaPagina(); cabecalho(); return true; } return false; };
  const titulo = (txt, junto = 60) => {
    precisa(34 + junto);
    if (y > TOPO) y += 10;
    doc.texto(M, y + 13, txt, { tam: 13, negrito: true, cor: C.navy });
    doc.retangulo(M, y + 19, 28, 2.5, { preench: C.verde });
    doc.linha(M + 30, y + 20.25, M + LW, y + 20.25, { cor: C.linha, espessura: 0.5 });
    y += 32;
  };
  const texto = (txt, o = {}) => {
    const tam = o.tam || 9.5, ent = tam * 1.4, x = o.x ?? M, larg = o.larg ?? LW;
    PipePdf.quebrar(txt, larg, tam, o.negrito).forEach(l => { precisa(ent); doc.texto(x, y + tam, l, { ...o, tam }); y += ent; });
  };
  const selo = (x, yy, rot, cor) => { doc.circulo(x + 9, yy + 9, 9, { preench: cor }); doc.texto(x + 9, yy + 12, rot, { tam: rot.length > 2 ? 6.5 : 7.5, negrito: true, cor: '#ffffff', alinhar: 'centro' }); };
  const etiqueta = (xDir, yy, txt, cor, fundo) => {
    const w = PipePdf.largura(txt, 8, true) + 14;
    doc.retangulo(xDir - w, yy, w, 15, { preench: fundo, raio: 7.5 });
    doc.texto(xDir - w / 2, yy + 10.6, txt, { tam: 8, negrito: true, cor, alinhar: 'centro' });
  };
  const RES = { aprovado: ['Aprovado', C.ok, C.okFundo], ajustar: ['Ajustar', C.fora, C.foraFundo], registrado: ['Registrado', C.mut, C.zebra] };
  const tabela = (cols, linhas) => {
    const tam = 8.5, ent = 11;
    const cab = () => {
      doc.retangulo(M, y, LW, 18, { preench: C.navy });
      let x = M;
      cols.forEach(c => { doc.texto(c.al === 'dir' ? x + c.w - 6 : x + 6, y + 12, c.t, { tam: 7.8, negrito: true, cor: '#ffffff', alinhar: c.al === 'dir' ? 'dir' : 'esq' }); x += c.w; });
      y += 18;
    };
    precisa(18 + 20);
    cab();
    linhas.forEach((ln, i) => {
      const quebras = ln.cels.map((t, j) => PipePdf.quebrar(t, cols[j].w - 12, tam, j === 0));
      const h = Math.max(...quebras.map(q => q.length)) * ent + 8;
      if (precisa(h)) cab();
      doc.retangulo(M, y, LW, h, { preench: ln.fundo || (i % 2 ? C.zebra : '#ffffff') });
      let x = M;
      quebras.forEach((q, j) => {
        const c = cols[j];
        q.forEach((l, k) => doc.texto(c.al === 'dir' ? x + c.w - 6 : x + 6, y + 4 + tam + k * ent, l, { tam, negrito: j === 0 || (ln.forte && ln.forte.includes(j)), cor: (ln.cores && ln.cores[j]) || C.texto, alinhar: c.al === 'dir' ? 'dir' : 'esq' }));
        x += c.w;
      });
      y += h;
    });
    doc.linha(M, y, M + LW, y, { cor: C.linha });
    y += 8;
  };
  const gradeFotos = lista => {
    const prontas = lista.filter(f => fotos[f.id]);
    if (!prontas.length) return;
    const gap = 12, cw = (LW - gap) / 2;
    for (let i = 0; i < prontas.length; i += 2) {
      const par = prontas.slice(i, i + 2).map(f => { const im = fotos[f.id]; const hh = Math.min(im.miniatura ? 120 : 190, cw * im.h / im.w); return { f, im, hh, ww: hh * im.w / im.h }; });
      const alt = Math.max(...par.map(q => q.hh)) + 16;
      precisa(alt + 4);
      par.forEach((q, j) => {
        const cx = M + j * (cw + gap);
        if (!imgs[q.f.id]) imgs[q.f.id] = doc.jpeg(q.im.bytes, q.im.w, q.im.h);
        doc.retangulo(cx, y, cw, q.hh, { preench: '#eef1f5' });
        doc.imagem(imgs[q.f.id], cx + (cw - q.ww) / 2, y, q.ww, q.hh);
        const leg = [dataBR(q.f.tirada_em) + ' ' + horaBR(q.f.tirada_em), q.f.legenda, q.im.miniatura ? 'cópia reduzida: original no Drive' : ''].filter(Boolean).join(' · ');
        doc.texto(cx, y + q.hh + 10, PipePdf.quebrar(leg, cw, 7)[0] || '', { tam: 7, cor: C.mut });
      });
      y += alt + 6;
    }
  };
  const v = R.v;
  const nomeFaz = id => v.fazendas.find(f => f.id === id)?.nome || '';
  const nomeTal = id => { const t = v.talhoes.find(x => x.id === id); return t ? nomeTalhao(t) : ''; };
  const onde = r => [nomeFaz(r.fazenda_id), nomeTal(r.talhao_id)].filter(Boolean).join(' · ');
  const coord = r => temCoord(r) ? fmtCoord({ lat: Number(r.lat), lng: Number(r.lng) }) + (r.precisao_m ? ' (±' + r.precisao_m + ' m)' : '') : '';

  // ---- página 1: identificação
  cabecalho();
  doc.texto(M, y + 18, R.p.nome, { tam: 20, negrito: true, cor: C.navy });
  y += 26;
  const sub = [R.p.municipio, R.p.uf].filter(Boolean).join(' / ');
  if (sub) { doc.texto(M, y + 10, sub, { tam: 9.5, cor: C.mut }); y += 16; }
  y += 8;
  const periodo = R.de === R.ate ? diaBR(R.de) : diaBR(R.de) + ' a ' + diaBR(R.ate);
  const fazTxt = R.fazId ? nomeFaz(R.fazId) : (R.usadas.size ? [...R.usadas].map(nomeFaz).filter(Boolean).join(', ') : R.fazendas.map(f => f.nome).join(', '));
  const info = [[R.visita ? 'Visita' : 'Período da visita', R.visita ? diaBR(diaDe(R.visita.dia)) + (R.de !== R.ate || R.de !== diaDe(R.visita.dia) ? ' (registros de ' + periodo + ')' : '') : periodo], ['Fazenda', fazTxt || '–'], ['Agrônomo responsável', (u.nome || u.email)], ['Emitido em', dataBR(new Date()) + ' às ' + horaBR(new Date())]];
  const colW = (LW - 24) / 2;
  const linhasInfo = [info.slice(0, 2), info.slice(2)];
  const altInfo = 2 * 38 + 14;
  doc.retangulo(M, y, LW, altInfo, { preench: C.zebra, raio: 8 });
  linhasInfo.forEach((ln, i) => ln.forEach(([k, val], j) => {
    const x = M + 12 + j * (colW + 0) + (j ? 0 : 0), yy = y + 10 + i * 38;
    doc.texto(x, yy + 8, k.toUpperCase(), { tam: 6.8, negrito: true, cor: C.mut });
    doc.texto(x, yy + 22, PipePdf.quebrar(val, colW - 8, 9.5, true)[0], { tam: 9.5, negrito: true, cor: C.texto });
  }));
  y += altInfo + 14;

  // resumo em números
  const aprov = R.cals.filter(c => c.resultado === 'aprovado').length, ajus = R.cals.filter(c => c.resultado === 'ajustar').length;
  const caixas = [
    ['Calibrações', R.cals.length, R.cals.length ? [aprov ? aprov + ' aprovada' + (aprov > 1 ? 's' : '') : '', ajus ? ajus + ' a ajustar' : ''].filter(Boolean).join(' · ') || 'registradas' : 'nenhuma no período'],
    ['Observações', R.obs.length, R.obs.length ? [...new Set(R.obs.map(o => o.categoria || 'Geral'))].slice(0, 3).join(', ') : 'nenhuma no período'],
    ['Fotos', R.nFotos, R.nFotos ? 'neste relatório' : 'sem fotos'],
    ['Talhões visitados', R.talhoesVisitados.size, R.talhoesVisitados.size ? [...R.talhoesVisitados].map(nomeTal).filter(Boolean).slice(0, 4).join(', ') : 'sem talhão marcado']
  ];
  const bw = (LW - 3 * 8) / 4;
  caixas.forEach(([k, n, s], i) => {
    const x = M + i * (bw + 8);
    doc.retangulo(x, y, bw, 58, { borda: C.linha, raio: 8, preench: '#ffffff' });
    doc.retangulo(x, y + 8, 3, 42, { preench: i === 0 && ajus ? C.fora : C.verde });
    doc.texto(x + 12, y + 15, k.toUpperCase(), { tam: 6.6, negrito: true, cor: C.mut });
    doc.texto(x + 12, y + 37, String(n), { tam: 19, negrito: true, cor: C.navy });
    doc.texto(x + 12, y + 50, PipePdf.quebrar(s, bw - 18, 7)[0] || '', { tam: 7, cor: C.mut });
  });
  y += 70;

  // plano da visita: objetivo e checklist com o que foi feito
  if (partes.plano && R.visita) {
    const lista = R.visita.checklist || [];
    const [f, n] = progresso(R.visita);
    titulo('Plano da visita', 60);
    if (R.visita.objetivo) { doc.texto(M, y + 9, 'Objetivo:', { tam: 9, negrito: true }); const ini = y; texto(R.visita.objetivo, { x: M + 56, larg: LW - 56, tam: 9.5 }); y = Math.max(y, ini + 13) + 6; }
    if (n) {
      doc.texto(M, y + 9, f + ' de ' + n + (n === 1 ? ' item feito' : ' itens feitos'), { tam: 9, negrito: true, cor: f === n ? C.ok : C.texto });
      doc.retangulo(M + 130, y + 4, LW - 130, 5, { preench: '#dde3ea', raio: 2.5 });
      if (f) doc.retangulo(M + 130, y + 4, (LW - 130) * f / n, 5, { preench: f === n ? C.ok : C.verdeEsc, raio: 2.5 });
      y += 20;
      lista.forEach((it, i) => {
        const linhas = PipePdf.quebrar(it.texto, LW - 90, 9.5, true), notas = it.nota ? PipePdf.quebrar(it.nota, LW - 90, 8.5) : [];
        const h = linhas.length * 13 + notas.length * 11.5 + 9;
        precisa(h);
        if (i % 2 === 0) doc.retangulo(M, y, LW, h, { preench: C.zebra });
        const cx = M + 8, cy = y + 5;
        doc.retangulo(cx, cy, 11, 11, { preench: it.feito ? C.okFundo : '#ffffff', borda: it.feito ? C.ok : '#9aa5b4', espessura: 0.9, raio: 2 });
        if (it.feito) { doc.linha(cx + 2.4, cy + 5.8, cx + 4.7, cy + 8.3, { cor: C.ok, espessura: 1.5 }); doc.linha(cx + 4.7, cy + 8.3, cx + 8.8, cy + 2.8, { cor: C.ok, espessura: 1.5 }); }
        linhas.forEach((l, k) => doc.texto(M + 28, y + 13 + k * 13, l, { tam: 9.5, negrito: true, cor: it.feito ? C.texto : C.mut }));
        notas.forEach((l, k) => doc.texto(M + 28, y + 13 + linhas.length * 13 + k * 11.5, l, { tam: 8.5, cor: C.mut }));
        doc.texto(M + LW - 8, y + 13, it.feito ? 'Feito' : 'Pendente', { tam: 8.5, negrito: true, cor: it.feito ? C.ok : C.laranja, alinhar: 'dir' });
        y += h;
      });
      y += 6;
    }
  }

  // fotos tiradas na visita (fora das calibrações e observações)
  if (partes.fotos && R.fotosVisita.length) {
    titulo('Fotos da visita', 60);
    gradeFotos(R.fotosVisita);
  }

  // mapa
  if (partes.mapa) {
    const destaque = R.talhoesVisitados;
    const marcas = [...(partes.calibracoes ? R.cals : []), ...(partes.observacoes ? R.obs : [])].filter(temCoord)
      .map(r => ({ lat: r.lat, lng: r.lng, rotulo: r.rotulo, cor: r.rotulo[0] === 'C' ? C.azul : C.laranja }));
    const fazMapa = R.fazendas.filter(f => (!R.usadas.size || R.usadas.has(f.id) || R.fazId) && v.talhoes.some(t => t.fazenda_id === f.id));
    fazMapa.forEach(f => {
      const ts = v.talhoes.filter(t => t.fazenda_id === f.id);
      titulo('Mapa · ' + f.nome, 230);
      const h = mapaPdf(doc, M, y, LW, Math.min(380, FUNDO - y - 30), ts, destaque, marcas);
      y += h + 8;
      const area = ts.reduce((s, t) => s + (Number(t.area_ha) || 0), 0);
      const leg = ts.length + (ts.length === 1 ? ' talhão' : ' talhões') + ' · ' + ha(area) + (destaque.size ? ' · em verde, os talhões com registro na visita' : '');
      doc.texto(M, y + 8, leg, { tam: 7.8, cor: C.mut });
      let lx = M + LW;
      [['Observação', C.laranja], ['Calibração', C.azul]].forEach(([k, c]) => {
        if (!marcas.some(m => m.cor === c)) return;
        const w = PipePdf.largura(k, 7.8) + 16;
        lx -= w;
        doc.circulo(lx + 4, y + 5.5, 4, { preench: c });
        doc.texto(lx + 11, y + 8, k, { tam: 7.8, cor: C.mut });
        lx -= 8;
      });
      y += 18;
    });
  }

  // culturas da safra: cada cultura com os talhões dela
  if (partes.culturas && partes.safra) {
    fazendasCultura(R).forEach(f => {
      const ts = v.talhoes.filter(t => t.fazenda_id === f.id).sort(ordemNome);
      const grupos = new Map(), sem = [];
      ts.forEach(t => { const c = culturaEm(v, t.id, partes.safra); if (!c) sem.push(t); else grupos.set(c, (grupos.get(c) || []).concat(t)); });
      if (!grupos.size) return;
      const soma = l => l.reduce((s, t) => s + (Number(t.area_ha) || 0), 0);
      titulo('Culturas · ' + f.nome + ' · safra ' + partes.safra, 70);
      const wT = LW - 95 - 60 - 85, linhas = [];
      [...grupos].sort((a, b) => soma(b[1]) - soma(a[1])).forEach(([c, l]) => {
        // muitos talhões: divide em linhas que cabem na página
        const quebras = PipePdf.quebrar(l.map(t => t.nome).join(', '), wT - 12, 8.5);
        for (let i = 0; i < quebras.length; i += 30) linhas.push({ cels: [i ? c + ' (continuação)' : c, quebras.slice(i, i + 30).join(' '), i ? '' : String(l.length), i ? '' : ha(soma(l))] });
      });
      tabela([{ t: 'Cultura', w: 95 }, { t: 'Talhões', w: wT }, { t: 'Quantidade', w: 60, al: 'dir' }, { t: 'Área', w: 85, al: 'dir' }], linhas);
      if (sem.length) { texto('Sem cultura marcada: ' + sem.length + (sem.length === 1 ? ' talhão' : ' talhões') + ' · ' + ha(soma(sem)), { tam: 8, cor: C.mut }); y += 4; }
    });
  }

  // calibrações
  if (partes.calibracoes && R.cals.length) {
    // um bloco por tipo: piloto, semeadora e passadas não se misturam
    const TIT = { piloto: 'Calibração do piloto automático', semeadora: 'Calibração da semeadora', passadas: 'Precisão das passadas' };
    R.cals.forEach((c, i) => {
      const novo = !i || R.cals[i - 1].tipo !== c.tipo;
      if (novo) titulo(TIT[c.tipo] || 'Calibrações', 120);
      const e = v.equipamentos.find(x => x.id === c.equipamento_id);
      precisa(120); // título, máquina e o começo da tabela ficam juntos
      if (!novo) { y += 6; doc.linha(M, y, M + LW, y, { cor: C.linha, tracejado: [2, 2] }); y += 10; }
      selo(M, y, c.rotulo, C.azul);
      doc.texto(M + 26, y + 12.5, nomeTipoCal(c.tipo) + ' · ' + (e?.apelido || 'Máquina'), { tam: 11, negrito: true, cor: C.navy });
      const [rt, rc, rf] = RES[c.resultado] || RES.registrado;
      etiqueta(M + LW, y + 1.5, rt, rc, rf);
      y += 22;
      const meta = [dataBR(c.data) + ' ' + horaBR(c.data), onde(c), e ? resumoEq(e) : '', coord(c)].filter(Boolean).join(' · ');
      texto(meta, { tam: 8, cor: C.mut, x: M + 26, larg: LW - 26 });
      y += 4;
      if (c.medicoes?.length) {
        const marca = e?.marca_piloto;
        tabela([{ t: 'Item', w: 190 }, { t: 'Alvo', w: 75, al: 'dir' }, { t: 'Medido', w: 75, al: 'dir' }, { t: 'Tolerância', w: 100 }, { t: 'Situação', w: 75 }],
          c.medicoes.map(m => ({
            cels: [m.nome || nomeNoMonitor(marca, [m.parametro, m.parametro]), m.alvo !== '' && m.alvo !== undefined ? comUn(m.alvo, m.unidade) : '–', comUn(medido(m), m.unidade), tolTexto(m.tolerancia) || 'só registro', ok3(m.ok)],
            fundo: okDe(m.ok) === false ? C.foraFundo : '', cores: [null, null, null, null, corOk(m.ok)], forte: [4]
          })));
      }
      if (c.passadas?.length) {
        const ds = c.passadas.map(x => Math.abs(Number(x.desvio_cm) || 0));
        tabela([{ t: 'Passada', w: 90 }, { t: 'Planejado', w: 105, al: 'dir' }, { t: 'Medido', w: 105, al: 'dir' }, { t: 'Desvio', w: 105, al: 'dir' }, { t: 'Situação', w: 110 }],
          c.passadas.map(x => ({ cels: [String(x.passada_n), comUn(x.planejado_cm, 'cm'), comUn(x.medido_cm, 'cm'), (Number(x.desvio_cm) > 0 ? '+' : '') + comUn(x.desvio_cm, 'cm'), ok3(x.ok)],
            fundo: okDe(x.ok) === false ? C.foraFundo : '', cores: [null, null, null, null, corOk(x.ok)], forte: [4] })));
        texto('Maior desvio: ' + comUn(Math.max(...ds), 'cm') + ' · desvio médio: ' + comUn(ds.reduce((a, b) => a + b, 0) / ds.length, 'cm') + ' · tolerância ± ' + comUn(cfg.tol_passe_a_passe_cm, 'cm'), { tam: 8, cor: C.mut });
        y += 4;
      }
      if (c.obs) { texto('Observação: ' + c.obs, { tam: 9 }); y += 4; }
      if (partes.fotos) gradeFotos(R.fotosDe('calibracao', c.id));
    });
  }

  // observações
  if (partes.observacoes && R.obs.length) {
    titulo('Observações', 70);
    R.obs.forEach((o, i) => {
      precisa(50);
      if (i) { y += 4; doc.linha(M, y, M + LW, y, { cor: C.linha, tracejado: [2, 2] }); y += 10; }
      selo(M, y, o.rotulo, C.laranja);
      doc.texto(M + 26, y + 12.5, o.categoria || 'Geral', { tam: 11, negrito: true, cor: C.navy });
      doc.texto(M + LW, y + 12.5, dataBR(o.data) + ' ' + horaBR(o.data), { tam: 8, cor: C.mut, alinhar: 'dir' });
      y += 20;
      const meta = [onde(o), coord(o)].filter(Boolean).join(' · ');
      if (meta) texto(meta, { tam: 8, cor: C.mut, x: M + 26, larg: LW - 26 });
      y += 2;
      texto(o.texto, { tam: 9.5, x: M + 26, larg: LW - 26 });
      y += 6;
      if (partes.fotos) gradeFotos(R.fotosDe('observacao', o.id));
    });
  }

  // considerações finais e assinatura
  if (consideracoes) { titulo('Considerações finais', 40); texto(consideracoes, { tam: 10 }); }
  precisa(96);
  y = Math.max(y + 40, Math.min(FUNDO - 56, y + 60));
  const cx = M + LW / 2;
  doc.linha(cx - 120, y, cx + 120, y, { cor: C.texto, espessura: 0.6 });
  doc.texto(cx, y + 14, u.nome || u.email, { tam: 10, negrito: true, alinhar: 'centro' });
  doc.texto(cx, y + 27, 'Engenheiro(a) agrônomo(a)', { tam: 8.5, cor: C.mut, alinhar: 'centro' });

  // rodapé com número das páginas
  const n = doc.paginas.length;
  for (let i = 1; i <= n; i++) {
    doc.irPara(i);
    doc.linha(M, doc.H - 34, M + LW, doc.H - 34, { cor: C.linha });
    doc.texto(M, doc.H - 22, 'pipePRO · relatório gerado no app em ' + dataBR(new Date()), { tam: 7.2, cor: C.mut });
    doc.texto(M + LW, doc.H - 22, 'Página ' + i + ' de ' + n, { tam: 7.2, cor: C.mut, alinhar: 'dir' });
  }
  return doc;
}
const okDe = ok => ok === true || String(ok).toLowerCase() === 'true' ? true : ok === false || String(ok).toLowerCase() === 'false' ? false : null;
const ok3 = ok => okDe(ok) === true ? 'Dentro' : okDe(ok) === false ? 'Fora' : '–';
const corOk = ok => okDe(ok) === true ? COR_PDF.ok : okDe(ok) === false ? COR_PDF.fora : COR_PDF.mut;

// ---- tela do relatório
const PERIODOS = [['hoje', 'Hoje', 0], ['7', 'Últimos 7 dias', 6], ['30', 'Últimos 30 dias', 29], ['datas', 'Escolher datas', null]];
let relPronto = null;
$('rel-periodos').innerHTML = PERIODOS.map(([v, n]) => `<label><input type="radio" name="rel-per" value="${v}"><span>${esc(n)}</span></label>`).join('');
$('rel-partes').innerHTML = PARTES_REL.map(([k, n, d]) => `<label><input type="checkbox" value="${k}" checked><span><b>${esc(n)}</b><em>${esc(d)}</em></span></label>`).join('');
function periodoRel() {
  const per = document.querySelector('input[name=rel-per]:checked')?.value || 'hoje';
  if (per === 'datas') { const de = $('rel-de').value, ate = $('rel-ate').value || de; return de <= ate ? [de, ate] : [ate, de]; }
  const dias = PERIODOS.find(x => x[0] === per)[2];
  const hoje = new Date();
  return [diaLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias)), diaLocal(hoje)];
}
const partesRel = () => ({ ...Object.fromEntries([...document.querySelectorAll('#rel-partes input')].map(i => [i.value, i.checked])), safra: $('rel-safra').value });
let relSafra = ''; // safra escolhida à mão; vazio = a safra da data da visita
$('rel-safra').addEventListener('change', () => { relSafra = $('rel-safra').value; });
function contarRel() {
  const [de, ate] = periodoRel();
  $('rel-datas').hidden = document.querySelector('input[name=rel-per]:checked')?.value !== 'datas';
  if (!de) { $('rel-conta').textContent = 'Escolha as datas.'; return null; }
  const R = dadosRelatorio(prodAtual, de, ate, $('rel-faz').value, visao(), $('rel-vis').value);
  const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  $('rel-conta').innerHTML = `<b>${diaBR(de)}${de !== ate ? ' a ' + diaBR(ate) : ''}:</b> ${esc([pl(R.cals.length, 'calibração', 'calibrações'), pl(R.obs.length, 'observação', 'observações'), pl(R.nFotos, 'foto', 'fotos')].join(' · '))}`;
  const pend = [...R.cals, ...R.obs].some(r => r._pend);
  $('rel-pend').hidden = !pend;
  document.querySelector('#rel-partes input[value=plano]').closest('label').hidden = !R.visita;
  document.querySelector('#rel-partes input[value=mapa]').closest('label').hidden = !talhoesDe(prodAtual, R.v).length;
  const safras = safrasRel(R), daData = safraDe(anoSafra(new Date(ate + 'T12:00:00')));
  const cx = document.querySelector('#rel-partes input[value=culturas]');
  const sel = safras.includes(relSafra) ? relSafra : safras.includes(daData) ? daData : safras[0] || '';
  $('rel-safra').innerHTML = safras.map(s => `<option${s === sel ? ' selected' : ''}>${esc(s)}</option>`).join('');
  cx.closest('label').hidden = !safras.length;
  $('rel-safra-caixa').hidden = !safras.length || !cx.checked;
  return R;
}
function desenharRelatorios() {
  const v = visao();
  const rs = v.relatorios.filter(r => r.produtor_id === prodAtual).sort((a, b) => new Date(b.data) - new Date(a.data));
  $('rel-lista').innerHTML = rs.map(r => {
    const de = diaDe(r.periodo_de), ate = diaDe(r.periodo_ate) || de;
    const per = de === ate ? diaBR(de) : diaBR(de) + ' a ' + diaBR(ate);
    const acao = r.pdf_url ? `<a class="btn-s mini" href="${esc(r.pdf_url)}" target="_blank" rel="noopener">Abrir no Drive</a>` : `<button type="button" class="btn-s mini" data-rel-local="${esc(r.id)}">Abrir</button>`;
    return `<li><div class="lin"><b>Visita de ${esc(per)}</b>${r._pend ? pill(true) : ''}</div>
      <small>Gerado em ${esc(dataBR(r.data))} · ${esc([r.n_calibracoes ? r.n_calibracoes + ' cal.' : '', r.n_observacoes ? r.n_observacoes + ' obs.' : '', r.n_fotos ? r.n_fotos + ' fotos' : ''].filter(Boolean).join(' · ') || 'sem registros')}${r.tamanho_bytes ? ' · ' + tamanhoTxt(Number(r.tamanho_bytes)) : ''}</small>
      <div class="rel-acoes">${acao}</div></li>`;
  }).join('');
  $('rel-ant').hidden = !rs.length;
}
/** Ao escolher a visita, o período vira o dia dela e a fazenda, a da visita. */
function usarVisitaRel() {
  const vis = visao().visitas.find(x => x.id === $('rel-vis').value);
  if (!vis) return;
  const dia = diaDe(vis.dia);
  document.querySelector('input[name=rel-per][value="datas"]').checked = true;
  $('rel-de').value = $('rel-ate').value = dia;
  if ([...$('rel-faz').options].some(o => o.value === vis.fazenda_id)) $('rel-faz').value = vis.fazenda_id || '';
}
$('rel-vis').addEventListener('change', usarVisitaRel);
function abrirRelatorio(visId) {
  if (typeof visId !== 'string') visId = '';
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) return;
  relSafra = '';
  $('rel-quem').textContent = p.nome;
  $('msg-rel').textContent = '';
  $('rel-texto').value = '';
  const faz = fazendasDe(prodAtual, v);
  $('rel-faz').innerHTML = (faz.length > 1 ? '<option value="">Todas as fazendas</option>' : '') + faz.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join('');
  $('rel-faz-caixa').hidden = faz.length < 2;
  if (faz.length < 2) $('rel-faz').innerHTML = '<option value="">Todas</option>';
  document.querySelectorAll('#rel-partes input').forEach(i => { i.checked = true; });
  $('rel-de').value = $('rel-ate').value = diaLocal(new Date());
  const vs = v.visitas.filter(x => x.produtor_id === prodAtual).sort(ordemVisita);
  $('rel-vis').innerHTML = '<option value="">Nenhuma (só o período)</option>' + vs.map(x => `<option value="${esc(x.id)}">${esc(diaBR(diaDe(x.dia)) + (x.objetivo ? ' · ' + x.objetivo.slice(0, 40) : '') + (concluida(x) ? '' : ' (em aberto)'))}</option>`).join('');
  $('rel-vis-caixa').hidden = !vs.length;
  // visita pedida, ou a de hoje; sem visita, o menor período que tem registro
  const hoje = diaLocal(new Date());
  $('rel-vis').value = visId && vs.some(x => x.id === visId) ? visId : (vs.find(x => diaDe(x.dia) === hoje)?.id || '');
  if ($('rel-vis').value) usarVisitaRel();
  else {
    let escolhido = 'hoje';
    for (const [k] of PERIODOS.slice(0, 3)) {
      document.querySelector(`input[name=rel-per][value="${k}"]`).checked = true;
      const R = contarRel();
      if (R && (R.cals.length || R.obs.length)) { escolhido = k; break; }
    }
    document.querySelector(`input[name=rel-per][value="${escolhido}"]`).checked = true;
  }
  contarRel();
  desenharRelatorios();
  history.pushState({ tela: 'tela-rel' }, '');
  mostrar('tela-rel');
  scrollTo(0, 0);
}
$('pr-relatorio').addEventListener('click', abrirRelatorio);
$('f-rel').addEventListener('change', contarRel);
$('f-rel').addEventListener('input', e => { if (e.target.type === 'date') contarRel(); });

$('f-rel').addEventListener('submit', async e => {
  e.preventDefault();
  const R = contarRel(), msg = $('msg-rel');
  if (!R) return;
  const partes = partesRel();
  if (!R.cals.length && !R.obs.length && !$('rel-texto').value.trim() && !(partes.culturas && partes.safra) && !(partes.plano && R.visita) && !(partes.fotos && R.fotosVisita.length)) {
    msg.textContent = 'Não há calibrações, observações nem culturas para este período. Escolha outro período ou escreva as considerações finais.';
    return;
  }
  const botao = $('rel-gerar');
  botao.disabled = true;
  msg.classList.add('ok');
  const aviso = t => { msg.textContent = t; };
  try {
    aviso('Montando o relatório…');
    const lista = partes.fotos ? [...R.fotosVisita, ...(partes.calibracoes ? R.cals.flatMap(c => R.fotosDe('calibracao', c.id)) : []), ...(partes.observacoes ? R.obs.flatMap(o => R.fotosDe('observacao', o.id)) : [])] : [];
    const fotos = lista.length ? await prepararFotos(lista, aviso) : {};
    const logo = await logoParaPdf().catch(() => null);
    aviso('Gerando o PDF…');
    const doc = montarRelatorio(R, partes, fotos, logo, $('rel-texto').value.trim());
    const bytes = await doc.gerar();
    const id = uuid();
    const nome = ('Relatório ' + R.p.nome + ' ' + R.de + (R.ate !== R.de ? ' a ' + R.ate : '')).replace(/[\\/:*?"<>|]/g, '-').slice(0, 120) + '.pdf';
    relPronto = { file: new File([bytes], nome, { type: 'application/pdf' }), paginas: doc.paginas.length };
    let guardou = true;
    try { await idb.guardar('pdf_' + id, paraBase64(bytes)); } catch (x) { guardou = false; }
    if (guardou) {
      enfileirar('salvarRelatorio', { id, visita_id: R.visita?.id || '', produtor_id: R.p.id, data: new Date().toISOString(), periodo_de: R.de, periodo_ate: R.ate, fazenda_id: R.fazId || '',
        titulo: nome.replace(/\.pdf$/, ''), nome_arquivo: nome, n_calibracoes: partes.calibracoes ? R.cals.length : 0, n_observacoes: partes.observacoes ? R.obs.length : 0,
        n_fotos: Object.keys(fotos).length, n_paginas: doc.paginas.length, tamanho_bytes: bytes.length, pdf_ref: true });
    }
    msg.textContent = '';
    mostrarRelPronto(guardou);
    desenharRelatorios();
  } catch (x) {
    console.error(x);
    msg.classList.remove('ok');
    msg.textContent = 'Não consegui gerar o PDF: ' + (x.message || x);
  } finally {
    botao.disabled = false;
    if (!$('msg-rel').textContent) msg.classList.remove('ok');
  }
});
function mostrarRelPronto(guardou) {
  const f = relPronto.file;
  $('relp-nome').textContent = f.name;
  $('relp-info').textContent = relPronto.paginas + (relPronto.paginas === 1 ? ' página' : ' páginas') + ' · ' + tamanhoTxt(f.size);
  $('relp-drive').textContent = guardou
    ? (navigator.onLine ? 'Enviando para o Drive do produtor (pasta Relatórios)…' : 'Sem sinal agora: vai para o Drive do produtor (pasta Relatórios) quando o celular conectar.')
    : 'Não coube na memória do celular para enviar ao Drive depois. Compartilhe ou salve agora.';
  const pode = !!(navigator.canShare && navigator.canShare({ files: [f] }));
  $('relp-compartilhar').hidden = !pode;
  if (relPronto.url) URL.revokeObjectURL(relPronto.url);
  relPronto.url = URL.createObjectURL(f);
  $('relp-abrir').href = relPronto.url;
  $('relp-abrir').download = f.name;
  $('dlg-rel').showModal();
}
$('relp-compartilhar').addEventListener('click', async () => {
  try { await navigator.share({ files: [relPronto.file], title: relPronto.file.name.replace(/\.pdf$/, '') }); }
  catch (e) { if (e.name !== 'AbortError') alert?.('Não consegui abrir o compartilhamento: ' + e.message); }
});
$('relp-fechar').addEventListener('click', () => $('dlg-rel').close());
$('rel-lista').addEventListener('click', async e => {
  const b = e.target.closest('[data-rel-local]');
  if (!b) return;
  const r = visao().relatorios.find(x => x.id === b.dataset.relLocal);
  const b64 = await idb.pegar('pdf_' + b.dataset.relLocal).catch(() => null);
  if (!r || !b64) { alert?.('O arquivo já foi enviado ao Drive. Sincronize para ver o link.'); return; }
  relPronto = { file: new File([deBase64(b64)], r.nome_arquivo || 'Relatório.pdf', { type: 'application/pdf' }), paginas: r.n_paginas || 0 };
  mostrarRelPronto(true);
});

// ---------- máquinas e calibrações ----------
const TIPOS_EQ = [['trator', 'Trator'], ['semeadora', 'Semeadora'], ['pulverizador', 'Pulverizador'], ['colhedora', 'Colhedora'], ['outro', 'Outro']];
const MARCAS_PILOTO = ['Trimble', 'John Deere', 'Topcon', 'IntelliView', 'Outra', 'Sem piloto'];
const TIPOS_CAL = [
  ['piloto', 'Piloto automático', 'rolagem / passe a passe, offset e altura da antena'],
  ['semeadora', 'Semeadora', 'sementes por metro e adubo'],
  ['passadas', 'Precisão das passadas', 'distância medida entre passadas vizinhas']
];
const CAL_DA_MAQUINA = { trator: ['piloto', 'passadas'], pulverizador: ['piloto', 'passadas'], colhedora: ['piloto', 'passadas'], semeadora: ['semeadora', 'passadas'], outro: ['piloto', 'semeadora', 'passadas'] };
// Itens que o app mostra (o servidor, CALIB no Code.gs, ainda aceita os antigos): [parâmetro, nome, unidade, regra, chave da tolerância, padrão]
const CALIB = {
  piloto: [
    ['rolagem', 'Erro de rolagem / passe a passe', 'cm', 'abs', 'tol_rolagem_cm', 2.5],
    ['offset_antena', 'Offset da antena', 'cm', 'abs', 'tol_offset_antena_cm', 1],
    ['altura_antena', 'Altura da antena', 'cm', 'info', '', '']
  ],
  semeadora: [
    ['sementes_m', 'Sementes por metro', 'sem/m', 'pct', 'tol_sementes_m_pct', 5],
    ['adubo_kg_ha', 'Adubo', 'kg/ha', 'info', '', '']
  ],
  passadas: []
};
// Tipo do adubo: vai junto do nome da medição (ex.: "Adubo · Formulado NPK · 04-14-08")
const ADUBOS_SIMPLES = ['KCl', 'SPT (superfosfato triplo)', 'SPS (superfosfato simples)', 'MAP', 'DAP', 'Ureia', 'Sulfato de amônio', 'Outro simples'];
const EX_FORMULA = { '': 'ex.: 04-14-08', KCl: 'ex.: 00-00-60', 'Formulado NPK': 'ex.: 04-14-08', 'Orgânico': 'ex.: cama de frango' };
const RESULTADO = { aprovado: ['Aprovado', 'ok'], ajustar: ['Ajustar', 'ajustar'], registrado: ['Registrado', 'reg'] };
// Nome de cada ajuste no monitor de cada marca (aba MarcasPiloto; estes valem até a primeira sincronização)
let marcasMonitor = pegar('pp_marcas', null) || [
  ['Trimble', 'rolagem', 'Calibração de rolagem (roll)'], ['Trimble', 'offset_antena', 'Offset lateral da antena'], ['Trimble', 'altura_antena', 'Altura da antena'],
  ['John Deere', 'rolagem', 'Compensação de terreno (TCM)'], ['John Deere', 'offset_antena', 'Offsets da máquina'], ['John Deere', 'altura_antena', 'Altura do receptor StarFire'],
  ['Topcon', 'rolagem', 'Calibração do sensor de inclinação'], ['Topcon', 'offset_antena', 'Offset da antena'], ['Topcon', 'altura_antena', 'Altura da antena'],
  ['IntelliView', 'rolagem', 'Calibração de terreno (IntelliSteer)'], ['IntelliView', 'offset_antena', 'Offset da antena'], ['IntelliView', 'altura_antena', 'Altura da antena']
].map(([marca, parametro_padrao, nome_no_monitor]) => ({ marca, parametro_padrao, nome_no_monitor }));
const nomeNoMonitor = (marca, it) => marcasMonitor.find(m => m.marca === marca && m.parametro_padrao === it[0])?.nome_no_monitor || it[1];

const fmtN = n => n === '' || n === null || n === undefined || isNaN(Number(n)) ? '–' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const comUn = (n, un) => fmtN(n) + (un === '%' ? '%' : ' ' + un);
const ativa = e => e.ativo !== false && !/^(false|falso)$/i.test(String(e.ativo));
const pillRes = (res, pend) => pend ? pill(true) : `<span class="pill ${RESULTADO[res]?.[1] || 'reg'}">${RESULTADO[res]?.[0] || 'Registrado'}</span>`;
// Só existe um valor por item. Calibrações antigas tinham antes e depois: vale o depois.
const medido = m => m.depois !== '' && m.depois !== undefined ? m.depois : m.antes;
const nomeTipoCal = t => TIPOS_CAL.find(x => x[0] === t)?.[1] || t;
const nomeTipoEq = t => TIPOS_EQ.find(x => x[0] === t)?.[1] || t;

/** Mesma conta do servidor (avaliarCalibracao_ no Code.gs). Valores vazios ficam de fora. */
function avaliarCalibracao(tipo, medicoes, passadas, c) {
  const num = v => { if (v === '' || v === null || v === undefined) return ''; const x = typeof v === 'number' ? v : numero(v); if (!isFinite(x)) throw new Error('nan'); return x; };
  const meds = [];
  (CALIB[tipo] || []).forEach(it => {
    const m = medicoes.find(x => x.parametro === it[0]);
    if (!m) return;
    let antes, depois, alvo = '';
    try { antes = num(m.antes); depois = num(m.depois); if (it[3] === 'pct') alvo = num(m.alvo); }
    catch (e) { throw new Error('Confira o valor de ' + (m.nome || it[1]).toLowerCase() + ': use só números (ex.: 1,5).'); }
    const adubo = [m.adubo, m.formula].filter(Boolean).join(' · ');
    if (antes === '' && depois === '') {
      if (adubo) throw new Error('Informe quanto de adubo foi medido (kg/ha).');
      return;
    }
    const tol = it[3] === 'info' ? '' : (isFinite(numero(c[it[4]])) ? numero(c[it[4]]) : it[5]);
    const v = depois !== '' ? depois : antes;
    let ok = '', tolerancia = '';
    if (it[3] === 'abs') { ok = Math.abs(v) <= tol + 1e-9; tolerancia = '≤ ' + comUn(tol, it[2]); }
    if (it[3] === 'min') { ok = v >= tol - 1e-9; tolerancia = '≥ ' + comUn(tol, it[2]); }
    if (it[3] === 'pct') {
      if (!(alvo > 0)) throw new Error('Informe o alvo de ' + it[1].toLowerCase() + '.');
      ok = Math.abs(v - alvo) / alvo * 100 <= tol + 1e-9; tolerancia = '± ' + comUn(tol, '%') + ' do alvo';
    }
    meds.push({ parametro: it[0], nome: (m.nome || it[1]) + (adubo ? ' · ' + adubo : ''), alvo, antes, depois, unidade: it[2], tolerancia, ok });
  });
  const pas = [];
  const tolP = isFinite(numero(c.tol_passe_a_passe_cm)) ? numero(c.tol_passe_a_passe_cm) : 2.5;
  passadas.forEach(x => {
    const med = numero(x.medido_cm);
    if (String(x.medido_cm ?? '').trim() === '') return;
    if (!(med >= 0)) throw new Error('Confira a distância da passada ' + (pas.length + 1) + ': use só números.');
    const plan = numero(x.planejado_cm);
    if (!(plan > 0)) throw new Error('Informe a distância planejada entre as passadas.');
    const desvio = Math.round((med - plan) * 100) / 100;
    pas.push({ passada_n: pas.length + 1, planejado_cm: plan, medido_cm: med, desvio_cm: desvio, ok: Math.abs(desvio) <= tolP + 1e-9 });
  });
  const avaliados = meds.filter(m => m.ok !== '').concat(pas);
  const resultado = !avaliados.length ? 'registrado' : avaliados.every(m => m.ok === true) ? 'aprovado' : 'ajustar';
  return { medicoes: meds, passadas: pas, resultado };
}

// campos da máquina: os mesmos no cadastro avulso e dentro da calibração
function montarCamposEq(caixa, pre) {
  const sinais = ['', ...SINAIS].map(s => `<option value="${esc(s)}">${s ? esc(s) : 'Não informar'}</option>`).join('');
  caixa.innerHTML = `
    <p class="dica">Tipo</p>
    <div class="chips" role="radiogroup" aria-label="Tipo da máquina">${TIPOS_EQ.map(([v, n]) => `<label><input type="radio" name="${pre}-tipo" value="${v}"><span>${n}</span></label>`).join('')}</div>
    <label for="${pre}-apelido">Nome da máquina</label><input id="${pre}-apelido" data-eq="apelido" maxlength="60" placeholder="ex.: Trator 2" autocomplete="off">
    <label for="${pre}-modelo">Marca e modelo</label><input id="${pre}-modelo" data-eq="modelo" maxlength="80" placeholder="ex.: John Deere 7230J" autocomplete="off">
    <div data-so="piloto">
      <label for="${pre}-marca">Marca do piloto</label><select id="${pre}-marca" data-eq="marca_piloto">${MARCAS_PILOTO.map(m => `<option>${esc(m)}</option>`).join('')}</select>
      <div class="dupla2">
        <div><label for="${pre}-monitor">Monitor</label><input id="${pre}-monitor" data-eq="monitor" maxlength="60" placeholder="ex.: GFX-750" autocomplete="off"></div>
        <div><label for="${pre}-receptor">Receptor</label><input id="${pre}-receptor" data-eq="receptor" maxlength="60" placeholder="ex.: NAV-900" autocomplete="off"></div>
      </div>
      <label for="${pre}-sinal">Sinal de correção</label><select id="${pre}-sinal" data-eq="sinal_correcao">${sinais}</select>
    </div>
    <div data-so="semeadora" class="dupla2">
      <div><label for="${pre}-linhas">Nº de linhas</label><input id="${pre}-linhas" data-eq="n_linhas" inputmode="numeric" autocomplete="off"></div>
      <div><label for="${pre}-espac">Espaçamento (cm)</label><input id="${pre}-espac" data-eq="espacamento_cm" inputmode="decimal" autocomplete="off"></div>
    </div>`;
  caixa.addEventListener('change', e => { if (e.target.name === pre + '-tipo') mostrarCamposEq(caixa, pre); });
}
function mostrarCamposEq(caixa, pre) {
  const tipo = caixa.querySelector(`input[name="${pre}-tipo"]:checked`)?.value;
  caixa.querySelector('[data-so=piloto]').hidden = !tipo || tipo === 'semeadora';
  caixa.querySelector('[data-so=semeadora]').hidden = tipo !== 'semeadora';
}
function preencherEq(caixa, pre, e) {
  caixa.querySelectorAll(`input[name="${pre}-tipo"]`).forEach(i => { i.checked = i.value === (e?.tipo || 'trator'); });
  caixa.querySelectorAll('[data-eq]').forEach(i => {
    const v = e?.[i.dataset.eq];
    if (i.tagName === 'SELECT') i.value = [...i.options].some(o => o.value === v) ? v : i.options[0].value;
    else i.value = v ?? '';
  });
  mostrarCamposEq(caixa, pre);
}
function lerEq(caixa, pre) {
  const e = { tipo: caixa.querySelector(`input[name="${pre}-tipo"]:checked`)?.value || '' };
  caixa.querySelectorAll('[data-eq]').forEach(i => { e[i.dataset.eq] = i.value.trim(); });
  if (e.tipo === 'semeadora') { e.marca_piloto = ''; e.monitor = ''; e.receptor = ''; e.sinal_correcao = ''; }
  else { e.n_linhas = ''; e.espacamento_cm = ''; }
  return e;
}
function errosEq(e) {
  if (!e.tipo) return 'Escolha o tipo da máquina.';
  if (!e.apelido) return 'Dê um nome para a máquina (ex.: Trator 2).';
  const n = numero(e.n_linhas), s = numero(e.espacamento_cm);
  if (e.n_linhas && !(n >= 0 && n <= 200)) return 'Confira o número de linhas.';
  if (e.espacamento_cm && !(s >= 0 && s <= 500)) return 'Confira o espaçamento entre linhas (em cm).';
  return '';
}
const resumoEq = e => [nomeTipoEq(e.tipo), e.modelo, e.tipo === 'semeadora'
  ? [e.n_linhas ? e.n_linhas + ' linhas' : '', e.espacamento_cm ? fmtN(numero(e.espacamento_cm)) + ' cm' : ''].filter(Boolean).join(' × ')
  : [e.marca_piloto && e.marca_piloto !== 'Sem piloto' && !String(e.modelo || '').includes(e.marca_piloto) ? 'piloto ' + e.marca_piloto : '', e.receptor].filter(Boolean).join(' ')].filter(Boolean).join(' · ');

function desenharCalibracoes(p, v) {
  const eqs = v.equipamentos.filter(e => e.produtor_id === p.id && ativa(e)).sort((a, b) => String(a.apelido).localeCompare(String(b.apelido), 'pt-BR', { numeric: true }));
  const cals = v.calibracoes.filter(c => c.produtor_id === p.id).sort((a, b) => new Date(b.data) - new Date(a.data));
  const ultima = {};
  cals.forEach(c => { if (!ultima[c.equipamento_id]) ultima[c.equipamento_id] = c; });
  $('lista-eq').innerHTML = eqs.map(e => {
    const u = ultima[e.id];
    return `<li data-eq="${esc(e.id)}" tabindex="0" role="button"><div class="lin"><b>${esc(e.apelido)}</b>${e._pend ? pill(true) : u ? pillRes(u.resultado) : ''}</div>
      <small>${esc(resumoEq(e))}${u ? ' · calibrada em ' + esc(dataBR(u.data)) : ' · sem calibração'}</small></li>`;
  }).join('');
  $('n-eq').textContent = eqs.length ? String(eqs.length) : '';
  $('vazio-eq').hidden = eqs.length > 0;
  const todas = Object.fromEntries(v.equipamentos.map(e => [e.id, e]));
  $('cal-hist').innerHTML = TIPOS_CAL.map(([k, nome]) => [nome, cals.filter(c => c.tipo === k)]).filter(([, l]) => l.length).map(([nome, l]) => `<div class="cab-lista"><h2>${nome}</h2><span class="cont">${l.length}</span></div>
    <ul class="lista">${l.map(c => `<li data-cal="${esc(c.id)}" tabindex="0" role="button">
      <div class="lin"><b>${esc(todas[c.equipamento_id]?.apelido || 'Máquina')}</b>${pillRes(c.resultado, c._pend)}</div>
      <small>${esc(dataBR(c.data))}${c.talhao_id ? ' · ' + esc(v.talhoes.find(t => t.id === c.talhao_id)?.nome || 'talhão') : ''}${(n => n ? ' · ' + n + (n === 1 ? ' foto' : ' fotos') : '')(v.fotos.filter(f => f.ref_id === c.id).length)}</small></li>`).join('')}</ul>`).join('');
}

// cadastro avulso de máquina (aba Calibração)
let eqEditando = null;
montarCamposEq($('eq-campos'), 'eq');
function abrirEquip(e) {
  eqEditando = e || null;
  $('eq-tit').textContent = e ? 'Editar máquina' : 'Nova máquina';
  preencherEq($('eq-campos'), 'eq', e);
  $('eq-remover').hidden = !e;
  $('msg-eq').textContent = '';
  $('dlg-eq').showModal();
}
$('btn-eq').addEventListener('click', () => abrirEquip(null));
$('eq-cancelar').addEventListener('click', () => $('dlg-eq').close());
const abrirEqItem = li => { const e = visao().equipamentos.find(x => x.id === li.dataset.eq); if (e) abrirEquip(e); };
$('lista-eq').addEventListener('click', e => { const li = e.target.closest('li[data-eq]'); if (li) abrirEqItem(li); });
$('lista-eq').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-eq]'); if (li) { e.preventDefault(); abrirEqItem(li); } } });
$('f-eq').addEventListener('submit', e => {
  e.preventDefault();
  const eq = { ...(eqEditando ? semExtras(eqEditando) : {}), ...lerEq($('eq-campos'), 'eq'), id: eqEditando?.id || uuid(), produtor_id: prodAtual, ativo: true };
  const erro = errosEq(eq);
  if (erro) { $('msg-eq').textContent = erro; return; }
  $('dlg-eq').close();
  enfileirar('salvarEquipamento', eq);
});
$('eq-remover').addEventListener('click', () => {
  if (!eqEditando || !window.confirm?.('Tirar "' + eqEditando.apelido + '" da lista? As calibrações dela continuam no histórico.')) return;
  $('dlg-eq').close();
  enfileirar('salvarEquipamento', { ...semExtras(eqEditando), ativo: false });
});

// detalhe de uma calibração
function verCalibracao(id) {
  const v = visao();
  const c = v.calibracoes.find(x => x.id === id);
  if (!c) return;
  const e = v.equipamentos.find(x => x.id === c.equipamento_id);
  const t = v.talhoes.find(x => x.id === c.talhao_id), f = v.fazendas.find(x => x.id === c.fazenda_id);
  $('calv-tit').textContent = nomeTipoCal(c.tipo) + ' · ' + (e?.apelido || 'Máquina');
  $('calv-sub').innerHTML = [esc(dataBR(c.data)), esc([f?.nome, t?.nome].filter(Boolean).join(' · ')), pillRes(c.resultado, c._pend)].filter(Boolean).join(' · ');
  const st = ok => ok === true ? '<i class="st ok">dentro</i>' : ok === false ? '<i class="st fora">fora</i>' : '';
  let html = '';
  const cotaDe = m => {
    const d = Cota.item((CALIB[c.tipo] || []).find(x => x[0] === m.parametro), m, numero(String(m.tolerancia || '').replace(/[^\d,.]/g, '')));
    return d ? `<tr class="cota-lin"><td colspan="3">${d}</td></tr>` : '';
  };
  if (c.medicoes?.length) html += `<table class="tab-med"><thead><tr><th>Item</th><th>Medido</th><th>Tol.</th></tr></thead><tbody>${c.medicoes.map(m => `
    <tr class="${m.ok === false ? 'fora' : ''}"><td>${esc(m.nome)}${m.alvo !== '' && m.alvo !== undefined ? `<small>alvo ${esc(comUn(m.alvo, m.unidade))}</small>` : ''}</td>
    <td>${esc(comUn(medido(m), m.unidade))}</td><td>${esc(m.tolerancia || '–')} ${st(m.ok)}</td></tr>${cotaDe(m)}`).join('')}</tbody></table>`;
  if (c.passadas?.length) html += `<table class="tab-med"><thead><tr><th>Passada</th><th>Medido</th><th>Desvio</th><th></th></tr></thead><tbody>${c.passadas.map(x => `
    <tr class="${x.ok === false ? 'fora' : ''}"><td>${esc(x.passada_n)}</td><td>${esc(comUn(x.medido_cm, 'cm'))}</td><td>${esc((x.desvio_cm > 0 ? '+' : '') + comUn(x.desvio_cm, 'cm'))}</td><td>${st(x.ok)}</td></tr>`).join('')}</tbody></table>
    ${Cota.passadas(c.passadas, numero(cfg.tol_passe_a_passe_cm))}
    <p class="nota">Planejado: ${esc(comUn(c.passadas[0].planejado_cm, 'cm'))} entre passadas · tolerância ± ${esc(comUn(cfg.tol_passe_a_passe_cm, 'cm'))}</p>`;
  if (c.obs) html += `<p class="obs-cal"><b>Observação:</b> ${esc(c.obs)}</p>`;
  if (c.lat !== '' && c.lat !== undefined && c.lat !== null) html += `<p class="nota">Local: ${esc(fmtCoord({ lat: Number(c.lat), lng: Number(c.lng) }))}${c.precisao_m ? ' · ±' + esc(c.precisao_m) + ' m' : ''}</p>`;
  html += miniaturas(v.fotos.filter(f => f.ref_tipo === 'calibracao' && f.ref_id === c.id));
  $('calv-corpo').innerHTML = html;
  $('dlg-cal').showModal();
}
$('calv-fechar').addEventListener('click', () => $('dlg-cal').close());
$('cal-hist').addEventListener('click', e => { const li = e.target.closest('li[data-cal]'); if (li) verCalibracao(li.dataset.cal); });
$('cal-hist').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-cal]'); if (li) { e.preventDefault(); verCalibracao(li.dataset.cal); } } });

// ---------- tela de calibração ----------
let calEq = null, calTipo = null, calMexida = false;
let calVis = null; // { id, itemId }: calibração aberta por um item da lista da visita
montarCamposEq($('cal-campos-eq'), 'ceq');
const NOVA = '__nova';

function abrirCalibracao(opc) {
  if (!opc || opc instanceof Event) opc = {};
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) return;
  calVis = opc.visita ? { id: opc.visita.id, itemId: opc.itemId, dia: opc.visita.dia } : null;
  iniciarLocal('cal');
  iniciarFotos('cal');
  const hoje = new Date();
  $('cal-data').value = new Date(hoje - hoje.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $('cal-obs').value = '';
  $('msg-cal').textContent = '';
  $('cal-quem').textContent = p.nome + (calVis ? ' · visita de ' + diaBR(diaDe(calVis.dia)) : '');
  calMexida = false;
  $('cal-medicoes').dataset.tipo = '';
  // o tipo vem do botão ou do item da visita; só pergunta quando o item não diz qual é
  $('cal-passo-tipo').hidden = !!opc.tipo;
  $('cal-tipos').innerHTML = TIPOS_CAL.map(([k, nome, sub]) =>
    `<label><input type="radio" name="cal-tipo" value="${k}"><span><b>${nome}<small>${sub}</small></b></span></label>`).join('');
  escolherTipoCal(opc.tipo || null);
  history.pushState({ tela: 'tela-cal' }, '');
  mostrar('tela-cal');
  scrollTo(0, 0);
}
$('cal-btns').addEventListener('click', e => { const b = e.target.closest('[data-calibrar]'); if (b) abrirCalibracao({ tipo: b.dataset.calibrar }); });

const fazCal = (tipoEq, tipo) => (CAL_DA_MAQUINA[tipoEq] || CAL_DA_MAQUINA.outro).includes(tipo);

/** Piloto e semeadora não se misturam: o tipo manda, e só aparecem as máquinas (e os tipos de máquina nova) dele. */
function escolherTipoCal(tipo) {
  calTipo = tipo;
  $('f-cal').querySelectorAll('[data-com-tipo]').forEach(f => { f.hidden = !tipo; });
  let passo = 0;
  $('f-cal').querySelectorAll('fieldset').forEach(f => { if (!f.hidden) f.querySelector('legend span').textContent = ++passo; });
  $('cal-tit').textContent = { piloto: 'Calibração do piloto', semeadora: 'Calibração da semeadora', passadas: 'Precisão das passadas' }[tipo] || 'Nova calibração';
  if (!tipo) { calEq = null; $('cal-eqs').innerHTML = ''; $('cal-medicoes').innerHTML = ''; atualizarCal(); return; }
  const v = visao();
  const eqs = v.equipamentos.filter(e => e.produtor_id === prodAtual && ativa(e) && fazCal(e.tipo, tipo)).sort((a, b) => String(a.apelido).localeCompare(String(b.apelido), 'pt-BR', { numeric: true }));
  const ultima = v.calibracoes.filter(c => c.produtor_id === prodAtual && c.tipo === tipo && eqs.some(e => e.id === c.equipamento_id)).sort((a, b) => new Date(b.data) - new Date(a.data))[0];
  $('cal-eqs').innerHTML = eqs.map(e => `<label><input type="radio" name="cal-eq" value="${esc(e.id)}"><span>${esc(e.apelido)}</span></label>`).join('')
    + `<label><input type="radio" name="cal-eq" value="${NOVA}"><span>+ Nova ${tipo === 'semeadora' ? 'semeadora' : 'máquina'}</span></label>`;
  preencherEq($('cal-campos-eq'), 'ceq', { tipo: tipo === 'semeadora' ? 'semeadora' : 'trator' });
  document.querySelectorAll('#cal-campos-eq input[name=ceq-tipo]').forEach(i => { i.closest('label').hidden = tipo === 'semeadora' ? i.value !== 'semeadora' : !fazCal(i.value, tipo); });
  escolherEq(ultima?.equipamento_id || eqs[0]?.id || NOVA);
}


function eqDaCal() {
  if (calEq === NOVA) return lerEq($('cal-campos-eq'), 'ceq');
  return visao().equipamentos.find(e => e.id === calEq) || null;
}

function escolherEq(id) {
  calEq = id;
  document.querySelectorAll('#cal-eqs input').forEach(i => { i.checked = i.value === id; });
  $('cal-novo').hidden = id !== NOVA;
  montarMedicoes();
}

function montarMedicoes() {
  const e = eqDaCal();
  const caixa = $('cal-medicoes');
  const tinha = caixa.dataset.tipo === calTipo ? lerCal() : null; // trocar a marca não apaga o que já foi digitado
  if (calTipo === 'passadas') {
    $('cal-dica').textContent = 'Meça no campo a distância entre passadas vizinhas (de marca a marca, ou entre as linhas da emenda) e compare com a planejada.';
    const plan = e?.tipo === 'semeadora' && numero(e.espacamento_cm) > 0 ? String(e.espacamento_cm).replace('.', ',') : '';
    caixa.innerHTML = `<label for="cal-plan">Distância planejada entre passadas (cm)</label>
      <input id="cal-plan" inputmode="decimal" autocomplete="off" placeholder="ex.: 910" value="${esc(plan)}">
      <ol class="passadas" id="cal-passadas">${Array.from({ length: 5 }, (_, i) => linhaPassada(i + 1)).join('')}</ol>
      <div class="med-cota" id="cal-pas-cota"></div>
      <button type="button" class="btn-linha" id="cal-mais">+ Passada</button>`;
    $('cal-mais').onclick = () => {
      const ol = $('cal-passadas');
      if (ol.children.length >= 200) return;
      ol.insertAdjacentHTML('beforeend', linhaPassada(ol.children.length + 1));
      ol.lastElementChild.querySelector('input').focus();
    };
  } else {
    const marca = e?.marca_piloto;
    $('cal-dica').textContent = calTipo === 'piloto'
      ? 'Valores lidos no monitor ou medidos com trena. Preencha só o que mediu.' + (marca && MARCAS_PILOTO.slice(0, 4).includes(marca) ? ' Nomes como aparecem no monitor ' + marca + '.' : '')
      : 'Preencha só o que mediu. As sementes são comparadas com o alvo da regulagem.';
    caixa.innerHTML = CALIB[calTipo].map(it => {
      const nome = calTipo === 'piloto' ? nomeNoMonitor(marca, it) : it[1];
      const un = it[2];
      const tol = it[3] === 'info' ? 'só registra' : it[3] === 'abs' ? '≤ ' + comUn(cfg[it[4]] ?? it[5], un) : it[3] === 'min' ? '≥ ' + comUn(cfg[it[4]] ?? it[5], un) : '± ' + comUn(cfg[it[4]] ?? it[5], '%') + ' do alvo';
      const campo = (k, rot) => `<label>${rot}<input data-k="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off"${it[3] === 'pct' ? '' : ' placeholder="' + esc(un) + '"'} aria-label="${esc(nome + (rot ? ': ' + rot : ''))}"></label>`;
      const pct = it[3] === 'pct';
      if (it[0] === 'adubo_kg_ha') return `<div class="med" data-p="${it[0]}" data-nome="${esc(nome)}">
        <div class="med-cab"><b>${esc(nome)}</b><span class="tol">só registra</span></div>
        <div class="med-campos"><label class="todo">Tipo de adubo<select data-k="adubo"><option value="">Escolha</option>
          <optgroup label="Simples">${ADUBOS_SIMPLES.map(a => `<option>${esc(a)}</option>`).join('')}</optgroup>
          <optgroup label="Outros"><option>Formulado NPK</option><option>Orgânico</option></optgroup></select></label>
          <label>Fórmula<input data-k="formula" maxlength="35" enterkeyhint="next" autocomplete="off" placeholder="${EX_FORMULA['']}"></label>
          ${campo('depois', 'Medido (' + un + ')')}</div></div>`;
      return `<div class="med${pct ? '' : ' um'}" data-p="${it[0]}" data-nome="${esc(nome)}">
        <div class="med-cab"><b>${esc(nome)}${nome !== it[1] ? `<small class="med-sub">${esc(it[1])}</small>` : ''}</b><span class="tol">${esc(tol)}</span><i class="st" data-st></i></div>
        <div class="med-campos">${pct ? campo('alvo', 'Alvo (' + un + ')') + campo('depois', 'Medido (' + un + ')') : campo('depois', '')}</div><div class="med-cota" data-cota></div></div>`;
    }).join('');
  }
  caixa.dataset.tipo = calTipo;
  // o alvo costuma repetir: já vem o da última calibração desta máquina
  const ult = visao().calibracoes.filter(c => c.equipamento_id === calEq && c.tipo === calTipo).sort((a, b) => new Date(b.data) - new Date(a.data))[0];
  caixa.querySelectorAll('input[data-k=alvo]').forEach(i => { const a = ult?.medicoes?.find(m => m.parametro === i.closest('.med').dataset.p)?.alvo; if (a) i.value = String(a).replace('.', ','); });
  if (tinha) {
    tinha.medicoes.forEach(m => { const d = caixa.querySelector(`.med[data-p="${m.parametro}"]`); if (d) d.querySelectorAll('[data-k]').forEach(i => { i.value = m[i.dataset.k] || i.value; }); });
    caixa.querySelectorAll('select[data-k=adubo]').forEach(exemploFormula);
    if (tinha.passadas.length) {
      $('cal-plan').value = tinha.passadas[0].planejado_cm;
      const ol = $('cal-passadas');
      while (ol.children.length < tinha.passadas.length) ol.insertAdjacentHTML('beforeend', linhaPassada(ol.children.length + 1));
      tinha.passadas.forEach((x, i) => { ol.children[i].querySelector('input').value = x.medido_cm; });
    }
  }
  atualizarCal();
}
const exemploFormula = sel => { sel.closest('.med').querySelector('[data-k=formula]').placeholder = EX_FORMULA[sel.value] || 'opcional'; };
const linhaPassada = n => `<li><span>${n}</span><input data-k="medido" inputmode="decimal" autocomplete="off" aria-label="Passada ${n}: distância medida em cm" placeholder="cm" enterkeyhint="next"><i class="st" data-st></i></li>`;
// Enter / "próximo" do teclado pula para o campo seguinte em vez de concluir
$('cal-medicoes').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  const l = [...$('cal-medicoes').querySelectorAll('input')], p = l[l.indexOf(e.target) + 1];
  if (p) p.focus(); else e.target.blur();
});

function lerCal() {
  const medicoes = [...document.querySelectorAll('#cal-medicoes .med')].map(d => {
    const m = { parametro: d.dataset.p, nome: d.dataset.nome };
    d.querySelectorAll('[data-k]').forEach(i => { m[i.dataset.k] = i.value.trim(); });
    return m;
  });
  const plan = $('cal-plan')?.value.trim() || '';
  const passadas = [...document.querySelectorAll('#cal-passadas input')].map(i => ({ planejado_cm: plan, medido_cm: i.value.trim() }));
  return { medicoes, passadas };
}

/** Recalcula o resultado e marca cada item dentro/fora da tolerância enquanto o agrônomo digita. */
function atualizarCal() {
  const { medicoes, passadas } = lerCal();
  const res = $('cal-res');
  let r;
  try { r = avaliarCalibracao(calTipo, medicoes, passadas, cfg); }
  catch (e) { res.className = 'resultado'; res.innerHTML = `<b>–</b><span>${esc(e.message)}</span>`; return null; }
  const st = (el, ok) => { if (!el) return; el.textContent = ok === true ? 'dentro' : ok === false ? 'fora' : ''; el.className = 'st' + (ok === true ? ' ok' : ok === false ? ' fora' : ''); };
  document.querySelectorAll('#cal-medicoes .med').forEach(d => st(d.querySelector('[data-st]'), r.medicoes.find(m => m.parametro === d.dataset.p)?.ok));
  let k = 0;
  document.querySelectorAll('#cal-passadas li').forEach(li => {
    const vazio = !li.querySelector('input').value.trim();
    const x = vazio ? null : r.passadas[k++];
    const el = li.querySelector('[data-st]');
    st(el, x?.ok);
    if (x) el.textContent = (x.desvio_cm > 0 ? '+' : '') + fmtN(x.desvio_cm);
  });
  document.querySelectorAll('#cal-medicoes .med').forEach(d => {
    const it = (CALIB[calTipo] || []).find(x => x[0] === d.dataset.p);
    const tol = it && isFinite(numero(cfg[it[4]])) ? numero(cfg[it[4]]) : it?.[5];
    Cota.por(d.querySelector('[data-cota]'), Cota.item(it, r.medicoes.find(m => m.parametro === d.dataset.p), tol));
  });
  Cota.por($('cal-pas-cota'), Cota.passadas(r.passadas, isFinite(numero(cfg.tol_passe_a_passe_cm)) ? numero(cfg.tol_passe_a_passe_cm) : 2.5));
  const fora = r.medicoes.filter(m => m.ok === false).length + r.passadas.filter(x => !x.ok).length;
  const n = r.medicoes.length + r.passadas.length;
  const [nome, cls] = RESULTADO[r.resultado];
  res.className = 'resultado ' + (n ? cls : '');
  res.innerHTML = !n ? '<b>–</b><span>Preencha as medições</span>'
    : `<b>${nome}</b><span>${r.resultado === 'aprovado' ? 'Tudo dentro da tolerância' : r.resultado === 'ajustar' ? (fora === 1 ? '1 item fora da tolerância' : fora + ' itens fora da tolerância') : 'Itens sem tolerância: só registra'}</span>`;
  return r;
}
$('f-cal').addEventListener('input', e => {
  calMexida = true;
  if (e.target.closest('#cal-campos-eq')) return;
  atualizarCal();
});
$('f-cal').addEventListener('change', e => {
  if (e.target.dataset.k === 'adubo') exemploFormula(e.target);
  else if (e.target.name === 'cal-eq') escolherEq(e.target.value);
  else if (e.target.name === 'ceq-tipo') montarMedicoes();
  else if (e.target.name === 'cal-tipo') escolherTipoCal(e.target.value);
  else if (e.target.dataset.eq === 'marca_piloto') montarMedicoes();
});

$('f-cal').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('msg-cal');
  msg.textContent = '';
  if (!calTipo) { msg.textContent = 'Escolha o que calibrar: piloto, semeadora ou passadas.'; $('cal-passo-tipo').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  let eq = eqDaCal();
  if (calEq === NOVA) {
    const erro = errosEq(eq);
    if (erro) { msg.textContent = erro; $('cal-novo').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    eq = { ...eq, id: uuid(), produtor_id: prodAtual, ativo: true };
  }
  if (!eq) { msg.textContent = 'Escolha a máquina.'; return; }
  const { medicoes, passadas } = lerCal();
  let r;
  try { r = avaliarCalibracao(calTipo, medicoes, passadas, cfg); } catch (x) { msg.textContent = x.message; return; }
  if (!r.medicoes.length && !r.passadas.length) { msg.textContent = 'Preencha pelo menos uma medição.'; $('cal-medicoes').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (!(fotosTela.cal || []).length) { msg.textContent = 'Tire pelo menos uma foto da calibração para salvar.'; $('cal-fotos').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const dia = $('cal-data').value;
  const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const data = !dia || dia === hoje ? new Date() : new Date(dia + 'T12:00:00');
  if (calEq === NOVA) enfileirar('salvarEquipamento', eq);
  const loc = dadosLocal('cal'), id = uuid();
  enfileirar('salvarCalibracao', {
    id, visita_id: calVis?.id || '', produtor_id: prodAtual, equipamento_id: eq.id, tipo: calTipo, ...loc,
    data: data.toISOString(), agronomo_id: sess.usuario.id, obs: $('cal-obs').value.trim(), ...r
  });
  const falhou = await salvarFotos('cal', 'calibracao', id, loc);
  // veio de um item da visita: o item fica feito, com o resultado anotado
  const vis = calVis && visao().visitas.find(x => x.id === calVis.id);
  if (vis) {
    const txt = nomeTipoCal(calTipo) + ' · ' + (eq.apelido || 'máquina') + ': ' + (RESULTADO[r.resultado]?.[0] || r.resultado);
    salvarVisitaJa({ ...vis, checklist: (vis.checklist || []).map(it => it.id === calVis.itemId ? { ...it, feito: true, nota: [it.nota, txt].filter(Boolean).join(' · ').slice(0, 500) } : it) });
  }
  calMexida = false;
  abaAtual = calVis ? 'visitas' : 'calib';
  calVis = null;
  history.back();
  if (falhou) setTimeout(() => alert?.('A calibração foi salva, mas ' + falhou + ' foto(s) não couberam na memória do celular.'), 300);
});

// ---------- rede ----------
function rede() {
  const on = navigator.onLine;
  document.querySelectorAll('[data-rede]').forEach(s => { s.textContent = on ? 'online' : 'sem sinal'; s.classList.toggle('off', !on); });
  if (on) { falhaRede = false; sincronizar(); }
  if (sess && dadosCarregados) redesenhar();
}
addEventListener('online', rede);
addEventListener('offline', rede);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
rede();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || local)) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker não registrado', e));
}

iniciar();
}
