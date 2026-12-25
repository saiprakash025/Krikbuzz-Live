import { useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { getApiErrorMessage, getApiValidationDetails } from "../api/client.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { Field, FormError } from "../components/Shared.jsx";

function validateForm(mode, values) {
  const errors = {};
  if (mode === "signup" && values.name.trim().length < 2) {
    errors.name = "Enter a name with at least 2 characters.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = "Enter a valid email address.";
  }
  if (!values.password) {
    errors.password = "Enter your password.";
  } else if (mode === "signup") {
    if (values.password.length < 8) {
      errors.password = "Use at least 8 characters.";
    } else if (new TextEncoder().encode(values.password).length > 72) {
      errors.password = "Password must be no longer than 72 UTF-8 bytes.";
    }
  }
  return errors;
}

export default function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate replace to="/matches" />;
  }

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: "" }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const validationErrors = validateForm(mode, values);
    setErrors(validationErrors);
    setApiError("");
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await signup({
          name: values.name.trim(),
          email: values.email.trim(),
          password: values.password
        });
      } else {
        await login({ email: values.email.trim(), password: values.password });
      }
      const nextLocation = location.state?.from;
      navigate(nextLocation?.pathname || "/matches", { replace: true });
    } catch (requestError) {
      const details = getApiValidationDetails(requestError);
      const fieldErrors = {};
      for (const detail of details) {
        if (detail.field && ["name", "email", "password"].includes(detail.field)) {
          fieldErrors[detail.field] = detail.message;
        }
      }
      setErrors(fieldErrors);
      setApiError(
        getApiErrorMessage(
          requestError,
          isSignup ? "Your account could not be created." : "We could not sign you in."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] shadow-panel md:grid-cols-[0.9fr_1.1fr]">
      <div className="hidden flex-col justify-between bg-lime-400 p-8 text-pitch-950 md:flex">
        <span className="grid size-12 place-items-center rounded-2xl bg-pitch-950 text-lime-300">
          <LockKeyhole aria-hidden="true" size={22} />
        </span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em]">Your matchday starts here</p>
          <h1 className="mt-3 text-3xl font-semibold leading-tight">
            {isSignup ? "Join the fan stand." : "Welcome back to the game."}
          </h1>
          <p className="mt-3 text-sm leading-6 text-pitch-950/75">
            Make predictions, follow every event, and talk cricket with the community.
          </p>
        </div>
        <p className="text-xs font-semibold tracking-wide">KRiKBUZZ LIVE</p>
      </div>
      <div className="p-5 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-lime-400">
          {isSignup ? "Create your account" : "Fan account"}
        </p>
        <h2 className="mt-2 text-2xl font-semibold text-white">
          {isSignup ? "Sign up" : "Sign in"}
        </h2>
        <p className="mt-2 text-sm text-white/55">
          {isSignup ? "A few details and you're in." : "Pick up where the match left off."}
        </p>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          {isSignup ? (
            <Field
              autoComplete="name"
              error={errors.name}
              id="name"
              label="Name"
              maxLength={80}
              name="name"
              onChange={updateField}
              required
              value={values.name}
            />
          ) : null}
          <Field
            autoComplete="email"
            error={errors.email}
            id="email"
            label="Email"
            name="email"
            onChange={updateField}
            required
            type="email"
            value={values.email}
          />
          <Field
            autoComplete={isSignup ? "new-password" : "current-password"}
            error={errors.password}
            id="password"
            label="Password"
            maxLength={isSignup ? 72 : undefined}
            name="password"
            onChange={updateField}
            required
            type="password"
            value={values.password}
          />
          <FormError>{apiError}</FormError>
          <button className="button-primary w-full justify-center" disabled={submitting} type="submit">
            {submitting ? "Please wait..." : isSignup ? "Create account" : "Sign in"}
            {!submitting ? <ArrowRight aria-hidden="true" size={17} /> : null}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-white/55">
          {isSignup ? "Already a member?" : "New to KRiKBUZZ LIVE?"}{" "}
          <Link className="font-semibold text-lime-300 underline-offset-4 hover:underline" to={isSignup ? "/login" : "/signup"}>
            {isSignup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
    </section>
  );
}
