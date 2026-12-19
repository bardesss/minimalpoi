import { useIsCoarsePointer, useIsMobile } from "./useMediaQuery";

/** True where a finger does the pressing: a phone, or a wide screen that is
 * touched. Controls are then at least `TOUCH` px. */
export function useNeedsTouchTargets(): boolean {
  const isMobile = useIsMobile();
  const isCoarse = useIsCoarsePointer();
  return isMobile || isCoarse;
}
