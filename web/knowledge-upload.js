import { KoiApi } from "./api.js";

export function uploadKnowledgeDocument(projectId, file) {
  const form = new FormData();
  form.append("file", file);
  return KoiApi.uploadKnowledgeDocument(projectId, form);
}
