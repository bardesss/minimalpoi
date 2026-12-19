import { useRef, useState } from "react";
import { useCategories, useCreateCategory, useDeleteCategory, usePois, useUpdateCategory } from "../../queries/hooks";
import { useFieldErrors } from "../../lib/useFieldErrors";
import { useToast } from "../Toast";
import { useAuth } from "../../auth/AuthContext";
import { canModify } from "../../auth/permissions";
import { CATEGORY_ICONS, CategoryIcon } from "../../lib/categoryIcon";
import type { Category } from "../../types/api";
import { useNeedsTouchTargets } from "../../lib/useNeedsTouchTargets";
import { DEFAULT_CATEGORY_COLOR, theme } from "../../theme";
import { plural } from "../../lib/plural";
import { readableOn } from "../../lib/contrast";
import AsyncList from "../ui/AsyncList";
import Button from "../ui/Button";
import ConfirmBar from "../ui/ConfirmBar";
import { Field, FieldLabel } from "../ui/Field";
import InlineForm from "../ui/InlineForm";
import { Input } from "../ui/Input";
import Panel from "../ui/Panel";
import { useDiscardQuestion } from "../ui/useDiscardQuestion";
import { rowName } from "./rowName";
import { sectionTab } from "./sectionTab";
import { TOUCH } from "../ui/styles";

const ICONS = Object.keys(CATEGORY_ICONS);

interface Draft { id: number | null; name: string; color: string; icon: string | null; }
const EMPTY: Draft = { id: null, name: "", color: DEFAULT_CATEGORY_COLOR, icon: null };

export default function CategoriesSection() {
  const touch = useNeedsTouchTargets();
  const categoriesQuery = useCategories();
  const createCat = useCreateCategory();
  const updateCat = useUpdateCategory();
  const deleteCat = useDeleteCategory();
  const { notify } = useToast();
  const { user } = useAuth();
  const pois = usePois().data ?? [];
  const { errors, show, clear } = useFieldErrors({ name: "cat-name" });
  const addRef = useRef<HTMLButtonElement | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The draft as it was when the form opened.
  const [opened, setOpened] = useState<Draft>(EMPTY);
  const unsaved = draft != null && (draft.name !== opened.name || draft.color !== opened.color || draft.icon !== opened.icon);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const { discardFirst, question } = useDiscardQuestion({ dirty: unsaved, returnTo: () => cancelRef.current });

  function start(from: Draft) { setOpened(from); setDraft(from); }
  function startAdd() { start(EMPTY); }
  function startEdit(c: Category) { clear("name"); start({ id: c.id, name: c.name, color: c.color, icon: c.icon }); }

  async function save() {
    if (!draft || show({ name: draft.name.trim() === "" ? "Give the category a name" : null })) return;
    const body = { name: draft.name.trim(), color: draft.color, icon: draft.icon };
    try {
      if (draft.id == null) await createCat.mutateAsync(body);
      else await updateCat.mutateAsync({ id: draft.id, body });
      setDraft(null);
      notify("Category saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  function effectOn(c: Category): string | undefined {
    const n = pois.filter((p) => p.category_id === c.id).length;
    return n === 0 ? undefined : `${plural(n, "place")} ${n === 1 ? "becomes" : "become"} uncategorized.`;
  }

  function remove(c: Category) {
    deleteCat.mutate(c.id, {
      onSuccess: () => { setConfirming(null); notify("Category deleted"); },
      onError: (e) => notify(e instanceof Error ? e.message : "Delete failed", "error"),
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <AsyncList query={categoriesQuery} what="the categories" rowHeight={48} empty="No categories yet.">{(items) => (
      <div style={{ display: "flex", flexDirection: "column", gap: theme.space.md }}>
        {items.map((c) => (
          <Panel key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", flexWrap: "wrap" }}>
            <span style={{ width: 24, height: 24, background: c.color, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <CategoryIcon name={c.icon} size={14} color={readableOn(c.color)} />
            </span>
            <span style={rowName}>{c.name}</span>
            {canModify(user, c.created_by) && (
              <>
                <Button onClick={() => discardFirst(() => startEdit(c))} size="sm">Edit</Button>
                <Button aria-label={`Delete ${c.name}`} data-row-action="category" onClick={() => setConfirming(c.id)} variant="danger" size="sm">Delete</Button>
              </>
            )}
            {confirming === c.id && (
              <ConfirmBar
                question={`Delete ${c.name}?`}
                detail={effectOn(c)}
                confirmLabel="Delete category"
                onConfirm={() => remove(c)}
                onCancel={() => setConfirming(null)}
                pending={deleteCat.isPending}
                focusAfter={() => [addRef.current, sectionTab()]}
              />
            )}
          </Panel>
        ))}
      </div>
      )}</AsyncList>

      {draft ? (
        <InlineForm key={draft.id ?? "new"} label={draft.id == null ? "New category" : "Edit category"} returnTo={() => [addRef.current]} unsaved={unsaved}>
        <Panel style={{ padding: theme.space.xl, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
          <Field id="cat-name" label="Category name" error={errors.name}>
            {(control) => <Input {...control} value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); clear("name"); }} />}
          </Field>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <FieldLabel htmlFor="cat-color" style={{ marginBottom: 0 }}>Color</FieldLabel>
            <input id="cat-color" type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} style={{ width: 44, height: touch ? TOUCH : 32, border: "none", background: "none", cursor: "pointer" }} />
          </div>
          <div>
            <FieldLabel>Icon</FieldLabel>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${touch ? 6 : 8}, 1fr)`, gap: theme.space.sm }}>
              {ICONS.map((name) => (
                <button key={name} type="button" aria-label={name} onClick={() => setDraft({ ...draft, icon: name })} style={{ height: touch ? TOUCH : 34, borderRadius: theme.radius.icon, cursor: "pointer", border: `1px solid ${draft.icon === name ? theme.color.ink : theme.color.edge}`, background: draft.icon === name ? theme.color.rail : theme.color.surface0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <CategoryIcon name={name} size={16} color={theme.color.ink} />
                </button>
              ))}
            </div>
          </div>
          {question || (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button ref={cancelRef} onClick={() => { setDraft(null); clear("name"); }}>Cancel</Button>
              <Button onClick={save} pending={createCat.isPending || updateCat.isPending} pendingLabel="Saving…" variant="primary">Save</Button>
            </div>
          )}
        </Panel>
        </InlineForm>
      ) : (
        <Button ref={addRef} onClick={startAdd} style={{ alignSelf: "flex-start" }}>+ Add category</Button>
      )}
    </div>
  );
}
