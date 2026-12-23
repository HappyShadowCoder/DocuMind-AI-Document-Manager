/**
 * src/lib/chat-title.ts
 *
 * Generates clean, concise titles for PDF chat sessions based on user queries.
 */

export function generateChatTitle(query: string): string {
  const q = query.toLowerCase().trim();

  // 1. Common PDF analysis intents get polished concise titles
  if (/\b(about|overview|summary|summarize|what is this|tell me about|describe|brief|tldr|tl;dr|key takeaways)\b/i.test(q)) {
    return "Document Summary";
  }
  if (/\b(compare|comparison|difference|differences|versus|vs\b|contrast)\b/i.test(q)) {
    return "Document Comparison";
  }
  if (/\b(cost|price|budget|invoice|total|amount|revenue|expense|payment|financial|salary|fee)\b/i.test(q)) {
    return "Financial Details";
  }
  if (/\b(date|dates|deadline|timeline|schedule|when|milestone|period|expiration|expiry)\b/i.test(q)) {
    return "Dates & Timeline";
  }
  if (/\b(author|authors|organization|company|publisher|sender|recipient|who wrote|parties|prepared by)\b/i.test(q)) {
    return "Authors & Parties";
  }
  if (/\b(action items?|next steps?|recommendation|recommendations|conclusion|conclusions|todo|requirements?)\b/i.test(q)) {
    return "Key Takeaways & Actions";
  }
  if (/\b(clause|clauses|terms|conditions|obligation|liability|policy|agreement|contract|warranty)\b/i.test(q)) {
    return "Terms & Clauses";
  }
  if (/\b(table|figure|chart|metric|metrics|data|numbers?|statistic|statistics|results?)\b/i.test(q)) {
    return "Data & Metrics";
  }
  if (/\b(keyword|keywords|topic|topics|tags?|category|categories|table of contents|outline|sections?)\b/i.test(q)) {
    return "Topics & Structure";
  }
  if (/\b(reference|references|citation|citations|source|sources|link|appendix|id|doi)\b/i.test(q)) {
    return "References & Citations";
  }

  // 2. Fallback: Clean user query naturally
  let clean = query
    .replace(/[#*`_]/g, "")
    .replace(/[?!.]+$/, "")
    .replace(/\s+/g, " ")
    .trim();

  clean = clean.replace(/^(can you (please )?|could you (please )?|please |kindly )/i, "");
  if (!clean) return "New Conversation";

  const capped = clean.charAt(0).toUpperCase() + clean.slice(1);
  if (capped.length <= 42) return capped;

  const truncated = capped.slice(0, 42);
  const lastSpace = truncated.lastIndexOf(" ");
  return (lastSpace > 24 ? truncated.slice(0, lastSpace) : truncated) + "…";
}
