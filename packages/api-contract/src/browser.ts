import { z } from "zod";

// The content security policy forbids generated code, so zod must not even try it.
// Import this before anything that builds a schema.
z.config({ jitless: true });
