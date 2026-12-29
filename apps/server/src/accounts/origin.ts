import type { FastifyRequest } from "fastify";

const READS = /^(?:GET|HEAD|OPTIONS)$/;
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])$/;
const LOCAL_ADDRESS = /^(?:127\.|::1$|::ffff:127\.)/;

/** Whether another site is trying to change something with the session that the browser has here. */
export function isFromElsewhere({ method, headers, host }: FastifyRequest): boolean {
  if (READS.test(method)) return false;
  // What the browser says by itself. It does not say it in a connection that is not secure.
  const site = headers["sec-fetch-site"];
  if (site !== undefined) return site !== "same-origin" && site !== "none";
  const { origin } = headers;
  if (origin === undefined) return false;
  return !URL.canParse(origin) || new URL(origin).host !== new URL(`http://${host}`).host;
}

/** Whether it is asked from the same computer, and not through something that passes on what others ask. */
export function isFromHere({ socket, hostname, headers }: FastifyRequest): boolean {
  const isPassedOn = "x-forwarded-for" in headers || "forwarded" in headers || "x-real-ip" in headers;
  return LOCAL_ADDRESS.test(socket.remoteAddress ?? "") && LOCAL_HOST.test(hostname) && !isPassedOn;
}
