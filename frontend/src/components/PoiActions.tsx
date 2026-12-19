import { useEffect, useRef } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  useAddComment, useComments, useDeleteComment, useDeleteVisit,
  useUpdateComment, useUpsertVisit, useVisits,
} from "../queries/hooks";
import { useToast } from "./Toast";
import { useDetailState } from "./detail/detailState";
import { moveFocus } from "../lib/moveFocus";
import { useNeedsTouchTargets } from "../lib/useNeedsTouchTargets";
import { theme } from "../theme";
import Button from "./ui/Button";
import ConfirmBar from "./ui/ConfirmBar";
import InlineForm from "./ui/InlineForm";
import { Textarea } from "./ui/Input";
import SectionLabel from "./ui/SectionLabel";
import { TOUCH } from "./ui/styles";

/** Read-only star rating shown next to a reviewer's name. */
function RatingStars({ value }: { value: number }) {
  return (
    <span aria-label={`Rated ${value}`} style={{ color: theme.color.ink, fontSize: theme.text.body, letterSpacing: 1 }}>
      {"★".repeat(value)}
      <span style={{ color: theme.color.edge }}>{"★".repeat(5 - value)}</span>
    </span>
  );
}

/** Interactive star rating used to set or change your own review. */
function RatePicker({ value, onRate, size = 26 }: { value: number; onRate: (n: number) => void; size?: number }) {
  return (
    <span aria-label="Rating" style={{ display: "inline-flex", gap: 0 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`Rate ${n}`}
          onClick={() => onRate(n)}
          style={{ border: "none", background: "none", cursor: "pointer", fontSize: size, lineHeight: 1, padding: 0, minWidth: 44, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", color: value >= n ? theme.color.ink : theme.color.edge }}
        >
          {value >= n ? "★" : "☆"}
        </button>
      ))}
    </span>
  );
}

/**
 * A person's review = one rating + one comment, kept as a single unit. You set
 * yours with a star (required) and an optional note; one Edit changes both and
 * one Delete removes both. Everyone else's review is read-only (admins may
 * delete it).
 */
export default function PoiActions({ poiId }: { poiId: number }) {
  const touch = useNeedsTouchTargets();
  const { user } = useAuth();
  const meId = user?.id;
  const isAdmin = user?.role === "admin";

  const visits = useVisits(poiId).data ?? [];
  const myVisit = visits.find((v) => v.user_id === meId);
  const comments = useComments(poiId).data ?? [];
  const myComments = comments.filter((c) => c.user_id === meId);
  const myComment = myComments[0];
  // One review per person, from the union of ratings and comments, so a
  // rating without a comment is still listed.
  const otherReviews = (() => {
    const byUser = new Map<number, { userId: number; username: string; rating: number | null; comments: typeof comments }>();
    const entry = (userId: number) => {
      let e = byUser.get(userId);
      if (!e) {
        e = { userId, username: "", rating: null, comments: [] };
        byUser.set(userId, e);
      }
      return e;
    };
    for (const v of visits) {
      if (v.user_id === meId) continue;
      const e = entry(v.user_id);
      e.rating = v.rating;
      if (v.username) e.username = v.username;
    }
    for (const c of comments) {
      if (c.user_id === meId) continue;
      const e = entry(c.user_id);
      e.comments.push(c);
      e.username = c.username;
    }
    return [...byUser.values()].filter((e) => e.rating != null || e.comments.length > 0)
      .map((e) => ({ ...e, username: e.username || "Someone" }));
  })();

  const upsertVisit = useUpsertVisit(poiId);
  const deleteVisit = useDeleteVisit(poiId);
  const addComment = useAddComment(poiId);
  const updateComment = useUpdateComment(poiId);
  const deleteComment = useDeleteComment(poiId);

  const [editing, setEditing] = useDetailState(poiId, "review.editing", false);
  const [rating, setRating] = useDetailState(poiId, "review.rating", 0);
  const [text, setText] = useDetailState(poiId, "review.text", "");
  const [busy, setBusy] = useDetailState(poiId, "review.busy", false);
  const busyRef = useRef(false);
  // Which delete is awaiting inline confirmation: "me" or another user's id.
  const [confirming, setConfirming] = useDetailState<"me" | number | null>(poiId, "review.confirming", null);
  const { notify } = useToast();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const editRef = useRef<HTMLButtonElement | null>(null);

  // Show the editor while you have no review, or while editing an existing one.
  const showEditor = !myVisit || editing;

  // Saved, cancelled or deleted: the next time the form opens it starts afresh.
  useEffect(() => {
    if (showEditor) return;
    setRating(0);
    setText("");
  }, [showEditor, setRating, setText]);

  function openEdit() {
    setRating(myVisit?.rating ?? 0);
    setText(myComment?.text ?? "");
    setEditing(true);
  }

  // Runs one guarded mutation sequence: ignores re-entry (double clicks),
  // disables the controls while pending, and toasts on failure. Returns success.
  async function guarded(action: () => Promise<unknown>, failure: string): Promise<boolean> {
    if (busyRef.current || busy) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
      return true;
    } catch {
      notify(failure, "error");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function saveReview() {
    if (rating < 1) return;
    const t = text.trim();
    const ok = await guarded(async () => {
      await upsertVisit.mutateAsync({ rating });
      if (myComment) {
        if (t === "") await Promise.all(myComments.map((c) => deleteComment.mutateAsync(c.id)));
        else if (t !== myComment.text) await updateComment.mutateAsync({ commentId: myComment.id, text: t });
      } else if (t !== "") {
        await addComment.mutateAsync({ text: t });
      }
    }, "Could not save your review");
    if (ok) setEditing(false);
  }

  function cancelDelete() {
    setConfirming(null);
    // After a turn the button that asked is no longer the one on screen.
    moveFocus(() => [rootRef.current]);
  }

  async function deleteMyReview() {
    // The form comes back once the review is gone, and starts empty.
    setRating(0);
    setText("");
    const ok = await guarded(
      () => Promise.all([deleteVisit.mutateAsync(), ...myComments.map((c) => deleteComment.mutateAsync(c.id))]),
      "Could not delete your review",
    );
    if (ok) setConfirming(null);
  }

  async function deleteOtherReview(userComments: { id: number }[]) {
    const ok = await guarded(
      () => Promise.all(userComments.map((c) => deleteComment.mutateAsync(c.id))),
      "Could not delete the comment",
    );
    if (ok) setConfirming(null);
  }

  return (
    <div ref={rootRef} data-detail-section="reviews" tabIndex={-1} role="group" aria-label="Reviews" style={{ marginTop: 18 }}>
      <SectionLabel>Reviews</SectionLabel>
      <div style={{ display: "flex", flexDirection: "column", gap: theme.space.lg }}>
        {/* Your review */}
        {showEditor ? (
          // Without a review the form is simply there, so it only takes the focus after Edit.
          <InlineForm label="Your review" takeFocus={editing} returnTo={() => [editRef.current, rootRef.current]} style={{ borderRadius: theme.radius.card, border: `1px solid ${theme.color.line}`, background: theme.color.page, padding: 14, display: "flex", flexDirection: "column", gap: theme.space.lg }}>
            <SectionLabel style={{ margin: 0 }}>Your review</SectionLabel>
            <RatePicker value={rating} onRate={setRating} />
            <Textarea
              style={{ background: theme.color.surface0, resize: "vertical", minHeight: 56, lineHeight: 1.5 }}
              placeholder="Share a comment (optional)"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Button
                onClick={saveReview}
                disabled={rating < 1}
                pending={busy}
                aria-label="Save review"
                variant="primary"
                style={{ flex: 1 }}
              >
                {rating < 1 ? "Tap a star to rate" : "Save review"}
              </Button>
              {editing && (
                <button type="button" disabled={busy} onClick={() => setEditing(false)} style={{ border: "none", background: "none", minHeight: touch ? TOUCH : undefined, padding: `0 ${theme.space.sm}px`, cursor: "pointer", fontSize: theme.text.small, fontWeight: 700, color: theme.color.inkMuted }}>
                  Cancel
                </button>
              )}
            </div>
          </InlineForm>
        ) : (
          <div style={{ fontSize: theme.text.body, lineHeight: 1.45 }}>
            <div style={{ display: "flex", alignItems: "center", gap: theme.space.md, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700 }}>{user?.username}</span>
              {myVisit?.rating != null && <RatingStars value={myVisit.rating} />}
              <button ref={editRef} type="button" aria-label="Edit review" onClick={openEdit} style={{ border: "none", background: "none", padding: 0, ...(touch && { minHeight: TOUCH, minWidth: TOUCH }), cursor: "pointer", fontSize: theme.text.small, fontWeight: 700, color: theme.color.ink, textDecoration: "underline" }}>
                Edit
              </button>
              <Button aria-label="Delete review" onClick={() => setConfirming("me")} variant="danger" style={{ padding: "1px 8px", fontSize: theme.text.small }}>
                Delete
              </Button>
              {confirming === "me" && (
                <ConfirmBar
                  question={myComment ? "Delete your rating and comment?" : "Delete your rating?"}
                  confirmLabel="Delete review"
                  onConfirm={deleteMyReview}
                  focusAfter={() => [rootRef.current]}
                  onCancel={cancelDelete}
                  pending={busy}
                />
              )}
            </div>
            {myComment?.text && <div style={{ color: theme.color.ink, whiteSpace: "pre-wrap" }}>{myComment.text}</div>}
          </div>
        )}

        {/* Everyone else's reviews — read-only (admins may delete). */}
        {otherReviews.map((r) => (
          <div key={r.userId} style={{ fontSize: theme.text.body, lineHeight: 1.45 }}>
            <div style={{ display: "flex", alignItems: "center", gap: theme.space.md, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700 }}>{r.username}</span>
              {r.rating != null && <RatingStars value={r.rating} />}
              {r.comments[0] && <span style={{ color: theme.color.inkMuted }}>· {new Date(r.comments[0].created_at).toLocaleDateString()}</span>}
              {/* A rating is its owner's to take back, so only the text goes. */}
              {isAdmin && r.comments.length > 0 && (
                <Button data-row-action="comment" aria-label={`Delete ${r.username}'s comment`} onClick={() => setConfirming(r.userId)} variant="danger" style={{ padding: "1px 8px", fontSize: theme.text.small }}>
                  Delete
                </Button>
              )}
              {confirming === r.userId && (
                <ConfirmBar
                  question={r.comments.length === 1 ? `Delete ${r.username}'s comment?` : `Delete ${r.username}'s ${r.comments.length} comments?`}
                  detail={r.rating != null ? "Their rating stays." : undefined}
                  confirmLabel={r.comments.length === 1 ? "Delete comment" : "Delete comments"}
                  onConfirm={() => deleteOtherReview(r.comments)}
                  focusAfter={() => [rootRef.current]}
                  onCancel={cancelDelete}
                  pending={busy}
                />
              )}
            </div>
            {r.comments.map((c) => <div key={c.id} style={{ color: theme.color.ink, whiteSpace: "pre-wrap" }}>{c.text}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}
