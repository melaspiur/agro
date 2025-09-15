

"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, writeBatch, getDoc } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";
import Loader from "@/components/loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { MedioFinanciero } from "./medio-financiero-form-dialog";
import type { Ejercicio } from "./ejercicio-form-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

// Zod Schemas
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).nullable();

const detalleSchema = z.object({
  cuenta: medioFinancieroSchemaRef.refine(val => val !== null, "Requerido"),
  importe: z.coerce.number().positive("El importe debe ser mayor a cero."),
  chequeNumero: z.string().optional(),
  banco: z.string().optional(),
  fechaVto: z.date().optional(),
});

const transaccionSchemaBase = z.object({
  fecha: z.date({ required_error: "La fecha es requerida" }),
  numero: z.coerce.number(),
  descripcionGeneral: z.string().max(100, "Máximo 100 caracteres.").optional(),
  entradas: z.array(detalleSchema).min(1, "Debe agregar al menos una entrada."),
  salidas: z.array(detalleSchema).min(1, "Debe agregar al menos una salida."),
});

export function TransaccionFinancieraForm() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

  const transaccionSchema = useMemo(() => {
    return transaccionSchemaBase.refine(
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

  type TransaccionFormData = z.infer<typeof transaccionSchema>;

  const form = useForm<TransaccionFormData>({
    resolver: zodResolver(transaccionSchema),
    mode: "onChange",
  });

  const { fields: entradaFields, append: appendEntrada, remove: removeEntrada } = useFieldArray({ control: form.control, name: "entradas" });
  const { fields: salidaFields, append: appendSalida, remove: removeSalida } = useFieldArray({ control: form.control, name: "salidas" });

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
        const [mediosSnap, ejSnap, numConfigSnap] = await Promise.all([
            getDocs(collection(db, "mediosFinancieros")),
            getDocs(collection(db, "ejercicios")),
            getDoc(doc(db, "configuracion", "numeracion"))
        ]);
        
        setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
        
        const active = ejSnap.docs.map(d => ({...d.data(), fechaInicio: d.data().fechaInicio.toDate(), fechaCierre: d.data().fechaCierre.toDate()} as Ejercicio)).find(e => e.activado);
        setActiveEjercicio(active || null);
        if(!active) toast({ title: "Sin Ejercicio Activo", variant: "destructive" });
        
        const ultimoNumero = numConfigSnap.exists() ? numConfigSnap.data().ultimoTransaccionFinanciera || 0 : 0;
        
        form.reset({
            fecha: new Date(),
            numero: ultimoNumero + 1,
            descripcionGeneral: "",
            entradas: [{ cuenta: null, importe: 0 }],
            salidas: [{ cuenta: null, importe: 0 }],
        });

    } catch (error) {
        toast({ title: "Error de Carga", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [company, toast, form]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const watchEntradas = form.watch("entradas");
  const watchSalidas = form.watch("salidas");
  const totalEntradas = watchEntradas?.reduce((sum, item) => sum + (item.importe || 0), 0) || 0;
  const totalSalidas = watchSalidas?.reduce((sum, item) => sum + (item.importe || 0), 0) || 0;
  const diferencia = totalEntradas - totalSalidas;
  
  const renderDetalles = (type: 'entradas' | 'salidas', fields: any[], append: any, remove: any) => (
    <Card>
      <CardHeader><CardTitle>{type === 'entradas' ? 'Entradas de Fondos' : 'Salidas de Fondos'}</CardTitle></CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow><TableHead>Fondo</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
          <TableBody>
            {fields.map((field, index) => {
                const selectedCuenta = form.watch(`${type}.${index}.cuenta`);
                const showExtendedFields = selectedCuenta?.tipo === "Cheque Terc.";
                return (
                    <React.Fragment key={field.id}>
                        <TableRow>
                            <TableCell className="pb-0"><Controller name={`${type}.${index}.cuenta`} control={form.control} render={({ field }) => <Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : null); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading} />} /></TableCell>
                            <TableCell className="pb-0"><Controller name={`${type}.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                            <TableCell className="pb-0"><Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} disabled={fields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                        </TableRow>
                        {showExtendedFields && (
                            <TableRow><TableCell colSpan={3} className="pt-2">
                                <div className="grid grid-cols-3 gap-2">
                                    <Controller name={`${type}.${index}.chequeNumero`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} placeholder="Cheque Nro..." /> } />
                                    <Controller name={`${type}.${index}.banco`} control={form.control} render={({ field }) => <Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>} />
                                    <Controller name={`${type}.${index}.fechaVto`} control={form.control} render={({ field }) => <Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Vto...</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover>} />
                                </div>
                            </TableCell></TableRow>
                        )}
                    </React.Fragment>
                )
            })}
          </TableBody>
        </Table>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => append({ cuenta: null, importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
      </CardContent>
       <CardFooter className="justify-end font-semibold text-lg">
        Total: {type === 'entradas' ? totalEntradas.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }) : totalSalidas.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
       </CardFooter>
    </Card>
  );

  async function onSubmit(data: TransaccionFormData) {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    try {
        const batch = writeBatch(db);
        const [mes, anio] = format(data.fecha, 'MM/yyyy').split('/');
        
        // Main transaction document
        const transaccionRef = doc(collection(db, "ReciboTransaccion"));
        batch.set(transaccionRef, {
            fecha: Timestamp.fromDate(data.fecha),
            numero: data.numero,
            descripcionGeneral: data.descripcionGeneral || `Transacción Financiera N° ${data.numero}`,
            totalEntrada: totalEntradas,
            totalSalida: totalSalidas,
            periodoContable: `${anio}/${mes}`,
            createdAt: Timestamp.now(),
            contabilizado: false,
            idComprobanteContable: null,
        });

        const processDetalles = (detalles: z.infer<typeof detalleSchema>[], tipo: 'entrada' | 'salida') => {
            detalles.forEach(detalle => {
                const detalleRef = doc(collection(db, "DetalleTransaccion"));
                batch.set(detalleRef, {
                    transaccionId: transaccionRef.id,
                    tipo: tipo,
                    medioFinancieroId: detalle.cuenta!.id,
                    importe: tipo === 'entrada' ? detalle.importe : -detalle.importe,
                    chequeNumero: detalle.chequeNumero || null,
                    banco: detalle.banco || null,
                    fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
                });
            });
        };

        processDetalles(data.entradas, 'entrada');
        processDetalles(data.salidas, 'salida');
        
        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoTransaccionFinanciera: data.numero });

        await batch.commit();

        toast({ title: "Éxito", description: `La transacción N° ${data.numero} ha sido guardada.` });
        fetchData(); // Reset form and get new number

    } catch (error) {
        console.error("Error saving transaction: ", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar la transacción.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }

  if (loading) return <Loader />;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Encabezado de la Transacción</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
             <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
             <FormField control={form.control} name="numero" render={({ field }) => (<FormItem><FormLabel>Número</FormLabel><FormControl><Input type="number" {...field} value={field.value ?? ''} disabled /></FormControl><FormMessage /></FormItem>)} />
             <FormField control={form.control} name="descripcionGeneral" render={({ field }) => (<FormItem><FormLabel>Descripción General</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {renderDetalles('entradas', entradaFields, appendEntrada, removeEntrada)}
            {renderDetalles('salidas', salidaFields, appendSalida, removeSalida)}
        </div>

        <Card>
            <CardFooter className="flex-col items-end gap-2 pt-6">
                <div className={cn("text-xl font-bold", diferencia !== 0 && "text-destructive")}>
                    Diferencia: {diferencia.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                </div>
                 <Button type="submit" loading={isSaving} disabled={!activeEjercicio || diferencia !== 0}>
                    Guardar Transacción
                </Button>
            </CardFooter>
        </Card>
      </form>
    </Form>
  );
}

    