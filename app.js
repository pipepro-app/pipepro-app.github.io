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
let fila = [];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  const foco = { 'tela-login': 'login-email', 'tela-primeiro': 'pa-email', 'tela-config': 'cfg-url' }[id];
  if (foco && !$(foco).value) $(foco).focus();
}

function iniciar() {
  if (!api) { mostrar('tela-config'); return; }
  if (sess && new Date(sess.expira_em).getTime() > Date.now()) { abrirInicio(); return; }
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
  ['login-senha', 'pa-senha', 'pa-senha2'].forEach(id => { $(id).value = ''; });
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


$('btn-sair').addEventListener('click', async () => {
  if (fila.length && !window.confirm?.('Há ' + fila.length + ' envio(s) esperando sinal. Se sair agora, eles ficam guardados e sobem quando você entrar de novo neste aparelho. Sair?')) return;
  try { await chamar('sair'); } catch (e) { }
  encerrar();
});

// ---------- dados guardados no aparelho ----------
// Pesos usados para mostrar as notas sem sinal. Os valores da aba Config substituem estes na primeira sincronização.
const CFG_PADRAO = {
  tec_piloto_rtk: 25, tec_piloto_outro: 12, tec_monitor_plantio: 15, tec_corte_secao: 15, tec_taxa_variavel: 15, tec_telemetria: 15, tec_sensores: 15,
  pot_area: 25, pot_produtividade: 25, pot_solo_relevo: 20, pot_frota: 15, pot_abertura: 15,
  faixas_tecnologia: '0:Básico;30:Inicial;55:Intermediário;80:Avançado', faixas_potencial: '0:Baixo;40:Médio;70:Alto',
  tol_rolagem_cm: 2, tol_offset_antena_cm: 1, tol_passe_a_passe_cm: 2.5, tol_sementes_m_pct: 5, tol_espac_aceitaveis_pct: 90, tol_adubo_pct: 5
};
let cfg = { ...CFG_PADRAO, ...(pegar('pp_cfg', null) || {}) };
let cfgLida = false;
const BASE_VAZIA = () => ({ produtores: [], fazendas: [], perfis: [], arquivos: [], talhoes: [], equipamentos: [], calibracoes: [], observacoes: [], fotos: [] });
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
  return { pegar: k => tx('readonly', s => s.get(k)), guardar: (k, v) => tx('readwrite', s => s.put(v, k)), apagar: k => tx('readwrite', s => s.delete(k)) };
})();
const contornoDe = t => t.contorno || geo[t.id] || '';

// Cada ação da fila guarda um registro; editar o mesmo registro de novo substitui o item.
const REG = { salvarProdutor: 'produtor', salvarFazenda: 'fazenda', salvarPerfil: 'perfil', salvarPropriedade: 'propriedade', salvarEquipamento: 'equipamento', salvarCalibracao: 'calibracao', salvarObservacao: 'observacao', salvarFoto: 'foto' };
const LISTA = { salvarProdutor: 'produtores', salvarFazenda: 'fazendas', salvarPerfil: 'perfis', salvarEquipamento: 'equipamentos', salvarCalibracao: 'calibracoes', salvarObservacao: 'observacoes', salvarFoto: 'fotos' };
const regDe = item => item?.dados?.[REG[item.acao]];
const nomeReg = r => r?.nome || r?.nome_arquivo || r?.apelido || (r?.texto ? String(r.texto).slice(0, 30) : '') || (r?.ref_tipo ? 'foto' : '') || (r?.tipo && r?.equipamento_id ? 'calibração' : '');

function enfileirar(acao, registro) {
  const item = { acao, dados: { [REG[acao]]: registro }, criado_em: new Date().toISOString() };
  const i = fila.findIndex(f => f.acao === acao && regDe(f)?.id === registro.id);
  if (i >= 0) fila[i] = item; else fila.push(item);
  guardar(chaveFila(), fila);
  redesenhar();
  sincronizar();
}

/** O que vem do servidor, com o que ainda está na fila por cima (marcado _pend). */
function visao() {
  const v = { produtores: [...base.produtores], fazendas: [...base.fazendas], perfis: [...base.perfis], arquivos: [...(base.arquivos || [])], talhoes: [...(base.talhoes || [])],
    equipamentos: [...(base.equipamentos || [])], calibracoes: [...(base.calibracoes || [])], observacoes: [...(base.observacoes || [])], fotos: [...(base.fotos || [])] };
  fila.forEach(f => {
    if (f.acao === 'salvarPropriedade') { // o envio novo substitui os talhões da fazenda
      const r = regDe(f);
      v.arquivos = v.arquivos.filter(x => x.fazenda_id !== r.fazenda_id).concat({ ...r, talhoes: undefined, n_talhoes: r.talhoes.length, enviado_em: f.criado_em, _pend: true });
      v.talhoes = v.talhoes.filter(x => x.fazenda_id !== r.fazenda_id).concat(r.talhoes.map(x => ({ ...x, fazenda_id: r.fazenda_id, produtor_id: r.produtor_id, _pend: true })));
      return;
    }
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
const pill = pend => pend ? '<span class="pill pend">Aguarda sinal</span>' : '<span class="pill">Salvo</span>';

function abrirInicio() {
  const u = sess.usuario;
  $('ola').textContent = 'Olá, ' + (u.nome || u.email).split(' ')[0];
  $('papel').textContent = u.papel === 'admin' ? 'Administrador · vê todos os produtores' : (u.crea ? 'CREA ' + u.crea : 'Agrônomo');
  $('tit-lista').textContent = u.papel === 'admin' ? 'Todos os produtores' : 'Meus produtores';
  base = { ...BASE_VAZIA(), ...(pegar(chaveDados(), null) || { produtores: pegar('pp_prod_' + u.id, []) }) };
  geo = {};
  idb.pegar(chaveGeo()).then(g => { if (g && sess && sess.usuario.id === u.id) { geo = g; redesenhar(); } }).catch(() => { });
  minis = {};
  idb.pegar(chaveMini()).then(m => { if (m && sess && sess.usuario.id === u.id) { minis = m; redesenhar(); } }).catch(() => { });
  fila = pegar(chaveFila(), []);
  erros = pegar(chaveErros(), []);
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
  if (fila.length) txt = fila.length + (fila.length === 1 ? ' envio esperando' : ' envios esperando') + ' sinal. Sobem sozinhos quando o celular conectar.';
  if (erros.length) txt += (txt ? ' ' : '') + 'O servidor recusou: ' + erros.map(e => e.msg).join(' / ') + ' (toque para dispensar)';
  document.querySelectorAll('[data-aviso-fila]').forEach(p => { p.textContent = txt; p.hidden = !txt; p.classList.toggle('erro', erros.length > 0); });
}
document.querySelectorAll('[data-aviso-fila]').forEach(p => p.addEventListener('click', () => {
  if (!erros.length) return;
  erros = []; guardar(chaveErros(), erros); avisos();
}));

function desenhar() {
  const termo = $('busca').value.trim().toLowerCase();
  const v = visao();
  const vis = v.produtores
    .filter(p => !termo || (p.nome + ' ' + (p.municipio || '')).toLowerCase().includes(termo))
    .map(p => ({ p, pend: temPendencia(p.id) }))
    .sort((a, b) => (b.pend - a.pend) || String(a.p.nome).localeCompare(String(b.p.nome), 'pt-BR'));
  const ultimo = {};
  v.perfis.forEach(x => { if (!ultimo[x.produtor_id] || new Date(x.data) > new Date(ultimo[x.produtor_id].data)) ultimo[x.produtor_id] = x; });
  $('lista').innerHTML = vis.map(({ p, pend }) => {
    const pf = ultimo[p.id];
    const notas = pf ? ` · Tec ${esc(pf.nota_tecnologia)} · Pot ${esc(pf.nota_potencial)}` : ' · sem avaliação';
    return `<li data-id="${esc(p.id)}" tabindex="0" role="button">
    <div class="lin"><b>${esc(p.nome)}</b>${pill(pend)}</div>
    <small>${esc([p.municipio, p.uf].filter(Boolean).join(' / ') || 'Município não informado')}${p.agronomo_nome ? ' · ' + esc(p.agronomo_nome) : ''}${notas}</small></li>`;
  }).join('');
  const n = v.produtores.length;
  $('n-prod').textContent = n ? n + (n === 1 ? ' produtor' : ' produtores') : '';
  $('vazio').hidden = n > 0;
  avisos();
}

let sincronizando = false, deNovo = false, dadosCarregados = false;
async function sincronizar() {
  if (!sess || !dadosCarregados || !navigator.onLine) return;
  if (sincronizando) { deNovo = true; return; } // roda de novo quando a atual terminar
  sincronizando = true;
  deNovo = false;
  try {
    while (fila.length) {
      const item = fila[0];
      try {
        await chamar(item.acao, await comAnexo(item));
      } catch (e) {
        // sem sinal, sessão vencida ou servidor ainda sem esta função (app atualizado antes do script): fica na fila
        if (e.codigo === 'sem_rede' || e.codigo === 'sessao_invalida' || e.codigo === 'acao_desconhecida') throw e;
        // erro de validação: sai da fila para não travar as outras, e o aviso mostra o motivo
        const reg = regDe(item);
        erros.push({ acao: item.acao, nome: nomeReg(reg), msg: e.message });
        guardar(chaveErros(), erros);
      }
      fila.shift();
      guardar(chaveFila(), fila);
      if (item.acao === 'salvarPropriedade') idb.apagar('zip_' + regDe(item).id).catch(() => { });
      if (item.acao === 'salvarFoto') idb.apagar('foto_' + regDe(item).id).catch(() => { });
    }
    const r = await chamar('listarTudo');
    const novoGeo = {};
    const talhoes = (r.talhoes || []).map(x => { novoGeo[x.id] = x.contorno; const { contorno, ...resto } = x; return resto; });
    const novasMinis = {};
    const fotos = (r.fotos || []).map(x => { if (x.miniatura) novasMinis[x.id] = x.miniatura; const { miniatura, ...resto } = x; return resto; });
    base = { produtores: r.produtores, fazendas: r.fazendas, perfis: r.perfis, arquivos: r.arquivos || [], talhoes, equipamentos: r.equipamentos || [], calibracoes: r.calibracoes || [],
      observacoes: r.observacoes || [], fotos };
    minis = novasMinis;
    idb.guardar(chaveMini(), minis).catch(() => { });
    geo = novoGeo;
    guardar(chaveDados(), base);
    idb.guardar(chaveGeo(), geo).catch(() => { });
    if (!cfgLida) {
      const c = await chamar('config');
      cfg = { ...CFG_PADRAO, ...c.config };
      guardar('pp_cfg', c.config);
      if (c.marcas?.length) { marcasMonitor = c.marcas; guardar('pp_marcas', c.marcas); }
      cfgLida = true;
    }
  } catch (e) {
    if (e.codigo !== 'sem_rede' && e.codigo !== 'sessao_invalida' && e.codigo !== 'acao_desconhecida') console.warn(e);
  } finally {
    sincronizando = false;
    redesenhar();
    // sinal fraco no campo: enquanto houver envio pendente, tenta de novo a cada 30 s
    clearTimeout(novaTentativa);
    if (deNovo) setTimeout(sincronizar, 0);
    else if (sess && fila.length) novaTentativa = setTimeout(sincronizar, 30000);
  }
}
let novaTentativa = 0;

/** Na hora de enviar, junta o .zip guardado no IndexedDB ao pedido. */
async function comAnexo(item) {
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
  else if (st.tela === 'tela-perfil' || st.tela === 'tela-shp' || st.tela === 'tela-cal' || st.tela === 'tela-obs') history.back(); // não reabre formulários pelo "avançar"
  else { prodAtual = null; mostrar('tela-inicio'); desenhar(); }
});
document.querySelectorAll('[data-voltar]').forEach(b => b.addEventListener('click', () => {
  if (b.closest('#tela-perfil') && fichaMexida && !window.confirm?.('Descartar esta avaliação?')) return;
  if (b.closest('#tela-shp')) importacao = null;
  if (b.closest('#tela-cal') && calMexida && !window.confirm?.('Descartar esta calibração?')) return;
  if (b.closest('#tela-obs') && obsMexida && !window.confirm?.('Descartar esta observação?')) return;
  history.back();
}));

// ---------- lista de produtores ----------
const campos = { nome: 'p-nome', cpf_cnpj: 'p-cpf', telefone: 'p-tel', email: 'p-email', municipio: 'p-mun', uf: 'p-uf' };
let editando = null;
function abrirDialogo(p) {
  editando = p || null;
  $('dlg-tit').textContent = p ? 'Editar produtor' : 'Novo produtor';
  Object.entries(campos).forEach(([k, id]) => { $(id).value = p?.[k] ?? ''; });
  $('msg-prod').textContent = '';
  $('dlg-prod').showModal();
  $('p-nome').focus();
}
$('btn-novo').addEventListener('click', () => abrirDialogo(null));
$('prod-cancelar').addEventListener('click', () => $('dlg-prod').close());
$('lista').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) abrirProdutor(li.dataset.id); });
$('lista').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-id]'); if (li) { e.preventDefault(); abrirProdutor(li.dataset.id); } } });

$('f-prod').addEventListener('submit', e => {
  e.preventDefault();
  const p = { id: editando?.id || uuid() };
  Object.entries(campos).forEach(([k, id]) => { p[k] = $(id).value.trim(); });
  p.uf = p.uf.toUpperCase();
  if (!p.nome) { $('msg-prod').textContent = 'Informe o nome do produtor.'; return; }
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) { $('msg-prod').textContent = 'E-mail inválido.'; return; }
  $('dlg-prod').close();
  enfileirar('salvarProdutor', p);
});

$('busca').addEventListener('input', desenhar);

// ---------- ficha do produtor ----------
const PILOTO_TXT = { nenhum: 'não usa', barra: 'só barra de luz', sem_rtk: 'sem RTK', rtk: 'com RTK' };

function desenharProdutor() {
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) { history.back(); return; }
  $('pr-nome').textContent = p.nome;
  $('pr-sub').textContent = [[p.municipio, p.uf].filter(Boolean).join(' / '), p.agronomo_nome].filter(Boolean).join(' · ') || 'Município não informado';
  document.querySelectorAll('#tela-produtor [data-aba]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === abaAtual)));
  document.querySelectorAll('#tela-produtor [data-painel]').forEach(d => { d.hidden = d.dataset.painel !== abaAtual; });

  const tel = p.telefone ? `<a href="tel:${esc(String(p.telefone).replace(/[^\d+]/g, ''))}">${esc(p.telefone)}</a>` : '';
  const mail = p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : '';
  $('pr-dados').innerHTML = [['CPF/CNPJ', esc(p.cpf_cnpj)], ['Telefone', tel], ['E-mail', mail], ['Município', esc([p.municipio, p.uf].filter(Boolean).join(' / '))]]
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
  desenharObservacoes(p, v);
  $('perfil-hist').innerHTML = perfis.length > 1 ? `<div class="hist"><h3>Avaliações anteriores</h3><ul class="lista">${perfis.slice(1).map(x =>
    `<li><span>${esc(dataBR(x.data))}</span><span class="num">Tec ${esc(x.nota_tecnologia)} · Pot ${esc(x.nota_potencial)}</span></li>`).join('')}</ul></div>` : '';
  avisos();
}

function caixaNota(nome, nota, faixa) {
  const n = Math.max(0, Math.min(100, Number(nota) || 0));
  return `<div><small>${nome}</small><b>${esc(nota)}</b><span>${esc(faixa || '')}</span><div class="barra-n"><i style="width:${n}%"></i></div></div>`;
}

document.querySelectorAll('#tela-produtor [data-aba]').forEach(b => b.addEventListener('click', () => { abaAtual = b.dataset.aba; desenharProdutor(); }));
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
  ['area', 'Área total e área irrigável', '', ['Até 300 ha', '300 a 1.000 ha', '1.000 a 3.000 ha', 'Acima de 3.000 ha']],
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
  POT.forEach(([k]) => { pot += n(c['pot_' + k], 0) * (Number(r['pot_' + k]) || 0) / 3; });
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
  POT.forEach(([k]) => f.querySelectorAll(`input[name=pot_${k}]`).forEach(i => { i.checked = r['pot_' + k] !== undefined && String(r['pot_' + k]) === i.value; }));
  $('pf-obs').value = '';
  // sugestão de área a partir das fazendas cadastradas
  const area = v.fazendas.filter(x => x.produtor_id === p.id).reduce((s, x) => s + (numero(x.area_total_ha) || 0), 0);
  const sug = $('pf-pot').querySelector('[data-sug=area]');
  if (area > 0) {
    const nivel = area < 300 ? 0 : area < 1000 ? 1 : area < 3000 ? 2 : 3;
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

function itemTalhao(t, sel) {
  const extra = [t.cultura, ha(Number(t.area_ha) || 0)].filter(Boolean).join(' · ');
  return `<li data-t="${esc(t.id)}" class="${sel ? 'sel' : ''}" tabindex="0" role="button"><div class="lin"><b>${esc(t.nome)}</b><span class="num">${esc(extra)}</span></div></li>`;
}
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
  const arq = v.arquivos.find(x => x.fazenda_id === f.id);
  const ts = v.talhoes.filter(x => x.fazenda_id === f.id).sort(ordemNome);
  $('btn-shp').textContent = ts.length ? 'Trocar shapefile (.zip)' : 'Enviar shapefile (.zip)';
  if (!ts.length) {
    $('prop-conteudo').innerHTML = `<div class="cartao breve"><b>${esc(f.nome)}: sem talhões</b><p>Envie o .zip do shapefile com os talhões desta fazenda. O app desenha o mapa, calcula a área de cada talhão e guarda o arquivo original no Drive.</p></div>`;
    return;
  }
  const total = ts.reduce((s, x) => s + (Number(x.area_ha) || 0), 0);
  const link = arq?.drive_url_zip ? ` · <a href="${esc(arq.drive_url_zip)}" target="_blank" rel="noopener">arquivo no Drive</a>` : '';
  $('prop-conteudo').innerHTML = `<div class="perfil-cab"><h2>${esc(f.nome)}</h2><span class="cont">${pill(arq?._pend || ts.some(x => x._pend))}</span></div>
    <div class="mapa" id="prop-mapa"></div>
    <button type="button" class="btn-s onde" id="prop-onde">Onde estou?</button>
    <p class="resumo"><b>${ts.length} ${ts.length === 1 ? 'talhão' : 'talhões'} · ${ha(total)}</b><br><small>${esc(arq?.nome_arquivo || '')}${arq?.enviado_em ? ' · ' + esc(dataBR(arq.enviado_em)) : ''}${link}</small></p>
    <ul class="lista talhoes" id="prop-lista">${ts.map(x => itemTalhao(x, x.id === talhaoSel)).join('')}</ul>`;
  const redesenharMapa = () => desenharMapa($('prop-mapa'), ts, { selecionado: talhaoSel, aoTocar: selecionar, ponto: pontoEu });
  $('prop-onde').onclick = ondeEstou;
  const selecionar = id => {
    talhaoSel = talhaoSel === id ? null : id;
    redesenharMapa();
    document.querySelectorAll('#prop-lista li').forEach(li => li.classList.toggle('sel', li.dataset.t === talhaoSel));
    document.querySelector('#prop-lista li.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  requestAnimationFrame(redesenharMapa);
  $('prop-lista').onclick = e => { const li = e.target.closest('li[data-t]'); if (li) { selecionar(li.dataset.t); $('prop-mapa').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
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
  const difere = !(areaFaz > 0) || Math.abs(areaFaz - r.area_total) / r.area_total > 0.02;
  $('shp-area-faz').hidden = !difere;
  $('shp-usar-area').checked = !(areaFaz > 0);
  $('shp-usar-area-txt').textContent = areaFaz > 0 ? `Atualizar a área total da fazenda de ${ha(areaFaz)} para ${ha(r.area_total)}` : `Usar ${ha(r.area_total)} como área total da fazenda`;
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
      camada: grupo.nome, projecao: imp.projNome, zip_ref: zipRef,
      talhoes: imp.resultado.talhoes.map(t => ({ id: t.id, nome: t.nome, cultura: t.cultura, area_ha: t.area_ha, lat: t.lat, lng: t.lng, contorno: t.contorno, atributos: t.atributos }))
    };
    if (!$('shp-area-faz').hidden && $('shp-usar-area').checked) {
      enfileirar('salvarFazenda', { ...semExtras(imp.fazenda), area_total_ha: String(imp.resultado.area_total) });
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
function reduzir(img, lado, qualidade) {
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
  const k = Math.min(1, lado / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', qualidade);
}
function iniciarFotos(pre) { fotosTela[pre] = []; desenharFotosTela(pre); }
function desenharFotosTela(pre) {
  const l = fotosTela[pre] || [];
  $(pre + '-fotos').innerHTML = l.map(f => `<div class="mini-foto"><img src="${esc(f.mini)}" alt="Foto nova"><button type="button" class="tirar" data-tirar="${esc(f.id)}" aria-label="Tirar esta foto">×</button></div>`).join('');
  document.querySelector(`[data-add-foto="${pre}"]`).hidden = l.length >= MAX_FOTOS;
}
document.querySelectorAll('[data-add-foto]').forEach(b => b.addEventListener('click', () => { const i = $(b.dataset.addFoto + '-foto-in'); i.value = ''; i.click(); }));
['cal', 'obs'].forEach(pre => {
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
    if (pre === 'cal') calMexida = true; else obsMexida = true;
    desenharFotosTela(pre);
  });
  $(pre + '-fotos').addEventListener('click', e => {
    const b = e.target.closest('[data-tirar]');
    if (b) { fotosTela[pre] = fotosTela[pre].filter(f => f.id !== b.dataset.tirar); desenharFotosTela(pre); }
  });
});
/** Guarda as fotos da tela no aparelho e põe na fila, ligadas ao registro. Devolve quantas não couberam. */
async function salvarFotos(pre, refTipo, refId, loc) {
  let falhou = 0;
  for (const f of fotosTela[pre] || []) {
    try { await idb.guardar('foto_' + f.id, f.full.slice(f.full.indexOf(',') + 1)); }
    catch (e) { falhou++; continue; }
    enfileirar('salvarFoto', { id: f.id, produtor_id: prodAtual, ref_tipo: refTipo, ref_id: refId, miniatura: f.mini, tirada_em: f.tirada_em, lat: loc.lat, lng: loc.lng, precisao_m: loc.precisao_m, foto_ref: true });
  }
  fotosTela[pre] = [];
  return falhou;
}
const miniaturas = fotos => fotos.length ? `<div class="minis">${fotos.map(f => `<button type="button" class="mini-foto" data-foto="${esc(f.id)}" aria-label="Ver foto">${miniDe(f) ? `<img src="${esc(miniDe(f))}" alt="" loading="lazy">` : '<span>foto</span>'}</button>`).join('')}</div>` : '';
async function verFoto(id) {
  const f = visao().fotos.find(x => x.id === id);
  if (!f) return;
  const cheia = f._pend ? await idb.pegar('foto_' + f.id).catch(() => null) : null;
  $('foto-img').src = cheia ? 'data:image/jpeg;base64,' + cheia : miniDe(f);
  $('foto-leg').textContent = [dataBR(f.tirada_em), f.lat !== '' && f.lat !== undefined ? fmtCoord({ lat: Number(f.lat), lng: Number(f.lng) }) : '', f._pend ? 'aguarda sinal para subir ao Drive' : ''].filter(Boolean).join(' · ');
  $('foto-drive').hidden = !f.drive_url;
  if (f.drive_url) $('foto-drive').href = f.drive_url;
  $('dlg-foto').showModal();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-foto]'); if (b) verFoto(b.dataset.foto); });
$('foto-fechar').addEventListener('click', () => $('dlg-foto').close());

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

// ---------- máquinas e calibrações ----------
const TIPOS_EQ = [['trator', 'Trator'], ['semeadora', 'Semeadora'], ['pulverizador', 'Pulverizador'], ['colhedora', 'Colhedora'], ['outro', 'Outro']];
const MARCAS_PILOTO = ['Trimble', 'John Deere', 'Topcon', 'IntelliView', 'Outra', 'Sem piloto'];
const TIPOS_CAL = [
  ['piloto', 'Piloto automático', 'rolagem, offset da antena, passe a passe'],
  ['semeadora', 'Semeadora', 'sementes por metro, espaçamento, adubo'],
  ['passadas', 'Precisão das passadas', 'distância medida entre passadas vizinhas']
];
const CAL_DA_MAQUINA = { trator: ['piloto', 'passadas'], pulverizador: ['piloto', 'passadas'], colhedora: ['piloto', 'passadas'], semeadora: ['semeadora', 'passadas'], outro: ['piloto', 'semeadora', 'passadas'] };
// Mesma tabela do servidor (CALIB no Code.gs): [parâmetro, nome, unidade, regra, chave da tolerância, padrão]
const CALIB = {
  piloto: [
    ['rolagem', 'Erro de rolagem', 'cm', 'abs', 'tol_rolagem_cm', 2],
    ['offset_antena', 'Offset da antena', 'cm', 'abs', 'tol_offset_antena_cm', 1],
    ['passe_a_passe', 'Erro passe a passe', 'cm', 'abs', 'tol_passe_a_passe_cm', 2.5],
    ['altura_antena', 'Altura da antena', 'm', 'info', '', '']
  ],
  semeadora: [
    ['sementes_m', 'Sementes por metro', 'sem/m', 'pct', 'tol_sementes_m_pct', 5],
    ['espac_aceitaveis', 'Espaçamentos aceitáveis', '%', 'min', 'tol_espac_aceitaveis_pct', 90],
    ['falhas', 'Falhas', '%', 'info', '', ''],
    ['duplos', 'Duplos', '%', 'info', '', ''],
    ['adubo_kg_ha', 'Adubo', 'kg/ha', 'pct', 'tol_adubo_pct', 5],
    ['profundidade', 'Profundidade das sementes', 'cm', 'info', '', '']
  ],
  passadas: []
};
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
    if (antes === '' && depois === '') return;
    const tol = it[3] === 'info' ? '' : (isFinite(numero(c[it[4]])) ? numero(c[it[4]]) : it[5]);
    const v = depois !== '' ? depois : antes;
    let ok = '', tolerancia = '';
    if (it[3] === 'abs') { ok = Math.abs(v) <= tol + 1e-9; tolerancia = '≤ ' + comUn(tol, it[2]); }
    if (it[3] === 'min') { ok = v >= tol - 1e-9; tolerancia = '≥ ' + comUn(tol, it[2]); }
    if (it[3] === 'pct') {
      if (!(alvo > 0)) throw new Error('Informe o alvo de ' + it[1].toLowerCase() + '.');
      ok = Math.abs(v - alvo) / alvo * 100 <= tol + 1e-9; tolerancia = '± ' + comUn(tol, '%') + ' do alvo';
    }
    meds.push({ parametro: it[0], nome: m.nome || it[1], alvo, antes, depois, unidade: it[2], tolerancia, ok });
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
  $('cal-hist').innerHTML = cals.length ? `<div class="cab-lista"><h2>Calibrações</h2><span class="cont">${cals.length}</span></div>
    <ul class="lista" id="lista-cal">${cals.map(c => `<li data-cal="${esc(c.id)}" tabindex="0" role="button">
      <div class="lin"><b>${esc(todas[c.equipamento_id]?.apelido || 'Máquina')}</b>${pillRes(c.resultado, c._pend)}</div>
      <small>${esc(dataBR(c.data))} · ${esc(nomeTipoCal(c.tipo))}${c.talhao_id ? ' · ' + esc(v.talhoes.find(t => t.id === c.talhao_id)?.nome || 'talhão') : ''}${(n => n ? ' · ' + n + (n === 1 ? ' foto' : ' fotos') : '')(v.fotos.filter(f => f.ref_id === c.id).length)}</small></li>`).join('')}</ul>` : '';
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
  if (c.medicoes?.length) html += `<table class="tab-med"><thead><tr><th>Item</th><th>Antes</th><th>Depois</th><th>Tol.</th></tr></thead><tbody>${c.medicoes.map(m => `
    <tr class="${m.ok === false ? 'fora' : ''}"><td>${esc(m.nome)}${m.alvo !== '' && m.alvo !== undefined ? `<small>alvo ${esc(comUn(m.alvo, m.unidade))}</small>` : ''}</td>
    <td>${esc(m.antes === '' ? '–' : comUn(m.antes, m.unidade))}</td><td>${esc(m.depois === '' ? '–' : comUn(m.depois, m.unidade))}</td><td>${esc(m.tolerancia || '–')} ${st(m.ok)}</td></tr>`).join('')}</tbody></table>`;
  if (c.passadas?.length) html += `<table class="tab-med"><thead><tr><th>Passada</th><th>Medido</th><th>Desvio</th><th></th></tr></thead><tbody>${c.passadas.map(x => `
    <tr class="${x.ok === false ? 'fora' : ''}"><td>${esc(x.passada_n)}</td><td>${esc(comUn(x.medido_cm, 'cm'))}</td><td>${esc((x.desvio_cm > 0 ? '+' : '') + comUn(x.desvio_cm, 'cm'))}</td><td>${st(x.ok)}</td></tr>`).join('')}</tbody></table>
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
montarCamposEq($('cal-campos-eq'), 'ceq');
const NOVA = '__nova';

function abrirCalibracao() {
  const v = visao();
  const p = v.produtores.find(x => x.id === prodAtual);
  if (!p) return;
  const eqs = v.equipamentos.filter(e => e.produtor_id === p.id && ativa(e)).sort((a, b) => String(a.apelido).localeCompare(String(b.apelido), 'pt-BR', { numeric: true }));
  const cals = v.calibracoes.filter(c => c.produtor_id === p.id).sort((a, b) => new Date(b.data) - new Date(a.data));
  calEq = cals.find(c => eqs.some(e => e.id === c.equipamento_id))?.equipamento_id || eqs[0]?.id || NOVA;
  $('cal-eqs').innerHTML = eqs.map(e => `<label><input type="radio" name="cal-eq" value="${esc(e.id)}"><span>${esc(e.apelido)}</span></label>`).join('')
    + `<label><input type="radio" name="cal-eq" value="${NOVA}"><span>+ Nova máquina</span></label>`;
  preencherEq($('cal-campos-eq'), 'ceq', null);
  iniciarLocal('cal');
  iniciarFotos('cal');
  const hoje = new Date();
  $('cal-data').value = new Date(hoje - hoje.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $('cal-obs').value = '';
  $('msg-cal').textContent = '';
  $('cal-quem').textContent = p.nome;
  calTipo = null;
  calMexida = false;
  $('cal-medicoes').dataset.tipo = '';
  escolherEq(calEq);
  history.pushState({ tela: 'tela-cal' }, '');
  mostrar('tela-cal');
  scrollTo(0, 0);
}
$('btn-calibrar').addEventListener('click', abrirCalibracao);


function eqDaCal() {
  if (calEq === NOVA) return lerEq($('cal-campos-eq'), 'ceq');
  return visao().equipamentos.find(e => e.id === calEq) || null;
}

function escolherEq(id) {
  calEq = id;
  document.querySelectorAll('#cal-eqs input').forEach(i => { i.checked = i.value === id; });
  $('cal-novo').hidden = id !== NOVA;
  tiposCal();
}

function tiposCal() {
  const e = eqDaCal();
  const ok = CAL_DA_MAQUINA[e?.tipo] || CAL_DA_MAQUINA.outro;
  if (!ok.includes(calTipo)) calTipo = ok[0];
  $('cal-tipos').innerHTML = TIPOS_CAL.filter(([k]) => ok.includes(k)).map(([k, nome, sub]) =>
    `<label><input type="radio" name="cal-tipo" value="${k}"${k === calTipo ? ' checked' : ''}><span><b>${nome}<small>${sub}</small></b></span></label>`).join('');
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
      ? 'Valores lidos no monitor ou medidos com trena. Preencha só o que mediu; sem o "depois", vale o "antes".' + (marca && MARCAS_PILOTO.slice(0, 4).includes(marca) ? ' Nomes como aparecem no monitor ' + marca + '.' : '')
      : 'Preencha só o que mediu. Sementes e adubo são comparados com o alvo da regulagem.';
    caixa.innerHTML = CALIB[calTipo].map(it => {
      const nome = calTipo === 'piloto' ? nomeNoMonitor(marca, it) : it[1];
      const un = it[2];
      const tol = it[3] === 'info' ? 'só registra' : it[3] === 'abs' ? '≤ ' + comUn(cfg[it[4]] ?? it[5], un) : it[3] === 'min' ? '≥ ' + comUn(cfg[it[4]] ?? it[5], un) : '± ' + comUn(cfg[it[4]] ?? it[5], '%') + ' do alvo';
      const campo = (k, rot) => `<label>${rot}<input data-k="${k}" inputmode="decimal" autocomplete="off" aria-label="${esc(nome + ': ' + rot)}"></label>`;
      return `<div class="med" data-p="${it[0]}" data-nome="${esc(nome)}">
        <div class="med-cab"><b>${esc(nome)}</b><span class="tol">${esc(tol)}</span><i class="st" data-st></i></div>
        <div class="med-campos${it[3] === 'pct' ? ' tres' : ''}">${it[3] === 'pct' ? campo('alvo', 'Alvo (' + un + ')') : ''}${campo('antes', 'Antes (' + un + ')')}${campo('depois', 'Depois (' + un + ')')}</div></div>`;
    }).join('');
  }
  caixa.dataset.tipo = calTipo;
  if (tinha) {
    tinha.medicoes.forEach(m => { const d = caixa.querySelector(`.med[data-p="${m.parametro}"]`); if (d) d.querySelectorAll('input[data-k]').forEach(i => { i.value = m[i.dataset.k] || ''; }); });
    if (tinha.passadas.length) {
      $('cal-plan').value = tinha.passadas[0].planejado_cm;
      const ol = $('cal-passadas');
      while (ol.children.length < tinha.passadas.length) ol.insertAdjacentHTML('beforeend', linhaPassada(ol.children.length + 1));
      tinha.passadas.forEach((x, i) => { ol.children[i].querySelector('input').value = x.medido_cm; });
    }
  }
  atualizarCal();
}
const linhaPassada = n => `<li><span>${n}</span><input data-k="medido" inputmode="decimal" autocomplete="off" aria-label="Passada ${n}: distância medida em cm" placeholder="cm"><i class="st" data-st></i></li>`;

function lerCal() {
  const medicoes = [...document.querySelectorAll('#cal-medicoes .med')].map(d => {
    const m = { parametro: d.dataset.p, nome: d.dataset.nome };
    d.querySelectorAll('input[data-k]').forEach(i => { m[i.dataset.k] = i.value.trim(); });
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
  if (e.target.name === 'cal-eq') escolherEq(e.target.value);
  else if (e.target.name === 'ceq-tipo') tiposCal();
  else if (e.target.name === 'cal-tipo') { calTipo = e.target.value; montarMedicoes(); }
  else if (e.target.dataset.eq === 'marca_piloto') montarMedicoes();
});

$('f-cal').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('msg-cal');
  msg.textContent = '';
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
  const dia = $('cal-data').value;
  const hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const data = !dia || dia === hoje ? new Date() : new Date(dia + 'T12:00:00');
  if (calEq === NOVA) enfileirar('salvarEquipamento', eq);
  const loc = dadosLocal('cal'), id = uuid();
  enfileirar('salvarCalibracao', {
    id, produtor_id: prodAtual, equipamento_id: eq.id, tipo: calTipo, ...loc,
    data: data.toISOString(), agronomo_id: sess.usuario.id, obs: $('cal-obs').value.trim(), ...r
  });
  const falhou = await salvarFotos('cal', 'calibracao', id, loc);
  calMexida = false;
  abaAtual = 'calib';
  history.back();
  if (falhou) setTimeout(() => alert?.('A calibração foi salva, mas ' + falhou + ' foto(s) não couberam na memória do celular.'), 300);
});

// ---------- rede ----------
function rede() {
  const on = navigator.onLine;
  document.querySelectorAll('[data-rede]').forEach(s => { s.textContent = on ? 'online' : 'sem sinal'; s.classList.toggle('off', !on); });
  if (on) sincronizar();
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
