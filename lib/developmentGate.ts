const cookieName = "ccc_beta_access";
const lifetimeSeconds = 60 * 60 * 24 * 30;

function accessCode() {
  return process.env.BETA_ACCESS_CODE || "";
}

async function signature(message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(accessCode()),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

export async function matchesDevelopmentAccessCode(candidate: string) {
  const configured = accessCode();
  if (!configured || !candidate || candidate.length > 256) return false;
  const [expected, received] = await Promise.all([signature("code:" + configured), signature("code:" + candidate)]);
  return equal(expected, received);
}

export async function createDevelopmentAccessCookie() {
  const expires = Math.floor(Date.now() / 1000) + lifetimeSeconds;
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const payload = `v1.${expires}.${nonce}`;
  return { name: cookieName, value: `${payload}.${await signature(payload)}`, maxAge: lifetimeSeconds };
}

export async function hasDevelopmentAccessCookie(value: string | undefined) {
  if (!accessCode() || !value) return false;
  const parts = value.split(".");
  if (parts.length !== 4 || parts[0] !== "v1" || !/^\d{10}$/.test(parts[1]) || !/^[a-f0-9]{32}$/.test(parts[2])) return false;
  const expires = Number(parts[1]);
  if (expires <= Date.now() / 1000 || expires > Date.now() / 1000 + lifetimeSeconds) return false;
  return equal(await signature(parts.slice(0, 3).join(".")), parts[3]);
}

export const developmentAccessCookieName = cookieName;
