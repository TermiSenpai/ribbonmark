import type { ErrorCode } from "@app/api-contract";

const STATUS: Partial<Record<ErrorCode, number>> = {
  notFound: 404,
  "folder.notFound": 404,
  "folder.noChapters": 422,
  "folder.alreadyLinked": 409,
  "work.linked": 409,
  "draft.conflict": 409,
  "file.unsupported": 415,
  "file.tooLarge": 413,
  "import.notReady": 409,
};

/** Something that cannot be done, with the reason that the client will explain. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  constructor(code: ErrorCode) {
    super(code);
    this.name = "Refusal";
    this.code = code;
    this.statusCode = STATUS[code] ?? 400;
  }
}
