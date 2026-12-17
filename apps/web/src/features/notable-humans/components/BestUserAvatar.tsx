import { useState } from "react";
import { isPublicAvatarUrl } from "../../../infrastructure/avatar/public-avatar-url";
import { AVATAR_SIZE_PODIUM, AVATAR_SIZE_ROW } from "./BestUsers.constants";

export type BestUserAvatarSize = "podium" | "row";

const AVATAR_SIZE_CLASS: Record<BestUserAvatarSize, string> = {
  podium: "human-avatar-podium",
  row: "human-avatar-row",
};

function getAvatarDimension(size: BestUserAvatarSize): number {
  return size === "podium" ? AVATAR_SIZE_PODIUM : AVATAR_SIZE_ROW;
}

/** Shows the public avatar, or the initial letter when there is none or it fails to load. */
export function BestUserAvatar({
  username,
  avatarUrl,
  size,
  loading,
}: {
  username: string;
  avatarUrl?: string | null;
  size: BestUserAvatarSize;
  loading: "eager" | "lazy";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const className = `human-avatar ${AVATAR_SIZE_CLASS[size]}`;

  // Validate at the sink too: only same-origin /api/avatars/<uuid>.webp paths reach the img.
  if (!isPublicAvatarUrl(avatarUrl) || avatarUrl === failedUrl) {
    return (
      <span className={className} aria-hidden="true">
        {username.charAt(0).toUpperCase()}
      </span>
    );
  }

  const dimension = getAvatarDimension(size);
  return (
    <img
      className={className}
      src={avatarUrl}
      alt=""
      width={dimension}
      height={dimension}
      loading={loading}
      decoding="async"
      onError={() => setFailedUrl(avatarUrl)}
    />
  );
}
