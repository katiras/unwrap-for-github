// Uploads a zip of the extension to the Chrome Web Store and submits it for review, signed in as a Google Cloud
// service account. The release workflow runs it; the README's "Releasing" section says how to set it up.
//
//   CWS_SERVICE_ACCOUNT_KEY=<the key's JSON> CWS_PUBLISHER_ID=<id> CWS_EXTENSION_ID=<id> \
//     node scripts/publish-store.mjs <zip>
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const [zip] = process.argv.slice(2);
const { CWS_SERVICE_ACCOUNT_KEY: keyJson, CWS_PUBLISHER_ID: publisher, CWS_EXTENSION_ID: item } = process.env;
if (!zip || !keyJson || !publisher || !item) {
  console.error("Needs a zip, and CWS_SERVICE_ACCOUNT_KEY, CWS_PUBLISHER_ID and CWS_EXTENSION_ID set.");
  process.exit(2);
}
const API = "https://chromewebstore.googleapis.com";
const NAME = `publishers/${publisher}/items/${item}`;

async function call(url, init = {}) {
  const res = await fetch(url, init);
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${url} failed: ${res.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

// A service account signs in with a JSON Web Token signed by its key, which Google exchanges for an access token.
async function accessToken() {
  const key = JSON.parse(keyJson);
  const now = Math.floor(Date.now() / 1000);
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/chromewebstore",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const { access_token } = await call("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  return access_token;
}

const auth = { Authorization: `Bearer ${await accessToken()}` };
const inProgress = (state) => state === "IN_PROGRESS" || state === "UPLOAD_IN_PROGRESS";

console.log(`Uploading ${zip}…`);
const upload = await call(`${API}/upload/v2/${NAME}:upload`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/zip" },
  body: readFileSync(zip),
});
let state = upload.uploadState;
// Large packages are processed after the upload: wait for that, up to five minutes.
for (let i = 0; inProgress(state) && i < 60; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  state = (await call(`${API}/v2/${NAME}:fetchStatus`, { headers: auth })).lastAsyncUploadState;
}
if (state !== "SUCCEEDED") throw new Error(`The upload ended as ${state}.`);
console.log(`Uploaded version ${upload.crxVersion ?? "(being processed)"}.`);

const published = await call(`${API}/v2/${NAME}:publish`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/json" },
  body: "{}",
});
console.log("Submitted for review:", JSON.stringify(published));
