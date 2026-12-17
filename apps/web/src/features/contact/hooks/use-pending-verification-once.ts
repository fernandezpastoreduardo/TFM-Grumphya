import { useCallback, useEffect, useRef } from "react";
import { usePendingEmailVerification } from "../../../shared/hooks/use-pending-email-verification";

type VerificationResult = boolean | null;
type VerificationListener = (pending: boolean) => void;

/**
 * Starts the email verification check once, when the component mounts.
 * The returned function reuses that same check for every later request:
 * it answers synchronously when the result is known, otherwise it waits for
 * the pending promise. An unknown result (null) counts as not pending for
 * that request and is not kept, so the next request checks again.
 */
export function usePendingVerificationOnce() {
  const { check } = usePendingEmailVerification();
  const checkRef = useRef<Promise<VerificationResult> | null>(null);
  const settledRef = useRef<boolean | undefined>(undefined);

  const startCheck = useCallback(() => {
    const current = check().then((result) => {
      if (result === null) {
        if (checkRef.current === current) checkRef.current = null;
      } else {
        settledRef.current = result;
      }
      return result;
    });
    checkRef.current = current;
    return current;
  }, [check]);

  useEffect(() => {
    if (checkRef.current || settledRef.current !== undefined) return;
    void startCheck();
  }, [startCheck]);

  return useCallback(
    (listener: VerificationListener) => {
      if (settledRef.current !== undefined) {
        listener(settledRef.current);
        return;
      }
      const pending = checkRef.current ?? startCheck();
      void pending.then((result) => listener(result === true));
    },
    [startCheck],
  );
}
