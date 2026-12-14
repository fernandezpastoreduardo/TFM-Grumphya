import {
  LoadingSkeleton,
  SkeletonBlock,
} from "../../../shared/components/loading-skeleton";

export function AdminDashboardLoading() {
  return (
    <LoadingSkeleton
      label="Cargando el panel de administración"
      className="admin-dashboard-skeleton"
    >
      <div className="admin-dashboard-skeleton-heading">
        <SkeletonBlock className="skeleton-admin-eyebrow" />
        <SkeletonBlock className="skeleton-admin-title" />
        <SkeletonBlock className="skeleton-admin-copy" />
      </div>
      <div className="admin-metrics">
        {Array.from({ length: 5 }, (_, index) => (
          <div className="admin-metric admin-metric-skeleton" key={index}>
            <SkeletonBlock className="skeleton-admin-label" />
            <SkeletonBlock className="skeleton-admin-value" />
          </div>
        ))}
      </div>
      <div className="admin-dashboard-card admin-summary-links-skeleton">
        <SkeletonBlock className="skeleton-admin-title" />
        <div>
          {Array.from({ length: 4 }, (_, index) => (
            <SkeletonBlock className="skeleton-admin-link" key={index} />
          ))}
        </div>
      </div>
    </LoadingSkeleton>
  );
}
