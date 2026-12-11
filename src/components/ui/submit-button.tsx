"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useFormStatus } from "react-dom";

type SubmitButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "children"> & {
  children: ReactNode;
  pendingLabel?: string;
};

export function SubmitButton({ children, pendingLabel = "Guardando…", className = "primary-button", disabled, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return <button {...props} aria-busy={pending} className={className} disabled={disabled || pending} type="submit">{pending ? pendingLabel : children}</button>;
}
