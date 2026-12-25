import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---- Stage ---------------------------------------------------------------------
const stage = document.getElementById('stage');
const status = document.getElementById('status');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1117);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 1.4, 4);
scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.2));
const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(2, 3, 4);
scene.add(key);

function placeholderAvatar() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x58a6ff, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.8, 8, 16), mat);
  body.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 24), mat);
  head.position.y = 1.9;
  group.add(body, head);
  return group;
}

let avatar = placeholderAvatar();
scene.add(avatar);
const loader = new GLTFLoader();
let loadToken = 0;

// Swap the visible avatar for a model URL (or the placeholder for null).
function showAvatar(url, label) {
  const token = ++loadToken;
  if (!url) {
    scene.remove(avatar);
    avatar = placeholderAvatar();
    scene.add(avatar);
    status.textContent = 'Placeholder avatar';
    return;
  }
  status.textContent = `Loading ${label}…`;
  loader.load(url, (gltf) => {
    if (token !== loadToken) return; // a newer choice arrived first
    scene.remove(avatar);
    avatar = gltf.scene;
    scene.add(avatar);
    status.textContent = `Avatar: ${label}`;
  }, undefined, () => {
    if (token === loadToken) status.textContent = `Could not load ${label}`;
  });
}

function resize() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  avatar.rotation.y = Math.sin(t * 0.6) * 0.25;
  avatar.position.y = Math.sin(t * 1.6) * 0.02;
  renderer.render(scene, camera);
});

// ---- Model library ----------------------------------------------------------------
const modelSelect = document.getElementById('models');
const useBtn = document.getElementById('use');
const removeBtn = document.getElementById('remove');
let library = { active: null, models: [] };

function renderLibrary() {
  modelSelect.innerHTML = '';
  if (library.models.length === 0) {
    const opt = document.createElement('option');
    opt.textContent = 'No models yet';
    opt.value = '';
    modelSelect.append(opt);
  }
  for (const m of library.models) {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = (m.id === library.active ? '● ' : '') + m.name;
    if (m.id === library.active) opt.selected = true;
    modelSelect.append(opt);
  }
  const hasModels = library.models.length > 0;
  useBtn.disabled = !hasModels;
  removeBtn.disabled = !hasModels;
}

function activeModel() {
  return library.models.find((m) => m.id === library.active) || null;
}

function applyActive() {
  const m = activeModel();
  if (m) showAvatar(`/api/models/${m.file}`, m.name);
  else showAvatar(null);
}

async function loadLibrary() {
  const res = await fetch('/api/library');
  library = await res.json();
  renderLibrary();
  applyActive();
}

async function selectModel(id) {
  const res = await fetch('/api/library/select', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  library = data;
  renderLibrary();
  applyActive();
}

useBtn.addEventListener('click', async () => {
  const id = modelSelect.value;
  if (!id) return;
  try {
    await selectModel(id);
  } catch (err) {
    addMessage('bot', `Could not switch: ${err.message}`);
  }
});

modelSelect.addEventListener('change', () => useBtn.click());

removeBtn.addEventListener('click', async () => {
  const id = modelSelect.value;
  const m = library.models.find((x) => x.id === id);
  if (!m || !confirm(`Delete "${m.name}"? This removes the file.`)) return;
  const res = await fetch(`/api/library/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const data = await res.json();
  if (!res.ok) return addMessage('bot', `Could not delete: ${data.error}`);
  library = data;
  renderLibrary();
  applyActive();
});

// ---- Chat ----------------------------------------------------------------------------
const log = document.getElementById('log');
const form = document.getElementById('chat');
const input = document.getElementById('input');
const history = [];

function addMessage(role, text) {
  const div = document.createElement('div');
  div.className = `msg ${role === 'user' ? 'user' : 'bot'}`;
  div.textContent = text;
  log.append(div);
  log.scrollTop = log.scrollHeight;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  addMessage('user', text);
  history.push({ role: 'user', content: text });
  const send = document.getElementById('send');
  send.disabled = true;
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: history }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    history.push({ role: 'assistant', content: data.reply });
    addMessage('bot', data.reply);
  } catch (err) {
    addMessage('bot', `Error: ${err.message}`);
    history.pop();
  } finally {
    send.disabled = false;
  }
});

// ---- Photo to 3D -------------------------------------------------------------------
const convert = document.getElementById('convert');
const photo = document.getElementById('photo');

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

convert.addEventListener('click', async () => {
  const file = photo.files[0];
  if (!file) return addMessage('bot', 'Choose a photo first.');
  convert.disabled = true;
  status.textContent = 'Converting photo to 3D… this can take a few minutes';
  try {
    const image = await readAsDataUrl(file);
    const name = file.name.replace(/\.[^.]+$/, '');
    const res = await fetch('/api/photo-to-3d', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image, name }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    library = data;
    renderLibrary();
    applyActive();
    addMessage('bot', `Added "${activeModel().name}" to your models and made it the avatar. Switch any time from the list.`);
  } catch (err) {
    addMessage('bot', `Conversion failed: ${err.message}`);
  } finally {
    convert.disabled = false;
  }
});

loadLibrary();
