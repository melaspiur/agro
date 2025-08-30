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
    
    // Allows numbers, one comma or one period.
    if (/^-?[\d.,]*$/.test(rawValue)) {
      // Replace comma with a period for floating point parsing
      const normalizedValue = rawValue.replace(',', '.');
      const numericValue = parseFloat(normalizedValue);

      if (!isNaN(numericValue)) {
        onChange(numericValue);
      } else if (rawValue === '' || rawValue === '-') {
        // Allow clearing the input or starting a negative number
        onChange(0);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // Stop the event from bubbling up to the form
      e.currentTarget.blur();
    }
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={value || ''}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className="text-right"
      placeholder="0.00"
    />
  );
};
