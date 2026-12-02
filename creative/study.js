const study = document.body.dataset.study;
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('reduced');
const duration = study === 'intaglio' ? 4800 : 5000;
const title = study === 'intaglio' ? 'Intaglio Guilloché' : 'Raking Light';
const app = document.querySelector('#app');

function engraving() {
  const paths = [];
  const starts = [126, 236, 346, 456];
  for (let b=0;b<4;b++) {
    for (let i=0;i<15;i++) {
      const y=starts[b]+(i-7)*3.5;
      const end=315+(b-1.5)*18+(i-7)*.75;
      const wav=8+(i%3)*2;
      const d=`M 52 ${y} C 160 ${y-22-wav}, 188 ${y+wav}, 288 ${y-3} S 445 ${y+20}, 566 ${end-19} S 620 ${end}, 640 ${end}`;
      const width=[.55,.67,.82,1.03,.73][(i+b)%5];
      paths.push(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" opacity="${(.36+(i%4)*.13).toFixed(2)}"/>`);
    }
  }
  const petals=[];
  for(let i=0;i<64;i++) {
    const a=i*360/64;
    petals.push(`<path d="M 0 -66 C -4 -85 -9 -96 0 -112 C 9 -96 4 -85 0 -66" transform="translate(720 315) rotate(${a})" fill="none" stroke="currentColor" stroke-width="${i%4===0?1.1:.62}" opacity="${i%4===0?.82:.58}"/>`);
  }
  return `<svg class="engraving" viewBox="0 0 920 620" role="img" aria-label="Four distinct engraved participant bands converge at a sealed rosette. A crimson third-party thread stops before the policy boundary.">
  <g class="plate-lines">${starts.map((s,i)=>`<path d="M 44 ${s-56} H 890" stroke="currentColor" opacity=".12"/><text x="52" y="${s-35}" class="svg-label">0${i+1} ${['LENDER CLOSER','HAZARD INSURER','TITLE INGRESS','COMPLIANCE ARBITER'][i]}</text>`).join('')}</g>
  <g class="bands">${paths.join('')}</g><path class="taint" d="M 53 346 C 155 331 204 370 305 342 S 445 276 515 256 L 555 240" fill="none" stroke="#A62626" stroke-width="2.4"/>
  <g class="gate"><path d="M 560 65 V 566" stroke="#B59449" stroke-width="3"/><path d="M 566 65 V 566" stroke="#0F241E" stroke-width=".8"/><text x="560" y="54" text-anchor="middle" class="svg-label brass">POLICY GATE</text></g>
  <g class="rosette">${petals.join('')}<circle cx="720" cy="315" r="64" fill="none" stroke="#B59449" stroke-width="1.3"/><circle cx="720" cy="315" r="57" fill="none" stroke="#0F241E" stroke-dasharray="1 3"/><text x="720" y="311" text-anchor="middle" class="svg-label">WORM</text><text x="720" y="329" text-anchor="middle" class="svg-label">SHA–256</text></g>
  <text x="46" y="582" class="svg-label">FOUR PARTICIPANTS / ONE GOVERNED RELEASE</text></svg>`;
}

const art = study==='intaglio' ? engraving() : `<div class="render-stack" role="img" aria-label="Blender-rendered cotton closing document on slate under a twelve-degree grazing light"><img class="render initial" src="assets/document-initial.png" alt=""><img class="render climax" src="assets/document-climax.png" alt=""><img class="render settled" src="assets/document-settled.png" alt=""></div>`;
app.innerHTML=`<main class="study-shell"><header class="topline"><a href="index.html" class="wordmark">M / MORTGAGE</a><span>STUDY ${study==='intaglio'?'01':'02'} / ${title.toUpperCase()}</span><span>ILLUSTRATIVE SYNTHETIC DATA</span></header>
<section id="opening" class="opening" aria-label="Opening sequence"><div class="artwork">${art}</div><div class="opening-copy"><p class="eyebrow">CLOSING CONTROL / EXCEPTION 03</p><h1>${study==='intaglio'?'A line held<br>at the boundary.':'The discrepancy<br>comes to light.'}</h1><p class="lede">A governed closing instrument catches a $495 fee breach and holds the release for human review.</p><div class="hero-numbers"><div><strong>$495</strong><span>ZERO-TOLERANCE BREACH</span></div><div><strong>$615</strong><span>TOTAL LENDER CURE</span></div></div></div><div class="phase-caption" aria-live="polite"></div><div class="opening-controls"><button id="replay" type="button">↺ Replay</button><button id="skip" type="button">Skip opening →</button><button id="workspace-link" type="button">Open exception workspace ↗</button></div><div class="timebar"><div></div></div></section>
<section id="landing" class="landing composition" aria-label="Landing page hero"><div class="section-kicker">LANDING / HERO COMPOSITION</div><div class="landing-layout"><div><p class="eyebrow">GOVERNED POST-APPLICATION CLOSING</p><h2>Every exception has<br>a source. Every release<br>has an owner.</h2><p>Coordinate lender, title, insurance and compliance around the same evidence. Deterministic checks surface differences before a closing can advance.</p><a class="text-link" href="#workspace">Examine the held file ↗</a></div><div class="landing-card"><span>FILE M-495 / HELD</span><div class="card-amount">$615.00</div><p>LENDER CURE REQUIRED</p><div class="mini-rule"></div><p>BOX A / +$495.00<br>10% BUCKET / +$120.00<br>FINANCE CHARGE / −$495.00</p><small>BINDING ACTION REQUIRES HUMAN APPROVAL</small></div></div></section>
<section id="workspace" class="workspace composition" aria-label="Closing exception workspace"><div class="section-kicker">CLOSING EXCEPTION / WORKSPACE COMPOSITION</div><div class="workspace-head"><div><p class="eyebrow">FILE M-495 / SYNTHETIC DEMONSTRATION</p><h2>Release held for review.</h2></div><span class="hold-badge">● HUMAN APPROVAL REQUIRED</span></div><div class="workspace-grid"><article class="panel"><h3>Loan Estimate → Closing Disclosure</h3><div class="data-row"><span>Box A · Admin / compliance fee</span><strong>$0.00 → $495.00</strong></div><div class="data-row"><span>Zero-tolerance breach</span><strong>+$495.00</strong></div><div class="data-row"><span>10% bucket excess</span><strong>+$120.00</strong></div><div class="data-row total"><span>Total lender cure</span><strong>$615.00</strong></div></article><article class="panel"><h3>Independent findings</h3><div class="data-row"><span>Finance charge understatement</span><strong>$495.00</strong></div><div class="data-row"><span>Evidence state</span><strong>Source lines linked</strong></div><div class="data-row"><span>Release state</span><strong>HELD</strong></div><button id="provenance" type="button" aria-expanded="false">View source provenance ↓</button><div class="drawer" hidden><p>LE: Box A admin/compliance fee $0.00. CD: same line $495.00. Separately computed finance charge difference: $495.00. Synthetic fixture only.</p><p>Regression fixture retained separately: title fee $1,261.00 → $800.00.</p></div></article><aside class="panel review"><h3>Human decision</h3><p>Automated checks may prepare a review. They cannot issue a binding cure or release this file.</p><button id="review" type="button">Request human approval</button><p class="review-state" role="status">No request submitted.</p><small>Study interaction only; no external action.</small></aside></div></section><footer>STAGE A–D VISUAL STUDY · SYNTHETIC DATA · NO REAL MORTGAGE TRANSACTION OR CERTIFIED REGULATORY IMPLEMENTATION</footer></main>`;

const opening=document.querySelector('#opening');
const caption=document.querySelector('.phase-caption');
let raf=0,start=0;
const fixed=params.get('frame');
function setProgress(p) {
  p=Math.max(0,Math.min(1,p)); opening.style.setProperty('--progress',p);
  const phase=p<.26?'initial':p<.72?'climax':'settled';
  opening.dataset.phase=phase;
  caption.textContent=({initial:'01 / SOURCE DOCUMENT ENTERS',climax:'02 / $495 DISCREPANCY ISOLATED',settled:'03 / $615 CURE HELD · HUMAN APPROVAL REQUIRED'})[phase];
  document.documentElement.dataset.progress=p.toFixed(3);
}
function tick(now){ if(!start)start=now; const p=(now-start)/duration;setProgress(p);if(p<1)raf=requestAnimationFrame(tick); }
function replay(){cancelAnimationFrame(raf);start=0;setProgress(0);raf=requestAnimationFrame(tick);}
document.querySelector('#replay').onclick=replay;
document.querySelector('#skip').onclick=()=>{cancelAnimationFrame(raf);setProgress(1);document.querySelector('#landing').scrollIntoView({behavior:reduced?'instant':'smooth'});};
document.querySelector('#workspace-link').onclick=()=>document.querySelector('#workspace').scrollIntoView({behavior:reduced?'instant':'smooth'});
document.querySelector('#provenance').onclick=e=>{const drawer=document.querySelector('.drawer');drawer.hidden=!drawer.hidden;e.currentTarget.setAttribute('aria-expanded',String(!drawer.hidden));};
document.querySelector('#review').onclick=()=>{document.querySelector('.review-state').textContent='Review requested in this synthetic study. Release remains HELD.';};
if(reduced){setProgress(1);opening.classList.add('reduced');}
else if(fixed){setProgress({initial:0,climax:.52,settled:1}[fixed]??1);}
else replay();
