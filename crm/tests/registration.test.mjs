import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
const until = async (p) => {
  for (let i = 0; i < 100; i++) {
    if (p()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("Expected registration state");
};
async function setup(t) {
  const window = new Window({
    url: "https://example.invalid/supply.html?utm_source=fixture",
  });
  window.document.write(
    await readFile(new URL("../../site/supply.html", import.meta.url), "utf8"),
  );
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.location = window.location;
  globalThis.sessionStorage = window.sessionStorage;
  globalThis.FormData = window.FormData;
  let calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(options);
    throw new TypeError("Offline test");
  };
  await import(
    `../../site/assets/supplier-registration.js?case=${crypto.randomUUID()}`
  );
  const f = document.getElementById("supplier-application");
  for (const [k, v] of Object.entries({
    company: "SYNTHETIC",
    country: "Nigeria",
    contact_name: "Test",
    contact_role: "Owner",
    telephone: "+2348000000000",
    supplier_type: "producer",
    sourcing_locations: "Test",
    commodity: "Dried hibiscus flowers",
    quantity: "Unknown",
    availability: "To confirm",
  }))
    f.elements[k].value = v;
  f.elements.contact_permission.checked = true;
  const send = () => {
    assert.deepEqual(
      Array.from(f.elements)
        .filter((x) => x.willValidate && !x.checkValidity())
        .map((x) => ({ name: x.name, message: x.validationMessage })),
      [],
    );
    f.dispatchEvent(
      new window.Event("submit", { cancelable: true, bubbles: true }),
    );
  };
  t.after(() => window.happyDOM.abort());
  return {
    window,
    f,
    calls,
    send,
    result: document.getElementById("application-result"),
  };
}
test("phone-only form retries same reference after ambiguous failure and prevents changed replay", async (t) => {
  const { f, calls, send, result } = await setup(t);
  send();
  await until(() => result.textContent.includes("unconfirmed"));
  assert.equal(calls.length, 1);
  const first = new URLSearchParams(calls[0].body);
  send();
  await until(() => calls.length === 2 && !f.querySelector("button").disabled);
  assert.equal(
    new URLSearchParams(calls[1].body).get("request_id"),
    first.get("request_id"),
  );
  assert.equal(first.get("email"), "");
  assert.equal(first.get("utm_source"), "fixture");
  f.elements.quantity.value = "Changed";
  send();
  await until(() => result.textContent.includes("earlier submission"));
  assert.equal(calls.length, 2);
  assert.ok(
    !sessionStorage.getItem("sf-supplier-pending-v1").includes("SYNTHETIC"),
  );
});
test("preview never transmits and missing contact is rejected", async (t) => {
  const { window, f, calls, send, result } = await setup(t);
  f.elements.telephone.value = "";
  send();
  await until(() => result.textContent.includes("Enter an email"));
  assert.equal(calls.length, 0);
  window.SF_SUPPLIER_PREVIEW = true;
  f.elements.telephone.value = "+2348000000000";
  send();
  assert.match(result.textContent, /Preview only/);
  assert.equal(calls.length, 0);
});
test("only matching confirmed receipt completes the form", async (t) => {
  const { f, send, result } = await setup(t);
  globalThis.fetch = async (url, options) =>
    new Response(
      JSON.stringify({
        success: true,
        reference: new URLSearchParams(options.body).get("request_id"),
        message: "Recorded for review.",
      }),
      { status: 200 },
    );
  send();
  await until(() => f.hidden);
  assert.match(result.textContent, /Recorded for review/);
  assert.equal(sessionStorage.getItem("sf-supplier-pending-v1"), null);
});
