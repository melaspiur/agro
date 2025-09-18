
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, doc, Timestamp, query, where, writeBatch, documentId, getDoc, runTransaction } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2, ServerCrash, ArrowLeft, FileText, HelpCircle, Banknote } from "lucide-react";
import { format, parse, startOfMonth, lastDayOfMonth, isWithinInterval } from "date-fns";
import { cn, fetchDocsInBatches } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import Loader from "@/components/loader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/currency-input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import { RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import { ChequeTercerosDialog, ChequeTercero } from "@/components/cheque-terceros-dialog";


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
type DetallePago = { id?: string; reciboId: string; medioFinancieroId: string; importe: number; numeroCheque?: string; chequePropio?:string; banco?: string; fechaVto?: Timestamp, idDetalleFondo?: string };
type RetencionPago = { id?: string; pagoId: string; retencionId: string; importe: number; };
type AplicacionPago = { id?:string, fecha: Timestamp, facturaId: string, monto: number, proveedorId: string, reciboId: string };
type FacturaPendiente = { id: string; numero: string; fecha: Timestamp; totalComprobante: number; totalGravado: number; Aplicacion: number; };
type PagoAnterior = { id: string; fecha: Date; baseImponible: number; };
type DatosEmpresa = { nombre?: string; cuit?: string; domicilio?: string; localidad?: string; provincia?: string; };

// Zod Schemas
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), tipo: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  id: z.string().optional(),
  idDetalleFondo: z.string().optional(),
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
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  const [datosEmpresa, setDatosEmpresa] = useState<DatosEmpresa | null>(null);
  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  const [adelanto, setAdelanto] = useState({ activo: false, monto: 0 });

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const [isAgenteRetencionIIBB, setIsAgenteRetencionIIBB] = useState(false);
  const [calcularRetencionIIBB, setCalcularRetencionIIBB] = useState(true);
  const [calcularRetencionesGanancias, setCalcularRetencionesGanancias] = useState(false);
  const [retencionesCalculadas, setRetencionesCalculadas] = useState({ iibb: 0, ganancias: 0 });
  const [periodosDeduccion, setPeriodosDeduccion] = useState(1);
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<RetencionGanancias[]>([]);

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

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });

  const fetchDependencies = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [
        provSnap, ejSnap, mediosSnap, retConfigSnap, retGananciasSnap, empresaSnap
      ] = await Promise.all([
        getDocs(collection(db, "proveedores")),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "retencionesConfig")),
        getDocs(collection(db, "retencionesGanancias")),
        getDoc(doc(db, "configuracion", "datosEmpresa"))
      ]);
      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGananciasData(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)));

      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      } else {
           toast({ title: "Sin Ejercicio Activo", variant: "destructive", duration: 9000 });
      }
      if (retConfigSnap.exists()) setIsAgenteRetencionIIBB(retConfigSnap.data().obligadoARetenerIIBB || false);
      if(empresaSnap.exists()) setDatosEmpresa(empresaSnap.data() as DatosEmpresa);
      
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
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    setEditingRecibo(recibo);

    try {
      const [
        detallesSnap, retencionesSnap, facturasSnap, aplicacionesSnap
      ] = await Promise.all([
        getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", recibo.id))),
        getDocs(query(collection(db, "RetencionPago"), where("pagoId", "==", recibo.id))),
        getDocs(query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", recibo.proveedorId))),
        getDocs(query(collection(db, "aplicacionesPago"), where("reciboId", "==", recibo.id)))
      ]);

      const facturasPendientes: FacturaPendiente[] = [];
      facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasPendientes.push({ id: doc.id, ...data });
          }
      });
      
      const aplicaciones: AplicacionPago[] = aplicacionesSnap.docs.map(d => ({id: d.id, ...d.data()} as AplicacionPago));

      const selectedFacturasMap: Record<string, {monto: number}> = {};
      const allFacturasDelRecibo: FacturaPendiente[] = [...facturasPendientes];

      for (const app of aplicaciones) {
        selectedFacturasMap[app.facturaId] = { monto: app.monto };
        if(!facturasPendientes.some(f => f.id === app.facturaId)){
            const facturaDoc = await getDoc(doc(db, "ComprobanteCompra", app.facturaId));
            if(facturaDoc.exists()){
                allFacturasDelRecibo.push({id: facturaDoc.id, ...facturaDoc.data()} as FacturaPendiente);
            }
        }
      }
      
      setFacturas(allFacturasDelRecibo.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));
      setSelectedFacturas(selectedFacturasMap);
      
      const detallesData: DetallePago[] = detallesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as DetallePago));
      const retencionesDataList: RetencionPago[] = retencionesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionPago));
      
      const retGanancias = retencionesDataList.find(r => r.retencionId === 'ganancias')?.importe || 0;
      const retIIBB = retencionesDataList.find(r => r.retencionId === 'iibb')?.importe || 0;
      setRetencionesCalculadas({ ganancias: retGanancias, iibb: retIIBB });
      if(retGanancias > 0) setCalcularRetencionesGanancias(true);
      if(retIIBB > 0) setCalcularRetencionIIBB(true);

      const totalAplicadoEnFacturas = aplicaciones.reduce((sum, app) => sum + app.monto, 0);
      const adelantoMonto = recibo.total - totalAplicadoEnFacturas;
      if (adelantoMonto > 0.01) {
          setAdelanto({ activo: true, monto: adelantoMonto });
      } else {
          setAdelanto({ activo: false, monto: 0 });
      }

      form.reset({
        proveedor: { id: recibo.proveedorId, nombre: recibo.proveedorNombre, cuit: recibo.proveedorCuit },
        fecha: recibo.fecha.toDate(),
        descripcionGeneral: recibo.descripcionGeneral || '',
        detalles: detallesData.map(d => {
            const medio = mediosPago.find(m => m.id === d.medioFinancieroId);
            return {
                id: d.id,
                idDetalleFondo: d.idDetalleFondo,
                cuenta: medio,
                importe: Math.abs(d.importe),
                chequePropio: d.chequePropio,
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
  
  const totalAPagar = useMemo(() => {
    const totalFacturas = Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0);
    const totalAdelanto = adelanto.activo ? adelanto.monto : 0;
    return totalFacturas + totalAdelanto;
  }, [selectedFacturas, adelanto]);

  const totalInstrumentos = form.watch("detalles")?.reduce((sum, d) => sum + (d.importe || 0), 0) || 0;
  const netoAPagar = totalAPagar - retencionesCalculadas.ganancias - retencionesCalculadas.iibb;
  
  async function onSubmit(data: z.infer<typeof pagoSchema>) {
    if (!editingRecibo || !company) return;
    const { db } = getFirebaseInstances(company);

    setIsSaving(true);
    
    if (Math.abs(totalInstrumentos - netoAPagar) > 0.01) {
        toast({ title: "Error de Validación", description: "El total de instrumentos no coincide con el neto a pagar.", variant: "destructive" });
        setIsSaving(false);
        return;
    }

    try {
        const batch = writeBatch(db);
        const reciboRef = doc(db, "ReciboPago", editingRecibo.id);
        
        batch.update(reciboRef, {
            fecha: Timestamp.fromDate(data.fecha),
            descripcionGeneral: data.descripcionGeneral || '',
            total: totalAPagar,
            Aplicacion: totalAPagar - (adelanto.activo ? adelanto.monto : 0),
        });
        
        const [oldDetallesSnap, oldRetencionesSnap, oldAplicacionesSnap] = await Promise.all([
            getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", editingRecibo.id))),
            getDocs(query(collection(db, "RetencionPago"), where("pagoId", "==", editingRecibo.id))),
            getDocs(query(collection(db, "aplicacionesPago"), where("reciboId", "==", editingRecibo.id)))
        ]);
        
        const facturasOriginalesIds = oldAplicacionesSnap.docs.map(d => d.data().facturaId);

        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        oldRetencionesSnap.forEach(r => batch.delete(r.ref));
        oldAplicacionesSnap.forEach(a => batch.delete(a.ref));

        const facturasOriginalesDocs = facturasOriginalesIds.length > 0 ? await fetchDocsInBatches(facturasOriginalesIds, "ComprobanteCompra", documentId(), db) : [];
        const facturasOriginalesMap = new Map(facturasOriginalesDocs.map(d => [d.id, d.data().Aplicacion || 0]));

        oldAplicacionesSnap.docs.forEach(appDoc => {
            const app = appDoc.data();
            const aplicacionPrevia = facturasOriginalesMap.get(app.facturaId) || 0;
            const facturaRef = doc(db, "ComprobanteCompra", app.facturaId);
            batch.update(facturaRef, { Aplicacion: aplicacionPrevia - app.monto });
        });
        
        data.detalles.forEach(detalle => {
            if (detalle.importe > 0 && detalle.cuenta) {
                const detalleRef = doc(collection(db, "DetallePago"));
                batch.set(detalleRef, {
                    reciboId: editingRecibo.id,
                    medioFinancieroId: detalle.cuenta.id,
                    importe: -detalle.importe, // Pagos son negativos
                    numeroCheque: detalle.chequePropio || null,
                    banco: detalle.banco || null,
                    fechaVto: detalle.fechaVto ? Timestamp.fromDate(detalle.fechaVto) : null,
                });
            }
        });
        
        Object.entries(selectedFacturas).forEach(([facturaId, { monto }]) => {
            const factura = facturas.find(f => f.id === facturaId)!;
            const facturaRef = doc(db, "ComprobanteCompra", facturaId);
            const aplicacionActual = facturasOriginalesMap.has(facturaId) ? (facturasOriginalesMap.get(facturaId)! - (oldAplicacionesSnap.docs.find(d=>d.data().facturaId === facturaId)?.data().monto || 0)) : (factura.Aplicacion || 0);
            batch.update(facturaRef, { Aplicacion: aplicacionActual + monto });

            const aplicacionRef = doc(collection(db, "aplicacionesPago"));
            batch.set(aplicacionRef, { fecha: Timestamp.fromDate(data.fecha), reciboId: editingRecibo.id, facturaId, monto, proveedorId: editingRecibo.proveedorId });
        });
        
        if (retencionesCalculadas.iibb > 0) batch.set(doc(collection(db, "RetencionPago")), { pagoId: editingRecibo.id, retencionId: "iibb", importe: retencionesCalculadas.iibb });
        if (retencionesCalculadas.ganancias > 0) batch.set(doc(collection(db, "RetencionPago")), { pagoId: editingRecibo.id, retencionId: "ganancias", importe: retencionesCalculadas.ganancias });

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
        await runTransaction(db, async (transaction) => {
            const reciboRef = doc(db, "ReciboPago", editingRecibo.id);

            const oldDetallesSnap = await getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", editingRecibo.id)));
            oldDetallesSnap.forEach(d => transaction.delete(d.ref));
            
            const oldRetencionesSnap = await getDocs(query(collection(db, "RetencionPago"), where("pagoId", "==", editingRecibo.id)));
            oldRetencionesSnap.forEach(d => transaction.delete(d.ref));
            
            const oldAplicacionesSnap = await getDocs(query(collection(db, "aplicacionesPago"), where("reciboId", "==", editingRecibo.id)));
            for(const appDoc of oldAplicacionesSnap.docs) {
                const app = appDoc.data();
                const facturaRef = doc(db, "ComprobanteCompra", app.facturaId);
                const facturaDoc = await transaction.get(facturaRef);
                if(facturaDoc.exists()){
                    transaction.update(facturaRef, { Aplicacion: (facturaDoc.data().Aplicacion || 0) - app.monto });
                }
                transaction.delete(appDoc.ref);
            }
            
            transaction.delete(reciboRef);
        });

        toast({ title: "Eliminado", description: "El recibo ha sido eliminado y sus aplicaciones revertidas." });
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
                                        <TableHead className="text-right">Aplicado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow>
                                            <TableCell colSpan={4} className="h-24 text-center">Cargando...</TableCell>
                                        </TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(r => (
                                            <TableRow key={r.id} onDoubleClick={() => handleEdit(r)} className="cursor-pointer">
                                                <TableCell>{format(r.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(r.numero).padStart(8, '0')}</TableCell>
                                                <TableCell className="text-right font-medium">${r.total.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right font-medium">${r.Aplicacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="h-48 text-center">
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
                <CardHeader><CardTitle>1. Facturas a Pagar</CardTitle></CardHeader>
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
                                <TableCell><Checkbox id="adelanto-check" checked={adelanto.activo} onCheckedChange={(checked) => setAdelanto(prev => ({...prev, activo: !!checked}))} /></TableCell>
                                <TableCell><CurrencyInput value={adelanto.monto} onChange={(monto) => setAdelanto(prev => ({...prev, monto}))} disabled={!adelanto.activo}/></TableCell>
                                <TableCell colSpan={4} className="text-left"><Label htmlFor="adelanto-check" className="font-semibold text-base">Adelanto a Proveedor</Label></TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="space-y-6">
                    <Card>
                        <CardHeader><CardTitle>2. Instrumentos de Pago</CardTitle></CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader><TableRow><TableHead>Cuenta</TableHead><TableHead>Importe</TableHead><TableHead><span className="sr-only">Del</span></TableHead></TableRow></TableHeader>
                                <TableBody>
                                {detalleFields.map((field, index) => {
                                    const selectedCuenta = form.watch(`detalles.${index}.cuenta`);
                                    const tipo = selectedCuenta?.tipo;
                                    const showExtendedFields = tipo === "Banco";
                                    return (
                                        <React.Fragment key={field.id}>
                                            <TableRow>
                                                <TableCell className="pb-0"><Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field }) => (<Combobox options={mediosPago.map(m => ({ value: m.id!, label: `${m.codigo} - ${m.nombre}` }))} value={field.value?.id} onChange={(id) => { const s = mediosPago.find(m => m.id === id); field.onChange(s ? { id: s.id!, nombre: s.nombre, codigo: s.codigo, tipo: s.tipo } : undefined); }} placeholder="Medio de pago..." notfoundtext="No encontrado" disabled={loading || !!form.watch(`detalles.${index}.idDetalleFondo`)} />)} /></TableCell>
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
                    </Card>

                    <Card>
                         <CardHeader><CardTitle>3. Resumen del Pago</CardTitle></CardHeader>
                         <CardContent className="space-y-4 text-lg">
                            <div className="flex justify-between items-center font-medium border-t pt-4"><FormLabel className="text-sm">Total a Pagar:</FormLabel><span>{(totalAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                             {isAgenteRetencionIIBB && (
                                <div className="flex items-center justify-between font-medium">
                                    <div className="flex items-center gap-2"><Label htmlFor="retenciones-iibb" className="text-sm text-destructive flex items-center gap-1">Retención IIBB:</Label></div>
                                    <div className="flex items-center gap-1"><span className="text-destructive">{(retencionesCalculadas.iibb || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                                </div>
                            )}
                            <div className="flex items-center justify-between font-medium">
                               <div className="flex items-center gap-2"><Label htmlFor="retenciones-ganancias" className="text-sm text-destructive flex items-center gap-1">Retención Ganancias:</Label></div>
                                <div className="flex items-center gap-1"><span className="text-destructive">{(retencionesCalculadas.ganancias || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            </div>
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO A PAGAR:</FormLabel><span>{(netoAPagar || 0).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                             <div className={cn("flex justify-between items-center font-bold text-xl pt-4 border-t", { "text-destructive": Math.abs(totalInstrumentos - netoAPagar) > 0.01, "text-green-600": Math.abs(totalInstrumentos - netoAPagar) < 0.01, })}><FormLabel>Total Instrumentos:</FormLabel><span>{totalInstrumentos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                         </CardContent>
                         <CardFooter className="flex-col items-end gap-2">
                            <div className="flex justify-end gap-2 w-full">
                                <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                                <Button type="button" variant="destructive" onClick={() => setIsDeleteDialogOpen(true)}>Eliminar</Button>
                                <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio || Math.abs(totalInstrumentos - netoAPagar) > 0.01}>Guardar Cambios</Button>
                            </div>
                        </CardFooter>
                    </Card>
                </div>
            )}
        </form>
      </Form>
      )}
    </div>
    <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás realmente seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente el recibo <strong>N° {String(editingRecibo?.numero).padStart(8, '0')}</strong> y todos sus datos asociados.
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
