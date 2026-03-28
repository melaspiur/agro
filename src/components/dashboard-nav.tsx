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
  BookCopy,
  LandPlot,
  FileDigit,
  Trash2,
  DollarSign,
  TrendingUp,
  ArrowRightLeft,
  DatabaseZap,
  BrainCircuit,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
} from "@/components/ui/menubar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ChevronDown, ChevronRight } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { COMPANY_CONFIG } from "@/lib/company-config";
import { getDbInstance } from "@/lib/firebase";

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
      { href: "/dashboard/accounting/mayor", label: "Mayor Contable" },
      { href: "/dashboard/accounting/balance", label: "Balance Contable" },
      {
        label: "Contabilizar Secciones",
        href: "/dashboard/accounting/contabilizar",
        subItems: [
          { href: "/dashboard/accounting/contabilizar/estado", label: "Estado de Contabilización" },
          { href: "/dashboard/accounting/contabilizar/proceso", label: "Proceso de Contabilización" },
          { href: "/dashboard/accounting/contabilizar/eliminar", label: "Eliminar Contabilizaciones" },
        ]
      },
      {
        label: "Tablas Contables",
        href: "/dashboard/accounting/tablas-contables",
        subItems: [
           { href: "/dashboard/accounting/tablas-contables/percepciones-compra", label: "Percepciones Compra" },
           { href: "/dashboard/accounting/tablas-contables/retenciones-pago", label: "Retenciones de Pago" },
           { href: "/dashboard/accounting/tablas-contables/retenciones-venta", label: "Retenciones de Venta" },
           { href: "/dashboard/accounting/tablas-contables/imputaciones-varias", label: "Imputaciones Varias" },
           { href: "/dashboard/accounting/tablas-contables/ajuste-inflacion", label: "Ajuste por Inflación" },
        ]
      }
    ],
  },
  {
    label: "Compras",
    icon: ShoppingCart,
    href: "/dashboard/purchases",
    subItems: [
      { href: "/dashboard/purchases/proveedores", label: "Proveedores" },
      {
        label: "Comprobantes",
        subItems: [
          {
            href: "/dashboard/purchases/comprobantes/nuevo",
            label: "Nuevo Comprobante",
          },
          {
            href: "/dashboard/purchases/comprobantes/modificar",
            label: "Modificar Comprobante",
          },
          {
            href: "/dashboard/purchases/procesar-pdf",
            label: "Carga Inteligente PDF",
            icon: BrainCircuit,
          },
        ],
      },
      {
        label: "Pagos",
        href: "/dashboard/purchases/pagos",
        subItems: [
          { href: "/dashboard/purchases/pagos/nuevo", label: "Nuevo Pago" },
          { href: "/dashboard/purchases/pagos/listar", label: "Listar Pagos" },
          { href: "/dashboard/purchases/pagos/eliminar", label: "Eliminar Pago" },
        ]
      },
      {
        label: "Aplicaciones Pagos",
        href: "/dashboard/purchases/aplicaciones",
        subItems: [
            { href: "/dashboard/purchases/aplicaciones", label: "Aplicaciones" },
            { href: "/dashboard/purchases/desaplicaciones", label: "Desaplicaciones" },
        ]
      },
      {
        href: "/dashboard/purchases/cuenta-corriente",
        label: "Cuenta Corriente",
      },
      {
        label: "Tablas de Arca",
        subItems: [
          {
            href: "/dashboard/purchases/tablas-arca/retenciones-ganancias",
            label: "Retenciones de Ganancias",
          },
          {
            href: "/dashboard/purchases/tablas-arca/escala-profesional",
            label: "Escala Profesional",
          },
        ],
      },
    ],
  },
  {
    label: "Ventas",
    icon: Store,
    href: "/dashboard/sales",
    subItems: [
      { href: "/dashboard/sales/clientes", label: "Clientes" },
      {
        label: "Comprobantes",
        href: "/dashboard/sales/comprobantes",
        subItems: [
          {
            href: "/dashboard/sales/comprobantes/nuevo",
            label: "Nuevo Comprobante",
          },
          {
            href: "/dashboard/sales/comprobantes/modificar",
            label: "Modificar Comprobante",
          },
        ],
      },
      { 
        label: "Cobranza",
        href: "/dashboard/sales/cobranza",
        subItems: [
           { href: "/dashboard/sales/cobranza/nuevo", label: "Nueva Cobranza" },
           { href: "/dashboard/sales/cobranza/listar", label: "Listar Cobranzas" },
           { href: "/dashboard/sales/cobranza/modificar", label: "Modificar/Eliminar Cobranza" },
        ]
      },
       {
        href: "/dashboard/sales/aplicaciones",
        label: "Aplicaciones",
      },
      {
        href: "/dashboard/sales/cuentas-corrientes",
        label: "Cuentas Corrientes",
      },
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
       {
        label: "Transacciones Financieras",
        href: "/dashboard/finance/transacciones",
        subItems: [
          { href: "/dashboard/finance/transacciones/nuevo", label: "Nueva Transacción" },
          { href: "/dashboard/finance/transacciones/modificar", label: "Modificar Transacción" },
        ]
      },
      { href: "/dashboard/finance/movimientos", label: "Listado de Movimientos" },
      { href: "/dashboard/finance/varios", label: "Varios" },
    ],
  },
  {
    label: "Producción",
    icon: LandPlot,
    href: "/dashboard/production",
    subItems: [
      {
        label: "Tablas de Producción",
        subItems: [
          { href: "/dashboard/production/campo", label: "Campo" },
          { href: "/dashboard/production/lotes", label: "Lotes" },
          { href: "/dashboard/production/tipo", label: "Tipo" },
        ]
      },
      {
        href: "/dashboard/production/orders",
        label: "Órdenes de Producción",
      },
      {
        label: "Asignación de Producción",
        href: "/dashboard/production/asignacion",
        subItems: [
            { href: "/dashboard/production/asignacion/individual", label: "Individual" },
            { href: "/dashboard/production/asignacion/grupal-articulos", label: "Grupal Artículos" },
            { href: "/dashboard/production/asignacion/grupal-ordenes", label: "Grupal Ordenes" },
            { href: "/dashboard/production/asignacion/modificar", label: "Modificar Asignaciones" },
        ]
      },
       {
        href: "/dashboard/production/listado-op",
        label: "Listado OP Consulta y Elminacion",
      },
       {
        href: "/dashboard/production/listado-op-usd",
        label: "Listado OP en u$s",
      },
    ],
  },
  {
    label: "Inventarios",
    icon: Boxes,
    href: "/dashboard/inventory",
    subItems: [
      {
        label: "Tablas de Inventarios",
        subItems: [
          { href: "/dashboard/inventory/articulos", label: "Artículos" },
          { href: "/dashboard/inventory/almacenes", label: "Almacenes" },
          { href: "/dashboard/inventory/categorias", label: "Categorías" },
        ]
      },
      { href: "/dashboard/inventory/ajustes", label: "Ajustes" },
      { href: "/dashboard/inventory/saldos-articulos", label: "Saldos por Artículo" },
      { href: "/dashboard/inventory/mayor-por-articulo", label: "Mayor por Artículo" },
    ],
  },
   {
    label: "Informes",
    icon: BookCopy,
    href: "/dashboard/informes",
    subItems: [
      {
        href: "/dashboard/informes/libro-iva",
        label: "Libro de IVA",
      },
       {
        href: "/dashboard/informes/saldos-cuenta-corriente",
        label: "Saldos de Cuenta Corriente",
      },
       {
        href: "/dashboard/informes/saldos-contables",
        label: "Balance de Saldos Contable Provisorio",
      },
       {
        href: "/dashboard/informes/mayor-contable",
        label: "Mayores Contable Provisorio",
      },
      {
        href: "/dashboard/informes/libro-iva-digital",
        label: "Libro IVA Digital",
      },
    ],
  },
  {
    label: "Ajustes",
    icon: Settings,
    href: "/dashboard/ajuste",
    subItems: [
      {
        href: "/dashboard/ajuste/datos-empresa",
        label: "Datos de la Empresa",
      },
      {
        href: "/dashboard/ajuste/comprobantes-afip",
        label: "Comprobantes Afip",
      },
      { href: "/dashboard/ajuste/ejercicio", label: "Ejercicio" },
      { href: "/dashboard/ajuste/recibo", label: "Configuracion Comprobantes" },
      { href: "/dashboard/ajuste/cotizacion-dolar", label: "Cotización Dólar", icon: DollarSign },
      {
        href: "/dashboard/ajuste/inicializar-contabilizacion",
        label: "Inicializar Estados Contables",
        icon: DatabaseZap
      },
      { href: "/dashboard/ajuste/transferencia", label: "Transferencia de Datos", icon: ArrowRightLeft,
        subItems: [
          { href: "/dashboard/ajuste/transferencia/exportacion", label: "Exportación" },
          { href: "/dashboard/ajuste/transferencia/importacion", label: "Importación" },
        ],
      },
      { href: "/dashboard/ajuste/limpiar-movimientos", label: "Limpiar Movimientos", icon: Trash2 },
    ],
  },
];

const renderSubItems = (items: any[], pathname: string) => {
  return items.map((subItem) => {
    if (subItem.subItems && subItem.subItems.length > 0) {
      return (
        <Collapsible key={subItem.label}>
          <CollapsibleTrigger asChild>
            <div className="group flex w-full items-center justify-between rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary">
              <div className="flex items-center gap-3">
                {subItem.icon && <subItem.icon className="h-4 w-4" />}
                {subItem.label}
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
            </div>
          </CollapsibleTrigger>
          <CollapsibleContent className="ml-7 mt-2 space-y-2">
            {renderSubItems(subItem.subItems, pathname)}
          </CollapsibleContent>
        </Collapsible>
      );
    }
    return (
      <Link
        key={subItem.href}
        href={subItem.href}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
          { "bg-muted text-primary": pathname === subItem.href }
        )}
      >
        {subItem.icon && <subItem.icon className="h-4 w-4" />}
        {subItem.label}
      </Link>
    );
  });
};

const renderMenuItems = (items: any[], pathname: string) => {
  return items.map((item) => {
    if (item.subItems && item.subItems.length > 0) {
      return (
        <MenubarMenu key={item.href || item.label}>
          <MenubarTrigger
            className={cn(
              "font-semibold text-sm transition-colors text-muted-foreground hover:text-foreground/80",
              { "text-foreground": pathname.startsWith(item.href) }
            )}
          >
            {item.label}
          </MenubarTrigger>
          <MenubarContent>
            {item.subItems.map((subItem: any) => {
              if (subItem.subItems && subItem.subItems.length > 0) {
                return (
                  <MenubarSub key={subItem.label}>
                    <MenubarSubTrigger>{subItem.label}</MenubarSubTrigger>
                    <MenubarSubContent>
                      {subItem.subItems.map((grandChild: any) => (
                        <Link href={grandChild.href} passHref key={grandChild.href}>
                          <MenubarItem className={cn({ "font-bold": pathname === grandChild.href })}>
                            {grandChild.label}
                          </MenubarItem>
                        </Link>
                      ))}
                    </MenubarSubContent>
                  </MenubarSub>
                );
              }
              return (
                <Link href={subItem.href} passHref key={subItem.href}>
                  <MenubarItem className={cn({ "font-bold": pathname === subItem.href })}>
                    {subItem.icon && <subItem.icon className="h-4 w-4 mr-2"/>}
                    {subItem.label}
                  </MenubarItem>
                </Link>
              );
            })}
          </MenubarContent>
        </MenubarMenu>
      );
    }
    return (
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
    );
  });
};

export function DashboardNav({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();
  const company = COMPANY_CONFIG;
  const [isAgenteRetencion, setIsAgenteRetencion] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkRetencionStatus() {
      if (!company) {
        setLoading(false);
        return;
      }
      try {
        const db = getDbInstance();
        const configDocRef = doc(db, "configuracion", "retencionesConfig");
        const docSnap = await getDoc(configDocRef);
        if (docSnap.exists()) {
          setIsAgenteRetencion(docSnap.data().obligadoARetenerIIBB || false);
        }
      } catch (error) {
        console.error("Error fetching retencion config:", error);
      } finally {
        setLoading(false);
      }
    }
    checkRetencionStatus();
  }, [company]);

  const finalMenuItems = menuItems.map(item => {
    if (item.label === "Compras" && !loading && isAgenteRetencion) {
        const newSubItems = [...item.subItems];
        newSubItems.push({
            label: "Retenciones IIBB",
            href: "/dashboard/purchases/retenciones-iibb",
            subItems: [
              { href: "/dashboard/purchases/tablas-arba", label: "Configuración IIBB" },
              { href: "/dashboard/purchases/retenciones-iibb/comprobante", label: "Comprobante de Retención" },
              { href: "/dashboard/purchases/retenciones-iibb/presentacion-arba", label: "Presentación ARBA" },
            ],
        });
        return { ...item, subItems: newSubItems };
    }
    return item;
});


  if (isMobile) {
    return (
      <nav className="grid items-start px-2 text-sm font-medium lg:px-4 mt-4">
        {finalMenuItems.map((item) => {
          if (item.subItems && item.subItems.length > 0) {
            return (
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
                <CollapsibleContent className="ml-4 mt-2 space-y-2">
                  {renderSubItems(item.subItems, pathname)}
                </CollapsibleContent>
              </Collapsible>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                { "bg-muted text-primary": pathname === item.href }
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  // Desktop navigation is a horizontal menubar
  return (
    <Menubar className="border-none shadow-none bg-transparent p-0">
      {renderMenuItems(finalMenuItems, pathname)}
    </Menubar>
  );
}
