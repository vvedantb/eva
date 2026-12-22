import { ACCENT_COLOR_KEYS, ACCENT_COLORS } from "@eva/shared/themeTokens";
import { UserInitials } from "@eva/shared/user-initials";
import { UserAvatar, UserAvatarOverflow } from "@vvedantb/ui";
import { GalleryGroup, GalleryItem } from "./GalleryItem";

const TONE_SAMPLES = [
  "Maria Reyes",
  "Dev Patel",
  "Olivia Chen",
  "Sam Ortiz",
  "Grace Romero",
  "Liam Hale",
];

const SIZES = [16, 20, 24, 28, 36, 56];

const NOW = Date.now();
const MINUTE = 60_000;

export function AvatarSection() {
  return (
    <>
      <GalleryGroup title="Tones (one per Appearance accent)">
        {ACCENT_COLOR_KEYS.map((key) => (
          <GalleryItem key={key} label={ACCENT_COLORS[key].label}>
            <UserAvatar user={{ fullName: "Sam Ortiz", accentColor: key }} size={36} />
          </GalleryItem>
        ))}
        <GalleryItem label="No user">
          <UserAvatar user={null} size={36} />
        </GalleryItem>
      </GalleryGroup>
      <GalleryGroup title="Sizes">
        {SIZES.map((size) => (
          <GalleryItem key={size} label={`${size}`}>
            <UserAvatar user={{ fullName: "Sam Ortiz" }} size={size} />
          </GalleryItem>
        ))}
        <GalleryItem label="56, no user">
          <UserAvatar user={null} size={56} />
        </GalleryItem>
      </GalleryGroup>
      <GalleryGroup title="Presence (UserInitials)">
        <GalleryItem label="Online">
          <UserInitials
            user={{ fullName: "Dev Patel", lastSeenAt: NOW }}
            size="lg"
          />
        </GalleryItem>
        <GalleryItem label="Away">
          <UserInitials
            user={{ fullName: "Liam Hale", lastSeenAt: NOW - 30 * MINUTE }}
            size="lg"
          />
        </GalleryItem>
        <GalleryItem label="Never seen">
          <UserInitials user={{ fullName: "Grace Romero" }} size="lg" />
        </GalleryItem>
      </GalleryGroup>
      <GalleryGroup title="Facepile (doc presence)">
        <GalleryItem label="5 people + overflow">
          <div className="flex items-center -space-x-1.5">
            {TONE_SAMPLES.slice(0, 5).map((name) => (
              <UserAvatar
                key={name}
                user={{ fullName: name }}
                size={28}
                className="border-2 border-background"
              />
            ))}
            <UserAvatarOverflow
              count={3}
              size={28}
              className="border-2 border-background"
            />
          </div>
        </GalleryItem>
      </GalleryGroup>
    </>
  );
}
