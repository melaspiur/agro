
"use client";

import { useState } from "react";
import { useAuth } from "@/context/auth-context";
import { updateProfile } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export function ProfileDialog({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(user?.displayName || "");
  const [photoURL, setPhotoURL] = useState(user?.photoURL || "");
  const [loading, setLoading] = useState(false);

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
      });
      toast({
        title: "Éxito",
        description: "Tu perfil ha sido actualizado.",
      });
      onOpenChange(false); // Close dialog on success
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edita tu perfil</DialogTitle>
          <DialogDescription>Actualiza tu información personal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleProfileUpdate} className="space-y-6 pt-4">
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
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" loading={loading}>
              Guardar Cambios
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
