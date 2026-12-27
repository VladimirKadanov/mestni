/** What a form's server action answers: nothing yet, a problem to show, or done. */
export interface FormState {
  error?: string;
  ok?: string;
  /** Names of the inputs to mark as wrong. */
  fields?: string[];
}

export type FormAction = (state: FormState, form: FormData) => Promise<FormState>;

export const text = (form: FormData, name: string): string => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};
