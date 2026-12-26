import { messages } from "@/lib/messages/en";

const ids: Record<string, string> = {
  host_page_id: "host",
  description_md: "description",
  cover_path: "cover",
};

// Show the same message beside the offending control and in the form alert.
// Clear custom validity immediately so a later submit can reach server validation.
export function explainEventError({ field, error }: { field?: string; error: string }) {
  if (!field) return error;
  const hints: Record<string, string> = messages.eventValidation;
  const message = hints[field] ?? error;
  const input = document.getElementById(ids[field] ?? field);
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) {
    // Optional sections are folded; a hidden control can't take focus.
    input.closest("details")?.setAttribute("open", "");
    input.focus();
    input.setCustomValidity(message);
    input.reportValidity();
    input.setCustomValidity("");
  }
  return message;
}
