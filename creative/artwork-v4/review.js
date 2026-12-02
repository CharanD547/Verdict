const STORYBOARD = [
  {
    id: '01',
    time: '0.00 – 0.85 s',
    title: 'Survey Datum & Escrow Channel',
    body: 'Low raking macro across the honed black-marble site plinth, brass lot-boundary inlay, and recessed illuminated Escrow Ledger trench emerging from obsidian darkness.',
    camera: '75mm macro · f/2.8 · Low oblique sweep along Y = -3.02m datum',
    img: './direction-b/storyboard-01-survey-datum.png',
  },
  {
    id: '02',
    time: '0.85 – 1.95 s',
    title: 'Four-Stratum Spatial Explosion',
    body: 'Camera pulls back as all four property and verification strata separate cleanly along the six stainless guide rods, exposing the concrete foundation piers and floating travertine deck.',
    camera: '40mm wide · f/4.5 · Ascending 3/4 elevation pull',
    img: './direction-b/storyboard-02-foundation-lift.png',
  },
  {
    id: '03',
    time: '1.95 – 3.10 s',
    title: 'Lender & Furnished Interior Glide',
    body: 'Warm 2700K interior pendant illumination activates inside the low-iron glazing, revealing the Poly Haven lounge ensemble, walnut core wall, and cantilevered oak staircase as Datum Rings 01 & 02 seat.',
    camera: '55mm architectural · f/3.5 · Gliding exterior-to-interior lateral pass',
    img: './direction-b/storyboard-03-interior-verification.png',
  },
  {
    id: '04',
    time: '3.10 – 4.15 s',
    title: 'Climax: $495 Box A Policy Interlock',
    body: 'On the front-right compliance tower, the descending titanium carriage is physically arrested 0.52m short of its brass socket by the vermilion Policy Arrestor Jaw—severing the upper sapphire datum ring.',
    camera: '65mm telephoto · f/2.8 · Tight lock on Tower_FR_ComplianceGate',
    img: './direction-b/storyboard-04-policy-interlock.png',
  },
  {
    id: '05',
    time: '4.15 – 4.85 s',
    title: 'Registered Editorial Hero Settle',
    body: 'Camera eases cleanly into the exact Desktop Hero pose with calm left obsidian space cleared for display typography, $615.00 cure breakdown, and human authorization boundary.',
    camera: '48mm · f/5.6 · shift_x = -0.14 · Registered to hero-desktop.png',
    img: './direction-b/storyboard-05-hero-settle.png',
  },
  {
    id: '06',
    time: 'Scroll 0 – 100%',
    title: 'Elevated Isometric Compliance Audit',
    body: 'User scroll cranes upward into an architectural overlook peering through the brass skylight well, making all four verification towers, strata layers, and the isolated Box A gate inspectable simultaneously.',
    camera: '46mm · f/6.3 · High-angle isometric inspection overlook',
    img: './direction-b/storyboard-06-elevated-audit.png',
  },
];

let viewportMode = 'desktop';
let layerMode = 'typeset';

function setSelected(buttons, active) {
  buttons.forEach((button) => {
    button.classList.toggle('active', button === active);
    button.setAttribute('aria-pressed', String(button === active));
  });
}

function updateDirectionImages() {
  document.querySelectorAll('.dir-stage').forEach((stage) => {
    const dir = stage.dataset.dir;
    const img = stage.querySelector('img');
    const suffix = layerMode === 'clean' ? '-clean.png' : '.png';
    const src = `./${dir}/hero-${viewportMode}${suffix}`;
    img.src = src;
    stage.dataset.full = src;
    stage.classList.toggle('mobile-mode', viewportMode === 'mobile');
  });
}

document.querySelectorAll('[data-viewport]').forEach((btn) => {
  btn.addEventListener('click', () => {
    viewportMode = btn.dataset.viewport;
    setSelected(document.querySelectorAll('[data-viewport]'), btn);
    updateDirectionImages();
  });
});

document.querySelectorAll('[data-layer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    layerMode = btn.dataset.layer;
    setSelected(document.querySelectorAll('[data-layer]'), btn);
    updateDirectionImages();
  });
});

// Storyboard selector
const sbImg = document.getElementById('sb-img');
const sbBeat = document.getElementById('sb-beat');
const sbTitle = document.getElementById('sb-title');
const sbBody = document.getElementById('sb-body');
const sbCam = document.getElementById('sb-cam');
const sbScreen = document.getElementById('sb-screen');

function selectBeat(idx) {
  const item = STORYBOARD[idx];
  sbImg.src = item.img;
  sbImg.alt = item.title;
  sbScreen.dataset.full = item.img;
  sbScreen.dataset.caption = `${item.id} · ${item.time} — ${item.title}`;
  sbBeat.textContent = `KEYFRAME ${item.id} / ${item.time}`;
  sbTitle.textContent = item.title;
  sbBody.textContent = item.body;
  sbCam.textContent = item.camera;
  const buttons = document.querySelectorAll('.sb-thumb');
  setSelected(buttons, buttons[idx]);
}

document.querySelectorAll('.sb-thumb').forEach((btn, idx) => {
  btn.addEventListener('click', () => selectBeat(idx));
});

// Lightbox
const lb = document.getElementById('lightbox');
const lbImg = document.getElementById('lb-img');
const lbCap = document.getElementById('lb-caption');
const lbClose = document.getElementById('lb-close');
let zoomTrigger;

function openLightbox(trigger) {
  const img = trigger.querySelector('img');
  zoomTrigger = trigger;
  lbImg.src = trigger.dataset.full || img.src;
  lbImg.alt = img.alt;
  lbCap.textContent = trigger.dataset.caption || img.alt;
  lb.showModal();
  lbClose.focus();
}

document.querySelectorAll('[data-zoom]').forEach((el) => {
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-haspopup', 'dialog');
  el.addEventListener('click', () => openLightbox(el));
  el.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openLightbox(el);
    }
  });
});

lbClose.addEventListener('click', () => lb.close());
lb.addEventListener('click', (event) => { if (event.target === lb) lb.close(); });
lb.addEventListener('close', () => zoomTrigger?.focus());

for (const selector of ['[data-viewport]', '[data-layer]']) {
  setSelected(document.querySelectorAll(selector), document.querySelector(selector + '.active'));
}
updateDirectionImages();
selectBeat(0);
