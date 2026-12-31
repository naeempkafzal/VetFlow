const base = process.env.AUTH_TEST_BASE_URL || "http://127.0.0.1:5001";
const username = process.env.AUTH_TEST_USERNAME || "auth.test@example.invalid";
const password = process.env.AUTH_TEST_PASSWORD;
if (!password) throw new Error("AUTH_TEST_PASSWORD is required for the account auth integration suite.");
let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`  PASS ${name}`); }
  else { failed++; console.error(`  FAIL ${name}${detail ? `: ${detail}` : ""}`); }
};
const cookieFrom = (response) => (response.headers.get("set-cookie") || "").split(";")[0];
const loginHeaders = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };

const sessionResponse = await fetch(`${base}/api/auth/session`);
const sessionInfo = await sessionResponse.json();
check("session status reports selected account mode", sessionInfo.mode === process.env.AUTH_TEST_EXPECTED_MODE);
const anonymous = await fetch(`${base}/api/records`);
if (process.env.AUTH_TEST_EXPECTED_MODE === "required") check("required mode rejects anonymous data access", anonymous.status === 401, `status=${anonymous.status}`);
if (process.env.AUTH_TEST_EXPECTED_MODE === "optional") check("optional mode permits anonymous data access", anonymous.status === 200, `status=${anonymous.status}`);

const bad = await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: loginHeaders,
  body: JSON.stringify({ username, password: `${password}-wrong` }),
});
const badBody = await bad.json().catch(() => ({}));
check("bad credentials return a generic 401", bad.status === 401 && badBody.error === "Invalid username or password.");
const unknown = await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: loginHeaders,
  body: JSON.stringify({ username: "no.such.operator@example.invalid", password }),
});
const unknownBody = await unknown.json().catch(() => ({}));
check("unknown account and wrong password have the same public error", unknown.status === bad.status && unknownBody.error === badBody.error);

const good = await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: loginHeaders,
  body: JSON.stringify({ username, password }),
});
const goodBody = await good.json().catch(() => ({}));
check("valid credentials create account session", good.status === 200 && goodBody.authenticated === true);
check("session response carries the expected role identity", goodBody.operator?.username === username && goodBody.operator?.role === "admin");
const cookie = cookieFrom(good);
check("login creates Secure, HttpOnly, SameSite=Lax session cookie", /Secure/i.test(good.headers.get("set-cookie") || "") && /HttpOnly/i.test(good.headers.get("set-cookie") || "") && /SameSite=Lax/i.test(good.headers.get("set-cookie") || ""));

const protectedResponse = await fetch(`${base}/api/records`, { headers: cookie ? { Cookie: cookie } : {} });
check("authenticated data access works", protectedResponse.status === 200, `status=${protectedResponse.status}`);
const signedIn = await fetch(`${base}/api/auth/session`, { headers: cookie ? { Cookie: cookie } : {} });
const signedInBody = await signedIn.json();
check("session endpoint exposes no credential and identifies operator", signedInBody.authenticated === true && signedInBody.operator?.role === "admin" && !("password" in signedInBody.operator));

const logout = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: cookie ? { Cookie: cookie } : {} });
check("logout ends account session", logout.status === 204);
const afterLogout = await fetch(`${base}/api/records`, { headers: cookie ? { Cookie: cookie } : {} });
if (process.env.AUTH_TEST_EXPECTED_MODE === "required") check("logout revokes the prior cookie", afterLogout.status === 401, `status=${afterLogout.status}`);
if (process.env.AUTH_TEST_EXPECTED_MODE === "optional") check("optional mode remains anonymous after logout", afterLogout.status === 200, `status=${afterLogout.status}`);

const limiterUser = "throttle.test@example.invalid";
let last;
for (let attempt = 0; attempt < 12; attempt++) {
  last = await fetch(`${base}/api/auth/login`, {
    method: "POST", headers: loginHeaders,
    body: JSON.stringify({ username: limiterUser, password }),
  });
  if (last.status === 429) break;
}
const retryAfter = Number(last?.headers.get("retry-after") || 0);
check("repeated login attempts receive 429 with Retry-After", last?.status === 429 && retryAfter >= 1);

console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
