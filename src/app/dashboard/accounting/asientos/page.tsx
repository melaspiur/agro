
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  writeBatch,
  query,
  where,
  orderBy,
  documentId,
} from "firebase/firestore";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown, Pencil, Trash2, Eye } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { AsientoContableFormDialog, ComprobanteContable, DetalleAsiento } from "@/components/asiento-contable-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type ComprobanteConBalance = ComprobanteContable & { isBalanced: boolean };

export default function AsientosPage() {
  const [asientos, setAsientos] = useState<ComprobanteConBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedAsiento, setSelectedAsiento] = useState<ComprobanteContable | null>(null);
  const [asientoToDelete, setAsientoToDelete] = useState<ComprobanteContable | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchAsientos = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const q = query(collection(db, "ComprobanteContable"), orderBy("fecha", "desc"));
      const [asientosSnapshot, detallesSnapshot] = await Promise.all([
        getDocs(q),
        getDocs(collection(db, "DetalleAsiento"))
      ]);

      const detallesPorAsiento = new Map<string, { debe: number, haber: number }>();
      detallesSnapshot.forEach(doc => {
        const detalle = doc.data() as DetalleAsiento & { comprobanteContableId: string };
        const balance = detallesPorAsiento.get(detalle.comprobanteContableId) || { debe: 0, haber: 0 };
        balance.debe += detalle.debe;
        balance.haber += detalle.haber;
        detallesPorAsiento.set(detalle.comprobanteContableId, balance);
      });

      const asientosList = asientosSnapshot.docs.map(doc => {
        const balance = detallesPorAsiento.get(doc.id) || { debe: 0, haber: 0 };
        const isBalanced = Math.abs(balance.debe - balance.haber) < 0.01;
        return {
          id: doc.id,
          ...doc.data(),
          fecha: doc.data().fecha.toDate(),
          isBalanced: isBalanced,
        } as ComprobanteConBalance
      });
      setAsientos(asientosList);
    } catch (error: any) {
      console.error("Error fetching asientos: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los asientos. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    if (company) {
      fetchAsientos();
    }
  }, [company, fetchAsientos]);

  const handleAddAsiento = () => {
    setSelectedAsiento(null);
    setIsReadOnly(false);
    setIsDialogOpen(true);
  };
  
  const handleViewAsiento = (asiento: ComprobanteContable) => {
    setSelectedAsiento(asiento);
    setIsReadOnly(true);
    setIsDialogOpen(true);
  };

  const handleEditAsiento = (asiento: ComprobanteContable) => {
    if (asiento.tipo !== 'Manual') {
        toast({ title: "Acción no permitida", description: "Solo se pueden editar asientos de tipo 'Manual'.", variant: "destructive" });
        return;
    }
    setSelectedAsiento(asiento);
    setIsReadOnly(false);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (asiento: ComprobanteContable) => {
     if (asiento.tipo !== 'Manual') {
        toast({ title: "Acción no permitida", description: "Solo se pueden eliminar asientos de tipo 'Manual'.", variant: "destructive" });
        return;
    }
    setAsientoToDelete(asiento);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteAsiento = async () => {
    if (asientoToDelete && asientoToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            const batch = writeBatch(db);
            const detallesQuery = query(collection(db, "DetalleAsiento"), where("comprobanteContableId", "==", asientoToDelete.id));
            const detallesSnap = await getDocs(detallesQuery);
            detallesSnap.forEach(doc => batch.delete(doc.ref));

            const asientoRef = doc(db, "ComprobanteContable", asientoToDelete.id);
            batch.delete(asientoRef);
            
            await batch.commit();

            toast({
                title: "Éxito",
                description: `El asiento N° ${asientoToDelete.numero} ha sido eliminado.`,
            });
            await fetchAsientos();
        } catch (error) {
            console.error("Error deleting asiento: ", error);
            toast({ title: "Error", description: "No se pudo eliminar el asiento.", variant: "destructive" });
        } finally {
            setAsientoToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveAsiento = async (data: Omit<ComprobanteContable, 'id' | 'fecha'> & { fecha: Date, detalles: DetalleAsiento[] }) => {
    if (!company) return false;
    setIsSaving(true);
    const { db } = getFirebaseInstances(company);
    const { detalles, ...comprobanteData } = data;

    try {
        const batch = writeBatch(db);
        let asientoRef;

        if (selectedAsiento && selectedAsiento.id) {
            // Update
            asientoRef = doc(db, "ComprobanteContable", selectedAsiento.id);
            batch.update(asientoRef, { ...comprobanteData, tipo: 'Manual' });

            // Delete old details
            const detallesQuery = query(collection(db, "DetalleAsiento"), where("comprobanteContableId", "==", selectedAsiento.id));
            const oldDetallesSnap = await getDocs(detallesQuery);
            oldDetallesSnap.forEach(doc => batch.delete(doc.ref));

        } else {
            // Create
            asientoRef = doc(collection(db, "ComprobanteContable"));
            batch.set(asientoRef, { ...comprobanteData, tipo: 'Manual' });
            
            // Update last receipt number
            const configDocRef = doc(db, "configuracion", "numeracion");
            batch.update(configDocRef, { ultimoAsientoContable: comprobanteData.numero });
        }

        // Add new details
        detalles.forEach(detalle => {
            const detalleRef = doc(collection(db, "DetalleAsiento"));
            batch.set(detalleRef, {
                ...detalle,
                comprobanteContableId: asientoRef.id,
            });
        });

        await batch.commit();
        toast({
            title: "Éxito",
            description: `El asiento contable ha sido guardado.`,
        });
        await fetchAsientos();
        return true; // Indicate success
    } catch (error) {
      console.error("Error saving asiento: ", error);
       toast({ title: "Error", description: "No se pudo guardar el asiento.", variant: "destructive" });
       return false; // Indicate failure
    } finally {
        setIsSaving(false);
    }
  };
  
  const filteredAsientos = asientos.filter(asiento =>
    asiento.descripcion.toLowerCase().includes(searchTerm.toLowerCase()) ||
    asiento.periodo.includes(searchTerm) ||
    String(asiento.numero).includes(searchTerm)
  );

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Asientos Contables</h1>
          <p className="text-muted-foreground">Gestiona tus asientos aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button variant="outline" disabled>
                <FileText className="mr-2 h-4 w-4" />
                Exportar
            </Button>
            <Button onClick={handleAddAsiento}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Asiento Manual
            </Button>
        </div>
      </div>
       <div className="w-full max-w-sm">
            <Input
            placeholder="Buscar por período, número o descripción..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            />
        </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Número</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={5}><Loader /></TableCell>
                </TableRow>
            ) : filteredAsientos.length > 0 ? (
              filteredAsientos.map((asiento) => (
                <TableRow key={asiento.id} className={cn(!asiento.isBalanced && "bg-destructive/10")}>
                  <TableCell>{format(asiento.fecha, 'dd/MM/yyyy')}</TableCell>
                  <TableCell className="font-mono">{String(asiento.numero).padStart(8, '0')}</TableCell>
                  <TableCell>{asiento.tipo}</TableCell>
                  <TableCell>{asiento.descripcion}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                         <DropdownMenuItem onClick={() => handleViewAsiento(asiento)}>
                          <Eye className="mr-2 h-4 w-4" /> Consultar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleEditAsiento(asiento)} disabled={asiento.tipo !== 'Manual'}>
                          <Pencil className="mr-2 h-4 w-4" /> Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(asiento)} className="text-destructive focus:text-destructive" disabled={asiento.tipo !== 'Manual'}>
                          <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={5} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron asientos</h3>
                            <p className="text-muted-foreground">{searchTerm ? "Intenta con otro término de búsqueda." : "Puedes empezar creando uno nuevo."}</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <AsientoContableFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveAsiento}
        asiento={selectedAsiento}
        isSaving={isSaving}
        readOnly={isReadOnly}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el asiento N° {asientoToDelete?.numero} y todos sus detalles.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAsiento} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
