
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
import { useCompany } from "@/context/company-context";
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown, Search } from "lucide-react";
import { ProveedorFormDialog, Proveedor } from "@/components/proveedor-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialProveedores } from "@/lib/seed-data-proveedores";
import { RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import { Input } from "@/components/ui/input";

export default function ProveedoresPage() {
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionGanancias[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
  const [proveedorToDelete, setProveedorToDelete] = useState<Proveedor | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [provSnap, retSnap] = await Promise.all([
        getDocs(collection(db, "proveedores")),
        getDocs(collection(db, "retencionesGanancias"))
      ]);
      const proveedoresList = provSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Proveedor));
      setProveedores(proveedoresList);
      const retencionesList = retSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias));
      setRetenciones(retencionesList);

    } catch (error: any) {
      console.error("Error fetching data: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los datos. Error: ${error.message}`,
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
      const proveedoresCollection = collection(db, "proveedores");
      const snapshot = await getCountFromServer(proveedoresCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialProveedores.forEach((proveedor) => {
          const docRef = doc(collection(db, "proveedores"));
          batch.set(docRef, proveedor);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "Los proveedores iniciales han sido cargados.",
        });
        await fetchData(); // Re-fetch after seeding
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la lista de proveedores. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchData, toast]);

  useEffect(() => {
    if (company) {
      fetchData();
    }
  }, [company, fetchData]);

  const handleAddProveedor = () => {
    setSelectedProveedor(null);
    setIsDialogOpen(true);
  };

  const handleEditProveedor = (proveedor: Proveedor) => {
    setSelectedProveedor(proveedor);
    setIsDialogOpen(true);
  };

  const openDeleteConfirm = (proveedor: Proveedor) => {
    setProveedorToDelete(proveedor);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteProveedor = async () => {
    if (proveedorToDelete && proveedorToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "proveedores", proveedorToDelete.id));
            toast({
                title: "Éxito",
                description: `El proveedor "${proveedorToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchData();
        } catch (error) {
            console.error("Error deleting proveedor: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el proveedor.",
                variant: "destructive",
            });
        } finally {
            setProveedorToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveProveedor = async (proveedorData: Omit<Proveedor, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedProveedor && selectedProveedor.id) {
        const proveedorDoc = doc(db, "proveedores", selectedProveedor.id);
        await updateDoc(proveedorDoc, { ...proveedorData });
        toast({
            title: "Éxito",
            description: `El proveedor "${proveedorData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "proveedores"), proveedorData);
         toast({
            title: "Éxito",
            description: `El proveedor "${proveedorData.nombre}" ha sido creado.`,
        });
      }
      await fetchData();
    } catch (error) {
      console.error("Error saving proveedor: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el proveedor.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };

  const getRetencionDesc = (codigo?: number) => {
    if (typeof codigo === 'undefined') return '';
    return retenciones.find(r => r.codigo === codigo)?.descripcion || String(codigo);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Proveedores", 14, 16);
    (doc as any).autoTable({
      head: [['CUIT', 'Nombre', 'Ret. IIBB (%)', 'Ret. Ganancias', 'Domicilio', 'Localidad', 'Provincia', 'Email', 'Teléfono']],
      body: filteredProveedores.map(p => [
        p.cuit,
        p.nombre,
        p.retencionIIBB || '0',
        getRetencionDesc(p.retencionGanancias),
        p.domicilio,
        p.localidad,
        p.provincia,
        p.mail,
        p.telefono,
      ]),
      startY: 20,
    });
    doc.save('listado-proveedores.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      filteredProveedores.map(p => ({
        'CUIT': p.cuit,
        'Nombre': p.nombre,
        'Ret. IIBB (%)': p.retencionIIBB || 0,
        'Ret. Ganancias': getRetencionDesc(p.retencionGanancias),
        'Domicilio': p.domicilio,
        'Localidad': p.localidad,
        'Provincia': p.provincia,
        'Email': p.mail,
        'Teléfono': p.telefono,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Proveedores');
    XLSX.writeFile(workbook, 'listado-proveedores.xlsx');
  };

  const filteredProveedores = proveedores
    .filter(proveedor => 
      proveedor.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      proveedor.cuit.includes(searchTerm)
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Proveedores</h1>
          <p className="text-muted-foreground">Gestiona tus proveedores aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={proveedores.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={proveedores.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddProveedor}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Proveedor
            </Button>
        </div>
      </div>

       <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Buscar por nombre o CUIT..."
          className="pl-8"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>CUIT</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Localidad</TableHead>
              <TableHead>Ret. IIBB (%)</TableHead>
              <TableHead>Ret. Ganancias</TableHead>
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
            ) : filteredProveedores.length > 0 ? (
              filteredProveedores.map((proveedor) => (
                <TableRow key={proveedor.id}>
                  <TableCell className="font-medium">{proveedor.cuit}</TableCell>
                  <TableCell>{proveedor.nombre}</TableCell>
                  <TableCell>{proveedor.localidad}</TableCell>
                  <TableCell>{proveedor.retencionIIBB}</TableCell>
                  <TableCell>{getRetencionDesc(proveedor.retencionGanancias)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditProveedor(proveedor)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(proveedor)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron proveedores</h3>
                            <p className="text-muted-foreground">{searchTerm ? "Intente con otros términos de búsqueda." : "La base de datos parece estar vacía."}</p>
                            {!searchTerm && (
                                <Button onClick={seedDatabase} loading={seeding}>
                                    Cargar Proveedores Iniciales
                                </Button>
                            )}
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <ProveedorFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveProveedor}
        proveedor={selectedProveedor}
        existingCuits={proveedores.map(p => p.cuit)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente al proveedor "{proveedorToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteProveedor} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

    