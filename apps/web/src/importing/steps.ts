export const stepIds = ["files", "destination", "chapters", "data"] as const;
export type StepId = (typeof stepIds)[number];
