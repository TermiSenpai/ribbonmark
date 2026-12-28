import { api, positions, queries, queryClient, refreshActivity, refreshWorks } from "../api.ts";

/** Starts a work from its beginning. What was read is kept among its earlier readings. Returns the first chapter. */
export async function readAgain(workId: string): Promise<string | undefined> {
  // Places that the server does not know yet belong to the reading that ends.
  await positions.sendPending();
  await api.startAgain(workId);
  await Promise.all([refreshWorks(), refreshActivity()]);
  const work = await queryClient.fetchQuery(queries.work(workId));
  return work.chapters[0]?.id;
}
