export type ExternalCourseInput = {
  course_id: string;
  question: string;
  language: "en" | "de" | "vi";
};

export type ExternalCourseReview =
  | { kind: "unsupported" }
  | {
      kind: "review";
      ticket: string;
      expires_at: string;
      question: string;
      excerpts: { id: string; text: string; name: string; page: number | null }[];
    };

export type ExternalCourseConsent = ExternalCourseInput & {
  ticket: string;
  consent: true;
};
