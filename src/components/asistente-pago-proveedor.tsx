
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, query, where, getDocs, doc, writeBatch, Timestamp, getDoc } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format, startOfMonth, endOfMonth, isWithinInterval } from "date-fns";
import { CurrencyInput } from "./currency-input";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, HelpCircle, PlusCircle, Trash2 } from "lucide-react";
import { cn, fetchDocsInBatches } from "@/lib/utils";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Combobox } from "./ui/combobox";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import type { RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";

// Types
type FacturaPendiente = {
  id: string;
  numero: string;
  fecha: Timestamp;
  totalComprobante: number;
  totalGravado: number;
  Aplicacion: number;
  tipoComprobanteNombre: string;
};

type PagoAnterior = {
    id: string;
    fecha: Timestamp;
    numero: number;
    total: number;
    baseImponible: number;
};


// Zod Schemas
const medioFinancieroSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const bancos = ["Nacion", "Provincia", "Macro", "Credicoop", "Otro"];

const detallePagoSchema = z.object({
  cuenta: medioFinancieroSchemaRef.refine(val => val !== undefined, { message: "Debe seleccionar una cuenta." }),
  importe: z.coerce.number().positive("El importe debe ser mayor a 0."),
  chequeTerceros: z.string().optional(),
  chequePropio: z.string().optional(),
  banco: z.string().optional(),
  descripcion: z.string().max(40, "Máximo 40 caracteres.").optional(),
});


const pagoSchemaBase = z.object({
  fecha: z.date({ required_error: "La fecha es requerida" }),
  descripcionGeneral: z.string().max(50, "Máximo 50 caracteres.").optional(),
  detalles: z.array(detallePagoSchema).min(1, "Debe haber al menos un instrumento de pago"),
  calcularRetencionGanancias: z.boolean().default(false),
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
  const [datosEmpresa, setDatosEmpresa] = useState<any>(null);
  const [facturas, setFacturas] = useState<FacturaPendiente[]>([]);
  const [pagosAnterioresMes, setPagosAnterioresMes] = useState<PagoAnterior[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [retencionesConfig, setRetencionesConfig] = useState({ obligado: false, alicuotaNoEmpadronado: 7, cuentaContableIIBB: "" });
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<RetencionGanancias[]>([]);
  
  const [ultimoRecibo, setUltimoRecibo] = useState(0);

  const [selectedFacturas, setSelectedFacturas] = useState<Record<string, { monto: number }>>({});
  const [retencionesCalculadas, setRetencionesCalculadas] = useState({ iibb: 0, ganancias: 0 });
  
  const [mediosPago, setMediosPago] = useState<MedioFinanciero[]>([]);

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
    defaultValues: { fecha: new Date(), detalles: [{ importe: 0 }], calcularRetencionGanancias: false },
    mode: "onChange"
  });

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });

  const fetchData = useCallback(async () => {
    if (!company || !proveedorId) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const fechaPago = form.getValues('fecha') || new Date();
      const inicioMes = startOfMonth(fechaPago);
      const finMes = endOfMonth(fechaPago);

      const [
        provSnap, facturasSnap, configSnap, ejSnap, mediosSnap, datosEmpresaSnap, numConfigSnap,
        retGananciasSnap, todosLosPagosSnap
      ] = await Promise.all([
        getDoc(doc(db, "proveedores", proveedorId)),
        getDocs(query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", proveedorId))),
        getDoc(doc(db, "configuracion", "retencionesConfig")),
        getDocs(query(collection(db, "ejercicios"), where("activado", "==", true))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "datosEmpresa")),
        getDoc(doc(db, "configuracion", "numeracion")),
        getDocs(collection(db, "retencionesGanancias")),
        getDocs(query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId))),
      ]);
      
      if (provSnap.exists()) setProveedor({ id: provSnap.id, ...provSnap.data() } as Proveedor);
      if (datosEmpresaSnap.exists()) setDatosEmpresa(datosEmpresaSnap.data());
      
      const facturasList: FacturaPendiente[] = [];
      facturasSnap.forEach(doc => {
          const data = doc.data() as Omit<FacturaPendiente, 'id'>;
          if (data.totalComprobante > (data.Aplicacion || 0)) {
              facturasList.push({ id: doc.id, ...data });
          }
      });
      setFacturas(facturasList.sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis()));

      if (configSnap.exists()) {
        const data = configSnap.data();
        setRetencionesConfig({ 
            obligado: data.obligadoARetenerIIBB || false, 
            alicuotaNoEmpadronado: data.alicuotaNoEmpadronado ?? 7,
            cuentaContableIIBB: data.cuentaContableIIBB || "",
          });
      }
      if (!ejSnap.empty) {
          const ejData = ejSnap.docs[0].data();
          setActiveEjercicio({ ...ejData, fechaInicio: ejData.fechaInicio.toDate(), fechaCierre: ejData.fechaCierre.toDate() } as Ejercicio);
      }

      if (numConfigSnap.exists()) setUltimoRecibo(numConfigSnap.data().ultimoReciboCompra || 0);
      
      setMediosPago(mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b)=>a.codigo - b.codigo));
      setRetencionesGananciasData(retGananciasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias)));
      
      const pagosDelMes = todosLosPagosSnap.docs
          .map(d => ({...d.data(), id: d.id} as PagoAnterior))
          .filter(d => isWithinInterval(d.fecha.toDate(), { start: inicioMes, end: finMes }));

      let basePagosAnteriores = 0;
      if (pagosDelMes.length > 0) {
          const aplicacionesPreviasSnap = await getDocs(query(collection(db, "aplicacionesPago"), where("proveedorId", "==", proveedorId)));
          const aplicacionesPorRecibo = new Map<string, { facturaId: string, monto: number }[]>();
          aplicacionesPreviasSnap.forEach(appDoc => {
              const appData = appDoc.data();
              if (!aplicacionesPorRecibo.has(appData.reciboId)) {
                  aplicacionesPorRecibo.set(appData.reciboId, []);
              }
              aplicacionesPorRecibo.get(appData.reciboId)!.push({ facturaId: appData.facturaId, monto: appData.monto });
          });

          const todasLasFacturasPagadasIds = [...new Set(Array.from(aplicacionesPorRecibo.values()).flat().map(a => a.facturaId))];
          const facturasPagadasSnap = todasLasFacturasPagadasIds.length > 0 ? await fetchDocsInBatches(todasLasFacturasPagadasIds, "ComprobanteCompra", "id", db) : [];
          const facturasPagadasMap = new Map(facturasPagadasSnap.map(fDoc => [fDoc.id, fDoc.data() as FacturaPendiente]));

          for (const pago of pagosDelMes) {
              const aplicaciones = aplicacionesPorRecibo.get(pago.id) || [];
              let basePago = 0;
              for (const aplicacion of aplicaciones) {
                  const factura = facturasPagadasMap.get(aplicacion.facturaId);
                  if (factura && factura.totalComprobante > 0) {
                      const proporcion = aplicacion.monto / factura.totalComprobante;
                      basePago += (factura.totalGravado || 0) * proporcion;
                  }
              }
              pago.baseImponible = basePago;
              basePagosAnteriores += basePago;
          }
      }
      setPagosAnterioresMes(pagosDelMes);

    } catch (error) {
      console.error("Error fetching data: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedorId, company, toast, form]);


  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const totalAPagar = useMemo(() => Object.values(selectedFacturas).reduce((sum, f) => sum + f.monto, 0), [selectedFacturas]);
  
  const baseImponiblePagoActual = useMemo(() => {
    return Object.entries(selectedFacturas).reduce((sum, [id, { monto }]) => {
        const factura = facturas.find(f => f.id === id);
        if (!factura || factura.totalComprobante === 0) return sum;
        const proporcion = monto / factura.totalComprobante;
        return sum + (factura.totalGravado * proporcion);
    }, 0);
  }, [selectedFacturas, facturas]);

  const calcularYActualizarRetenciones = useCallback(() => {
    if (!proveedor) {
        setRetencionesCalculadas({ iibb: 0, ganancias: 0 });
        return;
    }

    // IIBB
    const iibb = (retencionesConfig.obligado && proveedor.retencionIIBB)
        ? baseImponiblePagoActual * (proveedor.retencionIIBB / 100)
        : 0;
    
    // Ganancias
    let ganancias = 0;
    if (form.getValues('calcularRetencionGanancias') && proveedor.retencionGanancias && totalAPagar > 0) {
        const regimen = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);
        const tieneComprobanteC = Object.keys(selectedFacturas).some(id => facturas.find(f => f.id === id)?.tipoComprobanteNombre?.includes('C'));

        if (regimen && !tieneComprobanteC) {
            const basePagosAnteriores = pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);
            const baseAcumuladaMes = baseImponiblePagoActual + basePagosAnteriores;
            const excedente = baseAcumuladaMes - regimen.montoNoSujeto;

            if (excedente > 0) {
                const baseDeCalculo = Math.min(baseImponiblePagoActual, excedente);
                const alicuota = regimen.inscripto / 100;
                ganancias = baseDeCalculo * alicuota;
            }
        }
    }
    
    setRetencionesCalculadas({ iibb, ganancias });
  }, [proveedor, retencionesConfig.obligado, baseImponiblePagoActual, form, totalAPagar, retencionesGananciasData, selectedFacturas, facturas, pagosAnterioresMes]);

  useEffect(() => {
    // Recalcular si los inputs cambian Y el checkbox está activo
    if (form.getValues('calcularRetencionGanancias')) {
        calcularYActualizarRetenciones();
    }
  }, [totalAPagar, baseImponiblePagoActual, form, calcularYActualizarRetenciones]);


  const netoAPagar = totalAPagar - retencionesCalculadas.iibb - retencionesCalculadas.ganancias;
  const totalInstrumentos = form.watch("detalles").reduce((sum, d) => sum + (d.importe || 0), 0);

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
  
  const generarPDFDebugGanancias = () => {
    if (!proveedor?.retencionGanancias) return;
    const regimen = retencionesGananciasData.find(r => r.codigo === proveedor.retencionGanancias);
    if (!regimen) return;
    const basePagosAnteriores = pagosAnterioresMes.reduce((sum, p) => sum + p.baseImponible, 0);

    const doc = new jsPDF();
    doc.setFontSize(10);
    doc.text("Debug - Cálculo de Retención de Ganancias", 14, 20);
    doc.text(`Fecha: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 196, 20, { align: 'right' });
    
    doc.text(`Proveedor: ${proveedor.nombre} (${proveedor.cuit})`, 14, 30);
    doc.text(`Régimen: ${regimen.codigo} - ${regimen.descripcion}`, 14, 35);
    
    doc.autoTable({
        startY: 45,
        head: [['Concepto', 'Valor']],
        body: [
            ["A. Base Imponible del Pago Actual", formatCurrency(baseImponiblePagoActual)],
            ["B. Pagos Anteriores en el Mes", formatCurrency(basePagosAnteriores)],
            ["C. Base Acumulada del Mes (A + B)", formatCurrency(baseImponiblePagoActual + basePagosAnteriores)],
            ["D. Monto No Sujeto a Retención", formatCurrency(regimen.montoNoSujeto)],
            ["E. Excedente Sujeto a Retención (C - D)", formatCurrency(Math.max(0, (baseImponiblePagoActual + basePagosAnteriores) - regimen.montoNoSujeto))],
            ["F. Base de Cálculo (Menor entre A y E)", formatCurrency(Math.min(baseImponiblePagoActual, Math.max(0, (baseImponiblePagoActual + basePagosAnteriores) - regimen.montoNoSujeto)))],
            ["G. Alícuota", `${regimen.inscripto}%`],
            ["H. Retención Calculada (F * G)", formatCurrency(retencionesCalculadas.ganancias)],
        ],
    });

    doc.save(`debug-retencion-ganancias-${proveedor.cuit}.pdf`);
};

  const formatCurrency = (value: number) => value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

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
            Aplicacion: totalAPagar, // Se aplica el total del pago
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
        
        if (retencionesCalculadas.iibb > 0) {
            const retencionRef = doc(collection(db, "RetencionPago"));
            batch.set(retencionRef, {
                pagoId: reciboPagoRef.id,
                retencionId: "iibb",
                retencionNombre: `Retención IIBB ${proveedor.retencionIIBB}%`,
                cuentaContable: retencionesConfig.cuentaContableIIBB || "",
                importe: retencionesCalculadas.iibb,
            });
        }
        
        if (retencionesCalculadas.ganancias > 0) {
             const retencionRef = doc(collection(db, "RetencionPago"));
             batch.set(retencionRef, {
                pagoId: reciboPagoRef.id,
                retencionId: "ganancias",
                retencionNombre: `Retención Ganancias`,
                cuentaContable: "20200100", // Hardcoded
                importe: retencionesCalculadas.ganancias,
             })
        }
        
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
                    </Table>
                </CardContent>
            </Card>

            {totalAPagar > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                        <CardHeader><CardTitle>2. Retenciones y Forma de Pago</CardTitle></CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label>Retención IIBB ({proveedor?.retencionIIBB}%)</Label>
                                <div className="flex items-center gap-2">
                                <Input value={retencionesCalculadas.iibb.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })} readOnly disabled />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <FormField
                                    control={form.control}
                                    name="calcularRetencionGanancias"
                                    render={({ field }) => (
                                        <FormItem className="flex flex-row items-center space-x-3 space-y-0">
                                            <FormControl>
                                                <Checkbox
                                                checked={field.value}
                                                onCheckedChange={(checked) => {
                                                    field.onChange(checked);
                                                    if (checked) {
                                                        calcularYActualizarRetenciones();
                                                    } else {
                                                        setRetencionesCalculadas(prev => ({...prev, ganancias: 0}));
                                                    }
                                                }}
                                                />
                                            </FormControl>
                                            <FormLabel className="font-normal">
                                                Calcular Retención de Ganancias
                                            </FormLabel>
                                        </FormItem>
                                    )}
                                />
                                <div className="flex items-center gap-2">
                                    <Input value={retencionesCalculadas.ganancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })} readOnly disabled />
                                    <Button type="button" variant="outline" size="icon" onClick={generarPDFDebugGanancias} disabled={!form.getValues('calcularRetencionGanancias')}><HelpCircle /></Button>
                                </div>
                            </div>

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
                            <div className="flex justify-between items-center font-medium"><FormLabel className="text-sm">Total Facturas:</FormLabel><span>{totalAPagar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención IIBB:</FormLabel><span>- {retencionesCalculadas.iibb.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-medium text-destructive"><FormLabel className="text-sm">Retención Ganancias:</FormLabel><span>- {retencionesCalculadas.ganancias.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            <div className="flex justify-between items-center font-bold text-xl border-t pt-4 mt-4"><FormLabel>NETO A PAGAR:</FormLabel><span>{netoAPagar.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</span></div>
                            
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
  )
}
