export interface RenderedEmailTemplate {
  subject: string;
  previewText?: string;
  html: string;
  text: string;
}

export type EmailTemplate<TPayload> = (payload: TPayload) => RenderedEmailTemplate;

export function renderTemplate<TPayload>(
  template: EmailTemplate<TPayload>,
  payload: TPayload,
): RenderedEmailTemplate {
  return template(payload);
}
