
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface PeriodoInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export const PeriodoInput: React.FC<PeriodoInputProps> = ({ value, onChange, disabled }) => {
    const getInitialState = () => {
        if (value && /^\d{2}\/\d{4}$/.test(value)) {
            return value.split('/');
        }
        const now = new Date();
        const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
        const currentYear = String(now.getFullYear());
        return [currentMonth, currentYear];
    };

    const [mes, setMes] = useState(() => getInitialState()[0]);
    const [ano, setAno] = useState(() => getInitialState()[1]);

    const mesRef = useRef<HTMLInputElement>(null);
    const anoRef = useRef<HTMLInputElement>(null);
    
    // Update parent component when mes or ano changes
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
    
    // Sync with external value changes
    useEffect(() => {
        if (value && /^\d{2}\/\d{4}$/.test(value)) {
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
            let numericMes = parseInt(mes, 10);
            if(isNaN(numericMes)) return;

            if (numericMes > 12) numericMes = 12;
            if (numericMes === 0) numericMes = 1;

            setMes(String(numericMes).padStart(2, '0'));
        }
    };
    
    const handleAnoKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && ano.length === 0) {
            mesRef.current?.focus();
        }
    };

    return (
        <div className="flex h-10 w-full items-center rounded-md border border-input bg-background text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
        <Input
            ref={mesRef}
            type="text"
            inputMode="numeric"
            value={mes}
            onChange={handleMesChange}
            onBlur={handleMesBlur}
            placeholder="MM"
            disabled={disabled}
            className="w-10 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
        />
        <span className="text-muted-foreground">/</span>
        <Input
            ref={anoRef}
            type="text"
            inputMode="numeric"
            value={ano}
            onChange={handleAnoChange}
            onKeyDown={handleAnoKeyDown}
            placeholder="AAAA"
            disabled={disabled}
            className="flex-1 border-none bg-transparent p-0 text-center shadow-none focus-visible:ring-0"
        />
        </div>
    );
};
