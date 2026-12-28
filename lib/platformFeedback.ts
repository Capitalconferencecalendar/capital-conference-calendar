export const feedbackCategories = [
  "feature_suggestion",
  "technical_issue",
  "incorrect_conference_information",
  "missing_conference",
  "general_feedback",
] as const;

export type FeedbackCategory = (typeof feedbackCategories)[number];
export type FeedbackSection = "discovery" | "market_intel" | "workspace" | "account";

export const feedbackCategoryLabels: Record<FeedbackCategory, string> = {
  feature_suggestion: "Feature suggestion",
  technical_issue: "Technical issue",
  incorrect_conference_information: "Incorrect conference information",
  missing_conference: "Missing conference",
  general_feedback: "General feedback",
};

export type FeedbackInput = {
  category: FeedbackCategory;
  message: string;
  section: FeedbackSection;
  eventId: string | null;
  mayContact: boolean;
  requestId: string;
};

export function validateFeedback(value: unknown): FeedbackInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!feedbackCategories.includes(input.category as FeedbackCategory)) return null;
  if (input.section !== "discovery" && input.section !== "market_intel" &&
      input.section !== "workspace" && input.section !== "account") return null;
  if (input.section === "account" && input.eventId != null) return null;
  if (typeof input.message !== "string" || input.message.trim().length < 10 || input.message.length > 4000) return null;
  if (typeof input.mayContact !== "boolean") return null;
  if (typeof input.requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId)) return null;
  if (input.eventId !== null && input.eventId !== undefined &&
    (typeof input.eventId !== "string" || !/^rec[A-Za-z0-9]{14}$/.test(input.eventId))) return null;
  return {
    category: input.category as FeedbackCategory,
    message: input.message.trim(),
    section: input.section,
    eventId: (input.eventId as string | null | undefined) || null,
    mayContact: input.mayContact,
    requestId: input.requestId,
  };
}
