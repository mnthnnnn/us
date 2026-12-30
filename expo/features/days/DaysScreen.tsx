import { useMutation } from "convex/react";
import { useEffect } from "react";

import { TwoHeartbeatsSection } from "@/components/heartbeats/TwoHeartbeatsSection";
import { api } from "@/convex/_generated/api";
import { PaperPage } from "@/features/shared";
import { useLiveUs } from "@/lib/useLiveUs";

export function DaysScreen() {
  const live = useLiveUs();
  const markTabViewed = useMutation(api.us.markTabViewed);

  useEffect(() => {
    if (!live.isLive || !live.spaceId) return;
    if (live.homeSummary?.tabBadges?.days) {
      void markTabViewed({ spaceId: live.spaceId, tab: "days" }).catch(() => {});
    }
  }, [live.homeSummary?.tabBadges?.days, live.isLive, live.spaceId, markTabViewed]);

  return (
    <PaperPage tone="dusk">
      <TwoHeartbeatsSection variant="full" />
    </PaperPage>
  );
}
