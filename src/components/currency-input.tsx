"use client";

import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const formatValue = (value: number): string => {
  if (isNaN(value) || value === null) {
    return '';
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(value);
};

const parseValue = (formattedValue: string): number => {
  const cleanedValue = formattedValue.replace(/[^0-9.-]/g, '').replace(/,/g, '');
  const parsed = parseFloat(cleanedValue);
  return isNaN(parsed) ? 0 : parsed;
};


export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ value, onChange, disabled }, ref) => {
    const [displayValue, setDisplayValue] = useState(() => formatValue(value));

    useEffect(() => {
        // Update display value only if the numeric value changes from outside
        // and it's different from what the current display value represents.
        if (value !== parseValue(displayValue)) {
            setDisplayValue(formatValue(value));
        }
    }, [value]);

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      // When focusing, show the raw number for easier editing
      setDisplayValue(String(value === 0 ? '' : value));
      e.target.select();
    };

    const handleBlur = () => {
      // On blur, format the value for display
      setDisplayValue(formatValue(value));
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const rawValue = e.target.value;
      // Allow user to type numbers and a single decimal point
      if (/^-?\d*\.?\d*$/.test(rawValue)) {
        setDisplayValue(rawValue);
        onChange(parseValue(rawValue));
      }
    };

    return (
      <Input
        ref={ref}
        type="text"
        inputMode="decimal"
        value={displayValue}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        disabled={disabled}
        className="text-right"
        placeholder="0.00"
      />
    );
  }
);
CurrencyInput.displayName = 'CurrencyInput';