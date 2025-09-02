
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
import { EscalaProfesionalFormDialog, EscalaProfesional } from "@/components/escala-profesional-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialEscalaProfesional } from "@/lib/seed-data-escala-profesional";
import { useCompany } from "@/context/company-context";

export default function EscalaProfesionalPage() {
  const [escalas, setEscalas] = useState<EscalaProfesional[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedEscala, setSelectedEscala] = useState<EscalaProfesional | null>(null);
  const [escalaToDelete, setEscalaToDelete] = useState<EscalaProfesional | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchEscalas = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const escalasCollection = collection(db, "escalaProfesional");
      const escalasSnapshot = await getDocs(escalasCollection);
      const escalasList = escalasSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as EscalaProfesional));
      setEscalas(escalasList);
    } catch (error: any) {
      console.error("Error fetching escala profesional: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las escalas. Error: ${error.message}`,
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
      const escalasCollection = collection(db, "escalaProfesional");
      const snapshot = await getCountFromServer(escalasCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialEscalaProfesional.forEach((escala) => {
          const docRef = doc(collection(db, "escalaProfesional"));
          batch.set(docRef, escala);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "La tabla de escala profesional inicial ha sido cargada.",
        });
        await fetchEscalas();
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la tabla inicial. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchEscalas, toast]);

  useEffect(() => {
    fetchEscalas();
  }, [fetchEscalas]);

  const handleAddEscala = () => {
    setSelectedEscala(null);
    setIsDialogOpen(true);
  };

  const handleEditEscala = (escala: EscalaProfesional) => {
    setSelectedEscala(escala);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (escala: EscalaProfesional) => {
    setEscalaToDelete(escala);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteEscala = async () => {
    if (escalaToDelete && escalaToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "escalaProfesional", escalaToDelete.id));
            toast({
                title: "Éxito",
                description: `El tramo ha sido eliminado.`,
            });
            await fetchEscalas();
        } catch (error) {
            console.error("Error deleting escala: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el tramo.",
                variant: "destructive",
            });
        } finally {
            setEscalaToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveEscala = async (escalaData: Omit<EscalaProfesional, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedEscala && selectedEscala.id) {
        const escalaDoc = doc(db, "escalaProfesional", selectedEscala.id);
        await updateDoc(escalaDoc, { ...escalaData });
        toast({
            title: "Éxito",
            description: `El tramo ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "escalaProfesional"), escalaData);
         toast({
            title: "Éxito",
            description: `El tramo ha sido creado.`,
        });
      }
      await fetchEscalas();
    } catch (error) {
      console.error("Error saving escala: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el tramo.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Tabla de Escala Profesional de Ganancias", 14, 16);
    (doc as any).autoTable({
      head: [['Desde', 'Hasta', 'Base', 'Más (%)', 'S/ Excedente de']],
      body: sortedEscalas.map(r => [
        formatCurrency(r.importeDesde),
        formatCurrency(r.importeHasta),
        formatCurrency(r.base),
        r.porcentaje.toLocaleString('es-AR'),
        formatCurrency(r.excedente)
      ]),
      startY: 20,
    });
    doc.save('escala-profesional.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedEscalas.map(r => ({
        'Importe Desde': r.importeDesde,
        'Importe Hasta': r.importeHasta,
        'Base': r.base,
        'Mas Porcentaje': r.porcentaje,
        'Sobre Excedente de': r.excedente,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Escala Profesional');
    XLSX.writeFile(workbook, 'escala-profesional.xlsx');
  };
  
  const sortedEscalas = [...escalas].sort((a, b) => a.importeDesde - b.importeDesde);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Escala Profesional de Ganancias</h1>
          <p className="text-muted-foreground">Gestiona la escala de retenciones para honorarios y directores.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={escalas.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={escalas.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddEscala}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Tramo
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-right">Importe Desde</TableHead>
              <TableHead className="text-right">Importe Hasta</TableHead>
              <TableHead className="text-right">Base</TableHead>
              <TableHead className="text-right">Más %</TableHead>
              <TableHead className="text-right">S/ Excedente de</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={6}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedEscalas.length > 0 ? (
              sortedEscalas.map((escala) => (
                <TableRow key={escala.id}>
                  <TableCell className="text-right font-mono">{formatCurrency(escala.importeDesde)}</TableCell>
                  <TableCell className="text-right font-mono">{formatCurrency(escala.importeHasta)}</TableCell>
                  <TableCell className="text-right font-mono">{formatCurrency(escala.base)}</TableCell>
                  <TableCell className="text-right">{escala.porcentaje}%</TableCell>
                  <TableCell className="text-right font-mono">{formatCurrency(escala.excedente)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditEscala(escala)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(escala)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={6} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron registros</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                             <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Tabla Inicial
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <EscalaProfesionalFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveEscala}
        escala={selectedEscala}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el tramo de la escala.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteEscala} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
