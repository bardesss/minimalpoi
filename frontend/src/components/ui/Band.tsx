import type { ComponentProps } from "react";
import { theme } from "../../theme";

/** The ink strip that carries the wordmark. `on-ink` flips the focus ring of
 * everything inside to light, see index.css. */
export default function Band({ className, style, ...rest }: ComponentProps<"div">) {
  return <div {...rest} className={className ? `on-ink ${className}` : "on-ink"} style={{ background: theme.color.ink, color: theme.color.page, ...style }} />;
}
