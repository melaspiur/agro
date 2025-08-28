"use client";

import { useState } from "react";
import { useAuth } from "@/context/auth-context";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean, onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const { company } = useCompany();
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError("Las nuevas contraseñas no coinciden.");
      return;
    }
    if (!user) {
      setError("No has iniciado sesión.");
      return;
    }
     if (!user.email) {
      setError("No se pudo encontrar el correo del usuario.");
      return;
    }
     if (!company) {
      setError("No se ha seleccionado una empresa.");
      return;
    }

    setLoading(true);

    try {
      const { auth } = getFirebaseInstances(company.id);
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      // Re-authenticate with the specific auth instance for the company
      const userCredential = await reauthenticateWithCredential(user, credential);
      await updatePassword(userCredential.user, newPassword);

      toast({
        title: "Éxito",
        description: "Tu contraseña ha sido actualizada.",
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onOpenChange(false); // Close dialog on success

    } catch (error: any) {
      console.error("Password update error:", error);
      if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        setError("La contraseña actual es incorrecta.");
      } else {
        setError("Ocurrió un error al cambiar la contraseña.");
      }
    } finally {
      setLoading(false);
    }
  };
  
  const resetForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setError(null);
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
       resetForm();
    }
    onOpenChange(isOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Cambiar tu contraseña</DialogTitle>
                <DialogDescription>
                    Ingresa tu contraseña actual y la nueva para actualizarla.
                </DialogDescription>
            </DialogHeader>
             <form onSubmit={handleChangePassword}>
                <div className="space-y-4 py-4">
                    {error && (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Error</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="current-password-dialog">Contraseña Actual</Label>
                        <Input
                            id="current-password-dialog"
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            required
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="new-password-dialog">Nueva Contraseña</Label>
                        <Input
                            id="new-password-dialog"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            required
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="confirm-password-dialog">Confirmar Nueva Contraseña</Label>
                        <Input
                            id="confirm-password-dialog"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="submit" loading={loading}>
                        Actualizar Contraseña
                    </Button>
                </DialogFooter>
            </form>
        </DialogContent>
    </Dialog>
  );
}
