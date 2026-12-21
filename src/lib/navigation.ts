import {
  CalendarDays,
  Users,
  UserCheck,
  UserCog,
  Scissors,
  BarChart3,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  matchPrefix?: string;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "التقويم والمواعيد",
    shortLabel: "التقويم",
    icon: CalendarDays,
  },
  {
    href: "/clients",
    label: "العملاء",
    shortLabel: "العملاء",
    icon: Users,
    matchPrefix: "/clients",
  },
  {
    href: "/staff",
    label: "الموظفون",
    shortLabel: "الموظفون",
    icon: UserCheck,
    matchPrefix: "/staff",
  },
  {
    href: "/services",
    label: "الخدمات",
    shortLabel: "الخدمات",
    icon: Scissors,
    matchPrefix: "/services",
  },
  {
    href: "/reports",
    label: "التقارير",
    shortLabel: "التقارير",
    icon: BarChart3,
    matchPrefix: "/reports",
  },
  {
    href: "/users",
    label: "المستخدمون",
    shortLabel: "المستخدمون",
    icon: UserCog,
    matchPrefix: "/users",
  },
  {
    href: "/settings",
    label: "الإعدادات",
    shortLabel: "الإعدادات",
    icon: Settings,
    matchPrefix: "/settings",
  },
];
