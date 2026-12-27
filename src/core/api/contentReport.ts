// This report is a normal authenticated support ticket, not a public post.
export type ContentReportInput = {
  name: string;
  email: string;
  description: string;
  contentReference?: string;
  studio?: string;
};

export function isContentReportValid(input: ContentReportInput): boolean {
  return input.name.trim().length >= 2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()) &&
    input.description.trim().length >= 10 &&
    input.description.trim().length <= 2000;
}

export function buildContentReport(input: ContentReportInput) {
  if (!isContentReportValid(input)) throw new Error("Enter a valid name, email and description (10–2000 characters).");
  const studio = input.studio === "face" || input.studio === "audio" ? input.studio
    : input.studio === "fusion" || input.studio === "video" ? "fusion" : "other";
  const reference = typeof input.contentReference === "string" &&
    /^[a-zA-Z0-9:_-]{1,160}$/.test(input.contentReference) ? input.contentReference : undefined;
  return {
    name: input.name.trim(),
    email: input.email.trim(),
    topic: "general" as const,
    product_area: studio as "face" | "audio" | "fusion" | "other",
    priority: "high" as const,
    subject: "Offensive content report",
    message: input.description.trim(),
    attachment_urls: [],
    context: {
      source: "mobile_content_report",
      screen: "report_offensive_content",
      // A reference supplied by the client is for support triage only; not authorization.
      ...(reference ? { content_reference: reference } : {}),
    },
  };
}
