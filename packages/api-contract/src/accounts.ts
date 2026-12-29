import { z } from "zod";

const isoDate = z.iso.datetime();

/** From the one that can do everything to the one that can do least. */
export const roles = ["admin", "editor", "reader", "child"] as const;
export const roleSchema = z.enum(roles);
export type Role = z.infer<typeof roleSchema>;

export const MIN_PASSWORD = 8;
/** Any letter of any language, but nothing that cannot be seen: two names must not look the same. */
export const userNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^\p{C}]+$/u);
/** The top is there because a password as long as a book would keep the server busy. */
const passwordSchema = z.string().max(200);
export const newPasswordSchema = passwordSchema.min(MIN_PASSWORD);
export const ageSchema = z.number().int().min(0).max(99);

export const accountSchema = z.object({ id: z.string(), name: z.string(), role: roleSchema });
export type Account = z.infer<typeof accountSchema>;

/** The first thing the app asks: whether there is anybody, and who it is. */
export const sessionStateSchema = z.discriminatedUnion("state", [
  /** Nobody has an account yet. From another device a code is needed, which the server writes in its window. */
  z.object({ state: z.literal("setup"), needsCode: z.boolean() }),
  z.object({ state: z.literal("signedOut") }),
  z.object({ state: z.literal("signedIn"), account: accountSchema }),
]);
export type SessionState = z.infer<typeof sessionStateSchema>;

export const newAccountSchema = z.object({ name: userNameSchema, password: newPasswordSchema });
export type NewAccount = z.infer<typeof newAccountSchema>;
export const setupSchema = newAccountSchema.extend({ code: z.string().max(40).optional() });
export type Setup = z.infer<typeof setupSchema>;

export const signInSchema = z.object({
  name: z.string().max(200),
  password: passwordSchema,
  /** Stays when the browser is closed. */
  keep: z.boolean().default(false),
});
export type SignIn = z.input<typeof signInSchema>;

export const deviceSchema = z.object({
  type: z.enum(["computer", "phone", "tablet"]),
  /** Name of the browser, if it says it. */
  browser: z.string().nullable(),
});
export type Device = z.infer<typeof deviceSchema>;

export const deviceSessionSchema = z.object({
  id: z.string(),
  device: deviceSchema,
  lastSeenAt: isoDate,
  /** The one that is asking. */
  current: z.boolean(),
});
export type DeviceSession = z.infer<typeof deviceSessionSchema>;

export const accountDetailSchema = accountSchema.extend({
  passwordChangedAt: isoDate.nullable(),
  sessions: z.array(deviceSessionSchema),
});
export type AccountDetail = z.infer<typeof accountDetailSchema>;

export const passwordChangeSchema = z.object({ current: passwordSchema, next: newPasswordSchema });
export type PasswordChange = z.infer<typeof passwordChangeSchema>;
export const passwordProofSchema = z.object({ password: passwordSchema });

/** The one there always is. It has no name until somebody gives it one. */
export const FIRST_LIBRARY = "main";
/** Libraries that the person can use. The one of a new work is chosen only when there are several. */
export const librarySchema = z.object({ id: z.string(), name: z.string() });
export type Library = z.infer<typeof librarySchema>;

const permissionsSchema = z.object({
  role: roleSchema,
  /** Only for a child. */
  maxAge: ageSchema.nullable(),
  /** Whoever administers sees them all, whatever it says here. */
  libraryIds: z.array(z.string()).max(1000),
});
export type Permissions = z.infer<typeof permissionsSchema>;

export const personSchema = accountSchema.extend({
  ...permissionsSchema.shape,
  lastSeenAt: isoDate.nullable(),
});
export type Person = z.infer<typeof personSchema>;
export const permissionsInputSchema = permissionsSchema;

export const invitationSchema = permissionsSchema.extend({
  id: z.string(),
  token: z.string(),
  /** Whose password can be chosen again with it. Null in one for somebody new. */
  person: z.string().nullable(),
  expiresAt: isoDate,
});
export type Invitation = z.infer<typeof invitationSchema>;

/** What the link says before it is used. */
export const invitationGreetingSchema = invitationSchema.pick({ person: true });
export type InvitationGreeting = z.infer<typeof invitationGreetingSchema>;
/** The name is only needed by somebody new. */
export const acceptSchema = z.object({ name: userNameSchema.optional(), password: newPasswordSchema });
export type Accept = z.infer<typeof acceptSchema>;

export const libraryDetailSchema = librarySchema.extend({
  works: z.number().int(),
  /** Bytes of its texts' media. */
  size: z.number(),
  people: z.array(z.string()),
});
export type LibraryDetail = z.infer<typeof libraryDetailSchema>;
export const libraryInputSchema = z.object({ name: z.string().trim().min(1).max(100) });
