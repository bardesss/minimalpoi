import { useState } from "react";
import { useCreateUser, useDeleteUser, useUpdateUser, useUsers } from "../../queries/hooks";
import { useAuth } from "../../auth/AuthContext";
import { useToast } from "../Toast";
import type { Role, UserRead } from "../../types/api";
import { theme } from "../../theme";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { Field } from "../ui/Field";
import { Input, Select } from "../ui/Input";
import Panel from "../ui/Panel";


export default function UsersSection() {
  const users = useUsers().data ?? [];
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const { user: me } = useAuth();
  const { notify } = useToast();

  const adminCount = users.filter((u) => u.role === "admin" && !u.disabled).length;
  const isOnlyAdmin = (u: UserRead) => u.role === "admin" && adminCount <= 1;

  const [confirming, setConfirming] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newRole, setNewRole] = useState<Role>("member");
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPass, setResetPass] = useState("");

  async function create() {
    if (newName.trim() === "" || newPass === "") return;
    try {
      await createUser.mutateAsync({ username: newName.trim(), password: newPass, role: newRole });
      setAdding(false); setNewName(""); setNewPass(""); setNewRole("member");
      notify("User created");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not create user", "error");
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
    if (resetPass === "") return;
    try {
      await updateUser.mutateAsync({ id: u.id, body: { password: resetPass } });
      setResetFor(null); setResetPass("");
      notify("Password reset");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Reset failed", "error");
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
      {users.map((u) => {
        const locked = isOnlyAdmin(u);
        return (
          <Panel key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 90, fontSize: theme.text.body, fontWeight: 700 }}>{u.username}{u.id === me?.id && <span style={{ color: theme.color.inkMuted, fontWeight: 500 }}> (you)</span>}</span>
            <Select aria-label={`Role for ${u.username}`} value={u.role} disabled={locked} onChange={(e) => patch(u, { role: e.target.value as Role })} style={{ width: "auto", padding: `${theme.space.sm}px ${theme.space.md}px` }}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </Select>
            <Button onClick={() => patch(u, { disabled: !u.disabled })} disabled={locked && !u.disabled} size="sm">{u.disabled ? "Enable" : "Disable"}</Button>
            <Button onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setResetPass(""); }} size="sm">Reset password</Button>
            <Button aria-label={`Delete ${u.username}`} onClick={() => setConfirming(u.id)} disabled={locked} variant="danger" size="sm">Delete</Button>
            {confirming === u.id && (
              <ConfirmBar
                question={`Delete ${u.username}?`}
                detail="Deletes their ratings, comments and API tokens. Their places, routes and teams stay."
                confirmLabel="Delete user"
                onConfirm={() => remove(u)}
                onCancel={() => setConfirming(null)}
                pending={deleteUser.isPending}
              />
            )}
            {resetFor === u.id && (
              <div style={{ display: "flex", gap: theme.space.md, width: "100%", marginTop: theme.space.sm }}>
                <Input aria-label={`New password for ${u.username}`} type="password" style={{ flex: 1 }} value={resetPass} onChange={(e) => setResetPass(e.target.value)} placeholder="New password" />
                <Button onClick={() => saveReset(u)} variant="primary" size="sm">Save</Button>
              </div>
            )}
          </Panel>
        );
      })}

      {adding ? (
        <Panel style={{ padding: theme.space.xl, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
          <Field id="nu-name" label="Username">
            {(control) => <Input {...control} value={newName} onChange={(e) => setNewName(e.target.value)} />}
          </Field>
          <Field id="nu-pass" label="Password">
            {(control) => <Input {...control} type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} />}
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
            <Button onClick={() => setAdding(false)}>Cancel</Button>
            <Button onClick={create} variant="primary">Create</Button>
          </div>
        </Panel>
      ) : (
        <Button onClick={() => setAdding(true)} style={{ alignSelf: "flex-start" }}>+ Add user</Button>
      )}
    </div>
  );
}
