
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
import { AsistenteAplicacionCobranza } from "@/components/asistente-aplicacion-cobranza";

import type { Cliente } from "@/components/cliente-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { RetencionSufrida } from "@/components/retencion-sufrida-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";


// Zod Schemas
const clienteSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number(), tipo: z.string() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();

const detalleCobranzaSchema = z.object({
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo."),
  chequeNumero: z.string().optional(),
  banco: z.string().optional(),
  fechaVto: z.date().optional(),
});

const retencionCobranzaSchema = z.object({
  retencion: retencionSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo."),
}).refine(data => (data.importe ?? 0) > 0 ? !!data.retencion : true, {
    message: "Seleccione un tipo.",
    path: ["retencion"],
});

const cobranzaSchemaBase = z.object({
  cliente: clienteSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un cliente"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detalleCobranzaSchema).min(1, "Debe haber al menos un instrumento de cobro"),
  retenciones: z.array(retencionCobranzaSchema),
});


const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

export function CobranzaClienteForm() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [view, setView] = useState<'form' | 'asistente'>('form');
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesData, setRetencionesData] = useState<RetencionSufrida[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [ultimoRecibo, setUltimoRecibo] = useState(0);
  const [lastSavedInfo, setLastSavedInfo] = useState<{clienteId: string} | null>(null);
  const [showAsistenteDialog, setShowAsistenteDialog] = useState(false);


  const cobranzaSchema = useMemo(() => {
    return cobranzaSchemaBase.refine(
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

  type CobranzaFormData = z.infer<typeof cobranzaSchema>;

  const defaultFormValues: CobranzaFormData = {
      cliente: null,
      fecha: new Date(),
      descripcionGeneral: "",
      detalles: [{ importe: 0 }],
      retenciones: [],
  };

  const form = useForm<CobranzaFormData>({
    resolver: zodResolver(cobranzaSchema),
    defaultValues: defaultFormValues,
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  const { fields: retencionFields, append: appendRetencion, remove: removeRetencion } = useFieldArray({ control: form.control, name: "retenciones" });

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    try {
      const [cliSnap, mediosSnap, retSnap, ejSnap, configSnap] = await Promise.all([
        getDocs(collection(db, "clientes")),
        getDocs(collection(db, "mediosFinancieros")),
        getDocs(collection(db, "retencionesSufridas")),
        getDocs(collection(db, "ejercicios")),
        getDoc(doc(db, "configuracion", "numeracion")),
      ]);

      setClientes(cliSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a, b) => a.codigo - b.codigo));
      setRetencionesData(retSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionSufrida)).sort((a, b) => a.codigo - b.codigo));
      
      const ejerciciosList = ejSnap.docs.map(d => ({ id: d.id, ...d.data(), fechaInicio: d.data().fechaInicio.toDate(), fechaCierre: d.data().fechaCierre.toDate() } as Ejercicio));
      const active = ejerciciosList.find(e => e.activado);
      setActiveEjercicio(active || null);
      if (!active) {
          toast({ title: "Sin Ejercicio Activo", description: "No se encontró un ejercicio contable activo. No podrá guardar cobranzas.", variant: "destructive", duration: 9000 });
      }

      if (configSnap.exists()) {
        setUltimoRecibo(configSnap.data().ultimoReciboVenta || 0);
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
  const totalCobranza = totalInstrumentos + totalRetenciones;

  async function onSubmit(data: CobranzaFormData) {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    const nuevoNumeroRecibo = ultimoRecibo + 1;
    
    try {
        const batch = writeBatch(db);

        if (!data.cliente) throw new Error("Cliente no seleccionado.");
        
        const reciboCobranzaRef = doc(collection(db, "ReciboCobranza"));
        batch.set(reciboCobranzaRef, {
            clienteId: data.cliente.id,
            clienteNombre: data.cliente.nombre,
            clienteCuit: data.cliente.cuit,
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || "",
            total: totalCobranza,
            Aplicacion: 0,
            createdAt: Timestamp.now(),
        });

        data.detalles.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleCobranza"));
            batch.set(detalleRef, {
                cobranzaId: reciboCobranzaRef.id,
                cuentaId: detalle.cuenta?.id || null,
                cuentaNombre: detalle.cuenta?.nombre || '',
                importe: detalle.importe,
                chequeNumero: detalle.chequeNumero || "",
                banco: detalle.banco || "",
                fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
            });
        });

        data.retenciones.forEach(retencionItem => {
          if (retencionItem.retencion && typeof retencionItem.importe === 'number' && retencionItem.importe > 0) {
            const retencionRef = doc(collection(db, "RetencionesCobranza"));
            batch.set(retencionRef, {
                cobranzaId: reciboCobranzaRef.id,
                retencionId: retencionItem.retencion.id,
                retencionNombre: retencionItem.retencion.nombre,
                importe: retencionItem.importe,
            });
          }
        });

        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboVenta: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `El recibo de cobranza N° ${nuevoNumeroRecibo} ha sido guardado.` });
        setLastSavedInfo({ clienteId: data.cliente.id });
        setShowAsistenteDialog(true);
        setUltimoRecibo(nuevoNumeroRecibo);

    } catch (error) {
        console.error("Error saving cobranza: ", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar la cobranza.", variant: "destructive" });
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
      description: "Se han descartado los datos de la nueva cobranza.",
    });
  };

  if (view === 'asistente' && lastSavedInfo) {
      return <AsistenteAplicacionCobranza clienteId={lastSavedInfo.clienteId} onFinish={resetAndClose} />
  }

  return (
    <>
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Cobranza de Cliente</h1>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Datos de la Cobranza</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
                <FormField control={form.control} name="cliente" render={({ field }) => (<FormItem><FormLabel>Cliente</FormLabel><Combobox options={clientes.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = clientes.find(p => p.id === id); field.onChange(selected ? { id: selected.id!, nombre: selected.nombre, cuit: selected.cuit } : null); }} placeholder="Buscar cliente..." notfoundtext="No se encontró el cliente." disabled={loading} /><FormMessage /></FormItem>)} />
                <FormItem><FormLabel>Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono" /></FormItem>
                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha de Cobranza</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione una fecha</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="descripcionGeneral" render={({ field }) => (<FormItem><FormLabel>Descripción General</FormLabel><FormControl><Input placeholder="Descripción..." {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Instrumentos de Cobro</CardTitle></CardHeader>
            <CardContent>
              <div className="w-full overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[25%]">Fondo</TableHead>
                      <TableHead className="w-[15%]">Importe</TableHead>
                      <TableHead>Cheque Número</TableHead>
                      <TableHead>Banco</TableHead>
                      <TableHead>Vencimiento</TableHead>
                      <TableHead><span className="sr-only">Acción</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detalleFields.map((field, index) => {
                      const selectedCuenta = form.watch(`detalles.${index}.cuenta`);
                      const tipo = selectedCuenta?.tipo;
                      const showExtendedFields = tipo === "Banco" || tipo === "Tarjeta" || tipo === "Cheque Terc.";
                      return (
                      <TableRow key={field.id}>
                        <TableCell><Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (<Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                        <TableCell><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                        <TableCell>{showExtendedFields && <Controller name={`detalles.${index}.chequeNumero`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} placeholder="Número..." /> } />}</TableCell>
                        <TableCell>{showExtendedFields && <Controller name={`detalles.${index}.banco`} control={form.control} render={({ field }) => (<Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>)} />}</TableCell>
                        <TableCell>{showExtendedFields && <Controller name={`detalles.${index}.fechaVto`} control={form.control} render={({ field }) => (<Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover>)} />}</TableCell>
                        <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                      </TableRow>
                    )})}
                  </TableBody>
                </Table>
              </div>
              <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Instrumento</Button>
            </CardContent>
          </Card>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
             <Card>
                <CardHeader><CardTitle>Retenciones Sufridas</CardTitle></CardHeader>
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
                <CardHeader><CardTitle>Totales de la Cobranza</CardTitle></CardHeader>
                <CardContent className="space-y-4 text-lg">
                    <div className="flex justify-between items-center font-medium"><FormLabel>Total Instrumentos:</FormLabel><span>${totalInstrumentos.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    <div className="flex justify-between items-center font-medium"><FormLabel>Total Retenciones:</FormLabel><span>${totalRetenciones.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>TOTAL COBRANZA:</FormLabel><span>${totalCobranza.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                </CardContent>
                <CardFooter className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                    <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Cobranza</Button>
                </CardFooter>
             </Card>
          </div>
        </form>
      </Form>
    </div>
    <AlertDialog open={showAsistenteDialog} onOpenChange={setShowAsistenteDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Cobranza Guardada</AlertDialogTitle>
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
