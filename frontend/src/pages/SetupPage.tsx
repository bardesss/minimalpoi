import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { fieldErrorsOf } from "../api/client";
import { setup as setupRequest } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { signInMessage } from "../auth/errors";
import { AuthCard, AuthField } from "../components/AuthCard";
import { passwordError } from "../lib/password";
import { useFieldErrors } from "../lib/useFieldErrors";

export default function SetupPage() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { errors, show, clear } = useFieldErrors({ username: "setup-username", password: "setup-password" });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (show({ username: username.trim() === "" ? "Enter a username" : null, password: passwordError(password) })) return;
    setPending(true);
    try {
      await setupRequest(username, password);
      await signIn(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setPending(false);
      const atFields = fieldErrorsOf(err, ["username", "password"]);
      if (atFields) show(atFields);
      else setError(signInMessage(err));
    }
  }

  return (
    <AuthCard ariaLabel="First-run setup" heading="Create the admin account" onSubmit={onSubmit} submitLabel="Create account" error={error} pending={pending} pendingLabel="Creating account…">
      <AuthField id="setup-username" label="Username" value={username} onChange={(v) => { setUsername(v); clear("username"); }} autoComplete="username" error={errors.username} />
      <AuthField id="setup-password" label="Password" type="password" value={password} onChange={(v) => { setPassword(v); clear("password"); }} autoComplete="new-password" error={errors.password} hint="At least 8 characters" />
    </AuthCard>
  );
}
