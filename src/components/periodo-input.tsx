
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface PeriodoInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export const PeriodoInput: React.FC<PeriodoInputProps> = ({ value, onChange, disabled }) => {
    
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
    
    // Update parent form when mes or ano are valid and change
    useEffect(() => {
        if (mes.length === 2 && ano.length === 4) {
            const numericMes = parseInt(mes, 10);
            if (numericMes >= 1 && numericMes <= 12) {
                const formattedValue = `${mes}/${ano}`;
                if (value !== formattedValue) {
                    onChange(formattedValue);
                }
            }
        }
    }, [mes, ano, onChange, value]);
    
    // Sync with external value changes from the form state
    useEffect(() => {
        if (value && /^(0[1-9]|1[0-2])\/\d{4}$/.test(value)) {
            const [m, a] = value.split('/');
            if(m !== mes) setMes(m);
            if(a !== ano) setAno(a);
        }
    }, [value]);


    const handleMesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        if (val.length <= 2) {
            setMes(val);
            if (val.length === 2) {
                anoRef.current?.focus();
                anoRef.current?.select();
            }
        }
    };

    const handleAnoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        if (val.length <= 4) {
            setAno(val);
        }
    };
    
    const handleMesBlur = () => {
        if (mes.length > 0) {
            const numericMes = parseInt(mes, 10);
            if(isNaN(numericMes)) {
                setMes(format(new Date(), 'MM')); // reset if invalid
                return;
            };

            let finalMes = numericMes;
            if (finalMes > 12) finalMes = 12;
            if (finalMes === 0) finalMes = 1;

            setMes(String(finalMes).padStart(2, '0'));
        }
    };

     const handleAnoBlur = () => {
        if (ano.length > 0 && ano.length < 4) {
           setAno(format(new Date(), 'yyyy')); // reset if incomplete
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
            className="flex-1 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
            maxLength={4}
        />
        </div>
    );
};
