// PBKDF2-SHA256 via WebCrypto: native in Workers and Node, far cheaper on Worker CPU than
// Better Auth's default JS scrypt. Format: pbkdf2$<iterations>$<saltB64>$<hashB64>
// shortcut: 100k iterations is the Workers PBKDF2 maximum; move to Argon2 if that cap is lifted.

const ITERATIONS = 100_000;
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword({ hash, password }: { hash: string; password: string }): Promise<boolean> {
  const [algo, iter, salt, expected] = hash.split("$");
  if (algo !== "pbkdf2" || !iter || !salt || !expected) return false;
  const actual = await derive(password, unb64(salt), Number(iter));
  const want = unb64(expected);
  if (actual.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ want[i]; // constant time
  return diff === 0;
}
