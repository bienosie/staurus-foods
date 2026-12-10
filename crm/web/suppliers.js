// Private manual Supplier desk. No public intake, file uploads or outbound messages.
const label = (value) =>
  String(value)
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
const day = (value) => (value ? String(value).slice(0, 10) : "Not recorded");
const local = (value) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
const element = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const choices = (node, items) => {
  node.replaceChildren();
  for (const item of items) {
    const [value, title] = Array.isArray(item) ? item : [item, label(item)];
    const o = element("option", title);
    o.value = value;
    node.append(o);
  }
};
const types = ["producer", "aggregator", "processor", "exporter", "other"];
const statuses = [
  "submitted",
  "under_review",
  "evidence_requested",
  "qualified",
  "suspended",
  "rejected",
];
const products = [
  "Dried hibiscus flowers",
  "Sesame seeds",
  "Soya beans",
  "Raw cashew nuts",
  "Cocoa beans",
  "Shea butter",
  "Other dry agricultural commodity",
];
// Field builders use static definitions; supplier-controlled content is always text.
function field(
  form,
  name,
  title,
  { type = "text", required = false, values, max = 2000, min, step } = {},
) {
  const wrap = element("label", title),
    input = element(
      values ? "select" : type === "textarea" ? "textarea" : "input",
    );
  input.name = name;
  input.required = required;
  if (values) choices(input, values);
  else if (type !== "textarea") input.type = type;
  if (!values) input.maxLength = max;
  if (min !== undefined) input.min = min;
  if (step) input.step = step;
  wrap.append(input);
  form.append(wrap);
  return input;
}
function button(text, fn, cls = "secondary") {
  const b = element("button", text, cls);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}
function formBlock(parent, id, title) {
  const section = element("section");
  section.append(element("h3", title));
  const form = element("form");
  form.id = id;
  form.dataset.editor = "";
  section.append(form);
  parent.append(section);
  return form;
}
function submit(form, text) {
  const b = element("button", text);
  b.type = "submit";
  const error = element("p");
  error.dataset.formError = "";
  error.setAttribute("role", "alert");
  form.append(b, error);
}
function fill(form, record) {
  for (const input of form.elements) {
    if (input.name) input.value = record[input.name] ?? "";
  }
}
const values = (form) => Object.fromEntries(new FormData(form));
const finiteFields = new Set([
  "available_quantity",
  "capacity_quantity",
  "moq",
  "lead_time_days",
  "price",
]);
export function evidenceState(
  e,
  today = new Date().toISOString().slice(0, 10),
) {
  if (e.expires_on && day(e.expires_on) < today) return "Expired";
  if (e.outcome === "contradicted") return "Contradicted";
  if (e.evidence_level === "self_declared")
    return "Self-declared, not independently checked";
  return e.outcome === "supported"
    ? "Supported within stated scope"
    : "Needs clarification";
}
export function mountSupplierDesk({ api, run, refreshAccess, editor, notify }) {
  const $ = (id) => document.getElementById(id),
    root = $("supplier-pane");
  let generation = 0,
    detailGeneration = 0,
    lookupGeneration = 0,
    rows = [],
    selected = null,
    offers = [],
    evidence = [],
    offset = 0,
    requestId = null,
    editingOffer = null,
    editingEvidence = null;
  root.innerHTML = `<div class="toolbar"><div><p class="eyebrow">SUPPLY AND EVIDENCE</p><h2>Supplier desk</h2></div><div class="actions"><button id="supplier-refresh" class="secondary">Refresh suppliers</button><button id="supplier-new" data-editor>Record supplier</button></div></div>
    <p>Build a usable supply base, one evidenced offer at a time. A supplier's qualification applies only to its recorded scope.</p>
    <div class="filters"><label>Search loaded companies, contacts or sourcing locations<input id="supplier-search" type="search"></label><label>Review state<select id="supplier-status"></select></label></div>
    <p id="supplier-summary" class="small"></p><div id="supplier-list" class="supplier-list"></div><button id="supplier-more" class="secondary" hidden>Load older suppliers</button>
    <section id="supplier-detail" class="card" hidden><div class="toolbar"><h2 id="supplier-title"></h2><button id="supplier-close" class="secondary">Close supplier</button></div><p id="supplier-meta" class="prewrap"></p><p id="supplier-scope" class="prewrap"></p><div id="supplier-review-root"></div>
    <h3>Offers and lots</h3><p class="small">Unknown stock stays unknown. Capacity is not stock available now. Prices are indicative and are not buyer quotations.</p><div id="supplier-offers"></div><button id="supplier-add-offer" data-editor>Add offer or lot</button>
    <h3>Evidence</h3><p class="small">Record a controlled reference, reviewer outcome and limits. Uploads are not enabled. Company evidence never verifies a lot automatically.</p><div id="supplier-evidence"></div><button id="supplier-add-evidence" data-editor>Record evidence</button>
    <h3>Change history</h3><p class="small">Most recent 100 changes. Each entry preserves the version at that time.</p><div id="supplier-history"></div></section>`;
  choices($("supplier-status"), [
    ["", "All states"],
    ...statuses,
    "review_required",
  ]);
  function dialog(id, title) {
    const d = element("dialog");
    d.id = id;
    const f = element("form");
    f.id = id + "-form";
    const top = element("div", undefined, "toolbar");
    top.append(
      element("h2", title),
      button("Cancel", () => d.close()),
    );
    f.append(top);
    d.append(f);
    root.append(d);
    return f;
  }
  const create = dialog("supplier-create", "Record supplier");
  create.append(
    element(
      "p",
      "Check for an existing company first. Linking is a staff decision. No bank details, identity documents or marketing subscription are collected.",
      "small",
    ),
  );
  const lookup = element("div", undefined, "pair");
  const lookupInput = field(
    lookup,
    "identity_search",
    "Find company or contact email",
    { max: 200 },
  );
  lookupInput.id = "supplier-identity-search";
  const lookupButton = button("Check existing companies", () =>
    run(lookupButton, findIdentity),
  );
  lookup.append(lookupButton);
  create.append(lookup);
  const candidates = element("div");
  candidates.id = "supplier-candidates";
  create.append(candidates);
  const orgId = field(
    create,
    "organisation_id",
    "Linked organisation reference",
    { type: "hidden" },
  );
  orgId.parentElement.hidden = true;
  const company = field(create, "company", "Company name", {
    required: true,
    max: 500,
  });
  const country = field(create, "country", "Company country", {
    required: true,
    max: 120,
  });
  create.append(
    button("Use a new company identity", () => {
      orgId.value = "";
      company.readOnly = false;
      country.readOnly = false;
      company.value = "";
      country.value = "";
      candidates.replaceChildren();
    }),
  );
  field(create, "contact_name", "Contact name", { required: true, max: 500 });
  field(create, "email", "Email (or provide telephone)", {
    type: "email",
    required: false,
    max: 254,
  });
  field(create, "telephone", "Telephone with country code (or provide email)", { max: 80 });
  field(create, "supplier_type", "Supplier type", {
    values: [["", "Select supplier type"], ...types],
    required: true,
  });
  field(create, "sourcing_locations", "Sourcing locations", {
    required: true,
    max: 1000,
  });
  field(
    create,
    "handling_notes",
    "Handling and storage information (optional)",
    { type: "textarea" },
  );
  field(create, "source", "Lead source", { required: true, max: 100 });
  field(create, "next_action", "Next action", { required: true });
  field(create, "next_action_at", "Follow-up date and time", {
    type: "datetime-local",
    required: true,
  });
  field(create, "contact_permission", "Permission recorded", {
    required: true,
    values: [
      ["", "Select permission"],
      [
        "application_follow_up",
        "Contact agreed to follow up this supplier application",
      ],
    ],
  });
  submit(create, "Save supplier application");
  const review = formBlock(
    $("supplier-review-root"),
    "supplier-review",
    "Qualification and next action",
  );
  field(review, "supplier_type", "Supplier type", {
    values: types,
    required: true,
  });
  field(review, "sourcing_locations", "Sourcing locations", {
    required: true,
    max: 1000,
  });
  field(review, "handling_notes", "Handling and storage notes", {
    type: "textarea",
  });
  field(review, "status", "Review state", { values: statuses, required: true });
  field(
    review,
    "qualification_scope",
    "Qualification scope (required when qualified)",
    { type: "textarea" },
  );
  field(review, "qualification_evidence_id", "Supporting supplier evidence", {
    values: [["", "Select current evidence"]],
  });
  field(review, "next_action", "Reason and next action", {
    type: "textarea",
    required: true,
  });
  field(review, "next_action_at", "Review or follow-up date and time", {
    type: "datetime-local",
    required: true,
  });
  submit(review, "Save review");
  const offerForm = dialog("supplier-offer", "Offer or lot");
  field(offerForm, "lot_reference", "Supplier lot or offer reference", {
    required: true,
    max: 200,
  });
  field(offerForm, "commodity", "Commodity", {
    required: true,
    values: [["", "Select commodity"], ...products],
  });
  field(offerForm, "grade", "Grade (unknown may be blank)", { max: 200 });
  field(offerForm, "specification", "Specification and measurement units", {
    type: "textarea",
    max: 6000,
  });
  field(offerForm, "quantity_unit", "Quantity unit", {
    required: true,
    values: [
      ["", "Select quantity unit"],
      ["kg", "Kilograms"],
      ["tonne", "Metric tonnes"],
    ],
  });
  for (const [name, title] of [
    ["available_quantity", "Available stock now (blank if unknown)"],
    ["capacity_quantity", "Ongoing sourcing capacity (blank if unknown)"],
    ["moq", "Minimum order quantity (optional)"],
  ])
    field(offerForm, name, title, {
      type: "number",
      min: name === "moq" ? 0.001 : 0,
      step: "0.001",
    });
  field(offerForm, "capacity_period", "Capacity period", {
    values: [["", "Not recorded"], "week", "month", "season", "year"],
  });
  field(offerForm, "available_from", "Available from", { type: "date" });
  field(offerForm, "available_until", "Availability valid until", {
    type: "date",
  });
  field(offerForm, "packaging", "Packaging", { max: 1000 });
  field(offerForm, "lead_time_days", "Lead time in days", {
    type: "number",
    min: 0,
    step: "1",
  });
  field(offerForm, "status", "Offer state", {
    values: ["indicative", "available", "withdrawn", "exhausted"],
    required: true,
  });
  offerForm.append(
    element(
      "p",
      "Leave all price fields blank if unknown. A recorded price needs currency, unit, Incoterm, named place and validity.",
      "small",
    ),
  );
  field(offerForm, "price", "Supplier price", {
    type: "number",
    min: 0.0001,
    step: "0.0001",
  });
  field(offerForm, "currency", "Currency, e.g. USD or NGN", { max: 3 });
  field(offerForm, "price_basis", "Price per", {
    values: [["", "Not recorded"], "kg", "tonne"],
  });
  field(offerForm, "incoterm", "Incoterm", {
    values: [
      ["", "Not recorded"],
      "EXW",
      "FCA",
      "FOB",
      "CFR",
      "CIF",
      "CPT",
      "CIP",
      "DAP",
      "DPU",
      "DDP",
    ],
  });
  field(offerForm, "named_place", "Named place or port", { max: 300 });
  field(offerForm, "quoted_on", "Supplier quote date", { type: "date" });
  field(offerForm, "valid_until", "Supplier price valid until", {
    type: "date",
  });
  submit(offerForm, "Save offer");
  const evidenceForm = dialog("supplier-proof", "Evidence record");
  field(evidenceForm, "offer_id", "Evidence applies to", {
    values: [["", "Supplier organisation"]],
  });
  field(
    evidenceForm,
    "assertion",
    "What assertion does this evidence support?",
    { type: "textarea", required: true },
  );
  field(evidenceForm, "evidence_level", "Evidence level", {
    values: [
      "self_declared",
      "document_seen",
      "issuer_confirmed",
      "physically_inspected",
    ],
    required: true,
  });
  field(
    evidenceForm,
    "source_reference",
    "Controlled source or document reference",
    { required: true, max: 1000 },
  );
  field(evidenceForm, "issued_on", "Issued on (if applicable)", {
    type: "date",
  });
  field(evidenceForm, "expires_on", "Expires on (if applicable)", {
    type: "date",
  });
  field(evidenceForm, "checked_on", "Checked on", {
    type: "date",
    required: true,
  });
  field(evidenceForm, "outcome", "Review outcome", {
    values: ["unclear", "supported", "contradicted"],
    required: true,
  });
  field(evidenceForm, "limits", "Limits and unresolved points", {
    type: "textarea",
    required: true,
  });
  submit(evidenceForm, "Save evidence");
  const allDialogs = ["supplier-create", "supplier-offer", "supplier-proof"];
  function permissions() {
    root
      .querySelectorAll("[data-editor]")
      .forEach((n) => (n.hidden = !editor()));
    if (!editor()) allDialogs.forEach((id) => $(id).close());
  }
  function clearDetail() {
    detailGeneration++;
    root
      .querySelectorAll("[data-form-error]")
      .forEach((n) => (n.textContent = ""));
    selected = null;
    offers = [];
    evidence = [];
    editingOffer = null;
    editingEvidence = null;
    $("supplier-detail").hidden = true;
    for (const id of [
      "supplier-title",
      "supplier-meta",
      "supplier-scope",
      "supplier-offers",
      "supplier-evidence",
      "supplier-history",
    ])
      $(id).replaceChildren();
    review.reset();
    offerForm.reset();
    evidenceForm.reset();
    choices(review.elements.qualification_evidence_id, [
      ["", "Select current evidence"],
    ]);
    choices(evidenceForm.elements.offer_id, [["", "Supplier organisation"]]);
    allDialogs.forEach((id) => $(id).close());
  }
  function reset() {
    generation++;
    lookupGeneration++;
    rows = [];
    offset = 0;
    requestId = null;
    clearDetail();
    create.reset();
    orgId.value = "";
    company.readOnly = false;
    country.readOnly = false;
    candidates.replaceChildren();
    $("supplier-list").replaceChildren();
    $("supplier-summary").textContent = "";
    $("supplier-search").value = "";
    $("supplier-status").value = "";
    root.hidden = true;
    $("buyer-pane").hidden = false;
    $("show-buyers").setAttribute("aria-pressed", "true");
    $("show-suppliers").setAttribute("aria-pressed", "false");
  }
  async function checked() {
    return await refreshAccess();
  }
  async function load(append = false) {
    const g = ++generation;
    clearDetail();
    if (!(await checked())) return;
    const start = append ? offset : 0;
    const data = await api.request(
      `/rest/v1/sf_supplier_directory?order=created_at.desc,id.desc&limit=100&offset=${start}`,
    );
    if (g !== generation) return;
    rows = append ? [...rows, ...data] : data;
    offset = start + data.length;
    $("supplier-more").hidden = data.length < 100;
    render();
  }
  function render() {
    const search = $("supplier-search").value.toLowerCase(),
      status = $("supplier-status").value;
    const shown = rows.filter(
      (r) =>
        (!status || r.effective_status === status) &&
        [r.legal_name, r.contact_name, r.business_email, r.sourcing_locations]
          .join(" ")
          .toLowerCase()
          .includes(search),
    );
    $("supplier-summary").textContent =
      `${shown.length} shown from ${rows.length} loaded suppliers. Search and counts cover loaded records only.`;
    $("supplier-list").replaceChildren();
    if (!shown.length)
      $("supplier-list").append(
        element(
          "p",
          "No suppliers match. Record a supplier application or change the filters.",
        ),
      );
    for (const r of shown) {
      const card = element("article", undefined, "card");
      card.append(
        element("h3", r.legal_name),
        element(
          "p",
          `${r.country} · ${label(r.supplier_type)} · ${label(r.effective_status)}`,
        ),
        element(
          "p",
          `${r.sourcing_locations}\nNext: ${r.next_action}\nFollow-up: ${new Date(r.next_action_at).toLocaleString("en-GB")}`,
          "prewrap",
        ),
      );
      const b = button("Open supplier", () => run(b, () => open(r.id)));
      card.append(b);
      $("supplier-list").append(card);
    }
    permissions();
  }
  async function open(id) {
    clearDetail();
    const g = generation,
      d = detailGeneration;
    if (!(await checked())) return;
    const [sup, lotRows, proofRows, history] = await Promise.all([
      api.request(
        `/rest/v1/sf_supplier_directory?id=eq.${encodeURIComponent(id)}`,
      ),
      api.request(
        `/rest/v1/sf_supplier_offers?supplier_id=eq.${encodeURIComponent(id)}&order=created_at.desc,id.desc&limit=100`,
      ),
      api.request(
        `/rest/v1/sf_supplier_evidence?supplier_id=eq.${encodeURIComponent(id)}&order=created_at.desc,id.desc&limit=100`,
      ),
      api.request(
        `/rest/v1/sf_supplier_history?supplier_id=eq.${encodeURIComponent(id)}&order=created_at.desc,id.desc&limit=100`,
      ),
    ]);
    if (g !== generation || d !== detailGeneration) return;
    if (!sup.length)
      throw new Error("Supplier unavailable. Refresh your access.");
    selected = sup[0];
    offers = lotRows;
    evidence = proofRows;
    $("supplier-title").textContent = selected.legal_name;
    $("supplier-meta").textContent =
      `${selected.contact_name} · ${selected.business_email || "Email not provided"} · ${selected.telephone || "No telephone recorded"}\n${selected.country} · Source: ${selected.source}\n${label(selected.effective_status)} · Follow-up: ${new Date(selected.next_action_at).toLocaleString("en-GB")}`;
    $("supplier-scope").textContent = selected.qualification_scope
      ? `Recorded scope: ${selected.qualification_scope}${selected.effective_status === "review_required" ? "\nSupporting evidence changed or expired. Requalification required." : ""}`
      : "No qualification scope recorded. Registration is not verification.";
    choices(review.elements.qualification_evidence_id, [
      ["", "Select current evidence"],
      ...evidence
        .filter(
          (e) =>
            !e.offer_id && evidenceState(e) === "Supported within stated scope",
        )
        .map((e) => [e.id, e.assertion]),
    ]);
    fill(review, selected);
    review.elements.next_action_at.value = local(selected.next_action_at);
    renderOffers();
    renderEvidence();
    $("supplier-history").replaceChildren(
      ...history.map((h) => {
        const details = element("details");
        details.append(
          element(
            "summary",
            `${new Date(h.created_at).toLocaleString("en-GB")} · ${label(h.entity.replace("sf_supplier_", "").replace("sf_", ""))} · version ${h.version}`,
          ),
          element("pre", JSON.stringify(h.snapshot, null, 2), "prewrap"),
        );
        return details;
      }),
    );
    $("supplier-detail").hidden = false;
    permissions();
    $("supplier-detail").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function editOffer(item = null) {
    if (!editor() || !selected) return;
    editingOffer = item ? { ...item } : { id: crypto.randomUUID(), version: 0 };
    offerForm.reset();
    if (item) fill(offerForm, item);
    $("supplier-offer").showModal();
  }
  function editEvidence(item = null) {
    if (!editor() || !selected) return;
    editingEvidence = item
      ? { ...item }
      : { id: crypto.randomUUID(), version: 0 };
    evidenceForm.reset();
    choices(evidenceForm.elements.offer_id, [
      ["", "Supplier organisation"],
      ...offers.map((o) => [o.id, o.lot_reference]),
    ]);
    if (item) fill(evidenceForm, item);
    else
      evidenceForm.elements.checked_on.value = new Date()
        .toISOString()
        .slice(0, 10);
    $("supplier-proof").showModal();
  }
  function renderOffers() {
    const target = $("supplier-offers");
    target.replaceChildren(
      element("p", `${offers.length} offers loaded (maximum 100).`, "small"),
    );
    for (const o of offers) {
      const expired =
        o.available_until &&
        day(o.available_until) < new Date().toISOString().slice(0, 10);
      const card = element("article", undefined, "record");
      card.append(
        element("h4", `${o.lot_reference} · ${o.commodity}`),
        element(
          "p",
          `${label(o.status)}${expired ? " · Availability expired, reconfirm" : ""}\nAvailable now: ${o.available_quantity ?? "Unknown"} ${o.quantity_unit}\nCapacity: ${o.capacity_quantity ?? "Unknown"} ${o.quantity_unit}${o.capacity_period ? " / " + o.capacity_period : ""}\nMOQ: ${o.moq ?? "Unknown"} ${o.quantity_unit}\nGrade: ${o.grade || "Unknown"}\nSpecification: ${o.specification || "Not supplied"}\nAvailability: ${day(o.available_from)} to ${day(o.available_until)}\nPackaging: ${o.packaging || "Unknown"} · Lead time: ${o.lead_time_days ?? "Unknown"} days`,
          "prewrap",
        ),
      );
      card.append(
        element(
          "p",
          o.price === null || o.price === undefined
            ? "Price not recorded"
            : `${o.price} ${o.currency} per ${o.price_basis} · ${o.incoterm} ${o.named_place}\nQuoted ${day(o.quoted_on)} · Valid to ${day(o.valid_until)}${day(o.valid_until) < new Date().toISOString().slice(0, 10) ? " · Price expired, reconfirm" : ""}`,
          "prewrap",
        ),
      );
      const b = button("Edit offer", () => editOffer(o));
      b.dataset.editor = "";
      card.append(b);
      target.append(card);
    }
  }
  function renderEvidence() {
    const target = $("supplier-evidence");
    target.replaceChildren(
      element(
        "p",
        `${evidence.length} evidence records loaded (maximum 100).`,
        "small",
      ),
    );
    for (const e of evidence) {
      const card = element("article", undefined, "record"),
        scope = e.offer_id
          ? offers.find((o) => o.id === e.offer_id)?.lot_reference ||
            `Lot ${e.offer_id}`
          : "Supplier organisation";
      card.append(
        element("h4", `${scope} · ${label(e.evidence_level)}`),
        element(
          "p",
          `${e.assertion}\n${evidenceState(e)}\nReference: ${e.source_reference}\nChecked ${day(e.checked_on)} · Expires ${day(e.expires_on)}\nLimits: ${e.limits}\nReviewer: ${e.reviewer_id}`,
          "prewrap",
        ),
      );
      const b = button("Revise evidence", () => editEvidence(e));
      b.dataset.editor = "";
      card.append(b);
      target.append(card);
    }
  }
  async function findIdentity() {
    const g = generation,
      l = ++lookupGeneration;
    if (!(await checked())) return;
    const term = lookupInput.value.trim();
    if (term.length < 2)
      throw new Error(
        "Enter at least two characters to check company identity.",
      );
    const found = await api.rpc("sf_find_supplier_organisations", {
      p_search: term,
    });
    if (g !== generation || l !== lookupGeneration || !editor()) return;
    candidates.replaceChildren(
      element(
        "p",
        `${found.length} matches (maximum 20). Select only after confirming the legal identity.`,
        "small",
      ),
    );
    for (const org of found) {
      const box = element("div", undefined, "record");
      box.append(
        element(
          "p",
          `${org.legal_name} · ${org.country}${org.supplier_id ? " · Supplier already recorded" : ""}`,
        ),
      );
      if (org.supplier_id) {
        const b = button("Open existing supplier", () =>
          run(b, () => open(org.supplier_id)),
        );
        box.append(b);
      } else {
        const pick = (contact) => {
          orgId.value = org.id;
          company.value = org.legal_name;
          country.value = org.country;
          company.readOnly = true;
          country.readOnly = true;
          if (contact) {
            create.elements.contact_name.value = contact.name;
            create.elements.email.value = contact.business_email || "";
            create.elements.telephone.value = contact.telephone;
          }
        };
        box.append(
          button("Link this company, enter contact", () => pick(null)),
        );
        for (const c of org.contacts || [])
          box.append(
            button(`Link ${c.name} (${c.business_email || "Email not provided"})`, () => pick(c)),
          );
      }
      candidates.append(box);
    }
  }
  function onSubmit(form, task) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const b = event.submitter || form.querySelector("button[type=submit]");
      if (b.disabled) return;
      run(b, async () => {
        const error = form.querySelector("[data-form-error]");
        error.textContent = "";
        try {
          if (!form.reportValidity()) return;
          if (!(await checked()) || !editor())
            throw new Error("Editor access is required.");
          await task();
        } catch (e) {
          error.textContent = e.message;
          throw e;
        }
      });
    });
  }
  onSubmit(create, async () => {
    const g = generation,
      p = values(create);
    delete p.identity_search;
    p.next_action_at = new Date(p.next_action_at).toISOString();
    const id = await api.rpc("sf_create_supplier", {
      p_request_id: requestId,
      p_payload: p,
    });
    if (g !== generation) return;
    $("supplier-create").close();
    await load();
    if (g + 1 !== generation) return;
    await open(id);
    notify("Supplier application saved. Qualification is pending.");
  });
  onSubmit(review, async () => {
    if (!selected) return;
    const g = generation,
      id = selected.id,
      p = values(review);
    p.next_action_at = new Date(p.next_action_at).toISOString();
    await api.rpc("sf_review_supplier", {
      p_id: id,
      p_version: selected.version,
      p_payload: p,
    });
    if (g !== generation) return;
    await load();
    if (g + 1 !== generation) return;
    await open(id);
    notify("Supplier review saved with its history.");
  });
  for (const [kind, form, getEditing] of [
    ["offer", offerForm, () => editingOffer],
    ["evidence", evidenceForm, () => editingEvidence],
  ])
    onSubmit(form, async () => {
      const item = getEditing();
      if (!selected || !item) return;
      const g = generation,
        id = selected.id,
        p = values(form);
      for (const key of Object.keys(p)) {
        if (finiteFields.has(key))
          p[key] = p[key] === "" ? null : Number(p[key]);
        else if (
          p[key] === "" &&
          !["grade", "specification", "packaging"].includes(key)
        )
          p[key] = null;
      }
      if (p.currency) p.currency = p.currency.toUpperCase();
      await api.rpc(`sf_save_supplier_${kind}`, {
        p_id: item.id,
        p_supplier_id: id,
        p_version: item.version,
        p_payload: p,
      });
      if (g !== generation) return;
      await load();
      if (g + 1 !== generation) return;
      await open(id);
      notify(`${label(kind)} saved. Earlier versions remain in history.`);
    });
  for(const id of ["show-applications","show-buyer-applications","show-tasks"]) $(id).addEventListener("click",()=>{generation++;clearDetail();root.hidden=true;$("show-suppliers").setAttribute("aria-pressed","false");});
  $("show-buyers").addEventListener("click", () => {
    generation++;
    clearDetail();
    root.hidden = true;
    $("buyer-pane").hidden = false;
    $("show-buyers").setAttribute("aria-pressed", "true");
    $("show-suppliers").setAttribute("aria-pressed", "false");
  });
  $("show-suppliers").addEventListener("click", () =>
    run($("show-suppliers"), async () => {
      root.hidden = false;
      $("buyer-pane").hidden = true;
      $("show-buyers").setAttribute("aria-pressed", "false");
      $("show-suppliers").setAttribute("aria-pressed", "true");
      await load();
    }),
  );
  $("supplier-refresh").addEventListener("click", () =>
    run($("supplier-refresh"), () => load()),
  );
  $("supplier-more").addEventListener("click", () =>
    run($("supplier-more"), () => load(true)),
  );
  $("supplier-search").addEventListener("input", render);
  $("supplier-status").addEventListener("change", render);
  $("supplier-close").addEventListener("click", clearDetail);
  $("supplier-new").addEventListener("click", () => {
    if (!editor()) return;
    requestId = crypto.randomUUID();
    create.reset();
    orgId.value = "";
    company.readOnly = false;
    country.readOnly = false;
    candidates.replaceChildren();
    $("supplier-create").showModal();
  });
  $("supplier-add-offer").addEventListener("click", () => editOffer());
  $("supplier-add-evidence").addEventListener("click", () => editEvidence());
  return {reset,permissions,taskContext:()=>selected?{subject_type:'supplier',subject_id:selected.id,label:selected.legal_name}:null};
}
