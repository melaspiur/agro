
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, writeBatch, query, where } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";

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

import type { Articulo } from "@/components/articulo-form-dialog";
import type { Almacen } from "@/components/almacen-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import type { Account } from "@/components/account-form-dialog";


// Zod Schemas
const almacenSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).nullable();
const articuloSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string(), cuentaContable: z.string() }).nullable();

const detalleSchema = z.object({
  almacen: almacenSchemaRef.refine(val => val !== null, "Requerido"),
  articulo: articuloSchemaRef.refine(val => val !== null, "Requerido"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a cero."),
  precio: z.coerce.number().min(0, "El precio no puede ser negativo."),
  concepto: z.string().max(50, "Máximo 50 caracteres.").optional(),
});

const asignacionGrupalSchemaBase = z.object({
  fecha: z.date({ required_error: "La fecha es requerida" }),
  ordenProduccionId: z.string().min(1, "Debe seleccionar una OP"),
  detalles: z.array(detalleSchema).min(1, "Debe agregar al menos un artículo."),
});


export default function AsignacionGrupalArticulosPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    
    const [articulos, setArticulos] = useState<Articulo[]>([]);
    const [cuentas, setCuentas] = useState<Account[]>([]);
    const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
    const [ordenes, setOrdenes] = useState<OrdenProduccion[]>([]);
    const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

    const asignacionSchema = useMemo(() => {
        return asignacionGrupalSchemaBase.refine(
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
        ).refine(data => {
            const op = ordenes.find(o => o.id === data.ordenProduccionId);
            if (!op) return true; // Let the required field validation handle this
            return data.fecha >= op.fechaInicio && data.fecha <= op.fechaCierre;
        }, {
            message: "La fecha de asignación está fuera del rango de fechas de la Orden de Producción seleccionada.",
            path: ["fecha"],
        });
      }, [activeEjercicio, ordenes]);

    type AsignacionFormData = z.infer<typeof asignacionSchema>;
    
     const defaultFormValues: Partial<AsignacionFormData> = {
        fecha: new Date(),
        ordenProduccionId: "",
        detalles: [{ almacen: null, articulo: null, cantidad: 0, precio: 0, concepto: "" }],
    };

    const form = useForm<AsignacionFormData>({
        resolver: zodResolver(asignacionSchema),
        defaultValues: defaultFormValues,
        mode: "onChange"
    });
    
    const { fields, append, remove } = useFieldArray({
        control: form.control,
        name: "detalles",
    });

    const fetchData = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        try {
            const [articulosSnap, almacenesSnap, opSnap, ejSnap, cuentasSnap] = await Promise.all([
                getDocs(collection(db, "articulos")),
                getDocs(collection(db, "almacenes")),
                getDocs(query(collection(db, "ordenesProduccion"), where("estado", "==", "En Curso"))),
                getDocs(collection(db, "ejercicios")),
                getDocs(collection(db, "accounts")),
            ]);

            setArticulos(articulosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Articulo)).sort((a,b) => a.nombre.localeCompare(b.nombre)));
            setCuentas(cuentasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account)));
            setAlmacenes(almacenesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen)).sort((a,b) => a.codigo - b.codigo));
            setOrdenes(opSnap.docs.map(doc => ({ 
                id: doc.id, 
                ...doc.data(),
                fechaInicio: (doc.data().fechaInicio as Timestamp).toDate(),
                fechaCierre: (doc.data().fechaCierre as Timestamp).toDate(),
            } as OrdenProduccion)).sort((a,b)=>a.numero - b.numero));

            const ejerciciosList = ejSnap.docs.map(d => ({ id: d.id, ...d.data(), fechaInicio: d.data().fechaInicio.toDate(), fechaCierre: d.data().fechaCierre.toDate() } as Ejercicio));
            const active = ejerciciosList.find(e => e.activado);
            setActiveEjercicio(active || null);
            if (!active) {
                toast({ title: "Sin Ejercicio Activo", description: "No podrá guardar movimientos.", variant: "destructive", duration: 9000 });
            }

        } catch (error) {
            toast({ title: "Error de Carga", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);
    
    const watchDetalles = form.watch("detalles");
    const totalGeneral = watchDetalles.reduce((sum, item) => sum + (item.cantidad * item.precio), 0);

    async function onSubmit(data: AsignacionFormData) {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        setIsSaving(true);
        try {
            const batch = writeBatch(db);
            const op = ordenes.find(o => o.id === data.ordenProduccionId);
            
            // Create a single dummy sales document for all movements in this operation
            const ventaRef = doc(collection(db, "ComprobanteVenta"));
            batch.set(ventaRef, {
                clienteId: "CONSUMO_INTERNO",
                clienteNombre: `OP N° ${op?.numero}`,
                clienteCuit: "00000000000",
                tipoComprobanteNombre: "Consumo OP",
                tipoComprobanteCodigo: 99,
                numero: `OP-${op?.numero}-${format(new Date(), 'yyyyMMddHHmmss')}`,
                fecha: Timestamp.fromDate(data.fecha),
                periodo: format(data.fecha, "MM/yyyy"),
                totalGravado: 0, totalIva: 0, totalExento: 0, totalRetenciones: 0, totalComprobante: 0,
                Aplicacion: 0, createdAt: Timestamp.now(),
            });

            data.detalles.forEach(detalle => {
                // Create Cost Movement
                const movRef = doc(collection(db, "MovimientoCostoOP"));
                const cuentaContable = cuentas.find(c => c.codigo === detalle.articulo?.cuentaContable);
                batch.set(movRef, {
                    ordenProduccionId: data.ordenProduccionId,
                    fecha: Timestamp.fromDate(data.fecha),
                    concepto: detalle.concepto || `Consumo de ${detalle.articulo?.nombre}`,
                    comprobanteId: ventaRef.id,
                    articuloId: detalle.articulo?.id || null,
                    articuloNombre: detalle.articulo?.nombre || '',
                    cuentaCodigo: cuentaContable?.codigo || '',
                    cantidad: detalle.cantidad,
                    costoUnitario: detalle.precio,
                    contabilizado: false,
                    idComprobanteContable: null,
                });

                // Create Inventory Issue (DetalleVenta) linked to the dummy sale
                const detalleVentaRef = doc(collection(db, "DetalleVenta"));
                batch.set(detalleVentaRef, {
                    ventaId: ventaRef.id,
                    cuentaId: cuentaContable?.id || null,
                    cuentaNombre: cuentaContable?.nombre || '',
                    cuentaCodigo: cuentaContable?.codigo || '',
                    articuloId: detalle.articulo!.id,
                    articuloNombre: detalle.articulo!.nombre,
                    articuloCodigo: detalle.articulo!.codigo,
                    almacenId: detalle.almacen!.id,
                    almacenNombre: detalle.almacen!.nombre,
                    almacenCodigo: detalle.almacen!.codigo,
                    descripcion: detalle.concepto || `Consumo para OP ${op?.numero}`,
                    cantidad: detalle.cantidad,
                    unitario: 0, // Cost is handled in MovimientoCostoOP, not here
                    tasaIva: 0,
                    exento: 0,
                });
            });

            await batch.commit();

            toast({ title: "Éxito", description: "La asignación grupal se ha guardado correctamente y el stock ha sido actualizado." });
            form.reset(defaultFormValues);
            
        } catch (error) {
            console.error("Error saving asignacion:", error);
            toast({ title: "Error al Guardar", description: "No se pudo guardar la asignación.", variant: "destructive" });
        } finally {
            setIsSaving(false);
        }
    }
    
    if (loading) return <Loader />;

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Asignación Grupal por Artículos</h1>
            <p className="text-muted-foreground">
                Cargue múltiples insumos y asígnelos en un solo paso a una Orden de Producción.
            </p>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <Card>
                    <CardHeader><CardTitle>Datos de la Asignación</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-end">
                         <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                         <FormField control={form.control} name="ordenProduccionId" render={({ field }) => (<FormItem><FormLabel>Asignar a OP</FormLabel><Combobox options={ordenes.map(op => ({ value: op.id!, label: `${op.numero} - ${op.descripcion}` }))} value={field.value} onChange={field.onChange} placeholder="Seleccione una OP..." notfoundtext="No encontrada" disabled={loading} /><FormMessage /></FormItem>)} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader><CardTitle>Artículos a Imputar</CardTitle></CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-1/4">Almacén</TableHead>
                                    <TableHead className="w-1/4">Artículo</TableHead>
                                    <TableHead className="w-1/6">Cantidad</TableHead>
                                    <TableHead className="w-1/6">Precio Unitario</TableHead>
                                    <TableHead className="w-1/4">Concepto</TableHead>
                                    <TableHead className="w-[50px]"><span className="sr-only">Borrar</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {fields.map((field, index) => (
                                    <TableRow key={field.id}>
                                        <TableCell><Controller name={`detalles.${index}.almacen`} control={form.control} render={({ field: f }) => (<Combobox options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} value={f.value?.id} onChange={(id) => { const s = almacenes.find(a => a.id === id); f.onChange(s ? {id: s.id!, nombre: s.nombre, codigo: s.codigo} : null);}} placeholder="Almacén..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                                        <TableCell><Controller name={`detalles.${index}.articulo`} control={form.control} render={({ field: f }) => (<Combobox options={articulos.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} value={f.value?.id} onChange={(id) => { const s = articulos.find(a => a.id === id); f.onChange(s || null);}} placeholder="Artículo..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                                        <TableCell><Controller name={`detalles.${index}.cantidad`} control={form.control} render={({ field: f }) => <CurrencyInput value={f.value} onChange={f.onChange} />} /></TableCell>
                                        <TableCell><Controller name={`detalles.${index}.precio`} control={form.control} render={({ field: f }) => <CurrencyInput value={f.value} onChange={f.onChange} />} /></TableCell>
                                        <TableCell><Controller name={`detalles.${index}.concepto`} control={form.control} render={({ field: f }) => <Input {...f} value={f.value ?? ''} /> } /></TableCell>
                                        <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => remove(index)} disabled={fields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                         <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => append({ almacen: null, articulo: null, cantidad: 0, precio: 0, concepto: "" })}>
                             <PlusCircle className="mr-2 h-4 w-4" /> Agregar Artículo
                        </Button>
                    </CardContent>
                     <CardFooter className="flex-col items-end gap-4">
                        <div className="text-xl font-bold">
                            TOTAL GENERAL: {totalGeneral.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                        </div>
                    </CardFooter>
                </Card>

                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => form.reset(defaultFormValues)}>Cancelar</Button>
                    <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Asignación</Button>
                </div>
                </form>
            </Form>
        </div>
    );
}

    

    