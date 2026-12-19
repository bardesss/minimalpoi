import { theme } from "../../theme";

/** The name in a row of a settings list. It takes the room that is left, and
 * when that is too little the buttons go to the next line. */
export const rowName = {
  flex: "1 1 120px",
  minWidth: 0,
  overflowWrap: "anywhere",
  fontSize: theme.text.body,
  fontWeight: 700,
} as const;
