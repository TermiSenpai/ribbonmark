/** Why a file cannot be read at all. The client puts it into words. */
export type ImportErrorCode =
  "import.damaged" | "import.protected" | "import.tooLarge" | "import.unsupported" | "import.nothing";

export class ImportRefusal extends Error {
  readonly code: ImportErrorCode;

  constructor(code: ImportErrorCode, cause?: unknown) {
    super(code, { cause });
    this.code = code;
  }
}
