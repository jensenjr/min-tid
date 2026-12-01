import { useEffect, useState } from "react";

/**
 * Kalender under Idag: from a tablet/desktop width (md, 768 px) or on a tall phone
 * (860 px and up, e.g. the "Plus"/"Pro Max" sizes and most large Androids), the calendar
 * is rendered under Idag in the same scroll and the Kalender tab scrolls to it. Smaller
 * phones keep two separate tabs.
 */
export const CALENDAR_UNDER_TODAY_QUERY = "(min-width: 768px), (min-height: 860px)";

/** Live `matchMedia` result; false where matchMedia is missing. Read synchronously on mount. */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia?.(query);
    if (!mql) return;
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener?.("change", onChange);
    return () => mql.removeEventListener?.("change", onChange);
  }, [query]);
  return matches;
}
