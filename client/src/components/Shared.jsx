import { AlertCircle, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";

export function LoadingState({ label = "Loading..." }) {
  return (
    <div
      aria-live="polite"
      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-5 py-4 text-sm text-white/70"
      role="status"
    >
      <LoaderCircle aria-hidden="true" className="animate-spin text-lime-400" size={18} />
      {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div
      className="flex flex-col gap-4 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-5 text-sm text-rose-100 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <span className="flex items-start gap-2">
        <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0" size={18} />
        {message}
      </span>
      {onRetry ? (
        <button className="button-secondary shrink-0" onClick={onRetry} type="button">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-6 py-10 text-center">
      <h3 className="font-semibold text-white">{title}</h3>
      {children ? <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/55">{children}</p> : null}
    </div>
  );
}

export function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.22em] text-lime-400">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-6 text-white/60">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, error, className = "", ...props }) {
  const errorId = props.id ? `${props.id}-error` : undefined;
  return (
    <div className={className}>
      <label className="mb-2 block text-sm font-medium text-white/80" htmlFor={props.id}>
        {label}
      </label>
      <input
        {...props}
        aria-describedby={error ? errorId : props["aria-describedby"]}
        aria-invalid={Boolean(error)}
        className={`field-input ${props.className || ""}`}
      />
      {error ? (
        <p className="mt-1 text-xs text-rose-200" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormError({ children }) {
  if (!children) {
    return null;
  }
  return (
    <p className="rounded-xl border border-rose-300/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-100" role="alert">
      {children}
    </p>
  );
}

export function AuthPrompt({ children = "Sign in to use this feature." }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm text-white/70">
      {children}{" "}
      <Link className="font-semibold text-lime-300 underline-offset-4 hover:underline" to="/login">
        Sign in
      </Link>
    </div>
  );
}
