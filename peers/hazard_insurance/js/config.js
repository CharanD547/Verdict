// Harborline Insurance: a SIMULATED hazard insurer for the synthetic closing sandbox.
// It is a separate site on its own origin. It holds its own synthetic policy records and
// acts on the lender's control plane only under its own insurer identity.
export const SITE = {
  name: "Harborline Insurance",
  tagline: "Simulated hazard insurer · synthetic sandbox",
  network: "hazard_insurance_desk",
  role: "insurance_peer",
  taskKind: "INSURANCE_BINDER",
  identityBase: "insurer-ivy",
  storageKey: "harborline.peer.session.v1",
  // The lender's control plane (API) and workspace, as exact origins.
  apiBase: "http://127.0.0.1:8010",
  lenderOrigin: "http://127.0.0.1:8010",
};
