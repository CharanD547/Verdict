/* Deployment configuration.
 *
 * Leave apiOrigin empty when the API serves this site (the reference server
 * does: /v1 on the same origin). Point it at the API's origin when the static
 * product is hosted separately; the HTTP-only session cookie is then sent with
 * credentials: "include".
 *
 * This file contains no secret. It is safe to edit per environment.
 */
window.VERDICT_CONFIG = {
  apiOrigin: "",
  // Optional URL of the separate synthetic workspace for local previews.
  demoWorkspaceUrl: "",
};
