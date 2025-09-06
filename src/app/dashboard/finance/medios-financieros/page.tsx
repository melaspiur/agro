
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
  getCountFromServer,
} from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { MedioFinancieroFormDialog, MedioFinanciero } from "@/components/medio-financiero-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialMediosFinancieros } from "@/lib/seed-data-medios-financieros";
import { useCompany } from "@/context/company-context";


export default function MediosFinancierosPage() {
  const [medios, setMedios] = useState<MedioFinanciero[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedMedio, setSelectedMedio] = useState<MedioFinanciero | null>(null);
  const [medioToDelete, setMedioToDelete] = useState<MedioFinanciero | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchMedios = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const mediosCollection = collection(db, "mediosFinancieros");
      const mediosSnapshot = await getDocs(mediosCollection);
      const mediosList = mediosSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero));
      setMedios(mediosList);
    } catch (error: any) {
      console.error("Error fetching medios financieros: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los medios financieros. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);
  
  const seedDatabase = useCallback(async () => {
    if (seeding || !company) return;
    const { db } = getFirebaseInstances(company);
    setSeeding(true);
  
    try {
      const mediosCollection = collection(db, "mediosFinancieros");
      const snapshot = await getCountFromServer(mediosCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialMediosFinancieros.forEach((medio) => {
          const docRef = doc(collection(db, "mediosFinancieros"));
          batch.set(docRef, medio);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "Los medios financieros iniciales han sido cargados.",
        });
        await fetchMedios(); 
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la lista de medios financieros. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchMedios, toast]);

  useEffect(() => {
    fetchMedios();
  }, [fetchMedios]);

  const handleAddMedio = () => {
    setSelectedMedio(null);
    setIsDialogOpen(true);
  };

  const handleEditMedio = (medio: MedioFinanciero) => {
    setSelectedMedio(medio);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (medio: MedioFinanciero) => {
    setMedioToDelete(medio);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteMedio = async () => {
    if (medioToDelete && medioToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "mediosFinancieros", medioToDelete.id));
            toast({
                title: "Éxito",
                description: `El medio financiero "${medioToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchMedios();
        } catch (error) {
            console.error("Error deleting medio financiero: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el medio financiero.",
                variant: "destructive",
            });
        } finally {
            setMedioToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveMedio = async (medioData: Omit<MedioFinanciero, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedMedio && selectedMedio.id) {
        const medioDoc = doc(db, "mediosFinancieros", selectedMedio.id);
        await updateDoc(medioDoc, { ...medioData });
        toast({
            title: "Éxito",
            description: `El medio financiero "${medioData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "mediosFinancieros"), medioData);
         toast({
            title: "Éxito",
            description: `El medio financiero "${medioData.nombre}" ha sido creado.`,
        });
      }
      await fetchMedios();
    } catch (error) {
      console.error("Error saving medio financiero: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el medio financiero.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Medios Financieros", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Tipo', 'Cuenta Contable']],
      body: sortedMedios.map(m => [
        m.codigo,
        m.nombre,
        m.tipo,
        m.cuentaContable,
      ]),
      startY: 20,
    });
    doc.save('medios-financieros.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedMedios.map(m => ({
        'Código': m.codigo,
        'Nombre': m.nombre,
        'Tipo': m.tipo,
        'Cuenta Contable': m.cuentaContable,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Medios Financieros');
    XLSX.writeFile(workbook, 'medios-financieros.xlsx');
  };
  
  const sortedMedios = [...medios].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Medios Financieros</h1>
          <p className="text-muted-foreground">Gestiona tus medios financieros aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={medios.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={medios.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddMedio}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Medio
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Cuenta Contable</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={5}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedMedios.length > 0 ? (
              sortedMedios.map((medio) => (
                <TableRow key={medio.id}>
                  <TableCell className="font-medium">{medio.codigo}</TableCell>
                  <TableCell>{medio.nombre}</TableCell>
                  <TableCell>{medio.tipo}</TableCell>
                  <TableCell>{medio.cuentaContable}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditMedio(medio)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(medio)} className="text-destructive focus:text-destructive">
                          Eliminar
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
                            <h3 className="text-lg font-semibold">No se encontraron medios financieros</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                            <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Medios Iniciales
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <MedioFinancieroFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveMedio}
        medio={selectedMedio}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el medio financiero "{medioToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteMedio} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
