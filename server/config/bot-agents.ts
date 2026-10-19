/**
 * Which visitors are crawlers and agents rather than people, told by
 * User-Agent. One list, used by the demo to keep bots on the shared read-only
 * view (a bot must never take one of the capped private copies) and by
 * robots.txt to name the AI crawlers it welcomes.
 *
 * Pure, so tests/server/bot-agents.spec.ts can hold it on its own. A
 * User-Agent is self-declared: this keeps well-behaved crawlers off the
 * copies, it is not a defence against someone who lies. The copy caps in
 * demo-sandbox-policy.ts are what bound the rest.
 */

/** AI crawlers and answer-engine agents, as they name themselves. Also written into robots.txt. */
export const AI_CRAWLER_NAMES: readonly string[] = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Googlebot",
  "Bingbot",
  "Applebot",
  "Applebot-Extended",
  "Amazonbot",
  "Bytespider",
  "CCBot",
  "cohere-ai",
  "DuckDuckBot",
  "meta-externalagent",
  "Meta-ExternalFetcher",
  "FacebookBot",
  "MistralAI-User",
  "YouBot",
];

/** Matched case-insensitively anywhere in the User-Agent. */
const BOT_PATTERNS: readonly RegExp[] = [
  ...AI_CRAWLER_NAMES.map((name) => new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")),
  /\bbot\b/i,
  /bot\//i,
  /crawl/i,
  /spider/i,
  /slurp/i,
  /scrap(?:e|er|y)\b/i,
  /headlesschrome/i,
  /lighthouse/i,
  /larven/i,
  /facebookexternalhit/i,
  /twitterbot|linkedinbot|slackbot|discordbot|telegrambot|whatsapp/i,
  /ahrefs|semrush|mj12|dotbot|petalbot|yandex|baiduspider|sogou|bingpreview/i,
  /\b(?:curl|wget|python-requests|python-urllib|aiohttp|httpx|go-http-client|okhttp|libwww-perl|node-fetch|undici|axios|java)\b/i,
];

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return BOT_PATTERNS.some((pattern) => pattern.test(userAgent));
}
