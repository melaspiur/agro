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

const baseSchema = z.object({
  numero: z.coerce
    .number()
    .int({ message: "El número debe ser un entero." })
    .min(1, { message: "El número de ejercicio debe ser como mínimo 1." })
    .max(200, { message: "El número de ejercicio no puede ser mayor a 200." }),
  fechaInicio: z.date({
    required_error: "La fecha de inicio es requerida.",
  }),
  fechaCierre: z.date({
    required_error: "La fecha de cierre es requerida.",
  }),
});

// Schema for form validation including cross-field validation
const ejercicioSchema = baseSchema.refine((data) => data.fechaCierre > data.fechaInicio, {
  message: "La fecha de cierre debe ser posterior a la fecha de inicio.",
  path: ["fechaCierre"], // Set the error on the fechaCierre field
});


export type Ejercicio = z.infer<typeof baseSchema> & { id?: string };

interface EjercicioFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (ejercicio: Omit<Ejercicio, 'id'>) => Promise<void>;
  ejercicio: Ejercicio | null;
  existingNumbers: number[];
}

export function EjercicioFormDialog({ open, onOpenChange, onSave, ejercicio, existingNumbers }: EjercicioFormDialogProps) {
  
  // Add unique number validation to the schema
  const formSchemaWithUniqueNumber = ejercicioSchema.refine(
    (data) => {
      // If we are editing, the number can be the same as the current ejercicio's number
      if (ejercicio && ejercicio.numero === data.numero) {
        return true;
      }
      // Otherwise, it must not be in the list of existing numbers
      return !existingNumbers.includes(data.numero);
    },
    {
      message: "Este número de ejercicio ya existe.",
      path: ["numero"], 
    }
  );

  const form = useForm<z.infer<typeof formSchemaWithUniqueNumber>>({
    resolver: zodResolver(formSchemaWithUniqueNumber),
    defaultValues: ejercicio || {
      numero: undefined,
      fechaInicio: undefined,
      fechaCierre: undefined,
    },
  });

  const [fechaInicioInput, setFechaInicioInput] = useState("");
  const [fechaCierreInput, setFechaCierreInput] = useState("");

  useEffect(() => {
    if (open) {
      const defaultValues = ejercicio || {
        numero: '' as any,
        fechaInicio: undefined,
        fechaCierre: undefined,
      };
      form.reset(defaultValues);
      setFechaInicioInput(defaultValues.fechaInicio ? format(defaultValues.fechaInicio, "dd/MM/yyyy") : "");
      setFechaCierreInput(defaultValues.fechaCierre ? format(defaultValues.fechaCierre, "dd/MM/yyyy") : "");
    }
  }, [open, ejercicio, form]);

  const handleDateParse = (
    inputValue: string,
    fieldName: "fechaInicio" | "fechaCierre",
    setInputState: (value: string) => void
  ) => {
    // Try parsing ddMMyyyy
    let parsedDate = parse(inputValue, "ddMMyyyy", new Date());
    
    // If invalid, try parsing dd/MM/yyyy
    if (isNaN(parsedDate.getTime())) {
      parsedDate = parse(inputValue, "dd/MM/yyyy", new Date());
    }

    if (!isNaN(parsedDate.getTime())) {
      form.setValue(fieldName, parsedDate, { shouldValidate: true });
      setInputState(format(parsedDate, "dd/MM/yyyy"));
    } else {
        form.setValue(fieldName, undefined as any, { shouldValidate: true });
    }
  };

  function onSubmit(values: z.infer<typeof formSchemaWithUniqueNumber>) {
    onSave(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{ejercicio ? "Editar Ejercicio" : "Crear Nuevo Ejercicio"}</DialogTitle>
          <DialogDescription>
            {ejercicio ? "Modifica los detalles del ejercicio." : "Completa los detalles del nuevo ejercicio."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="numero"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Número de Ejercicio</FormLabel>
                  <FormControl>
                    <Input type="number" placeholder="1" {...field} value={field.value ?? ''} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="fechaInicio"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Fecha de Inicio</FormLabel>
                    <div className="relative">
                       <FormControl>
                          <Input
                            placeholder="dd/mm/aaaa"
                            value={fechaInicioInput}
                            onChange={(e) => setFechaInicioInput(e.target.value)}
                            onBlur={() => handleDateParse(fechaInicioInput, "fechaInicio", setFechaInicioInput)}
                             onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleDateParse(fechaInicioInput, "fechaInicio", setFechaInicioInput);
                                }
                            }}
                          />
                        </FormControl>
                        <Popover>
                            <PopoverTrigger asChild>
                                 <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7">
                                     <CalendarIcon className="h-4 w-4 opacity-50" />
                                 </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start" side="bottom">
                            <Calendar
                                mode="single"
                                selected={field.value}
                                onSelect={(date) => {
                                    if (date) {
                                        field.onChange(date);
                                        setFechaInicioInput(format(date, "dd/MM/yyyy"));
                                    }
                                }}
                                disabled={(date) =>
                                date > new Date() || date < new Date("1900-01-01")
                                }
                                initialFocus
                            />
                            </PopoverContent>
                        </Popover>
                    </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="fechaCierre"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Fecha de Cierre</FormLabel>
                   <div className="relative">
                       <FormControl>
                          <Input
                            placeholder="dd/mm/aaaa"
                            value={fechaCierreInput}
                            onChange={(e) => setFechaCierreInput(e.target.value)}
                            onBlur={() => handleDateParse(fechaCierreInput, "fechaCierre", setFechaCierreInput)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleDateParse(fechaCierreInput, "fechaCierre", setFechaCierreInput);
                                }
                            }}
                          />
                        </FormControl>
                        <Popover>
                            <PopoverTrigger asChild>
                                 <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7">
                                     <CalendarIcon className="h-4 w-4 opacity-50" />
                                 </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                    mode="single"
                                    selected={field.value}
                                    onSelect={(date) => {
                                        if (date) {
                                            field.onChange(date);
                                            setFechaCierreInput(format(date, "dd/MM/yyyy"));
                                        }
                                    }}
                                    disabled={(date) =>
                                    date < (form.getValues("fechaInicio") || new Date("1900-01-01"))
                                    }
                                    initialFocus
                                />
                            </PopoverContent>
                        </Popover>
                    </div>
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
