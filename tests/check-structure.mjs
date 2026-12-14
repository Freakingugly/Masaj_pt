import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const js = await readFile(new URL("../js/app.js", import.meta.url), "utf8");
const css = await readFile(new URL("../css/styles.css", import.meta.url), "utf8");

assert.match(html, /<html lang="uk">/);
assert.match(html, /\.\/css\/styles\.css/);
assert.match(html, /\.\/js\/app\.js/);
assert.match(html, /telegram-web-app\.js/);
assert.doesNotMatch(html, /<style[\s>]/i, "CSS must live in css/styles.css");
assert.doesNotMatch(html, /<script>\s*[\s\S]*?<\/script>/i, "App JS must live in js/app.js");
assert.ok(js.includes("functions/v1/api"), "API endpoint is configured");
for (const route of ["/me", "/catalog", "/days", "/slots", "/appointments", "/staff/schedule"]) {
  assert.ok(js.includes(route), `Expected API flow: ${route}`);
}
assert.ok(js.includes("function viewAdmin()"), "Admin panel view is present");
assert.ok(js.includes("isAdmin()?[['admin','Адмін']]"), "Admin navigation is role-gated");
for (const route of ["/admin/overview", "/admin/specialist", "/admin/service", "/admin/role", "/admin/audit"]) {
  assert.ok(js.includes(route), `Expected admin API flow: ${route}`);
}
assert.ok(css.includes(".admin-tabs"), "Admin panel styles are present");
assert.ok(css.includes(".hero"), "Booking UI styles are present");
assert.ok(css.includes("prefers-reduced-motion"), "Reduced-motion support is present");

console.log("Structure checks passed.");
