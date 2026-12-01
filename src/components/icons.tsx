// One icon set for the whole app: Tabler Icons (@tabler/icons-react, MIT), bundled
// from npm (no CDN, see the CSP). Components ask for an icon by a semantic name, so
// swapping the library later is a change to this file only. Never use emoji as icons:
// they render differently on every platform and cannot take the accent colour.
import {
  IconAlarm,
  IconAlertTriangle,
  IconBabyCarriage,
  IconBed,
  IconBolt,
  IconBriefcase,
  IconCalendar,
  IconCalendarCheck,
  IconCalendarX,
  IconCamera,
  IconCar,
  IconCheck,
  IconCircleCheck,
  IconClipboardList,
  IconClock,
  IconCloud,
  IconCloudOff,
  IconCoinOff,
  IconCoins,
  IconConfetti,
  IconCopy,
  IconDeviceMobile,
  IconDots,
  IconDownload,
  IconFlag,
  IconHourglass,
  IconInfoCircle,
  IconKey,
  IconLink,
  IconLoader2,
  IconLock,
  IconLuggage,
  IconNfc,
  IconParking,
  IconPalette,
  IconPencil,
  IconPlane,
  IconPrinter,
  IconQrcode,
  IconReceipt,
  IconRun,
  IconShieldLock,
  IconStopwatch,
  IconTag,
  IconTemperature,
  IconTool,
  IconToolsKitchen2,
  IconUsers,
  IconUsersGroup,
  IconWifi,
  IconX,
  type Icon as TablerIcon,
} from "@tabler/icons-react";

const ICONS = {
  alarm: IconAlarm,
  alert: IconAlertTriangle,
  baby: IconBabyCarriage,
  bed: IconBed,
  bolt: IconBolt,
  briefcase: IconBriefcase,
  calendar: IconCalendar,
  calendarCheck: IconCalendarCheck,
  calendarX: IconCalendarX,
  camera: IconCamera,
  car: IconCar,
  check: IconCheck,
  checkCircle: IconCircleCheck,
  clipboard: IconClipboardList,
  clock: IconClock,
  cloud: IconCloud,
  cloudOff: IconCloudOff,
  coinOff: IconCoinOff,
  coins: IconCoins,
  confetti: IconConfetti,
  copy: IconCopy,
  dots: IconDots,
  download: IconDownload,
  flag: IconFlag,
  hourglass: IconHourglass,
  info: IconInfoCircle,
  key: IconKey,
  link: IconLink,
  loader: IconLoader2,
  lock: IconLock,
  luggage: IconLuggage,
  mobile: IconDeviceMobile,
  nfc: IconNfc,
  parking: IconParking,
  palette: IconPalette,
  pencil: IconPencil,
  plane: IconPlane,
  printer: IconPrinter,
  qr: IconQrcode,
  receipt: IconReceipt,
  run: IconRun,
  shieldLock: IconShieldLock,
  stopwatch: IconStopwatch,
  tag: IconTag,
  temperature: IconTemperature,
  tool: IconTool,
  utensils: IconToolsKitchen2,
  users: IconUsers,
  usersGroup: IconUsersGroup,
  wifi: IconWifi,
  x: IconX,
} satisfies Record<string, TablerIcon>;

export type IconName = keyof typeof ICONS;

/**
 * `<Ico name="receipt" />` — a Tabler icon in currentColor. Size comes from the class
 * (default 1em, so it follows the surrounding text); the stroke is 1.75 everywhere.
 */
export function Ico({
  name,
  className = "w-[1.15em] h-[1.15em]",
  stroke = 1.75,
  label,
}: {
  name: IconName;
  className?: string;
  stroke?: number;
  /** Accessible name; without it the icon is decorative (aria-hidden). */
  label?: string;
}) {
  const C = ICONS[name];
  return (
    <C
      className={`inline-block shrink-0 align-[-0.18em] ${className}`}
      stroke={stroke}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  );
}
