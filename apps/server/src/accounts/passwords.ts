import { hash, verify } from "@node-rs/argon2";

/** Argon2id with the measures that OWASP recommends. */
const COST = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password.normalize("NFKC"), COST);

/** Of a password that nobody has. */
let nobody: Promise<string> | undefined;

/** Without an account it takes the same time, so that nobody finds out which names exist. */
export async function isPassword(passwordHash: string | null | undefined, password: string) {
  nobody ??= hashPassword(crypto.randomUUID());
  const matches = await verify(passwordHash ?? (await nobody), password.normalize("NFKC"));
  return matches && passwordHash != null;
}
