
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, query, where, writeBatch } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2, ServerCrash, ArrowLeft } from "lucide-react";
import { format, parse, startOfMonth, lastDayOfMonth } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import Loader from "@/components/loader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Retencion } from "@/components/retencion-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";

// Types
type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    total: number;
    Aplicacion: number;
    descripcionGeneral?: string;
    proveedorId: string;
    proveedorCuit: string;
    proveedorNombre: string;
};

type DetallePago = {
  id?: string;
  reciboId: string;
  medioFinancieroId: string;
  importe: number;
  numeroCheque?: string;
  banco?: string;
  fechaVto?: Timestamp;
};

type RetencionPago = {
  id?: string;
  pagoId: string;
  retencionId: string;
  retencionNombre: string;
  importe: number;
};

// Zod Schemas
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  id: z.string().optional(),
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  fechaVto: z.date().optional(),
});

const pagoSchemaBase = z.object({
  proveedor: proveedorSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un proveedor"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detallePagoSchema).min(1, "Debe haber al menos un instrumento de pago"),
});


export default function ModificarPagoPage() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [recibos, setRecibos] = useState<ReciboPago[]>([]);
  const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
  const [editingRecibo, setEditingRecibo] = useState<ReciboPago | null>(null);
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // Schema with exercise validation
  const pagoSchema = useMemo(() => {
    return pagoSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      }, { message: `La fecha debe estar entre ${activeEjercicio ? format(activeEjercicio.fechaInicio, 'dd/MM/yyyy') : ''} y ${activeEjercicio ? format(activeEjercicio.fechaCierre, 'dd/MM/yyyy') : ''}.`, path: ["fecha"] }
    );
  }, [activeEjercicio]);

  type PagoFormData = z.infer<typeof pagoSchema>;
  
  const form = useForm<PagoFormData>({
    resolver: zodResolver(pagoSchema),
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }] },
    mode: "onChange" 
  });

  const fetchDependencies = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [
        provSnap, ejSnap, mediosSnap
      ] = await Promise.all([
        getDocs(collection(db, "proveedores")),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
      ]);
      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      } else {
           toast({ title: "Sin Ejercicio Activo", variant: "destructive", duration: 9000 });
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      toast({ title: "Error de Carga", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchDependencies();
  }, [fetchDependencies]);

  const handleProveedorSelect = useCallback(async (proveedorId: string) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    const prov = proveedores.find(p => p.id === proveedorId);
    setSelectedProveedor(prov || null);
    if (!prov) {
      setRecibos([]);
      return;
    }
    setLoading(true);
    try {
      const q = query(collection(db, "ReciboPago"), where("proveedorId", "==", prov.id));
      const querySnapshot = await getDocs(q);
      const comps = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReciboPago));
      setRecibos(comps.sort((a, b) => b.fecha.toMillis() - a.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching recibos: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los recibos para este proveedor.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, proveedores, toast]);

  const handleEdit = useCallback(async (recibo: ReciboPago) => {
    if (!company) return;
    if (recibo.Aplicacion > 0) {
      toast({
        title: "Acción no permitida",
        description: "No se puede modificar un recibo que ya tiene aplicaciones realizadas.",
        variant: "destructive",
        duration: 5000,
      });
      return;
    }
    
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    setEditingRecibo(recibo);

    try {
      const detallesQuery = query(collection(db, "DetallePago"), where("reciboId", "==", recibo.id));
      const detallesSnap = await getDocs(detallesQuery);
      const detallesData: DetallePago[] = detallesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as DetallePago));
      
      form.reset({
        proveedor: { id: recibo.proveedorId, nombre: recibo.proveedorNombre, cuit: recibo.proveedorCuit },
        fecha: recibo.fecha.toDate(),
        descripcionGeneral: recibo.descripcionGeneral || '',
        detalles: detallesData.map(d => {
            const medio = mediosPago.find(m => m.id === d.medioFinancieroId);
            return {
                id: d.id,
                cuenta: medio,
                importe: Math.abs(d.importe),
                chequePropio: d.numeroCheque,
                banco: d.banco,
                fechaVto: d.fechaVto?.toDate(),
            };
        }),
      });
      setView('edit');
    } catch (error) {
        console.error("Error loading recibo details:", error);
        toast({ title: "Error", description: "No se pudieron cargar los detalles del recibo.", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [company, form, toast, mediosPago]);
  
  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  
  const totalInstrumentos = form.watch("detalles")?.reduce((sum, d) => sum + (d.importe || 0), 0) || 0;

  async function onSubmit(data: z.infer<typeof pagoSchema>) {
    if (!editingRecibo || !company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);

    try {
        const batch = writeBatch(db);
        const reciboRef = doc(db, "ReciboPago", editingRecibo.id);
        
        batch.update(reciboRef, {
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || '',
            total: totalInstrumentos,
        });
        
        const oldDetallesSnap = await getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", editingRecibo.id)));
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
       
        data.detalles.forEach(detalle => {
            if (detalle.importe > 0 && detalle.cuenta) {
                const detalleRef = doc(collection(db, "DetallePago"));
                batch.set(detalleRef, {
                    reciboId: editingRecibo.id,
                    medioFinancieroId: detalle.cuenta.id,
                    importe: -detalle.importe,
                    numeroCheque: detalle.chequePropio || null,
                    banco: detalle.banco || null,
                    fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
                });
            }
        });

        await batch.commit();
        toast({ title: "Éxito", description: "El recibo ha sido actualizado." });
        setView('list');
        handleProveedorSelect(editingRecibo.proveedorId);
    } catch (error) {
        console.error("Error updating document: ", error);
        toast({ title: "Error", description: "No se pudo actualizar el recibo.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }

  const handleDelete = async () => {
    if (!editingRecibo || !company) return;
    if(editingRecibo.Aplicacion > 0) {
        toast({ title: "Error", description: "No se puede eliminar un recibo que tiene aplicaciones. Debe desaplicar primero.", variant: "destructive" });
        setIsDeleteDialogOpen(false);
        return;
    }

    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    try {
        const batch = writeBatch(db);
        batch.delete(doc(db, "ReciboPago", editingRecibo.id));

        const oldDetallesSnap = await getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", editingRecibo.id)));
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        
        await batch.commit();
        toast({ title: "Eliminado", description: "El recibo ha sido eliminado." });
        setView('list');
        handleProveedorSelect(editingRecibo.proveedorId);
    } catch (error) {
        console.error("Error deleting document:", error);
        toast({ title: "Error", description: "No se pudo eliminar el recibo.", variant: "destructive"});
    } finally {
        setIsSaving(false);
        setIsDeleteDialogOpen(false);
    }
  };

  const handleCancel = () => {
    setView('list');
    setEditingRecibo(null);
    form.reset({});
  }

  if (loading && view === 'list') {
      return <Loader />;
  }

  if (view === 'list') {
      return (
          <div className="flex flex-1 flex-col gap-4">
              <h1 className="text-3xl font-bold tracking-tight">Modificar Recibo de Pago</h1>
              <Card>
                <CardHeader>
                    <CardTitle>Seleccionar Proveedor</CardTitle>
                </CardHeader>
                <CardContent>
                     <Combobox
                        options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                        value={selectedProveedor?.id}
                        onChange={(id) => handleProveedorSelect(id)}
                        placeholder="Buscar proveedor..."
                        notfoundtext="No se encontró el proveedor."
                        disabled={loading}
                    />
                </CardContent>
              </Card>

              {selectedProveedor && (
                  <Card>
                      <CardHeader>
                        <CardTitle>Recibos de {selectedProveedor.nombre}</CardTitle>
                      </CardHeader>
                      <CardContent>
                          <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Número</TableHead>
                                        <TableHead className="text-right">Total</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow>
                                            <TableCell colSpan={3} className="h-24 text-center">Cargando...</TableCell>
                                        </TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(r => (
                                            <TableRow key={r.id} onDoubleClick={() => handleEdit(r)} className={cn("cursor-pointer", r.Aplicacion > 0 && "text-muted-foreground hover:bg-transparent cursor-not-allowed")}>
                                                <TableCell>{format(r.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(r.numero).padStart(8, '0')}</TableCell>
                                                <TableCell className="text-right font-medium">${r.total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={3} className="h-48 text-center">
                                                 <div className="flex flex-col items-center gap-4">
                                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                                    <h3 className="text-lg font-semibold">No se encontraron recibos</h3>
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
          </div>
      )
  }

  return (
    <>
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={handleCancel}>
              <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Editar Recibo N° {String(editingRecibo?.numero).padStart(8, '0')}</h1>
      </div>
      {loading ? <Loader /> : (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <Card>
                <CardHeader><CardTitle>Instrumentos de Pago</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow><TableHead>Fondo</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                        <TableBody>
                        {detalleFields.map((field, index) => {
                            const selectedCuenta = form.watch(`detalles.${index}.cuenta`);
                            const tipo = selectedCuenta?.tipo;
                            const showExtendedFields = tipo === "Banco";
                            return (
                                <React.Fragment key={field.id}>
                                    <TableRow>
                                        <TableCell className="pb-0"><Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (<Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                                        <TableCell className="pb-0"><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                        <TableCell className="pb-0"><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                    </TableRow>
                                    {showExtendedFields && (
                                        <TableRow><TableCell colSpan={3} className="pt-2">
                                            <div className="grid grid-cols-3 gap-2">
                                                <Controller name={`detalles.${index}.chequePropio`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} placeholder="Cheque Propio Nro..." /> } />
                                                <Controller name={`detalles.${index}.banco`} control={form.control} render={({ field }) => (<Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>)} />
                                                <Controller name={`detalles.${index}.fechaVto`} control={form.control} render={({ field }) => (<Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Vto...</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover>)} />
                                            </div>
                                        </TableCell></TableRow>
                                    )}
                                </React.Fragment>
                        )})}
                        </TableBody>
                    </Table>
                    <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                </CardContent>
                 <CardFooter className="justify-end font-semibold text-lg">Total: {totalInstrumentos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</CardFooter>
            </Card>
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                <Button type="button" variant="destructive" onClick={() => setIsDeleteDialogOpen(true)} disabled={editingRecibo?.Aplicacion !== 0}>Eliminar</Button>
                <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Cambios</Button>
            </div>
        </form>
      </Form>
      )}
    </div>
    <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás realmente seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente el recibo y todos sus datos asociados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Sí, eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

    