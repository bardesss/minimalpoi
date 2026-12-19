import type { ReactNode } from "react";
import { theme } from "../../theme";
import { ListError, SkeletonRows } from "./Skeleton";

interface Query<T> {
  data?: T[];
  isError?: boolean;
  isFetching?: boolean;
  refetch: () => unknown;
}

/** A list that may still be on its way. `empty` shows only once the server has
 * answered; a failed refresh keeps the rows it had. */
export default function AsyncList<T>({ query, what, rowHeight, empty, children }: {
  query: Query<T>;
  /** With its article: "the tags". */
  what: string;
  rowHeight: number;
  empty?: ReactNode;
  children: (items: T[]) => ReactNode;
}) {
  if (!query.data) {
    return query.isError
      ? <ListError what={what} onRetry={() => query.refetch()} retrying={query.isFetching} />
      : <SkeletonRows count={3} height={rowHeight} label={`Loading ${what}`} />;
  }
  if (query.data.length === 0 && empty != null) {
    return <p style={{ margin: 0, fontSize: theme.text.body, color: theme.color.inkSoft }}>{empty}</p>;
  }
  return children(query.data);
}
