const base = process.env.BASE_URL?.replace(/\/$/, "");
const authMode = process.env.AUTH_MODE;
const token = process.env.VETFLOW_ADMIN_TOKEN;
const username = process.env.SMOKE_USERNAME;
const password = process.env.SMOKE_PASSWORD;
const allowedOrigin = process.env.SMOKE_ALLOWED_ORIGIN;
const deniedOrigin = process.env.SMOKE_DENIED_ORIGIN;
const vercelBypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
if (!base || !["required", "optional", "token"].includes(authMode) || !allowedOrigin || !deniedOrigin) {
  throw new Error("Set BASE_URL, AUTH_MODE, SMOKE_ALLOWED_ORIGIN, and SMOKE_DENIED_ORIGIN from the deployment configuration.");
}
if (authMode === "token" ? !token : (!username || !password)) {
  throw new Error(authMode === "token"
    ? "AUTH_MODE=token requires VETFLOW_ADMIN_TOKEN in the protected environment."
    : "Account auth smoke requires SMOKE_USERNAME and SMOKE_PASSWORD in the protected environment.");
}
if (!base.startsWith("https://")) throw new Error("BASE_URL must use HTTPS.");
if (allowedOrigin === deniedOrigin) throw new Error("SMOKE_ALLOWED_ORIGIN and SMOKE_DENIED_ORIGIN must differ.");
const smokeFetch = (url, options = {}) => {
  const headers = new Headers(options.headers);
  if (vercelBypassSecret) headers.set("x-vercel-protection-bypass", vercelBypassSecret);
  return fetch(url, {
    ...options,
    headers,
    ...(vercelBypassSecret ? { redirect: "manual" } : {}),
  });
};
let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => { if (ok) { passed++; console.log(`PASS ${name}`); } else { failed++; console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`); } };

const healthResponse = await smokeFetch(`${base}/api/health`, { headers: { Origin: allowedOrigin } });
const health = await healthResponse.json().catch(() => ({}));
check("health endpoint returns 200", healthResponse.status === 200);
check("health reports ok and PostgreSQL storage", health.status === "ok" && health.mode === "postgres", JSON.stringify(health));
check("health reports configured auth mode", health.authMode === authMode, `authMode=${health.authMode}`);
check("allowed CORS origin is echoed", healthResponse.headers.get("access-control-allow-origin") === allowedOrigin);
check("baseline security headers are present", healthResponse.headers.get("x-content-type-options") === "nosniff" && healthResponse.headers.get("x-frame-options") === "DENY" && Boolean(healthResponse.headers.get("referrer-policy")));
check("HTTPS HSTS header is present", Boolean(healthResponse.headers.get("strict-transport-security")));

const deniedResponse = await smokeFetch(`${base}/api/health`, { headers: { Origin: deniedOrigin } });
check("unlisted CORS origin receives no allow-origin header", !deniedResponse.headers.has("access-control-allow-origin"));

const credentials = authMode === "token" ? { token } : { username, password };
const login = await smokeFetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) });
const loginBody = await login.json().catch(() => ({}));
const setCookie = login.headers.get("set-cookie") || "";
check("configured sign-in succeeds", login.status === 200 && loginBody.authenticated === true && loginBody.mode === authMode);
check("session cookie is Secure, HttpOnly, and SameSite=Lax", /;\s*Secure/i.test(setCookie) && /;\s*HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie));
const cookie = setCookie.split(";")[0];
const records = await smokeFetch(`${base}/api/records`, { headers: cookie ? { Cookie: cookie } : {} });
check("authenticated records request returns 200", records.status === 200);
const anonymous = await smokeFetch(`${base}/api/records`);
const expectedAnonymousStatus = authMode === "optional" ? 200 : 401;
check(`anonymous records behavior matches ${authMode} mode`, anonymous.status === expectedAnonymousStatus && (authMode === "optional" || (anonymous.headers.get("content-type") || "").includes("application/json")));
const missing = await smokeFetch(`${base}/api/not-a-real-route`);
const missingJson = await missing.json().catch(() => ({}));
check("unknown API route returns JSON 404", missing.status === 404 && typeof missingJson.error === "string");
const logout = await smokeFetch(`${base}/api/auth/logout`, { method: "POST", headers: cookie ? { Cookie: cookie } : {} });
check("logout succeeds", logout.ok);
const afterLogout = await smokeFetch(`${base}/api/records`, { headers: cookie ? { Cookie: cookie } : {} });
check("post-logout behavior matches configured mode", afterLogout.status === expectedAnonymousStatus);
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
