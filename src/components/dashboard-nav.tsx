"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarFooter,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Logo } from "@/components/logo";
import {
  Calculator,
  ShoppingCart,
  Store,
  Boxes,
  Banknote,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";

const menuItems = [
  { href: "/dashboard/accounting", label: "Contabilidad", icon: Calculator },
  { href: "/dashboard/purchases", label: "Compras", icon: ShoppingCart },
  { href: "/dashboard/sales", label: "Ventas", icon: Store },
  { href: "/dashboard/inventory", label: "Inventarios", icon: Boxes },
  { href: "/dashboard/finance", label: "Finanzas", icon: Banknote },
];

export function DashboardNav({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();

  const navContent = (
    <>
      <SidebarHeader>
        <Logo />
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {menuItems.map((item) => (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                asChild
                isActive={pathname.startsWith(item.href)}
                className="justify-start"
              >
                <Link href={item.href}>
                  <item.icon className="h-4 w-4 mr-2" />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarContent>
      <SidebarFooter>
         <SidebarMenu>
            <SidebarMenuItem>
                <SidebarMenuButton className="justify-start">
                    <Settings className="h-4 w-4 mr-2" />
                    <span>Configuración</span>
                </SidebarMenuButton>
            </SidebarMenuItem>
         </SidebarMenu>
      </SidebarFooter>
    </>
  );

  if (isMobile) {
    return <nav className="grid gap-2 text-lg font-medium p-4">{navContent}</nav>;
  }

  return (
    <Sidebar className="border-r hidden md:block">
      {navContent}
    </Sidebar>
  );
}