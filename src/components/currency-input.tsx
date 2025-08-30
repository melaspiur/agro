"use client";

import React from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ value, onChange, disabled }, ref) => {
    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const numericValue = parseFloat(e.target.value);
      onChange(isNaN(numericValue) ? 0 : numericValue);
    };

    return (
      <Input
        ref={ref}
        type="number"
        value={value}
        onChange={handleChange}
        disabled={disabled}
        className="text-right"
        placeholder="0.00"
        step="any"
      />
    );
  }
);
CurrencyInput.displayName = 'CurrencyInput';
