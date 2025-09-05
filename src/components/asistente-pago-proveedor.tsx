
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, query, where, getDocs, doc, writeBatch, Timestamp, getDoc } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { CurrencyInput } from "./currency-input";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, HelpCircle, PlusCircle, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "./ui/combobox";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";


import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Retencion } from "@/components/retencion-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import jsPDF from "jspdf";
import "jspdf-autotable";

// Types
type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  totalGravado: number;
  Aplicacion: number;
  tipoComprobanteNombre?: string;
};

type PagoAnterior = {
    fecha: Timestamp;
    baseImponible: number;
}


type RetencionesConfig = {
    obligadoARetenerIIBB?: boolean;
    alicuotaNoEmpadronado?: number;
};


// Zod Schemas
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequeTerceros: z.string().optional(),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  descripcion: z.string().max(40, "Máximo 40 caracteres.").optional(),
});

const pagoSchemaBase = z.object({
  proveedor: proveedorSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un proveedor"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detallePagoSchema).min(1, "Debe haber al menos un instrumento de pago"),
  calcularRetencion: z.boolean().default(false),
});

// Main Component
interface AsistentePagoProveedorProps {
  proveedorId: string;
  onFinish: () => void;
}

export function AsistentePagoProveedor({ proveedorId, onFinish }: AsistentePagoProveedorProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [proveedor, setProveedor] = useState<Proveedor | null>(null);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesConfig, setRetencionesConfig] = useState<RetencionesConfig>({});
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<Retencion[]>([]);

  const [retencionesCalculadas, setRetencionesCalculadas] = useState({ iibb: 0, ganancias: 0 });
  const [isRetencionInfoDialogOpen, setIsRetencionInfoDialogOpen] = useState(false);
  const [adelanto, setAdelanto] = useState({ activo: false, monto: 0 });


  // Form setup
  const pagoSchema = useMemo(() => {
    return pagoSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      }, { message: `La fecha debe estar entre ${activeEjercicio ? format(activeEjercicio.fechaInicio, 'dd/MM/yyyy') : ''} y ${activeEjercicio ? format(activeEjercicio.fechaCierre, 'dd/MM/yyyy') : ''}.`, path: ["fecha"] }
    );
  }, [activeEjercicio]);

  const form = useForm<z.infer<typeof pagoSchema>>({
    resolver: zodResolver(pagoSchema),
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }], calcularRetencion: false },
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });

  const fetchData = useCallback(async () => {
    if (!company || !proveedorId) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [
        provSnap, facturasSnap, ejSnap, mediosSnap, numConfigSnap, retConfigSnap, retGananciasSnap
      ] = await Promise.all([
        getDoc(doc(db, "proveedores", proveedorId)),
        getDocs(query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", proveedorId))),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "numeracion")),
        getDoc(doc(db, "configuracion", "retencionesConfig")),
        getDocs(collection(db, "retencionesGanancias")),
      ]);
      
      if (provSnap.exists()) {
        const provData = { id: provSnap.id, ...provSnap.data() } as Proveedor;
        setProveedor(provData);
        form.setValue("proveedor", { id: provData.id, nombre: provData.nombre, cuit: provData.cuit });
      }
      
      const facturasList: FacturaPendiente[] = [];
      facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasList.push({ id: doc.id, ...data });
          }
      });
      setFacturas(facturasList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      }

      if (numConfigSnap.exists()) setUltimoRecibo(numConfigSnap.data().ultimoReciboCompra || 0);
      if (retConfigSnap.exists()) setRetencionesConfig(retConfigSnap.data());
      
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGananciasData(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Retencion)).sort((a,b)=>a.codigo - b.codigo));

    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast, form]);

   const fetchPagosAnteriores = useCallback(async (fechaPago: Date) => {
    if (!company || !proveedorId) return;
    const { db } = getFirebaseInstances(company);
    
    const inicioMes = startOfMonth(fechaPago);
    const finMes = endOfMonth(fechaPago);
    
    // Fetch all payments for the provider
    const q = query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId));
    const snap = await getDocs(q);

    // Filter in the client
    const pagosDelPeriodo = snap.docs
        .map(d => d.data() as PagoAnterior)
        .filter(pago => {
            const fechaRecibo = pago.fecha.toDate();
            return fechaRecibo >= inicioMes && fechaRecibo < fechaPago; // strictly before the current payment date
        });

    setPagosAnterioresMes(pagosDelPeriodo);
  }, [company, proveedorId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const watchFecha = form.watch("fecha");
  useEffect(() => {
      fetchPagosAnteriores(watchFecha);
  }, [watchFecha, fetchPagosAnteriores]);

  const totalAPagar = useMemo(() => {
    const totalFacturas = Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0);
    const totalAdelanto = adelanto.activo ? adelanto.monto : 0;
    return totalFacturas + totalAdelanto;
  }, [selectedFacturas, adelanto]);

  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);
  
  const baseImponiblePagoActual = useMemo(() => {
    const baseFacturas = Object.keys(selectedFacturas).reduce((sum, id) => {
        const factura = facturas.find(f => f.id === id);
        return sum + (factura?.totalGravado || 0);
    }, 0);
    const baseAdelanto = adelanto.activo ? adelanto.monto : 0;
    return baseFacturas + baseAdelanto;
}, [selectedFacturas, facturas, adelanto]);

  const calcularYActualizarRetenciones = useCallback((calcular: boolean) => {
    if (!calcular || !proveedor) {
        setRetencionesCalculadas({ iibb: 0, ganancias: 0 });
        return;
    }

    const iibb = (retencionesConfig.obligadoARetenerIIBB && proveedor.retencionIIBB)
        ? baseImponiblePagoActual * (proveedor.retencionIIBB / 100)
        : 0;

    let ganancias = 0;
    const regimen = retencionesGananciasData.find(r => r.codigo === 78);
    const tieneComprobanteC = Object.keys(selectedFacturas).some(id => facturas.find(f => f.id === id)?.tipoComprobanteNombre?.includes('C'));

    if (regimen && !tieneComprobanteC) {
        const alicuota = proveedor.condicionGanancias === 'Inscripto' 
            ? regimen.inscripto 
            : regimen.noInscripto;
        
        const basePagosAnteriores = pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
        const baseAcumuladaMes = baseImponiblePagoActual + basePagosAnteriores;
        const montoNoSujeto = regimen.montoNoSujeto;
        
        if (baseAcumuladaMes > montoNoSujeto) {
            let baseDeCalculo;
            if (basePagosAnteriores < montoNoSujeto) {
                baseDeCalculo = baseAcumuladaMes - montoNoSujeto;
            } else {
                baseDeCalculo = baseImponiblePagoActual;
            }
            ganancias = baseDeCalculo * (alicuota / 100);
        }
    }
    
    setRetencionesCalculadas({ iibb: iibb || 0, ganancias: ganancias || 0 });
  }, [proveedor, retencionesConfig.obligadoARetenerIIBB, baseImponiblePagoActual, retencionesGananciasData, selectedFacturas, facturas, pagosAnterioresMes]);
  
  const handleCheckChange = (checked: boolean) => {
    if (checked) {
      setIsRetencionInfoDialogOpen(true);
    } else {
      form.setValue('calcularRetencion', false);
      calcularYActualizarRetenciones(false);
    }
  };

  const handleConfirmRetencion = () => {
    form.setValue('calcularRetencion', true);
    calcularYActualizarRetenciones(true);
    setIsRetencionInfoDialogOpen(false);
  };
  
  const handleCancelRetencion = () => {
    form.setValue('calcularRetencion', false);
    setIsRetencionInfoDialogOpen(false);
  };
  
  const { iibb: retencionIIBB, ganancias: retencionGanancias } = retencionesCalculadas;

  const netoAPagar = totalAPagar - retencionIIBB - retencionGanancias;

  const generarPDFDebugGanancias = () => {
    if (!proveedor || !form.getValues('calcularRetencion')) return;

    const doc = new jsPDF();
    doc.setFontSize(10);
    doc.text("Debug - Cálculo Retención Ganancias", 14, 20);
    doc.text(`Proveedor: ${proveedor.nombre} - ${proveedor.cuit}`, 14, 26);
    doc.text(`Fecha de Pago: ${format(form.getValues("fecha"), 'dd/MM/yyyy')}`, 14, 32);

    const regimen = retencionesGananciasData.find(r => r.codigo === 78);
    const basePagosAnteriores = pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
    const baseAcumuladaMes = baseImponiblePagoActual + basePagosAnteriores;
    const excedente = regimen ? baseAcumuladaMes - regimen.montoNoSujeto : 0;
    
    let baseDeCalculo;
    if (regimen) {
        if (basePagosAnteriores < regimen.montoNoSujeto) {
            baseDeCalculo = baseAcumuladaMes - regimen.montoNoSujeto;
        } else {
            baseDeCalculo = baseImponiblePagoActual;
        }
        baseDeCalculo = Math.max(0, baseDeCalculo);
    } else {
        baseDeCalculo = 0;
    }
    
    const alicuota = regimen 
        ? proveedor.condicionGanancias === 'Inscripto' ? regimen.inscripto : regimen.noInscripto 
        : 0;

    const retencionCalculadaFinal = baseDeCalculo * (alicuota / 100);

    
    const tableData = [
      ["A. Base Imponible del Pago Actual", baseImponiblePagoActual.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["B. Pagos Anteriores en el Mes", basePagosAnteriores.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["C. Base Acumulada del Mes (A + B)", baseAcumuladaMes.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["D. Monto No Sujeto a Retención", (regimen?.montoNoSujeto || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["E. Excedente Sujeto a Retención (C - D)", Math.max(0, excedente).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["F. Base de Cálculo (Lógica aplicada)", baseDeCalculo.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
      ["G. Alícuota", `${alicuota}%`],
      ["H. Retención Calculada (F * G)", retencionCalculadaFinal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })],
    ];

    (doc as any).autoTable({
      head: [['Concepto', 'Valor']],
      body: tableData,
      startY: 40,
    });
    
    doc.save(`debug-ret-gan-${proveedor.cuit}.pdf`);
  }

  const handleFacturaSelect = (id: string, checked: boolean) => {
    const factura = facturas.find(f => f.id === id);
    if (!factura) return;
    
    setSelectedFacturas(prev => {
      const newSelected = { ...prev };
      if (checked) {
        newSelected[id] = { monto: factura.totalComprobante - (factura.Aplicacion || 0) };
      } else {
        delete newSelected[id];
      }
      return newSelected;
    });
  };

  const handleFacturaAmountChange = (id: string, newAmount: number) => {
    const factura = facturas.find(f => f.id === id);
    if (!factura) return;
    const maxAmount = factura.totalComprobante - (factura.Aplicacion || 0);
    const finalAmount = Math.min(Math.max(0, newAmount), maxAmount);

    setSelectedFacturas(prev => ({
      ...prev,
      [id]: { ...prev[id], monto: finalAmount }
    }));
  };

  async function onSubmit(data: z.infer<typeof pagoSchema>) {
    if (!company || !proveedor) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);

    const nuevoNumeroRecibo = ultimoRecibo + 1;
    
    try {
        const batch = writeBatch(db);
        
        const reciboPagoRef = doc(collection(db, "ReciboPago"));
        batch.set(reciboPagoRef, {
            proveedorId: proveedor.id,
            proveedorNombre: proveedor.nombre,
            proveedorCuit: proveedor.cuit,
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || `Pago s/facturas`,
            total: totalAPagar,
            Aplicacion: totalAPagar, 
            baseImponible: baseImponiblePagoActual,
        });

        data.detalles.forEach(detalle => {
            if (detalle.importe > 0) {
                const detalleRef = doc(collection(db, "DetallePago"));
                batch.set(detalleRef, {
                    pagoId: reciboPagoRef.id,
                    cuentaId: detalle.cuenta?.id || null,
                    cuentaNombre: detalle.cuenta?.nombre || '',
                    importe: detalle.importe,
                    chequeTerceros: detalle.chequeTerceros || "",
                    chequePropio: detalle.chequePropio || "",
                    banco: detalle.banco || "",
                    descripcion: detalle.descripcion || "",
                });
            }
        });
        
        Object.entries(selectedFacturas).forEach(([facturaId, { monto }]) => {
            const factura = facturas.find(f => f.id === facturaId)!;
            const facturaRef = doc(db, "ComprobanteCompra", facturaId);
            batch.update(facturaRef, { Aplicacion: (factura.Aplicacion || 0) + monto });

            const aplicacionRef = doc(collection(db, "aplicacionesPago"));
            batch.set(aplicacionRef, {
                fecha: Timestamp.fromDate(data.fecha),
                reciboId: reciboPagoRef.id,
                facturaId: facturaId,
                monto: monto,
                proveedorId: proveedorId,
            });
        });
        
        if (retencionIIBB > 0) {
            const retencionIIBBRef = doc(collection(db, "RetencionPago"));
            batch.set(retencionIIBBRef, { pagoId: reciboPagoRef.id, retencionId: "iibb", importe: retencionIIBB });
        }
        if (retencionGanancias > 0) {
            const retencionGananciasRef = doc(collection(db, "RetencionPago"));
            batch.set(retencionGananciasRef, { pagoId: reciboPagoRef.id, retencionId: "ganancias", importe: retencionGanancias });
        }


        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboCompra: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `El pago N° ${nuevoNumeroRecibo} ha sido guardado.` });
        onFinish();

    } catch (error) {
        console.error("Error saving payment:", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar el pago.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }


  if (loading) return <Loader />;
  
  const regimenGanancias = retencionesGananciasData.find(r => r.codigo === 78);
  
  const alicuotaGanancias = regimenGanancias && proveedor 
    ? proveedor.condicionGanancias === 'Inscripto' ? regimenGanancias.inscripto : regimenGanancias.noInscripto 
    : 0;

  const calculoEjemplo = baseImponiblePagoActual * (alicuotaGanancias / 100);
  
  const baseAcumuladaMes = baseImponiblePagoActual + pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
  const montoNoSujeto = regimenGanancias?.montoNoSujeto || 0;
  
  let baseDeCalculoDetallado;
  if(basePagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0) < montoNoSujeto) {
      baseDeCalculoDetallado = baseAcumuladaMes - montoNoSujeto;
  } else {
      baseDeCalculoDetallado = baseImponiblePagoActual;
  }
  const calculoDetallado = Math.max(0, baseDeCalculoDetallado) * (alicuotaGanancias / 100);

  const retencionFinal = retencionesCalculadas.ganancias;


  return (
    <>
    <div className="flex flex-1 flex-col gap-4 mt-4">
        <Form {...form}>
         <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <Card>
                <CardHeader><CardTitle>1. Seleccionar Facturas a Pagar</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow>
                            <TableHead className="w-[50px]">Pagar</TableHead>
                            <TableHead className="w-[180px]">Monto a Pagar</TableHead>
                            <TableHead>Pendiente</TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Número</TableHead>
                            <TableHead>Total</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                            {facturas.length > 0 ? facturas.map(f => (
                                <TableRow key={f.id}>
                                <TableCell><Checkbox checked={!!selectedFacturas[f.id]} onCheckedChange={(checked) => handleFacturaSelect(f.id, !!checked)} /></TableCell>
                                <TableCell><CurrencyInput value={selectedFacturas[f.id]?.monto || 0} onChange={(val) => handleFacturaAmountChange(f.id, val)} disabled={!selectedFacturas[f.id]} /></TableCell>
                                <TableCell>{(f.totalComprobante - (f.Aplicacion || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                <TableCell>{format(f.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                <TableCell>{f.numero}</TableCell>
                                <TableCell>{f.totalComprobante.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                </TableRow>
                            )) : <TableRow><TableCell colSpan={6} className="h-24 text-center">No hay facturas pendientes.</TableCell></TableRow>}
                        </TableBody>
                         <TableFooter>
                            <TableRow>
                                <TableCell className="text-right"><Checkbox checked={adelanto.activo} onCheckedChange={(checked) => setAdelanto(prev => ({...prev, activo: !!checked}))} /></TableCell>
                                <TableCell><CurrencyInput value={adelanto.monto} onChange={(monto) => setAdelanto(prev => ({...prev, monto}))} disabled={!adelanto.activo}/></TableCell>
                                <TableCell colSpan={4} className="text-left font-semibold">Adelanto a Proveedor</TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <CardHeader><CardTitle>2. Retenciones y Forma de Pago</CardTitle></CardHeader>
                        <CardContent className="space-y-6">
                             <FormField
                                control={form.control}
                                name="calcularRetencion"
                                render={({ field }) => (
                                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                        <div className="space-y-0.5">
                                            <FormLabel className="text-base">Calcular Retenciones</FormLabel>
                                            <FormDescription>Activa para calcular retenciones de Ganancias e IIBB.</FormDescription>
                                        </div>
                                        <FormControl>
                                            <Checkbox 
                                                checked={field.value} 
                                                onCheckedChange={handleCheckChange} 
                                            />
                                        </FormControl>
                                    </FormItem>
                                )}
                            />
                             <div className="space-y-2">
                                <Label>Instrumentos de Pago</Label>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Cuenta</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                                    <TableBody>
                                    {detalleFields.map((field, index) => (
                                        <TableRow key={field.id}>
                                            <TableCell>
                                                <Controller
                                                    control={form.control}
                                                    name={`detalles.${index}.cuenta`}
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <Combobox
                                                                options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))}
                                                                value={field.value?.id}
                                                                onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo } : undefined); }}
                                                                placeholder="Medio..."
                                                                notfoundtext="No encontrado"
                                                                disabled={loading}
                                                            />
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                            </TableCell>
                                            <TableCell><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                            <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                        </TableRow>
                                    ))}
                                    </TableBody>
                                </Table>
                                 <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                         <CardHeader>
                            <div className="flex justify-between items-center">
                                <CardTitle>3. Resumen del Recibo</CardTitle>
                                {form.getValues('calcularRetencion') && (
                                <Button type="button" variant="ghost" size="icon" onClick={generarPDFDebugGanancias}>
                                    <HelpCircle className="h-5 w-5 text-muted-foreground" />
                                </Button>
                                )}
                            </div>
                         </CardHeader>
                         <CardContent className="space-y-4 text-lg">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha del Pago</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                                <FormItem><FormLabel className="text-sm">Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono text-base" /></FormItem>
                            </div>
                            <div className="flex justify-between items-center font-medium border-t pt-4"><FormLabel className="text-sm">Total a Pagar:</FormLabel><span>{(totalAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención IIBB:</FormLabel><span>- {(retencionIIBB || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención Ganancias:</FormLabel><span>- {(retencionGanancias || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO A PAGAR:</FormLabel><span>{(netoAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            
                            <div className={cn("flex justify-between items-center font-bold text-xl pt-4 border-t", {
                                "text-destructive": Math.abs(totalInstrumentos - netoAPagar) > 0.01,
                                "text-green-600": Math.abs(totalInstrumentos - netoAPagar) < 0.01,
                            })}>
                                <FormLabel>Total Instrumentos:</FormLabel><span>{totalInstrumentos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                            </div>
                         </CardContent>
                         <CardFooter>
                            <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio || Math.abs(totalInstrumentos - netoAPagar) > 0.01} className="w-full">Confirmar y Guardar Pago</Button>
                        </CardFooter>
                    </Card>
                </div>
            )}
         </form>
        </Form>
    </div>
    <AlertDialog open={isRetencionInfoDialogOpen} onOpenChange={setIsRetencionInfoDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Parámetros de Retención de Ganancias</AlertDialogTitle>
          <AlertDialogDescription>
            Se utilizarán los siguientes valores para el cálculo según el régimen.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="text-sm space-y-2">
            <div className="flex justify-between">
                <span className="text-muted-foreground">Alícuota Aplicable:</span>
                <span className="font-medium">{alicuotaGanancias}%</span>
            </div>
            <div className="flex justify-between">
                <span className="text-muted-foreground">Monto No Sujeto a Retención:</span>
                <span className="font-medium">{(regimenGanancias?.montoNoSujeto || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
            </div>
             <div className="flex justify-between border-t pt-2 mt-2">
                <span className="text-muted-foreground">Cálculo de Ejemplo (Base * Alíc.):</span>
                <span className="font-medium">{calculoEjemplo.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
            </div>
             <div className="flex justify-between">
                <span className="text-muted-foreground">Cálculo Detallado ((Base - Mín) * Alíc.):</span>
                <span className="font-medium">{calculoDetallado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
            </div>
            <div className="flex justify-between border-t pt-2 mt-2 font-bold">
                <span className="text-foreground">Retención Calculada (Final):</span>
                <span className="font-mono">{retencionFinal.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
            </div>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={handleCancelRetencion}>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirmRetencion}>Aceptar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
