// The simulated peer organizations' own agent sites, each on its own origin
// (tools/serve_peers.py). A peer identity in this workspace can open its site and hand it
// that identity's credential, so the site acts on the control plane as that organization.
// Nothing else crosses: no lender token, no model key, no loan data.

export const PEER_SITES = {
  insurance_peer: { name: "Harborline Insurance", origin: "http://localhost:8082", network: "hazard_insurance_desk" },
  title_peer: { name: "Keystone Title & Escrow", origin: "http://[::1]:8083", network: "title_escrow_desk" },
};

/**
 * Open the active peer identity's own site and hand it that identity's credential once.
 *
 * The site asks first, from its exact origin, from the window opened here, for the same
 * role. Anything else is ignored, and the offer lapses after 30 seconds.
 *
 * :param identity: The active workspace identity; must be a peer role in PEER_SITES.
 * :param expiresAt: When the sandbox session, and so the credential, expires.
 * :return: A promise of true once handed over, false if the site never asked.
 */
export function openPeerSite(identity, expiresAt) {
  const site = PEER_SITES[identity?.role];
  if (!site || !identity.token) return Promise.resolve(false);
  const win = window.open(`${site.origin}/?handoff=1`, `peer-${identity.role}`);
  if (!win) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), 30000);
    function finish(ok) {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(ok);
    }
    function onMessage(event) {
      if (event.origin !== site.origin || event.source !== win) return;
      if (event.data?.type !== "mortgage-peer-handoff-ready" || event.data.role !== identity.role) return;
      win.postMessage({ type: "mortgage-peer-credential", token: identity.token, expires_at: expiresAt }, site.origin);
      finish(true);
    }
    window.addEventListener("message", onMessage);
  });
}
