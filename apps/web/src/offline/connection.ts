/** Whether the server answers. What the browser says is not enough: there may be a network without it. */
export class Connection {
  private online: boolean;
  private readonly listeners = new Set<() => void>();

  /** What was known the last time is worth more than supposing that all is well. */
  constructor(online = true) {
    this.online = online;
  }

  get isOnline() {
    return this.online;
  }

  set(online: boolean) {
    if (online === this.online) return;
    this.online = online;
    for (const listener of this.listeners) listener();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
}
