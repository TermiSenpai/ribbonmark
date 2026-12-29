import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { restoreBackup } from "./backup.ts";
import { HomeNetwork, homeAddresses } from "./network.ts";
import { createServer, type ServerOptions } from "./server.ts";

export type RunningOptions = Omit<ServerOptions, "onRestore" | "network"> & {
  port: number;
  /** Where to listen. Without it, only this computer, and the house if whoever administers wants. */
  host?: string;
  /** The ones of this computer in the house. */
  addresses?: () => string[];
};

const HERE = "127.0.0.1";

/** The server, listening. When it is told to go back to a copy, it stops, changes its data and starts again. */
export async function runServer({ port: wanted, host, addresses, ...options }: RunningOptions) {
  let port = wanted;
  let isClosing = false;
  let changing: Promise<void> = Promise.resolve();

  const start = async () => {
    const network: { current?: HomeNetwork } = {};
    const server = await createServer({
      ...options,
      network: () => network.current,
      onRestore: (name) => {
        changing = changing.then(() => restore(name));
      },
    });
    await server.app.listen({ host: host ?? HERE, port });
    port = (server.app.server.address() as AddressInfo).port;
    // Without the pages there is nothing to see from another device: they come from somewhere else.
    network.current = new HomeNetwork({
      db: server.db,
      events: server.events,
      server: server.app.server,
      port,
      addresses: host === undefined ? (addresses ?? homeAddresses) : null,
      isOpen: host !== undefined && !/^(?:localhost|127\..*|::1)$/.test(host),
    });
    await network.current.update();
    return { ...server, network: network.current };
  };

  const stop = async () => {
    current.network.close();
    await current.close();
  };

  const restore = async (name: string) => {
    if (isClosing) return;
    const { dataDir } = options;
    const folder = options.backupDir ?? join(dataDir, "backups");
    await stop();
    const error = await restoreBackup({ dataDir, folder, name }).then(
      () => null,
      (reason: Error) => reason,
    );
    // Whatever happened, there has to be a server: without the copy, with what there was.
    current = await start();
    if (error) current.app.log.error(error, "restore");
    current.events.add(error ? "backup.failed" : "backup.restored", { detail: name });
  };

  let current = await start();
  return {
    get port() {
      return port;
    },
    get setupCode() {
      return current.setupCode;
    },
    get isSetUp() {
      return current.isSetUp();
    },
    close: async () => {
      isClosing = true;
      await changing;
      await stop();
    },
  };
}
