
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown, Search } from "lucide-react";
import { ClienteFormDialog, Cliente } from "@/components/cliente-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialClientes } from "@/lib/seed-data-clientes";
import { RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import { useCompany } from "@/context/company-context";
import { Input } from "@/components/ui/input";

export default function ClientesPage() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionGanancias[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null);
  const [clienteToDelete, setClienteToDelete] = useState<Cliente | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
        const [cliSnap, retSnap] = await Promise.all([
            getDocs(collection(db, "clientes")),
            getDocs(collection(db, "retencionesGanancias"))
        ]);
        const clientesList = cliSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cliente));
        setClientes(clientesList);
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
      const clientesCollection = collection(db, "clientes");
      const snapshot = await getCountFromServer(clientesCollection);
  
      if (snapshot.data().count === 0 && initialClientes.length > 0) {
        const batch = writeBatch(db);
        initialClientes.forEach((cliente) => {
          const docRef = doc(collection(db, "clientes"));
          batch.set(docRef, cliente);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "Los clientes iniciales han sido cargados.",
        });
        await fetchData(); // Re-fetch after seeding
      } else if (initialClientes.length === 0) {
         toast({
          title: "Información",
          description: "No hay datos iniciales de clientes para cargar.",
        });
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la lista de clientes. Error: ${error.message}`,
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

  const handleAddCliente = () => {
    setSelectedCliente(null);
    setIsDialogOpen(true);
  };

  const handleEditCliente = (cliente: Cliente) => {
    setSelectedCliente(cliente);
    setIsDialogOpen(true);
  };

  const openDeleteConfirm = (cliente: Cliente) => {
    setClienteToDelete(cliente);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteCliente = async () => {
    if (clienteToDelete && clienteToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "clientes", clienteToDelete.id));
            toast({
                title: "Éxito",
                description: `El cliente "${clienteToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchData();
        } catch (error) {
            console.error("Error deleting cliente: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el cliente.",
                variant: "destructive",
            });
        } finally {
            setClienteToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveCliente = async (clienteData: Omit<Cliente, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedCliente && selectedCliente.id) {
        const clienteDoc = doc(db, "clientes", selectedCliente.id);
        await updateDoc(clienteDoc, { ...clienteData });
        toast({
            title: "Éxito",
            description: `El cliente "${clienteData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "clientes"), clienteData);
         toast({
            title: "Éxito",
            description: `El cliente "${clienteData.nombre}" ha sido creado.`,
        });
      }
      await fetchData();
    } catch (error) {
      console.error("Error saving cliente: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el cliente.",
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
    doc.text("Listado de Clientes", 14, 16);
    (doc as any).autoTable({
      head: [['CUIT', 'Nombre', 'Ret. IIBB (%)', 'Ret. Ganancias', 'Domicilio', 'Localidad', 'Provincia', 'Email', 'Teléfono']],
      body: filteredClientes.map(c => [
        c.cuit,
        c.nombre,
        c.retencionIIBB || '0',
        getRetencionDesc(c.retencionGanancias),
        c.domicilio,
        c.localidad,
        c.provincia,
        c.mail,
        c.telefono,
      ]),
      startY: 20,
    });
    doc.save('listado-clientes.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      filteredClientes.map(c => ({
        'CUIT': c.cuit,
        'Nombre': c.nombre,
        'Ret. IIBB (%)': c.retencionIIBB || 0,
        'Ret. Ganancias': getRetencionDesc(c.retencionGanancias),
        'Domicilio': c.domicilio,
        'Localidad': c.localidad,
        'Provincia': c.provincia,
        'Email': c.mail,
        'Teléfono': c.telefono,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Clientes');
    XLSX.writeFile(workbook, 'listado-clientes.xlsx');
  };

  const filteredClientes = clientes
    .filter(cliente => 
      cliente.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cliente.cuit.includes(searchTerm)
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Clientes</h1>
          <p className="text-muted-foreground">Gestiona tus clientes aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={clientes.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={clientes.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddCliente}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Cliente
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
                    <TableCell colSpan={5}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : filteredClientes.length > 0 ? (
              filteredClientes.map((cliente) => (
                <TableRow key={cliente.id}>
                  <TableCell className="font-medium">{cliente.cuit}</TableCell>
                  <TableCell>{cliente.nombre}</TableCell>
                  <TableCell>{cliente.retencionIIBB}</TableCell>
                  <TableCell>{getRetencionDesc(cliente.retencionGanancias)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditCliente(cliente)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(cliente)} className="text-destructive focus:text-destructive">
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
                             <h3 className="text-lg font-semibold">No se encontraron clientes</h3>
                            <p className="text-muted-foreground">{searchTerm ? "Intente con otros términos de búsqueda." : "La base de datos parece estar vacía."}</p>
                            {!searchTerm && (
                                <Button onClick={seedDatabase} loading={seeding} disabled={initialClientes.length === 0}>
                                    Cargar Clientes Iniciales
                                </Button>
                            )}
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <ClienteFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveCliente}
        cliente={selectedCliente}
        existingCuits={clientes.map(p => p.cuit)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente al cliente "{clienteToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCliente} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
