import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--accent-leaf)] text-white shadow-[var(--shadow-pill-active)] hover:bg-[var(--accent-leaf-hover)] disabled:opacity-60",
  secondary:
    "bg-[var(--surface-secondary-btn)] text-[var(--ink-primary)] hover:bg-[var(--surface-secondary-btn-hover)] disabled:opacity-60",
  ghost:
    "bg-transparent text-[var(--ink-primary)] hover:bg-[var(--surface-card-hover)] disabled:opacity-60",
  danger:
    "bg-[var(--accent-danger)] text-white hover:bg-[var(--accent-danger-hover)] disabled:opacity-60",
  dangerGhost:
    "bg-transparent text-[var(--ink-danger)] hover:bg-[var(--surface-danger-soft)] disabled:opacity-60",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3.5 py-1.5 text-sm",
  md: "min-h-11 px-4.5 py-2 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className = "",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-medium transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-leaf)] disabled:cursor-not-allowed disabled:active:scale-100 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    />
  );
}
