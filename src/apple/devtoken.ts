import { createPrivateKey } from "crypto";
import { readFile } from "fs/promises";
import { SignJWT } from "jose";
import { requireEnvVar } from "../utils";

const TEAM_ID = requireEnvVar(process.env.APPLE_TEAM_ID);
const KEY_ID = requireEnvVar(process.env.APPLE_KEY_ID);

const P8_PATH = `./AuthKey_${KEY_ID}.p8`;
const SIGNING_ALGORITHM = "ES256";
const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24; // 24 hours

export async function createDeveloperToken() {
  const pem = await readFile(P8_PATH, "utf8");
  const key = createPrivateKey({ key: pem, format: "pem" });

  // Token expires in 24 hours - rotate regularly per Apple guidance
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: SIGNING_ALGORITHM, kid: KEY_ID, typ: "JWT" })
    .setIssuer(TEAM_ID)
    .setAudience("appstoreconnect-v1")
    .setIssuedAt(now)
    .setExpirationTime(now + TOKEN_LIFETIME_SECONDS)
    .sign(key);

  return jwt;
}
