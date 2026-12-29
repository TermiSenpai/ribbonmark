import type { Server as HttpServer } from "node:http";
import { createServer, type Server, type Socket } from "node:net";
import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";
import type { Network } from "@app/api-contract";
import type { Db } from "./db/database.ts";
import type { EventLog } from "./events.ts";
import { Refusal } from "./refusal.ts";
import { getSetting, saveSetting } from "./settings.ts";

const CHECK_MS = 60_000;
/** The ones that routers give in a house. Nobody can reach them from outside. */
const PRIVATE = [/^192\.168\./, /^10\./, /^172\.(?:1[6-9]|2\d|3[01])\./];
/** Of programs that make computers inside the computer. */
const INVENTED = /vethernet|docker|virtual|vmware|vbox|virbr|^br-|^veth/i;

type Card = Pick<NetworkInterfaceInfo, "address" | "family" | "internal">;

/** The addresses that this computer has in the house, the most likely first. */
export function homeAddresses(cards: NodeJS.Dict<Card[]> = networkInterfaces()): string[] {
  const own = Object.entries(cards)
    .filter(([name]) => !INVENTED.test(name))
    .flatMap(([, addresses = []]) => addresses)
    .filter(({ family, internal }) => family === "IPv4" && !internal);
  return PRIVATE.flatMap((kind) => own.filter(({ address }) => kind.test(address))).map(
    ({ address }) => address,
  );
}

type Options = {
  db: Db;
  events: EventLog;
  server: HttpServer;
  port: number;
  /** Null when it was decided on starting where to listen. */
  addresses: (() => string[]) | null;
  /** Whether it listens for others, when it was decided on starting. */
  isOpen: boolean;
};

/** Lets the other devices of the house in, if whoever administers wants. Only by its private addresses. */
export class HomeNetwork {
  private readonly options: Options;
  private readonly doors = new Map<string, Server>();
  private readonly guests = new Set<Socket>();
  private readonly timer: NodeJS.Timeout;

  constructor(options: Options) {
    this.options = options;
    // A laptop goes from one network to another, and gets another address.
    this.timer = setInterval(() => void this.update(), CHECK_MS);
    this.timer.unref();
  }

  describe(): Network {
    const { addresses, port, isOpen } = this.options;
    if (!addresses) return { open: isOpen, fixed: true, addresses: [] };
    return {
      open: this.isOpen,
      fixed: false,
      addresses: addresses().map((host) => `http://${host}:${port}`),
    };
  }

  async setOpen(open: boolean) {
    const { db, events, addresses } = this.options;
    if (!addresses) throw new Refusal("request.invalid");
    if (open !== this.isOpen) {
      saveSetting(db, "networkOpen", open);
      events.add(open ? "network.opened" : "network.closed");
    }
    await this.update();
  }

  /** Listens in the addresses that there are now, and in no other. */
  async update() {
    const { addresses, port, server } = this.options;
    const wanted = new Set(addresses && this.isOpen ? addresses() : []);
    for (const [address, door] of this.doors) {
      if (wanted.has(address)) continue;
      door.close();
      this.doors.delete(address);
    }
    if (wanted.size === 0) for (const guest of this.guests) guest.destroy();
    for (const address of wanted) {
      if (this.doors.has(address)) continue;
      const door = createServer((guest) => {
        this.guests.add(guest);
        guest.once("close", () => this.guests.delete(guest));
        server.emit("connection", guest);
      });
      const isListening = await new Promise<boolean>((resolve) => {
        door.once("listening", () => resolve(true));
        // Another program has it, or the address is gone. It is tried again in a minute.
        door.on("error", () => resolve(false));
        door.listen({ host: address, port });
      });
      if (isListening) this.doors.set(address, door);
    }
  }

  close() {
    clearInterval(this.timer);
    for (const door of this.doors.values()) door.close();
    for (const guest of this.guests) guest.destroy();
    this.doors.clear();
  }

  private get isOpen() {
    return getSetting(this.options.db, "networkOpen");
  }
}
