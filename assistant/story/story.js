// Scroll story engine shared by the Tidewell and Reze pages.
// Copy and labels come from the HTML; this file only drives motion.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const eInOut = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mobile = () => innerWidth < 820 && innerWidth < innerHeight * 1.1;

  // ---- Layout sizes (spec section 3) -------------------------------------------
  const root = document.documentElement;
  function layout() {
    const W = innerWidth, H = innerHeight, m = mobile();
    root.style.setProperty('--hfs', (m ? Math.min(W * .12, H * .09) : Math.min(W * .074, H * .135)) + 'px');
    root.style.setProperty('--pfs', (m ? Math.min(W * .085, 40) : Math.min(W * .0335, H * .062)) + 'px');
    root.style.setProperty('--sfs', (m ? Math.min(W * .09, 44) : Math.min(W * .042, H * .078)) + 'px');
    root.style.setProperty('--mfs', (m ? Math.min(W * .11, H * .075) : Math.min(W * .05, H * .1)) + 'px');
    root.style.setProperty('--camw', (m ? Math.min(W * .62, H * .34) : Math.min(W * .19, H * .36)) + 'px');
    cw = m ? Math.min(W * .30, H * .2) : Math.min(W / 1440, H / 780) * 218;
    root.style.setProperty('--cw', cw);
    root.style.setProperty('--u', Math.min(W / 1440, H / 800));
  }
  let cw = 200;

  // ---- Hero: pixel icons morph into the headline (spec section 6) -------------
  const ICONS = {
    plane: 'plane.svg', shell: 'shell.svg', boat: 'boat.svg', lighthouse: 'lighthouse.svg',
    fish: 'fish.svg', wave: 'wave.svg', sun: 'sun.svg',
  };
  function buildHero() {
    const h1 = $('.hero h1');
    if (!h1) return;
    const text = h1.dataset.text;
    const word = h1.querySelector('.word');
    const icons = h1.querySelector('.icons');
    const chars = [...text];
    word.innerHTML = '';
    const letters = chars.map((c) => {
      const s = document.createElement('span');
      s.className = 'letter';
      s.textContent = c === ' ' ? '\u00a0' : c;
      word.append(s);
      return s;
    });
    icons.innerHTML = '';
    const order = Object.keys(ICONS);
    const iconEls = order.map((k) => {
      const i = document.createElement('img');
      i.className = 'icon';
      i.alt = '';
      i.src = `pixel/${ICONS[k]}`;
      icons.append(i);
      return i;
    });
    let step = 0;
    const total = chars.length;
    const timer = setInterval(() => {
      if (step >= total) { clearInterval(timer); iconEls.forEach((i) => i.remove()); return; }
      letters[step].classList.add('on');
      step++;
      const left = total - step;
      const keep = Math.ceil(iconEls.length * left / (total - 2));
      iconEls.forEach((el, idx) => {
        if (idx >= keep && !el.classList.contains('gone')) el.classList.add('gone');
      });
    }, 220);
  }

  // ---- Cards: fan -> scatter -> pile -> wheel (spec section 5) ------------------
  const SHEETS = { A: 'grid-a.png', B: 'grid-b.png', C: 'grid-c.png' };
  const CARD_ART = [
    ['B', 'BR'], ['A', 'TR'], ['A', 'BL'], ['A', 'BR'], ['B', 'TL'], ['B', 'TR'],
    ['C', 'TR'], ['C', 'TL'], ['B', 'BL'], ['A', 'TL'], ['C', 'BL'], ['C', 'BR'],
  ];
  const cardsEl = $('.cards');
  const cards = CARD_ART.map(([sheet, cell], i) => {
    const el = document.createElement('div');
    el.className = 'card';
    const [col, row] = [cell.includes('L') ? 0 : 1, cell.includes('T') ? 0 : 1];
    el.style.backgroundImage = `url(assets/${SHEETS[sheet]})`;
    el.style.backgroundSize = '200% 200%';
    el.style.backgroundPosition = `${col * 100}% ${row * 100}%`;
    cardsEl.append(el);
    return { el, i, pose: null, cur: null };
  });

  const SCATTER_D = [[.08, .46, -20], [.20, .86, -12], [.80, .84, 14], [.38, 1.04, -8], [.92, .42, 16], [.62, 1.04, 9]];
  const SCATTER_M = [[.06, .60, -20], [.45, .66, 12], [.94, .60, 16], [.22, .93, -14], [.72, .96, 9], [.5, 1.3, 0]];
  const stepFor = (R) => 2 * Math.asin(Math.min(1, 1.05 * cw / (2 * R)));

  function poses(p, wheelRot, W, H) {
    const m = mobile();
    const out = [];
    const fanR = m ? W * 1.35 : 1250 * W / 1440;
    const fanStep = stepFor(fanR);
    const fanCx = m ? W * .5 : W * .55;
    const fanCy = H * .86 + fanR;
    const wheelR = m ? W * 1.2 : 900 * W / 1440;
    const wheelStep = stepFor(wheelR);
    const wcx = W * .5, wcy = m ? H * .76 + wheelR : H * .82 + wheelR;
    const pileA = eInOut(clamp((p - .21) / .10));
    const fanToScatter = eInOut(clamp((p - .004) / .081));
    const pileToWheel = eInOut(clamp((p - .31) / .10));
    const turn = eInOut(clamp((p - .41) / .16));
    const rot = -3 * turn + wheelRot;

    cards.forEach(({ i }) => {
      // Fan (hero intro position)
      const th = (i - 2.5) * fanStep;
      const fan = { x: fanCx + fanR * Math.sin(th) - W * .02, y: fanCy - fanR * Math.cos(th) + (m ? cw * .2 : 0), r: th * 180 / Math.PI, s: 1, o: 1 };
      if (i >= 6) { fan.x = W * .5; fan.y = H * 1.4; fan.o = 0; }
      // Scatter
      const sc = (m ? SCATTER_M : SCATTER_D)[i % 6];
      const scatter = i < 6
        ? { x: sc[0] * W, y: sc[1] * H, r: sc[2], s: 1, o: 1 }
        : { x: W * .5, y: H * 1.4, r: 0, s: 1, o: 0 };
      // Pile
      const pile = { x: W * .5 + ((i % 3) - 1) * cw * .08, y: H * .62 + (((i * 7) % 5) - 2) * cw * .04, r: (i % 2 ? -1 : 1) * (4 + i * 1.3), s: 1, o: 1 };
      // Wheel
      const slot = ((i + rot) % 12 + 12) % 12 - 5.5;
      const ang = slot * wheelStep;
      const wheel = { x: wcx + wheelR * Math.sin(ang), y: wcy - wheelR * Math.cos(ang), r: ang * 180 / Math.PI, s: 1, o: Math.abs(ang) < 62 * Math.PI / 180 ? 1 : 0 };

      let a = i < 6 ? (p < .004 ? fan : scatter) : pile;
      let base = mix(fan, scatter, fanToScatter);
      if (i >= 6) base = mix(scatter, pile, pileA);
      const afterPile = mix(base, pile, pileA);
      const finalPose = mix(afterPile, wheel, pileToWheel);
      finalPose.o = i >= 6 ? finalPose.o * eInOut(clamp((p - .21) / .08)) : finalPose.o;
      out.push(finalPose);
    });
    return out;
  }
  function mix(a, b, t) {
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), r: lerp(a.r, b.r, t), s: lerp(a.s, b.s, t), o: lerp(a.o, b.o, t) };
  }

  // ---- Sky panel and camera (spec section 7) -----------------------------------
  const sky = $('.sky'), camera = $('.sky .camera'), blackout = $('.blackout');
  const video = $('.sky video');
  let skyShown = 0;
  let skyWords = [];
  function revealWords() {
    $$('.words').forEach((el, wi) => {
      $$('span', el).forEach((s, si) => setTimeout(() => s.classList.add('on'), (wi * .45 + si * .12) * 1000));
    });
  }

  // ---- Manifesto: sideways track (spec section 7) ------------------------------
  const track = $('.track');
  let manifestoRevealed = false;

  // ---- Scroll loop ---------------------------------------------------------------
  const story = $('#story');
  const manifestoEl = $('#manifesto');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let wheelRot = 0;
  let wheelTarget = 0;

  function frame() {
    const H = innerHeight, W = innerWidth;
    const top = story.getBoundingClientRect().top + scrollY;
    const p = clamp((scrollY - top) / (story.offsetHeight - H));

    // Hero scrolls away and fades; headline gone before the nav.
    const hero = $('.hero h1');
    if (hero) {
      const heroFade = clamp(1 - p / .06);
      hero.style.opacity = heroFade;
    }

    // Process block
    const process = $('.process');
    const pr = clamp((p - .05) / .025);
    process.style.opacity = p < .05 ? 0 : pr;
    if (p > .078 && !process.dataset.revealed) {
      process.dataset.revealed = '1';
      $$('.process .w').forEach((w, i) => setTimeout(() => w.classList.add('on'), i * 110));
      setTimeout(() => $('.process .sub').classList.add('on'), 700);
      setTimeout(() => $('.process .pill').classList.add('on'), 850);
    }

    // Cards
    wheelRot += (wheelTarget - wheelRot) * .08;
    const arr = poses(p, 0, W, H);
    cards.forEach((c, i) => {
      const t = arr[i];
      if (!c.cur) c.cur = { ...t };
      const w = .055 + (i % 4) * .008;
      const k = p < .002 ? 1 : 1 - Math.pow(1 - w, 1);
      c.cur.x = lerp(c.cur.x, t.x, k);
      c.cur.y = lerp(c.cur.y, t.y, k);
      c.cur.r = lerp(c.cur.r, t.r, k);
      c.cur.s = lerp(c.cur.s, t.s, k);
      c.cur.o = lerp(c.cur.o, t.o, k);
      c.el.style.transform = `translate(${c.cur.x - cw * .5}px, ${c.cur.y - cw * .66}px) rotate(${c.cur.r}deg) scale(${c.cur.s})`;
      c.el.style.opacity = c.cur.o;
    });

    // Sky panel: gated until wheel done and cards settled
    const settled = cards.every((c) => Math.abs(c.cur.x - arr[cards.indexOf(c)].x) < 3 && Math.abs(c.cur.r - arr[cards.indexOf(c)].r) < 1);
    const gateTarget = p >= .62 && settled ? clamp((p - .62) / .12) : 0;
    skyShown += (gateTarget - skyShown) * .09;
    const grow = eInOut(clamp(skyShown));
    const x0 = lerp(41, 0, grow), y0 = lerp(40, 0, grow), r = lerp(14, 0, grow);
    sky.style.opacity = grow > 0 ? 1 : 0;
    sky.style.clipPath = `inset(${y0}% ${x0}% ${y0}% ${x0}% round ${r}px)`;
    sky.querySelector('.plate').style.transform = `scale(${lerp(1.18, 1, grow)})`;
    if (video && grow > .05 && !video.dataset.started) { video.dataset.started = '1'; video.play().catch(() => {}); video.playbackRate = .6; video.classList.add('on'); }

    // Camera yaw, bob, zoom into lens
    const yaw = p < .74 ? -10 : p > .88 ? 10 : lerp(-10, 10, eInOut(clamp((p - .74) / .14)));
    const bob = Math.sin(performance.now() / 1000 * 1.6) * 6;
    const qRaw = clamp((p - .88) / .09);
    const q = Math.pow(qRaw, 1.6) * clamp((grow - .9) / .1);
    camera.style.transform = `translate(-50%,-50%) perspective(900px) rotateY(${yaw}deg) translateY(${bob}px) scale(${1 + q * q * 28})`;
    blackout.style.opacity = clamp((q - .45) / .4);
    document.body.classList.toggle('dark-nav', p > .985 || scrollY > manifestoEl.getBoundingClientRect().top + scrollY - 10);

    // Sky words reveal once the panel is full
    if (grow > .95 && !skyWords.done) { skyWords.done = true; revealWords(); }

    // Manifesto track
    const mTop = manifestoEl.getBoundingClientRect().top + scrollY;
    const mp = clamp((scrollY - mTop) / (manifestoEl.offsetHeight - H));
    const trackW = track.scrollWidth;
    const startX = mobile() ? W * .08 : W * .06;
    const x = lerp(startX, -(trackW - W * .9), mp);
    track.style.transform = `translate(${x}px, -50%)`;
    if (!manifestoRevealed && manifestoEl.getBoundingClientRect().top < H * .8) {
      manifestoRevealed = true;
      revealTrack();
    }
    $$('.track > [data-reveal]').forEach((el) => {
      const left = el.getBoundingClientRect().left;
      if (!el.classList.contains('on') && left < W * (mobile() ? .92 : .86)) el.classList.add('on');
    });
    if (!reduced) requestAnimationFrame(frame);
  }

  function revealTrack() {
    $$('.track .ch').forEach((el, i) => setTimeout(() => el.classList.add('on'), i * 35));
  }

  // ---- Init --------------------------------------------------------------------
  function prepareTrack() {
    // Split every element marked data-split into characters for the drop-in.
    $$('[data-split]').forEach((el) => {
      const text = el.textContent;
      el.textContent = '';
      [...text].forEach((c) => {
        const s = document.createElement('span');
        s.className = 'ch';
        s.textContent = c === ' ' ? '\u00a0' : c;
        el.append(s);
      });
    });
    $$('.track [data-obj]').forEach((el) => {
      el.classList.add('obj');
      el.style.backgroundImage = `url(${el.dataset.obj})`;
    });
  }

  function init() {
    layout();
    buildHero();
    prepareTrack();
    addEventListener('resize', layout);
    if (reduced) {
      cards.forEach((c, i) => c.el.style.opacity = 1);
    }
    frame();
    addEventListener('scroll', () => { if (reduced) frame(); }, { passive: true });
    if (!reduced) requestAnimationFrame(frame);
    addEventListener('wheel', (e) => { wheelTarget += e.deltaY * .0005; }, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
