
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { doc, getDoc, setDoc, Timestamp } from "firebase/firestore";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CalendarIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format, parse } from "date-fns";
import { cn } from "@/lib/utils";

const CONFIG_DOC_ID = "datosEmpresa";

const formSchema = z.object({
  nombre: z.string().min(1, "El nombre es requerido."),
  cuit: z.string().regex(/^\d{11}$/, "El CUIT debe tener 11 dígitos."),
  domicilio: z.string().min(1, "El domicilio es requerido."),
  localidad: z.string().min(1, "La localidad es requerida."),
  provincia: z.string().min(1, "La provincia es requerida."),
  condicionIva: z.string().min(1, "Debe seleccionar una condición de IVA."),
  ingresosBrutos: z.string().min(1, "El número de Ingresos Brutos es requerido."),
  fechaInicioActividades: z.date({ required_error: "La fecha es requerida." }),
});

type FormData = z.infer<typeof formSchema>;

const provincias = ["Buenos Aires", "CABA", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes", "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza", "Misiones", "Neuquén", "Río Negro", "Salta", "San Juan", "San Luis", "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tierra del Fuego", "Tucumán"];
const condicionesIva = ["Responsable Inscripto", "Monotributista", "Exento", "Consumidor Final"];

export default function DatosEmpresaPage() {
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [manualDateInput, setManualDateInput] = useState('');

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
  });

  const fetchDatosEmpresa = useCallback(async () => {
    if (!company) return;
    setLoading(true);
    try {
      const { db } = getFirebaseInstances(company);
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      const docSnap = await getDoc(configDocRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        const serverDate = (data.fechaInicioActividades as Timestamp)?.toDate();
        form.reset({
            ...data,
            fechaInicioActividades: serverDate,
        });
        if (serverDate) {
            setManualDateInput(format(serverDate, "dd/MM/yyyy"));
        }
      }
    } catch (error) {
      console.error("Error fetching company data: ", error);
      toast({
        title: "Error de Carga",
        description: "No se pudieron cargar los datos de la empresa.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast, form]);

  useEffect(() => {
    fetchDatosEmpresa();
  }, [fetchDatosEmpresa]);

  const onSubmit = async (data: FormData) => {
    if (!company) return;
    setIsSaving(true);
    try {
      const { db } = getFirebaseInstances(company);
      const configDocRef = doc(db, "configuracion", CONFIG_DOC_ID);
      await setDoc(configDocRef, data, { merge: true });

      toast({
        title: "Éxito",
        description: "Los datos de la empresa han sido actualizados.",
      });
    } catch (error) {
      console.error("Error saving company data: ", error);
      toast({
        title: "Error al Guardar",
        description: "No se pudieron guardar los cambios.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    setManualDateInput(rawValue);
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 8) {
      const parsedDate = parse(numbersOnly, "ddMMyyyy", new Date());
      if (!isNaN(parsedDate.getTime())) {
        form.setValue("fechaInicioActividades", parsedDate, { shouldValidate: true });
        setManualDateInput(format(parsedDate, "dd/MM/yyyy"));
      }
    }
  };

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      form.setValue("fechaInicioActividades", date, { shouldValidate: true });
      setManualDateInput(format(date, "dd/MM/yyyy"));
    }
    setIsCalendarOpen(false);
  };
  
   const watchFecha = form.watch("fechaInicioActividades");
    useEffect(() => {
        if (watchFecha && !isCalendarOpen) {
            setManualDateInput(format(watchFecha, "dd/MM/yyyy"));
        }
    }, [watchFecha, isCalendarOpen]);

  if (loading) {
    return <Loader />;
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Datos de la Empresa</h1>
          <p className="text-muted-foreground">
            Administra la información fiscal y de contacto de tu empresa.
          </p>
        </div>
      </div>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <Card>
            <CardHeader>
            <CardTitle>Información General y Fiscal</CardTitle>
            <CardDescription>
                Esta información aparecerá en los membretes de los informes y otros documentos.
            </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FormField control={form.control} name="nombre" render={({ field }) => (<FormItem><FormLabel>Nombre / Razón Social</FormLabel><FormControl><Input placeholder="El nombre de tu empresa" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="cuit" render={({ field }) => (<FormItem><FormLabel>CUIT</FormLabel><FormControl><Input placeholder="30123456789" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="domicilio" render={({ field }) => (<FormItem><FormLabel>Domicilio</FormLabel><FormControl><Input placeholder="Calle Falsa 123" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="localidad" render={({ field }) => (<FormItem><FormLabel>Localidad</FormLabel><FormControl><Input placeholder="Tu ciudad" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="provincia" render={({ field }) => (<FormItem><FormLabel>Provincia</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecciona una provincia" /></SelectTrigger></FormControl><SelectContent>{provincias.map(p => (<SelectItem key={p} value={p}>{p}</SelectItem>))}</SelectContent></Select><FormMessage /></FormItem>)}/>
                <FormField control={form.control} name="condicionIva" render={({ field }) => (<FormItem><FormLabel>Condición frente al IVA</FormLabel><Select onValueChange={field.onChange} defaultValue={field.value}><FormControl><SelectTrigger><SelectValue placeholder="Selecciona una condición" /></SelectTrigger></FormControl><SelectContent>{condicionesIva.map(c => (<SelectItem key={c} value={c}>{c}</SelectItem>))}</SelectContent></Select><FormMessage /></FormItem>)}/>
                <FormField control={form.control} name="ingresosBrutos" render={({ field }) => (<FormItem><FormLabel>N° Ingresos Brutos</FormLabel><FormControl><Input placeholder="Ej: 901-123456-7" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="fechaInicioActividades" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Inicio de Actividades</FormLabel><Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}><div className="relative flex items-center"><FormControl><Input placeholder="dd/MM/yyyy" value={manualDateInput} onChange={handleManualDateChange} /></FormControl><PopoverTrigger asChild><Button variant={"outline"} className="absolute right-0 h-full rounded-l-none border-l"><CalendarIcon className="h-4 w-4" /></Button></PopoverTrigger></div><PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={field.value} onSelect={handleDateSelect} disabled={(date) => date > new Date() || date < new Date("1900-01-01")} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
            </CardContent>
            <CardFooter>
            <Button type="submit" loading={isSaving}>
                Guardar Cambios
            </Button>
            </CardFooter>
        </Card>
      </form>
    </Form>
    </div>
  );
}
