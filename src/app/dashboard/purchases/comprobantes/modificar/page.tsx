

"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, addDoc, writeBatch, doc, Timestamp, query, where, deleteDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2, ServerCrash, ArrowLeft, Link2 } from "lucide-react";
import { format, parse, startOfMonth, lastDayOfMonth } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";
import Loader from "@/components/loader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { AsignarCostoOPDialog, AsignacionOP } from "@/components/asignar-costo-op-dialog";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import type { ComprobanteAfip } from "@/components/comprobante-afip-form-dialog";
import type { Account } from "@/components/account-form-dialog";
import type { Articulo } from "@/components/articulo-form-dialog";
import type { Almacen } from "@/components/almacen-form-dialog";
import type { Percepcion } from "@/components/percepcion-form-dialog";
import { PeriodoInput } from "@/components/periodo-input";
import { NumeroComprobanteInput } from "@/components/numero-comprobante-input";
import { CurrencyInput } from "@/components/currency-input";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import { Input } from "@/components/ui/input";

// Main data structures
type ComprobanteCompra = {
    id: string;
    proveedorId: string;
    proveedorNombre: string;
    proveedorCuit: string;
    tipoComprobanteId: string;
    tipoComprobanteNombre: string;
    tipoComprobanteCodigo: number;
    numero: string;
    fecha: Timestamp;
    periodo: string;
    totalGravado: number;
    totalIva: number;
    totalExento: number;
    totalPercepciones: number;
    totalComprobante: number;
    Aplicacion: number;
    createdAt: Timestamp;
};
type DetalleCompra = { id?: string; compraId: string; cantidad: number; unitario: number; tasaIva: number; exento: number; descripcion: string; cuentaId: string, cuentaNombre: string, cuentaCodigo: string, articuloId: string, articuloNombre: string, articuloCodigo: string, almacenId: string, almacenNombre: string, almacenCodigo: number, asignacionesOP?: AsignacionOP[] };
type AnexoCompra = { id?: string; compraId: string; importe: number; percepcionId: string; percepcionNombre: string; percepcionCodigo: number; };


// Schemas for form validation
const proveedorSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const tipoComprobanteSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() });
const cuentaSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string() }).optional();
const articuloSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string(), cuentaContable: z.string() }).optional();
const almacenSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const percepcionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();

const asignacionOPSchema = z.object({
    ordenProduccionId: z.string(),
    porcentaje: z.coerce.number(),
    fechaInicio: z.date(),
    fechaCierre: z.date(),
});

const detalleSchema = z.object({
  id: z.string().optional(),
  cuenta: cuentaSchemaRef.nullable().refine(val => val !== null, { message: "Debe seleccionar una cuenta." }),
  articulo: articuloSchemaRef,
  almacen: almacenSchemaRef,
  descripcion: z.string().max(50).optional(),
  cantidad: z.coerce.number(),
  unitario: z.coerce.number().min(0),
  tasaIva: z.coerce.number(),
  exento: z.coerce.number().min(0),
  asignacionesOP: z.array(asignacionOPSchema).optional().default([]),
}).superRefine((data, ctx) => {
  const hasArticulo = !!data.articulo;
  const hasOP = data.asignacionesOP && data.asignacionesOP.length > 0;

  if (hasArticulo && hasOP) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "No puede asignar un Artículo y a una OP en la misma línea.",
      path: ["cuenta"], 
    });
  }

  if (!hasArticulo && !hasOP) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Debe seleccionar un Artículo o asignar a una OP.",
      path: ["cuenta"],
    });
  }

  if (hasArticulo && !data.almacen) {
     ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Debe seleccionar un Almacén si selecciona un Artículo.",
      path: ["almacen"],
    });
  }
});


const percepcionFormSchema = z.object({
  id: z.string().optional(),
  percepcion: percepcionSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo"),
}).refine(data => {
    if ((data.importe ?? 0) > 0) {
        return !!data.percepcion;
    }
    return true;
}, {
    message: "Seleccione un tipo.",
    path: ["percepcion"],
});

const comprobanteSchemaBase = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
  proveedor: proveedorSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un proveedor"),
  tipoComprobante: tipoComprobanteSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un tipo de comprobante"),
  numero: z.string().regex(/^\d{5}\/\d{8}$/, "Formato incorrecto. Debe ser 00000/00000000"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  detalles: z.array(detalleSchema).min(1, "Debe haber al menos un renglón en el detalle"),
  percepciones: z.array(percepcionFormSchema),
});


export default function ModificarComprobantePage() {
  const { toast } = useToast();
  const [view, setView] = useState<'list' | 'edit'>('list');
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [comprobantes, setComprobantes] = useState<ComprobanteCompra[]>([]);
  const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
  const [editingComprobante, setEditingComprobante] = useState<ComprobanteCompra | null>(null);
  
  const [comprobantesAfip, setComprobantesAfip] = useState<ComprobanteAfip[]>([]);
  const [cuentas, setCuentas] = useState<Account[]>([]);
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [percepcionesData, setPercepcionesData] = useState<Percepcion[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);

  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [manualDateInput, setManualDateInput] = useState('');
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [detalleIndexToAssign, setDetalleIndexToAssign] = useState<number | null>(null);

  // Schema with exercise validation
  const comprobanteSchema = useMemo(() => {
    return comprobanteSchemaBase.refine(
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
    ).refine(
      (data) => {
        if (!activeEjercicio) return false;
         try {
            const periodoDate = parse(data.periodo, "MM/yyyy", new Date());
            const inicioEjercicio = startOfMonth(activeEjercicio.fechaInicio);
            const finEjercicio = lastDayOfMonth(activeEjercicio.fechaCierre);
            return periodoDate >= inicioEjercicio && periodoDate <= finEjercicio;
        } catch (e) {
            return false;
        }
      },
      {
        message: activeEjercicio
          ? `El período no corresponde al ejercicio activo (${format(activeEjercicio.fechaInicio, 'MM/yyyy')} - ${format(activeEjercicio.fechaCierre, 'MM/yyyy')}).`
          : "No hay un ejercicio activo.",
        path: ["periodo"],
      }
    );
  }, [activeEjercicio]);

  type ComprobanteFormData = z.infer<typeof comprobanteSchema>;
  
  const form = useForm<ComprobanteFormData>({
    resolver: zodResolver(comprobanteSchema),
    mode: "onChange" 
  });

  const fetchDependencies = useCallback(async () => {
    setLoading(true);
    try {
      const [
        provSnap, compAfipSnap, accSnap, artSnap, almSnap, percSnap, ejSnap
      ] = await Promise.all([
        getDocs(collection(db, "proveedores")),
        getDocs(collection(db, "comprobantesAfip")),
        getDocs(collection(db, "accounts")),
        getDocs(collection(db, "articulos")),
        getDocs(collection(db, "almacenes")),
        getDocs(collection(db, "percepciones")),
        getDocs(collection(db, "ejercicios")),
      ]);

      setProveedores(provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setComprobantesAfip(compAfipSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ComprobanteAfip)).sort((a, b) => a.codigo - b.codigo));
      setCuentas(accSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account)).sort((a, b) => a.codigo.localeCompare(b.codigo)));
      setArticulos(artSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Articulo)).sort((a, b) => a.codigo.localeCompare(b.codigo)));
      setAlmacenes(almSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen)).sort((a, b) => a.codigo - b.codigo));
      setPercepcionesData(percSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Percepcion)));
      
      const ejerciciosList = ejSnap.docs.map(d => ({ id: d.id, ...d.data(), fechaInicio: d.data().fechaInicio.toDate(), fechaCierre: d.data().fechaCierre.toDate() } as Ejercicio));
      const active = ejerciciosList.find(e => e.activado);
      setActiveEjercicio(active || null);
       if (!active) {
          toast({
              title: "Sin Ejercicio Activo",
              description: "No se encontró un ejercicio contable activo. No podrá guardar comprobantes hasta que active uno.",
              variant: "destructive",
              duration: 9000
          });
      }

    } catch (error) {
      console.error("Error fetching data:", error);
      toast({ title: "Error de Carga", description: "No se pudieron cargar los datos necesarios.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchDependencies();
  }, [fetchDependencies]);

  const handleProveedorSelect = useCallback(async (proveedorId: string) => {
    const prov = proveedores.find(p => p.id === proveedorId);
    setSelectedProveedor(prov || null);
    if (!prov) {
      setComprobantes([]);
      return;
    }
    setLoading(true);
    try {
      const q = query(collection(db, "ComprobanteCompra"), where("proveedorId", "==", prov.id));
      const querySnapshot = await getDocs(q);
      const comps = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ComprobanteCompra));
      setComprobantes(comps.sort((a, b) => b.fecha.toMillis() - a.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching comprobantes: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los comprobantes para este proveedor.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [proveedores, toast]);

  const handleEdit = useCallback(async (comprobante: ComprobanteCompra) => {
    setLoading(true);
    setEditingComprobante(comprobante);

    try {
      // Fetch details and annexes
      const [detallesSnap, anexosSnap] = await Promise.all([
        getDocs(query(collection(db, "DetalleCompra"), where("compraId", "==", comprobante.id))),
        getDocs(query(collection(db, "AnexoCompra"), where("compraId", "==", comprobante.id)))
      ]);

      const detallesData: DetalleCompra[] = detallesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as DetalleCompra));
      const anexosData: AnexoCompra[] = anexosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as AnexoCompra));

      // Populate form
      form.reset({
        periodo: comprobante.periodo,
        proveedor: { id: comprobante.proveedorId, nombre: comprobante.proveedorNombre, cuit: comprobante.proveedorCuit },
        tipoComprobante: { id: comprobante.tipoComprobanteId, nombre: comprobante.tipoComprobanteNombre, codigo: comprobante.tipoComprobanteCodigo },
        numero: comprobante.numero,
        fecha: comprobante.fecha.toDate(),
        detalles: detallesData.map(d => {
            const cuentaObj = cuentas.find(c => c.id === d.cuentaId);
            const articuloObj = articulos.find(a => a.id === d.articuloId);
            const almacenObj = almacenes.find(al => al.id === d.almacenId);
            
            return {
                id: d.id,
                cuenta: cuentaObj ? { id: cuentaObj.id!, nombre: cuentaObj.nombre, codigo: cuentaObj.codigo } : null,
                articulo: articuloObj ? { ...articuloObj, id: articuloObj.id! } : undefined,
                almacen: almacenObj,
                descripcion: d.descripcion,
                cantidad: d.cantidad,
                unitario: d.unitario,
                tasaIva: d.tasaIva,
                exento: d.exento,
                asignacionesOP: d.asignacionesOP || [],
            };
        }),
        percepciones: anexosData.map(a => {
            const percepcionObj = a.percepcionId ? percepcionesData.find(p => p.id === a.percepcionId) : undefined;
            return {
                id: a.id,
                percepcion: percepcionObj ? {id: percepcionObj.id!, nombre: percepcionObj.nombre, codigo: percepcionObj.codigo} : undefined,
                importe: a.importe,
            }
        }),
      });
      setView('edit');
    } catch (error) {
        console.error("Error loading comprobante details:", error);
        toast({ title: "Error", description: "No se pudieron cargar los detalles del comprobante.", variant: "destructive" });
    } finally {
        setLoading(false);
    }
  }, [form, toast, cuentas, articulos, almacenes, percepcionesData]);

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({ control: form.control, name: "detalles" });
  const { fields: percepcionFields, append: appendPercepcion, remove: removePercepcion } = useFieldArray({ control: form.control, name: "percepciones" });
  
  const watchDetalles = form.watch("detalles");
  const watchPercepciones = form.watch("percepciones");

  const totalGravado = watchDetalles?.reduce((sum, item) => sum + ((parseFloat(String(item.cantidad)) || 0) * (parseFloat(String(item.unitario)) || 0)), 0) || 0;
  const totalIva = watchDetalles?.reduce((sum, item) => sum + ((parseFloat(String(item.cantidad)) || 0) * (parseFloat(String(item.unitario)) || 0) * (parseFloat(String(item.tasaIva)) || 0) / 100), 0) || 0;
  const totalExento = watchDetalles?.reduce((sum, item) => sum + (parseFloat(String(item.exento)) || 0), 0) || 0;
  const totalPercepciones = watchPercepciones?.reduce((sum, item) => sum + (parseFloat(String(item.importe)) || 0), 0) || 0;
  const totalComprobante = totalGravado + totalIva + totalExento + totalPercepciones;


  async function onSubmit(data: ComprobanteFormData) {
    if (!editingComprobante) return;
    setIsSaving(true);

    try {
        const batch = writeBatch(db);
        const comprobanteRef = doc(db, "ComprobanteCompra", editingComprobante.id);
        
        batch.update(comprobanteRef, {
            proveedorId: data.proveedor!.id,
            proveedorNombre: data.proveedor!.nombre,
            proveedorCuit: data.proveedor!.cuit,
            tipoComprobanteId: data.tipoComprobante!.id,
            tipoComprobanteNombre: data.tipoComprobante!.nombre,
            tipoComprobanteCodigo: data.tipoComprobante!.codigo,
            numero: data.numero,
            fecha: Timestamp.fromDate(data.fecha),
            periodo: data.periodo,
            totalGravado, totalIva, totalExento, totalPercepciones, totalComprobante,
            Aplicacion: editingComprobante.Aplicacion || 0,
        });

        // Delete old details and annexes
        const [oldDetallesSnap, oldAnexosSnap] = await Promise.all([
            getDocs(query(collection(db, "DetalleCompra"), where("compraId", "==", editingComprobante.id))),
            getDocs(query(collection(db, "AnexoCompra"), where("compraId", "==", editingComprobante.id)))
        ]);
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        oldAnexosSnap.forEach(a => batch.delete(a.ref));

        // Delete old cost movements related to this invoice
        const oldMovsSnap = await getDocs(query(collection(db, "MovimientoCostoOP"), where("comprobanteId", "==", editingComprobante.id)));
        oldMovsSnap.forEach(mov => batch.delete(mov.ref));


        // Add new details, annexes, and cost movements
        data.detalles.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleCompra"));
            batch.set(detalleRef, {
                compraId: editingComprobante.id,
                cuentaId: detalle.cuenta?.id || null, cuentaNombre: detalle.cuenta?.nombre || '', cuentaCodigo: detalle.cuenta?.codigo || '',
                articuloId: detalle.articulo?.id || null, articuloNombre: detalle.articulo?.nombre || '', articuloCodigo: detalle.articulo?.codigo || '',
                almacenId: detalle.almacen?.id || null, almacenNombre: detalle.almacen?.nombre || '', almacenCodigo: detalle.almacen?.codigo || 0,
                descripcion: detalle.descripcion || '', cantidad: detalle.cantidad, unitario: detalle.unitario, tasaIva: detalle.tasaIva, exento: detalle.exento,
                asignacionesOP: detalle.asignacionesOP || []
            });

            const costoTotalItem = (detalle.cantidad * detalle.unitario) + (detalle.cantidad * detalle.unitario * detalle.tasaIva / 100) + detalle.exento;
            (detalle.asignacionesOP || []).forEach(asignacion => {
                 if (asignacion.porcentaje > 0) {
                    const movRef = doc(collection(db, "MovimientoCostoOP"));
                    batch.set(movRef, {
                        ordenProduccionId: asignacion.ordenProduccionId,
                        fecha: Timestamp.fromDate(data.fecha),
                        concepto: `Factura ${data.tipoComprobante?.nombre} N° ${data.numero}`,
                        comprobanteId: editingComprobante.id,
                        articuloId: detalle.articulo?.id || null,
                        articuloNombre: detalle.articulo?.nombre || '',
                        cantidad: detalle.cantidad * (asignacion.porcentaje / 100),
                        costoTotal: costoTotalItem * (asignacion.porcentaje / 100)
                    });
                }
            });
        });

        data.percepciones.forEach(p => {
          if (p.percepcion && typeof p.importe === 'number' && p.importe > 0) {
            const anexoRef = doc(collection(db, "AnexoCompra"));
            batch.set(anexoRef, {
                compraId: editingComprobante.id,
                percepcionId: p.percepcion.id, percepcionNombre: p.percepcion.nombre, percepcionCodigo: p.percepcion.codigo,
                importe: p.importe
            });
          }
        });

        await batch.commit();
        toast({ title: "Éxito", description: "El comprobante ha sido actualizado." });
        setView('list');
        handleProveedorSelect(editingComprobante.proveedorId); // Refresh list
    } catch (error) {
        console.error("Error updating document: ", error);
        toast({ title: "Error", description: "No se pudo actualizar el comprobante.", variant: "destructive" });
    } finally {
        setIsSaving(false);
    }
  }

  const handleDelete = async () => {
    if (!editingComprobante) return;
    setIsSaving(true);
    try {
        const batch = writeBatch(db);
        // Delete main document
        batch.delete(doc(db, "ComprobanteCompra", editingComprobante.id));
        // Delete details and annexes
        const [oldDetallesSnap, oldAnexosSnap, oldMovsSnap] = await Promise.all([
            getDocs(query(collection(db, "DetalleCompra"), where("compraId", "==", editingComprobante.id))),
            getDocs(query(collection(db, "AnexoCompra"), where("compraId", "==", editingComprobante.id))),
            getDocs(query(collection(db, "MovimientoCostoOP"), where("comprobanteId", "==", editingComprobante.id)))
        ]);
        oldDetallesSnap.forEach(d => batch.delete(d.ref));
        oldAnexosSnap.forEach(a => batch.delete(a.ref));
        oldMovsSnap.forEach(mov => batch.delete(mov.ref));

        await batch.commit();
        toast({ title: "Eliminado", description: "El comprobante ha sido eliminado." });
        setView('list');
        handleProveedorSelect(editingComprobante.proveedorId);
    } catch (error) {
        console.error("Error deleting document:", error);
        toast({ title: "Error", description: "No se pudo eliminar el comprobante.", variant: "destructive"});
    } finally {
        setIsSaving(false);
        setIsDeleteDialogOpen(false);
    }
  };

  const handleCancel = () => {
    setView('list');
    setEditingComprobante(null);
    form.reset({});
  }

  const watchFecha = form.watch("fecha");
  useEffect(() => {
    if (watchFecha) {
      setManualDateInput(format(watchFecha, "dd/MM/yyyy"));
    }
  }, [watchFecha]);

  const handleManualDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    setManualDateInput(rawValue);
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 8) {
      const parsedDate = parse(numbersOnly, "ddMMyyyy", new Date());
      if (!isNaN(parsedDate.getTime())) {
        form.setValue("fecha", parsedDate, { shouldValidate: true });
        form.setValue("periodo", format(parsedDate, "MM/yyyy"), { shouldValidate: true });
        setManualDateInput(format(parsedDate, "dd/MM/yyyy"));
      }
    }
  };

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      form.setValue("fecha", date, { shouldValidate: true });
      form.setValue("periodo", format(date, "MM/yyyy"), { shouldValidate: true });
      setManualDateInput(format(date, "dd/MM/yyyy"));
    }
    setIsCalendarOpen(false);
  };
  
  const openAssignDialog = (index: number) => {
    setDetalleIndexToAssign(index);
    setIsAssignDialogOpen(true);
  };
  
   const handleAssignSave = (asignaciones: AsignacionOP[]) => {
      if (detalleIndexToAssign !== null) {
          form.setValue(`detalles.${detalleIndexToAssign}.asignacionesOP`, asignaciones, { shouldDirty: true, shouldValidate: true });
          setDetalleIndexToAssign(null);
      }
      setIsAssignDialogOpen(false);
  }


  if (loading && view === 'list') {
      return <Loader />;
  }

  if (view === 'list') {
      return (
          <div className="flex flex-1 flex-col gap-4">
              <h1 className="text-3xl font-bold tracking-tight">Modificar Comprobante de Compra</h1>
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
                        <CardTitle>Comprobantes de {selectedProveedor.nombre}</CardTitle>
                      </CardHeader>
                      <CardContent>
                          <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Tipo</TableHead>
                                        <TableHead>Número</TableHead>
                                        <TableHead className="text-right">Total</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {loading ? (
                                        <TableRow>
                                            <TableCell colSpan={4} className="h-24 text-center">Cargando...</TableCell>
                                        </TableRow>
                                    ) : comprobantes.length > 0 ? (
                                        comprobantes.map(c => (
                                            <TableRow key={c.id} onDoubleClick={() => handleEdit(c)} className="cursor-pointer">
                                                <TableCell>{format(c.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell>{c.tipoComprobanteNombre}</TableCell>
                                                <TableCell>{c.numero}</TableCell>
                                                <TableCell className="text-right font-medium">${c.totalComprobante.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="h-48 text-center">
                                                 <div className="flex flex-col items-center gap-4">
                                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                                    <h3 className="text-lg font-semibold">No se encontraron comprobantes</h3>
                                                    <p className="text-muted-foreground">No hay comprobantes para este proveedor.</p>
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
          <h1 className="text-3xl font-bold tracking-tight">Editar Comprobante</h1>
      </div>
      {loading ? <Loader /> : (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Datos del Comprobante</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                 <FormField control={form.control} name="periodo" render={({ field }) => (<FormItem><FormLabel>Período</FormLabel><FormControl><PeriodoInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                 <FormField control={form.control} name="proveedor" render={({ field }) => (<FormItem><FormLabel>Proveedor</FormLabel><Combobox options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = proveedores.find(p => p.id === id); field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, cuit: selected.cuit } : null); }} placeholder="Buscar proveedor..." notfoundtext="No se encontró el proveedor." disabled={loading} /><FormMessage /></FormItem>)} />
                 <FormField control={form.control} name="tipoComprobante" render={({ field }) => (<FormItem><FormLabel>Tipo de Comprobante</FormLabel><Combobox options={comprobantesAfip.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = comprobantesAfip.find(c => c.id === id); field.onChange(selected ? { id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : null); }} placeholder="Buscar tipo..." notfoundtext="No se encontró el tipo." disabled={loading} /><FormMessage /></FormItem>)} />
                 <FormField control={form.control} name="numero" render={({ field }) => (<FormItem><FormLabel>Número</FormLabel><FormControl><NumeroComprobanteInput value={field.value} onChange={field.onChange} /></FormControl><FormMessage /></FormItem>)} />
                 <FormField control={form.control} name="fecha" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha del Comprobante</FormLabel><Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}><div className="relative flex items-center"><FormControl><Input placeholder="dd/MM/yyyy" value={manualDateInput} onChange={handleManualDateChange} /></FormControl><PopoverTrigger asChild><Button variant={"outline"} className="absolute right-0 h-full rounded-l-none border-l"><CalendarIcon className="h-4 w-4" /></Button></PopoverTrigger></div><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={field.value} onSelect={handleDateSelect} disabled={(date) => (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
              </div>
            </CardContent>
          </Card>
          
          <Card>
             <CardHeader><CardTitle>Detalle del Comprobante</CardTitle></CardHeader>
             <CardContent>
                <div className="w-full overflow-x-auto">
                    <Table>
                        <TableHeader><TableRow><TableHead>Concepto</TableHead><TableHead className="text-right">Acción</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {detalleFields.map((field, index) => {
                                const cantidad = parseFloat(String(form.watch(`detalles.${index}.cantidad`))) || 0;
                                const unitario = parseFloat(String(form.watch(`detalles.${index}.unitario`))) || 0;
                                const tasaIva = parseFloat(String(form.watch(`detalles.${index}.tasaIva`))) || 0;
                                const exento = parseFloat(String(form.watch(`detalles.${index}.exento`))) || 0;
                                const totalIvaDetalle = (cantidad * unitario * tasaIva) / 100;
                                const subtotal = (cantidad * unitario) + totalIvaDetalle + exento;
                                return (
                                <React.Fragment key={field.id}>
                                <TableRow>
                                    <TableCell colSpan={2} className="p-0">
                                       <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4">
                                            <Controller name={`detalles.${index}.cuenta`} control={form.control} render={({ field, fieldState }) => (<FormItem><FormLabel>Cuenta</FormLabel><Combobox options={cuentas.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = cuentas.find(c => c.id === id); field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : null);}} placeholder="Buscar cuenta..." notfoundtext="No se encontró la cuenta." disabled={loading} /><FormMessage /> </FormItem>)} />
                                            <Controller name={`detalles.${index}.articulo`} control={form.control} render={({ field: { value, onChange } }) => (<FormItem><FormLabel>Artículo</FormLabel><Combobox 
                                            options={articulos.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} 
                                            value={value?.id} 
                                            onChange={(id) => {
                                                if (!id) {
                                                    onChange(undefined);
                                                    form.setValue(`detalles.${index}.cuenta`, null, { shouldValidate: true });
                                                } else {
                                                    const selectedArticulo = articulos.find(a => a.id === id);
                                                    if (selectedArticulo) {
                                                        onChange({ ...selectedArticulo, id: selectedArticulo.id! });
                                                        const cuentaAsociada = cuentas.find(c => c.codigo === selectedArticulo.cuentaContable);
                                                        if (cuentaAsociada) {
                                                            form.setValue(`detalles.${index}.cuenta`, {id: cuentaAsociada.id!, nombre: cuentaAsociada.nombre, codigo: cuentaAsociada.codigo}, { shouldValidate: true });
                                                        }
                                                    }
                                                }
                                            }}
                                            placeholder="Buscar artículo..." 
                                            notfoundtext="No encontrado." 
                                            disabled={loading} 
                                            /><FormMessage /></FormItem>)} />
                                            <Controller name={`detalles.${index}.almacen`} control={form.control} render={({ field }) => (<FormItem><FormLabel>Almacén</FormLabel><Combobox options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))} value={field.value?.id} onChange={(id) => { const selected = almacenes.find(a => a.id === id); field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : undefined);}} placeholder="Buscar almacén..." notfoundtext="No se encontró el almacén." disabled={loading} /><FormMessage /></FormItem>)} />
                                            <FormItem><FormLabel>Descripción</FormLabel><Controller name={`detalles.${index}.descripcion`} control={form.control} render={({ field }) => <FormControl><input {...field} value={field.value ?? ''} placeholder="Descripción..." className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm" /></FormControl>} /></FormItem>
                                       </div>
                                    </TableCell>
                                </TableRow>
                                <TableRow>
                                    <TableCell className="pl-8 py-4">
                                        <div className="grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
                                            <FormItem><FormLabel>Cantidad</FormLabel><Controller name={`detalles.${index}.cantidad`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></FormItem>
                                            <FormItem><FormLabel>Unitario</FormLabel><Controller name={`detalles.${index}.unitario`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></FormItem>
                                            <FormItem><FormLabel>Tasa IVA</FormLabel><Controller name={`detalles.${index}.tasaIva`} control={form.control} render={({ field }) => (<Select onValueChange={(v) => field.onChange(Number(v))} defaultValue={String(field.value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[0, 2.5, 10.5, 21, 27].map(t => <SelectItem key={t} value={String(t)}>{t}%</SelectItem>)}</SelectContent></Select>)} /></FormItem>
                                            <FormItem><FormLabel>Exento</FormLabel><Controller name={`detalles.${index}.exento`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></FormItem>
                                            <FormField
                                                control={form.control}
                                                name={`detalles.${index}.asignacionesOP`}
                                                render={({ field }) => (
                                                    <FormItem>
                                                        <Button type="button" variant="outline" onClick={() => openAssignDialog(index)}><Link2 className="mr-2 h-4 w-4" />Asignar a OP</Button>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                            <div className="text-right font-medium"><p className="text-sm text-muted-foreground">Subtotal</p><p className="font-bold text-lg">${subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p></div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right align-top pt-4"><Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                </TableRow>
                                </React.Fragment>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
                <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendDetalle({ cantidad: 1, unitario: 0, tasaIva: 21, exento: 0, descripcion: "", cuenta: null, asignacionesOP: [] })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Renglón</Button>
             </CardContent>
          </Card>
          
           <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                    <CardHeader><CardTitle>Percepciones</CardTitle></CardHeader>
                    <CardContent>
                         <Table>
                            <TableHeader><TableRow><TableHead>Percepción</TableHead><TableHead className="text-right">Importe</TableHead><TableHead><span className="sr-only">Acción</span></TableHead></TableRow></TableHeader>
                            <TableBody>
                                {percepcionFields.map((field, index) => (
                                    <TableRow key={field.id}>
                                        <TableCell>
                                            <FormField control={form.control} name={`percepciones.${index}.percepcion`} render={({ field, fieldState }) => (<FormItem><Select onValueChange={(id) => { const selected = percepcionesData.find(p => p.id === id); field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo} : undefined) }} value={field.value?.id} disabled={loading}><FormControl><SelectTrigger className={cn({"border-destructive": fieldState.invalid})}><SelectValue placeholder="Percepción..." /></SelectTrigger></FormControl><SelectContent>{percepcionesData.map(p => <SelectItem key={p.id} value={p.id!}>{p.codigo} - {p.nombre}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} />
                                        </TableCell>
                                        <TableCell><Controller name={`percepciones.${index}.importe`} control={form.control} render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />} /></TableCell>
                                        <TableCell><Button type="button" variant="ghost" size="icon" onClick={() => removePercepcion(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button></TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                         </Table>
                        <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendPercepcion({ importe: 0, percepcion: undefined })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Percepción</Button>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader><CardTitle>Totales del Comprobante</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex justify-between items-center font-medium"><FormLabel>Total Gravado:</FormLabel><span>${totalGravado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <div className="flex justify-between items-center font-medium"><FormLabel>Total Exento:</FormLabel><span>${totalExento.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <div className="flex justify-between items-center font-medium"><FormLabel>Total IVA:</FormLabel><span>${totalIva.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <div className="flex justify-between items-center font-medium"><FormLabel>Total Percepciones:</FormLabel><span>${totalPercepciones.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                        <div className="flex justify-between items-center font-bold text-lg border-t pt-4 mt-4"><FormLabel>TOTAL:</FormLabel><span>${totalComprobante.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
                    </CardContent>
                     <CardFooter className="flex-col items-end gap-2">
                        <div className="flex justify-end gap-2 w-full">
                            <Button type="button" variant="outline" onClick={handleCancel}>Cancelar</Button>
                            <Button type="button" variant="destructive" onClick={() => setIsDeleteDialogOpen(true)}>Eliminar</Button>
                            <Button type="submit" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Cambios</Button>
                        </div>
                        <FormMessage>{form.formState.errors.root?.message}</FormMessage>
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
              Esta acción no se puede deshacer. Se eliminará permanentemente el comprobante <strong>{editingComprobante?.numero}</strong> y todos sus datos asociados.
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
      {detalleIndexToAssign !== null && (
        <AsignarCostoOPDialog
            open={isAssignDialogOpen}
            onOpenChange={setIsAssignDialogOpen}
            onSave={handleAssignSave}
            montoTotalAImputar={
                (watchDetalles[detalleIndexToAssign].cantidad * watchDetalles[detalleIndexToAssign].unitario)
                + (watchDetalles[detalleIndexToAssign].cantidad * watchDetalles[detalleIndexToAssign].unitario * watchDetalles[detalleIndexToAssign].tasaIva / 100)
                + watchDetalles[detalleIndexToAssign].exento
            }
            asignacionesPrevias={watchDetalles[detalleIndexToAssign].asignacionesOP || []}
        />
    )}
    </div>
    </>
  );
}



