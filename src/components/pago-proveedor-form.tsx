
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, getDoc, writeBatch } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { AsistenteAplicacionPago } from "@/components/asistente-aplicacion-pago";
import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Retencion } from "@/components/retencion-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";


// Zod Schemas
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();

const detallePagoSchema = z.object({
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo."),
  chequeTerceros: z.string().optional(),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  descripcion: z.string().max(40, "Máximo 40 caracteres.").optional(),
});

const retencionPagoSchema = z.object({
  retencion: retencionSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo."),
}).refine(data => (data.importe ?? 0) > 0 ? !!data.retencion : true, {
    message: "Seleccione un tipo.",
    path: ["retencion"],
});

const pagoSchemaBase = z.object({
  proveedor: proveedorSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un proveedor"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detallePagoSchema).min(1, "Debe haber al menos un instrumento de pago"),
  retenciones: z.array(retencionPagoSchema),
});


const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

export default function PagoProveedorForm() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [view, setView] = useState<'form' | 'asistente'>('form');
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesData, setRetencionesData] = useState<Retencion[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [ultimoRecibo, setUltimoRecibo] = useState(0);
  const [lastSavedInfo, setLastSavedInfo] = useState<{proveedorId: string} | null>(null);
  const [showAsistenteDialog, setShowAsistenteDialog] = useState(false);


  const pagoSchema = useMemo(() => {
    return pagoSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      },
      {
        message: activeEjercicio 
          ? `La fecha debe estar entre ${format(activeEjercicio.fechaInicio, 'dd/MM/yyyy')} y ${format(activeEjercicio.fechaCierre, 'dd/MM/yyyy')}.`
          : "No hay un ejercicio activo configurado.",
        path: ["fecha"],
      }
    );
  }, [activeEjercicio]);

  type PagoFormData = z.infer<typeof pagoSchema>;

  const defaultFormValues: PagoFormData = {
      proveedor: null,
      fecha: new Date(),
      descripcionGeneral: "",
      detalles: [{ importe: 0 }],
      retenciones: [],
  };

  const form = useForm<PagoFormData>({
    resolver: zodResolver(pagoSchema),
    defaultValues: defaultFormValues,
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  const { fields: retencionFields, append: appendRetencion, remove: removeRetencion } = useFieldArray({ control: form.control, name: "retenciones" });

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    try {
      const [provSnap, mediosSnap, retSnap, ejSnap, configSnap] = await Promise.all([
        getDocs(collection(db, "proveedores")),
        getDocs(collection(db, "mediosFinancieros")),
        getDocs(collection(db, "retenciones")),
        getDocs(collection(db, "ejercicios")),
        getDoc(doc(db, "configuracion", "numeracion")),
      ]);

      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a, b) => a.codigo - b.codigo));
      setRetencionesData(retSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Retencion)).sort((a, b) => a.codigo - b.codigo));
      
      const ejerciciosList = ejSnap.docs.map(d => ({ id: d.id, ...d.data(), fechaInicio: d.data().fechaInicio.toDate(), fechaCierre: d.data().fechaCierre.toDate() } as Ejercicio));
      const active = ejerciciosList.find(e => e.activado);
      setActiveEjercicio(active || null);
      if (!active) {
          toast({ title: "Sin Ejercicio Activo", description: "No se encontró un ejercicio contable activo. No podrá guardar pagos.", variant: "destructive", duration: 9000 });
      }

      if (configSnap.exists()) {
        setUltimoRecibo(configSnap.data().ultimoReciboCompra || 0);
      }

    } catch (error) {
      console.error("Error fetching data:", error);
      toast({ title: "Error de Carga", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const watchDetalles = form.watch("detalles");
  const watchRetenciones = form.watch("retenciones");

  const totalInstrumentos = watchDetalles.reduce((sum, item) => sum + (parseFloat(String(item.importe)) || 0), 0);
  const totalRetenciones = watchRetenciones.reduce((sum, item) => sum + (parseFloat(String(item.importe)) || 0), 0);
  const totalPago = totalInstrumentos + totalRetenciones;

  async function onSubmit(data: PagoFormData) {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    const nuevoNumeroRecibo = ultimoRecibo + 1;
    
    try {
        const batch = writeBatch(db);

        if (!data.proveedor) throw new Error("Proveedor no seleccionado.");
        
        const reciboPagoRef = doc(collection(db, "ReciboPago"));
        batch.set(reciboPagoRef, {
            proveedorId: data.proveedor.id,
            proveedorNombre: data.proveedor.nombre,
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || "",
            total: totalPago,
            Aplicacion: 0,
            createdAt: Timestamp.now(),
        });

        data.detalles.forEach(detalle => {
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
        });

        data.retenciones.forEach(retencionItem => {
          if (retencionItem.retencion && typeof retencionItem.importe === 'number' && retencionItem.importe > 0) {
            const retencionRef = doc(collection(db, "RetencionPago"));
            batch.set(retencionRef, {
                pagoId: reciboPagoRef.id,
                retencionId: retencionItem.retencion.id,
                retencionNombre: retencionItem.retencion.nombre,
                importe: retencionItem.importe,
            });
          }
        });

        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboCompra: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `El recibo de pago N° ${nuevoNumeroRecibo} ha sido guardado.` });
        setLastSavedInfo({ proveedorId: data.proveedor.id });
        setShowAsistenteDialog(true);
        setUltimoRecibo(nuevoNumeroRecibo);

    } catch (error) {
        console.error("Error saving payment: ", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar el pago.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }
  
  const resetAndClose = () => {
    form.reset(defaultFormValues);
    setShowAsistenteDialog(false);
    setLastSavedInfo(null);
    setView('form');
  }

  const handleCancel = () => {
    form.reset(defaultFormValues);
    toast({
      title: "Cancelado",
      description: "Se han descartado los datos del nuevo pago.",
    });
  };

  if (view === 'asistente' && lastSavedInfo) {
      return <AsistenteAplicacionPago proveedorId={lastSavedInfo.proveedorId} onFinish={resetAndClose} />
  }

  return (
    <>
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Nuevo Pago a Proveedor</h1>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Datos del Pago</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
                <FormField control={form.control} name="proveedor" render={({ field }) => (<FormItem><FormLabel>Proveedor</FormLabel><Combobox options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = proveedores.find(p => p.id === id); field.onChange(selected ? { id: selected.id!, nombre: selected.nombre, cuit: selected.cuit } : null); }} placeholder="Buscar proveedor..." notfoundtext="No se encontró el proveedor." disabled={loading} /><FormMessage /></FormItem>)} />
                <FormItem><FormLabel>Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono" /></FormItem>
                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha del Pago</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione una fecha</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="descripcionGeneral" render={({ field }) => (<FormItem><FormLabel>Descripción General</FormLabel><FormControl><Input placeholder="Descripción..." {...field} /></FormControl><FormMessage /></FormItem>)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Instrumentos de Pago</CardTitle></CardHeader>
            <CardContent>
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[20%]">Cuenta</TableHead>
                      <TableHead className="w-[15%]">Importe</TableHead>
                      <TableHead>Cheque Terceros</TableHead>
                      <TableHead>Cheque Propio</TableHead>
                      <TableHead>Banco</TableHead>
                      <TableHead>Descripción</TableHead>
                      <TableHead><span className="sr-only">Acción</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detalleFields.map((field, index) => (
                      <TableRow key={field.id}>
                        <TableCell><Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (<Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? {id: s.id!, nombre: s.nombre, codigo: s.codigo} : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.chequeTerceros`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} /> } /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.chequePropio`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} /> } /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.banco`} control={form.control} render={({ field }) => (<Select onValueChange={field.onChange} defaultValue={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>)} /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.descripcion`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} /> } /></TableCell>
                        <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Instrumento</Button>
            </CardContent>
          </Card>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             <Card>
                <CardHeader><CardTitle>Retenciones Aplicadas</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow><TableHead>Tipo de Retención</TableHead><TableHead className="text-right">Importe</TableHead><TableHead><span className="sr-only">Acción</span></TableHead></TableRow></TableHeader>
                        <TableBody>
                            {retencionFields.map((field, index) => (
                                <TableRow key={field.id}>
                                    <TableCell><FormField control={form.control} name={`retenciones.${index}.retencion`} render={({ field, fieldState }) => (<FormItem><Select onValueChange={(id) => { const s = retencionesData.find(p => p.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo } : undefined) }} value={field.value?.id} disabled={loading}><FormControl><SelectTrigger className={cn({"border-destructive": fieldState.invalid})}><SelectValue placeholder="Retención..." /></SelectTrigger></FormControl><SelectContent>{retencionesData.map(r => <SelectItem key={r.id} value={r.id!}>{r.codigo} - {r.nombre}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} /></TableCell>
                                    <TableCell><Controller name={`retenciones.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                    <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removeRetencion(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendRetencion({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Retención</Button>
                </CardContent>
             </Card>
             <Card>
                <CardHeader><CardTitle>Totales del Pago</CardTitle></CardHeader>
                <CardContent className="space-y-4 text-lg">
                    <div className="flex justify-between items-center font-medium"><FormLabel>Total Instrumentos:</FormLabel><span>${totalInstrumentos.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    <div className="flex justify-between items-center font-medium"><FormLabel>Total Retenciones:</FormLabel><span>${totalRetenciones.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>TOTAL PAGO:</FormLabel><span>${totalPago.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                </CardContent>
                <CardFooter className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                    <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Pago</Button>
                </CardFooter>
             </Card>
          </div>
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
                <AlertDialogCancel onClick={resetAndClose}>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => {
                     setShowAsistenteDialog(false);
                     setView('asistente');
                }}>
                    Abrir
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

    