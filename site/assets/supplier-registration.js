export {};
const form = document.getElementById("supplier-application");
const notice = document.getElementById("application-result");
const submit = form.querySelector("button[type=submit]");
const key = "sf-supplier-pending-v1";
let busy = false,
  pending = null;
try {
  pending = JSON.parse(sessionStorage.getItem(key));
} catch {}
if (pending?.id)
  notice.textContent = `Unconfirmed submission ${pending.id}. Re-enter the same details to retry, or contact us with this reference. Details are not saved in this browser.`;
const utm = new URLSearchParams(location.search);
for (const name of [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
]) {
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = (utm.get(name) || "").slice(0, 150);
  form.append(input);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !form.reportValidity()) return;
  if (window.SF_SUPPLIER_PREVIEW) {
    notice.textContent = "Preview only. No application has been submitted.";
    return;
  }
  const body = new URLSearchParams(new FormData(form));
  body.set("email", body.get("email").trim().toLowerCase());
  body.set("telephone", body.get("telephone").replace(/[ ()-]/g, ""));
  if (!body.get("email") && !body.get("telephone")) {
    notice.textContent =
      "Enter an email address or a telephone/WhatsApp number with country code.";
    return;
  }
  busy = true;
  submit.disabled = true;
  try {
    const hash = Array.from(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(body.toString()),
        ),
      ),
    )
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
    if (pending && pending.hash !== hash)
      throw new Error(
        `An earlier submission is unconfirmed. Retry its original details or contact us with reference ${pending.id}.`,
      );
    pending ||= { id: crypto.randomUUID(), hash };
    try {
      sessionStorage.setItem(key, JSON.stringify(pending));
    } catch {}
    body.set("request_id", pending.id);
    notice.textContent = "Submitting your application…";
    const response = await fetch(form.action, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      credentials: "same-origin",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (response.ok && data.success && data.reference === pending.id) {
      notice.textContent = `${data.message} Your reference: ${data.reference}`;
      pending = null;
      try {
        sessionStorage.removeItem(key);
      } catch {}
      form.reset();
      form.hidden = true;
    } else {
      if (response.status === 400) {
        pending = null;
        try {
          sessionStorage.removeItem(key);
        } catch {}
      }
      throw new Error(
        data.message || "Receipt is unconfirmed. Retry the same details.",
      );
    }
  } catch (error) {
    notice.textContent =
      error.name === "TimeoutError" || error.name === "TypeError"
        ? `Receipt is unconfirmed. Retry the same details. Reference: ${pending?.id || "not allocated"}.`
        : error.message;
  } finally {
    busy = false;
    submit.disabled = false;
  }
});
