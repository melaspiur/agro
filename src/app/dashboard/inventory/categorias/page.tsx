
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { CategoriaFormDialog, Categoria } from "@/components/categoria-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";


export default function CategoriasPage() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCategoria, setSelectedCategoria] = useState<Categoria | null>(null);
  const [categoriaToDelete, setCategoriaToDelete] = useState<Categoria | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchCategorias = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const categoriasCollection = collection(db, "categorias");
      const categoriasSnapshot = await getDocs(categoriasCollection);
      const categoriasList = categoriasSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Categoria));
      setCategorias(categoriasList);
    } catch (error: any) {
      console.error("Error fetching categorias: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las categorías. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchCategorias();
  }, [fetchCategorias]);

  const handleAddCategoria = () => {
    setSelectedCategoria(null);
    setIsDialogOpen(true);
  };

  const handleEditCategoria = (categoria: Categoria) => {
    setSelectedCategoria(categoria);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (categoria: Categoria) => {
    setCategoriaToDelete(categoria);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteCategoria = async () => {
    if (categoriaToDelete && categoriaToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "categorias", categoriaToDelete.id));
            toast({
                title: "Éxito",
                description: `La categoría "${categoriaToDelete.nombre}" ha sido eliminada.`,
            });
            await fetchCategorias();
        } catch (error) {
            console.error("Error deleting categoria: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la categoría.",
                variant: "destructive",
            });
        } finally {
            setCategoriaToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveCategoria = async (categoriaData: Omit<Categoria, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedCategoria && selectedCategoria.id) {
        const categoriaDoc = doc(db, "categorias", selectedCategoria.id);
        await updateDoc(categoriaDoc, { ...categoriaData });
        toast({
            title: "Éxito",
            description: `La categoría "${categoriaData.nombre}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "categorias"), categoriaData);
         toast({
            title: "Éxito",
            description: `La categoría "${categoriaData.nombre}" ha sido creada.`,
        });
      }
      await fetchCategorias();
    } catch (error) {
      console.error("Error saving categoria: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la categoría.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Categorías", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre']],
      body: sortedCategorias.map(cat => [
        cat.codigo,
        cat.nombre,
      ]),
      startY: 20,
    });
    doc.save('listado-categorias.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedCategorias.map(cat => ({
        'Código': cat.codigo,
        'Nombre': cat.nombre,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Categorías');
    XLSX.writeFile(workbook, 'listado-categorias.xlsx');
  };
  
  const sortedCategorias = [...categorias].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Categorías de Artículos</h1>
          <p className="text-muted-foreground">Gestiona las categorías de tus artículos aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={categorias.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={categorias.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddCategoria}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Categoría
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={3}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedCategorias.length > 0 ? (
              sortedCategorias.map((categoria) => (
                <TableRow key={categoria.id}>
                  <TableCell className="font-medium">{categoria.codigo}</TableCell>
                  <TableCell>{categoria.nombre}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditCategoria(categoria)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(categoria)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={3} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron categorías</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <CategoriaFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveCategoria}
        categoria={selectedCategoria}
        existingCodes={categorias.map(c => c.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la categoría "{categoriaToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCategoria} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
