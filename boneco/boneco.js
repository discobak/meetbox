import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';

const dados = await (await fetch('boneco/dados.json')).json();
const NECK = { Neck_Default: 0, Neck_None: -0.075, Neck_Tiny: -0.045, Neck_Short: -0.022, Neck_Long: 0.09, Neck_Giraffe: 0.24 };
const NOMES_PESCOCO = { Neck_Default: 'Normal', Neck_None: 'Sem pescoço', Neck_Tiny: 'Bem curto', Neck_Short: 'Curto', Neck_Long: 'Comprido', Neck_Giraffe: 'Girafa' };
const ROTULO_CAT = { Head: 'Cabeça', Neck: 'Pescoço' };

// ---------- cena
const vista = document.getElementById('vista');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
vista.appendChild(renderer.domElement);
const cena = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
const controle = new OrbitControls(camera, renderer.domElement);
controle.enableDamping = true; controle.enablePan = false; controle.minDistance = 0.4; controle.maxDistance = 8;

cena.add(new THREE.HemisphereLight(0xeee8ff, 0x3a2a55, 1.6));
const sol = new THREE.DirectionalLight(0xfff3e6, 2.4); sol.position.set(2, 4, 3); sol.castShadow = true; sol.shadow.mapSize.set(1024, 1024);
cena.add(sol);
const contra = new THREE.DirectionalLight(0xb9a0ff, 1.2); contra.position.set(-3, 2, -3); cena.add(contra);
const chao = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.ShadowMaterial({ opacity: 0.35 }));
chao.rotation.x = -Math.PI / 2; chao.receiveShadow = true; cena.add(chao);

function tamanho() {
  const w = vista.clientWidth, h = vista.clientHeight;
  renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', tamanho); tamanho();

// ---------- boneco
const gltf = await new GLTFLoader().loadAsync('boneco/boneco.glb');
const boneco = gltf.scene;
cena.add(boneco);
document.getElementById('carregando').remove();

const pecas = {};            // nome -> objeto
const materiais = {};        // nome do material -> lista de materiais (para trocar cor)
const morfos = [];           // malhas com formatos de cabeça
let ossos = {};
boneco.traverse(o => {
  if (o.isBone) ossos[o.name] = o;
  if (o.isMesh) {
    o.castShadow = true; o.frustumCulled = false;
    const lista = Array.isArray(o.material) ? o.material : [o.material];
    lista.forEach(m => { m.roughness = 0.75; m.metalness = 0; (materiais[m.name] ||= []).push(m); });
    if (o.morphTargetDictionary && 'Round' in o.morphTargetDictionary) morfos.push(o);
  }
});
// a peça é o nó com o nome do Blender (pode ser um grupo com várias partes)
const todos = new Set();
dados.categorias.forEach(c => c.prefixos.forEach(p => todos.add(p)));
boneco.traverse(o => {
  const n = o.name;
  if (!o.isBone && (n === 'UnderHat' || n.startsWith('Happy_') || n === 'Head_Mesh' || n === 'Neck_Mesh' || [...todos].some(p => n.startsWith(p))) && !pecas[n]) {
    if (o.parent && pecas[o.parent.name] === o.parent) return;
    pecas[n] = o;
  }
});
Object.keys(pecas).forEach(n => { if (n.startsWith('Happy_') || n === 'UnderHat') pecas[n].visible = false; });

// volta todos os ossos para a pose de montagem (em pé, braços abertos)
const esqueletos = new Set();
boneco.traverse(o => { if (o.isSkinnedMesh) esqueletos.add(o.skeleton); });
esqueletos.forEach(s => s.pose());
boneco.updateMatrixWorld(true);
// braços para baixo
const descanso = {};
['LeftUpperArm', 'RightUpperArm', 'LeftLowerArm', 'RightLowerArm', 'Head'].forEach(n => { if (ossos[n]) descanso[n] = { q: ossos[n].quaternion.clone(), p: ossos[n].position.clone() }; });
function bracos() {
  for (const lado of ['Left', 'Right']) {
    const osso = ossos[lado + 'UpperArm']; if (!osso) continue;
    osso.quaternion.copy(descanso[lado + 'UpperArm'].q);
    boneco.updateMatrixWorld(true);
    // gira em torno do eixo "para frente" do mundo até apontar para baixo
    const ombro = osso.getWorldPosition(new THREE.Vector3());
    const cotovelo = ossos[lado + 'LowerArm'].getWorldPosition(new THREE.Vector3());
    const atual = cotovelo.sub(ombro).normalize();
    const alvo = new THREE.Vector3(lado === 'Left' ? 0.28 : -0.28, -1, 0.04).normalize();
    if (atual.x < 0 === (lado === 'Left')) alvo.x *= -1;
    const giroMundo = new THREE.Quaternion().setFromUnitVectors(atual, alvo);
    const pai = osso.parent.getWorldQuaternion(new THREE.Quaternion());
    const mundo = osso.getWorldQuaternion(new THREE.Quaternion());
    osso.quaternion.copy(pai.clone().invert().multiply(giroMundo.multiply(mundo)));
  }
}

// ---------- estado
const cats = dados.categorias.map(c => {
  let itens;
  if (c.id === 'Head') itens = ['Head_Default', ...['Round', 'Square', 'Tall', 'Wide', 'Chin', 'Pear', 'Big', 'Small'].map(s => 'Head_' + s)];
  else if (c.id === 'Neck') itens = Object.keys(NECK);
  else {
    itens = Object.keys(pecas).filter(n => c.prefixos.some(p => n.startsWith(p)) && n !== 'Happy_Eyes');
    if (c.id === 'Shirt') itens = itens.filter(n => n === 'Shirt' || n.startsWith('Shirt_'));
    if (c.id === 'Pants') itens = itens.filter(n => n === 'Pants' || n.startsWith('Pants_'));
    if (c.id === 'Shoes') itens = itens.filter(n => n === 'Shoes' || n.startsWith('Shoes_'));
    if (c.id === 'Arms') itens = itens.filter(n => n === 'Arms' || n.startsWith('Arms_'));
    itens.sort((a, b) => (a === c.padrao ? -1 : b === c.padrao ? 1 : a.localeCompare(b)));
    if (!c.padrao) itens.unshift('');
  }
  return { ...c, itens };
});
const escolha = {}, cor = {};

function nomeBonito(n) {
  if (n === '') return 'Nenhum';
  if (NOMES_PESCOCO[n]) return NOMES_PESCOCO[n];
  const s = n.includes('_') ? n.slice(n.indexOf('_') + 1) : 'Padrão';
  return s === 'Default' ? 'Padrão' : s.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function aplicar() {
  for (const c of cats) {
    if (c.id === 'Head' || c.id === 'Neck') continue;
    for (const n of c.itens) if (n && pecas[n]) pecas[n].visible = escolha[c.id] === n;
  }
  // chapéu que cobre esconde o cabelo
  const cabelo = escolha.Hair, chapeu = escolha.Hat || '';
  const cobre = chapeu.startsWith('HatC_');
  if (cabelo && pecas[cabelo]) pecas[cabelo].visible = !cobre;
  if (pecas.UnderHat) pecas.UnderHat.visible = !!cabelo && cobre;
  // focinho já tem boca
  if (escolha.Snout && escolha.Mouth && pecas[escolha.Mouth] && escolha.Mouth !== 'Mouth_Muzzle') pecas[escolha.Mouth].visible = false;
  // formato da cabeça
  const forma = escolha.Head.replace('Head_', '');
  for (const m of morfos) {
    m.morphTargetInfluences.fill(0);
    if (forma !== 'Default' && forma in m.morphTargetDictionary) m.morphTargetInfluences[m.morphTargetDictionary[forma]] = 1;
  }
  // pescoço: a cabeça sobe ou desce
  if (ossos.Head) {
    ossos.Head.position.copy(descanso.Head.p);
    const escala = ossos.Head.parent.getWorldScale(new THREE.Vector3()).y || 1;
    ossos.Head.position.y += NECK[escolha.Neck] / escala;
  }
  // cores
  for (const [slot, hex] of Object.entries(cor)) (materiais[slot] || []).forEach(m => m.color.set('#' + hex));
  bracos();
  refazerDesenhos();
  marcar();
}

function preset(p) {
  const pares = s => Object.fromEntries(s.split(' ').filter(Boolean).map(x => x.split(':')));
  const pc = pares(p.pecas), cs = pares(p.cores);
  for (const c of cats) escolha[c.id] = pc[c.id] ?? c.itens[0];
  for (const [slot, pal] of Object.entries(dados.paletas)) cor[slot] = cs[slot] || pal[0];
  aplicar();
}

function sortear() {
  for (const c of cats) escolha[c.id] = c.itens[Math.floor(Math.random() * c.itens.length)];
  ['Snout', 'Tail', 'Fur', 'Ears'].forEach(id => { if (Math.random() < 0.55) escolha[id] = ''; });
  if (Math.random() < 0.6) escolha.Back = '';
  if (Math.random() < 0.5) escolha.Glasses = '';
  if (Math.random() < 0.5) escolha.Extra = '';
  escolha.Neck = 'Neck_Default';
  for (const [slot, pal] of Object.entries(dados.paletas)) cor[slot] = pal[Math.floor(Math.random() * pal.length)];
  aplicar();
}

// ---------- painéis
const elAbas = document.getElementById('abas'), elPecas = document.getElementById('pecas'), elCores = document.getElementById('cores');
let aba = 'Hair';
const temIcone = new Set(dados.icones);
function marcar() {
  elAbas.innerHTML = '';
  { const b = document.createElement('button'); b.textContent = '✏️ Desenhar'; b.className = aba === 'Desenhar' ? 'ativo' : '';
    b.onclick = () => { aba = 'Desenhar'; marcar(); }; elAbas.appendChild(b); }
  for (const c of cats) {
    const b = document.createElement('button'); b.textContent = ROTULO_CAT[c.id] || c.nome; b.className = c.id === aba ? 'ativo' : '';
    b.onclick = () => { aba = c.id; marcar(); }; elAbas.appendChild(b);
  }
  elPecas.innerHTML = '';
  document.getElementById('desenho').hidden = aba !== 'Desenhar';
  elPecas.hidden = aba === 'Desenhar';
  const c = cats.find(x => x.id === aba) || cats[0];
  for (const n of c.itens) {
    const b = document.createElement('button'); b.title = nomeBonito(n); b.className = 'icone' + (escolha[c.id] === n ? ' ativo' : '');
    if (n === '') b.innerHTML = '<span class="nada">⌀</span>';
    else if (temIcone.has(n)) b.innerHTML = `<img src="boneco/icones/${n}.png" alt="">`;
    else b.innerHTML = `<span class="nome">${nomeBonito(n)}</span>`;
    b.onclick = () => { escolha[c.id] = n; aplicar(); }; elPecas.appendChild(b);
  }
  elCores.innerHTML = '';
  for (const [slot, pal] of Object.entries(dados.paletas)) {
    const g = document.createElement('div'); g.className = 'grupo-cor';
    g.innerHTML = `<p>${dados.rotulos[slot]}</p>`;
    const bs = document.createElement('div'); bs.className = 'bolinhas';
    pal.forEach(hex => {
      const b = document.createElement('button'); b.style.background = '#' + hex; b.className = cor[slot] === hex ? 'ativo' : '';
      b.onclick = () => { cor[slot] = hex; aplicar(); }; bs.appendChild(b);
    });
    g.appendChild(bs); elCores.appendChild(g);
  }
}

// ---------- câmeras
function pontos() {
  boneco.updateMatrixWorld(true);
  const caixa = new THREE.Box3();
  boneco.traverse(o => { if (o.isMesh && o.visible && o.parent.visible !== false) caixa.expandByObject(o, true); });
  const cabeca = ossos.Head ? ossos.Head.getWorldPosition(new THREE.Vector3()) : caixa.getCenter(new THREE.Vector3());
  return { caixa, cabeca, altura: caixa.max.y - caixa.min.y };
}
const CAMERAS = {
  rosto:   ({ cabeca, altura }) => ({ alvo: cabeca.clone().add(new THREE.Vector3(0, altura * 0.04, 0)), dir: [0.12, 0.04, 1], dist: altura * 0.85 }),
  meio:    ({ cabeca, altura }) => ({ alvo: cabeca.clone().add(new THREE.Vector3(0, -altura * 0.2, 0)), dir: [0.25, 0.08, 1], dist: altura * 1.6 }),
  inteiro: ({ caixa, altura }) => ({ alvo: caixa.getCenter(new THREE.Vector3()), dir: [0.3, 0.12, 1], dist: altura * 2.6 }),
  lado:    ({ caixa, altura }) => ({ alvo: caixa.getCenter(new THREE.Vector3()), dir: [1, 0.1, 0.05], dist: altura * 2.6 }),
  costas:  ({ caixa, altura }) => ({ alvo: caixa.getCenter(new THREE.Vector3()), dir: [-0.3, 0.12, -1], dist: altura * 2.6 }),
  cima:    ({ caixa, altura }) => ({ alvo: caixa.getCenter(new THREE.Vector3()), dir: [0.35, 1.3, 0.9], dist: altura * 2.5 }),
};
let voo = null;
function irPara(nome, na_hora) {
  const c = CAMERAS[nome](pontos());
  const pos = c.alvo.clone().add(new THREE.Vector3(...c.dir).normalize().multiplyScalar(c.dist));
  document.querySelectorAll('.camera button').forEach(b => b.classList.toggle('ativo', b.dataset.cam === nome));
  if (na_hora) { camera.position.copy(pos); controle.target.copy(c.alvo); controle.update(); voo = null; return; }
  voo = { de: camera.position.clone(), para: pos, alvoDe: controle.target.clone(), alvoPara: c.alvo, t: 0 };
}
document.querySelectorAll('.camera button').forEach(b => b.onclick = () => irPara(b.dataset.cam));

// ---------- fotos
function foto(nome) {
  const transparente = document.getElementById('transparente').checked;
  const fundo = cena.background;
  if (!transparente) cena.background = new THREE.Color(0x2a1846);
  chao.visible = !transparente;
  const w = renderer.domElement.width, h = renderer.domElement.height;
  renderer.setSize(1600, 1600, false); camera.aspect = 1; camera.updateProjectionMatrix();
  renderer.render(cena, camera);
  const url = renderer.domElement.toDataURL('image/png');
  cena.background = fundo; chao.visible = true;
  renderer.setSize(vista.clientWidth, vista.clientHeight); tamanho();
  const a = document.createElement('a'); a.href = url; a.download = `meetbox-boneco-${nome}.png`; a.click();
}
document.getElementById('foto').onclick = () => foto(document.querySelector('.camera button.ativo')?.dataset.cam || 'foto');
document.getElementById('todas').onclick = async () => {
  const guarda = [camera.position.clone(), controle.target.clone()];
  for (const nome of Object.keys(CAMERAS)) { irPara(nome, true); foto(nome); await new Promise(r => setTimeout(r, 350)); }
  camera.position.copy(guarda[0]); controle.target.copy(guarda[1]); controle.update();
};
document.getElementById('aleatorio').onclick = sortear;



// ================= desenhos: rosto, frente e costas da camisa =================
const LUGARES = {
  rosto:  { nome: 'Rosto',          osso: 'Head',  malha: () => pecas.Head_Mesh, lado: 1,  altura: 0.0,  tam: 0.26 },
  frente: { nome: 'Camisa (frente)', osso: 'Chest', malha: () => pecaVisivel(escolha.Shirt), lado: 1,  altura: -0.02, tam: 0.32 },
  costas: { nome: 'Camisa (costas)', osso: 'Chest', malha: () => pecaVisivel(escolha.Shirt), lado: -1, altura: -0.02, tam: 0.32 },
};
const TAM = 512;
const quadros = {}, texturas = {}, decais = {};
for (const k of Object.keys(LUGARES)) {
  const cv = document.createElement('canvas'); cv.width = cv.height = TAM; quadros[k] = cv;
  const salvo = localStorage.getItem('meetbox-desenho-' + k);
  if (salvo) { const im = new Image(); im.onload = () => { cv.getContext('2d').drawImage(im, 0, 0); texturas[k].needsUpdate = true; }; im.src = salvo; }
  texturas[k] = new THREE.CanvasTexture(cv); texturas[k].colorSpace = THREE.SRGBColorSpace; texturas[k].anisotropy = 4;
}
function pecaVisivel(n) {
  const o = pecas[n]; if (!o) return null;
  if (o.isMesh) return o;
  let m = null, tecido = null;
  o.traverse(x => { if (!x.isMesh) return; m ||= x; if (!tecido && ['Shirt', 'Fur2'].includes(x.material.name)) tecido = x; });
  return tecido || m;
}
let semRosto = localStorage.getItem('meetbox-sem-rosto') === 'sim';
function refazerDesenhos() {
  boneco.updateMatrixWorld(true);
  for (const [k, L] of Object.entries(LUGARES)) {
    if (decais[k]) { decais[k].parent?.remove(decais[k]); decais[k].geometry.dispose(); decais[k] = null; }
    const malha = L.malha(), osso = ossos[L.osso];
    if (!malha || !osso || !malha.visible && !(malha.parent && malha.parent.visible)) continue;
    // acha a superfície: um raio vindo da frente (ou de trás) em direção ao osso
    const centro = osso.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, L.altura + (k === 'rosto' ? 0.085 : 0), 0));
    const de = centro.clone().add(new THREE.Vector3(0, 0, 2 * L.lado));
    const hit = new THREE.Raycaster(de, new THREE.Vector3(0, 0, -L.lado)).intersectObject(malha, false)[0];
    const ponto = hit ? hit.point : centro;
    const giro = new THREE.Euler(0, L.lado > 0 ? 0 : Math.PI, 0);
    let geo;
    try { geo = new DecalGeometry(malha, ponto, giro, new THREE.Vector3(L.tam, L.tam, 0.25)); } catch (e) { continue; }
    const mat = new THREE.MeshStandardMaterial({ map: texturas[k], transparent: true, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 });
    const d = new THREE.Mesh(geo, mat); d.renderOrder = 2;
    cena.add(d); osso.attach(d); decais[k] = d;
  }
  // rosto em branco: tira olhos e boca para desenhar o próprio rosto
  if (semRosto) for (const id of ['Eyes', 'Mouth']) { const n = escolha[id]; if (n && pecas[n]) pecas[n].visible = false; }
}

// ---------- painel de desenho
const painel = document.createElement('div'); painel.id = 'desenho'; painel.hidden = true;
painel.innerHTML = `
  <div class="lugares"></div>
  <div class="quadro-caixa"><canvas class="quadro" width="512" height="512"></canvas></div>
  <div class="ferramentas">
    <div class="tintas"></div>
    <div class="linha"><span>Pincel</span><input type="range" min="3" max="60" value="14" class="grossura"></div>
    <div class="linha">
      <button class="borracha">🧽 Borracha</button>
      <button class="desfazer">↩ Desfazer</button>
      <button class="limpar">🗑 Limpar</button>
    </div>
    <label class="opcao"><input type="checkbox" class="semrosto"> Rosto em branco (sem olhos e boca)</label>
  </div>`;
elPecas.after(painel);
const tela = painel.querySelector('.quadro'), ctxTela = tela.getContext('2d');
let lugar = 'rosto', tinta = '#1b1b20', borracha = false, grossura = 14;
const historico = { rosto: [], frente: [], costas: [] };
const TINTAS = ['#1b1b20', '#ffffff', '#e23b4b', '#f28c2e', '#f2c83a', '#3ba55c', '#2743cf', '#4c8df0', '#8a4fd3', '#f07fb5', '#8b5a34', '#9aa0a8'];
const elLugares = painel.querySelector('.lugares'), elTintas = painel.querySelector('.tintas');
function desenharLugares() {
  elLugares.innerHTML = '';
  for (const [k, L] of Object.entries(LUGARES)) {
    const b = document.createElement('button'); b.textContent = L.nome; b.className = k === lugar ? 'ativo' : '';
    b.onclick = () => { lugar = k; desenharLugares(); mostrar(); irPara(k === 'rosto' ? 'rosto' : k === 'costas' ? 'costas' : 'meio'); };
    elLugares.appendChild(b);
  }
  elTintas.innerHTML = '';
  for (const c of TINTAS) {
    const b = document.createElement('button'); b.style.background = c; b.className = !borracha && c === tinta ? 'ativo' : '';
    b.onclick = () => { tinta = c; borracha = false; desenharLugares(); }; elTintas.appendChild(b);
  }
  const outra = document.createElement('input'); outra.type = 'color'; outra.value = tinta; outra.title = 'Outra cor';
  outra.oninput = () => { tinta = outra.value; borracha = false; }; elTintas.appendChild(outra);
  painel.querySelector('.borracha').classList.toggle('ativo', borracha);
}
// o quadro mostra a pele/camisa por baixo para ajudar
function mostrar() {
  const base = lugar === 'rosto' ? cor.Skin : cor.Shirt;
  ctxTela.fillStyle = '#' + (base || 'cccccc'); ctxTela.fillRect(0, 0, TAM, TAM);
  if (lugar === 'rosto') { ctxTela.strokeStyle = 'rgba(0,0,0,.12)'; ctxTela.setLineDash([8, 8]); ctxTela.beginPath(); ctxTela.arc(TAM / 2, TAM / 2, TAM * 0.42, 0, 7); ctxTela.stroke(); ctxTela.setLineDash([]); }
  ctxTela.drawImage(quadros[lugar], 0, 0);
}
function salvar(k) { texturas[k].needsUpdate = true; try { localStorage.setItem('meetbox-desenho-' + k, quadros[k].toDataURL()); } catch (e) {} }
let riscando = false, ultimo = null;
function posicao(e) { const r = tela.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * TAM, (e.clientY - r.top) / r.height * TAM]; }
function risco(a, b) {
  const c = quadros[lugar].getContext('2d');
  c.globalCompositeOperation = borracha ? 'destination-out' : 'source-over';
  c.strokeStyle = tinta; c.lineWidth = grossura; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke();
  texturas[lugar].needsUpdate = true; mostrar();
}
tela.addEventListener('pointerdown', e => {
  riscando = true; tela.setPointerCapture(e.pointerId);
  const h = historico[lugar]; h.push(quadros[lugar].getContext('2d').getImageData(0, 0, TAM, TAM)); if (h.length > 30) h.shift();
  ultimo = posicao(e); risco(ultimo, ultimo);
});
tela.addEventListener('pointermove', e => { if (!riscando) return; const p = posicao(e); risco(ultimo, p); ultimo = p; });
tela.addEventListener('pointerup', () => { if (riscando) { riscando = false; salvar(lugar); } });
painel.querySelector('.grossura').oninput = e => grossura = +e.target.value;
painel.querySelector('.borracha').onclick = () => { borracha = !borracha; desenharLugares(); };
painel.querySelector('.desfazer').onclick = () => { const h = historico[lugar].pop(); if (h) { quadros[lugar].getContext('2d').putImageData(h, 0, 0); salvar(lugar); mostrar(); } };
painel.querySelector('.limpar').onclick = () => { historico[lugar].push(quadros[lugar].getContext('2d').getImageData(0, 0, TAM, TAM)); quadros[lugar].getContext('2d').clearRect(0, 0, TAM, TAM); salvar(lugar); mostrar(); };
const caixaSem = painel.querySelector('.semrosto'); caixaSem.checked = semRosto;
caixaSem.onchange = () => { semRosto = caixaSem.checked; localStorage.setItem('meetbox-sem-rosto', semRosto ? 'sim' : 'nao'); aplicar(); };
desenharLugares();

// ---------- começa com o Note
preset(dados.presets.find(p => p.nome === 'Do desenho') || dados.presets[0]);
irPara('inteiro', true);
renderer.setAnimationLoop(() => {
  if (voo) {
    voo.t = Math.min(1, voo.t + 0.05); const k = 1 - Math.pow(1 - voo.t, 3);
    camera.position.lerpVectors(voo.de, voo.para, k); controle.target.lerpVectors(voo.alvoDe, voo.alvoPara, k);
    if (voo.t >= 1) voo = null;
  }
  controle.update();
  renderer.render(cena, camera);
});
window.__boneco = { pecas, ossos, escolha, cor, aplicar, irPara, pontos };
mostrar();
