"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Info } from "lucide-react";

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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

const formSchema = z.object({
  email: z.string().email({ message: "Dirección de correo electrónico inválida." }),
  password: z.string().min(6, { message: "La contraseña debe tener al menos 6 caracteres." }),
});

interface LoginFormProps {
    onLoginSuccess?: () => void;
}

export function LoginForm({ onLoginSuccess }: LoginFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(false);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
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
    try {
      const { auth } = getFirebaseInstances(company);
      await signInWithEmailAndPassword(auth, values.email, values.password);
      
      if(onLoginSuccess) {
          onLoginSuccess();
      } else {
        router.refresh(); 
        router.push("/dashboard");
      }

    } catch (error: any) {
      console.error("Login error:", error);
      let errorMessage = "Ocurrió un error inesperado. Por favor, inténtalo de nuevo.";
      if (error.code === "auth/user-not-found" || error.code === "auth/wrong-password" || error.code === "auth/invalid-credential") {
        errorMessage = "Correo electrónico o contraseña no válidos. Por favor, inténtalo de nuevo.";
      }
      toast({
        title: "Error al Iniciar Sesión",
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
        <CardTitle>Bienvenido a {company?.name}</CardTitle>
        <CardDescription>Ingresa tus credenciales para acceder a tu cuenta.</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <CardContent className="space-y-4">
            {company?.cuit === '20222222223' && (
              <Alert>
                <Info className="h-4 w-4" />
                <AlertTitle>Datos de Ingreso</AlertTitle>
                <AlertDescription>
                  <p><strong>Correo:</strong> martin@laspiur.com.ar</p>
                  <p><strong>Contraseña:</strong> 222222</p>
                </AlertDescription>
              </Alert>
            )}
             {company?.cuit === '20165475535' && (
              <Alert>
                <Info className="h-4 w-4" />
                <AlertTitle>Datos de Administrador</AlertTitle>
                <AlertDescription>
                  <p><strong>Correo:</strong> admin@agromel.com</p>
                  <p><strong>Contraseña:</strong> admin123</p>
                </AlertDescription>
              </Alert>
            )}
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
          </CardContent>
          <CardFooter className="flex-col gap-4">
            <Button type="submit" className="w-full" loading={loading}>
              Iniciar Sesión
            </Button>
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}
