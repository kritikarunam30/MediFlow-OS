/** The building blocks every screen shares. Change a colour or size here, not on a page. */
import { useEffect, useId, useRef, useState } from "react";

const BUTTONS = {
  primary: "bg-brand text-white hover:bg-brand-strong disabled:bg-slate-200 disabled:text-ink-muted",
  secondary: "border border-line-strong bg-white text-ink hover:bg-slate-100 disabled:bg-slate-100 disabled:text-ink-muted",
  danger: "border border-red-400 bg-white text-red-700 hover:bg-red-50 disabled:text-ink-muted",
};

/** Also for links that look like buttons. 44 px high on phones, for fingers. */
export const buttonClass = (variant = "primary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed md:min-h-10 ${BUTTONS[variant]}`;

export const linkClass = "font-semibold text-brand underline underline-offset-2 hover:text-brand-strong";

export const Button = ({ variant, className = "", ...props }) => (
  <button type="button" className={`${buttonClass(variant)} ${className}`} {...props} />
);

/** A button that asks first, in place, and gives the focus back when the answer is no. */
export const ConfirmButton = ({ children, question, confirmLabel, keepLabel, onConfirm, disabled }) => {
  const [asking, setAsking] = useState(false);
  const trigger = useRef(null);
  const keep = useRef(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (asking) keep.current.focus();
    else if (wasAsking.current) trigger.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button ref={trigger} type="button" disabled={disabled} className={buttonClass("danger")} onClick={() => setAsking(true)}>
        {children}
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label={question}
      className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3"
      onKeyDown={(event) => event.key === "Escape" && setAsking(false)}
    >
      <p className="w-full text-sm font-semibold text-red-900">{question}</p>
      <button ref={keep} type="button" className={buttonClass("secondary")} onClick={() => setAsking(false)}>
        {keepLabel}
      </button>
      <Button variant="danger" onClick={() => { setAsking(false); onConfirm(); }}>{confirmLabel}</Button>
    </div>
  );
};

export const fieldClass =
  "mt-1.5 block w-full rounded-lg border border-line-strong bg-white px-3 py-2.5 text-base font-normal text-ink placeholder:text-ink-muted disabled:bg-slate-100 disabled:text-ink-muted md:text-sm";

/** A label around its field, so a click on the words works and screen readers read them. */
export const Field = ({ label, className = "", children }) => (
  <label className={`block text-sm font-semibold ${className}`}>
    {label}
    {children}
  </label>
);

/** Pick one of a few views or settings. */
export const Choice = ({ label, options, value, onChange, disabled }) => (
  <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-200 p-1">
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        aria-pressed={value === option.id}
        disabled={disabled}
        onClick={() => onChange(option.id)}
        className={`min-h-11 rounded-md px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed md:min-h-9 ${
          value === option.id ? "bg-white text-ink shadow-sm" : "text-ink-muted hover:text-ink"
        }`}
      >
        {option.label}
      </button>
    ))}
  </div>
);

export const Card = ({ title, action, className = "", children }) => {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined} className={`min-w-0 rounded-xl border border-line bg-white p-4 sm:p-6 ${className}`}>
      {title && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id={id} className="text-lg font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
};

const TONES = {
  neutral: "border-line bg-slate-100 text-slate-700",
  success: "border-green-300 bg-green-50 text-green-900",
  warning: "border-amber-300 bg-amber-50 text-amber-900",
  error: "border-red-300 bg-red-50 text-red-800",
};
const ROLES = { success: "status", error: "alert" };

/** A message on the page. Results are read out by screen readers; `focus` also moves there. */
export const Alert = ({ tone = "neutral", focus = false, className = "", children }) => {
  const box = useRef(null);
  useEffect(() => {
    if (focus) box.current.focus();
  }, [focus]);
  return (
    <div ref={box} role={ROLES[tone]} tabIndex={focus ? -1 : undefined} className={`rounded-lg border px-4 py-3 text-sm ${TONES[tone]} ${className}`}>
      {children}
    </div>
  );
};

export const Badge = ({ tone = "neutral", children }) => (
  <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
);

export const Empty = ({ children }) => <p className="text-sm text-ink-muted">{children}</p>;
