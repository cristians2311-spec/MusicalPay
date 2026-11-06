"use client";

import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { editCopInput, formatCopInput } from "@/lib/cop-input";

type MoneyInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "inputMode" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"> & {
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  min?: number;
  max?: number;
};

export function MoneyInput({ value, defaultValue = "", onValueChange, name, min = 0, max, disabled, ...props }: MoneyInputProps) {
  const [localValue, setLocalValue] = useState(String(defaultValue));
  const raw = value === undefined ? localValue : String(value);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    element.setCustomValidity(raw !== "" && (Number(raw) < min || (max !== undefined && Number(raw) > max))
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
    const reset = () => setLocalValue(String(defaultValue));
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue, value]);

  return <>
    <input {...props} ref={input} type="text" inputMode="numeric" maxLength={props.maxLength ?? 18} disabled={disabled} value={formatCopInput(raw)} onChange={(event) => {
      const element = event.currentTarget;
      const next = editCopInput(raw, element.value, element.selectionStart ?? element.value.length, (event.nativeEvent as InputEvent).inputType);
      if (!next) {
        element.value = formatCopInput(raw);
        return;
      }
      caret.current = next.raw === raw ? null : next.caret;
      element.value = next.formatted;
      element.setSelectionRange(next.caret, next.caret);
      if (value === undefined) setLocalValue(next.raw);
      onValueChange?.(next.raw);
    }} />
    {name ? <input type="hidden" name={name} value={raw} disabled={disabled} /> : null}
  </>;
}
