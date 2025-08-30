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
    // Directly convert the input string to a number.
    // If the input is empty or invalid, parseFloat will return NaN.
    // We can then default to 0.
    const numericValue = parseFloat(e.target.value);
    onChange(isNaN(numericValue) ? 0 : numericValue);
  };

  return (
    <Input
      type="number"
      value={value === 0 && !String(value).includes('.') ? '' : value}
      onChange={handleChange}
      disabled={disabled}
      className="text-right"
      placeholder="0.00"
      step="any"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
        }
      }}
    />
  );
};
