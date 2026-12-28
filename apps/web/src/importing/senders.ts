import { uploadImportFile } from "@app/api-contract/upload";
import { api } from "../api.ts";
import { FileSender } from "./sender.ts";

/** They outlive their screen, so that the files keep going while something else is looked at. */
const senders = new Map<string, FileSender>();

export function senderFor(importId: string): FileSender {
  let sender = senders.get(importId);
  if (!sender) {
    sender = new FileSender({
      send: (name, file, options) => uploadImportFile(importId, name, file, options),
      remove: (name) => api.removeImportFile(importId, name),
    });
    senders.set(importId, sender);
  }
  return sender;
}

export const forgetSender = (importId: string) => void senders.delete(importId);
