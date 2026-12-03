import {
  Award,
  Book,
  Briefcase,
  Bus,
  Car,
  Clock,
  Coffee,
  Dumbbell,
  Film,
  Fuel,
  Gamepad,
  Gift,
  GraduationCap,
  HeartHandshake,
  HeartPulse,
  Home,
  Laptop,
  MoreHorizontal,
  Pizza,
  PlusCircle,
  Receipt,
  Shirt,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wifi,
} from "lucide-react";
import type { ElementType } from "react";

/**
 * Shared map of all Lucide icons supported for system default and custom student categories.
 * Used across TransactionForm, TransactionCard, CategoryManager, and CategoryBreakdownCard.
 */
export const CATEGORY_ICON_MAP: Record<string, ElementType> = {
  Utensils,
  Coffee,
  Pizza,
  ShoppingBag,
  Shirt,
  Home,
  Wifi,
  Bus,
  Car,
  Fuel,
  Dumbbell,
  GraduationCap,
  Book,
  Laptop,
  Gamepad,
  Film,
  HeartPulse,
  Gift,
  Briefcase,
  Award,
  Clock,
  PlusCircle,
  HeartHandshake,
  Sparkles,
  Receipt,
  MoreHorizontal,
};

export function getCategoryIcon(iconName?: string | null): ElementType {
  if (!iconName) return MoreHorizontal;
  return CATEGORY_ICON_MAP[iconName] || MoreHorizontal;
}
