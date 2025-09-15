
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, query, where, orderBy, limit, addDoc, documentId, writeBatch } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { cn, fetchDocsInBatches } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";
import Loader from "@/components/loader";

import type { Articulo } from "@/components/articulo-form-dialog";
import type { Almacen } from "@/components/almacen-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import { Account } from "@/components/account-form-dialog";


// Zod Schemas
const articuloSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string(), cuentaContable: z.string() }).nullable();
const almacenSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).nullable();
const ordenProduccionSchemaRef = z.object({ 
    id: z.string(), 
    numero: z.number(), 
    descripcion: z.string(),
    fechaInicio: z.date(),
    fechaCierre: z.date(),
}).nullable();

const asignacionIndividualSchemaBase = z.object({
  fecha: z.date({ required_error: "La fecha es requerida" }),
  almacen: almacenSchemaRef.refine(val => val !== null, "Debe seleccionar un almacén"),
  articulo: articuloSchemaRef.refine(val => val !== null, "Debe seleccionar un artículo"),
  ordenProduccion: ordenProduccionSchemaRef.refine(val => val !== null, "Debe seleccionar una OP"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a cero."),
  precio: z.coerce.number().min(0, "El precio no puede ser negativo."),
  concepto: z.string().max(50, "El concepto no puede exceder los 50 caracteres.").optional(),
});

export default function AsignacionIndividualPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isFetchingPrice, setIsFetchingPrice] = useState(false);

    const [articulos, setArticulos] = useState<Articulo[]>([]);
    const [cuentas, setCuentas] = useState<Account[]>([]);
    const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
    const [ordenes, setOrdenes] = useState<OrdenProduccion[]>([]);
    const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

    const asignacionSchema = useMemo(() => {
        return asignacionIndividualSchemaBase.refine(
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
            if (!data.ordenProduccion) return true;
            return data.fecha >= data.ordenProduccion.fechaInicio && data.fecha <= data.ordenProduccion.fechaCierre;
        }, {
            message: "La fecha de asignación está fuera del rango de fechas de la Orden de Producción seleccionada.",
            path: ["fecha"],
        });
      }, [activeEjercicio]);

    type AsignacionFormData = z.infer<typeof asignacionSchema>;

    const defaultFormValues: AsignacionFormData = {
        fecha: new Date(),
        almacen: null,
        articulo: null,
        ordenProduccion: null,
        cantidad: 0,
        precio: 0,
        concepto: "",
    };
    
    const form = useForm<AsignacionFormData>({
        resolver: zodResolver(asignacionSchema),
        defaultValues: defaultFormValues,
        mode: "onChange"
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
            
            setOrdenes(opSnap.docs.map(doc => {
                const data = doc.data() as Omit<OrdenProduccion, 'fechaInicio' | 'fechaCierre'> & { fechaInicio: Timestamp, fechaCierre: Timestamp };
                return {
                    id: doc.id,
                    ...data,
                    fechaInicio: data.fechaInicio.toDate(),
                    fechaCierre: data.fechaCierre.toDate()
                }
            }).sort((a,b)=>a.numero - b.numero));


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

    const handleArticuloChange = async (articuloId: string) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        const selectedArticulo = articulos.find(a => a.id === articuloId) || null;
        form.setValue("articulo", selectedArticulo, { shouldValidate: true });
        
        if (!selectedArticulo) {
            form.setValue("precio", 0);
            form.setValue("concepto", "");
            return;
        }

        setIsFetchingPrice(true);
        try {
            const detalleQuery = query(collection(db, "DetalleCompra"), where("articuloId", "==", articuloId));
            const detalleSnap = await getDocs(detalleQuery);

            if (detalleSnap.empty) {
                toast({ title: "Sin compras previas", description: "No se encontró un precio de compra anterior. Ingrese el precio manualmente.", variant: "default" });
                form.setValue("precio", 0);
                form.setValue("concepto", "");
                return;
            }

            const compraIds = [...new Set(detalleSnap.docs.map(d => d.data().compraId))];
            
            const comprasDocs = await fetchDocsInBatches(compraIds, "ComprobanteCompra", documentId(), db);

            if (comprasDocs.length === 0) {
                 form.setValue("precio", 0);
                 form.setValue("concepto", "");
                 return;
            }

            const ultimaCompraDoc = comprasDocs.sort((a,b) => b.data().fecha.toMillis() - a.data().fecha.toMillis())[0];
            const ultimaCompraData = ultimaCompraDoc.data();
            
            const detalleCorrespondiente = detalleSnap.docs.find(d => d.data().compraId === ultimaCompraDoc.id)?.data();
            
            if (detalleCorrespondiente) {
                form.setValue("precio", detalleCorrespondiente.unitario);
                form.setValue("concepto", `Consumo s/factura de ${ultimaCompraData.proveedorNombre}`);
            }

        } catch (error) {
            console.error(error);
            toast({ title: "Error", description: "No se pudo obtener el último precio de compra.", variant: "destructive" });
        } finally {
            setIsFetchingPrice(false);
        }
    };
    
    const cantidad = form.watch("cantidad");
    const precio = form.watch("precio");
    const totalMovimiento = cantidad * precio;

    async function onSubmit(data: AsignacionFormData) {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        
        setIsSaving(true);
        try {
            const batch = writeBatch(db);
            
            // 2. Create a dummy sales document (ComprobanteVenta) for inventory tracking
            const ventaRef = doc(collection(db, "ComprobanteVenta"));
            batch.set(ventaRef, {
                clienteId: "CONSUMO_INTERNO",
                clienteNombre: `OP N° ${data.ordenProduccion!.numero}`,
                clienteCuit: "00000000000",
                tipoComprobanteNombre: "Consumo OP",
                tipoComprobanteCodigo: 99, // Internal code for this type of movement
                numero: `OP-${data.ordenProduccion!.numero}-${format(new Date(), 'yyyyMMddHHmmss')}`,
                fecha: Timestamp.fromDate(data.fecha),
                periodo: format(data.fecha, "MM/yyyy"),
                totalGravado: 0,
                totalIva: 0,
                totalExento: 0,
                totalRetenciones: 0,
                totalComprobante: 0,
                Aplicacion: 0,
                createdAt: Timestamp.now(),
            });

            // 1. Create the cost movement document
            const cuentaContable = cuentas.find(c => c.codigo === data.articulo?.cuentaContable);
            const movRef = doc(collection(db, "MovimientoCostoOP"));
            batch.set(movRef, {
                ordenProduccionId: data.ordenProduccion!.id,
                fecha: Timestamp.fromDate(data.fecha),
                concepto: data.concepto || `Consumo de ${data.articulo?.nombre}`,
                comprobanteId: ventaRef.id,
                articuloId: data.articulo?.id || null,
                articuloNombre: data.articulo?.nombre || '',
                cuentaCodigo: cuentaContable?.codigo || '',
                cantidad: data.cantidad,
                costoUnitario: data.precio,
                contabilizado: false,
                idComprobanteContable: null,
            });

            // 3. Create the inventory issue document (DetalleVenta)
            const detalleVentaRef = doc(collection(db, "DetalleVenta"));
            batch.set(detalleVentaRef, {
                ventaId: ventaRef.id,
                cuentaId: cuentaContable?.id || null,
                cuentaNombre: cuentaContable?.nombre || '',
                cuentaCodigo: cuentaContable?.codigo || '',
                articuloId: data.articulo!.id,
                articuloNombre: data.articulo!.nombre,
                articuloCodigo: data.articulo!.codigo,
                almacenId: data.almacen!.id,
                almacenNombre: data.almacen!.nombre,
                almacenCodigo: data.almacen!.codigo,
                descripcion: data.concepto || `Consumo para OP ${data.ordenProduccion!.numero}`,
                cantidad: data.cantidad,
                unitario: 0, // Cost is handled in MovimientoCostoOP
                tasaIva: 0,
                exento: 0,
            });


            await batch.commit();

            toast({ title: "Éxito", description: "La asignación individual se ha guardado correctamente y el stock ha sido actualizado." });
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
            <h1 className="text-3xl font-bold tracking-tight">Asignación Individual de Costos</h1>
            <p className="text-muted-foreground">
                Registra el consumo de insumos desde el stock y asígnalo a una Orden de Producción.
            </p>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <Card className="max-w-4xl">
                    <CardHeader><CardTitle>Detalles del Movimiento</CardTitle></CardHeader>
                    <CardContent className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="almacen" render={({ field }) => (<FormItem><FormLabel>Almacén</FormLabel><Combobox options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = almacenes.find(a => a.id === id); field.onChange(s ? {id: s.id!, nombre: s.nombre, codigo: s.codigo} : null);}} placeholder="Seleccione..." notfoundtext="No encontrado" disabled={loading} /><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="articulo" render={({ field }) => (<FormItem><FormLabel>Artículo</FormLabel><Combobox options={articulos.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} value={field.value?.id} onChange={handleArticuloChange} placeholder="Seleccione..." notfoundtext="No encontrado" disabled={loading} /><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="cantidad" render={({ field }) => (<FormItem><FormLabel>Cantidad</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="precio" render={({ field }) => (<FormItem><FormLabel>Precio Unitario</FormLabel><FormControl><CurrencyInput value={field.value} onChange={field.onChange} disabled={isFetchingPrice} /></FormControl><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="concepto" render={({ field }) => (<FormItem><FormLabel>Concepto</FormLabel><FormControl><Input {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                        </div>
                    </CardContent>
                    <CardFooter className="flex-col items-start gap-4">
                        <div className="flex w-full items-center justify-between rounded-lg border bg-muted p-4">
                            <span className="text-xl font-bold">TOTAL MOVIMIENTO:</span>
                            <span className="text-xl font-bold font-mono">{totalMovimiento.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span>
                        </div>
                         <div className="w-full">
                            <FormField control={form.control} name="ordenProduccion" render={({ field }) => (<FormItem><FormLabel>Asignar a OP</FormLabel><Combobox 
                                options={ordenes.map(op => ({ value: op.id!, label: `${op.numero} - ${op.descripcion}` }))} 
                                value={field.value?.id} 
                                onChange={(id) => { 
                                    const s = ordenes.find(op => op.id === id); 
                                    field.onChange(s ? {id: s.id!, numero: s.numero, descripcion: s.descripcion, fechaInicio: s.fechaInicio, fechaCierre: s.fechaCierre } : null);
                                }} 
                                placeholder="Seleccione una OP..." 
                                notfoundtext="No encontrada" disabled={loading} /><FormMessage /></FormItem>)} />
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

    

    

    