
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, documentId, orderBy } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { FileText, FileDown, ServerCrash, DollarSign } from "lucide-react";
import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";
import { Lote } from "@/components/lote-form-dialog";
import { TipoProduccion } from "@/components/tipo-produccion-form-dialog";
import { Campo } from "@/components/campo-form-dialog";
import { useToast } from "@/hooks/use-toast";
import { fetchDocsInBatches } from "@/lib/utils";
import { OpDetalleUsdDialog } from "@/components/op-detalle-usd-dialog";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";


type ReportData = OrdenProduccion & {
  id: string;
  costoTotal: number;
};

type FilterFormData = {
    campana: string;
    tipoProduccionId: string;
    estado: string;
}

type CotizacionDolar = {
    fecha: Timestamp;
    valor: number;
}

export default function ListadoOpUsdPage() {
  const [ordenes, setOrdenes] = useState<ReportData[]>([]);
  const [tiposProduccion, setTiposProduccion] = useState<TipoProduccion[]>([]);
  const [campanas, setCampanas] = useState<string[]>([]);
  const [cotizaciones, setCotizaciones] = useState<CotizacionDolar[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const { toast } = useToast();
  const [selectedOp, setSelectedOp] = useState<ReportData | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const { company } = useCompany();

  const form = useForm<FilterFormData>({
    defaultValues: {
        campana: "todos",
        tipoProduccionId: "",
        estado: "En Curso",
    }
  });

  const fetchDependencies = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
        const [tiposSnap, ordenesSnap, cotizacionesSnap] = await Promise.all([
             getDocs(collection(db, "tiposProduccion")),
             getDocs(collection(db, "ordenesProduccion")),
             getDocs(query(collection(db, "cotizacionDolar"), orderBy("fecha", "desc"))),
        ]);
        
        setTiposProduccion(tiposSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as TipoProduccion)));
        
        const campanasUnicas = [...new Set(ordenesSnap.docs.map(doc => doc.data().campana as string))];
        setCampanas(campanasUnicas.sort().reverse());
        
        setCotizaciones(cotizacionesSnap.docs.map(doc => doc.data() as CotizacionDolar));

    } catch (error) {
        toast({ title: "Error", description: "No se pudieron cargar los filtros", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchDependencies();
  }, [fetchDependencies]);

  const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'USD' });
  };
  
  const getCotizacion = (fechaMovimiento: Date): number => {
    const cotizacionDelDia = cotizaciones.find(c => format(c.fecha.toDate(), 'yyyy-MM-dd') === format(fechaMovimiento, 'yyyy-MM-dd'));
    if (cotizacionDelDia) {
      return cotizacionDelDia.valor;
    }
    // If not found, find the most recent previous one.
    const cotizacionesAnteriores = cotizaciones.filter(c => c.fecha.toDate() < fechaMovimiento);
    if(cotizacionesAnteriores.length > 0) {
      return cotizacionesAnteriores[0].valor; // Already sorted desc
    }
    return 1; // Fallback
  };


  const onSubmit = async (filters: FilterFormData) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setIsSearching(true);
    setShowResults(true);
    setOrdenes([]);
    try {
        const [lotesSnap, tiposSnap, camposSnap] = await Promise.all([
            getDocs(collection(db, "lotes")),
            getDocs(collection(db, "tiposProduccion")),
            getDocs(collection(db, "campos")),
        ]);
      
        const camposMap = new Map(camposSnap.docs.map(doc => [doc.id, (doc.data() as Campo).nombre]));
        const lotesData = new Map(lotesSnap.docs.map(doc => {
            const lote = doc.data() as Lote;
            const campoNombre = camposMap.get(lote.campoId) || "N/A";
            return [doc.id, `${lote.descripcion} (${campoNombre})`];
        }));
        const tiposData = new Map(tiposSnap.docs.map(doc => [doc.id, (doc.data() as TipoProduccion).nombre]));

        let q = query(collection(db, "ordenesProduccion"));
        if (filters.campana && filters.campana !== "todos") q = query(q, where("campana", "==", filters.campana));
        if (filters.tipoProduccionId) q = query(q, where("tipoProduccionId", "==", filters.tipoProduccionId));
        if (filters.estado && filters.estado !== "todos") q = query(q, where("estado", "==", filters.estado));
      
        const ordenesSnap = await getDocs(q);

        if (ordenesSnap.empty) {
            toast({ title: "Sin Resultados", description: "No se encontraron órdenes de producción con los filtros seleccionados." });
            setOrdenes([]);
            setIsSearching(false);
            return;
        }

        const ordenesList = ordenesSnap.docs.map(doc => {
            const data = doc.data() as OrdenProduccion;
            return { 
                id: doc.id,
                ...data,
                loteNombre: lotesData.get(data.loteId) || "N/A",
                tipoProduccionNombre: tiposData.get(data.tipoProduccionId) || "N/A",
                fechaInicio: (data.fechaInicio as Timestamp).toDate(),
                fechaCierre: (data.fechaCierre as Timestamp).toDate(),
            }
        });
      
        const opIds = ordenesList.map(op => op.id!);
        const movsSnap = opIds.length > 0 ? await fetchDocsInBatches(opIds, "MovimientoCostoOP", "ordenProduccionId", db) : [];
      
        const costosMap = new Map<string, number>();
        movsSnap.forEach(doc => {
            const mov = doc.data();
            const fechaMovimiento = (mov.fecha as Timestamp).toDate();
            const cotizacion = getCotizacion(fechaMovimiento);
            const costo = ((mov.cantidad || 0) * (mov.costoUnitario || 0)) / cotizacion;
            costosMap.set(mov.ordenProduccionId, (costosMap.get(mov.ordenProduccionId) || 0) + costo);
        });

        const finalData = ordenesList.map(op => ({
            ...op,
            costoTotal: costosMap.get(op.id!) || 0,
        })).sort((a,b) => a.numero - b.numero);

        setOrdenes(finalData);

    } catch (error: any) {
      console.error("Error fetching data: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las órdenes de producción. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.text("Listado de Órdenes de Producción (Valorizado en u$s)", 14, 16);
    (doc as any).autoTable({
      head: [['N°', 'Descripción', 'Campaña', 'Lote / Campo', 'Tipo', 'Superficie (Has.)', 'Estado', 'Costo Total (u$s)']],
      body: sortedOrdenes.map(o => [
        o.numero,
        o.descripcion,
        o.campana,
        o.loteNombre,
        o.tipoProduccionNombre,
        o.superficie.toLocaleString('es-AR'),
        o.estado,
        formatCurrency(o.costoTotal)
      ]),
      startY: 20,
    });
    doc.save('listado-op-usd.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedOrdenes.map(o => ({
        'Número': o.numero,
        'Descripción': o.descripcion,
        'Campaña': o.campana,
        'Lote / Campo': o.loteNombre,
        'Tipo': o.tipoProduccionNombre,
        'Superficie (Has.)': o.superficie,
        'Estado': o.estado,
        'Costo Total (u$s)': o.costoTotal,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Listado OP u$s');
    XLSX.writeFile(workbook, 'listado-op-usd.xlsx');
  };
  
  const handleDoubleClick = (orden: ReportData) => {
    setSelectedOp(orden);
    setIsDetailOpen(true);
  };
  
  const sortedOrdenes = [...ordenes].sort((a, b) => a.numero - b.numero);

  if (loading) return <Loader />;

  return (
    <div className="flex flex-1 flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><DollarSign/>Listado de Órdenes de Producción en Dólares</h1>
        <Card>
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Filtros de Búsqueda</CardTitle>
                    <CardDescription>Seleccione los criterios para generar el listado.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-6">
                    <FormField control={form.control} name="campana" render={({ field }) => (<FormItem><FormLabel>Campaña</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger></FormControl><SelectContent><SelectItem value="todos">Todas</SelectItem>{campanas.map(c => (<SelectItem key={c} value={c}>{c}</SelectItem>))}</SelectContent></Select></FormItem>)} />
                    <FormField control={form.control} name="tipoProduccionId" render={({ field }) => (<FormItem><FormLabel>Tipo</FormLabel><Combobox options={tiposProduccion.map(t => ({value: t.id!, label: `${t.codigo} - ${t.nombre}`}))} value={field.value} onChange={field.onChange} placeholder="Todos" notfoundtext="No encontrado" /></FormItem>)} />
                    <FormField control={form.control} name="estado" render={({ field }) => (<FormItem><FormLabel>Estado</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger></FormControl><SelectContent><SelectItem value="todos">Todos</SelectItem>{["Planificada", "En Curso", "Cosechada", "Cerrada"].map(e => (<SelectItem key={e} value={e}>{e}</SelectItem>))}</SelectContent></Select></FormItem>)} />
                </CardContent>
                <CardFooter>
                    <Button type="submit" loading={isSearching}>Generar Listado</Button>
                </CardFooter>
            </form>
            </Form>
        </Card>

      {showResults && (
      <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Resultados (en u$s)</CardTitle>
            <div className="flex gap-2">
                <Button onClick={handleExportPDF} variant="outline" disabled={ordenes.length === 0}>
                    <FileText className="mr-2 h-4 w-4" />
                    Exportar a PDF
                </Button>
                <Button onClick={handleExportExcel} variant="outline" disabled={ordenes.length === 0}>
                    <FileDown className="mr-2 h-4 w-4" />
                    Exportar a Excel
                </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border shadow-sm">
                <Table>
                <TableHeader>
                    <TableRow>
                    <TableHead>N°</TableHead>
                    <TableHead>Descripción</TableHead>
                    <TableHead>Campaña</TableHead>
                    <TableHead>Lote / Campo</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Superficie (Has.)</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Costo Total (u$s)</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {isSearching ? (
                        <TableRow>
                            <TableCell colSpan={8}>
                                <div className="flex justify-center py-8">
                                    <Loader className="h-auto"/>
                                </div>
                            </TableCell>
                        </TableRow>
                    ) : sortedOrdenes.length > 0 ? (
                    sortedOrdenes.map((orden) => (
                        <TableRow key={orden.id} onDoubleClick={() => handleDoubleClick(orden)} className="cursor-pointer">
                        <TableCell className="font-medium">{orden.numero}</TableCell>
                        <TableCell>{orden.descripcion}</TableCell>
                        <TableCell>{orden.campana}</TableCell>
                        <TableCell>{orden.loteNombre}</TableCell>
                        <TableCell>{orden.tipoProduccionNombre}</TableCell>
                        <TableCell>{orden.superficie.toLocaleString('es-AR')}</TableCell>
                        <TableCell>{orden.estado}</TableCell>
                        <TableCell className="text-right font-mono font-bold">{formatCurrency(orden.costoTotal)}</TableCell>
                        </TableRow>
                    ))
                    ) : (
                        <TableRow>
                            <TableCell colSpan={8} className="text-center h-48">
                                <div className="flex flex-col items-center gap-4">
                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                    <h3 className="text-lg font-semibold">No se encontraron órdenes</h3>
                                    <p className="text-muted-foreground">Pruebe con otros filtros o cree una nueva orden.</p>
                                </div>
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
                </Table>
            </div>
          </CardContent>
      </Card>
      )}

      {selectedOp && (
        <OpDetalleUsdDialog
          open={isDetailOpen}
          onOpenChange={setIsDetailOpen}
          orden={selectedOp}
          cotizaciones={cotizaciones}
        />
      )}
    </div>
  );
}
