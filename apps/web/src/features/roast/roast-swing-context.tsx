import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type RoastSwingState = {
  swingCount: number;
  triggerSwing: () => void;
};

const SWING_PROVIDER_MISSING_MESSAGE =
  "useRoastSwing must be used inside RoastSwingProvider";

const RoastSwingContext = createContext<RoastSwingState | null>(null);

// Shared by the eager roast hero and the lazily loaded roast workspace, so a
// submit can swing the bag without a global DOM event.
export function RoastSwingProvider({ children }: { children: ReactNode }) {
  const [swingCount, setSwingCount] = useState(0);
  const triggerSwing = useCallback(() => {
    setSwingCount((current) => current + 1);
  }, []);
  const value = useMemo(
    () => ({ swingCount, triggerSwing }),
    [swingCount, triggerSwing],
  );

  return (
    <RoastSwingContext.Provider value={value}>
      {children}
    </RoastSwingContext.Provider>
  );
}

export function useRoastSwing(): RoastSwingState {
  const state = useContext(RoastSwingContext);
  if (state === null) throw new Error(SWING_PROVIDER_MISSING_MESSAGE);
  return state;
}
