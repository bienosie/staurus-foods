import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import { installFixture } from "./fixtures.mjs";

async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("Expected interface state did not appear");
}

async function setup(t) {
  const window = new Window({ url: "http://localhost/" });
  window.document.write(await readFile(new URL("../web/index.html", import.meta.url), "utf8"));
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.FormData = window.FormData;
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  installFixture(window);
  const fixtureFetch = window.fetch;
  const state = { role: "admin", denyWrites: false, enquiryReads: 0 };
  globalThis.fetch = async (url, options = {}) => {
    if (url.includes("/rpc/sf_access_role"))
      return new Response(JSON.stringify(state.role), { status: 200 });
    if (url.includes("/sf_enquiries?")) state.enquiryReads++;
    if (url.includes("/rpc/sf_progress_enquiry") && state.denyWrites)
      return new Response(JSON.stringify({ code: "42501" }), { status: 403 });
    return fixtureFetch(url, options);
  };
  await import(`../web/app.js?access-test=${t.name}`);
  const $ = (id) => document.getElementById(id);
  t.after(async () => {
    $("logout").click();
    await until(() => $("workspace").hidden);
    await window.happyDOM.abort();
  });
  const login = $("login-form");
  login.elements.email.value = "fixture@example.invalid";
  login.elements.password.value = "synthetic";
  login.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  await until(() => $("enquiry-rows").children.length === 1);
  return { window, $, state };
}

test("refresh recognises Viewer downgrade and revoked access clears cached buyer details", async (t) => {
  const { $, state } = await setup(t);
  state.role = "viewer";
  $("refresh").click();
  await until(() => $("role-label").textContent === "Staff · Viewer" && !$("refresh").disabled);
  assert.equal($("new-enquiry").hidden, true);
  assert.equal($("enquiry-rows").children.length, 1, "Viewer can still read");
  $("enquiry-rows").querySelector("button").click();
  await until(() => !$("detail").hidden);
  assert.notEqual($("detail-spec").textContent, "");
  const readsBeforeRevocation = state.enquiryReads;
  state.role = null;
  $("refresh").click();
  await until(() => $("workspace").hidden);
  assert.match($("notice").textContent, /staff access has been removed/);
  assert.equal($("role-label").textContent, "Private workspace");
  assert.equal($("enquiry-rows").children.length, 0);
  assert.equal($("detail-spec").textContent, "");
  assert.equal($("detail-meta").textContent, "");
  assert.equal(state.enquiryReads, readsBeforeRevocation, "No buyer read after failed access check");
});

test("server write denial updates the role badge and hides editor forms", async (t) => {
  const { window, $, state } = await setup(t);
  $("enquiry-rows").querySelector("button").click();
  await until(() => !$("detail").hidden);
  state.role = "viewer";
  state.denyWrites = true;
  $("progress-form").elements.notes.value = "Must not save after downgrade";
  $("progress-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  await until(() => $("role-label").textContent === "Staff · Viewer");
  assert.match($("notice").textContent, /does not have permission/);
  assert.equal($("progress-form").hidden, true);
  assert.equal($("sample-form").hidden, true);
  assert.equal($("quote-form").hidden, true);
});

test("revoked access cannot export previously loaded enquiries", async (t) => {
  const { $, state } = await setup(t);
  let exported = false;
  t.mock.method(URL, "createObjectURL", () => { exported = true; return "blob:synthetic"; });
  state.role = null;
  $("export").click();
  await until(() => $("workspace").hidden);
  assert.equal(exported, false);
  assert.equal($("enquiry-rows").children.length, 0);
  assert.match($("notice").textContent, /staff access has been removed/);
});
