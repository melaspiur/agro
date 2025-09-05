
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
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, PlusCircle, Trash2, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "./ui/combobox";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import type { Retencion } from "@/components/retencion-form-dialog";
import { RetencionGanancias } from "./retencion-ganancias-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";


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
    id: string;
    fecha: Date;
    baseImponible: number;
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
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesConfig, setRetencionesConfig] = useState({ obligadoARetenerIIBB: false, alicuotaNoEmpadronado: 7 });
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<RetencionGanancias[]>([]);

  const [adelanto, setAdelanto] = useState({ activo: false, monto: 0 });
  const [calcularRetenciones, setCalcularRetenciones] = useState(false);
  const [retencionesCalculadas, setRetencionesCalculadas] = useState({ iibb: 0, ganancias: 0 });
  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  const [showDebugDialog, setShowDebugDialog] = useState(false);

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
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }] },
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });

  const fetchPagosAnteriores = useCallback(async () => {
    if (!company || !proveedorId) return [];
    const { db } = getFirebaseInstances(company);
    const ahora = new Date();
    const inicioMes = startOfMonth(ahora);
    const finMes = endOfMonth(ahora);
  
    const recibosQuery = query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId));
    const recibosSnap = await getDocs(recibosQuery);
    
    const pagosDelMes: PagoAnterior[] = [];

    const promesasFacturas = recibosSnap.docs
        .filter(reciboDoc => {
            const fechaRecibo = (reciboDoc.data().fecha as Timestamp).toDate();
            return fechaRecibo >= inicioMes && fechaRecibo <= finMes;
        })
        .map(async (reciboDoc) => {
            const aplicacionQuery = query(collection(db, "aplicacionesPago"), where("reciboId", "==", reciboDoc.id));
            const aplicacionSnap = await getDocs(aplicacionQuery);
            const facturaIds = [...new Set(aplicacionSnap.docs.map(d => d.data().facturaId))];

            if (facturaIds.length > 0) {
                const facturasAnterioresDocs = await fetchDocsInBatches(facturaIds, "ComprobanteCompra", doc.id, db);
                const baseImponibleRecibo = facturasAnterioresDocs.reduce((sum, fac) => sum + (fac.data().totalGravado || 0), 0);
                 if (baseImponibleRecibo > 0) {
                    pagosDelMes.push({
                        id: reciboDoc.id,
                        fecha: (reciboDoc.data().fecha as Timestamp).toDate(),
                        baseImponible: baseImponibleRecibo,
                    });
                }
            }
        });

    await Promise.all(promesasFacturas);
    return pagosDelMes;
}, [company, proveedorId]);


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
      if (retConfigSnap.exists()) setRetencionesConfig(retConfigSnap.data() as any);

      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGananciasData(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)).sort((a,b)=>a.codigo - b.codigo));
      
      const pagosAnteriores = await fetchPagosAnteriores();
      setPagosAnterioresMes(pagosAnteriores);

    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast, form, fetchPagosAnteriores]);


  useEffect(() => {
    fetchData();
  }, [fetchData]);
  
  const baseImponiblePagoActual = useMemo(() => {
      const totalGravadoFacturas = Object.keys(selectedFacturas).reduce((sum, id) => {
          const factura = facturas.find(f => f.id === id);
          if (!factura) return sum;
          const pendiente = factura.totalComprobante - (factura.Aplicacion || 0);
          const montoSeleccionado = selectedFacturas[id].monto;
          const proporcion = montoSeleccionado / factura.totalComprobante;
          return sum + (factura.totalGravado * proporcion);
      }, 0);
      
      const montoAdelanto = adelanto.activo ? adelanto.monto : 0;
      return totalGravadoFacturas + montoAdelanto;
  }, [selectedFacturas, facturas, adelanto]);
  
  const pagosAnterioresAcumulados = useMemo(() => {
      return pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
  }, [pagosAnterioresMes]);

  const calcularYActualizarRetenciones = useCallback(() => {
    if (!calcularRetenciones || !proveedor) {
        setRetencionesCalculadas({ iibb: 0, ganancias: 0 });
        return;
    }

    const iibb = (retencionesConfig.obligadoARetenerIIBB && proveedor.retencionIIBB)
        ? baseImponiblePagoActual * (proveedor.retencionIIBB / 100)
        : 0;

    let ganancias = 0;
    const regimen = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);
    
    const esRegimenBienesYComprobanteC = proveedor.retencionGanancias === 78 && 
        Object.keys(selectedFacturas).some(id => facturas.find(f => f.id === id)?.tipoComprobanteNombre?.includes('C'));

    if (regimen && !esRegimenBienesYComprobanteC) {
        const alicuota = proveedor.condicionGanancias === 'Inscripto' 
            ? regimen.inscripto 
            : regimen.noInscripto;
        
        const montoNoSujeto = regimen.montoNoSujeto;
        const baseAcumuladaMes = pagosAnterioresAcumulados + baseImponiblePagoActual;
        
        let baseDeCalculo = 0;
        if (baseAcumuladaMes > montoNoSujeto) {
            if (pagosAnterioresAcumulados < montoNoSujeto) {
                baseDeCalculo = baseAcumuladaMes - montoNoSujeto;
            } else {
                baseDeCalculo = baseImponiblePagoActual;
            }
        }
        
        ganancias = baseDeCalculo * (alicuota / 100);
    }
    
    setRetencionesCalculadas({ iibb: iibb || 0, ganancias: Math.max(0, ganancias) });
}, [calcularRetenciones, proveedor, retencionesConfig.obligadoARetenerIIBB, baseImponiblePagoActual, retencionesGananciasData, pagosAnterioresAcumulados, selectedFacturas, facturas]);

useEffect(() => {
    calcularYActualizarRetenciones();
}, [calcularYActualizarRetenciones]);


  const totalAPagar = useMemo(() => {
    const totalFacturas = Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0);
    const totalAdelanto = adelanto.activo ? adelanto.monto : 0;
    return totalFacturas + totalAdelanto;
  }, [selectedFacturas, adelanto]);

  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);
  
  const netoAPagar = totalAPagar - retencionesCalculadas.iibb - retencionesCalculadas.ganancias;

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
        
        if (retencionesCalculadas.iibb > 0) {
             const retRef = doc(collection(db, "RetencionPago"));
             batch.set(retRef, { pagoId: reciboPagoRef.id, retencionId: "iibb", importe: retencionesCalculadas.iibb });
        }
        if (retencionesCalculadas.ganancias > 0) {
            const retRef = doc(collection(db, "RetencionPago"));
             batch.set(retRef, { pagoId: reciboPagoRef.id, retencionId: "ganancias", importe: retencionesCalculadas.ganancias });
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
                                <TableCell className="text-right">
                                    <Checkbox checked={adelanto.activo} onCheckedChange={(checked) => setAdelanto(prev => ({...prev, activo: !!checked}))} />
                                </TableCell>
                                <TableCell>
                                    <CurrencyInput value={adelanto.monto} onChange={(monto) => setAdelanto(prev => ({...prev, monto}))} disabled={!adelanto.activo}/>
                                </TableCell>
                                <TableCell colSpan={4} className="text-left font-semibold">Adelanto a Proveedor</TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <CardHeader><CardTitle>2. Forma de Pago</CardTitle></CardHeader>
                        <CardContent className="space-y-6">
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
                         <CardHeader><CardTitle>3. Resumen del Recibo</CardTitle></CardHeader>
                         <CardContent className="space-y-4 text-lg">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha del Pago</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                                <FormItem><FormLabel className="text-sm">Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono text-base" /></FormItem>
                            </div>
                            <div className="flex justify-between items-center font-medium border-t pt-4"><FormLabel className="text-sm">Total a Pagar:</FormLabel><span>{(totalAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex items-center justify-between font-medium">
                                <div className="flex items-center gap-2">
                                     <Checkbox id="retenciones" checked={calcularRetenciones} onCheckedChange={(checked) => setCalcularRetenciones(!!checked)} />
                                    <Label htmlFor="retenciones" className="text-sm text-destructive">Retenciones:</Label>
                                     <Button type="button" variant="ghost" size="icon" className="h-5 w-5 text-muted-foreground" onClick={() => setShowDebugDialog(true)}><HelpCircle className="h-4 w-4" /></Button>
                                </div>
                                <span className="text-destructive">{((retencionesCalculadas.iibb || 0) + (retencionesCalculadas.ganancias || 0)).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                            </div>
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
    <AlertDialog open={showAsistenteDialog} onOpenChange={setShowAsistenteDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Pago Guardado</AlertDialogTitle>
                <AlertDialogDescription>
                    ¿Desea abrir el asistente de aplicaciones para vincular la transacción a alguna factura?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => onFinish()}>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => {
                     // The component will re-render with the new view.
                }}>
                    Abrir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
     <AlertDialog open={showDebugDialog} onOpenChange={setShowDebugDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Detalle del Cálculo de Ret. Ganancias</AlertDialogTitle>
            </AlertDialogHeader>
            <div className="text-sm space-y-2">
                <div className="flex justify-between"><span>Base Imponible Pago Actual:</span> <span className="font-mono">{baseImponiblePagoActual.toLocaleString('es-AR')}</span></div>
                <div className="flex justify-between"><span>Pagos Anteriores en el Mes:</span> <span className="font-mono">{pagosAnterioresAcumulados.toLocaleString('es-AR')}</span></div>
                <div className="flex justify-between font-bold border-t pt-2"><span>Base Acumulada Total:</span> <span className="font-mono">{(baseImponiblePagoActual + pagosAnterioresAcumulados).toLocaleString('es-AR')}</span></div>
                <div className="flex justify-between"><span>Monto No Sujeto a Retención:</span> <span className="font-mono">{(retencionesGananciasData.find(r => r.codigo === proveedor?.retencionGanancias)?.montoNoSujeto || 0).toLocaleString('es-AR')}</span></div>
                 <div className="flex justify-between"><span>Alícuota Aplicada:</span> <span className="font-mono">{(proveedor?.condicionGanancias === 'Inscripto' ? retencionesGananciasData.find(r => r.codigo === proveedor?.retencionGanancias)?.inscripto : retencionesGananciasData.find(r => r.codigo === proveedor?.retencionGanancias)?.noInscripto) || 0}%</span></div>
                <div className="flex justify-between font-bold text-lg border-t pt-2 mt-4"><span>Retención Calculada:</span> <span className="font-mono">{retencionesCalculadas.ganancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
            </div>
            <AlertDialogFooter>
                <AlertDialogAction onClick={() => setShowDebugDialog(false)}>Cerrar</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
