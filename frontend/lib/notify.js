// Replaces the blocking window.alert / window.confirm dialogs. The calls don't touch React
// directly: they dispatch an event that <NotifyHost /> (mounted once in main.jsx) listens
// for and renders. That keeps this usable from any handler, async or not.
const TOAST_EVENT = "gnc:toast";
const CONFIRM_EVENT = "gnc:confirm";
const PROMPT_EVENT = "gnc:prompt";

// Most existing call sites pass only a message, so the toast's look (success / error /
// info) is inferred from its wording when no explicit type is given.
const ERROR_WORDS = /xəta|alınmadı|uğursuz|error|failed|could not|cannot|ошибк|не удалось|невозможно/i;
const SUCCESS_WORDS = /uğurla|göndərildi|yükləndi|silindi|saxlanıldı|təsdiqləndi|yeniləndi|success|saved|sent|deleted|downloaded|updated|успешно|сохран|отправлен|удал|скачан|🎉/i;

function inferType(message) {
  if (ERROR_WORDS.test(message)) return "error";
  if (SUCCESS_WORDS.test(message)) return "success";
  return "info";
}

/** Shows a toast. `type` is "success" | "error" | "info"; inferred when omitted. */
export function notify(message, type) {
  const text = String(message);
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message: text, type: type || inferType(text) } }));
}

/** Resolves true/false once the user answers the modal. */
export function confirmAsync(message) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(CONFIRM_EVENT, { detail: { message: String(message), resolve } }));
  });
}

/** Resolves the typed value, or null if the user cancels. */
export function promptAsync(message, { placeholder = "", inputType = "text" } = {}) {
  return new Promise((resolve) => {
    window.dispatchEvent(
      new CustomEvent(PROMPT_EVENT, { detail: { message: String(message), placeholder, inputType, resolve } })
    );
  });
}

export const NOTIFY_EVENTS = { TOAST_EVENT, CONFIRM_EVENT, PROMPT_EVENT };
