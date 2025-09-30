
"use client";

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { FileWarning, UploadCloud, ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { getDbInstance } from '@/lib/firebase';
import { collection, getDocs, writeBatch, doc, Timestamp } from 'firebase/firestore';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";


export default function ImportacionPage() {
    const { toast } = useToast();
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [fileContent, setFileContent] = useState<Record<string, any[]>>({});
    const [collections, setCollections] = useState<string[]>([]);
    const [isImporting, setIsImporting] = useState(false);
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            if (file.type !== 'application/json') {
                toast({ title: "Archivo inválido", description: "Por favor, seleccione un archivo .json.", variant: "destructive" });
                return;
            }
            setSelectedFile(file);
            
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const content = JSON.parse(e.target?.result as string);
                    setFileContent(content);
                    setCollections(Object.keys(content).sort());
                } catch (error) {
                    toast({ title: "Error de lectura", description: "El archivo JSON no tiene un formato válido.", variant: "destructive" });
                    resetState();
                }
            };
            reader.readAsText(file);
        }
    };

    const resetState = () => {
        setSelectedFile(null);
        setFileContent({});
        setCollections([]);
        const fileInput = document.getElementById('import-file') as HTMLInputElement;
        if(fileInput) fileInput.value = '';
    }

    const handleImport = async () => {
        if (collections.length === 0) {
            toast({ title: "Error", description: "No hay datos para importar.", variant: "destructive" });
            return;
        }
        setIsImporting(true);
        toast({ title: "Iniciando importación...", description: "Este proceso puede tardar varios minutos." });

        try {
            const db = getDbInstance();
            for (const collectionName of collections) {
                // 1. Delete all existing documents in the collection
                const collectionRef = collection(db, collectionName);
                const existingDocsSnap = await getDocs(collectionRef);
                const deleteBatch = writeBatch(db);
                existingDocsSnap.forEach(doc => deleteBatch.delete(doc.ref));
                await deleteBatch.commit();
                
                toast({ title: "Limpiando...", description: `Se eliminaron ${existingDocsSnap.size} documentos de "${collectionName}".` });

                // 2. Add new documents from the file
                let newDocs = fileContent[collectionName];
                const addBatch = writeBatch(db);

                // Convert ISO strings back to Firestore Timestamps for specific collections
                if (['cotizacionDolar', 'ejercicios', 'ComprobanteCompra', 'ComprobanteVenta', 'ReciboPago', 'ReciboCobranza'].includes(collectionName)) {
                    newDocs = newDocs.map(docData => {
                        const convertedData: Record<string, any> = {};
                        for(const key in docData) {
                            const value = docData[key];
                             if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/.test(value)) {
                                convertedData[key] = Timestamp.fromDate(new Date(value));
                            } else {
                                convertedData[key] = value;
                            }
                        }
                        return convertedData;
                    });
                }
                
                newDocs.forEach(newDocData => {
                    const newDocRef = doc(collectionRef);
                    addBatch.set(newDocRef, newDocData);
                });
                await addBatch.commit();
                
                toast({ title: "Importando...", description: `Se agregaron ${newDocs.length} documentos a "${collectionName}".` });
            }

            toast({ title: "Éxito", description: "La importación de todos los datos ha finalizado correctamente." });
        } catch (error) {
            console.error("Error durante la importación:", error);
            toast({ title: "Error Crítico de Importación", description: "La importación falló. Revise la consola para más detalles.", variant: "destructive" });
        } finally {
            setIsImporting(false);
            setIsConfirmOpen(false);
            resetState();
        }
    }


    return (
        <>
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Importación de Datos</h1>
            <p className="text-muted-foreground">
                Seleccione un archivo JSON para restaurar o transferir datos a la empresa actual.
            </p>

            <Alert variant="destructive">
                <FileWarning className="h-4 w-4" />
                <AlertTitle>¡Acción Irreversible!</AlertTitle>
                <AlertDescription>
                    El proceso de importación **eliminará permanentemente** todos los datos existentes en las colecciones que contenga el archivo antes de cargar la nueva información. Realice una copia de seguridad si es necesario.
                </AlertDescription>
            </Alert>

            <Card>
                <CardHeader>
                    <CardTitle>1. Cargar Archivo de Importación</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid w-full max-w-sm items-center gap-1.5">
                        <Label htmlFor="import-file">Archivo JSON (.json)</Label>
                        <Input id="import-file" type="file" accept=".json" onChange={handleFileChange} />
                    </div>
                </CardContent>
            </Card>

            {selectedFile && (
                 <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                           <ListChecks /> 
                           2. Revisar y Confirmar
                        </CardTitle>
                        <CardDescription>
                            Se importarán los datos para las siguientes colecciones desde el archivo <strong>{selectedFile.name}</strong>.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ul className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm text-muted-foreground">
                            {collections.map(col => (
                                <li key={col} className="font-mono bg-muted p-2 rounded-md">{col}</li>
                            ))}
                        </ul>
                    </CardContent>
                    <CardFooter>
                        <Button 
                            onClick={() => setIsConfirmOpen(true)} 
                            disabled={isImporting} 
                            loading={isImporting}>
                            <UploadCloud className="mr-2 h-4 w-4" />
                            Comenzar Importación
                        </Button>
                    </CardFooter>
                </Card>
            )}
        </div>
        <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Está absolutamente seguro?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Esta acción es irreversible. Se borrarán los datos de <strong>{collections.length} colecciones</strong> en la empresa actual y se reemplazarán con el contenido del archivo. ¿Desea continuar?
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleImport} className="bg-destructive hover:bg-destructive/90">
                    Sí, entiendo y quiero importar
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
}
