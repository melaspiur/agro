
"use client";

import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const formatValue = (val: number) => {
  return new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
};

export const CurrencyInput: React.FC<CurrencyInputProps> = ({ value, onChange, disabled }) => {
  const [displayValue, setDisplayValue] = useState(formatValue(value || 0));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
        // Use es-AR locale which uses '.' for thousands and ',' for decimals in formatting
        const formatted = new Intl.NumberFormat('es-AR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(value || 0);
        setDisplayValue(formatted);
    }
  }, [value, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    // On focus, show the raw number for editing, using a dot for the decimal separator
    const rawValue = String(value || '').replace('.', ',');
    setDisplayValue(rawValue === '0' ? '' : rawValue);
  };

  const handleBlur = () => {
    setIsFocused(false);
    // On blur, re-format the value to currency format
    const numericValue = parseFloat(String(value || '0').replace(',', '.')) || 0;
     const formatted = new Intl.NumberFormat('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(numericValue);
    setDisplayValue(formatted);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    
    // Allow an optional negative sign, numbers, and a single comma or dot as decimal separator
    if (/^-?[\d,.]*$/.test(rawValue)) {
      setDisplayValue(rawValue);
      // Replace comma with a dot for parseFloat
      const normalizedValue = rawValue.replace(',', '.');
      const numericValue = parseFloat(normalizedValue);

      if (!isNaN(numericValue)) {
        onChange(numericValue);
      } else if (rawValue === '' || rawValue === '-' || rawValue === ',' || rawValue === '.') {
        onChange(0);
      }
    }
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={displayValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      disabled={disabled}
      className="text-right"
    />
  );
};
