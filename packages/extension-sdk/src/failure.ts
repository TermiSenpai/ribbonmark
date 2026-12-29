export const failureCodes = [
  /** It is not an extension, or it is for another version of the app. */
  "extension.invalid",
  /** It threw an error, or gave something that makes no sense. */
  "extension.failed",
  "extension.tooSlow",
  "extension.noMemory",
  /** It wanted to talk with an address that it did not declare. */
  "extension.notAllowed",
  "extension.tooMany",
  /** What is on the other side does not answer, or answers with an error. */
  "extension.unreachable",
  /** The other side asks for a name and a password, or does not take these. */
  "extension.noAccess",
] as const;
export type FailureCode = (typeof failureCodes)[number];

/** Why an extension could not do what it was asked. `detail` is for whoever wrote it. */
export class ExtensionFailure extends Error {
  readonly code: FailureCode;
  readonly detail: string | undefined;
  constructor(code: FailureCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "ExtensionFailure";
    this.code = code;
    this.detail = detail?.slice(0, 500);
  }
}

export const isFailureCode = (code: unknown): code is FailureCode =>
  (failureCodes as readonly unknown[]).includes(code);
