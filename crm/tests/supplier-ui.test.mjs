import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import { installFixture } from "./fixtures.mjs";
import { installSupplierFixture } from "./supplier-fixtures.mjs";
const until = async (predicate) => {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("Expected supplier UI state did not appear");
};
async function setup(t) {
  const window = new Window({ url: "http://localhost/" });
  window.document.write(
    await readFile(new URL("../web/index.html", import.meta.url), "utf8"),
  );
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.FormData = window.FormData;
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  installFixture(window);
  const state = installSupplierFixture(window);
  globalThis.fetch = window.fetch;
  await import(`../web/app.js?supplier=${t.name}`);
  const $ = (id) => document.getElementById(id);
  t.after(async () => {
    $("logout").click();
    await until(() => $("workspace").hidden);
    await window.happyDOM.abort();
  });
  const form = $("login-form");
  form.elements.email.value = "fixture@example.invalid";
  form.elements.password.value = "synthetic";
  form.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await until(() => $("enquiry-rows").children.length === 1);
  $("show-suppliers").click();
  await until(() => $("supplier-list").querySelector("button"));
  $("supplier-list").querySelector("button").click();
  await until(() => !$("supplier-detail").hidden);
  return { window, $, state };
}
test("supplier desk separates stock/capacity and lots, escapes claims and clears private data on revocation", async (t) => {
  const { $, state } = await setup(t);
  assert.match($("supplier-offers").textContent, /Available now: 2 tonne/);
  assert.match($("supplier-offers").textContent, /Capacity: 20 tonne \/ month/);
  assert.match($("supplier-offers").textContent, /Available now: Unknown/);
  assert.equal($("supplier-offers").querySelector("img"), null);
  assert.match(
    $("supplier-evidence").textContent,
    /Self-declared, not independently checked/,
  );
  assert.equal(
    $("supplier-review").elements.qualification_evidence_id.options.length,
    1,
  );
  state.role = "viewer";
  $("supplier-refresh").click();
  await until(() => !$("supplier-refresh").disabled);
  assert.equal($("supplier-new").hidden, true);
  $("supplier-list").querySelector("button").click();
  await until(() => !$("supplier-detail").hidden);
  assert.equal($("supplier-add-offer").hidden, true);
  state.role = null;
  $("supplier-refresh").click();
  await until(() => $("workspace").hidden);
  assert.equal($("supplier-list").textContent, "");
  assert.equal($("supplier-meta").textContent, "");
  assert.equal($("supplier-offers").textContent, "");
  assert.equal($("supplier-evidence").textContent, "");
});
test("staff can revise stock; stale edits stay in dialog with clear error", async (t) => {
  const { window, $, state } = await setup(t);
  $("supplier-offers").querySelector("button").click();
  const form = $("supplier-offer-form"); // Happy DOM uses floating-point remainder for fractional steps; Chromium is checked separately.
  form.elements.available_quantity.step = "any";
  form.elements.capacity_quantity.step = "any";
  form.elements.available_quantity.value = "1";
  assert.deepEqual(
    Array.from(form.elements)
      .filter((x) => x.willValidate && !x.checkValidity())
      .map((x) => ({
        name: x.name,
        value: x.value,
        message: x.validationMessage,
      })),
    [],
  );
  form.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await until(
    () =>
      state.writes.length === 1 &&
      !$("supplier-offer").open &&
      !$("supplier-detail").hidden,
  );
  assert.equal(state.writes[0].p.p_payload.available_quantity, 1);
  assert.equal(state.writes[0].p.p_payload.capacity_quantity, 20);
  assert.equal(state.writes[0].p.p_version, 1);
  assert.match($("supplier-offers").textContent, /Available now: 1 tonne/);
  $("supplier-offers").querySelector("button").click();
  state.offers[0].version++;
  form.elements.available_quantity.value = "999";
  form.dispatchEvent(
    new window.Event("submit", { bubbles: true, cancelable: true }),
  );
  await until(() =>
    form.querySelector("[role=alert]").textContent.includes("Refresh"),
  );
  assert.equal($("supplier-offer").open, true);
  assert.equal(state.offers[0].available_quantity, 1);
});
test("identity search shows existing supplier rather than silently adding another", async (t) => {
  const { $ } = await setup(t);
  $("supplier-new").click();
  $("supplier-identity-search").value = "SYNTHETIC";
  Array.from($("supplier-create-form").querySelectorAll("button"))
    .find((b) => b.textContent === "Check existing companies")
    .click();
  await until(() =>
    $("supplier-candidates").textContent.includes("Supplier already recorded"),
  );
  assert.equal($("supplier-create-form").elements.organisation_id.value, "");
  Array.from($("supplier-candidates").querySelectorAll("button"))
    .find((b) => b.textContent === "Open existing supplier")
    .click();
  await until(() => !$("supplier-create").open && !$("supplier-detail").hidden);
  assert.match($("supplier-title").textContent, /SYNTHETIC HIBISCUS/);
});
