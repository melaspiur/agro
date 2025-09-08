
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
import { format } from "date-fns";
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
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

import type { Cliente } from "@/components/cliente-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { RetencionSufrida } from "@/components/retencion-sufrida-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";

// Types
type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  totalGravado: number;
  Aplicacion: number;
};

// Zod Schemas
const clienteSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detalleCobranzaSchema = z.object({
  cuenta: medioFinancieroSchemaRef,
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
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


// Main Component
interface AsistenteCobranzaClienteProps {
  clienteId: string;
  onFinish: () => void;
}

export function AsistenteCobranzaCliente({ clienteId, onFinish }: AsistenteCobranzaClienteProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);
  const [retencionesData, setRetencionesData] = useState<RetencionSufrida[]>([]);

  const [adelanto, setAdelanto] = useState({ activo: false, monto: 0 });
  const [showAsistenteDialog, setShowAsistenteDialog] = useState(false);
  
  // Form setup
  const cobranzaSchema = useMemo(() => {
    return cobranzaSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false;
        return data.fecha >= activeEjercicio.fechaInicio && data.fecha <= activeEjercicio.fechaCierre;
      }, { message: `La fecha debe estar entre ${activeEjercicio ? format(activeEjercicio.fechaInicio, 'dd/MM/yyyy') : ''} y ${activeEjercicio ? format(activeEjercicio.fechaCierre, 'dd/MM/yyyy') : ''}.`, path: ["fecha"] }
    );
  }, [activeEjercicio]);

  const form = useForm<z.infer<typeof cobranzaSchema>>({
    resolver: zodResolver(cobranzaSchema),
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }], retenciones: [] },
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  const { fields: retencionFields, append: appendRetencion, remove: removeRetencion } = useFieldArray({ control: form.control, name: "retenciones" });

  const fetchData = useCallback(async () => {
    if (!company || !clienteId) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [
        cliSnap, facturasSnap, ejSnap, mediosSnap, retSnap, numConfigSnap
      ] = await Promise.all([
        getDoc(doc(db, "clientes", clienteId)),
        getDocs(query(collection(db, "ComprobanteVenta"), where("clienteId", "==", clienteId))),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDocs(collection(db, "retencionesSufridas")),
        getDoc(doc(db, "configuracion", "numeracion")),
      ]);
      
      if (cliSnap.exists()) {
        const cliData = { id: cliSnap.id, ...cliSnap.data() } as Cliente;
        setCliente(cliData);
        form.setValue("cliente", { id: cliData.id, nombre: cliData.nombre, cuit: cliData.cuit });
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
      
      if (numConfigSnap.exists()) setUltimoRecibo(numConfigSnap.data().ultimoReciboVenta || 0);

      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesData(retSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionSufrida)));
      
    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [clienteId, company, toast, form]);


  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const totalFacturasSeleccionadas = useMemo(() => {
    return Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0);
  }, [selectedFacturas]);

  const totalAdelanto = adelanto.activo ? adelanto.monto : 0;
  
  const totalACobrar = totalFacturasSeleccionadas + totalAdelanto;

  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);
  const totalRetenciones = form.watch("retenciones").reduce((sum, r) => sum + (r.importe || 0), 0);
  
  const netoCobrado = totalInstrumentos + totalRetenciones;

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
  
  async function onSubmit(data: z.infer<typeof cobranzaSchema>) {
    if (!company || !cliente) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    
    if (Math.abs(netoCobrado - totalACobrar) > 0.01) {
        toast({ title: "Error de Validación", description: "El total de instrumentos y retenciones no coincide con el total a cobrar.", variant: "destructive" });
        setIsSaving(false);
        return;
    }

    const nuevoNumeroRecibo = ultimoRecibo + 1;
    
    try {
        const batch = writeBatch(db);
        
        const reciboRef = doc(collection(db, "ComprobanteFondo"));
        batch.set(reciboRef, {
            clienteId: cliente.id,
            proveedorId: null,
            propioId: null,
            tipo: "REV",
            numero: nuevoNumeroRecibo,
            fecha: Timestamp.fromDate(data.fecha),
            importe: totalACobrar,
            descripcion: data.descripcionGeneral || `Cobranza de ${cliente.nombre}`,
            createdAt: Timestamp.now(),
        });
        
        data.detalles.forEach(detalle => {
            if(detalle.importe > 0 && detalle.cuenta) {
                const detalleRef = doc(collection(db, "DetalleFondo"));
                 batch.set(detalleRef, {
                    comprobanteFondoId: reciboRef.id,
                    medioFinancieroId: detalle.cuenta.id,
                    importe: detalle.importe,
                    importeMoneda: detalle.importe,
                    numeroCheque: detalle.chequeNumero || "",
                    banco: detalle.banco || "",
                    fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
                    aplicado: false,
                    fechaAplicado: null,
                });
            }
        });
        
        data.retenciones.forEach(ret => {
            if (ret.importe > 0 && ret.retencion) {
                const retRef = doc(collection(db, "RetencionesCobranza"));
                batch.set(retRef, {
                    cobranzaId: reciboRef.id,
                    retencionId: ret.retencion.id,
                    retencionNombre: ret.retencion.nombre,
                    importe: ret.importe
                });
            }
        });
        
        Object.entries(selectedFacturas).forEach(([facturaId, { monto }]) => {
            const factura = facturas.find(f => f.id === facturaId)!;
            const facturaRef = doc(db, "ComprobanteVenta", facturaId);
            batch.update(facturaRef, { Aplicacion: (factura.Aplicacion || 0) + monto });

            const aplicacionRef = doc(collection(db, "AplicacionCobranza"));
             batch.set(aplicacionRef, {
                fecha: Timestamp.fromDate(data.fecha),
                reciboId: reciboRef.id,
                facturaId: facturaId,
                monto: monto,
                clienteId: clienteId,
            });
        });

        const configRef = doc(db, "configuracion", "numeracion");
        batch.update(configRef, { ultimoReciboVenta: nuevoNumeroRecibo });
        
        await batch.commit();

        toast({ title: "Éxito", description: `La cobranza N° ${nuevoNumeroRecibo} ha sido guardada.` });
        setShowAsistenteDialog(true);
        setUltimoRecibo(nuevoNumeroRecibo);

    } catch (error) {
        console.error("Error saving payment:", error);
        toast({ title: "Error al Guardar", description: "No se pudo guardar la cobranza.", variant: "destructive" });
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
                <CardHeader><CardTitle>1. Seleccionar Facturas a Cobrar</CardTitle></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader><TableRow>
                            <TableHead className="w-[50px]">Pagar</TableHead>
                            <TableHead className="w-[180px]">Monto a Cobrar</TableHead>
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
                                <TableCell>
                                    <Checkbox id="adelanto-check" checked={adelanto.activo} onCheckedChange={(checked) => setAdelanto(prev => ({...prev, activo: !!checked}))} />
                                </TableCell>
                                <TableCell>
                                    <CurrencyInput value={adelanto.monto} onChange={(monto) => setAdelanto(prev => ({...prev, monto}))} disabled={!adelanto.activo}/>
                                </TableCell>
                                <TableCell colSpan={4} className="text-left">
                                    <Label htmlFor="adelanto-check" className="font-semibold text-base">Adelanto de Cliente</Label>
                                </TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>

            {totalACobrar > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <CardHeader><CardTitle>2. Instrumentos de Cobro</CardTitle></CardHeader>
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
                         <CardHeader><CardTitle>3. Resumen de la Cobranza</CardTitle></CardHeader>
                         <CardContent className="space-y-4 text-lg">
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel className="text-sm">Fecha</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccionar</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                                <FormItem><FormLabel className="text-sm">Número de Recibo</FormLabel><Input readOnly disabled value={String(ultimoRecibo + 1).padStart(8, '0')} className="font-mono text-base" /></FormItem>
                            </div>
                            <div className="flex justify-between items-center font-medium"><FormLabel className="text-sm">Total a Cobrar:</FormLabel><span>{(totalACobrar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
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
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO COBRADO:</FormLabel><span>{(netoCobrado || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                             <div className={cn("text-right text-sm font-semibold", Math.abs(netoCobrado - totalACobrar) > 0.01 ? 'text-destructive' : 'text-green-600')}>
                                Diferencia: {(netoCobrado - totalACobrar).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                            </div>
                         </CardContent>
                         <CardFooter>
                            <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio || Math.abs(netoCobrado - totalACobrar) > 0.01} className="w-full">Confirmar y Guardar Cobranza</Button>
                        </CardFooter>
                    </Card>
                </div>
            )}
         </form>
        </Form>
    </div>
    <AlertDialog open={showAsistenteDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Cobranza Guardada</AlertDialogTitle>
                <AlertDialogDescription>
                    Se ha generado el Recibo de Cobranza N° {String(ultimoRecibo).padStart(8, '0')}. ¿Desea aplicar este recibo a las facturas seleccionadas?
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => onFinish()}>Cerrar</AlertDialogCancel>
                <AlertDialogAction onClick={() => {
                    setShowAsistenteDialog(false);
                }}>
                    Ir a Aplicaciones
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  )
}
