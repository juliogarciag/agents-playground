import { createPrivateKey } from "crypto";
import { readFile } from "fs/promises";
import { SignJWT } from "jose";
import { requireEnvVar } from "../utils";

const TEAM_ID = requireEnvVar(process.env.APPLE_TEAM_ID);
const KEY_ID = requireEnvVar(process.env.APPLE_KEY_ID);

const P8_PATH = `./AuthKey_${KEY_ID}.p8`;

export async function createDeveloperToken() {
  const pem = await readFile(P8_PATH, "utf8");
  const key = createPrivateKey({ key: pem, format: "pem" });
  const alg = "ES256";

  // Apple expects: iss = Team ID, kid = Key ID, aud = "appstoreconnect-v1"
  // exp: choose a sensible lifetime; rotate regularly per Apple guidance.
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg, kid: KEY_ID, typ: "JWT" })
    .setIssuer(TEAM_ID)
    .setAudience("appstoreconnect-v1")
    .setIssuedAt(now)
    .setExpirationTime(now + 60 * 60 * 24) // 24h example; refresh routinely
    .sign(key);

  return jwt;
}
