// Synthetic records for isolated UI tests only. Not in deployable web/.
export const supplierId = "00000000-0000-4000-8000-000000000077";
export function installSupplierFixture(target) {
  const state = {
    role: "editor",
    writes: [],
    suppliers: [
      {
        id: supplierId,
        organisation_id: "00000000-0000-4000-8000-000000000088",
        legal_name: "SYNTHETIC HIBISCUS SUPPLIER",
        country: "Nigeria",
        contact_name: "Synthetic contact",
        business_email: "supplier@example.invalid",
        telephone: "",
        supplier_type: "aggregator",
        sourcing_locations: "TEST ONLY location",
        handling_notes: "Storage not inspected",
        source: "synthetic fixture",
        status: "submitted",
        effective_status: "submitted",
        next_action: "Request a dated lot specification",
        next_action_at: "2027-01-10T12:00:00Z",
        version: 1,
      },
    ],
    offers: [
      {
        id: "00000000-0000-4000-8000-000000000066",
        supplier_id: supplierId,
        lot_reference: "SYNTHETIC-LOT-A",
        commodity: "Dried hibiscus flowers",
        quantity_unit: "tonne",
        available_quantity: 2,
        capacity_quantity: 20,
        capacity_period: "month",
        grade: "Unknown",
        specification: "TEST <img src=x onerror=alert(1)>",
        status: "indicative",
        version: 1,
      },
      {
        id: "00000000-0000-4000-8000-000000000065",
        supplier_id: supplierId,
        lot_reference: "SYNTHETIC-LOT-B",
        commodity: "Dried hibiscus flowers",
        quantity_unit: "tonne",
        available_quantity: null,
        capacity_quantity: null,
        status: "indicative",
        version: 1,
      },
    ],
    evidence: [
      {
        id: "00000000-0000-4000-8000-000000000055",
        supplier_id: supplierId,
        offer_id: null,
        assertion: "Supplier claims food-grade quality",
        evidence_level: "self_declared",
        source_reference: "Synthetic call notes",
        outcome: "unclear",
        checked_on: "2026-12-09",
        limits: "No independent inspection. No certificate supplied.",
        reviewer_id: "synthetic-reviewer",
        version: 1,
      },
    ],
  };
  const fallback = target.fetch;
  target.fetch = async (url, options = {}) => {
    let result;
    if (url.includes("/rpc/sf_access_role")) result = state.role;
    else if (url.includes("/sf_supplier_directory?"))
      result = state.role ? state.suppliers : [];
    else if (url.includes("/sf_supplier_offers?")) result = state.offers;
    else if (url.includes("/sf_supplier_evidence?")) result = state.evidence;
    else if (url.includes("/sf_supplier_history?")) result = [];
    else if (url.includes("/rpc/sf_find_supplier_organisations"))
      result = [
        {
          id: state.suppliers[0].organisation_id,
          legal_name: state.suppliers[0].legal_name,
          country: "Nigeria",
          supplier_id: supplierId,
          contacts: [],
        },
      ];
    else if (url.includes("/rpc/sf_save_supplier_")) {
      const p = JSON.parse(options.body);
      state.writes.push({ url, p });
      const rows = url.includes("_offer") ? state.offers : state.evidence;
      const old = rows.find((r) => r.id === p.p_id);
      if (old && old.version !== p.p_version)
        return new Response(JSON.stringify({ code: "PT409" }), { status: 409 });
      const row = {
        ...p.p_payload,
        id: p.p_id,
        supplier_id: p.p_supplier_id,
        version: p.p_version + 1,
      };
      if (old) rows.splice(rows.indexOf(old), 1, row);
      else rows.push(row);
      result = row.id;
    } else return fallback(url, options);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return state;
}
