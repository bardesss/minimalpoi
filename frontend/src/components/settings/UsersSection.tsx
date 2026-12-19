import { useRef, useState } from "react";
import { useCreateUser, useDeleteUser, useUpdateUser, useUsers } from "../../queries/hooks";
import { useAuth } from "../../auth/AuthContext";
import { fieldErrorsOf } from "../../api/client";
import { passwordError } from "../../lib/password";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import type { Role, UserRead } from "../../types/api";
import { theme } from "../../theme";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { Field, FieldError } from "../ui/Field";
import InlineForm from "../ui/InlineForm";
import { Input, Select } from "../ui/Input";
import Panel from "../ui/Panel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";
import { rowName } from "./rowName";
import { sectionTab } from "./sectionTab";


export default function UsersSection() {
  const usersQuery = useUsers();
  const users = usersQuery.data ?? [];
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const { user: me } = useAuth();
  const { notify } = useToast();

  const adminCount = users.filter((u) => u.role === "admin" && !u.disabled).length;
  const isOnlyAdmin = (u: UserRead) => u.role === "admin" && adminCount <= 1;

  const { errors, show, clear } = useFieldErrors({ username: "nu-name", password: "nu-pass" });
  const { errors: resetErrors, show: showReset, clear: clearReset } = useFieldErrors({ password: "reset-pass" });
  const addRef = useRef<HTMLButtonElement | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<Role>("member");
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPass, setResetPass] = useState("");
  // Not for a user that is gone: the form, and so the question, is gone too.
  const unsavedReset = resetPass !== "" && users.some((u) => u.id === resetFor);
  const saveResetRef = useRef<HTMLButtonElement | null>(null);
  const { discardFirst, question } = useDiscardQuestion({ dirty: unsavedReset, returnTo: () => saveResetRef.current });

  function closeNew() { setAdding(false); setNewName(""); setNewPass(""); setNewRole("member"); }
  function openReset(id: number | null) { setResetFor(id); setResetPass(""); clearReset("password"); }
  async function create() {
    if (show({ username: newName.trim() === "" ? "Enter a username" : null, password: passwordError(newPass) })) return;
    try {
      await createUser.mutateAsync({ username: newName.trim(), password: newPass, role: newRole });
      closeNew();
      notify("User created");
    } catch (e) {
      const atFields = fieldErrorsOf(e, ["username", "password"]);
      if (atFields) show(atFields);
      else notify(e instanceof Error ? e.message : "Could not create user", "error");
    }
  }

  async function patch(u: UserRead, body: { role?: Role; disabled?: boolean }) {
    try {
      await updateUser.mutateAsync({ id: u.id, body });
      notify("User updated");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  async function saveReset(u: UserRead) {
    if (showReset({ password: passwordError(resetPass) })) return;
    try {
      await updateUser.mutateAsync({ id: u.id, body: { password: resetPass } });
      setResetFor(null); setResetPass("");
      notify("Password reset");
    } catch (e) {
      const atFields = fieldErrorsOf(e, ["password"]);
      if (atFields) showReset(atFields);
      else notify(e instanceof Error ? e.message : "Reset failed", "error");
    }
  }

  async function remove(u: UserRead) {
    try {
      await deleteUser.mutateAsync(u.id);
      setConfirming(null);
      notify("User deleted");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Delete failed", "error");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: theme.space.lg }}>
      <AsyncList query={usersQuery} what="the users" rowHeight={48}>{(items) => items.map((u) => {
        const locked = isOnlyAdmin(u);
        return (
          <Panel key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
            <span style={rowName}>{u.username}{u.id === me?.id && <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}> (you)</span>}</span>
            <Select aria-label={`Role for ${u.username}`} value={u.role} disabled={locked} onChange={(e) => patch(u, { role: e.target.value as Role })} style={{ width: "auto", padding: `${theme.space.sm}px ${theme.space.md}px` }}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
            <Button onClick={() => patch(u, { disabled: !u.disabled })} disabled={locked && !u.disabled} size="sm">{u.disabled ? "Enable" : "Disable"}</Button>
            <Button onClick={() => { if (resetFor === u.id) openReset(null); else discardFirst(() => openReset(u.id)); }} size="sm">Reset password</Button>
            <Button aria-label={`Delete ${u.username}`} data-row-action="user" onClick={() => setConfirming(u.id)} disabled={locked} variant="danger" size="sm">Delete</Button>
            {confirming === u.id && (
              <ConfirmBar
                question={`Delete ${u.username}?`}
                detail="Deletes their ratings, comments and API tokens. Their places, routes and teams stay."
                confirmLabel="Delete user"
                onConfirm={() => remove(u)}
                onCancel={() => setConfirming(null)}
                pending={deleteUser.isPending}
                focusAfter={() => [addRef.current, sectionTab()]}
              />
            )}
            {resetFor === u.id && (
              <InlineForm label={`Reset the password of ${u.username}`} unsaved={unsavedReset} style={{ display: "flex", flexWrap: "wrap", gap: theme.space.md, width: "100%", marginTop: theme.space.sm }}>
                <Input id="reset-pass" aria-label={`New password for ${u.username}`} type="password" autoComplete="new-password" invalid={resetErrors.password != null} aria-describedby={resetErrors.password ? "reset-pass-error" : undefined} style={{ flex: 1 }} value={resetPass} onChange={(e) => { setResetPass(e.target.value); clearReset("password"); }} placeholder="New password" />
                {!question && <Button ref={saveResetRef} onClick={() => saveReset(u)} pending={updateUser.isPending} pendingLabel="Saving…" variant="primary" size="sm">Save</Button>}
                {resetErrors.password && <FieldError id="reset-pass-error" style={{ flex: "1 1 100%" }}>{resetErrors.password}</FieldError>}
                {question && <div style={{ flex: "1 1 100%" }}>{question}</div>}
              </InlineForm>
            )}
          </Panel>
        );
      })}</AsyncList>

      {adding ? (
        <InlineForm label="New user" returnTo={() => [addRef.current]} unsaved={newName !== "" || newPass !== "" || newRole !== "member"}>
        <Panel style={{ padding: theme.space.xl, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
          <Field id="nu-name" label="Username" error={errors.username}>
            {(control) => <Input {...control} autoComplete="off" value={newName} onChange={(e) => { setNewName(e.target.value); clear("username"); }} />}
          </Field>
          <Field id="nu-pass" label="Password" error={errors.password} hint="At least 8 characters">
            {(control) => <Input {...control} type="password" autoComplete="new-password" value={newPass} onChange={(e) => { setNewPass(e.target.value); clear("password"); }} />}
          </Field>
          <Field id="nu-role" label="Role">
            {(control) => (
              <Select {...control} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </Select>
            )}
          </Field>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <Button onClick={() => { closeNew(); clear("username", "password"); }}>Cancel</Button>
            <Button onClick={create} pending={createUser.isPending} pendingLabel="Creating…" variant="primary">Create</Button>
          </div>
        </Panel>
        </InlineForm>
      ) : (
        <Button ref={addRef} onClick={() => setAdding(true)} style={{ alignSelf: "flex-start" }}>+ Add user</Button>
      )}
    </div>
  );
}
