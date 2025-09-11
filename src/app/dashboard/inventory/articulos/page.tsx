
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown, Library, AlertTriangle, Search } from "lucide-react";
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
import { Input } from "@/components/ui/input";


export default function ArticulosPage() {
  const [articulos, setArticulos] = useState<Articulo[]>([]);
  const [categorias, setCategorias] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [isBulkUpdateDialogOpen, setIsBulkUpdateDialogOpen] = useState(false);
  const [selectedArticulo, setSelectedArticulo] = useState<Articulo | null>(null);
  const [articuloToDelete, setArticuloToDelete] = useState<Articulo | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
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
        toast({
            title: "Información",
            description: "La base de datos de artículos ya contiene datos. No se realizó ninguna carga inicial.",
        });
      }

      await fetchArticulos(); 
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

  const handleBulkUpdateAccounts = async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setIsBulkUpdateDialogOpen(false);
    setIsUpdating(true);
    
    try {
        const articulosCollection = collection(db, "articulos");
        const articulosSnapshot = await getDocs(articulosCollection);

        if(articulosSnapshot.empty) {
            toast({ title: "No hay artículos", description: "No se encontraron artículos para actualizar.", variant: "destructive" });
            setIsUpdating(false);
            return;
        }

        const batch = writeBatch(db);
        let updatedCount = 0;
        articulosSnapshot.docs.forEach(doc => {
            const articulo = doc.data() as Articulo;
            let cuentasToUpdate: { cuentaContableActivo: string; cuentaContableResultado: string; } | null = null;
            
            if (articulo.codigo.startsWith('1')) {
                cuentasToUpdate = {
                    cuentaContableActivo: '10400502', // Agroquimicos y Fertilizantes
                    cuentaContableResultado: '50100400' // Agroquimicos
                };
            } else if (articulo.codigo.startsWith('8')) {
                 cuentasToUpdate = {
                    cuentaContableActivo: '10400504', // Almacenes Labores
                    cuentaContableResultado: '50100200' // Labores
                };
            } else if (articulo.codigo.startsWith('9')) {
                cuentasToUpdate = {
                    cuentaContableActivo: '10200100', // Deudores por Venta
                    cuentaContableResultado: '40100100' // VENTA TRIGO
                };
            }
            
            if (cuentasToUpdate) {
                batch.update(doc.ref, cuentasToUpdate);
                updatedCount++;
            }
        });
        
        if (updatedCount > 0) {
            await batch.commit();
            toast({ title: "Éxito", description: `Se han actualizado las cuentas contables de ${updatedCount} artículos.` });
            await fetchArticulos();
        } else {
             toast({ title: "Sin Cambios", description: "No se encontraron artículos que cumplan con los criterios para la actualización." });
        }


    } catch (error: any) {
        console.error("Error updating accounts in bulk: ", error);
        toast({ title: "Error de Actualización", description: `No se pudo completar la actualización en lote. Error: ${error.message}`, variant: "destructive" });
    } finally {
        setIsUpdating(false);
    }
  };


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
    const doc = new jsPDF({orientation: "landscape"});
    doc.text("Listado de Artículos", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Cta. Contable Activo', 'Cta. Contable Resultado', 'Categoría']],
      body: filteredArticulos.map(art => [
        art.codigo,
        art.nombre,
        art.cuentaContableActivo,
        art.cuentaContableResultado,
        art.categoriaNombre
      ]),
      startY: 20,
    });
    doc.save('listado-articulos.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      filteredArticulos.map(art => ({
        'Código': art.codigo,
        'Nombre': art.nombre,
        'Cta. Contable Activo': art.cuentaContableActivo,
        'Cta. Contable Resultado': art.cuentaContableResultado,
        'Categoría': art.categoriaNombre
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Artículos');
    XLSX.writeFile(workbook, 'listado-articulos.xlsx');
  };
  
  const filteredArticulos = articulos
    .filter(articulo => 
      articulo.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      articulo.codigo.includes(searchTerm)
    )
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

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
                PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={articulos.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Excel
            </Button>
            <Button onClick={() => setIsBulkUpdateDialogOpen(true)} variant="secondary" disabled={articulos.length === 0} loading={isUpdating}>
                <Library className="mr-2 h-4 w-4" />
                Asignar Cuentas en Lote
            </Button>
            <Button onClick={handleAddArticulo}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Artículo
            </Button>
        </div>
      </div>
      
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Buscar por nombre o código..."
          className="pl-8"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Cta. Contable Activo</TableHead>
              <TableHead>Cta. Contable Resultado</TableHead>
              <TableHead>Categoría</TableHead>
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
            ) : filteredArticulos.length > 0 ? (
              filteredArticulos.map((articulo) => (
                <TableRow key={articulo.id}>
                  <TableCell className="font-medium">{articulo.codigo}</TableCell>
                  <TableCell>{articulo.nombre}</TableCell>
                  <TableCell>{articulo.cuentaContableActivo}</TableCell>
                  <TableCell>{articulo.cuentaContableResultado}</TableCell>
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
                    <TableCell colSpan={6} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                             <h3 className="text-lg font-semibold">No se encontraron artículos</h3>
                            <p className="text-muted-foreground">{searchTerm ? "Intente con otros términos de búsqueda." : "La base de datos parece estar vacía."}</p>
                            {!searchTerm && (
                                <Button onClick={seedDatabase} loading={seeding}>
                                    Cargar Artículos Iniciales
                                </Button>
                            )}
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
       <AlertDialog open={isBulkUpdateDialogOpen} onOpenChange={setIsBulkUpdateDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="text-destructive" />
                ¿Actualizar todos los artículos?
            </AlertDialogTitle>
            <div className="text-sm text-muted-foreground">
                <p>Esta acción asignará masivamente cuentas contables a los artículos según su código:</p>
                <ul className="list-disc pl-5 mt-2 space-y-1">
                    <li><b>Si el código empieza con '1':</b><br/>Activo: 10400502 | Resultado: 50100400</li>
                    <li><b>Si el código empieza con '8':</b><br/>Activo: 10400504 | Resultado: 50100200</li>
                    <li><b>Si el código empieza con '9':</b><br/>Activo: 10200100 | Resultado: 40100100</li>
                </ul>
                <p className="mt-2">Los artículos con otros códigos no serán modificados. Esta operación no se puede deshacer.</p>
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkUpdateAccounts} className="bg-destructive hover:bg-destructive/90">
              Sí, actualizar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
