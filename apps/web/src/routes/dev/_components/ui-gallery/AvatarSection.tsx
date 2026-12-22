import { AVATAR_TONES } from "@eva/shared/avatarTone";
import { ACCENT_COLOR_KEYS, ACCENT_COLORS } from "@eva/shared/themeTokens";
import {
  AvatarDisc,
  InitialsAvatar,
  OverflowAvatar,
  UserInitials,
} from "@eva/shared/user-initials";
import { GalleryGroup, GalleryItem } from "./GalleryItem";

const TONE_SAMPLES = [
  "Maria Reyes",
  "Dev Patel",
  "Olivia Chen",
  "Sam Ortiz",
  "Grace Romero",
  "Liam Hale",
];

const SIZES = ["sm", "md", "lg", "xl"] as const;

const NOW = Date.now();
const MINUTE = 60_000;

export function AvatarSection() {
  return (
    <>
      <GalleryGroup title="Tones (one per Appearance accent)">
        {ACCENT_COLOR_KEYS.map((key) => (
          <GalleryItem key={key} label={ACCENT_COLORS[key].label}>
            <AvatarDisc tone={AVATAR_TONES[key]} size="lg">
              {ACCENT_COLORS[key].label.slice(0, 2).toUpperCase()}
            </AvatarDisc>
          </GalleryItem>
        ))}
        <GalleryItem label="No user">
          <InitialsAvatar user={undefined} size="lg" />
        </GalleryItem>
      </GalleryGroup>
      <GalleryGroup title="Sizes">
        {SIZES.map((size) => (
          <GalleryItem key={size} label={size}>
            <InitialsAvatar user={{ fullName: "Sam Ortiz" }} size={size} />
          </GalleryItem>
        ))}
        <GalleryItem label="chat">
          <InitialsAvatar user={{ fullName: "Sam Ortiz" }} size="chat" />
        </GalleryItem>
        <GalleryItem label="xl, no user">
          <InitialsAvatar user={undefined} size="xl" />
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
              <InitialsAvatar
                key={name}
                user={{ fullName: name }}
                size="md"
                className="border-2 border-background"
              />
            ))}
            <OverflowAvatar
              count={3}
              size="md"
              className="border-2 border-background"
            />
          </div>
        </GalleryItem>
      </GalleryGroup>
    </>
  );
}
