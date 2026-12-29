import { z } from "zod";

/** What browsers give to receive notices: an address of their maker, and the keys that only they can open. */
export const noticeAddressSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{80,100}={0,2}$/),
    auth: z.string().regex(/^[\w-]{16,40}={0,2}$/),
  }),
  /** For the hours in which nobody wants to be disturbed. */
  timeZone: z.string().max(100),
});
export type NoticeAddress = z.infer<typeof noticeAddressSchema>;

export const noticeStatusSchema = z.object({
  /** Of this server. The browser only takes notices signed with it. */
  publicKey: z.string(),
  /** Where the notices for this device go now. */
  endpoint: z.string().nullable(),
});
export type NoticeStatus = z.infer<typeof noticeStatusSchema>;

/** What is said to a device. The device puts it into words. */
export type Notice =
  | { type: "welcome" }
  | { type: "download"; workId: string; title: string }
  | { type: "reminder"; reading: { title: string; chapterId: string; number: string } | null }
  | { type: "import"; importId: string; name: string }
  | {
      type: "chapters";
      chapters: number;
      works: number;
      /** Only the first ones, with the first chapter to read of each. */
      first: { workId: string; title: string; chapterId: string; number: string }[];
    };
