// The only place that imports lucide-react (design-rules.md section 5, docs/adr/0007-lucide-icons-and-account-screens.md).
// Names follow the canonical icon map; add a meaning there before adding one here.
import {
  ArrowUpRight,
  BadgeCheck,
  Bell,
  Bookmark,
  Building2,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileCheck2,
  FlaskConical,
  Info,
  Pause,
  QrCode,
  ScanFace,
  Search,
  Settings2,
  ShieldX,
  TriangleAlert,
  Upload,
  User,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

const ICONS = {
  arrowUpRight: ArrowUpRight,
  bell: Bell,
  bookmark: Bookmark,
  building: Building2,
  camera: Camera,
  check: Check,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  clock: Clock,
  decline: X,
  denied: ShieldX,
  download: Download,
  face: ScanFace,
  info: Info,
  license: FileCheck2,
  pause: Pause,
  qr: QrCode,
  search: Search,
  settings: Settings2,
  simulated: FlaskConical,
  upload: Upload,
  user: User,
  verified: BadgeCheck,
  wallet: Wallet,
  warning: TriangleAlert,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

interface IconProps {
  name: IconName;
  /** 16 inline with Small text, 20 default UI, 24 nav and empty states, 32 or 48 empty-state heroes. */
  size?: 12 | 14 | 16 | 18 | 20 | 24 | 32 | 40 | 48;
  /** Give a label only when the icon carries meaning on its own. */
  label?: string;
  className?: string;
}

export function Icon({ name, size = 20, label, className }: IconProps) {
  const Glyph = ICONS[name];
  return (
    <Glyph
      size={size}
      strokeWidth={1.5}
      absoluteStrokeWidth
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      focusable="false"
    />
  );
}
