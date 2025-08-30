"use client";

import React from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export const CurrencyInput: React.FC<CurrencyInputProps> = ({ value, onChange, disabled }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const valueAsString = e.target.value;
    // Si el campo está vacío o solo contiene un punto, se trata como 0 para evitar errores,
    // permitiendo al usuario empezar a escribir decimales.
    if (valueAsString === '' || valueAsString === '.') {
      onChange(0);
      return;
    }
    const numericValue = parseFloat(valueAsString);
    if (!isNaN(numericValue)) {
      onChange(numericValue);
    }
  };

  return (
    <Input
      type="number"
      value={value === null || isNaN(value) ? '' : value}
      onChange={handleChange}
      disabled={disabled}
      className="text-right"
      placeholder="0.00"
      step="any" // Permite cualquier número decimal
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
        }
      }}
    />
  );
};
