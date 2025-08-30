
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
    const rawValue = e.target.value;
    
    if (rawValue === '' || rawValue === '-') {
        onChange(0);
        return;
    }
    
    // Allows numbers, one comma or one period.
    if (/^-?[\d.,]*$/.test(rawValue)) {
      // Replace comma with a period for floating point parsing
      const normalizedValue = rawValue.replace(',', '.');
      const numericValue = parseFloat(normalizedValue);

      if (!isNaN(numericValue)) {
        onChange(numericValue);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  
  const displayValue = () => {
    if (value === null || value === undefined || isNaN(value)) {
        return '';
    }
    return String(value);
  }

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={displayValue()}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className="text-right"
      placeholder="0.00"
    />
  );
};

    