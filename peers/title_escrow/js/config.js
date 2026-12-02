// Keystone Title & Escrow: a SIMULATED title and settlement company for the synthetic
// closing sandbox. It is a separate site on its own origin. It holds its own synthetic
// fee invoices and acts on the lender's control plane only under its own title identity.
export const SITE = {
  name: "Keystone Title & Escrow",
  tagline: "Simulated title and settlement company · synthetic sandbox",
  network: "title_escrow_desk",
  role: "title_peer",
  taskKind: "TITLE_FEE_REVISION",
  identityBase: "title-tom",
  storageKey: "keystone.peer.session.v1",
  apiBase: "http://127.0.0.1:8010",
  lenderOrigin: "http://127.0.0.1:8010",
};
