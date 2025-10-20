
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, addDoc, writeBatch, doc, Timestamp, query, where } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon, PlusCircle, Trash2 } from "lucide-react";
import { format, parse, startOfMonth, lastDayOfMonth } from "date-fns";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Combobox } from "@/components/ui/combobox";

import type { Cliente } from "@/components/cliente-form-dialog";
import type { ComprobanteAfip } from "@/components/comprobante-afip-form-dialog";
import type { Account } from "@/components/account-form-dialog";
import type { Articulo } from "@/components/articulo-form-dialog";
import type { Almacen } from "@/components/almacen-form-dialog";
import type { RetencionSufrida } from "@/components/retencion-sufrida-form-dialog";
import { PeriodoInput } from "@/components/periodo-input";
import { NumeroComprobanteInput } from "@/components/numero-comprobante-input";
import { CurrencyInput } from "@/components/currency-input";
import type { Ejercicio } from "@/components/ejercicio-form-dialog";
import { Input } from "@/components/ui/input";

// Schemas para los datos de referencia
const clienteSchemaRef = z.object({ id: z.string(), nombre: z.string(), cuit: z.string() });
const tipoComprobanteSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() });
const cuentaSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string() }).optional();
const articuloSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.string(), cuentaContable: z.string() }).optional();
const almacenSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();
const retencionSchemaRef = z.object({ id: z.string(), nombre: z.string(), codigo: z.number() }).optional();

const detalleSchema = z.object({
  cuenta: cuentaSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar una cuenta"),
  articulo: articuloSchemaRef,
  almacen: almacenSchemaRef,
  descripcion: z.string().max(50).optional(),
  cantidad: z.coerce.number(),
  unitario: z.coerce.number().min(0),
  tasaIva: z.coerce.number(),
  exento: z.coerce.number().min(0),
});

const retencionFormSchema = z.object({
  retencion: retencionSchemaRef,
  importe: z.coerce.number().min(0, "El importe no puede ser negativo"),
}).refine(data => {
    if ((data.importe ?? 0) > 0) {
        return !!data.retencion;
    }
    return true;
}, {
    message: "Seleccione un tipo.",
    path: ["retencion"],
});


const comprobanteSchemaBase = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato debe ser MM/AAAA"),
  cliente: clienteSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un cliente"),
  tipoComprobante: tipoComprobanteSchemaRef.nullable().refine(val => val !== null, "Debe seleccionar un tipo de comprobante"),
  numero: z.string().regex(/^\d{5}\/\d{8}$/, "Formato incorrecto. Debe ser 00000/00000000"),
  fecha: z.date({ required_error: "La fecha es requerida" }),
  detalles: z.array(detalleSchema).min(1, "Debe haber al menos un renglón en el detalle"),
  retenciones: z.array(retencionFormSchema),
});


export default function ComprobanteVentaPage() {
  const { toast } = useToast();
  const { company } = useCompany();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [comprobantesAfip, setComprobantesAfip] = useState<ComprobanteAfip[]>([]);
  const [cuentas, setCuentas] = useState<Account[]>([]);
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionSufrida[]>([]);
  const [activeEjercicio, setActiveEjercicio] = useState<Ejercicio | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [manualDateInput, setManualDateInput] = useState('');


  const comprobanteSchema = useMemo(() => {
    return comprobanteSchemaBase.refine(
      (data) => {
        if (!activeEjercicio) return false; // Always invalid if no active ejercicio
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

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      setLoading(true);
      const [
        clientesSnap,
        comprobantesAfipSnap,
        cuentasSnap,
        articulosSnap,
        almacenesSnap,
        retencionesSnap,
        ejerciciosSnap,
      ] = await Promise.all([
        getDocs(collection(db, "clientes")),
        getDocs(collection(db, "comprobantesAfip")),
        getDocs(collection(db, "accounts")),
        getDocs(collection(db, "articulos")),
        getDocs(collection(db, "almacenes")),
        getDocs(collection(db, "retencionesSufridas")),
        getDocs(collection(db, "ejercicios")),
      ]);

      setClientes(clientesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente)).sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setComprobantesAfip(comprobantesAfipSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ComprobanteAfip)).sort((a, b) => a.codigo - b.codigo));
      setCuentas(cuentasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account)).sort((a, b) => a.codigo.localeCompare(b.codigo)));
      setArticulos(articulosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Articulo)).sort((a, b) => a.codigo.localeCompare(b.codigo)));
      setAlmacenes(almacenesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen)).sort((a, b) => a.codigo - b.codigo));
      setRetenciones(retencionesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionSufrida)).sort((a, b) => a.codigo - b.codigo));
      
      const ejerciciosList = ejerciciosSnap.docs.map(doc => {
          const data = doc.data();
          return {
              id: doc.id,
              ...data,
              fechaInicio: data.fechaInicio.toDate(),
              fechaCierre: data.fechaCierre.toDate(),
          } as Ejercicio;
      });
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
      toast({
        title: "Error de Carga",
        description: "No se pudieron cargar los datos necesarios para el formulario.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

   const defaultFormValues: ComprobanteFormData = {
      periodo: format(new Date(), "MM/yyyy"),
      cliente: null,
      tipoComprobante: null,
      numero: "",
      fecha: new Date(),
      detalles: [{ cantidad: 1, unitario: 0, tasaIva: 21, exento: 0, descripcion: "", cuenta: null, articulo: undefined, almacen: undefined }],
      retenciones: [],
    };

  const form = useForm<ComprobanteFormData>({
    resolver: zodResolver(comprobanteSchema),
    defaultValues: defaultFormValues,
     mode: "onChange" 
  });
  
  const { watch, setValue } = form;
  const watchTipoComprobante = watch("tipoComprobante");

  useEffect(() => {
    if (watchTipoComprobante?.codigo === 33) {
      const currentNumero = form.getValues("numero") || "00000/00000000";
      const numeroPart = currentNumero.split('/')[1] || "00000000";
      setValue("numero", `00000/${numeroPart}`, { shouldValidate: true });
    }
  }, [watchTipoComprobante, setValue, form]);

  const watchFecha = form.watch("fecha");
  useEffect(() => {
    if (watchFecha) {
      setManualDateInput(format(watchFecha, "dd/MM/yyyy"));
    }
  }, [watchFecha]);

  const { fields: detalleFields, append: appendDetalle, remove: removeDetalle } = useFieldArray({
    control: form.control,
    name: "detalles",
  });

  const { fields: retencionFields, append: appendRetencion, remove: removeRetencion } = useFieldArray({
    control: form.control,
    name: "retenciones",
  });
  
  const watchDetalles = form.watch("detalles");
  const watchRetenciones = form.watch("retenciones");

  const totalGravado = watchDetalles.reduce((sum, item) => sum + ((parseFloat(String(item.cantidad)) || 0) * (parseFloat(String(item.unitario)) || 0)), 0);
  const totalIva = watchDetalles.reduce((sum, item) => sum + ((parseFloat(String(item.cantidad)) || 0) * (parseFloat(String(item.unitario)) || 0) * (parseFloat(String(item.tasaIva)) || 0) / 100), 0);
  const totalExento = watchDetalles.reduce((sum, item) => sum + (parseFloat(String(item.exento)) || 0), 0);
  const totalRetenciones = watchRetenciones.reduce((sum, item) => sum + (parseFloat(String(item.importe)) || 0), 0);
  const totalComprobante = totalGravado + totalIva + totalExento - totalRetenciones;


  async function onSubmit(data: ComprobanteFormData) {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setIsSaving(true);
    try {
        if (!data.cliente || !data.tipoComprobante) {
            throw new Error("Cliente o Tipo de Comprobante no están seleccionados.");
        }

        // Check for duplicates
        const q = query(collection(db, "ComprobanteVenta"), 
            where("clienteId", "==", data.cliente.id),
            where("tipoComprobanteCodigo", "==", data.tipoComprobante.codigo),
            where("numero", "==", data.numero)
        );
        const duplicateCheck = await getDocs(q);

        if (!duplicateCheck.empty) {
            toast({
                title: "Error: Comprobante Duplicado",
                description: "Ya existe un comprobante con el mismo cliente, tipo y número.",
                variant: "destructive",
                duration: 7000
            });
            setIsSaving(false);
            return;
        }

        const batch = writeBatch(db);
        const [mes, anio] = data.periodo.split('/');

        // 1. Create main comprobante document
        const comprobanteRef = doc(collection(db, "ComprobanteVenta"));

        batch.set(comprobanteRef, {
            clienteId: data.cliente.id,
            clienteNombre: data.cliente.nombre,
            clienteCuit: data.cliente.cuit,
            tipoComprobanteId: data.tipoComprobante.id,
            tipoComprobanteNombre: data.tipoComprobante.nombre,
            tipoComprobanteCodigo: data.tipoComprobante.codigo,
            numero: data.numero,
            fecha: Timestamp.fromDate(data.fecha),
            periodo: data.periodo,
            periodoContable: `${anio}/${mes}`,
            totalGravado,
            totalIva,
            totalExento,
            totalRetenciones,
            totalComprobante,
            Aplicacion: 0,
            createdAt: Timestamp.now(),
            contabilizado: false,
            idComprobanteContable: null,
        });

        // 2. Create detail documents
        data.detalles.forEach(detalle => {
            const cuentaContable = detalle.articulo
              ? cuentas.find(c => c.codigo === detalle.articulo?.cuentaContable)
              : detalle.cuenta;

            const detalleRef = doc(collection(db, "DetalleVenta"));
            batch.set(detalleRef, {
                ventaId: comprobanteRef.id,
                cuentaId: cuentaContable?.id || null,
                cuentaNombre: cuentaContable?.nombre || '',
                cuentaCodigo: cuentaContable?.codigo || '',
                articuloId: detalle.articulo?.id || null,
                articuloNombre: detalle.articulo?.nombre || '',
                articuloCodigo: detalle.articulo?.codigo || '',
                almacenId: detalle.almacen?.id || null,
                almacenNombre: detalle.almacen?.nombre || '',
                almacenCodigo: detalle.almacen?.codigo || 0,
                descripcion: detalle.descripcion || '',
                cantidad: detalle.cantidad,
                unitario: detalle.unitario,
                tasaIva: detalle.tasaIva,
                exento: detalle.exento,
            });
        });

        // 3. Create anexo (retencion) documents
        const retencionesValidas = data.retenciones.filter(
            p => p.retencion && typeof p.importe === 'number' && p.importe > 0
        );

        retencionesValidas.forEach((retencionItem) => {
            if (retencionItem.retencion) { // Extra check for type safety
                const anexoRef = doc(collection(db, "AnexoVenta"));
                batch.set(anexoRef, {
                    ventaId: comprobanteRef.id,
                    retencionId: retencionItem.retencion.id,
                    retencionNombre: retencionItem.retencion.nombre,
                    retencionCodigo: retencionItem.retencion.codigo,
                    importe: retencionItem.importe,
                });
            }
        });

        await batch.commit();

        toast({
            title: "Éxito",
            description: "El comprobante de venta ha sido guardado correctamente.",
        });
        form.reset(defaultFormValues);

    } catch (error) {
        console.error("Error saving document: ", error);
        toast({
            title: "Error al Guardar",
            description: "No se pudo guardar el comprobante. Por favor, intente de nuevo.",
            variant: "destructive",
        });
    } finally {
        setIsSaving(false);
    }
  }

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


  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Nuevo Comprobante de Venta</h1>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Datos del Comprobante</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Periodo */}
                <FormField
                  control={form.control}
                  name="periodo"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Período</FormLabel>
                      <FormControl>
                        <PeriodoInput value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* Cliente */}
                <FormField
                  control={form.control}
                  name="cliente"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cliente</FormLabel>
                       <Combobox
                            options={clientes.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                            value={field.value?.id}
                            onChange={(id) => {
                                const selected = clientes.find(p => p.id === id);
                                field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, cuit: selected.cuit } : null);
                            }}
                            placeholder="Buscar cliente..."
                            notfoundtext="No se encontró el cliente."
                            disabled={loading}
                        />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                 {/* Tipo de Comprobante */}
                <FormField
                  control={form.control}
                  name="tipoComprobante"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tipo de Comprobante</FormLabel>
                       <Combobox
                            options={comprobantesAfip.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))}
                            value={field.value?.id}
                            onChange={(id) => {
                                const selected = comprobantesAfip.find(c => c.id === id);
                                field.onChange(selected ? { id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : null);
                            }}
                            placeholder="Buscar tipo..."
                            notfoundtext="No se encontró el tipo."
                            disabled={loading}
                        />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* Numero */}
                <FormField
                  control={form.control}
                  name="numero"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Número</FormLabel>
                      <FormControl>
                        <NumeroComprobanteInput value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {/* Fecha */}
                <FormField
                  control={form.control}
                  name="fecha"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Fecha del Comprobante</FormLabel>
                       <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
                         <div className="relative flex items-center">
                            <FormControl>
                                <Input
                                    placeholder="dd/MM/yyyy"
                                    value={manualDateInput}
                                    onChange={handleManualDateChange}
                                />
                            </FormControl>
                            <PopoverTrigger asChild>
                                <Button
                                    variant={"outline"}
                                    className="absolute right-0 h-full rounded-l-none border-l"
                                >
                                    <CalendarIcon className="h-4 w-4" />
                                </Button>
                            </PopoverTrigger>
                        </div>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={handleDateSelect}
                            disabled={(date) =>
                              (activeEjercicio && (date < activeEjercicio.fechaInicio || date > activeEjercicio.fechaCierre)) || false
                            }
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>
          
          {/* Detalles */}
          <Card>
             <CardHeader>
                 <CardTitle>Detalle del Comprobante</CardTitle>
             </CardHeader>
             <CardContent>
                <div className="w-full overflow-x-auto">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Concepto</TableHead>
                                <TableHead className="text-right">Acción</TableHead>
                            </TableRow>
                        </TableHeader>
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
                                            {/* Cuenta */}
                                            <Controller
                                                name={`detalles.${index}.cuenta`}
                                                control={form.control}
                                                render={({ field }) => (
                                                  <FormItem>
                                                    <FormLabel>Cuenta</FormLabel>
                                                    <Combobox
                                                        options={cuentas.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))}
                                                        value={field.value?.id}
                                                        onChange={(id) => {
                                                            const selected = cuentas.find(c => c.id === id);
                                                            field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : null);
                                                        }}
                                                        placeholder="Buscar cuenta..."
                                                        notfoundtext="No encontrada."
                                                        disabled={loading}
                                                    />
                                                    <FormMessage/>
                                                  </FormItem>
                                                )}
                                            />
                                            {/* Articulo */}
                                            <Controller
                                                name={`detalles.${index}.articulo`}
                                                control={form.control}
                                                render={({ field }) => (
                                                  <FormItem>
                                                    <FormLabel>Artículo</FormLabel>
                                                    <Combobox
                                                        options={articulos.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))}
                                                        value={field.value?.id}
                                                        onChange={(id) => {
                                                            const selectedArticulo = articulos.find(a => a.id === id);
                                                            field.onChange(selectedArticulo ? { ...selectedArticulo, id: selectedArticulo.id! } : undefined);
                                                            if (selectedArticulo) {
                                                                const cuentaAsociada = cuentas.find(c => c.codigo === selectedArticulo.cuentaContable);
                                                                if (cuentaAsociada) {
                                                                  form.setValue(`detalles.${index}.cuenta`, {id: cuentaAsociada.id!, nombre: cuentaAsociada.nombre, codigo: cuentaAsociada.codigo}, { shouldValidate: true });
                                                                }
                                                            }
                                                        }}
                                                        placeholder="Buscar artículo..."
                                                        notfoundtext="No se encontró el artículo."
                                                        disabled={loading}
                                                    />
                                                  </FormItem>
                                                )}
                                            />
                                            {/* Almacen */}
                                             <Controller
                                                name={`detalles.${index}.almacen`}
                                                control={form.control}
                                                render={({ field }) => (
                                                  <FormItem>
                                                    <FormLabel>Almacén</FormLabel>
                                                    <Combobox
                                                        options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))}
                                                        value={field.value?.id}
                                                        onChange={(id) => {
                                                            const selected = almacenes.find(a => a.id === id);
                                                            field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : undefined);
                                                        }}
                                                        placeholder="Buscar almacén..."
                                                        notfoundtext="No se encontró el almacén."
                                                        disabled={loading}
                                                    />
                                                   </FormItem>
                                                )}
                                            />
                                            {/* Descripcion */}
                                            <FormItem>
                                                <FormLabel>Descripción</FormLabel>
                                                <Controller
                                                    name={`detalles.${index}.descripcion`}
                                                    control={form.control}
                                                    render={({ field }) => <FormControl><input {...field} value={field.value ?? ''} placeholder="Descripción..." className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm" /></FormControl>}
                                                />
                                            </FormItem>
                                       </div>
                                    </TableCell>
                                </TableRow>
                                <TableRow>
                                    <TableCell className="pl-8 py-4">
                                        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
                                            <FormItem>
                                                <FormLabel>Cantidad</FormLabel>
                                                <Controller
                                                    name={`detalles.${index}.cantidad`}
                                                    control={form.control}
                                                    render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />}
                                                />
                                            </FormItem>
                                            <FormItem>
                                                <FormLabel>Unitario</FormLabel>
                                                <Controller
                                                    name={`detalles.${index}.unitario`}
                                                    control={form.control}
                                                    render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />}
                                                />
                                            </FormItem>
                                            <FormItem>
                                                <FormLabel>Tasa IVA</FormLabel>
                                                <Controller
                                                    name={`detalles.${index}.tasaIva`}
                                                    control={form.control}
                                                    render={({ field }) => (
                                                        <Select onValueChange={(v) => field.onChange(Number(v))} defaultValue={String(field.value)}>
                                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                                            <SelectContent>
                                                                {[0, 2.5, 10.5, 21, 27].map(t => <SelectItem key={t} value={String(t)}>{t}%</SelectItem>)}
                                                            </SelectContent>
                                                        </Select>
                                                    )}
                                                />
                                            </FormItem>
                                            <FormItem>
                                                <FormLabel>Exento</FormLabel>
                                                <Controller
                                                    name={`detalles.${index}.exento`}
                                                    control={form.control}
                                                    render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />}
                                                />
                                            </FormItem>
                                            <div className="text-right font-medium">
                                                <p className="text-sm text-muted-foreground">Subtotal</p>
                                                <p className="font-bold text-lg">${subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right align-top pt-4">
                                        <Button type="button" variant="ghost" size="icon" onClick={() => removeDetalle(index)} disabled={detalleFields.length <= 1}>
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                                </React.Fragment>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
                <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendDetalle({ cantidad: 1, unitario: 0, tasaIva: 21, exento: 0, descripcion: "", cuenta: null })}>
                    <PlusCircle className="mr-2 h-4 w-4" /> Agregar Renglón
                </Button>
             </CardContent>
          </Card>
          
           {/* Retenciones y Totales */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Retenciones Sufridas</CardTitle>
                    </CardHeader>
                    <CardContent>
                         <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Retención</TableHead>
                                    <TableHead className="text-right">Importe</TableHead>
                                    <TableHead><span className="sr-only">Acción</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {retencionFields.map((field, index) => (
                                    <TableRow key={field.id}>
                                        <TableCell>
                                            <FormField
                                                control={form.control}
                                                name={`retenciones.${index}.retencion`}
                                                render={({ field, fieldState }) => (
                                                    <FormItem>
                                                        <Select
                                                          onValueChange={(id) => {
                                                            const selected = retenciones.find(p => p.id === id);
                                                            field.onChange(selected ? {id: selected.id!, nombre: selected.nombre, codigo: selected.codigo } : undefined)
                                                          }}
                                                          value={field.value?.id}
                                                          disabled={loading}
                                                        >
                                                            <FormControl>
                                                                <SelectTrigger className={cn({"border-destructive": fieldState.invalid})}>
                                                                    <SelectValue placeholder="Retención..." />
                                                                </SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                {retenciones.map(p => <SelectItem key={p.id} value={p.id!}>{p.codigo} - {p.nombre}</SelectItem>)}
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <Controller
                                                name={`retenciones.${index}.importe`}
                                                control={form.control}
                                                render={({ field }) => <CurrencyInput value={field.value} onChange={field.onChange} />}
                                            />
                                        </TableCell>
                                         <TableCell>
                                            <Button type="button" variant="ghost" size="icon" onClick={() => removeRetencion(index)}>
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                         </Table>
                        <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => appendRetencion({ importe: 0, retencion: undefined })}>
                             <PlusCircle className="mr-2 h-4 w-4" /> Agregar Retención
                        </Button>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>Totales del Comprobante</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex justify-between items-center font-medium">
                            <FormLabel>Total Gravado:</FormLabel>
                            <span>${totalGravado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center font-medium">
                            <FormLabel>Total Exento:</FormLabel>
                            <span>${totalExento.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center font-medium">
                            <FormLabel>Total IVA:</FormLabel>
                            <span>${totalIva.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center font-medium text-destructive">
                            <FormLabel>Total Retenciones:</FormLabel>
                            <span>-${totalRetenciones.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <div className="flex justify-between items-center font-bold text-lg border-t pt-4 mt-4">
                            <FormLabel>TOTAL:</FormLabel>
                            <span>${totalComprobante.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                    </CardContent>
                     <CardFooter>
                        <Button type="submit" className="w-full" loading={isSaving || loading} disabled={!activeEjercicio}>Guardar Comprobante</Button>
                     </CardFooter>
                </Card>
            </div>
             <FormMessage className="text-center" />
        </form>
      </Form>
    </div>
  );
}

    

    
