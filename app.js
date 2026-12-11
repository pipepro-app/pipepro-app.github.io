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
let produtores = [];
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
  guardar('pp_sessao', null);
  mostrar('tela-login');
  if (motivo) $('msg-login').textContent = motivo;
}

function entrou(r) {
  sess = { token: r.token, expira_em: r.expira_em, usuario: r.usuario };
  guardar('pp_sessao', sess);
  ['login-senha', 'pa-codigo', 'pa-senha', 'pa-senha2'].forEach(id => { $(id).value = ''; });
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
      if (x.codigo === 'primeiro_acesso') { $('pa-email').value = email; mostrar('tela-primeiro'); $('pa-codigo').focus(); return; }
      throw x;
    }
  });
});

$('ir-primeiro').addEventListener('click', () => { $('pa-email').value = $('login-email').value; mostrar('tela-primeiro'); });
$('voltar-login').addEventListener('click', () => mostrar('tela-login'));

$('f-primeiro').addEventListener('submit', e => {
  e.preventDefault();
  enviarForm(e.target, $('msg-primeiro'), async () => {
    const email = $('pa-email').value.trim(), codigo = $('pa-codigo').value.trim();
    const senha = $('pa-senha').value, senha2 = $('pa-senha2').value;
    if (!email || !/^\d{6}$/.test(codigo)) throw new Error('Informe o e-mail e o código de 6 dígitos.');
    if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    if (senha !== senha2) throw new Error('As duas senhas não são iguais.');
    entrou(await chamar('primeiroAcesso', { email, codigo, senha, aparelho: aparelho() }));
  });
});

$('btn-sair').addEventListener('click', async () => {
  if (fila.length && !window.confirm?.('Há ' + fila.length + ' cadastro(s) esperando sinal. Se sair agora, eles ficam guardados e sobem quando você entrar de novo neste aparelho. Sair?')) return;
  try { await chamar('sair'); } catch (e) { }
  encerrar();
});

// ---------- início: produtores ----------
const chaveProd = () => 'pp_prod_' + sess.usuario.id;
const chaveFila = () => 'pp_fila_' + sess.usuario.id;

function abrirInicio() {
  const u = sess.usuario;
  $('ola').textContent = 'Olá, ' + (u.nome || u.email).split(' ')[0];
  $('papel').textContent = u.papel === 'admin' ? 'Administrador · vê todos os produtores' : (u.crea ? 'CREA ' + u.crea : 'Agrônomo');
  $('tit-lista').textContent = u.papel === 'admin' ? 'Todos os produtores' : 'Meus produtores';
  produtores = pegar(chaveProd(), []);
  fila = pegar(chaveFila(), []);
  mostrar('tela-inicio');
  desenhar();
  sincronizar();
}

function desenhar() {
  const termo = $('busca').value.trim().toLowerCase();
  const pend = new Set(fila.map(f => f.dados.produtor.id));
  const todos = [...produtores];
  fila.forEach(f => { const p = f.dados.produtor; const i = todos.findIndex(x => x.id === p.id); if (i >= 0) todos[i] = { ...todos[i], ...p }; else todos.unshift(p); });
  const vis = todos
    .filter(p => !termo || (p.nome + ' ' + (p.municipio || '')).toLowerCase().includes(termo))
    .sort((a, b) => (pend.has(b.id) - pend.has(a.id)) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  $('lista').innerHTML = vis.map(p => `<li data-id="${esc(p.id)}" tabindex="0" role="button">
    <div class="lin"><b>${esc(p.nome)}</b>${pend.has(p.id) ? '<span class="pill pend">Aguarda sinal</span>' : '<span class="pill">Salvo</span>'}</div>
    <small>${esc([p.municipio, p.uf].filter(Boolean).join(' / ') || 'Município não informado')}${p.agronomo_nome ? ' · ' + esc(p.agronomo_nome) : ''}</small></li>`).join('');
  $('n-prod').textContent = todos.length ? todos.length + (todos.length === 1 ? ' produtor' : ' produtores') : '';
  $('vazio').hidden = todos.length > 0;
  $('aviso-fila').hidden = fila.length === 0;
  $('aviso-fila').textContent = fila.length + (fila.length === 1 ? ' cadastro esperando' : ' cadastros esperando') + ' sinal. Sobem sozinhos quando o celular conectar.';
}

let sincronizando = false;
async function sincronizar() {
  if (!sess || sincronizando || !navigator.onLine) return;
  sincronizando = true;
  try {
    while (fila.length) {
      const item = fila[0];
      try {
        await chamar(item.acao, item.dados);
      } catch (e) {
        if (e.codigo === 'sem_rede' || e.codigo === 'sessao_invalida') throw e;
        item.erro = e.message; // erro de validação: tira da fila para não travar as outras
        console.warn('Cadastro recusado pelo servidor', item, e);
      }
      fila.shift();
      guardar(chaveFila(), fila);
    }
    const r = await chamar('listarProdutores');
    produtores = r.produtores;
    guardar(chaveProd(), produtores);
  } catch (e) {
    if (e.codigo !== 'sem_rede' && e.codigo !== 'sessao_invalida') console.warn(e);
  } finally {
    sincronizando = false;
    if (sess) desenhar();
  }
}

// cadastro / edição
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
function abrirItem(li) {
  const id = li.dataset.id;
  const p = fila.map(f => f.dados.produtor).find(x => x.id === id) || produtores.find(x => x.id === id);
  if (p) abrirDialogo(p);
}
$('lista').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) abrirItem(li); });
$('lista').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const li = e.target.closest('li[data-id]'); if (li) { e.preventDefault(); abrirItem(li); } } });

$('f-prod').addEventListener('submit', e => {
  e.preventDefault();
  const p = { id: editando?.id || uuid() };
  Object.entries(campos).forEach(([k, id]) => { p[k] = $(id).value.trim(); });
  p.uf = p.uf.toUpperCase();
  if (!p.nome) { $('msg-prod').textContent = 'Informe o nome do produtor.'; return; }
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) { $('msg-prod').textContent = 'E-mail inválido.'; return; }
  // vai para a fila; a fila sobe na hora se houver sinal
  const i = fila.findIndex(f => f.dados.produtor.id === p.id);
  const item = { acao: 'salvarProdutor', dados: { produtor: p }, criado_em: new Date().toISOString() };
  if (i >= 0) fila[i] = item; else fila.push(item);
  guardar(chaveFila(), fila);
  $('dlg-prod').close();
  desenhar();
  sincronizar();
});

$('busca').addEventListener('input', desenhar);

// ---------- rede ----------
function rede() {
  const on = navigator.onLine;
  $('rede').textContent = on ? 'online' : 'sem sinal';
  $('rede').classList.toggle('off', !on);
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
