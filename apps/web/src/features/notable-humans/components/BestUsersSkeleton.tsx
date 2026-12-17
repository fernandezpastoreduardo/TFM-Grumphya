import { MAX_BEST_USERS } from "../services/get-best-list-best-users";
import {
  LoadingSkeleton,
  SkeletonBlock,
} from "../../../shared/components/loading-skeleton";
import {
  BEST_USERS_LOADING_LABEL,
  PODIUM_SLOT_COUNT,
} from "./BestUsers.constants";
import { getPodiumSlotClassName } from "./BestUsersPodiumPlace";

/** Same grid and slot classes as the loaded list, so both states share one height. */
export function BestUsersSkeleton() {
  return (
    <LoadingSkeleton
      label={BEST_USERS_LOADING_LABEL}
      className="humans-ranking-skeleton"
      showImmediately
    >
      <div className="humans-ranking">
        {Array.from({ length: MAX_BEST_USERS }, (_, slotIndex) => {
          const isPodium = slotIndex < PODIUM_SLOT_COUNT;
          const className = isPodium
            ? `${getPodiumSlotClassName(slotIndex)} is-skeleton`
            : "humans-row is-skeleton";
          return (
            <div className={className} key={slotIndex}>
              <SkeletonBlock className="skeleton-human-rank" />
              <SkeletonBlock className="skeleton-human-avatar" />
              <SkeletonBlock className="skeleton-human-name" />
              <SkeletonBlock className="skeleton-human-count" />
            </div>
          );
        })}
      </div>
    </LoadingSkeleton>
  );
}
