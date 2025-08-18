
"use client";

import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const formatValue = (val: number) => {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
};

export const CurrencyInput: React.FC<CurrencyInputProps> = ({ value, onChange, disabled }) => {
  const [displayValue, setDisplayValue] = useState(formatValue(value || 0));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    // When the external value changes and the input is not focused, update the display value
    if (!isFocused) {
      setDisplayValue(formatValue(value || 0));
    }
  }, [value, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    // When focusing, show the raw number for easier editing
    setDisplayValue(String(value || ''));
  };

  const handleBlur = () => {
    setIsFocused(false);
    // On blur, format the value back to currency format
    const numericValue = parseFloat(String(value)) || 0;
    setDisplayValue(formatValue(numericValue));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    // Allow only numbers and a single decimal point
    if (/^\d*\.?\d*$/.test(rawValue)) {
      setDisplayValue(rawValue);
      const numericValue = parseFloat(rawValue);
      if (!isNaN(numericValue)) {
        onChange(numericValue);
      } else if (rawValue === '' || rawValue === '.') {
        onChange(0);
      }
    }
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={isFocused ? (value === 0 ? '' : value) : displayValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      disabled={disabled}
      className="text-right"
    />
  );
};

    