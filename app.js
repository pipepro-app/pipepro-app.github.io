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
let base = { produtores: [], fazendas: [], perfis: [] };
let erros = [];
let prodAtual = null;
let abaAtual = 'dados';

const chaveDados = () => 'pp_dados_' + sess.usuario.id;
const chaveFila = () => 'pp_fila_' + sess.usuario.id;
const chaveErros = () => 'pp_erros_' + sess.usuario.id;

// Cada ação da fila guarda um registro; editar o mesmo registro de novo substitui o item.
const REG = { salvarProdutor: 'produtor', salvarFazenda: 'fazenda', salvarPerfil: 'perfil' };
const LISTA = { salvarProdutor: 'produtores', salvarFazenda: 'fazendas', salvarPerfil: 'perfis' };
const regDe = item => item?.dados?.[REG[item.acao]];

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
  const v = { produtores: [...base.produtores], fazendas: [...base.fazendas], perfis: [...base.perfis] };
  fila.forEach(f => {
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
  base = pegar(chaveDados(), null) || { produtores: pegar('pp_prod_' + u.id, []), fazendas: [], perfis: [] };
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
        await chamar(item.acao, item.dados);
      } catch (e) {
        if (e.codigo === 'sem_rede' || e.codigo === 'sessao_invalida') throw e;
        // erro de validação: sai da fila para não travar as outras, e o aviso mostra o motivo
        const reg = regDe(item);
        erros.push({ acao: item.acao, nome: reg?.nome || '', msg: e.message });
        guardar(chaveErros(), erros);
      }
      fila.shift();
      guardar(chaveFila(), fila);
    }
    const r = await chamar('listarTudo');
    base = { produtores: r.produtores, fazendas: r.fazendas, perfis: r.perfis };
    guardar(chaveDados(), base);
    if (!cfgLida) {
      const c = await chamar('config');
      cfg = { ...CFG_PADRAO, ...c.config };
      guardar('pp_cfg', c.config);
      cfgLida = true;
    }
  } catch (e) {
    if (e.codigo !== 'sem_rede' && e.codigo !== 'sessao_invalida') console.warn(e);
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
  else if (st.tela === 'tela-perfil') history.back(); // não reabre a ficha pelo "avançar"
  else { prodAtual = null; mostrar('tela-inicio'); desenhar(); }
});
document.querySelectorAll('[data-voltar]').forEach(b => b.addEventListener('click', () => {
  if (b.closest('#tela-perfil') && fichaMexida && !window.confirm?.('Descartar esta avaliação?')) return;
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
