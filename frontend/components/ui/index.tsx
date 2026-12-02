"use client";
import {
  useEffect,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  X,
  Inbox,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { clsx } from "clsx";
import { ApiError, errorFields, statusMessages } from "@/lib/errors";
export function Button({
  className,
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
}) {
  return <button className={clsx("button", variant, className)} {...props} />;
}
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx("input", props.className)} />;
}
export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`card ${className}`}>{children}</section>;
}
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
export function StatusBadge({ status }: { status: string }) {
  const positive = [
    "PAID",
    "CONFIRMED",
    "COMPLETED",
    "REFUNDED",
    "Accepted",
    "Active",
  ].includes(status);
  const negative = [
    "FAILED",
    "PAYMENT_FAILED",
    "REFUND_FAILED",
    "CANCELLED",
    "Revoked",
    "Expired",
    "NO_SHOW",
    "EXPIRED",
    "Inactive",
  ].includes(status);
  const Icon = positive ? CheckCircle2 : negative ? AlertCircle : Clock3;
  return (
    <span
      className={clsx(
        "badge",
        positive ? "positive" : negative ? "negative" : "pending",
      )}
    >
      <Icon size={14} aria-hidden="true" />
      {status.replaceAll("_", " ").toLowerCase()}
    </span>
  );
}
export function Skeleton() {
  return (
    <div role="status" aria-label="Loading" className="skeleton-group">
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
export function Empty({
  title = "Nothing here yet",
  description = "Items will appear here when available.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Inbox size={36} aria-hidden="true" />
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  const fields =
    error instanceof ApiError
      ? errorFields(error.body)
      : {
          detail:
            error instanceof Error
              ? error.message
              : "Unable to complete the request.",
        };
  return (
    <div className="alert error" role="alert" tabIndex={-1}>
      <strong>
        {error instanceof ApiError
          ? statusMessages[error.status] || "Please check this request."
          : "Please check this request."}
      </strong>
      <ul>
        {Object.entries(fields).map(([key, text]) => (
          <li key={key}>
            {!["detail", "non_field_errors"].includes(key) && (
              <strong>{key.replaceAll("_", " ")}: </strong>
            )}
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const seconds = error instanceof ApiError ? error.retryAfter : 0;
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    if (!seconds) return;
    const until = Date.now() + seconds * 1000;
    const timer = setInterval(
      () => setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000))),
      1000,
    );
    return () => clearInterval(timer);
  }, [seconds]);
  return (
    <div className="error-state">
      <FormError error={error} />
      {retry && (
        <Button variant="secondary" onClick={retry} disabled={remaining > 0}>
          {remaining > 0 ? `Retry in ${remaining}s` : "Try again"}
        </Button>
      )}
    </div>
  );
}
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  busy,
  children,
  confirmLabel = "Confirm",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  busy?: boolean;
  children?: ReactNode;
  confirmLabel?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
          {children}
          <div className="button-row">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Go back
            </Button>
            <Button disabled={busy} onClick={onConfirm}>
              {busy ? "Working…" : confirmLabel}
            </Button>
          </div>
          <Dialog.Close
            className="dialog-close"
            aria-label="Close"
            disabled={busy}
          >
            <X size={20} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Pagination({
  page,
  next,
  previous,
  count,
  onChange,
}: {
  page: number;
  next: string | null;
  previous: string | null;
  count: number;
  onChange: (n: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="pagination">
      <span>
        {count} result{count === 1 ? "" : "s"} · Page {page}
      </span>
      <div>
        <Button
          variant="ghost"
          disabled={!previous}
          onClick={() => onChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={18} />
        </Button>
        <Button
          variant="ghost"
          disabled={!next}
          onClick={() => onChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={18} />
        </Button>
      </div>
    </nav>
  );
}
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  caption,
}: {
  rows: T[];
  columns: { label: string; render: (row: T) => ReactNode }[];
  rowKey: (row: T) => string | number;
  caption: string;
}) {
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.label}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
