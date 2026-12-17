import type { RankedBestUser } from "../notable-humans-ranking.rules";
import { BestUsersPodiumPlace } from "./BestUsersPodiumPlace";
import { BestUsersRow } from "./BestUsersRow";
import {
  BEST_USERS_LIST_LABEL,
  PODIUM_SLOT_COUNT,
} from "./BestUsers.constants";

function getSlotKey(ranked: RankedBestUser | null, slotIndex: number): string {
  return `${slotIndex}-${ranked?.user.username ?? "free"}`;
}

/** The fixed ten-slot ranking: three podium places followed by compact rows. */
export function BestUsersSlots({
  slots,
}: {
  slots: Array<RankedBestUser | null>;
}) {
  return (
    <ol className="humans-ranking" aria-label={BEST_USERS_LIST_LABEL}>
      {slots.map((ranked, slotIndex) =>
        slotIndex < PODIUM_SLOT_COUNT ? (
          <BestUsersPodiumPlace
            key={getSlotKey(ranked, slotIndex)}
            slotIndex={slotIndex}
            ranked={ranked}
          />
        ) : (
          <BestUsersRow
            key={getSlotKey(ranked, slotIndex)}
            slotIndex={slotIndex}
            ranked={ranked}
          />
        ),
      )}
    </ol>
  );
}
