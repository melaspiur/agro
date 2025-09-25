
"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DollarSign, ShoppingCart, Package, CreditCard, AlertCircle, BarChart } from "lucide-react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import Loader from "@/components/loader";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import { Bar, BarChart as RechartsBarChart, ResponsiveContainer, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { fetchDocsInBatches } from "@/lib/utils";
import { useCompany } from "@/context/company-context";
import { errorEmitter } from "@/lib/error-emitter";
import { FirestorePermissionError } from "@/lib/errors";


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

type VentasPorPeriodo = {
    periodo: string;
    total: number;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [ventasPeriodo, setVentasPeriodo] = useState<VentasPorPeriodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { company } = useCompany();
  
  const getDashboardData = useCallback(async () => {
    if (!company) {
      setLoading(false);
      setError("No se ha seleccionado una empresa. Por favor, vuelva a la pantalla de inicio.");
      return;
    }
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    setError(null);
    try {
        const ejQuery = query(collection(db, "ejercicios"), where("activado", "==", true));
        const ejSnap = await getDocs(ejQuery).catch(async (serverError: any) => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ejercicios', operation: 'list' }));
            throw serverError; // Re-throw to be caught by the outer try/catch
        });

        if (ejSnap.empty) {
            setError("No se encontró un ejercicio contable activo. Por favor, active uno en la sección de Ajustes para ver los datos del dashboard.");
            setLoading(false);
            return;
        }
        const activeEjercicio = { ...ejSnap.docs[0].data(), fechaInicio: ejSnap.docs[0].data().fechaInicio.toDate(), fechaCierre: ejSnap.docs[0].data().fechaCierre.toDate() } as Ejercicio;

        const [comprasSnap, ventasSnap] = await Promise.all([
            getDocs(query(collection(db, "ComprobanteCompra"), where("fecha", ">=", activeEjercicio.fechaInicio), where("fecha", "<=", activeEjercicio.fechaCierre))).catch(async (serverError: any) => {
                 errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteCompra', operation: 'list' }));
                 throw serverError;
            }),
            getDocs(query(collection(db, "ComprobanteVenta"), where("fecha", ">=", activeEjercicio.fechaInicio), where("fecha", "<=", activeEjercicio.fechaCierre))).catch(async (serverError: any) => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'ComprobanteVenta', operation: 'list' }));
                throw serverError;
            }),
        ]);

        const totalVentas = ventasSnap.docs.reduce((sum, doc) => sum + (doc.data().totalGravado || 0) + (doc.data().totalExento || 0), 0);
        const cantidadVentas = ventasSnap.docs.length;
        const promedioVentas = cantidadVentas > 0 ? totalVentas / cantidadVentas : 0;
        
        const totalCompras = comprasSnap.docs.reduce((sum, doc) => sum + (doc.data().totalGravado || 0) + (doc.data().totalExento || 0), 0);
        const cantidadCompras = comprasSnap.docs.length;
        const promedioCompras = cantidadCompras > 0 ? totalCompras / cantidadCompras : 0;

        const ingresosNetos = totalVentas - totalCompras;

        // Group sales by period for the chart
        const ventasPorPeriodoMap: Record<string, number> = {};
        ventasSnap.docs.forEach(doc => {
            const data = doc.data();
            const periodo = data.periodo; // MM/YYYY format
            const totalNeto = (data.totalGravado || 0) + (data.totalExento || 0);
            if(totalNeto > 0) {
                if (!ventasPorPeriodoMap[periodo]) {
                    ventasPorPeriodoMap[periodo] = 0;
                }
                ventasPorPeriodoMap[periodo] += totalNeto;
            }
        });
        const ventasPeriodoData = Object.entries(ventasPorPeriodoMap).map(([periodo, total]) => ({ periodo, total })).sort((a,b) => a.periodo.localeCompare(b.periodo, undefined, {numeric: true}));
        setVentasPeriodo(ventasPeriodoData);

        // Inventory Value Calculation
        const stock: { [articuloId: string]: { cantidad: number, ultimoCosto: number } } = {};
        
        const compraIds = comprasSnap.docs.map(doc => doc.id);
        if (compraIds.length > 0) {
            const detallesCompraSnap = await fetchDocsInBatches(compraIds, 'DetalleCompra', 'compraId', db).catch(async (serverError: any) => {
                errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleCompra', operation: 'list' }));
                throw serverError;
            });
            detallesCompraSnap.forEach(doc => {
                const data = doc.data();
                if (data.articuloId) {
                    if (!stock[data.articuloId]) {
                        stock[data.articuloId] = { cantidad: 0, ultimoCosto: 0 };
                    }
                    stock[data.articuloId].cantidad += data.cantidad || 0;
                    stock[data.articuloId].ultimoCosto = data.unitario || 0;
                }
            });
        }
        
        const ventaIds = ventasSnap.docs.map(doc => doc.id);
        if (ventaIds.length > 0) {
            const detallesVentaSnap = await fetchDocsInBatches(ventaIds, 'DetalleVenta', 'ventaId', db).catch(async (serverError: any) => {
                 errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'DetalleVenta', operation: 'list' }));
                 throw serverError;
            });
            detallesVentaSnap.forEach(doc => {
                const data = doc.data();
                if (data.articuloId && stock[data.articuloId]) {
                    stock[data.articuloId].cantidad -= data.cantidad || 0;
                }
            });
        }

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
      if (!(error instanceof FirestorePermissionError)) {
          console.error("Error fetching dashboard data:", error);
          if (error.code === 'permission-denied') {
             setError("No se pudieron cargar los datos del dashboard. Parece ser un problema de permisos. Por favor, revisa las reglas de seguridad de Firestore en tu consola de Firebase para asegurar que los usuarios autenticados tengan permiso de lectura sobre las colecciones.");
          } else {
               setError("No se pudieron cargar los datos del dashboard. Verifique la conexión y la configuración del proyecto.");
          }
      }
      // Permission errors are handled globally by the listener
    } finally {
        setLoading(false);
    }
  }, [company]);

  useEffect(() => {
    getDashboardData();
  }, [getDashboardData]);

  const formatLargeNumber = (value: number) => {
    if (value >= 1_000_000_000) {
      return `$${(value / 1_000_000_000).toFixed(1)}B`;
    }
    if (value >= 1_000_000) {
      return `$${(value / 1_000_000).toFixed(1)}M`;
    }
    if (value >= 1_000) {
      return `$${(value / 1_000).toFixed(1)}K`;
    }
    return `$${value}`;
  };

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
            <CardTitle className="text-sm font-medium">Ventas Totales (Ejercicio Activo)</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatCurrency(data.totalVentas)}</div>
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
              Compras Totales (Ejercicio Activo)
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatCurrency(data.totalCompras)}</div>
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
            <div className="text-xl font-bold">{formatCurrency(data.valorInventario)}</div>
            <p className="text-xs text-muted-foreground">
              Valor estimado de stock actual
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ingresos Netos (Ejercicio Activo)</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatCurrency(data.ingresosNetos)}</div>
            <p className="text-xs text-muted-foreground">
              Ventas totales menos compras totales
            </p>
          </CardContent>
        </Card>
      </div>
       <div className="grid gap-4">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">
                    Ventas por Período (Ejercicio Activo)
                    </CardTitle>
                    <BarChart className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent className="h-[350px]">
                    <ChartContainer
                        config={{
                            total: {
                                label: 'Ventas',
                                color: "hsl(var(--primary))",
                            },
                        }}
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <RechartsBarChart data={ventasPeriodo}>
                                <ChartTooltip
                                    content={<ChartTooltipContent
                                        formatter={(value) => formatCurrency(value as number)}
                                        labelClassName="font-bold"
                                        indicator="dot"
                                    />}
                                    cursor={{ fill: 'hsl(var(--accent))' }}
                                />
                                <XAxis
                                dataKey="periodo"
                                stroke="#888888"
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                                />
                                <YAxis
                                stroke="#888888"
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                                tickFormatter={(value) => formatLargeNumber(value as number)}
                                />
                                <Bar dataKey="total" radius={[4, 4, 0, 0]} />
                            </RechartsBarChart>
                        </ResponsiveContainer>
                    </ChartContainer>
                </CardContent>
            </Card>
      </div>
    </div>
  );
}
