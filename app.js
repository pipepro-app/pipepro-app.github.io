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
  faixas_tecnologia: '0:Básico;30:Inicial;55:Intermediário;80:Avançado', faixas_potencial: '0:Baixo;40:Médio;70:Alto'
};
let cfg = { ...CFG_PADRAO, ...(pegar('pp_cfg', null) || {}) };
let cfgLida = false;
const BASE_VAZIA = () => ({ produtores: [], fazendas: [], perfis: [], arquivos: [], talhoes: [] });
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
const REG = { salvarProdutor: 'produtor', salvarFazenda: 'fazenda', salvarPerfil: 'perfil', salvarPropriedade: 'propriedade' };
const LISTA = { salvarProdutor: 'produtores', salvarFazenda: 'fazendas', salvarPerfil: 'perfis' };
const regDe = item => item?.dados?.[REG[item.acao]];
const nomeReg = r => r?.nome || r?.nome_arquivo || '';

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
  const v = { produtores: [...base.produtores], fazendas: [...base.fazendas], perfis: [...base.perfis], arquivos: [...(base.arquivos || [])], talhoes: [...(base.talhoes || [])] };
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
    }
    const r = await chamar('listarTudo');
    const novoGeo = {};
    const talhoes = (r.talhoes || []).map(x => { novoGeo[x.id] = x.contorno; const { contorno, ...resto } = x; return resto; });
    base = { produtores: r.produtores, fazendas: r.fazendas, perfis: r.perfis, arquivos: r.arquivos || [], talhoes };
    geo = novoGeo;
    guardar(chaveDados(), base);
    idb.guardar(chaveGeo(), geo).catch(() => { });
    if (!cfgLida) {
      const c = await chamar('config');
      cfg = { ...CFG_PADRAO, ...c.config };
      guardar('pp_cfg', c.config);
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
  else if (st.tela === 'tela-perfil' || st.tela === 'tela-shp') history.back(); // não reabre formulários pelo "avançar"
  else { prodAtual = null; mostrar('tela-inicio'); desenhar(); }
});
document.querySelectorAll('[data-voltar]').forEach(b => b.addEventListener('click', () => {
  if (b.closest('#tela-perfil') && fichaMexida && !window.confirm?.('Descartar esta avaliação?')) return;
  if (b.closest('#tela-shp')) importacao = null;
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
  caixa.style.aspectRatio = (vw / vh).toFixed(3);
  caixa.innerHTML = `<svg viewBox="0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}" role="img" aria-label="Mapa dos talhões" style="--f:${fonte.toFixed(1)}px">
    <g class="sat">${tiles}</g><g class="talh">${caminhos}</g><g class="rot">${rotulos}</g></svg>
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
    <p class="resumo"><b>${ts.length} ${ts.length === 1 ? 'talhão' : 'talhões'} · ${ha(total)}</b><br><small>${esc(arq?.nome_arquivo || '')}${arq?.enviado_em ? ' · ' + esc(dataBR(arq.enviado_em)) : ''}${link}</small></p>
    <ul class="lista talhoes" id="prop-lista">${ts.map(x => itemTalhao(x, x.id === talhaoSel)).join('')}</ul>`;
  const redesenharMapa = () => desenharMapa($('prop-mapa'), ts, { selecionado: talhaoSel, aoTocar: selecionar });
  const selecionar = id => {
    talhaoSel = talhaoSel === id ? null : id;
    redesenharMapa();
    document.querySelectorAll('#prop-lista li').forEach(li => li.classList.toggle('sel', li.dataset.t === talhaoSel));
    document.querySelector('#prop-lista li.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  requestAnimationFrame(redesenharMapa);
  $('prop-lista').onclick = e => { const li = e.target.closest('li[data-t]'); if (li) { selecionar(li.dataset.t); $('prop-mapa').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
}
$('prop-fazendas').addEventListener('click', e => { const b = e.target.closest('button[data-faz]'); if (b) { fazProp = b.dataset.faz; talhaoSel = null; desenharProdutor(); } });
$('btn-shp').addEventListener('click', () => { $('msg-prop').textContent = ''; $('shp-arquivo').value = ''; $('shp-arquivo').click(); });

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
