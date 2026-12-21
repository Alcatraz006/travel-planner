import Link from "next/link";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary";
export function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props} />;
}
export function ActionLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: Variant }) {
  return <Link href={href} className={`button button-${variant}`}>{children}</Link>;
}
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card stack ${className}`}>{children}</section>;
}
export function TextField({ id, label, help, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; help?: string; error?: string }) {
  const descriptions = [help ? `${id}-help` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ");
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input {...props} id={id} aria-invalid={error ? true : undefined} aria-describedby={descriptions || undefined} />
    {help && <p className="field-help" id={`${id}-help`}>{help}</p>}
    {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
  </div>;
}
const statusText = { info: "Informasi", success: "Berhasil", warning: "Perlu perhatian", error: "Kesalahan" } as const;
export function StatusLabel({ tone = "info", children }: { tone?: keyof typeof statusText; children: ReactNode }) {
  return <p className={`status-label status-${tone}`}><span>{statusText[tone]}:</span> {children}</p>;
}
export function Chip({ selected, children, onClick }: { selected: boolean; children: ReactNode; onClick: () => void }) {
  return <button type="button" className="chip" aria-pressed={selected} onClick={onClick}>{children}</button>;
}
