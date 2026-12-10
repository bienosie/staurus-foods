// Staff-only review. Applicant text is never HTML or an automatic qualification.
export function mountApplications({ api, run, refreshAccess, editor, notify }) {
  const $ = (id) => document.getElementById(id),
    root = $("applications-pane");
  const node = (tag, text) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  let generation = 0,
    rows = [],
    selected = null,
    offset = 0,
    picked = null;
  root.innerHTML = `<div class="toolbar"><h2>Supplier applications</h2><button id="applications-refresh" class="secondary">Refresh applications</button></div>
    <p>These are self-declared details. Establish contact and check identity before creating a supplier for review. This does not qualify a business or verify stock.</p>
    <label>Search loaded applications<input id="applications-search" type="search"></label>
    <p id="applications-summary"></p><div id="applications-list"></div><button id="applications-more" class="secondary" hidden>Load older applications</button>
    <section id="application-detail" class="card" hidden><h3 id="application-title"></h3><p id="application-facts" class="prewrap"></p><div id="application-history"></div>
    <form id="application-review" data-editor><h3>Record staff review</h3>
    <label>Review state<select name="status"><option value="contacting">Contacting</option><option value="awaiting_details">Awaiting details</option><option value="closed">Closed</option></select></label>
    <label>Checks and review notes<textarea name="note" maxlength="2000" required></textarea></label>
    <label>Next action<input name="next_action" maxlength="2000" required></label>
    <label>Follow-up date and time<input name="next_action_at" type="datetime-local" required></label>
    <button type="submit">Save application review</button></form>
    <section id="application-convert" data-editor><h3>Create supplier for review</h3>
    <p>First save a contact review. Check existing companies and choose deliberately. If a supplier already exists, close this application with its reference in the review notes.</p>
    <button id="application-lookup" type="button" class="secondary">Check existing companies</button><div id="application-candidates"></div>
    <label class="check"><input id="application-confirm" type="checkbox">I have checked business identity and established contact. Create an unqualified supplier using the recorded next action.</label>
    <button id="application-create" type="button">Create supplier for review</button></section></section>`;
  function permissions() {
    if (!editor()) {
      picked = null;
      $("application-confirm").checked = false;
      $("application-review").reset();
      $("application-candidates").replaceChildren();
    }
    root
      .querySelectorAll("[data-editor]")
      .forEach(
        (n) => (n.hidden = !editor() || selected?.status === "converted"),
      );
    $("application-create").disabled =
      !editor() ||
      !selected ||
      !["contacting", "awaiting_details"].includes(selected.status) ||
      !picked;
  }
  function clearDetail() {
    selected = null;
    picked = null;
    $("application-detail").hidden = true;
    for (const id of [
      "application-title",
      "application-facts",
      "application-history",
      "application-candidates",
    ])
      $(id).replaceChildren();
    $("application-review").reset();
    $("application-confirm").checked = false;
  }
  function reset() {
    generation++;
    rows = [];
    offset = 0;
    clearDetail();
    $("applications-list").replaceChildren();
    $("applications-summary").textContent = "";
    $("applications-search").value = "";
  }
  function render() {
    const q = $("applications-search").value.trim().toLowerCase();
    const shown = rows.filter((r) =>
      [
        r.payload.company,
        r.payload.contact_name,
        r.payload.email,
        r.payload.telephone,
        r.payload.commodity,
        r.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
    $("applications-summary").textContent =
      `${shown.length} shown from ${rows.length} loaded applications. Counts and search cover loaded records only.`;
    $("applications-list").replaceChildren();
    for (const r of shown) {
      const box = node("article");
      box.className = "record";
      box.append(
        node("h3", r.payload.company),
        node(
          "p",
          `${r.payload.commodity} · ${r.status} · ${r.next_action} · ${new Date(r.next_action_at).toLocaleString("en-GB")}`,
        ),
      );
      const b = node("button", "Review application");
      b.className = "secondary";
      b.addEventListener("click", () => run(b, () => open(r.id)));
      box.append(b);
      $("applications-list").append(box);
    }
  }
  async function load(append = false) {
    const g = ++generation;
    if (!(await refreshAccess()) || g !== generation) return;
    const page = append ? offset : 0;
    const data = await api.request(
      `/rest/v1/sf_supplier_applications?select=*&order=created_at.desc,id.desc&limit=100&offset=${page}`,
    );
    if (g !== generation) return;
    rows = append ? [...rows, ...data] : data;
    offset = page + data.length;
    clearDetail();
    render();
    $("applications-more").hidden = data.length < 100;
  }
  async function open(id) {
    const g = ++generation;
    if (!(await refreshAccess()) || g !== generation) return;
    const [data, history] = await Promise.all([
      api.request(
        `/rest/v1/sf_supplier_applications?id=eq.${encodeURIComponent(id)}&select=*`,
      ),
      api.request(
        `/rest/v1/sf_supplier_application_history?application_id=eq.${encodeURIComponent(id)}&select=*&order=version.desc&limit=100`,
      ),
    ]);
    if (g !== generation) return;
    clearDetail();
    selected = data[0];
    if (!selected)
      throw new Error("Application unavailable. Refresh the queue.");
    const p = selected.payload;
    $("application-title").textContent = p.company;
    $("application-facts").textContent = [
      `Reference: ${selected.request_id}`,
      `State: ${selected.status}`,
      `Contact: ${p.contact_name} (${p.contact_role})`,
      `Email: ${p.email || "Not provided"} · Telephone/WhatsApp: ${p.telephone || "Not provided"}`,
      `Country: ${p.country} · Supplier type: ${p.supplier_type}`,
      `Sourcing: ${p.sourcing_locations}`,
      `Commodity: ${p.commodity}`,
      `Self-declared quantity: ${p.quantity}`,
      `Self-declared availability: ${p.availability}`,
      `Source: ${p.source} · Campaign: ${JSON.stringify(p.utm)}`,
      `Permission: ${p.contact_permission} · Notice: ${p.privacy_version}`,
      `Received: ${new Date(selected.created_at).toLocaleString("en-GB")}`,
      selected.supplier_id ? `Supplier reference: ${selected.supplier_id}` : "",
    ].join("\n");
    $("application-history").append(
      node("h4", "Review history (most recent 100)"),
    );
    for (const h of history)
      $("application-history").append(
        node(
          "p",
          `Version ${h.version} · ${new Date(h.created_at).toLocaleString("en-GB")} · ${h.snapshot.status} · ${h.snapshot.review_note || "Application received"} · Reviewer: ${h.actor_id || "Server intake"}`,
        ),
      );
    const f = $("application-review");
    f.elements.status.value = [
      "contacting",
      "awaiting_details",
      "closed",
    ].includes(selected.status)
      ? selected.status
      : "contacting";
    f.elements.note.value = selected.review_note;
    f.elements.next_action.value = selected.next_action;
    const d = new Date(selected.next_action_at);
    f.elements.next_action_at.value = new Date(
      d - d.getTimezoneOffset() * 60000,
    )
      .toISOString()
      .slice(0, 16);
    $("application-detail").hidden = false;
    permissions();
  }
  $("application-review").addEventListener("submit", (e) => {
    e.preventDefault();
    const b = e.submitter || e.target.querySelector("button");
    if (b.disabled) return;
    run(b, async () => {
      const g = generation,
        id = selected?.id;
      if (
        !id ||
        !e.target.reportValidity() ||
        !(await refreshAccess()) ||
        !editor() ||
        g !== generation
      )
        return;
      const f = e.target.elements;
      await api.rpc("sf_review_supplier_application", {
        p_id: id,
        p_version: selected.version,
        p_status: f.status.value,
        p_note: f.note.value,
        p_next_action: f.next_action.value,
        p_next_action_at: new Date(f.next_action_at.value).toISOString(),
      });
      if (g !== generation) return;
      await load();
      if (g + 1 !== generation) return;
      await open(id);
      notify(
        "Application review recorded. No supplier qualification has been granted.",
      );
    });
  });
  $("application-lookup").addEventListener("click", () =>
    run($("application-lookup"), async () => {
      const g = generation;
      if (
        !selected ||
        !(await refreshAccess()) ||
        !editor() ||
        g !== generation
      )
        return;
      const found = await api.rpc("sf_find_supplier_organisations", {
        p_search: selected.payload.company.slice(0, 200),
      });
      if (g !== generation) return;
      picked = null;
      $("application-candidates").replaceChildren(
        node(
          "p",
          "Similar names are not proof of the same business. Check these matches.",
        ),
      );
      const choose = (id, text) => {
        const b = node("button", text);
        b.type = "button";
        b.className = "secondary";
        b.addEventListener("click", () => {
          picked = { id };
          $("application-candidates").append(node("p", `Selected: ${text}`));
          permissions();
        });
        $("application-candidates").append(b);
      };
      choose(null, "Create a distinct company identity");
      for (const org of found) {
        if (org.supplier_id)
          $("application-candidates").append(
            node(
              "p",
              `${org.legal_name} · ${org.country} · Existing supplier ${org.supplier_id}. Reconcile and close this application if it is the same business.`,
            ),
          );
        else if (
          org.legal_name === selected.payload.company &&
          org.country === selected.payload.country
        )
          choose(
            org.id,
            `Link existing company: ${org.legal_name} · ${org.country}`,
          );
        else
          $("application-candidates").append(
            node(
              "p",
              `${org.legal_name} · ${org.country} · Different submitted identity: reconcile before linking.`,
            ),
          );
      }
      permissions();
    }),
  );
  $("application-create").addEventListener("click", () =>
    run($("application-create"), async () => {
      const g = generation,
        id = selected?.id;
      if (!id || !(await refreshAccess()) || !editor() || g !== generation)
        return;
      if (!$("application-confirm").checked || !picked)
        throw new Error(
          "Confirm identity/contact checks and select the company identity first.",
        );
      const result = await api.rpc("sf_convert_supplier_application", {
        p_id: id,
        p_version: selected.version,
        p_organisation_id: picked.id,
        p_note: selected.review_note,
        p_next_action: selected.next_action,
        p_next_action_at: selected.next_action_at,
      });
      if (g !== generation) return;
      await load();
      if (g + 1 !== generation) return;
      await open(id);
      notify(
        `Unqualified supplier created: ${result}. Review offers and evidence in Supplier desk.`,
      );
    }),
  );
  $("applications-refresh").addEventListener("click", () =>
    run($("applications-refresh"), () => load()),
  );
  $("applications-more").addEventListener("click", () =>
    run($("applications-more"), () => load(true)),
  );
  $("applications-search").addEventListener("input", render);
  $("show-applications").addEventListener("click", () =>
    run($("show-applications"), async () => {
      root.hidden = false;
      $("buyer-pane").hidden = true;
      $("supplier-pane").hidden = true;
      for (const id of ["show-buyers", "show-suppliers", "show-buyer-applications", "show-tasks"])
        $(id).setAttribute("aria-pressed", "false");
      $("show-applications").setAttribute("aria-pressed", "true");
      await load();
    }),
  );
  for (const id of ["show-buyers", "show-suppliers", "show-buyer-applications", "show-tasks"])
    $(id).addEventListener("click", () => {
      generation++;
      clearDetail();
      root.hidden = true;
      $("show-applications").setAttribute("aria-pressed", "false");
    });
  return {reset,permissions,taskContext:()=>selected?{subject_type:'supplier_application',subject_id:selected.id,label:selected.payload.company}:null};
}
