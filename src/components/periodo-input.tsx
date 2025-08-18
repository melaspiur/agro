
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
  const [mes, setMes] = useState('');
  const [ano, setAno] = useState('');

  const mesRef = useRef<HTMLInputElement>(null);
  const anoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (value && /^\d{2}\/\d{4}$/.test(value)) {
      const [m, a] = value.split('/');
      if (m !== mes) setMes(m);
      if (a !== ano) setAno(a);
    } else if (!value) {
      const now = new Date();
      setMes(String(now.getMonth() + 1).padStart(2, '0'));
      setAno(String(now.getFullYear()));
    }
  }, [value]);
  
  useEffect(() => {
    const numericMes = parseInt(mes, 10);
    const numericAno = parseInt(ano, 10);
    if (!isNaN(numericMes) && mes.length === 2 && !isNaN(numericAno) && ano.length === 4) {
      if (numericMes >= 1 && numericMes <= 12) {
          const formattedValue = `${mes}/${ano}`;
          if (value !== formattedValue) {
             onChange(formattedValue);
          }
      }
    }
  }, [mes, ano, onChange, value]);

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
        if(!isNaN(numericMes) && numericMes > 0) {
            setMes(String(numericMes).padStart(2, '0'));
        } else {
            setMes('');
        }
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
