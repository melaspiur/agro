
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface PeriodoInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
}

export const PeriodoInput: React.FC<PeriodoInputProps> = ({ value, onChange, disabled, required = false }) => {
    
    const getInitialState = (val: string): [string, string] => {
        if (val && /^(0[1-9]|1[0-2])\/\d{4}$/.test(val)) {
            return val.split('/') as [string, string];
        }
        const now = new Date();
        return [format(now, 'MM'), format(now, 'yyyy')];
    };

    const [mes, setMes] = useState(() => getInitialState(value)[0]);
    const [ano, setAno] = useState(() => getInitialState(value)[1]);

    const mesRef = useRef<HTMLInputElement>(null);
    const anoRef = useRef<HTMLInputElement>(null);
    
    useEffect(() => {
        const [m, a] = getInitialState(value);
        if(m !== mes) setMes(m);
        if(a !== ano) setAno(a);
    }, [value]);

    const triggerChange = (newMes: string, newAno: string) => {
        if (newMes.length === 2 && newAno.length === 4) {
            const formattedValue = `${newMes}/${newAno}`;
            onChange(formattedValue);
        }
    }


    const handleMesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        setMes(val);
        triggerChange(val, ano);
    };

    const handleAnoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        setAno(val);
        triggerChange(mes, val);
    };
    
    const handleMesBlur = () => {
        if (mes.length > 0) {
            const numericMes = parseInt(mes, 10);
            if(isNaN(numericMes)) {
                setMes(format(new Date(), 'MM')); 
                return;
            };

            let finalMes = numericMes;
            if (finalMes > 12) finalMes = 12;
            if (finalMes === 0) finalMes = 1;
            
            const newMes = String(finalMes).padStart(2, '0');
            setMes(newMes);
            triggerChange(newMes, ano);
        }
    };

     const handleAnoBlur = () => {
        if (ano.length > 0 && ano.length < 4) {
           const newAno = format(new Date(), 'yyyy');
           setAno(newAno);
           triggerChange(mes, newAno);
        } else if (ano.length > 0) {
            triggerChange(mes, ano);
        }
    };
    
    const handleAnoKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && ano.length === 0) {
            mesRef.current?.focus();
            mesRef.current?.select();
        }
    };

    return (
        <div className={cn("flex h-10 w-full items-center rounded-md border border-input bg-background text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2", { "cursor-not-allowed opacity-50": disabled })}>
        <Input
            ref={mesRef}
            type="text"
            inputMode="numeric"
            value={mes}
            onChange={handleMesChange}
            onBlur={handleMesBlur}
            placeholder="MM"
            disabled={disabled}
            required={required}
            className="w-12 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
            maxLength={2}
        />
        <span className="text-muted-foreground">/</span>
        <Input
            ref={anoRef}
            type="text"
            inputMode="numeric"
            value={ano}
            onChange={handleAnoChange}
            onKeyDown={handleAnoKeyDown}
            onBlur={handleAnoBlur}
            placeholder="AAAA"
            disabled={disabled}
            required={required}
            className="flex-1 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
            maxLength={4}
        />
        </div>
    );
};
