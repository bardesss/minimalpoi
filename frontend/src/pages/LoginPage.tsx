import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { signInMessage } from "../auth/errors";
import { AuthCard, AuthField } from "../components/AuthCard";
import { useFieldErrors } from "../lib/useFieldErrors";

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The server does not say which of the two was wrong, so both are marked.
  const [wrongPair, setWrongPair] = useState(false);
  const { errors, show, clear } = useFieldErrors({ username: "login-username", password: "login-password" });

  function edit(field: "username" | "password", value: string) {
    (field === "username" ? setUsername : setPassword)(value);
    if (wrongPair) {
      setWrongPair(false);
      clear("password");
    }
    clear(field);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setWrongPair(false);
    const missing = {
      username: username.trim() === "" ? "Enter your username" : null,
      password: password === "" ? "Enter your password" : null,
    };
    if (show(missing)) return;
    setPending(true);
    try {
      await signIn(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setPending(false);
      if (err instanceof ApiError && err.status === 401) {
        setWrongPair(true);
        show({ password: "Wrong username or password." });
      } else {
        setError(signInMessage(err));
      }
    }
  }

  return (
    <AuthCard ariaLabel="Log in" heading="Log in" onSubmit={onSubmit} submitLabel="Log in" error={error} pending={pending} pendingLabel="Logging in…">
      <AuthField id="login-username" label="Username" value={username} onChange={(v) => edit("username", v)} autoComplete="username" error={errors.username} errorId={wrongPair ? "login-password-error" : undefined} />
      <AuthField id="login-password" label="Password" type="password" value={password} onChange={(v) => edit("password", v)} autoComplete="current-password" error={errors.password} />
    </AuthCard>
  );
}
