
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
        const formatted = new Intl.NumberFormat('es-AR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(value || 0);
        setDisplayValue(formatted);
    }
  }, [value, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    const rawValue = String(value || '').replace('.', ',');
    setDisplayValue(rawValue === '0' ? '' : rawValue);
  };

  const handleBlur = () => {
    setIsFocused(false);
    const numericValue = parseFloat(String(value || '0').replace(',', '.')) || 0;
     const formatted = new Intl.NumberFormat('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(numericValue);
    setDisplayValue(formatted);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    
    if (/^-?[\d,.]*$/.test(rawValue)) {
      setDisplayValue(rawValue);
      const normalizedValue = rawValue.replace(',', '.');
      const numericValue = parseFloat(normalizedValue);

      if (!isNaN(numericValue)) {
        onChange(numericValue);
      } else if (rawValue === '' || rawValue === '-' || rawValue === ',' || rawValue === '.') {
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
      value={displayValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className="text-right"
    />
  );
};
