import { DAY_STRIP_HEIGHT } from "../../lib/dayScrollspy";
import { PLATE, theme } from "../../theme";
import { SkeletonBar } from "../ui/Skeleton";
import VisuallyHidden from "../ui/VisuallyHidden";

/** A route on its way: title, day strip, then a day with three stops. The strip
 * is grey and not an ink band, as it carries no information yet. */
export default function RouteSkeleton({ strip = true }: { strip?: boolean }) {
  return (
    <div role="status">
      <VisuallyHidden>Loading the route</VisuallyHidden>
      {strip && (
        <>
          <SkeletonBar height={20} width="60%" />
          <SkeletonBar height={14} width="40%" style={{ marginTop: theme.space.sm }} />
          <SkeletonBar height={DAY_STRIP_HEIGHT} style={{ margin: `${theme.space.lg}px -${theme.space.xl}px` }} />
        </>
      )}
      <SkeletonBar height={40} width="70%" style={{ marginBottom: theme.space.lg }} />
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ display: "flex", gap: PLATE.gap, marginBottom: theme.space.xxl }}>
          <SkeletonBar height={PLATE.size} width={PLATE.size} style={{ flex: "none" }} />
          <SkeletonBar height={PLATE.size} style={{ flex: 1 }} />
        </div>
      ))}
    </div>
  );
}
