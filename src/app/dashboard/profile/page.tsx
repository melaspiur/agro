"use client";

import { useState } from "react";
import { useAuth } from "@/context/auth-context";
import { updateProfile } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export default function ProfilePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [photoURL, setPhotoURL] = useState(user?.photoURL || "");
  const [loading, setLoading] = useState(false);

  // A simple way to get initials from the name
  const getInitials = (name: string) => {
    const names = name.split(' ');
    if (names.length > 1) {
      return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase();
    }
    return name ? name.substring(0, 2).toUpperCase() : 'U';
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!user) {
      toast({
        title: "Error",
        description: "No has iniciado sesión.",
        variant: "destructive",
      });
      setLoading(false);
      return;
    }

    try {
      await updateProfile(user, {
        displayName,
        // photoURL will be handled separately if we add file uploads
      });
      toast({
        title: "Éxito",
        description: "Tu perfil ha sido actualizado.",
      });
    } catch (error) {
      console.error("Profile update error:", error);
      toast({
        title: "Error",
        description: "No se pudo actualizar tu perfil.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };
  
  // TODO: Add file upload logic for photoURL

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-2xl font-semibold">Perfil de Usuario</h1>
      <Card>
        <CardHeader>
          <CardTitle>Edita tu perfil</CardTitle>
          <CardDescription>Actualiza tu información personal.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleProfileUpdate} className="space-y-6">
            <div className="flex items-center gap-4">
                <Avatar className="h-20 w-20">
                    <AvatarImage src={photoURL} alt={displayName} />
                    <AvatarFallback>{getInitials(displayName || user?.email || '')}</AvatarFallback>
                </Avatar>
                <div>
                  <Label htmlFor="picture">Foto de perfil</Label>
                  <Input id="picture" type="file" disabled className="mt-1"/>
                  <p className="text-xs text-muted-foreground mt-1">La subida de archivos no está implementada todavía.</p>
                </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="displayName">Nombre y Apellido</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ej: Juan Pérez"
              />
            </div>
            
            <Button type="submit" loading={loading}>
              Guardar Cambios
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
