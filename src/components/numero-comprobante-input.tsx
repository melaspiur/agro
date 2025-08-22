"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface NumeroComprobanteInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export const NumeroComprobanteInput: React.FC<NumeroComprobanteInputProps> = ({ value, onChange, disabled }) => {
    
    const getInitialState = (val: string): [string, string] => {
        if (val && /^\d{5}\/\d{8}$/.test(val)) {
            return val.split('/') as [string, string];
        }
        return ['', ''];
    };

    const [codigo, setCodigo] = useState(() => getInitialState(value)[0]);
    const [numero, setNumero] = useState(() => getInitialState(value)[1]);

    const codigoRef = useRef<HTMLInputElement>(null);
    const numeroRef = useRef<HTMLInputElement>(null);
    
    useEffect(() => {
        const [c, n] = getInitialState(value);
        if(c !== codigo) setCodigo(c);
        if(n !== numero) setNumero(n);
    }, [value]);

    const triggerChange = (newCodigo: string, newNumero: string) => {
        if (newCodigo.length === 5 && newNumero.length === 8) {
             const formattedValue = `${newCodigo}/${newNumero}`;
             onChange(formattedValue);
        }
    }

    const handleCodigoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        setCodigo(val);
        triggerChange(val, numero);
    };

    const handleNumeroChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        setNumero(val);
        triggerChange(codigo, val);
    };
    
    const handleCodigoBlur = () => {
        if (codigo.length > 0) {
            const newCodigo = String(codigo).padStart(5, '0');
            setCodigo(newCodigo);
            triggerChange(newCodigo, numero);
        }
    };

     const handleNumeroBlur = () => {
        if (numero.length > 0) {
           const newNumero = String(numero).padStart(8, '0');
           setNumero(newNumero);
           triggerChange(codigo, newNumero);
        }
    };
    
    const handleNumeroKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && numero.length === 0) {
            codigoRef.current?.focus();
            codigoRef.current?.select();
        }
    };

    return (
        <div className={cn("flex h-10 w-full items-center rounded-md border border-input bg-background text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", { "cursor-not-allowed opacity-50": disabled })}>
        <Input
            ref={codigoRef}
            type="text"
            inputMode="numeric"
            value={codigo}
            onChange={handleCodigoChange}
            onBlur={handleCodigoBlur}
            placeholder="00000"
            disabled={disabled}
            className="w-20 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
            maxLength={5}
        />
        <span className="text-muted-foreground">/</span>
        <Input
            ref={numeroRef}
            type="text"
            inputMode="numeric"
            value={numero}
            onChange={handleNumeroChange}
            onKeyDown={handleNumeroKeyDown}
            onBlur={handleNumeroBlur}
            placeholder="00000000"
            disabled={disabled}
            className="flex-1 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
            maxLength={8}
        />
        </div>
    );
};
