
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useEffect, useState } from "react";
import { format, parse } from "date-fns";
import { CalendarIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { CurrencyInput } from "./currency-input";
import { Timestamp } from "firebase/firestore";

const cotizacionSchema = z.object({
  fecha: z.date({
    required_error: "La fecha es requerida.",
  }),
  valor: z.coerce.number().min(0, "El valor no puede ser negativo."),
});

export type CotizacionDolar = z.infer<typeof cotizacionSchema> & { id?: string };

interface CotizacionDolarFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (cotizacion: Omit<CotizacionDolar, 'id'>) => Promise<void>;
  cotizacion: CotizacionDolar | null;
}

export function CotizacionDolarFormDialog({ open, onOpenChange, onSave, cotizacion }: CotizacionDolarFormDialogProps) {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [manualDateInput, setManualDateInput] = useState('');

  const form = useForm<z.infer<typeof cotizacionSchema>>({
    resolver: zodResolver(cotizacionSchema),
  });

  useEffect(() => {
    if (open) {
      const defaultValues = cotizacion ? {
          ...cotizacion,
          fecha: cotizacion.fecha instanceof Timestamp ? cotizacion.fecha.toDate() : cotizacion.fecha
      } : {
        fecha: new Date(),
        valor: 0,
      };
      form.reset(defaultValues);
      setManualDateInput(defaultValues.fecha ? format(defaultValues.fecha, "dd/MM/yyyy") : '');
    }
  }, [open, cotizacion, form]);

  function onSubmit(values: z.infer<typeof cotizacionSchema>) {
    onSave(values);
  }

  const handleManualDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    setManualDateInput(rawValue);
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 8) {
      const parsedDate = parse(numbersOnly, "ddMMyyyy", new Date());
      if (!isNaN(parsedDate.getTime())) {
        form.setValue("fecha", parsedDate, { shouldValidate: true });
        setManualDateInput(format(parsedDate, "dd/MM/yyyy"));
      }
    }
  };

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      form.setValue("fecha", date, { shouldValidate: true });
      setManualDateInput(format(date, "dd/MM/yyyy"));
    }
    setIsCalendarOpen(false);
  };
  
   const watchFecha = form.watch("fecha");
    useEffect(() => {
        if (watchFecha && !isCalendarOpen) {
            setManualDateInput(format(watchFecha, "dd/MM/yyyy"));
        }
    }, [watchFecha, isCalendarOpen]);


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{cotizacion ? "Editar Cotización" : "Crear Nueva Cotización"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="fecha"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Fecha</FormLabel>
                   <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
                        <div className="relative flex items-center">
                            <FormControl>
                                <Input placeholder="dd/MM/yyyy" value={manualDateInput} onChange={handleManualDateChange} />
                            </FormControl>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className="absolute right-0 h-full rounded-l-none border-l">
                                    <CalendarIcon className="h-4 w-4" />
                                </Button>
                            </PopoverTrigger>
                        </div>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                                mode="single"
                                selected={field.value}
                                onSelect={handleDateSelect}
                                disabled={(date) => date > new Date() || date < new Date("1900-01-01")}
                                initialFocus
                            />
                        </PopoverContent>
                    </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="valor"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Valor Venta (BNA)</FormLabel>
                  <FormControl>
                    <CurrencyInput value={field.value ?? 0} onChange={field.onChange} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button type="submit">Guardar</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
