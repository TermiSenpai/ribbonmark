/** Made by `translations.ts`, beside `vite.config.ts`. */
declare module "virtual:languages" {
  export const languages: {
    code: string;
    /** How much of it is translated. */
    percent: number;
    manifest: string;
    load: () => Promise<Record<string, unknown>>;
  }[];
}
