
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
  FormDescription,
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
import { Checkbox } from "@/components/ui/checkbox";
import { Timestamp } from "firebase/firestore";

const baseSchema = z.object({
  numero: z.coerce
    .number()
    .int({ message: "El número debe ser un entero." })
    .min(1, { message: "El número de ejercicio debe ser como mínimo 1." })
    .max(200, { message: "El número de ejercicio no puede ser mayor a 200." }),
  activado: z.boolean().default(false),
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
      activado: false,
      fechaInicio: undefined,
      fechaCierre: undefined,
    },
  });
  
  // State to hold the manual input value
  const [manualDateInput, setManualDateInput] = useState<{ inicio: string; cierre: string }>({ inicio: '', cierre: '' });

  useEffect(() => {
    if (open) {
      const defaultValues = ejercicio || {
        numero: '' as any,
        activado: false,
        fechaInicio: undefined,
        fechaCierre: undefined,
      };
      form.reset({
        ...defaultValues,
        fechaInicio: defaultValues.fechaInicio ? (defaultValues.fechaInicio instanceof Timestamp ? defaultValues.fechaInicio.toDate() : defaultValues.fechaInicio) : undefined,
        fechaCierre: defaultValues.fechaCierre ? (defaultValues.fechaCierre instanceof Timestamp ? defaultValues.fechaCierre.toDate() : defaultValues.fechaCierre) : undefined,
      });
      
      setManualDateInput({
        inicio: ejercicio?.fechaInicio ? format(ejercicio.fechaInicio instanceof Timestamp ? ejercicio.fechaInicio.toDate() : ejercicio.fechaInicio, "dd/MM/yyyy") : '',
        cierre: ejercicio?.fechaCierre ? format(ejercicio.fechaCierre instanceof Timestamp ? ejercicio.fechaCierre.toDate() : ejercicio.fechaCierre, "dd/MM/yyyy") : '',
      });
    }
  }, [open, ejercicio, form]);
  
  const handleManualDateChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    fieldName: "fechaInicio" | "fechaCierre",
    manualFieldName: "inicio" | "cierre"
  ) => {
    const rawValue = e.target.value;
    setManualDateInput(prev => ({ ...prev, [manualFieldName]: rawValue }));

    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 8) {
      const parsedDate = parse(numbersOnly, "ddMMyyyy", new Date());
      if (!isNaN(parsedDate.getTime())) {
        form.setValue(fieldName, parsedDate, { shouldValidate: true });
         setManualDateInput(prev => ({ ...prev, [manualFieldName]: format(parsedDate, "dd/MM/yyyy") }));
      }
    }
  };
  
  const handleDateSelect = (
    date: Date | undefined,
    fieldName: "fechaInicio" | "fechaCierre",
    manualFieldName: "inicio" | "cierre"
  ) => {
     if (date) {
        form.setValue(fieldName, date, { shouldValidate: true });
        setManualDateInput(prev => ({...prev, [manualFieldName]: format(date, "dd/MM/yyyy")}));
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
                name="activado"
                render={({ field }) => (
                    <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-3">
                    <FormControl>
                        <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                        <FormLabel>
                        Activado
                        </FormLabel>
                         <FormDescription className="text-xs">
                           Indica si el ejercicio está activo.
                        </FormDescription>
                    </div>
                    </FormItem>
                )}
                />
            <FormField
              control={form.control}
              name="fechaInicio"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Fecha de Inicio</FormLabel>
                  <Popover>
                    <div className="relative flex items-center">
                        <FormControl>
                             <Input
                                placeholder="dd/MM/yyyy"
                                value={manualDateInput.inicio}
                                onChange={(e) => handleManualDateChange(e, "fechaInicio", "inicio")}
                              />
                        </FormControl>
                        <PopoverTrigger asChild>
                            <Button
                                variant={"outline"}
                                className={cn(
                                "absolute right-0 h-full rounded-l-none border-l",
                                !field.value && "text-muted-foreground"
                                )}
                            >
                                <CalendarIcon className="h-4 w-4" />
                            </Button>
                        </PopoverTrigger>
                    </div>
                    <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={(date) => handleDateSelect(date, "fechaInicio", "inicio")}
                            disabled={(date) =>
                                date > new Date() || date < new Date("1900-01-01")
                            }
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
              name="fechaCierre"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Fecha de Cierre</FormLabel>
                    <Popover>
                        <div className="relative flex items-center">
                            <FormControl>
                                <Input
                                    placeholder="dd/MM/yyyy"
                                    value={manualDateInput.cierre}
                                    onChange={(e) => handleManualDateChange(e, "fechaCierre", "cierre")}
                                />
                            </FormControl>
                            <PopoverTrigger asChild>
                                <Button
                                    variant={"outline"}
                                    className={cn(
                                    "absolute right-0 h-full rounded-l-none border-l",
                                    !field.value && "text-muted-foreground"
                                    )}
                                >
                                    <CalendarIcon className="h-4 w-4" />
                                </Button>
                            </PopoverTrigger>
                        </div>
                        <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                            mode="single"
                            selected={field.value}
                            onSelect={(date) => handleDateSelect(date, "fechaCierre", "cierre")}
                            disabled={(date) =>
                                date < (form.getValues("fechaInicio") || new Date("1900-01-01"))
                            }
                            initialFocus
                            />
                        </PopoverContent>
                    </Popover>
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
