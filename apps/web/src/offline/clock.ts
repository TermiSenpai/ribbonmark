const KEY = "clock-error";
/** The server only says the second, and its answer takes some time to arrive. */
const NOTHING_MS = 5000;

/** The time of the server, as far as it is known. The last change of a person wins, whatever device it is made on. */
export class Clock {
  private readonly storage: Storage;
  private readonly time: () => number;
  /** How much this device is ahead of the server. */
  private error: number;

  constructor(storage: Storage, time: () => number = Date.now) {
    this.storage = storage;
    this.time = time;
    this.error = Number(storage.getItem(KEY)) || 0;
  }

  now = () => new Date(this.time() - this.error);

  /** From an answer of the server that was asked for at that moment. */
  learn(answer: Response, askedAt: number) {
    const said = Date.parse(answer.headers.get("date") ?? "");
    if (Number.isNaN(said)) return;
    const measured = (askedAt + this.time()) / 2 - said;
    const error = Math.abs(measured) < NOTHING_MS ? 0 : Math.round(measured / 1000) * 1000;
    // A second more or less is not worth writing down.
    if (Math.abs(error - this.error) <= 1000) return;
    this.error = error;
    try {
      if (error === 0) this.storage.removeItem(KEY);
      else this.storage.setItem(KEY, String(error));
    } catch {
      // It is measured again the next time.
    }
  }
}
