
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
import { Label } from "@/components/ui/label";

import type { Cliente } from "@/components/cliente-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { RetencionSufrida } from "@/components/retencion-sufrida-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";

// Types
type ReciboCobranza = {
    id: string;
    numero: number;
    fecha: Timestamp;
    total: number;
    Aplicacion: number;
    descripcionGeneral?: string;
    clienteId: string;
    clienteCuit: string;
    clienteNombre: string;
};

type DetalleFondo = {
  id?: string;
  comprobanteFondoId: string;
  medioFinancieroId: string;
  importe: number;
  chequeNumero?: string;
  banco?: string;
  fechaVto?: Timestamp;
  aplicado?: boolean;
};

type RetencionCobranza = {
  id?: string;
  cobranzaId: string;
  retencionId: string;
  importe: number;
};

// Zod Schemas
const clienteSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detalleCobranzaSchema = z.object({
  id: z.string().optional(),
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequeNumero: z.string().optional(),
  banco: z.string().optional(),
  fechaVto: z.date().optional(),
});

const retencionCobranzaSchema = z.object({
  id: z.string().optional(),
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


export default function ModificarCobranzaPage() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [recibos, setRecibos] = useState<ReciboCobranza[]>([]);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [editingRecibo, setEditingRecibo] = useState<ReciboCobranza | null>(null);
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesData, setRetencionesData] = useState<RetencionSufrida[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // Schema with exercise validation
  const cobranzaSchema = useMemo(() => {
    return cobranzaSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      }, { message: `La fecha debe estar entre ${activeEjercicio ? format(activeEjercicio.fechaInicio, 'dd/MM/yyyy') : ''} y ${activeEjercicio ? format(activeEjercicio.fechaCierre, 'dd/MM/yyyy') : ''}.`, path: ["fecha"] }
    );
  }, [activeEjercicio]);

  type CobranzaFormData = z.infer<typeof cobranzaSchema>;
  
  const form = useForm<CobranzaFormData>({
    resolver: zodResolver(cobranzaSchema),
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }], retenciones: [] },
    mode: "onChange" 
  });

  const fetchDependencies = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [
        cliSnap, ejSnap, mediosSnap, retSnap
      ] = await Promise.all([
        getDocs(collection(db, "clientes")),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDocs(collection(db, "retencionesSufridas")),
      ]);
      setClientes(cliSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesData(retSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionSufrida)));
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

  const handleClienteSelect = useCallback(async (clienteId: string) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    const cli = clientes.find(p => p.id === clienteId);
    setSelectedCliente(cli || null);
    if (!cli) {
      setRecibos([]);
      return;
    }
    setLoading(true);
    try {
      const q = query(collection(db, "ReciboCobranza"), where("clienteId", "==", cli.id));
      const querySnapshot = await getDocs(q);
      const comps = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReciboCobranza));
      setRecibos(comps.sort((a, b) => b.fecha.toMillis() - a.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching recibos: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los recibos para este cliente.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, clientes, toast]);

  const handleEdit = useCallback(async (recibo: ReciboCobranza) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);

    try {
      const detallesQuery = query(collection(db, "DetalleFondo"), where("comprobanteFondoId", "==", recibo.id));
      const detallesSnap = await getDocs(detallesQuery);
      const detallesData: DetalleFondo[] = detallesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as DetalleFondo));
      
      const chequeTerceroUtilizado = detallesData.some(d => d.aplicado === true);
      
      if (chequeTerceroUtilizado) {
        toast({
          title: "Acción Bloqueada",
          description: "Este recibo no puede ser modificado o eliminado porque contiene cheques de terceros que ya han sido utilizados en pagos.",
          variant: "destructive",
          duration: 7000
        });
        setLoading(false);
        return;
      }
      
      setEditingRecibo(recibo);
      const [anexosSnap] = await Promise.all([
        getDocs(query(collection(db, "RetencionesCobranza"), where("cobranzaId", "==", recibo.id)))
      ]);

      const retencionesDataList: RetencionCobranza[] = anexosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionCobranza));

      form.reset({
        cliente: { id: recibo.clienteId, nombre: recibo.clienteNombre, cuit: recibo.clienteCuit },
        fecha: recibo.fecha.toDate(),
        descripcionGeneral: recibo.descripcionGeneral || '',
        detalles: detallesData.map(d => {
            const medio = mediosPago.find(m => m.id === d.medioFinancieroId);
            return {
                id: d.id,
                cuenta: medio,
                importe: d.importe,
                chequeNumero: d.chequeNumero,
                banco: d.banco,
                fechaVto: d.fechaVto?.toDate(),
            };
        }),
        retenciones: retencionesDataList.map(r => {
            const ret = retencionesData.find(rd => rd.id === r.retencionId);
            return {
                id: r.id,
                retencion: ret,
                importe: r.importe
            }
        }),
      });
      setView('edit');
    } catch (error) {
        console.error("Error loading recibo details:", error);
        toast({ title: "Error", description: "No se pudieron cargar los detalles del recibo.", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [company, form, toast, mediosPago, retencionesData]);
  
  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  const { fields: retencionFields, append: appendRetencion, remove: removeRetencion } = useFieldArray({ control: form.control, name: "retenciones" });

  const totalInstrumentos = form.watch("detalles")?.reduce((sum, d) => sum + (d.importe || 0), 0) || 0;
  const totalRetenciones = form.watch("retenciones")?.reduce((sum, r) => sum + (r.importe || 0), 0) || 0;
  const totalRecibo = totalInstrumentos + totalRetenciones;

  async function onSubmit(data: z.infer<typeof cobranzaSchema>) {
    if (!editingRecibo || !company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);

    try {
        const batch = writeBatch(db);
        const reciboRef = doc(db, "ReciboCobranza", editingRecibo.id);
        
        batch.update(reciboRef, {
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || '',
            total: totalRecibo,
        });
        
        const [oldDetallesSnap, oldRetencionesSnap] = await Promise.all([
            getDocs(query(collection(db, "DetalleFondo"), where("comprobanteFondoId", "==", editingRecibo.id))),
            getDocs(query(collection(db, "RetencionesCobranza"), where("cobranzaId", "==", editingRecibo.id)))
        ]);
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        oldRetencionesSnap.forEach(r => batch.delete(r.ref));

        data.detalles.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleFondo"));
            batch.set(detalleRef, {
                comprobanteFondoId: editingRecibo.id,
                medioFinancieroId: detalle.cuenta!.id,
                importe: detalle.importe,
                chequeNumero: detalle.chequeNumero || "",
                banco: detalle.banco || "",
                fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
            });
        });
        
        data.retenciones.forEach(ret => {
            if (ret.importe > 0 && ret.retencion) {
                const retRef = doc(collection(db, "RetencionesCobranza"));
                batch.set(retRef, {
                    cobranzaId: editingRecibo.id,
                    retencionId: ret.retencion.id,
                    retencionNombre: ret.retencion.nombre,
                    importe: ret.importe
                });
            }
        });

        await batch.commit();
        toast({ title: "Éxito", description: "El recibo ha sido actualizado." });
        setView('list');
        handleClienteSelect(editingRecibo.clienteId);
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
        toast({ title: "Error", description: "No se puede eliminar un recibo que tiene aplicaciones realizadas. Debe desaplicar primero.", variant: "destructive" });
        setIsDeleteDialogOpen(false);
        return;
    }

    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    try {
        const batch = writeBatch(db);
        batch.delete(doc(db, "ReciboCobranza", editingRecibo.id));

        const [oldDetallesSnap, oldRetencionesSnap] = await Promise.all([
            getDocs(query(collection(db, "DetalleFondo"), where("comprobanteFondoId", "==", editingRecibo.id))),
            getDocs(query(collection(db, "RetencionesCobranza"), where("cobranzaId", "==", editingRecibo.id)))
        ]);
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        oldRetencionesSnap.forEach(r => batch.delete(r.ref));

        await batch.commit();
        toast({ title: "Eliminado", description: "El recibo ha sido eliminado." });
        setView('list');
        handleClienteSelect(editingRecibo.clienteId);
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

  if (loading && view === 'list') return <Loader />;
  
  if (view === 'list') {
      return (
          <div className="flex flex-1 flex-col gap-4">
              <h1 className="text-3xl font-bold tracking-tight">Modificar Recibo de Cobranza</h1>
              <Card>
                <CardHeader>
                    <CardTitle>Seleccionar Cliente</CardTitle>
                </CardHeader>
                <CardContent>
                     <Combobox
                        options={clientes.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                        value={selectedCliente?.id}
                        onChange={(id) => handleClienteSelect(id)}
                        placeholder="Buscar cliente..."
                        notfoundtext="No se encontró el cliente."
                        disabled={loading}
                    />
                </CardContent>
              </Card>

              {selectedCliente && (
                  <Card>
                      <CardHeader>
                        <CardTitle>Recibos de {selectedCliente.nombre}</CardTitle>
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
                                            <TableRow key={r.id} onDoubleClick={() => handleEdit(r)} className="cursor-pointer">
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
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                    <CardHeader><CardTitle>Instrumentos de Cobro</CardTitle></CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader><TableRow><TableHead>Fondo</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                            <TableBody>
                            {detalleFields.map((field, index) => {
                                const selectedCuenta = form.watch(`detalles.${index}.cuenta`);
                                const tipo = selectedCuenta?.tipo;
                                const showExtendedFields = tipo === "Banco" || tipo === "Tarjeta" || tipo === "Cheque Terc.";
                                return (
                                    <React.Fragment key={field.id}>
                                        <TableRow>
                                            <TableCell className="pb-0"><Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (<Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading} />)} /></TableCell>
                                            <TableCell className="pb-0"><Controller name={`detalles.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                            <TableCell className="pb-0"><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                        </TableRow>
                                        {showExtendedFields && (
                                            <TableRow>
                                                <TableCell colSpan={3} className="pt-2">
                                                    <div className="grid grid-cols-3 gap-2">
                                                        <Controller name={`detalles.${index}.chequeNumero`} control={form.control} render={({ field }) => <Input {...field} value={field.value ?? ''} placeholder="Cheque Nro..." /> } />
                                                        <Controller name={`detalles.${index}.banco`} control={form.control} render={({ field }) => (<Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Banco..." /></SelectTrigger><SelectContent>{bancos.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent></Select>)} />
                                                        <Controller name={`detalles.${index}.fechaVto`} control={form.control} render={({ field }) => (<Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("w-full justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Vto...</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover>)} />
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </React.Fragment>
                            )})}
                            </TableBody>
                        </Table>
                        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendDetalle({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                    </CardContent>
                </Card>

                 <Card>
                    <CardHeader><CardTitle>Resumen del Recibo</CardTitle></CardHeader>
                    <CardContent className="space-y-4 text-lg">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-sm font-medium">Retenciones Sufridas</Label>
                             <Table>
                                <TableBody>
                                {retencionFields.map((field, index) => (
                                    <TableRow key={field.id}>
                                        <TableCell className="p-1"><Controller name={`retenciones.${index}.retencion`} control={form.control} render={({ field }) => (<Combobox options={retencionesData.map(r => ({ value: r.id!, label: `${r.codigo} - ${r.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = retencionesData.find(r => r.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo } : undefined); }} placeholder="Retención..." notfoundtext="No encontrada" disabled={loading} />)} /></TableCell>
                                        <TableCell className="p-1"><Controller name={`retenciones.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                        <TableCell className="p-1"><Button type="button" variant="ghost" size="icon" onClick={() => removeRetencion(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                    </TableRow>
                                ))}
                                </TableBody>
                            </Table>
                            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => appendRetencion({ importe: 0 })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar</Button>
                        </div>
                        <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>TOTAL RECIBO:</FormLabel><span>{totalRecibo.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                    </CardContent>
                     <CardFooter className="flex-col items-end gap-2">
                        <div className="flex justify-end gap-2 w-full">
                            <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                            <Button type="button" variant="destructive" onClick={() => setIsDeleteDialogOpen(true)}>Eliminar</Button>
                            <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Cambios</Button>
                        </div>
                    </CardFooter>
                </Card>
            </div>
        </form>
      </Form>
      )}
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
    </div>
    </>
  );
}
