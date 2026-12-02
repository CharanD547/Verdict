(() => {
  const BEATS = [
    {
      clip: '01_Converge (0.0s–2.2s)',
      img: '../../../artwork-v4/direction-a/hero-desktop-clean.png',
      caption: 'Beat 01 · 01_Converge: Three radial evidence pods (Lender CD, Title, Hazard) slide along lapped chrome rails.',
      nodes: 'Pod_01_LenderCD, Pod_02_TitleEscrow, Pod_03_HazardIns',
      camera: 'Hero 48mm orbit (6.8, -8.4, 5.2) -> (5.4, -7.2, 4.4)',
      narrative: 'Counterparty evidence converges cleanly into quarantined ingress channels without crossing into disbursement.'
    },
    {
      clip: '02_Align_Check (2.2s–4.4s)',
      img: '../../../artwork-v4/direction-a/hero-desktop-clean.png',
      caption: 'Beat 02 · 02_Align_Check: Brass 32-tooth Gear_ToleranceIndex indexes $495 Box A + $120 10% excess + sep. $495 FC.',
      nodes: 'Ring_ArbiterAperture, Gear_ToleranceIndex (-42° Z)',
      camera: 'Overhead diagonal zoom onto chamfered brass teeth',
      narrative: 'Deterministic arbiter separates zero-tolerance & 10% cure ($615.00) from APR finance charge delta (7.1163% -> 7.1288%).'
    },
    {
      clip: '03_Arrest_Drop (4.4s–6.2s)',
      img: '../../../artwork-v5.1/direction-b/macro-01-policy-gate.png',
      caption: 'Beat 03 · 03_Arrest_Drop: Anodized crimson Bar_PolicyArrestor drops onto datum stop holding release open.',
      nodes: 'Bar_PolicyArrestor, Wafer_OpticalStop, Deadbolt_FundingLock',
      camera: 'Tight macro (6.15, -5.25, 5.35) · f/2.8 shallow focus',
      narrative: 'Deep ruby-crimson anodized arrestor physically halts closing progression; Deadbolt_FundingLock remains disconnected.'
    },
    {
      clip: '04_Human_Gate_Hold (6.2s–8.0s)',
      img: '../../../artwork-v4/direction-a/hero-desktop-clean.png',
      caption: 'Beat 04 · 04_Human_Gate_Hold: Instrument settles right-of-frame into interactive Calibrated Ledger workspace.',
      nodes: 'Chamber_HumanGate, Deadbolt_FundingLock (air-gap open)',
      camera: 'Settle onto 1440x900 shift_x=-0.16 studio composition',
      narrative: 'Hands control seamlessly to independent human authorization; funding stays NEVER AVAILABLE.'
    }
  ];

  const LOANS = {
    'M-495': {
      title: 'Parcel M-495 · TRID Tolerance & APR Exception',
      gateStatus: 'PENDING HUMAN REVIEW',
      summary: '$615.00 cure held ($495.00 Box A + $120.00 10% excess); separate $495.00 FC (APR 7.1163% → 7.1288%).',
      rows: [
        ['03 · Admin / compliance (Box A · 0%)', '$0.00', '$495.00', '+$495.00 cure'],
        ['04 · Title & recording (10% cap $2,860)', '$2,600.00', '$2,980.00', '+$120.00 cure'],
        ['Separate FC understatement', '7.1163% APR', '7.1288% APR', '$495.00 separate']
      ]
    },
    'M-512': {
      title: 'Parcel M-512 · Upstream Evidence Collection',
      gateStatus: 'COLLECTING (LOCKED)',
      summary: '$0.00 tolerance cure; awaiting Title CPL endorsement and Hazard renewal declarations.',
      rows: [
        ['01 · Origination charge (Box A · 0%)', '$1,250.00', '$1,250.00', '$0.00'],
        ['02 · Title & closing letter (10% cap)', '$1,950.00', '$2,040.00', '$0.00 (within cap)'],
        ['03 · Hazard 12-mo policy', '$1,280.00', '$1,280.00', 'Collecting']
      ]
    },
    'M-488': {
      title: 'Parcel M-488 · Review-Ready Verification',
      gateStatus: 'REVIEW-READY (SIGN-OFF PENDING)',
      summary: 'All tolerances clear ($0.00 cure) and all upstream evidence READY for human disposition.',
      rows: [
        ['01 · Origination charge (Box A · 0%)', '$1,400.00', '$1,400.00', '$0.00'],
        ['02 · Appraisal & credit', '$650.00', '$650.00', '$0.00'],
        ['03 · Title & recording (10% cap)', '$2,100.00', '$2,185.00', '$0.00']
      ]
    }
  };

  let activeLoan = 'M-495';
  let parchment = false;

  const beatButtons = Array.from(document.querySelectorAll('.beat-btn'));
  const beatImg = document.getElementById('beatMacroImg');
  const beatCap = document.getElementById('beatCaption');
  const beatDetails = document.getElementById('beatDetails');

  function renderBeat(idx) {
    const b = BEATS[idx] || BEATS[0];
    beatButtons.forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
      btn.setAttribute('aria-selected', i === idx ? 'true' : 'false');
    });
    beatImg.src = b.img;
    beatCap.textContent = b.caption;
    beatDetails.innerHTML = `
      <div class="spec-kv"><span>GLB Clip &amp; Window</span><strong>${b.clip}</strong></div>
      <div class="spec-kv"><span>Named Mesh Nodes</span><span>${b.nodes}</span></div>
      <div class="spec-kv"><span>Camera Rig</span><span>${b.camera}</span></div>
      <p style="font-size:13.5px;color:#d2dbe6;">${b.narrative}</p>
    `;
  }

  const loanBtns = Array.from(document.querySelectorAll('.loan-btn'));
  const loanTitle = document.getElementById('loanTitle');
  const ledgerBody = document.getElementById('ledgerBody');
  const gatePill = document.getElementById('gateStatusPill');
  const gateSummary = document.getElementById('gateSummary');
  const parchBtn = document.getElementById('toggleParchmentBtn');
  const attestCheck = document.getElementById('previewAttest');
  const approveBtn = document.getElementById('previewApprove');

  function renderLedger() {
    const data = LOANS[activeLoan];
    loanBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.loan === activeLoan));
    loanTitle.textContent = data.title;
    gatePill.textContent = data.gateStatus;
    gatePill.classList.remove('ok');
    gateSummary.textContent = data.summary;
    attestCheck.checked = false;
    approveBtn.disabled = true;

    const rowsHtml = data.rows
      .map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td><strong>${r[3]}</strong></td></tr>`)
      .join('');
    ledgerBody.innerHTML = `
      <table class="ledger-table ${parchment ? 'parchment' : ''}">
        <thead><tr><th>Fee Line</th><th>Committed</th><th>Proposed</th><th>Status / Cure</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  beatButtons.forEach((btn, idx) => btn.addEventListener('click', () => renderBeat(idx)));
  loanBtns.forEach((btn) => btn.addEventListener('click', () => {
    activeLoan = btn.dataset.loan;
    renderLedger();
  }));
  parchBtn.addEventListener('click', () => {
    parchment = !parchment;
    parchBtn.setAttribute('aria-pressed', parchment ? 'true' : 'false');
    renderLedger();
  });
  attestCheck.addEventListener('change', () => {
    approveBtn.disabled = !attestCheck.checked;
  });
  approveBtn.addEventListener('click', () => {
    gatePill.textContent = 'APPROVED FOR RE-DISCLOSURE (SYNTHETIC · NO FUNDING)';
    gatePill.classList.add('ok');
  });

  renderBeat(0);
  renderLedger();
})();
