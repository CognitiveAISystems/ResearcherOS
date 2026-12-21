import { Marked } from "./vendor-marked.mjs";

function escapeText(text) {
  const el = document.createElement("span");
  el.textContent = text;
  return el.innerHTML;
}

const chat = new Marked({
  breaks: true,
  renderer: {
    html: ({ text }) => escapeText(text),
    image: ({ text }) => escapeText(text),
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      const link = document.createElement("a");
      link.href = href;
      if (!["https:", "http:", "mailto:"].includes(link.protocol)) return label;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.innerHTML = label;
      return link.outerHTML;
    },
    code({ lang, text }) {
      if (lang !== "setup-progress") return false;
      return text.trim() ? `<div class="agent-chat-progress">${escapeText(text.trim())}</div>` : "";
    },
  },
});

// Format saved cycle messages too, without rewriting the conversation.
const sentences = new Intl.Segmenter("ru", { granularity: "sentence" });

export function formatAgentChatReply(text, purpose) {
  if (!text?.trim()) return "";
  if (purpose === "workflow_notice" && text.includes("?")) {
    text = text.split("\n").map(line => {
      if (!line.includes("?") || line.startsWith("```")) return line;
      return Array.from(sentences.segment(line), ({segment}) => {
        const question = segment.trim();
        if (!question.endsWith("?") || question.startsWith("**") || question.startsWith("`")) return segment;
        return `\n\n**${question}**\n\n`;
      }).join("").trim();
    }).join("\n");
  }
  return `<div class="chat-markdown">${chat.parse(text).trim()}</div>`;
}
