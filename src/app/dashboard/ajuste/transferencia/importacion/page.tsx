
"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { FileWarning } from 'lucide-react';

export default function ImportacionPage() {
  return (
    <div className="flex flex-1 flex-col gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Importación de Datos</h1>
        <p className="text-muted-foreground">
            Funcionalidad para importar datos desde archivos JSON.
        </p>
         <Card className="mt-8">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <FileWarning className="text-destructive h-8 w-8" />
                    En Desarrollo
                </CardTitle>
            </CardHeader>
            <CardContent>
                <p>
                    La funcionalidad de importación de datos está actualmente en desarrollo y estará disponible en una futura actualización.
                </p>
            </CardContent>
        </Card>
    </div>
  );
}
