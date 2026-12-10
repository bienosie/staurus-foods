// Isolated test data only. Never deployed to the staff bundle.
export function installApplicationFixture(target) {
  const state = {
    writes: [],
    rows: [
      {
        id: "00000000-0000-4000-8000-000000000099",
        request_id: "00000000-0000-4000-8000-000000000098",
        payload: {
          company: "SYNTHETIC PHONE APPLICATION",
          country: "Nigeria",
          contact_name: "Test <img src=x>",
          contact_role: "Owner",
          email: "",
          telephone: "+2348000000000",
          supplier_type: "aggregator",
          sourcing_locations: "Test only",
          commodity: "Dried hibiscus flowers",
          quantity: "To confirm",
          availability: "To confirm",
          source: "supplier-website",
          utm: { utm_source: "fixture" },
          contact_permission: "application_follow_up",
          privacy_version: "2026-12-09",
        },
        status: "submitted",
        version: 1,
        next_action: "Establish contact",
        next_action_at: "2027-01-10T12:00:00Z",
        review_note: "",
        created_at: "2026-12-09T12:00:00Z",
      },
    ],
  };
  const fallback = target.fetch;
  target.fetch = async (url, options = {}) => {
    let result;
    if (url.includes("/sf_supplier_applications?")) result = state.rows;
    else if (url.includes("/sf_supplier_application_history?")) result = [];
    else if (url.includes("/rpc/sf_review_supplier_application")) {
      const p = JSON.parse(options.body),
        r = state.rows[0];
      state.writes.push(p);
      if (p.p_version !== r.version)
        return new Response(JSON.stringify({ code: "PT409" }), { status: 409 });
      Object.assign(r, {
        version: r.version + 1,
        status: p.p_status,
        review_note: p.p_note,
        next_action: p.p_next_action,
        next_action_at: p.p_next_action_at,
      });
      return new Response(null, { status: 204 });
    } else if (url.includes("/rpc/sf_convert_supplier_application")) {
      const p = JSON.parse(options.body),
        r = state.rows[0];
      state.writes.push(p);
      r.status = "converted";
      r.version++;
      r.supplier_id = "00000000-0000-4000-8000-000000000077";
      result = r.supplier_id;
    } else return fallback(url, options);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  return state;
}
