/** What the page tells the service worker, which has no other storage to read it from. */
const DEVICE = "device";
const PERSON = "/person";
const LANGUAGE = "/language";

/** Everything that a person has on this device: what was downloaded, and the last answers of the server. */
export const personCache = (personId: string) => `person:${personId}`;

export async function enter(caches: CacheStorage, personId: string) {
  await (await caches.open(DEVICE)).put(PERSON, new Response(personId));
}

export async function leave(caches: CacheStorage) {
  await (await caches.open(DEVICE)).delete(PERSON);
}

export async function currentPerson(caches: CacheStorage): Promise<string | null> {
  const person = await (await caches.open(DEVICE)).match(PERSON);
  return person ? person.text() : null;
}

/** The one that the app speaks on this device, for the notices that arrive while it is closed. */
export async function rememberLanguage(caches: CacheStorage, language: string) {
  await (await caches.open(DEVICE)).put(LANGUAGE, new Response(language));
}

export async function rememberedLanguage(caches: CacheStorage): Promise<string | null> {
  const language = await (await caches.open(DEVICE)).match(LANGUAGE);
  return language ? language.text() : null;
}
