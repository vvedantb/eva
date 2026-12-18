import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { ConfettiBurst } from "@vvedantb/ui";
import { api, type PrOwnerRef } from "@eva/backend";
import { hasNewlyMergedPr } from "./prMergeCelebration";

export function PrMergeConfetti({ owner }: { owner: PrOwnerRef }) {
  const prs = useQuery(api.pullRequests.listForOwner, { owner });
  const [seen, setSeen] = useState(prs);
  const [burst, setBurst] = useState(0);
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);

  if (prs !== seen) {
    if (seen !== undefined && prs !== undefined && hasNewlyMergedPr(seen, prs)) {
      setBurst((count) => count + 1);
    }
    setSeen(prs);
  }

  return (
    <span ref={setAnchor} aria-hidden className="contents">
      {burst > 0 && anchor?.parentElement ? (
        <ConfettiBurst
          key={burst}
          anchor={anchor.parentElement}
          onDone={() => setBurst(0)}
        />
      ) : null}
    </span>
  );
}
