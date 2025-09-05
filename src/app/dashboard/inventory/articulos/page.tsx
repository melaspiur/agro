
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
import { ArticuloFormDialog, Articulo } from "@/components/articulo-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialArticulos } from "@/lib/seed-data-articulos";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Categoria } from "@/components/categoria-form-dialog";


export default function ArticulosPage() {
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [categorias, setCategorias] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedArticulo, setSelectedArticulo] = useState<Articulo | null>(null);
  const [articuloToDelete, setArticuloToDelete] = useState<Articulo | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchArticulos = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [articulosSnapshot, categoriasSnapshot] = await Promise.all([
        getDocs(collection(db, "articulos")),
        getDocs(collection(db, "categorias"))
      ]);
      
      const categoriasMap = new Map(categoriasSnapshot.docs.map(doc => [doc.id, (doc.data() as Categoria).nombre]));
      setCategorias(categoriasMap);

      const articulosList = articulosSnapshot.docs.map(doc => {
        const data = doc.data() as Articulo;
        return {
          ...data,
          id: doc.id,
          categoriaNombre: categoriasMap.get(data.categoriaId) || 'N/A'
        };
      });

      setArticulos(articulosList);
    } catch (error: any) {
      console.error("Error fetching articulos: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los artículos. Error: ${error.message}`,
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
      const articulosCollection = collection(db, "articulos");
      const snapshot = await getDocs(articulosCollection);
  
      const batch = writeBatch(db);

      // Seed if empty
      if (snapshot.empty) {
        const categoriasCollection = collection(db, "categorias");
        const catSnapshot = await getCountFromServer(categoriasCollection);
        if (catSnapshot.data().count === 0) {
            const catRef = doc(categoriasCollection);
            batch.set(catRef, { id: '1', codigo: 1, nombre: "Insumos" });
        }

        initialArticulos.forEach((articulo) => {
          const docRef = doc(collection(db, "articulos"));
          batch.set(docRef, articulo);
        });

        await batch.commit();
        toast({
          title: "Éxito",
          description: "Los artículos iniciales han sido cargados.",
        });
      } else {
        // If not empty, update existing articles that are missing categoriaId
        let updatedCount = 0;
        snapshot.docs.forEach(doc => {
            const data = doc.data();
            if (!data.categoriaId) {
                batch.update(doc.ref, { categoriaId: '1' });
                updatedCount++;
            }
        });

        if (updatedCount > 0) {
            await batch.commit();
            toast({
                title: "Actualización",
                description: `${updatedCount} artículo(s) han sido actualizados a la categoría "Insumos".`,
            });
        } else {
            toast({
                title: "Sin cambios",
                description: "Todos los artículos ya tienen una categoría asignada.",
            });
        }
      }

      await fetchArticulos(); // Re-fetch after any operation
    } catch (error: any) {
      console.error("Error seeding or updating database: ", error);
      toast({
        title: "Error de Operación",
        description: `No se pudo completar la operación. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchArticulos, toast]);

  useEffect(() => {
    if (company) {
      fetchArticulos();
    }
  }, [company, fetchArticulos]);

  const handleAddArticulo = () => {
    setSelectedArticulo(null);
    setIsDialogOpen(true);
  };

  const handleEditArticulo = (articulo: Articulo) => {
    setSelectedArticulo(articulo);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (articulo: Articulo) => {
    setArticuloToDelete(articulo);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteArticulo = async () => {
    if (articuloToDelete && articuloToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "articulos", articuloToDelete.id));
            toast({
                title: "Éxito",
                description: `El artículo "${articuloToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchArticulos();
        } catch (error) {
            console.error("Error deleting articulo: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el artículo.",
                variant: "destructive",
            });
        } finally {
            setArticuloToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveArticulo = async (articuloData: Omit<Articulo, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedArticulo && selectedArticulo.id) {
        const articuloDoc = doc(db, "articulos", selectedArticulo.id);
        await updateDoc(articuloDoc, { ...articuloData });
        toast({
            title: "Éxito",
            description: `El artículo "${articuloData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "articulos"), articuloData);
         toast({
            title: "Éxito",
            description: `El artículo "${articuloData.nombre}" ha sido creado.`,
        });
      }
      await fetchArticulos();
    } catch (error) {
      console.error("Error saving articulo: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el artículo.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Artículos", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Cuenta Contable', 'Categoría']],
      body: sortedArticulos.map(art => [
        art.codigo,
        art.nombre,
        art.cuentaContable,
        art.categoriaNombre
      ]),
      startY: 20,
    });
    doc.save('listado-articulos.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedArticulos.map(art => ({
        'Código': art.codigo,
        'Nombre': art.nombre,
        'Cuenta Contable': art.cuentaContable,
        'Categoría': art.categoriaNombre
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Artículos');
    XLSX.writeFile(workbook, 'listado-articulos.xlsx');
  };
  
  const sortedArticulos = [...articulos].sort((a, b) => a.codigo.localeCompare(b.codigo));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Artículos</h1>
          <p className="text-muted-foreground">Gestiona tus artículos aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={articulos.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={articulos.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddArticulo}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Artículo
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Cuenta Contable</TableHead>
              <TableHead>Categoría</TableHead>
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
            ) : sortedArticulos.length > 0 ? (
              sortedArticulos.map((articulo) => (
                <TableRow key={articulo.id}>
                  <TableCell className="font-medium">{articulo.codigo}</TableCell>
                  <TableCell>{articulo.nombre}</TableCell>
                  <TableCell>{articulo.cuentaContable}</TableCell>
                  <TableCell>{articulo.categoriaNombre}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditArticulo(articulo)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(articulo)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron artículos</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                             <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Artículos Iniciales
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <ArticuloFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveArticulo}
        articulo={selectedArticulo}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el artículo "{articuloToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteArticulo} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
