import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary";

/**
 * Bold Satoshi action button. Primary is a solid violet fill; secondary is a
 * bordered ghost. Full-width by default so pairs sit in an even `.btns` row.
 */
export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const base =
    "min-h-[46px] flex-1 rounded-[11px] font-sans text-[13.5px] font-bold tracking-[-0.01em] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:opacity-40";
  const look =
    variant === "primary"
      ? "border border-accent bg-accent text-white hover:bg-accent-deep"
      : "border border-line bg-transparent text-text hover:border-accent/60";
  return <button className={`${base} ${look} ${className}`} {...props} />;
}
