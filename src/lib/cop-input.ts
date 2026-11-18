/** Formatted pesos are presentation only; calculations and FormData use digits. */
export function parseCopInput(value: string): string | null {
  const amount = value.trim().replace(/^(?:COP\s*)?\$?\s*/i, "");
  if (!/^\d*$|^\d{1,3}(?:\.\d{3})+$|^\d{1,3}(?:[ \u00a0\u202f]\d{3})+$/.test(amount)) return null;
  return digitsOnly(amount);
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
}

export function formatCopInput(value: string | number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function editCopInput(previous: string, value: string, selection: number, inputType = "", insertedText?: string | null) {
  const editingDigits = inputType === "insertText" || inputType.startsWith("delete");
  if (editingDigits && (!/^[\d.]*$/.test(value) || (insertedText && !/^\d+$/.test(insertedText)))) return null;
  const previousDisplay = formatCopInput(previous);
  if (editingDigits && value.split(".").length > previousDisplay.split(".").length) return null;
  let raw = editingDigits ? digitsOnly(value) : parseCopInput(value);
  if (raw === null) return null;
  const leadingZerosRemoved = value.replace(/\D/g, "").length - raw.length;
  let digitsBeforeCaret = Math.max(0, value.slice(0, selection).replace(/\D/g, "").length - leadingZerosRemoved);

  // A separator is inserted by us: deleting it must not trap the caret there.
  if (raw === previous && value.length < previousDisplay.length) {
    const backward = inputType === "deleteContentBackward";
    if (backward || inputType === "deleteContentForward") {
      const index = Math.max(0, digitsBeforeCaret - (backward ? 1 : 0));
      raw = raw.slice(0, index) + raw.slice(index + 1);
      if (backward) digitsBeforeCaret = index;
    }
  }

  const normalized = raw.replace(/^0+(?=\d)/, "");
  digitsBeforeCaret = Math.max(0, digitsBeforeCaret - (raw.length - normalized.length));
  const formatted = formatCopInput(normalized);
  let caret = 0;
  let digits = 0;
  while (caret < formatted.length && digits < digitsBeforeCaret) {
    if (/\d/.test(formatted[caret])) digits++;
    caret++;
  }
  return { raw: normalized, formatted, caret };
}
