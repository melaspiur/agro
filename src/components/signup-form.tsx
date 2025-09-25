
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";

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
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

const formSchema = z.object({
  email: z.string().email({ message: "Dirección de correo electrónico inválida." }),
  password: z.string().min(6, { message: "La contraseña debe tener al menos 6 caracteres." }),
  initialPassword: z.string().min(1, { message: "La contraseña inicial es requerida." }),
});

const INITIAL_PASSWORD_SECRET = "Carmen1963";

export function SignupForm() {
  const router = useRouter();
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
      initialPassword: "",
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
     if (!company) {
      toast({
        title: "Error de Configuración",
        description: "No se ha seleccionado ninguna empresa. Por favor, vuelve a la página de selección.",
        variant: "destructive",
      });
      return;
    }
    
    setLoading(true);

    if (values.initialPassword !== INITIAL_PASSWORD_SECRET) {
      toast({
        title: "Registro Fallido",
        description: "Contraseña inicial inválida.",
        variant: "destructive",
      });
      setLoading(false);
      return;
    }
    
    try {
      const { auth } = getFirebaseInstances(company);
      await createUserWithEmailAndPassword(auth, values.email, values.password);
      toast({
        title: "Cuenta Creada",
        description: `Te has registrado con éxito para ${company.name}. ¡Bienvenido!`,
      });
      router.refresh();
      router.push("/dashboard");
    } catch (error: any) {
      console.error("Signup error:", error);
       let errorMessage = "Ocurrió un error inesperado. Por favor, inténtalo de nuevo.";
      if (error.code === "auth/email-already-in-use") {
        errorMessage = `Este correo electrónico ya está registrado para ${company.name}. Por favor, inicia sesión.`;
      }
      toast({
        title: "Registro Fallido",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Crear una Cuenta para {company?.name}</CardTitle>
        <CardDescription>Ingresa tu correo electrónico y una contraseña para comenzar. Cada empresa tiene su propio sistema de usuarios.</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <CardContent className="space-y-4">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Correo Electrónico</FormLabel>
                  <FormControl>
                    <Input placeholder="nombre@ejemplo.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contraseña</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="••••••••" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="initialPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Contraseña Inicial</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="••••••••" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
          <CardFooter className="flex-col gap-4">
            <Button type="submit" className="w-full" loading={loading}>
              Registrarse
            </Button>
            <p className="text-sm text-muted-foreground">
              ¿Ya tienes una cuenta para {company?.name}?{" "}
              <Link href="/login" className="text-primary hover:underline">
                Iniciar Sesión
              </Link>
            </p>
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
