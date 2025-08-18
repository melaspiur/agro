"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Receipt,
  ShoppingCart,
  Store,
  Boxes,
  Banknote,
  LayoutDashboard,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarTrigger,
} from "@/components/ui/menubar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";

const menuItems = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    subItems: [],
  },
  {
    label: "Contabilidad",
    icon: Receipt,
    href: "/dashboard/accounting",
    subItems: [
      {
        href: "/dashboard/accounting/plan-de-cuentas",
        label: "Plan de Cuentas",
      },
      { href: "/dashboard/accounting/asientos", label: "Asientos" },
      { href: "/dashboard/accounting/mayor", label: "Mayor" },
      { href: "/dashboard/accounting/balance", label: "Balance" },
      { href: "/dashboard/accounting/varios", label: "Varios" },
    ],
  },
  {
    label: "Compras",
    icon: ShoppingCart,
    href: "/dashboard/purchases",
    subItems: [
      { href: "/dashboard/purchases/proveedores", label: "Proveedores" },
      {
        href: "/dashboard/purchases/comprobantes-de-compras",
        label: "Comprobantes de Compras",
      },
      { href: "/dashboard/purchases/pagos", label: "Pagos" },
      {
        href: "/dashboard/purchases/cuenta-corriente",
        label: "Cuenta Corriente",
      },
      { href: "/dashboard/purchases/percepciones", label: "Percepciones" },
    ],
  },
  {
    label: "Ventas",
    icon: Store,
    href: "/dashboard/sales",
    subItems: [
      { href: "/dashboard/sales/clientes", label: "Clientes" },
      {
        href: "/dashboard/sales/comprobantes-de-ventas",
        label: "Comprobantes de Ventas",
      },
      { href: "/dashboard/sales/cobranza", label: "Cobranza" },
      {
        href: "/dashboard/sales/cuentas-corrientes",
        label: "Cuentas Corrientes",
      },
    ],
  },
  {
    label: "Inventarios",
    icon: Boxes,
    href: "/dashboard/inventory",
    subItems: [
      { href: "/dashboard/inventory/articulos", label: "Articulos" },
      { href: "/dashboard/inventory/almacenes", label: "Almacenes" },
      { href: "/dashboard/inventory/ajustes", label: "Ajustes" },
      { href: "/dashboard/inventory/stock", label: "Stock" },
    ],
  },
  {
    label: "Finanzas",
    icon: Banknote,
    href: "/dashboard/finance",
    subItems: [
      {
        href: "/dashboard/finance/medios-financieros",
        label: "Medios Financieros",
      },
      { href: "/dashboard/finance/movimientos", label: "Movimientos" },
      { href: "/dashboard/finance/varios", label: "Varios" },
    ],
  },
   {
    label: "Ajuste",
    icon: Settings,
    href: "/dashboard/ajuste",
    subItems: [
      {
        href: "/dashboard/ajuste/comprobantes-afip",
        label: "Comprobantes Afip",
      },
      { href: "/dashboard/ajuste/ejercicio", label: "Ejercicio" },
    ],
  },
];

export function DashboardNav({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();

  if (isMobile) {
    // Mobile navigation remains a vertical list inside the sheet
     return (
        <nav className="grid items-start px-2 text-sm font-medium lg:px-4 mt-4">
        {menuItems.map((item) =>
            item.subItems && item.subItems.length > 0 ? (
            <Collapsible key={item.href} defaultOpen={pathname.startsWith(item.href)}>
                <CollapsibleTrigger asChild>
                <div
                    className={cn(
                    "group flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                    { "text-primary": pathname.startsWith(item.href) }
                    )}
                >
                    <div className="flex items-center gap-3">
                    <item.icon className="h-4 w-4" />
                    {item.label}
                    </div>
                    <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="ml-7 mt-2 space-y-2">
                {item.subItems.map((subItem) => (
                    <Link
                    key={subItem.href}
                    href={subItem.href}
                    className={cn(
                        "block rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                        {
                        "bg-muted text-primary": pathname === subItem.href,
                        }
                    )}
                    >
                    {subItem.label}
                    </Link>
                ))}
                </CollapsibleContent>
            </Collapsible>
            ) : (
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
            )
        )}
        </nav>
    );
  }

  // Desktop navigation is a horizontal menubar
  return (
     <Menubar className="border-none shadow-none bg-transparent p-0">
        {menuItems.map((item) =>
            item.subItems && item.subItems.length > 0 ? (
            <MenubarMenu key={item.href}>
                <MenubarTrigger className={cn(
                    "font-semibold text-sm transition-colors text-muted-foreground hover:text-foreground/80",
                    { "text-foreground": pathname.startsWith(item.href) }
                )}>
                    {item.label}
                </MenubarTrigger>
                <MenubarContent>
                    {item.subItems.map((subItem) => (
                    <Link href={subItem.href} passHref key={subItem.href}>
                         <MenubarItem className={cn({ "font-bold": pathname === subItem.href })}>
                            {subItem.label}
                         </MenubarItem>
                    </Link>
                    ))}
                </MenubarContent>
            </MenubarMenu>
            ) : (
             <Link
                key={item.href}
                href={item.href}
                className={cn(
                    "text-sm font-semibold transition-colors text-muted-foreground hover:text-foreground/80 px-4 py-2",
                    { "text-foreground": pathname === item.href }
                )}
            >
                {item.label}
            </Link>
            )
        )}
    </Menubar>
  );
}
