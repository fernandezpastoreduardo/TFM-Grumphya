import { lazy, Suspense, type ComponentProps, type RefObject } from "react";
import { RoastInput } from "./RoastInput";
import { RoastPlanCallout } from "./RoastPlanCallout";
import { RoastQuota } from "./RoastQuota";
import { RoastRanking, type RoastRankingState } from "./RoastRanking";
import { RoastThread } from "./RoastThread";
import type { SentRoastMessage } from "../roast.models";

const EmailVerificationRequiredDialog = lazy(() =>
  import("../../../shared/components/email-verification-required-dialog").then(
    (module) => ({ default: module.EmailVerificationRequiredDialog }),
  ),
);
const UsageLimitDialog = lazy(() =>
  import("../../../shared/components/usage-limit-dialog").then((module) => ({
    default: module.UsageLimitDialog,
  })),
);
const RoastFailureDialog = lazy(() =>
  import("./RoastFailureDialog").then((module) => ({
    default: module.RoastFailureDialog,
  })),
);

type RoastWorkspaceProps = {
  threadRef: RefObject<HTMLDivElement | null>;
  remainingAttempts: number | null;
  quotaLimit: number;
  quotaDescription: string;
  quotaAriaLabel: string;
  isAdmin: boolean;
  showDemoExchanges: boolean;
  sentMessages: SentRoastMessage[];
  pendingMessage: string | null;
  rankingState: RoastRankingState;
  shouldShowRoastPlanCallout: boolean;
  onRankingRetry: () => void;
  onSubmitStart: (message: string) => void;
  onSubmitSettled: () => void;
  onSubmitted: (message: string, reply: string) => void;
  onUsageRefresh: () => Promise<void>;
  onAccountUsageRefresh?: RoastInputProps["onAccountUsageRefresh"];
  onDailyQuotaExhausted: () => void;
  onReplyUnavailable: () => void;
  onEmailVerificationRequired: () => void;
  isDailyQuotaDialogOpen: boolean;
  isReplyFailureDialogOpen: boolean;
  isEmailVerificationDialogOpen: boolean;
  onDailyQuotaDialogClose: () => void;
  onReplyFailureDialogClose: () => void;
  onEmailVerificationDialogClose: () => void;
};

type RoastInputProps = ComponentProps<typeof RoastInput>;

export function RoastWorkspace({
  threadRef,
  remainingAttempts,
  quotaLimit,
  quotaDescription,
  quotaAriaLabel,
  isAdmin,
  showDemoExchanges,
  sentMessages,
  pendingMessage,
  rankingState,
  shouldShowRoastPlanCallout,
  onRankingRetry,
  onSubmitStart,
  onSubmitSettled,
  onSubmitted,
  onUsageRefresh,
  onAccountUsageRefresh,
  onDailyQuotaExhausted,
  onReplyUnavailable,
  onEmailVerificationRequired,
  isDailyQuotaDialogOpen,
  isReplyFailureDialogOpen,
  isEmailVerificationDialogOpen,
  onDailyQuotaDialogClose,
  onReplyFailureDialogClose,
  onEmailVerificationDialogClose,
}: RoastWorkspaceProps) {
  return (
    <div className="roast-layout">
      <section
        className="content-card roast-demo"
        aria-labelledby="roast-demo-title"
      >
        <div className="content-card-heading">
          <div className="roast-demo-heading">
            <span className="eyebrow">Últimos intercambios</span>
            <h2 id="roast-demo-title">La conversación va regular</h2>
          </div>
          <RoastQuota
            isAdmin={isAdmin}
            remaining={remainingAttempts}
            limit={quotaLimit}
            ariaLabel={quotaAriaLabel}
          />
        </div>
        {showDemoExchanges ? (
          <p className="prototype-stamp">
            <span aria-hidden="true">✳</span> Conversaciones de ejemplo
          </p>
        ) : null}
        <RoastThread
          threadRef={threadRef}
          remainingAttempts={remainingAttempts}
          showDemoExchanges={showDemoExchanges}
          sentMessages={sentMessages}
          pendingMessage={pendingMessage}
        />
        <RoastInput
          remainingAttempts={remainingAttempts}
          quotaLimit={quotaLimit}
          quotaDescription={quotaDescription}
          onSubmitted={onSubmitted}
          onUsageRefresh={onUsageRefresh}
          onAccountUsageRefresh={onAccountUsageRefresh}
          onDailyQuotaExhausted={onDailyQuotaExhausted}
          onReplyUnavailable={onReplyUnavailable}
          onEmailVerificationRequired={onEmailVerificationRequired}
          onSubmitStart={onSubmitStart}
          onSubmitSettled={onSubmitSettled}
        />
        <p className="prototype-stamp">
          {showDemoExchanges
            ? "Los intercambios iniciales son ejemplos. Grumphya tratará tus mensajes con el debido respeto."
            : "Los mensajes de roast no se guardan para futuras visitas. Los intercambios de esta sesión aparecen aquí."}
        </p>
      </section>
      <div className="roast-sidebar">
        <RoastRanking state={rankingState} onRetry={onRankingRetry} />
      </div>
      {shouldShowRoastPlanCallout ? <RoastPlanCallout /> : null}
      {isDailyQuotaDialogOpen ? (
        <Suspense fallback={null}>
          <UsageLimitDialog
            open
            scope="roasts"
            onClose={onDailyQuotaDialogClose}
          />
        </Suspense>
      ) : null}
      {isReplyFailureDialogOpen ? (
        <Suspense fallback={null}>
          <RoastFailureDialog open onClose={onReplyFailureDialogClose} />
        </Suspense>
      ) : null}
      {isEmailVerificationDialogOpen ? (
        <Suspense fallback={null}>
          <EmailVerificationRequiredDialog
            open
            onClose={onEmailVerificationDialogClose}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
