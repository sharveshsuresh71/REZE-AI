import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---- 3D avatar ---------------------------------------------------------------
// A simple placeholder figure. Set AVATAR_URL to a .glb (for example a model
// you made with Humanoit or the photo-to-3D tool) to replace it.
const AVATAR_URL = localStorage.getItem('avatarUrl') || null;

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

let avatar = placeholderAvatar();
scene.add(avatar);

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

if (AVATAR_URL) {
  new GLTFLoader().load(AVATAR_URL, (gltf) => {
    scene.remove(avatar);
    avatar = gltf.scene;
    scene.add(avatar);
    status.textContent = 'Custom avatar loaded';
  }, undefined, () => { status.textContent = 'Could not load avatar; using placeholder'; });
} else {
  status.textContent = 'Placeholder avatar (set localStorage.avatarUrl to a .glb)';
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
  avatar.rotation.y = Math.sin(t * 0.6) * 0.25; // gentle idle sway
  avatar.position.y = Math.sin(t * 1.6) * 0.02;
  renderer.render(scene, camera);
});

// ---- Chat ---------------------------------------------------------------------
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

// ---- Photo to 3D ----------------------------------------------------------------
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
    const res = await fetch('/api/photo-to-3d', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    localStorage.setItem('avatarUrl', data.model);
    status.textContent = 'Model ready. Reloading with it…';
    addMessage('bot', 'Your 3D model is ready and is now the avatar.');
    setTimeout(() => location.reload(), 800);
  } catch (err) {
    status.textContent = '';
    addMessage('bot', `Conversion failed: ${err.message}`);
  } finally {
    convert.disabled = false;
  }
});
