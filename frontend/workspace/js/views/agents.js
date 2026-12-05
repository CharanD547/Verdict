import { h, mount } from "../dom.js";
import { Freshness, errorState, loading } from "../states.js";
import { runDetail, runsTable } from "./agentruns.js";

export async function render({ api, me, outlet, params, onCleanup, go }) {
  const body = h("div", { class: "stack" });
  const fresh = new Freshness({ maxAgeSec: 30, onRefresh: () => refresh() });
  onCleanup(() => fresh.destroy());
  mount(outlet, h("div", { class: "page" },
    h("div", { class: "page-head" },
      h("div", {}, h("p", { class: "eyebrow" }, "Agents"), h("h1", {}, params[0] ? "Agent run" : "Agent runs"),
        h("p", { class: "lede-sm" }, "Durable records of each human-authorized agent run: lifecycle state, budget, approved capabilities and every tool call the server executed.")),
      fresh.el),
    params[0] ? h("nav", { class: "crumbs" }, h("a", { href: "#/agents" }, "All runs")) : null,
    body));

  async function refresh() {
    if (!body.childElementCount) mount(body, loading("Loading agent runs"));
    try {
      if (params[0]) {
        const run = await api.agentRun(params[0]);
        mount(body, runDetail(api, me, run, { onChanged: refresh }));
      } else {
        const { items } = await api.agentRuns();
        mount(body, runsTable(items, { empty: me.peer ? "No agent runs for your organization yet." : "No agent runs yet. Authorize one from a loan's Agents tab." }));
      }
      fresh.touch();
    } catch (err) { mount(body, errorState(err, refresh)); }
  }
  const timer = setInterval(refresh, 5000);
  onCleanup(() => clearInterval(timer));
  await refresh();
}
