"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calculator,
  ShoppingCart,
  Store,
  Boxes,
  Banknote,
  Settings,
  LayoutDashboard,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { Button } from "./ui/button";

const menuItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/accounting", label: "Contabilidad", icon: Calculator },
  { href: "/dashboard/purchases", label: "Compras", icon: ShoppingCart },
  { href: "/dashboard/sales", label: "Ventas", icon: Store },
  { href: "/dashboard/inventory", label: "Inventarios", icon: Boxes },
  { href: "/dashboard/finance", label: "Finanzas", icon: Banknote },
];

export function DashboardNav({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();

  const navContent = (
      <nav className="grid items-start px-2 text-sm font-medium lg:px-4">
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                {
                  "bg-muted text-primary": pathname === item.href,
                }
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          ))}
        </nav>
  );

  if (isMobile) {
    return navContent;
  }

  return (
    <div className="flex h-full max-h-screen flex-col gap-2">
      <div className="flex h-14 items-center border-b px-4 lg:h-[60px] lg:px-6">
        <Logo />
      </div>
      <div className="flex-1">
       {navContent}
      </div>
      <div className="mt-auto p-4">
        <Button size="sm" className="w-full">
          <Settings className="h-4 w-4 mr-2" />
          Configuración
        </Button>
      </div>
    </div>
  );
}
