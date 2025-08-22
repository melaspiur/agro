
"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, ShoppingCart, Package, CreditCard, AlertCircle, Hash } from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import Loader from "@/components/loader";

const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', {
        style: 'currency',
        currency: 'ARS',
    });
};

type DashboardData = {
    totalVentas: number;
    cantidadVentas: number;
    promedioVentas: number;
    totalCompras: number;
    cantidadCompras: number;
    promedioCompras: number;
    valorInventario: number;
    ingresosNetos: number;
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const getDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
        const [comprasSnap, ventasSnap] = await Promise.all([
            getDocs(collection(db, "ComprobanteCompra")),
            getDocs(collection(db, "ComprobanteVenta")),
        ]);

        const totalVentas = ventasSnap.docs.reduce((sum, doc) => sum + (doc.data().totalComprobante || 0), 0);
        const cantidadVentas = ventasSnap.docs.length;
        const promedioVentas = cantidadVentas > 0 ? totalVentas / cantidadVentas : 0;
        
        const totalCompras = comprasSnap.docs.reduce((sum, doc) => sum + (doc.data().totalComprobante || 0), 0);
        const cantidadCompras = comprasSnap.docs.length;
        const promedioCompras = cantidadCompras > 0 ? totalCompras / cantidadCompras : 0;

        const ingresosNetos = totalVentas - totalCompras;

        // Inventory Value Calculation
        const [detallesCompraSnap, detallesVentaSnap] = await Promise.all([
            getDocs(collection(db, "DetalleCompra")),
            getDocs(collection(db, "DetalleVenta")),
        ]);

        const stock: { [articuloId: string]: { cantidad: number, ultimoCosto: number } } = {};

        detallesCompraSnap.forEach(doc => {
            const data = doc.data();
            if (data.articuloId) {
                if (!stock[data.articuloId]) {
                    stock[data.articuloId] = { cantidad: 0, ultimoCosto: 0 };
                }
                stock[data.articuloId].cantidad += data.cantidad || 0;
                stock[data.articuloId].ultimoCosto = data.unitario || 0; // Assume last purchase price is the cost
            }
        });

        detallesVentaSnap.forEach(doc => {
            const data = doc.data();
            if (data.articuloId && stock[data.articuloId]) {
                stock[data.articuloId].cantidad -= data.cantidad || 0;
            }
        });

        const valorInventario = Object.values(stock).reduce((sum, item) => {
            return sum + (item.cantidad * item.ultimoCosto);
        }, 0);
        
        setData({ 
            totalVentas, 
            cantidadVentas,
            promedioVentas,
            totalCompras,
            cantidadCompras,
            promedioCompras, 
            valorInventario, 
            ingresosNetos 
        });

    } catch (error: any) {
        console.error("Error fetching dashboard data:", error);
        if (error.code === 'permission-denied') {
             setError("No se pudieron cargar los datos del dashboard. Parece ser un problema de permisos. Por favor, revisa las reglas de seguridad de Firestore en tu consola de Firebase para asegurar que los usuarios autenticados tengan permiso de lectura sobre las colecciones.");
        } else {
             setError("No se pudieron cargar los datos del dashboard. Verifique la conexión y la configuración del proyecto.");
        }
    } finally {
        setLoading(false);
    }
  }, []);

  useEffect(() => {
    getDashboardData();
  }, [getDashboardData]);


  if (loading) {
      return <Loader className="h-full" />;
  }
  
  if (error) {
      return (
         <Card className="col-span-1 md:col-span-2 lg:col-span-4 bg-destructive/10 border-destructive">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-lg font-semibold text-destructive">Error de Carga del Dashboard</CardTitle>
                <AlertCircle className="h-6 w-6 text-destructive" />
            </CardHeader>
            <CardContent>
                <p className="text-destructive">{error}</p>
            </CardContent>
        </Card>
      )
  }
  
  if (!data) {
      return null;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2 md:gap-8 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ventas Totales</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.totalVentas)}</div>
            <p className="text-xs text-muted-foreground">
              {data.cantidadVentas} comprobantes
            </p>
            <div className="text-sm font-medium mt-2 pt-2 border-t">
              Promedio: {formatCurrency(data.promedioVentas)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Compras Totales
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.totalCompras)}</div>
             <p className="text-xs text-muted-foreground">
              {data.cantidadCompras} comprobantes
            </p>
            <div className="text-sm font-medium mt-2 pt-2 border-t">
              Promedio: {formatCurrency(data.promedioCompras)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Valor del Inventario</CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.valorInventario)}</div>
            <p className="text-xs text-muted-foreground">
              Valor estimado de stock actual
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ingresos Netos</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(data.ingresosNetos)}</div>
            <p className="text-xs text-muted-foreground">
              Ventas totales menos compras totales
            </p>
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        {/* Placeholder for more complex components like charts */}
      </div>
    </div>
  );
}
