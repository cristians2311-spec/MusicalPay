"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { editCopInput, formatCopInput, parseCopInput } from "@/lib/cop-input";

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "inputMode" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"> & {
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  min?: number;
  max?: number;
};

const formatError = "Escribe un importe en pesos enteros, como 1250 o 1.250.";

export function MoneyInput({ value, defaultValue = "", onValueChange, name, min = 0, max, disabled, onPaste, ...props }: MoneyInputProps) {
  const [localValue, setLocalValue] = useState(String(defaultValue));
  const [rejectedInput, setRejectedInput] = useState(false);
  const raw = value === undefined ? localValue : String(value);
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    element.setCustomValidity(rejectedInput ? formatError : raw !== "" && (Number(raw) < min || (max !== undefined && Number(raw) > max))
      ? `Escribe un valor ${max === undefined ? `mayor o igual a ${formatCopInput(min)}` : `entre ${formatCopInput(min)} y ${formatCopInput(max)}`} COP.`
      : "");
    if (caret.current !== null) {
      element.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });

  useEffect(() => {
    const form = input.current?.form;
    if (!form || value !== undefined) return;
    const reset = () => {
      setLocalValue(String(defaultValue));
      setRejectedInput(false);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue, value]);

  function applyEdit(element: HTMLInputElement, next: ReturnType<typeof editCopInput>) {
    if (!next) {
      element.value = formatCopInput(raw);
      setRejectedInput(true);
      return;
    }
    setRejectedInput(false);
    caret.current = next.raw === raw ? null : next.caret;
    element.value = next.formatted;
    element.setSelectionRange(next.caret, next.caret);
    if (value === undefined) setLocalValue(next.raw);
    onValueChange?.(next.raw);
  }

  const describedBy = [props["aria-describedby"], rejectedInput && errorId].filter(Boolean).join(" ") || undefined;
  return <>
    <input {...props} ref={input} type="text" inputMode="numeric" maxLength={props.maxLength ?? 18} disabled={disabled} value={formatCopInput(raw)}
      aria-invalid={rejectedInput || props["aria-invalid"]} aria-describedby={describedBy}
      onChange={(event) => {
        const element = event.currentTarget;
        const { inputType, data } = event.nativeEvent as InputEvent;
        applyEdit(element, editCopInput(raw, element.value, element.selectionStart ?? element.value.length, inputType, data));
      }}
      onPaste={(event) => {
        onPaste?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        const element = event.currentTarget;
        const pasted = parseCopInput(event.clipboardData.getData("text"));
        if (!pasted) return applyEdit(element, null);
        const start = element.selectionStart ?? element.value.length;
        const end = element.selectionEnd ?? start;
        const combined = element.value.slice(0, start) + pasted + element.value.slice(end);
        const edit = editCopInput(raw, combined, start + pasted.length, "insertText", pasted);
        applyEdit(element, edit && edit.formatted.length <= element.maxLength ? edit : null);
      }} />
    {name ? <input type="hidden" name={name} value={raw} disabled={disabled} /> : null}
    {rejectedInput ? <small id={errorId} className="field-error" role="alert">{formatError}</small> : null}
  </>;
}
