// Public interface of the module `ai` (ADR 0003, ADR 0013): the keeper's AI client (epic KI).
export { aiAccessRoutes } from "./ai-routes";
export type { AiAccessOptions } from "./ai-routes";
export { checkSentPhoto, sentUpload } from "./drafts/photo-input";
